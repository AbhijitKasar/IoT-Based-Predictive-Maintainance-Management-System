'use strict';

/**
 * alertService.js
 * Twilio WhatsApp + SMS alert dispatcher.
 * Gracefully skips all alerts if TWILIO_ACCOUNT_SID is not set.
 */

let twilioClient = null;

// Initialize Twilio if credentials are present, otherwise use a mock client for demonstration
if (process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN) {
  const twilio = require('twilio');
  twilioClient = twilio(process.env.TWILIO_ACCOUNT_SID, process.env.TWILIO_AUTH_TOKEN);
  console.log('[ALERT] Twilio client initialized.');
} else {
  console.warn('[ALERT] Twilio credentials not set. Using MOCK Twilio client for demonstration.');
  twilioClient = {
    messages: {
      create: async (data) => {
        console.log(`\n=================================================`);
        console.log(`📱 MOCK SMS/WHATSAPP SENT`);
        console.log(`To: ${data.to}`);
        console.log(`From: ${data.from}`);
        console.log(`Body:\n${data.body}`);
        console.log(`=================================================\n`);
        return { sid: 'mock_sid_' + Date.now() };
      }
    }
  };
}

const getAlertPhone = () => {
  try {
    const fs = require('fs');
    const path = require('path');
    const configPath = path.join(__dirname, '../config/alertConfig.json');
    if (fs.existsSync(configPath)) {
      const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      return config.phoneNumber || process.env.ALERT_PHONE_NUMBER;
    }
  } catch {
    // Fall back to env
  }
  return process.env.ALERT_PHONE_NUMBER;
};

/**
 * Send a WhatsApp + SMS alert for a CRITICAL FAULT event.
 * @param {object} data - { temperature, voltage, current, vibration, faultType, deviceId }
 */
const sendCriticalAlert = async (data) => {
  if (!twilioClient) return;

  const phone = getAlertPhone();
  if (!phone || phone === '+91XXXXXXXXXX') {
    console.warn('[ALERT] No valid phone number configured. Skipping alert.');
    return;
  }

  const ts = new Date().toLocaleTimeString('en-IN', { hour12: false });
  const body =
    `🚨 CRITICAL FAULT — ${data.deviceId || 'ESP32-001'}\n` +
    `Fault: ${data.faultType}\n` +
    `Time: ${ts}\n` +
    `Temp: ${data.temperature?.toFixed(1)}°C | ` +
    `Current: ${data.current?.toFixed(2)}A | ` +
    `Vibration: ${data.vibration?.total?.toFixed(2)}\n` +
    `Voltage: ${data.voltage?.toFixed(1)}V`;

  try {
    // WhatsApp
    if (process.env.TWILIO_WHATSAPP_FROM) {
      await twilioClient.messages.create({
        from: process.env.TWILIO_WHATSAPP_FROM,
        to: `whatsapp:${phone}`,
        body,
      });
      console.log(`[ALERT] WhatsApp sent to ${phone}`);
    }

    // SMS
    if (process.env.TWILIO_SMS_FROM) {
      await twilioClient.messages.create({
        from: process.env.TWILIO_SMS_FROM,
        to: phone,
        body,
      });
      console.log(`[ALERT] SMS sent to ${phone}`);
    }
  } catch (err) {
    console.error(`[ALERT] Twilio send failed: ${err.message}`);
  }
};

/**
 * Send daily report summary via WhatsApp.
 * @param {object} report - Report mongoose document
 */
const sendDailyReport = async (report) => {
  if (!twilioClient) return;

  const phone = getAlertPhone();
  if (!phone || phone === '+91XXXXXXXXXX') return;

  const body =
    `📊 Daily Maintenance Report — ${new Date().toLocaleDateString('en-IN')}\n` +
    `Device: ESP32-001\n` +
    `Anomalies: ${report.anomalyCount}\n` +
    `Avg Temp: ${report.avgTemperature?.toFixed(1)}°C | ` +
    `Avg Current: ${report.avgCurrent?.toFixed(2)}A\n` +
    `Avg Voltage: ${report.avgVoltage?.toFixed(1)}V | ` +
    `Avg Vibration: ${report.avgVibration?.toFixed(2)}\n` +
    `Download: http://localhost:${process.env.PORT || 3000}/api/reports/${report._id}/download`;

  try {
    if (process.env.TWILIO_WHATSAPP_FROM) {
      await twilioClient.messages.create({
        from: process.env.TWILIO_WHATSAPP_FROM,
        to: `whatsapp:${phone}`,
        body,
      });
      console.log('[ALERT] Daily report WhatsApp sent.');
    }
  } catch (err) {
    console.error(`[ALERT] Daily report send failed: ${err.message}`);
  }
};

module.exports = { sendCriticalAlert, sendDailyReport };
