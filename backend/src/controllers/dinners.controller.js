/* HTTP layer for dinners: reads the request, calls the service, sends the response. */
const dinnersService = require('../services/dinners.service');
const registrationsService = require('../services/registrations.service');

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

// POST /api/dinners — the signed-in student creates a dinner they host.
// The host always comes from requireUser (req.user.id), never from the body.
async function createDinner(req, res, next) {
  try {
    const dinner = await dinnersService.createDinner(req.user.id, req.body);
    res.status(201).set('Cache-Control', 'no-store');
    res.json({ dinner });
  } catch (error) {
    next(error);
  }
}

// GET /api/dinners/:id — one dinner with its guest roster, dietary needs and
// attendance. The service decides what this user may see.
async function getDinnerDetails(req, res, next) {
  try {
    const dinner = await dinnersService.getDinnerDetails(req.user.id, req.params.id);
    res.set('Cache-Control', 'no-store');
    res.json({ dinner });
  } catch (error) {
    next(error);
  }
}

async function getRegistrationContext(req, res, next) {
  try {
    const context = await registrationsService.getRegistrationContext(req.user.id, req.params.id);
    res.set('Cache-Control', 'no-store').json(context);
  } catch (error) { next(error); }
}

async function registerForDinner(req, res, next) {
  try {
    const result = await registrationsService.registerForDinner(req.user.id, req.params.id, req.body);
    res.status(201).set('Cache-Control', 'no-store').json(result);
  } catch (error) { next(error); }
}

module.exports = { getRegistrationContext, registerForDinner, listAvailableDinners, createDinner, getDinnerDetails };
