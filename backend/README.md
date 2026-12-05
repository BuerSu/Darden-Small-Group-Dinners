# Backend

A small Express app that serves `frontend/public` and the `/api` endpoints from one address. Start it with `npm start`. `npm run dev` still serves the frontend only, without the API.

Implemented so far: `GET /api/dinners` (Browse dinners), `POST /api/dinners` (Create a dinner), `GET /api/dinners/:id` (Dinner details), `GET /api/host/dinners` (Host dashboard), a `pg` database pool, and demo-only sign-in (`AUTH_MODE=demo`: student pages use `DEMO_STUDENT_ID`, host pages use `DEMO_HOST_ID`). Host update/cancel/check-in and real Supabase Auth sign-in are not built yet.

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

Create a real `.env` from `.env.example` and never commit it. `src/server.js` loads it with `process.loadEnvFile`; the static frontend server does not read this file.
