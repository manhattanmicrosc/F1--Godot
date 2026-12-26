import * as THREE from 'three';
import {
  forwardWrapDist,
  isInProvingTunnel,
  isInWindTunnelRegion,
  PROVING_TUNNEL,
  sampleTunnelProfile,
  TrackData,
  TunnelProfileSample,
  WIND_TUNNEL,
  windTunnelLaneOffset,
} from './tracks';
import {
  createAsphaltTextures,
  createBarrierTexture,
  createBrakeBoardTexture,
  createChevronTexture,
  createConcreteTexture,
  createCrowdTexture,
  createGravelTexture,
  createGroundTexture,
  createKerbTexture,
  createStartFinishTexture,
  createTecproTexture,
} from './textures';
import { QualityPreset, WeatherPreset } from './types';
import { resolveWeatherAtmosphere, WeatherAtmosphere } from './weather';

export interface EnvironmentRig {
  group: THREE.Group;
  startLights: THREE.MeshBasicMaterial[]; // 5 FIA red start light pods
  ferrisWheel: THREE.Group | null;
  applyWeather?: (atmosphere: WeatherAtmosphere) => void;
  updateSky?: (dt: number) => void;
  updateWindTunnel?: (dt: number, windSpeedKmh: number, smokeOn: boolean) => void;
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

/** Authentic diamond-wire FIA debris catch-fence with horizontal tension cables */
function createCatchFenceTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  ctx.strokeStyle = 'rgba(175, 186, 198, 0.44)';
  ctx.lineWidth = 1.6;
  const step = 16;
  for (let i = -256; i < 512; i += step) {
    ctx.beginPath();
    ctx.moveTo(i, 0);
    ctx.lineTo(i + 256, 256);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(i, 256);
    ctx.lineTo(i + 256, 0);
    ctx.stroke();
  }

  for (const y of [24, 68, 118, 168, 218, 248]) {
    ctx.strokeStyle = 'rgba(60, 68, 78, 0.85)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(256, y);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(205, 215, 226, 0.75)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, y - 0.8);
    ctx.lineTo(256, y - 0.8);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(110, 122, 136, 0.55)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(128, 0);
  ctx.lineTo(128, 256);
  ctx.stroke();

  ctx.fillStyle = 'rgba(42, 48, 56, 0.9)';
  ctx.fillRect(0, 0, 256, 10);

  return finalizeTexture(c, maxAnisotropy, true);
}

/** Rubbered racing-line groove texture (soft dark twin tire bands + marble dust) */
function createRacingLineTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);

  const broad = ctx.createLinearGradient(0, 0, 256, 0);
  broad.addColorStop(0.0, 'rgba(12, 13, 15, 0.0)');
  broad.addColorStop(0.22, 'rgba(12, 13, 15, 0.30)');
  broad.addColorStop(0.5, 'rgba(10, 11, 13, 0.18)');
  broad.addColorStop(0.78, 'rgba(12, 13, 15, 0.30)');
  broad.addColorStop(1.0, 'rgba(12, 13, 15, 0.0)');
  ctx.fillStyle = broad;
  ctx.fillRect(0, 0, 256, 256);

  for (const cx of [78, 178]) {
    const tire = ctx.createLinearGradient(cx - 38, 0, cx + 38, 0);
    tire.addColorStop(0, 'rgba(6, 7, 9, 0)');
    tire.addColorStop(0.5, 'rgba(6, 7, 9, 0.42)');
    tire.addColorStop(1, 'rgba(6, 7, 9, 0)');
    ctx.fillStyle = tire;
    ctx.fillRect(cx - 38, 0, 76, 256);
  }

  for (let i = 0; i < 180; i++) {
    const side = seededRand(i * 3.1) > 0.5 ? 1 : 0;
    const x = side ? 214 + seededRand(i * 7.3) * 38 : seededRand(i * 7.3) * 38;
    const y = seededRand(i * 5.7) * 256;
    ctx.fillStyle = 'rgba(18, 18, 20, 0.36)';
    ctx.fillRect(x, y, 2, 2);
  }

  return finalizeTexture(c, maxAnisotropy, true);
}

/** Astroturf / concrete verge strip along outside of white lines */
function createVergeTexture(maxAnisotropy: number, isHarbour: boolean): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  if (isHarbour) {
    ctx.fillStyle = '#5a6069';
    ctx.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 32) {
      ctx.fillStyle = '#40464e';
      ctx.fillRect(0, y, 256, 3);
    }
    ctx.fillStyle = '#cfd6df';
    ctx.fillRect(0, 0, 12, 256);
  } else {
    ctx.fillStyle = '#2d5c32';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 900; i++) {
      const x = seededRand(i * 2.3) * 256;
      const y = seededRand(i * 6.1) * 256;
      ctx.fillStyle = i % 2 === 0 ? '#366b3a' : '#234a27';
      ctx.fillRect(x, y, 3, 6);
    }
    ctx.fillStyle = '#737982';
    ctx.fillRect(0, 0, 44, 256);
    ctx.fillStyle = '#2a2e35';
    for (let y = 8; y < 256; y += 22) {
      ctx.fillRect(10, y, 24, 9);
    }
  }
  return finalizeTexture(c, maxAnisotropy, true);
}

/** High-contrast Grand Prix barrier/arch sponsor fascia */
function createSponsorBannerTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  const panels = [
    { bg: '#0f172a', fg: '#f8fafc', accent: '#dc2626', label: 'APEX GP' },
    { bg: '#b91c1c', fg: '#ffffff', accent: '#fbbf24', label: 'TURBOFUEL' },
    { bg: '#111827', fg: '#34d399', accent: '#059669', label: 'HYBRID ERS' },
    { bg: '#f1f5f9', fg: '#0f172a', accent: '#dc2626', label: 'CHRONO' },
  ];

  const pw = c.width / panels.length;
  panels.forEach((p, idx) => {
    const x0 = idx * pw;
    ctx.fillStyle = p.bg;
    ctx.fillRect(x0, 0, pw, c.height);

    ctx.fillStyle = p.accent;
    ctx.beginPath();
    ctx.moveTo(x0, 0);
    ctx.lineTo(x0 + 26, 0);
    ctx.lineTo(x0 + 8, c.height);
    ctx.lineTo(x0, c.height);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = 'rgba(255,255,255,0.12)';
    ctx.fillRect(x0, 0, pw, 5);
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.fillRect(x0, c.height - 6, pw, 6);

    ctx.fillStyle = p.fg;
    ctx.font = 'bold 42px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.label, x0 + pw * 0.54, c.height * 0.52);
  });

  return finalizeTexture(c, maxAnisotropy, true);
}

/** LED timing gantry banner */
function createTimingBoardTexture(maxAnisotropy: number, subtitle: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 160;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#0c1016';
  ctx.fillRect(0, 0, c.width, c.height);

  ctx.fillStyle = 'rgba(255,255,255,0.03)';
  for (let y = 0; y < c.height; y += 6) {
    ctx.fillRect(0, y, c.width, 1);
  }

  ctx.fillStyle = '#dc2626';
  ctx.fillRect(0, 0, c.width, 10);
  ctx.fillRect(0, c.height - 10, c.width, 10);

  const sq = 16;
  for (let row = 0; row < 6; row++) {
    for (let col = 0; col < 4; col++) {
      ctx.fillStyle = (row + col) % 2 === 0 ? '#f8fafc' : '#111827';
      ctx.fillRect(24 + col * sq, 32 + row * sq, sq, sq);
      ctx.fillRect(c.width - 88 + col * sq, 32 + row * sq, sq, sq);
    }
  }

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 62px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(subtitle, c.width * 0.5, c.height * 0.53);

  return finalizeTexture(c, maxAnisotropy, true);
}

/** Crisp FIA Pit-Lane 80 km/h speed limit board */
function createPitSpeedSignTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#181c24';
  ctx.fillRect(0, 0, 256, 256);

  ctx.beginPath();
  ctx.arc(128, 128, 106, 0, Math.PI * 2);
  ctx.fillStyle = '#f8fafc';
  ctx.fill();
  ctx.lineWidth = 22;
  ctx.strokeStyle = '#dc2626';
  ctx.stroke();

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 104px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('80', 128, 134);

  return finalizeTexture(c, maxAnisotropy, true);
}

/** FIA Digital trackside LED flag panel */
function createDigitalFlagTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 128;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#0b0e14';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = '#2a3140';
  ctx.lineWidth = 8;
  ctx.strokeRect(4, 4, 120, 120);

  for (let y = 20; y <= 108; y += 16) {
    for (let x = 20; x <= 108; x += 16) {
      ctx.beginPath();
      ctx.arc(x, y, 4.4, 0, Math.PI * 2);
      ctx.fillStyle = '#14b866';
      ctx.fill();
    }
  }
  return finalizeTexture(c, maxAnisotropy, true);
}

/** DRS Overhead Sign Texture */
function createDrsSignTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 96;
  const ctx = c.getContext('2d')!;

  ctx.fillStyle = '#065f46';
  ctx.fillRect(0, 0, 512, 96);
  ctx.fillStyle = '#10b981';
  ctx.fillRect(0, 0, 512, 8);
  ctx.fillRect(0, 88, 512, 8);

  ctx.fillStyle = '#ecfdf5';
  ctx.font = 'bold 54px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('DRS ZONE', 256, 51);

  return finalizeTexture(c, maxAnisotropy, true);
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

/** Stacked vulcanized tire-wall texture for high-impact corner traps */
function createTireWallTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = '#14161a';
  ctx.fillRect(0, 0, 256, 128);

  for (let row = 0; row < 4; row++) {
    for (let col = 0; col < 8; col++) {
      const x = col * 32 + 16;
      const y = row * 32 + 16;
      ctx.fillStyle = '#22262e';
      ctx.fillRect(x - 14, y - 12, 28, 24);
      ctx.fillStyle = '#111318';
      ctx.fillRect(x - 14, y - 2, 28, 4);
      ctx.fillStyle = '#2e333d';
      ctx.fillRect(x - 12, y - 10, 24, 5);
    }
  }
  ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
  ctx.fillRect(0, 56, 256, 16);

  return finalizeTexture(c, maxAnisotropy, true);
}

/* -------------------------------------------------------------------------- */
/*  Organic geometry helpers                                                  */
/* -------------------------------------------------------------------------- */

function createOrganicCanopyGeometry(isPine: boolean): THREE.BufferGeometry {
  const geo = isPine
    ? new THREE.CylinderGeometry(0.35, 3.9, 11.8, 14, 6)
    : new THREE.SphereGeometry(4.2, 16, 12);

  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    if (isPine) {
      const t = (y + 5.9) / 11.8;
      const tier = 1.0 + 0.30 * Math.sin(t * Math.PI * 6.5);
      const lump =
        1.0 +
        0.16 * Math.sin(x * 1.9 + y * 2.3) +
        0.12 * Math.cos(z * 2.1 - y * 1.7);
      pos.setX(i, x * tier * lump);
      pos.setZ(i, z * tier * lump);
    } else {
      const lump =
        1.0 +
        0.24 * Math.sin(x * 0.95 + y * 1.1) * Math.cos(z * 0.9) +
        0.12 * Math.sin(x * 2.3 - z * 2.1);
      pos.setX(i, x * lump * 1.16);
      pos.setY(i, y * lump * 0.80);
      pos.setZ(i, z * lump * 1.16);
    }
  }
  geo.computeVertexNormals();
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

  const skyRadius = Math.max(2600, trackMaxRad + 2400);
  const skyGeo = trackD(new THREE.SphereGeometry(skyRadius, 40, 24));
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
        uniform float uTime;
        varying vec3 vWorldDir;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        // Fast rotated 4-octave FBM for layered volumetric cumulus & high cirrus
        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.54;
          mat2 rot = mat2(0.80, 0.60, -0.60, 0.80);
          for (int i = 0; i < 4; i++) {
            v += a * noise(p);
            p = rot * p * 2.06 + vec2(1.7, 9.2);
            a *= 0.49;
          }
          return v;
        }

        float hgPhase(float cosTheta, float g) {
          float g2 = g * g;
          return (1.0 - g2) / (4.0 * 3.14159265 * pow(max(0.001, 1.0 + g2 - 2.0 * g * cosTheta), 1.5));
        }

        void main() {
          vec3 dir = normalize(vWorldDir);
          vec3 sDir = normalize(sunDir);
          float h = clamp(dir.y, 0.0, 1.0);
          float stormFactor = smoothstep(0.55, 0.92, cloudCoverage);

          // Rayleigh vertical atmospheric gradient with rich zenith depth
          vec3 zenithDeep = mix(zenithColor * 0.88, vec3(0.14, 0.17, 0.22), stormFactor * 0.55);
          vec3 midRich = mix(midSkyColor, vec3(0.28, 0.33, 0.40), stormFactor * 0.48);
          vec3 horRich = mix(horizonColor, vec3(0.46, 0.50, 0.56), stormFactor * 0.45);

          vec3 col = mix(horRich, midRich, pow(smoothstep(0.0, 0.32, h), 0.72));
          col = mix(col, zenithDeep, pow(smoothstep(0.12, 0.94, h), 0.82));

          // Ground-hemisphere soft darkening so reflections feel physically grounded
          if (dir.y < 0.0) {
            float gDrop = clamp(-dir.y * 3.5, 0.0, 1.0);
            col = mix(horRich, horRich * 0.38, gDrop);
          }

          // Mie forward atmospheric scattering + crisp solar corona & disc
          float sunCos = max(dot(dir, sDir), 0.0);
          float mieWide = hgPhase(sunCos, 0.62) * (1.0 - stormFactor * 0.72);
          float mieTight = pow(sunCos, 18.0) * (1.0 - stormFactor * 0.65);
          float warmBoost = 1.0 + goldenGlow * 1.55;
          vec3 warmScatter = mix(sunColor, vec3(1.0, 0.62, 0.28), goldenGlow * 0.52);

          col += warmScatter * mieWide * 0.28 * warmBoost * (1.0 - h * 0.38);
          col += sunColor * mieTight * 0.28 * (1.0 + goldenGlow * 0.75);
          col += sunColor * pow(sunCos, 120.0) * 0.62 * (1.0 - stormFactor * 0.8);

          // Anti-solar belt of Venus warm rose glow near horizon during golden hour
          float antiSun = pow(max(dot(dir, -sDir), 0.0), 2.2) * goldenGlow * (1.0 - smoothstep(0.0, 0.24, h));
          col += vec3(0.42, 0.24, 0.38) * antiSun * 0.24;

          float sunDiscMask = 1.0 - smoothstep(0.24, 0.56, cloudCoverage);
          col += sunColor * smoothstep(0.9988, 0.99978, sunCos) * 4.2 * sunDiscMask;

          // Multi-layer drifting clouds
          if (dir.y > 0.01) {
            // Layer 1: High windswept cirrus wisps
            vec2 cirrusUV = dir.xz / (dir.y + 0.28) * 1.9 + vec2(uTime * 0.0032, -uTime * 0.0014);
            float cWarp = fbm(cirrusUV * 0.65);
            float cirrusShape = fbm(cirrusUV * vec2(2.2, 0.68) + vec2(cWarp * 0.9, -0.45));
            float cirrus = smoothstep(0.54 - cloudCoverage * 0.24, 0.88, cirrusShape);
            float cirrusMask = smoothstep(0.04, 0.24, h) * (1.0 - smoothstep(0.58, 0.96, h));
            vec3 cirrusCol = mix(vec3(0.97, 0.98, 1.0), warmScatter, 0.26 + goldenGlow * 0.54 + 0.24 * pow(sunCos, 2.5));
            col = mix(col, cirrusCol, cirrus * cirrusMask * (0.22 + cloudCoverage * 0.28) * (1.0 - stormFactor * 0.3));

            // Layer 2: Sculpted lit cumulus deck with directional self-shadowing
            vec2 cloudUV = dir.xz / (dir.y + 0.14) * 1.12 + vec2(uTime * 0.0068, uTime * 0.0022);
            float domainWarp = fbm(cloudUV * 0.52) * 0.42;
            vec2 warpedUV = cloudUV + vec2(domainWarp, -domainWarp * 0.64);

            float densityRaw = fbm(warpedUV);
            float detail = noise(warpedUV * 4.2 + vec2(3.4, -1.9));
            float cloudShape = densityRaw * 0.78 + detail * 0.22;
            float density = smoothstep(0.47 - cloudCoverage * 0.36, 0.84 - cloudCoverage * 0.16, cloudShape);

            // Sample toward sun for realistic volumetric crest lighting & dark undersides
            vec2 sunStep = sDir.xz * 0.095;
            float sunSample = fbm(warpedUV + sunStep);
            float sunSampleFar = fbm(warpedUV + sunStep * 2.1);
            float lightTransmittance = clamp(0.50 + (densityRaw - (sunSample * 0.65 + sunSampleFar * 0.35)) * 4.8, 0.0, 1.0);
            float silverLining = pow(sunCos, 5.5) * (1.0 - smoothstep(0.40, 0.78, cloudShape)) * density;
            float altitudeLit = smoothstep(0.06, 0.48, h);

            vec3 cloudShadow = mix(horRich * 0.68, vec3(0.22, 0.27, 0.35), 0.56 + stormFactor * 0.34);
            vec3 cloudLit = mix(vec3(1.0, 0.99, 0.98), warmScatter, 0.22 + goldenGlow * 0.52 + 0.30 * pow(sunCos, 2.2));
            cloudLit = mix(cloudLit, vec3(0.62, 0.66, 0.72), stormFactor * 0.52);

            float shade = smoothstep(0.08, 0.88, lightTransmittance * 0.82 + altitudeLit * 0.18);
            vec3 cloudCol = mix(cloudShadow, cloudLit, shade);
            cloudCol += warmScatter * silverLining * (0.65 + goldenGlow * 0.75) * (1.0 - stormFactor * 0.55);

            float cloudFade = smoothstep(0.015, 0.14, h) * (1.0 - smoothstep(0.54, 0.95, h));
            col = mix(col, cloudCol, density * cloudFade * (0.66 + cloudCoverage * 0.30));
          }

          // Smooth atmospheric horizon haze tying terrain hills seamlessly to sky
          float horizonHaze = pow(1.0 - h, mix(8.2, 4.4, goldenGlow));
          vec3 hazeCol = mix(horRich, warmScatter, (0.10 + goldenGlow * 0.30) * pow(sunCos, 1.8));
          col = mix(col, hazeCol, horizonHaze * (0.76 + goldenGlow * 0.18 + stormFactor * 0.10));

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

    // Fast 3x3 bucket check covers >= 128m around the vertex at exact stride 1
    for (let dxCell = -2; dxCell <= 2; dxCell++) {
      for (let dzCell = -2; dzCell <= 2; dzCell++) {
        const list = gridBuckets.get(bucketKey(cx + dxCell, cz + dzCell));
        if (!list) continue;
        for (let m = 0; m < list.length; m++) {
          const k = list[m];
          const dx = gx - track.posX[k];
          const dz = gz - track.posZ[k];
          const d2 = dx * dx + dz * dz;
          if (d2 < minDistSq) {
            minDistSq = d2;
            nearestY = track.posY[k];
          }
          if (track.isPitActive[k] === 1) {
            const pOff = track.pitOffset[k];
            const pdx = gx - (track.posX[k] + track.flatNormX[k] * pOff);
            const pdz = gz - (track.posZ[k] + track.flatNormZ[k] * pOff);
            const pd2 = pdx * pdx + pdz * pdz;
            if (pd2 < minDistSq) {
              minDistSq = pd2;
              nearestY = track.posY[k];
            }
          }
        }
      }
    }

    // Fallback when far from every road bucket (always >= 128m away -> safely flat/rolling hills)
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

    // Strictly flat recessed apron within 115m of any road/pit lane so triangles NEVER poke through asphalt
    const roadBlend = THREE.MathUtils.smoothstep(minDist, 92, 340);
    const hillBlend = THREE.MathUtils.smoothstep(minDist, 125, 420);
    const isProving = def.id === 'proving_ground';
    const hillScale = isProving ? 0.18 : 1.0;
    const hillNoise =
      (Math.sin(gx * 0.0042) * Math.cos(gz * 0.0042) * 26 +
        Math.sin(gx * 0.0105 + gz * 0.0085) * 9) *
      hillScale;
    const baseElev = def.environmentType === 'harbour' && gx < -140 ? -2.4 : nearestY - 0.68;
    const farBase = def.environmentType === 'harbour' && gx < -140 ? -2.4 : -0.45;
    const elev = THREE.MathUtils.lerp(baseElev, farBase, roadBlend);
    return { y: elev + Math.max(0, hillNoise) * hillBlend, minDist };
  };

  const groundTex = trackD(createGroundTexture(def, maxAnisotropy));
  const groundSize = Math.max(4800, Math.ceil((trackMaxRad * 2 + 3400) / 200) * 200);
  const groundSegs = quality === 'high' ? 112 : quality === 'medium' ? 84 : 60;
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
    const seaGeo = trackD(new THREE.PlaneGeometry(2500, 2500, 56, 56));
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
  /* 3. Track Surface, Rubbered Racing Line, Verges, Kerbs & FIA Barriers     */
  /* ------------------------------------------------------------------------ */
  const asphalt = createAsphaltTextures(def.asphaltTone, maxAnisotropy);
  const kerbTex = createKerbTexture(def.kerbPrimary, def.kerbSecondary, maxAnisotropy);
  const gravelTex = createGravelTexture(maxAnisotropy);
  const barrierTex =
    def.environmentType === 'harbour'
      ? createBarrierTexture(maxAnisotropy)
      : createTecproTexture(maxAnisotropy);
  const concreteTex = createConcreteTexture('#aeb4bc', maxAnisotropy);
  const darkConcreteTex = createConcreteTexture('#474c54', maxAnisotropy);
  const racingLineTex = createRacingLineTexture(maxAnisotropy);
  const vergeTex = createVergeTexture(maxAnisotropy, def.environmentType === 'harbour');
  const fenceTex = createCatchFenceTexture(maxAnisotropy);
  const bannerTex = createSponsorBannerTexture(maxAnisotropy);
  const tireWallTex = createTireWallTexture(maxAnisotropy);
  trackD(asphalt.map);
  trackD(asphalt.bumpMap);
  trackD(asphalt.roughnessMap);
  trackD(kerbTex);
  trackD(gravelTex);
  trackD(barrierTex);
  trackD(concreteTex);
  trackD(darkConcreteTex);
  trackD(racingLineTex);
  trackD(vergeTex);
  trackD(fenceTex);
  trackD(bannerTex);
  trackD(tireWallTex);

  const halfW = def.width * 0.5;
  const runoffW = def.environmentType === 'harbour' ? 2.6 : 11.8;

  const trackGeo = trackD(buildSplineRibbon(track, -halfW, halfW, 0.04, 16, true));
  const trackMat = trackD(
    new THREE.MeshStandardMaterial({
      map: asphalt.map,
      roughnessMap: asphalt.roughnessMap,
      roughness: THREE.MathUtils.clamp(atmosphere.asphaltRoughnessMul, 0.22, 1.0),
      metalness: 0.10 + atmosphere.asphaltMetalnessAdd,
      envMapIntensity: atmosphere.preset === 'rain' ? 2.05 : atmosphere.preset === 'golden' ? 1.35 : 1.08,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: 0,
      polygonOffsetUnits: 0,
      ...(quality !== 'low' ? { bumpMap: asphalt.bumpMap, bumpScale: 0.056 } : {}),
    })
  );
  const trackMesh = new THREE.Mesh(trackGeo, trackMat);
  trackMesh.receiveShadow = quality !== 'low';
  group.add(trackMesh);

  const grooveGeo = trackD(buildRacingLineRibbon(track, def.width * 0.44, 0.065, 18));
  const grooveMat = trackD(
    new THREE.MeshStandardMaterial({
      map: racingLineTex,
      transparent: true,
      opacity: 0.74,
      roughness: atmosphere.preset === 'rain' ? 0.28 : 0.46,
      metalness: atmosphere.preset === 'rain' ? 0.16 : 0.08,
      envMapIntensity: atmosphere.preset === 'rain' ? 1.85 : 1.25,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const grooveMesh = new THREE.Mesh(grooveGeo, grooveMat);
  grooveMesh.receiveShadow = quality !== 'low';
  group.add(grooveMesh);

  const edgeLineMat = trackD(
    new THREE.MeshStandardMaterial({
      color: 0xdce2ea,
      roughness: 0.74,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    })
  );
  const leftEdgeGeo = trackD(buildSplineRibbon(track, -halfW + 0.14, -halfW + 0.38, 0.072, 16, true));
  const rightEdgeGeo = trackD(buildSplineRibbon(track, halfW - 0.38, halfW - 0.14, 0.072, 16, true));
  group.add(new THREE.Mesh(leftEdgeGeo, edgeLineMat), new THREE.Mesh(rightEdgeGeo, edgeLineMat));

  const vergeW = def.environmentType === 'harbour' ? 0.95 : 1.9;
  const vergeMat = trackD(
    new THREE.MeshStandardMaterial({
      map: vergeTex,
      roughness: def.environmentType === 'harbour' ? 0.85 : 0.92,
      metalness: 0.02,
    })
  );
  const pitSide = def.pitSide;
  const leftVergeGeo = trackD(
    buildSplineRibbon(track, -halfW - vergeW, -halfW - 0.04, -0.012, 8, false, pitSide === -1)
  );
  const rightVergeGeo = trackD(
    buildSplineRibbon(track, halfW + 0.04, halfW + vergeW, -0.012, 8, false, pitSide === 1)
  );
  group.add(new THREE.Mesh(leftVergeGeo, vergeMat), new THREE.Mesh(rightVergeGeo, vergeMat));

  const runoffMat = trackD(
    new THREE.MeshStandardMaterial({
      map: def.environmentType === 'harbour' ? asphalt.map : gravelTex,
      roughness: def.environmentType === 'harbour' ? 0.88 : 0.97,
      metalness: 0.02,
      color: def.environmentType === 'harbour' ? 0x5c636d : 0xd4c5ab,
    })
  );
  const leftRunoffGeo = trackD(
    buildSplineRibbon(track, -halfW - runoffW, -halfW - vergeW + 0.1, -0.048, 10, false, pitSide === -1)
  );
  const rightRunoffGeo = trackD(
    buildSplineRibbon(track, halfW + vergeW - 0.1, halfW + runoffW, -0.048, 10, false, pitSide === 1)
  );
  const leftRunoff = new THREE.Mesh(leftRunoffGeo, runoffMat);
  const rightRunoff = new THREE.Mesh(rightRunoffGeo, runoffMat);
  leftRunoff.receiveShadow = quality === 'high';
  rightRunoff.receiveShadow = quality === 'high';
  group.add(leftRunoff, rightRunoff);

  const kerbMat = trackD(
    new THREE.MeshStandardMaterial({
      map: kerbTex,
      roughness: atmosphere.preset === 'rain' ? 0.36 : 0.62,
      metalness: atmosphere.preset === 'rain' ? 0.14 : 0.08,
      envMapIntensity: atmosphere.preset === 'rain' ? 1.55 : 1.05,
      side: THREE.DoubleSide,
    })
  );
  const leftKerbGeo = trackD(buildKerbGeometry(track, 'left'));
  const rightKerbGeo = trackD(buildKerbGeometry(track, 'right'));
  group.add(new THREE.Mesh(leftKerbGeo, kerbMat), new THREE.Mesh(rightKerbGeo, kerbMat));

  const barrierMat = trackD(
    new THREE.MeshStandardMaterial({
      map: barrierTex,
      roughness: def.environmentType === 'harbour' ? 0.34 : 0.66,
      metalness: def.environmentType === 'harbour' ? 0.78 : 0.22,
      side: THREE.DoubleSide,
    })
  );
  const railMat = trackD(
    new THREE.MeshStandardMaterial({
      color: 0xaab4c0,
      roughness: 0.30,
      metalness: 0.85,
    })
  );
  const bOffset = halfW + runoffW;
  const leftWallGeo = trackD(buildBarrierWall(track, -bOffset, 1.42, -0.1, 14, pitSide === -1));
  const rightWallGeo = trackD(buildBarrierWall(track, bOffset, 1.42, -0.1, 14, pitSide === 1));
  group.add(new THREE.Mesh(leftWallGeo, barrierMat), new THREE.Mesh(rightWallGeo, barrierMat));

  const leftRailGeo = trackD(
    buildSplineRibbon(track, -bOffset - 0.14, -bOffset + 0.14, 1.34, 8, false, false, pitSide === -1)
  );
  const rightRailGeo = trackD(
    buildSplineRibbon(track, bOffset - 0.14, bOffset + 0.14, 1.34, 8, false, false, pitSide === 1)
  );
  group.add(new THREE.Mesh(leftRailGeo, railMat), new THREE.Mesh(rightRailGeo, railMat));

  if (quality !== 'low') {
    const fenceMat = trackD(
      new THREE.MeshStandardMaterial({
        map: fenceTex,
        transparent: true,
        alphaTest: 0.08,
        roughness: 0.42,
        metalness: 0.76,
        side: THREE.DoubleSide,
        depthWrite: false,
      })
    );
    const leftFenceGeo = trackD(buildBarrierWall(track, -bOffset, 3.55, 1.34, 6.5, pitSide === -1));
    const rightFenceGeo = trackD(buildBarrierWall(track, bOffset, 3.55, 1.34, 6.5, pitSide === 1));
    group.add(new THREE.Mesh(leftFenceGeo, fenceMat), new THREE.Mesh(rightFenceGeo, fenceMat));

    const fenceStep = quality === 'high' ? 5 : 8;
    const postCountPerSide = Math.ceil(n / fenceStep);
    const postGeo = trackD(new THREE.BoxGeometry(0.11, 3.7, 0.11));
    const outriggerGeo = trackD(new THREE.BoxGeometry(0.09, 0.09, 0.92));
    const postMat = trackD(new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.40, metalness: 0.80 }));
    const totalPosts = postCountPerSide * 2;
    const fencePosts = new THREE.InstancedMesh(postGeo, postMat, totalPosts);
    const outriggers = new THREE.InstancedMesh(outriggerGeo, postMat, totalPosts);

    let pIdx = 0;
    for (let i = 0; i < n; i += fenceStep) {
      if (Math.abs(track.bank[i]) > 0.25) continue;
      if (isInProvingTunnel(def.id, i / n)) continue;
      const yaw = Math.atan2(track.tanX[i], track.tanZ[i]);
      const fnx = track.flatNormX[i];
      const fnz = track.flatNormZ[i];
      for (const side of [-1, 1] as const) {
        if (pIdx >= totalPosts) break;
        let latDist = bOffset;
        if (side === pitSide && track.isPitActive[i] === 1) {
          latDist = Math.max(latDist, Math.abs(track.pitOffset[i]) + 5.35);
        } else if (side === WIND_TUNNEL.side && isInWindTunnelRegion(def.id, i / n)) {
          latDist = Math.max(
            latDist,
            Math.abs(windTunnelLaneOffset(i / n)) + WIND_TUNNEL.bayHalfWidth + 0.65
          );
        }
        const px = track.posX[i] + fnx * side * latDist;
        const py = track.posY[i];
        const pz = track.posZ[i] + fnz * side * latDist;

        dummy.position.set(px, py + 3.15, pz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        fencePosts.setMatrixAt(pIdx, dummy.matrix);

        dummy.position.set(
          px - fnx * side * 0.34,
          py + 5.10,
          pz - fnz * side * 0.34
        );
        dummy.rotation.set(0, yaw + Math.PI * 0.5, side * -0.45);
        dummy.updateMatrix();
        outriggers.setMatrixAt(pIdx, dummy.matrix);
        pIdx++;
      }
    }
    fencePosts.count = pIdx;
    outriggers.count = pIdx;
    fencePosts.instanceMatrix.needsUpdate = true;
    outriggers.instanceMatrix.needsUpdate = true;
    fencePosts.computeBoundingSphere();
    outriggers.computeBoundingSphere();
    group.add(fencePosts, outriggers);
  }

  /* ------------------------------------------------------------------------ */
  /* Proper Realistic Pit Lane: Apron, Curved Wall, Fast Lane, Boxes & Lights */
  /* ------------------------------------------------------------------------ */
  const pitGeo = trackD(buildPitLaneRibbon(track, 9.6));
  const pitMat = trackD(
    new THREE.MeshStandardMaterial({
      map: asphalt.map,
      color: 0x3b4048,
      roughness: 0.84,
      metalness: 0.05,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const pitMesh = new THREE.Mesh(pitGeo, pitMat);
  pitMesh.receiveShadow = quality !== 'low';
  group.add(pitMesh);

  // Concrete garage service apron covering space between pit wall and garage doors
  const apronGeo = trackD(buildPitServiceApron(track, halfW + 3.2, halfW + 17.5));
  const apronMat = trackD(
    new THREE.MeshStandardMaterial({
      map: darkConcreteTex,
      color: 0x676e78,
      roughness: 0.90,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: 0,
      polygonOffsetUnits: 0,
    })
  );
  const apronMesh = new THREE.Mesh(apronGeo, apronMat);
  apronMesh.receiveShadow = quality !== 'low';
  group.add(apronMesh);

  const pitLineMat = trackD(
    new THREE.MeshStandardMaterial({ color: 0xeab308, roughness: 0.72, polygonOffset: true, polygonOffsetFactor: -2 })
  );
  const pitWhiteLineMat = trackD(
    new THREE.MeshStandardMaterial({ color: 0xf1f5f9, roughness: 0.68, polygonOffset: true, polygonOffsetFactor: -3 })
  );
  const pitPlayerBoxMat = trackD(
    new THREE.MeshStandardMaterial({ color: 0xe10600, roughness: 0.58, polygonOffset: true, polygonOffsetFactor: -3 })
  );
  const gantrySteel = trackD(new THREE.MeshStandardMaterial({ color: 0x222730, roughness: 0.36, metalness: 0.85 }));
  const gantryAccent = trackD(new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.42, metalness: 0.25 }));
  const bannerMat = trackD(new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.46, metalness: 0.14 }));
  const pwConcreteMat = trackD(new THREE.MeshStandardMaterial({ map: concreteTex, color: 0xc2c8d0, roughness: 0.78 }));

  // Spline-curved fast lane line separating through traffic from garage pit boxes
  const fastLaneLineGeo = trackD(buildPitLaneOffsetLine(track, pitSide * -2.2, 0.20));
  group.add(new THREE.Mesh(fastLaneLineGeo, pitWhiteLineMat));
  const outerPitLineGeo = trackD(buildPitLaneOffsetLine(track, pitSide * 4.4, 0.18));
  group.add(new THREE.Mesh(outerPitLineGeo, pitLineMat));

  // Spline-curved solid concrete pit wall between main track and pit lane (pitT 0.14..0.86)
  const pitWallCurvedGeo = trackD(buildCurvedPitWall(track, halfW + 3.2, 1.32, 0.76));
  const pitWallCurved = new THREE.Mesh(pitWallCurvedGeo, pwConcreteMat);
  pitWallCurved.castShadow = quality !== 'low';
  pitWallCurved.receiveShadow = quality !== 'low';
  group.add(pitWallCurved);

  track.sampleAtS(def.pitBoxS, sfSample);
  const pitComplexYaw = Math.atan2(sfSample.tx, sfSample.tz);

  const pitWallGrp = new THREE.Group();
  pitWallGrp.position.set(
    sfSample.x + sfSample.nx * pitSide * (halfW + 3.2),
    sfSample.y,
    sfSample.z + sfSample.nz * pitSide * (halfW + 3.2)
  );
  pitWallGrp.rotation.y = pitComplexYaw;

  const pwBannerGeo = trackD(new THREE.BoxGeometry(0.84, 0.88, 124));
  const pwBanner = new THREE.Mesh(pwBannerGeo, bannerMat);
  pwBanner.position.set(pitSide * -0.05, 0.80, 0);
  pitWallGrp.add(pwBanner);

  // Race-engineer pit wall telemetry stands/canopies
  const boothCanopyGeo = trackD(new THREE.BoxGeometry(1.75, 0.14, 7.6));
  const boothDeskGeo = trackD(new THREE.BoxGeometry(0.95, 1.05, 6.8));
  const boothScreenGeo = trackD(new THREE.BoxGeometry(0.10, 0.52, 1.35));
  const boothScreenMat = trackD(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
  const boothPostGeo = trackD(new THREE.BoxGeometry(0.12, 2.5, 0.12));

  for (let b = 0; b < 5; b++) {
    const bz = -44 + b * 22;
    const canopy = new THREE.Mesh(boothCanopyGeo, gantrySteel);
    canopy.position.set(pitSide * 0.4, 2.85, bz);
    const desk = new THREE.Mesh(boothDeskGeo, gantrySteel);
    desk.position.set(pitSide * 0.4, 1.45, bz);
    pitWallGrp.add(canopy, desk);

    for (const sz of [-2.2, 0, 2.2]) {
      const scr = new THREE.Mesh(boothScreenGeo, boothScreenMat);
      scr.position.set(pitSide * 0.2, 2.02, bz + sz);
      pitWallGrp.add(scr);
    }
    for (const pz of [-3.4, 3.4]) {
      const bp = new THREE.Mesh(boothPostGeo, gantrySteel);
      bp.position.set(pitSide * 0.4, 1.65, bz + pz);
      pitWallGrp.add(bp);
    }
  }
  group.add(pitWallGrp);

  // 10 Painted Team Pit Boxes along working lane (highlight center player pit box in red/amber!)
  const boxSideGeo = trackD(new THREE.PlaneGeometry(0.18, 6.2));
  const boxBackGeo = trackD(new THREE.PlaneGeometry(3.4, 0.22));
  const boxGuideGeo = trackD(new THREE.PlaneGeometry(0.14, 5.2));
  const pitBoxesGrp = new THREE.Group();
  const pitBoxCenterDist = halfW + 10.6;
  pitBoxesGrp.position.set(
    sfSample.x + sfSample.nx * pitSide * pitBoxCenterDist,
    sfSample.y + 0.068,
    sfSample.z + sfSample.nz * pitSide * pitBoxCenterDist
  );
  pitBoxesGrp.rotation.y = pitComplexYaw;

  for (let g = 0; g < 10; g++) {
    const gz = -50.4 + g * 11.2;
    const isPlayerBox = g === 4 || g === 5;
    const mat = isPlayerBox ? pitPlayerBoxMat : pitWhiteLineMat;
    const leftB = new THREE.Mesh(boxSideGeo, mat);
    leftB.rotation.x = -Math.PI / 2;
    leftB.position.set(-1.65, 0, gz);
    const rightB = new THREE.Mesh(boxSideGeo, mat);
    rightB.rotation.x = -Math.PI / 2;
    rightB.position.set(1.65, 0, gz);
    const frontStop = new THREE.Mesh(boxBackGeo, isPlayerBox ? pitLineMat : mat);
    frontStop.rotation.x = -Math.PI / 2;
    frontStop.position.set(0, 0, gz + 3.1);
    const centerGuide = new THREE.Mesh(boxGuideGeo, mat);
    centerGuide.rotation.x = -Math.PI / 2;
    centerGuide.position.set(0, 0, gz + 0.4);
    pitBoxesGrp.add(leftB, rightB, frontStop, centerGuide);
  }
  group.add(pitBoxesGrp);

  // Pit Entry & Exit 80 km/h Speed Limit Gantries, Painted White Lines & Beacon Lights
  const speedTex = trackD(createPitSpeedSignTexture(maxAnisotropy));
  const speedMat = trackD(new THREE.MeshStandardMaterial({ map: speedTex, roughness: 0.42 }));
  const speedGeo = trackD(new THREE.BoxGeometry(1.35, 1.35, 0.14));
  const signPostGeo = trackD(new THREE.CylinderGeometry(0.065, 0.075, 3.6, 8));
  const speedLineGeo = trackD(new THREE.PlaneGeometry(8.8, 0.42));
  const beaconGeo = trackD(new THREE.BoxGeometry(0.45, 0.9, 0.45));
  const entryBeaconMat = trackD(new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
  const exitBeaconMat = trackD(new THREE.MeshBasicMaterial({ color: 0x22c55e }));

  const totalPitLenS = forwardWrapDist(def.pitLaneStartS, def.pitLaneEndS);
  for (const isEntry of [true, false]) {
    const lineS = track.wrapS(def.pitLaneStartS + totalPitLenS * (isEntry ? 0.14 : 0.86));
    track.sampleAtS(lineS, sfSample);
    const pitIdx = track.sampleIndex(lineS);
    const yaw = Math.atan2(sfSample.tx, sfSample.tz);
    const pOff = track.pitOffset[pitIdx];

    // White transverse speed-limit line painted right across pit lane asphalt
    const sLine = new THREE.Mesh(speedLineGeo, pitWhiteLineMat);
    sLine.rotation.x = -Math.PI / 2;
    sLine.rotation.z = -yaw;
    sLine.position.set(
      sfSample.x + track.flatNormX[pitIdx] * pOff,
      sfSample.y + 0.072,
      sfSample.z + track.flatNormZ[pitIdx] * pOff
    );
    group.add(sLine);

    // Track-facing pit wall 80 km/h sign & glowing entry/exit beacon
    const sg = new THREE.Group();
    sg.position.set(
      sfSample.x + track.flatNormX[pitIdx] * pitSide * (halfW + 3.2),
      sfSample.y,
      sfSample.z + track.flatNormZ[pitIdx] * pitSide * (halfW + 3.2)
    );
    sg.rotation.y = yaw;
    const post = new THREE.Mesh(signPostGeo, gantrySteel);
    post.position.y = 1.8;
    const face = new THREE.Mesh(speedGeo, speedMat);
    face.position.y = 3.2;
    const beacon = new THREE.Mesh(beaconGeo, isEntry ? entryBeaconMat : exitBeaconMat);
    beacon.position.y = 4.35;
    sg.add(post, face, beacon);
    group.add(sg);
  }

  /* ------------------------------------------------------------------------ */
  /* 4. Start/Finish Checkered Line & FIA Grid Brackets                       */
  /* ------------------------------------------------------------------------ */
  const sfTex = trackD(createStartFinishTexture(maxAnisotropy));
  const sfGeo = trackD(new THREE.PlaneGeometry(def.width - 0.8, 3.4));
  const sfMat = trackD(
    new THREE.MeshStandardMaterial({
      map: sfTex,
      roughness: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
    })
  );
  track.sampleAtS(0, sfSample);
  const sfMesh = new THREE.Mesh(sfGeo, sfMat);
  sfMesh.rotation.x = -Math.PI / 2;
  sfMesh.rotation.z = -Math.atan2(sfSample.tx, sfSample.tz);
  sfMesh.position.set(sfSample.x, sfSample.y + 0.095, sfSample.z);
  group.add(sfMesh);

  const gridFrontGeo = trackD(new THREE.PlaneGeometry(2.5, 0.22));
  const gridSideGeo = trackD(new THREE.PlaneGeometry(0.18, 2.2));
  const gridLineMat = trackD(
    new THREE.MeshStandardMaterial({
      color: 0xdce2ea,
      roughness: 0.76,
      transparent: true,
      opacity: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  for (let i = 0; i < 20; i++) {
    const slotDist = 10 + i * 7.2;
    const gs = track.wrapS(1 - slotDist / track.totalLength);
    track.sampleAtS(gs, sfSample);
    const lat = (i % 2 === 0 ? -1 : 1) * 2.4;
    const yaw = Math.atan2(sfSample.tx, sfSample.tz);

    const slotGrp = new THREE.Group();
    slotGrp.position.set(
      sfSample.x + sfSample.nx * lat,
      sfSample.y + 0.09,
      sfSample.z + sfSample.nz * lat
    );
    slotGrp.rotation.y = yaw;

    const frontBar = new THREE.Mesh(gridFrontGeo, gridLineMat);
    frontBar.rotation.x = -Math.PI / 2;
    frontBar.position.set(0, 0, 1.1);

    const leftBar = new THREE.Mesh(gridSideGeo, gridLineMat);
    leftBar.rotation.x = -Math.PI / 2;
    leftBar.position.set(-1.16, 0, 0);

    const rightBar = new THREE.Mesh(gridSideGeo, gridLineMat);
    rightBar.rotation.x = -Math.PI / 2;
    rightBar.position.set(1.16, 0, 0);

    slotGrp.add(frontBar, leftBar, rightBar);
    group.add(slotGrp);
  }

  /* ------------------------------------------------------------------------ */
  /* 5. Start/Finish Open Steel Truss Gantry + LED Screen + 5 Launch Pods     */
  /* ------------------------------------------------------------------------ */
  track.sampleAtS(0.002, sfSample);
  const gantry = new THREE.Group();
  gantry.position.set(sfSample.x, sfSample.y, sfSample.z);
  gantry.rotation.y = Math.atan2(sfSample.tx, sfSample.tz);

  const span = def.width + 6.8;
  const pillarGeo = trackD(new THREE.BoxGeometry(1.12, 9.6, 1.32));
  const footingGeo = trackD(new THREE.BoxGeometry(2.1, 0.7, 2.2));
  const leftP = new THREE.Mesh(pillarGeo, gantrySteel);
  leftP.position.set(-span * 0.5, 4.8, 0);
  leftP.castShadow = quality !== 'low';
  const rightP = new THREE.Mesh(pillarGeo, gantrySteel);
  rightP.position.set(span * 0.5, 4.8, 0);
  rightP.castShadow = quality !== 'low';
  const footL = new THREE.Mesh(footingGeo, pwConcreteMat);
  footL.position.set(-span * 0.5, 0.35, 0);
  const footR = new THREE.Mesh(footingGeo, pwConcreteMat);
  footR.position.set(span * 0.5, 0.35, 0);

  const lowerBeamGeo = trackD(new THREE.BoxGeometry(span + 2.4, 0.36, 1.85));
  const upperBeamGeo = trackD(new THREE.BoxGeometry(span + 2.4, 0.42, 1.85));
  const lowerBeam = new THREE.Mesh(lowerBeamGeo, gantrySteel);
  lowerBeam.position.set(0, 7.45, 0);
  const upperBeam = new THREE.Mesh(upperBeamGeo, gantrySteel);
  upperBeam.position.set(0, 9.35, 0);

  const strutGeo = trackD(new THREE.BoxGeometry(0.14, 2.15, 0.14));
  const braceSegs = 10;
  for (let i = 0; i < braceSegs; i++) {
    const bx = -span * 0.46 + (i / (braceSegs - 1)) * (span * 0.92);
    for (const zSide of [-0.82, 0.82]) {
      const sA = new THREE.Mesh(strutGeo, gantrySteel);
      sA.position.set(bx, 8.4, zSide);
      sA.rotation.z = 0.55;
      const sB = new THREE.Mesh(strutGeo, gantrySteel);
      sB.position.set(bx, 8.4, zSide);
      sB.rotation.z = -0.55;
      gantry.add(sA, sB);
    }
  }

  const timingTex = trackD(createTimingBoardTexture(maxAnisotropy, 'GRAND PRIX'));
  const timingMat = trackD(
    new THREE.MeshStandardMaterial({
      map: timingTex,
      emissiveMap: timingTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.42,
      roughness: 0.32,
    })
  );
  const fasciaGeo = trackD(new THREE.BoxGeometry(span + 1.4, 1.38, 0.24));
  const fasciaBack = new THREE.Mesh(fasciaGeo, timingMat);
  fasciaBack.position.set(0, 8.4, -1.04);
  const fasciaFront = new THREE.Mesh(fasciaGeo, timingMat);
  fasciaFront.position.set(0, 8.4, 1.04);
  const fasciaTrimGeo = trackD(new THREE.BoxGeometry(span + 2.0, 0.2, 2.18));
  const fasciaTrim = new THREE.Mesh(fasciaTrimGeo, gantryAccent);
  fasciaTrim.position.set(0, 9.52, 0);

  const dirBoxGeo = trackD(new THREE.BoxGeometry(2.5, 2.75, 2.5));
  const dirGlassGeo = trackD(new THREE.BoxGeometry(2.6, 1.08, 2.6));
  const dirGlassMat = trackD(
    new THREE.MeshStandardMaterial({ color: 0x102030, roughness: 0.08, metalness: 0.94 })
  );
  const dirBox = new THREE.Mesh(dirBoxGeo, gantrySteel);
  dirBox.position.set(span * 0.5 + 0.7, 6.2, 0);
  const dirGlass = new THREE.Mesh(dirGlassGeo, dirGlassMat);
  dirGlass.position.set(span * 0.5 + 0.7, 6.55, 0);

  gantry.add(
    leftP,
    rightP,
    footL,
    footR,
    lowerBeam,
    upperBeam,
    fasciaBack,
    fasciaFront,
    fasciaTrim,
    dirBox,
    dirGlass
  );

  const startLights: THREE.MeshBasicMaterial[] = [];
  const podBackingGeo = trackD(new THREE.BoxGeometry(8.4, 2.38, 0.24));
  const podBacking = new THREE.Mesh(podBackingGeo, gantrySteel);
  podBacking.position.set(0, 6.42, -0.22);
  gantry.add(podBacking);

  const podGeo = trackD(new THREE.BoxGeometry(0.98, 2.18, 0.74));
  const hoodGeo = trackD(new THREE.CylinderGeometry(0.33, 0.33, 0.30, 14, 1, true));
  const bezelGeo = trackD(new THREE.TorusGeometry(0.28, 0.035, 8, 16));
  const bulbGeo = trackD(new THREE.CircleGeometry(0.26, 16));
  for (let i = 0; i < 5; i++) {
    const px = (i - 2) * 1.48;
    const pod = new THREE.Mesh(podGeo, gantrySteel);
    pod.position.set(px, 6.42, -0.52);
    gantry.add(pod);

    const lMat = trackD(new THREE.MeshBasicMaterial({ color: 0x240b0b }));
    for (const py of [6.90, 5.96]) {
      const bulb = new THREE.Mesh(bulbGeo, lMat);
      bulb.position.set(px, py, -0.90);
      bulb.rotation.y = Math.PI;
      const bezel = new THREE.Mesh(bezelGeo, railMat);
      bezel.position.set(px, py, -0.90);
      const hood = new THREE.Mesh(hoodGeo, gantrySteel);
      hood.rotation.x = Math.PI / 2;
      hood.position.set(px, py, -1.0);
      gantry.add(bulb, bezel, hood);
    }
    startLights.push(lMat);
  }
  group.add(gantry);

  /* ------------------------------------------------------------------------ */
  /* 6. Architectural Pit Complex, Lit Garages, Race Tower & Grandstands      */
  /* ------------------------------------------------------------------------ */
  track.sampleAtS(def.pitBoxS, sfSample);
  let pitBldgOffset = halfW + 25.5;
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
    boom.position.set(pitSide * -10.2, 4.95, gz);
    pitBldg.add(bay, glow, pillar, boom);
  }
  const pitSponsor = new THREE.Mesh(pitSponsorGeo, bannerMat);
  pitSponsor.position.set(pitSide * -9.68, 4.95, 0);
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
    if (
      def.id === 'proving_ground' &&
      s >= PROVING_TUNNEL.startS - 0.05 &&
      s <= PROVING_TUNNEL.endS + 0.05
    ) {
      return;
    }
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
  /* 7. DRS Zone Overhead Steel Gantries & Sponsor Arch Bridge                */
  /* ------------------------------------------------------------------------ */
  const drsTex = trackD(createDrsSignTexture(maxAnisotropy));
  const drsSignMat = trackD(
    new THREE.MeshStandardMaterial({
      map: drsTex,
      emissiveMap: drsTex,
      emissive: 0x10b981,
      emissiveIntensity: 0.25,
      roughness: 0.36,
    })
  );
  const drsPostGeo = trackD(new THREE.BoxGeometry(0.42, 6.2, 0.42));
  const drsFootGeo = trackD(new THREE.BoxGeometry(1.1, 0.5, 1.1));
  const drsBarGeo = trackD(new THREE.BoxGeometry(def.width + 4.0, 1.05, 0.36));

  for (const dz of def.drsZones) {
    track.sampleAtS(dz.startS, sfSample);
    const dg = new THREE.Group();
    dg.position.set(sfSample.x, sfSample.y, sfSample.z);
    dg.rotation.y = Math.atan2(sfSample.tx, sfSample.tz);

    const lp = new THREE.Mesh(drsPostGeo, gantrySteel);
    lp.position.set(-halfW - 1.8, 3.1, 0);
    const rp = new THREE.Mesh(drsPostGeo, gantrySteel);
    rp.position.set(halfW + 1.8, 3.1, 0);
    const lf = new THREE.Mesh(drsFootGeo, pwConcreteMat);
    lf.position.set(-halfW - 1.8, 0.25, 0);
    const rf = new THREE.Mesh(drsFootGeo, pwConcreteMat);
    rf.position.set(halfW + 1.8, 0.25, 0);
    const bar = new THREE.Mesh(drsBarGeo, drsSignMat);
    bar.position.set(0, 5.75, 0);
    dg.add(lp, rp, lf, rf, bar);
    group.add(dg);
  }

  if (def.id !== 'proving_ground') {
    track.sampleAtS(0.52, sfSample);
    const arch = new THREE.Group();
    arch.position.set(sfSample.x, sfSample.y, sfSample.z);
    arch.rotation.y = Math.atan2(sfSample.tx, sfSample.tz);
    const archSpan = def.width + 11.2;
    const apGeo = trackD(new THREE.BoxGeometry(1.22, 9.2, 1.85));
    const apL = new THREE.Mesh(apGeo, gantrySteel);
    apL.position.set(-archSpan * 0.5, 4.6, 0);
    const apR = new THREE.Mesh(apGeo, gantrySteel);
    apR.position.set(archSpan * 0.5, 4.6, 0);
    const aBeamGeo = trackD(new THREE.BoxGeometry(archSpan + 2.4, 2.05, 2.1));
    const aBeam = new THREE.Mesh(aBeamGeo, bannerMat);
    aBeam.position.set(0, 8.65, 0);
    const aCapGeo = trackD(new THREE.BoxGeometry(archSpan + 2.6, 0.28, 2.25));
    const aCap = new THREE.Mesh(aCapGeo, gantryAccent);
    aCap.position.set(0, 9.76, 0);
    arch.add(apL, apR, aBeam, aCap);
    group.add(arch);
  }

  /* ------------------------------------------------------------------------ */
  /* 8. Grounded Brake Boards, Chevrons, Tire Stacks & Digital Flag Panels    */
  /* ------------------------------------------------------------------------ */
  const b150 = trackD(createBrakeBoardTexture('150', maxAnisotropy));
  const b100 = trackD(createBrakeBoardTexture('100', maxAnisotropy));
  const b50 = trackD(createBrakeBoardTexture('50', maxAnisotropy));
  const chevLeftTex = trackD(createChevronTexture('left', maxAnisotropy));
  const chevRightTex = trackD(createChevronTexture('right', maxAnisotropy));
  const flagTex = trackD(createDigitalFlagTexture(maxAnisotropy));

  const bMat150 = trackD(new THREE.MeshStandardMaterial({ map: b150, roughness: 0.50 }));
  const bMat100 = trackD(new THREE.MeshStandardMaterial({ map: b100, roughness: 0.50 }));
  const bMat50 = trackD(new THREE.MeshStandardMaterial({ map: b50, roughness: 0.50 }));
  const boardGeo = trackD(new THREE.BoxGeometry(1.65, 1.45, 0.14));
  const legGeo = trackD(new THREE.BoxGeometry(0.08, 1.45, 0.08));

  const chevGeo = trackD(new THREE.BoxGeometry(2.7, 1.3, 0.16));
  const chevLeftMat = trackD(new THREE.MeshStandardMaterial({ map: chevLeftTex, roughness: 0.52 }));
  const chevRightMat = trackD(new THREE.MeshStandardMaterial({ map: chevRightTex, roughness: 0.52 }));
  const flagMat = trackD(
    new THREE.MeshStandardMaterial({
      map: flagTex,
      emissiveMap: flagTex,
      emissive: 0x14b866,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    })
  );
  const flagGeo = trackD(new THREE.BoxGeometry(1.05, 1.05, 0.16));
  const flagMastGeo = trackD(new THREE.BoxGeometry(0.11, 3.2, 0.11));

  const tireMat = trackD(
    new THREE.MeshStandardMaterial({ map: tireWallTex, roughness: 0.88, metalness: 0.04 })
  );
  const tireStackGeo = trackD(new THREE.BoxGeometry(1.8, 1.32, 6.2));

  const flagPositions: Array<{ x: number; y: number; z: number; yaw: number }> = [];
  const tirePositions: Array<{ x: number; y: number; z: number; yaw: number }> = [];

  for (let i = 10; i < n; i += 8) {
    if (Math.abs(track.bank[i]) > 0.25) continue;
    const cHere = Math.abs(track.curvature[i]);
    const cPrev = Math.abs(track.curvature[(i - 8 + n) % n]);
    if (cHere > 0.01 && cPrev < 0.0055) {
      const side = track.curvature[i] > 0 ? 1 : -1;
      const offsets: Array<[number, THREE.MeshStandardMaterial]> = [
        [18, bMat150],
        [12, bMat100],
        [6, bMat50],
      ];
      for (const [stepBack, mat] of offsets) {
        const idx = (i - stepBack + n) % n;
        if (Math.abs(track.bank[idx]) > 0.25) continue;
        const bg = new THREE.Group();
        bg.position.set(
          track.posX[idx] + track.flatNormX[idx] * side * (halfW + 3.0),
          track.posY[idx],
          track.posZ[idx] + track.flatNormZ[idx] * side * (halfW + 3.0)
        );
        bg.rotation.y = Math.atan2(track.tanX[idx], track.tanZ[idx]);
        const bm = new THREE.Mesh(boardGeo, mat);
        bm.position.y = 1.25;
        const legL = new THREE.Mesh(legGeo, gantrySteel);
        legL.position.set(-0.58, 0.6, 0);
        const legR = new THREE.Mesh(legGeo, gantrySteel);
        legR.position.set(0.58, 0.6, 0);
        bg.add(bm, legL, legR);
        group.add(bg);
      }

      const cMat = track.curvature[i] > 0 ? chevLeftMat : chevRightMat;
      for (let k = 0; k < 3; k++) {
        const idx = (i + k * 5) % n;
        if (Math.abs(track.bank[idx]) > 0.25) continue;
        const cg = new THREE.Group();
        cg.position.set(
          track.posX[idx] + track.flatNormX[idx] * side * (halfW + 4.4),
          track.posY[idx],
          track.posZ[idx] + track.flatNormZ[idx] * side * (halfW + 4.4)
        );
        cg.rotation.y = Math.atan2(track.tanX[idx], track.tanZ[idx]);
        const cm = new THREE.Mesh(chevGeo, cMat);
        cm.position.y = 1.28;
        const cLegL = new THREE.Mesh(legGeo, gantrySteel);
        cLegL.position.set(-0.92, 0.6, 0);
        const cLegR = new THREE.Mesh(legGeo, gantrySteel);
        cLegR.position.set(0.92, 0.6, 0);
        cg.add(cm, cLegL, cLegR);
        group.add(cg);

        if (def.environmentType !== 'harbour') {
          tirePositions.push({
            x: track.posX[idx] + track.flatNormX[idx] * side * (bOffset - 0.9),
            y: track.posY[idx] + 0.62,
            z: track.posZ[idx] + track.flatNormZ[idx] * side * (bOffset - 0.9),
            yaw: Math.atan2(track.tanX[idx], track.tanZ[idx]),
          });
        }
      }

      const fIdx = (i - 3 + n) % n;
      flagPositions.push({
        x: track.posX[fIdx] + track.flatNormX[fIdx] * side * (bOffset - 0.2),
        y: track.posY[fIdx],
        z: track.posZ[fIdx] + track.flatNormZ[fIdx] * side * (bOffset - 0.2),
        yaw: Math.atan2(track.tanX[fIdx], track.tanZ[fIdx]),
      });
    }
  }

  if (flagPositions.length > 0) {
    const flagMasts = new THREE.InstancedMesh(flagMastGeo, gantrySteel, flagPositions.length);
    const flagPanels = new THREE.InstancedMesh(flagGeo, flagMat, flagPositions.length);
    flagPositions.forEach((fp, idx) => {
      dummy.position.set(fp.x, fp.y + 1.6, fp.z);
      dummy.rotation.set(0, fp.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      flagMasts.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(fp.x, fp.y + 3.15, fp.z);
      dummy.updateMatrix();
      flagPanels.setMatrixAt(idx, dummy.matrix);
    });
    flagMasts.instanceMatrix.needsUpdate = true;
    flagPanels.instanceMatrix.needsUpdate = true;
    flagMasts.computeBoundingSphere();
    flagPanels.computeBoundingSphere();
    group.add(flagMasts, flagPanels);
  }

  if (tirePositions.length > 0) {
    const tireStacks = new THREE.InstancedMesh(tireStackGeo, tireMat, tirePositions.length);
    tirePositions.forEach((tp, idx) => {
      dummy.position.set(tp.x, tp.y, tp.z);
      dummy.rotation.set(0, tp.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      tireStacks.setMatrixAt(idx, dummy.matrix);
    });
    tireStacks.instanceMatrix.needsUpdate = true;
    tireStacks.computeBoundingSphere();
    group.add(tireStacks);
  }

  /* ------------------------------------------------------------------------ */
  /* 9. Organic Multi-Tone Foliage + Trackside Scrub OR Textured Villas       */
  /* ------------------------------------------------------------------------ */
  const treeTargetCount = quality === 'low' ? 140 : quality === 'medium' ? 280 : 460;

  if (def.environmentType !== 'harbour') {
    const isPine = def.environmentType === 'forest';
    const trunkGeo = trackD(new THREE.CylinderGeometry(0.30, 0.68, 7.2, 8));
    const lowerCrownGeo = trackD(createOrganicCanopyGeometry(isPine));
    const upperCrownGeo = trackD(createOrganicCanopyGeometry(isPine));
    const trunkMat = trackD(new THREE.MeshStandardMaterial({ color: 0x3b2a1e, roughness: 0.94 }));
    const crownMat = trackD(
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.02 })
    );

    const trunks = new THREE.InstancedMesh(trunkGeo, trunkMat, treeTargetCount);
    const lowerCrowns = new THREE.InstancedMesh(lowerCrownGeo, crownMat, treeTargetCount);
    const upperCrowns = new THREE.InstancedMesh(upperCrownGeo, crownMat, treeTargetCount);

    const basePalette =
      def.environmentType === 'sunset'
        ? [0x3d4d2c, 0x4e592e, 0x5c532c, 0x314024]
        : [0x294024, 0x344f2c, 0x22361f, 0x3f5932];

    // Precompute pit complex center so trees never grow inside garages/grandstands
    track.sampleAtS(def.pitBoxS, sfSample);
    const pitCx = sfSample.x + sfSample.nx * pitSide * (halfW + 24.5);
    const pitCz = sfSample.z + sfSample.nz * pitSide * (halfW + 24.5);

    let placed = 0;
    let attempt = 0;
    while (placed < treeTargetCount && attempt < treeTargetCount * 14) {
      attempt++;
      const s = seededRand(attempt * 1.37);
      const side = seededRand(attempt * 2.13) > 0.5 ? 1 : -1;
      const dist = halfW + runoffW + 20 + seededRand(attempt * 3.71) * 245;
      const idx = Math.floor(s * n) % n;
      if (Math.abs(track.bank[idx]) > 0.22) continue;
      if (def.id === 'proving_ground') {
        const sIdx = idx / n;
        if (sIdx >= PROVING_TUNNEL.startS - 0.015 && sIdx <= PROVING_TUNNEL.endS + 0.015) {
          continue;
        }
      }
      const tx = track.posX[idx] + track.flatNormX[idx] * side * dist;
      const tz = track.posZ[idx] + track.flatNormZ[idx] * side * dist;

      // Skip pit building / grandstands zone
      if ((tx - pitCx) * (tx - pitCx) + (tz - pitCz) * (tz - pitCz) < 76 * 76) continue;

      let clear = true;
      for (let k = 0; k < n; k += 2) {
        const dx = tx - track.posX[k];
        const dz = tz - track.posZ[k];
        if (dx * dx + dz * dz < 1050) {
          clear = false;
          break;
        }
      }

      if (!clear) continue;

      const groundY = sampleTerrain(tx, tz).y;
      const scale = 0.78 + seededRand(attempt * 5.19) * 0.86;
      const rotY = seededRand(attempt * 7.1) * Math.PI * 2;
      const lean = (seededRand(attempt * 4.3) - 0.5) * 0.06;

      dummy.position.set(tx, groundY + 3.2 * scale, tz);
      dummy.rotation.set(lean, rotY, -lean);
      dummy.scale.set(scale, scale, scale);
      dummy.updateMatrix();
      trunks.setMatrixAt(placed, dummy.matrix);

      dummy.position.set(tx, groundY + (isPine ? 8.2 : 7.5) * scale, tz);
      dummy.scale.set(scale * (0.94 + seededRand(attempt) * 0.24), scale, scale);
      dummy.updateMatrix();
      lowerCrowns.setMatrixAt(placed, dummy.matrix);

      dummy.position.set(
        tx + 0.55 * scale,
        groundY + (isPine ? 11.8 : 10.6) * scale,
        tz - 0.45 * scale
      );
      dummy.rotation.set(0, rotY + 1.3, 0);
      dummy.scale.set(scale * 0.85, scale * 0.92, scale * 0.85);
      dummy.updateMatrix();
      upperCrowns.setMatrixAt(placed, dummy.matrix);

      const baseHex = basePalette[attempt % basePalette.length];
      colorTmp.setHex(baseHex);
      colorTmp.offsetHSL(0, 0, (seededRand(attempt * 9.3) - 0.5) * 0.06 - 0.04);
      lowerCrowns.setColorAt(placed, colorTmp);

      colorTmp.setHex(baseHex);
      colorTmp.offsetHSL(0.012, 0.02, (seededRand(attempt * 9.3) - 0.5) * 0.06 + 0.05);
      upperCrowns.setColorAt(placed, colorTmp);

      placed++;
    }
    trunks.count = placed;
    lowerCrowns.count = placed;
    upperCrowns.count = placed;
    trunks.instanceMatrix.needsUpdate = true;
    lowerCrowns.instanceMatrix.needsUpdate = true;
    upperCrowns.instanceMatrix.needsUpdate = true;
    if (lowerCrowns.instanceColor) lowerCrowns.instanceColor.needsUpdate = true;
    if (upperCrowns.instanceColor) upperCrowns.instanceColor.needsUpdate = true;
    trunks.computeBoundingSphere();
    lowerCrowns.computeBoundingSphere();
    upperCrowns.computeBoundingSphere();
    group.add(trunks, lowerCrowns, upperCrowns);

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
  /* 10. Grounded Light Poles with Plinths, Mast Arms & Twin Luminaires       */
  /* ------------------------------------------------------------------------ */
  const poleCount = quality === 'low' ? 48 : 76;
  const plinthGeo = trackD(new THREE.CylinderGeometry(0.42, 0.48, 0.65, 8));
  const poleGeo = trackD(new THREE.CylinderGeometry(0.14, 0.22, 9.8, 8));
  const armGeo = trackD(new THREE.BoxGeometry(2.35, 0.17, 0.18));
  const lampGeo = trackD(new THREE.BoxGeometry(0.88, 0.16, 0.42));
  const poleMat = trackD(
    new THREE.MeshStandardMaterial({ color: 0x424a56, roughness: 0.38, metalness: 0.80 })
  );
  const lampMat = trackD(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      emissive: 0xfff8dc,
      emissiveIntensity: 0.42,
      roughness: 0.18,
    })
  );

  const plinths = new THREE.InstancedMesh(plinthGeo, pwConcreteMat, poleCount);
  const poles = new THREE.InstancedMesh(poleGeo, poleMat, poleCount);
  const arms = new THREE.InstancedMesh(armGeo, poleMat, poleCount);
  const lamps = new THREE.InstancedMesh(lampGeo, lampMat, poleCount);

  let polePlaced = 0;
  for (let i = 0; i < poleCount; i++) {
    const idx = Math.floor((i / poleCount) * n);
    if (Math.abs(track.bank[idx]) > 0.25) continue;
    if (isInProvingTunnel(def.id, idx / n)) continue;
    const side = i % 2 === 0 ? 1 : -1;
    const fnx = track.flatNormX[idx];
    const fnz = track.flatNormZ[idx];
    let poleDist = bOffset + 2.45;
    if (side === pitSide && track.isPitActive[idx] === 1) {
      poleDist = Math.max(poleDist, Math.abs(track.pitOffset[idx]) + 6.4);
    }
    const px = track.posX[idx] + fnx * side * poleDist;
    const py = track.posY[idx];
    const pz = track.posZ[idx] + fnz * side * poleDist;
    const yaw = Math.atan2(track.tanX[idx], track.tanZ[idx]);

    dummy.position.set(px, py + 0.22, pz);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    plinths.setMatrixAt(polePlaced, dummy.matrix);

    dummy.position.set(px, py + 5.05, pz);
    dummy.updateMatrix();
    poles.setMatrixAt(polePlaced, dummy.matrix);

    dummy.position.set(
      px - fnx * side * 0.96,
      py + 9.85,
      pz - fnz * side * 0.96
    );
    dummy.updateMatrix();
    arms.setMatrixAt(polePlaced, dummy.matrix);

    dummy.position.set(
      px - fnx * side * 1.9,
      py + 9.72,
      pz - fnz * side * 1.9
    );
    dummy.updateMatrix();
    lamps.setMatrixAt(polePlaced, dummy.matrix);
    polePlaced++;
  }
  plinths.count = polePlaced;
  poles.count = polePlaced;
  arms.count = polePlaced;
  lamps.count = polePlaced;
  plinths.instanceMatrix.needsUpdate = true;
  poles.instanceMatrix.needsUpdate = true;
  arms.instanceMatrix.needsUpdate = true;
  lamps.instanceMatrix.needsUpdate = true;
  plinths.computeBoundingSphere();
  poles.computeBoundingSphere();
  arms.computeBoundingSphere();
  lamps.computeBoundingSphere();
  group.add(plinths, poles, arms, lamps);

  /* ------------------------------------------------------------------------ */
  /* 11. Eroded Horizon Mountain Ridges with Atmospheric Perspective          */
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

  /* ------------------------------------------------------------------------ */
  /* 12. Proving Ground Real-World Curved Concrete Highway Tunnel             */
  /* ------------------------------------------------------------------------ */
  let tunnelLightMatRef: THREE.MeshBasicMaterial | null = null;
  if (def.id === 'proving_ground') {
    const startIdx = Math.floor(PROVING_TUNNEL.startS * n);
    const endIdx = Math.min(n - 1, Math.floor(PROVING_TUNNEL.endS * n));
    const sliceLen = endIdx - startIdx + 1;
    const { flatHalf, wallRadius, wallThickness, halfWidth, height, wallArcLen } = PROVING_TUNNEL;

    // Procedural precast concrete tile texture for tunnel interior walls & ceiling
    const twCanvas = document.createElement('canvas');
    twCanvas.width = 512;
    twCanvas.height = 512;
    const twCtx = twCanvas.getContext('2d')!;
    twCtx.fillStyle = '#5c6168';
    twCtx.fillRect(0, 0, 512, 512);
    // Subtle precast panel variation & horizontal expansion seams
    for (let py = 0; py < 8; py++) {
      for (let px = 0; px < 4; px++) {
        const shade = 86 + Math.floor(seededRand(py * 13 + px * 7) * 18);
        twCtx.fillStyle = `rgb(${shade}, ${shade + 2}, ${shade + 5})`;
        twCtx.fillRect(px * 128 + 2, py * 64 + 2, 124, 60);
      }
      twCtx.fillStyle = 'rgba(20, 22, 26, 0.45)';
      twCtx.fillRect(0, py * 64, 512, 3);
    }
    for (let px = 0; px < 4; px++) {
      twCtx.fillStyle = 'rgba(18, 20, 24, 0.42)';
      twCtx.fillRect(px * 128, 0, 3, 512);
    }
    // Lower concrete wall grime & subtle tire-rubber scuffing band near road edges
    const grime = twCtx.createLinearGradient(0, 0, 0, 512);
    grime.addColorStop(0.0, 'rgba(18, 20, 22, 0.42)');
    grime.addColorStop(0.16, 'rgba(22, 24, 26, 0.08)');
    grime.addColorStop(0.5, 'rgba(0, 0, 0, 0.0)');
    grime.addColorStop(0.84, 'rgba(22, 24, 26, 0.08)');
    grime.addColorStop(1.0, 'rgba(18, 20, 22, 0.42)');
    twCtx.fillStyle = grime;
    twCtx.fillRect(0, 0, 512, 512);

    const tunnelWallTex = trackD(finalizeTexture(twCanvas, maxAnisotropy, true, 1, 1));
    const innerTunnelMat = trackD(
      new THREE.MeshStandardMaterial({
        map: tunnelWallTex,
        roughness: 0.82,
        metalness: 0.08,
        side: THREE.DoubleSide,
      })
    );
    const outerTunnelMat = trackD(
      new THREE.MeshStandardMaterial({
        map: concreteTex,
        color: 0x6f757e,
        roughness: 0.90,
        metalness: 0.04,
      })
    );

    // Build C1-smooth curved inner tunnel vault starting flush from road edge (|u| = flatHalf)
    // across right curved wall -> inverted ceiling -> left curved wall!
    const profSegs = 40;
    const innerPositions: number[] = [];
    const innerUvs: number[] = [];
    const innerIndices: number[] = [];
    const outerPositions: number[] = [];
    const outerUvs: number[] = [];
    const outerIndices: number[] = [];
    const pSample: TunnelProfileSample = { lat: 0, y: 0, bank: 0, nx: 0, ny: 1 };

    const uMin = flatHalf;
    const uMax = flatHalf + wallArcLen * 2 + flatHalf * 2; // right curve -> ceiling -> left curve
    for (let sStep = 0; sStep < sliceLen; sStep++) {
      const idx = startIdx + sStep;
      const px = track.posX[idx];
      const py = track.posY[idx];
      const pz = track.posZ[idx];
      const fnx = track.flatNormX[idx];
      const fnz = track.flatNormZ[idx];
      const uTex = (sStep * track.stepMeters) / 14;

      for (let j = 0; j <= profSegs; j++) {
        const frac = j / profSegs;
        const arcU = uMin + frac * (uMax - uMin);
        sampleTunnelProfile(arcU, pSample);

        const ix = px + fnx * pSample.lat;
        const iy = py + 0.045 + pSample.y;
        const iz = pz + fnz * pSample.lat;
        innerPositions.push(ix, iy, iz);
        innerUvs.push(uTex, frac * 2.0);

        // Thick real-world outer concrete shell offset opposite inward normal
        const ox = px + fnx * (pSample.lat - pSample.nx * wallThickness);
        const oy = Math.max(py - 0.55, py + pSample.y - pSample.ny * wallThickness);
        const oz = pz + fnz * (pSample.lat - pSample.nx * wallThickness);
        outerPositions.push(ox, oy, oz);
        outerUvs.push(uTex, frac * 2.0);
      }
    }

    const stride = profSegs + 1;
    for (let sStep = 0; sStep < sliceLen - 1; sStep++) {
      for (let j = 0; j < profSegs; j++) {
        const a = sStep * stride + j;
        const b = a + 1;
        const c = a + stride;
        const d = c + 1;
        innerIndices.push(a, c, b, b, c, d);
        outerIndices.push(a, b, c, b, d, c);
      }
    }

    const innerGeo = trackD(new THREE.BufferGeometry());
    innerGeo.setAttribute('position', new THREE.Float32BufferAttribute(innerPositions, 3));
    innerGeo.setAttribute('uv', new THREE.Float32BufferAttribute(innerUvs, 2));
    innerGeo.setIndex(innerIndices);
    innerGeo.computeVertexNormals();
    const innerMesh = new THREE.Mesh(innerGeo, innerTunnelMat);
    innerMesh.receiveShadow = quality !== 'low';
    group.add(innerMesh);

    const outerGeo = trackD(new THREE.BufferGeometry());
    outerGeo.setAttribute('position', new THREE.Float32BufferAttribute(outerPositions, 3));
    outerGeo.setAttribute('uv', new THREE.Float32BufferAttribute(outerUvs, 2));
    outerGeo.setIndex(outerIndices);
    outerGeo.computeVertexNormals();
    const outerMesh = new THREE.Mesh(outerGeo, outerTunnelMat);
    outerMesh.castShadow = quality !== 'low';
    outerMesh.receiveShadow = quality !== 'low';
    group.add(outerMesh);

    // Painted shoulder stripes right where flat asphalt begins curving into the wall (|u| = flatHalf)
    const guideMat = trackD(
      new THREE.MeshBasicMaterial({
        color: 0xeab308,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      })
    );
    const guideGeo = trackD(new THREE.BoxGeometry(0.28, 0.03, (sliceLen - 1) * track.stepMeters));
    const midIdx = Math.floor((startIdx + endIdx) * 0.5);
    const midYaw = Math.atan2(track.tanX[midIdx], track.tanZ[midIdx]);
    for (const side of [-1, 1] as const) {
      const strip = new THREE.Mesh(guideGeo, guideMat);
      strip.position.set(
        track.posX[midIdx] + track.flatNormX[midIdx] * side * flatHalf,
        track.posY[midIdx] + 0.06,
        track.posZ[midIdx] + track.flatNormZ[midIdx] * side * flatHalf
      );
      strip.rotation.y = midYaw;
      group.add(strip);
    }

    // Structural concrete ribs, linear ceiling LED strips & low amber reflector studs
    const ribMat = trackD(
      new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.85, metalness: 0.14 })
    );
    const lightMat = trackD(new THREE.MeshBasicMaterial({ color: 0xffdf9e }));
    tunnelLightMatRef = lightMat;
    const ledStripGeo = trackD(new THREE.BoxGeometry(0.45, 0.14, 7.2));
    const studGeo = trackD(new THREE.BoxGeometry(0.22, 0.14, 0.65));
    const studMat = trackD(new THREE.MeshBasicMaterial({ color: 0xf59e0b }));

    const ribStep = Math.max(4, Math.round(32 / track.stepMeters));
    const lightStep = Math.max(3, Math.round(20 / track.stepMeters));
    const studStep = Math.max(2, Math.round(14 / track.stepMeters));

    // Curved concrete rib profile matching tunnel interior
    const ribShapePts: Array<{ x: number; y: number }> = [];
    for (let j = 0; j <= 20; j++) {
      const arcU = uMin + (j / 20) * (uMax - uMin);
      sampleTunnelProfile(arcU, pSample);
      ribShapePts.push({ x: pSample.lat + pSample.nx * 0.18, y: pSample.y + pSample.ny * 0.18 });
    }
    const ribSegGeo = trackD(new THREE.BoxGeometry(1.1, 0.42, 0.72));
    const ribCount = Math.ceil(sliceLen / ribStep) * 20;
    const ribsInst = new THREE.InstancedMesh(ribSegGeo, ribMat, ribCount);
    let rIdx = 0;
    for (let sStep = 2; sStep < sliceLen - 2; sStep += ribStep) {
      const idx = startIdx + sStep;
      const yaw = Math.atan2(track.tanX[idx], track.tanZ[idx]);
      for (let j = 0; j < 20; j++) {
        if (rIdx >= ribCount) break;
        const p0 = ribShapePts[j];
        const p1 = ribShapePts[j + 1];
        const mx = (p0.x + p1.x) * 0.5;
        const my = (p0.y + p1.y) * 0.5;
        const ang = Math.atan2(p1.y - p0.y, p1.x - p0.x);
        const segLen = Math.hypot(p1.x - p0.x, p1.y - p0.y) + 0.12;
        dummy.position.set(
          track.posX[idx] + track.flatNormX[idx] * mx,
          track.posY[idx] + my,
          track.posZ[idx] + track.flatNormZ[idx] * mx
        );
        dummy.rotation.order = 'YXZ';
        dummy.rotation.set(0, yaw, ang);
        dummy.scale.set(segLen / 1.1, 1, 1);
        dummy.updateMatrix();
        ribsInst.setMatrixAt(rIdx++, dummy.matrix);
      }
    }
    ribsInst.count = rIdx;
    ribsInst.instanceMatrix.needsUpdate = true;
    ribsInst.computeBoundingSphere();
    group.add(ribsInst);

    // Overhead recessed twin linear ceiling lights
    const ledCount = Math.ceil(sliceLen / lightStep) * 2;
    const ledsInst = new THREE.InstancedMesh(ledStripGeo, lightMat, ledCount);
    let lIdx = 0;
    for (let sStep = 2; sStep < sliceLen - 2; sStep += lightStep) {
      const idx = startIdx + sStep;
      const yaw = Math.atan2(track.tanX[idx], track.tanZ[idx]);
      for (const lx of [-2.4, 2.4]) {
        if (lIdx >= ledCount) break;
        dummy.position.set(
          track.posX[idx] + track.flatNormX[idx] * lx,
          track.posY[idx] + height - 0.08,
          track.posZ[idx] + track.flatNormZ[idx] * lx
        );
        dummy.rotation.order = 'YXZ';
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        ledsInst.setMatrixAt(lIdx++, dummy.matrix);
      }
    }
    ledsInst.count = lIdx;
    ledsInst.instanceMatrix.needsUpdate = true;
    ledsInst.computeBoundingSphere();
    group.add(ledsInst);

    // Amber roadside reflector studs along the curve transition edges
    const studCount = Math.ceil(sliceLen / studStep) * 2;
    const studsInst = new THREE.InstancedMesh(studGeo, studMat, studCount);
    let stIdx = 0;
    for (let sStep = 1; sStep < sliceLen - 1; sStep += studStep) {
      const idx = startIdx + sStep;
      const yaw = Math.atan2(track.tanX[idx], track.tanZ[idx]);
      for (const side of [-1, 1] as const) {
        if (stIdx >= studCount) break;
        sampleTunnelProfile(side * (flatHalf + 1.15), pSample);
        dummy.position.set(
          track.posX[idx] + track.flatNormX[idx] * pSample.lat,
          track.posY[idx] + pSample.y + 0.08,
          track.posZ[idx] + track.flatNormZ[idx] * pSample.lat
        );
        dummy.rotation.order = 'YXZ';
        dummy.rotation.set(0, yaw, -pSample.bank);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        studsInst.setMatrixAt(stIdx++, dummy.matrix);
      }
    }
    studsInst.count = stIdx;
    studsInst.instanceMatrix.needsUpdate = true;
    studsInst.computeBoundingSphere();
    group.add(studsInst);

    // Extruded real-world concrete portal headwalls at both ends of the tunnel
    const portalShape = new THREE.Shape();
    const pOuterW = halfWidth + 6.5;
    const pOuterH = height + 4.4;
    portalShape.moveTo(-pOuterW, -0.6);
    portalShape.lineTo(pOuterW, -0.6);
    portalShape.lineTo(pOuterW, pOuterH);
    portalShape.lineTo(-pOuterW, pOuterH);
    portalShape.closePath();

    const hole = new THREE.Path();
    hole.moveTo(-flatHalf, 0);
    hole.lineTo(flatHalf, 0);
    // Right curved arc hole
    for (let k = 1; k <= 16; k++) {
      const th = (k / 16) * Math.PI;
      hole.lineTo(flatHalf + Math.sin(th) * wallRadius, wallRadius * (1 - Math.cos(th)));
    }
    // Ceiling to left curved arc hole
    for (let k = 0; k <= 16; k++) {
      const th = Math.PI - (k / 16) * Math.PI;
      hole.lineTo(-flatHalf - Math.sin(th) * wallRadius, wallRadius * (1 - Math.cos(th)));
    }
    hole.closePath();
    portalShape.holes.push(hole);

    const portalGeo = trackD(
      new THREE.ExtrudeGeometry(portalShape, {
        depth: 3.2,
        bevelEnabled: true,
        bevelSize: 0.25,
        bevelThickness: 0.25,
        bevelSegments: 2,
      })
    );
    portalGeo.translate(0, 0, -1.6);

    const portalMat = trackD(
      new THREE.MeshStandardMaterial({
        map: concreteTex,
        color: 0x8d939c,
        roughness: 0.86,
        metalness: 0.05,
      })
    );
    const portalSignMat = trackD(
      new THREE.MeshStandardMaterial({ color: 0x16191f, roughness: 0.45, metalness: 0.6 })
    );
    const portalChevGeo = trackD(new THREE.BoxGeometry(halfWidth * 1.4, 0.9, 0.25));
    const portalChevMat = trackD(
      new THREE.MeshBasicMaterial({ color: 0xf59e0b })
    );

    for (const pIdxEnd of [startIdx, endIdx]) {
      const portalGrp = new THREE.Group();
      const yaw = Math.atan2(track.tanX[pIdxEnd], track.tanZ[pIdxEnd]);
      portalGrp.position.set(track.posX[pIdxEnd], track.posY[pIdxEnd], track.posZ[pIdxEnd]);
      portalGrp.rotation.y = yaw;

      const facade = new THREE.Mesh(portalGeo, portalMat);
      facade.castShadow = quality !== 'low';
      facade.receiveShadow = quality !== 'low';
      portalGrp.add(facade);

      const headerBar = new THREE.Mesh(
        trackD(new THREE.BoxGeometry(halfWidth * 1.65, 1.5, 3.8)),
        portalSignMat
      );
      headerBar.position.set(0, height + 1.9, 0);
      portalGrp.add(headerBar);

      const chevFace = new THREE.Mesh(portalChevGeo, portalChevMat);
      chevFace.position.set(
        0,
        height + 1.9,
        pIdxEnd === startIdx ? -2.0 : 2.0
      );
      portalGrp.add(chevFace);

      group.add(portalGrp);
    }
  }

  /* ------------------------------------------------------------------------ */
  /* 13. Proving Ground Drive-In Aerodynamic Wind Tunnel Bay                  */
  /* ------------------------------------------------------------------------ */
  let wtTurbineRef: THREE.Group | null = null;
  let wtSmokeLinesRef: THREE.Group | null = null;
  let wtSmokeMatRef: THREE.MeshBasicMaterial | null = null;
  const wtSmokeMeshes: Array<{ mesh: THREE.Mesh; baseZ: number; speedMul: number; phase: number }> = [];
  let wtChamberLen = 115;

  if (def.id === 'proving_ground') {
    const wtStartIdx = Math.floor(WIND_TUNNEL.startS * n);
    const wtEndIdx = Math.min(n - 1, Math.floor(WIND_TUNNEL.endS * n));
    const wtBoxMidS = (WIND_TUNNEL.boxStartS + WIND_TUNNEL.boxEndS) * 0.5;
    const wtMidSample = {
      x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 1, nx: 1, ny: 0, nz: 0,
      curvature: 0, bank: 0, width: 18, s: 0, dist: 0,
    };
    track.sampleAtS(wtBoxMidS, wtMidSample);
    const wtYaw = Math.atan2(wtMidSample.tx, wtMidSample.tz);
    const wtSide = WIND_TUNNEL.side;
    const wtCenterLat = wtSide * WIND_TUNNEL.centerLat;
    const wtBayHalfW = WIND_TUNNEL.bayHalfWidth;
    const wtHeight = WIND_TUNNEL.chamberHeight;
    wtChamberLen = (WIND_TUNNEL.boxEndS - WIND_TUNNEL.boxStartS) * track.totalLength;

    // 1. Access ramp & exit apron asphalt ribbon
    const apronPos: number[] = [];
    const apronUvs: number[] = [];
    const apronIdx: number[] = [];
    let aVi = 0;
    for (let i = wtStartIdx; i < wtEndIdx; i++) {
      const s0 = i / n;
      const s1 = (i + 1) / n;
      const inner0 = wtSide * (halfW - 0.1);
      const outer0 = windTunnelLaneOffset(s0) + wtSide * wtBayHalfW;
      const inner1 = wtSide * (halfW - 0.1);
      const outer1 = windTunnelLaneOffset(s1) + wtSide * wtBayHalfW;
      const l0 = Math.min(inner0, outer0);
      const r0 = Math.max(inner0, outer0);
      const l1 = Math.min(inner1, outer1);
      const r1 = Math.max(inner1, outer1);
      const pv = (k: number, lat: number, u: number, v: number) => {
        apronPos.push(
          track.posX[k] + track.flatNormX[k] * lat,
          track.posY[k] + 0.025,
          track.posZ[k] + track.flatNormZ[k] * lat
        );
        apronUvs.push(u, v);
      };
      pv(i, l0, 0, i * 0.14);
      pv(i, r0, 1, i * 0.14);
      pv(i + 1, l1, 0, (i + 1) * 0.14);
      pv(i + 1, r1, 1, (i + 1) * 0.14);
      apronIdx.push(aVi, aVi + 1, aVi + 2, aVi + 1, aVi + 3, aVi + 2);
      aVi += 4;
    }
    const apronGeo = trackD(new THREE.BufferGeometry());
    apronGeo.setAttribute('position', new THREE.Float32BufferAttribute(apronPos, 3));
    apronGeo.setAttribute('uv', new THREE.Float32BufferAttribute(apronUvs, 2));
    apronGeo.setIndex(apronIdx);
    apronGeo.computeVertexNormals();
    const apronMat = trackD(
      new THREE.MeshStandardMaterial({
        color: 0x262b33,
        roughness: 0.72,
        metalness: 0.08,
        side: THREE.DoubleSide,
      })
    );
    const apronMesh = new THREE.Mesh(apronGeo, apronMat);
    apronMesh.receiveShadow = quality !== 'low';
    group.add(apronMesh);

    // 2. Dashed yellow guide line steering into & out of the wind tunnel bay
    const guideDotGeo = trackD(new THREE.BoxGeometry(0.28, 0.04, 3.6));
    const guideDotMat = trackD(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    for (let s = WIND_TUNNEL.startS + 0.002; s < WIND_TUNNEL.endS - 0.002; s += 0.003) {
      if (s >= WIND_TUNNEL.boxStartS && s <= WIND_TUNNEL.boxEndS) continue;
      const gSamp = {
        x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 1, nx: 1, ny: 0, nz: 0,
        curvature: 0, bank: 0, width: 18, s: 0, dist: 0,
      };
      track.sampleAtS(s, gSamp);
      const lat = windTunnelLaneOffset(s);
      const dash = new THREE.Mesh(guideDotGeo, guideDotMat);
      dash.position.set(
        gSamp.x + gSamp.nx * lat,
        gSamp.y + 0.048,
        gSamp.z + gSamp.nz * lat
      );
      dash.rotation.y = Math.atan2(gSamp.tx, gSamp.tz);
      group.add(dash);
    }

    // 3. Solid chamber group positioned exactly at wind tunnel center
    const wtGroup = new THREE.Group();
    wtGroup.position.set(
      wtMidSample.x + wtMidSample.nx * wtCenterLat,
      wtMidSample.y,
      wtMidSample.z + wtMidSample.nz * wtCenterLat
    );
    wtGroup.rotation.y = wtYaw;

    const wallSteelMat = trackD(
      new THREE.MeshStandardMaterial({
        color: 0x1e2530,
        roughness: 0.45,
        metalness: 0.55,
      })
    );
    const frameSteelMat = trackD(
      new THREE.MeshStandardMaterial({
        color: 0x3b4758,
        roughness: 0.36,
        metalness: 0.72,
      })
    );
    const glassMat = trackD(
      new THREE.MeshStandardMaterial({
        color: 0x38bdf8,
        emissive: 0x0ea5e9,
        emissiveIntensity: 0.32,
        transparent: true,
        opacity: 0.28,
        roughness: 0.08,
        metalness: 0.6,
        side: THREE.DoubleSide,
      })
    );
    const ledMat = trackD(new THREE.MeshBasicMaterial({ color: 0xe0f2fe }));

    // Roof slab
    const roofMesh = new THREE.Mesh(
      trackD(new THREE.BoxGeometry(wtBayHalfW * 2 + 1.2, 0.85, wtChamberLen)),
      wallSteelMat
    );
    roofMesh.position.set(0, wtHeight, 0);
    roofMesh.castShadow = quality !== 'low';
    wtGroup.add(roofMesh);

    // Side structural walls (inner side facing track has observation window; outer side solid steel)
    const innerLow = new THREE.Mesh(
      trackD(new THREE.BoxGeometry(0.65, 2.2, wtChamberLen)),
      wallSteelMat
    );
    innerLow.position.set(wtBayHalfW + 0.25, 1.1, 0);
    const innerHigh = new THREE.Mesh(
      trackD(new THREE.BoxGeometry(0.65, 2.4, wtChamberLen)),
      wallSteelMat
    );
    innerHigh.position.set(wtBayHalfW + 0.25, wtHeight - 1.2, 0);
    const innerGlass = new THREE.Mesh(
      trackD(new THREE.BoxGeometry(0.18, wtHeight - 4.4, wtChamberLen - 4)),
      glassMat
    );
    innerGlass.position.set(wtBayHalfW + 0.25, 2.2 + (wtHeight - 4.4) * 0.5, 0);
    wtGroup.add(innerLow, innerHigh, innerGlass);

    const outerWall = new THREE.Mesh(
      trackD(new THREE.BoxGeometry(0.85, wtHeight, wtChamberLen)),
      wallSteelMat
    );
    outerWall.position.set(-wtBayHalfW - 0.35, wtHeight * 0.5, 0);
    wtGroup.add(outerWall);

    // Concrete divider wall separating main straight from Wind Tunnel bay only along the chamber
    const dividerWall = new THREE.Mesh(
      trackD(new THREE.BoxGeometry(0.75, 1.35, wtChamberLen)),
      trackD(new THREE.MeshStandardMaterial({ color: 0x64748b, roughness: 0.85, metalness: 0.08 }))
    );
    dividerWall.position.set(wtCenterLat - (halfW + 3.0), 0.675, 0);
    wtGroup.add(dividerWall);

    // Overhead structural steel ribs + recessed LED strips
    const ribGeoWt = trackD(new THREE.BoxGeometry(wtBayHalfW * 2 + 0.4, 0.38, 0.65));
    const ledGeoWt = trackD(new THREE.BoxGeometry(0.38, 0.12, 8.5));
    for (let rz = -wtChamberLen * 0.46; rz <= wtChamberLen * 0.46; rz += 12) {
      const rib = new THREE.Mesh(ribGeoWt, frameSteelMat);
      rib.position.set(0, wtHeight - 0.58, rz);
      wtGroup.add(rib);

      for (const lx of [-4.2, 4.2]) {
        const led = new THREE.Mesh(ledGeoWt, ledMat);
        led.position.set(lx, wtHeight - 0.46, rz);
        wtGroup.add(led);
      }
    }

    // Rolling-road stainless steel conveyor belt & aero test box target
    const beltMat = trackD(
      new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.28, metalness: 0.82 })
    );
    const belt = new THREE.Mesh(
      trackD(new THREE.BoxGeometry(4.4, 0.04, 24)),
      beltMat
    );
    belt.position.set(0, 0.045, 0);
    wtGroup.add(belt);

    const boxEdgeMat = trackD(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    for (const bx of [-2.4, 2.4]) {
      const sideEdge = new THREE.Mesh(trackD(new THREE.BoxGeometry(0.18, 0.05, 24.4)), boxEdgeMat);
      sideEdge.position.set(bx, 0.055, 0);
      wtGroup.add(sideEdge);
    }
    const redStopMat = trackD(new THREE.MeshBasicMaterial({ color: 0xe10600 }));
    for (const bz of [-12.2, 12.2]) {
      const capEdge = new THREE.Mesh(trackD(new THREE.BoxGeometry(4.98, 0.05, 0.22)), redStopMat);
      capEdge.position.set(0, 0.055, bz);
      wtGroup.add(capEdge);
    }

    // Canvas texture for glowing "WIND TUNNEL" overhead entry & exit gantry sign
    const wtCanvas = document.createElement('canvas');
    wtCanvas.width = 512;
    wtCanvas.height = 128;
    const wtCtx = wtCanvas.getContext('2d')!;
    wtCtx.fillStyle = '#09111c';
    wtCtx.fillRect(0, 0, 512, 128);
    wtCtx.strokeStyle = '#38bdf8';
    wtCtx.lineWidth = 6;
    wtCtx.strokeRect(4, 4, 504, 120);
    wtCtx.fillStyle = '#e0f2fe';
    wtCtx.font = 'bold 48px "Barlow Condensed", sans-serif';
    wtCtx.textAlign = 'center';
    wtCtx.textBaseline = 'middle';
    wtCtx.fillText('WIND TUNNEL · AERO BAY', 256, 52);
    wtCtx.fillStyle = '#38bdf8';
    wtCtx.font = 'bold 24px monospace';
    wtCtx.fillText('ROLLING ROAD 0–360 KM/H', 256, 94);
    const wtSignTex = finalizeTexture(wtCanvas, maxAnisotropy, true);
    disposables.push(wtSignTex);
    const wtSignMat = trackD(
      new THREE.MeshBasicMaterial({ map: wtSignTex })
    );
    const wtSignGeo = trackD(new THREE.PlaneGeometry(14.8, 2.35));
    const entrySign = new THREE.Mesh(wtSignGeo, wtSignMat);
    entrySign.position.set(0, wtHeight + 1.25, -wtChamberLen * 0.5 - 0.15);
    entrySign.rotation.y = Math.PI;
    const exitSign = new THREE.Mesh(wtSignGeo, wtSignMat);
    exitSign.position.set(0, wtHeight + 1.25, wtChamberLen * 0.5 + 0.15);
    wtGroup.add(entrySign, exitSign);

    // Massive overhead suction turbine fan (12 blades + hub + safety ring)
    wtTurbineRef = new THREE.Group();
    wtTurbineRef.position.set(0, wtHeight - 2.35, -wtChamberLen * 0.25);
    const shroud = new THREE.Mesh(
      trackD(new THREE.TorusGeometry(2.6, 0.22, 10, 32)),
      frameSteelMat
    );
    const hub = new THREE.Mesh(
      trackD(new THREE.CylinderGeometry(0.62, 0.45, 0.9, 16)),
      trackD(new THREE.MeshStandardMaterial({ color: 0xe10600, roughness: 0.35, metalness: 0.6 }))
    );
    hub.rotation.x = Math.PI * 0.5;
    wtGroup.add(shroud);
    shroud.position.copy(wtTurbineRef.position);
    wtTurbineRef.add(hub);
    const bladeGeo = trackD(new THREE.BoxGeometry(0.42, 2.3, 0.08));
    const bladeMat = trackD(
      new THREE.MeshStandardMaterial({ color: 0xcbd5e1, roughness: 0.25, metalness: 0.85 })
    );
    for (let b = 0; b < 12; b++) {
      const ang = (b / 12) * Math.PI * 2;
      const blade = new THREE.Mesh(bladeGeo, bladeMat);
      blade.position.set(Math.cos(ang) * 1.35, Math.sin(ang) * 1.35, 0);
      blade.rotation.z = ang + Math.PI * 0.5;
      blade.rotation.y = 0.35;
      wtTurbineRef.add(blade);
    }
    wtGroup.add(wtTurbineRef);

    // Animated aerodynamic smoke/streamline ribbons streaming through the test section
    wtSmokeLinesRef = new THREE.Group();
    wtSmokeMatRef = trackD(
      new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.48,
        depthWrite: false,
      })
    );
    const streakGeo = trackD(new THREE.BoxGeometry(0.06, 0.05, 8.2));
    for (let i = 0; i < 36; i++) {
      const sx = ((i % 9) - 4) * 1.15;
      const sy = 0.65 + Math.floor(i / 9) * 1.1;
      const baseZ = -wtChamberLen * 0.45 + seededRand(i * 19 + 3) * (wtChamberLen * 0.9);
      const mesh = new THREE.Mesh(streakGeo, wtSmokeMatRef);
      mesh.position.set(sx, sy, baseZ);
      wtSmokeLinesRef.add(mesh);
      wtSmokeMeshes.push({
        mesh,
        baseZ,
        speedMul: 0.85 + seededRand(i * 7 + 11) * 0.35,
        phase: seededRand(i * 23) * Math.PI * 2,
      });
    }
    wtGroup.add(wtSmokeLinesRef);

    group.add(wtGroup);
  }

  const updateWindTunnel = (dt: number, windSpeedKmh: number, smokeOn: boolean) => {
    if (!wtTurbineRef || !wtSmokeLinesRef || !wtSmokeMatRef) return;
    const speedRatio = Math.max(0, Math.min(1.2, windSpeedKmh / 320));
    wtTurbineRef.rotation.z += dt * (0.4 + speedRatio * 18.0);
    wtSmokeLinesRef.visible = smokeOn && windSpeedKmh > 5;
    if (wtSmokeLinesRef.visible) {
      wtSmokeMatRef.opacity = Math.min(0.68, 0.14 + speedRatio * 0.52);
      const flowSpeedMs = (windSpeedKmh / 3.6) * 0.72;
      const halfL = wtChamberLen * 0.45;
      const tNow = performance.now() * 0.004;
      for (let i = 0; i < wtSmokeMeshes.length; i++) {
        const sm = wtSmokeMeshes[i];
        let z = sm.mesh.position.z - flowSpeedMs * sm.speedMul * dt;
        if (z < -halfL) z = halfL;
        sm.mesh.position.z = z;
        // Slight realistic upward arch right over the central F1 test car position
        const arch = Math.exp(-(z * z) / 22) * 0.42;
        sm.mesh.position.y = 0.65 + Math.floor(i / 9) * 1.1 + arch + Math.sin(tNow + sm.phase) * 0.03;
      }
    }
  };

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

  const applyWeather = (atmo: WeatherAtmosphere) => {
    const eRad = THREE.MathUtils.degToRad(atmo.sunElevation);
    const aRad = THREE.MathUtils.degToRad(atmo.sunAzimuth);
    const nextSun = new THREE.Vector3(
      Math.cos(eRad) * Math.sin(aRad),
      Math.sin(eRad),
      Math.cos(eRad) * Math.cos(aRad)
    ).normalize();

    skyMat.uniforms.zenithColor.value.set(atmo.skyTop);
    skyMat.uniforms.midSkyColor.value.set(atmo.skyMid);
    skyMat.uniforms.horizonColor.value.set(atmo.skyHorizon);
    skyMat.uniforms.sunDir.value.copy(nextSun);
    skyMat.uniforms.sunColor.value.set(atmo.sunColor);
    skyMat.uniforms.cloudCoverage.value = atmo.cloudCoverage;
    skyMat.uniforms.goldenGlow.value = atmo.goldenGlow;

    if (seaMatRef) {
      seaMatRef.uniforms.sunDir.value.copy(nextSun);
      seaMatRef.uniforms.sunColor.value.set(atmo.sunColor);
      seaMatRef.uniforms.skyHorizon.value.set(atmo.skyHorizon);
    }

    if (atmo.preset === 'rain') {
      trackMat.roughness = THREE.MathUtils.clamp(atmo.asphaltRoughnessMul * 0.72, 0.22, 0.38);
      trackMat.metalness = 0.18 + atmo.asphaltMetalnessAdd;
      trackMat.envMapIntensity = 2.15;
      grooveMat.opacity = 0.62;
      grooveMat.roughness = 0.26;
      grooveMat.metalness = 0.18;
      grooveMat.envMapIntensity = 1.9;
      kerbMat.roughness = 0.34;
      kerbMat.metalness = 0.15;
      kerbMat.envMapIntensity = 1.55;
    } else if (atmo.preset === 'golden') {
      trackMat.roughness = THREE.MathUtils.clamp(atmo.asphaltRoughnessMul * 0.88, 0.42, 0.74);
      trackMat.metalness = 0.11 + atmo.asphaltMetalnessAdd;
      trackMat.envMapIntensity = 1.42;
      grooveMat.opacity = 0.76;
      grooveMat.roughness = 0.42;
      grooveMat.metalness = 0.10;
      grooveMat.envMapIntensity = 1.38;
      kerbMat.roughness = 0.58;
      kerbMat.metalness = 0.09;
      kerbMat.envMapIntensity = 1.15;
    } else if (atmo.preset === 'overcast') {
      trackMat.roughness = THREE.MathUtils.clamp(atmo.asphaltRoughnessMul, 0.42, 0.82);
      trackMat.metalness = 0.10 + atmo.asphaltMetalnessAdd;
      trackMat.envMapIntensity = 1.28;
      grooveMat.opacity = 0.72;
      grooveMat.roughness = 0.48;
      grooveMat.metalness = 0.08;
      grooveMat.envMapIntensity = 1.2;
      kerbMat.roughness = 0.62;
      kerbMat.metalness = 0.08;
      kerbMat.envMapIntensity = 1.08;
    } else {
      trackMat.roughness = THREE.MathUtils.clamp(atmo.asphaltRoughnessMul, 0.48, 0.88);
      trackMat.metalness = 0.09 + atmo.asphaltMetalnessAdd;
      trackMat.envMapIntensity = 1.12;
      grooveMat.opacity = 0.74;
      grooveMat.roughness = 0.46;
      grooveMat.metalness = 0.07;
      grooveMat.envMapIntensity = 1.15;
      kerbMat.roughness = 0.64;
      kerbMat.metalness = 0.07;
      kerbMat.envMapIntensity = 1.05;
    }
    lampMat.emissiveIntensity =
      atmo.preset === 'golden' ? 1.25 : atmo.preset === 'rain' || atmo.preset === 'overcast' ? 1.05 : 0.45;

    if (tunnelLightMatRef) {
      tunnelLightMatRef.color.set(
        atmo.preset === 'golden'
          ? 0xffcf7a
          : atmo.preset === 'rain'
            ? 0xdbeafe
            : 0xfff5e0
      );
    }

    const hor = new THREE.Color(atmo.skyHorizon);
    for (let i = 0; i < hillCount; i++) {
      const ring = i < 12 ? 0 : 1;
      colorTmp.copy(baseHillColor).lerp(hor, ring === 0 ? 0.30 : 0.60);
      hills.setColorAt(i, colorTmp);
    }
    if (hills.instanceColor) hills.instanceColor.needsUpdate = true;
  };
  applyWeather(atmosphere);

  let skyTime = 0;
  const updateSky = (dt: number) => {
    skyTime += dt;
    skyMat.uniforms.uTime.value = skyTime;
  };

  return {
    group,
    startLights,
    ferrisWheel,
    applyWeather,
    updateSky,
    updateWindTunnel,
    dispose: () => {
      disposables.forEach((d) => d.dispose());
    },
  };
}

/* -------------------------------------------------------------------------- */
/*  Track spline geometry builders                                            */
/* -------------------------------------------------------------------------- */

function buildSplineRibbon(
  track: TrackData,
  latLeft: number,
  latRight: number,
  yOffset: number,
  uvRepeatMeters: number,
  applyBank: boolean,
  hideInPitLane = false,
  deflectForPitSide = false
): THREE.BufferGeometry {
  const n = track.sampleCount;
  const positions = new Float32Array((n + 1) * 2 * 3);
  const uvs = new Float32Array((n + 1) * 2 * 2);
  const indices: number[] = [];
  for (let i = 0; i <= n; i++) {
    const idx = i % n;
    const px = track.posX[idx];
    const py = track.posY[idx];
    const pz = track.posZ[idx];
    const nx = applyBank ? track.normX[idx] : track.flatNormX[idx];
    const nz = applyBank ? track.normZ[idx] : track.flatNormZ[idx];
    const bank = applyBank ? track.bank[idx] : 0;
    const barrelLiftY = applyBank ? (1 - Math.cos(bank)) * 12.0 : 0;
    const hideFlatTunnel =
      !applyBank && (Math.abs(track.bank[idx]) > 0.25 || isInProvingTunnel(track.def.id, idx / n))
        ? -0.65
        : hideInPitLane && track.isPitActive[idx] === 1
          ? -0.45
          : hideInPitLane &&
              track.def.id === 'proving_ground' &&
              latRight > 0 &&
              isInWindTunnelRegion(track.def.id, idx / n)
            ? -0.45
            : 0;

    // Clamp inner lateral offset on extreme hairpins to avoid bowtie ribbon folding
    const curAbs = Math.abs(track.curvature[idx]);
    let clL = latLeft;
    let clR = latRight;
    if (deflectForPitSide && track.isPitActive[idx] === 1) {
      const mid = (latLeft + latRight) * 0.5;
      const hw = (latRight - latLeft) * 0.5;
      const pitEdge = Math.max(Math.abs(mid), Math.abs(track.pitOffset[idx]) + 5.35);
      const nextMid = Math.sign(mid) * pitEdge;
      clL = nextMid - hw;
      clR = nextMid + hw;
    } else if (
      track.def.id === 'proving_ground' &&
      latLeft > 0 &&
      isInWindTunnelRegion(track.def.id, idx / n)
    ) {
      const hw = (latRight - latLeft) * 0.5;
      const wtEdge = windTunnelLaneOffset(idx / n) + WIND_TUNNEL.bayHalfWidth + 0.6;
      clL = wtEdge - hw;
      clR = wtEdge + hw;
    }
    if (!applyBank && curAbs > 0.032) {
      const maxR = 0.86 / curAbs;
      clL = THREE.MathUtils.clamp(clL, -maxR, maxR);
      clR = THREE.MathUtils.clamp(clR, -maxR, maxR);
    }

    const yl = py + barrelLiftY + yOffset + hideFlatTunnel + Math.sin(bank) * clL;
    const yr = py + barrelLiftY + yOffset + hideFlatTunnel + Math.sin(bank) * clR;
    const vi = i * 6;
    positions[vi] = px + nx * clL;
    positions[vi + 1] = yl;
    positions[vi + 2] = pz + nz * clL;
    positions[vi + 3] = px + nx * clR;
    positions[vi + 4] = yr;
    positions[vi + 5] = pz + nz * clR;
    const v = (i * track.stepMeters) / uvRepeatMeters;
    const ui = i * 4;
    uvs[ui] = 0;
    uvs[ui + 1] = v;
    uvs[ui + 2] = 1;
    uvs[ui + 3] = v;
    if (i < n) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Rubbered racing-line ribbon that gently hugs inside apexes based on curvature */
function buildRacingLineRibbon(
  track: TrackData,
  ribbonWidth: number,
  yOffset: number,
  uvRepeatMeters: number
): THREE.BufferGeometry {
  const n = track.sampleCount;
  const maxShift = Math.max(0.5, track.def.width * 0.5 - ribbonWidth * 0.5 - 0.7);
  const hw = ribbonWidth * 0.5;
  const positions = new Float32Array((n + 1) * 2 * 3);
  const uvs = new Float32Array((n + 1) * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i <= n; i++) {
    const idx = i % n;
    const cAvg =
      (track.curvature[(idx - 2 + n) % n] +
        track.curvature[(idx - 1 + n) % n] +
        track.curvature[idx] +
        track.curvature[(idx + 1) % n] +
        track.curvature[(idx + 2) % n]) *
      0.2;
    const shift = THREE.MathUtils.clamp(-cAvg * 145, -maxShift, maxShift);
    const latL = shift - hw;
    const latR = shift + hw;
    const px = track.posX[idx];
    const py = track.posY[idx];
    const pz = track.posZ[idx];
    const nx = track.normX[idx];
    const nz = track.normZ[idx];
    const bank = track.bank[idx];
    const barrelLiftY = (1 - Math.cos(bank)) * 12.0;

    const vi = i * 6;
    positions[vi] = px + nx * latL;
    positions[vi + 1] = py + barrelLiftY + yOffset + Math.sin(bank) * latL;
    positions[vi + 2] = pz + nz * latL;
    positions[vi + 3] = px + nx * latR;
    positions[vi + 4] = py + barrelLiftY + yOffset + Math.sin(bank) * latR;
    positions[vi + 5] = pz + nz * latR;

    const v = (i * track.stepMeters) / uvRepeatMeters;
    const ui = i * 4;
    uvs[ui] = 0;
    uvs[ui + 1] = v;
    uvs[ui + 2] = 1;
    uvs[ui + 3] = v;

    if (i < n) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildKerbGeometry(track: TrackData, side: 'left' | 'right'): THREE.BufferGeometry {
  const n = track.sampleCount;
  const halfW = track.def.width * 0.5;
  const kerbW = 1.78;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const flags = side === 'left' ? track.kerbLeft : track.kerbRight;
  let vIdx = 0;
  for (let i = 0; i < n; i++) {
    if (!flags[i]) continue;
    const iNext = (i + 1) % n;
    const latIn = side === 'left' ? -halfW : halfW;
    const latOut = side === 'left' ? -halfW - kerbW : halfW + kerbW;
    const pushVert = (k: number, lat: number, yAdd: number, u: number, v: number) => {
      const bank = track.bank[k];
      const barrelLiftY = (1 - Math.cos(bank)) * 12.0;
      positions.push(
        track.posX[k] + track.normX[k] * lat,
        track.posY[k] + barrelLiftY + yAdd + Math.sin(bank) * lat,
        track.posZ[k] + track.normZ[k] * lat
      );
      uvs.push(u, v);
    };
    const v0 = (i * track.stepMeters) / 6;
    const v1 = ((i + 1) * track.stepMeters) / 6;
    pushVert(i, latIn, 0.055, 0, v0);
    pushVert(i, latOut, 0.135, 1, v0);
    pushVert(iNext, latIn, 0.055, 0, v1);
    pushVert(iNext, latOut, 0.135, 1, v1);
    if (side === 'left') {
indices.push(vIdx, vIdx + 2, vIdx + 1, vIdx + 1, vIdx + 2, vIdx + 3);
} else {
indices.push(vIdx, vIdx + 1, vIdx + 2, vIdx + 1, vIdx + 3, vIdx + 2);
}
vIdx += 4;
}
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
geo.setIndex(indices);
geo.computeVertexNormals();
return geo;
}
function buildBarrierWall(
track: TrackData,
lateralOffset: number,
height: number,
yBase = -0.1,
uvMeters = 14,
deflectForPitSide = false
): THREE.BufferGeometry {
const n = track.sampleCount;
const positions = new Float32Array((n + 1) * 2 * 3);
const uvs = new Float32Array((n + 1) * 2 * 2);
const indices: number[] = [];
for (let i = 0; i <= n; i++) {
const idx = i % n;
const curAbs = Math.abs(track.curvature[idx]);
let lat = lateralOffset;
if (deflectForPitSide && track.isPitActive[idx] === 1) {
  const pitEdge = Math.max(Math.abs(lateralOffset), Math.abs(track.pitOffset[idx]) + 5.35);
  lat = Math.sign(lateralOffset) * pitEdge;
} else if (
  track.def.id === 'proving_ground' &&
  lateralOffset > 0 &&
  isInWindTunnelRegion(track.def.id, idx / n)
) {
  lat = windTunnelLaneOffset(idx / n) + WIND_TUNNEL.bayHalfWidth + 0.6;
}
if (curAbs > 0.032 && Math.sign(lat) === Math.sign(track.curvature[idx])) {
  lat = Math.sign(lat) * Math.min(Math.abs(lat), 0.86 / curAbs);
}
const x = track.posX[idx] + track.flatNormX[idx] * lat;
const y = track.posY[idx];
const z = track.posZ[idx] + track.flatNormZ[idx] * lat;
const isTunnel =
  Math.abs(track.bank[idx]) > 0.25 || isInProvingTunnel(track.def.id, idx / n);
const vi = i * 6;
positions[vi] = x;
positions[vi + 1] = isTunnel ? y - 0.5 : y + yBase;
positions[vi + 2] = z;
positions[vi + 3] = x;
positions[vi + 4] = isTunnel ? y - 0.45 : y + yBase + height;
positions[vi + 5] = z;
const u = (i * track.stepMeters) / uvMeters;
const ui = i * 4;
uvs[ui] = u;
uvs[ui + 1] = 0;
uvs[ui + 2] = u;
uvs[ui + 3] = 1;
if (i < n) {
const a = i * 2;
indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
}
}
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
geo.setIndex(indices);
geo.computeVertexNormals();
return geo;
}

function buildPitLaneRibbon(track: TrackData, pitWidth: number): THREE.BufferGeometry {
const n = track.sampleCount;
const positions: number[] = [];
const uvs: number[] = [];
const indices: number[] = [];
let vIdx = 0;
for (let i = 0; i < n; i++) {
if (!track.isPitActive[i]) continue;
const iNext = (i + 1) % n;
if (!track.isPitActive[iNext]) continue;
const off0 = track.pitOffset[i];
const off1 = track.pitOffset[iNext];
const hw = pitWidth * 0.5;
const pushV = (k: number, lat: number, u: number, v: number) => {
positions.push(
track.posX[k] + track.flatNormX[k] * lat,
track.posY[k] + 0.042,
track.posZ[k] + track.flatNormZ[k] * lat
);
uvs.push(u, v);
};
pushV(i, off0 - hw, 0, i * 0.25);
pushV(i, off0 + hw, 1, i * 0.25);
pushV(iNext, off1 - hw, 0, (i + 1) * 0.25);
pushV(iNext, off1 + hw, 1, (i + 1) * 0.25);
indices.push(vIdx, vIdx + 1, vIdx + 2, vIdx + 1, vIdx + 3, vIdx + 2);
vIdx += 4;
}
const geo = new THREE.BufferGeometry();
geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
geo.setIndex(indices);
geo.computeVertexNormals();
return geo;
}

function buildPitServiceApron(
  track: TrackData,
  innerAbsLat: number,
  outerAbsLat: number
): THREE.BufferGeometry {
  const n = track.sampleCount;
  const side = track.def.pitSide;
  const totalLen = forwardWrapDist(track.def.pitLaneStartS, track.def.pitLaneEndS);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vIdx = 0;

  for (let i = 0; i < n; i++) {
    if (!track.isPitActive[i]) continue;
    const iNext = (i + 1) % n;
    if (!track.isPitActive[iNext]) continue;
    const t0 = forwardWrapDist(track.def.pitLaneStartS, i / n) / totalLen;
    if (t0 < 0.14 || t0 > 0.86) continue;

    const l0 = side < 0 ? -outerAbsLat : innerAbsLat;
    const l1 = side < 0 ? -innerAbsLat : outerAbsLat;
    const pushV = (k: number, lat: number, u: number, v: number) => {
      positions.push(
        track.posX[k] + track.flatNormX[k] * lat,
        track.posY[k] + 0.03,
        track.posZ[k] + track.flatNormZ[k] * lat
      );
      uvs.push(u, v);
    };
    pushV(i, l0, 0, i * 0.15);
    pushV(i, l1, 1, i * 0.15);
    pushV(iNext, l0, 0, (i + 1) * 0.15);
    pushV(iNext, l1, 1, (i + 1) * 0.15);
    indices.push(vIdx, vIdx + 1, vIdx + 2, vIdx + 1, vIdx + 3, vIdx + 2);
    vIdx += 4;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildPitLaneOffsetLine(
  track: TrackData,
  offsetFromPitCenter: number,
  width: number
): THREE.BufferGeometry {
  const n = track.sampleCount;
  const hw = width * 0.5;
  const totalLen = forwardWrapDist(track.def.pitLaneStartS, track.def.pitLaneEndS);
  const positions: number[] = [];
  const indices: number[] = [];
  let vIdx = 0;

  for (let i = 0; i < n; i++) {
    if (!track.isPitActive[i]) continue;
    const iNext = (i + 1) % n;
    if (!track.isPitActive[iNext]) continue;
    const t0 = forwardWrapDist(track.def.pitLaneStartS, i / n) / totalLen;
    if (t0 < 0.08 || t0 > 0.92) continue;

    const c0 = track.pitOffset[i] + offsetFromPitCenter;
    const c1 = track.pitOffset[iNext] + offsetFromPitCenter;
    const pushV = (k: number, lat: number) => {
      positions.push(
        track.posX[k] + track.flatNormX[k] * lat,
        track.posY[k] + 0.064,
        track.posZ[k] + track.flatNormZ[k] * lat
      );
    };
    pushV(i, c0 - hw);
    pushV(i, c0 + hw);
    pushV(iNext, c1 - hw);
    pushV(iNext, c1 + hw);
    indices.push(vIdx, vIdx + 1, vIdx + 2, vIdx + 1, vIdx + 3, vIdx + 2);
    vIdx += 4;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildCurvedPitWall(
  track: TrackData,
  absLatOffset: number,
  height: number,
  thickness: number
): THREE.BufferGeometry {
  const n = track.sampleCount;
  const side = track.def.pitSide;
  const centerLat = side * absLatOffset;
  const halfT = thickness * 0.5;
  const totalLen = forwardWrapDist(track.def.pitLaneStartS, track.def.pitLaneEndS);
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  let vIdx = 0;

  const pushFace = (
    i: number,
    iNext: number,
    lat0: number,
    y0: number,
    lat1: number,
    y1: number
  ) => {
    const p = (k: number, lat: number, yy: number) => {
      positions.push(
        track.posX[k] + track.flatNormX[k] * lat,
        track.posY[k] + yy,
        track.posZ[k] + track.flatNormZ[k] * lat
      );
    };
    p(i, lat0, y0);
    p(i, lat1, y1);
    p(iNext, lat0, y0);
    p(iNext, lat1, y1);
    uvs.push(0, i * 0.12, 1, i * 0.12, 0, (i + 1) * 0.12, 1, (i + 1) * 0.12);
    indices.push(vIdx, vIdx + 1, vIdx + 2, vIdx + 1, vIdx + 3, vIdx + 2);
    indices.push(vIdx, vIdx + 2, vIdx + 1, vIdx + 1, vIdx + 2, vIdx + 3);
    vIdx += 4;
  };

  for (let i = 0; i < n; i++) {
    if (!track.isPitActive[i]) continue;
    const iNext = (i + 1) % n;
    if (!track.isPitActive[iNext]) continue;
    const t0 = forwardWrapDist(track.def.pitLaneStartS, i / n) / totalLen;
    if (t0 < 0.14 || t0 > 0.86) continue;

    // Inner track-facing wall, outer pit-facing wall, and top cap
    pushFace(i, iNext, centerLat - halfT, 0, centerLat - halfT, height);
    pushFace(i, iNext, centerLat + halfT, 0, centerLat + halfT, height);
    pushFace(i, iNext, centerLat - halfT, height, centerLat + halfT, height);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}
