# IoT-Based Predictive Maintenance System

A production-ready predictive maintenance web application for an **ESP32 microcontroller** with 4 industrial sensors. The system ingests live sensor data every 3 seconds, detects anomalies using firmware-exact thresholds, streams real-time updates to a dark industrial dashboard, and generates PDF health reports with optional Twilio WhatsApp/SMS alerts.

---

## Features

- **Live Sensor Dashboard** — dark industrial SCADA-style UI with real-time updates via Socket.IO
- **4 Live Charts** — Temperature, Voltage, Current, and Vibration (X/Y/Z axes) with threshold lines
- **Animated Motor SVG** — rotor speed driven by vibration total; glow ring color matches ESP32 LED state
- **Circular Gauges** — SVG arc gauges for Temperature (°C) and Current (A) with color zones
- **ML Classification Card** — displays Edge Impulse TinyML predicted class + confidence bar
- **Anomaly Log** — real-time table with SENSOR / ML MODEL source badges, row-flash animation
- **Toast Notifications** — bottom-right alert stack, auto-dismiss in 8 seconds
- **PDF Reports** — generated via PDFKit with sensor stats, anomaly table, and recommendations
- **WhatsApp / SMS Alerts** — Twilio integration for critical fault notifications
- **Daily Scheduled Report** — auto-generates at 08:00 every day via node-cron
- **Historical Charts** — 24h / 7d / 30d tabbed view with hourly averages

---

## Prerequisites

- **Node.js v18+** — [https://nodejs.org](https://nodejs.org)
- **MongoDB** — [https://www.mongodb.com/try/download/community](https://www.mongodb.com/try/download/community) (running on `localhost:27017`)
- **Twilio account** *(optional)* — [https://www.twilio.com](https://www.twilio.com) — only needed for WhatsApp/SMS alerts

---

## Setup

```bash
# 1. Clone the repository
git clone <repo-url>
cd iot-maintenance

# 2. Install dependencies
npm install

# 3. Configure environment
cp .env.example .env
# Edit .env and fill in your MongoDB URI and Twilio credentials

# 4. Seed the database with 200 realistic test readings
npm run seed

# 5. Start the development server
npm run dev
# → Server running at http://localhost:3000
```

---

## ESP32 Integration

The ESP32 firmware sends a **POST** request every 3 seconds to:
```
POST http://<server-ip>:3000/api/sensors
Content-Type: application/json
```

**JSON Payload (exact format):**
```json
{
  "deviceId": "ESP32-001",
  "temperature": 43.5,
  "voltage": 218.4,
  "current": 2.3,
  "vibration": {
    "x": 0.12,
    "y": -0.08,
    "z": 9.84,
    "total": 10.04
  },
  "status": "HEALTHY",
  "warnings": [],
  "timestamp": "2026-05-09T10:32:00Z"
}
```

> **Note:** `vibration.total` = `abs(x) + abs(y) + abs(z)` — NOT sqrt magnitude.  
> The `delay(3000)` in the firmware matches the 3-second cadence expected by the backend.

**With Edge Impulse TinyML model:**
```json
{
  "...all fields above...",
  "predicted_class": "bearing_wear",
  "confidence": 94.2
}
```

---

## Sensor Threshold Values

These match the firmware **exactly**. Changing them requires updating both the firmware and `server/services/anomalyService.js`.

| Sensor | Threshold | Trigger |
|--------|-----------|---------|
| Temperature | > 50.0 °C | WARNING: HIGH TEMPERATURE |
| Vibration (total) | > 15.0 | WARNING: EXCESSIVE VIBRATION |
| Current | > 20.0 A | CRITICAL FAULT: OVER CURRENT |
| Voltage | < 180V or > 240V | WARNING: VOLTAGE FLUCTUATION |

---

## Folder Structure

```
iot-maintenance/
├── server/
│   ├── config/
│   │   ├── db.js                  # MongoDB connection with retry logic
│   │   └── alertConfig.json       # Phone number storage (auto-created)
│   ├── models/
│   │   ├── SensorReading.js       # Raw sensor data from ESP32
│   │   ├── MLPrediction.js        # TinyML classification results
│   │   ├── AnomalyLog.js          # Anomaly events with sensor snapshot
│   │   └── Report.js              # Generated PDF report records
│   ├── routes/
│   │   ├── sensorRoutes.js        # POST /api/sensors, GET /api/sensors/*
│   │   ├── dashboardRoutes.js     # GET /api/dashboard/stats
│   │   ├── anomalyRoutes.js       # GET /api/anomalies
│   │   └── reportRoutes.js        # POST /api/reports/generate, GET download
│   ├── controllers/
│   │   ├── sensorController.js    # Ingest + fan-out sensor data
│   │   ├── dashboardController.js # Aggregate stats for header tiles
│   │   ├── anomalyController.js   # Paginated anomaly retrieval
│   │   └── reportController.js    # Trigger PDF generation + stream download
│   ├── services/
│   │   ├── anomalyService.js      # Threshold + ML evaluation engine
│   │   ├── reportService.js       # PDFKit report builder
│   │   ├── alertService.js        # Twilio WhatsApp + SMS dispatcher
│   │   └── schedulerService.js    # node-cron daily 08:00 report
│   ├── middleware/
│   │   └── errorHandler.js        # catchAsync + global error handler
│   ├── socket/
│   │   └── socketHandler.js       # Socket.IO setup + emit helpers
│   └── app.js                     # Express app (no HTTP listen)
├── public/
│   ├── index.html                 # Single-page dashboard
│   ├── css/style.css              # All styles + all keyframe animations
│   └── js/
│       ├── dashboard.js           # Socket.IO client + DOM update logic
│       ├── charts.js              # Chart.js 6 charts + live updates
│       └── motor.js               # Animated SVG motor component
├── reports/                       # PDF output directory (gitignored)
├── scripts/
│   └── seedData.js                # 200-reading degradation scenario seed
├── .env                           # Secrets (gitignored)
├── .env.example                   # Template for .env
├── .gitignore
├── package.json
├── README.md
└── server.js                      # Entry point: HTTP + Socket.IO
```

---

## API Reference

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/sensors` | Receive ESP32 sensor payload |
| GET | `/api/sensors/live` | Last 60 readings (for chart prefill) |
| GET | `/api/sensors/history?range=24h` | Hourly averages (24h/7d/30d) |
| GET | `/api/dashboard/stats` | Aggregate stats for header tiles |
| GET | `/api/anomalies?limit=20&page=1` | Paginated anomaly log |
| GET | `/api/config/thresholds` | Threshold values for frontend charts |
| POST | `/api/reports/generate` | Trigger PDF generation |
| GET | `/api/reports/:id/download` | Download PDF by report ID |
| PATCH | `/api/alerts/phone` | Update alert phone number |
