# Darden dinners — participant status with Supabase PostgreSQL

This version connects participant registrations and host dinner details to the **existing v2 database**. The browser calls Node.js APIs; all cancellation, ownership, host-update, and capacity decisions are implemented in JavaScript services. There are no new application SQL functions, triggers, or tables.

## What works end to end

- A student sees their registered dinners, current event status, latest details, their party/dietary needs, and host update messages.
- Students can cancel until **36 elapsed hours before the current dinner start**, including exactly at the deadline.
- The server checks ownership and uses database time after obtaining row locks. Editing a browser button or changing the client clock cannot bypass the deadline.
- Cancellation commits the registration status and timestamp. The host roster and active seat count then reflect that change; the original record is retained.
- Host updates and event cancellation write to `dinners` and `dinner_updates`; registered students see the changes.
- API pages refresh when focused and every 15 seconds while visible. There is no browser-data fallback.

**Local sample identity still uses the real configured database.** Use only the sample student and sample dinner records for development testing. Real authentication is optional for localhost and mandatory for public deployment.

## 1. Install and configure

Install Node.js 24 or later. Extract the complete project, then run these commands from the folder containing `package.json` in PowerShell:

```powershell
npm ci
Copy-Item backend/.env.example backend/.env
notepad backend/.env
```

In `backend/.env`, set `DATABASE_URL` to your existing Supabase PostgreSQL connection string. Keep the password out of chat and GitHub. Percent-encode password characters only: `@` becomes `%40`; `!` becomes `%21`.

Keep these settings for local testing against the seeded v2 database:

```dotenv
PORT=3000
HOST=127.0.0.1
AUTH_MODE=demo
DATABASE_URL=postgresql://YOUR_LOGIN:YOUR_ENCODED_PASSWORD@YOUR_HOST:5432/postgres
DATABASE_SSL=true
DEMO_STUDENT_ID=d4de0000-1000-4000-8000-000000000002
DEMO_HOST_ID=d4de0000-1000-4000-8000-000000000001
```

Those IDs correspond to **Arjun Rao** and **Maya Chen** in the original v2 seed. The server uses the configured identity, not a student ID sent by the browser. The host and participant views are separate sample personas for testing.

If your existing setup needs the Supabase CA certificate, put that certificate at `backend/supabase-ca.crt` and add:

```dotenv
DATABASE_CA_FILE=backend/supabase-ca.crt
```

Paths are relative to the project root. Keep TLS certificate verification enabled. The database pool ignores SSL query parameters in the URL in favor of this explicit server configuration. `DATABASE_SSL=false` is for a local PostgreSQL test instance without TLS.

## 2. Run the incremental permission script

In the Supabase SQL Editor, run **only**:

```text
database/migrations/003_participant_api_access.sql
```

This uses the v2 tables already installed. Do not rerun an old fresh-install schema.

The script creates a server-only NOLOGIN permission group and policies for this API. It also revokes direct client execution of the old `public.cancel_registration(uuid)` RPC, whose later cancellation window would bypass the 36-hour rule. Other old clients using that RPC must move to the new API endpoint. The function is not dropped, and other workflows are not removed.

Your existing PostgreSQL login may already have the required privileges. For a dedicated server login, follow the private SQL Editor instructions at the end of that migration, grant it `dinner_api_backend`, and use its connection string. The group `dinner_api_backend` itself cannot log in.

## 3. Add useful current-dated examples (recommended)

Existing seeded dinners may already be in the past. To add new story-specific examples without altering them, run:

```text
database/seeds/004_participant_story_examples.sql
```

It uses the original sample profiles and creates:

- An open dinner starting 72 hours after seeding: cancellation allowed, student plus one family guest.
- A dinner starting 24 hours after seeding: cancellation closed.
- A cancelled dinner.
- A completed dinner.

The script creates no Auth users or email jobs. It refuses to overwrite an existing set of these fixtures. Its timestamps are relative to the time you run it; cancellation windows will naturally expire later.

## 4. Start the app

```powershell
npm start
```

Open **http://localhost:3000/my-dinners.html**.

The connection panel must say **Connected to PostgreSQL** and show the configured sample student. A connection/schema failure stops startup; it does not switch to sample browser data. `npm run dev` runs the same app with automatic restart after server code edits.

Do not use `npm run dev:frontend` for this story: that command is only the old static HTML preview server and does not provide APIs.

## 5. Verify the full flow

1. Open **My dinners** and select the 72-hour example.
2. Review status, location, family dietary needs, update history, and the Eastern Time cancellation deadline.
3. Choose **Cancel my registration**, then **Keep my registration** to test dismissal.
4. Repeat and confirm. Reload to verify it stays cancelled in PostgreSQL.
5. Open **Host dashboard**, select the same event, and confirm its roster, seat count, and cancellation notice changed. Cancelling this example releases two seats.
6. Open the 24-hour example: cancellation is disabled. The API also refuses a direct cancellation request with HTTP 409.
7. For another active example, edit its location as the sample host, save, and reopen the participant detail. Its latest details and update message change.
8. Cancel an upcoming event as host. The participant sees **Dinner cancelled** and cannot cancel the already-cancelled dinner again.

The host is informed in the application through database-backed roster/count/cancellation information. **This feature does not send email or push notifications**, and it does not run the existing email-outbox worker.

## Code structure

| Location | Responsibility |
| --- | --- |
| `frontend/public/my-dinners.html` | Student registration list |
| `frontend/public/my-dinner-details.html` | Registration details and cancellation UI |
| `frontend/public/assets/js/api/client.js` | Same-origin HTTP client; no database credentials |
| `frontend/public/assets/js/components/session.js` | Database connection status and optional Auth sign-in |
| `frontend/public/assets/js/pages/` | Page-specific rendering and API calls |
| `frontend/public/assets/css/styles.css` | Shared design system |
| `backend/src/routes/` | API paths |
| `backend/src/controllers/` | HTTP request/response handling |
| `backend/src/services/` | Authorization, business rules, DTOs, cancellation decisions |
| `backend/src/repositories/` | Parameterized SQL and transactions |
| `backend/src/config/` | Environment and PostgreSQL pool |
| `backend/src/middleware/` | Optional verified Supabase Auth |
| `database/migrations/` | Incremental permissions; no fresh schema installation |
| `database/seeds/` | Optional story-specific development fixtures |

The original creation form and optional simulator remain UI prototypes. This story does not add a creation, booking, or attendance-submission API. The real host detail page reads existing attendance in its roster; attendance controls remain only in the isolated simulator. Completed-dinner real names are returned only to the verified owner of that dinner; other rosters use server-generated nicknames. Participant responses contain counts and their own dietary information, not other students' identities.

## API endpoints

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/config` | Connection/identity mode without credentials |
| GET | `/api/me` | Current participant profile |
| GET | `/api/me/registrations` | This student's registrations |
| GET | `/api/me/registrations/:id` | Owned registration details and eligibility |
| POST | `/api/me/registrations/:id/cancel` | Transactional cancellation; JSON `{}` |
| GET | `/api/host/account` | Current host profile |
| GET | `/api/host/dinners` | Owned dinner summaries |
| GET | `/api/host/dinners/:id` | Owned roster and details |
| PATCH | `/api/host/dinners/:id` | Save title/description/location/start/end/capacity |
| POST | `/api/host/dinners/:id/cancel` | Cancel event and record its update |

Repeated registration cancellation is idempotent. A nonexistent registration and another student's registration both return 404. Closed cutoffs and incompatible event states return 409. Server errors are sanitized; passwords and connection strings are never sent to the frontend.

## Optional real Supabase Auth

For a public deployment, use `AUTH_MODE=supabase` and configure `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `SECURE_COOKIES=true`, `NODE_ENV=production`, and an appropriate host binding. The server verifies the access token with Supabase Auth for every protected request and requires a confirmed `@darden.virginia.edu` email. It never trusts a browser-supplied identity.

SQL-only sample Auth rows do not have login passwords. Use a real Auth-created account with a matching profile and registrations. The session cookie is HttpOnly, SameSite Strict, and Secure in production. Access tokens expire; sign in again after expiry. Local sample identity refuses production mode and non-loopback binding. Same-origin mutation and JSON checks are enabled.

## Tests and verification limits

```powershell
npm test
```

Tests execute the v2 table definitions and permission migration in an isolated embedded PostgreSQL engine (PGlite). They cover the cutoff boundary/DST arithmetic, ownership, family-seat release, idempotent retries, rollback, RLS, legacy RPC permissions, host changes, JSON/origin guards, and server-file isolation. Browser-DOM integration checks load the actual HTML and scripts over HTTP and perform API calls against that database. No real Supabase project or credentials are used by the tests.

The shipped code is ready for your configured Supabase project, but your live database connection cannot be verified here without your local configuration. Native browser rendering/mobile layout and live Supabase Auth should also be checked locally.
