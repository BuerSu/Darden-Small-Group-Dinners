/* The API app. Serves frontend/public and /api from one origin, so no CORS setup is needed. */
const path = require('node:path');
const express = require('express');
const dinnersRoutes = require('./routes/dinners.routes');
const hostRoutes = require('./routes/host.routes');
const { notFound, handleError } = require('./middleware/error.middleware');

const publicDir = path.resolve(__dirname, '../../frontend/public');

function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.set('X-Content-Type-Options', 'nosniff');
    next();
  });

  app.use(express.json({ limit: '64kb' }));
  app.use('/api', dinnersRoutes);
  app.use('/api', hostRoutes);
  app.use('/api', notFound);

  app.get('/', (req, res) => res.redirect('/Hosts/host-dashboard.html'));
  app.use(express.static(publicDir, { dotfiles: 'ignore' }));

  app.use(handleError);
  return app;
}

module.exports = { createApp };
