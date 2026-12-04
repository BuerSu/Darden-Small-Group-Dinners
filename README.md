# Darden Small Group Dinners

The project separates browser code, future backend code, database scripts, and documentation. The current version is a working frontend prototype with sample data; the backend folders reserve clear locations for the next phase.

## Run the frontend

Install Node.js 24 or later, then open a terminal in the project root:

```powershell
npm run dev
```

Open <http://localhost:3000>. No dependency installation is required to preview the frontend. Stop the server with Ctrl+C.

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
| Prototype data and display helpers | `frontend/public/assets/js/data/demo-data.js` |

Host pages are in `frontend/public/Hosts/` and guest pages in `frontend/public/Guests/`. Both link to the shared `assets/` folder as `../assets/`. The simulator remains optional.

## Backend status

The backend directories contain placeholders, not functioning APIs. Keeping them empty avoids pretending a connection or endpoint already works. Follow `backend/README.md` and `docs/architecture.md` when adding the first API.

Business logic belongs on the server. To keep controllers small, controllers handle HTTP input/output and delegate rules to services. Database access belongs in repositories. This implements the JavaScript backend approach without placing application rules in SQL functions.

The current creation form retains its original browser-demo saving; dashboard/details retain sample fixtures. This reorganization does not connect these prototype stores, add authentication, or introduce real persistence.

## Database files

Put reviewed schema/migration SQL in `database/migrations/` and sample-data SQL in `database/seeds/`. No existing Supabase schema has been modified. This package intentionally does not choose among the previous SQL versions or rerun them.

Keep `.env` in `backend/` when backend development begins. Never put database passwords, connection strings, service-role keys, or server configuration in `frontend/public/`. The static development server serves only that public directory.

## Tests

The optional tests require installation:

```powershell
npm ci
npm test
```

The 11 frontend DOM tests check the shared shell, local assets, navigation/menu interactions, form validation and saving, completed/cancelled views, editing/cancellation, and simulator attendance. They do not verify visual rendering in a real browser. Node is used for development tooling; no frontend framework or build step is required.
