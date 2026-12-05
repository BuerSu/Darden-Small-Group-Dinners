# API notes — create + dinner details (2026-12-04, uncommitted work)

Worked from `main` at `dc6878d`. Nothing here is committed; the user reviews first.

## What was added

All backend code is CommonJS (`require`/`module.exports`), matching the existing
browse endpoint. One resource, one path: `POST /api/dinners` creates what
`GET /api/dinners` lists — there is no separate `/api/host/dinners`. The host is
always the signed-in user (`req.user.id` from `requireUser`); a `host_id` in the
request body is ignored.

### POST /api/dinners — create a dinner event

- Route: `backend/src/routes/dinners.routes.js` (`requireUser` first).
- Controller: `createDinner` in `backend/src/controllers/dinners.controller.js` → `201 { dinner }`.
- Service: `createDinner` / `validateCreateDinner` in `backend/src/services/dinners.service.js`.
  Server-side copy of the create form's rules: title 1–200 chars, category must be
  one of the form's six values, description required (≤ 5000), start must be in the
  future on a 15-minute mark, split address fields (street number ≤ 20, street name
  1–200, unit ≤ 50, city 1–100, state two capital letters, ZIP `12345` or
  `12345-6789`), capacity an integer 3–10.
- Defaults: `ends_at` = start + 2 hours, `signup_deadline` = start − 24 hours,
  `status` = `'open'`.
- Repository: one parameterised `INSERT` into `dinner_app.dinners`
  (`backend/src/repositories/dinners.repository.js`). It writes BOTH the split
  address columns and the deprecated `address` column, because migration 002 says
  new writes must fill both until migration 003 drops `address`.
- Errors: invalid input → `400` with the rule that failed; signed-in user with no
  `dinner_app.profiles` row → `403` (the insert would otherwise fail on the
  `host_id` foreign key); not signed in → `401` (from `requireUser`).
- Request body (the create page sends this): `{ title, category, description,
  startsAt (ISO), streetNumber, streetName, unit, city, state, zip, capacity }`.
  Response dinner: `{ id, title, category, description, location, startsAt,
  endsAt, signupDeadline, capacity, seatsTaken: 0, seatsLeft, isFull: false,
  isHost: true, isRegistered: false, status }`.

### GET /api/dinners/:id — dinner details

- Route, controller, service (`getDinnerDetails`), repository
  (`findDinnerById`, `findRoster`) in the same files as above.
- Returns `{ dinner: { id, title, category, description, location, startsAt,
  endsAt, signupDeadline, capacity, seatsTaken, seatsLeft, isFull, isHost,
  isRegistered, status, cancelled, participants, attendance, dietarySummary,
  cancellationCount } }`.
- `participants[]`: `{ id (registration id), name? (host only), nickname, diet,
  plusOne, familySeats, plusOneDiet }`. `attendance` maps registration id →
  `'present' | 'absent' | 'excused'` (from registration statuses `attended` /
  `no_show` / `excused`). `diet` combines the guest's `dietary_preferences`
  flags with their `registrations.dietary_notes`; `plusOneDiet` is
  `family_dietary_notes`. Cancelled registrations are excluded from the roster
  and counted in `cancellationCount`.
- Access: the host and signed-up guests may view it. Anyone else — including a
  signed-in student who has not signed up — gets the same `404` as an unknown
  id, so the endpoint never confirms a dinner exists. A malformed id is also a
  `404`.
- Visibility is enforced server-side: the host sees real names (`full_name`) and
  the full address; other guests see only a server-generated nickname
  (deterministic SHA-256 alias from the registration id, deduplicated) and no
  name field at all. The location follows the browse rule — host and signed-up
  guests see street number and unit. (Note: PR #26's unmerged branch returns real
  names only for *completed* dinners; this follows the rule already on `main`,
  where the host always sees real names.)
- `app.js` now also mounts `express.json()` — the POST body was unreadable
  without it. `error.middleware.js` now returns the service's 4xx status and
  message, and still answers 500 with a generic message so database details
  never leak.

### Frontend wiring

- `frontend/public/assets/js/api/client.js`: added `createDinner()` and
  `getDinnerDetails(id)` to `AppAPI` (plus an internal `postJson`).
- `Hosts/Creating-a-dinner-event.html` now loads `utils/dinner-ui.js` +
  `api/client.js` instead of `demo-data.js`. `pages/create-dinner.js` POSTs on
  submit; the `localStorage` write (`darden-small-group-dinners-v1`) is gone.
  A failed save shows the server's message in the banner error box.
- `Hosts/dinner-event-details.html` loads the same two scripts instead of
  `demo-data.js`. `pages/dinner-details.js` GETs the details API, shows a
  loading state, and on failure shows "Could not load this dinner" with the
  error instead of sample data. A missing `?event=` id is an error state too.
- New `frontend/public/assets/js/utils/dinner-ui.js`: the pure display helpers
  (`el`, `dateText`, `easternInput`, `easternToUTC`, `seatCount`) moved out of
  `demo-data.js`, which now only adds `HOST` + `sampleEvents` to
  `window.DinnerUI` and must load after it. Dashboard and simulator pages load
  the helpers first, then `demo-data.js`.

## Still missing (not built here)

- **Real sign-in.** `requireUser` only supports `AUTH_MODE=demo` (a fixed demo
  profile id, loopback only); anything else is a `401`. Supabase Auth is still
  to be implemented (Neha's task), and `backend/.env.example` already lists the
  future `SUPABASE_URL` / `SUPABASE_PUBLISHABLE_KEY`.
- **Live database.** The endpoints need PR #17's schema plus migration 002 in
  Supabase, `DATABASE_URL` + `DATABASE_CA_FILE` in `backend/.env`, and a
  `dinner_app.profiles` row for the signed-in user. Note the server will not
  start at all without a `backend/.env` file — `server.js` loads it
  unconditionally (pre-existing behaviour, not introduced here). The validation
  tests run without a database; the repository itself has not been run against
  a real database yet.
- **Category list (resolved, form aligned to the database).** The database
  list wins: the form now offers `'Interests'` and `'Life & Connection'` as
  separate options and `'Other'` (singular) — 7 values total, matching the
  PR #17 schema CHECK list. No database migration was needed and the service
  no longer maps categories — the validated form value is stored as-is.
- **Update / cancel / check-in have no API.** On the details page those controls
  still only change the page locally and say so; they are separate stories.

## Still hard-coded (deliberately left)

- `frontend/public/assets/js/data/demo-data.js` still exists, used only by the
  **host dashboard** (`pages/host-dashboard.js` filters `sampleEvents`) and the
  **dinner simulator** (`data-page="simulator"` branch of `dinner-details.js`).
  Both need their own read APIs (host's dinners list; the simulator is a
  sandbox that may keep sample data by design) — no endpoints were invented
  for them here.
- `database/seeds/future-browse-dinners.sql` is sample seed data, run manually
  in the SQL editor only — not loaded by the app.
- No other `localStorage` dinner stores remain in the frontend (verified by
  grep); the browse page already read from the API before this work.
