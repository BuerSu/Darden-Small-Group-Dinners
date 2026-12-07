/* Story 6: current booking status, change awareness, and the 36-hour cancellation rule. */
const db = require('../config/database');
const repository = require('../repositories/guest-dinners.repository');
const notifications = require('./notifications.service');
const { formatLocation } = require('./dinners.service');
const CUTOFF_MS = 36 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function failure(status, message) { return Object.assign(new Error(message), { status }); }
function validateId(id) { if (!UUID.test(id || '')) throw failure(404, 'This registration was not found.'); }
function toGuestDinner(row, now) {
  const bookingCancelled = row.registration_status === 'cancelled';
  const dinnerCancelled = row.status === 'cancelled';
  const cutoff = new Date(row.starts_at.getTime() - CUTOFF_MS);
  const canCancel = !bookingCancelled && row.registration_status === 'reserved' && row.status === 'open' && now <= cutoff;
  const bookedAt = row.registration_status === 'reserved' ? row.status_changed_at : row.registered_at;
  const notice = notifications.parseNotice(row.notice_body);
  const recordedTime = notice.effectiveAt ? new Date(notice.effectiveAt) : row.notice_at;
  const reviewRequired = !bookingCancelled && !dinnerCancelled && row.status === 'open' && Boolean(notice.reviewRequired) && recordedTime > bookedAt;
  const detailsChanged = !dinnerCancelled && row.status === 'open' &&
    ((row.updated_at > bookedAt) || (!notice.baseline && !notice.reviewRequired && row.notice_kind === 'details_changed' && recordedTime > bookedAt));
  const outcome = bookingCancelled ? 'Registration cancelled' : dinnerCancelled ? 'Dinner cancelled'
    : row.registration_status === 'attended' ? 'Attended' : row.registration_status === 'no_show' ? 'No-show'
    : row.registration_status === 'excused' ? 'Excused' : row.ends_at <= now ? 'Awaiting attendance'
    : row.starts_at <= now ? 'In progress' : 'Reserved';
  const cancellationMessage = bookingCancelled ? 'Your registration has been cancelled.'
    : dinnerCancelled ? 'The dinner was cancelled. No action is needed.'
    : row.registration_status !== 'reserved' || row.status !== 'open' ? 'Cancellation is no longer available.'
    : canCancel ? 'You can cancel until 36 hours before the dinner starts.' : 'The 36-hour cancellation deadline has passed.';
  return {
    id: row.id, title: row.title, category: row.topic_category, description: row.description,
    // Once a guest cancels their own booking, private arrival details are hidden again.
    location: formatLocation(row, !bookingCancelled), arrivalInstructions: bookingCancelled ? '' : row.arrival_instructions,
    startsAt: row.starts_at.toISOString(), endsAt: row.ends_at.toISOString(),
    signupDeadline: row.signup_deadline.toISOString(),
    familySeats: row.family_seats, seatsReserved: 1 + row.family_seats,
    attendanceStatus: row.registration_status, dinnerStatus: row.status, outcome,
    reviewRequired, detailsChanged, changedAt: detailsChanged ? new Date(Math.max(row.updated_at.getTime(), notice.baseline ? 0 : (recordedTime?.getTime() || 0))).toISOString() : null,
    notice: dinnerCancelled ? 'This dinner has been cancelled. Do not attend.'
      : bookingCancelled ? 'You cancelled this registration.' : detailsChanged ? 'Dinner details have changed since you registered. Please review the current details.' : reviewRequired ? 'Please review the current details for your existing booking.' : '',
    cancellation: { allowed: canCancel, deadline: cutoff.toISOString(), message: cancellationMessage }
  };
}
async function listGuestDinners(studentId, now = new Date()) {
  const rows = await repository.findGuestDinners(studentId);
  const dinners = rows.map(row => toGuestDinner(row, now));
  const upcoming = dinners.filter(d => d.attendanceStatus === 'reserved' && d.dinnerStatus === 'open' && new Date(d.endsAt) > now)
    .sort((a, b) => Date.parse(a.startsAt) - Date.parse(b.startsAt) || a.id.localeCompare(b.id));
  const past = dinners.filter(d => d.attendanceStatus === 'attended' && d.dinnerStatus === 'completed' && new Date(d.endsAt) <= now)
    .sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt) || a.id.localeCompare(b.id));
  const other = dinners.filter(d => !upcoming.includes(d) && !past.includes(d))
    .sort((a, b) => Date.parse(b.startsAt) - Date.parse(a.startsAt) || a.id.localeCompare(b.id));
  return { upcoming, past, other };
}
async function getGuestDinner(studentId, dinnerId, now = new Date()) {
  validateId(dinnerId);
  const row = await repository.findGuestDinner(db, studentId, dinnerId);
  if (!row) throw failure(404, 'This registration was not found.');
  const signups = await repository.findSignups(db, dinnerId);
  const included = signups.filter(r => r.status !== 'cancelled');
  const seatsReserved = included.reduce((sum, r) => sum + 1 + r.family_seats, 0);
  return {
    dinner: toGuestDinner(row, now),
    signups: { students: included.length, familySeats: seatsReserved - included.length,
      seatsReserved, capacity: row.guest_capacity, seatsLeft: Math.max(0, row.guest_capacity - seatsReserved),
      minimumMet: included.length >= 3 }
  };
}
async function cancelGuestRegistration(studentId, dinnerId, now) {
  validateId(dinnerId);
  return db.transaction(async client => {
    const row = await repository.findGuestDinner(client, studentId, dinnerId, true);
    if (!row) throw failure(404, 'This registration was not found.');
    // Evaluate after acquiring locks, so time spent waiting cannot bypass the deadline.
    const dinner = toGuestDinner(row, now || new Date());
    if (row.registration_status === 'cancelled') return { cancelled: true, alreadyCancelled: true };
    if (!dinner.cancellation.allowed) throw failure(409, dinner.cancellation.message);
    if (!await repository.cancelRegistration(client, studentId, dinnerId)) throw failure(409, 'Your registration has changed. Refresh and try again.');
    await notifications.recordGuestCancellation(client, row, studentId);
    return { cancelled: true, alreadyCancelled: false, seatsReleased: 1 + row.family_seats };
  });
}
module.exports = { listGuestDinners, getGuestDinner, cancelGuestRegistration, toGuestDinner };
