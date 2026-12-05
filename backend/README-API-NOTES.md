# API notes — create a dinner (branch `create-dinner`)

Worked from `main` at `83c2f7d` (after #30, the MECE topic list). This branch
contains only the create-a-dinner story; dinner details lives on branch
`dinner-details`.

## What was added

All backend code is CommonJS (`require`/`module.exports`), matching the
existing browse endpoint. One resource, one path: `POST /api/dinners` creates
what `GET /api/dinners` lists — there is no separate `/api/host/dinners`. The
host is always the signed-in user (`req.user.id` from `requireUser`); a
`host_id` in the request body is ignored.

### POST /api/dinners — create a dinner event

- Route: `backend/src/routes/dinners.routes.js` (`requireUser` first).
- Controller: `createDinner` in `backend/src/controllers/dinners.controller.js` → `201 { dinner }`.
- Service: `createDinner` / `validateCreateDinner` in `backend/src/services/dinners.service.js`.
  Server-side copy of the create form's rules: title 1–200 chars, category must
  be one of the seven MECE topics (`TOPIC_CATEGORIES`, shared with the browse
  endpoint and the create page — migration 004), description required (≤ 5000),
  start must be in the future on a 15-minute mark, split address fields (street
  number ≤ 20, street name 1–200, unit ≤ 50, city 1–100, state two capital
  letters, ZIP `12345` or `12345-6789`), capacity an integer 3–10.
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
- `app.js` now mounts `express.json()` — the POST body was unreadable without
  it. `error.middleware.js` now returns the service's 4xx status and message,
  and still answers 500 with a generic message so database details never leak.

### Frontend wiring

- `frontend/public/assets/js/api/client.js`: added `createDinner()` to `AppAPI`
  (plus an internal `postJson`); `listAvailableDinners()` still returns
  `{ dinners, topics }` exactly as the browse page expects.
- `Hosts/Creating-a-dinner-event.html` now loads `utils/dinner-ui.js` +
  `api/client.js` instead of `demo-data.js`. `pages/create-dinner.js` POSTs on
  submit; the `localStorage` write (`darden-small-group-dinners-v1`) is gone.
  A failed save shows the server's message in the banner error box.
- New `frontend/public/assets/js/utils/dinner-ui.js`: the pure display helpers
  (`el`, `dateText`, `easternInput`, `easternToUTC`, `seatCount`) copied out of
  `demo-data.js` so the create page does not load sample data. `demo-data.js`
  itself is untouched on this branch (the dashboard, details and simulator pages
  still load it as before), so the helpers currently exist in both files — a
  follow-up can delete them from `demo-data.js` once the details branch lands
  and every page loads `dinner-ui.js` instead.
- SQL script to try in the Supabase SQL editor:
  `database/queries/create-dinner.sql`.

## Still missing (not built here)

- **Real sign-in.** `requireUser` only supports `AUTH_MODE=demo` (a fixed demo
  profile id, loopback only); anything else is a `401`. Supabase Auth is still
  to be implemented (Neha's task).
- **Live database.** The endpoint needs PR #17's schema plus migrations 002 and
  004 in Supabase, `DATABASE_URL` + `DATABASE_CA_FILE` in `backend/.env`, and a
  `dinner_app.profiles` row for the signed-in user. The validation tests run
  without a database; the repository itself has not been run against a real
  database yet.
- **Dinner details, update / cancel / check-in have no API on this branch.**
  They are separate stories (`dinner-details` branch for the details view).
