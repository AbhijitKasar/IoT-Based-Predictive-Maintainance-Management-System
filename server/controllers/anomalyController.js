'use strict';

const AnomalyLog = require('../models/AnomalyLog');
const { catchAsync } = require('../middleware/errorHandler');

/**
 * GET /api/anomalies?limit=20&page=1
 * Returns paginated anomaly log, newest first.
 */
const getAnomalies = catchAsync(async (req, res) => {
  const limit = Math.min(parseInt(req.query.limit) || 20, 100);
  const page = Math.max(parseInt(req.query.page) || 1, 1);
  const skip = (page - 1) * limit;

  const [anomalies, total] = await Promise.all([
    AnomalyLog.find()
      .lean()
      .sort({ detectedAt: -1 })
      .skip(skip)
      .limit(limit),
    AnomalyLog.countDocuments(),
  ]);

  res.json({
    success: true,
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
    data: anomalies,
  });
});

/**
 * GET /api/anomalies/frequency
 * Returns last 7 days of anomaly counts grouped by severity per day.
 * Used by the stacked bar chart.
 */
const getAnomalyFrequency = catchAsync(async (req, res) => {
  const from = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const agg = await AnomalyLog.aggregate([
    { $match: { detectedAt: { $gte: from } } },
    {
      $group: {
        _id: {
          day: { $dateToString: { format: '%Y-%m-%d', date: '$detectedAt' } },
          severity: '$severity',
        },
        count: { $sum: 1 },
      },
    },
    { $sort: { '_id.day': 1 } },
  ]);

  res.json({ success: true, data: agg });
});

module.exports = { getAnomalies, getAnomalyFrequency };
