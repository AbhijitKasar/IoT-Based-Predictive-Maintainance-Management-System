'use strict';

const mongoose = require('mongoose');

const sensorReadingSchema = new mongoose.Schema(
  {
    deviceId: { type: String, default: 'ESP32-001', index: true },
    timestamp: { type: Date, default: Date.now, index: true },

    // Physical sensor values
    temperature: { type: Number, required: true }, // °C — DS18B20 on GPIO 4
    voltage: { type: Number, required: true },     // V  — ZMPT101B on GPIO 34, range 0–250
    current: { type: Number, required: true },     // A  — ACS712 on GPIO 35, range 0–30

    // MPU6050 on I2C (SDA:21, SCL:22)
    vibration: {
      x: { type: Number, required: true },   // m/s² — accelerometer X axis
      y: { type: Number, required: true },   // m/s² — accelerometer Y axis
      z: { type: Number, required: true },   // m/s² — accelerometer Z axis
      total: { type: Number, required: true }, // abs(x)+abs(y)+abs(z) — computed on ESP32
    },

    // Status computed by ESP32 firmware using exact thresholds:
    //   temp>50 || vibration>15 || voltage<180 || voltage>240 → WARNING
    //   current>20 → CRITICAL FAULT
    status: {
      type: String,
      enum: ['HEALTHY', 'WARNING', 'CRITICAL FAULT'],
      required: true,
    },

    // Active warning strings, e.g. ["HIGH TEMPERATURE", "VOLTAGE FLUCTUATION"]
    warnings: { type: [String], default: [] },

    // Mirror of ESP32 LED state (derived server-side from status)
    ledState: {
      type: String,
      enum: ['GREEN', 'YELLOW', 'RED'],
    },
  },
  { timestamps: true }
);

// Compound index for fast time-range queries per device
sensorReadingSchema.index({ timestamp: -1 });
sensorReadingSchema.index({ deviceId: 1, timestamp: -1 });

module.exports = mongoose.model('SensorReading', sensorReadingSchema);
