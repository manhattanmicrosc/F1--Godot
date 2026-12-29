import * as THREE from 'three';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import { GLTFLoader, type GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { SteeringWheelScreen } from './textures';
import type { TeamInfo, TireCompound } from './types';

export interface RB22CarInstance {
  root: THREE.Group;
  steerFL: THREE.Object3D | null;
  steerFR: THREE.Object3D | null;
  wheelFL: THREE.Object3D | null;
  wheelFR: THREE.Object3D | null;
  wheelRL: THREE.Object3D | null;
  wheelRR: THREE.Object3D | null;
  steeringWheel: THREE.Object3D | null;
  steeringScreen: SteeringWheelScreen | null;
  rearWingFlap: THREE.Object3D | null;
  frontWingL: THREE.Object3D | null;
  frontWingR: THREE.Object3D | null;
  rearEndplateL: THREE.Object3D | null;
  rearEndplateR: THREE.Object3D | null;
  mirrorL: THREE.Object3D | null;
  mirrorR: THREE.Object3D | null;
  mirrorGlassMeshes: THREE.Mesh[];
  brakeDiscMats: THREE.MeshPhysicalMaterial[];
  rearLightMats: THREE.MeshPhysicalMaterial[];
  tireCompoundMat: THREE.MeshStandardMaterial | null;
  clonedMaterials: THREE.Material[];
  dispose: () => void;
}

interface BuiltRB22Template {
  scene: THREE.Group;
  lcdLocalPos: THREE.Vector3 | null;
  lcdSize: THREE.Vector2;
  lcdQuat: THREE.Quaternion;
  frontDiscIdx: Set<number>;
}

const COMPOUND_COLOR: Record<TireCompound, number> = {
  soft: 0xef4444,
  medium: 0xfacc15,
  hard: 0xf8fafc,
  inter: 0x22c55e,
  wet: 0x3b82f6,
};

function resolveRB22Url(): string {
  const base =
    typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL
      ? import.meta.env.BASE_URL
      : './';
  const normalized = base.endsWith('/') ? base : `${base}/`;
  return `${normalized}models/rb22.glb`;
}

let cachedTemplate: BuiltRB22Template | null = null;
let loadPromise: Promise<BuiltRB22Template | null> | null = null;

// Cache upgraded physical base materials per template material so Red Bull cars share them
const physicalBaseCache = new WeakMap<THREE.Material, THREE.MeshPhysicalMaterial>();

// Shared subtle tire compound stripe ring geometries (built once, reused on all 28 cars)
let sharedFrontStripeGeo: THREE.TorusGeometry | null = null;
let sharedRearStripeGeo: THREE.TorusGeometry | null = null;

type MaterialKind =
  | 'rear_light'
  | 'paint'
  | 'secondary'
  | 'detail'
  | 'decals'
  | 'number'
  | 'carbon'
  | 'tire'
  | 'disc'
  | 'wheel_hub'
  | 'glass'
  | 'mirror'
  | 'steering'
  | 'lcd'
  | 'metal'
  | 'other';

function classifyMaterial(name: string): MaterialKind {
  const n = name.toLowerCase();
  if (n.includes('rear_light')) return 'rear_light';
  if (n.includes('disc')) return 'disc';
  if (n.includes('wheel_hub')) return 'wheel_hub';
  if (n.includes('sidewall') || n.includes('tyre') || n.includes('tire') || n.includes('rubber') || n.includes('tread')) {
    return 'tire';
  }
  if (n.includes('gp21_lcd')) return 'lcd';
  if (n.includes('steeringwheel') || n.includes('sw_decals') || n.includes('clearled') || n.includes('kers_blue')) {
    return 'steering';
  }
  if (n.includes('mirror')) return 'mirror';
  if (n.includes('glass') || n.includes('visor')) return 'glass';
  if (n.includes('redbull_decals')) return 'decals';
  if (n.includes('redbull_number')) return 'number';
  if (n.includes('carbon')) return 'carbon';
  if (n.includes('paint')) return 'paint';
  if (n.includes('redbull_color')) return 'secondary';
  if (n.includes('detail')) return 'detail';
  if (n.includes('metal') || n.includes('rim') || n.includes('exhaust') || n.includes('chrome') || n.includes('titanium')) {
    return 'metal';
  }
  return 'other';
}

function upgradeToPhysicalMaterial(
  orig: THREE.MeshStandardMaterial,
  opts?: {
    overrideColor?: THREE.Color;
    clearMap?: boolean;
    roughness?: number;
    metalness?: number;
    clearcoat?: number;
    clearcoatRoughness?: number;
    envMapIntensity?: number;
    ior?: number;
    side?: THREE.Side;
    depthWrite?: boolean;
  }
): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    name: orig.name,
    color: opts?.overrideColor ? opts.overrideColor.clone() : orig.color.clone(),
    map: opts?.clearMap ? null : orig.map,
    normalMap: orig.normalMap,
    normalScale: orig.normalScale.clone(),
    roughnessMap: orig.roughnessMap,
    roughness: opts?.roughness ?? orig.roughness,
    metalnessMap: orig.metalnessMap,
    metalness: opts?.metalness ?? orig.metalness,
    aoMap: orig.aoMap,
    aoMapIntensity: orig.aoMapIntensity,
    emissive: orig.emissive.clone(),
    emissiveMap: orig.emissiveMap,
    emissiveIntensity: orig.emissiveIntensity,
    alphaMap: orig.alphaMap,
    alphaTest: orig.alphaTest,
    transparent: orig.transparent,
    opacity: orig.opacity,
    side: opts?.side ?? orig.side,
    depthWrite: opts?.depthWrite ?? orig.depthWrite,
    vertexColors: orig.vertexColors,
    clearcoat: opts?.clearcoat ?? 0,
    clearcoatRoughness: opts?.clearcoatRoughness ?? 0.1,
    ior: opts?.ior ?? 1.5,
    reflectivity: 0.9,
    envMapIntensity: opts?.envMapIntensity ?? 1.35,
  });
  if (m.map) m.map.colorSpace = THREE.SRGBColorSpace;
  if (m.emissiveMap) m.emissiveMap.colorSpace = THREE.SRGBColorSpace;
  return m;
}

interface RawTriMesh {
  name: string;
  material: THREE.Material;
  matKind: MaterialKind;
  positions: Float32Array; // non-indexed xyz * 3 * triCount
  normals: Float32Array;   // non-indexed xyz * 3 * triCount
  uvs: Float32Array | null; // non-indexed uv * 3 * triCount
  triCount: number;
  cx: number;
  cy: number;
  cz: number;
  minX: number; maxX: number;
  minY: number; maxY: number;
  minZ: number; maxZ: number;
}

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();
const _normalMat = new THREE.Matrix3();

/**
 * Extracts de-quantized world-space Float32 triangles from any glTF mesh
 * (safely handles KHR_mesh_quantization Int16/Int8 normalized attributes).
 */
function extractWorldTriangles(
  mesh: THREE.Mesh,
  offset: THREE.Vector3,
  flipY180: boolean
): RawTriMesh | null {
  const geo = mesh.geometry;
  const posAttr = geo.getAttribute('position');
  if (!posAttr) return null;

  const nrmAttr = geo.getAttribute('normal');
  const uvAttr = geo.getAttribute('uv');
  const index = geo.getIndex();
  const triCount = Math.floor((index ? index.count : posAttr.count) / 3);
  if (triCount <= 0) return null;

  const mat = Array.isArray(mesh.material) ? mesh.material[0] : mesh.material;
  const matName = mat?.name || '';
  const matKind = classifyMaterial(matName);

  const positions = new Float32Array(triCount * 9);
  const normals = new Float32Array(triCount * 9);
  const uvs = uvAttr ? new Float32Array(triCount * 6) : null;

  _normalMat.getNormalMatrix(mesh.matrixWorld);
  const wm = mesh.matrixWorld;

  let minX = Infinity, maxX = -Infinity;
  let minY = Infinity, maxY = -Infinity;
  let minZ = Infinity, maxZ = -Infinity;
  let sx = 0, sy = 0, sz = 0;

  for (let t = 0; t < triCount; t++) {
    for (let k = 0; k < 3; k++) {
      const vi = index ? index.getX(t * 3 + k) : t * 3 + k;
      _v.set(posAttr.getX(vi), posAttr.getY(vi), posAttr.getZ(vi)).applyMatrix4(wm);
      let x = _v.x - offset.x;
      const y = _v.y - offset.y;
      let z = _v.z - offset.z;
      if (flipY180) {
        x = -x;
        z = -z;
      }

      const o = t * 9 + k * 3;
      positions[o] = x;
      positions[o + 1] = y;
      positions[o + 2] = z;

      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
      sx += x; sy += y; sz += z;

      if (nrmAttr) {
        _n.set(nrmAttr.getX(vi), nrmAttr.getY(vi), nrmAttr.getZ(vi)).applyMatrix3(_normalMat).normalize();
        normals[o] = flipY180 ? -_n.x : _n.x;
        normals[o + 1] = _n.y;
        normals[o + 2] = flipY180 ? -_n.z : _n.z;
      } else {
        normals[o] = 0;
        normals[o + 1] = 1;
        normals[o + 2] = 0;
      }

      if (uvs && uvAttr) {
        const uo = t * 6 + k * 2;
        uvs[uo] = uvAttr.getX(vi);
        uvs[uo + 1] = uvAttr.getY(vi);
      }
    }
  }

  const invV = 1 / (triCount * 3);
  return {
    name: mesh.name,
    material: mat,
    matKind,
    positions,
    normals,
    uvs,
    triCount,
    cx: sx * invV,
    cy: sy * invV,
    cz: sz * invV,
    minX, maxX, minY, maxY, minZ, maxZ,
  };
}

function buildGeometrySubset(
  src: RawTriMesh,
  triIndices: number[],
  pivotX = 0,
  pivotY = 0,
  pivotZ = 0,
  rotateZ = 0
): THREE.BufferGeometry | null {
  const n = triIndices.length;
  if (n === 0) return null;
  const pos = new Float32Array(n * 9);
  const nrm = new Float32Array(n * 9);
  const uv = src.uvs ? new Float32Array(n * 6) : null;
  const hasRotZ = Math.abs(rotateZ) > 1e-5;
  const cz = hasRotZ ? Math.cos(rotateZ) : 1;
  const sz = hasRotZ ? Math.sin(rotateZ) : 0;

  for (let i = 0; i < n; i++) {
    const t = triIndices[i];
    const sO = t * 9;
    const dO = i * 9;
    for (let k = 0; k < 3; k++) {
      const k3 = k * 3;
      const lx = src.positions[sO + k3] - pivotX;
      const ly = src.positions[sO + k3 + 1] - pivotY;
      const lz = src.positions[sO + k3 + 2] - pivotZ;
      if (hasRotZ) {
        pos[dO + k3] = lx * cz - ly * sz;
        pos[dO + k3 + 1] = lx * sz + ly * cz;
        pos[dO + k3 + 2] = lz;
        const nx = src.normals[sO + k3];
        const ny = src.normals[sO + k3 + 1];
        nrm[dO + k3] = nx * cz - ny * sz;
        nrm[dO + k3 + 1] = nx * sz + ny * cz;
        nrm[dO + k3 + 2] = src.normals[sO + k3 + 2];
      } else {
        pos[dO + k3] = lx;
        pos[dO + k3 + 1] = ly;
        pos[dO + k3 + 2] = lz;
        nrm[dO + k3] = src.normals[sO + k3];
        nrm[dO + k3 + 1] = src.normals[sO + k3 + 1];
        nrm[dO + k3 + 2] = src.normals[sO + k3 + 2];
      }
    }
    if (uv && src.uvs) {
      const sU = t * 6;
      const dU = i * 6;
      for (let j = 0; j < 6; j++) uv[dU + j] = src.uvs[sU + j];
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  if (uv) geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  geo.computeBoundingBox();
  geo.computeBoundingSphere();
  return geo;
}

function makeMesh(geo: THREE.BufferGeometry, mat: THREE.Material, name: string): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.name = name;
  return m;
}

/**
 * Builds the rigged, articulated 2026 RB22 template ONCE from the raw uploaded
 * Meshopt-compressed rb22.glb so all 28 cars share GPU buffers & WebP textures.
 */
function buildRiggedTemplateFromGltf(gltf: GLTF): BuiltRB22Template {
  gltf.scene.updateMatrixWorld(true);

  const rawMeshes: THREE.Mesh[] = [];
  gltf.scene.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) rawMeshes.push(o as THREE.Mesh);
  });

  // Pass 1: find true car center & ground Y (tires flush on y = 0)
  const fullBox = new THREE.Box3();
  const tireBox = new THREE.Box3();
  const tmpV = new THREE.Vector3();
  let swZSum = 0, swZCnt = 0;
  let rearLightMinZ = Infinity;

  for (const m of rawMeshes) {
    const pos = m.geometry.getAttribute('position');
    if (!pos) continue;
    const matName = ((Array.isArray(m.material) ? m.material[0] : m.material)?.name || '').toLowerCase();
    const isTire = matName.includes('sidewall') || matName.includes('wheel_hub');
    const isSteering = matName.includes('steeringwheel');
    const isRearLight = matName.includes('rear_light');
    const step = Math.max(1, Math.floor(pos.count / 2500));
    for (let i = 0; i < pos.count; i += step) {
      tmpV.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(m.matrixWorld);
      fullBox.expandByPoint(tmpV);
      if (isTire) {
        tireBox.expandByPoint(tmpV);
      }
      if (isSteering) {
        swZSum += tmpV.z;
        swZCnt++;
      }
      if (isRearLight && tmpV.z < rearLightMinZ) {
        rearLightMinZ = tmpV.z;
      }
    }
  }

  const centerX = (fullBox.min.x + fullBox.max.x) * 0.5;
  const centerZ = tireBox.isEmpty()
    ? (fullBox.min.z + fullBox.max.z) * 0.5
    : (tireBox.min.z + tireBox.max.z) * 0.5;
  const minY = !tireBox.isEmpty() ? tireBox.min.y : fullBox.min.y;
  const offset = new THREE.Vector3(centerX, minY, centerZ);

  // Confirm +Z is the front nose unambiguously:
  // cockpit steering wheel is always forward of the rear rain light (and nose overhang exceeds rear diffuser overhang).
  let flipY180 = false;
  if (swZCnt > 0 && Number.isFinite(rearLightMinZ)) {
    const swZ = swZSum / swZCnt;
    flipY180 = swZ < rearLightMinZ;
  } else if (fullBox.max.z - centerZ < centerZ - fullBox.min.z) {
    flipY180 = true;
  }

  // Pass 2: de-quantize all meshes into car-space Float32 triangles
  const extracted: RawTriMesh[] = [];
  for (const m of rawMeshes) {
    const raw = extractWorldTriangles(m, offset, flipY180);
    if (raw) extracted.push(raw);
  }

  // Pass 3: compute exact 4 wheel axle centers strictly from the outermost circular tire sidewall mesh vertices
  // (ignoring wheel_hub / triangle centroids so nothing can shift the rotation axis off-center).
  type QuadKey = 'fl' | 'fr' | 'rl' | 'rr';
  const tireMeshes = extracted.filter((r) => r.matKind === 'tire');
  const outerTireMesh = tireMeshes.reduce<RawTriMesh | null>(
    (best, r) => (!best || r.triCount > best.triCount ? r : best),
    null
  );
  const centerSourceMeshes = outerTireMesh ? [outerTireMesh] : extracted.filter((r) => r.matKind === 'wheel_hub');

  const wheelBoxes: Record<QuadKey, THREE.Box3> = {
    fl: new THREE.Box3(),
    fr: new THREE.Box3(),
    rl: new THREE.Box3(),
    rr: new THREE.Box3(),
  };

  for (const raw of centerSourceMeshes) {
    const p = raw.positions;
    const vertCount = raw.triCount * 3;
    for (let i = 0; i < vertCount; i++) {
      const o = i * 3;
      const vx = p[o];
      const vy = p[o + 1];
      const vz = p[o + 2];
      const key: QuadKey = vz >= 0 ? (vx >= 0 ? 'fl' : 'fr') : (vx >= 0 ? 'rl' : 'rr');
      wheelBoxes[key].expandByPoint(tmpV.set(vx, vy, vz));
    }
  }

  const wheelCenters: Record<QuadKey, THREE.Vector3> = {
    fl: new THREE.Vector3(0.77, 0.35, 1.7),
    fr: new THREE.Vector3(-0.77, 0.35, 1.7),
    rl: new THREE.Vector3(0.74, 0.35, -1.7),
    rr: new THREE.Vector3(-0.74, 0.35, -1.7),
  };
  const wheelCamberRad: Record<QuadKey, number> = { fl: 0, fr: 0, rl: 0, rr: 0 };
  const wheelLocalOuterX: Record<QuadKey, number> = { fl: 0.16, fr: 0.16, rl: 0.20, rr: 0.20 };
  let frontWheelRadius = 0.35;
  let rearWheelRadius = 0.35;

  (['fl', 'fr', 'rl', 'rr'] as QuadKey[]).forEach((k) => {
    const b = wheelBoxes[k];
    if (!b.isEmpty()) {
      b.getCenter(wheelCenters[k]);
    }
  });

  // Measure baked-in static negative camber angle around Z for each wheel from the outer tire vertices.
  // rb22.glb models authentic ~-2.7 deg front camber; if we spin a tilted wheel around world X, it wobbles!
  // We mount each wheel inside a static camber tilt group (+camberRad) and un-rotate its vertices (-camberRad),
  // preserving the exact visual stance while guaranteeing 0.000 mm wobble on the true spindle axis.
  if (outerTireMesh) {
    const p = outerTireMesh.positions;
    const vertCount = outerTireMesh.triCount * 3;
    const topMaxAbsX: Record<QuadKey, number> = { fl: -Infinity, fr: -Infinity, rl: -Infinity, rr: -Infinity };
    const botMaxAbsX: Record<QuadKey, number> = { fl: -Infinity, fr: -Infinity, rl: -Infinity, rr: -Infinity };
    const topYSum: Record<QuadKey, number> = { fl: 0, fr: 0, rl: 0, rr: 0 };
    const topCnt: Record<QuadKey, number> = { fl: 0, fr: 0, rl: 0, rr: 0 };
    const botYSum: Record<QuadKey, number> = { fl: 0, fr: 0, rl: 0, rr: 0 };
    const botCnt: Record<QuadKey, number> = { fl: 0, fr: 0, rl: 0, rr: 0 };

    for (let i = 0; i < vertCount; i++) {
      const o = i * 3;
      const vx = p[o];
      const vy = p[o + 1];
      const vz = p[o + 2];
      const k: QuadKey = vz >= 0 ? (vx >= 0 ? 'fl' : 'fr') : (vx >= 0 ? 'rl' : 'rr');
      const b = wheelBoxes[k];
      if (b.isEmpty()) continue;
      const halfY = (b.max.y - b.min.y) * 0.5;
      const cy = wheelCenters[k].y;
      const absX = Math.abs(vx);
      if (vy > cy + halfY * 0.78) {
        if (absX > topMaxAbsX[k]) topMaxAbsX[k] = absX;
        topYSum[k] += vy;
        topCnt[k]++;
      } else if (vy < cy - halfY * 0.78) {
        if (absX > botMaxAbsX[k]) botMaxAbsX[k] = absX;
        botYSum[k] += vy;
        botCnt[k]++;
      }
    }

    (['fl', 'fr', 'rl', 'rr'] as QuadKey[]).forEach((k) => {
      if (topCnt[k] > 0 && botCnt[k] > 0) {
        const sgn = k === 'fl' || k === 'rl' ? 1 : -1;
        const dx = sgn * (topMaxAbsX[k] - botMaxAbsX[k]);
        const dy = topYSum[k] / topCnt[k] - botYSum[k] / botCnt[k];
        // Three.js rotateZ(+theta) moves (0, +1, 0) -> (-sin(theta), cos(theta), 0)
        const angle = Math.atan2(-dx, dy);
        wheelCamberRad[k] = Math.abs(angle) > 0.004 && Math.abs(angle) < 0.14 ? angle : 0;
      }
    });

    // Compute true un-cambered radius & outer sidewall X offset for Pirelli compound rings
    const maxAbsLocalX: Record<QuadKey, number> = { fl: 0, fr: 0, rl: 0, rr: 0 };
    const maxRadYZ: Record<QuadKey, number> = { fl: 0, fr: 0, rl: 0, rr: 0 };
    for (let i = 0; i < vertCount; i++) {
      const o = i * 3;
      const vx = p[o];
      const vy = p[o + 1];
      const vz = p[o + 2];
      const k: QuadKey = vz >= 0 ? (vx >= 0 ? 'fl' : 'fr') : (vx >= 0 ? 'rl' : 'rr');
      const wc = wheelCenters[k];
      const cam = -wheelCamberRad[k];
      const cA = Math.cos(cam);
      const sA = Math.sin(cam);
      const dx = vx - wc.x;
      const dy = vy - wc.y;
      const dz = vz - wc.z;
      const lx = dx * cA - dy * sA;
      const ly = dx * sA + dy * cA;
      const rYZ = Math.hypot(ly, dz);
      if (rYZ > maxRadYZ[k]) maxRadYZ[k] = rYZ;
      if (Math.abs(lx) > maxAbsLocalX[k]) maxAbsLocalX[k] = Math.abs(lx);
    }
    (['fl', 'fr', 'rl', 'rr'] as QuadKey[]).forEach((k) => {
      if (maxAbsLocalX[k] > 0.05) wheelLocalOuterX[k] = maxAbsLocalX[k];
    });
    if (maxRadYZ.fl > 0.25) frontWheelRadius = maxRadYZ.fl;
    if (maxRadYZ.rl > 0.25) rearWheelRadius = maxRadYZ.rl;
  }

  // Measure overall chassis bounds to set accurate aero split thresholds
  const carMinZ = Math.min(...extracted.map((r) => r.minZ));
  const carMaxZ = Math.max(...extracted.map((r) => r.maxZ));
  const rearWingZ = carMinZ + 0.72;
  const rearFlapZ = carMinZ + 0.62;
  const frontWingZ = Math.max(wheelCenters.fl.z + 0.52, carMaxZ - 0.85);
  const rearEndplateX = 0.44;
  const rearFlapY = 0.76;
  const frontWingMaxY = 0.44;

  // Steering wheel pivot from redbull_steeringwheel.004 centroid
  let swPivot = new THREE.Vector3(0, 0.58, 0.72);
  let lcdLocalPos: THREE.Vector3 | null = null;
  const lcdSize = new THREE.Vector2(0.088, 0.046);
  const lcdQuat = new THREE.Quaternion();

  for (const raw of extracted) {
    if (raw.matKind === 'steering' && raw.material.name.toLowerCase().includes('steeringwheel')) {
      swPivot.set(raw.cx, raw.cy, raw.cz);
    }
    if (raw.matKind === 'lcd') {
      const w = Math.max(0.06, raw.maxX - raw.minX);
      const h = Math.max(0.032, Math.hypot(raw.maxY - raw.minY, raw.maxZ - raw.minZ));
      lcdSize.set(w * 0.96, h * 0.94);
      lcdLocalPos = new THREE.Vector3(raw.cx, raw.cy, raw.cz);
      // Estimate screen face normal from triangle 0 (facing driver at -Z)
      const nx = raw.normals[0], ny = raw.normals[1], nz = raw.normals[2];
      const nVec = new THREE.Vector3(nx, ny, nz).normalize();
      if (nVec.z > 0) nVec.negate(); // face backwards toward cockpit driver eye
      lcdQuat.setFromUnitVectors(new THREE.Vector3(0, 0, 1), nVec);
    }
  }

  // Create shared thin Pirelli sidewall ring geometries once
  if (!sharedFrontStripeGeo) {
    sharedFrontStripeGeo = new THREE.TorusGeometry(frontWheelRadius * 0.73, 0.011, 8, 40);
    sharedFrontStripeGeo.rotateY(Math.PI / 2);
  }
  if (!sharedRearStripeGeo) {
    sharedRearStripeGeo = new THREE.TorusGeometry(rearWheelRadius * 0.73, 0.011, 8, 40);
    sharedRearStripeGeo.rotateY(Math.PI / 2);
  }

  // Create articulated scene hierarchy
  const root = new THREE.Group();
  root.name = 'rb22_rigged_root';

  const chassisGroup = new THREE.Group();
  chassisGroup.name = 'chassis';
  root.add(chassisGroup);

  const steerFL = new THREE.Group();
  steerFL.name = 'steer_fl';
  steerFL.position.copy(wheelCenters.fl);
  root.add(steerFL);

  const steerFR = new THREE.Group();
  steerFR.name = 'steer_fr';
  steerFR.position.copy(wheelCenters.fr);
  root.add(steerFR);

  const camberFL = new THREE.Group();
  camberFL.name = 'camber_fl';
  camberFL.rotation.z = wheelCamberRad.fl;
  steerFL.add(camberFL);

  const camberFR = new THREE.Group();
  camberFR.name = 'camber_fr';
  camberFR.rotation.z = wheelCamberRad.fr;
  steerFR.add(camberFR);

  const camberRL = new THREE.Group();
  camberRL.name = 'camber_rl';
  camberRL.position.copy(wheelCenters.rl);
  camberRL.rotation.z = wheelCamberRad.rl;
  root.add(camberRL);

  const camberRR = new THREE.Group();
  camberRR.name = 'camber_rr';
  camberRR.position.copy(wheelCenters.rr);
  camberRR.rotation.z = wheelCamberRad.rr;
  root.add(camberRR);

  const wheelFL = new THREE.Group();
  wheelFL.name = 'wheel_fl';
  camberFL.add(wheelFL);

  const wheelFR = new THREE.Group();
  wheelFR.name = 'wheel_fr';
  camberFR.add(wheelFR);

  const wheelRL = new THREE.Group();
  wheelRL.name = 'wheel_rl';
  camberRL.add(wheelRL);

  const wheelRR = new THREE.Group();
  wheelRR.name = 'wheel_rr';
  camberRR.add(wheelRR);

  const steeringWheelGroup = new THREE.Group();
  steeringWheelGroup.name = 'steering_wheel';
  steeringWheelGroup.position.copy(swPivot);
  root.add(steeringWheelGroup);

  const rearFlapPivot = new THREE.Vector3(0, 0.89, rearFlapZ - 0.11);
  const rearWingFlap = new THREE.Group();
  rearWingFlap.name = 'rear_wing_flap';
  rearWingFlap.position.copy(rearFlapPivot);
  root.add(rearWingFlap);

  const fwPivotL = new THREE.Vector3(0.32, 0.16, frontWingZ + 0.05);
  const fwPivotR = new THREE.Vector3(-0.32, 0.16, frontWingZ + 0.05);
  const frontWingL = new THREE.Group();
  frontWingL.name = 'front_wing_l';
  frontWingL.position.copy(fwPivotL);
  root.add(frontWingL);

  const frontWingR = new THREE.Group();
  frontWingR.name = 'front_wing_r';
  frontWingR.position.copy(fwPivotR);
  root.add(frontWingR);

  const rwePivotL = new THREE.Vector3(0.49, 0.62, rearWingZ - 0.18);
  const rwePivotR = new THREE.Vector3(-0.49, 0.62, rearWingZ - 0.18);
  const rearEndplateL = new THREE.Group();
  rearEndplateL.name = 'rear_endplate_l';
  rearEndplateL.position.copy(rwePivotL);
  root.add(rearEndplateL);

  const rearEndplateR = new THREE.Group();
  rearEndplateR.name = 'rear_endplate_r';
  rearEndplateR.position.copy(rwePivotR);
  root.add(rearEndplateR);

  const mirrorL = new THREE.Group();
  mirrorL.name = 'mirror_l';
  root.add(mirrorL);

  const mirrorR = new THREE.Group();
  mirrorR.name = 'mirror_r';
  root.add(mirrorR);

  const wheelGroups: Record<QuadKey, THREE.Group> = {
    fl: wheelFL,
    fr: wheelFR,
    rl: wheelRL,
    rr: wheelRR,
  };
  const discParents: Record<QuadKey, THREE.Group> = {
    fl: camberFL,
    fr: camberFR,
    rl: camberRL,
    rr: camberRR,
  };

  // Pass 4: split triangles into the exact articulated node groups
  const frontDiscIdx = new Set<number>();

  for (const raw of extracted) {
    const p = raw.positions;

    // 4a. Wheels & brake discs (un-rotated by -wheelCamberRad so rotation.x spins dead-true!)
    if (raw.matKind === 'tire' || raw.matKind === 'wheel_hub' || raw.matKind === 'disc') {
      const buckets: Record<QuadKey, number[]> = { fl: [], fr: [], rl: [], rr: [] };
      for (let t = 0; t < raw.triCount; t++) {
        const o = t * 9;
        const cx = (p[o] + p[o + 3] + p[o + 6]) / 3;
        const cz = (p[o + 2] + p[o + 5] + p[o + 8]) / 3;
        const key: QuadKey = cz >= 0 ? (cx >= 0 ? 'fl' : 'fr') : (cx >= 0 ? 'rl' : 'rr');
        buckets[key].push(t);
      }
      (['fl', 'fr', 'rl', 'rr'] as QuadKey[]).forEach((k) => {
        const idxs = buckets[k];
        if (!idxs.length) return;
        const wc = wheelCenters[k];
        const geo = buildGeometrySubset(raw, idxs, wc.x, wc.y, wc.z, -wheelCamberRad[k]);
        if (!geo) return;
        const suffix = raw.matKind === 'disc' ? `disc_${k}` : `wheel_${k}_${raw.matKind}`;
        const m = makeMesh(geo, raw.material, suffix);
        m.userData.rb22MatKind = raw.matKind;
        m.userData.rb22WheelQuad = k;
        if (raw.matKind === 'disc') {
          discParents[k].add(m);
          if (k === 'fl' || k === 'fr') frontDiscIdx.add(m.id);
        } else {
          wheelGroups[k].add(m);
        }
      });
      continue;
    }

    // 4b. Steering wheel assembly (only meshes located in the cockpit steering zone)
    const isSteeringAssembly =
      raw.matKind === 'steering' ||
      raw.matKind === 'lcd' ||
      (raw.cz > 0.56 && raw.cz < 0.88 && raw.cy > 0.50 && raw.cy < 0.78 && Math.abs(raw.maxX - raw.minX) < 0.36);

    if (isSteeringAssembly) {
      const idxs = Array.from({ length: raw.triCount }, (_, i) => i);
      const geo = buildGeometrySubset(raw, idxs, swPivot.x, swPivot.y, swPivot.z);
      if (geo) {
        const m = makeMesh(geo, raw.material, `sw_${raw.name}`);
        m.userData.rb22MatKind = raw.matKind;
        steeringWheelGroup.add(m);
      }
      continue;
    }

    // 4c. Rear mirror glass split left/right for live mirror rendering
    if (raw.matKind === 'mirror') {
      const leftIdx: number[] = [];
      const rightIdx: number[] = [];
      for (let t = 0; t < raw.triCount; t++) {
        const o = t * 9;
        const cx = (p[o] + p[o + 3] + p[o + 6]) / 3;
        if (cx >= 0) leftIdx.push(t);
        else rightIdx.push(t);
      }
      const lGeo = buildGeometrySubset(raw, leftIdx);
      if (lGeo) {
        const lm = makeMesh(lGeo, raw.material, 'mirror_glass_l');
        lm.userData.rb22MatKind = 'mirror';
        mirrorL.add(lm);
      }
      const rGeo = buildGeometrySubset(raw, rightIdx);
      if (rGeo) {
        const rm = makeMesh(rGeo, raw.material, 'mirror_glass_r');
        rm.userData.rb22MatKind = 'mirror';
        mirrorR.add(rm);
      }
      continue;
    }

    // 4d. Rear rain/ERS strobe light stays whole on chassis
    if (raw.matKind === 'rear_light') {
      const idxs = Array.from({ length: raw.triCount }, (_, i) => i);
      const geo = buildGeometrySubset(raw, idxs);
      if (geo) {
        const m = makeMesh(geo, raw.material, 'rear_light');
        m.userData.rb22MatKind = 'rear_light';
        chassisGroup.add(m);
      }
      continue;
    }

    // 4e. Aero body split: rear DRS flap, rear endplates L/R, front wing L/R, and chassis
    const canSplitAero =
      raw.matKind === 'paint' ||
      raw.matKind === 'carbon' ||
      raw.matKind === 'detail' ||
      raw.matKind === 'decals' ||
      raw.matKind === 'secondary' ||
      raw.matKind === 'other';

    if (!canSplitAero) {
      const idxs = Array.from({ length: raw.triCount }, (_, i) => i);
      const geo = buildGeometrySubset(raw, idxs);
      if (geo) {
        const m = makeMesh(geo, raw.material, `body_${raw.name}`);
        m.userData.rb22MatKind = raw.matKind;
        chassisGroup.add(m);
      }
      continue;
    }

    const bFlap: number[] = [];
    const bRweL: number[] = [];
    const bRweR: number[] = [];
    const bFwL: number[] = [];
    const bFwR: number[] = [];
    const bBody: number[] = [];

    for (let t = 0; t < raw.triCount; t++) {
      const o = t * 9;
      const cx = (p[o] + p[o + 3] + p[o + 6]) / 3;
      const cy = (p[o + 1] + p[o + 4] + p[o + 7]) / 3;
      const cz = (p[o + 2] + p[o + 5] + p[o + 8]) / 3;

      if (cz < rearWingZ && cy > 0.36 && Math.abs(cx) > rearEndplateX) {
        if (cx >= 0) bRweL.push(t);
        else bRweR.push(t);
      } else if (cz < rearFlapZ && cy > rearFlapY && Math.abs(cx) <= rearEndplateX) {
        bFlap.push(t);
      } else if (cz > frontWingZ && cy < frontWingMaxY && Math.abs(cx) > 0.14) {
        if (cx >= 0) bFwL.push(t);
        else bFwR.push(t);
      } else {
        bBody.push(t);
      }
    }

    const addPart = (idxs: number[], parent: THREE.Group, px: number, py: number, pz: number, label: string) => {
      const geo = buildGeometrySubset(raw, idxs, px, py, pz);
      if (!geo) return;
      const m = makeMesh(geo, raw.material, `${label}_${raw.name}`);
      m.userData.rb22MatKind = raw.matKind;
      parent.add(m);
    };

    addPart(bFlap, rearWingFlap, rearFlapPivot.x, rearFlapPivot.y, rearFlapPivot.z, 'rw_flap');
    addPart(bRweL, rearEndplateL, rwePivotL.x, rwePivotL.y, rwePivotL.z, 'rw_ep_l');
    addPart(bRweR, rearEndplateR, rwePivotR.x, rwePivotR.y, rwePivotR.z, 'rw_ep_r');
    addPart(bFwL, frontWingL, fwPivotL.x, fwPivotL.y, fwPivotL.z, 'fw_l');
    addPart(bFwR, frontWingR, fwPivotR.x, fwPivotR.y, fwPivotR.z, 'fw_r');
    addPart(bBody, chassisGroup, 0, 0, 0, 'chassis');
  }

  // Attach subtle outer-sidewall compound stripe ring markers inside all 4 spinning wheel groups
  const placeholderRingMat = new THREE.MeshStandardMaterial({ color: COMPOUND_COLOR.soft, roughness: 0.48, metalness: 0.08 });
  const frontOffsetX = Math.max(0.14, wheelLocalOuterX.fl - 0.008);
  const rearOffsetX = Math.max(0.16, wheelLocalOuterX.rl - 0.008);

  const addCompoundRing = (parent: THREE.Group, geo: THREE.TorusGeometry, xOffset: number, label: string) => {
    const ring = new THREE.Mesh(geo, placeholderRingMat);
    ring.name = label;
    ring.position.set(xOffset, 0, 0);
    ring.userData.isCompoundRing = true;
    parent.add(ring);
  };
  addCompoundRing(wheelFL, sharedFrontStripeGeo, frontOffsetX, 'compound_ring_fl');
  addCompoundRing(wheelFR, sharedFrontStripeGeo, -frontOffsetX, 'compound_ring_fr');
  addCompoundRing(wheelRL, sharedRearStripeGeo, rearOffsetX, 'compound_ring_rl');
  addCompoundRing(wheelRR, sharedRearStripeGeo, -rearOffsetX, 'compound_ring_rr');

  const localLcdOffset = lcdLocalPos
    ? lcdLocalPos.clone().sub(swPivot).add(new THREE.Vector3(0, 0, -0.0035))
    : null;

  return {
    scene: root,
    lcdLocalPos: localLcdOffset,
    lcdSize,
    lcdQuat,
    frontDiscIdx,
  };
}

/**
 * Loads and rigs the uploaded rb22.glb ONCE using MeshoptDecoder, caching the
 * shared articulated template so all 28 cars share GPU buffers and WebP textures.
 */
export function preloadRB22Model(): Promise<BuiltRB22Template | null> {
  if (cachedTemplate) return Promise.resolve(cachedTemplate);
  if (loadPromise) return loadPromise;

  const url = resolveRB22Url();
  loadPromise = (async (): Promise<BuiltRB22Template | null> => {
    try {
      const probe = await fetch(url, { method: 'HEAD' });
      if (!probe.ok) return null;
      const ct = probe.headers.get('content-type') || '';
      if (ct.includes('text/html')) return null;
    } catch {
      return null;
    }

    try {
      await MeshoptDecoder.ready;
    } catch (err) {
      console.warn('[RB22Loader] MeshoptDecoder init failed:', err);
      return null;
    }

    const loader = new GLTFLoader();
    loader.setMeshoptDecoder(MeshoptDecoder);

    const gltf = await new Promise<GLTF | null>((resolve) => {
      loader.load(
        url,
        (loaded) => resolve(loaded),
        undefined,
        (err) => {
          console.warn('[RB22Loader] Failed to load rb22.glb:', err);
          resolve(null);
        }
      );
    });

    if (!gltf) return null;
    try {
      const template = buildRiggedTemplateFromGltf(gltf);
      cachedTemplate = template;
      return template;
    } catch (err) {
      console.warn('[RB22Loader] Failed to rig rb22.glb:', err);
      return null;
    }
  })();

  return loadPromise;
}

export function getCachedRB22(): BuiltRB22Template | null {
  return cachedTemplate;
}

/**
 * Instantiates a lightweight clone of the rigged rb22.glb with full team/custom
 * livery support, Pirelli compound stripes, HDR rear rain light & brake discs,
 * and an optional live cockpit digital LCD screen for hero cars.
 */
export function createRB22InstanceFromGltf(
  template: BuiltRB22Template,
  team: TeamInfo,
  castShadow: boolean,
  receiveShadow: boolean,
  options?: {
    isHero?: boolean;
    compound?: TireCompound;
    maxAnisotropy?: number;
  }
): RB22CarInstance {
  const root = new THREE.Group();
  const model = template.scene.clone(true);
  root.add(model);

  const primaryColor = new THREE.Color(team.primaryColor);
  const secondaryColor = new THREE.Color(team.secondaryColor);
  const accentColor = new THREE.Color(team.accentColor);
  const useAuthenticRedBull = team.id === 'redbull' && !team.isCustomLivery;
  const isMatte = team.chassisStyle === 'matte';
  const isMetallic = team.chassisStyle === 'metallic';

  const clonedMaterials: THREE.Material[] = [];
  const rearLightMats: THREE.MeshPhysicalMaterial[] = [];
  const brakeDiscMats: THREE.MeshPhysicalMaterial[] = [];
  const mirrorGlassMeshes: THREE.Mesh[] = [];
  const matCache = new Map<THREE.Material, THREE.Material>();

  // Per-car Pirelli tire compound sidewall stripe material
  const tireCompoundMat = new THREE.MeshStandardMaterial({
    color: COMPOUND_COLOR[options?.compound ?? 'soft'],
    roughness: 0.45,
    metalness: 0.08,
  });
  clonedMaterials.push(tireCompoundMat);

  const getSharedPhysical = (orig: THREE.MeshStandardMaterial): THREE.MeshPhysicalMaterial => {
    const cached = physicalBaseCache.get(orig);
    if (cached) return cached;

    const kind = classifyMaterial(orig.name || '');
    let built: THREE.MeshPhysicalMaterial;

    if (kind === 'paint' || kind === 'secondary' || kind === 'detail') {
      built = upgradeToPhysicalMaterial(orig, {
        clearcoat: isMatte ? 0.25 : 1.0,
        clearcoatRoughness: isMatte ? 0.34 : 0.08,
        envMapIntensity: 1.55,
        ior: 1.54,
      });
    } else if (kind === 'carbon') {
      built = upgradeToPhysicalMaterial(orig, {
        clearcoat: 0.48,
        clearcoatRoughness: 0.26,
        envMapIntensity: 1.18,
        ior: 1.5,
      });
    } else if (kind === 'mirror') {
      built = upgradeToPhysicalMaterial(orig, {
        overrideColor: new THREE.Color(0xdde8f5),
        clearMap: true,
        roughness: 0.04,
        metalness: 1.0,
        clearcoat: 1.0,
        clearcoatRoughness: 0.02,
        envMapIntensity: 2.1,
        ior: 1.6,
      });
    } else if (kind === 'glass') {
      built = upgradeToPhysicalMaterial(orig, {
        clearcoat: 1.0,
        clearcoatRoughness: 0.03,
        roughness: Math.min(orig.roughness, 0.08),
        envMapIntensity: 1.9,
        ior: 1.56,
      });
    } else if (kind === 'tire') {
      built = upgradeToPhysicalMaterial(orig, {
        clearcoat: 0.0,
        roughness: Math.max(orig.roughness, 0.82),
        metalness: 0.0,
        envMapIntensity: 0.55,
      });
    } else if (kind === 'metal' || kind === 'wheel_hub') {
      built = upgradeToPhysicalMaterial(orig, {
        clearcoat: 0.22,
        clearcoatRoughness: 0.22,
        envMapIntensity: 1.48,
      });
    } else {
      built = upgradeToPhysicalMaterial(orig, {
        clearcoat: 0.5,
        clearcoatRoughness: 0.18,
        envMapIntensity: 1.28,
      });
    }

    physicalBaseCache.set(orig, built);
    return built;
  };

  model.traverse((obj) => {
    if (!(obj as THREE.Mesh).isMesh) return;
    const mesh = obj as THREE.Mesh;

    // Bind live tire compound ring material
    if (mesh.userData.isCompoundRing) {
      mesh.material = tireCompoundMat;
      mesh.castShadow = false;
      mesh.receiveShadow = receiveShadow;
      return;
    }

    const kind = (mesh.userData.rb22MatKind as MaterialKind | undefined) ??
      classifyMaterial(((Array.isArray(mesh.material) ? mesh.material[0] : mesh.material)?.name) || '');

    // Hide Red Bull sponsor decals and #3 number on rival teams & custom liveries
    if (!useAuthenticRedBull && (kind === 'decals' || kind === 'number')) {
      mesh.visible = false;
      return;
    }

    mesh.castShadow = castShadow;
    mesh.receiveShadow = receiveShadow;

    if (kind === 'mirror') {
      mirrorGlassMeshes.push(mesh);
    }

    const handleMat = (orig: THREE.Material): THREE.Material => {
      if (matCache.has(orig)) return matCache.get(orig)!;
      if (!(orig instanceof THREE.MeshStandardMaterial)) return orig;

      // Per-car HDR rear rain / ERS strobe light
      if (kind === 'rear_light') {
        const cloned = upgradeToPhysicalMaterial(orig, {
          clearcoat: 1.0,
          clearcoatRoughness: 0.05,
          roughness: 0.12,
          envMapIntensity: 1.4,
        });
        cloned.emissive = new THREE.Color(0x000000);
        cloned.emissiveIntensity = 0;
        cloned.toneMapped = false;
        clonedMaterials.push(cloned);
        rearLightMats.push(cloned);
        matCache.set(orig, cloned);
        return cloned;
      }

      // Per-car glowing carbon brake discs under heavy braking
      if (kind === 'disc') {
        const cloned = upgradeToPhysicalMaterial(orig, {
          clearcoat: 0.0,
          roughness: 0.55,
          metalness: 0.45,
          envMapIntensity: 0.9,
        });
        cloned.emissive = new THREE.Color(0xff3d00);
        cloned.emissiveIntensity = 0;
        cloned.toneMapped = false;
        clonedMaterials.push(cloned);
        brakeDiscMats.push(cloned);
        matCache.set(orig, cloned);
        return cloned;
      }

      // Authentic Oracle Red Bull Racing preserves all original WebP livery textures & decals
      if (useAuthenticRedBull) {
        const sharedPhys = getSharedPhysical(orig);
        matCache.set(orig, sharedPhys);
        return sharedPhys;
      }

      // Rival team or Player Custom Livery (supports matte / gloss / metallic clearcoat!)
      if (kind === 'paint') {
        const cloned = upgradeToPhysicalMaterial(orig, {
          overrideColor: primaryColor,
          clearMap: true,
          roughness: isMatte ? 0.52 : isMetallic ? 0.26 : 0.18,
          metalness: isMetallic ? 0.74 : 0.16,
          clearcoat: isMatte ? 0.24 : 1.0,
          clearcoatRoughness: isMatte ? 0.36 : 0.08,
          envMapIntensity: isMetallic ? 1.85 : isMatte ? 1.1 : 1.62,
          ior: 1.54,
        });
        clonedMaterials.push(cloned);
        matCache.set(orig, cloned);
        return cloned;
      }

      if (kind === 'secondary') {
        const cloned = upgradeToPhysicalMaterial(orig, {
          overrideColor: accentColor,
          clearMap: true,
          roughness: isMatte ? 0.46 : 0.22,
          metalness: isMetallic ? 0.55 : 0.18,
          clearcoat: isMatte ? 0.30 : 1.0,
          clearcoatRoughness: isMatte ? 0.32 : 0.09,
          envMapIntensity: 1.55,
          ior: 1.52,
        });
        clonedMaterials.push(cloned);
        matCache.set(orig, cloned);
        return cloned;
      }

      if (kind === 'detail') {
        const cloned = upgradeToPhysicalMaterial(orig, {
          overrideColor: primaryColor.clone().lerp(secondaryColor, 0.58),
          clearMap: true,
          roughness: isMatte ? 0.48 : 0.24,
          metalness: isMetallic ? 0.45 : 0.18,
          clearcoat: isMatte ? 0.28 : 0.95,
          clearcoatRoughness: isMatte ? 0.32 : 0.10,
          envMapIntensity: 1.52,
        });
        clonedMaterials.push(cloned);
        matCache.set(orig, cloned);
        return cloned;
      }

      const sharedPhys = getSharedPhysical(orig);
      matCache.set(orig, sharedPhys);
      return sharedPhys;
    };

    if (Array.isArray(mesh.material)) {
      mesh.material = mesh.material.map(handleMat);
    } else if (mesh.material) {
      mesh.material = handleMat(mesh.material);
    }
  });

  const find = (name: string): THREE.Object3D | null => model.getObjectByName(name) ?? null;
  const steeringWheel = find('steering_wheel');

  // Attach live digital cockpit LCD screen flush over the real RB22 wheel LCD face
  let steeringScreen: SteeringWheelScreen | null = null;
  let lcdGeo: THREE.PlaneGeometry | null = null;
  let lcdMat: THREE.MeshBasicMaterial | null = null;

  if (options?.isHero && steeringWheel && template.lcdLocalPos) {
    steeringScreen = new SteeringWheelScreen(options.maxAnisotropy ?? 4);
    lcdGeo = new THREE.PlaneGeometry(template.lcdSize.x, template.lcdSize.y);
    lcdMat = new THREE.MeshBasicMaterial({
      map: steeringScreen.texture,
      toneMapped: false,
    });
    const lcdMesh = new THREE.Mesh(lcdGeo, lcdMat);
    lcdMesh.name = 'rb22_live_lcd';
    lcdMesh.position.copy(template.lcdLocalPos);
    lcdMesh.quaternion.copy(template.lcdQuat);
    steeringWheel.add(lcdMesh);
    clonedMaterials.push(lcdMat);
  }

  return {
    root,
    steerFL: find('steer_fl'),
    steerFR: find('steer_fr'),
    wheelFL: find('wheel_fl'),
    wheelFR: find('wheel_fr'),
    wheelRL: find('wheel_rl'),
    wheelRR: find('wheel_rr'),
    steeringWheel,
    steeringScreen,
    rearWingFlap: find('rear_wing_flap'),
    frontWingL: find('front_wing_l'),
    frontWingR: find('front_wing_r'),
    rearEndplateL: find('rear_endplate_l'),
    rearEndplateR: find('rear_endplate_r'),
    mirrorL: find('mirror_l'),
    mirrorR: find('mirror_r'),
    mirrorGlassMeshes,
    brakeDiscMats,
    rearLightMats,
    tireCompoundMat,
    clonedMaterials,
    dispose: () => {
      steeringScreen?.dispose();
      lcdGeo?.dispose();
      for (const m of clonedMaterials) m.dispose();
    },
  };
}

export async function instantiateRB22Rig(
  team: TeamInfo,
  castShadow: boolean,
  receiveShadow: boolean,
  options?: {
    isHero?: boolean;
    compound?: TireCompound;
    maxAnisotropy?: number;
  }
): Promise<RB22CarInstance | null> {
  const template = cachedTemplate ?? (await preloadRB22Model());
  if (!template) return null;
  return createRB22InstanceFromGltf(template, team, castShadow, receiveShadow, options);
}
