'use strict';

require('dotenv').config({ path: require('path').join(__dirname, '../.env') });

const mongoose = require('mongoose');
const SensorReading = require('../server/models/SensorReading');
const MLPrediction = require('../server/models/MLPrediction');
const AnomalyLog = require('../server/models/AnomalyLog');

// ── Firmware-exact thresholds ─────────────────────────────────────────────────
const TEMP_WARN    = 50.0;
const VIB_WARN     = 15.0;
const CURRENT_FAULT = 20.0;
const VOLT_LOW     = 180.0;
const VOLT_HIGH    = 240.0;

// ── Utility helpers ───────────────────────────────────────────────────────────
const rand = (min, max) => Math.random() * (max - min) + min;
const clamp = (v, min, max) => Math.min(Math.max(v, min), max);

/**
 * Compute status and warnings from sensor values using exact firmware logic.
 */
const computeStatus = (temperature, voltage, current, vibrationTotal) => {
  let warning = false;
  let fault = false;
  const warnings = [];

  if (temperature > TEMP_WARN) {
    warning = true;
    warnings.push('HIGH TEMPERATURE');
  }
  if (vibrationTotal > VIB_WARN) {
    warning = true;
    warnings.push('EXCESSIVE VIBRATION');
  }
  if (current > CURRENT_FAULT) {
    fault = true;
    warnings.push('OVER CURRENT');
  }
  if (voltage < VOLT_LOW || voltage > VOLT_HIGH) {
    warning = true;
    warnings.push('VOLTAGE FLUCTUATION');
  }

  const status = fault ? 'CRITICAL FAULT' : warning ? 'WARNING' : 'HEALTHY';
  const ledState = fault ? 'RED' : warning ? 'YELLOW' : 'GREEN';
  return { status, warnings, ledState };
};

/**
 * Generate 200 readings simulating a motor degradation scenario.
 *
 * Timeline:
 *   Readings   1–139 : Normal healthy operation
 *   Readings 140–159 : Vibration rises (X/Y ramp to ±3.0) → EXCESSIVE VIBRATION WARNING
 *   Readings 160–165 : Voltage dips to 172–178V → VOLTAGE FLUCTUATION WARNING
 *   Reading      170 : Temperature spikes to 52°C → HIGH TEMPERATURE WARNING
 *   Readings 178–185 : Current spikes to 21–23A  → CRITICAL FAULT: OVER CURRENT
 *   Readings 186–200 : Recovery — all values return to normal
 */
const generateReadings = () => {
  const readings = [];
  const now = new Date();
  const TOTAL = 200;
  const INTERVAL_MS = 3000; // 3 seconds per reading (matches firmware delay)

  // Start timestamp: work backwards from now
  const baseTime = new Date(now.getTime() - TOTAL * INTERVAL_MS);

  for (let i = 1; i <= TOTAL; i++) {
    const timestamp = new Date(baseTime.getTime() + i * INTERVAL_MS);

    // ── Temperature ────────────────────────────────────────────────────────────
    let temperature;
    if (i === 170) {
      temperature = rand(51, 53); // HIGH TEMPERATURE spike
    } else if (i >= 165 && i <= 177) {
      temperature = rand(46, 50); // Approaching threshold
    } else if (i >= 186) {
      temperature = rand(35, 43); // Recovery
    } else {
      temperature = rand(35, 48); // Normal
    }

    // ── Voltage ────────────────────────────────────────────────────────────────
    let voltage;
    if (i >= 160 && i <= 165) {
      voltage = rand(172, 178); // VOLTAGE FLUCTUATION dip
    } else if (i >= 186) {
      voltage = rand(213, 228); // Recovery
    } else {
      voltage = rand(210, 230); // Normal
    }

    // ── Current ───────────────────────────────────────────────────────────────
    let current;
    if (i >= 178 && i <= 185) {
      current = rand(21, 23); // OVER CURRENT fault
    } else if (i >= 186) {
      current = rand(1.5, 3.0); // Recovery
    } else {
      current = rand(1.5, 3.5); // Normal
    }

    // ── Vibration ─────────────────────────────────────────────────────────────
    let vib_x, vib_y, vib_z;
    if (i >= 140 && i <= 185) {
      // Ramp vibration from normal to excessive
      const rampFactor = Math.min(1, (i - 140) / 20); // 0 → 1 over first 20 steps
      const spread = 0.5 + rampFactor * 2.5; // 0.5 → 3.0
      vib_x = rand(-spread, spread);
      vib_y = rand(-spread * 0.7, spread * 0.7);
      vib_z = rand(9.4, 10.1);
    } else if (i >= 186) {
      // Recovery
      vib_x = rand(-0.3, 0.3);
      vib_y = rand(-0.2, 0.2);
      vib_z = rand(9.7, 10.0);
    } else {
      // Normal idle: gravity dominates Z, small X/Y noise
      vib_x = rand(-0.5, 0.5);
      vib_y = rand(-0.3, 0.3);
      vib_z = rand(9.6, 10.0);
    }

    const vibTotal = Math.abs(vib_x) + Math.abs(vib_y) + Math.abs(vib_z);

    // ── Status (exact firmware logic) ─────────────────────────────────────────
    const { status, warnings, ledState } = computeStatus(
      temperature,
      voltage,
      current,
      vibTotal
    );

    readings.push({
      deviceId: 'ESP32-001',
      timestamp,
      temperature: parseFloat(temperature.toFixed(2)),
      voltage: parseFloat(voltage.toFixed(2)),
      current: parseFloat(current.toFixed(3)),
      vibration: {
        x: parseFloat(vib_x.toFixed(4)),
        y: parseFloat(vib_y.toFixed(4)),
        z: parseFloat(vib_z.toFixed(4)),
        total: parseFloat(vibTotal.toFixed(4)),
      },
      status,
      warnings,
      ledState,
    });
  }

  return readings;
};

// ── Main seed function ────────────────────────────────────────────────────────
const seed = async () => {
  console.log('\n[SEED] Connecting to MongoDB...');
  await mongoose.connect(process.env.MONGODB_URI || 'mongodb://localhost:27017/iot_maintenance');
  console.log('[SEED] Connected.\n');

  // Clear existing data
  console.log('[SEED] Clearing existing collections...');
  await Promise.all([
    SensorReading.deleteMany({}),
    MLPrediction.deleteMany({}),
    AnomalyLog.deleteMany({}),
  ]);
  console.log('[SEED] Collections cleared.\n');

  // Generate and insert readings
  const readings = generateReadings();
  console.log(`[SEED] Inserting ${readings.length} sensor readings...`);

  const savedReadings = await SensorReading.insertMany(readings);
  console.log(`[SEED] ✓ ${savedReadings.length} SensorReadings inserted.`);

  // Create MLPredictions for each reading (all normal — no ML model in seed)
  const mlDocs = savedReadings.map((r) => ({
    sensorReadingId: r._id,
    deviceId: r.deviceId,
    predictedClass: 'normal',
    confidence: 100,
    timestamp: r.timestamp,
  }));
  await MLPrediction.insertMany(mlDocs);
  console.log(`[SEED] ✓ ${mlDocs.length} MLPredictions inserted.`);

  // Create AnomalyLog entries for readings that have warnings/faults
  const anomalyDocs = [];
  for (const r of savedReadings) {
    if (r.status === 'CRITICAL FAULT' || r.status === 'WARNING') {
      for (const warning of r.warnings) {
        // Map warning string to fault type and severity
        const isFault = warning === 'OVER CURRENT';
        anomalyDocs.push({
          deviceId: r.deviceId,
          source: 'threshold',
          faultType: warning,
          severity: isFault ? 'CRITICAL FAULT' : 'WARNING',
          sensorSnapshot: {
            temperature: r.temperature,
            voltage: r.voltage,
            current: r.current,
            vibration_total: r.vibration.total,
          },
          detectedAt: r.timestamp,
          alertSent: false,
        });
      }
    }
  }

  if (anomalyDocs.length > 0) {
    await AnomalyLog.insertMany(anomalyDocs);
    console.log(`[SEED] ✓ ${anomalyDocs.length} AnomalyLog entries inserted.`);
  }

  // Summary
  const counts = {
    healthy: readings.filter((r) => r.status === 'HEALTHY').length,
    warning: readings.filter((r) => r.status === 'WARNING').length,
    critical: readings.filter((r) => r.status === 'CRITICAL FAULT').length,
  };

  console.log('\n[SEED] ─────────────────────────────────────────────');
  console.log(`[SEED] Scenario Summary:`);
  console.log(`[SEED]   HEALTHY        : ${counts.healthy} readings`);
  console.log(`[SEED]   WARNING        : ${counts.warning} readings`);
  console.log(`[SEED]   CRITICAL FAULT : ${counts.critical} readings`);
  console.log(`[SEED]   Total anomalies: ${anomalyDocs.length} events`);
  console.log('[SEED] ─────────────────────────────────────────────');
  console.log('[SEED] ✅ Seed complete! Run: npm run dev\n');

  await mongoose.disconnect();
};

seed().catch((err) => {
  console.error('[SEED] Fatal error:', err.message);
  process.exit(1);
});
