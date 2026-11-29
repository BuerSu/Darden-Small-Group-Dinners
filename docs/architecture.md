# Request flow

`HTML / page JavaScript → api/client.js → Express routes → controller → JavaScript service → repository → Supabase PostgreSQL`

The Express app serves `frontend/public` and `/api` on the same origin. It never serves `backend`, environment files, SQL files, or package files.

`AUTH_MODE=demo` maps participant routes to the configured sample student and host routes to the configured sample host. It is strictly local and still writes to the real configured database. `AUTH_MODE=supabase` verifies a real Supabase access token; both route groups then use that same authenticated account and enforce ownership.

Participant API responses include only that student's registration, family/dietary data, dinner details, host messages, and aggregate counts. Host responses include the owned roster; nicknames are generated on the server and real names are included only for completed dinners.

Cancellation runs in one transaction: look up the owned registration, lock its dinner, lock the registration, read the database clock, evaluate the 36-hour deadline in JavaScript, update status/time, and produce an authoritative response. An already-cancelled record is returned successfully without another update. The retained family seat count is historical data; active counts exclude cancelled rows.

Host mutations lock the same dinner row and append a dinner-update message. This serializes them with registration cancellation. Other booking or registration writers must continue using the dinner lock to coordinate capacity. Read endpoints use repeatable-read snapshots for consistent counts and status.

Frontend pages poll every 15 seconds while visible and refresh on focus. The cancellation UI uses the server-provided clock/deadline for display, but the backend always makes the final decision again. There are no localStorage registration writes or sample-data fallbacks on integrated pages.

Creation and the simulator remain separate prototypes. Email sending, background jobs, booking, and attendance recording are not part of this story. The existing SQL schema/other workflows remain intact; only the old cancellation RPC's direct client execution is revoked to prevent a weaker parallel path.
