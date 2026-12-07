/* Durable notifications use the existing dinner_updates and email_outbox tables. */
const db = require('../config/database');
async function findTrackingIds() {
  return (await db.query(`SELECT d.id FROM dinner_app.dinners d
    WHERE d.status <> 'completed'
      AND EXISTS (SELECT 1 FROM dinner_app.registrations r WHERE r.dinner_id = d.id AND r.status = 'reserved')
    ORDER BY d.id`)).rows;
}
async function lockDinner(client, id) {
  return (await client.query('SELECT * FROM dinner_app.dinners WHERE id = $1 FOR UPDATE', [id])).rows[0];
}
async function latestUpdate(client, dinnerId) {
  return (await client.query(`SELECT id, body, created_at, kind FROM dinner_app.dinner_updates
    WHERE dinner_id = $1 AND kind IN ('details_changed', 'cancelled') ORDER BY created_at DESC, id DESC LIMIT 1`, [dinnerId])).rows[0];
}
async function findRecipients(client, dinnerId) {
  return (await client.query(`SELECT student_id, status_changed_at FROM dinner_app.registrations
    WHERE dinner_id = $1 AND status = 'reserved'`, [dinnerId])).rows;
}
async function insertUpdate(client, dinnerId, kind, body, createdAt) {
  return (await client.query(`INSERT INTO dinner_app.dinner_updates (dinner_id, kind, body, created_at)
    VALUES ($1, $2, $3, COALESCE($4::timestamptz, clock_timestamp())) RETURNING id`, [dinnerId, kind, body, createdAt])).rows[0].id;
}
async function enqueue(client, updateId, recipientId) {
  await client.query(`INSERT INTO dinner_app.email_outbox (update_id, recipient_id) VALUES ($1, $2)
    ON CONFLICT (update_id, recipient_id) DO NOTHING`, [updateId, recipientId]);
}
async function guestName(client, studentId) {
  return (await client.query('SELECT full_name FROM dinner_app.profiles WHERE id = $1', [studentId])).rows[0]?.full_name || 'A guest';
}
async function claim(client, token) {
  const row = (await client.query(`SELECT id FROM dinner_app.email_outbox WHERE sent_at IS NULL
    AND available_at <= now() AND (lease_until IS NULL OR lease_until <= now())
    ORDER BY available_at, id FOR UPDATE SKIP LOCKED LIMIT 1`)).rows[0];
  if (!row) return null;
  return (await client.query(`UPDATE dinner_app.email_outbox SET lease_token = $2, lease_until = now() + interval '5 minutes',
    attempt_count = attempt_count + 1 WHERE id = $1 RETURNING id, lease_token, attempt_count`, [row.id, token])).rows[0];
}
async function delivery(id) {
  return (await db.query(`SELECT o.id, o.recipient_id, u.email, u.email_confirmed_at, p.full_name,
    n.id AS update_id, n.kind, n.body, n.created_at AS notice_created_at, n.dinner_id,
    latest.id AS latest_update_id, d.host_id, d.title, d.topic_category, d.description, d.arrival_instructions,
    d.street_number, d.street_name, d.unit, d.city, d.state, d.zip,
    d.starts_at, d.ends_at, d.signup_deadline, d.guest_capacity, d.status AS dinner_status,
    r.status_changed_at AS booked_at,
    r.status AS registration_status FROM dinner_app.email_outbox o
    JOIN dinner_app.dinner_updates n ON n.id = o.update_id
    JOIN dinner_app.dinners d ON d.id = n.dinner_id
    LEFT JOIN LATERAL (SELECT id FROM dinner_app.dinner_updates WHERE dinner_id = d.id
      AND kind IN ('details_changed', 'cancelled') ORDER BY created_at DESC, id DESC LIMIT 1) latest ON true
    JOIN dinner_app.profiles p ON p.id = o.recipient_id JOIN auth.users u ON u.id = p.id
    LEFT JOIN dinner_app.registrations r ON r.dinner_id = d.id AND r.student_id = p.id
    WHERE o.id = $1`, [id])).rows[0];
}
async function finish(id, token, error = null) {
  await db.query(`UPDATE dinner_app.email_outbox SET sent_at = now(), lease_until = NULL, lease_token = NULL, last_error = $3
    WHERE id = $1 AND lease_token = $2`, [id, token, error]);
}
async function retry(id, token, delaySeconds) {
  await db.query(`UPDATE dinner_app.email_outbox SET lease_until = NULL, lease_token = NULL,
    last_error = 'SMTP delivery failed; retry scheduled', available_at = now() + $3 * interval '1 second'
    WHERE id = $1 AND lease_token = $2`, [id, token, delaySeconds]);
}
module.exports = { findTrackingIds, lockDinner, latestUpdate, findRecipients, insertUpdate, enqueue, guestName, claim, delivery, finish, retry };
