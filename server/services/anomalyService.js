'use strict';

const AnomalyLog = require('../models/AnomalyLog');
const alertService = require('./alertService');

/**
 * Threshold values — mirror of ESP32 firmware constants.
 * These are the single source of truth on the server side.
 * Also exported so GET /api/config/thresholds can serve them to the frontend.
 */
const THRESHOLDS = {
  TEMPERATURE_WARNING: 50.0,  // °C — matches firmware tempThreshold
  VIBRATION_WARNING: 15.0,    // sum of abs(x)+abs(y)+abs(z) — matches firmware vibrationThreshold
  CURRENT_FAULT: 20.0,        // A  — matches firmware currentThreshold
  VOLTAGE_LOW: 180.0,         // V  — matches firmware voltage lower bound
  VOLTAGE_HIGH: 240.0,        // V  — matches firmware voltage upper bound
  ML_CRITICAL_CONF: 90.0,     // %  — ML confidence above this → CRITICAL FAULT
  ML_WARNING_CONF: 70.0,      // %  — ML confidence above this → WARNING
};

/**
 * evaluate — core anomaly detection function.
 * Runs on EVERY incoming POST from the ESP32.
 * Re-validates all threshold logic server-side (mirrors firmware).
 *
 * @param {object} sensorData - Saved SensorReading document
 * @param {object} mlData     - Saved MLPrediction document
 * @returns {Array} anomalies - Array of detected anomaly objects
 */
const evaluate = async (sensorData, mlData) => {
  const anomalies = [];

  // ── 1. Threshold-based checks (mirror firmware logic exactly) ──────────────

  if (sensorData.temperature > THRESHOLDS.TEMPERATURE_WARNING) {
    anomalies.push({
      source: 'threshold',
      faultType: 'HIGH TEMPERATURE',
      severity: 'WARNING',
    });
  }

  if (sensorData.vibration.total > THRESHOLDS.VIBRATION_WARNING) {
    anomalies.push({
      source: 'threshold',
      faultType: 'EXCESSIVE VIBRATION',
      severity: 'WARNING',
    });
  }

  if (sensorData.current > THRESHOLDS.CURRENT_FAULT) {
    anomalies.push({
      source: 'threshold',
      faultType: 'OVER CURRENT',
      severity: 'CRITICAL FAULT',
    });
  }

  if (
    sensorData.voltage < THRESHOLDS.VOLTAGE_LOW ||
    sensorData.voltage > THRESHOLDS.VOLTAGE_HIGH
  ) {
    anomalies.push({
      source: 'threshold',
      faultType: 'VOLTAGE FLUCTUATION',
      severity: 'WARNING',
    });
  }

  // ── 2. ML model evaluation ─────────────────────────────────────────────────

  if (mlData && mlData.predictedClass && mlData.predictedClass !== 'normal') {
    const severity =
      mlData.confidence >= THRESHOLDS.ML_CRITICAL_CONF ? 'CRITICAL FAULT' : 'WARNING';
    anomalies.push({
      source: 'ml_model',
      faultType: mlData.predictedClass,
      severity,
      confidence: mlData.confidence,
    });
  }

  // ── 3. Persist each anomaly and fire critical alerts ───────────────────────

  const snapshot = {
    temperature: sensorData.temperature,
    voltage: sensorData.voltage,
    current: sensorData.current,
    vibration_total: sensorData.vibration.total,
  };

  for (const anomaly of anomalies) {
    await AnomalyLog.create({
      deviceId: sensorData.deviceId || 'ESP32-001',
      source: anomaly.source,
      faultType: anomaly.faultType,
      severity: anomaly.severity,
      confidence: anomaly.confidence,
      sensorSnapshot: snapshot,
    });

    if (anomaly.severity === 'CRITICAL FAULT') {
      await alertService.sendCriticalAlert({
        ...sensorData.toObject ? sensorData.toObject() : sensorData,
        faultType: anomaly.faultType,
      });
    }
  }

  return anomalies;
};

module.exports = { evaluate, THRESHOLDS };
