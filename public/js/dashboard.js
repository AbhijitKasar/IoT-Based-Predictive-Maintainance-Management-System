'use strict';

/**
 * dashboard.js
 * Socket.IO client, DOM update logic, gauges, ML card, toasts, anomaly log.
 */

// ── DOM refs ──────────────────────────────────────────────────────────────────
const $id = (id) => document.getElementById(id);

const clockEl        = $id('clock-display');
const connectionEl   = $id('connection-badge');
const alertCountEl   = $id('alert-count');
const statusBadgeEl  = $id('machine-status-badge');
const mlCardEl       = $id('ml-status-card');
const mlClassEl      = $id('ml-class-name');
const mlIconEl       = $id('ml-icon');
const mlFillEl       = $id('confidence-bar-fill');
const mlConfEl       = $id('ml-confidence-val');
const mlLastEl       = $id('ml-last-anomaly');
const anomalyTbody   = $id('anomaly-log-tbody');
const toastContainer = $id('toast-container');

// Metric tiles
const tileAnomalies  = $id('tile-anomalies');
const tileUptime     = $id('tile-uptime');
const tileReadings   = $id('tile-readings');

// ── State ──────────────────────────────────────────────────────────────────────
let alertCount = 0;
let lastAnomalyTime = null;
let thresholds = {};

// ── Clock ──────────────────────────────────────────────────────────────────────
function updateClock() {
  if (clockEl) {
    clockEl.textContent = new Date().toLocaleTimeString('en-IN', {
      hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
    });
  }
}
setInterval(updateClock, 1000);
updateClock();

// ── Last anomaly counter ───────────────────────────────────────────────────────
setInterval(() => {
  if (mlLastEl && lastAnomalyTime) {
    const mins = Math.floor((Date.now() - lastAnomalyTime) / 60000);
    mlLastEl.textContent = mins < 1 ? 'Last anomaly < 1m ago' : `Last anomaly ${mins}m ago`;
  }
}, 60000);

// ── Connection Badge ──────────────────────────────────────────────────────────
function setConnectionStatus(online) {
  if (!connectionEl) return;
  connectionEl.className = 'connection-badge ' + (online ? 'live' : 'offline');
  connectionEl.innerHTML = `<span class="dot"></span>${online ? 'LIVE' : 'OFFLINE'}`;
}

// ── Machine Status Badge ──────────────────────────────────────────────────────
function updateMachineStatusBadge(status) {
  if (!statusBadgeEl) return;
  const cls = status === 'HEALTHY' ? 'healthy' : status === 'WARNING' ? 'warning' : 'critical';
  const dot = status === 'HEALTHY' ? '●' : status === 'WARNING' ? '▲' : '🔴';
  statusBadgeEl.className = `machine-status-badge ${cls}`;
  statusBadgeEl.innerHTML = `<span class="dot"></span>${status}`;
}

// ── ML Status Card ────────────────────────────────────────────────────────────
const ML_CLASS_META = {
  normal:       { color: 'var(--color-healthy)',  icon: '✅', label: 'NORMAL' },
  bearing_wear: { color: 'var(--color-warning)',  icon: '⚠️', label: 'BEARING WEAR' },
  imbalance:    { color: 'var(--color-warning)',  icon: '⚠️', label: 'IMBALANCE' },
  misalignment: { color: 'var(--color-warning)',  icon: '⚠️', label: 'MISALIGNMENT' },
  overload:     { color: 'var(--color-critical)', icon: '🚨', label: 'OVERLOAD' },
  no_load:      { color: 'var(--color-critical)', icon: '🚨', label: 'NO LOAD' },
};

let lastPredictedClass = 'normal';

function updateMLCard(predictedClass, confidence) {
  const meta = ML_CLASS_META[predictedClass] || ML_CLASS_META.normal;

  if (mlClassEl) { mlClassEl.textContent = meta.label; mlClassEl.style.color = meta.color; }
  if (mlIconEl)  mlIconEl.textContent = meta.icon;
  if (mlFillEl)  { mlFillEl.style.width = confidence + '%'; mlFillEl.style.background = meta.color; }
  if (mlConfEl)  mlConfEl.textContent = confidence.toFixed(1) + '%';

  // Flash card border on non-normal class change
  if (predictedClass !== 'normal' && predictedClass !== lastPredictedClass && mlCardEl) {
    mlCardEl.style.animation = 'none';
    void mlCardEl.offsetWidth; // reflow
    mlCardEl.style.animation = 'card-flash-critical 0.5s ease 4';
  }
  lastPredictedClass = predictedClass;
}

// ── SVG Gauge Helper ──────────────────────────────────────────────────────────
function buildGauge(containerId, maxVal, unit, tickCount = 8) {
  const container = document.getElementById(containerId);
  if (!container) return null;

  const NS = 'http://www.w3.org/2000/svg';
  const W = 160, H = 160, CX = 80, CY = 88;
  const R = 60;
  const START_ANGLE = 220; // degrees (from 3 o'clock)
  const ARC_SPAN = 280;    // total arc in degrees
  const CIRCUMFERENCE = 2 * Math.PI * R;

  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.style.cssText = 'width:100%;height:100%;';

  const el = (tag, attrs = {}) => {
    const e = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
    return e;
  };

  const toRad = (deg) => (deg * Math.PI) / 180;

  // Track arc
  const trackArcLen = (ARC_SPAN / 360) * CIRCUMFERENCE;
  const trackStart = START_ANGLE;
  svg.appendChild(el('circle', {
    cx: CX, cy: CY, r: R,
    fill: 'none',
    stroke: '#1e293b',
    'stroke-width': '10',
    'stroke-dasharray': `${trackArcLen} ${CIRCUMFERENCE}`,
    'stroke-dashoffset': '0',
    transform: `rotate(${trackStart} ${CX} ${CY})`,
    'stroke-linecap': 'round',
  }));

  // Value arc
  const valueArc = el('circle', {
    cx: CX, cy: CY, r: R,
    fill: 'none',
    stroke: '#00ff9d',
    'stroke-width': '10',
    'stroke-dasharray': `0 ${CIRCUMFERENCE}`,
    'stroke-dashoffset': '0',
    transform: `rotate(${trackStart} ${CX} ${CY})`,
    'stroke-linecap': 'round',
    style: 'transition: stroke-dasharray 0.5s ease, stroke 0.3s ease;',
  });
  svg.appendChild(valueArc);

  // Tick marks
  for (let i = 0; i <= tickCount; i++) {
    const angle = toRad(START_ANGLE + (i / tickCount) * ARC_SPAN);
    const inner = R + 7;
    const outer = R + 14;
    svg.appendChild(el('line', {
      x1: CX + inner * Math.cos(angle), y1: CY + inner * Math.sin(angle),
      x2: CX + outer * Math.cos(angle), y2: CY + outer * Math.sin(angle),
      stroke: '#374151', 'stroke-width': '1.5',
    }));
  }

  // Value text
  const valueText = el('text', {
    x: CX, y: CY + 4,
    'text-anchor': 'middle',
    'dominant-baseline': 'middle',
    fill: '#f1f5f9',
    'font-family': "'JetBrains Mono', monospace",
    'font-size': '20',
    'font-weight': '600',
  });
  valueText.textContent = '—';
  svg.appendChild(valueText);

  // Unit text
  const unitText = el('text', {
    x: CX, y: CY + 22,
    'text-anchor': 'middle',
    fill: '#94a3b8',
    'font-family': "'JetBrains Mono', monospace",
    'font-size': '9',
  });
  unitText.textContent = unit;
  svg.appendChild(unitText);

  container.appendChild(svg);

  // Return updater function
  return function updateGauge(value, color) {
    const pct = Math.min(Math.max(value / maxVal, 0), 1);
    const arcLen = pct * trackArcLen;
    valueArc.setAttribute('stroke-dasharray', `${arcLen} ${CIRCUMFERENCE}`);
    valueArc.setAttribute('stroke', color);
    valueText.textContent = value.toFixed(1);
    valueText.setAttribute('fill', color);
  };
}

let updateTempGauge, updateCurrentGauge;

function initGauges(thresh) {
  const tempUpdater = buildGauge('gauge-temperature', 100, '°C');
  const curUpdater  = buildGauge('gauge-current', 30, 'A');

  updateTempGauge = (value) => {
    if (!tempUpdater) return;
    const color = value >= thresh.temperature.warning
      ? 'var(--color-critical)'
      : value >= thresh.temperature.warning - 10
      ? 'var(--color-warning)'
      : 'var(--color-healthy)';
    tempUpdater(value, color);
  };

  updateCurrentGauge = (value) => {
    if (!curUpdater) return;
    const color = value >= thresh.current.fault
      ? 'var(--color-critical)'
      : value >= thresh.current.fault - 5
      ? 'var(--color-warning)'
      : 'var(--color-healthy)';
    curUpdater(value, color);
  };
}

// ── Header stats update ───────────────────────────────────────────────────────
function updateHeaderStats(statsData) {
  if (tileAnomalies) tileAnomalies.textContent = statsData.anomaliesToday ?? '—';
  if (tileUptime)    tileUptime.textContent    = (statsData.systemUptimePercent ?? '—') + '%';
  if (tileReadings)  tileReadings.textContent  = statsData.totalReadingsToday ?? '—';
}

// ── Anomaly Log Table ─────────────────────────────────────────────────────────
function addAnomalyRow(anomaly) {
  if (!anomalyTbody) return;

  const isCritical = anomaly.severity === 'CRITICAL FAULT';
  const tr = document.createElement('tr');
  tr.className = (isCritical ? 'critical-row' : 'warning-row') + ' row-flash';

  const t = new Date(anomaly.detectedAt || Date.now()).toLocaleTimeString('en-IN', { hour12: false });
  const snap = anomaly.sensorSnapshot || {};
  const sourceLabel = anomaly.source === 'ml_model' ? 'ML MODEL' : 'SENSOR';
  const sourceCls   = anomaly.source === 'ml_model' ? 'ml' : 'sensor';
  const badgeCls    = isCritical ? 'critical' : 'warning';

  tr.innerHTML = `
    <td>${t}</td>
    <td><span class="fault-badge ${badgeCls}">${anomaly.faultType || '—'}</span></td>
    <td><span class="source-badge ${sourceCls}">${sourceLabel}</span></td>
    <td><span class="fault-badge ${badgeCls}">${anomaly.severity}</span></td>
    <td>${anomaly.confidence != null ? anomaly.confidence.toFixed(1) + '%' : '—'}</td>
    <td>${snap.temperature != null ? snap.temperature.toFixed(1) : '—'}</td>
    <td>${snap.vibration_total != null ? snap.vibration_total.toFixed(2) : '—'}</td>
    <td>${snap.current != null ? snap.current.toFixed(2) : '—'}</td>
    <td>${snap.voltage != null ? snap.voltage.toFixed(1) : '—'}</td>
  `;

  // Prepend (newest first), remove empty state row
  const emptyRow = anomalyTbody.querySelector('.empty-row');
  if (emptyRow) emptyRow.remove();

  anomalyTbody.insertBefore(tr, anomalyTbody.firstChild);

  // Keep table to max 50 rows
  while (anomalyTbody.rows.length > 50) {
    anomalyTbody.deleteRow(anomalyTbody.rows.length - 1);
  }

  // Remove flash class after animation
  tr.addEventListener('animationend', () => tr.classList.remove('row-flash'), { once: true });
}

function populateAnomalyTable(anomalies) {
  if (!anomalyTbody) return;
  anomalyTbody.innerHTML = '';
  if (!anomalies || anomalies.length === 0) {
    anomalyTbody.innerHTML = '<tr class="empty-row"><td colspan="9">No anomalies recorded</td></tr>';
    return;
  }
  anomalies.forEach((a) => addAnomalyRow(a));
}

// ── Toast Notifications ───────────────────────────────────────────────────────
let toastCount = 0;

function showToast(faultType, severity, confidence) {
  if (!toastContainer) return;
  if (toastCount >= 4) {
    const oldest = toastContainer.querySelector('.toast');
    if (oldest) oldest.remove();
    toastCount--;
  }

  const isCritical = severity === 'CRITICAL FAULT' || severity === 'ML MODEL';
  const icon  = isCritical ? '🚨' : '⚠️';
  const color = severity === 'CRITICAL FAULT' ? 'var(--color-critical)' : 'var(--color-warning)';
  const t = new Date().toLocaleTimeString('en-IN', { hour12: false });

  const toast = document.createElement('div');
  toast.className = 'toast';
  toast.style.borderLeft = `3px solid ${color}`;

  const confText = confidence != null ? ` | Confidence: ${parseFloat(confidence).toFixed(1)}%` : '';

  toast.innerHTML = `
    <div class="toast-header" style="color:${color}">${icon} ${severity}</div>
    <div class="toast-body">${faultType}${confText}</div>
    <div class="toast-actions">
      <span class="toast-time">${t}</span>
      <button class="toast-dismiss">Dismiss</button>
    </div>
  `;

  toast.querySelector('.toast-dismiss').addEventListener('click', () => dismissToast(toast));
  toastContainer.appendChild(toast);
  toastCount++;

  // Auto-dismiss after 8 seconds
  setTimeout(() => dismissToast(toast), 8000);
}

function dismissToast(toast) {
  toast.classList.add('dismiss');
  toast.addEventListener('animationend', () => { toast.remove(); toastCount = Math.max(0, toastCount - 1); }, { once: true });
}

// ── Report section ────────────────────────────────────────────────────────────
const reportBtn      = $id('btn-generate-report');
const downloadLink   = $id('report-download-link');
const rangeSelect    = $id('report-range');

if (reportBtn) {
  reportBtn.addEventListener('click', async () => {
    reportBtn.disabled = true;
    reportBtn.textContent = 'Generating…';
    try {
      const hours = parseInt(rangeSelect?.value || 24);
      const res = await fetch('/api/reports/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ rangeHours: hours }),
      }).then((r) => r.json());

      if (res.success && downloadLink) {
        downloadLink.href = res.downloadUrl;
        downloadLink.className = 'download-link visible';
        downloadLink.innerHTML = '⬇ Download PDF';
        showToast('PDF Report Generated', 'HEALTHY', null);
      }
    } catch (err) {
      showToast('Report generation failed: ' + err.message, 'WARNING', null);
    } finally {
      reportBtn.disabled = false;
      reportBtn.textContent = 'Generate Report';
    }
  });
}

// ── Alert phone config ────────────────────────────────────────────────────────
const phoneInput  = $id('alert-phone');
const phoneSaveBtn = $id('btn-save-phone');

if (phoneSaveBtn) {
  phoneSaveBtn.addEventListener('click', async () => {
    const phone = phoneInput?.value?.trim();
    if (!phone) return;
    try {
      const res = await fetch('/api/reports/alerts/phone', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phoneNumber: phone }),
      }).then((r) => r.json());
      showToast(res.message || 'Phone updated', 'HEALTHY', null);
    } catch (err) {
      showToast('Failed to update phone number', 'WARNING', null);
    }
  });
}

// ── History tab buttons ───────────────────────────────────────────────────────
document.querySelectorAll('.tab-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    loadHistoricalData(btn.dataset.range);
  });
});

// ── Socket.IO ─────────────────────────────────────────────────────────────────
const socket = io();

socket.on('connect', () => {
  console.log('[SOCKET] Connected:', socket.id);
  setConnectionStatus(true);
});

socket.on('disconnect', (reason) => {
  console.warn('[SOCKET] Disconnected:', reason);
  setConnectionStatus(false);
  updateMachineStatusBadge('WARNING');
});

socket.on('new_sensor_data', (data) => {
  // 1. Motor animation
  if (window.updateMotor) updateMotor(data.vibration.total, data.status);

  // 2. ML card
  updateMLCard(data.predicted_class || 'normal', data.confidence || 100);

  // 3. Gauges
  updateTempGauge(data.temperature);
  updateCurrentGauge(data.current);

  // 4. Charts
  if (window.updateCharts) updateCharts(data);

  // 5. Status badge
  updateMachineStatusBadge(data.status);

  // 6. Anomaly log
  if (data.anomalies && data.anomalies.length > 0) {
    data.anomalies.forEach((a) => {
      addAnomalyRow({
        ...a,
        detectedAt: data.timestamp,
        sensorSnapshot: {
          temperature: data.temperature,
          voltage: data.voltage,
          current: data.current,
          vibration_total: data.vibration.total,
        },
      });
      lastAnomalyTime = Date.now();
      alertCount++;
      if (alertCountEl) alertCountEl.textContent = alertCount;
    });
  }

  // 7. Toasts
  if (data.status !== 'HEALTHY' && data.warnings) {
    data.warnings.forEach((w) => showToast(w, data.status, null));
  }
  if (data.predicted_class && data.predicted_class !== 'normal') {
    showToast(data.predicted_class.toUpperCase(), 'ML MODEL', data.confidence);
    lastAnomalyTime = Date.now();
  }

  // 8. RPM display
  const rpmEl = $id('motor-rpm');
  if (rpmEl) {
    const rpm = Math.round(1200 + (data.vibration.total / 20) * 800);
    rpmEl.textContent = `~${rpm} RPM`;
  }
});

// ── Dashboard initialization ──────────────────────────────────────────────────
async function initDashboard() {
  try {
    // Parallel fetch on page load
    const [liveRes, statsRes, threshRes, anomalyRes] = await Promise.all([
      fetch('/api/sensors/live').then((r) => r.json()),
      fetch('/api/dashboard/stats').then((r) => r.json()),
      fetch('/api/config/thresholds').then((r) => r.json()),
      fetch('/api/anomalies?limit=20&page=1').then((r) => r.json()),
    ]);

    thresholds = threshRes;

    // Init gauges with thresholds
    initGauges(thresholds);

    // Init charts with thresholds (threshold lines use API values, NOT hardcoded)
    if (window.initCharts) initCharts(thresholds);

    // Pre-fill charts with last 60 readings (oldest → newest)
    if (liveRes.success && liveRes.data.length > 0) {
      liveRes.data.forEach((d) => {
        if (window.updateCharts) updateCharts(d);
      });

      // Set initial state from latest reading
      const latest = liveRes.data[liveRes.data.length - 1];
      if (window.updateMotor) updateMotor(latest.vibration.total, latest.status);
      updateTempGauge(latest.temperature);
      updateCurrentGauge(latest.current);
      updateMachineStatusBadge(latest.status);

      const mlPred = statsRes.latestPrediction;
      if (mlPred) updateMLCard(mlPred.predictedClass, mlPred.confidence);

      // RPM
      const rpmEl = $id('motor-rpm');
      if (rpmEl) {
        const rpm = Math.round(1200 + (latest.vibration.total / 20) * 800);
        rpmEl.textContent = `~${rpm} RPM`;
      }
    }

    // Update header stats
    if (statsRes.success) updateHeaderStats(statsRes);

    // Populate anomaly log
    if (anomalyRes.success) {
      populateAnomalyTable(anomalyRes.data);
      alertCount = statsRes.anomaliesToday || 0;
      if (alertCountEl) alertCountEl.textContent = alertCount;
    }

    // Update last anomaly time
    if (statsRes.lastAnomalyAt) lastAnomalyTime = new Date(statsRes.lastAnomalyAt).getTime();

  } catch (err) {
    console.error('[DASHBOARD] Init error:', err.message);
    showToast('Dashboard initialization error: ' + err.message, 'WARNING', null);
  }
}

initDashboard();
