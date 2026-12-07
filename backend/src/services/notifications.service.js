/* JavaScript notification decisions; SQL stores events and per-recipient delivery jobs. */
const { createHash, randomUUID } = require('node:crypto');
const db = require('../config/database');
const repository = require('../repositories/notifications.repository');
const { formatLocation } = require('./dinners.service');
function parseNotice(body) {
  if (!body) return { text: '', baseline: true };
  try {
    const value = JSON.parse(body);
    if (value && value.version === 1 && typeof value.text === 'string') return value;
  } catch { /* Legacy updates store plain text. */ }
  return { text: String(body), baseline: false };
}
function snapshot(dinner) {
  const keys = ['host_id', 'title', 'topic_category', 'description', 'street_number', 'street_name', 'unit', 'city', 'state', 'zip',
    'arrival_instructions', 'starts_at', 'ends_at', 'signup_deadline', 'guest_capacity', 'status'];
  const fingerprint = createHash('sha256').update(JSON.stringify(keys.map(key => dinner[key]))).digest('hex');
  const when = new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', dateStyle: 'full', timeStyle: 'short' }).format(dinner.starts_at);
  const text = dinner.status === 'cancelled' ? `The dinner “${dinner.title}” has been cancelled. Do not attend.`
    : `Please review the current details for “${dinner.title}”.\n${when} (Eastern Time)\n${formatLocation(dinner, true)}\n${(dinner.description || '').slice(0, 1600)}\n${(dinner.arrival_instructions || '').slice(0, 400)}`;
  return { version: 1, type: 'dinner_status', fingerprint, text };
}
function encodeNotice(value) {
  let text = value.text;
  let encoded = JSON.stringify({ ...value, text });
  // The existing outbox event body is limited to 5000 characters, including JSON escapes.
  while (encoded.length > 5000) {
    text = text.slice(0, Math.floor(text.length * 0.8));
    encoded = JSON.stringify({ ...value, text });
  }
  return encoded;
}
async function ensureTracking(client, dinner) {
  const previous = await repository.latestUpdate(client, dinner.id);
  if (previous) {
    const recorded = parseNotice(previous.body);
    const current = snapshot(dinner);
    if (recorded.fingerprint && recorded.fingerprint !== current.fingerprint) {
      const id = await repository.insertUpdate(client, dinner.id, 'details_changed', encodeNotice({ ...current, baseline: false }), null);
      for (const guest of await repository.findRecipients(client, dinner.id)) await repository.enqueue(client, id, guest.student_id);
    }
    return;
  }
  const value = { ...snapshot(dinner), baseline: true };
  await repository.insertUpdate(client, dinner.id, 'details_changed', encodeNotice(value), dinner.created_at);
}
async function recordGuestCancellation(client, dinner, studentId) {
  const name = await repository.guestName(client, studentId);
  const seats = 1 + dinner.family_seats;
  const value = { version: 1, type: 'guest_cancelled', text: `${name} cancelled their registration for “${dinner.title}”, releasing ${seats} seat${seats === 1 ? '' : 's'} (including family).` };
  const id = await repository.insertUpdate(client, dinner.id, 'comment', encodeNotice(value), new Date());
  await repository.enqueue(client, id, dinner.host_id);
}
async function trackDinner(dinnerId) {
  return db.transaction(async client => {
    const dinner = await repository.lockDinner(client, dinnerId);
    if (!dinner || dinner.status === 'completed') return;
    const recipients = await repository.findRecipients(client, dinnerId);
    if (!recipients.length) return;
    const latest = await repository.latestUpdate(client, dinnerId);
    const previous = parseNotice(latest?.body);
    const current = snapshot(dinner);
    if (previous.fingerprint === current.fingerprint) return;
    const firstBooking = new Date(Math.min(...recipients.map(r => r.status_changed_at.getTime())));
    // Existing bookings without a trustworthy snapshot receive a one-time review notice.
    // We cannot reconstruct unrecorded history or label it as a confirmed change.
    const reviewRequired = dinner.status !== 'cancelled' && !previous.fingerprint &&
      (latest ? dinner.updated_at <= latest.created_at : dinner.updated_at <= firstBooking);
    const effectiveAt = !previous.fingerprint && !reviewRequired && dinner.status !== 'cancelled' ? dinner.updated_at.toISOString() : null;
    const id = await repository.insertUpdate(client, dinnerId, dinner.status === 'cancelled' ? 'cancelled' : 'details_changed',
      encodeNotice({ ...current, baseline: false, reviewRequired, effectiveAt }), null);
    for (const recipient of recipients) {
      if (!effectiveAt || recipient.status_changed_at < dinner.updated_at) await repository.enqueue(client, id, recipient.student_id);
    }
  });
}
async function scanDinnerChanges() {
  let failures = 0;
  for (const dinner of await repository.findTrackingIds()) {
    try { await trackDinner(dinner.id); } catch { failures++; }
  }
  if (failures) throw new Error('Some dinner changes could not be scanned.');
}
async function deliverNext(send, appUrl) {
  const token = randomUUID();
  const job = await db.transaction(client => repository.claim(client, token));
  if (!job) return false;
  const row = await repository.delivery(job.id);
  const notice = parseNotice(row?.body);
  const eligible = row && row.email_confirmed_at && /^[^@\s]+@darden\.virginia\.edu$/i.test(row.email || '') &&
    (notice.type === 'guest_cancelled' ? row.recipient_id === row.host_id : row.registration_status === 'reserved' &&
      (row.kind === 'cancelled' ? row.dinner_status === 'cancelled' : row.dinner_status === 'open'));
  const dinnerNotice = row && ['details_changed', 'cancelled'].includes(row.kind);
  const superseded = dinnerNotice && row.latest_update_id && row.update_id !== row.latest_update_id;
  const earlierBooking = dinnerNotice && row.booked_at > row.notice_created_at;
  if (!eligible || notice.baseline || superseded || earlierBooking) {
    await repository.finish(job.id, token, 'Suppressed: notice is obsolete or recipient is no longer eligible');
    return true;
  }
  const path = notice.type === 'guest_cancelled' ? '/Hosts/host-dashboard.html'
    : `/Guests/dinner-status.html?event=${encodeURIComponent(row.dinner_id)}`;
  const subject = notice.type === 'guest_cancelled' ? `Guest cancellation: ${row.title}`
    : row.kind === 'cancelled' ? `Dinner cancelled: ${row.title}` : notice.reviewRequired ? `Review your dinner booking: ${row.title}` : `Dinner details changed: ${row.title}`;
  const text = dinnerNotice ? snapshot({ ...row, status: row.dinner_status }).text : notice.text;
  try {
    await send({ to: row.email, subject, text: `Hi ${row.full_name},\n\n${text}\n\nView the latest status: ${new URL(path, appUrl).href}`,
      messageId: `<${job.id}@${new URL(appUrl).hostname}>` });
  } catch {
    await repository.retry(job.id, token, Math.min(3600, 60 * 2 ** Math.min(job.attempt_count - 1, 6)));
    return true;
  }
  // Stable Message-ID assists deduplication. SMTP still provides at-least-once delivery after a crash.
  await repository.finish(job.id, token);
  return true;
}
module.exports = { parseNotice, snapshot, ensureTracking, recordGuestCancellation, trackDinner, scanDinnerChanges, deliverNext };
