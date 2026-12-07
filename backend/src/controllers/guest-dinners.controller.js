/* HTTP entry point; identity always comes from authentication middleware. */
const service = require('../services/guest-dinners.service');

async function listGuestDinners(req, res, next) {
  try {
    const dinners = await service.listGuestDinners(req.user.id);
    res.set('Cache-Control', 'no-store').json(dinners);
  } catch (error) { next(error); }
}

async function getGuestDinner(req, res, next) {
  try { res.set('Cache-Control', 'no-store').json(await service.getGuestDinner(req.user.id, req.params.id)); }
  catch (error) { next(error); }
}
async function cancelGuestRegistration(req, res, next) {
  try { res.set('Cache-Control', 'no-store').json(await service.cancelGuestRegistration(req.user.id, req.params.id)); }
  catch (error) { next(error); }
}
module.exports = { listGuestDinners, getGuestDinner, cancelGuestRegistration };
