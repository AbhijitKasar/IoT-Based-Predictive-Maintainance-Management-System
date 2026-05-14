'use strict';

const SensorReading = require('../models/SensorReading');
const MLPrediction = require('../models/MLPrediction');
const AnomalyLog = require('../models/AnomalyLog');
const { catchAsync } = require('../middleware/errorHandler');

/**
 * GET /api/dashboard/stats
 * Aggregate statistics for the dashboard header tiles.
 * Expected daily readings: 1 per 3s = 28800 readings/day
 */
const getDashboardStats = catchAsync(async (req, res) => {
  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [latestReading, latestPrediction, anomaliesToday, readingsToday] =
    await Promise.all([
      SensorReading.findOne().lean().sort({ timestamp: -1 }),
      MLPrediction.findOne().lean().sort({ timestamp: -1 }),
      AnomalyLog.countDocuments({ detectedAt: { $gte: startOfDay } }),
      SensorReading.countDocuments({ timestamp: { $gte: startOfDay } }),
    ]);

  const lastAnomaly = await AnomalyLog.findOne()
    .lean()
    .sort({ detectedAt: -1 })
    .select('detectedAt');

  // System uptime: proportion of expected readings that actually arrived
  const EXPECTED_DAILY = 28800; // 24h × 3600s / 3s per reading
  const systemUptimePercent =
    readingsToday > 0
      ? Math.min(100, parseFloat(((readingsToday / EXPECTED_DAILY) * 100).toFixed(1)))
      : 0;

  res.json({
    success: true,
    latestReading,
    latestPrediction,
    currentStatus: latestReading?.status || 'HEALTHY',
    anomaliesToday,
    totalReadingsToday: readingsToday,
    systemUptimePercent,
    lastAnomalyAt: lastAnomaly?.detectedAt || null,
  });
});

module.exports = { getDashboardStats };
