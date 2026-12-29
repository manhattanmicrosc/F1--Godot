import * as THREE from 'three';
import { buildTrackGeometry } from './trackBuilder';
import { TRACK_SURFACE_Y, TrackData } from './tracks';
import {
  createCrowdTexture,
  createGroundTexture,
} from './textures';
import { QualityPreset, TrackDefinition, WeatherPreset } from './types';
import { resolveWeatherAtmosphere, WeatherAtmosphere } from './weather';

export interface EnvironmentRig {
  group: THREE.Group;
  startLights: THREE.MeshBasicMaterial[]; // 5 FIA red start light pods
  ferrisWheel: THREE.Group | null;
  applyWeather?: (atmosphere: WeatherAtmosphere) => void;
  updateSunDirection?: (elevDeg: number, azDeg: number) => void;
  updateSky?: (dt: number) => void;
  updateChunks?: (camX: number, camZ: number, cullRadius: number) => void;
  drivableMeshes?: THREE.Object3D[];
  dispose: () => void;
}

function seededRand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/**
 * Checks whether an oriented rectangular footprint (halfW x halfL) at (cx, cz)
 * maintains at least `minClearance` meters from every point along the track & pit lane.
 */
function isFootprintClearOfRoad(
  track: TrackData,
  cx: number,
  cz: number,
  yaw: number,
  halfW: number,
  halfL: number,
  minClearance: number
): boolean {
  const n = track.sampleCount;
  const sinY = Math.sin(yaw);
  const cosY = Math.cos(yaw);
  const pitPad = 14.5;
  const maxReach = Math.hypot(halfW, halfL) + minClearance + pitPad;
  const maxReachSq = maxReach * maxReach;

  for (let i = 0; i < n; i++) {
    const px = track.posX[i];
    const pz = track.posZ[i];
    const dx = px - cx;
    const dz = pz - cz;
    if (dx * dx + dz * dz > maxReachSq) continue;

    const localX = Math.abs(dx * cosY - dz * sinY);
    const localZ = Math.abs(dx * sinY + dz * cosY);
    if (localX < halfW + minClearance && localZ < halfL + minClearance) {
      return false;
    }

    // Also keep every building completely clear of the working pit lane asphalt
    if (track.isPitActive[i] === 1) {
      const pOff = track.pitOffset[i];
      const pdx = px + track.flatNormX[i] * pOff - cx;
      const pdz = pz + track.flatNormZ[i] * pOff - cz;
      const pLocalX = Math.abs(pdx * cosY - pdz * sinY);
      const pLocalZ = Math.abs(pdx * sinY + pdz * cosY);
      if (pLocalX < halfW + 6.5 && pLocalZ < halfL + 6.5) {
        return false;
      }
    }
  }
  return true;
}

/**
 * Helper to check if a circular/point position (x, z) keeps `minDist` meters clear
 * of every track spline sample AND pit lane centerline.
 */
function isPointClearOfRoadAndPit(
  track: TrackData,
  x: number,
  z: number,
  minDist: number
): boolean {
  const n = track.sampleCount;
  const minDistSq = minDist * minDist;
  for (let k = 0; k < n; k++) {
    const dx = x - track.posX[k];
    const dz = z - track.posZ[k];
    if (dx * dx + dz * dz < minDistSq) return false;
    if (track.isPitActive[k] === 1) {
      const pOff = track.pitOffset[k];
      const pdx = x - (track.posX[k] + track.flatNormX[k] * pOff);
      const pdz = z - (track.posZ[k] + track.flatNormZ[k] * pOff);
      if (pdx * pdx + pdz * pdz < minDistSq * 0.72) return false;
    }
  }
  return true;
}

/* -------------------------------------------------------------------------- */
/*  Self-contained procedural textures (zero external dependencies)            */
/* -------------------------------------------------------------------------- */

function finalizeTexture(
  canvas: HTMLCanvasElement,
  maxAnisotropy: number,
  srgb: boolean,
  repeatX = 1,
  repeatY = 1
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(maxAnisotropy || 4, 8);
  tex.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Coastal villa architectural facade with recessed windows & shutters */
function createVillaFacadeTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#ece6dc';
  ctx.fillRect(0, 0, 256, 256);

  for (let row = 0; row < 4; row++) {
    const y0 = row * 64;
    ctx.fillStyle = 'rgba(0,0,0,0.08)';
    ctx.fillRect(0, y0, 256, 4);
    ctx.fillStyle = 'rgba(255,255,255,0.22)';
    ctx.fillRect(0, y0 + 4, 256, 3);

    for (let col = 0; col < 4; col++) {
      const wx = 18 + col * 60;
      const wy = y0 + 18;
      ctx.fillStyle = '#1e2c3a';
      ctx.fillRect(wx, wy, 28, 32);
      ctx.fillStyle = 'rgba(180, 210, 235, 0.25)';
      ctx.fillRect(wx + 2, wy + 2, 10, 26);
      ctx.fillStyle = '#53625a';
      ctx.fillRect(wx - 7, wy, 6, 32);
      ctx.fillRect(wx + 29, wy, 6, 32);
      ctx.fillStyle = '#2d333b';
      ctx.fillRect(wx - 4, wy + 31, 36, 4);
    }
  }
  return finalizeTexture(c, maxAnisotropy, true);
}

/* -------------------------------------------------------------------------- */
/*  Organic geometry helpers                                                  */
/* -------------------------------------------------------------------------- */

/** Procedural vertical striated tree bark texture (SRGBColorSpace) */
function createBarkTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#4a3728';
  ctx.fillRect(0, 0, 128, 256);

  for (let i = 0; i < 64; i++) {
    const x = seededRand(i * 1.91) * 128;
    const w = 1.5 + seededRand(i * 3.17) * 4.5;
    const shade = seededRand(i * 5.23);
    ctx.fillStyle =
      shade > 0.62 ? 'rgba(96,74,56,0.55)' : shade < 0.32 ? 'rgba(36,24,16,0.65)' : 'rgba(62,46,34,0.45)';
    ctx.fillRect(x, 0, w, 256);
    for (let j = 0; j < 6; j++) {
      const y = seededRand(i * 7.1 + j * 11.3) * 256;
      const h = 14 + seededRand(i * 2.3 + j * 4.9) * 34;
      ctx.fillStyle = j % 2 === 0 ? 'rgba(24,16,10,0.55)' : 'rgba(110,88,68,0.28)';
      ctx.fillRect(x + (seededRand(j * 9.7) - 0.5) * 2, y, 1.5, h);
    }
  }
  return finalizeTexture(c, maxAnisotropy, true, 1, 2);
}

/** Procedural alpha-cutout leaf cluster / pine bough texture for Near foliage cards */
function createLeafClusterTexture(maxAnisotropy: number, isPine: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  if (isPine) {
    // Layered evergreen needle sprays radiating from center
    for (let s = 0; s < 14; s++) {
      const ang = (s / 14) * Math.PI * 2 + (seededRand(s * 3.1) - 0.5) * 0.25;
      const len = 56 + seededRand(s * 7.3) * 58;
      ctx.save();
      ctx.translate(128, 132);
      ctx.rotate(ang);
      const count = 26;
      for (let i = 0; i < count; i++) {
        const t = i / count;
        const spread = (1 - t * 0.72) * 34;
        const r = Math.floor(110 + t * 55 + seededRand(s * 11 + i) * 30);
        const g = Math.floor(148 + t * 62 + seededRand(s * 17 + i) * 34);
        const b = Math.floor(96 + t * 40 + seededRand(s * 19 + i) * 22);
        ctx.strokeStyle = `rgb(${r},${g},${b})`;
        ctx.lineWidth = 4.2;
        ctx.beginPath();
        ctx.moveTo(t * len * 0.85, 0);
        ctx.lineTo(t * len + 16, spread);
        ctx.moveTo(t * len * 0.85, 0);
        ctx.lineTo(t * len + 16, -spread);
        ctx.stroke();
      }
      ctx.restore();
    }
    // Dense opaque core so alphaTest: 0.5 keeps lush interior silhouette
    for (let k = 0; k < 48; k++) {
      const a = seededRand(k * 4.7) * Math.PI * 2;
      const rad = seededRand(k * 8.1) * 54;
      const lx = 128 + Math.cos(a) * rad;
      const ly = 128 + Math.sin(a) * rad;
      const v = Math.floor(125 + seededRand(k * 2.9) * 85);
      ctx.fillStyle = `rgb(${Math.floor(v * 0.78)},${v},${Math.floor(v * 0.68)})`;
      ctx.beginPath();
      ctx.ellipse(lx, ly, 16, 9, a, 0, Math.PI * 2);
      ctx.fill();
    }
  } else {
    // Broadleaf sunlit foliage cluster built from overlapping opaque leaves
    const leafCount = 145;
    for (let i = 0; i < leafCount; i++) {
      const a = seededRand(i * 3.71) * Math.PI * 2;
      const r = Math.pow(seededRand(i * 5.13), 0.62) * 98;
      const lx = 128 + Math.cos(a) * r;
      const ly = 128 + Math.sin(a) * r;
      const rot = seededRand(i * 9.37) * Math.PI * 2;
      const rx = 11 + seededRand(i * 2.41) * 14;
      const ry = 7 + seededRand(i * 6.89) * 10;
      const lum = 0.66 + (1 - r / 110) * 0.28 + (seededRand(i * 11.7) - 0.5) * 0.22;
      const cr = Math.min(255, Math.max(85, Math.floor(178 * lum)));
      const cg = Math.min(255, Math.max(110, Math.floor(216 * lum)));
      const cb = Math.min(255, Math.max(70, Math.floor(148 * lum)));
      ctx.save();
      ctx.translate(lx, ly);
      ctx.rotate(rot);
      ctx.fillStyle = `rgb(${cr},${cg},${cb})`;
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(maxAnisotropy || 4, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Full alpha-cutout crossed-plane tree texture with baked crown-to-base lighting */
function createBillboardTreeTexture(maxAnisotropy: number, isPine: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  // Shaded trunk (darker at ground root, warmer upper bark)
  const trunkGrad = ctx.createLinearGradient(0, 256, 0, isPine ? 52 : 120);
  trunkGrad.addColorStop(0, '#231710');
  trunkGrad.addColorStop(0.55, '#463223');
  trunkGrad.addColorStop(1, '#5e4330');
  ctx.fillStyle = trunkGrad;
  ctx.beginPath();
  ctx.moveTo(116, 256);
  ctx.lineTo(140, 256);
  ctx.lineTo(132, isPine ? 52 : 120);
  ctx.lineTo(124, isPine ? 52 : 120);
  ctx.closePath();
  ctx.fill();

  if (isPine) {
    // Tiered conifer boughs with baked bottom-dark / crown-sunlit shading
    for (let t = 0; t < 8; t++) {
      const y = 26 + t * 24;
      const halfW = 16 + t * 14.0;
      const baseLum = 0.44 + (1 - t / 8) * 0.62;
      const r = Math.min(255, Math.floor(86 * baseLum));
      const g = Math.min(255, Math.floor(142 * baseLum));
      const b = Math.min(255, Math.floor(78 * baseLum));

      const boughGrad = ctx.createLinearGradient(0, y - 24, 0, y + 26);
      boughGrad.addColorStop(0, `rgb(${Math.min(255, Math.floor(r * 1.28))},${Math.min(255, Math.floor(g * 1.24))},${Math.min(255, Math.floor(b * 1.12))})`);
      boughGrad.addColorStop(0.65, `rgb(${r},${g},${b})`);
      boughGrad.addColorStop(1, `rgb(${Math.floor(r * 0.56)},${Math.floor(g * 0.6)},${Math.floor(b * 0.58)})`);

      ctx.fillStyle = boughGrad;
      ctx.beginPath();
      ctx.moveTo(128, y - 24);
      ctx.lineTo(128 + halfW, y + 18);
      ctx.lineTo(128 + halfW * 0.45, y + 12);
      ctx.lineTo(128, y + 26);
      ctx.lineTo(128 - halfW * 0.45, y + 12);
      ctx.lineTo(128 - halfW, y + 18);
      ctx.closePath();
      ctx.fill();
    }
  } else {
    // Broadleaf multi-lobe canopy with dark inner shadow & sunlit upper crown
    const puffs = [
      [128, 134, 56, 0.56],
      [88, 118, 48, 0.68],
      [168, 118, 48, 0.72],
      [128, 92, 58, 0.88],
      [104, 68, 42, 1.02],
      [150, 68, 42, 1.06],
    ];
    for (let p = 0; p < puffs.length; p++) {
      const [px, py, rad, puffLum] = puffs[p];
      for (let i = 0; i < 28; i++) {
        const a = seededRand(p * 31 + i * 3.7) * Math.PI * 2;
        const distNorm = seededRand(p * 17 + i * 5.9);
        const r = distNorm * rad * 0.82;
        const lx = px + Math.cos(a) * r;
        const ly = py + Math.sin(a) * r;
        const heightLight = 0.62 + (1 - ly / 200) * 0.52;
        const radialLight = 0.78 + distNorm * 0.28;
        const jitter = (seededRand(i * 13.1 + p) - 0.5) * 0.16;
        const lum = puffLum * heightLight * radialLight + jitter;
        ctx.fillStyle = `rgb(${Math.min(255, Math.max(20, Math.floor(112 * lum)))},${Math.min(255, Math.max(30, Math.floor(164 * lum)))},${Math.min(255, Math.max(18, Math.floor(86 * lum)))})`;
        ctx.beginPath();
        ctx.ellipse(lx, ly, 15 + seededRand(i) * 10, 11 + seededRand(i * 2) * 8, a, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = Math.min(maxAnisotropy || 4, 8);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Seamless horizon forest treeline silhouette texture for the Far (150m+) perimeter ring */
function createTreelineBackdropTexture(maxAnisotropy: number, isPine: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 1024, 128);

  const count = isPine ? 86 : 64;
  for (let i = 0; i < count; i++) {
    const cx = (i / count) * 1024 + (seededRand(i * 4.3) - 0.5) * 12;
    const h = 44 + seededRand(i * 7.9) * 68;
    const w = isPine ? 14 + seededRand(i * 2.1) * 14 : 24 + seededRand(i * 5.7) * 26;
    const shade = 0.65 + seededRand(i * 9.3) * 0.35;
    const color = `rgb(${Math.floor(42 * shade)},${Math.floor(66 * shade)},${Math.floor(38 * shade)})`;
    ctx.fillStyle = color;

    const drawTree = (ox: number) => {
      if (isPine) {
        ctx.beginPath();
        ctx.moveTo(ox, 128 - h);
        ctx.lineTo(ox + w, 128);
        ctx.lineTo(ox - w, 128);
        ctx.closePath();
        ctx.fill();
      } else {
        ctx.beginPath();
        ctx.ellipse(ox, 128 - h * 0.56, w, h * 0.56, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillRect(ox - w * 0.9, 128 - h * 0.35, w * 1.8, h * 0.4);
      }
    };
    drawTree(cx);
    if (cx < 40) drawTree(cx + 1024);
    if (cx > 984) drawTree(cx - 1024);
  }
  // Solid base strip so terrain horizon never leaves a gap
  ctx.fillStyle = '#243a21';
  ctx.fillRect(0, 114, 1024, 14);
  return finalizeTexture(c, maxAnisotropy, true, 16, 1);
}

/**
 * Merges a cluster of crossed alpha-tested foliage cards with OUTWARD-POINTING
 * SPHERICAL VERTEX NORMALS so near trees look soft, rounded, and naturally lit.
 */
function createFoliageCardClusterGeometry(isPine: boolean): THREE.BufferGeometry {
  const cardDefs: Array<{ rx: number; ry: number; rz: number; y: number; w: number; h: number }> = isPine
    ? [
        { rx: 0.12, ry: 0.0, rz: 0.0, y: -1.6, w: 7.4, h: 6.2 },
        { rx: -0.10, ry: Math.PI / 3, rz: 0.06, y: -1.4, w: 7.4, h: 6.2 },
        { rx: 0.08, ry: (Math.PI * 2) / 3, rz: -0.05, y: -1.2, w: 7.2, h: 6.0 },
        { rx: 0.20, ry: 0.5, rz: 0.0, y: 1.5, w: 5.4, h: 5.4 },
        { rx: -0.18, ry: 2.1, rz: 0.08, y: 1.7, w: 5.2, h: 5.2 },
        { rx: 0.08, ry: 3.7, rz: -0.06, y: 3.6, w: 3.6, h: 4.0 },
      ]
    : [
        { rx: 0.18, ry: 0.0, rz: 0.0, y: 0.0, w: 8.6, h: 7.2 },
        { rx: -0.14, ry: Math.PI / 3, rz: 0.12, y: 0.3, w: 8.4, h: 7.0 },
        { rx: 0.12, ry: (Math.PI * 2) / 3, rz: -0.14, y: 0.1, w: 8.4, h: 7.0 },
        { rx: Math.PI * 0.44, ry: 0.35, rz: 0.0, y: 1.4, w: 7.4, h: 7.4 },
        { rx: -Math.PI * 0.36, ry: 1.85, rz: 0.1, y: 0.9, w: 7.2, h: 7.0 },
        { rx: 0.06, ry: 1.05, rz: -0.18, y: -0.6, w: 7.6, h: 6.0 },
      ];

  const vertsPerCard = 4;
  const positions = new Float32Array(cardDefs.length * vertsPerCard * 3);
  const normals = new Float32Array(cardDefs.length * vertsPerCard * 3);
  const uvs = new Float32Array(cardDefs.length * vertsPerCard * 2);
  const indices: number[] = [];

  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();

  for (let c = 0; c < cardDefs.length; c++) {
    const def = cardDefs[c];
    e.set(def.rx, def.ry, def.rz);
    q.setFromEuler(e);

    const hw = def.w * 0.5;
    const hh = def.h * 0.5;
    const corners: Array<[number, number, number, number]> = [
      [-hw, -hh, 0, 0],
      [hw, -hh, 1, 0],
      [hw, hh, 1, 1],
      [-hw, hh, 0, 1],
    ];
    const baseV = c * vertsPerCard;
    for (let i = 0; i < 4; i++) {
      const [cx, cy, u, vv] = corners[i];
      v.set(cx, cy, 0).applyQuaternion(q);
      v.y += def.y;
      const vi = (baseV + i) * 3;
      positions[vi] = v.x;
      positions[vi + 1] = v.y;
      positions[vi + 2] = v.z;

      // Outward-pointing spherical normal biased slightly upward for soft sky/sun wrapping
      n.set(v.x, v.y + 1.8, v.z).normalize();
      normals[vi] = n.x;
      normals[vi + 1] = n.y;
      normals[vi + 2] = n.z;

      const ti = (baseV + i) * 2;
      uvs[ti] = u;
      uvs[ti + 1] = vv;
    }
    indices.push(baseV, baseV + 1, baseV + 2, baseV, baseV + 2, baseV + 3);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

/** Lightweight crossed-plane billboard (2 intersecting vertical planes, base at y=0) */
function createCrossedBillboardGeometry(): THREE.BufferGeometry {
  const hw = 5.4;
  const h = 13.8;
  const positions = new Float32Array([
    // Plane A (XY)
    -hw, 0, 0,   hw, 0, 0,   hw, h, 0,   -hw, h, 0,
    // Plane B (YZ)
    0, 0, -hw,   0, 0, hw,   0, h, hw,   0, h, -hw,
  ]);
  const normals = new Float32Array([
    0, 0.85, 0.52,  0, 0.85, 0.52,  0, 0.96, 0.28,  0, 0.96, 0.28,
    0.52, 0.85, 0,  0.52, 0.85, 0,  0.28, 0.96, 0,  0.28, 0.96, 0,
  ]);
  const uvs = new Float32Array([
    0, 0, 1, 0, 1, 1, 0, 1,
    0, 0, 1, 0, 1, 1, 0, 1,
  ]);
  const indices = [0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7];
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeBoundingSphere();
  return geo;
}

function createRealisticRidgeGeometry(): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(440, 270, 32, 20);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(pos.count * 3);

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const nx = x / 220;
    const nz = z / 135;
    const falloff = Math.max(0, 1 - (nx * nx * 0.85 + nz * nz * 1.08));
    const mask = Math.pow(falloff, 1.55);

    const ridge =
      Math.abs(Math.sin(x * 0.013 + 0.6) * Math.cos(z * 0.017)) * 74 +
      Math.sin(x * 0.032 - z * 0.026) * 18 +
      Math.cos(x * 0.068 + z * 0.058) * 6;

    const h = Math.max(0, ridge * mask);
    pos.setY(i, h);

    const shade = THREE.MathUtils.clamp(0.42 + (h / 82) * 0.58, 0.40, 1.0);
    colors[i * 3] = shade * 0.93;
    colors[i * 3 + 1] = shade * 0.96;
    colors[i * 3 + 2] = shade;
  }

  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return geo;
}

/** Tapered yacht hull profile extruded smoothly */
function createYachtHullGeometry(): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(-3.4, -13.0);
  shape.lineTo(3.4, -13.0);
  shape.quadraticCurveTo(3.7, 2.0, 2.8, 8.5);
  shape.quadraticCurveTo(1.2, 13.8, 0, 15.6);
  shape.quadraticCurveTo(-1.2, 13.8, -2.8, 8.5);
  shape.quadraticCurveTo(-3.7, 2.0, -3.4, -13.0);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 2.35,
    bevelEnabled: true,
    bevelThickness: 0.22,
    bevelSize: 0.16,
    bevelSegments: 2,
    curveSegments: 10,
  });
  geo.rotateX(-Math.PI / 2);
  geo.computeVertexNormals();
  return geo;
}

/* -------------------------------------------------------------------------- */
/*  Main drop-in builder (exact original API signature)                       */
/* -------------------------------------------------------------------------- */

export function buildCircuitEnvironment(
  track: TrackData,
  maxAnisotropy: number,
  quality: QualityPreset,
  weather: WeatherPreset = 'golden'
): EnvironmentRig {
  const atmosphere = resolveWeatherAtmosphere(track.def, weather);
  const def = track.def;
  const group = new THREE.Group();
  const disposables: Array<{ dispose: () => void }> = [];
  const trackD = <T extends { dispose: () => void }>(item: T): T => {
    disposables.push(item);
    return item;
  };
  const dummy = new THREE.Object3D();
  const colorTmp = new THREE.Color();

  const sfSample = {
    x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 1, nx: 1, ny: 0, nz: 0,
    curvature: 0, bank: 0, width: def.width, s: 0, dist: 0,
  };

  /* ------------------------------------------------------------------------ */
  /* 1. Photorealistic Rayleigh + Mie Sky Dome with Volumetric Cloud Lighting */
  /* ------------------------------------------------------------------------ */
  /* 0. Track Bounding Volume & Fast O(1) Spatial Grid                        */
  /* ------------------------------------------------------------------------ */
  const n = track.sampleCount;
  let minTX = Infinity;
  let maxTX = -Infinity;
  let minTZ = Infinity;
  let maxTZ = -Infinity;
  for (let i = 0; i < n; i++) {
    const px = track.posX[i];
    const pz = track.posZ[i];
    if (px < minTX) minTX = px;
    if (px > maxTX) maxTX = px;
    if (pz < minTZ) minTZ = pz;
    if (pz > maxTZ) maxTZ = pz;
  }
  const trackCx = (minTX + maxTX) * 0.5;
  const trackCz = (minTZ + maxTZ) * 0.5;
  let trackMaxRad = 0;
  for (let i = 0; i < n; i++) {
    const r = Math.hypot(track.posX[i] - trackCx, track.posZ[i] - trackCz);
    if (r > trackMaxRad) trackMaxRad = r;
  }

  // Coarse spatial hash for fast road/pit distance queries during track build
  const gridCell = 64;
  const gridBuckets = new Map<number, number[]>();
  const bucketKey = (cx: number, cz: number) => (cx + 1024) * 2048 + (cz + 1024);
  const addBucket = (x: number, z: number, idx: number) => {
    const k = bucketKey(Math.floor(x / gridCell), Math.floor(z / gridCell));
    let arr = gridBuckets.get(k);
    if (!arr) {
      arr = [];
      gridBuckets.set(k, arr);
    }
    arr.push(idx);
  };
  for (let i = 0; i < n; i++) {
    addBucket(track.posX[i], track.posZ[i], i);
    if (track.isPitActive[i] === 1) {
      const pOff = track.pitOffset[i];
      addBucket(
        track.posX[i] + track.flatNormX[i] * pOff,
        track.posZ[i] + track.flatNormZ[i] * pOff,
        i
      );
    }
  }

  // Pre-bake a smooth seamless procedural cloud density texture once (40x faster than per-pixel FBM on Intel HD 5500)
  const cloudCanvas = document.createElement('canvas');
  cloudCanvas.width = 512;
  cloudCanvas.height = 256;
  const cCtx = cloudCanvas.getContext('2d');
  if (cCtx) {
    const img = cCtx.createImageData(512, 256);
    const data = img.data;
    const hash2 = (x: number, y: number, p: number) => {
      const wx = ((x % p) + p) % p;
      const wy = ((y % p) + p) % p;
      const n = Math.sin(wx * 127.1 + wy * 311.7) * 43758.5453123;
      return n - Math.floor(n);
    };
    const vNoise = (x: number, y: number, period: number) => {
      const ix = Math.floor(x);
      const iy = Math.floor(y);
      const fx = x - ix;
      const fy = y - iy;
      const ux = fx * fx * (3 - 2 * fx);
      const uy = fy * fy * (3 - 2 * fy);
      const a = hash2(ix, iy, period);
      const b = hash2(ix + 1, iy, period);
      const c = hash2(ix, iy + 1, period);
      const d = hash2(ix + 1, iy + 1, period);
      return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
    };
    for (let y = 0; y < 256; y++) {
      const v = y / 256;
      for (let x = 0; x < 512; x++) {
        const u = x / 512;
        // Channel R: sculpted fair-weather cumulus puffs with crisp edges
        const c1 =
          vNoise(u * 5, v * 4, 5) * 0.48 +
          vNoise(u * 10 + 1.7, v * 8 + 0.9, 10) * 0.30 +
          vNoise(u * 20, v * 16, 20) * 0.15 +
          vNoise(u * 40, v * 32, 40) * 0.07;
        // Channel G: wind-streaked high-altitude cirrus wisps
        const c2 =
          vNoise(u * 6 + 3.1, v * 18 + 1.4, 18) * 0.58 +
          vNoise(u * 12 + 7.2, v * 36 + 2.8, 36) * 0.28 +
          vNoise(u * 24 + 2.3, v * 6, 24) * 0.14;
        // Channel B: broad stratocumulus / storm anvil deck for dramatic overcast variety
        const c3 =
          vNoise(u * 3 + 5.2, v * 3 + 2.1, 3) * 0.55 +
          vNoise(u * 6 + 1.3, v * 6 + 4.7, 6) * 0.30 +
          vNoise(u * 12 + 8.4, v * 12 + 0.6, 12) * 0.15;
        const idx = (y * 512 + x) * 4;
        data[idx] = Math.round(Math.max(0, Math.min(255, c1 * 255)));
        data[idx + 1] = Math.round(Math.max(0, Math.min(255, c2 * 255)));
        data[idx + 2] = Math.round(Math.max(0, Math.min(255, c3 * 255)));
        data[idx + 3] = 255;
      }
    }
    cCtx.putImageData(img, 0, 0);
  }
  const cloudTex = trackD(new THREE.CanvasTexture(cloudCanvas));
  cloudTex.wrapS = THREE.RepeatWrapping;
  cloudTex.wrapT = THREE.RepeatWrapping;
  cloudTex.minFilter = THREE.LinearFilter;
  cloudTex.magFilter = THREE.LinearFilter;
  cloudTex.needsUpdate = true;

  const skyRadius = Math.max(2600, trackMaxRad + 2400);
  const skyGeo = trackD(new THREE.SphereGeometry(skyRadius, 32, 18));
  const elevRad = THREE.MathUtils.degToRad(atmosphere.sunElevation);
  const azRad = THREE.MathUtils.degToRad(atmosphere.sunAzimuth);
  const sunDir = new THREE.Vector3(
    Math.cos(elevRad) * Math.sin(azRad),
    Math.sin(elevRad),
    Math.cos(elevRad) * Math.cos(azRad)
  ).normalize();

  const skyMat = trackD(
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      depthWrite: false,
      uniforms: {
        zenithColor: { value: new THREE.Color(atmosphere.skyTop) },
        midSkyColor: { value: new THREE.Color(atmosphere.skyMid) },
        horizonColor: { value: new THREE.Color(atmosphere.skyHorizon) },
        sunDir: { value: sunDir.clone() },
        sunColor: { value: new THREE.Color(atmosphere.sunColor) },
        cloudCoverage: { value: atmosphere.cloudCoverage },
        goldenGlow: { value: atmosphere.goldenGlow },
        uCloudMap: { value: cloudTex },
        uTime: { value: 0 },
      },
      vertexShader: `
        varying vec3 vWorldDir;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldDir = normalize(position);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: `
        uniform vec3 zenithColor;
        uniform vec3 midSkyColor;
        uniform vec3 horizonColor;
        uniform vec3 sunDir;
        uniform vec3 sunColor;
        uniform float cloudCoverage;
        uniform float goldenGlow;
        uniform sampler2D uCloudMap;
        uniform float uTime;
        varying vec3 vWorldDir;

        void main() {
          vec3 dir = normalize(vWorldDir);
          vec3 sDir = normalize(sunDir);
          float h = clamp(dir.y, 0.0, 1.0);
          float stormFactor = smoothstep(0.56, 0.90, cloudCoverage);

          // Rayleigh vertical atmospheric gradient with clean contrast
          vec3 zenithDeep = mix(zenithColor * 0.90, vec3(0.14, 0.17, 0.22), stormFactor * 0.58);
          vec3 midRich = mix(midSkyColor, vec3(0.28, 0.34, 0.42), stormFactor * 0.48);
          vec3 horRich = mix(horizonColor, vec3(0.46, 0.52, 0.59), stormFactor * 0.42);

          vec3 col = mix(horRich, midRich, smoothstep(0.0, 0.30, h));
          col = mix(col, zenithDeep, smoothstep(0.14, 0.90, h));

          if (dir.y < 0.0) {
            float gDrop = clamp(-dir.y * 3.5, 0.0, 1.0);
            col = mix(horRich, horRich * 0.36, gDrop);
          }

          // Restrained, natural solar scattering halo (no bloom washout in rear view!)
          float sunCos = max(dot(dir, sDir), 0.0);
          float sunCos2 = sunCos * sunCos;
          float sunCos4 = sunCos2 * sunCos2;
          float sunCos32 = sunCos4 * sunCos4 * sunCos4 * sunCos4;
          vec3 warmScatter = mix(sunColor, vec3(1.0, 0.72, 0.42), goldenGlow * 0.45);

          col += warmScatter * (sunCos2 * 0.12 + sunCos32 * 0.28) * (1.0 + goldenGlow * 0.45) * (1.0 - stormFactor * 0.78);
          float sunDiscMask = 1.0 - smoothstep(0.28, 0.60, cloudCoverage);
          col += sunColor * smoothstep(0.9990, 0.99982, sunCos) * 1.45 * sunDiscMask;

          // Lightweight 3-layer dynamic clouds (2-3 texture taps total — zero raymarching!)
          if (dir.y > 0.015) {
            float invH = 1.0 / (dir.y + 0.21);
            vec2 baseUV = dir.xz * invH;
            vec2 uvCumulus = baseUV * 0.20 + vec2(uTime * 0.0026, uTime * 0.0009);
            vec2 uvHigh = baseUV * 0.14 + vec2(-uTime * 0.0014, uTime * 0.0021) + vec2(0.37, 0.19);
            vec3 cLow = texture2D(uCloudMap, uvCumulus).rgb;
            float cCirrus = texture2D(uCloudMap, uvHigh).g;
            float sunOffset = texture2D(uCloudMap, uvCumulus + sDir.xz * 0.022).r;

            // Morph cloud shape continuously over race time for varied cloud formations
            float shapeShift = 0.5 + 0.5 * sin(uTime * 0.025 + baseUV.x * 0.35);

            // High-altitude cirrus wisps
            float cirrus = smoothstep(0.58 - cloudCoverage * 0.18, 0.90, cCirrus);
            float cirrusMask = smoothstep(0.05, 0.24, h) * (1.0 - smoothstep(0.58, 0.96, h));
            vec3 cirrusCol = mix(vec3(0.96, 0.98, 1.0), warmScatter, 0.18 + goldenGlow * 0.35);
            col = mix(col, cirrusCol, cirrus * cirrusMask * (0.18 + cloudCoverage * 0.20) * (1.0 - stormFactor * 0.35));

            // Mid-altitude broad stratocumulus deck (blends smoothly with cumulus puffs)
            float blendedField = mix(cLow.r, cLow.b, clamp(stormFactor * 0.72 + shapeShift * 0.18, 0.0, 0.85));
            float density = smoothstep(0.49 - cloudCoverage * 0.32, 0.82 - cloudCoverage * 0.12, blendedField);
            float lightTrans = clamp(0.54 + (blendedField - sunOffset) * 3.4, 0.0, 1.0);
            float altitudeLit = smoothstep(0.08, 0.52, h);

            vec3 cloudShadow = mix(horRich * 0.66, vec3(0.20, 0.25, 0.33), 0.50 + stormFactor * 0.38);
            vec3 cloudLit = mix(vec3(0.98, 0.98, 0.99), warmScatter, 0.15 + goldenGlow * 0.36 + 0.18 * sunCos2);
            cloudLit = mix(cloudLit, vec3(0.56, 0.61, 0.68), stormFactor * 0.55);

            float shade = smoothstep(0.10, 0.88, lightTrans * 0.78 + altitudeLit * 0.22);
            vec3 cloudCol = mix(cloudShadow, cloudLit, shade);
            float silverLining = sunCos4 * (1.0 - smoothstep(0.44, 0.76, blendedField)) * density;
            cloudCol += warmScatter * silverLining * (0.28 + goldenGlow * 0.35) * (1.0 - stormFactor * 0.65);

            float cloudFade = smoothstep(0.02, 0.14, h) * (1.0 - smoothstep(0.56, 0.95, h));
            col = mix(col, cloudCol, density * cloudFade * (0.64 + cloudCoverage * 0.30));
          }

          // Subtle atmospheric horizon haze (never washes out distant cars)
          float horizonHaze = pow(1.0 - h, mix(9.2, 6.2, goldenGlow));
          vec3 hazeCol = mix(horRich, warmScatter, (0.08 + goldenGlow * 0.18) * pow(sunCos, 2.2));
          col = mix(col, hazeCol, horizonHaze * (0.58 + goldenGlow * 0.12 + stormFactor * 0.10));

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    })
  );
  const skyMesh = new THREE.Mesh(skyGeo, skyMat);
  skyMesh.position.set(trackCx, 0, trackCz);
  group.add(skyMesh);

  /* ------------------------------------------------------------------------ */
  /* 2. Multi-Tone Terrain Ground + Harbour Quay, Fresnel Sea & Superyachts   */
  /* ------------------------------------------------------------------------ */
  // Fast spatial-grid terrain height sampler guaranteeing zero ground triangles poke through any road or pit lane
  const sampleTerrain = (gx: number, gz: number): { y: number; minDist: number } => {
    const cx = Math.floor(gx / gridCell);
    const cz = Math.floor(gz / gridCell);
    let minDistSq = Infinity;
    let nearestY = 0;
    let minNearbyY = Infinity;
    const safetyRadSq = 118 * 118;

    // 5x5 bucket check covers >= 128m around every vertex at exact stride 1
    for (let dxCell = -2; dxCell <= 2; dxCell++) {
      for (let dzCell = -2; dzCell <= 2; dzCell++) {
        const list = gridBuckets.get(bucketKey(cx + dxCell, cz + dzCell));
        if (!list) continue;
        for (let m = 0; m < list.length; m++) {
          const k = list[m];
          const py = track.posY[k];
          const dx = gx - track.posX[k];
          const dz = gz - track.posZ[k];
          const d2 = dx * dx + dz * dz;
          if (d2 < minDistSq) {
            minDistSq = d2;
            nearestY = py;
          }
          if (d2 < safetyRadSq && py < minNearbyY) {
            minNearbyY = py;
          }
          if (track.isPitActive[k] === 1) {
            const pOff = track.pitOffset[k];
            const pdx = gx - (track.posX[k] + track.flatNormX[k] * pOff);
            const pdz = gz - (track.posZ[k] + track.flatNormZ[k] * pOff);
            const pd2 = pdx * pdx + pdz * pdz;
            if (pd2 < minDistSq) {
              minDistSq = pd2;
              nearestY = py;
            }
            if (pd2 < safetyRadSq && py < minNearbyY) {
              minNearbyY = py;
            }
          }
        }
      }
    }

    // Fallback when far from every road bucket (always >= 128m away -> safely rolling hills)
    let minDist = minDistSq === Infinity ? 360 : Math.sqrt(minDistSq);
    if (minDistSq === Infinity) {
      let fSq = Infinity;
      const stride = n > 1400 ? 12 : 8;
      for (let k = 0; k < n; k += stride) {
        const dx = gx - track.posX[k];
        const dz = gz - track.posZ[k];
        const d2 = dx * dx + dz * dz;
        if (d2 < fSq) {
          fSq = d2;
          nearestY = track.posY[k];
        }
      }
      minDist = Math.sqrt(fSq);
    }

    // Strictly recessed apron around nearby road/pit sections (tighter radius prevents huge craters beneath elevated climbs like Spa Raidillon)
    const isHarbourWater = def.environmentType === 'harbour' && gx < -140;
    const roadRefY = minNearbyY < Infinity
      ? THREE.MathUtils.lerp(nearestY, minNearbyY, 0.35)
      : nearestY;
    const roadBlend = THREE.MathUtils.smoothstep(minDist, 72, 290);
    const hillBlend = THREE.MathUtils.smoothstep(minDist, 115, 420);
    const isProving = def.id === 'proving_ground';
    const hillScale = isProving ? 0.18 : 1.0;
    const hillNoise =
      (Math.sin(gx * 0.0042) * Math.cos(gz * 0.0042) * 26 +
        Math.sin(gx * 0.0105 + gz * 0.0085) * 9) *
      hillScale;
    const baseElev = isHarbourWater
      ? -2.8
      : roadRefY - TRACK_SURFACE_Y.terrainClearance;
    const farBase = isHarbourWater ? -2.8 : -1.8;
    let elev = THREE.MathUtils.lerp(baseElev, farBase, roadBlend);
    // Hard ceiling clamp strictly within roadbed footprint (68m) so terrain never clips asphalt
    if (minNearbyY < Infinity && minDist < 68) {
      elev = Math.min(elev, minNearbyY - TRACK_SURFACE_Y.terrainClearance);
    }
    return { y: elev + Math.max(0, hillNoise) * hillBlend, minDist };
  };

  const groundTex = trackD(createGroundTexture(def, maxAnisotropy));
  const groundSize = Math.max(4800, Math.ceil((trackMaxRad * 2 + 3400) / 200) * 200);
  const groundSegs = quality === 'high' ? 180 : quality === 'medium' ? 128 : 80;
  const groundGeo = trackD(new THREE.PlaneGeometry(groundSize, groundSize, groundSegs, groundSegs));
  groundGeo.rotateX(-Math.PI / 2);

  const gPos = groundGeo.attributes.position as THREE.BufferAttribute;
  const gColors = new Float32Array(gPos.count * 3);
  for (let i = 0; i < gPos.count; i++) {
    const gx = gPos.getX(i) + trackCx;
    const gz = gPos.getZ(i) + trackCz;
    const { y, minDist } = sampleTerrain(gx, gz);
    gPos.setY(i, y);

    const patch =
      0.84 +
      0.14 * Math.sin(gx * 0.012 + gz * 0.009) +
      0.08 * Math.cos(gx * 0.027 - gz * 0.021);
    const trackEdgeAO = THREE.MathUtils.smoothstep(minDist, 14, 42) * 0.16 + 0.84;
    const vCol = patch * trackEdgeAO;
    gColors[i * 3] = vCol * 0.96;
    gColors[i * 3 + 1] = vCol;
    gColors[i * 3 + 2] = vCol * 0.92;
  }
  groundGeo.setAttribute('color', new THREE.BufferAttribute(gColors, 3));
  groundGeo.computeVertexNormals();

  const groundMat = trackD(
    new THREE.MeshStandardMaterial({
      map: groundTex,
      vertexColors: true,
      roughness: 0.95,
      metalness: 0.0,
    })
  );
  const groundMesh = new THREE.Mesh(groundGeo, groundMat);
  groundMesh.position.set(trackCx, 0, trackCz);
  groundMesh.receiveShadow = quality !== 'low';
  group.add(groundMesh);

  let seaMatRef: THREE.ShaderMaterial | null = null;
  if (def.environmentType === 'harbour') {
    const seaSegs = quality === 'low' ? 24 : 40;
    const seaGeo = trackD(new THREE.PlaneGeometry(2500, 2500, seaSegs, seaSegs));
    const seaMat = trackD(
      new THREE.ShaderMaterial({
        uniforms: {
          sunDir: { value: sunDir.clone() },
          sunColor: { value: new THREE.Color(atmosphere.sunColor) },
          skyHorizon: { value: new THREE.Color(atmosphere.skyHorizon) },
          deepColor: { value: new THREE.Color(0x052845) },
          shallowColor: { value: new THREE.Color(0x136a8a) },
        },
        vertexShader: `
          varying vec3 vWorldPos;
          void main() {
            vec4 wp = modelMatrix * vec4(position, 1.0);
            vWorldPos = wp.xyz;
            gl_Position = projectionMatrix * viewMatrix * wp;
          }
        `,
        fragmentShader: `
          uniform vec3 sunDir;
          uniform vec3 sunColor;
          uniform vec3 skyHorizon;
          uniform vec3 deepColor;
          uniform vec3 shallowColor;
          varying vec3 vWorldPos;

          void main() {
            vec2 p = vWorldPos.xz;
            float w1 = sin(p.x * 0.25 + p.y * 0.17) * cos(p.y * 0.29 - p.x * 0.13);
            float w2 = sin(p.x * 0.82 - p.y * 0.68) * 0.45;
            float w3 = cos(p.x * 2.1 + p.y * 1.95) * 0.22;
            float w4 = sin(p.x * 4.2 + p.y * 3.7) * 0.08;
            vec3 N = normalize(vec3((w1 + w2 + w3 + w4) * 0.06, 1.0, (w2 - w1 + w3 - w4) * 0.06));

            vec3 V = normalize(cameraPosition - vWorldPos);
            float fresnel = pow(1.0 - max(dot(N, V), 0.0), 4.2);

            float shore = 1.0 - smoothstep(-290.0, -135.0, p.x);
            vec3 waterBase = mix(shallowColor, deepColor, shore * 0.85 + 0.15 * (0.5 - w1 * 0.3));
            vec3 col = mix(waterBase, skyHorizon * 0.90, fresnel * 0.74);

            vec3 H = normalize(sunDir + V);
            float spec = pow(max(dot(N, H), 0.0), 220.0);
            float broadSpec = pow(max(dot(N, H), 0.0), 32.0);
            col += sunColor * (spec * 1.9 + broadSpec * 0.16);

            float dist = length(cameraPosition - vWorldPos);
            float fogFactor = smoothstep(460.0, 2150.0, dist);
            col = mix(col, skyHorizon, fogFactor);

            gl_FragColor = vec4(col, 1.0);
          }
        `,
      })
    );
    seaMatRef = seaMat;
    const sea = new THREE.Mesh(seaGeo, seaMat);
    sea.rotation.x = -Math.PI / 2;
    sea.position.set(-540, -0.22, 0);
    group.add(sea);

    const quayMat = trackD(new THREE.MeshStandardMaterial({ color: 0x8d959f, roughness: 0.88 }));
    const quayGeo = trackD(new THREE.BoxGeometry(10, 2.2, 680));
    const quay = new THREE.Mesh(quayGeo, quayMat);
    quay.position.set(-148, -0.25, 20);
    group.add(quay);

    const bollardGeo = trackD(new THREE.CylinderGeometry(0.28, 0.34, 0.75, 10));
    const bollardMat = trackD(new THREE.MeshStandardMaterial({ color: 0x262c34, roughness: 0.48, metalness: 0.72 }));
    const bollardCount = 24;
    const bollards = new THREE.InstancedMesh(bollardGeo, bollardMat, bollardCount);
    for (let b = 0; b < bollardCount; b++) {
      dummy.position.set(-151.8, 1.15, -280 + b * 26);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bollards.setMatrixAt(b, dummy.matrix);
    }
    bollards.instanceMatrix.needsUpdate = true;
    bollards.computeBoundingSphere();
    group.add(bollards);

    const yachtHullGeo = trackD(createYachtHullGeometry());
    const yachtDeckGeo = trackD(new THREE.BoxGeometry(6.1, 0.22, 24.5));
    const yachtLowerCabinGeo = trackD(new THREE.BoxGeometry(5.1, 1.75, 14.5));
    const yachtUpperDeckGeo = trackD(new THREE.BoxGeometry(4.1, 1.35, 9.2));
    const yachtBridgeGeo = trackD(new THREE.BoxGeometry(3.2, 1.05, 4.6));
    const yachtGlassLowerGeo = trackD(new THREE.BoxGeometry(5.26, 0.78, 13.0));
    const yachtGlassUpperGeo = trackD(new THREE.BoxGeometry(4.24, 0.62, 7.6));
    const yachtArchGeo = trackD(new THREE.BoxGeometry(3.4, 1.15, 0.6));
    const yachtMastGeo = trackD(new THREE.CylinderGeometry(0.06, 0.14, 3.6, 8));
    const yachtBootGeo = trackD(new THREE.BoxGeometry(6.95, 0.48, 25.5));
    const yachtWakeGeo = trackD(new THREE.RingGeometry(4.2, 5.8, 20));
    yachtWakeGeo.rotateX(-Math.PI / 2);

    const yachtHullMat = trackD(new THREE.MeshStandardMaterial({ color: 0xeef1f5, roughness: 0.24, metalness: 0.16 }));
    const yachtDarkHullMat = trackD(new THREE.MeshStandardMaterial({ color: 0x162233, roughness: 0.28, metalness: 0.4 }));
    const yachtDeckMat = trackD(new THREE.MeshStandardMaterial({ color: 0x8b603e, roughness: 0.70 }));
    const yachtGlassMat = trackD(new THREE.MeshStandardMaterial({ color: 0x0d1b2a, roughness: 0.06, metalness: 0.94 }));
    const yachtWakeMat = trackD(new THREE.MeshBasicMaterial({ color: 0xcbe8f6, transparent: true, opacity: 0.28, depthWrite: false }));

    const yachtCount = quality === 'low' ? 5 : 8;
    for (let y = 0; y < yachtCount; y++) {
      const yacht = new THREE.Group();
      const ys = 0.9 + (y % 3) * 0.12;
      yacht.position.set(-196 - (y % 3) * 34, -0.05, -245 + y * 76);
      yacht.rotation.y = y % 2 === 0 ? 0.14 : -0.10;
      yacht.scale.set(ys, ys, ys);

      const hull = new THREE.Mesh(yachtHullGeo, y % 4 === 2 ? yachtDarkHullMat : yachtHullMat);
      const boot = new THREE.Mesh(yachtBootGeo, yachtDarkHullMat);
      boot.position.set(0, 0.25, -0.6);
      const deck = new THREE.Mesh(yachtDeckGeo, yachtDeckMat);
      deck.position.set(0, 2.55, -0.4);
      const lowerCabin = new THREE.Mesh(yachtLowerCabinGeo, yachtHullMat);
      lowerCabin.position.set(0, 3.45, -1.2);
      const glassLower = new THREE.Mesh(yachtGlassLowerGeo, yachtGlassMat);
      glassLower.position.set(0, 3.55, -1.2);
      const upperDeck = new THREE.Mesh(yachtUpperDeckGeo, yachtHullMat);
      upperDeck.position.set(0, 4.95, -2.0);
      const glassUpper = new THREE.Mesh(yachtGlassUpperGeo, yachtGlassMat);
      glassUpper.position.set(0, 5.0, -1.9);
      const bridge = new THREE.Mesh(yachtBridgeGeo, yachtHullMat);
      bridge.position.set(0, 6.05, -2.6);
      const arch = new THREE.Mesh(yachtArchGeo, yachtHullMat);
      arch.position.set(0, 6.95, -3.6);
      const mast = new THREE.Mesh(yachtMastGeo, yachtHullMat);
      mast.position.set(0, 8.6, -3.6);
      const wake = new THREE.Mesh(yachtWakeGeo, yachtWakeMat);
      wake.scale.set(1.2, 1, 3.2);
      wake.position.set(0, -0.1, 0.8);

      yacht.add(hull, boot, deck, lowerCabin, glassLower, upperDeck, glassUpper, bridge, arch, mast, wake);
      group.add(yacht);
    }
  }

  /* ------------------------------------------------------------------------ */
  /* 3. Inside-the-Barrier Track, Kerbs, Gravel, Pit Lane, Walls & Gantries   */
  /* ------------------------------------------------------------------------ */
  const trackResult = buildTrackGeometry(track, quality, maxAnisotropy, atmosphere, trackD);
  group.add(trackResult.group);

  const halfW = def.width * 0.5;
  const pitSide = def.pitSide;
  const runoffW = trackResult.runoffWidth;
  const bOffset = trackResult.barrierOffset;
  const {
    startLights,
    bannerMat,
    pwConcreteMat,
    gantrySteel,
    gantryAccent,
    railMat,
    concreteTex,
  } = trackResult;

  /* ------------------------------------------------------------------------ */
  /* 4. Architectural Pit Complex, Race Tower & Grandstands (Outside Barrier) */
  /* ------------------------------------------------------------------------ */
  track.sampleAtS(def.pitBoxS, sfSample);
  const pitComplexYaw = Math.atan2(sfSample.tx, sfSample.tz);
  let pitBldgOffset = Math.max(halfW + 25.5, bOffset + 12.5);
  let pitBldgX = sfSample.x + sfSample.nx * pitSide * pitBldgOffset;
  let pitBldgZ = sfSample.z + sfSample.nz * pitSide * pitBldgOffset;
  // Nudge pit building outward if needed so it never sits on top of any nearby corner or pit lane
  for (let shiftTry = 0; shiftTry < 4; shiftTry++) {
    if (isFootprintClearOfRoad(track, pitBldgX, pitBldgZ, pitComplexYaw, 9.2, 62, halfW + 3.8)) {
      break;
    }
    pitBldgOffset += 2.5;
    pitBldgX = sfSample.x + sfSample.nx * pitSide * pitBldgOffset;
    pitBldgZ = sfSample.z + sfSample.nz * pitSide * pitBldgOffset;
  }
  const pitBldg = new THREE.Group();
  pitBldg.position.set(pitBldgX, sfSample.y, pitBldgZ);
  pitBldg.rotation.y = pitComplexYaw;

  const bldgWallMat = trackD(
    new THREE.MeshStandardMaterial({ map: concreteTex, color: 0xdce0e5, roughness: 0.74, metalness: 0.08 })
  );
  const bldgGlassMat = trackD(
    new THREE.MeshStandardMaterial({ color: 0x0f1c2a, roughness: 0.07, metalness: 0.94 })
  );
  const bldgTrimMat = trackD(
    new THREE.MeshStandardMaterial({ color: 0x282e38, roughness: 0.38, metalness: 0.76 })
  );
  const garageVoidMat = trackD(new THREE.MeshStandardMaterial({ color: 0x11151b, roughness: 0.92 }));
  const garageLightMat = trackD(new THREE.MeshBasicMaterial({ color: 0xf8fafc }));
  const balconyGlassMat = trackD(
    new THREE.MeshStandardMaterial({
      color: 0x94b8d8,
      roughness: 0.1,
      metalness: 0.5,
      transparent: true,
      opacity: 0.42,
    })
  );

  const bldgMainGeo = trackD(new THREE.BoxGeometry(16.6, 12.2, 122));
  const bldgMain = new THREE.Mesh(bldgMainGeo, bldgWallMat);
  bldgMain.position.y = 6.1;
  bldgMain.castShadow = quality !== 'low';
  bldgMain.receiveShadow = quality !== 'low';
  pitBldg.add(bldgMain);

  const paddockGlassGeo = trackD(new THREE.BoxGeometry(17.1, 3.65, 116));
  const paddockGlass = new THREE.Mesh(paddockGlassGeo, bldgGlassMat);
  paddockGlass.position.y = 7.9;
  const balconyGeo = trackD(new THREE.BoxGeometry(18.8, 0.42, 120));
  const balcony = new THREE.Mesh(balconyGeo, bldgTrimMat);
  balcony.position.y = 5.6;
  const balconyRailGeo = trackD(new THREE.BoxGeometry(18.9, 1.05, 120));
  const balconyRail = new THREE.Mesh(balconyRailGeo, balconyGlassMat);
  balconyRail.position.y = 6.32;
  const awningGeo = trackD(new THREE.BoxGeometry(19.6, 0.34, 118));
  const awning = new THREE.Mesh(awningGeo, bldgTrimMat);
  awning.position.y = 4.15;
  pitBldg.add(paddockGlass, balcony, balconyRail, awning);

  const garageBayGeo = trackD(new THREE.BoxGeometry(16.85, 3.7, 8.6));
  const garageGlowGeo = trackD(new THREE.BoxGeometry(17.0, 0.16, 7.2));
  const garagePillarGeo = trackD(new THREE.BoxGeometry(17.15, 4.15, 1.1));
  const boomGeo = trackD(new THREE.BoxGeometry(5.6, 0.24, 0.24));
  const pitSponsorGeo = trackD(new THREE.BoxGeometry(0.18, 1.15, 118));

  for (let g = 0; g < 10; g++) {
    const gz = -50.4 + g * 11.2;
    const bay = new THREE.Mesh(garageBayGeo, garageVoidMat);
    bay.position.set(0, 1.85, gz);
    const glow = new THREE.Mesh(garageGlowGeo, garageLightMat);
    glow.position.set(0, 3.62, gz);
    const pillar = new THREE.Mesh(garagePillarGeo, bldgTrimMat);
    pillar.position.set(0, 2.08, gz - 5.6);
    const boom = new THREE.Mesh(boomGeo, gantrySteel);
    boom.position.set(pitSide * 10.2, 4.95, gz);
    pitBldg.add(bay, glow, pillar, boom);
  }
  const pitSponsor = new THREE.Mesh(pitSponsorGeo, bannerMat);
  pitSponsor.position.set(pitSide * 9.68, 4.95, 0);
  const roofTrimGeo = trackD(new THREE.BoxGeometry(17.5, 0.85, 124));
  const roofTrim = new THREE.Mesh(roofTrimGeo, gantryAccent);
  roofTrim.position.y = 12.25;
  pitBldg.add(pitSponsor, roofTrim);

  const hvacGeo = trackD(new THREE.BoxGeometry(3.4, 1.35, 5.2));
  for (let h = 0; h < 6; h++) {
    const hvac = new THREE.Mesh(hvacGeo, bldgTrimMat);
    hvac.position.set((h % 2 === 0 ? -1 : 1) * 3.0, 13.1, -44 + h * 17.5);
    pitBldg.add(hvac);
  }

  const towerGeo = trackD(new THREE.BoxGeometry(11, 22, 11));
  const tower = new THREE.Mesh(towerGeo, bldgWallMat);
  tower.position.set(0, 11, 67);
  tower.castShadow = quality !== 'low';
  const towerGlassGeo = trackD(new THREE.BoxGeometry(12.2, 4.1, 12.2));
  const towerGlass = new THREE.Mesh(towerGlassGeo, bldgGlassMat);
  towerGlass.position.set(0, 18.8, 67);
  const towerCapGeo = trackD(new THREE.BoxGeometry(13.2, 0.72, 13.2));
  const towerCap = new THREE.Mesh(towerCapGeo, bldgTrimMat);
  towerCap.position.set(0, 21.3, 67);
  const towerMastGeo = trackD(new THREE.CylinderGeometry(0.12, 0.24, 9.5, 8));
  const towerMast = new THREE.Mesh(towerMastGeo, railMat);
  towerMast.position.set(0, 26.2, 67);
  pitBldg.add(tower, towerGlass, towerCap, towerMast);
  group.add(pitBldg);

  const crowdTex = trackD(createCrowdTexture(maxAnisotropy));
  const crowdMat = trackD(new THREE.MeshStandardMaterial({ map: crowdTex, roughness: 0.86 }));
  const standConcrete = trackD(
    new THREE.MeshStandardMaterial({ map: concreteTex, color: 0x7c848e, roughness: 0.88, metalness: 0.06 })
  );
  const canopyMat = trackD(
    new THREE.MeshStandardMaterial({ color: 0xd0d8e2, roughness: 0.36, metalness: 0.50 })
  );
  const glassSideGeo = trackD(new THREE.BoxGeometry(14.5, 7.6, 0.22));
  const ribGeo = trackD(new THREE.BoxGeometry(19.6, 0.42, 0.36));

  const placeGrandstand = (s: number, side: -1 | 1, length: number, extraOffset = 22.5) => {
    track.sampleAtS(s, sfSample);
    const gx = sfSample.x + sfSample.nx * side * (halfW + extraOffset);
    const gz = sfSample.z + sfSample.nz * side * (halfW + extraOffset);
    const gyaw = Math.atan2(sfSample.tx, sfSample.tz) + (side === -1 ? Math.PI : 0);

    // Keep well clear of EVERY road segment, pit lane, and the main pit building!
    if (!isFootprintClearOfRoad(track, gx, gz, gyaw, 11.2, length * 0.56, halfW + 7.5)) {
      return;
    }
    if ((gx - pitBldgX) * (gx - pitBldgX) + (gz - pitBldgZ) * (gz - pitBldgZ) < 68 * 68) {
      return;
    }

    const st = new THREE.Group();
    st.position.set(gx, sfSample.y, gz);
    st.rotation.y = gyaw;

    const baseGeo = trackD(new THREE.BoxGeometry(12.5, 6.8, length));
    const base = new THREE.Mesh(baseGeo, standConcrete);
    base.position.set(2.2, 3.4, 0);
    base.castShadow = quality !== 'low';
    st.add(base);

    const tierGeo = trackD(new THREE.BoxGeometry(14.8, 10.6, length - 1.4));
    const tier = new THREE.Mesh(tierGeo, crowdMat);
    tier.position.set(-2.4, 5.4, 0);
    tier.rotation.z = -0.38;
    st.add(tier);

    const fasciaLipGeo = trackD(new THREE.BoxGeometry(0.28, 1.35, length));
    const fasciaLip = new THREE.Mesh(fasciaLipGeo, bannerMat);
    fasciaLip.position.set(-7.6, 1.15, 0);
    st.add(fasciaLip);

    const sideL = new THREE.Mesh(glassSideGeo, balconyGlassMat);
    sideL.position.set(-0.2, 10.4, -length * 0.49);
    const sideR = new THREE.Mesh(glassSideGeo, balconyGlassMat);
    sideR.position.set(-0.2, 10.4, length * 0.49);
    st.add(sideL, sideR);

    const roofGeo = trackD(new THREE.BoxGeometry(19.6, 0.48, length + 2.6));
    const roof = new THREE.Mesh(roofGeo, canopyMat);
    roof.position.set(-0.8, 14.5, 0);
    roof.rotation.z = -0.075;
    st.add(roof);

    const roofEdgeGeo = trackD(new THREE.BoxGeometry(0.42, 0.72, length + 2.8));
    const roofEdge = new THREE.Mesh(roofEdgeGeo, gantryAccent);
    roofEdge.position.set(-10.5, 13.78, 0);
    st.add(roofEdge);

    const colCount = Math.max(3, Math.floor(length / 16));
    const colGeo = trackD(new THREE.BoxGeometry(0.68, 14.8, 0.68));
    for (let c = 0; c < colCount; c++) {
      const cz = -length * 0.45 + (c / (colCount - 1)) * (length * 0.9);
      const col = new THREE.Mesh(colGeo, standConcrete);
      col.position.set(7.8, 7.4, cz);
      const rib = new THREE.Mesh(ribGeo, gantrySteel);
      rib.position.set(-0.8, 14.1, cz);
      rib.rotation.z = -0.075;
      st.add(col, rib);
    }
    group.add(st);
  };

  placeGrandstand(0.98, (pitSide * -1) as -1 | 1, 98, 23.5);
  placeGrandstand(0.06, (pitSide * -1) as -1 | 1, 70, 24.5);
  if (def.id !== 'proving_ground') {
    placeGrandstand(0.24, 1, 60, 25);
  }
  placeGrandstand(0.66, -1, 66, 24.5);
  placeGrandstand(0.86, 1, 54, 24);

  /* ------------------------------------------------------------------------ */
  /* 5. Single-Draw-Call Crossed-Plane Image Billboard Trees ("X-Trees")      */
  /* ------------------------------------------------------------------------ */
  // Only 4 triangles per tree merged in 1 THREE.InstancedMesh (alphaTest: 0.5, no transparent sorting)
  const treeTargetCount = quality === 'low' ? 420 : quality === 'medium' ? 950 : 1550;

  if (def.environmentType !== 'harbour') {
    const isPine = def.environmentType === 'forest';
    const billboardTex = trackD(createBillboardTreeTexture(maxAnisotropy, isPine));
    const treelineTex = trackD(createTreelineBackdropTexture(maxAnisotropy, isPine));

    // Single shared crossed-plane geometry (2 intersecting vertical planes = 4 triangles)
    const billboardGeo = trackD(createCrossedBillboardGeometry());

    // Baked lighting texture + cheap MeshLambertMaterial + alphaTest: 0.5 (never transparent: true)
    const billboardMat = trackD(
      new THREE.MeshLambertMaterial({
        map: billboardTex,
        alphaTest: 0.5,
        transparent: false,
        side: THREE.DoubleSide,
      })
    );

    const basePalette =
      def.environmentType === 'sunset'
        ? [0xb8c49a, 0xcad0a2, 0xd4c89e, 0xa8b890]
        : [0xa6c49e, 0xb8d2a8, 0x9ab892, 0xc2d8ae];

    // Precompute pit complex center so trees never grow inside garages/grandstands
    track.sampleAtS(def.pitBoxS, sfSample);
    const pitCx = sfSample.x + sfSample.nx * pitSide * (halfW + 24.5);
    const pitCz = sfSample.z + sfSample.nz * pitSide * (halfW + 24.5);

    interface TreeEntry {
      x: number;
      y: number;
      z: number;
      scale: number;
      rotY: number;
      lean: number;
      colorHex: number;
      hueJitter: number;
    }

    const cellSize = 190;
    const cells = new Map<string, { cx: number; cz: number; trees: TreeEntry[] }>();
    let placed = 0;
    let attempt = 0;
    while (placed < treeTargetCount && attempt < treeTargetCount * 16) {
      attempt++;
      const s = seededRand(attempt * 1.37);
      const side = seededRand(attempt * 2.13) > 0.5 ? 1 : -1;
      const dist = halfW + runoffW + 20 + seededRand(attempt * 3.71) * 240;
      const idx = Math.floor(s * n) % n;
      if (Math.abs(track.bank[idx]) > 0.22) continue;
      const tx = track.posX[idx] + track.flatNormX[idx] * side * dist;
      const tz = track.posZ[idx] + track.flatNormZ[idx] * side * dist;

      // Skip pit building / grandstands zone
      if ((tx - pitCx) * (tx - pitCx) + (tz - pitCz) * (tz - pitCz) < 78 * 78) continue;

      // Strict track, barrier, and pit lane clearance check
      if (!isPointClearOfRoadAndPit(track, tx, tz, halfW + runoffW + 10.5)) continue;

      const groundY = sampleTerrain(tx, tz).y;
      const scale = 0.80 + seededRand(attempt * 5.19) * 0.82;
      const rotY = seededRand(attempt * 7.1) * Math.PI * 2;
      const lean = (seededRand(attempt * 4.3) - 0.5) * 0.05;
      const entry: TreeEntry = {
        x: tx,
        y: groundY,
        z: tz,
        scale,
        rotY,
        lean,
        colorHex: basePalette[attempt % basePalette.length],
        hueJitter: (seededRand(attempt * 9.3) - 0.5) * 0.08,
      };

      const ix = Math.floor(tx / cellSize);
      const iz = Math.floor(tz / cellSize);
      const key = `${ix},${iz}`;
      let cell = cells.get(key);
      if (!cell) {
        cell = { cx: (ix + 0.5) * cellSize, cz: (iz + 0.5) * cellSize, trees: [] };
        cells.set(key, cell);
      }
      cell.trees.push(entry);
      placed++;
    }

    // Spatial cell chunking: one frustum-culled InstancedMesh per cell so off-screen/distant
    // trackside forests are skipped cleanly on both CPU and GPU with zero popping.
    const chunkList: Array<{
      cx: number;
      cz: number;
      radius: number;
      mesh: THREE.InstancedMesh;
    }> = [];
    const cellHalfDiag = cellSize * 0.72;
    cells.forEach((cell) => {
      const count = cell.trees.length;
      if (count === 0) return;
      const chunkMesh = new THREE.InstancedMesh(billboardGeo, billboardMat, count);
      chunkMesh.castShadow = false;
      chunkMesh.receiveShadow = false;
      chunkMesh.frustumCulled = true;
      chunkMesh.matrixAutoUpdate = false;
      for (let i = 0; i < count; i++) {
        const t = cell.trees[i];
        dummy.position.set(t.x, t.y - 0.15, t.z);
        dummy.rotation.set(t.lean * 0.25, t.rotY, -t.lean * 0.25);
        dummy.scale.set(t.scale * 1.05, t.scale, t.scale * 1.05);
        dummy.updateMatrix();
        chunkMesh.setMatrixAt(i, dummy.matrix);

        colorTmp.setHex(t.colorHex);
        colorTmp.offsetHSL(t.hueJitter * 0.2, 0.02, t.hueJitter * 0.65);
        chunkMesh.setColorAt(i, colorTmp);
      }
      chunkMesh.instanceMatrix.needsUpdate = true;
      if (chunkMesh.instanceColor) chunkMesh.instanceColor.needsUpdate = true;
      chunkMesh.computeBoundingSphere();
      chunkMesh.updateMatrix();
      group.add(chunkMesh);
      chunkList.push({
        cx: cell.cx,
        cz: cell.cz,
        radius: cellHalfDiag,
        mesh: chunkMesh,
      });
    });
    (group.userData as { _treeChunks?: typeof chunkList })._treeChunks = chunkList;

    // Tier 3 — Far Horizon (150m+): low-cost perimeter forest backdrop ring
    let maxTrackR = 450;
    let avgX = 0;
    let avgZ = 0;
    for (let i = 0; i < n; i += 8) {
      avgX += track.posX[i];
      avgZ += track.posZ[i];
    }
    const avgCount = Math.max(1, Math.ceil(n / 8));
    avgX /= avgCount;
    avgZ /= avgCount;
    for (let i = 0; i < n; i += 8) {
      const r = Math.hypot(track.posX[i] - avgX, track.posZ[i] - avgZ);
      if (r > maxTrackR) maxTrackR = r;
    }
    const ringRadius = maxTrackR + 240;
    const ringGeo = trackD(new THREE.CylinderGeometry(ringRadius, ringRadius, 36, 48, 1, true));
    const ringMat = trackD(
      new THREE.MeshBasicMaterial({
        map: treelineTex,
        alphaTest: 0.35,
        side: THREE.DoubleSide,
        fog: true,
      })
    );
    const forestRing = new THREE.Mesh(ringGeo, ringMat);
    forestRing.position.set(avgX, sampleTerrain(avgX, avgZ).y + 12, avgZ);
    group.add(forestRing);

    if (def.id === 'silverstone') {
      const hangarGeo = trackD(new THREE.CylinderGeometry(14, 14, 42, 18, 1, false, 0, Math.PI));
      hangarGeo.rotateZ(Math.PI / 2);
      const hangarMat = trackD(
        new THREE.MeshStandardMaterial({ color: 0x525d6b, roughness: 0.48, metalness: 0.58 })
      );
      for (let h = 0; h < 3; h++) {
        const hx = 240 + h * 46;
        const hz = -180 + h * 18;
        if (!isFootprintClearOfRoad(track, hx, hz, 0.35, 22, 15, halfW + 12)) continue;
        const hangar = new THREE.Mesh(hangarGeo, hangarMat);
        hangar.position.set(hx, sampleTerrain(hx, hz).y, hz);
        hangar.rotation.y = 0.35;
        group.add(hangar);
      }
    }
  } else {
    const villaFacadeTex = trackD(createVillaFacadeTexture(maxAnisotropy));
    const villaGeo = trackD(new THREE.BoxGeometry(14, 18, 12));
    const villaRoofGeo = trackD(new THREE.BoxGeometry(14.8, 0.9, 12.8));
    const villaMat = trackD(
      new THREE.MeshStandardMaterial({ map: villaFacadeTex, color: 0xffffff, roughness: 0.72 })
    );
    const roofMat = trackD(new THREE.MeshStandardMaterial({ color: 0x8f4634, roughness: 0.82 }));
    const count = quality === 'low' ? 75 : 115;
    const villas = new THREE.InstancedMesh(villaGeo, villaMat, count);
    const roofs = new THREE.InstancedMesh(villaRoofGeo, roofMat, count);
    const villaColors = [0xefe6d8, 0xe3d6c4, 0xd4beaa, 0xf2f4f7, 0xd8c3b0, 0xcdc0b8];

    let placed = 0;
    let attempt = 0;
    while (placed < count && attempt < 1150) {
      attempt++;
      const s = seededRand(attempt * 2.41);
      const idx = Math.floor(s * n) % n;
      const sidePick = seededRand(attempt * 5.7) > 0.32 ? 1 : -1;
      const dist = halfW + 24 + seededRand(attempt * 4.1) * 110;
      const vx = track.posX[idx] + track.flatNormX[idx] * sidePick * dist;
      const vz = track.posZ[idx] + track.flatNormZ[idx] * sidePick * dist;
      const vh = 0.82 + seededRand(attempt * 6.3) * 2.15;

      // Never place any coastal villa on, across, or in front of ANY road segment, pit lane, or pit building
      if ((vx - pitBldgX) * (vx - pitBldgX) + (vz - pitBldgZ) * (vz - pitBldgZ) < 82 * 82) {
        continue;
      }
      if (!isPointClearOfRoadAndPit(track, vx, vz, 38)) continue;
      const groundY = sampleTerrain(vx, vz).y;
      const sx = 0.85 + seededRand(attempt * 3) * 0.65;
      const sz = 0.85 + seededRand(attempt * 5) * 0.65;
      const rotY = seededRand(attempt) * Math.PI;

      dummy.position.set(vx, groundY + 9.0 * vh, vz);
      dummy.rotation.set(0, rotY, 0);
      dummy.scale.set(sx, vh, sz);
      dummy.updateMatrix();
      villas.setMatrixAt(placed, dummy.matrix);

      dummy.position.set(vx, groundY + 18.05 * vh + 0.35, vz);
      dummy.scale.set(sx, 1, sz);
      dummy.updateMatrix();
      roofs.setMatrixAt(placed, dummy.matrix);

      colorTmp.setHex(villaColors[attempt % villaColors.length]);
      villas.setColorAt(placed, colorTmp);
      placed++;
    }
    villas.count = placed;
    roofs.count = placed;
    villas.instanceMatrix.needsUpdate = true;
    roofs.instanceMatrix.needsUpdate = true;
    if (villas.instanceColor) villas.instanceColor.needsUpdate = true;
    villas.computeBoundingSphere();
    roofs.computeBoundingSphere();
    group.add(villas, roofs);
  }

  /* ------------------------------------------------------------------------ */
  /* 10. Eroded Horizon Mountain Ridges with Atmospheric Perspective          */
  /* ------------------------------------------------------------------------ */
  const hillCount = 24;
  const hillGeo = trackD(createRealisticRidgeGeometry());
  const hillMat = trackD(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      vertexColors: true,
      roughness: 0.96,
      metalness: 0.0,
    })
  );
  const hills = new THREE.InstancedMesh(hillGeo, hillMat, hillCount);
  const baseHillColor = new THREE.Color(
    def.environmentType === 'harbour' ? 0x606e7a : def.groundColorAlt
  ).lerp(new THREE.Color(0x465445), 0.34);
  const horizonColorObj = new THREE.Color(def.skyHorizon);

  const hillRing0Base = Math.max(920, trackMaxRad + 640);
  const hillRing1Base = Math.max(1420, trackMaxRad + 1160);
  for (let i = 0; i < hillCount; i++) {
    const ring = i < 12 ? 0 : 1;
    const a = ((i % 12) / 12) * Math.PI * 2 + ring * 0.26;
    let rad = (ring === 0 ? hillRing0Base : hillRing1Base) + seededRand(i * 4.7) * 200;
    const sx = 1.42 + seededRand(i) * 0.82;
    const sz = 1.32;
    const hScale = (ring === 0 ? 0.88 : 1.45) + seededRand(i * 8.1) * 0.92;

    // Guarantee mountain ridge footprint stays far clear of every road segment on every circuit
    const minCenterClearance = 135 * sz + 260;
    let hx = trackCx + Math.cos(a) * rad;
    let hz = trackCz + Math.sin(a) * rad;
    for (let push = 0; push < 6; push++) {
      if (isPointClearOfRoadAndPit(track, hx, hz, minCenterClearance)) break;
      rad += 240;
      hx = trackCx + Math.cos(a) * rad;
      hz = trackCz + Math.sin(a) * rad;
    }

    dummy.position.set(hx, -4.0, hz);
    dummy.rotation.set(0, -a + Math.PI * 0.5, 0);
    dummy.scale.set(sx, hScale, sz);
    dummy.updateMatrix();
    hills.setMatrixAt(i, dummy.matrix);

    colorTmp.copy(baseHillColor).lerp(horizonColorObj, ring === 0 ? 0.30 : 0.60);
    hills.setColorAt(i, colorTmp);
  }
  hills.instanceMatrix.needsUpdate = true;
  if (hills.instanceColor) hills.instanceColor.needsUpdate = true;
  hills.computeBoundingSphere();
  group.add(hills);

  let ferrisWheel: THREE.Group | null = null;
  if (def.id === 'suzuka') {
    ferrisWheel = new THREE.Group();
    ferrisWheel.position.set(-145, 44, 320);
    const wheelSteel = trackD(
      new THREE.MeshStandardMaterial({ color: 0xdce2ea, roughness: 0.32, metalness: 0.82 })
    );
    const wheelAccent = trackD(
      new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.38, metalness: 0.42 })
    );
    const capsuleMat = trackD(
      new THREE.MeshStandardMaterial({ color: 0x334155, roughness: 0.18, metalness: 0.78 })
    );

    const outerRim = new THREE.Mesh(trackD(new THREE.TorusGeometry(33, 0.92, 10, 48)), wheelSteel);
    const innerRim = new THREE.Mesh(trackD(new THREE.TorusGeometry(24, 0.65, 10, 40)), wheelAccent);
    const hub = new THREE.Mesh(trackD(new THREE.CylinderGeometry(3.2, 3.2, 4.2, 16)), wheelAccent);
    hub.rotation.x = Math.PI / 2;
    ferrisWheel.add(outerRim, innerRim, hub);

    const spokeGeo = trackD(new THREE.BoxGeometry(0.38, 66, 0.38));
    const gondolaGeo = trackD(new THREE.BoxGeometry(2.3, 2.05, 1.85));
    for (let i = 0; i < 8; i++) {
      const sp = new THREE.Mesh(spokeGeo, wheelSteel);
      sp.rotation.z = (i / 8) * Math.PI;
      ferrisWheel.add(sp);
    }
    for (let g = 0; g < 16; g++) {
      const ga = (g / 16) * Math.PI * 2;
      const gondola = new THREE.Mesh(gondolaGeo, capsuleMat);
      gondola.position.set(Math.cos(ga) * 33, Math.sin(ga) * 33, 0);
      ferrisWheel.add(gondola);
    }
    group.add(ferrisWheel);

    const legFGeo = trackD(new THREE.BoxGeometry(2.2, 48, 2.2));
    const legL = new THREE.Mesh(legFGeo, standConcrete);
    legL.position.set(-145, 21, 320);
    legL.rotation.z = -0.22;
    const legR = new THREE.Mesh(legFGeo, standConcrete);
    legR.position.set(-145, 21, 320);
    legR.rotation.z = 0.22;
    const wheelBase = new THREE.Mesh(trackD(new THREE.BoxGeometry(28, 1.8, 10)), standConcrete);
    wheelBase.position.set(-145, 0.6, 320);
    group.add(legL, legR, wheelBase);
  }

  const sunTmp = new THREE.Vector3();
  const horTmp = new THREE.Color();
  const applyWeather = (atmo: WeatherAtmosphere) => {
    const eRad = THREE.MathUtils.degToRad(atmo.sunElevation);
    const aRad = THREE.MathUtils.degToRad(atmo.sunAzimuth);
    sunTmp
      .set(
        Math.cos(eRad) * Math.sin(aRad),
        Math.sin(eRad),
        Math.cos(eRad) * Math.cos(aRad)
      )
      .normalize();

    skyMat.uniforms.zenithColor.value.set(atmo.skyTop);
    skyMat.uniforms.midSkyColor.value.set(atmo.skyMid);
    skyMat.uniforms.horizonColor.value.set(atmo.skyHorizon);
    skyMat.uniforms.sunDir.value.copy(sunTmp);
    skyMat.uniforms.sunColor.value.set(atmo.sunColor);
    skyMat.uniforms.cloudCoverage.value = atmo.cloudCoverage;
    skyMat.uniforms.goldenGlow.value = atmo.goldenGlow;

    if (seaMatRef) {
      seaMatRef.uniforms.sunDir.value.copy(sunTmp);
      seaMatRef.uniforms.sunColor.value.set(atmo.sunColor);
      seaMatRef.uniforms.skyHorizon.value.set(atmo.skyHorizon);
    }

    trackResult.applyWeather(atmo);

    horTmp.set(atmo.skyHorizon);
    for (let i = 0; i < hillCount; i++) {
      const ring = i < 12 ? 0 : 1;
      colorTmp.copy(baseHillColor).lerp(horTmp, ring === 0 ? 0.30 : 0.60);
      hills.setColorAt(i, colorTmp);
    }
    if (hills.instanceColor) hills.instanceColor.needsUpdate = true;
  };
  applyWeather(atmosphere);

  const updateSunDirection = (elevDeg: number, azDeg: number) => {
    const eRad = THREE.MathUtils.degToRad(elevDeg);
    const aRad = THREE.MathUtils.degToRad(azDeg);
    const nextSun = skyMat.uniforms.sunDir.value as THREE.Vector3;
    nextSun
      .set(
        Math.cos(eRad) * Math.sin(aRad),
        Math.sin(eRad),
        Math.cos(eRad) * Math.cos(aRad)
      )
      .normalize();
    if (seaMatRef) {
      (seaMatRef.uniforms.sunDir.value as THREE.Vector3).copy(nextSun);
    }
  };

  let skyTime = 0;
  const updateSky = (dt: number) => {
    skyTime += dt;
    skyMat.uniforms.uTime.value = skyTime;
    trackResult.updateRain?.(dt);
  };

  // Freeze static world matrices once so Three.js skips thousands of redundant matrix updates every frame
  group.updateMatrixWorld(true);
  const dynamicKeep = ferrisWheel;
  group.traverse((obj) => {
    if (dynamicKeep) {
      let cur: THREE.Object3D | null = obj;
      while (cur) {
        if (cur === dynamicKeep) return;
        cur = cur.parent;
      }
    }
    obj.matrixAutoUpdate = false;
  });

  const treeChunks =
    (group.userData as {
      _treeChunks?: Array<{
        cx: number;
        cz: number;
        radius: number;
        mesh: THREE.InstancedMesh;
      }>;
    })._treeChunks ?? [];
  let lastChunkX = Infinity;
  let lastChunkZ = Infinity;
  const updateChunks = (camX: number, camZ: number, cullRadius: number) => {
    if (treeChunks.length === 0) return;
    const dxMove = camX - lastChunkX;
    const dzMove = camZ - lastChunkZ;
    // Update chunk visibility only after meaningful camera movement (36m hysteresis)
    if (dxMove * dxMove + dzMove * dzMove < 36 * 36) return;
    lastChunkX = camX;
    lastChunkZ = camZ;
    for (let i = 0; i < treeChunks.length; i++) {
      const ch = treeChunks[i];
      const maxD = cullRadius + ch.radius;
      const dx = ch.cx - camX;
      const dz = ch.cz - camZ;
      ch.mesh.visible = dx * dx + dz * dz <= maxD * maxD;
    }
  };

  return {
    group,
    startLights,
    ferrisWheel,
    applyWeather,
    updateSunDirection,
    updateSky,
    updateChunks,
    drivableMeshes: trackResult.drivableMeshes,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

/**
 * Builds a procedural HDR-scaled reflection environment scene matching the visible sky,
 * layered clouds, trackside horizon silhouettes (grandstands, trees/hills, sea for harbour),
 * and sunlit asphalt ground bounce so curved automotive clearcoat shows realistic highlights.
 */
export function createReflectionEnvironmentScene(
  atmo: WeatherAtmosphere,
  trackDef: TrackDefinition
): { scene: THREE.Scene; dispose: () => void } {
  const envScene = new THREE.Scene();
  const elevRad = THREE.MathUtils.degToRad(atmo.sunElevation);
  const azRad = THREE.MathUtils.degToRad(atmo.sunAzimuth);
  const sunDir = new THREE.Vector3(
    Math.cos(elevRad) * Math.sin(azRad),
    Math.sin(elevRad),
    Math.cos(elevRad) * Math.cos(azRad)
  ).normalize();

  const isHarbour = trackDef.environmentType === 'harbour';
  const isForest = trackDef.environmentType === 'forest';
  const isWet = atmo.preset === 'rain';

  const ridgeTint = isHarbour
    ? new THREE.Color('#285578')
    : isForest
    ? new THREE.Color('#1c2a1e')
    : new THREE.Color('#2f3530');

  const asphaltTint = isWet
    ? new THREE.Color('#1b222c')
    : new THREE.Color(atmo.hemiGround).multiplyScalar(0.42);

  const domeGeo = new THREE.SphereGeometry(24, 32, 20);
  const domeMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uTop: { value: new THREE.Color(atmo.skyTop) },
      uMid: { value: new THREE.Color(atmo.skyMid) },
      uHorizon: { value: new THREE.Color(atmo.skyHorizon) },
      uGround: { value: asphaltTint },
      uRidge: { value: ridgeTint },
      uSunColor: { value: new THREE.Color(atmo.sunColor) },
      uSunDir: { value: sunDir },
      uCloud: { value: atmo.cloudCoverage },
      uGolden: { value: atmo.goldenGlow },
      uWet: { value: isWet ? 1.0 : 0.0 },
      uHarbour: { value: isHarbour ? 1.0 : 0.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uTop;
      uniform vec3 uMid;
      uniform vec3 uHorizon;
      uniform vec3 uGround;
      uniform vec3 uRidge;
      uniform vec3 uSunColor;
      uniform vec3 uSunDir;
      uniform float uCloud;
      uniform float uGolden;
      uniform float uWet;
      uniform float uHarbour;
      varying vec3 vDir;

      float hash3(vec3 p) {
        p = fract(p * 0.3183099 + 0.1);
        p *= 17.0;
        return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
      }

      float noise3(vec3 x) {
        vec3 i = floor(x);
        vec3 f = fract(x);
        f = f * f * (3.0 - 2.0 * f);
        return mix(
          mix(
            mix(hash3(i + vec3(0,0,0)), hash3(i + vec3(1,0,0)), f.x),
            mix(hash3(i + vec3(0,1,0)), hash3(i + vec3(1,1,0)), f.x),
            f.y
          ),
          mix(
            mix(hash3(i + vec3(0,0,1)), hash3(i + vec3(1,0,1)), f.x),
            mix(hash3(i + vec3(0,1,1)), hash3(i + vec3(1,1,1)), f.x),
            f.y
          ),
          f.z
        );
      }

      float fbmClouds(vec3 p) {
        float v = 0.0;
        float a = 0.5;
        for (int i = 0; i < 3; i++) {
          v += a * noise3(p);
          p *= 2.07;
          a *= 0.5;
        }
        return v;
      }

      void main() {
        vec3 d = normalize(vDir);
        float h = d.y;
        float ang = atan(d.z, d.x);
        float sunDot = max(dot(d, uSunDir), 0.0);

        vec3 col;
        if (h >= 0.0) {
          float tMid = smoothstep(0.0, 0.32, h);
          float tTop = smoothstep(0.24, 0.92, h);
          col = mix(uHorizon, uMid, tMid);
          col = mix(col, uTop, tTop);

          // Soft natural atmospheric horizon scatter
          float horBand = exp(-h * 8.0);
          col += mix(uHorizon, uSunColor, 0.28) * horBand * (0.34 + uGolden * 0.34);

          // Multi-octave organic sky clouds matched to circuit atmosphere
          vec3 cloudCoord = vec3(d.xz / (h + 0.28) * 1.15, h * 0.6);
          float cVal = fbmClouds(cloudCoord);
          float cloudThresh = mix(0.56, 0.32, clamp(uCloud, 0.0, 1.0));
          float cloudPatch = smoothstep(cloudThresh, cloudThresh + 0.28, cVal);
          float cloudBandMask = smoothstep(0.04, 0.22, h) * (1.0 - smoothstep(0.72, 0.98, h));
          vec3 cloudGlow = mix(vec3(0.95, 0.96, 0.98), uSunColor, 0.18 + uGolden * 0.36);
          cloudGlow *= mix(1.0, 0.72, uWet);
          col = mix(col, cloudGlow, cloudPatch * cloudBandMask * (0.28 + uCloud * 0.38));

          // Distant treeline / hillside / harbour horizon silhouette
          float ridgeH = 0.026 + 0.018 * abs(sin(ang * 4.0 + 0.6)) + 0.012 * abs(cos(ang * 9.0 - 0.3));
          float ridgeMask = 1.0 - smoothstep(ridgeH - 0.012, ridgeH + 0.022, h);
          vec3 tracksideCol = mix(uRidge, uHorizon * 0.48, 0.42);
          col = mix(col, tracksideCol, ridgeMask * 0.72);

          // Subtle anti-solar rose warmth during golden hour
          float antiSun = pow(max(dot(d, -uSunDir), 0.0), 2.4) * uGolden * (1.0 - smoothstep(0.0, 0.28, h));
          col += vec3(0.32, 0.16, 0.24) * antiSun * 0.32;
        } else {
          // Ground hemisphere: soft dark asphalt bounce with natural horizon transition
          float tg = smoothstep(0.0, -0.35, h);
          vec3 baseGround = mix(uGround, uRidge * 0.78, uHarbour * 0.5);
          col = mix(uHorizon * 0.34, baseGround, tg);
          float lowerRim = exp(h * 11.0) * (0.2 + uWet * 0.22);
          col += uHorizon * lowerRim;
        }

        // Restrained natural solar corona & disc (avoids harsh plastic blown-out glare)
        float crispSun = pow(sunDot, 260.0) * (1.0 - uCloud * 0.72) * 2.4;
        float softSun = pow(sunDot, 22.0) * (0.16 + uGolden * 0.24) * (1.0 - uCloud * 0.55);
        col += uSunColor * (crispSun + softSun);

        gl_FragColor = vec4(col, 1.0);
      }
    `,
  });
  const dome = new THREE.Mesh(domeGeo, domeMat);
  envScene.add(dome);

  return {
    scene: envScene,
    dispose: () => {
      domeGeo.dispose();
      domeMat.dispose();
    },
  };
}
