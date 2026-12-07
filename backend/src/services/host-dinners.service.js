/* Business rules for the host dashboard: which dinners are upcoming and which are past. */
const dinnersRepository = require('../repositories/dinners.repository');
const { formatLocation } = require('./dinners.service');

const MAX_HOSTED_RESULTS = 500;

// A dinner is past once it is cancelled or completed, or once its end time has passed.
function isPast(row, now) {
  return row.status === 'cancelled' || row.status === 'completed' || row.ends_at <= now;
}

// The host sees their own full address, including street number and unit.
function toHostedDinner(row, now) {
  return {
    id: row.id,
    title: row.title,
    category: row.topic_category,
    location: formatLocation(row, true),
    startsAt: row.starts_at.toISOString(),
    endsAt: row.ends_at.toISOString(),
    capacity: row.guest_capacity,
    seatsTaken: row.seats_taken,
    cancellationCount: row.cancelled_registrations || 0,
    status: row.status,
    // What the dashboard badge says for a past dinner.
    outcome: !isPast(row, now) ? null : row.status === 'cancelled' ? 'Cancelled' : 'Completed'
  };
}

// Upcoming dinners soonest first; past dinners most recent first.
async function listHostedDinners(hostId, now = new Date()) {
  const rows = await dinnersRepository.findDinnersHostedBy(hostId, MAX_HOSTED_RESULTS);
  const upcoming = rows.filter(row => !isPast(row, now)).sort((a, b) => a.starts_at - b.starts_at);
  const past = rows.filter(row => isPast(row, now)).sort((a, b) => b.starts_at - a.starts_at);
  return {
    upcoming: upcoming.map(row => toHostedDinner(row, now)),
    past: past.map(row => toHostedDinner(row, now))
  };
}

module.exports = { listHostedDinners };
