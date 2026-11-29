# Architecture and API integration plan

## What runs where

- **Frontend:** HTML, CSS, and browser JavaScript. It displays data, collects input, and handles visual interactions.
- **Backend:** future Node.js application. It authenticates requests, enforces rules, and talks to Supabase PostgreSQL.
- **Database:** stores the authoritative records and enforces structural constraints.
- **Development server:** `scripts/serve-frontend.cjs` only serves files. It is not the backend API.

## Request flow once APIs are implemented

For example, opening a dinner detail page will follow this path:

1. `frontend/public/assets/js/pages/dinner-details.js` calls a future `assets/js/api/client.js`.
2. The API client sends an HTTP request to the backend.
3. A route passes the request through authentication middleware to a controller.
4. The controller calls the appropriate service.
5. The service checks authorization/business rules and calls a repository for data.
6. The repository executes parameterized queries using server-side database configuration.
7. The controller returns the approved response; the page displays it.

The API client folder/file is intentionally not created yet: it should wrap actual endpoints once their contract is agreed. Avoid importing backend files into browser scripts.

## Proposed endpoints — not implemented

| Operation | Candidate endpoint |
| --- | --- |
| List this host's dinners | `GET /api/host/dinners` |
| Dinner details and roster | `GET /api/host/dinners/:id` |
| Create a dinner | `POST /api/dinners` |
| Update a dinner | `PATCH /api/host/dinners/:id` |
| Cancel a dinner | `POST /api/host/dinners/:id/cancel` |
| Record attendance | `PUT /api/host/dinners/:id/attendance` |

Replace demo-data calls with API calls gradually, one workflow at a time. Add loading, empty, and error states as part of each integration. The current frontend display helpers can later move from `data/demo-data.js` into `utils/` as real data replaces the fixtures.

## Rules and security

The server determines the current user from authentication, checks dinner ownership, decides whether real guest names can be returned, validates capacities, and enforces eligibility/attendance policies. Never trust browser-submitted host IDs or rely on hidden UI controls as authorization.

Keep database operations that must succeed together in a transaction. A UI eligibility check alone cannot prevent concurrent registrations from exceeding capacity.

When the backend is deployed, prefer serving frontend and `/api` under one origin. If they use separate origins, explicitly configure CORS and the chosen session/token handling. This package makes no deployment or authentication decisions yet.
