/* Starts the backend: loads backend/.env, checks settings, and listens. Run with `npm start`. */
const path = require('node:path');

process.loadEnvFile(path.resolve(__dirname, '../.env'));

const { createApp } = require('./app');

const host = process.env.HOST || '127.0.0.1';
const port = Number(process.env.PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('PORT must be 1–65535.');

if (process.env.AUTH_MODE === 'demo') {
  if (process.env.NODE_ENV === 'production') throw new Error('AUTH_MODE=demo is not allowed in production.');
  if (!['127.0.0.1', 'localhost', '::1'].includes(host)) throw new Error('AUTH_MODE=demo only runs on a loopback HOST.');
}

// Express 5 passes listen errors (such as a busy port) to this callback instead of throwing.
createApp().listen(port, host, error => {
  if (error) {
    console.error(error.code === 'EADDRINUSE'
      ? `Port ${port} is already in use, probably by another copy of this server. Stop it, or set a different PORT in backend/.env.`
      : `Could not start the server: ${error.message}`);
    process.exit(1);
  }
  console.log(`Darden dinners: http://localhost:${port}/Guests/Browsing-dinner-events.html\nPress Ctrl+C to stop.`);
});
