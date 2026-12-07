/* Data access only. The service supplies the transaction and applies the rules. */
async function loadSnapshot(client, studentId, dinnerId, lock = false, now = new Date()) {
  // Match v2's booking lock order: dinner first, then the student's profile.
  const dinner = (await client.query(`SELECT * FROM dinner_app.dinners WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [dinnerId])).rows[0];
  if (!dinner) return { dinner: null };
  const profile = (await client.query(`SELECT id, account_status, suspended_until FROM dinner_app.profiles WHERE id = $1${lock ? ' FOR UPDATE' : ''}`, [studentId])).rows[0];
  if (!profile) return { dinner, profile: null };
  const registration = (await client.query('SELECT id, status, family_seats FROM dinner_app.registrations WHERE dinner_id = $1 AND student_id = $2', [dinnerId, studentId])).rows[0];
  const counts = (await client.query(`SELECT
    (SELECT count(*)::int FROM dinner_app.dinners WHERE host_id = $1 AND status = 'completed' AND ends_at <= $2) AS hosted,
    count(*) FILTER (WHERE r.status = 'attended' AND d.status = 'completed' AND d.ends_at <= $2)::int AS attended,
    count(*) FILTER (WHERE r.status = 'reserved' AND d.status <> 'cancelled')::int AS pending
    FROM dinner_app.registrations r JOIN dinner_app.dinners d ON d.id = r.dinner_id
    WHERE r.student_id = $1`, [studentId, now])).rows[0];
  const seatsTaken = (await client.query(`SELECT COALESCE(sum(1 + family_seats), 0)::int AS seats
    FROM dinner_app.registrations WHERE dinner_id = $1 AND status <> 'cancelled'`, [dinnerId])).rows[0].seats;
  const noShows = (await client.query(`SELECT r.status_changed_at FROM dinner_app.registrations r
    JOIN dinner_app.dinners d ON d.id = r.dinner_id
    WHERE r.student_id = $1 AND r.status = 'no_show' AND d.status = 'completed'
    ORDER BY r.status_changed_at, r.id`, [studentId])).rows;
  return { dinner, profile, registration, counts, seatsTaken, noShows };
}

async function saveRegistration(client, studentId, dinnerId, values) {
  const { rows } = await client.query(`INSERT INTO dinner_app.registrations
    (dinner_id, student_id, family_seats, dietary_notes, family_dietary_notes, status_changed_at)
    VALUES ($1, $2, $3, $4, $5, clock_timestamp())
    ON CONFLICT (dinner_id, student_id) DO UPDATE SET status = 'reserved',
      family_seats = EXCLUDED.family_seats, dietary_notes = EXCLUDED.dietary_notes,
      family_dietary_notes = EXCLUDED.family_dietary_notes, status_changed_at = clock_timestamp()
    WHERE dinner_app.registrations.status = 'cancelled'
    RETURNING id, family_seats, status`, [dinnerId, studentId, values.familySeats, values.dietaryNotes, values.familyDietaryNotes]);
  return rows[0];
}

module.exports = { loadSnapshot, saveRegistration };
