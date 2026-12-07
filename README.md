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
  tests/                      # Future API and business-rule tests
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

The frontend tests check the shared shell, navigation, forms, dinner views, and browsing states using a fake API. Backend tests cover dinner creation and browsing, validation failures, authorization boundaries, address visibility, parameterized queries, database/TLS settings, startup, and deployment success/error scenarios. Tests use mocks and never connect to Supabase or Render. Some backend tests send real HTTP requests to a local Express server; those are integration tests rather than unit tests. They do not verify visual rendering in a browser.

## GitHub Actions → Render

This setup is for the Express application on main at commit 0a62f9e. Render hosts the HTML/CSS/JS and Node API together. Supabase continues to host Postgres. No database migration runs automatically.

### What happens after a merge

1. A pull request into main runs the checks. A merge into main runs them again against the merged commit. Direct pushes to main also trigger them.
2. GitHub installs the exact versions in package-lock.json using `npm ci --ignore-scripts`. Never commit node_modules; GitHub and Render install it themselves.
3. Backend tests must pass with **at least 90% lines, statements, functions AND branches**, measured across all backend/src JavaScript, including files not imported by tests. These are aggregate backend thresholds, not per-file thresholds.
4. Frontend tests and `npm audit --audit-level=high` must pass. High or critical advisories block deployment, including development dependencies.
5. GitHub saves an LCOV report and summary in the backend-coverage artifact for 14 days.
6. If deployment is enabled, GitHub asks Render to deploy the exact tested SHA, waits for it to become live, verifies that SHA, and checks the browsing page responds with HTML. Failure makes the deployment job red. A failed smoke check does not automatically roll back a live deployment; use Render's rollback control.

The coverage tool uses pinned glob/minimatch overrides under test-exclude to avoid advisories in its default transitive dependencies. The full suite was verified with those overrides; review them when updating c8.

Validation when prepared: 27 backend/deployment tests and 13 frontend tests passed; backend lines/statements 99.28%, functions 100%, branches 98.49%; npm audit reported zero known vulnerabilities.

The 90% threshold is enforced in package.json by c8. Coverage alone cannot prove that there are enough tests. The suite includes success and error cases for HTTP/API behavior, validation, host identity, private-address visibility, SQL parameters, missing profiles, database/TLS failures, startup restrictions and the deployment script. For each new backend behavior, add its expected success and error cases in backend/tests; reviewers should check the assertions, not just the percentage. Database queries are tested with mocked database calls, not a live Supabase database.

### Important current application limitation

**The existing authentication middleware only implements a local demo student. Real sign-in is not implemented.** The server refuses AUTH_MODE=demo in production or on a public interface; this patch preserves those restrictions. With demo mode unset, protected APIs return 401. Hosting the site will work, but students cannot yet browse/create real dinners through those APIs.

Deployment is therefore off by default. Leave DEPLOY_ENABLED unset until you deliberately want to publish the static pages (with APIs unavailable), or until real authentication and authorization are ready. Do not solve this by exposing a shared demo student publicly.

### 1. Add the files to your repository

Extract the changed-files ZIP into the repository root, preserving all folders, including .github. It contains only added/updated files; it does not contain node_modules, credentials or certificates. Commit the files on a branch and open a pull request into main. GitHub will show the new checks.

For Windows PowerShell, run locally:

```powershell
npm.cmd ci --ignore-scripts
npm.cmd run test:backend:coverage
npm.cmd run test:frontend
npm.cmd audit --audit-level=high
```

Other shells can use `npm` instead of `npm.cmd`.

### 2. Create the Render web service

In Render, choose New → Web Service and connect this GitHub repository. Use:

| Setting | Value |
| --- | --- |
| Branch | main |
| Root directory | Repository root (leave blank) |
| Runtime | Node |
| Build command | npm ci --omit=dev --ignore-scripts |
| Start command | npm start |
| Health check path | /Guests/Browsing-dinner-events.html |
| Auto-Deploy | Off |

Turn Auto-Deploy off so Render cannot bypass GitHub's coverage gate. The initial Render service creation can itself start a deploy; create it only when you are ready to publish the current main. Render supplies PORT; the server must bind to HOST=0.0.0.0. backend/.env is optional on the host.

Set these in **Render → your service → Environment**, not in GitHub source:

| Runtime variable | Value |
| --- | --- |
| NODE_VERSION | 24 |
| NODE_ENV | production |
| HOST | 0.0.0.0 |
| DATABASE_URL | Your Supabase connection string, with password URL-encoded |
| DATABASE_SSL | true |
| DATABASE_CA_FILE | /etc/secrets/supabase-ca.crt |

Upload the Supabase CA certificate as a Render secret file named supabase-ca.crt. Keep the connection string server-side. Use a Supabase pooler connection that Render can reach; preserve the full pooler username. Do not set AUTH_MODE=demo. Real sign-in will need its own server environment variables when implemented.

The Render runtime, not GitHub Actions, connects to Supabase when requests execute. CI uses mocks and needs no database password. Verify your migrations match the current application before enabling API traffic: the current create repository still writes the legacy address column, so dropping it with migration 003 requires updating that repository first.

### 3. Configure GitHub

Go to Settings → Environments → New environment → production. Do not add approval requirements if you want fully automatic deployment after checks pass. Add:

| Type | Name | What to enter |
| --- | --- | --- |
| Environment secret | RENDER_API_KEY | A Render API key allowed to deploy this service; prefer deploy-only permissions where available |
| Repository Actions variable | RENDER_SERVICE_ID | The service ID beginning srv- from Render |
| Repository Actions variable | APP_URL | Your site's HTTPS origin, for example https://your-app.onrender.com, without a path, query or credentials |
| Repository Actions variable | DEPLOY_ENABLED | true, only when ready to publish |

Repository variables are under Settings → Secrets and variables → Actions → Variables. DEPLOY_ENABLED must be a repository variable, because it is evaluated before the production environment is entered. The database password belongs in Render, not in these GitHub settings.

After configuring, merge a pull request into main. In Actions → Test and deploy, quality must go green before deployment starts. The deployment job polls Render up to 120 times, with a 10-second pause between checks. Network request time also counts toward the job’s 25-minute limit. Concurrent production deployments are serialized; do not cancel a running Render deployment blindly. GitHub may replace a pending deployment with a newer pending one when merges arrive quickly.

### 4. Protect main

In Settings → Rules → Rulesets (or Branches → Branch protection), require a pull request and the **Backend coverage and tests** status check before merging. Block direct pushes and avoid bypass permissions. Otherwise the workflow still prevents a failed commit from deploying through this pipeline, but it cannot stop someone merging or pushing failing code into main.

### Files in this change

Three new files:

- .github/workflows/ci-deploy.yml: checks and gated deployment.
- scripts/deploy-render.cjs: exact-commit deployment and website check.
- backend/tests/backend.test.cjs: additional tests, grouped into four suites.

Five updated files: package.json, package-lock.json, backend/src/server.js, .gitignore, and this README.

If you already copied the earlier 12-file package, remove only its four additional test files (deployment.test.cjs, http-errors.test.cjs, infrastructure.test.cjs, repository.test.cjs under backend/tests) and docs/deployment.md. Their content is now consolidated here and in backend.test.cjs. Keep the pre-existing dinners.test.cjs and dinners.create.test.cjs.

### Why Render here?

The current entry point starts a persistent Express listener, which Render runs directly. Vercel would need a serverless entry point plus decisions about database pooling and runtime behavior. Use one deployment target for now; this change supplies a complete Render pipeline rather than a second unused deployment path.
