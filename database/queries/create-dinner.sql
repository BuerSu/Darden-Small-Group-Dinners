-- Create-a-dinner: the SQL behind POST /api/dinners.
--
-- HOW TO USE THIS FILE
--   * Paste it into the Supabase dashboard SQL editor and run it to prove
--     the insert works against your live schema. Replace the example host id
--     in step 1 with a real id from dinner_app.profiles first.
--   * The app itself does NOT run this file. The Node backend runs the
--     parameterised version in step 4 (backend/src/repositories/
--     dinners.repository.js), with the values supplied by the form.
--   * Prerequisite: the dinner_app schema is already in Supabase (PR #17
--     schema + migration 002 split-address columns). This file creates no
--     tables. If migration 003 has already dropped the `address` column,
--     remove `address` from the INSERT column/value lists in steps 3 and 4.
--
-- STEP 1 — find a real host id (the insert fails without a profiles row).
-- Run this, copy one id, and paste it where 'HOST_ID_HERE' appears below.
SELECT id FROM dinner_app.profiles LIMIT 5;

-- STEP 2 — confirm that host exists (expect 1 row).
SELECT 1 FROM dinner_app.profiles WHERE id = 'HOST_ID_HERE';

-- STEP 3 — insert one dinner (example values; edit them to test your own).
-- The category must be one of the database CHECK list:
--   'Career & Professional Life', 'Darden & MBA Life',
--   'Ideas, Books & Current Events', 'Culture & Global Perspectives',
--   'Interests', 'Life & Connection', 'Other'
-- ends_at is starts_at + 2 hours; signup_deadline is starts_at - 24 hours.
-- status is 'open' so the dinner shows on the browse page.
INSERT INTO dinner_app.dinners
  (host_id, title, topic_category, description, address,
   street_number, street_name, unit, city, state, zip,
   starts_at, ends_at, signup_deadline, guest_capacity, status)
VALUES
  ('HOST_ID_HERE',
   'Summer Internship Stories',
   'Career & Professional Life',
   'Share internship experiences and lessons.',
   '123 Main St, Apt 4B, Charlottesville, VA 22903',
   '123', 'Main St', 'Apt 4B', 'Charlottesville', 'VA', '22903',
   '2027-01-15T19:00:00-05:00',
   '2027-01-15T21:00:00-05:00',
   '2027-01-14T19:00:00-05:00',
   6,
   'open')
RETURNING id, title, topic_category, status, starts_at;

-- STEP 4 — verify it is there (replace the id with the one RETURNING gave).
SELECT id, host_id, title, topic_category, street_number, street_name,
       unit, city, state, zip, starts_at, ends_at, signup_deadline,
       guest_capacity, status
  FROM dinner_app.dinners
 WHERE id = 'NEW_DINNER_ID_HERE';

-- STEP 5 — the exact query the Node backend runs (for reference only;
-- the SQL editor cannot run $1, $2 placeholders — the pg driver fills
-- them in from the form, which is also what stops SQL injection).
--   INSERT INTO dinner_app.dinners
--     (host_id, title, topic_category, description, address,
--      street_number, street_name, unit, city, state, zip,
--      starts_at, ends_at, signup_deadline, guest_capacity, status)
--   VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, 'open')
--   RETURNING *;
--   $1 = signed-in user's id (from auth, never from the form)
--   $2..$15 = title, topic_category, description, address (joined text),
--   street_number, street_name, unit, city, state, zip,
--   starts_at, ends_at, signup_deadline, guest_capacity
