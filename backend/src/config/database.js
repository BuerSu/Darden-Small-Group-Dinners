import pg from "pg";
import { readFileSync } from "node:fs";
// Server-only PostgreSQL pool with certificate verification.
export class DatabasePool {
  constructor({ connectionString, ssl = true, caFile, pool } = {}) {
    if (!pool) {
      let parsed;
      try {
        parsed = new URL(connectionString);
      } catch {
        throw new Error(
          "DATABASE_URL must be a valid PostgreSQL connection string.",
        );
      }
      if (!["postgres:", "postgresql:"].includes(parsed.protocol))
        throw new Error("Use a PostgreSQL database connection string.");
      // pg connection-string SSL options otherwise replace the explicit TLS config.
      for (const key of ["sslmode", "sslcert", "sslkey", "sslrootcert", "ssl"])
        parsed.searchParams.delete(key);
      connectionString = parsed.toString();
    }
    this.pool =
      pool ||
      new pg.Pool({
        connectionString,
        max: 5,
        connectionTimeoutMillis: 8000,
        idleTimeoutMillis: 30000,
        ssl: ssl
          ? {
              rejectUnauthorized: true,
              ...(caFile ? { ca: readFileSync(caFile, "utf8") } : {}),
            }
          : false,
      });
    this.pool.on?.("error", () =>
      console.error("Database connection was interrupted."),
    );
  }
  async close() { await this.pool.end(); }
}
