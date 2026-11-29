# Participant registration story — database version

This supersedes the browser-only registration prototype. Follow the root README to configure `backend/.env`, run migration 003, optionally seed the current-dated examples, and start the full app.

Implemented: owned registration list/detail, current dinner status and host messages, family/dietary data, registration cancellation until exactly 36 hours before the event, host roster/seat count awareness, and host update/cancellation APIs.

Deadline policy: use 36 elapsed hours before the dinner's current `starts_at`, inclusive at the deadline. A host reschedule changes the deadline. Completed, started, attendance-marked, and host-cancelled registrations cannot be cancelled through this endpoint. Repeating a previously successful registration cancellation is safe and returns the current cancelled record.

The server uses database time after locking the dinner and registration. Browser controls and the browser clock are advisory only. There is no new business-rule SQL function and no new table. Existing application structural constraints and RLS remain in place.

Host awareness is provided in the database-backed application. No email or push is sent, and no email worker is started. The optional fixture seed creates no outbox jobs.

Local sample identity is for localhost development only. It is not mock persistence: changes remain in Supabase after reload and server restart. Public deployment requires actual Supabase Auth and a server-only database login.
