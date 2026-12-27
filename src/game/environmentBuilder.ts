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
  updateSky?: (dt: number) => void;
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

    // Strictly recessed apron around ALL nearby road/pit sections (uses lowest nearby road Y so sloped
    // valleys and steep elevation changes like Spa Eau Rouge & Nordschleife NEVER clip through road!)
    const isHarbourWater = def.environmentType === 'harbour' && gx < -140;
    const roadRefY = minNearbyY < Infinity ? Math.min(nearestY, minNearbyY) : nearestY;
    const roadBlend = THREE.MathUtils.smoothstep(minDist, 108, 360);
    const hillBlend = THREE.MathUtils.smoothstep(minDist, 145, 460);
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
    // Final hard ceiling clamp whenever within 105m of any track surface
    if (minNearbyY < Infinity && minDist < 105) {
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
  /* 5. Organic Multi-Tone Foliage + Trackside Scrub OR Textured Villas       */
  /* ------------------------------------------------------------------------ */
  const treeTargetCount = quality === 'low' ? 96 : quality === 'medium' ? 220 : 420;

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
    const side = i % 2 === 0 ? 1 : -1;
    const fnx = track.flatNormX[idx];
    const fnz = track.flatNormZ[idx];
    let poleDist = bOffset + 3.1;
    if (side === pitSide && track.isPitActive[idx] === 1) {
      poleDist = Math.max(poleDist, Math.abs(track.pitOffset[idx]) + 7.2);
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

    trackResult.applyWeather(atmo);

    lampMat.emissiveIntensity =
      atmo.preset === 'golden' ? 1.25 : atmo.preset === 'rain' || atmo.preset === 'overcast' ? 1.05 : 0.45;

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
        float crispSun = pow(sunDot, 220.0) * (1.0 - uCloud * 0.68) * 4.2;
        float softSun = pow(sunDot, 16.0) * (0.28 + uGolden * 0.48) * (1.0 - uCloud * 0.45);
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
