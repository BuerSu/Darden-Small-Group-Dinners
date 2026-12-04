const express = require('express');
const { requireUser } = require('../middleware/auth.middleware');
const dinnersController = require('../controllers/dinners.controller');

const router = express.Router();

router.get('/dinners', requireUser, dinnersController.listAvailableDinners);

module.exports = router;
