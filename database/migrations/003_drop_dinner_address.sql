-- 003: remove the old single-text `address` column.
--
-- DO NOT RUN YET. Run only after every branch that reads or writes
-- dinner_app.dinners.address has been changed to use street_number, street_name,
-- unit, city, state and zip (migration 002). As of 2026-12-04 these still use it:
--   guests-checking-dinner-status: backend/src/repositories/dinners.repository.js
--   checking-dinner-status:        server/repositories/postgres.js, database/host_status_reader.sql
-- Dropping a column cannot be undone without a backup.

BEGIN;
ALTER TABLE dinner_app.dinners DROP COLUMN address;
COMMIT;
