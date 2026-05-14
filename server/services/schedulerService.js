'use strict';

const cron = require('node-cron');
const reportService = require('./reportService');
const alertService = require('./alertService');

/**
 * schedulerService.js
 * Registers all cron jobs. Called once from server.js at startup.
 */

const initScheduler = () => {
  // ── Daily 08:00 report ───────────────────────────────────────────────────
  cron.schedule('0 8 * * *', async () => {
    console.log('[SCHEDULER] Generating daily 24h report...');
    try {
      const report = await reportService.generate({ rangeHours: 24 });
      await alertService.sendDailyReport(report);
      console.log(`[SCHEDULER] Daily report complete. Anomalies: ${report.anomalyCount}`);
    } catch (err) {
      console.error(`[SCHEDULER] Daily report failed: ${err.message}`);
    }
  });

  console.log('[SCHEDULER] Cron jobs registered. Daily report at 08:00.');
};

module.exports = { initScheduler };
