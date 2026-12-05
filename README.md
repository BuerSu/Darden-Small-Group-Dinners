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

The 13 frontend DOM tests check the shared shell, local assets, navigation/menu interactions, form validation and saving, completed/cancelled views, editing/cancellation, simulator attendance, and Browse dinners filtering, empty and error states (with a fake API). The 4 backend tests (`npm run test:backend`) check seat counting, which address parts each student receives, sign-in, and that database errors are not shown to the browser. Tests never connect to Supabase and do not verify visual rendering in a real browser. Node is used for development tooling; no frontend framework or build step is required.
