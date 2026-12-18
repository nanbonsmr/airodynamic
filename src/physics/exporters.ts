import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { buildTower } from '../../shared/buildTower.mjs';
import type { TowerParams } from './windPhysics';

/**
 * Generates a binary STL ArrayBuffer from a Three.js Group.
 * Converts from Three.js Y-up (cm) to standard 3D-printer Z-up (mm).
 *   X_stl = X_cm * scaleMmPerCm
 *   Y_stl = -Z_cm * scaleMmPerCm
 *   Z_stl = Y_cm * scaleMmPerCm
 */
export function generateBinaryStl(
  params: TowerParams,
  options: { fitPrinter?: boolean; targetHeightMm?: number } = {}
): { buffer: ArrayBuffer; heightMm: number; widthMm: number; triangleCount: number } {
  const fitPrinter = options.fitPrinter ?? true;
  const targetHeightMm = options.targetHeightMm ?? 215;

  const group = buildTower(THREE, { ...params, showPlanters: false }, { forExport: true });
  group.updateMatrixWorld(true);

  const bbox = new THREE.Box3().setFromObject(group);
  const sizeCm = new THREE.Vector3();
  bbox.getSize(sizeCm);
  const minY = bbox.min.y;

  const scale = fitPrinter ? targetHeightMm / Math.max(1e-3, sizeCm.y) : 10; // 10 mm per cm for full 36 cm scale

  const triangles: Array<[THREE.Vector3, THREE.Vector3, THREE.Vector3]> = [];
  const vA = new THREE.Vector3();
  const vB = new THREE.Vector3();
  const vC = new THREE.Vector3();

  const toPrinterMm = (v: THREE.Vector3) =>
    new THREE.Vector3(v.x * scale, -v.z * scale, (v.y - minY) * scale);

  group.traverse((obj: THREE.Object3D) => {
    if (!(obj instanceof THREE.Mesh)) return;
    const geo = obj.geometry as THREE.BufferGeometry;
    const pos = geo.attributes.position;
    if (!pos) return;
    const idx = geo.index;
    const mat = obj.matrixWorld;
    const triCount = idx ? idx.count / 3 : pos.count / 3;

    for (let i = 0; i < triCount; i++) {
      const i0 = idx ? idx.getX(i * 3) : i * 3;
      const i1 = idx ? idx.getX(i * 3 + 1) : i * 3 + 1;
      const i2 = idx ? idx.getX(i * 3 + 2) : i * 3 + 2;

      vA.fromBufferAttribute(pos, i0).applyMatrix4(mat);
      vB.fromBufferAttribute(pos, i1).applyMatrix4(mat);
      vC.fromBufferAttribute(pos, i2).applyMatrix4(mat);

      triangles.push([toPrinterMm(vA), toPrinterMm(vB), toPrinterMm(vC)]);
    }
  });

  // Binary STL layout: 80-byte header + 4-byte uint32 count + 50 bytes per tri
  const buffer = new ArrayBuffer(84 + triangles.length * 50);
  const view = new DataView(buffer);
  const header = `Aerodynamic Buttressed Tower (${(sizeCm.y * scale).toFixed(1)}mm Z-up)`;
  for (let i = 0; i < Math.min(80, header.length); i++) {
    view.setUint8(i, header.charCodeAt(i));
  }
  view.setUint32(80, triangles.length, true);

  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const normal = new THREE.Vector3();

  let offset = 84;
  for (const [a, b, c] of triangles) {
    e1.subVectors(b, a);
    e2.subVectors(c, a);
    normal.crossVectors(e1, e2).normalize();

    view.setFloat32(offset, normal.x, true); offset += 4;
    view.setFloat32(offset, normal.y, true); offset += 4;
    view.setFloat32(offset, normal.z, true); offset += 4;

    view.setFloat32(offset, a.x, true); offset += 4;
    view.setFloat32(offset, a.y, true); offset += 4;
    view.setFloat32(offset, a.z, true); offset += 4;

    view.setFloat32(offset, b.x, true); offset += 4;
    view.setFloat32(offset, b.y, true); offset += 4;
    view.setFloat32(offset, b.z, true); offset += 4;

    view.setFloat32(offset, c.x, true); offset += 4;
    view.setFloat32(offset, c.y, true); offset += 4;
    view.setFloat32(offset, c.z, true); offset += 4;

    view.setUint16(offset, 0, true); offset += 2;
  }

  return {
    buffer,
    heightMm: sizeCm.y * scale,
    widthMm: Math.max(sizeCm.x, sizeCm.z) * scale,
    triangleCount: triangles.length,
  };
}

/**
 * Generates a GLB binary Blob for Blender using Three.js GLTFExporter.
 */
export function generateGlbBlob(params: TowerParams): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const group = buildTower(THREE, { ...params, showPlanters: false }, { forExport: true });
    // Scale to meters for Blender friendliness (1 cm = 0.01 m) or keep clean cm scale
    group.scale.setScalar(0.01);
    group.updateMatrixWorld(true);

    const exporter = new GLTFExporter();
    exporter.parse(
      group,
      (result) => {
        if (result instanceof ArrayBuffer) {
          resolve(new Blob([result], { type: 'model/gltf-binary' }));
        } else {
          resolve(new Blob([JSON.stringify(result)], { type: 'application/json' }));
        }
      },
      (err) => reject(err),
      { binary: true }
    );
  });
}

export function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function triggerTextDownload(content: string, filename: string, mime = 'text/plain;charset=utf-8') {
  const blob = new Blob([content], { type: mime });
  triggerBlobDownload(blob, filename);
}
