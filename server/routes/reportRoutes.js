'use strict';

const express = require('express');
const path = require('path');
const fs = require('fs');
const router = express.Router();
const reportController = require('../controllers/reportController');
const { catchAsync } = require('../middleware/errorHandler');

// POST /api/reports/generate
router.post('/generate', reportController.generateReport);

// GET /api/reports/:id/download
router.get('/:id/download', reportController.downloadReport);

// PATCH /api/alerts/phone — update alert phone number saved to config file
router.patch('/alerts/phone', catchAsync(async (req, res) => {
  const { phoneNumber } = req.body;
  if (!phoneNumber || !/^\+\d{10,15}$/.test(phoneNumber)) {
    return res.status(400).json({ success: false, message: 'Invalid phone number. Use E.164 format, e.g. +91XXXXXXXXXX' });
  }

  const configDir = path.join(__dirname, '../config');
  if (!fs.existsSync(configDir)) fs.mkdirSync(configDir, { recursive: true });

  const configPath = path.join(configDir, 'alertConfig.json');
  fs.writeFileSync(configPath, JSON.stringify({ phoneNumber }, null, 2));

  res.json({ success: true, message: `Alert phone number updated to ${phoneNumber}` });
}));

module.exports = router;
