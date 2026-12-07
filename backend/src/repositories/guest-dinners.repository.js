/* Data access for the current student's own bookings; no browser-supplied identity. */
const db = require('../config/database');
const COLUMNS = `d.id, d.host_id, d.title, d.topic_category, d.description, d.arrival_instructions,
  d.street_number, d.street_name, d.unit, d.city, d.state, d.zip,
  d.starts_at, d.ends_at, d.signup_deadline, d.guest_capacity, d.status,
  d.created_at AS dinner_created_at, d.updated_at,
  r.id AS registration_id, r.status AS registration_status, r.family_seats,
  r.created_at AS registered_at, r.status_changed_at,
  notice.body AS notice_body, notice.created_at AS notice_at, notice.kind AS notice_kind`;
const JOINS = `FROM dinner_app.registrations r JOIN dinner_app.dinners d ON d.id = r.dinner_id
  LEFT JOIN LATERAL (SELECT body, created_at, kind FROM dinner_app.dinner_updates
    WHERE dinner_id = d.id AND kind IN ('details_changed', 'cancelled')
    ORDER BY created_at DESC, id DESC LIMIT 1) notice ON true`;

async function findGuestDinners(studentId) {
  const { rows } = await db.query(`SELECT ${COLUMNS} ${JOINS}
    WHERE r.student_id = $1 AND d.host_id <> $1 ORDER BY d.starts_at DESC, d.id`, [studentId]);
  return rows;
}
async function findGuestDinner(client, studentId, dinnerId, lock = false) {
  if (lock) {
    // Same lock order as registration: dinner, then student profile, then registration.
    await client.query('SELECT id FROM dinner_app.dinners WHERE id = $1 FOR UPDATE', [dinnerId]);
    await client.query('SELECT id FROM dinner_app.profiles WHERE id = $1 FOR UPDATE', [studentId]);
  }
  const { rows } = await client.query(`SELECT ${COLUMNS} ${JOINS}
    WHERE r.student_id = $1 AND d.id = $2 AND d.host_id <> $1${lock ? ' FOR UPDATE OF r' : ''}`, [studentId, dinnerId]);
  return rows[0];
}
async function findSignups(client, dinnerId) {
  const { rows } = await client.query(`SELECT status, family_seats FROM dinner_app.registrations
    WHERE dinner_id = $1`, [dinnerId]);
  return rows;
}
async function cancelRegistration(client, studentId, dinnerId) {
  const { rows } = await client.query(`UPDATE dinner_app.registrations SET status = 'cancelled', status_changed_at = now()
    WHERE student_id = $1 AND dinner_id = $2 AND status = 'reserved' RETURNING id`, [studentId, dinnerId]);
  return rows[0];
}
module.exports = { findGuestDinners, findGuestDinner, findSignups, cancelRegistration };
