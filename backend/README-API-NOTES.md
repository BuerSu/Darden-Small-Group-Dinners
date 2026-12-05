# API notes — dinner details (branch `dinner-details`)

Worked from `main` at `bfc3f2c` (after #30, the MECE topic list, and #32, which
removed the committed certificate). This branch contains only the
dinner-details story; create-a-dinner lives on branch `create-dinner`.

## What was added

All backend code is CommonJS (`require`/`module.exports`), matching the
existing browse endpoint.

### GET /api/dinners/:id — dinner details

- Route: `backend/src/routes/dinners.routes.js` (`requireUser` first).
- Controller: `getDinnerDetails` in `backend/src/controllers/dinners.controller.js`.
- Service: `getDinnerDetails` in `backend/src/services/dinners.service.js`.
- Repository: `findDinnerById` and `findRoster` in
  `backend/src/repositories/dinners.repository.js` (parameterised queries only).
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
  `404`. Not signed in → `401` (from `requireUser`).
- Visibility is enforced server-side: the host sees real names (`full_name`) and
  the full address; other guests see only a server-generated nickname
  (deterministic SHA-256 alias from the registration id, deduplicated) and no
  name field at all. The location follows the browse rule — host and signed-up
  guests see street number and unit. (Note: PR #26's unmerged branch returns real
  names only for *completed* dinners; this follows the rule already on `main`,
  where the host always sees real names.)
- `error.middleware.js` now returns the service's 4xx status and message, and
  still answers 500 with a generic message so database details never leak.

### Frontend wiring

- `frontend/public/assets/js/api/client.js`: added `getDinnerDetails(id)` to
  `AppAPI`; `listAvailableDinners()` still returns `{ dinners, topics }`
  exactly as the browse page expects.
- `Hosts/dinner-event-details.html` loads `utils/dinner-ui.js` +
  `api/client.js` instead of `demo-data.js`. `pages/dinner-details.js` reads the
  dinner id from the URL (`?event=...`), GETs the details API, shows a loading
  state, and on failure shows "Could not load this dinner" with the error
  instead of any built-in data. A missing `?event=` id is an error state too.
  The page reads only from the API: the simulator page
  (`Hosts/dinner-event-details-simulator.html`) and the simulator branch of
  `pages/dinner-details.js` were deleted, along with the Simulator nav link —
  there is no sample-data path left in this story.
- New `frontend/public/assets/js/utils/dinner-ui.js`: the pure display helpers
  (`el`, `dateText`, `easternInput`, `easternToUTC`, `seatCount`) copied out of
  `demo-data.js` so the details page does not load sample data. `demo-data.js`
  itself is untouched on this branch (the dashboard and create pages still
  load it as before), so the helpers currently exist in both files — a
  follow-up can delete them from `demo-data.js` once the create branch lands
  and every page loads `dinner-ui.js` instead.
- SQL script to try in the Supabase SQL editor:
  `database/queries/dinner-details.sql`.

## Still missing (not built here)

- **Real sign-in.** `requireUser` only supports `AUTH_MODE=demo` (a fixed demo
  profile id, loopback only); anything else is a `401`. Supabase Auth is still
  to be implemented (Neha's task).
- **Live database.** The endpoint needs PR #17's schema plus migration 002 in
  Supabase, `DATABASE_URL` + `DATABASE_CA_FILE` in `backend/.env`, and a
  `dinner_app.profiles` row for the signed-in user. The tests run without a
  database; the repository itself has not been run against a real database yet.
- **Create a dinner, update / cancel / check-in have no API on this branch.**
  On the details page those controls still only change the page locally and say
  so; they are separate stories (`create-dinner` branch for the create story).
