# Database scripts

- `migrations/`: reviewed, ordered schema changes. Example filename: `001_initial_schema.sql`.
- `seeds/`: repeatable sample/test data. Keep clearly separate from production data.

These folders are empty in this package. Review and place the appropriate existing Supabase SQL here rather than executing every historical version. Never rerun a fresh-install script against an existing database without reviewing what it does.

Keep structural integrity in PostgreSQL: primary keys, foreign keys, uniqueness, suitable checks, indexes, and access controls. Application rules and API workflows belong in backend JavaScript services and controllers. Database credentials belong in server configuration, never in SQL committed with passwords or in frontend assets.
