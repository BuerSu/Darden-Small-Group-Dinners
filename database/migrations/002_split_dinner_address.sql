-- 002: store each dinner's address in separate columns.
--
-- Why: guests who are only browsing may see the street name, city, state and ZIP.
-- The street number and unit are shown only to the host and signed-up guests.
-- Separate columns make that split exact instead of guessing from free text.
--
-- Safe to run on the live database: it only ADDS columns. The old `address`
-- column stays (now deprecated) because other branches still read and write it.
-- Until those branches move to the new columns, code that creates or edits a
-- dinner must write BOTH `address` and the new columns. Remove `address` later
-- with 003_drop_dinner_address.sql.
--
-- Existing rows are filled in from `address` when it looks like
-- "<number> <street> [unit], <city>, <ST> [ZIP]". Anything that cannot be read that
-- way keeps its whole text as the street name, and a missing city/state/ZIP
-- defaults to Darden's (Charlottesville, VA 22903). All current rows are test data.

BEGIN;

ALTER TABLE dinner_app.dinners
  ADD COLUMN street_number text,
  ADD COLUMN street_name   text,
  ADD COLUMN unit          text,
  ADD COLUMN city          text,
  ADD COLUMN state         text,
  ADD COLUMN zip           text;

-- Split "<street line>, <city>, <ST>[ <ZIP>]" into parts.
WITH parsed AS (
  SELECT id,
         regexp_match(btrim(address), '^(.+),\s*([^,]+),\s*([A-Za-z]{2})(?:\s+([0-9]{5}(?:-[0-9]{4})?))?$') AS m,
         btrim(address) AS whole
  FROM dinner_app.dinners
),
street AS (
  SELECT id, m, whole,
         -- An optional ", Apt 4" part between street and city is folded into the street line.
         CASE WHEN m IS NULL THEN whole ELSE regexp_replace(m[1], ',\s*', ' ', 'g') END AS line
  FROM parsed
),
pieces AS (
  SELECT id, m,
         substring(line FROM '^([0-9]+[A-Za-z]?(?:-[0-9]+[A-Za-z]?)?)\s') AS num,
         substring(line FROM '(?i)\s((?:apt|apartment|unit|suite|ste|room|rm|bldg|building|fl|floor|#)\.?\s*\S+)$') AS apt,
         line
  FROM street
)
UPDATE dinner_app.dinners d
SET street_number = COALESCE(p.num, ''),
    unit          = COALESCE(btrim(p.apt), ''),
    street_name   = btrim(regexp_replace(
                      regexp_replace(p.line, '^[0-9]+[A-Za-z]?(?:-[0-9]+[A-Za-z]?)?\s+', ''),
                      '(?i)\s(?:apt|apartment|unit|suite|ste|room|rm|bldg|building|fl|floor|#)\.?\s*\S+$', '')),
    city          = COALESCE(btrim(p.m[2]), 'Charlottesville'),
    state         = COALESCE(upper(p.m[3]), 'VA'),
    zip           = COALESCE(p.m[4], '22903')
FROM pieces p
WHERE p.id = d.id;

ALTER TABLE dinner_app.dinners
  ALTER COLUMN street_number SET DEFAULT '',
  ALTER COLUMN street_number SET NOT NULL,
  ALTER COLUMN street_name   SET NOT NULL,
  ALTER COLUMN unit          SET DEFAULT '',
  ALTER COLUMN unit          SET NOT NULL,
  ALTER COLUMN city          SET NOT NULL,
  ALTER COLUMN state         SET NOT NULL,
  ALTER COLUMN zip           SET NOT NULL,
  ADD CONSTRAINT dinners_street_number_check CHECK (length(street_number) <= 20),
  ADD CONSTRAINT dinners_street_name_check   CHECK (length(btrim(street_name)) BETWEEN 1 AND 200),
  ADD CONSTRAINT dinners_unit_check          CHECK (length(unit) <= 50),
  ADD CONSTRAINT dinners_city_check          CHECK (length(btrim(city)) BETWEEN 1 AND 100),
  ADD CONSTRAINT dinners_state_check         CHECK (state ~ '^[A-Z]{2}$'),
  ADD CONSTRAINT dinners_zip_check           CHECK (zip ~ '^[0-9]{5}(-[0-9]{4})?$');

COMMENT ON COLUMN dinner_app.dinners.address IS
  'DEPRECATED: use street_number, street_name, unit, city, state, zip. Dropped by migration 003.';

COMMIT;
