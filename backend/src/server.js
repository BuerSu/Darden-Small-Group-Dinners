/* Runtime settings come from the hosting environment or optional backend/.env. */
const path = require('node:path');
const { createApp } = require('./app');

function loadEnvironment(load = process.loadEnvFile) {
  try { load(path.resolve(__dirname, '../.env')); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
}

function serverSettings(env = process.env) {
  const host = env.HOST || '127.0.0.1';
  const port = Number(env.PORT || 3000);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be 1–65535.');
  if (env.AUTH_MODE === 'demo') {
    if (env.NODE_ENV === 'production') throw new Error('AUTH_MODE=demo is not allowed in production.');
    if (!['127.0.0.1', 'localhost', '::1'].includes(host)) throw new Error('AUTH_MODE=demo only runs on a loopback HOST.');
  }
  return { host, port };
}

function startServer(env = process.env, app = createApp(), logger = console) {
  const { host, port } = serverSettings(env);
  return app.listen(port, host, error => {
    if (error) {
      logger.error(error.code === 'EADDRINUSE' ? `Port ${port} is already in use.` : 'Could not start the server.');
      process.exitCode = 1;
      return;
    }
    logger.log(`Darden dinners listening on ${host}:${port}`);
  });
}

if (require.main === module) {
  loadEnvironment();
  const server = startServer();
  const { startEmailWorker } = require('./workers/email.worker');
  try { const stop = startEmailWorker(); server.once('close', stop); }
  catch { console.error('Email configuration is invalid. Saved notifications remain queued; correct backend/.env and restart.'); }
}

module.exports = { loadEnvironment, serverSettings, startServer };
