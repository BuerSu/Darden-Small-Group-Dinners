const express = require('express');
const { requireUser } = require('../middleware/auth.middleware');
const controller = require('../controllers/guest-dinners.controller');
const { requireSameOriginJson } = require('../middleware/request-origin.middleware');

const router = express.Router();
router.get('/guest/dinners', requireUser, controller.listGuestDinners);
router.get('/guest/dinners/:id', requireUser, controller.getGuestDinner);
router.post('/guest/dinners/:id/cancel', requireUser, requireSameOriginJson, controller.cancelGuestRegistration);
module.exports = router;
