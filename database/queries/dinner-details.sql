-- Dinner details: the SQL behind GET /api/dinners/:id.
--
-- HOW TO USE THIS FILE
--   * Paste it into the Supabase dashboard SQL editor and run it to prove
--     the queries work against your live schema. Replace 'DINNER_ID_HERE'
--     with a real dinner id and 'STUDENT_ID_HERE' with a real profiles id
--     first (steps 1–2 find ones you can use).
--   * The app itself does NOT run this file. The Node backend runs the
--     parameterised versions in step 5 (backend/src/repositories/
--     dinners.repository.js), with the values supplied by the URL and auth.
--   * Prerequisite: the dinner_app schema is already in Supabase (PR #17
--     schema + migration 002 split-address columns). This file creates no
--     tables.
--
-- STEP 1 — find a real dinner id and a real student id to test with.
SELECT id, title, status FROM dinner_app.dinners ORDER BY starts_at LIMIT 5;
SELECT id FROM dinner_app.profiles LIMIT 5;

-- STEP 2 — who is allowed to see this dinner? (the API's access rule)
-- A dinner's details are shown only to its host or a signed-up guest.
-- Anyone else gets the same "not found" answer as a bad id, so the query
-- never confirms that a dinner exists. Expect is_host / is_registered
-- to be true for at least one of the two when you test with the host's id
-- or a registered guest's id.
SELECT d.id,
       (d.host_id = 'STUDENT_ID_HERE') AS is_host,
       EXISTS (
         SELECT 1 FROM dinner_app.registrations mine
         WHERE mine.dinner_id = d.id
           AND mine.student_id = 'STUDENT_ID_HERE'
           AND mine.status = 'reserved'
       ) AS is_registered
  FROM dinner_app.dinners d
 WHERE d.id = 'DINNER_ID_HERE';

-- STEP 3 — the dinner itself (one row).
SELECT id, host_id, title, topic_category, description,
       street_number, street_name, unit, city, state, zip,
       starts_at, ends_at, signup_deadline, guest_capacity, status
  FROM dinner_app.dinners
 WHERE id = 'DINNER_ID_HERE';

-- STEP 4 — the guest roster: every registration, with the guest's name
-- and dietary needs. Dietary needs come from two places: the guest's saved
-- preferences (dietary_preferences flags) and what they wrote on this
-- registration (registrations.dietary_notes / family_dietary_notes).
-- The API shows full_name ONLY to the host; other guests get a nickname
-- generated on the server instead — that filtering happens in the service
-- (backend/src/services/dinners.service.js), not in this query, because
-- SQL alone cannot decide who the caller is.
-- Attendance comes from registrations.status: 'attended' = present,
-- 'no_show' = absent, 'excused' = excused. Cancelled registrations are
-- excluded by the service; 'reserved' means signed up, not yet recorded.
SELECT r.id AS registration_id,
       r.student_id,
       r.status,
       r.family_seats,
       r.dietary_notes,
       r.family_dietary_notes,
       r.created_at,
       p.full_name,
       dp.is_vegan, dp.is_vegetarian, dp.is_pescatarian,
       dp.has_nut_allergy, dp.has_dairy_allergy, dp.has_gluten_restriction,
       dp.other_notes
  FROM dinner_app.registrations r
  JOIN dinner_app.profiles p ON p.id = r.student_id
  LEFT JOIN dinner_app.dietary_preferences dp ON dp.profile_id = r.student_id
 WHERE r.dinner_id = 'DINNER_ID_HERE'
 ORDER BY r.created_at, r.id;

-- STEP 5 — the exact queries the Node backend runs (for reference only;
-- the SQL editor cannot run $1, $2 placeholders — the pg driver fills
-- them in from the URL and auth, which is also what stops SQL injection).
--   -- Find one dinner + whether the caller is its host / registered guest:
--   SELECT d.*,
--          (d.host_id = $2) AS is_host,
--          EXISTS (
--            SELECT 1 FROM dinner_app.registrations mine
--            WHERE mine.dinner_id = d.id AND mine.student_id = $2
--              AND mine.status = 'reserved'
--          ) AS is_registered
--     FROM dinner_app.dinners d
--    WHERE d.id = $1;
--   -- $1 = dinner id from the URL, $2 = signed-in user's id (from auth)
--   -- Roster (same as step 4, with $1 = dinner id):
--   SELECT r.id, r.student_id, r.status, r.family_seats,
--          r.dietary_notes, r.family_dietary_notes, r.created_at,
--          p.full_name,
--          dp.is_vegan, dp.is_vegetarian, dp.is_pescatarian,
--          dp.has_nut_allergy, dp.has_dairy_allergy, dp.has_gluten_restriction,
--          dp.other_notes
--     FROM dinner_app.registrations r
--     JOIN dinner_app.profiles p ON p.id = r.student_id
--     LEFT JOIN dinner_app.dietary_preferences dp ON dp.profile_id = r.student_id
--    WHERE r.dinner_id = $1
--    ORDER BY r.created_at, r.id;
