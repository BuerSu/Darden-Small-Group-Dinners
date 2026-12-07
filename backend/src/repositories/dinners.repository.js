/* Parameterized SQL for dinners. No business decisions here — only data access. */
const db = require('../config/database');

// Open dinners that start in the future and still accept sign-ups, soonest first.
// Dinners the signed-in student hosts are left out: browsing is for joining other people's dinners.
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
    AND d.host_id <> $1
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
         COALESCE(taken.seats, 0)::int AS seats_taken,
         COALESCE(taken.cancellations, 0)::int AS cancelled_registrations
  FROM dinner_app.dinners d
  LEFT JOIN LATERAL (
    SELECT SUM(1 + r.family_seats) FILTER (WHERE r.status = 'reserved') AS seats,
           count(*) FILTER (WHERE r.status = 'cancelled') AS cancellations
    FROM dinner_app.registrations r
    WHERE r.dinner_id = d.id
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

const FIND_DINNER_SQL = `
  SELECT d.*,
         (d.host_id = $2) AS is_host,
         EXISTS (
           SELECT 1 FROM dinner_app.registrations mine
           WHERE mine.dinner_id = d.id AND mine.student_id = $2 AND mine.status <> 'cancelled'
         ) AS is_registered
  FROM dinner_app.dinners d
  WHERE d.id = $1`;

async function findDinnerById(dinnerId, studentId) {
  const { rows } = await db.query(FIND_DINNER_SQL, [dinnerId, studentId]);
  return rows[0] || null;
}

// Every registration for a dinner, with the guest's name and dietary flags.
// The service decides which of these fields the caller is allowed to see.
const ROSTER_SQL = `
  SELECT r.id, r.student_id, r.status, r.family_seats,
         r.dietary_notes, r.family_dietary_notes, r.created_at, r.status_changed_at,
         p.full_name,
         dp.is_vegan, dp.is_vegetarian, dp.is_pescatarian,
         dp.has_nut_allergy, dp.has_dairy_allergy, dp.has_gluten_restriction,
         dp.other_notes
  FROM dinner_app.registrations r
  JOIN dinner_app.profiles p ON p.id = r.student_id
  LEFT JOIN dinner_app.dietary_preferences dp ON dp.profile_id = r.student_id
  WHERE r.dinner_id = $1
  ORDER BY r.created_at, r.id`;

async function findRoster(dinnerId) {
  const { rows } = await db.query(ROSTER_SQL, [dinnerId]);
  return rows;
}

// One new dinner. Migration 002 says new writes must fill BOTH the split
// address columns and the deprecated `address` column until migration 003
// drops it, so `address` is written here from the same parts.
const INSERT_DINNER_SQL = `
  INSERT INTO dinner_app.dinners
    (host_id, title, topic_category, description, address,
     street_number, street_name, unit, city, state, zip,
     starts_at, ends_at, signup_deadline, guest_capacity, status)
  VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, 'open')
  RETURNING *`;

async function insertDinner(hostId, values) {
  const { rows } = await db.query(INSERT_DINNER_SQL, [
    hostId, values.title, values.topic_category, values.description, values.address,
    values.street_number, values.street_name, values.unit, values.city, values.state, values.zip,
    values.starts_at, values.ends_at, values.signup_deadline, values.guest_capacity
  ]);
  return rows[0];
}

async function hostProfileExists(hostId) {
  const { rows } = await db.query('SELECT 1 FROM dinner_app.profiles WHERE id = $1', [hostId]);
  return rows.length > 0;
}

module.exports = { findAvailableDinners, findDinnersHostedBy, findDinnerById, findRoster, insertDinner, hostProfileExists };
