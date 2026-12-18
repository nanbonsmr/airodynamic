#!/usr/bin/env node
/**
 * Validates every mesh produced by shared/buildTower.mjs (closed manifold + positive signed volume)
 * and exports all 4 printable STL files (fit to 215 mm tall, Z-up, mm) plus export/buttressed_tower.glb.
 *
 * Usage: node scripts/export-models.mjs
 */
import fs from 'node:fs';
import path from 'node:path';
import * as THREE from 'three';
import {
  DEFAULT_TOWER_PARAMS,
  PRESET_CONFIGS,
  buildTower,
  checkMeshManifold,
} from '../shared/buildTower.mjs';

const TARGET_HEIGHT_MM = 215;
const MAX_PRINTER_HEIGHT_MM = 220;

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, 'export');
const PUBLIC_OUT_DIR = path.join(ROOT, 'public', 'export');
fs.mkdirSync(OUT_DIR, { recursive: true });
fs.mkdirSync(PUBLIC_OUT_DIR, { recursive: true });

function groupToBinaryStl(group, targetHeightMm) {
  group.updateMatrixWorld(true);
  const bbox = new THREE.Box3().setFromObject(group);
  const sizeCm = new THREE.Vector3();
  bbox.getSize(sizeCm);
  const minY = bbox.min.y;

  const scale = targetHeightMm / Math.max(1e-4, sizeCm.y);
  const heightMm = sizeCm.y * scale;
  const widthMm = Math.max(sizeCm.x, sizeCm.z) * scale;

  if (heightMm > MAX_PRINTER_HEIGHT_MM + 0.01) {
    throw new Error(`Printable height ${heightMm.toFixed(2)} mm exceeds ${MAX_PRINTER_HEIGHT_MM} mm printer limit!`);
  }

  const tris = [];
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();

  // Convert Three.js Y-up (cm) -> 3D Printer Z-up (mm)
  const mapPt = (v) => new THREE.Vector3(v.x * scale, -v.z * scale, (v.y - minY) * scale);

  let meshCount = 0;
  group.traverse((obj) => {
    if (!obj.isMesh) return;
    meshCount++;
    const check = checkMeshManifold(obj.geometry);
    if (!check.isClosed) {
      throw new Error(`Mesh "${obj.name}" is NOT closed (${check.openEdges} open edges).`);
    }
    if (!check.isOutward) {
      throw new Error(`Mesh "${obj.name}" has inside-out winding (signedVolume=${check.signedVolume.toFixed(5)}).`);
    }

    const pos = obj.geometry.attributes.position;
    const idx = obj.geometry.index;
    const triCount = idx ? idx.count / 3 : pos.count / 3;
    for (let i = 0; i < triCount; i++) {
      const i0 = idx ? idx.getX(i * 3) : i * 3;
      const i1 = idx ? idx.getX(i * 3 + 1) : i * 3 + 1;
      const i2 = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;
      vA.fromBufferAttribute(pos, i0).applyMatrix4(obj.matrixWorld);
      vB.fromBufferAttribute(pos, i1).applyMatrix4(obj.matrixWorld);
      vC.fromBufferAttribute(pos, i2).applyMatrix4(obj.matrixWorld);
      tris.push([mapPt(vA), mapPt(vB), mapPt(vC)]);
    }
  });

  const buf = Buffer.alloc(84 + tris.length * 50);
  const header = `Aerodynamic Buttressed Tower - ${heightMm.toFixed(1)}mm Z-up`;
  buf.write(header, 0, Math.min(80, header.length), 'ascii');
  buf.writeUInt32LE(tris.length, 80);

  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const n = new THREE.Vector3();
  let off = 84;
  for (const [a, b, c] of tris) {
    e1.subVectors(b, a);
    e2.subVectors(c, a);
    n.crossVectors(e1, e2).normalize();
    buf.writeFloatLE(n.x, off); off += 4;
    buf.writeFloatLE(n.y, off); off += 4;
    buf.writeFloatLE(n.z, off); off += 4;
    buf.writeFloatLE(a.x, off); off += 4;
    buf.writeFloatLE(a.y, off); off += 4;
    buf.writeFloatLE(a.z, off); off += 4;
    buf.writeFloatLE(b.x, off); off += 4;
    buf.writeFloatLE(b.y, off); off += 4;
    buf.writeFloatLE(b.z, off); off += 4;
    buf.writeFloatLE(c.x, off); off += 4;
    buf.writeFloatLE(c.y, off); off += 4;
    buf.writeFloatLE(c.z, off); off += 4;
    buf.writeUInt16LE(0, off); off += 2;
  }

  return { buf, meshCount, triCount: tris.length, heightMm, widthMm };
}

/**
 * Pure-Node binary glTF 2.0 (GLB) writer (no DOM FileReader needed).
 * Exports all meshes with PBR baseColorFactor, metallicFactor, and roughnessFactor.
 */
function groupToGlbBuffer(group, scaleToMeters = 0.01) {
  group.updateMatrixWorld(true);
  const binChunks = [];
  const bufferViews = [];
  const accessors = [];
  const materials = [];
  const matIndexMap = new Map();
  const meshes = [];
  const nodes = [];

  let byteOffset = 0;

  const pad4 = (buf) => {
    const rem = buf.length % 4;
    if (rem === 0) return buf;
    return Buffer.concat([buf, Buffer.alloc(4 - rem)]);
  };

  const pushBufferView = (rawBuf, target) => {
    const padded = pad4(rawBuf);
    const bvIdx = bufferViews.length;
    bufferViews.push({
      buffer: 0,
      byteOffset,
      byteLength: rawBuf.length,
      ...(target ? { target } : {}),
    });
    binChunks.push(padded);
    byteOffset += padded.length;
    return bvIdx;
  };

  const getMaterialIndex = (mat) => {
    if (matIndexMap.has(mat.uuid)) return matIndexMap.get(mat.uuid);
    const col = mat.color || new THREE.Color(0xcccccc);
    const gltfMat = {
      name: mat.name || `Mat_${materials.length}`,
      pbrMetallicRoughness: {
        baseColorFactor: [col.r, col.g, col.b, mat.transparent ? (mat.opacity ?? 1) : 1],
        metallicFactor: mat.metalness ?? 0.1,
        roughnessFactor: mat.roughness ?? 0.6,
      },
      ...(mat.transparent && (mat.opacity ?? 1) < 0.99 ? { alphaMode: 'BLEND' } : {}),
    };
    const idx = materials.length;
    materials.push(gltfMat);
    matIndexMap.set(mat.uuid, idx);
    return idx;
  };

  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const normalMat = new THREE.Matrix3();

  group.traverse((obj) => {
    if (!obj.isMesh) return;
    const geo = obj.geometry;
    const posAttr = geo.attributes.position;
    const normAttr = geo.attributes.normal;
    const idxAttr = geo.index;

    const vCount = posAttr.count;
    const posArr = new Float32Array(vCount * 3);
    const normArr = new Float32Array(vCount * 3);

    normalMat.getNormalMatrix(obj.matrixWorld);

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;

    for (let i = 0; i < vCount; i++) {
      v.fromBufferAttribute(posAttr, i).applyMatrix4(obj.matrixWorld).multiplyScalar(scaleToMeters);
      posArr[i * 3] = v.x;
      posArr[i * 3 + 1] = v.y;
      posArr[i * 3 + 2] = v.z;
      if (v.x < minX) minX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.z < minZ) minZ = v.z;
      if (v.x > maxX) maxX = v.x;
      if (v.y > maxY) maxY = v.y;
      if (v.z > maxZ) maxZ = v.z;

      if (normAttr) {
        n.fromBufferAttribute(normAttr, i).applyMatrix3(normalMat).normalize();
      } else {
        n.set(0, 1, 0);
      }
      normArr[i * 3] = n.x;
      normArr[i * 3 + 1] = n.y;
      normArr[i * 3 + 2] = n.z;
    }

    const posBv = pushBufferView(Buffer.from(posArr.buffer), 34962);
    const posAcc = accessors.length;
    accessors.push({
      bufferView: posBv,
      componentType: 5126,
      count: vCount,
      type: 'VEC3',
      min: [minX, minY, minZ],
      max: [maxX, maxY, maxZ],
    });

    const normBv = pushBufferView(Buffer.from(normArr.buffer), 34962);
    const normAcc = accessors.length;
    accessors.push({
      bufferView: normBv,
      componentType: 5126,
      count: vCount,
      type: 'VEC3',
    });

    let indicesAcc;
    if (idxAttr) {
      const idxArr = new Uint32Array(idxAttr.count);
      for (let i = 0; i < idxAttr.count; i++) idxArr[i] = idxAttr.getX(i);
      const idxBv = pushBufferView(Buffer.from(idxArr.buffer), 34963);
      indicesAcc = accessors.length;
      accessors.push({
        bufferView: idxBv,
        componentType: 5125,
        count: idxArr.length,
        type: 'SCALAR',
      });
    }

    const matIdx = getMaterialIndex(obj.material);
    const meshIdx = meshes.length;
    meshes.push({
      name: obj.name || `Mesh_${meshIdx}`,
      primitives: [
        {
          attributes: { POSITION: posAcc, NORMAL: normAcc },
          ...(indicesAcc !== undefined ? { indices: indicesAcc } : {}),
          material: matIdx,
        },
      ],
    });
    nodes.push({ name: obj.name || `Node_${meshIdx}`, mesh: meshIdx });
  });

  const gltf = {
    asset: { version: '2.0', generator: 'Aerodynamic Buttressed Tower exporter' },
    scene: 0,
    scenes: [{ name: 'AerodynamicButtressedTower', nodes: nodes.map((_, i) => i) }],
    nodes,
    meshes,
    materials,
    accessors,
    bufferViews,
    buffers: [{ byteLength: byteOffset }],
  };

  let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = (4 - (jsonBuf.length % 4)) % 4;
  if (jsonPad > 0) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);

  const binBuf = Buffer.concat(binChunks);
  const totalLen = 12 + 8 + jsonBuf.length + 8 + binBuf.length;

  const glb = Buffer.alloc(totalLen);
  glb.writeUInt32LE(0x46546c67, 0); // "glTF"
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(totalLen, 8);
  glb.writeUInt32LE(jsonBuf.length, 12);
  glb.writeUInt32LE(0x4e4f534a, 16); // "JSON"
  jsonBuf.copy(glb, 20);
  const binHeaderOff = 20 + jsonBuf.length;
  glb.writeUInt32LE(binBuf.length, binHeaderOff);
  glb.writeUInt32LE(0x004e4942, binHeaderOff + 4); // "BIN\0"
  binBuf.copy(glb, binHeaderOff + 8);
  return glb;
}

const STL_JOBS = [
  { preset: PRESET_CONFIGS.full, filename: 'buttressed_tower_full_print_215mm.stl' },
  { preset: PRESET_CONFIGS.noBracing, filename: 'buttressed_tower_no_bracing_print_215mm.stl' },
  { preset: PRESET_CONFIGS.coreOnly, filename: 'buttressed_tower_core_only_print_215mm.stl' },
  { preset: PRESET_CONFIGS.channelsClosed, filename: 'buttressed_tower_channels_closed_print_215mm.stl' },
];

console.log('Exporting & validating Aerodynamic Buttressed Tower models...');

for (const job of STL_JOBS) {
  const tower = buildTower(
    THREE,
    {
      ...DEFAULT_TOWER_PARAMS,
      showButtresses: job.preset.showButtresses,
      showBracing: job.preset.showBracing,
      showCoreBracing: job.preset.showCoreBracing,
      venturiOpen: job.preset.venturiOpen,
      showCrown: job.preset.showCrown,
      showPlanters: false,
    },
    { forExport: true }
  );

  const res = groupToBinaryStl(tower, TARGET_HEIGHT_MM);
  fs.writeFileSync(path.join(OUT_DIR, job.filename), res.buf);
  fs.writeFileSync(path.join(PUBLIC_OUT_DIR, job.filename), res.buf);
  console.log(
    `  ✓ ${job.filename}  (${res.meshCount} meshes closed & outward, ${res.triCount} tris, ${res.heightMm.toFixed(1)}×${res.widthMm.toFixed(1)} mm, ${(res.buf.length / 1024).toFixed(0)} KB)`
  );
}

// Export Blender GLB (Full design, in meters)
const fullTower = buildTower(THREE, { ...DEFAULT_TOWER_PARAMS, showPlanters: false }, { forExport: true });
const glbBuf = groupToGlbBuffer(fullTower, 0.01);
fs.writeFileSync(path.join(OUT_DIR, 'buttressed_tower.glb'), glbBuf);
fs.writeFileSync(path.join(PUBLIC_OUT_DIR, 'buttressed_tower.glb'), glbBuf);
console.log(`  ✓ buttressed_tower.glb  (${(glbBuf.length / 1024).toFixed(0)} KB)`);

console.log('All exports passed watertight, outward-normal, and <=220mm height checks.');
