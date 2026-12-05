const express = require('express');
const { requireHostUser } = require('../middleware/auth.middleware');
const hostDinnersController = require('../controllers/host-dinners.controller');

const router = express.Router();

router.get('/host/dinners', requireHostUser, hostDinnersController.listHostedDinners);

module.exports = router;
