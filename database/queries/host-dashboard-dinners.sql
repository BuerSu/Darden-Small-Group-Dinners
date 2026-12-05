-- Story: a host opens their dashboard and sees the dinners they host,
-- split into upcoming and past (completed or cancelled).
-- Read-only. This is the same query the backend runs in
-- backend/src/repositories/dinners.repository.js (findDinnersHostedBy), where $1
-- is the signed-in host's profile id and $2 is the row limit. The backend
-- service (host-dinners.service.js) decides upcoming vs past; this script
-- adds an is_past column so you can see the same split in the SQL editor.
--
-- To try it in the Supabase SQL editor, replace the host id below with a real
-- dinner_app.profiles id that hosts dinners (for example DEMO_HOST_ID from backend/.env).
--
-- Needs migration 002 (separate address columns).

WITH params AS (
  SELECT 'd4de0000-1000-4000-8000-000000000001'::uuid AS host_id,
         500 AS row_limit
)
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
       (d.status IN ('cancelled', 'completed') OR d.ends_at <= now()) AS is_past
FROM dinner_app.dinners d
CROSS JOIN params p
LEFT JOIN LATERAL (
  -- A reservation uses one seat for the student plus one per family seat.
  SELECT SUM(1 + r.family_seats) AS seats
  FROM dinner_app.registrations r
  WHERE r.dinner_id = d.id AND r.status = 'reserved'
) taken ON true
WHERE d.host_id = p.host_id
ORDER BY d.starts_at DESC, d.id
LIMIT (SELECT row_limit FROM params);
