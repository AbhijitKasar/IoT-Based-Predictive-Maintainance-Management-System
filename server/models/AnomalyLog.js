'use strict';

const mongoose = require('mongoose');

const anomalyLogSchema = new mongoose.Schema(
  {
    deviceId: { type: String, default: 'ESP32-001' },

    // 'threshold' = triggered by ESP32 firmware threshold logic (re-validated server-side)
    // 'ml_model'  = triggered by Edge Impulse TinyML classification result
    source: {
      type: String,
      enum: ['threshold', 'ml_model'],
      required: true,
    },

    // Fault type — covers all 4 threshold faults and all 5 ML fault classes
    faultType: {
      type: String,
      enum: [
        // Threshold-based faults (match firmware warning strings exactly)
        'HIGH TEMPERATURE',    // temperature > 50°C
        'EXCESSIVE VIBRATION', // vibration.total > 15
        'OVER CURRENT',        // current > 20A
        'VOLTAGE FLUCTUATION', // voltage < 180 or > 240

        // ML model fault classes (Edge Impulse)
        'bearing_wear',
        'imbalance',
        'overload',
        'no_load',
        'misalignment',
      ],
      required: true,
    },

    severity: {
      type: String,
      enum: ['WARNING', 'CRITICAL FAULT'],
      required: true,
    },

    // Confidence percentage — only populated for ml_model anomalies
    confidence: { type: Number, min: 0, max: 100 },

    // Sensor values captured at the exact moment of detection (embedded, not a ref)
    sensorSnapshot: {
      temperature: Number,
      voltage: Number,
      current: Number,
      vibration_total: Number,
    },

    detectedAt: { type: Date, default: Date.now, index: true },
    resolvedAt: { type: Date, default: null },
    alertSent: { type: Boolean, default: false },
  },
  { timestamps: true }
);

// Index for sorted anomaly log queries
anomalyLogSchema.index({ detectedAt: -1 });
anomalyLogSchema.index({ deviceId: 1, detectedAt: -1 });

module.exports = mongoose.model('AnomalyLog', anomalyLogSchema);
