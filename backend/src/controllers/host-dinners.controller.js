/* HTTP layer for the host dashboard: reads the request, calls the service, sends the response. */
const hostDinnersService = require('../services/host-dinners.service');

// GET /api/host/dinners — every dinner the signed-in user hosts, split into upcoming and past.
// The host is always the signed-in user; the browser never sends a host ID.
async function listHostedDinners(req, res, next) {
  try {
    const { upcoming, past } = await hostDinnersService.listHostedDinners(req.user.id);
    res.set('Cache-Control', 'no-store');
    res.json({ upcoming, past });
  } catch (error) {
    next(error);
  }
}

module.exports = { listHostedDinners };
