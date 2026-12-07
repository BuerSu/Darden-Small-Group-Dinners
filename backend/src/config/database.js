/* Server-only database pool. Reads DATABASE_URL and SSL settings from backend/.env. */
const fs = require('node:fs');
const path = require('node:path');
const { Pool } = require('pg');

const repoRoot = path.resolve(__dirname, '../../..');

// DATABASE_SSL=true        encrypted and verified with the Supabase CA certificate (recommended)
// DATABASE_SSL=no-verify   encrypted but the server certificate is not checked (local development only)
// DATABASE_SSL=false       no encryption (local Postgres only)
function sslOptions() {
  const mode = (process.env.DATABASE_SSL || 'true').trim().toLowerCase();
  if (mode === 'false') return false;
  if (mode === 'no-verify') {
    if (process.env.NODE_ENV === 'production') throw new Error('DATABASE_SSL=no-verify is not allowed in production.');
    return { rejectUnauthorized: false };
  }
  const caFile = process.env.DATABASE_CA_FILE;
  if (!caFile) throw new Error('DATABASE_SSL=true needs DATABASE_CA_FILE (the Supabase CA certificate).');
  const caPath = path.resolve(repoRoot, caFile);
  if (!fs.existsSync(caPath)) {
    throw new Error(`Supabase CA certificate not found at ${caPath}. Download it from Supabase → Project Settings → Database → SSL Configuration.`);
  }
  return { ca: fs.readFileSync(caPath, 'utf8'), rejectUnauthorized: true };
}

let pool;

function getPool() {
  if (!pool) {
    if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is not set in backend/.env.');
    // pg lets sslmode in the URL override the ssl option, so remove it and rely on sslOptions().
    const url = new URL(process.env.DATABASE_URL);
    url.searchParams.delete('sslmode');
    pool = new Pool({ connectionString: url.toString(), ssl: sslOptions(), max: 5 });
  }
  return pool;
}

function query(text, params) {
  return getPool().query(text, params);
}

async function close() {
  if (pool) await pool.end();
  pool = undefined;
}

// Every operation in a transaction must use this checked-out client.
async function transaction(work) {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch { /* Preserve the original failure. */ }
    throw error;
  } finally {
    client.release();
  }
}

module.exports = { query, transaction, close };
