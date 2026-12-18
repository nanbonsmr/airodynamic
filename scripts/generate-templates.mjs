#!/usr/bin/env node
/**
 * Generates docs/buttress_templates.svg (and public/docs/buttress_templates.svg):
 * True 1:1 cutting templates on two A4-height regions (full 36 cm size + 215 mm print size)
 * plus a coordinate table of the buttress curve.
 */
import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_TOWER_PARAMS, buttressCenterRadius, sampleButtressCurve } from '../shared/buildTower.mjs';

const ROOT = process.cwd();
fs.mkdirSync(path.join(ROOT, 'docs'), { recursive: true });
fs.mkdirSync(path.join(ROOT, 'public', 'docs'), { recursive: true });

// A4 portrait dimensions in mm: 210 x 297. Stacked vertically for easy PDF/browser printing.
// Full 36 cm height exceeds one A4 height (297 mm), so Page 1 shows bottom 0..26 cm & Page 2 shows upper 20..36 cm with 6 cm overlap join ticks!
// Page 3 shows complete 215 mm print-scale profile fitting easily on a single A4 sheet.

const pts = sampleButtressCurve(DEFAULT_TOWER_PARAMS, 24);
const tableRows = [];
for (let y = 0; y <= 36; y += 2) {
  const r = buttressCenterRadius(y, DEFAULT_TOWER_PARAMS);
  const diagMm = r * Math.SQRT2 * 10;
  tableRows.push({ y, r, diagMm });
}

function makeProfilePath(scaleMmPerCm, ox, oy, yMin = 0, yMax = 36) {
  const outer = [];
  const inner = [];
  const sub = [];
  const steps = 36;
  for (let i = 0; i <= steps; i++) {
    const y = yMin + (i / steps) * (yMax - yMin);
    const s = y / 36;
    const r = buttressCenterRadius(y, DEFAULT_TOWER_PARAMS);
    const radThick = 2.65 * (1 - 0.42 * s);
    const diagCenter = r * Math.SQRT2;
    sub.push({ y, outerR: diagCenter + radThick / 2, innerR: diagCenter - radThick / 2 });
  }
  for (const p of sub) {
    outer.push(`${(ox + p.outerR * scaleMmPerCm).toFixed(2)},${(oy - (p.y - yMin) * scaleMmPerCm).toFixed(2)}`);
  }
  for (let i = sub.length - 1; i >= 0; i--) {
    const p = sub[i];
    inner.push(`${(ox + p.innerR * scaleMmPerCm).toFixed(2)},${(oy - (p.y - yMin) * scaleMmPerCm).toFixed(2)}`);
  }
  return `M ${outer[0]} L ${outer.slice(1).join(' L ')} L ${inner.join(' L ')} Z`;
}

const fullScalePath = makeProfilePath(10, 22, 278, 0, 26); // 1 cm = 10 mm
const fullUpperPath = makeProfilePath(10, 22, 232, 20, 36);
const printScale = 215 / 360; // ~0.5972
const printPath = makeProfilePath(10 * printScale, 25, 250, 0, 36);

const tableSvgRows = tableRows
  .map((row, i) => {
    const yy = 128 + i * 7.6;
    return `<text x="128" y="${yy}" font-family="monospace" font-size="3.1" fill="#0f172a">${String(row.y).padStart(2, ' ')} cm</text>
      <text x="150" y="${yy}" font-family="monospace" font-size="3.1" fill="#0f172a">${row.r.toFixed(2)} cm</text>
      <text x="174" y="${yy}" font-family="monospace" font-size="3.1" fill="#0f172a">${row.diagMm.toFixed(1)} mm</text>`;
  })
  .join('\n');

const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="210mm" height="891mm" viewBox="0 0 210 891">
  <title>Aerodynamic Buttressed Tower — 1:1 A4 Cutting Templates (Sheet A-101)</title>
  <rect width="210" height="891" fill="#ffffff"/>

  <!-- PAGE 1: FULL SIZE 36 CM (LOWER SECTION 0-26 cm) -->
  <g transform="translate(0, 0)">
    <rect x="6" y="6" width="198" height="285" fill="none" stroke="#94a3b8" stroke-width="0.4"/>
    <text x="14" y="18" font-family="sans-serif" font-size="5.5" font-weight="700" fill="#0f172a">PAGE 1 / 3 — FULL-SIZE BUTTRESS TEMPLATE (1:1, LOWER 0–26 cm)</text>
    <text x="14" y="24" font-family="sans-serif" font-size="3.2" fill="#475569">Print at 100% scale (do NOT fit to page). Verify 50 mm check bar below before cutting foam board or balsa.</text>

    <!-- 50 mm scale check bar -->
    <rect x="14" y="28" width="50" height="3" fill="#0284c7"/>
    <text x="67" y="30.6" font-family="monospace" font-size="2.9" fill="#0f172a">50.0 mm SCALE CHECK</text>

    <!-- Lower buttress profile (1 cm = 10 mm) -->
    <path d="${fullScalePath}" fill="#e2e8f0" stroke="#0f172a" stroke-width="0.6"/>
    <!-- Alignment overlap line at y = 22 cm (flare end) -->
    <line x1="18" y1="${278 - 220}" x2="175" y2="${278 - 220}" stroke="#dc2626" stroke-width="0.4" stroke-dasharray="3 2"/>
    <text x="118" y="${278 - 222}" font-family="monospace" font-size="3" fill="#dc2626">JOIN / FLARE END y = 22 cm</text>

    <line x1="18" y1="${278 - 200}" x2="175" y2="${278 - 200}" stroke="#0284c7" stroke-width="0.35" stroke-dasharray="2 2"/>
    <text x="118" y="${278 - 202}" font-family="monospace" font-size="2.8" fill="#0284c7">OVERLAP REF y = 20 cm</text>
  </g>

  <!-- PAGE 2: FULL SIZE 36 CM (UPPER SECTION 20-36 cm) -->
  <g transform="translate(0, 297)">
    <rect x="6" y="6" width="198" height="285" fill="none" stroke="#94a3b8" stroke-width="0.4"/>
    <text x="14" y="18" font-family="sans-serif" font-size="5.5" font-weight="700" fill="#0f172a">PAGE 2 / 3 — FULL-SIZE BUTTRESS TEMPLATE (1:1, UPPER 20–36 cm)</text>
    <text x="14" y="24" font-family="sans-serif" font-size="3.2" fill="#475569">Align dashed y = 20 cm &amp; y = 22 cm lines with Page 1 and tape buttress profile into a single 36 cm template.</text>

    <path d="${fullUpperPath}" fill="#e2e8f0" stroke="#0f172a" stroke-width="0.6"/>
    <line x1="18" y1="${232 - 20}" x2="180" y2="${232 - 20}" stroke="#dc2626" stroke-width="0.4" stroke-dasharray="3 2"/>
    <text x="118" y="${232 - 22}" font-family="monospace" font-size="3" fill="#dc2626">JOIN / FLARE END y = 22 cm</text>
    <line x1="18" y1="232" x2="180" y2="232" stroke="#0284c7" stroke-width="0.35" stroke-dasharray="2 2"/>
    <text x="118" y="230" font-family="monospace" font-size="2.8" fill="#0284c7">OVERLAP REF y = 20 cm</text>
    <text x="118" y="${232 - 160}" font-family="monospace" font-size="3" fill="#0f172a">CROWN HORN TIP y = 36 cm</text>

    <!-- Core axis line reference -->
    <line x1="22" y1="45" x2="22" y2="260" stroke="#64748b" stroke-width="0.35" stroke-dasharray="4 2"/>
    <text x="24" y="54" font-family="monospace" font-size="2.8" fill="#475569">TOWER CENTERLINE (r = 0)</text>
  </g>

  <!-- PAGE 3: PRINT SIZE 215 mm + CURVE COORDINATE TABLE -->
  <g transform="translate(0, 594)">
    <rect x="6" y="6" width="198" height="285" fill="none" stroke="#94a3b8" stroke-width="0.4"/>
    <text x="14" y="18" font-family="sans-serif" font-size="5.5" font-weight="700" fill="#0f172a">PAGE 3 / 3 — 215 mm PRINT-SCALE PROFILE &amp; COORDINATE TABLE</text>
    <text x="14" y="24" font-family="sans-serif" font-size="3.2" fill="#475569">Scale ≈ 0.597× (whole tower fits 220 mm tall 3D printer build volume). Cut 4× identical legs from foam board or balsa.</text>

    <!-- 50 mm scale check bar -->
    <rect x="14" y="28" width="50" height="3" fill="#0284c7"/>
    <text x="67" y="30.6" font-family="monospace" font-size="2.9" fill="#0f172a">50.0 mm SCALE CHECK</text>

    <!-- Full 215mm print-scale silhouette -->
    <path d="${printPath}" fill="#dbeafe" stroke="#1e3a8a" stroke-width="0.6"/>
    <line x1="25" y1="30" x2="25" y2="255" stroke="#64748b" stroke-width="0.35" stroke-dasharray="4 2"/>
    <text x="27" y="264" font-family="monospace" font-size="2.8" fill="#475569">215 mm HEIGHT · r_core = 6.15 cm · r_base = 9.90 cm · flare = 1.85</text>

    <!-- Coordinate Table -->
    <rect x="123" y="110" width="75" height="162" fill="#f8fafc" stroke="#cbd5e1" stroke-width="0.4"/>
    <text x="128" y="117" font-family="sans-serif" font-size="3.4" font-weight="700" fill="#0f172a">Curve Coordinates (36 cm)</text>
    <text x="128" y="122" font-family="monospace" font-size="2.9" font-weight="700" fill="#334155">Height y</text>
    <text x="150" y="122" font-family="monospace" font-size="2.9" font-weight="700" fill="#334155">r(y) X/Z</text>
    <text x="174" y="122" font-family="monospace" font-size="2.9" font-weight="700" fill="#334155">Diag (mm)</text>
    <line x1="125" y1="124" x2="196" y2="124" stroke="#94a3b8" stroke-width="0.3"/>
    ${tableSvgRows}
  </g>
</svg>
`;

fs.writeFileSync(path.join(ROOT, 'docs', 'buttress_templates.svg'), svg, 'utf8');
fs.writeFileSync(path.join(ROOT, 'public', 'docs', 'buttress_templates.svg'), svg, 'utf8');
console.log('✓ Generated docs/buttress_templates.svg (3× A4 pages, 1:1 full 36 cm + 215 mm print scale + coordinate table)');
