-- OPTIONAL sample data for the Browse dinners page. Run once in the Supabase SQL editor
-- when every dinner in the database is in the past and the page shows no results.
-- Needs migration 002 (separate address columns). Adds four open dinners 1–4 weeks
-- from now, hosted by the profile that created the earliest existing dinner.
-- Addresses are fictional. Delete them later with:
--   DELETE FROM dinner_app.dinners WHERE description LIKE '[sample]%';

BEGIN;

WITH host AS (
  SELECT host_id AS id FROM dinner_app.dinners ORDER BY created_at LIMIT 1
)
INSERT INTO dinner_app.dinners
  (host_id, title, topic_category, description,
   street_number, street_name, unit, city, state, zip, address,
   starts_at, ends_at, signup_deadline, guest_capacity)
SELECT host.id, s.title, s.topic_category, '[sample] ' || s.description,
       s.street_number, s.street_name, s.unit, s.city, 'VA', s.zip,
       -- Deprecated column, still required until migration 003.
       concat_ws(', ', concat_ws(' ', nullif(s.street_number, ''), s.street_name), nullif(s.unit, ''), s.city, 'VA ' || s.zip),
       s.starts_at, s.starts_at + interval '2 hours', s.starts_at - interval '2 days', s.guest_capacity
FROM host
CROSS JOIN (VALUES
  ('Tech & Strategy Career Paths', 'Career & Professional Life',
   'Compare paths into tech strategy roles and share recruiting stories.',
   '101', 'Sample Lane', 'Apt 2', 'Charlottesville', '22903', date_trunc('day', now()) + interval '7 days 23 hours', 6),
  ('Navigating Case Method & Cold Calls', 'Darden & MBA Life',
   'Swap tips for preparing cases and staying calm on a cold call.',
   '202', 'Example Road', '', 'Charlottesville', '22903', date_trunc('day', now()) + interval '10 days 22 hours 30 minutes', 5),
  ('International Student Connections', 'Culture & Global Perspectives',
   'Meet classmates from around the world and talk about settling into Charlottesville.',
   '303', 'Demo Court', 'Unit 5', 'Charlottesville', '22901', date_trunc('day', now()) + interval '14 days 23 hours 30 minutes', 6),
  ('Family Life During the MBA', 'Personal Life & Wellbeing',
   'An informal dinner for partners and parents balancing family life with the MBA.',
   '404', 'Placeholder Avenue', '', 'Charlottesville', '22903', date_trunc('day', now()) + interval '28 days 21 hours 30 minutes', 6)
) AS s(title, topic_category, description, street_number, street_name, unit, city, zip, starts_at, guest_capacity);

COMMIT;
