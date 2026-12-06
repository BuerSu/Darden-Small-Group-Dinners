-- Story: a student browses upcoming dinners with open seats, hosted by someone else.
-- Read-only. This is the same query the backend runs in
-- backend/src/repositories/dinners.repository.js, where $1 is the signed-in
-- student's profile id and $2 is the row limit.
--
-- To try it in the Supabase SQL editor, replace the student id below with a
-- real dinner_app.profiles id (or leave the zero UUID to see every dinner as a
-- student who has not signed up for anything).
--
-- Needs migration 002 (separate address columns). The backend service
-- (dinners.service.js) sends street_number and unit only to signed-up guests;
-- everyone else sees street name, city, state and ZIP.

WITH params AS (
  SELECT '00000000-0000-0000-0000-000000000000'::uuid AS student_id,
         200 AS row_limit
)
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
       GREATEST(d.guest_capacity - COALESCE(taken.seats, 0), 0)::int AS seats_left,
       EXISTS (
         SELECT 1 FROM dinner_app.registrations mine
         WHERE mine.dinner_id = d.id AND mine.student_id = p.student_id AND mine.status = 'reserved'
       ) AS is_registered
FROM dinner_app.dinners d
CROSS JOIN params p
LEFT JOIN LATERAL (
  -- A reservation uses one seat for the student plus one per family seat.
  SELECT SUM(1 + r.family_seats) AS seats
  FROM dinner_app.registrations r
  WHERE r.dinner_id = d.id AND r.status = 'reserved'
) taken ON true
WHERE d.status = 'open'
  AND d.host_id <> p.student_id  -- leave out the student's own dinners
  AND d.starts_at > now()
  AND d.signup_deadline > now()
ORDER BY d.starts_at, d.id
LIMIT (SELECT row_limit FROM params);
