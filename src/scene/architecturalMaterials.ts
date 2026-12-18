import * as THREE from 'three';

export interface ArchitecturalMaterials {
  concrete: THREE.MeshStandardMaterial;
  concreteDark: THREE.MeshStandardMaterial;
  steel: THREE.MeshStandardMaterial;
  steelDark: THREE.MeshStandardMaterial;
  mullion: THREE.MeshStandardMaterial;
  glass: THREE.MeshPhysicalMaterial;
  channelGlass: THREE.MeshPhysicalMaterial;
  glowTrim: THREE.MeshStandardMaterial;
  foliage: THREE.MeshStandardMaterial;
  planter: THREE.MeshStandardMaterial;
  plazaTexDay: THREE.CanvasTexture;
  plazaTexNight: THREE.CanvasTexture;
  plazaBump: THREE.CanvasTexture;
  parkTexDay: THREE.CanvasTexture;
  parkTexNight: THREE.CanvasTexture;
  skylineDay: THREE.CanvasTexture;
  skylineEmissive: THREE.CanvasTexture;
  dispose: () => void;
}

/** Deterministic pseudo-random helper so facade lit windows stay coherent. */
function hash2(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

/**
 * Generates architectural precast concrete panel albedo + bump + roughness maps
 * with formwork joint lines, tie-rod dimples, and subtle natural tonal variation.
 */
function createConcreteMaps(maxAniso: number) {
  const size = 512;
  const albedoC = document.createElement('canvas');
  const bumpC = document.createElement('canvas');
  albedoC.width = bumpC.width = size;
  albedoC.height = bumpC.height = size;
  const aCtx = albedoC.getContext('2d')!;
  const bCtx = bumpC.getContext('2d')!;

  // Warm-neutral architectural fair-faced concrete base
  aCtx.fillStyle = '#dde1e5';
  aCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Fine stone aggregate grain
  for (let i = 0; i < 6500; i++) {
    const x = Math.floor(hash2(i, 1.3) * size);
    const y = Math.floor(hash2(i, 7.9) * size);
    const delta = (hash2(i, 3.1) - 0.5) * 18;
    const r = Math.max(0, Math.min(255, Math.round(218 + delta)));
    const g = Math.max(0, Math.min(255, Math.round(221 + delta)));
    const b = Math.max(0, Math.min(255, Math.round(224 + delta)));
    aCtx.fillStyle = `rgba(${r},${g},${b},0.35)`;
    aCtx.fillRect(x, y, 2, 2);

    const bv = Math.round(128 + delta * 1.4);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.fillRect(x, y, 2, 2);
  }

  // Subtle vertical rainwater / weathering streaks
  for (let i = 0; i < 42; i++) {
    const sx = hash2(i, 11.7) * size;
    const sw = 4 + hash2(i, 15.2) * 18;
    const grad = aCtx.createLinearGradient(0, 0, 0, size);
    grad.addColorStop(0, 'rgba(130,138,148,0.09)');
    grad.addColorStop(0.5, 'rgba(130,138,148,0.03)');
    grad.addColorStop(1, 'rgba(120,126,134,0.08)');
    aCtx.fillStyle = grad;
    aCtx.fillRect(sx, 0, sw, size);
  }

  // Precast panel seams (4 vertical x 6 horizontal)
  const cols = 4;
  const rows = 6;
  const cw = size / cols;
  const rh = size / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      // Slight per-panel tonal shift
      const shift = (hash2(c * 3.1, r * 5.7) - 0.5) * 14;
      aCtx.fillStyle =
        shift > 0
          ? `rgba(255,255,255,${(shift / 160).toFixed(3)})`
          : `rgba(80,90,104,${(-shift / 140).toFixed(3)})`;
      aCtx.fillRect(c * cw + 1, r * rh + 1, cw - 2, rh - 2);

      // Subtle tie-rod dimples (signature of real board-formed architectural concrete)
      const inset = 16;
      const dots = [
        [c * cw + inset, r * rh + inset],
        [(c + 1) * cw - inset, r * rh + inset],
        [c * cw + inset, (r + 1) * rh - inset],
        [(c + 1) * cw - inset, (r + 1) * rh - inset],
      ];
      for (const [dx, dy] of dots) {
        aCtx.fillStyle = 'rgba(105,114,126,0.45)';
        aCtx.beginPath();
        aCtx.arc(dx, dy, 2.2, 0, Math.PI * 2);
        aCtx.fill();
        bCtx.fillStyle = '#3c3c3c';
        bCtx.beginPath();
        bCtx.arc(dx, dy, 2.5, 0, Math.PI * 2);
        bCtx.fill();
      }
    }
  }

  // Crisp recessed panel reveal lines
  aCtx.strokeStyle = 'rgba(100,110,124,0.52)';
  aCtx.lineWidth = 2;
  bCtx.strokeStyle = '#282828';
  bCtx.lineWidth = 3;
  for (let c = 0; c <= cols; c++) {
    aCtx.beginPath(); aCtx.moveTo(c * cw, 0); aCtx.lineTo(c * cw, size); aCtx.stroke();
    bCtx.beginPath(); bCtx.moveTo(c * cw, 0); bCtx.lineTo(c * cw, size); bCtx.stroke();
  }
  for (let r = 0; r <= rows; r++) {
    aCtx.beginPath(); aCtx.moveTo(0, r * rh); aCtx.lineTo(size, r * rh); aCtx.stroke();
    bCtx.beginPath(); bCtx.moveTo(0, r * rh); bCtx.lineTo(size, r * rh); bCtx.stroke();
  }

  const albedo = new THREE.CanvasTexture(albedoC);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = albedo.wrapT = THREE.RepeatWrapping;
  albedo.repeat.set(1.5, 2.2);
  albedo.anisotropy = maxAniso;

  const bump = new THREE.CanvasTexture(bumpC);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(1.5, 2.2);
  bump.anisotropy = maxAniso;

  return { albedo, bump };
}

/**
 * Generates photorealistic skyscraper curtain-wall glass facade textures:
 *  - Albedo map: floor slab bands, recessed ceiling soffits, interior office blinds & sky reflections
 *  - Emissive map: realistic warm-white / amber occupied office lighting at night
 *  - Roughness map: glossy glass panes (roughness ~0.08) vs matte spandrel bands (~0.55)
 */
function createCurtainWallMaps(maxAniso: number) {
  const w = 512;
  const h = 1024;
  const albC = document.createElement('canvas');
  const emiC = document.createElement('canvas');
  const rghC = document.createElement('canvas');
  albC.width = emiC.width = rghC.width = w;
  albC.height = emiC.height = rghC.height = h;

  const aCtx = albC.getContext('2d')!;
  const eCtx = emiC.getContext('2d')!;
  const rCtx = rghC.getContext('2d')!;

  // Base deep architectural slate-blue glazing
  aCtx.fillStyle = '#18324b';
  aCtx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = '#1c1c1c'; // smooth glass
  rCtx.fillRect(0, 0, w, h);

  const floors = 10;
  const bays = 6; // 2 crisp sub-panes inside each of the 3 structural core bays
  const fh = h / floors;
  const bw = w / bays;

  for (let f = 0; f < floors; f++) {
    const y0 = f * fh;
    const spandrelH = fh * 0.22; // opaque floor slab spandrel band aligned to CoreFloorBand_*
    const glassY = y0 + fh * 0.03;
    const glassH = fh - spandrelH;

    // Slight floor-wide occupancy probability (lobbies & mid-offices brighter)
    const floorOcc = f === 0 || f === floors - 1 ? 0.72 : 0.35 + hash2(f, 9.4) * 0.42;

    for (let b = 0; b < bays; b++) {
      const x0 = b * bw;
      const rnd = hash2(b * 2.7 + 1, f * 5.3 + 2);
      const rnd2 = hash2(b * 9.1, f * 3.7);
      const lit = rnd < floorOcc;

      // Sky-to-ground gradient reflection inside each glass bay
      const grad = aCtx.createLinearGradient(x0, glassY, x0, glassY + glassH);
      const tintShift = Math.round((rnd2 - 0.5) * 20);
      grad.addColorStop(0, `rgb(${78 + tintShift},${128 + tintShift},${170 + tintShift})`);
      grad.addColorStop(0.55, `rgb(${38 + tintShift},${78 + tintShift},${118 + tintShift})`);
      grad.addColorStop(1, `rgb(${22 + tintShift},${48 + tintShift},${78 + tintShift})`);
      aCtx.fillStyle = grad;
      aCtx.fillRect(x0 + 3, glassY, bw - 6, glassH);

      // Interior blinds / ceiling depth suggestion
      const blindFrac = hash2(b * 4.4, f * 8.1) * 0.45;
      if (blindFrac > 0.12) {
        aCtx.fillStyle = 'rgba(205,218,230,0.22)';
        aCtx.fillRect(x0 + 4, glassY + 2, bw - 8, glassH * blindFrac);
      }

      // Subtle interior partition desk/column shadows for day depth
      aCtx.fillStyle = 'rgba(10,20,34,0.28)';
      aCtx.fillRect(x0 + 4, glassY + glassH * 0.72, bw - 8, glassH * 0.28);

      // Warm night office illumination (2900K–4200K mix, never garish neon!)
      if (lit) {
        const warmth = hash2(b * 6.2, f * 1.9);
        const bright = 0.52 + hash2(b, f * 4.1) * 0.48;
        const r = Math.round(255 * bright);
        const g = Math.round((warmth > 0.5 ? 218 : 234) * bright);
        const bl = Math.round((warmth > 0.5 ? 156 : 196) * bright);

        const eGrad = eCtx.createLinearGradient(x0, glassY, x0, glassY + glassH);
        eGrad.addColorStop(0, `rgb(${r},${g},${bl})`);
        eGrad.addColorStop(0.65, `rgb(${Math.round(r * 0.72)},${Math.round(g * 0.7)},${Math.round(bl * 0.68)})`);
        eGrad.addColorStop(1, `rgb(${Math.round(r * 0.35)},${Math.round(g * 0.32)},${Math.round(bl * 0.3)})`);
        eCtx.fillStyle = eGrad;
        eCtx.fillRect(x0 + 5, glassY + 3, bw - 10, glassH - 5);

        // Dark ceiling light strip silhouette inside office
        eCtx.fillStyle = 'rgba(0,0,0,0.22)';
        eCtx.fillRect(x0 + 5, glassY + glassH * 0.45, bw - 10, 4);
      } else if (rnd < floorOcc + 0.16) {
        // Dim cool hallway glow
        eCtx.fillStyle = 'rgb(28,44,64)';
        eCtx.fillRect(x0 + 5, glassY + 3, bw - 10, glassH - 5);
      }

      // Vertical mullion anodized dark-aluminum frame
      aCtx.fillStyle = '#334155';
      aCtx.fillRect(x0, y0, 4, fh);
      eCtx.fillStyle = '#000000';
      eCtx.fillRect(x0, y0, 4, fh);
      rCtx.fillStyle = '#9e9e9e';
      rCtx.fillRect(x0, y0, 4, fh);
    }

    // Spandrel floor slab band (matte dark slate-blue architectural glass)
    const spY = y0 + fh - spandrelH;
    aCtx.fillStyle = '#203142';
    aCtx.fillRect(0, spY, w, spandrelH);
    // Crisp brushed aluminum horizontal transom cap
    aCtx.fillStyle = '#64748b';
    aCtx.fillRect(0, spY, w, 3);
    aCtx.fillStyle = '#475569';
    aCtx.fillRect(0, spY + spandrelH - 3, w, 3);

    eCtx.fillStyle = '#000000';
    eCtx.fillRect(0, spY, w, spandrelH);
    rCtx.fillStyle = '#787878';
    rCtx.fillRect(0, spY, w, spandrelH);
  }

  const albedo = new THREE.CanvasTexture(albC);
  albedo.colorSpace = THREE.SRGBColorSpace;
  albedo.wrapS = albedo.wrapT = THREE.RepeatWrapping;
  albedo.anisotropy = maxAniso;

  const emissive = new THREE.CanvasTexture(emiC);
  emissive.colorSpace = THREE.SRGBColorSpace;
  emissive.wrapS = emissive.wrapT = THREE.RepeatWrapping;
  emissive.anisotropy = maxAniso;

  const roughness = new THREE.CanvasTexture(rghC);
  roughness.wrapS = roughness.wrapT = THREE.RepeatWrapping;
  roughness.anisotropy = maxAniso;

  return { albedo, emissive, roughness };
}

/**
 * Generates realistic honed granite / travertine plaza paver maps with expansion joints.
 */
function createGranitePlazaTexture(nightMode: boolean, maxAniso: number): {
  map: THREE.CanvasTexture;
  bump: THREE.CanvasTexture;
} {
  const size = 512;
  const c = document.createElement('canvas');
  const b = document.createElement('canvas');
  c.width = b.width = size;
  c.height = b.height = size;
  const ctx = c.getContext('2d')!;
  const bctx = b.getContext('2d')!;

  ctx.fillStyle = nightMode ? '#29303b' : '#c8cdd3';
  ctx.fillRect(0, 0, size, size);
  bctx.fillStyle = '#888888';
  bctx.fillRect(0, 0, size, size);

  const tiles = 6;
  const step = size / tiles;
  for (let i = 0; i < tiles; i++) {
    for (let j = 0; j < tiles; j++) {
      const tone = (hash2(i * 4.3, j * 8.1) - 0.5) * 18;
      const base = nightMode ? 52 : 194;
      const r = Math.round(base + tone + (nightMode ? 0 : 4));
      const g = Math.round(base + tone + (nightMode ? 4 : 3));
      const bl = Math.round(base + tone + (nightMode ? 12 : 1));
      ctx.fillStyle = `rgb(${r},${g},${bl})`;
      const ox = (j % 2) * (step / 2);
      ctx.fillRect(((i * step + ox) % size) + 2, j * step + 2, step - 4, step - 4);
      if ((i * step + ox) + step > size) {
        ctx.fillRect(0, j * step + 2, ((i * step + ox) + step) - size - 2, step - 4);
      }

      // Fine granite speckle
      for (let s = 0; s < 55; s++) {
        const px = ((i * step + ox + hash2(i + s, j) * step) % size);
        const py = j * step + hash2(i, j + s) * step;
        const sp = hash2(s, i * j + 1) > 0.5 ? 255 : 40;
        ctx.fillStyle = `rgba(${sp},${sp},${sp},0.08)`;
        ctx.fillRect(px, py, 2, 2);
      }

      // Grout joints
      bctx.strokeStyle = '#303030';
      bctx.lineWidth = 3;
      bctx.strokeRect(((i * step + ox) % size), j * step, step, step);
    }
  }

  const map = new THREE.CanvasTexture(c);
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(6, 6);
  map.anisotropy = maxAniso;

  const bump = new THREE.CanvasTexture(b);
  bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
  bump.repeat.set(6, 6);
  bump.anisotropy = maxAniso;

  return { map, bump };
}

/**
 * Generates soft multi-tone park lawn texture so the horizon feels grounded and natural.
 */
function createParkGroundTexture(nightMode: boolean, maxAniso: number): THREE.CanvasTexture {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = nightMode ? '#1b2622' : '#657d5d';
  ctx.fillRect(0, 0, size, size);

  // Broad organic tonal patches
  for (let i = 0; i < 60; i++) {
    const px = hash2(i, 2.3) * size;
    const py = hash2(i, 7.1) * size;
    const rad = 28 + hash2(i, 4.9) * 68;
    const bright = hash2(i, 9.2) > 0.5;
    const g = ctx.createRadialGradient(px, py, 2, px, py, rad);
    if (nightMode) {
      g.addColorStop(0, bright ? 'rgba(42,60,50,0.28)' : 'rgba(18,28,24,0.32)');
    } else {
      g.addColorStop(0, bright ? 'rgba(128,154,112,0.25)' : 'rgba(72,96,66,0.24)');
    }
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, size, size);
  }

  // Fine grass grain
  for (let i = 0; i < 4200; i++) {
    const x = hash2(i, 1.7) * size;
    const y = hash2(i, 6.4) * size;
    const light = hash2(i, 3.8) > 0.5;
    ctx.fillStyle = nightMode
      ? (light ? 'rgba(60,82,70,0.16)' : 'rgba(10,16,14,0.22)')
      : (light ? 'rgba(150,174,126,0.2)' : 'rgba(54,74,48,0.18)');
    ctx.fillRect(x, y, 2, 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(14, 14);
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Generates distant skyscraper facade albedo + warm twinkling night window emissive maps.
 */
function createSkylineMaps(maxAniso: number): {
  day: THREE.CanvasTexture;
  emissive: THREE.CanvasTexture;
} {
  const w = 256;
  const h = 512;
  const dc = document.createElement('canvas');
  const ec = document.createElement('canvas');
  dc.width = ec.width = w;
  dc.height = ec.height = h;
  const dCtx = dc.getContext('2d')!;
  const eCtx = ec.getContext('2d')!;

  dCtx.fillStyle = '#8fa1b5';
  dCtx.fillRect(0, 0, w, h);
  eCtx.fillStyle = '#000000';
  eCtx.fillRect(0, 0, w, h);

  const cols = 8;
  const rows = 22;
  const cw = w / cols;
  const rh = h / rows;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const x = c * cw + 3;
      const y = r * rh + 4;
      const ww = cw - 6;
      const wh = rh - 7;

      const shade = Math.round((hash2(c * 2.1, r * 3.7) - 0.5) * 26);
      dCtx.fillStyle = `rgb(${102 + shade},${128 + shade},${154 + shade})`;
      dCtx.fillRect(x, y, ww, wh);

      const litRnd = hash2(c * 5.3 + 1.2, r * 8.1 + 0.4);
      if (litRnd < 0.34) {
        const warmth = hash2(c * 3.1, r * 2.9);
        const bright = 0.55 + hash2(c, r * 6.2) * 0.45;
        const rr = Math.round(255 * bright);
        const gg = Math.round((warmth > 0.45 ? 212 : 230) * bright);
        const bb = Math.round((warmth > 0.45 ? 142 : 188) * bright);
        eCtx.fillStyle = `rgb(${rr},${gg},${bb})`;
        eCtx.fillRect(x + 1, y + 1, ww - 2, wh - 2);
      } else if (litRnd < 0.46) {
        eCtx.fillStyle = 'rgb(36,56,82)';
        eCtx.fillRect(x + 1, y + 1, ww - 2, wh - 2);
      }
    }
    // Horizontal slab line
    dCtx.fillStyle = 'rgba(206,218,230,0.45)';
    dCtx.fillRect(0, r * rh + rh - 3, w, 2);
  }

  const day = new THREE.CanvasTexture(dc);
  day.colorSpace = THREE.SRGBColorSpace;
  day.wrapS = day.wrapT = THREE.RepeatWrapping;
  day.anisotropy = maxAniso;

  const emissive = new THREE.CanvasTexture(ec);
  emissive.colorSpace = THREE.SRGBColorSpace;
  emissive.wrapS = emissive.wrapT = THREE.RepeatWrapping;
  emissive.anisotropy = maxAniso;

  return { day, emissive };
}

export function createArchitecturalMaterials(
  renderer: THREE.WebGLRenderer,
  nightMode: boolean
): ArchitecturalMaterials {
  const maxAniso = renderer.capabilities.getMaxAnisotropy();
  const concMaps = createConcreteMaps(maxAniso);
  const glassMaps = createCurtainWallMaps(maxAniso);
  const plazaDay = createGranitePlazaTexture(false, maxAniso);
  const plazaNight = createGranitePlazaTexture(true, maxAniso);
  const parkTexDay = createParkGroundTexture(false, maxAniso);
  const parkTexNight = createParkGroundTexture(true, maxAniso);
  const skylineMaps = createSkylineMaps(maxAniso);

  const concrete = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: concMaps.albedo,
    bumpMap: concMaps.bump,
    bumpScale: 0.14,
    roughness: 0.80,
    metalness: 0.04,
  });

  const concreteDark = new THREE.MeshStandardMaterial({
    color: 0xbec6cf,
    map: concMaps.albedo,
    bumpMap: concMaps.bump,
    bumpScale: 0.18,
    roughness: 0.86,
    metalness: 0.06,
  });

  const steel = new THREE.MeshStandardMaterial({
    color: 0xc2cbd4,
    roughness: 0.28,
    metalness: 0.82,
  });

  const steelDark = new THREE.MeshStandardMaterial({
    color: 0x334155,
    roughness: 0.34,
    metalness: 0.78,
  });

  const mullion = new THREE.MeshStandardMaterial({
    color: 0xd9e0e7,
    roughness: 0.42,
    metalness: 0.48,
  });

  const glass = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: glassMaps.albedo,
    emissive: new THREE.Color(0xffffff),
    emissiveMap: glassMaps.emissive,
    emissiveIntensity: nightMode ? 1.25 : 0.04,
    roughnessMap: glassMaps.roughness,
    roughness: 0.9, // multiplied by roughnessMap (glass ~0.1, spandrel ~0.48)
    metalness: 0.42,
    clearcoat: 1.0,
    clearcoatRoughness: 0.08,
    reflectivity: 0.95,
    envMapIntensity: nightMode ? 0.85 : 1.35,
  });

  const channelGlass = new THREE.MeshPhysicalMaterial({
    color: nightMode ? 0x628fb8 : 0x5c8ab5,
    emissive: nightMode ? 0x2a4d70 : 0x050d16,
    emissiveIntensity: nightMode ? 0.45 : 0.02,
    roughness: 0.12,
    metalness: 0.35,
    clearcoat: 0.9,
    transparent: true,
    opacity: 0.74,
  });

  const glowTrim = new THREE.MeshStandardMaterial({
    color: nightMode ? 0xfff3db : 0xdde3ea,
    emissive: nightMode ? 0xffdfb0 : 0x000000,
    emissiveIntensity: nightMode ? 1.45 : 0,
    roughness: 0.35,
    metalness: 0.3,
  });

  const foliage = new THREE.MeshStandardMaterial({
    color: 0x3f6f44,
    roughness: 0.9,
    metalness: 0.0,
  });

  const planter = new THREE.MeshStandardMaterial({
    color: 0x8b95a0,
    map: concMaps.albedo,
    bumpMap: concMaps.bump,
    bumpScale: 0.1,
    roughness: 0.84,
    metalness: 0.04,
  });

  return {
    concrete,
    concreteDark,
    steel,
    steelDark,
    mullion,
    glass,
    channelGlass,
    glowTrim,
    foliage,
    planter,
    plazaTexDay: plazaDay.map,
    plazaTexNight: plazaNight.map,
    plazaBump: plazaDay.bump,
    parkTexDay,
    parkTexNight,
    skylineDay: skylineMaps.day,
    skylineEmissive: skylineMaps.emissive,
    dispose: () => {
      concMaps.albedo.dispose();
      concMaps.bump.dispose();
      glassMaps.albedo.dispose();
      glassMaps.emissive.dispose();
      glassMaps.roughness.dispose();
      plazaDay.map.dispose();
      plazaDay.bump.dispose();
      plazaNight.map.dispose();
      plazaNight.bump.dispose();
      parkTexDay.dispose();
      parkTexNight.dispose();
      skylineMaps.day.dispose();
      skylineMaps.emissive.dispose();
      concrete.dispose();
      concreteDark.dispose();
      steel.dispose();
      steelDark.dispose();
      mullion.dispose();
      glass.dispose();
      channelGlass.dispose();
      glowTrim.dispose();
      foliage.dispose();
      planter.dispose();
    },
  };
}

export function syncArchitecturalMaterialsTheme(
  mats: ArchitecturalMaterials,
  nightMode: boolean
) {
  // Sculpt concrete with moody twilight shadow contrast at night instead of glowing flat white
  mats.concrete.color.setHex(nightMode ? 0xb4bfd0 : 0xffffff);
  mats.concrete.envMapIntensity = nightMode ? 0.34 : 0.92;
  mats.concreteDark.color.setHex(nightMode ? 0x8e9aab : 0xbec6cf);
  mats.concreteDark.envMapIntensity = nightMode ? 0.30 : 0.86;
  mats.mullion.color.setHex(nightMode ? 0xb5c0cd : 0xd9e0e7);
  mats.mullion.envMapIntensity = nightMode ? 0.38 : 0.95;
  mats.planter.color.setHex(nightMode ? 0x626e7c : 0x8b95a0);
  mats.steel.envMapIntensity = nightMode ? 0.55 : 1.15;
  mats.steelDark.envMapIntensity = nightMode ? 0.52 : 1.05;

  mats.glass.emissiveIntensity = nightMode ? 1.38 : 0.04;
  mats.glass.envMapIntensity = nightMode ? 0.72 : 1.38;
  mats.channelGlass.color.setHex(nightMode ? 0x5c8ab5 : 0x5c8ab5);
  mats.channelGlass.emissive.setHex(nightMode ? 0x2a4d70 : 0x050d16);
  mats.channelGlass.emissiveIntensity = nightMode ? 0.42 : 0.02;
  mats.glowTrim.color.setHex(nightMode ? 0xfff3db : 0xdde3ea);
  mats.glowTrim.emissive.setHex(nightMode ? 0xffd292 : 0x000000);
  mats.glowTrim.emissiveIntensity = nightMode ? 1.55 : 0;
  mats.foliage.color.setHex(nightMode ? 0x28472e : 0x3f6f44);
}
