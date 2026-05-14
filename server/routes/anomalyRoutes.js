'use strict';

const express = require('express');
const router = express.Router();
const anomalyController = require('../controllers/anomalyController');

// GET /api/anomalies?limit=20&page=1
router.get('/', anomalyController.getAnomalies);

// GET /api/anomalies/frequency — 7-day stacked bar chart data
router.get('/frequency', anomalyController.getAnomalyFrequency);

module.exports = router;
