'use strict';

const express = require('express');
const router = express.Router();
const sensorController = require('../controllers/sensorController');
const { catchAsync } = require('../middleware/errorHandler');
const { THRESHOLDS } = require('../services/anomalyService');

// POST /api/sensors — receive ESP32 payload
router.post('/', sensorController.receiveSensorData);

// GET /api/sensors/live — last 60 readings for chart prefill
router.get('/live', sensorController.getLiveReadings);

// GET /api/sensors/history?range=24h|7d|30d — hourly averages
router.get('/history', sensorController.getHistory);

// GET /api/config/thresholds — serve firmware-exact thresholds to frontend
// Mounted on sensorRoutes and also re-exported from app.js under /api/config
router.get('/thresholds', (req, res) => {
  res.json({
    success: true,
    temperature: { warning: THRESHOLDS.TEMPERATURE_WARNING },
    vibration:   { warning: THRESHOLDS.VIBRATION_WARNING },
    current:     { fault: THRESHOLDS.CURRENT_FAULT },
    voltage:     { low: THRESHOLDS.VOLTAGE_LOW, high: THRESHOLDS.VOLTAGE_HIGH },
  });
});

module.exports = router;
