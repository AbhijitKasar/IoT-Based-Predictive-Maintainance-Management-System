'use strict';

const express = require('express');
const path = require('path');
const { THRESHOLDS } = require('./services/anomalyService');
const { errorHandler } = require('./middleware/errorHandler');

const sensorRoutes    = require('./routes/sensorRoutes');
const dashboardRoutes = require('./routes/dashboardRoutes');
const anomalyRoutes   = require('./routes/anomalyRoutes');
const reportRoutes    = require('./routes/reportRoutes');

const app = express();

// ── Middleware ─────────────────────────────────────────────────────────────────
app.use(express.json({ limit: '1mb' }));
app.use(express.urlencoded({ extended: false }));

// ── Static files ───────────────────────────────────────────────────────────────
app.use(express.static(path.join(__dirname, '../public')));

// ── API routes ─────────────────────────────────────────────────────────────────
app.use('/api/sensors',   sensorRoutes);
app.use('/api/dashboard', dashboardRoutes);
app.use('/api/anomalies', anomalyRoutes);
app.use('/api/reports',   reportRoutes);

// GET /api/config/thresholds — also accessible at this canonical path
app.get('/api/config/thresholds', (req, res) => {
  res.json({
    success: true,
    temperature: { warning: THRESHOLDS.TEMPERATURE_WARNING },
    vibration:   { warning: THRESHOLDS.VIBRATION_WARNING },
    current:     { fault: THRESHOLDS.CURRENT_FAULT },
    voltage:     { low: THRESHOLDS.VOLTAGE_LOW, high: THRESHOLDS.VOLTAGE_HIGH },
  });
});

// ── Catch-all: serve index.html for any unmatched route ───────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

// ── Global error handler (must be LAST) ───────────────────────────────────────
app.use(errorHandler);

module.exports = app;
