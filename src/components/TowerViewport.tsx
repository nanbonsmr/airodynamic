import React, { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { buildTower } from '../../shared/buildTower.mjs';
import {
  createArchitecturalMaterials,
  syncArchitecturalMaterialsTheme,
} from '../scene/architecturalMaterials';
import type { RackingAnalysis, TowerParams, VenturiAnalysis, WindAnalysis } from '../physics/windPhysics';
import type { CameraViewMode } from './BlueprintOverlay';

export interface TowerViewportProps {
  params: TowerParams;
  viewMode: CameraViewMode;
  nightMode: boolean;
  windSpeed: number;
  windDirection: number;
  analysis: WindAnalysis;
  venturi: VenturiAnalysis;
  racking: RackingAnalysis;
  showVectors: boolean;
  showParticles: boolean;
  resetTrigger: number;
  onOrthoSpanChange?: (halfSpanCm: number) => void;
}

// Reusable scratch objects to prevent per-frame allocations
const _v1 = new THREE.Vector3();
const _axis = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _color = new THREE.Color();

function detectSoftwareGl(): boolean {
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (!gl) return true;
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
  } catch {
    return true;
  }
}

/**
 * Creates a realistic atmospheric sky gradient dome with warm horizon glow.
 */
function createSkyDome(): {
  mesh: THREE.Mesh;
  uniforms: {
    topColor: { value: THREE.Color };
    midColor: { value: THREE.Color };
    bottomColor: { value: THREE.Color };
  };
} {
  const uniforms = {
    topColor: { value: new THREE.Color('#2c63a6') },
    midColor: { value: new THREE.Color('#7caad6') },
    bottomColor: { value: new THREE.Color('#e8edf2') },
  };
  const mat = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      varying vec3 vWorldPos;
      void main() {
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 topColor;
      uniform vec3 midColor;
      uniform vec3 bottomColor;
      varying vec3 vWorldPos;
      void main() {
        float h = clamp(normalize(vWorldPos).y, 0.0, 1.0);
        vec3 col = mix(bottomColor, midColor, smoothstep(0.0, 0.24, h));
        col = mix(col, topColor, smoothstep(0.18, 0.78, h));
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(340, 28, 18), mat);
  mesh.name = 'SkyDome';
  return { mesh, uniforms };
}

/**
 * Builds a realistic multi-tier architectural plaza tree anchored at y = 0.
 */
function createPlazaTree(
  trunkMat: THREE.Material,
  foliageMatA: THREE.Material,
  foliageMatB: THREE.Material,
  scale: number
): THREE.Group {
  const g = new THREE.Group();
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.44, 3.8, 8), trunkMat);
  trunk.position.y = 1.9;
  trunk.castShadow = true;
  g.add(trunk);

  const b1 = new THREE.Mesh(new THREE.IcosahedronGeometry(2.2, 1), foliageMatA);
  b1.position.set(0, 4.9, 0);
  b1.scale.set(1.12, 0.85, 1.08);
  b1.castShadow = true;
  b1.receiveShadow = true;
  g.add(b1);

  const b2 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.65, 1), foliageMatB);
  b2.position.set(0.95, 5.7, 0.4);
  b2.scale.set(1.05, 0.9, 1.0);
  b2.castShadow = true;
  g.add(b2);

  const b3 = new THREE.Mesh(new THREE.IcosahedronGeometry(1.4, 1), foliageMatA);
  b3.position.set(-0.85, 5.4, -0.5);
  b3.castShadow = true;
  g.add(b3);

  g.scale.setScalar(scale);
  return g;
}

/**
 * Generates a soft warm radial texture for night-time light pools on the plaza & lobby steps.
 */
function createWarmGlowPoolTexture(): THREE.CanvasTexture {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255, 224, 160, 0.72)');
  g.addColorStop(0.45, 'rgba(255, 196, 112, 0.28)');
  g.addColorStop(1, 'rgba(255, 180, 96, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Builds a textured distant urban skyline ring with stepped roof mechanical caps
 * and twinkling warm office window grids at night.
 */
function createCitySkyline(
  dayTex: THREE.CanvasTexture,
  emissiveTex: THREE.CanvasTexture
): {
  group: THREE.Group;
  material: THREE.MeshStandardMaterial;
  roofMat: THREE.MeshStandardMaterial;
  beaconMat: THREE.MeshStandardMaterial;
} {
  const group = new THREE.Group();
  group.name = 'CitySkyline';
  const material = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: dayTex,
    emissive: 0xffffff,
    emissiveMap: emissiveTex,
    emissiveIntensity: 0,
    roughness: 0.55,
    metalness: 0.28,
  });
  const roofMat = new THREE.MeshStandardMaterial({
    color: 0x6b7c90,
    roughness: 0.85,
    metalness: 0.15,
  });
  const beaconMat = new THREE.MeshStandardMaterial({
    color: 0xfff0d0,
    emissive: 0xffd28a,
    emissiveIntensity: 0,
    roughness: 0.3,
  });

  const count = 30;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + 0.08;
    const dist = 132 + ((i * 23) % 52);
    const w = 11 + ((i * 7) % 13);
    const d = 10 + ((i * 11) % 11);
    const h = 16 + ((i * 29) % 36);
    const bx = Math.cos(angle) * dist;
    const bz = Math.sin(angle) * dist;
    const rot = -angle + Math.PI / 2;

    const bldg = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    bldg.position.set(bx, h / 2 - 0.15, bz);
    bldg.rotation.y = rot;
    group.add(bldg);

    // Stepped upper crown / mechanical penthouse for authentic skyline silhouette
    if (i % 2 === 0) {
      const capH = 2.6 + (i % 4) * 1.1;
      const cap = new THREE.Mesh(new THREE.BoxGeometry(w * 0.64, capH, d * 0.64), roofMat);
      cap.position.set(bx, h + capH / 2 - 0.15, bz);
      cap.rotation.y = rot;
      group.add(cap);
    }

    if (i % 3 === 0) {
      const strip = new THREE.Mesh(new THREE.BoxGeometry(w * 0.92, 0.55, d * 0.92), beaconMat);
      strip.position.set(bx, h - 1.4, bz);
      strip.rotation.y = rot;
      group.add(strip);
    }
  }
  return { group, material, roofMat, beaconMat };
}

/**
 * Builds an architectural plaza lamp post anchored at y = 0.
 */
function createLampPost(
  poleMat: THREE.Material,
  bulbMat: THREE.MeshStandardMaterial
): THREE.Group {
  const g = new THREE.Group();
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.6, 0.9, 8), poleMat);
  base.position.y = 0.45;
  base.castShadow = true;
  g.add(base);

  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.2, 8.2, 8), poleMat);
  pole.position.y = 4.9;
  pole.castShadow = true;
  g.add(pole);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.68, 0.52, 0.28, 8), poleMat);
  cap.position.y = 9.4;
  g.add(cap);

  const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.44, 12, 8), bulbMat);
  bulb.position.y = 9.0;
  g.add(bulb);
  return g;
}

/**
 * Creates a clean 3D force vector arrow (cylinder shaft + cone head).
 */
function createForceArrow(colorHex: number, name: string): {
  group: THREE.Group;
  setVector: (origin: THREE.Vector3, dir: THREE.Vector3, length: number) => void;
} {
  const group = new THREE.Group();
  group.name = name;
  const mat = new THREE.MeshStandardMaterial({
    color: colorHex,
    emissive: colorHex,
    emissiveIntensity: 0.3,
    roughness: 0.35,
    metalness: 0.1,
  });

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.32, 1, 10), mat);
  shaft.position.y = 0.5;
  const head = new THREE.Mesh(new THREE.ConeGeometry(0.85, 2.2, 12), mat);
  head.position.y = 1.0;

  group.add(shaft, head);

  const up = new THREE.Vector3(0, 1, 0);
  const setVector = (origin: THREE.Vector3, dir: THREE.Vector3, length: number) => {
    const safeLen = Math.max(2.5, length);
    const headLen = 2.2;
    const shaftLen = Math.max(0.5, safeLen - headLen);
    shaft.scale.set(1, shaftLen, 1);
    shaft.position.y = shaftLen / 2;
    head.position.y = shaftLen + headLen / 2;
    group.position.copy(origin);
    _v1.copy(dir).normalize();
    _quat.setFromUnitVectors(up, _v1);
    group.quaternion.copy(_quat);
  };

  return { group, setVector };
}

export const TowerViewport: React.FC<TowerViewportProps> = (props) => {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const propsRef = useRef(props);
  propsRef.current = props;

  // Refs for imperatively updating Three.js scene when React props change
  const sceneApiRef = useRef<{
    rebuildTower: () => void;
    applyTheme: () => void;
    applyCameraMode: () => void;
    updateVectors: () => void;
  } | null>(null);

  // Initialize Three.js renderer + scene ONCE
  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const isSoftwareGl = detectSoftwareGl();
    const renderer = new THREE.WebGLRenderer({
      antialias: !isSoftwareGl,
      powerPreference: 'high-performance',
    });
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.setPixelRatio(isSoftwareGl ? 1 : Math.min(window.devicePixelRatio, 2));
    renderer.shadowMap.enabled = !isSoftwareGl;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setSize(mount.clientWidth || 800, mount.clientHeight || 600);
    mount.appendChild(renderer.domElement);

    const archMats = createArchitecturalMaterials(renderer, propsRef.current.nightMode);

    const onContextLost = (e: Event) => e.preventDefault();
    renderer.domElement.addEventListener('webglcontextlost', onContextLost);

    const scene = new THREE.Scene();
    scene.fog = new THREE.Fog('#dfe9f3', 85, 250);

    // Studio environment map on ALL devices for authentic PBR reflections on glass & steel
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();

    const width = mount.clientWidth || 800;
    const height = mount.clientHeight || 600;
    const aspect = width / height;

    // Perspective camera (Orbit mode) — framed to show full 24x24 base, lamp posts & lever arm L
    const perspCam = new THREE.PerspectiveCamera(38, aspect, 0.5, 500);
    perspCam.position.set(48, 30, 68);

    // Orthographic camera (Drawing views: Front, Side, Top, Foundation)
    const orthoHalf = 29;
    const orthoCam = new THREE.OrthographicCamera(
      -orthoHalf * aspect,
      orthoHalf * aspect,
      orthoHalf,
      -orthoHalf,
      -200,
      400
    );
    orthoCam.position.set(0, 18, 90);

    let activeCamera: THREE.Camera = perspCam;

    const controls = new OrbitControls(perspCam, renderer.domElement);
    controls.target.set(0, 17, 0);
    controls.enableDamping = !isSoftwareGl;
    controls.dampingFactor = 0.06;
    controls.minDistance = 18;
    controls.maxDistance = 145;
    controls.maxPolarAngle = Math.PI * 0.495;
    controls.update();

    // Post-processing bloom (GPU night glow)
    let composer: EffectComposer | null = null;
    let bloomPass: UnrealBloomPass | null = null;
    if (!isSoftwareGl) {
      composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(scene, activeCamera));
      bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.38, 0.55, 0.72);
      bloomPass.enabled = propsRef.current.nightMode;
      composer.addPass(bloomPass);
    }

    // Sky dome
    const sky = createSkyDome();
    scene.add(sky.mesh);

    // Lighting rig (warm architectural sun key + crisp cool sky hemisphere + subtle rim)
    const hemiLight = new THREE.HemisphereLight(0xaad0f5, 0x6f7368, 0.72);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffe9c7, 2.65);
    keyLight.position.set(52, 62, 46);
    keyLight.castShadow = !isSoftwareGl;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.left = -46;
    keyLight.shadow.camera.right = 46;
    keyLight.shadow.camera.top = 52;
    keyLight.shadow.camera.bottom = -22;
    keyLight.shadow.camera.near = 10;
    keyLight.shadow.camera.far = 190;
    keyLight.shadow.bias = -0.0004;
    keyLight.shadow.normalBias = 0.04;
    scene.add(keyLight);

    const rimLight = new THREE.DirectionalLight(0x9bc4f7, 0.75);
    rimLight.position.set(-46, 30, -48);
    scene.add(rimLight);

    // Warm night lamp pools (capped at 4 PointLights)
    const lampLights: THREE.PointLight[] = [];

    // Ground: outer textured urban park lawn extending cleanly into atmospheric fog
    const lawnMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: propsRef.current.nightMode ? archMats.parkTexNight : archMats.parkTexDay,
      roughness: 0.96,
      metalness: 0.0,
    });
    const lawn = new THREE.Mesh(new THREE.CircleGeometry(300, 64), lawnMat);
    lawn.rotation.x = -Math.PI / 2;
    lawn.position.y = -0.14;
    lawn.receiveShadow = true;
    scene.add(lawn);

    // Subtle outer boulevard ring framing the granite plaza
    const ringWalkMat = new THREE.MeshStandardMaterial({
      color: propsRef.current.nightMode ? 0x262e38 : 0xbfc6ce,
      roughness: 0.9,
      metalness: 0.04,
    });
    const ringWalk = new THREE.Mesh(new THREE.RingGeometry(40.2, 46.5, 64), ringWalkMat);
    ringWalk.rotation.x = -Math.PI / 2;
    ringWalk.position.y = -0.10;
    ringWalk.receiveShadow = true;
    scene.add(ringWalk);

    // Honed granite architectural plaza disc with procedural stone + bump map
    const plazaMat = new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: propsRef.current.nightMode ? archMats.plazaTexNight : archMats.plazaTexDay,
      bumpMap: archMats.plazaBump,
      bumpScale: 0.08,
      roughness: 0.78,
      metalness: 0.06,
    });
    const plaza = new THREE.Mesh(new THREE.CylinderGeometry(39, 40.5, 0.24, 56), plazaMat);
    plaza.position.y = -0.12;
    plaza.receiveShadow = true;
    plaza.name = 'PlazaSurface';
    scene.add(plaza);

    // Subtle crisp plaza granite border curb
    const curbMat = new THREE.MeshStandardMaterial({
      color: 0x8f99a5,
      roughness: 0.80,
      metalness: 0.08,
    });
    const curb = new THREE.Mesh(new THREE.TorusGeometry(39.1, 0.34, 10, 64), curbMat);
    curb.rotation.x = Math.PI / 2;
    curb.position.y = 0.02;
    scene.add(curb);

    // Textured distant urban skyline silhouette ring emerging from horizon fog
    const skyline = createCitySkyline(archMats.skylineDay, archMats.skylineEmissive);
    scene.add(skyline.group);

    // Landscaping group (hidden in Foundation plan so grade beams stay crystal clear!)
    const landscapeGroup = new THREE.Group();
    landscapeGroup.name = 'LandscapeGroup';
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x5c4331, roughness: 0.96 });
    const folMatA = new THREE.MeshStandardMaterial({ color: 0x3b6640, roughness: 0.90 });
    const folMatB = new THREE.MeshStandardMaterial({ color: 0x4c7e4e, roughness: 0.88 });
    const poleMat = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.34, metalness: 0.82 });
    const bulbMat = new THREE.MeshStandardMaterial({
      color: 0xfff3c4,
      emissive: 0xffc66e,
      emissiveIntensity: propsRef.current.nightMode ? 3.2 : 0.05,
      roughness: 0.18,
    });

    // Soft radial warm glow pools on the ground for bollards, streetlamps & lobby spill
    const glowPoolTex = createWarmGlowPoolTexture();
    const glowPoolMat = new THREE.MeshBasicMaterial({
      map: glowPoolTex,
      transparent: true,
      opacity: propsRef.current.nightMode ? 0.82 : 0,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    const lobbyPool = new THREE.Mesh(new THREE.PlaneGeometry(16, 12), glowPoolMat);
    lobbyPool.rotation.x = -Math.PI / 2;
    lobbyPool.position.set(0, 0.11, 9.6);
    landscapeGroup.add(lobbyPool);

    // Twin shallow architectural reflecting pools flanking the front approach walkway
    const poolFrameMat = new THREE.MeshStandardMaterial({ color: 0x768494, roughness: 0.62, metalness: 0.12 });
    const waterMat = new THREE.MeshPhysicalMaterial({
      color: propsRef.current.nightMode ? 0x1a3856 : 0x2c5c80,
      emissive: propsRef.current.nightMode ? 0x0f253c : 0x000000,
      emissiveIntensity: propsRef.current.nightMode ? 0.55 : 0,
      roughness: 0.05,
      metalness: 0.48,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.65,
    });
    for (const sx of [-1, 1]) {
      const basin = new THREE.Mesh(new THREE.BoxGeometry(10.8, 0.36, 6.4), poolFrameMat);
      basin.position.set(sx * 12.2, 0.18, 22.8);
      basin.receiveShadow = true;
      landscapeGroup.add(basin);

      const water = new THREE.Mesh(new THREE.BoxGeometry(9.6, 0.12, 5.2), waterMat);
      water.position.set(sx * 12.2, 0.34, 22.8);
      landscapeGroup.add(water);
    }

    // Sleek walkway approach paving strip extending cleanly underneath the entrance plinth steps
    const walkMat = new THREE.MeshStandardMaterial({ color: 0x9aa4af, roughness: 0.72, metalness: 0.08 });
    const walk = new THREE.Mesh(new THREE.BoxGeometry(9.4, 0.1, 28), walkMat);
    walk.position.set(0, 0.03, 20.5);
    walk.receiveShadow = true;
    landscapeGroup.add(walk);

    // Walkway bollard lights with crisp amber lenses & soft ground glow pools
    for (const sx of [-1, 1]) {
      for (const bz of [16.5, 23.5, 30.5]) {
        const bollard = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 1.5, 10), poleMat);
        bollard.position.set(sx * 5.3, 0.75, bz);
        bollard.castShadow = true;
        landscapeGroup.add(bollard);
        const capGlow = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.46, 10), bulbMat);
        capGlow.position.set(sx * 5.3, 1.72, bz);
        landscapeGroup.add(capGlow);
        const capTop = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.12, 10), poleMat);
        capTop.position.set(sx * 5.3, 2.0, bz);
        landscapeGroup.add(capTop);

        const bPool = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 5.8), glowPoolMat);
        bPool.rotation.x = -Math.PI / 2;
        bPool.position.set(sx * 5.3, 0.08, bz);
        landscapeGroup.add(bPool);
      }
    }

    const treeCoords: Array<[number, number, number]> = [
      [-28, 22, 1.05],
      [-34, -6, 1.18],
      [-25, -28, 0.96],
      [29, -24, 1.12],
      [34, 6, 1.02],
      [27, 26, 1.14],
      [-48, 36, 1.38],
      [50, -34, 1.44],
      [-44, -44, 1.28],
      [46, 42, 1.32],
    ];
    for (const [tx, tz, sc] of treeCoords) {
      const t = createPlazaTree(trunkMat, folMatA, folMatB, sc);
      t.position.set(tx, 0, tz);
      t.rotation.y = (tx * 0.37 + tz * 0.21) % (Math.PI * 2);
      landscapeGroup.add(t);
    }

    const lampCoords: Array<[number, number]> = [
      [-21, 21],
      [21, 21],
      [-21, -21],
      [21, -21],
    ];
    for (const [lx, lz] of lampCoords) {
      const lamp = createLampPost(poleMat, bulbMat);
      lamp.position.set(lx, 0, lz);
      landscapeGroup.add(lamp);

      const lPool = new THREE.Mesh(new THREE.PlaneGeometry(14, 14), glowPoolMat);
      lPool.rotation.x = -Math.PI / 2;
      lPool.position.set(lx, 0.07, lz);
      landscapeGroup.add(lPool);

      const pl = new THREE.PointLight(0xffd08a, propsRef.current.nightMode ? 52 : 0, 44, 1.6);
      pl.position.set(lx, 8.8, lz);
      landscapeGroup.add(pl);
      lampLights.push(pl);
    }
    scene.add(landscapeGroup);

    // Subtle compass floor ring indicating 0° (+Z Front), 90° (+X Side)
    const compassGeo = new THREE.RingGeometry(24.5, 25.0, 64);
    const compassMat = new THREE.MeshBasicMaterial({
      color: 0x64748b,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const compassRing = new THREE.Mesh(compassGeo, compassMat);
    compassRing.rotation.x = -Math.PI / 2;
    compassRing.position.y = 0.03;
    scene.add(compassRing);

    // Ground contact shadow plane under the tower
    const contactCanvas = document.createElement('canvas');
    contactCanvas.width = 256;
    contactCanvas.height = 256;
    const cctx = contactCanvas.getContext('2d')!;
    const grad = cctx.createRadialGradient(128, 128, 18, 128, 128, 122);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0.34)');
    grad.addColorStop(0.55, 'rgba(15, 23, 42, 0.14)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0)');
    cctx.fillStyle = grad;
    cctx.fillRect(0, 0, 256, 256);
    const contactTex = new THREE.CanvasTexture(contactCanvas);
    const contactShadow = new THREE.Mesh(
      new THREE.PlaneGeometry(36, 36),
      new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        depthWrite: false,
      })
    );
    contactShadow.rotation.x = -Math.PI / 2;
    contactShadow.position.y = 0.04;
    scene.add(contactShadow);

    // Tower motion hierarchy:
    //   slideGroup -> pivotGroup (positioned at leeward tipping edge) -> towerOffsetGroup -> builtTower
    const slideGroup = new THREE.Group();
    slideGroup.name = 'TowerSlideGroup';
    const pivotGroup = new THREE.Group();
    pivotGroup.name = 'TowerPivotGroup';
    const towerOffsetGroup = new THREE.Group();
    towerOffsetGroup.name = 'TowerOffsetGroup';
    pivotGroup.add(towerOffsetGroup);
    slideGroup.add(pivotGroup);
    scene.add(slideGroup);

    let currentTower: THREE.Group | null = null;
    const shearMatrix = new THREE.Matrix4();

    function disposeGroup(g: THREE.Group) {
      g.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
        }
      });
    }

    function rebuildTower() {
      const p = propsRef.current;
      if (currentTower) {
        disposeGroup(currentTower);
        towerOffsetGroup.remove(currentTower);
      }
      currentTower = buildTower(THREE, p.params, {
        nightMode: p.nightMode,
        forExport: false,
        materials: archMats,
      });
      if (currentTower) towerOffsetGroup.add(currentTower);

      // Update contact shadow scale to match base width
      const span = p.params.showButtresses ? p.params.baseWidth * 1.48 : p.params.coreWidth * 2.1;
      contactShadow.scale.setScalar(span / 36);
    }

    // Physics vector helpers (drag red arrow, weight green arrow, lever arm L dimension line)
    const vectorGroup = new THREE.Group();
    vectorGroup.name = 'PhysicsVectors';
    const dragArrow = createForceArrow(0xdc2626, 'DragForceArrow');
    const weightArrow = createForceArrow(0x16a34a, 'WeightForceArrow');
    weightArrow.group.renderOrder = 10;
    weightArrow.group.traverse((o) => {
      if (o instanceof THREE.Mesh) {
        (o.material as THREE.MeshStandardMaterial).depthTest = false;
        o.renderOrder = 10;
      }
    });
    const comSphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 14, 10),
      new THREE.MeshBasicMaterial({ color: 0x16a34a, depthTest: false })
    );
    comSphere.renderOrder = 11;
    weightArrow.group.add(comSphere);
    vectorGroup.add(dragArrow.group, weightArrow.group);

    // Lever arm L dimension line on the ground
    const leverGroup = new THREE.Group();
    const leverMat = new THREE.MeshStandardMaterial({
      color: 0x0284c7,
      emissive: 0x0369a1,
      emissiveIntensity: 0.25,
      roughness: 0.4,
    });
    const leverBar = new THREE.Mesh(new THREE.BoxGeometry(1, 0.26, 0.52), leverMat);
    const leverTickStart = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.35, 3.0), leverMat);
    const leverTickEnd = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.35, 3.6), leverMat);
    leverGroup.add(leverBar, leverTickStart, leverTickEnd);
    vectorGroup.add(leverGroup);
    scene.add(vectorGroup);

    function updateVectors() {
      const p = propsRef.current;
      vectorGroup.visible = p.showVectors && p.viewMode === 'orbit';
      if (!vectorGroup.visible) return;

      const rad = (p.windDirection * Math.PI) / 180;
      // Wind blows FROM direction angle -> downwind vector = (-sin, 0, -cos)
      // 0° hits +Z face blowing toward -Z.
      const wx = -Math.sin(rad);
      const wz = -Math.cos(rad);

      const hCp = p.analysis.hCpCm;
      const hCm = p.analysis.comHeightM * 100;
      const leverCm = p.analysis.leverArmCm;

      // Drag arrow pushing on windward side at h_cp
      const dragLen = Math.min(24, Math.max(4, p.analysis.dragForceN * 5.2 + 3.5));
      const windwardDist = leverCm + 1.5;
      dragArrow.setVector(
        new THREE.Vector3(-wx * (windwardDist + dragLen), hCp, -wz * (windwardDist + dragLen)),
        new THREE.Vector3(wx, 0, wz),
        dragLen
      );

      // Weight arrow pointing straight down from CoM
      const weightLen = Math.min(18, Math.max(5.5, p.analysis.weightN * 1.9 + 4));
      weightArrow.setVector(
        new THREE.Vector3(0, hCm, 0),
        new THREE.Vector3(0, -1, 0),
        weightLen
      );

      // Lever arm L dimension line along the ground from center to leeward tipping edge
      leverGroup.position.set(0, 0.16, 0);
      leverGroup.rotation.y = Math.atan2(-wz, wx);
      leverBar.scale.set(Math.max(1, leverCm), 1, 1);
      leverBar.position.set(leverCm / 2, 0, 0);
      leverTickStart.position.set(0, 0, 0);
      leverTickEnd.position.set(leverCm, 0, 0);
    }

    // Venturi Wind Streamlines (sleek LineSegments: blue = slow -> cyan -> amber -> red = fast)
    const PARTICLE_COUNT = 240;
    const pPositions = new Float32Array(PARTICLE_COUNT * 2 * 3);
    const pColors = new Float32Array(PARTICLE_COUNT * 2 * 3);
    const pMeta = new Float32Array(PARTICLE_COUNT * 4); // alongWind, crossWind, y, speedSeed

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      pMeta[i * 4 + 0] = (Math.random() - 0.5) * 80;
      pMeta[i * 4 + 1] = (Math.random() - 0.5) * 34;
      pMeta[i * 4 + 2] = 2 + Math.random() * 35;
      pMeta[i * 4 + 3] = 0.8 + Math.random() * 0.45;
    }

    const particleGeo = new THREE.BufferGeometry();
    particleGeo.setAttribute('position', new THREE.BufferAttribute(pPositions, 3));
    particleGeo.setAttribute('color', new THREE.BufferAttribute(pColors, 3));
    const particleMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const particlePoints = new THREE.LineSegments(particleGeo, particleMat);
    particlePoints.frustumCulled = false;
    particlePoints.name = 'WindParticles';
    scene.add(particlePoints);

    function stepParticles(dt: number) {
      const p = propsRef.current;
      particlePoints.visible = p.showParticles && p.windSpeed > 0.25 && p.viewMode !== 'foundation';
      if (!particlePoints.visible) return;

      const rad = (p.windDirection * Math.PI) / 180;
      const wx = -Math.sin(rad);
      const wz = -Math.cos(rad);
      const px = Math.cos(rad);
      const pz = -Math.sin(rad);

      const baseSpeed = 9 + p.windSpeed * 4.4;
      const halfCore = p.params.coreWidth / 2;
      const halfBase = p.params.showButtresses ? p.params.baseWidth / 2 : halfCore;
      const channelsOpen = p.params.showButtresses && p.params.venturiOpen;
      const channelBoost = channelsOpen ? p.venturi.speedMultiplier : 1.0;

      const posAttr = particleGeo.attributes.position as THREE.BufferAttribute;
      const colAttr = particleGeo.attributes.color as THREE.BufferAttribute;

      for (let i = 0; i < PARTICLE_COUNT; i++) {
        let s = pMeta[i * 4 + 0];
        let lat = pMeta[i * 4 + 1];
        let y = pMeta[i * 4 + 2];
        const seed = pMeta[i * 4 + 3];

        const absLat = Math.abs(lat);
        const nearTowerX = Math.abs(s) < halfBase * 1.02;
        const inCoreBand = absLat < halfCore + 0.6 && y < p.params.height;
        const inChannelBand =
          channelsOpen &&
          absLat >= halfCore + 0.2 &&
          absLat <= halfCore + 4.8 &&
          y > 2.0 &&
          y < p.params.height - 2.0;

        let localSpeedRatio = 1.0;
        let lateralDeflect = 0;

        if (nearTowerX && inChannelBand) {
          const proximity = 1 - Math.abs(s) / (halfBase * 1.02);
          localSpeedRatio = 1 + (channelBoost - 1) * (0.45 + 0.55 * proximity);
        } else if (nearTowerX && inCoreBand) {
          lateralDeflect = (lat >= 0 ? 1 : -1) * (halfCore + 1.5 - absLat) * 0.14;
          localSpeedRatio = 0.72;
        }

        s += baseSpeed * localSpeedRatio * seed * dt;
        lat += lateralDeflect * (baseSpeed * dt * 0.45);

        if (s > 40) {
          s = -40;
          lat = (Math.random() - 0.5) * 34;
          y = 2 + Math.random() * (p.params.height + 2);
        }

        pMeta[i * 4 + 0] = s;
        pMeta[i * 4 + 1] = lat;
        pMeta[i * 4 + 2] = y;

        const streakLen = Math.min(7.5, 2.2 + p.windSpeed * 0.3 * localSpeedRatio);
        const sTail = s - streakLen;
        const idx = i * 2;
        posAttr.setXYZ(idx, wx * sTail + px * lat, y, wz * sTail + pz * lat);
        posAttr.setXYZ(idx + 1, wx * s + px * lat, y, wz * s + pz * lat);

        // Color ramp: cool blue (slow) -> cyan -> amber -> red (fast in channel)
        const norm = Math.max(0, Math.min(1, (localSpeedRatio - 0.72) / 1.15));
        _color.setHSL(0.60 - norm * 0.58, 0.9, p.nightMode ? 0.65 : 0.45);
        colAttr.setXYZ(idx, _color.r * 0.55, _color.g * 0.55, _color.b * 0.75);
        colAttr.setXYZ(idx + 1, _color.r, _color.g, _color.b);
      }

      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
    }

    function applyTheme() {
      const night = propsRef.current.nightMode;
      sky.uniforms.topColor.value.set(night ? '#0b162a' : '#2a62a6');
      sky.uniforms.midColor.value.set(night ? '#182946' : '#7baad6');
      sky.uniforms.bottomColor.value.set(night ? '#263959' : '#e4ebf2');
      scene.fog = new THREE.Fog(night ? '#1b2b44' : '#cedde9', 100, 265);

      hemiLight.color.set(night ? 0x4b6c9e : 0xaad0f5);
      hemiLight.groundColor.set(night ? 0x1a202b : 0x6f7368);
      hemiLight.intensity = night ? 0.42 : 0.72;

      keyLight.color.set(night ? 0xa3c2f7 : 0xffe9c7);
      keyLight.intensity = night ? 0.56 : 2.65;

      rimLight.color.set(night ? 0x60a5fa : 0x9bc4f7);
      rimLight.intensity = night ? 0.52 : 0.75;

      lawnMat.map = night ? archMats.parkTexNight : archMats.parkTexDay;
      lawnMat.needsUpdate = true;
      ringWalkMat.color.set(night ? 0x262e38 : 0xbfc6ce);
      curbMat.color.set(night ? 0x344150 : 0x8f99a5);
      walkMat.color.set(night ? 0x394554 : 0x9aa4af);
      waterMat.color.set(night ? 0x1a3856 : 0x2c5c80);
      waterMat.emissive.set(night ? 0x0f253c : 0x000000);
      waterMat.emissiveIntensity = night ? 0.55 : 0;

      skyline.material.color.set(night ? 0x687e9e : 0xdde5ee);
      skyline.material.emissiveIntensity = night ? 1.15 : 0;
      skyline.roofMat.color.set(night ? 0x233044 : 0x7b8b9e);
      skyline.beaconMat.emissiveIntensity = night ? 1.45 : 0;

      plazaMat.map = night ? archMats.plazaTexNight : archMats.plazaTexDay;
      plazaMat.needsUpdate = true;

      bulbMat.emissiveIntensity = night ? 3.2 : 0.05;
      glowPoolMat.opacity = night ? 0.82 : 0;
      for (const pl of lampLights) {
        pl.intensity = night ? 52 : 0;
      }
      if (bloomPass) {
        bloomPass.enabled = night;
      }

      syncArchitecturalMaterialsTheme(archMats, night);
      rebuildTower();
    }

    function applyCameraMode() {
      const p = propsRef.current;
      const mode = p.viewMode;
      const w = mount!.clientWidth || 800;
      const h = mount!.clientHeight || 600;
      const asp = w / h;

      const isFoundation = mode === 'foundation';
      landscapeGroup.visible = !isFoundation;
      contactShadow.visible = !isFoundation;
      compassRing.visible = mode === 'orbit';
      plaza.visible = !isFoundation;
      ringWalk.visible = mode === 'orbit';
      curb.visible = !isFoundation;
      lawn.visible = !isFoundation;
      skyline.group.visible = mode === 'orbit';
      sky.mesh.visible = mode === 'orbit';

      if (mode === 'orbit') {
        activeCamera = perspCam;
        scene.background = null;
        perspCam.aspect = asp;
        perspCam.updateProjectionMatrix();
        controls.enabled = true;
      } else {
        activeCamera = orthoCam;
        controls.enabled = false;
        scene.background = new THREE.Color(p.nightMode ? '#0f172a' : '#eff6ff');

        const halfH = Math.max(p.params.height * 0.72, p.params.baseWidth * 0.85, 24);
        orthoCam.left = -halfH * asp;
        orthoCam.right = halfH * asp;
        orthoCam.top = halfH;
        orthoCam.bottom = -halfH;
        orthoCam.updateProjectionMatrix();
        p.onOrthoSpanChange?.(halfH);

        const midY = p.params.height / 2;
        if (mode === 'front') {
          orthoCam.position.set(0, midY, 90);
          orthoCam.up.set(0, 1, 0);
          orthoCam.lookAt(0, midY, 0);
        } else if (mode === 'side') {
          orthoCam.position.set(90, midY, 0);
          orthoCam.up.set(0, 1, 0);
          orthoCam.lookAt(0, midY, 0);
        } else if (mode === 'top') {
          orthoCam.position.set(0, 120, 0);
          orthoCam.up.set(0, 0, -1);
          orthoCam.lookAt(0, 0, 0);
        } else if (mode === 'foundation') {
          orthoCam.position.set(0, -120, 0);
          orthoCam.up.set(0, 0, 1);
          orthoCam.lookAt(0, 0, 0);
        }
      }

      if (composer) {
        (composer.passes[0] as RenderPass).camera = activeCamera;
      }
      updateVectors();
    }

    // Initial build & setup
    applyTheme();
    applyCameraMode();

    sceneApiRef.current = { rebuildTower, applyTheme, applyCameraMode, updateVectors };

    // Animation state (smooth damped tipping / sliding / racking)
    let tipAngle = 0;
    let slideOffset = 0;
    let currentLean = 0;
    let lastTime = performance.now();
    let frameId = 0;
    let disposed = false;

    function afterDraw(cb: () => void) {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (disposed) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const st = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (st === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 6);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 6);
    }

    function renderOnce() {
      if (composer && propsRef.current.nightMode && !isSoftwareGl) {
        composer.render();
      } else {
        renderer.render(scene, activeCamera);
      }
    }

    function tick() {
      if (disposed) return;
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;

      const p = propsRef.current;

      // Update tipping / sliding rigid-body failure animations
      const rad = (p.windDirection * Math.PI) / 180;
      const wx = -Math.sin(rad);
      const wz = -Math.cos(rad);
      const leverCm = p.analysis.leverArmCm;

      const isTipping = p.analysis.status === 'TIPPING' && p.viewMode === 'orbit';
      const isSliding = p.analysis.status === 'SLIDING' && p.viewMode === 'orbit';

      const targetTip = isTipping ? 0.38 : p.analysis.status === 'WARNING' && p.viewMode === 'orbit' ? 0.035 : 0;
      const targetSlide = isSliding ? 6.5 : 0;
      const targetLean = p.racking.pushForceN > 0 ? p.racking.exaggeratedLeanRad : 0;

      tipAngle = THREE.MathUtils.damp(tipAngle, targetTip, 5.5, dt);
      slideOffset = THREE.MathUtils.damp(slideOffset, targetSlide, 4.0, dt);
      currentLean = THREE.MathUtils.damp(currentLean, targetLean, 7.0, dt);

      // Pivot around leeward edge along wind vector
      pivotGroup.position.set(wx * leverCm, 0, wz * leverCm);
      towerOffsetGroup.position.set(-wx * leverCm, 0, -wz * leverCm);

      // Rotation axis perpendicular to wind vector and +Y
      _axis.set(-wz, 0, wx).normalize();
      pivotGroup.quaternion.setFromAxisAngle(_axis, tipAngle);

      slideGroup.position.set(wx * slideOffset, 0, wz * slideOffset);

      // Apply exaggerated horizontal shear racking to CoreGroup during Racking Demo
      if (currentTower) {
        const coreGroup = currentTower.getObjectByName('CoreGroup');
        if (coreGroup) {
          if (Math.abs(currentLean) > 0.0005) {
            coreGroup.matrixAutoUpdate = false;
            shearMatrix.identity();
            // Shear X with respect to Y so base stays planted at y=0 and top deflects!
            shearMatrix.elements[4] = Math.tan(currentLean);
            coreGroup.matrix.copy(shearMatrix);
          } else if (!coreGroup.matrixAutoUpdate) {
            coreGroup.matrixAutoUpdate = true;
            coreGroup.updateMatrix();
          }
        }
      }

      if (p.viewMode === 'orbit') {
        controls.update();
      }
      stepParticles(dt);
      renderOnce();

      if (isSoftwareGl) {
        afterDraw(tick);
      } else {
        frameId = requestAnimationFrame(tick);
      }
    }

    // ResizeObserver keeps canvas razor sharp when drawer opens/closes or viewport resizes
    const ro = new ResizeObserver(() => {
      if (!mount || disposed) return;
      const w = mount.clientWidth || 800;
      const h = mount.clientHeight || 600;
      renderer.setSize(w, h);
      if (composer) composer.setSize(w, h);
      applyCameraMode();
    });
    ro.observe(mount);

    // Pre-warm shaders on GPU only
    if (!isSoftwareGl) {
      renderer.compile(scene, activeCamera);
    }

    // Start loop
    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      ro.disconnect();
      controls.dispose();
      renderer.domElement.removeEventListener('webglcontextlost', onContextLost);
      if (currentTower) disposeGroup(currentTower);
      archMats.dispose();
      contactTex.dispose();
      glowPoolTex.dispose();
      glowPoolMat.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === mount) {
        mount.removeChild(renderer.domElement);
      }
    };
  }, []);

  // React to geometry / structural toggle changes
  useEffect(() => {
    sceneApiRef.current?.rebuildTower();
    sceneApiRef.current?.updateVectors();
  }, [
    props.params.height,
    props.params.baseWidth,
    props.params.coreWidth,
    props.params.flare,
    props.params.flareHeight,
    props.params.braceLevels,
    props.params.showButtresses,
    props.params.showBracing,
    props.params.showCoreBracing,
    props.params.venturiOpen,
    props.params.showCrown,
  ]);

  useEffect(() => {
    sceneApiRef.current?.applyTheme();
  }, [props.nightMode]);

  useEffect(() => {
    sceneApiRef.current?.applyCameraMode();
  }, [props.viewMode, props.resetTrigger, props.params.height, props.params.baseWidth]);

  useEffect(() => {
    sceneApiRef.current?.updateVectors();
  }, [props.showVectors, props.windDirection, props.analysis.dragForceN, props.analysis.hCpCm, props.analysis.leverArmCm]);

  return (
    <div
      ref={mountRef}
      className="h-full w-full"
      data-testid="tower-canvas-container"
      aria-label="Interactive 3D Aerodynamic Buttressed Tower wind simulator viewport"
    />
  );
};
