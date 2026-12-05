/* Parameterized SQL for dinners. No business decisions here — only data access. */
const db = require('../config/database');

// Open dinners that start in the future and still accept sign-ups, soonest first.
// A reservation uses one seat for the student plus one for each family seat.
const AVAILABLE_DINNERS_SQL = `
  SELECT d.id,
         d.title,
         d.topic_category,
         d.description,
         d.street_number,
         d.street_name,
         d.unit,
         d.city,
         d.state,
         d.zip,
         d.starts_at,
         d.ends_at,
         d.signup_deadline,
         d.guest_capacity,
         COALESCE(taken.seats, 0)::int AS seats_taken,
         (d.host_id = $1) AS is_host,
         EXISTS (
           SELECT 1 FROM dinner_app.registrations mine
           WHERE mine.dinner_id = d.id AND mine.student_id = $1 AND mine.status = 'reserved'
         ) AS is_registered
  FROM dinner_app.dinners d
  LEFT JOIN LATERAL (
    SELECT SUM(1 + r.family_seats) AS seats
    FROM dinner_app.registrations r
    WHERE r.dinner_id = d.id AND r.status = 'reserved'
  ) taken ON true
  WHERE d.status = 'open'
    AND d.starts_at > now()
    AND d.signup_deadline > now()
  ORDER BY d.starts_at, d.id
  LIMIT $2`;

// Every dinner one host created, any status, newest first. Seats are counted the same way.
const HOSTED_DINNERS_SQL = `
  SELECT d.id,
         d.title,
         d.topic_category,
         d.street_number,
         d.street_name,
         d.unit,
         d.city,
         d.state,
         d.zip,
         d.starts_at,
         d.ends_at,
         d.guest_capacity,
         d.status,
         COALESCE(taken.seats, 0)::int AS seats_taken
  FROM dinner_app.dinners d
  LEFT JOIN LATERAL (
    SELECT SUM(1 + r.family_seats) AS seats
    FROM dinner_app.registrations r
    WHERE r.dinner_id = d.id AND r.status = 'reserved'
  ) taken ON true
  WHERE d.host_id = $1
  ORDER BY d.starts_at DESC, d.id
  LIMIT $2`;

async function findAvailableDinners(studentId, limit) {
  const { rows } = await db.query(AVAILABLE_DINNERS_SQL, [studentId, limit]);
  return rows;
}

async function findDinnersHostedBy(hostId, limit) {
  const { rows } = await db.query(HOSTED_DINNERS_SQL, [hostId, limit]);
  return rows;
}

module.exports = { findAvailableDinners, findDinnersHostedBy };
