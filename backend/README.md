# Backend — reserved for the API phase

No backend application, API endpoint, database pool, or authentication has been implemented in this reorganization. The current `npm run dev` command serves the frontend only.

Use JavaScript/Node.js when implementing the backend. A small Express app can be added later without changing the frontend folder structure.

## Responsibilities

| Folder/file | Responsibility | Example future file |
| --- | --- | --- |
| `src/app.js` | Create the API app, mount routes and middleware | Add when the first endpoint is built |
| `src/server.js` | Read server configuration and start listening | Add with the API app |
| `src/routes/` | Bind HTTP methods and paths to handlers | `dinners.routes.js` |
| `src/controllers/` | Validate request shape, invoke services, format HTTP responses | `dinners.controller.js` |
| `src/services/` | Enforce business rules and coordinate workflows | `dinners.service.js` |
| `src/repositories/` | Parameterized SQL, reads, writes, and transaction boundaries | `dinners.repository.js` |
| `src/middleware/` | Authenticate users, check access, handle errors | `auth.middleware.js` |
| `src/config/` | Read server-only environment and configure the database client | `database.js` |
| `tests/` | API, service, and database integration checks | Add alongside implemented features |

The controller is the HTTP entry point for business operations. Services keep that controller readable by holding rules such as hosting eligibility and whether guest names may be revealed. The backend must enforce these rules even if the UI also disables an action.

Create a real `.env` from `.env.example` only when the backend is implemented. Do not commit it. Configure environment loading explicitly at that time; the static frontend server does not read this file.
