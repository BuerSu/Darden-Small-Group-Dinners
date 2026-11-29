# Node API

Run from the project root with `npm start`. Configuration is read from `backend/.env`; copy `.env.example` and set the real PostgreSQL URL before starting.

The backend now implements the registration-status/cancellation story and the supporting host reads/updates. See the root README for schema permissions, optional fixtures, API paths, and local sample account IDs.

Controllers delegate to services; services enforce ownership, the 36-hour deadline, and event/capacity validation. Repositories use parameterized SQL and transactions, not the historical SQL RPCs.

Cancellation locks the dinner before the registration, matching the order used by host mutations. The database clock is read after acquiring locks. Updating a registration status releases its seats through the active-registration calculation; no redundant counter is stored. If a step fails, the transaction rolls back. The host sees cancelled registration counts on the next API read.

A dedicated database login should inherit the `dinner_api_backend` group defined in migration 003. Its read access is trusted and server-only. Repository reads are scoped by the authenticated identity, while write policies also check the transaction-local identity. Never expose that login, its password, or this backend directory as static assets.

The original v2 triggers and other RPCs are retained. Direct execution of the older cancellation RPC is revoked in migration 003 so it cannot bypass the new API's deadline.
