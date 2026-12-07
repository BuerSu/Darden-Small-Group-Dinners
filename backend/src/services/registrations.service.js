/* Registration rules live in JavaScript; PostgreSQL provides transactions and constraints. */
const db = require('../config/database');
const repository = require('../repositories/registrations.repository');
const notifications = require('./notifications.service');
const { formatLocation } = require('./dinners.service');
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DAY = 24 * 60 * 60 * 1000;

function failure(status, message) { return Object.assign(new Error(message), { status }); }
function checkId(id) { if (!UUID.test(id || '')) throw failure(404, 'This dinner was not found.'); }

function validateReservation(input) {
  if (!input || typeof input !== 'object' || Array.isArray(input) || typeof input.bringingFamily !== 'boolean') {
    throw failure(400, 'Choose yes or no for bringing family members.');
  }
  const familySeats = input.familySeats;
  if (!Number.isSafeInteger(familySeats) || familySeats < 0 || (input.bringingFamily ? familySeats < 1 : familySeats !== 0)) {
    throw failure(400, 'Choose a whole number of family members: zero for No, or at least one for Yes.');
  }
  const notes = (value, max) => {
    if (value === undefined) return '';
    if (typeof value !== 'string' || value.length > max) throw failure(400, `Dietary notes must be text of up to ${max} characters.`);
    return value.trim();
  };
  const dietaryNotes = notes(input.dietaryNotes, 2000);
  const familyDietaryNotes = notes(input.familyDietaryNotes, 4000);
  return { familySeats, dietaryNotes, familyDietaryNotes: input.bringingFamily ? familyDietaryNotes : '' };
}

// Replay recorded no-shows so every second no-show since the last reset starts a
// fixed 30-day suspension at that event's timestamp, not when the student visits.
// Events during a suspension do not extend it; the next cycle starts after it ends.
function noShowRestriction(rows, storedUntil, now) {
  let until = storedUntil ? new Date(storedUntil).getTime() : 0;
  let noShowCount = 0;
  const times = rows.map(row => new Date(row.status_changed_at).getTime()).filter(t => Number.isFinite(t) && t <= now.getTime()).sort((a, b) => a - b);
  for (const time of times) {
    if (time < until) continue;
    noShowCount++;
    if (noShowCount >= 2) { until = time + 30 * DAY; noShowCount = 0; }
  }
  // Preserve the API field name; the count is now for the current cycle, with no lookback limit.
  return { suspendedUntil: until > now.getTime() ? new Date(until).toISOString() : null, recentNoShows: noShowCount };
}

function eligibilityFor(snapshot, studentId, now = new Date()) {
  const { dinner, profile, counts, registration, seatsTaken, noShows } = snapshot;
  if (!dinner) throw failure(404, 'This dinner was not found.');
  if (!profile) throw failure(403, 'Your student profile was not found.');
  const restriction = noShowRestriction(noShows, profile.suspended_until, now);
  const hostingSlotsLeft = Math.max(0, 3 + 3 * counts.hosted - counts.attended - counts.pending);
  const result = (allowed, reason, message) => ({ allowed, reason, message, hostingSlotsLeft, ...restriction });
  if (registration && registration.status !== 'cancelled') return result(false, 'already_registered', "You're already registered for this dinner.");
  if (dinner.host_id.toLowerCase() === studentId.toLowerCase()) return result(false, 'own_dinner', 'You cannot register as a guest at your own dinner.');
  if (restriction.suspendedUntil) return result(false, 'suspended', `Registration is suspended until ${new Date(restriction.suspendedUntil).toLocaleString('en-US', { timeZone: 'America/New_York' })} (Eastern Time).`);
  if (profile.account_status === 'not_verified') return result(false, 'not_verified', 'Your profile must be verified before registering.');
  if (profile.account_status === 'suspended' && !profile.suspended_until) return result(false, 'suspended', 'Your account is suspended. Contact an administrator.');
  if (dinner.status !== 'open' || new Date(dinner.starts_at) <= now || new Date(dinner.signup_deadline) <= now) return result(false, 'closed', 'Registration for this dinner is closed.');
  if (!hostingSlotsLeft) return result(false, 'hosting_required', 'Host and complete a dinner before registering again. Your allowance includes attended dinners and existing reservations.');
  if (seatsTaken >= dinner.guest_capacity) return result(false, 'full', 'This dinner is full.');
  return result(true, null, `You are eligible to register. You have ${hostingSlotsLeft} dinner registration(s) left in your hosting allowance.`);
}

async function getRegistrationContext(studentId, dinnerId, now = new Date()) {
  checkId(dinnerId);
  const snapshot = await repository.loadSnapshot(db, studentId, dinnerId, false, now);
  const eligibility = eligibilityFor(snapshot, studentId, now);
  const { dinner, registration } = snapshot;
  const existing = registration && registration.status !== 'cancelled';
  return {
    dinner: { id: dinner.id, title: dinner.title, category: dinner.topic_category, description: dinner.description,
      startsAt: dinner.starts_at.toISOString(), location: formatLocation(dinner, Boolean(existing) || dinner.host_id.toLowerCase() === studentId.toLowerCase()),
      capacity: dinner.guest_capacity, seatsLeft: Math.max(0, dinner.guest_capacity - snapshot.seatsTaken) },
    eligibility,
    registration: existing ? { id: registration.id, familySeats: registration.family_seats } : null
  };
}

async function registerForDinner(studentId, dinnerId, input, now) {
  checkId(dinnerId);
  const values = validateReservation(input);
  return db.transaction(async client => {
    const snapshot = await repository.loadSnapshot(client, studentId, dinnerId, true, now || new Date());
    const eligibility = eligibilityFor(snapshot, studentId, now || new Date());
    if (!eligibility.allowed) throw failure(['already_registered', 'closed', 'full'].includes(eligibility.reason) ? 409 : 403, eligibility.message);
    if (1 + values.familySeats > snapshot.dinner.guest_capacity - snapshot.seatsTaken) throw failure(409, 'There are not enough seats for you and your family. Choose a smaller party or another dinner.');
    await notifications.ensureTracking(client, snapshot.dinner);
    const row = await repository.saveRegistration(client, studentId, dinnerId, values);
    if (!row) throw failure(409, "You're already registered for this dinner.");
    return { registration: { id: row.id, dinnerId, status: row.status, familySeats: row.family_seats, seatsReserved: 1 + row.family_seats } };
  });
}

module.exports = { validateReservation, noShowRestriction, eligibilityFor, getRegistrationContext, registerForDinner };
