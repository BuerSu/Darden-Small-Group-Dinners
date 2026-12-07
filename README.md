# Darden Small Group Dinners

The project separates browser code, backend code, database scripts, and documentation. The Browse dinners page reads live data from Supabase through the Node.js backend; the host pages are still a frontend prototype with sample data.

## Run the frontend

Install Node.js 24 or later, then open a terminal in the project root:

```powershell
npm run dev
```

Open <http://localhost:3000>. No dependency installation is required to preview the frontend. Stop the server with Ctrl+C.

`npm run dev` serves pages only, so the Browse dinners page shows "Could not load dinners". To use live data, run the backend instead (see [Run with the backend](#run-with-the-backend)).

## Run with the backend

The backend serves the same pages plus the `/api` endpoints, from one address.

1. Install dependencies: `npm ci`
2. Create `backend/.env` from `backend/.env.example` and fill in `DATABASE_URL` (Supabase → Connect → Session pooler). Never commit `.env`.
3. Download the Supabase CA certificate (Project Settings → Database → SSL Configuration) to the path in `DATABASE_CA_FILE`, for example `backend/supabase-ca.crt`.
4. Run `npm start` and open <http://localhost:3000/Guests/Browsing-dinner-events.html>.

`AUTH_MODE=demo` signs every request in as `DEMO_STUDENT_ID`. It only runs on `127.0.0.1` and is refused when `NODE_ENV=production`; real sign-in is not built yet.

You can also open `frontend/public/Hosts/host-dashboard.html` directly. Keep the assets folder with the pages. Browser storage behavior can differ when opening files from disk, so the development server is preferred.

## Where things belong

```text
frontend/
  public/                     # Everything the browser may download
    Hosts/                    # Pages for dinner hosts
      host-dashboard.html
      Creating-a-dinner-event.html
      dinner-event-details.html
      dinner-event-details-simulator.html
    Guests/                   # Pages for students joining dinners
      Browsing-dinner-events.html
    assets/                   # Shared by both folders; pages link to it as ../assets/
      css/styles.css          # One shared design system
      js/
        components/           # Shared header, footer, navigation, detail view
        pages/                # UI interactions for each page
        data/demo-data.js     # Sample fixtures and existing display helpers
  tests/ui.test.cjs            # Frontend interaction checks
backend/
  src/
    routes/                   # Map an API URL to a controller
    controllers/              # Read requests, call services, send responses
    services/                 # Business rules and workflows
    repositories/             # Database queries and transactions
    middleware/               # Authentication, authorization, error handling
    config/                   # Server environment and database configuration
  tests/                      # Backend unit and HTTP integration tests
  README.md
  .env.example                # Placeholder names only; never real credentials
database/
  migrations/                 # Versioned structural SQL changes
  seeds/                      # Sample data scripts
  README.md
docs/
  architecture.md             # Request flow and conventions
scripts/
  serve-frontend.cjs          # Small static development server
package.json                  # Common commands and optional test dependencies
package-lock.json
README.md
```

## Current UI files

| Change | File |
| --- | --- |
| Colors, typography, spacing, responsiveness | `frontend/public/assets/css/styles.css` |
| Shared header, footer, navigation, notifications | `frontend/public/assets/js/components/site-shell.js` |
| Shared dinner-detail markup | `frontend/public/assets/js/components/dinner-details-view.js` |
| Dashboard rendering | `frontend/public/assets/js/pages/host-dashboard.js` |
| Creation form interactions | `frontend/public/assets/js/pages/create-dinner.js` |
| Detail-page and simulator interactions | `frontend/public/assets/js/pages/dinner-details.js` |
| Browse dinners filters and details pop-up | `frontend/public/assets/js/pages/browse-dinners.js` |
| Calls to the backend API (pages use this, never `fetch` directly) | `frontend/public/assets/js/api/client.js` |
| Prototype data and display helpers | `frontend/public/assets/js/data/demo-data.js` |

Host pages are in `frontend/public/Hosts/` and guest pages in `frontend/public/Guests/`. Both link to the shared `assets/` folder as `../assets/`. The simulator remains optional.

## Backend status

The backend is a small Express app (`backend/src/app.js`, started by `backend/src/server.js`). It follows the request flow in `docs/architecture.md`: route → authentication middleware → controller → service → repository.

| Endpoint | Status | Used by |
| --- | --- | --- |
| `GET /api/dinners` | Implemented | Browse dinners page |
| Create, update, cancel dinners; attendance | Not built yet | Host pages (still use sample data) |

`GET /api/dinners` returns open dinners that have not started and whose sign-up deadline has not passed, soonest first, with seats left. A reservation uses one seat plus one per family seat; cancelled reservations do not count. Students who are only browsing get the street name, city, state and ZIP; the street number and unit are sent only to the host and to guests who have signed up. Host identity and arrival instructions are never sent.

Business logic belongs on the server. To keep controllers small, controllers handle HTTP input/output and delegate rules to services. Database access belongs in repositories. This implements the JavaScript backend approach without placing application rules in SQL functions.

The creation form still saves only in the browser, and the dashboard/details pages still use sample fixtures. Sign-in is demo-only (see above).

## Database files

| Folder | Contents |
| --- | --- |
| `database/migrations/` | `002_split_dinner_address.sql` (applied to Supabase on 2026-12-04) splits the dinner address into `street_number`, `street_name`, `unit`, `city`, `state`, `zip`. `003_drop_dinner_address.sql` removes the old `address` column — **do not run it** until no branch reads or writes `address`. `004_rename_topic_categories.sql` (applied 2026-12-04) sets the seven dinner topics; the same list is in `backend/src/services/dinners.service.js` and the create page, and a backend test checks they match. |
| `database/queries/` | `browse-available-dinners.sql`: the Browse dinners query, to try in the Supabase SQL editor (read-only). |
| `database/seeds/` | `future-browse-dinners.sql`: optional future sample dinners for the Browse page. |

Until migration 003 runs, code that creates or edits a dinner must fill in both the new address columns and the old `address` column. The full-schema setup script lives in the Supabase SQL editor; run migrations, not that script, against the existing database.

Keep `.env` in `backend/` when backend development begins. Never put database passwords, connection strings, service-role keys, or server configuration in `frontend/public/`. The static development server serves only that public directory.

## Tests

The optional tests require installation:

```powershell
npm ci
npm test
```

The frontend tests check the shared shell, navigation, forms, dinner views, and browsing states using a fake API. Backend tests cover dinner creation and browsing, validation failures, authorization boundaries, address visibility, parameterized queries, database/TLS settings, startup, and HTTP error scenarios. Tests use mocks and never connect to Supabase or Render. Some backend tests send real HTTP requests to a local Express server; those are integration tests rather than unit tests. They do not verify visual rendering in a browser.

## CI with GitHub Actions; deployment with Render

GitHub Actions runs tests and enforces backend coverage. Render watches `main` and deploys automatically **after the commit's CI checks pass**. GitHub does not call Render's API. No deployment script, deploy hook, Render API key, or GitHub production environment is required.

### What happens

1. A pull request targeting `main` runs the `CI` workflow.
2. Its **Backend coverage and tests** job installs locked dependencies, including development tools, with `npm ci --include=dev --ignore-scripts`.
3. Backend tests must pass with at least **90% lines, statements, functions, and branches** across all `backend/src/**/*.js`, including unimported files. Thresholds apply to the entire backend, not each file separately.
4. Frontend tests and `npm audit --audit-level=high` must pass. The audit includes development dependencies; high and critical advisories fail CI.
5. Coverage results are saved as the `backend-coverage` Actions artifact for 14 days.
6. After the PR is merged, CI runs again for the resulting `main` commit. Render waits for that commit's checks before building and deploying it.

Direct pushes to `main` also trigger CI. Protect `main` to require a pull request and the **Backend coverage and tests** status check; restrict direct pushes and bypass permissions. Coverage measures executed code, not test quality: new behaviors need assertions for success and error cases. Tests use mocked database calls and do not verify a live Supabase connection.

### Run checks locally

From the repository root in Windows PowerShell:

```powershell
npm.cmd ci --include=dev --ignore-scripts
npm.cmd run test:backend:coverage
npm.cmd run test:frontend
npm.cmd audit --audit-level=high
```

In other shells, use `npm` instead of `npm.cmd`. Keep `package-lock.json` committed and `node_modules` and `coverage` uncommitted. The c8 dependency uses scoped glob/minimatch overrides for patched versions; review those overrides when upgrading the coverage tool.

### Configure Render once

Connect the repository through Render's GitHub integration (not only its public Git URL), then configure a **Web Service**:

| Setting | Value |
| --- | --- |
| Branch | `main` |
| Runtime | Node |
| Root Directory | Leave blank; use the repository root |
| Build Command | `npm ci --omit=dev --ignore-scripts` |
| Start Command | `npm start` |
| Health Check Path | `/Guests/Browsing-dinner-events.html` |
| Auto-Deploy | **After CI Checks Pass** |

Render performs the initial deployment when the service is created. Create it only when ready to publish the existing `main`. For subsequent automatic deployments, Render does not deploy if no CI checks are detected or if any check fails. Render counts GitHub checks concluded `neutral` or `skipped` as passing too; keep the quality job unconditional so it actually runs. A manual deployment can bypass this gate.

Set these in the Render service's **Environment** settings:

| Variable | Value |
| --- | --- |
| `NODE_VERSION` | `24` |
| `NODE_ENV` | `production` |
| `HOST` | `0.0.0.0` |
| `DATABASE_URL` | Your server-side Supabase PostgreSQL connection string |
| `DATABASE_SSL` | `true` |
| `DATABASE_CA_FILE` | `/etc/secrets/supabase-ca.crt` |

Use a reachable Supabase connection, such as the Session pooler URI from Supabase's Connect dialog, preserving its full username. Percent-encode the password inside the URI. Add the downloaded Supabase CA certificate under Render **Environment → Secret Files**, named `supabase-ca.crt`, with its full certificate contents. Render supplies `PORT`; do not force a local port.

`backend/.env` is optional on Render because the host supplies environment variables. Local developers can continue using `backend/.env`; never commit it. GitHub CI needs no Supabase password because tests use mocks. No database migrations run automatically. The current create-dinner repository still writes the old `address` column: do not run migration 003 until all application code stops using that column.

### Current authentication limitation

Real sign-in is not implemented. The existing middleware only supplies a local demo student. The server rejects `AUTH_MODE=demo` in production and on public interfaces; do not remove that restriction. With demo mode unset, protected APIs return 401. The pages can be hosted, but students cannot use the protected APIs until real authentication and authorization are implemented. A passing static-page health check does not prove database connectivity or successful sign-in.

### Update an existing deployment

1. Replace the workflow and combined test file with this version; merge into `main` after CI passes.
2. Remove `scripts/deploy-render.cjs` and the committed `Darden_Minimal_Render_Pipeline.zip`. Delivery ZIPs belong outside the source repository.
3. In Render, change **Auto-Deploy** from Off to **After CI Checks Pass**. Keep the branch `main` and the build/start settings above.
4. If configured for the previous pipeline, remove GitHub's `RENDER_API_KEY` secret and `RENDER_SERVICE_ID`, `APP_URL`, and `DEPLOY_ENABLED` variables. Revoke the old Render API key if it was created only for this pipeline. An unused GitHub `production` environment may also be removed.
5. A subsequent merge into `main` runs CI. Watch test results under GitHub **Actions → CI**; watch deployment progress and errors in Render's dashboard. There is no deployment job in GitHub Actions now.

If adopting this setup before those older files were installed, skip the deletion and secret-cleanup steps. Keep the existing dinners/create/details/host-dashboard tests; only the deployment-specific suite has been removed from `backend.test.cjs`.

Sources: [Render auto-deploy and CI behavior](https://render.com/docs/deploys), [Render environment variables and secret files](https://render.com/docs/configure-environment-variables).
