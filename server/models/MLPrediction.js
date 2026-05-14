'use strict';

const mongoose = require('mongoose');

const mlPredictionSchema = new mongoose.Schema(
  {
    sensorReadingId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'SensorReading',
      required: true,
    },
    deviceId: { type: String, default: 'ESP32-001' },

    // Edge Impulse TinyML classification result
    // Defaults to 'normal' when no ML model is running on ESP32
    predictedClass: {
      type: String,
      enum: ['normal', 'bearing_wear', 'imbalance', 'overload', 'no_load', 'misalignment'],
      default: 'normal',
    },

    // Confidence percentage 0–100; defaults to 100 when no ML model present
    confidence: { type: Number, default: 100, min: 0, max: 100 },

    timestamp: { type: Date, default: Date.now, index: true },
  },
  { timestamps: true }
);

module.exports = mongoose.model('MLPrediction', mlPredictionSchema);
