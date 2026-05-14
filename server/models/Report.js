'use strict';

const mongoose = require('mongoose');

const reportSchema = new mongoose.Schema(
  {
    generatedAt: { type: Date, default: Date.now },
    rangeHours: { type: Number, default: 24 },

    // Absolute path to saved PDF file on disk
    pdfPath: { type: String, required: true },

    // Aggregate statistics for the report period
    anomalyCount: { type: Number, default: 0 },
    avgTemperature: Number,
    avgCurrent: Number,
    avgVoltage: Number,
    avgVibration: Number,
    peakTemperature: Number,
    peakVibration: Number,

    // Twilio delivery tracking
    sentViaWhatsApp: { type: Boolean, default: false },
    sentAt: { type: Date },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Report', reportSchema);
