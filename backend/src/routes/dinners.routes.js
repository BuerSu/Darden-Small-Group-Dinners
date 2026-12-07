const express = require('express');
const { requireUser } = require('../middleware/auth.middleware');
const dinnersController = require('../controllers/dinners.controller');

const router = express.Router();

// One resource, one path: POST /api/dinners creates what GET /api/dinners lists.
// There is no separate /api/host/dinners — the host is the signed-in user.
router.get('/dinners', requireUser, dinnersController.listAvailableDinners);
router.post('/dinners', requireUser, dinnersController.createDinner);
router.get('/dinners/:id', requireUser, dinnersController.getDinnerDetails);

router.get('/dinners/:id/registration', requireUser, dinnersController.getRegistrationContext);
router.post('/dinners/:id/registrations', requireUser, dinnersController.registerForDinner);

module.exports = router;
