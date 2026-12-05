/* Business rules for browsing dinners: what a student may see and how seats are counted. */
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
    location: formatLocation(row, row.is_host || row.is_registered),
    startsAt: row.starts_at.toISOString(),
    endsAt: row.ends_at.toISOString(),
    signupDeadline: row.signup_deadline.toISOString(),
    capacity: row.guest_capacity,
    seatsTaken: row.seats_taken,
    seatsLeft,
    isFull: seatsLeft === 0,
    isHost: row.is_host,
    isRegistered: row.is_registered
  };
}

async function listAvailableDinners(studentId) {
  const rows = await dinnersRepository.findAvailableDinners(studentId, MAX_BROWSE_RESULTS);
  return rows.map(toBrowseDinner);
}

function listTopicCategories() {
  return [...TOPIC_CATEGORIES];
}

module.exports = { listAvailableDinners, listTopicCategories, formatLocation };
