'use strict';

/**
 * charts.js
 * Initializes all 6 Chart.js charts and exposes updateCharts(data).
 * Thresholds are fetched from /api/config/thresholds — NOT hardcoded.
 */

// ── Global Chart.js defaults ──────────────────────────────────────────────────
Chart.defaults.color = '#94a3b8';
Chart.defaults.borderColor = '#1e293b';
Chart.defaults.font.family = "'JetBrains Mono', monospace";
Chart.defaults.font.size = 11;

// ── Chart instances ───────────────────────────────────────────────────────────
let vibrationChart, tempChart, currentChart, voltageChart, historyChart, anomalyFreqChart;

// ── Shared plugin: threshold line ─────────────────────────────────────────────
const thresholdLinePlugin = {
  id: 'thresholdLine',
  afterDraw(chart) {
    const lines = chart.options._thresholdLines;
    if (!lines || !lines.length) return;
    const { ctx, chartArea: { left, right }, scales: { y } } = chart;
    lines.forEach(({ value, color, label, dash }) => {
      if (y.min > value || y.max < value) return;
      const yPos = y.getPixelForValue(value);
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(left, yPos);
      ctx.lineTo(right, yPos);
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.5;
      ctx.setLineDash(dash || [6, 4]);
      ctx.stroke();
      if (label) {
        ctx.fillStyle = color;
        ctx.font = "10px 'JetBrains Mono', monospace";
        ctx.fillText(label, right - ctx.measureText(label).width - 4, yPos - 4);
      }
      ctx.restore();
    });
  },
};

// ── Shaded band plugin ────────────────────────────────────────────────────────
const bandPlugin = {
  id: 'bandPlugin',
  beforeDraw(chart) {
    const bands = chart.options._bands;
    if (!bands || !bands.length) return;
    const { ctx, chartArea: { left, right }, scales: { y } } = chart;
    bands.forEach(({ yMin, yMax, color }) => {
      const top = y.getPixelForValue(Math.min(yMax, y.max));
      const bot = y.getPixelForValue(Math.max(yMin, y.min));
      ctx.save();
      ctx.fillStyle = color;
      ctx.fillRect(left, top, right - left, bot - top);
      ctx.restore();
    });
  },
};

Chart.register(thresholdLinePlugin, bandPlugin);

// ── Helper: rolling push ──────────────────────────────────────────────────────
function pushToChart(chart, label, values, maxPoints = 60) {
  chart.data.labels.push(label);
  values.forEach((val, i) => {
    if (chart.data.datasets[i]) chart.data.datasets[i].data.push(val);
  });
  if (chart.data.labels.length > maxPoints) {
    chart.data.labels.shift();
    chart.data.datasets.forEach((ds) => ds.data.shift());
  }
  chart.update('none');
}

// ── Helper: time label ────────────────────────────────────────────────────────
function fmtTime(ts) {
  return new Date(ts).toLocaleTimeString('en-IN', {
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
  });
}

// ── Chart 1: Live Vibration (X / Y / Z) ──────────────────────────────────────
function initVibrationChart(thresholds) {
  const ctx = document.getElementById('chart-vibration').getContext('2d');
  vibrationChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: [],
      datasets: [
        {
          label: 'Vibration X',
          data: [],
          borderColor: '#3b82f6',
          backgroundColor: 'rgba(59,130,246,0.08)',
          fill: true,
          tension: 0.3,
          pointRadius: 0,
          borderWidth: 1.5,
        },
        {
          label: 'Vibration Y',
          data: [],
          borderColor: '#14b8a6',
          backgroundColor: 'rgba(20,184,166,0.08)',
          fill: true,
          tension: 0.3,
          pointRadius: 0,
          borderWidth: 1.5,
        },
        {
          label: 'Vibration Z',
          data: [],
          borderColor: '#a855f7',
          backgroundColor: 'rgba(168,85,247,0.08)',
          fill: true,
          tension: 0.3,
          pointRadius: 0,
          borderWidth: 1.5,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: { grid: { color: '#1e293b' }, ticks: { maxTicksLimit: 8, maxRotation: 0 } },
        y: {
          min: -20, max: 20,
          title: { display: true, text: 'm/s²', color: '#94a3b8', font: { size: 10 } },
          grid: { color: '#1e293b' },
        },
      },
      plugins: {
        legend: { labels: { boxWidth: 12, padding: 12 } },
      },
      _thresholdLines: [
        { value: thresholds.vibration.warning,  color: 'rgba(239,68,68,0.7)',  label: `VIB THRESHOLD +${thresholds.vibration.warning}`, dash: [6, 4] },
        { value: -thresholds.vibration.warning, color: 'rgba(239,68,68,0.7)', label: `VIB THRESHOLD -${thresholds.vibration.warning}`, dash: [6, 4] },
      ],
    },
  });
}

// ── Chart 2: Live Temperature ─────────────────────────────────────────────────
function initTempChart(thresholds) {
  const ctx = document.getElementById('chart-temperature').getContext('2d');
  const gradient = ctx.createLinearGradient(0, 0, 0, 220);
  gradient.addColorStop(0, 'rgba(20,184,166,0.4)');
  gradient.addColorStop(1, 'rgba(20,184,166,0)');

  tempChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: [],
      datasets: [{
        label: 'Temperature (°C)',
        data: [],
        borderColor: '#14b8a6',
        backgroundColor: gradient,
        fill: true,
        tension: 0.3,
        pointRadius: 0,
        borderWidth: 2,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: { grid: { color: '#1e293b' }, ticks: { maxTicksLimit: 8, maxRotation: 0 } },
        y: {
          min: 0, max: 100,
          title: { display: true, text: '°C', color: '#94a3b8', font: { size: 10 } },
          grid: { color: '#1e293b' },
        },
      },
      plugins: { legend: { labels: { boxWidth: 12 } } },
      _bands: [
        { yMin: 40, yMax: thresholds.temperature.warning, color: 'rgba(251,191,36,0.07)' },
        { yMin: thresholds.temperature.warning, yMax: 100, color: 'rgba(239,68,68,0.06)' },
      ],
      _thresholdLines: [
        { value: thresholds.temperature.warning, color: 'rgba(239,68,68,0.8)', label: `THRESHOLD ${thresholds.temperature.warning}°C`, dash: [6, 4] },
      ],
    },
  });
}

// ── Chart 3: Live Current ─────────────────────────────────────────────────────
function initCurrentChart(thresholds) {
  const ctx = document.getElementById('chart-current').getContext('2d');
  currentChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: [],
      datasets: [{
        label: 'Current (A)',
        data: [],
        borderColor: '#a855f7',
        backgroundColor: 'rgba(168,85,247,0.08)',
        fill: true,
        tension: 0.3,
        pointRadius: 0,
        borderWidth: 2,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: { grid: { color: '#1e293b' }, ticks: { maxTicksLimit: 8, maxRotation: 0 } },
        y: {
          min: 0, max: 30,
          title: { display: true, text: 'A', color: '#94a3b8', font: { size: 10 } },
          grid: { color: '#1e293b' },
        },
      },
      plugins: { legend: { labels: { boxWidth: 12 } } },
      _bands: [
        { yMin: 15, yMax: thresholds.current.fault, color: 'rgba(251,191,36,0.07)' },
        { yMin: thresholds.current.fault, yMax: 30, color: 'rgba(239,68,68,0.06)' },
      ],
      _thresholdLines: [
        { value: thresholds.current.fault, color: 'rgba(239,68,68,0.8)', label: `FAULT ${thresholds.current.fault}A`, dash: [6, 4] },
      ],
    },
  });
}

// ── Chart 4: Live Voltage ─────────────────────────────────────────────────────
function initVoltageChart(thresholds) {
  const ctx = document.getElementById('chart-voltage').getContext('2d');
  voltageChart = new Chart(ctx, {
    type: 'line',
    data: {
      labels: [],
      datasets: [{
        label: 'Voltage (V)',
        data: [],
        borderColor: '#f97316',
        backgroundColor: 'rgba(249,115,22,0.06)',
        fill: true,
        tension: 0.3,
        pointRadius: 3,
        pointHoverRadius: 5,
        borderWidth: 2,
        segment: {
          borderColor: (ctx2) => {
            const v = ctx2.p1.parsed.y;
            return (v < thresholds.voltage.low || v > thresholds.voltage.high)
              ? '#ef4444' : '#f97316';
          },
          pointBackgroundColor: (ctx2) => {
            const v = ctx2.p1.parsed.y;
            return (v < thresholds.voltage.low || v > thresholds.voltage.high)
              ? '#ef4444' : '#f97316';
          },
        },
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: false,
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: { grid: { color: '#1e293b' }, ticks: { maxTicksLimit: 10, maxRotation: 0 } },
        y: {
          min: 160, max: 260,
          title: { display: true, text: 'V', color: '#94a3b8', font: { size: 10 } },
          grid: { color: '#1e293b' },
        },
      },
      plugins: { legend: { labels: { boxWidth: 12 } } },
      _bands: [
        { yMin: thresholds.voltage.low, yMax: thresholds.voltage.high, color: 'rgba(0,255,157,0.04)' },
      ],
      _thresholdLines: [
        { value: thresholds.voltage.low,  color: 'rgba(251,191,36,0.7)', label: `LOW ${thresholds.voltage.low}V`, dash: [5, 3] },
        { value: thresholds.voltage.high, color: 'rgba(251,191,36,0.7)', label: `HIGH ${thresholds.voltage.high}V`, dash: [5, 3] },
      ],
    },
  });
}

// ── Chart 5: Historical Averages (Bar + Line) ─────────────────────────────────
function initHistoryChart() {
  const ctx = document.getElementById('chart-history').getContext('2d');
  historyChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: [],
      datasets: [
        {
          label: 'Avg Vibration',
          data: [],
          backgroundColor: [],
          type: 'bar',
          yAxisID: 'y',
          borderRadius: 3,
        },
        {
          label: 'Avg Temperature (°C)',
          data: [],
          borderColor: '#14b8a6',
          backgroundColor: 'rgba(20,184,166,0.15)',
          type: 'line',
          yAxisID: 'y2',
          tension: 0.3,
          pointRadius: 2,
          borderWidth: 2,
          fill: false,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 400 },
      interaction: { mode: 'index', intersect: false },
      scales: {
        x: { grid: { color: '#1e293b' }, ticks: { maxRotation: 45 } },
        y: {
          position: 'left',
          title: { display: true, text: 'Vibration', color: '#94a3b8', font: { size: 10 } },
          grid: { color: '#1e293b' },
        },
        y2: {
          position: 'right',
          title: { display: true, text: '°C', color: '#14b8a6', font: { size: 10 } },
          grid: { drawOnChartArea: false },
        },
      },
      plugins: { legend: { labels: { boxWidth: 12 } } },
    },
  });
}

// ── Chart 6: Anomaly Frequency (Stacked Bar) ──────────────────────────────────
function initAnomalyFreqChart() {
  const ctx = document.getElementById('chart-anomalies').getContext('2d');
  anomalyFreqChart = new Chart(ctx, {
    type: 'bar',
    data: {
      labels: [],
      datasets: [
        {
          label: 'WARNING',
          data: [],
          backgroundColor: 'rgba(251,191,36,0.7)',
          stack: 'anomalies',
          borderRadius: 3,
        },
        {
          label: 'CRITICAL FAULT',
          data: [],
          backgroundColor: 'rgba(239,68,68,0.7)',
          stack: 'anomalies',
          borderRadius: 3,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      animation: { duration: 600 },
      scales: {
        x: { grid: { color: '#1e293b' }, stacked: true },
        y: { grid: { color: '#1e293b' }, stacked: true, beginAtZero: true,
          title: { display: true, text: 'Anomalies', color: '#94a3b8', font: { size: 10 } } },
      },
      plugins: { legend: { labels: { boxWidth: 12 } } },
    },
  });
}

// ── Load historical data and populate Charts 5 & 6 ──────────────────────────
async function loadHistoricalData(range = '24h') {
  try {
    const [histRes, freqRes] = await Promise.all([
      fetch(`/api/sensors/history?range=${range}`).then((r) => r.json()),
      fetch('/api/anomalies/frequency').then((r) => r.json()),
    ]);

    // ── Chart 5: historical averages ────────────────────────────────────────────
    if (histRes.success) {
      historyChart.data.labels = histRes.labels;
      historyChart.data.datasets[0].data = histRes.vibration;
      historyChart.data.datasets[0].backgroundColor = histRes.vibration.map((v) =>
        v > 15 ? 'rgba(239,68,68,0.7)' : v > 10 ? 'rgba(251,191,36,0.7)' : 'rgba(0,255,157,0.5)'
      );
      historyChart.data.datasets[1].data = histRes.temperature;
      historyChart.update();
    }

    // ── Chart 6: anomaly frequency ──────────────────────────────────────────────
    if (freqRes.success && freqRes.data.length > 0) {
      // Build last 7 day labels
      const days = [];
      for (let i = 6; i >= 0; i--) {
        const d = new Date();
        d.setDate(d.getDate() - i);
        days.push(d.toISOString().slice(0, 10));
      }
      const dayLabels = days.map((d) =>
        new Date(d).toLocaleDateString('en-IN', { weekday: 'short' })
      );

      const warningCounts = days.map((day) => {
        const entry = freqRes.data.find((e) => e._id.day === day && e._id.severity === 'WARNING');
        return entry ? entry.count : 0;
      });
      const criticalCounts = days.map((day) => {
        const entry = freqRes.data.find((e) => e._id.day === day && e._id.severity === 'CRITICAL FAULT');
        return entry ? entry.count : 0;
      });

      anomalyFreqChart.data.labels = dayLabels;
      anomalyFreqChart.data.datasets[0].data = warningCounts;
      anomalyFreqChart.data.datasets[1].data = criticalCounts;
      anomalyFreqChart.update();
    }
  } catch (err) {
    console.warn('[CHARTS] Failed to load historical data:', err.message);
  }
}

// ── Public: initialize all charts (called from dashboard.js) ─────────────────
window.initCharts = function (thresholds) {
  initVibrationChart(thresholds);
  initTempChart(thresholds);
  initCurrentChart(thresholds);
  initVoltageChart(thresholds);
  initHistoryChart();
  initAnomalyFreqChart();
  loadHistoricalData('24h');
};

// ── Public: called on each Socket.IO new_sensor_data event ───────────────────
window.updateCharts = function (data) {
  if (!vibrationChart) return;
  const label = fmtTime(data.timestamp);

  // Vibration chart: push X, Y, Z axes
  pushToChart(vibrationChart, label, [data.vibration.x, data.vibration.y, data.vibration.z]);

  // Temperature chart
  pushToChart(tempChart, label, [data.temperature]);

  // Current chart
  pushToChart(currentChart, label, [data.current]);

  // Voltage chart
  pushToChart(voltageChart, label, [data.voltage]);
};

// ── Public: tab click reloads historical data ─────────────────────────────────
window.loadHistoricalData = loadHistoricalData;
