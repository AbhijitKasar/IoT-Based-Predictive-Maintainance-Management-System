'use strict';

/**
 * motor.js
 * Builds an animated SVG motor and injects it into #motor-container.
 * updateMotor(vibrationTotal, status) is the public API.
 */

(function () {
  const NS = 'http://www.w3.org/2000/svg';
  const container = document.getElementById('motor-container');
  if (!container) return;

  const W = 180, H = 180, CX = 90, CY = 90;

  // ── Create SVG ───────────────────────────────────────────────────────────────
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('xmlns', NS);
  svg.style.cssText = 'width:100%;height:100%;overflow:visible;';

  // Helper
  const el = (tag, attrs = {}) => {
    const e = document.createElementNS(NS, tag);
    Object.entries(attrs).forEach(([k, v]) => e.setAttribute(k, v));
    return e;
  };

  // ── Defs: gradients ──────────────────────────────────────────────────────────
  const defs = el('defs');

  const housingGrad = el('radialGradient', { id: 'housingGrad', cx: '50%', cy: '40%', r: '60%' });
  housingGrad.appendChild(el('stop', { offset: '0%', 'stop-color': '#2a3550' }));
  housingGrad.appendChild(el('stop', { offset: '100%', 'stop-color': '#0d1120' }));
  defs.appendChild(housingGrad);

  const rotorGrad = el('radialGradient', { id: 'rotorGrad', cx: '50%', cy: '50%', r: '50%' });
  rotorGrad.appendChild(el('stop', { offset: '0%', 'stop-color': '#374151' }));
  rotorGrad.appendChild(el('stop', { offset: '100%', 'stop-color': '#111827' }));
  defs.appendChild(rotorGrad);

  svg.appendChild(defs);

  // ── Glow ring (outermost, state-driven) ─────────────────────────────────────
  const glowRing = el('circle', {
    class: 'glow-ring',
    cx: CX, cy: CY, r: 82,
    fill: 'none',
    stroke: '#00ff9d',
    'stroke-width': '2.5',
    'stroke-dasharray': '6 4',
    opacity: '0.8',
  });
  svg.appendChild(glowRing);

  // ── Outer housing ring ────────────────────────────────────────────────────────
  svg.appendChild(el('circle', {
    cx: CX, cy: CY, r: 76,
    fill: 'url(#housingGrad)',
    stroke: '#374151',
    'stroke-width': '6',
  }));

  // Inner housing ring
  svg.appendChild(el('circle', {
    cx: CX, cy: CY, r: 62,
    fill: 'none',
    stroke: '#1f2937',
    'stroke-width': '2',
  }));

  // ── Stator coil indicators (8 rectangles around inner ring) ─────────────────
  for (let i = 0; i < 8; i++) {
    const angle = (i * 45) * (Math.PI / 180);
    const rx = CX + 55 * Math.cos(angle) - 6;
    const ry = CY + 55 * Math.sin(angle) - 3;
    const rect = el('rect', {
      x: rx, y: ry,
      width: 12, height: 6,
      fill: '#1e3a5f',
      stroke: '#2563eb',
      'stroke-width': '0.8',
      rx: '1.5',
      transform: `rotate(${i * 45}, ${CX}, ${CY})`,
    });
    svg.appendChild(rect);
  }

  // ── Rotor group (this gets the spin animation) ───────────────────────────────
  const rotorGroup = document.createElementNS(NS, 'g');
  rotorGroup.setAttribute('class', 'rotor');
  rotorGroup.style.cssText = `
    transform-origin: ${CX}px ${CY}px;
    animation: rotor-spin 2s linear infinite;
  `;

  // Rotor disk background
  rotorGroup.appendChild(el('circle', {
    cx: CX, cy: CY, r: 44,
    fill: 'url(#rotorGrad)',
    stroke: '#1f2937',
    'stroke-width': '2',
  }));

  // 6 curved blade shapes
  for (let i = 0; i < 6; i++) {
    const angle = i * 60;
    const blade = el('path', {
      d: `M ${CX} ${CY - 8}
          Q ${CX + 20} ${CY - 28} ${CX + 6} ${CY - 40}
          Q ${CX - 10} ${CY - 22} ${CX} ${CY - 8} Z`,
      fill: '#1e3a5f',
      stroke: '#3b82f6',
      'stroke-width': '0.8',
      transform: `rotate(${angle}, ${CX}, ${CY})`,
      opacity: '0.9',
    });
    rotorGroup.appendChild(blade);
  }

  // Center dot
  rotorGroup.appendChild(el('circle', {
    cx: CX, cy: CY, r: 7,
    fill: '#3b82f6',
    stroke: '#1d4ed8',
    'stroke-width': '1.5',
  }));

  // Center highlight
  rotorGroup.appendChild(el('circle', {
    cx: CX - 2, cy: CY - 2, r: 2,
    fill: 'rgba(255,255,255,0.4)',
  }));

  svg.appendChild(rotorGroup);

  // ── Shaft (static — does not rotate) ────────────────────────────────────────
  svg.appendChild(el('rect', {
    x: CX + 76, y: CY - 3.5,
    width: 16, height: 7,
    fill: '#4b5563',
    stroke: '#374151',
    'stroke-width': '1',
    rx: '2',
  }));
  svg.appendChild(el('circle', {
    cx: CX + 75, cy: CY, r: 5,
    fill: '#374151',
    stroke: '#6b7280',
    'stroke-width': '1',
  }));

  // ── Mounting bolt holes (decorative, 4 corners) ──────────────────────────────
  [[-55, -55], [55, -55], [-55, 55], [55, 55]].forEach(([dx, dy]) => {
    const bx = CX + dx * 0.9;
    const by = CY + dy * 0.9;
    svg.appendChild(el('circle', { cx: bx, cy: by, r: 4, fill: '#0d1120', stroke: '#374151', 'stroke-width': '1.5' }));
    svg.appendChild(el('circle', { cx: bx, cy: by, r: 1.5, fill: '#6b7280' }));
  }));

  container.appendChild(svg);

  // ── State management ─────────────────────────────────────────────────────────
  const motorContainer = container.closest('#motor-container') || container;

  // ── Public API ───────────────────────────────────────────────────────────────
  window.updateMotor = function (vibrationTotal, status) {
    const vt = parseFloat(vibrationTotal) || 9.81;

    // Map vibrationTotal (0–20+) to animation duration
    // Normal idle (9.8) → ~1.5s; warning (15) → ~1.0s; critical (>15) → ~0.4s
    const duration = Math.max(0.3, 2.5 - vt / 10);
    rotorGroup.style.animationDuration = duration.toFixed(2) + 's';

    // Update estimated RPM display
    const rpmEl = document.getElementById('motor-rpm');
    if (rpmEl) {
      const rpm = Math.round(1200 + (vt / 20) * 800);
      rpmEl.textContent = `~${rpm} RPM`;
    }

    // Remove old state classes
    container.classList.remove('state-healthy', 'state-warning', 'state-critical');

    if (status === 'HEALTHY') {
      container.classList.add('state-healthy');
    } else if (status === 'WARNING') {
      container.classList.add('state-warning');
    } else if (status === 'CRITICAL FAULT') {
      container.classList.add('state-critical');
    }
  };

  // Start with healthy state on load
  container.classList.add('state-healthy');

})();
