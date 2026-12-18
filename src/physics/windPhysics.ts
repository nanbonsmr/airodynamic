import {
  DEFAULT_TOWER_PARAMS,
  PRESET_CONFIGS,
  buttressCenterRadius,
  estimateCenterOfMassHeight,
  footprintHalfSpanAlongWind,
} from '../../shared/buildTower.mjs';

export const AIR_DENSITY = 1.225; // kg/m³ at sea level, 15°C
export const GRAVITY = 9.81; // m/s²

export interface TowerParams {
  height: number;
  baseWidth: number;
  coreWidth: number;
  flare: number;
  flareHeight: number;
  padSize: number;
  padHeight: number;
  braceLevels: number;
  showButtresses: boolean;
  showBracing: boolean;
  showCoreBracing: boolean;
  venturiOpen: boolean;
  showCrown: boolean;
  showPlanters: boolean;
}

export type StabilityStatus = 'STABLE' | 'WARNING' | 'TIPPING' | 'SLIDING';

export interface WindInput {
  params: TowerParams;
  windSpeed: number;     // m/s (0–15)
  windDirection: number; // degrees (0–359), 0° = face-on (+Z), 45° = diagonal corner
  massGrams: number;     // model mass without ballast (g)
  ballastGrams: number;  // coins/weights in corner pads (g)
  cd: number;            // drag coefficient (default 1.1)
  mu: number;            // static friction coefficient (default 0.4)
  slidingStop: boolean;  // true = physical stop blocks sliding so only tipping governs
}

export interface SilhouetteMetrics {
  areaCm2: number;
  areaM2: number;
  hCpCm: number;
  hCpM: number;
  inletAreaCm2: number;
  gapAreaCm2: number;
  openRatio: number; // fraction of buttress-to-core slot that is open air
  profileSlices: number[]; // width fraction per height band for mini debugging/UI
}

export interface WindAnalysis {
  status: StabilityStatus;
  frontalAreaM2: number;
  frontalAreaCm2: number;
  hCpM: number;
  hCpCm: number;
  comHeightM: number;
  leverArmM: number;
  leverArmCm: number;
  massKg: number;
  weightN: number;
  dragForceN: number;
  tippingTorqueNm: number;
  restoringTorqueNm: number;
  frictionForceN: number;
  vTipMs: number;
  vSlideMs: number;
  fTipN: number;
  fSlideN: number;
  safetyFactorTip: number;
  safetyFactorSlide: number;
  governingSafetyFactor: number;
  governingMode: 'TIPPING' | 'SLIDING';
  silhouette: SilhouetteMetrics;
}

export interface PresetComparisonRow {
  presetId: string;
  label: string;
  vTip0: number;
  vSlide0: number;
  vTip45: number;
  vSlide45: number;
  lever0Cm: number;
  lever45Cm: number;
  area0Cm2: number;
  area45Cm2: number;
}

export interface RackingAnalysis {
  braced: boolean;
  pushForceN: number;
  braceAngleDeg: number;
  kFrameNPerMm: number;
  kBraceNPerMm: number;
  kEffectiveNPerMm: number;
  deflectionMm: number;
  unbracedDeflectionMm: number;
  bracedDeflectionMm: number;
  stiffnessRatio: number;
  reductionPct: number;
  // Visual shear angle in radians (exaggerated so lean is unmistakable in 3D)
  exaggeratedLeanRad: number;
}

export interface VenturiAnalysis {
  channelsOpen: boolean;
  windSpeedMs: number;
  inletAreaCm2: number;
  gapAreaCm2: number;
  areaRatio: number;
  vChannelMs: number;
  pressureDropPa: number; // ½ ρ (v_channel² - v²)
  speedMultiplier: number;
}

export interface TrialLogEntry {
  id: string;
  timestamp: string;
  presetLabel: string;
  windSpeed: number;
  windDirection: number;
  massGrams: number;
  ballastGrams: number;
  cd: number;
  mu: number;
  slidingStop: boolean;
  heightCm: number;
  baseWidthCm: number;
  venturiOpen: boolean;
  bracingOn: boolean;
  areaCm2: number;
  leverCm: number;
  dragN: number;
  vTipMs: number;
  vSlideMs: number;
  status: StabilityStatus;
}

/**
 * Helper to project a horizontal rectangle/box onto the cross-wind axis `u`
 * given unit cross-wind vector (ux, uz).
 */
function markSpan(
  rowBits: Uint8Array,
  cols: number,
  uMin: number,
  uMax: number,
  a: number,
  b: number
) {
  const lo = Math.min(a, b);
  const hi = Math.max(a, b);
  if (hi <= uMin || lo >= uMax) return;
  const c0 = Math.max(0, Math.floor(((lo - uMin) / (uMax - uMin)) * cols));
  const c1 = Math.min(cols - 1, Math.ceil(((hi - uMin) / (uMax - uMin)) * cols));
  for (let c = c0; c <= c1; c++) rowBits[c] = 1;
}

/**
 * Computes orthographic silhouette area A and centroid height h_cp as seen by wind
 * coming from `windDirectionDeg` (0° = blowing along -Z hitting +Z face, 45° = corner).
 *
 * Properly accounts for:
 *  - Central glass core (always solid)
 *  - 4 curved tapered buttress legs (when showButtresses)
 *  - Corner foundation pads & base beams (when showButtresses)
 *  - Outward crown horns & fascia (when showCrown)
 *  - Open Venturi channels letting air pass right through!
 *  - Steel X-bracing bars crossing the open channels (partial blockage when showBracing)
 *  - Closed Venturi infill panels (solid blockage when !venturiOpen)
 */
export function computeSilhouetteMetrics(
  rawParams: Partial<TowerParams>,
  windDirectionDeg: number
): SilhouetteMetrics {
  const params: TowerParams = { ...DEFAULT_TOWER_PARAMS, ...rawParams };
  const height = Math.max(12, params.height);
  const baseWidth = Math.max(12, params.baseWidth);
  const coreWidth = Math.max(4, Math.min(baseWidth - 6, params.coreWidth));
  const halfCore = coreWidth / 2;
  const padSize = Math.min(6, Math.max(2.5, params.padSize));
  const padH = params.padHeight;
  const halfBase = baseWidth / 2;
  const padCenter = halfBase - padSize / 2;
  const roofEaveY = height - 2.3;

  // Cross-wind unit axis (perpendicular to wind direction)
  const rad = (windDirectionDeg * Math.PI) / 180;
  const ux = Math.cos(rad);
  const uz = -Math.sin(rad);

  const cols = 140;
  const rows = 140;
  const maxSpan = halfBase * 1.48;
  const uMin = -maxSpan;
  const uMax = maxSpan;
  const du = (uMax - uMin) / cols;
  const dy = height / rows;
  const cellArea = du * dy;

  const rowBits = new Uint8Array(cols);
  let totalArea = 0;
  let momentY = 0;
  let totalInletArea = 0;
  let totalGapOpenArea = 0;

  const corners = [
    [1, -1],
    [-1, -1],
    [-1, 1],
    [1, 1],
  ];

  const profileSlices: number[] = [];
  const braceStartY = Math.max(padH + 1.8, 7.6 * (height / 36));
  const braceEndY = Math.min(roofEaveY - 0.5, height - 3.2);
  const braceLevels = Math.max(1, Math.min(7, Math.round(params.braceLevels)));

  for (let r = 0; r < rows; r++) {
    rowBits.fill(0);
    const y = (r + 0.5) * dy;

    // 1. Central core shaft projection
    if (y <= roofEaveY + 0.35) {
      const coreProj = halfCore * (Math.abs(ux) + Math.abs(uz));
      markSpan(rowBits, cols, uMin, uMax, -coreProj, coreProj);
    } else {
      // Shallow peaked roof taper
      const t = Math.max(0, Math.min(1, (y - (roofEaveY + 0.35)) / Math.max(0.2, height - (roofEaveY + 0.35))));
      const rHalf = (halfCore + 0.48) * (1 - 0.85 * t);
      const proj = rHalf * (Math.abs(ux) + Math.abs(uz));
      markSpan(rowBits, cols, uMin, uMax, -proj, proj);
    }

    // 2. Foundation pads & grade beams
    if (params.showButtresses && y <= padH) {
      for (const [sx, sz] of corners) {
        const cx = sx * padCenter;
        const cz = sz * padCenter;
        const uC = cx * ux + cz * uz;
        const halfP = (padSize / 2) * (Math.abs(ux) + Math.abs(uz));
        markSpan(rowBits, cols, uMin, uMax, uC - halfP, uC + halfP);
      }
      if (y <= 0.72) {
        const span = padCenter * (Math.abs(ux) + Math.abs(uz));
        markSpan(rowBits, cols, uMin, uMax, -span, span);
      }
    } else if (!params.showButtresses && y <= 0.85) {
      const slabProj = (halfCore + 0.6) * (Math.abs(ux) + Math.abs(uz));
      markSpan(rowBits, cols, uMin, uMax, -slabProj, slabProj);
    }

    // Track bounding span between outermost buttresses for Venturi inlet area
    let outerU = 0;

    // 3. Flared buttress legs & optional closed Venturi panels
    if (params.showButtresses && y >= padH * 0.6) {
      const s = Math.max(0, Math.min(1, (y - padH * 0.65) / Math.max(1, height - padH * 0.65)));
      const radThick = 2.65 * (1 - 0.42 * s);
      const tangWidth = 2.25 * (1 - 0.36 * s);
      const legR = buttressCenterRadius(y, params);
      const legHalf = Math.max(radThick, tangWidth) * 0.56;

      for (const [sx, sz] of corners) {
        const cx = sx * legR;
        const cz = sz * legR;
        const uC = cx * ux + cz * uz;
        const uExt = Math.abs(uC) + legHalf;
        if (uExt > outerU) outerU = uExt;
        markSpan(rowBits, cols, uMin, uMax, uC - legHalf, uC + legHalf);
      }

      // Closed Venturi panels fill the entire vertical slot between core and buttress legs
      if (!params.venturiOpen && y <= roofEaveY + 0.1) {
        const panelHalf = Math.max(halfCore, legR - 0.2) * (Math.abs(ux) + Math.abs(uz));
        markSpan(rowBits, cols, uMin, uMax, -panelHalf, panelHalf);
      }

      // Crown fascia cornice near top
      if (params.showCrown && y >= height - 2.0 && y <= height - 0.2) {
        const cHalf = legR * (Math.abs(ux) + Math.abs(uz));
        if (y >= height - 1.35) {
          markSpan(rowBits, cols, uMin, uMax, -cHalf, cHalf);
        }
      }

      // Open Venturi gap accounting (between core and buttresses)
      if (y >= padH && y <= roofEaveY) {
        let filledCols = 0;
        const minC = Math.max(0, Math.floor(((-outerU - uMin) / (uMax - uMin)) * cols));
        const maxC = Math.min(cols - 1, Math.ceil(((outerU - uMin) / (uMax - uMin)) * cols));
        const totalBandCols = Math.max(0, maxC - minC + 1);
        for (let c = minC; c <= maxC; c++) filledCols += rowBits[c];
        const openCols = Math.max(0, totalBandCols - filledCols);

        totalInletArea += totalBandCols * cellArea;
        if (params.venturiOpen) {
          // Bracing steel slightly reduces open slot area (~14% visual blockage in braced band)
          const braceBlock =
            params.showBracing && y >= braceStartY && y <= braceEndY
              ? 0.14 + 0.015 * braceLevels
              : 0;
          const solidFromBrace = openCols * braceBlock;
          totalArea += solidFromBrace * cellArea;
          momentY += solidFromBrace * cellArea * y;
          totalGapOpenArea += (openCols - solidFromBrace) * cellArea;
        }
      }
    }

    let rowSolid = 0;
    for (let c = 0; c < cols; c++) rowSolid += rowBits[c];
    const rowArea = rowSolid * cellArea;
    totalArea += rowArea;
    momentY += rowArea * y;

    if (r % 14 === 0) {
      profileSlices.push(rowSolid / cols);
    }
  }

  const areaCm2 = Math.max(10, totalArea);
  const hCpCm = totalArea > 0 ? momentY / totalArea : height * 0.45;
  const openRatio = totalInletArea > 0 ? Math.max(0, Math.min(1, totalGapOpenArea / totalInletArea)) : 0;

  return {
    areaCm2,
    areaM2: areaCm2 / 10000,
    hCpCm,
    hCpM: hCpCm / 100,
    inletAreaCm2: totalInletArea,
    gapAreaCm2: totalGapOpenArea,
    openRatio,
    profileSlices,
  };
}

/**
 * Computes full static rigid-body wind equilibrium analysis.
 */
export function computeWindAnalysis(input: WindInput): WindAnalysis {
  const { params, windSpeed, windDirection, massGrams, ballastGrams, cd, mu, slidingStop } = input;
  const silhouette = computeSilhouetteMetrics(params, windDirection);
  const windRad = (windDirection * Math.PI) / 180;

  const leverArmCm = footprintHalfSpanAlongWind(params, windRad);
  const leverArmM = leverArmCm / 100;
  const comHeightM = estimateCenterOfMassHeight(params) / 100;

  const massKg = Math.max(0.02, (massGrams + ballastGrams) / 1000);
  const weightN = massKg * GRAVITY;
  const safeCd = Math.max(0.2, cd);
  const safeMu = Math.max(0.05, mu);

  // Drag force: F_D = 1/2 * rho * C_D * A * v^2
  const dragForceN = 0.5 * AIR_DENSITY * safeCd * silhouette.areaM2 * windSpeed * windSpeed;

  // Torques about leeward tipping edge
  const tippingTorqueNm = dragForceN * silhouette.hCpM;
  const restoringTorqueNm = weightN * leverArmM;

  // Slide threshold
  const frictionForceN = slidingStop ? Infinity : safeMu * weightN;

  // Critical failure speeds
  const denomTip = AIR_DENSITY * safeCd * silhouette.areaM2 * silhouette.hCpM;
  const vTipMs = denomTip > 0 ? Math.sqrt((2 * weightN * leverArmM) / denomTip) : Infinity;

  const denomSlide = AIR_DENSITY * safeCd * silhouette.areaM2;
  const vSlideMs = slidingStop
    ? Infinity
    : denomSlide > 0
      ? Math.sqrt((2 * safeMu * weightN) / denomSlide)
      : Infinity;

  const fTipN = restoringTorqueNm / Math.max(0.001, silhouette.hCpM);
  const fSlideN = frictionForceN;

  const safetyFactorTip = dragForceN > 1e-6 ? restoringTorqueNm / tippingTorqueNm : 99;
  const safetyFactorSlide = slidingStop
    ? 99
    : dragForceN > 1e-6
      ? frictionForceN / dragForceN
      : 99;

  const governingMode: 'TIPPING' | 'SLIDING' =
    safetyFactorSlide < safetyFactorTip ? 'SLIDING' : 'TIPPING';
  const governingSafetyFactor = Math.min(safetyFactorTip, safetyFactorSlide);

  let status: StabilityStatus = 'STABLE';
  if (tippingTorqueNm > restoringTorqueNm && safetyFactorTip <= safetyFactorSlide) {
    status = 'TIPPING';
  } else if (!slidingStop && dragForceN > frictionForceN) {
    status = 'SLIDING';
  } else if (tippingTorqueNm > restoringTorqueNm) {
    status = 'TIPPING';
  } else if (governingSafetyFactor < 1.35) {
    status = 'WARNING';
  }

  return {
    status,
    frontalAreaM2: silhouette.areaM2,
    frontalAreaCm2: silhouette.areaCm2,
    hCpM: silhouette.hCpM,
    hCpCm: silhouette.hCpCm,
    comHeightM,
    leverArmM,
    leverArmCm,
    massKg,
    weightN,
    dragForceN,
    tippingTorqueNm,
    restoringTorqueNm,
    frictionForceN,
    vTipMs,
    vSlideMs,
    fTipN,
    fSlideN,
    safetyFactorTip,
    safetyFactorSlide,
    governingSafetyFactor,
    governingMode,
    silhouette,
  };
}

/**
 * Computes comparison table metrics for all 4 presets at 0° (face-on) and 45° (diagonal corner).
 */
export function computePresetComparison(baseInput: WindInput): PresetComparisonRow[] {
  const order = ['full', 'noBracing', 'coreOnly', 'channelsClosed'] as const;
  return order.map((key) => {
    const preset = PRESET_CONFIGS[key];
    const p: TowerParams = {
      ...baseInput.params,
      showButtresses: preset.showButtresses,
      showBracing: preset.showBracing,
      showCoreBracing: preset.showCoreBracing,
      venturiOpen: preset.venturiOpen,
      showCrown: preset.showCrown,
    };
    const r0 = computeWindAnalysis({ ...baseInput, params: p, windDirection: 0 });
    const r45 = computeWindAnalysis({ ...baseInput, params: p, windDirection: 45 });
    return {
      presetId: preset.id,
      label: preset.label,
      vTip0: r0.vTipMs,
      vSlide0: r0.vSlideMs,
      vTip45: r45.vTipMs,
      vSlide45: r45.vSlideMs,
      lever0Cm: r0.leverArmCm,
      lever45Cm: r45.leverArmCm,
      area0Cm2: r0.frontalAreaCm2,
      area45Cm2: r45.frontalAreaCm2,
    };
  });
}

/**
 * Simple educational lateral racking stiffness model:
 *   k_eff = k_frame + k_brace * cos²(θ)  (when bracing enabled)
 *   Values are explicit engineering assumptions to be verified by the sideways load test (Exp. 3).
 */
export function computeRackingAnalysis(
  params: TowerParams,
  pushForceN: number,
  bracedOverride?: boolean
): RackingAnalysis {
  const braced = bracedOverride ?? (params.showBracing || params.showCoreBracing);
  const kFrameNPerMm = 0.85; // assumed unbraced core frame stiffness (N/mm)
  const kBraceNPerMm = params.showBracing && params.showCoreBracing ? 11.5 : 6.8;

  // Approximate brace inclination angle θ from horizontal using actual tower tier geometry
  const tierH = (params.height - 10) / Math.max(1, params.braceLevels);
  const bayW = Math.max(2.2, params.coreWidth * 0.45);
  const thetaRad = Math.atan2(tierH, bayW);
  const cosTheta = Math.cos(thetaRad);
  const braceAngleDeg = (thetaRad * 180) / Math.PI;

  const kEffectiveNPerMm = braced
    ? kFrameNPerMm + kBraceNPerMm * cosTheta * cosTheta
    : kFrameNPerMm;

  const force = Math.max(0, pushForceN);
  const unbracedDeflectionMm = force / kFrameNPerMm;
  const bracedDeflectionMm = force / (kFrameNPerMm + kBraceNPerMm * cosTheta * cosTheta);
  const deflectionMm = force / kEffectiveNPerMm;
  const stiffnessRatio = (kFrameNPerMm + kBraceNPerMm * cosTheta * cosTheta) / kFrameNPerMm;
  const reductionPct = (1 - bracedDeflectionMm / Math.max(1e-6, unbracedDeflectionMm)) * 100;

  // Exaggerated lean angle (radians) so the parallelogram racking vs triangulated rigidity is clearly visible
  const exaggeratedLeanRad = Math.min(0.28, (deflectionMm / 100) * 1.45);

  return {
    braced,
    pushForceN: force,
    braceAngleDeg,
    kFrameNPerMm,
    kBraceNPerMm,
    kEffectiveNPerMm,
    deflectionMm,
    unbracedDeflectionMm,
    bracedDeflectionMm,
    stiffnessRatio,
    reductionPct,
    exaggeratedLeanRad,
  };
}

/**
 * Continuity & Bernoulli Venturi effect through the open side channels:
 *   v_channel ≈ v * (A_in / A_gap)
 *   ΔP = ½ ρ (v_channel² - v²)
 */
export function computeVenturiAnalysis(
  params: TowerParams,
  windSpeedMs: number,
  silhouette: SilhouetteMetrics
): VenturiAnalysis {
  const channelsOpen = Boolean(params.showButtresses && params.venturiOpen);
  if (!channelsOpen || silhouette.gapAreaCm2 <= 1) {
    return {
      channelsOpen,
      windSpeedMs,
      inletAreaCm2: silhouette.inletAreaCm2,
      gapAreaCm2: 0,
      areaRatio: 1,
      vChannelMs: windSpeedMs,
      pressureDropPa: 0,
      speedMultiplier: 1,
    };
  }

  // Approximate capture ratio into the narrow open channel throats
  // A_in > A_gap because wind entering between the flared legs accelerates through the vertical slot.
  const rawRatio = silhouette.inletAreaCm2 / Math.max(silhouette.gapAreaCm2, 1);
  // Effective constriction ratio clamped to realistic open-jet bleed factor (not infinitely confined duct)
  const effectiveMultiplier = Math.max(1.18, Math.min(2.35, 1 + (rawRatio - 1) * 0.24));
  const vChannelMs = windSpeedMs * effectiveMultiplier;
  const pressureDropPa = 0.5 * AIR_DENSITY * (vChannelMs * vChannelMs - windSpeedMs * windSpeedMs);

  return {
    channelsOpen: true,
    windSpeedMs,
    inletAreaCm2: silhouette.inletAreaCm2,
    gapAreaCm2: silhouette.gapAreaCm2,
    areaRatio: rawRatio,
    vChannelMs,
    pressureDropPa,
    speedMultiplier: effectiveMultiplier,
  };
}

/**
 * Generates drag force vs wind speed curve points (0..maxSpeed).
 */
export function computeDragCurvePoints(
  analysis: WindAnalysis,
  cd: number,
  maxSpeed = 16,
  step = 0.5
): Array<{ v: number; fd: number }> {
  const pts: Array<{ v: number; fd: number }> = [];
  for (let v = 0; v <= maxSpeed + 1e-6; v += step) {
    const fd = 0.5 * AIR_DENSITY * Math.max(0.2, cd) * analysis.frontalAreaM2 * v * v;
    pts.push({ v: Number(v.toFixed(2)), fd });
  }
  return pts;
}

/**
 * Formats trial log entries as RFC 4180 CSV text.
 */
export function formatTrialLogCsv(entries: TrialLogEntry[]): string {
  const headers = [
    'Trial ID',
    'Timestamp',
    'Preset',
    'Wind Speed (m/s)',
    'Direction (deg)',
    'Model Mass (g)',
    'Ballast (g)',
    'C_D',
    'Friction mu',
    'Sliding Stop',
    'Height (cm)',
    'Base Width (cm)',
    'Venturi Open',
    'Bracing On',
    'Frontal Area (cm^2)',
    'Lever Arm L (cm)',
    'Drag Force F_D (N)',
    'v_tip (m/s)',
    'v_slide (m/s)',
    'Predicted Status',
  ];

  const escape = (val: string | number | boolean) => {
    const s = String(val);
    if (s.includes(',') || s.includes('"') || s.includes('\n')) {
      return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
  };

  const lines = [headers.join(',')];
  for (const e of entries) {
    lines.push(
      [
        e.id,
        e.timestamp,
        e.presetLabel,
        e.windSpeed.toFixed(2),
        Math.round(e.windDirection),
        e.massGrams.toFixed(0),
        e.ballastGrams.toFixed(0),
        e.cd.toFixed(2),
        e.mu.toFixed(2),
        e.slidingStop ? 'Yes' : 'No',
        e.heightCm.toFixed(1),
        e.baseWidthCm.toFixed(1),
        e.venturiOpen ? 'Open' : 'Closed',
        e.bracingOn ? 'On' : 'Off',
        e.areaCm2.toFixed(1),
        e.leverCm.toFixed(2),
        e.dragN.toFixed(3),
        Number.isFinite(e.vTipMs) ? e.vTipMs.toFixed(2) : 'Inf',
        Number.isFinite(e.vSlideMs) ? e.vSlideMs.toFixed(2) : 'Blocked',
        e.status,
      ]
        .map(escape)
        .join(',')
    );
  }
  return lines.join('\n');
}
