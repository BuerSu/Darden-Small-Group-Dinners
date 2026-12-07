/* Business rules for browsing dinners: what a student may see and how seats are counted. */
const { createHash } = require('node:crypto');
const dinnersRepository = require('../repositories/dinners.repository');

const MAX_BROWSE_RESULTS = 200;

// Every dinner topic, in display order. Hosts pick the dinner's main focus.
// Must match the topic_category CHECK on dinner_app.dinners (migration 004)
// and the create page's options; a test checks the create page.
const TOPIC_CATEGORIES = [
  'Career & Professional Life',
  'Darden & MBA Life',
  'Ideas, Books & Current Events',
  'Culture & Global Perspectives',
  'Hobbies & Interests',
  'Personal Life & Wellbeing',
  'Other'
];

function listTopicCategories() {
  return [...TOPIC_CATEGORIES];
}

// Browsing students see street name, city, state and ZIP: "Main St, Charlottesville, VA 22903".
// The host and signed-up guests also see the street number and unit:
// "123 Main St, Apt 4B, Charlottesville, VA 22903".
function formatLocation(row, includePrivateParts) {
  const street = includePrivateParts ? [row.street_number, row.street_name].filter(Boolean).join(' ') : row.street_name;
  const unit = includePrivateParts ? row.unit : '';
  return [street, unit, row.city, `${row.state} ${row.zip}`].filter(Boolean).join(', ');
}

// Only fields a browsing student needs. Host identity and arrival instructions stay private.
function toBrowseDinner(row) {
  const seatsLeft = Math.max(row.guest_capacity - row.seats_taken, 0);
  return {
    id: row.id,
    title: row.title,
    category: row.topic_category,
    description: row.description,
    location: formatLocation(row, row.is_registered),
    startsAt: row.starts_at.toISOString(),
    endsAt: row.ends_at.toISOString(),
    signupDeadline: row.signup_deadline.toISOString(),
    capacity: row.guest_capacity,
    seatsTaken: row.seats_taken,
    seatsLeft,
    isFull: seatsLeft === 0,
    isRegistered: row.is_registered
  };
}

async function listAvailableDinners(studentId) {
  const rows = await dinnersRepository.findAvailableDinners(studentId, MAX_BROWSE_RESULTS);
  return rows.map(toBrowseDinner);
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function fail(status, message) {
  const error = new Error(message);
  error.status = status;
  return error;
}

/* ---- Dinner details (GET /api/dinners/:id) ---- */

// Nicknames are generated on the server from the registration id, so a guest
// can never be identified from a nickname and two guests never share one.
const NICKNAME_FIRST = ['Sunny', 'Curious', 'Calm', 'Thoughtful', 'Friendly', 'Brave'];
const NICKNAME_SECOND = ['Owl', 'Bee', 'Otter', 'Fox', 'Panda', 'Turtle'];

function nicknameFor(registrationId) {
  const n = createHash('sha256').update(String(registrationId)).digest().readUInt32BE(0);
  return `${NICKNAME_FIRST[n % NICKNAME_FIRST.length]} ${NICKNAME_SECOND[Math.floor(n / NICKNAME_FIRST.length) % NICKNAME_SECOND.length]}`;
}

const DIET_LABELS = {
  is_vegan: 'Vegan',
  is_vegetarian: 'Vegetarian',
  is_pescatarian: 'Pescatarian',
  has_nut_allergy: 'Nut allergy',
  has_dairy_allergy: 'Dairy allergy',
  has_gluten_restriction: 'Gluten restriction'
};

// One guest's dietary labels, from their saved preferences plus what they
// wrote on this registration. Returns [] when nothing is recorded.
function guestDietLabels(row) {
  const labels = Object.keys(DIET_LABELS).filter(key => row[key]).map(key => DIET_LABELS[key]);
  if (row.other_notes) labels.push(row.other_notes);
  if (row.dietary_notes) labels.push(row.dietary_notes);
  return [...new Set(labels)];
}

const ATTENDANCE_LABELS = { attended: 'present', no_show: 'absent', excused: 'excused' };

async function getDinnerDetails(studentId, dinnerId) {
  if (!UUID_RE.test(dinnerId || '')) throw fail(404, 'This dinner was not found.');
  const dinner = await dinnersRepository.findDinnerById(dinnerId, studentId);
  // Hosts and signed-up guests may see the details. Anyone else gets the
  // same "not found" answer, so the endpoint never confirms a dinner exists.
  if (!dinner || (!dinner.is_host && !dinner.is_registered)) throw fail(404, 'This dinner was not found.');
  const isHost = Boolean(dinner.is_host);
  const rows = await dinnersRepository.findRoster(dinnerId);
  const active = rows.filter(row => row.status !== 'cancelled');
  const usedNicknames = new Map();
  const participants = active.map(row => {
    const base = nicknameFor(row.id);
    const count = (usedNicknames.get(base) || 0) + 1;
    usedNicknames.set(base, count);
    const nickname = count === 1 ? base : `${base} ${count}`;
    const dietLabels = guestDietLabels(row);
    const plusOneDiet = row.family_dietary_notes || 'Not provided';
    return {
      id: row.id,
      // Real names are for the host only. Everyone else sees the nickname.
      ...(isHost ? { name: row.full_name } : {}),
      nickname,
      diet: dietLabels.join(' · ') || 'None',
      plusOne: row.family_seats > 0,
      familySeats: row.family_seats,
      plusOneDiet
    };
  });
  const attendance = Object.fromEntries(
    active.filter(row => row.status in ATTENDANCE_LABELS).map(row => [row.id, ATTENDANCE_LABELS[row.status]])
  );
  const seatsTaken = active.reduce((total, row) => total + 1 + row.family_seats, 0);
  const dietaryLabels = [...new Set(participants.flatMap(participant => {
    const labels = participant.diet === 'None' ? [] : participant.diet.split(' · ');
    if (participant.plusOneDiet && participant.plusOneDiet !== 'Not provided' && participant.plusOneDiet !== 'None') {
      labels.push(participant.plusOneDiet);
    }
    return labels;
  }))];
  return {
    id: dinner.id,
    title: dinner.title,
    category: dinner.topic_category,
    description: dinner.description,
    // Same split as browse: the host and signed-up guests see the street
    // number and unit; the details endpoint only serves those two groups.
    location: formatLocation(dinner, true),
    startsAt: dinner.starts_at.toISOString(),
    endsAt: dinner.ends_at.toISOString(),
    signupDeadline: dinner.signup_deadline.toISOString(),
    capacity: dinner.guest_capacity,
    seatsTaken,
    seatsLeft: Math.max(dinner.guest_capacity - seatsTaken, 0),
    isFull: seatsTaken >= dinner.guest_capacity,
    isHost,
    isRegistered: Boolean(dinner.is_registered),
    status: dinner.status,
    cancelled: dinner.status === 'cancelled',
    participants,
    attendance,
    dietarySummary: dietaryLabels.length ? dietaryLabels.join(' · ') : 'No dietary restrictions reported.',
    cancellationCount: rows.length - active.length,
    ...(isHost ? { cancelledRegistrations: rows.filter(r => r.status === 'cancelled').map(r => ({
      name: r.full_name, seatsReleased: 1 + r.family_seats,
      cancelledAt: r.status_changed_at ? r.status_changed_at.toISOString() : null
    })) } : {})
  };
}

/* ---- Creating a dinner (POST /api/dinners) ---- */

// Categories are TOPIC_CATEGORIES above: exactly what the create form offers
// and what the database CHECK allows. No mapping: the validated form value
// is stored as-is.

const STATE_RE = /^[A-Z]{2}$/;
const ZIP_RE = /^[0-9]{5}(-[0-9]{4})?$/;

function text(value, max) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= max ? value.trim() : null;
}

// Server-side copy of the create form's rules. The browser checks these too,
// but browser checks can be bypassed, so the server re-checks everything.
// `now` is injectable so tests can use a fixed clock.
function validateCreateDinner(input, now = new Date()) {
  if (!input || typeof input !== 'object') throw fail(400, 'Enter the dinner details.');
  const title = text(input.title, 200);
  if (!title) throw fail(400, 'Enter a discussion theme of up to 200 characters.');
  if (!TOPIC_CATEGORIES.includes(input.category)) throw fail(400, 'Choose a topic category.');
  const description = text(input.description, 5000);
  if (!description) throw fail(400, 'Enter a dinner description of up to 5000 characters.');
  const startsAt = new Date(input.startsAt);
  if (!Number.isFinite(startsAt.getTime())) throw fail(400, 'Choose a date and time.');
  // The form sends an Eastern wall-clock time converted to UTC. The UTC
  // offset from Eastern is always a whole number of hours, so the UTC minutes
  // are the Eastern minutes: a 15-minute increment survives the conversion.
  // (Times that do not exist, e.g. the spring-forward hour, are already
  // rejected by the form's conversion and would fail the future check here.)
  if (startsAt.getTime() <= now.getTime() || startsAt.getUTCMinutes() % 15 !== 0) {
    throw fail(400, 'Choose a future date and a time in 15-minute increments.');
  }
  const streetNumber = text(input.streetNumber, 20);
  const streetName = text(input.streetName, 200);
  const unit = typeof input.unit === 'string' ? input.unit.trim() : '';
  const city = text(input.city, 100);
  const state = typeof input.state === 'string' ? input.state.trim().toUpperCase() : '';
  const zip = typeof input.zip === 'string' ? input.zip.trim() : '';
  if (unit.length > 50) throw fail(400, 'The apartment or suite must be up to 50 characters.');
  if (!streetNumber || !streetName || !city || !STATE_RE.test(state) || !ZIP_RE.test(zip)) {
    throw fail(400, 'Enter a street number, street name, city, two-letter state, and valid ZIP code.');
  }
  if (!Number.isInteger(input.capacity) || input.capacity < 3 || input.capacity > 10) {
    throw fail(400, 'Capacity must be a whole number between 3 and 10 guests.');
  }
  const endsAt = new Date(startsAt.getTime() + 2 * 60 * 60 * 1000);
  const signupDeadline = new Date(startsAt.getTime() - 24 * 60 * 60 * 1000);
  return {
    title,
    topic_category: input.category,
    description,
    // Deprecated single-text column, still written until migration 003 drops it.
    address: [[streetNumber, streetName].join(' '), unit, city, `${state} ${zip}`].filter(Boolean).join(', '),
    street_number: streetNumber,
    street_name: streetName,
    unit,
    city,
    state,
    zip,
    starts_at: startsAt,
    ends_at: endsAt,
    signup_deadline: signupDeadline,
    guest_capacity: input.capacity
  };
}

function toCreatedDinner(row) {
  const seatsTaken = 0;
  return {
    id: row.id,
    title: row.title,
    category: row.topic_category,
    description: row.description,
    location: formatLocation(row, true),
    startsAt: row.starts_at.toISOString(),
    endsAt: row.ends_at.toISOString(),
    signupDeadline: row.signup_deadline.toISOString(),
    capacity: row.guest_capacity,
    seatsTaken,
    seatsLeft: row.guest_capacity,
    isFull: false,
    isHost: true,
    isRegistered: false,
    status: row.status
  };
}

async function createDinner(hostId, input, now = new Date()) {
  const values = validateCreateDinner(input, now);
  // dinner_app.dinners.host_id references profiles: without a profile row the
  // insert would fail with a database error, so check first and say so plainly.
  if (!await dinnersRepository.hostProfileExists(hostId)) {
    throw fail(403, 'Your student profile was not found. Sign in with a Darden account that has a profile.');
  }
  const row = await dinnersRepository.insertDinner(hostId, values);
  return toCreatedDinner(row);
}

module.exports = { listAvailableDinners, listTopicCategories, formatLocation, validateCreateDinner, createDinner, getDinnerDetails };
