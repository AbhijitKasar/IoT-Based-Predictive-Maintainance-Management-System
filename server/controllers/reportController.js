'use strict';

const path = require('path');
const fs = require('fs');
const Report = require('../models/Report');
const reportService = require('../services/reportService');
const { catchAsync } = require('../middleware/errorHandler');

/**
 * POST /api/reports/generate
 * Body: { rangeHours: 24 }
 */
const generateReport = catchAsync(async (req, res) => {
  const rangeHours = parseInt(req.body.rangeHours) || 24;

  const report = await reportService.generate({ rangeHours });

  res.status(201).json({
    success: true,
    reportId: report._id,
    anomalyCount: report.anomalyCount,
    downloadUrl: `/api/reports/${report._id}/download`,
  });
});

/**
 * GET /api/reports/:id/download
 * Streams the PDF file to the browser.
 */
const downloadReport = catchAsync(async (req, res) => {
  const report = await Report.findById(req.params.id).lean();

  if (!report) {
    return res.status(404).json({ success: false, message: 'Report not found.' });
  }

  if (!fs.existsSync(report.pdfPath)) {
    return res.status(404).json({ success: false, message: 'PDF file not found on disk.' });
  }

  const fileName = path.basename(report.pdfPath);
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition', `attachment; filename="${fileName}"`);

  const stream = fs.createReadStream(report.pdfPath);
  stream.pipe(res);
  stream.on('error', (err) => {
    console.error(`[REPORT] Stream error: ${err.message}`);
    if (!res.headersSent) res.status(500).json({ success: false, message: 'File stream error.' });
  });
});

module.exports = { generateReport, downloadReport };
