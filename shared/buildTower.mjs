/**
 * Shared Aerodynamic Buttressed Tower geometry builder (Sheet A-101).
 * Units: centimeters (cm), Y-up, base flush at y = 0.
 *
 * Used identically by:
 *   1. The React + Three.js interactive web simulator
 *   2. The standalone single-file HTML simulator (public/simulator.html)
 *   3. The Node STL/GLB export & watertight validation script (scripts/export-models.mjs)
 *
 * Every solid mesh produced is a closed manifold volume with outward normals
 * (strictly positive signed volume).
 */

export const DEFAULT_TOWER_PARAMS = {
  height: 36,          // cm overall height
  baseWidth: 24,       // cm outer footprint width (pad outer edge to pad outer edge)
  coreWidth: 9,        // cm square glass core width
  flare: 1.85,         // flare exponent in r(y) = r_core + (r_base - r_core) * (1 - y/flareHeight)^flare
  flareHeight: 22,     // cm height where buttress curve meets the core shaft
  padSize: 5,          // cm square corner foundation pad width
  padHeight: 1.1,      // cm corner pad thickness
  braceLevels: 4,      // number of X-brace tiers between buttress and core
  showButtresses: true,
  showBracing: true,      // X-bracing between buttress legs and core
  showCoreBracing: true,  // upper-core face X-bracing (shown in side elevation)
  venturiOpen: true,      // true = open vertical slots; false = closed with glass panels
  showCrown: true,        // flared outward curled horns + crown fascia
  showPlanters: true,     // decorative small corner planters (excluded in print mode)
};

export const PRESET_CONFIGS = {
  full: {
    id: 'full',
    label: 'Full design',
    showButtresses: true,
    showBracing: true,
    showCoreBracing: true,
    venturiOpen: true,
    showCrown: true,
  },
  noBracing: {
    id: 'noBracing',
    label: 'No bracing',
    showButtresses: true,
    showBracing: false,
    showCoreBracing: false,
    venturiOpen: true,
    showCrown: true,
  },
  coreOnly: {
    id: 'coreOnly',
    label: 'Core only',
    showButtresses: false,
    showBracing: false,
    showCoreBracing: false,
    venturiOpen: true,
    showCrown: false,
  },
  channelsClosed: {
    id: 'channelsClosed',
    label: 'Channels closed',
    showButtresses: true,
    showBracing: true,
    showCoreBracing: true,
    venturiOpen: false,
    showCrown: true,
  },
};

/**
 * Signed volume of a BufferGeometry using the divergence theorem sum.
 * Positive => outward-facing normals (counter-clockwise triangles from outside).
 */
export function computeSignedVolume(geometry) {
  const pos = geometry.attributes.position;
  if (!pos) return 0;
  const idx = geometry.index;
  const triCount = idx ? idx.count / 3 : pos.count / 3;
  let vol = 0;

  for (let i = 0; i < triCount; i++) {
    const i0 = idx ? idx.getX(i * 3) : i * 3;
    const i1 = idx ? idx.getX(i * 3 + 1) : i * 3 + 1;
    const i2 = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;

    const x0 = pos.getX(i0), y0 = pos.getY(i0), z0 = pos.getZ(i0);
    const x1 = pos.getX(i1), y1 = pos.getY(i1), z1 = pos.getZ(i1);
    const x2 = pos.getX(i2), y2 = pos.getY(i2), z2 = pos.getZ(i2);

    const cx = y1 * z2 - z1 * y2;
    const cy = z1 * x2 - x1 * z2;
    const cz = x1 * y2 - y1 * x2;

    vol += x0 * cx + y0 * cy + z0 * cz;
  }
  return vol / 6;
}

/**
 * Verifies a BufferGeometry is watertight (every directed edge matched by its reverse)
 * and has strictly positive signed volume.
 */
export function checkMeshManifold(geometry, tol = 1e-4) {
  const pos = geometry.attributes.position;
  const idx = geometry.index;
  const triCount = idx ? idx.count / 3 : pos.count / 3;
  const q = (v) => Math.round(v / tol);
  const vKey = (i) => `${q(pos.getX(i))},${q(pos.getY(i))},${q(pos.getZ(i))}`;

  const edgeCounts = new Map();
  let degenerate = 0;

  for (let t = 0; t < triCount; t++) {
    const i0 = idx ? idx.getX(t * 3) : t * 3;
    const i1 = idx ? idx.getX(t * 3 + 1) : t * 3 + 1;
    const i2 = idx ? idx.getX(t * 3 + 2) : t * 3 + 2;
    const k0 = vKey(i0), k1 = vKey(i1), k2 = vKey(i2);
    if (k0 === k1 || k1 === k2 || k2 === k0) {
      degenerate++;
      continue;
    }
    const edges = [
      [k0, k1],
      [k1, k2],
      [k2, k0],
    ];
    for (const [a, b] of edges) {
      const ek = `${a}|${b}`;
      edgeCounts.set(ek, (edgeCounts.get(ek) || 0) + 1);
    }
  }

  let openEdges = 0;
  for (const [ek, count] of edgeCounts.entries()) {
    const [a, b] = ek.split('|');
    const rev = `${b}|${a}`;
    if (edgeCounts.get(rev) !== count) {
      openEdges++;
    }
  }

  const volume = computeSignedVolume(geometry);
  return {
    triangleCount: triCount,
    degenerate,
    openEdges,
    signedVolume: volume,
    isClosed: openEdges === 0 && triCount > 0,
    isOutward: volume > 0,
  };
}

/**
 * Computes the coordinate r(y) along X and Z (half-span) of a diagonal buttress centerline.
 * Exact formula requested:
 *   r(y) = r_core + (r_base - r_core) * (1 - y / flareHeight)^flare  for y <= flareHeight
 * Then rises vertically beside the core corner, and optionally flares outward near the top
 * when showCrown is enabled to form the swept architectural horns.
 */
export function buttressCenterRadius(y, params = DEFAULT_TOWER_PARAMS) {
  const height = Math.max(12, params.height ?? 36);
  const baseWidth = Math.max(12, params.baseWidth ?? 24);
  const coreWidth = Math.max(4, Math.min(baseWidth - 6, params.coreWidth ?? 9));
  const flare = Math.max(1.0, Math.min(3.5, params.flare ?? 1.85));
  const padSize = Math.min(6, Math.max(2.5, params.padSize ?? 5));
  const flareHeight = Math.min(height * 0.72, params.flareHeight ?? 22 * (height / 36));
  const showCrown = params.showCrown !== false;

  // Venturi gap width between core outer face and buttress inner edge in the straight section
  const venturiOffset = 1.65;
  const rCore = coreWidth / 2 + venturiOffset;
  const rBase = Math.max(rCore + 0.5, baseWidth / 2 - padSize * 0.42);

  if (y <= flareHeight) {
    const t = Math.max(0, Math.min(1, 1 - y / Math.max(1, flareHeight)));
    return rCore + (rBase - rCore) * Math.pow(t, flare);
  }

  // Straight vertical shaft up to crown onset
  const crownStart = height - Math.min(6.2, height * 0.175);
  if (showCrown && y > crownStart) {
    const u = Math.max(0, Math.min(1, (y - crownStart) / Math.max(0.1, height - crownStart)));
    // Concave outward horn flare reaching ~2.1 cm out at the tip
    const hornReach = Math.min(2.6, (baseWidth - coreWidth) * 0.16);
    return rCore + hornReach * Math.pow(u, 2.05);
  }

  return rCore;
}

/**
 * Generates sampled centerline + cross-section profile points along the NE buttress
 * (returns positive X=Z coordinate r, elevation y, radial thickness, tangential width).
 */
export function sampleButtressCurve(params = DEFAULT_TOWER_PARAMS, steps = 28) {
  const height = Math.max(12, params.height ?? 36);
  const padH = params.padHeight ?? 1.1;
  const yStart = padH * 0.65;
  const yEnd = params.showCrown !== false ? height : height - 0.5;
  const pts = [];

  for (let i = 0; i <= steps; i++) {
    const s = i / steps;
    const y = yStart + s * (yEnd - yStart);
    const r = buttressCenterRadius(y, params);

    // Taper smoothly from heavy base leg down to crisp upper blade, slight flare at crown tip
    const crownT = params.showCrown !== false ? Math.max(0, (s - 0.82) / 0.18) : 0;
    const radThick = 2.65 * (1 - 0.42 * s) + 0.18 * Math.pow(crownT, 1.8); // depth along diagonal
    const tangWidth = 2.25 * (1 - 0.36 * s) - 0.25 * crownT;               // width across diagonal

    pts.push({
      s,
      y,
      r,
      radThick: Math.max(0.8, radThick),
      tangWidth: Math.max(0.75, tangWidth),
    });
  }
  return pts;
}

/**
 * Builds a closed, watertight BufferGeometry swept along an array of 3D frames.
 * Every ring has `ringCount` points in CCW order looking along +tangent.
 * End caps are fan-triangulated cleanly, then signed volume is checked to ensure > 0.
 */
function buildClosedLoftGeometry(THREE, rings) {
  const numRings = rings.length;
  const ringLen = rings[0].length;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i < numRings; i++) {
    const ring = rings[i];
    const v = i / Math.max(1, numRings - 1);
    for (let j = 0; j < ringLen; j++) {
      const p = ring[j];
      positions.push(p.x, p.y, p.z);
      uvs.push(j / ringLen, v);
    }
  }

  // Side quads
  for (let i = 0; i < numRings - 1; i++) {
    for (let j = 0; j < ringLen; j++) {
      const jn = (j + 1) % ringLen;
      const a = i * ringLen + j;
      const b = i * ringLen + jn;
      const c = (i + 1) * ringLen + jn;
      const d = (i + 1) * ringLen + j;
      indices.push(a, b, c, a, c, d);
    }
  }

  // Bottom cap center
  const botCenterIdx = positions.length / 3;
  let bx = 0, by = 0, bz = 0;
  for (let j = 0; j < ringLen; j++) {
    bx += rings[0][j].x;
    by += rings[0][j].y;
    bz += rings[0][j].z;
  }
  positions.push(bx / ringLen, by / ringLen, bz / ringLen);
  uvs.push(0.5, 0);
  for (let j = 0; j < ringLen; j++) {
    const jn = (j + 1) % ringLen;
    indices.push(botCenterIdx, jn, j);
  }

  // Top cap center
  const topStart = (numRings - 1) * ringLen;
  const topCenterIdx = positions.length / 3;
  let tx = 0, ty = 0, tz = 0;
  for (let j = 0; j < ringLen; j++) {
    tx += rings[numRings - 1][j].x;
    ty += rings[numRings - 1][j].y;
    tz += rings[numRings - 1][j].z;
  }
  positions.push(tx / ringLen, ty / ringLen, tz / ringLen);
  uvs.push(0.5, 1);
  for (let j = 0; j < ringLen; j++) {
    const jn = (j + 1) % ringLen;
    indices.push(topCenterIdx, topStart + j, topStart + jn);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);

  // Guarantee outward winding (positive signed volume)
  if (computeSignedVolume(geo) < 0) {
    const idxAttr = geo.index;
    for (let i = 0; i < idxAttr.count; i += 3) {
      const tmp = idxAttr.getX(i + 1);
      idxAttr.setX(i + 1, idxAttr.getX(i + 2));
      idxAttr.setX(i + 2, tmp);
    }
    idxAttr.needsUpdate = true;
  }

  geo.computeVertexNormals();
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

/**
 * Creates a closed beveled-rectangular swept buttress leg positioned at diagonal angle `rotY`.
 * Corner index 0..3: NE (+X,+Z), NW (-X,+Z), SW (-X,-Z), SE (+X,-Z).
 */
function buildButtressLegGeometry(THREE, params, signX, signZ) {
  const samples = sampleButtressCurve(params, 26);
  // Unit radial vector pointing from origin toward corner (signX, 0, signZ)
  const invSqrt2 = 1 / Math.SQRT2;
  const rx = signX * invSqrt2;
  const rz = signZ * invSqrt2;
  // Orthogonal tangent vector in horizontal plane
  const tx = -rz;
  const tz = rx;

  // Chamfered 8-point octagonal architectural concrete cross-section (sleek bevels on corners)
  const profile = [
    [0.50, -0.34],
    [0.50,  0.34],
    [0.34,  0.50],
    [-0.34, 0.50],
    [-0.50, 0.34],
    [-0.50,-0.34],
    [-0.34,-0.50],
    [0.34, -0.50],
  ];

  const rings = samples.map((sp) => {
    const cx = signX * sp.r;
    const cz = signZ * sp.r;
    const halfRad = sp.radThick / 2;
    const halfTan = sp.tangWidth / 2;
    return profile.map(([pr, pt]) => {
      // pr in radial dir, pt in tangential dir
      const ox = rx * pr * (halfRad * 2) + tx * pt * (halfTan * 2);
      const oz = rz * pr * (halfRad * 2) + tz * pt * (halfTan * 2);
      return new THREE.Vector3(cx + ox, sp.y, cz + oz);
    });
  });

  return buildClosedLoftGeometry(THREE, rings);
}

/**
 * Helper to create a closed rectangular strut / brace between two 3D points `pA` and `pB`.
 */
function createStrutMesh(THREE, pA, pB, thickness, depth, material, name) {
  const dir = new THREE.Vector3().subVectors(pB, pA);
  const len = dir.length();
  if (len < 1e-4) return null;

  const geo = new THREE.BoxGeometry(thickness, len, depth);
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = name;
  mesh.position.addVectors(pA, pB).multiplyScalar(0.5);

  const up = new THREE.Vector3(0, 1, 0);
  const quat = new THREE.Quaternion().setFromUnitVectors(up, dir.clone().normalize());
  mesh.quaternion.copy(quat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/**
 * Helper to build a closed triangular/quad fin mesh extruded horizontally or with thickness `t`,
 * guaranteeing outward normals (positive signed volume).
 */
function buildClosedPrismFromQuad(THREE, p0, p1, p2, p3, normalDir, thickness) {
  const n = normalDir.clone().normalize().multiplyScalar(thickness / 2);
  const f0 = p0.clone().add(n);
  const f1 = p1.clone().add(n);
  const f2 = p2.clone().add(n);
  const f3 = p3.clone().add(n);
  const b0 = p0.clone().sub(n);
  const b1 = p1.clone().sub(n);
  const b2 = p2.clone().sub(n);
  const b3 = p3.clone().sub(n);

  const ring0 = [f0, f1, f2, f3];
  const ring1 = [b0, b1, b2, b3];
  return buildClosedLoftGeometry(THREE, [ring0, ring1]);
}

/**
 * Builds the closed shallow peaked pyramid roof over the central core.
 */
function buildPeakedRoofGeometry(THREE, halfSpan, eaveY, peakY, baseThick) {
  const ringBot = [
    new THREE.Vector3(-halfSpan, eaveY - baseThick, -halfSpan),
    new THREE.Vector3( halfSpan, eaveY - baseThick, -halfSpan),
    new THREE.Vector3( halfSpan, eaveY - baseThick,  halfSpan),
    new THREE.Vector3(-halfSpan, eaveY - baseThick,  halfSpan),
  ];
  const ringEave = [
    new THREE.Vector3(-halfSpan, eaveY, -halfSpan),
    new THREE.Vector3( halfSpan, eaveY, -halfSpan),
    new THREE.Vector3( halfSpan, eaveY,  halfSpan),
    new THREE.Vector3(-halfSpan, eaveY,  halfSpan),
  ];
  const tiny = 0.08;
  const ringPeak = [
    new THREE.Vector3(-tiny, peakY, -tiny),
    new THREE.Vector3( tiny, peakY, -tiny),
    new THREE.Vector3( tiny, peakY,  tiny),
    new THREE.Vector3(-tiny, peakY,  tiny),
  ];
  return buildClosedLoftGeometry(THREE, [ringBot, ringEave, ringPeak]);
}

/**
 * Main shared builder function.
 *
 * @param {typeof import('three')} THREE - Three.js namespace (works with ESM and CDN r0.170)
 * @param {Partial<typeof DEFAULT_TOWER_PARAMS>} rawParams - Tower geometry & toggle params
 * @param {Object} [options]
 * @param {boolean} [options.forExport=false] - Omit landscaping/decorative planters for clean print
 * @param {boolean} [options.nightMode=false] - Initial night lighting material state
 * @param {Object} [options.materials] - Optional pre-created materials map
 * @returns {THREE.Group} Root group with userData.params and named sub-groups
 */
export function buildTower(THREE, rawParams = {}, options = {}) {
  const params = { ...DEFAULT_TOWER_PARAMS, ...rawParams };
  const forExport = Boolean(options.forExport);
  const nightMode = Boolean(options.nightMode);

  const height = Math.max(12, Number(params.height) || 36);
  const baseWidth = Math.max(12, Number(params.baseWidth) || 24);
  const coreWidth = Math.max(4, Math.min(baseWidth - 6, Number(params.coreWidth) || 9));
  const flareHeight = Math.min(height * 0.72, Number(params.flareHeight) || 22 * (height / 36));
  const padSize = Math.min(6, Math.max(2.5, Number(params.padSize) || 5));
  const padHeight = Math.max(0.5, Number(params.padHeight) || 1.1);
  const braceLevels = Math.max(1, Math.min(7, Math.round(Number(params.braceLevels) || 4)));

  const halfBase = baseWidth / 2;
  const halfCore = coreWidth / 2;
  const padCenter = halfBase - padSize / 2;
  const roofEaveY = height - 2.3;
  const roofPeakY = height - 0.1;

  // Materials (high-contrast PBR material roughness differentiation)
  const mats = options.materials || {
    concrete: new THREE.MeshStandardMaterial({
      color: 0xe8edf2,
      roughness: 0.78,
      metalness: 0.04,
    }),
    concreteDark: new THREE.MeshStandardMaterial({
      color: 0xcbd4de,
      roughness: 0.85,
      metalness: 0.05,
    }),
    steel: new THREE.MeshStandardMaterial({
      color: 0xd5dce3,
      roughness: 0.34,
      metalness: 0.62,
    }),
    steelDark: new THREE.MeshStandardMaterial({
      color: 0x4f6174,
      roughness: 0.42,
      metalness: 0.58,
    }),
    mullion: new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.48,
      metalness: 0.25,
    }),
    glass: new THREE.MeshPhysicalMaterial({
      color: nightMode ? 0x5aa4e6 : 0x2c6ea8,
      emissive: nightMode ? 0x1e558a : 0x091a2c,
      emissiveIntensity: nightMode ? 1.2 : 0.05,
      roughness: 0.14,
      metalness: 0.2,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
      transparent: !forExport,
      opacity: forExport ? 1.0 : 0.72,
      depthWrite: forExport,
    }),
    channelGlass: new THREE.MeshPhysicalMaterial({
      color: nightMode ? 0x4d92d0 : 0x6ea8d6,
      emissive: nightMode ? 0x163f66 : 0x041220,
      emissiveIntensity: nightMode ? 0.6 : 0.02,
      roughness: 0.16,
      metalness: 0.12,
      clearcoat: 0.8,
      transparent: !forExport,
      opacity: forExport ? 1.0 : 0.78,
    }),
    glowTrim: new THREE.MeshStandardMaterial({
      color: nightMode ? 0xdbeafe : 0xeff3f7,
      emissive: nightMode ? 0x60a5fa : 0x000000,
      emissiveIntensity: nightMode ? 1.35 : 0,
      roughness: 0.35,
      metalness: 0.3,
    }),
    foliage: new THREE.MeshStandardMaterial({
      color: 0x4d8252,
      roughness: 0.88,
      metalness: 0.0,
    }),
    planter: new THREE.MeshStandardMaterial({
      color: 0x9aa6b2,
      roughness: 0.85,
      metalness: 0.04,
    }),
  };

  const root = new THREE.Group();
  root.name = 'AerodynamicButtressedTower';
  root.userData.params = { ...params, flareHeight };
  root.userData.materials = mats;

  // =========================================================================
  // 1. CENTRAL GLASS CORE (9 x 9 cm square shaft, rising full height)
  // =========================================================================
  const coreGroup = new THREE.Group();
  coreGroup.name = 'CoreGroup';
  const coreBodyH = roofEaveY - 0.15;

  // Solid closed core shaft (slightly inset so mullions stand proud)
  const coreInset = 0.22;
  const coreW = coreWidth - coreInset * 2;
  const coreMesh = new THREE.Mesh(
    new THREE.BoxGeometry(coreW, coreBodyH, coreW),
    mats.glass
  );
  coreMesh.name = 'CoreGlassShaft';
  coreMesh.position.set(0, coreBodyH / 2 + 0.15, 0);
  coreMesh.castShadow = true;
  coreMesh.receiveShadow = true;
  coreGroup.add(coreMesh);

  // Core base plinth (solid anchor block under core)
  const corePlinth = new THREE.Mesh(
    new THREE.BoxGeometry(coreWidth + 0.5, 0.9, coreWidth + 0.5),
    mats.concreteDark
  );
  corePlinth.name = 'CoreBasePlinth';
  corePlinth.position.set(0, 0.45, 0);
  corePlinth.castShadow = true;
  corePlinth.receiveShadow = true;
  coreGroup.add(corePlinth);

  // 4 solid corner columns on the core
  const colSize = 0.58;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const col = new THREE.Mesh(
        new THREE.BoxGeometry(colSize, roofEaveY, colSize),
        mats.concrete
      );
      col.name = `CoreColumn_${sx > 0 ? 'E' : 'W'}${sz > 0 ? 'S' : 'N'}`;
      col.position.set(sx * (halfCore - colSize / 2 + 0.08), roofEaveY / 2, sz * (halfCore - colSize / 2 + 0.08));
      col.castShadow = true;
      col.receiveShadow = true;
      coreGroup.add(col);
    }
  }

  // Horizontal floor bands / spandrels around the core (white mullions)
  const floorCount = Math.max(5, Math.round(height / 3.6));
  const bandH = 0.28;
  for (let f = 1; f <= floorCount; f++) {
    const fy = (f / floorCount) * (roofEaveY - 0.6) + 0.4;
    if (fy > roofEaveY - 0.3) continue;
    const band = new THREE.Mesh(
      new THREE.BoxGeometry(coreWidth + 0.16, bandH, coreWidth + 0.16),
      mats.mullion
    );
    band.name = `CoreFloorBand_${f}`;
    band.position.set(0, fy, 0);
    band.castShadow = true;
    band.receiveShadow = true;
    coreGroup.add(band);
  }

  // Vertical mullions on all 4 core faces (2 interior divisions = 3 glazed bays per face)
  const mullionThick = 0.22;
  const mullionDepth = 0.3;
  const offsets = [-coreWidth / 6, coreWidth / 6];
  for (let side = 0; side < 4; side++) {
    const isZ = side % 2 === 0;
    const dir = side < 2 ? 1 : -1;
    for (const off of offsets) {
      const mul = new THREE.Mesh(
        new THREE.BoxGeometry(isZ ? mullionThick : mullionDepth, roofEaveY - 0.8, isZ ? mullionDepth : mullionThick),
        mats.mullion
      );
      mul.name = `CoreMullion_${side}_${off > 0 ? 'R' : 'L'}`;
      mul.position.set(
        isZ ? off : dir * (halfCore - 0.02),
        (roofEaveY - 0.8) / 2 + 0.6,
        isZ ? dir * (halfCore - 0.02) : off
      );
      coreGroup.add(mul);
    }
  }

  // Entrance vestibule, granite entry steps & cantilevered glass canopy with tension tie-rods (+Z front face)
  const lobbyW = coreWidth * 0.68;
  const lobbyH = Math.min(4.5, height * 0.128);
  const lobbyFrame = new THREE.Mesh(
    new THREE.BoxGeometry(lobbyW + 0.85, lobbyH + 0.45, 1.05),
    mats.concrete
  );
  lobbyFrame.name = 'EntranceFrame';
  lobbyFrame.position.set(0, lobbyH / 2 + 0.22, halfCore + 0.36);
  lobbyFrame.castShadow = true;
  lobbyFrame.receiveShadow = true;
  coreGroup.add(lobbyFrame);

  // Dark bronze-slate interior lobby reveal backing
  const lobbyRecess = new THREE.Mesh(
    new THREE.BoxGeometry(lobbyW - 0.1, lobbyH - 0.05, 0.3),
    mats.steelDark
  );
  lobbyRecess.name = 'EntranceRecess';
  lobbyRecess.position.set(0, lobbyH / 2 + 0.15, halfCore + 0.62);
  coreGroup.add(lobbyRecess);

  // Sleek cantilevered canopy slab + dark edge fascia
  const canopy = new THREE.Mesh(
    new THREE.BoxGeometry(lobbyW + 2.1, 0.3, 2.8),
    mats.steelDark
  );
  canopy.name = 'EntranceCanopy';
  canopy.position.set(0, lobbyH + 0.35, halfCore + 1.3);
  canopy.castShadow = true;
  canopy.receiveShadow = true;
  coreGroup.add(canopy);

  const canopyInlay = new THREE.Mesh(
    new THREE.BoxGeometry(lobbyW + 1.5, 0.14, 2.2),
    mats.mullion
  );
  canopyInlay.name = 'EntranceCanopyInlay';
  canopyInlay.position.set(0, lobbyH + 0.48, halfCore + 1.25);
  coreGroup.add(canopyInlay);

  // Diagonal stainless tension tie-rods holding up the entrance canopy
  for (const sx of [-1, 1]) {
    const pWall = new THREE.Vector3(sx * (lobbyW * 0.45), lobbyH + 2.15, halfCore + 0.08);
    const pTip = new THREE.Vector3(sx * (lobbyW * 0.45), lobbyH + 0.46, halfCore + 2.38);
    const rod = createStrutMesh(THREE, pWall, pTip, 0.12, 0.12, mats.steel, `CanopyTieRod_${sx > 0 ? 'R' : 'L'}`);
    if (rod) coreGroup.add(rod);
  }

  // Tiered entrance plinth steps
  const step1 = new THREE.Mesh(
    new THREE.BoxGeometry(lobbyW + 2.8, 0.28, 2.9),
    mats.concreteDark
  );
  step1.name = 'EntranceStep_Lower';
  step1.position.set(0, 0.14, halfCore + 1.35);
  step1.receiveShadow = true;
  coreGroup.add(step1);

  const step2 = new THREE.Mesh(
    new THREE.BoxGeometry(lobbyW + 1.9, 0.28, 1.9),
    mats.concrete
  );
  step2.name = 'EntranceStep_Upper';
  step2.position.set(0, 0.42, halfCore + 0.95);
  step2.receiveShadow = true;
  coreGroup.add(step2);

  // Entrance glass doors & double vertical stiles
  const doorGlass = new THREE.Mesh(
    new THREE.BoxGeometry(lobbyW - 0.35, lobbyH - 0.35, 0.2),
    mats.channelGlass
  );
  doorGlass.name = 'EntranceDoor';
  doorGlass.position.set(0, lobbyH / 2 + 0.32, halfCore + 0.82);
  coreGroup.add(doorGlass);

  for (const off of [-lobbyW * 0.22, 0, lobbyW * 0.22]) {
    const doorPost = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, lobbyH - 0.25, 0.3),
      mats.steelDark
    );
    doorPost.name = `EntrancePost_${off.toFixed(1)}`;
    doorPost.position.set(off, lobbyH / 2 + 0.32, halfCore + 0.84);
    coreGroup.add(doorPost);
  }

  // Rooftop mechanical crown collar under the peaked skylight roof
  const crownCollar = new THREE.Mesh(
    new THREE.BoxGeometry(coreWidth + 0.52, 0.72, coreWidth + 0.52),
    mats.steelDark
  );
  crownCollar.name = 'CoreRoofMechanicalCollar';
  crownCollar.position.set(0, roofEaveY - 0.12, 0);
  crownCollar.castShadow = true;
  coreGroup.add(crownCollar);

  // Shallow peaked roof over the core (with diagonal structural ribs seen in Top Plan)
  const roofHalf = halfCore + 0.48;
  const coreRoofGeo = buildPeakedRoofGeometry(THREE, roofHalf, roofEaveY + 0.35, roofPeakY, 0.55);
  const coreRoof = new THREE.Mesh(coreRoofGeo, mats.concrete);
  coreRoof.name = 'CorePeakedRoof';
  coreRoof.castShadow = true;
  coreRoof.receiveShadow = true;
  coreGroup.add(coreRoof);

  // Skylight frame inset glazing band on roof top
  const skylight = new THREE.Mesh(
    buildPeakedRoofGeometry(THREE, roofHalf * 0.72, roofEaveY + 0.45, roofPeakY + 0.08, 0.25),
    mats.glass
  );
  skylight.name = 'CoreRoofSkylight';
  coreGroup.add(skylight);

  // Diagonal X-ribs over the peaked roof (prominent in Top Plan & Foundation Plan)
  const peakPt = new THREE.Vector3(0, roofPeakY + 0.18, 0);
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const cornerPt = new THREE.Vector3(sx * (roofHalf - 0.2), roofEaveY + 0.42, sz * (roofHalf - 0.2));
      const rib = createStrutMesh(THREE, cornerPt, peakPt, 0.42, 0.34, mats.mullion, `RoofRib_${sx}_${sz}`);
      if (rib) coreGroup.add(rib);
    }
  }

  root.add(coreGroup);

  // =========================================================================
  // 2. FOUNDATION PLAN: Four 5x5 cm pads + perimeter beams + diagonals + core ring
  // =========================================================================
  const foundationGroup = new THREE.Group();
  foundationGroup.name = 'FoundationGroup';
  const beamH = 0.72;
  const beamW = 0.78;

  if (params.showButtresses) {
    // 4 Corner reinforced-concrete foundation pads (exact outer footprint = baseWidth x baseWidth)
    const corners = [
      { id: 'NE', sx:  1, sz: -1 },
      { id: 'NW', sx: -1, sz: -1 },
      { id: 'SW', sx: -1, sz:  1 },
      { id: 'SE', sx:  1, sz:  1 },
    ];

    for (const c of corners) {
      const padBase = new THREE.Mesh(
        new THREE.BoxGeometry(padSize, padHeight * 0.65, padSize),
        mats.concreteDark
      );
      padBase.name = `FoundationPad_${c.id}`;
      padBase.position.set(c.sx * padCenter, padHeight * 0.325, c.sz * padCenter);
      padBase.castShadow = true;
      padBase.receiveShadow = true;
      foundationGroup.add(padBase);

      // Stepped upper pedestal on each pad (visible in Foundation Plan)
      const pedSize = padSize * 0.62;
      const ped = new THREE.Mesh(
        new THREE.BoxGeometry(pedSize, padHeight * 0.45, pedSize),
        mats.concrete
      );
      ped.name = `FoundationPedestal_${c.id}`;
      ped.position.set(c.sx * padCenter, padHeight * 0.65 + padHeight * 0.225, c.sz * padCenter);
      ped.castShadow = true;
      ped.receiveShadow = true;
      foundationGroup.add(ped);

      // Anchor plate boss
      const boss = new THREE.Mesh(
        new THREE.BoxGeometry(1.1, 0.22, 1.1),
        mats.steelDark
      );
      boss.name = `PadAnchor_${c.id}`;
      boss.position.set(c.sx * padCenter, padHeight + 0.11, c.sz * padCenter);
      foundationGroup.add(boss);
    }

    // Perimeter grade beams tying the 4 corner pads around the square
    const spanLen = baseWidth - padSize;
    const perimSpecs = [
      { name: 'BaseBeam_North', x: 0, z: -padCenter, w: spanLen, d: beamW },
      { name: 'BaseBeam_South', x: 0, z:  padCenter, w: spanLen, d: beamW },
      { name: 'BaseBeam_East',  x:  padCenter, z: 0, w: beamW, d: spanLen },
      { name: 'BaseBeam_West',  x: -padCenter, z: 0, w: beamW, d: spanLen },
    ];
    for (const bs of perimSpecs) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(bs.w, beamH, bs.d), mats.concreteDark);
      m.name = bs.name;
      m.position.set(bs.x, beamH / 2, bs.z);
      m.castShadow = true;
      m.receiveShadow = true;
      foundationGroup.add(m);
    }

    // Central square tie-beam ring around the core
    const ringOuter = halfCore + 1.05;
    const ringSpan = ringOuter * 2;
    const ringSpecs = [
      { name: 'CoreRing_N', x: 0, z: -ringOuter, w: ringSpan + beamW, d: beamW },
      { name: 'CoreRing_S', x: 0, z:  ringOuter, w: ringSpan + beamW, d: beamW },
      { name: 'CoreRing_E', x:  ringOuter, z: 0, w: beamW, d: ringSpan },
      { name: 'CoreRing_W', x: -ringOuter, z: 0, w: beamW, d: ringSpan },
    ];
    for (const rs of ringSpecs) {
      const m = new THREE.Mesh(new THREE.BoxGeometry(rs.w, beamH * 1.1, rs.d), mats.concrete);
      m.name = rs.name;
      m.position.set(rs.x, beamH * 0.55, rs.z);
      m.castShadow = true;
      m.receiveShadow = true;
      foundationGroup.add(m);
    }

    // 4 Diagonal structural base beams from each corner pad to central square
    for (const c of corners) {
      const pStart = new THREE.Vector3(c.sx * padCenter, beamH * 0.5, c.sz * padCenter);
      const pEnd = new THREE.Vector3(c.sx * (ringOuter - 0.1), beamH * 0.5, c.sz * (ringOuter - 0.1));
      const diag = createStrutMesh(THREE, pStart, pEnd, beamW * 1.08, beamH * 1.05, mats.concrete, `DiagBaseBeam_${c.id}`);
      if (diag) foundationGroup.add(diag);
    }
  } else {
    // Core-only minimal foundation slab
    const slab = new THREE.Mesh(
      new THREE.BoxGeometry(coreWidth + 1.2, 0.85, coreWidth + 1.2),
      mats.concreteDark
    );
    slab.name = 'CoreOnlySlab';
    slab.position.set(0, 0.425, 0);
    slab.castShadow = true;
    slab.receiveShadow = true;
    foundationGroup.add(slab);
  }
  root.add(foundationGroup);

  // =========================================================================
  // 3. FOUR FLARED BUTTRESS LEGS (NE, NW, SE, SW) + CROWN HORNS
  // =========================================================================
  const buttressGroup = new THREE.Group();
  buttressGroup.name = 'ButtressGroup';

  const crownGroup = new THREE.Group();
  crownGroup.name = 'CrownGroup';

  const bracingGroup = new THREE.Group();
  bracingGroup.name = 'BracingGroup';

  const venturiFillGroup = new THREE.Group();
  venturiFillGroup.name = 'VenturiFillGroup';

  if (params.showButtresses) {
    const diagCorners = [
      { id: 'NE', sx:  1, sz: -1 },
      { id: 'NW', sx: -1, sz: -1 },
      { id: 'SW', sx: -1, sz:  1 },
      { id: 'SE', sx:  1, sz:  1 },
    ];

    for (const c of diagCorners) {
      const legGeo = buildButtressLegGeometry(THREE, params, c.sx, c.sz);
      const legMesh = new THREE.Mesh(legGeo, mats.concrete);
      legMesh.name = `ButtressLeg_${c.id}`;
      legMesh.castShadow = true;
      legMesh.receiveShadow = true;
      buttressGroup.add(legMesh);

      // Night-mode subtle architectural edge lighting strip along the outer spine
      if (!forExport) {
        const samples = sampleButtressCurve(params, 18);
        const stripRings = samples.map((sp) => {
          const rOut = sp.r + sp.radThick * 0.36;
          const cx = c.sx * rOut;
          const cz = c.sz * rOut;
          const hw = 0.16;
          return [
            new THREE.Vector3(cx - hw, sp.y, cz - hw),
            new THREE.Vector3(cx + hw, sp.y, cz - hw),
            new THREE.Vector3(cx + hw, sp.y, cz + hw),
            new THREE.Vector3(cx - hw, sp.y, cz + hw),
          ];
        });
        const stripGeo = buildClosedLoftGeometry(THREE, stripRings);
        const stripMesh = new THREE.Mesh(stripGeo, mats.glowTrim);
        stripMesh.name = `ButtressAccent_${c.id}`;
        buttressGroup.add(stripMesh);
      }
    }

    // Flared Crown connecting swept fascia ribs between adjacent buttress horn tips
    if (params.showCrown) {
      const topR = buttressCenterRadius(height, params);
      const midCrownY = height - 1.5;
      const midR = buttressCenterRadius(midCrownY, params);
      const faceConfigs = [
        { id: 'Front', a: [ 1,  1], b: [-1,  1], axis: 'z', s:  1 },
        { id: 'Back',  a: [-1, -1], b: [ 1, -1], axis: 'z', s: -1 },
        { id: 'Right', a: [ 1, -1], b: [ 1,  1], axis: 'x', s:  1 },
        { id: 'Left',  a: [-1,  1], b: [-1, -1], axis: 'x', s: -1 },
      ];

      for (const fc of faceConfigs) {
        // Gentle swooped crown cornice arching slightly down at the middle & sweeping out at horn tips
        const segs = 10;
        const arcPts = [];
        for (let i = 0; i <= segs; i++) {
          const u = i / segs; // 0..1 from corner a to corner b
          const t = u * 2 - 1; // -1..1
          const dip = (1 - t * t) * 1.45; // swoops upward toward corners
          const yArc = height - 0.35 - dip;
          const rEdge = midR + (topR - midR) * Math.pow(Math.abs(t), 1.45);
          const x = fc.axis === 'z'
            ? (fc.a[0] * (1 - u) + fc.b[0] * u) * rEdge
            : fc.s * rEdge;
          const z = fc.axis === 'z'
            ? fc.s * rEdge
            : (fc.a[1] * (1 - u) + fc.b[1] * u) * rEdge;
          arcPts.push({ x, y: yArc, z });
        }

        const rings = arcPts.map((pt) => {
          const hx = fc.axis === 'x' ? 0.36 : 0.22;
          const hz = fc.axis === 'z' ? 0.36 : 0.22;
          const hy = 0.34;
          return [
            new THREE.Vector3(pt.x - hx, pt.y - hy, pt.z - hz),
            new THREE.Vector3(pt.x + hx, pt.y - hy, pt.z + hz),
            new THREE.Vector3(pt.x + hx, pt.y + hy, pt.z + hz),
            new THREE.Vector3(pt.x - hx, pt.y + hy, pt.z - hz),
          ];
        });
        const cornice = new THREE.Mesh(buildClosedLoftGeometry(THREE, rings), mats.concrete);
        cornice.name = `CrownCornice_${fc.id}`;
        cornice.castShadow = true;
        cornice.receiveShadow = true;
        crownGroup.add(cornice);

        // Swept side parapet wings from core roof peak corners out to horn tips
        for (const end of [fc.a, fc.b]) {
          const pCore = new THREE.Vector3(end[0] * (halfCore + 0.1), roofEaveY + 0.2, end[1] * (halfCore + 0.1));
          const pTip = new THREE.Vector3(end[0] * (topR - 0.15), height - 0.25, end[1] * (topR - 0.15));
          const tie = createStrutMesh(THREE, pCore, pTip, 0.52, 0.52, mats.concrete, `CrownTie_${fc.id}_${end[0]}_${end[1]}`);
          if (tie) crownGroup.add(tie);
        }
      }
    }

    // =========================================================================
    // 4. X-BRACING BETWEEN BUTTRESSES & CORE (4 faces, 4 tiers from ~8 cm to roof)
    // =========================================================================
    const braceStartY = Math.max(padHeight + 1.8, 7.6 * (height / 36));
    const braceEndY = Math.min(roofEaveY - 0.5, height - 3.2);
    const braceT = 0.34;
    const braceD = 0.36;

    const faces = [
      { id: 'Front', axis: 'z', dir:  1 },
      { id: 'Back',  axis: 'z', dir: -1 },
      { id: 'Right', axis: 'x', dir:  1 },
      { id: 'Left',  axis: 'x', dir: -1 },
    ];

    for (const face of faces) {
      // Left & right slots on each face (between core side edge and curved buttress inner face)
      for (const sideSign of [-1, 1]) {
        const makePt = (lat, y, out) =>
          face.axis === 'z'
            ? new THREE.Vector3(lat, y, out * face.dir)
            : new THREE.Vector3(out * face.dir, y, lat);

        if (params.showBracing) {
          for (let lv = 0; lv < braceLevels; lv++) {
            const y0 = braceStartY + (lv / braceLevels) * (braceEndY - braceStartY);
            const y1 = braceStartY + ((lv + 1) / braceLevels) * (braceEndY - braceStartY);

            const r0 = buttressCenterRadius(y0, params);
            const r1 = buttressCenterRadius(y1, params);

            const coreEdge = halfCore - 0.15;
            // Outer anchor sits directly inside the diagonal curved buttress leg at (sideSign * r, y, r)
            const pCoreBot = makePt(sideSign * coreEdge, y0, coreEdge);
            const pCoreTop = makePt(sideSign * coreEdge, y1, coreEdge);
            const pButBot = makePt(sideSign * (r0 - 0.15), y0, r0 - 0.15);
            const pButTop = makePt(sideSign * (r1 - 0.15), y1, r1 - 0.15);

            // Diagonal X members
            const d1 = createStrutMesh(THREE, pCoreBot, pButTop, braceT, braceD, mats.steel, `XBrace_${face.id}_${sideSign}_L${lv}_A`);
            const d2 = createStrutMesh(THREE, pCoreTop, pButBot, braceT, braceD, mats.steel, `XBrace_${face.id}_${sideSign}_L${lv}_B`);
            if (d1) bracingGroup.add(d1);
            if (d2) bracingGroup.add(d2);

            // Horizontal tie strut at top of each tier
            const hTop = createStrutMesh(THREE, pCoreTop, pButTop, braceT * 1.05, braceD * 1.05, mats.steel, `HBrace_${face.id}_${sideSign}_L${lv}`);
            if (hTop) bracingGroup.add(hTop);

            // Structural dark-steel pin-joint gusset collar where brace meets core corner
            const gusset = new THREE.Mesh(
              new THREE.BoxGeometry(0.62, 0.62, 0.62),
              mats.steelDark
            );
            gusset.name = `BraceGusset_${face.id}_${sideSign}_L${lv}`;
            gusset.position.copy(pCoreTop);
            bracingGroup.add(gusset);

            if (lv === 0) {
              const hBot = createStrutMesh(THREE, pCoreBot, pButBot, braceT * 1.05, braceD * 1.05, mats.steel, `HBraceBot_${face.id}_${sideSign}`);
              if (hBot) bracingGroup.add(hBot);
            }
          }
        }

        // Closed Venturi Channel glass infill panels when venturiOpen === false
        if (!params.venturiOpen) {
          const panelSteps = 10;
          const pStartY = padHeight + 0.35;
          const pEndY = roofEaveY + 0.1;
          for (let s = 0; s < panelSteps; s++) {
            const y0 = pStartY + (s / panelSteps) * (pEndY - pStartY);
            const y1 = pStartY + ((s + 1) / panelSteps) * (pEndY - pStartY);
            const r0 = buttressCenterRadius(y0, params);
            const r1 = buttressCenterRadius(y1, params);

            const coreEdge = halfCore - 0.12;
            const q0 = makePt(sideSign * coreEdge, y0, coreEdge);
            const q1 = makePt(sideSign * (r0 - 0.12), y0, r0 - 0.12);
            const q2 = makePt(sideSign * (r1 - 0.12), y1, r1 - 0.12);
            const q3 = makePt(sideSign * coreEdge, y1, coreEdge);

            const nDir = face.axis === 'z'
              ? new THREE.Vector3(-sideSign * 0.4, 0, face.dir)
              : new THREE.Vector3(face.dir, 0, -sideSign * 0.4);

            const panelGeo = buildClosedPrismFromQuad(THREE, q0, q1, q2, q3, nDir, 0.44);
            const panelMesh = new THREE.Mesh(panelGeo, mats.channelGlass);
            panelMesh.name = `VenturiPanel_${face.id}_${sideSign}_${s}`;
            panelMesh.castShadow = true;
            panelMesh.receiveShadow = true;
            venturiFillGroup.add(panelMesh);
          }
        }
      }
    }
  }

  root.add(buttressGroup);
  root.add(crownGroup);
  root.add(bracingGroup);
  root.add(venturiFillGroup);

  // =========================================================================
  // 5. CORE FACE X-BRACING (upper part of core shaft, clearly seen in Side Elevation)
  // =========================================================================
  const coreBracingGroup = new THREE.Group();
  coreBracingGroup.name = 'CoreBracingGroup';

  if (params.showCoreBracing) {
    const cStartY = Math.max(5.5, height * 0.22);
    const cEndY = roofEaveY - 0.45;
    const tiers = Math.max(2, Math.min(4, Math.round(braceLevels * 0.75)));
    const faceOff = halfCore + 0.14;
    const wHalf = halfCore - 0.42;

    const sideFaces = [
      { id: 'Right', axis: 'x', dir:  1 },
      { id: 'Left',  axis: 'x', dir: -1 },
    ];
    for (const sf of sideFaces) {
      for (let t = 0; t < tiers; t++) {
        const y0 = cStartY + (t / tiers) * (cEndY - cStartY);
        const y1 = cStartY + ((t + 1) / tiers) * (cEndY - cStartY);
        const pt = (lat, y) =>
          sf.axis === 'x'
            ? new THREE.Vector3(sf.dir * faceOff, y, lat)
            : new THREE.Vector3(lat, y, sf.dir * faceOff);

        const a = createStrutMesh(THREE, pt(-wHalf, y0), pt(wHalf, y1), 0.28, 0.28, mats.steel, `CoreX_${sf.id}_${t}_A`);
        const b = createStrutMesh(THREE, pt( wHalf, y0), pt(-wHalf, y1), 0.28, 0.28, mats.steel, `CoreX_${sf.id}_${t}_B`);
        const bar = createStrutMesh(THREE, pt(-wHalf, y1), pt(wHalf, y1), 0.28, 0.28, mats.steel, `CoreH_${sf.id}_${t}`);
        if (a) coreBracingGroup.add(a);
        if (b) coreBracingGroup.add(b);
        if (bar) coreBracingGroup.add(bar);
      }
    }
  }
  root.add(coreBracingGroup);

  // =========================================================================
  // 6. SMALL PLANTERS & LOW-POLY TREES AROUND BASE (visual only, skipped on STL export)
  // =========================================================================
  if (!forExport && params.showPlanters && params.showButtresses) {
    const planterGroup = new THREE.Group();
    planterGroup.name = 'PlanterGroup';

    const planterPositions = [
      [-halfBase - 1.5,  halfBase - 2.0],
      [ halfBase + 1.5,  halfBase - 2.0],
      [-halfBase - 1.5, -halfBase + 2.0],
      [ halfBase + 1.5, -halfBase + 2.0],
      [-halfCore - 2.1,  halfBase + 0.9],
      [ halfCore + 2.1,  halfBase + 0.9],
    ];
    planterPositions.forEach(([px, pz], idx) => {
      const box = new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.75, 2.0), mats.planter);
      box.position.set(px, 0.375, pz);
      box.castShadow = true;
      box.receiveShadow = true;
      planterGroup.add(box);

      const shrub = new THREE.Mesh(new THREE.DodecahedronGeometry(0.95, 0), mats.foliage);
      shrub.position.set(px, 1.45, pz);
      shrub.scale.set(1, 0.92, 1);
      shrub.castShadow = true;
      planterGroup.add(shrub);
      if (idx < 2) {
        const puff = new THREE.Mesh(new THREE.DodecahedronGeometry(0.65, 0), mats.foliage);
        puff.position.set(px + 0.45, 2.05, pz - 0.1);
        puff.castShadow = true;
        planterGroup.add(puff);
      }
    });

    root.add(planterGroup);
  }

  return root;
}

/**
 * Returns the overall outer footprint half-extent along a wind direction (radians).
 * Uses the outer corners of the foundation pads (or core plinth when core only).
 */
export function footprintHalfSpanAlongWind(params = DEFAULT_TOWER_PARAMS, windAngleRad = 0) {
  const halfExtent = params.showButtresses
    ? (params.baseWidth ?? 24) / 2
    : (params.coreWidth ?? 9) / 2 + 0.6;
  // For a square of half-side `a`, the maximum projection along unit vector (cos θ, sin θ) is a*(|cos θ| + |sin θ|)
  return halfExtent * (Math.abs(Math.cos(windAngleRad)) + Math.abs(Math.sin(windAngleRad)));
}

/**
 * Estimates structural center of mass height (cm) from geometry params.
 */
export function estimateCenterOfMassHeight(params = DEFAULT_TOWER_PARAMS) {
  const h = params.height ?? 36;
  if (!params.showButtresses) {
    return h * 0.49; // uniform vertical core
  }
  // Buttresses & pads shift mass lower
  return h * 0.36;
}
