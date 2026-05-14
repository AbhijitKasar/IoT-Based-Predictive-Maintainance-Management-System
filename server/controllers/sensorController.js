'use strict';

const SensorReading = require('../models/SensorReading');
const MLPrediction = require('../models/MLPrediction');
const anomalyService = require('../services/anomalyService');
const { catchAsync } = require('../middleware/errorHandler');

// Map ESP32 status string → LED state
const STATUS_TO_LED = {
  'HEALTHY': 'GREEN',
  'WARNING': 'YELLOW',
  'CRITICAL FAULT': 'RED',
};

/**
 * POST /api/sensors
 * Receives every data packet from the ESP32 every 3 seconds.
 */
const receiveSensorData = catchAsync(async (req, res) => {
  const {
    deviceId = 'ESP32-001',
    temperature,
    voltage,
    current,
    vibration,
    status,
    warnings = [],
    timestamp,
    predicted_class,
    confidence,
  } = req.body;

  // Basic validation
  if (temperature === undefined || voltage === undefined || current === undefined || vibration === undefined || !status) {
    return res.status(400).json({ success: false, message: 'Missing required sensor fields.' });
  }

  // ── 1. Save SensorReading ──────────────────────────────────────────────────
  const reading = await SensorReading.create({
    deviceId,
    temperature,
    voltage,
    current,
    vibration: {
      x: vibration.x,
      y: vibration.y,
      z: vibration.z,
      total: vibration.total,
    },
    status,
    warnings,
    ledState: STATUS_TO_LED[status] || 'GREEN',
    timestamp: timestamp ? new Date(timestamp) : new Date(),
  });

  // ── 2. Save MLPrediction ───────────────────────────────────────────────────
  const mlPrediction = await MLPrediction.create({
    sensorReadingId: reading._id,
    deviceId,
    predictedClass: predicted_class || 'normal',
    confidence: confidence !== undefined ? confidence : 100,
  });

  // ── 3. Run anomaly detection ───────────────────────────────────────────────
  const anomalies = await anomalyService.evaluate(reading, mlPrediction);

  // ── 4. Emit via Socket.IO ──────────────────────────────────────────────────
  const io = req.app.get('io');
  if (io) {
    io.emit('new_sensor_data', {
      _id: reading._id,
      deviceId: reading.deviceId,
      temperature: reading.temperature,
      voltage: reading.voltage,
      current: reading.current,
      vibration: reading.vibration,
      status: reading.status,
      warnings: reading.warnings,
      ledState: reading.ledState,
      timestamp: reading.timestamp,
      predicted_class: mlPrediction.predictedClass,
      confidence: mlPrediction.confidence,
      anomaliesDetected: anomalies.length,
      anomalies,
    });
  }

  // ── 5. Respond ─────────────────────────────────────────────────────────────
  res.status(201).json({
    success: true,
    id: reading._id,
    anomaliesDetected: anomalies.length,
  });
});

/**
 * GET /api/sensors/live
 * Returns last 60 readings sorted ascending (oldest first) for chart prefill.
 */
const getLiveReadings = catchAsync(async (req, res) => {
  const readings = await SensorReading.find()
    .lean()
    .sort({ timestamp: -1 })
    .limit(60);

  // Reverse to chronological order for chart rendering (oldest → newest)
  readings.reverse();

  res.json({ success: true, count: readings.length, data: readings });
});

/**
 * GET /api/sensors/history?range=24h|7d|30d
 * Returns hourly averaged sensor values for the requested range.
 */
const getHistory = catchAsync(async (req, res) => {
  const range = req.query.range || '24h';
  let hoursBack = 24;
  if (range === '7d') hoursBack = 168;
  if (range === '30d') hoursBack = 720;

  const from = new Date(Date.now() - hoursBack * 60 * 60 * 1000);

  const agg = await SensorReading.aggregate([
    { $match: { timestamp: { $gte: from } } },
    {
      $group: {
        _id: {
          $dateToString: {
            format: hoursBack <= 24 ? '%H:00' : '%Y-%m-%d',
            date: '$timestamp',
          },
        },
        temperature: { $avg: '$temperature' },
        voltage: { $avg: '$voltage' },
        current: { $avg: '$current' },
        vibration: { $avg: '$vibration.total' },
        count: { $sum: 1 },
      },
    },
    { $sort: { _id: 1 } },
  ]);

  res.json({
    success: true,
    labels: agg.map((a) => a._id),
    temperature: agg.map((a) => parseFloat(a.temperature.toFixed(2))),
    voltage: agg.map((a) => parseFloat(a.voltage.toFixed(2))),
    current: agg.map((a) => parseFloat(a.current.toFixed(3))),
    vibration: agg.map((a) => parseFloat(a.vibration.toFixed(3))),
  });
});

module.exports = { receiveSensorData, getLiveReadings, getHistory };
