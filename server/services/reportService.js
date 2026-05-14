'use strict';

const path = require('path');
const fs = require('fs');
const PDFDocument = require('pdfkit');
const SensorReading = require('../models/SensorReading');
const AnomalyLog = require('../models/AnomalyLog');
const Report = require('../models/Report');
const { THRESHOLDS } = require('./anomalyService');

// Ensure reports directory exists
const REPORTS_DIR = path.join(process.cwd(), 'reports');
if (!fs.existsSync(REPORTS_DIR)) {
  fs.mkdirSync(REPORTS_DIR, { recursive: true });
}

// ── Color helpers ─────────────────────────────────────────────────────────────

const STATUS_COLOR = {
  HEALTHY: [0, 200, 140],
  WARNING: [251, 191, 36],
  'CRITICAL FAULT': [239, 68, 68],
};

// ── PDF builder helpers ───────────────────────────────────────────────────────

const drawHRule = (doc, y, color = [30, 45, 69]) => {
  doc.moveTo(50, y).lineTo(545, y).strokeColor(color).lineWidth(0.5).stroke();
};

const drawTableHeader = (doc, headers, cols, y, bgColor = [17, 24, 39]) => {
  doc.rect(50, y, 495, 18).fill(bgColor);
  headers.forEach((h, i) => {
    doc
      .fillColor([148, 163, 184])
      .font('Helvetica-Bold')
      .fontSize(8)
      .text(h, cols[i], y + 5, { width: (cols[i + 1] || 545) - cols[i] - 4, align: 'left' });
  });
  return y + 18;
};

const drawTableRow = (doc, cells, cols, y, odd = false) => {
  if (odd) doc.rect(50, y, 495, 16).fill([20, 30, 50]);
  cells.forEach((cell, i) => {
    doc
      .fillColor([241, 245, 249])
      .font('Helvetica')
      .fontSize(8)
      .text(String(cell ?? '—'), cols[i], y + 4, {
        width: (cols[i + 1] || 545) - cols[i] - 4,
        align: 'left',
      });
  });
  return y + 16;
};

// ── Recommendation engine ─────────────────────────────────────────────────────

const getRecommendations = (faultTypes) => {
  const recs = [];
  const ft = faultTypes.map((f) => f.toUpperCase());

  if (ft.includes('HIGH TEMPERATURE'))
    recs.push('🌡  Check cooling fan and ventilation around the motor. Clean heat sink fins.');
  if (ft.includes('EXCESSIVE VIBRATION'))
    recs.push('🔩  Inspect mounting bolts and check for rotor imbalance. Tighten all fasteners.');
  if (ft.includes('OVER CURRENT'))
    recs.push('⚡  Check for motor overload or winding fault. Reduce mechanical load immediately.');
  if (ft.includes('VOLTAGE FLUCTUATION'))
    recs.push('🔌  Check power supply stability and incoming line voltage. Inspect supply connections.');

  const mlTypes = faultTypes.map((f) => f.toLowerCase());
  if (mlTypes.includes('bearing_wear'))
    recs.push('🔧  Schedule bearing inspection and lubrication within 7 days.');
  if (mlTypes.includes('imbalance'))
    recs.push('⚖️   Check rotor balance. Look for attached debris or worn parts.');
  if (mlTypes.includes('overload'))
    recs.push('📉  Motor overload detected by ML model. Review duty cycle and load.');
  if (mlTypes.includes('no_load'))
    recs.push('🔍  No-load condition detected. Check coupling and driven equipment.');
  if (mlTypes.includes('misalignment'))
    recs.push('📐  Shaft misalignment detected. Perform laser alignment check.');

  if (recs.length === 0)
    recs.push('✅  No critical recommendations. Continue routine maintenance schedule.');

  return recs;
};

// ── Main report generator ─────────────────────────────────────────────────────

/**
 * generate — builds a PDFKit report for the given time range.
 * @param {object} options - { rangeHours: number }
 * @returns {Promise<object>} Saved Report mongoose document
 */
const generate = async ({ rangeHours = 24 } = {}) => {
  const now = new Date();
  const from = new Date(now.getTime() - rangeHours * 60 * 60 * 1000);

  // ── Fetch data ──────────────────────────────────────────────────────────────

  const readings = await SensorReading.find({
    timestamp: { $gte: from, $lte: now },
  })
    .lean()
    .sort({ timestamp: 1 });

  const anomalies = await AnomalyLog.find({
    detectedAt: { $gte: from, $lte: now },
  })
    .lean()
    .sort({ detectedAt: -1 });

  // ── Compute statistics ──────────────────────────────────────────────────────

  let avgTemp = 0,
    avgCurrent = 0,
    avgVoltage = 0,
    avgVibration = 0,
    peakTemp = 0,
    peakVib = 0;

  if (readings.length > 0) {
    const sum = readings.reduce(
      (acc, r) => ({
        temp: acc.temp + r.temperature,
        cur: acc.cur + r.current,
        volt: acc.volt + r.voltage,
        vib: acc.vib + r.vibration.total,
      }),
      { temp: 0, cur: 0, volt: 0, vib: 0 }
    );
    const n = readings.length;
    avgTemp = sum.temp / n;
    avgCurrent = sum.cur / n;
    avgVoltage = sum.volt / n;
    avgVibration = sum.vib / n;
    peakTemp = Math.max(...readings.map((r) => r.temperature));
    peakVib = Math.max(...readings.map((r) => r.vibration.total));
  }

  // Overall health — worst status in period
  const hasFault = anomalies.some((a) => a.severity === 'CRITICAL FAULT');
  const hasWarning = anomalies.some((a) => a.severity === 'WARNING');
  const overallStatus = hasFault ? 'CRITICAL FAULT' : hasWarning ? 'WARNING' : 'HEALTHY';
  const statusColor = STATUS_COLOR[overallStatus];

  // Unique fault types for recommendations
  const faultTypes = [...new Set(anomalies.map((a) => a.faultType))];

  // ── PDF filename ────────────────────────────────────────────────────────────

  const dateStr = now
    .toISOString()
    .replace(/:/g, '-')
    .replace('T', '_')
    .substring(0, 16);
  const fileName = `report_${dateStr}.pdf`;
  const pdfPath = path.join(REPORTS_DIR, fileName);

  // ── Build PDF ───────────────────────────────────────────────────────────────

  await new Promise((resolve, reject) => {
    const doc = new PDFDocument({
      size: 'A4',
      margin: 50,
      info: {
        Title: 'Predictive Maintenance Report',
        Author: 'IoT Maintenance System',
        Subject: `ESP32-001 — ${rangeHours}h Report`,
      },
    });

    const stream = fs.createWriteStream(pdfPath);
    doc.pipe(stream);
    stream.on('finish', resolve);
    stream.on('error', reject);

    // Dark background
    doc.rect(0, 0, 595, 842).fill([10, 14, 26]);

    // ── Header ────────────────────────────────────────────────────────────────
    doc.rect(0, 0, 595, 70).fill([17, 24, 39]);
    doc
      .fillColor([0, 255, 157])
      .font('Helvetica-Bold')
      .fontSize(20)
      .text('⚡ PREDICTIVE MAINTENANCE REPORT', 50, 20);
    doc
      .fillColor([148, 163, 184])
      .font('Helvetica')
      .fontSize(9)
      .text(
        `Device: ESP32-001   |   Period: Last ${rangeHours}h   |   Generated: ${now.toLocaleString('en-IN')}`,
        50,
        48
      );

    let y = 90;

    // ── Executive Summary Box ─────────────────────────────────────────────────
    doc.rect(50, y, 495, 100).fill([17, 24, 39]).stroke([30, 45, 69]);
    doc
      .fillColor([148, 163, 184])
      .font('Helvetica-Bold')
      .fontSize(9)
      .text('EXECUTIVE SUMMARY', 60, y + 8);

    // Status badge
    doc
      .rect(60, y + 22, 120, 22)
      .fill(statusColor);
    doc
      .fillColor([10, 14, 26])
      .font('Helvetica-Bold')
      .fontSize(10)
      .text(overallStatus, 62, y + 28, { width: 116, align: 'center' });

    // Summary stats
    const summaryLeft = 200;
    doc.fillColor([241, 245, 249]).font('Helvetica').fontSize(9);
    doc.text(`Anomalies Detected: ${anomalies.length}`, summaryLeft, y + 22);
    doc.text(`Avg Temperature: ${avgTemp.toFixed(1)}°C  |  Peak: ${peakTemp.toFixed(1)}°C`, summaryLeft, y + 36);
    doc.text(`Avg Current: ${avgCurrent.toFixed(2)}A  |  Avg Voltage: ${avgVoltage.toFixed(1)}V`, summaryLeft, y + 50);
    doc.text(`Avg Vibration: ${avgVibration.toFixed(2)}  |  Peak Vibration: ${peakVib.toFixed(2)}`, summaryLeft, y + 64);
    doc.text(
      hasFault
        ? '⚠️  CRITICAL conditions detected. Immediate action required.'
        : hasWarning
        ? '⚠️  Warning conditions detected. Schedule inspection.'
        : '✅  System operating within normal parameters.',
      summaryLeft,
      y + 78
    );

    y += 116;

    // ── Threshold Reference Table ─────────────────────────────────────────────
    doc.fillColor([148, 163, 184]).font('Helvetica-Bold').fontSize(10).text('THRESHOLD REFERENCE (Firmware Values)', 50, y);
    y += 14;
    const thCols = [50, 200, 320, 450, 545];
    y = drawTableHeader(doc, ['Parameter', 'Warning Threshold', 'Fault Threshold', 'Normal Range'], thCols, y);
    const thRows = [
      ['Temperature', '> 50.0 °C', '—', '0 – 50 °C'],
      ['Vibration (total)', '> 15.0', '—', '0 – 15'],
      ['Current', '—', '> 20.0 A', '0 – 20 A'],
      ['Voltage', '< 180 V or > 240 V', '—', '180 – 240 V'],
    ];
    thRows.forEach((row, i) => {
      y = drawTableRow(doc, row, thCols, y, i % 2 === 0);
    });
    y += 12;
    drawHRule(doc, y);
    y += 12;

    // ── Sensor Statistics Table ───────────────────────────────────────────────
    doc.fillColor([148, 163, 184]).font('Helvetica-Bold').fontSize(10).text('SENSOR STATISTICS', 50, y);
    y += 14;

    if (readings.length === 0) {
      doc.fillColor([148, 163, 184]).font('Helvetica').fontSize(9).text('No readings in this period.', 60, y);
      y += 20;
    } else {
      const stCols = [50, 160, 240, 320, 400, 470, 545];
      y = drawTableHeader(
        doc,
        ['Sensor', 'Min', 'Max', 'Average', 'Peak', 'Unit', 'Status'],
        stCols,
        y
      );

      const computeStats = (arr) => ({
        min: Math.min(...arr),
        max: Math.max(...arr),
        avg: arr.reduce((a, b) => a + b, 0) / arr.length,
      });

      const tStats = computeStats(readings.map((r) => r.temperature));
      const vStats = computeStats(readings.map((r) => r.voltage));
      const cStats = computeStats(readings.map((r) => r.current));
      const vibStats = computeStats(readings.map((r) => r.vibration.total));

      const statsRows = [
        ['Temperature', tStats.min.toFixed(1), tStats.max.toFixed(1), tStats.avg.toFixed(1), peakTemp.toFixed(1), '°C', tStats.max > 50 ? 'WARN' : 'OK'],
        ['Voltage', vStats.min.toFixed(1), vStats.max.toFixed(1), vStats.avg.toFixed(1), vStats.max.toFixed(1), 'V', (vStats.min < 180 || vStats.max > 240) ? 'WARN' : 'OK'],
        ['Current', cStats.min.toFixed(2), cStats.max.toFixed(2), cStats.avg.toFixed(2), cStats.max.toFixed(2), 'A', cStats.max > 20 ? 'FAULT' : 'OK'],
        ['Vibration', vibStats.min.toFixed(2), vibStats.max.toFixed(2), vibStats.avg.toFixed(2), peakVib.toFixed(2), '', vibStats.max > 15 ? 'WARN' : 'OK'],
      ];
      statsRows.forEach((row, i) => {
        y = drawTableRow(doc, row, stCols, y, i % 2 === 0);
      });
    }

    y += 12;
    drawHRule(doc, y);
    y += 12;

    // ── Anomaly Detail Table ──────────────────────────────────────────────────
    doc.fillColor([148, 163, 184]).font('Helvetica-Bold').fontSize(10).text(`ANOMALY DETAIL (${anomalies.length} events)`, 50, y);
    y += 14;

    if (anomalies.length === 0) {
      doc.fillColor([0, 255, 157]).font('Helvetica').fontSize(9).text('No anomalies detected in this period. ✅', 60, y);
      y += 20;
    } else {
      const aCols = [50, 130, 230, 300, 380, 445, 545];
      y = drawTableHeader(
        doc,
        ['Time', 'Fault Type', 'Source', 'Severity', 'Temp°C', 'Current A', 'Vibration'],
        aCols,
        y
      );
      anomalies.slice(0, 30).forEach((a, i) => {
        const t = new Date(a.detectedAt).toLocaleTimeString('en-IN', { hour12: false });
        y = drawTableRow(
          doc,
          [
            t,
            a.faultType,
            a.source === 'ml_model' ? 'ML MODEL' : 'SENSOR',
            a.severity,
            a.sensorSnapshot?.temperature?.toFixed(1) ?? '—',
            a.sensorSnapshot?.current?.toFixed(2) ?? '—',
            a.sensorSnapshot?.vibration_total?.toFixed(2) ?? '—',
          ],
          aCols,
          y,
          i % 2 === 0
        );
        // Page break guard
        if (y > 760) {
          doc.addPage();
          doc.rect(0, 0, 595, 842).fill([10, 14, 26]);
          y = 50;
        }
      });
    }

    y += 16;
    drawHRule(doc, y);
    y += 16;

    // ── Recommendations ───────────────────────────────────────────────────────
    doc.fillColor([148, 163, 184]).font('Helvetica-Bold').fontSize(10).text('RECOMMENDATIONS', 50, y);
    y += 14;
    const recs = getRecommendations(faultTypes);
    recs.forEach((rec) => {
      doc.fillColor([241, 245, 249]).font('Helvetica').fontSize(9).text(rec, 60, y, { width: 480 });
      y += 16;
    });

    // ── Footer ────────────────────────────────────────────────────────────────
    const footerY = 810;
    doc.rect(0, footerY - 5, 595, 37).fill([17, 24, 39]);
    doc
      .fillColor([100, 116, 139])
      .font('Helvetica')
      .fontSize(8)
      .text(
        'Generated by IoT Predictive Maintenance System  |  Device: ESP32-001  |  CONFIDENTIAL',
        50,
        footerY,
        { align: 'center', width: 495 }
      );

    doc.end();
  });

  // ── Save report record ───────────────────────────────────────────────────────

  const reportDoc = await Report.create({
    rangeHours,
    pdfPath,
    anomalyCount: anomalies.length,
    avgTemperature: avgTemp,
    avgCurrent,
    avgVoltage,
    avgVibration,
    peakTemperature: peakTemp,
    peakVibration: peakVib,
  });

  console.log(`[REPORT] Generated: ${fileName} (${anomalies.length} anomalies)`);
  return reportDoc;
};

module.exports = { generate };
