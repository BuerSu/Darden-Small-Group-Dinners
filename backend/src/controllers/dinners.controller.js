/* HTTP layer for dinners: reads the request, calls the service, sends the response. */
const dinnersService = require('../services/dinners.service');

// GET /api/dinners — upcoming dinners a student can browse and sign up for,
// plus every topic so the filter can list topics that have no dinners yet.
async function listAvailableDinners(req, res, next) {
  try {
    const dinners = await dinnersService.listAvailableDinners(req.user.id);
    res.set('Cache-Control', 'no-store');
    res.json({ dinners, topics: dinnersService.listTopicCategories() });
  } catch (error) {
    next(error);
  }
}

module.exports = { listAvailableDinners };
