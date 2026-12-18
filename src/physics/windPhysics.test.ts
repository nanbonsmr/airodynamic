import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import {
  DEFAULT_TOWER_PARAMS,
  PRESET_CONFIGS,
  buildTower,
  buttressCenterRadius,
  checkMeshManifold,
  footprintHalfSpanAlongWind,
} from '../../shared/buildTower.mjs';
import {
  computePresetComparison,
  computeRackingAnalysis,
  computeVenturiAnalysis,
  computeWindAnalysis,
  formatTrialLogCsv,
} from './windPhysics';

test('buttress curve matches formula and meets core at flareHeight', () => {
  const rBottom = buttressCenterRadius(0, DEFAULT_TOWER_PARAMS);
  const rMid = buttressCenterRadius(11, DEFAULT_TOWER_PARAMS);
  const rTopFlare = buttressCenterRadius(22, DEFAULT_TOWER_PARAMS);
  const rShaft = buttressCenterRadius(26, DEFAULT_TOWER_PARAMS);
  const rCrown = buttressCenterRadius(36, DEFAULT_TOWER_PARAMS);

  assert.ok(rBottom > rMid, 'buttress should flare wider near ground than mid-height');
  assert.ok(rMid > rTopFlare, 'buttress should narrow monotonically up to flareHeight');
  assert.equal(rTopFlare, rShaft, 'above flareHeight buttress should rise straight beside core');
  assert.ok(rCrown > rShaft, 'crown horn should curl outward at roof');
});

test('lever arm L grows by sqrt(2) at 45 degrees corner wind', () => {
  const l0 = footprintHalfSpanAlongWind(DEFAULT_TOWER_PARAMS, 0);
  const l45 = footprintHalfSpanAlongWind(DEFAULT_TOWER_PARAMS, Math.PI / 4);
  assert.ok(Math.abs(l0 - 12) < 1e-6, `expected 12 cm at 0 deg, got ${l0}`);
  assert.ok(Math.abs(l45 - 12 * Math.SQRT2) < 1e-6, `expected 12*sqrt(2) at 45 deg, got ${l45}`);
});

test('every mesh in buildTower is closed with positive signed volume across all presets', () => {
  for (const [key, preset] of Object.entries(PRESET_CONFIGS)) {
    const group = buildTower(
      THREE,
      {
        ...DEFAULT_TOWER_PARAMS,
        showButtresses: preset.showButtresses,
        showBracing: preset.showBracing,
        showCoreBracing: preset.showCoreBracing,
        venturiOpen: preset.venturiOpen,
        showCrown: preset.showCrown,
        showPlanters: false,
      },
      { forExport: true }
    );

    let meshCount = 0;
    group.traverse((obj: THREE.Object3D) => {
      if (obj instanceof THREE.Mesh) {
        meshCount++;
        const check = checkMeshManifold(obj.geometry);
        assert.equal(
          check.isClosed,
          true,
          `preset=${key} mesh=${obj.name} has ${check.openEdges} open edges`
        );
        assert.equal(
          check.isOutward,
          true,
          `preset=${key} mesh=${obj.name} has negative signed volume ${check.signedVolume}`
        );
      }
    });
    assert.ok(meshCount > 0, `preset=${key} should contain meshes`);
  }
});

test('full design resists higher tipping speed than core only', () => {
  const base = {
    params: { ...DEFAULT_TOWER_PARAMS },
    windSpeed: 5,
    windDirection: 0,
    massGrams: 320,
    ballastGrams: 200,
    cd: 1.1,
    mu: 0.4,
    slidingStop: false,
  };
  const cmp = computePresetComparison(base);
  const full = cmp.find((r) => r.presetId === 'full')!;
  const coreOnly = cmp.find((r) => r.presetId === 'coreOnly')!;
  const closed = cmp.find((r) => r.presetId === 'channelsClosed')!;

  assert.ok(full.vTip0 > coreOnly.vTip0, 'buttresses must raise v_tip over core only');
  assert.ok(full.vTip45 > full.vTip0 * 1.035, '45 deg lever arm should increase v_tip');
  assert.ok(closed.area0Cm2 > full.area0Cm2, 'closing venturi channels must increase frontal area A');
});

test('slidingStop blocks sliding failure mode', () => {
  const res = computeWindAnalysis({
    params: { ...DEFAULT_TOWER_PARAMS },
    windSpeed: 12,
    windDirection: 0,
    massGrams: 220,
    ballastGrams: 0,
    cd: 1.1,
    mu: 0.25,
    slidingStop: true,
  });
  assert.equal(res.vSlideMs, Infinity);
  assert.notEqual(res.status, 'SLIDING');
});

test('racking stiffness rises significantly with X-bracing', () => {
  const unbraced = computeRackingAnalysis(DEFAULT_TOWER_PARAMS, 10, false);
  const braced = computeRackingAnalysis(DEFAULT_TOWER_PARAMS, 10, true);
  assert.ok(braced.kEffectiveNPerMm > unbraced.kEffectiveNPerMm * 3);
  assert.ok(braced.deflectionMm < unbraced.deflectionMm / 3);
  assert.ok(braced.braceAngleDeg > 20 && braced.braceAngleDeg < 80);
});

test('venturi analysis reports accelerated flow and pressure drop only when open', () => {
  const openAnalysis = computeWindAnalysis({
    params: { ...DEFAULT_TOWER_PARAMS, venturiOpen: true },
    windSpeed: 8,
    windDirection: 0,
    massGrams: 300,
    ballastGrams: 100,
    cd: 1.1,
    mu: 0.4,
    slidingStop: false,
  });
  const closedAnalysis = computeWindAnalysis({
    params: { ...DEFAULT_TOWER_PARAMS, venturiOpen: false },
    windSpeed: 8,
    windDirection: 0,
    massGrams: 300,
    ballastGrams: 100,
    cd: 1.1,
    mu: 0.4,
    slidingStop: false,
  });

  const vOpen = computeVenturiAnalysis(
    { ...DEFAULT_TOWER_PARAMS, venturiOpen: true },
    8,
    openAnalysis.silhouette
  );
  const vClosed = computeVenturiAnalysis(
    { ...DEFAULT_TOWER_PARAMS, venturiOpen: false },
    8,
    closedAnalysis.silhouette
  );

  assert.ok(vOpen.vChannelMs > 8, 'open channels must accelerate wind');
  assert.ok(vOpen.pressureDropPa > 0, 'open channels must show Bernoulli pressure drop');
  assert.equal(vClosed.vChannelMs, 8);
  assert.equal(vClosed.pressureDropPa, 0);
});

test('CSV export formats trial rows cleanly', () => {
  const csv = formatTrialLogCsv([
    {
      id: 'T-01',
      timestamp: '2026-12-18 14:10',
      presetLabel: 'Full design',
      windSpeed: 6.5,
      windDirection: 0,
      massGrams: 320,
      ballastGrams: 200,
      cd: 1.1,
      mu: 0.4,
      slidingStop: false,
      heightCm: 36,
      baseWidthCm: 24,
      venturiOpen: true,
      bracingOn: true,
      areaCm2: 412.3,
      leverCm: 12,
      dragN: 1.19,
      vTipMs: 11.4,
      vSlideMs: 8.7,
      status: 'STABLE',
    },
  ]);
  const lines = csv.split('\n');
  assert.equal(lines.length, 2);
  assert.ok(lines[0].includes('Predicted Status'));
  assert.ok(lines[1].includes('T-01'));
  assert.ok(lines[1].includes('STABLE'));
});
