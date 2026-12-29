import * as THREE from 'three';
import {
  forwardWrapDist,
  TRACK_SURFACE_Y,
  TrackData,
  TrackSample,
} from './tracks';
import {
  createAsphaltTextures,
  createBarrierTexture,
  createBrakeBoardTexture,
  createChevronTexture,
  createConcreteTexture,
  createGravelTexture,
  createKerbTexture,
  createStartFinishTexture,
  createTecproTexture,
} from './textures';
import { QualityPreset } from './types';
import { WeatherAtmosphere } from './weather';

export interface TrackBuildResult {
  group: THREE.Group;
  startLights: THREE.MeshBasicMaterial[];
  barrierOffset: number;
  wallHeight: number;
  runoffWidth: number;
  applyWeather: (atmo: WeatherAtmosphere) => void;
  updateRain?: (dt: number) => void;
  bannerMat: THREE.MeshStandardMaterial;
  pwConcreteMat: THREE.MeshStandardMaterial;
  gantrySteel: THREE.MeshStandardMaterial;
  gantryAccent: THREE.MeshStandardMaterial;
  railMat: THREE.MeshStandardMaterial;
  concreteTex: THREE.CanvasTexture;
  drivableMeshes: THREE.Object3D[];
}

function seededRand(seed: number): number {
  const x = Math.sin(seed * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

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
    { bg: '#0f172a', fg: '#f8fafc', accent: '#dc2626', label: 'REDLINE GP' },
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
    ctx.font = 'bold 40px system-ui, -apple-system, sans-serif';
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

/**
 * Safe lateral distance strictly OUTSIDE the barrier wall AND outside any active pit lane.
 * Guarantees zero poles, masts, gantry legs, or sign posts ever land on road, kerbs, verge, or gravel.
 */
function outsideBarrierLateral(
  track: TrackData,
  idx: number,
  side: -1 | 1,
  bOffset: number,
  extraOutside = 1.9
): number {
  let dist = bOffset + extraOutside;
  if (side === track.def.pitSide && track.isPitActive[idx] === 1) {
    dist = Math.max(dist, Math.abs(track.pitOffset[idx]) + 5.6 + extraOutside);
  }
  return dist;
}

/**
 * Builds everything inside the FIA barrier corridor (asphalt, groove, edge lines, verges,
 * gravel/runoff, 3D kerbs, barrier walls, catch fences, pit lane, start/finish line,
 * grid boxes, overhead gantries & trackside signs mounted strictly outside the barriers).
 */
export function buildTrackGeometry(
  track: TrackData,
  quality: QualityPreset,
  maxAnisotropy: number,
  atmosphere: WeatherAtmosphere,
  trackD: <T extends { dispose: () => void }>(obj: T) => T
): TrackBuildResult {
  const def = track.def;
  const n = track.sampleCount;
  const group = new THREE.Group();
  group.name = `track_${def.id}`;

  const halfW = def.width * 0.5;
  const runoffW = track.getRunoffWidth();
  const bOffset = track.getBarrierOffset();
  const wallH = track.getWallHeight();
  const kerbW = track.getKerbWidth();
  const kerbH = track.getKerbHeight();
  const hasGravel = track.hasGravel();
  const pitSide = def.pitSide;

  const dummy = new THREE.Object3D();
  const sfSample: TrackSample = {
    x: 0,
    y: 0,
    z: 0,
    tx: 0,
    ty: 0,
    tz: 1,
    nx: 1,
    ny: 0,
    nz: 0,
    curvature: 0,
    bank: 0,
    width: def.width,
    s: 0,
    dist: 0,
  };

  /* ------------------------------------------------------------------------ */
  /* Procedural Track Textures                                                */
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
  trackD(asphalt.normalMap);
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

  /* ------------------------------------------------------------------------ */
  /* 1. Asphalt Road Surface, Rubbered Racing Line & White Edge Lines         */
  /* ------------------------------------------------------------------------ */
  const trackGeo = trackD(
    buildSplineRibbon(track, -halfW, halfW, TRACK_SURFACE_Y.asphalt, 16, true)
  );
  const usePhysicalTrack = quality === 'high';
  const trackMat: THREE.MeshStandardMaterial = trackD(
    usePhysicalTrack
      ? new THREE.MeshPhysicalMaterial({
          map: asphalt.map,
          roughnessMap: asphalt.roughnessMap,
          roughness: THREE.MathUtils.clamp(atmosphere.asphaltRoughnessMul, 0.28, 1.0),
          metalness: 0.06 + atmosphere.asphaltMetalnessAdd,
          clearcoat: atmosphere.preset === 'rain' ? 0.62 : atmosphere.preset === 'golden' ? 0.20 : 0.08,
          clearcoatRoughness: atmosphere.preset === 'rain' ? 0.22 : atmosphere.preset === 'golden' ? 0.38 : 0.52,
          ior: 1.48,
          envMapIntensity:
            atmosphere.preset === 'rain'
              ? 1.15
              : atmosphere.preset === 'golden'
                ? 1.18
                : atmosphere.preset === 'overcast'
                  ? 0.72
                  : 0.80,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: 0,
          polygonOffsetUnits: 0,
          normalMap: asphalt.normalMap,
          normalScale: new THREE.Vector2(0.14, 0.14),
        })
      : new THREE.MeshStandardMaterial({
          map: asphalt.map,
          roughnessMap: asphalt.roughnessMap,
          roughness: THREE.MathUtils.clamp(atmosphere.asphaltRoughnessMul, 0.28, 1.0),
          metalness: atmosphere.preset === 'rain' ? 0.12 : 0.06 + atmosphere.asphaltMetalnessAdd,
          envMapIntensity:
            atmosphere.preset === 'rain'
              ? 1.05
              : atmosphere.preset === 'golden'
                ? 1.08
                : atmosphere.preset === 'overcast'
                  ? 0.68
                  : 0.76,
          side: THREE.DoubleSide,
          polygonOffset: true,
          polygonOffsetFactor: 0,
          polygonOffsetUnits: 0,
          ...(quality !== 'low'
            ? {
                normalMap: asphalt.normalMap,
                normalScale: new THREE.Vector2(0.14, 0.14),
              }
            : {}),
        })
  );
  const rainShaderUniforms = {
    uRainTime: { value: 0 },
    uRainWetness: { value: atmosphere.preset === 'rain' ? 1.0 : 0.0 },
  };
  if (quality !== 'low') {
    trackMat.onBeforeCompile = (shader) => {
      shader.uniforms.uRainTime = rainShaderUniforms.uRainTime;
      shader.uniforms.uRainWetness = rainShaderUniforms.uRainWetness;
      shader.vertexShader = shader.vertexShader
        .replace(
          '#include <common>',
          '#include <common>\nvarying vec3 vTrackWorldPos;'
        )
        .replace(
          '#include <worldpos_vertex>',
          '#include <worldpos_vertex>\nvTrackWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;'
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uRainTime;
          uniform float uRainWetness;
          varying vec3 vTrackWorldPos;`
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          if (uRainWetness > 0.02) {
            vec2 wp = vTrackWorldPos.xz;
            // Broad wet puddle patches (realistic damp sheen without blinding mirror streak)
            float puddle = smoothstep(-0.18, 0.55, sin(wp.x * 0.085) * cos(wp.y * 0.072) + 0.35 * sin((wp.x + wp.y) * 0.043));
            roughnessFactor = mix(roughnessFactor, 0.24, puddle * uRainWetness * 0.55);
          }`
        )
        .replace(
          '#include <dithering_fragment>',
          `if (uRainWetness > 0.02) {
            vec2 rCell = floor(vTrackWorldPos.xz * 0.65);
            vec2 rLocal = fract(vTrackWorldPos.xz * 0.65) - 0.5;
            float rHash = fract(sin(dot(rCell, vec2(127.1, 311.7))) * 43758.5453);
            float rPhase = fract(uRainTime * 1.15 + rHash);
            float rDist = length(rLocal);
            float ring = smoothstep(0.06, 0.0, abs(rDist - rPhase * 0.44)) * (1.0 - rPhase);
            gl_FragColor.rgb += vec3(0.45, 0.58, 0.72) * ring * uRainWetness * 0.16;
          }
          #include <dithering_fragment>`
        );
    };
  }
  const trackMesh = new THREE.Mesh(trackGeo, trackMat);
  trackMesh.receiveShadow = quality !== 'low';
  group.add(trackMesh);

  const grooveGeo = trackD(
    buildRacingLineRibbon(track, def.width * 0.44, TRACK_SURFACE_Y.asphalt + 0.012, 18)
  );
  const grooveMat: THREE.MeshStandardMaterial = trackD(
    usePhysicalTrack
      ? new THREE.MeshPhysicalMaterial({
          map: racingLineTex,
          transparent: true,
          opacity: atmosphere.preset === 'rain' ? 0.62 : 0.78,
          roughness: atmosphere.preset === 'rain' ? 0.34 : 0.38,
          metalness: atmosphere.preset === 'rain' ? 0.10 : 0.10,
          clearcoat: atmosphere.preset === 'rain' ? 0.48 : 0.28,
          clearcoatRoughness: atmosphere.preset === 'rain' ? 0.26 : 0.36,
          envMapIntensity: atmosphere.preset === 'rain' ? 1.05 : 1.35,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -1,
          polygonOffsetUnits: -1,
        })
      : new THREE.MeshStandardMaterial({
          map: racingLineTex,
          transparent: true,
          opacity: atmosphere.preset === 'rain' ? 0.58 : 0.74,
          roughness: atmosphere.preset === 'rain' ? 0.34 : 0.40,
          metalness: atmosphere.preset === 'rain' ? 0.10 : 0.10,
          envMapIntensity: atmosphere.preset === 'rain' ? 0.98 : 1.22,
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
  const leftEdgeGeo = trackD(
    buildSplineRibbon(track, -halfW + 0.14, -halfW + 0.38, TRACK_SURFACE_Y.lineStripe, 16, true)
  );
  const rightEdgeGeo = trackD(
    buildSplineRibbon(track, halfW - 0.38, halfW - 0.14, TRACK_SURFACE_Y.lineStripe, 16, true)
  );
  group.add(new THREE.Mesh(leftEdgeGeo, edgeLineMat), new THREE.Mesh(rightEdgeGeo, edgeLineMat));

  /* ------------------------------------------------------------------------ */
  /* 2. Verges, Gravel Traps / Asphalt Runoff & 3D Chamfered Kerbs            */
  /* ------------------------------------------------------------------------ */
  const vergeW = Math.min(hasGravel ? 1.8 : 0.9, Math.max(0.6, runoffW - 0.5));
  const vergeMat = trackD(
    new THREE.MeshStandardMaterial({
      map: vergeTex,
      roughness: hasGravel ? 0.92 : 0.85,
      metalness: 0.02,
    })
  );
  const leftVergeGeo = trackD(
    buildSplineRibbon(
      track,
      -halfW - kerbW - vergeW,
      -halfW - 0.02,
      TRACK_SURFACE_Y.verge,
      8,
      true,
      pitSide === -1
    )
  );
  const rightVergeGeo = trackD(
    buildSplineRibbon(
      track,
      halfW + 0.02,
      halfW + kerbW + vergeW,
      TRACK_SURFACE_Y.verge,
      8,
      true,
      pitSide === 1
    )
  );
  const leftVergeMesh = new THREE.Mesh(leftVergeGeo, vergeMat);
  const rightVergeMesh = new THREE.Mesh(rightVergeGeo, vergeMat);
  group.add(leftVergeMesh, rightVergeMesh);

  const runoffMat = trackD(
    new THREE.MeshStandardMaterial({
      map: hasGravel ? gravelTex : asphalt.map,
      roughness: hasGravel ? 0.97 : 0.88,
      metalness: 0.02,
      color: hasGravel ? 0xd4c5ab : 0x5c636d,
    })
  );
  const runoffInner = halfW + kerbW + vergeW - 0.15;
  const runoffOuter = bOffset + 0.45;
  const leftRunoffGeo = trackD(
    buildSplineRibbon(
      track,
      -runoffOuter,
      -runoffInner,
      TRACK_SURFACE_Y.gravel,
      10,
      true,
      pitSide === -1
    )
  );
  const rightRunoffGeo = trackD(
    buildSplineRibbon(
      track,
      runoffInner,
      runoffOuter,
      TRACK_SURFACE_Y.gravel,
      10,
      true,
      pitSide === 1
    )
  );
  const leftRunoff = new THREE.Mesh(leftRunoffGeo, runoffMat);
  const rightRunoff = new THREE.Mesh(rightRunoffGeo, runoffMat);
  leftRunoff.receiveShadow = quality !== 'low';
  rightRunoff.receiveShadow = quality !== 'low';
  group.add(leftRunoff, rightRunoff);

  // Deep roadbed embankment retaining wall so lifted sections (e.g. Spa Eau Rouge / Raidillon) never float or sink
  const hasHighElevation = (() => {
    let minY = Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < track.sampleCount; i += 4) {
      const y = track.posY[i];
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return maxY - minY > 6;
  })();
  const skirtDepth = hasHighElevation ? 28.0 : 5.2;
  const skirtMat = trackD(
    new THREE.MeshStandardMaterial({ color: 0x3b4048, roughness: 0.94, metalness: 0.02 })
  );
  const leftSkirtGeo = trackD(
    buildBarrierWall(track, -bOffset - 0.12, skirtDepth, -skirtDepth - 0.08, 16, pitSide === -1, true)
  );
  const rightSkirtGeo = trackD(
    buildBarrierWall(track, bOffset + 0.12, skirtDepth, -skirtDepth - 0.08, 16, pitSide === 1, true)
  );
  group.add(new THREE.Mesh(leftSkirtGeo, skirtMat), new THREE.Mesh(rightSkirtGeo, skirtMat));

  // Solid underside roadbed cap + concrete support piers beneath elevated sections
  if (hasHighElevation) {
    const deckUnderGeo = trackD(
      buildSplineRibbon(track, -bOffset - 0.15, bOffset + 0.15, -0.32, 16, true, false)
    );
    const deckUnderMesh = new THREE.Mesh(deckUnderGeo, skirtMat);
    group.add(deckUnderMesh);

    const pierGeo = trackD(new THREE.BoxGeometry(2.8, 1.0, 2.2));
    const pierMat = trackD(
      new THREE.MeshStandardMaterial({ color: 0x626973, roughness: 0.88, metalness: 0.04 })
    );
    const pierTransforms: Array<{ x: number; y: number; z: number; h: number; yaw: number }> = [];
    const stepP = Math.max(8, Math.floor(28 / Math.max(1, track.stepMeters)));
    for (let i = 0; i < track.sampleCount; i += stepP) {
      const py = track.posY[i];
      if (py > 4.5) {
        const pierH = py + 8.0;
        const yaw = Math.atan2(track.tanX[i], track.tanZ[i]);
        for (let s = -1; s <= 1; s += 2) {
          const lat = computeWallLateral(track, i, s * (halfW + 1.8), pitSide === s);
          pierTransforms.push({
            x: track.posX[i] + track.flatNormX[i] * lat,
            y: py - pierH * 0.5 - 0.25,
            z: track.posZ[i] + track.flatNormZ[i] * lat,
            h: pierH,
            yaw,
          });
        }
      }
    }
    if (pierTransforms.length > 0) {
      const pierInst = new THREE.InstancedMesh(pierGeo, pierMat, pierTransforms.length);
      const pDummy = new THREE.Object3D();
      pierTransforms.forEach((pt, idx) => {
        pDummy.position.set(pt.x, pt.y, pt.z);
        pDummy.rotation.set(0, pt.yaw, 0);
        pDummy.scale.set(1, pt.h, 1);
        pDummy.updateMatrix();
        pierInst.setMatrixAt(idx, pDummy.matrix);
      });
      pierInst.instanceMatrix.needsUpdate = true;
      pierInst.computeBoundingSphere();
      group.add(pierInst);
    }
  }

  const kerbMat = trackD(
    new THREE.MeshStandardMaterial({
      map: kerbTex,
      roughness: atmosphere.preset === 'rain' ? 0.36 : 0.62,
      metalness: atmosphere.preset === 'rain' ? 0.14 : 0.08,
      envMapIntensity: atmosphere.preset === 'rain' ? 1.55 : 1.05,
      side: THREE.DoubleSide,
    })
  );
  const leftKerbGeo = trackD(buildKerbGeometry(track, 'left', kerbW, kerbH));
  const rightKerbGeo = trackD(buildKerbGeometry(track, 'right', kerbW, kerbH));
  const leftKerbMesh = new THREE.Mesh(leftKerbGeo, kerbMat);
  const rightKerbMesh = new THREE.Mesh(rightKerbGeo, kerbMat);
  group.add(leftKerbMesh, rightKerbMesh);

  /* ------------------------------------------------------------------------ */
  /* 3. FIA Barriers (Per-Track Height) & Catch Fences Strictly Outside       */
  /* ------------------------------------------------------------------------ */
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
      roughness: 0.3,
      metalness: 0.85,
    })
  );

  // Double-sided wall height matching track.getWallHeight() with concrete cap rail
  const leftWallGeo = trackD(
    buildBarrierWall(track, -bOffset, wallH + 0.25, -0.25, 14, true, true)
  );
  const rightWallGeo = trackD(
    buildBarrierWall(track, bOffset, wallH + 0.25, -0.25, 14, true, true)
  );
  group.add(new THREE.Mesh(leftWallGeo, barrierMat), new THREE.Mesh(rightWallGeo, barrierMat));

  const leftRailGeo = trackD(
    buildSplineRibbon(track, -bOffset - 0.22, -bOffset + 0.22, wallH, 8, true, false, true)
  );
  const rightRailGeo = trackD(
    buildSplineRibbon(track, bOffset - 0.22, bOffset + 0.22, wallH, 8, true, false, true)
  );
  group.add(new THREE.Mesh(leftRailGeo, railMat), new THREE.Mesh(rightRailGeo, railMat));

  // Catch fence + posts mounted strictly behind/atop barrier line (never on gravel/road)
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
    const fenceOffset = bOffset + 0.25;
    const leftFenceGeo = trackD(
      buildBarrierWall(track, -fenceOffset, 3.3, wallH - 0.05, 6.5, true, true)
    );
    const rightFenceGeo = trackD(
      buildBarrierWall(track, fenceOffset, 3.3, wallH - 0.05, 6.5, true, true)
    );
    group.add(new THREE.Mesh(leftFenceGeo, fenceMat), new THREE.Mesh(rightFenceGeo, fenceMat));

    const fenceStep = quality === 'high' ? 6 : 9;
    const postCountPerSide = Math.ceil(n / fenceStep);
    const postGeo = trackD(new THREE.BoxGeometry(0.11, 3.4, 0.11));
    const outriggerGeo = trackD(new THREE.BoxGeometry(0.09, 0.09, 0.88));
    const postMat = trackD(
      new THREE.MeshStandardMaterial({ color: 0x4b5563, roughness: 0.4, metalness: 0.8 })
    );
    const totalPosts = postCountPerSide * 2;
    const fencePosts = new THREE.InstancedMesh(postGeo, postMat, totalPosts);
    const outriggers = new THREE.InstancedMesh(outriggerGeo, postMat, totalPosts);

    let pIdx = 0;
    for (let i = 0; i < n; i += fenceStep) {
      const yaw = Math.atan2(track.tanX[i], track.tanZ[i]);
      const fnx = track.flatNormX[i];
      const fnz = track.flatNormZ[i];
      const bank = track.bank[i];
      for (const side of [-1, 1] as const) {
        if (pIdx >= totalPosts) break;
        const latSigned = computeWallLateral(
          track,
          i,
          side * (bOffset + 0.35),
          true
        );
        const px = track.posX[i] + fnx * latSigned;
        const py = track.posY[i] + Math.sin(bank) * side * Math.min(bOffset, Math.abs(latSigned));
        const pz = track.posZ[i] + fnz * latSigned;

        dummy.position.set(px, py + wallH + 1.65, pz);
        dummy.rotation.set(0, yaw, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        fencePosts.setMatrixAt(pIdx, dummy.matrix);

        dummy.position.set(px - fnx * side * 0.32, py + wallH + 3.45, pz - fnz * side * 0.32);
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
  /* 4. Pit Lane, Apron, Curved Concrete Wall, Boxes & 80 km/h Signs          */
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

  const apronGeo = trackD(buildPitServiceApron(track, halfW + 3.2, halfW + 17.5));
  const apronMat = trackD(
    new THREE.MeshStandardMaterial({
      map: darkConcreteTex,
      color: 0x676e78,
      roughness: 0.9,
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
    new THREE.MeshStandardMaterial({
      color: 0xeab308,
      roughness: 0.72,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    })
  );
  const pitWhiteLineMat = trackD(
    new THREE.MeshStandardMaterial({
      color: 0xf1f5f9,
      roughness: 0.68,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    })
  );
  const pitPlayerBoxMat = trackD(
    new THREE.MeshStandardMaterial({
      color: 0xe10600,
      roughness: 0.58,
      polygonOffset: true,
      polygonOffsetFactor: -3,
    })
  );
  const gantrySteel = trackD(
    new THREE.MeshStandardMaterial({ color: 0x222730, roughness: 0.36, metalness: 0.85 })
  );
  const gantryAccent = trackD(
    new THREE.MeshStandardMaterial({ color: 0xb91c1c, roughness: 0.42, metalness: 0.25 })
  );
  const bannerMat = trackD(
    new THREE.MeshStandardMaterial({ map: bannerTex, roughness: 0.46, metalness: 0.14 })
  );
  const pwConcreteMat = trackD(
    new THREE.MeshStandardMaterial({ map: concreteTex, color: 0xc2c8d0, roughness: 0.78 })
  );

  const fastLaneLineGeo = trackD(buildPitLaneOffsetLine(track, pitSide * -2.2, 0.2));
  group.add(new THREE.Mesh(fastLaneLineGeo, pitWhiteLineMat));
  const outerPitLineGeo = trackD(buildPitLaneOffsetLine(track, pitSide * 4.4, 0.18));
  group.add(new THREE.Mesh(outerPitLineGeo, pitLineMat));

  const pitWallCurvedGeo = trackD(buildCurvedPitWall(track, halfW + 3.2, 1.32, 0.76));
  const pitWallCurved = new THREE.Mesh(pitWallCurvedGeo, pwConcreteMat);
  pitWallCurved.castShadow = quality !== 'low';
  pitWallCurved.receiveShadow = quality !== 'low';
  group.add(pitWallCurved);

  // Curved sponsor fascia along the pit wall (replaces rigid 124m box that clipped Monza/Interlagos asphalt!)
  const pwBannerCurvedGeo = trackD(buildCurvedPitWall(track, halfW + 3.2, 0.88, 0.82));
  const pwBannerCurved = new THREE.Mesh(pwBannerCurvedGeo, bannerMat);
  pwBannerCurved.position.y = 0.36;
  group.add(pwBannerCurved);

  track.sampleAtS(def.pitBoxS, sfSample);
  const pitComplexYaw = Math.atan2(sfSample.tx, sfSample.tz);

  const boothCanopyGeo = trackD(new THREE.BoxGeometry(1.75, 0.14, 7.6));
  const boothDeskGeo = trackD(new THREE.BoxGeometry(0.95, 1.05, 6.8));
  const boothScreenGeo = trackD(new THREE.BoxGeometry(0.1, 0.52, 1.35));
  const boothScreenMat = trackD(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
  const boothPostGeo = trackD(new THREE.BoxGeometry(0.12, 2.5, 0.12));

  // Anchor each pit wall command booth individually to the curved spline so it never cuts across the track
  const boothSample = { ...sfSample };
  const trackLenSafe = Math.max(100, track.totalLength);
  for (let b = 0; b < 5; b++) {
    const bz = -44 + b * 22;
    const bS = (((def.pitBoxS + bz / trackLenSafe) % 1) + 1) % 1;
    track.sampleAtS(bS, boothSample);
    const boothYaw = Math.atan2(boothSample.tx, boothSample.tz);
    const boothGrp = new THREE.Group();
    boothGrp.position.set(
      boothSample.x + boothSample.nx * pitSide * (halfW + 3.2),
      boothSample.y,
      boothSample.z + boothSample.nz * pitSide * (halfW + 3.2)
    );
    boothGrp.rotation.y = boothYaw;

    const canopy = new THREE.Mesh(boothCanopyGeo, gantrySteel);
    canopy.position.set(pitSide * 0.4, 2.85, 0);
    const desk = new THREE.Mesh(boothDeskGeo, gantrySteel);
    desk.position.set(pitSide * 0.4, 1.45, 0);
    boothGrp.add(canopy, desk);

    for (const sz of [-2.2, 0, 2.2]) {
      const scr = new THREE.Mesh(boothScreenGeo, boothScreenMat);
      scr.position.set(pitSide * 0.2, 2.02, sz);
      boothGrp.add(scr);
    }
    for (const pz of [-3.4, 3.4]) {
      const bp = new THREE.Mesh(boothPostGeo, gantrySteel);
      bp.position.set(pitSide * 0.4, 1.65, pz);
      boothGrp.add(bp);
    }
    group.add(boothGrp);
  }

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

  // 80 km/h pit speed signs mounted atop the concrete pit wall (never on road/gravel)
  const speedTex = trackD(createPitSpeedSignTexture(maxAnisotropy));
  const speedMat = trackD(new THREE.MeshStandardMaterial({ map: speedTex, roughness: 0.42 }));
  const speedGeo = trackD(new THREE.BoxGeometry(1.35, 1.35, 0.14));
  const signPostGeo = trackD(new THREE.CylinderGeometry(0.065, 0.075, 2.5, 8));
  const speedLineGeo = trackD(new THREE.PlaneGeometry(8.8, 0.42));
  const beaconGeo = trackD(new THREE.BoxGeometry(0.45, 0.85, 0.45));
  const entryBeaconMat = trackD(new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
  const exitBeaconMat = trackD(new THREE.MeshBasicMaterial({ color: 0x22c55e }));

  const totalPitLenS = forwardWrapDist(def.pitLaneStartS, def.pitLaneEndS);
  for (const isEntry of [true, false]) {
    const lineS = track.wrapS(def.pitLaneStartS + totalPitLenS * (isEntry ? 0.14 : 0.86));
    track.sampleAtS(lineS, sfSample);
    const pitIdx = track.sampleIndex(lineS);
    const yaw = Math.atan2(sfSample.tx, sfSample.tz);
    const pOff = track.pitOffset[pitIdx];

    const sLine = new THREE.Mesh(speedLineGeo, pitWhiteLineMat);
    sLine.rotation.x = -Math.PI / 2;
    sLine.rotation.z = -yaw;
    sLine.position.set(
      sfSample.x + track.flatNormX[pitIdx] * pOff,
      sfSample.y + 0.072,
      sfSample.z + track.flatNormZ[pitIdx] * pOff
    );
    group.add(sLine);

    const sg = new THREE.Group();
    sg.position.set(
      sfSample.x + track.flatNormX[pitIdx] * pitSide * (halfW + 3.2),
      sfSample.y + 1.25,
      sfSample.z + track.flatNormZ[pitIdx] * pitSide * (halfW + 3.2)
    );
    sg.rotation.y = yaw;
    const post = new THREE.Mesh(signPostGeo, gantrySteel);
    post.position.y = 1.25;
    const face = new THREE.Mesh(speedGeo, speedMat);
    face.position.y = 2.4;
    const beacon = new THREE.Mesh(beaconGeo, isEntry ? entryBeaconMat : exitBeaconMat);
    beacon.position.y = 3.5;
    sg.add(post, face, beacon);
    group.add(sg);
  }

  /* ------------------------------------------------------------------------ */
  /* 5. Start/Finish Checkered Line & FIA Grid Brackets                       */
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
  sfMesh.position.set(sfSample.x, track.getSurfaceHeightAt(0, 0) + 0.015, sfSample.z);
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
  for (let i = 0; i < 22; i++) {
    const slot = track.getGridSlotPose(i, sfSample);

    const slotGrp = new THREE.Group();
    slotGrp.position.set(slot.x, slot.y + 0.012, slot.z);
    slotGrp.rotation.y = slot.yaw;
    slotGrp.rotation.z = slot.bank;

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
  /* 6. Start/Finish Steel Truss Gantry (Pillars Strictly Outside Barriers)   */
  /* ------------------------------------------------------------------------ */
  const gantryS = 0.002;
  const gIdx = track.sampleIndex(gantryS);
  track.sampleAtS(gantryS, sfSample);
  const gLeftDist = outsideBarrierLateral(track, gIdx, -1, bOffset, 1.85);
  const gRightDist = outsideBarrierLateral(track, gIdx, 1, bOffset, 1.85);
  const gCenterShift = (gRightDist - gLeftDist) * 0.5;
  const gSpan = gLeftDist + gRightDist;

  const gantry = new THREE.Group();
  gantry.position.set(
    sfSample.x + track.flatNormX[gIdx] * gCenterShift,
    sfSample.y,
    sfSample.z + track.flatNormZ[gIdx] * gCenterShift
  );
  gantry.rotation.y = Math.atan2(sfSample.tx, sfSample.tz);

  const pillarGeo = trackD(new THREE.BoxGeometry(1.12, 9.8, 1.32));
  const footingGeo = trackD(new THREE.BoxGeometry(2.1, 0.75, 2.2));
  const leftP = new THREE.Mesh(pillarGeo, gantrySteel);
  leftP.position.set(-gSpan * 0.5, 4.9, 0);
  leftP.castShadow = quality !== 'low';
  const rightP = new THREE.Mesh(pillarGeo, gantrySteel);
  rightP.position.set(gSpan * 0.5, 4.9, 0);
  rightP.castShadow = quality !== 'low';
  const footL = new THREE.Mesh(footingGeo, pwConcreteMat);
  footL.position.set(-gSpan * 0.5, 0.35, 0);
  const footR = new THREE.Mesh(footingGeo, pwConcreteMat);
  footR.position.set(gSpan * 0.5, 0.35, 0);

  const lowerBeamGeo = trackD(new THREE.BoxGeometry(gSpan + 2.4, 0.36, 1.85));
  const upperBeamGeo = trackD(new THREE.BoxGeometry(gSpan + 2.4, 0.42, 1.85));
  const lowerBeam = new THREE.Mesh(lowerBeamGeo, gantrySteel);
  lowerBeam.position.set(0, 7.65, 0);
  const upperBeam = new THREE.Mesh(upperBeamGeo, gantrySteel);
  upperBeam.position.set(0, 9.55, 0);

  const strutGeo = trackD(new THREE.BoxGeometry(0.14, 2.15, 0.14));
  const braceSegs = 12;
  for (let i = 0; i < braceSegs; i++) {
    const bx = -gSpan * 0.46 + (i / (braceSegs - 1)) * (gSpan * 0.92);
    for (const zSide of [-0.82, 0.82]) {
      const sA = new THREE.Mesh(strutGeo, gantrySteel);
      sA.position.set(bx, 8.6, zSide);
      sA.rotation.z = 0.55;
      const sB = new THREE.Mesh(strutGeo, gantrySteel);
      sB.position.set(bx, 8.6, zSide);
      sB.rotation.z = -0.55;
      gantry.add(sA, sB);
    }
  }

  const timingTex = trackD(createTimingBoardTexture(maxAnisotropy, 'REDLINE GP'));
  const timingMat = trackD(
    new THREE.MeshStandardMaterial({
      map: timingTex,
      emissiveMap: timingTex,
      emissive: 0xffffff,
      emissiveIntensity: 0.42,
      roughness: 0.32,
    })
  );
  const fasciaGeo = trackD(new THREE.BoxGeometry(gSpan + 1.4, 1.38, 0.24));
  const fasciaBack = new THREE.Mesh(fasciaGeo, timingMat);
  fasciaBack.position.set(0, 8.6, -1.04);
  const fasciaFront = new THREE.Mesh(fasciaGeo, timingMat);
  fasciaFront.position.set(0, 8.6, 1.04);
  const fasciaTrimGeo = trackD(new THREE.BoxGeometry(gSpan + 2.0, 0.2, 2.18));
  const fasciaTrim = new THREE.Mesh(fasciaTrimGeo, gantryAccent);
  fasciaTrim.position.set(0, 9.72, 0);

  const dirBoxGeo = trackD(new THREE.BoxGeometry(2.5, 2.75, 2.5));
  const dirGlassGeo = trackD(new THREE.BoxGeometry(2.6, 1.08, 2.6));
  const dirGlassMat = trackD(
    new THREE.MeshStandardMaterial({ color: 0x102030, roughness: 0.08, metalness: 0.94 })
  );
  const dirBox = new THREE.Mesh(dirBoxGeo, gantrySteel);
  dirBox.position.set(gSpan * 0.5 + 0.7, 6.2, 0);
  const dirGlass = new THREE.Mesh(dirGlassGeo, dirGlassMat);
  dirGlass.position.set(gSpan * 0.5 + 0.7, 6.55, 0);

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

  // Center the 5 FIA start light pods directly over the racing asphalt centerline
  const startLights: THREE.MeshBasicMaterial[] = [];
  const podGroup = new THREE.Group();
  podGroup.position.set(-gCenterShift, 6.62, -0.22);
  const podBackingGeo = trackD(new THREE.BoxGeometry(8.4, 2.38, 0.24));
  podGroup.add(new THREE.Mesh(podBackingGeo, gantrySteel));

  const podGeo = trackD(new THREE.BoxGeometry(0.98, 2.18, 0.74));
  const hoodGeo = trackD(new THREE.CylinderGeometry(0.33, 0.33, 0.3, 14, 1, true));
  const bezelGeo = trackD(new THREE.TorusGeometry(0.28, 0.035, 8, 16));
  const bulbGeo = trackD(new THREE.CircleGeometry(0.26, 16));
  for (let i = 0; i < 5; i++) {
    const px = (i - 2) * 1.48;
    const pod = new THREE.Mesh(podGeo, gantrySteel);
    pod.position.set(px, 0, -0.3);
    podGroup.add(pod);

    const lMat = trackD(new THREE.MeshBasicMaterial({ color: 0x240b0b }));
    for (const py of [0.48, -0.46]) {
      const bulb = new THREE.Mesh(bulbGeo, lMat);
      bulb.position.set(px, py, -0.68);
      bulb.rotation.y = Math.PI;
      const bezel = new THREE.Mesh(bezelGeo, railMat);
      bezel.position.set(px, py, -0.68);
      const hood = new THREE.Mesh(hoodGeo, gantrySteel);
      hood.rotation.x = Math.PI / 2;
      hood.position.set(px, py, -0.78);
      podGroup.add(bulb, bezel, hood);
    }
    startLights.push(lMat);
  }
  gantry.add(podGroup);
  group.add(gantry);

  /* ------------------------------------------------------------------------ */
  /* 7. DRS Zone Overhead Gantries & Sponsor Arch (Legs Outside Barriers!)    */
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
  const drsPostGeo = trackD(new THREE.BoxGeometry(0.55, 6.8, 0.55));
  const drsFootGeo = trackD(new THREE.BoxGeometry(1.3, 0.55, 1.3));

  for (const dz of def.drsZones) {
    const dIdx = track.sampleIndex(dz.startS);
    track.sampleAtS(dz.startS, sfSample);
    const lDist = outsideBarrierLateral(track, dIdx, -1, bOffset, 1.95);
    const rDist = outsideBarrierLateral(track, dIdx, 1, bOffset, 1.95);
    const span = lDist + rDist;
    const midShift = (rDist - lDist) * 0.5;

    const dg = new THREE.Group();
    dg.position.set(
      sfSample.x + track.flatNormX[dIdx] * midShift,
      sfSample.y,
      sfSample.z + track.flatNormZ[dIdx] * midShift
    );
    dg.rotation.y = Math.atan2(sfSample.tx, sfSample.tz);

    const lp = new THREE.Mesh(drsPostGeo, gantrySteel);
    lp.position.set(-span * 0.5, 3.4, 0);
    const rp = new THREE.Mesh(drsPostGeo, gantrySteel);
    rp.position.set(span * 0.5, 3.4, 0);
    const lf = new THREE.Mesh(drsFootGeo, pwConcreteMat);
    lf.position.set(-span * 0.5, 0.28, 0);
    const rf = new THREE.Mesh(drsFootGeo, pwConcreteMat);
    rf.position.set(span * 0.5, 0.28, 0);

    const trussGeo = trackD(new THREE.BoxGeometry(span + 0.8, 0.42, 0.55));
    const truss = new THREE.Mesh(trussGeo, gantrySteel);
    truss.position.set(0, 6.55, 0);

    const signGeo = trackD(new THREE.BoxGeometry(Math.min(span - 2, def.width + 6), 1.15, 0.36));
    const bar = new THREE.Mesh(signGeo, drsSignMat);
    bar.position.set(-midShift, 6.1, 0);

    dg.add(lp, rp, lf, rf, truss, bar);
    group.add(dg);
  }

  if (def.id !== 'proving_ground') {
    const aIdx = track.sampleIndex(0.52);
    track.sampleAtS(0.52, sfSample);
    const lDist = outsideBarrierLateral(track, aIdx, -1, bOffset, 2.1);
    const rDist = outsideBarrierLateral(track, aIdx, 1, bOffset, 2.1);
    const archSpan = lDist + rDist;
    const midShift = (rDist - lDist) * 0.5;

    const arch = new THREE.Group();
    arch.position.set(
      sfSample.x + track.flatNormX[aIdx] * midShift,
      sfSample.y,
      sfSample.z + track.flatNormZ[aIdx] * midShift
    );
    arch.rotation.y = Math.atan2(sfSample.tx, sfSample.tz);

    const apGeo = trackD(new THREE.BoxGeometry(1.22, 9.6, 1.85));
    const apL = new THREE.Mesh(apGeo, gantrySteel);
    apL.position.set(-archSpan * 0.5, 4.8, 0);
    const apR = new THREE.Mesh(apGeo, gantrySteel);
    apR.position.set(archSpan * 0.5, 4.8, 0);
    const aBeamGeo = trackD(new THREE.BoxGeometry(archSpan + 2.4, 2.05, 2.1));
    const aBeam = new THREE.Mesh(aBeamGeo, bannerMat);
    aBeam.position.set(0, 8.85, 0);
    const aCapGeo = trackD(new THREE.BoxGeometry(archSpan + 2.6, 0.28, 2.25));
    const aCap = new THREE.Mesh(aCapGeo, gantryAccent);
    aCap.position.set(0, 9.96, 0);
    arch.add(apL, apR, aBeam, aCap);
    group.add(arch);
  }

  /* ------------------------------------------------------------------------ */
  /* 7b. Illuminated Launch/Landing Gates (track strips removed)              */
  /* ------------------------------------------------------------------------ */

  if (def.launchGates && def.launchGates.length > 0) {
    const createGateLabelTexture = (label: string, accentHex: string): THREE.CanvasTexture => {
      const c = document.createElement('canvas');
      c.width = 512;
      c.height = 96;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#090d16';
      ctx.fillRect(0, 0, 512, 96);
      ctx.fillStyle = accentHex;
      ctx.fillRect(0, 0, 512, 10);
      ctx.fillRect(0, 86, 512, 10);
      ctx.font = '800 44px "Barlow Condensed", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(label, 256, 50);
      return finalizeTexture(c, maxAnisotropy, true);
    };

    const gPostGeo = trackD(new THREE.BoxGeometry(0.95, 11.2, 1.35));
    const gFootGeo = trackD(new THREE.BoxGeometry(2.1, 0.75, 2.1));

    for (const gate of def.launchGates) {
      const gIdx = track.sampleIndex(gate.s);
      track.sampleAtS(gate.s, sfSample);
      const lDist = outsideBarrierLateral(track, gIdx, -1, bOffset, 2.2);
      const rDist = outsideBarrierLateral(track, gIdx, 1, bOffset, 2.2);
      const gSpan = lDist + rDist;
      const midShift = (rDist - lDist) * 0.5;

      const gateGroup = new THREE.Group();
      gateGroup.position.set(
        sfSample.x + track.flatNormX[gIdx] * midShift,
        sfSample.y,
        sfSample.z + track.flatNormZ[gIdx] * midShift
      );
      gateGroup.rotation.y = Math.atan2(sfSample.tx, sfSample.tz);

      const signTex = trackD(createGateLabelTexture(gate.label, gate.color));
      const signMat = trackD(
        new THREE.MeshStandardMaterial({
          map: signTex,
          emissiveMap: signTex,
          emissive: gate.color,
          emissiveIntensity: 0.45,
          roughness: 0.34,
        })
      );

      const lp = new THREE.Mesh(gPostGeo, gantrySteel);
      lp.position.set(-gSpan * 0.5, 5.6, 0);
      const rp = new THREE.Mesh(gPostGeo, gantrySteel);
      rp.position.set(gSpan * 0.5, 5.6, 0);
      const lf = new THREE.Mesh(gFootGeo, pwConcreteMat);
      lf.position.set(-gSpan * 0.5, 0.38, 0);
      const rf = new THREE.Mesh(gFootGeo, pwConcreteMat);
      rf.position.set(gSpan * 0.5, 0.38, 0);

      const beamGeo = trackD(new THREE.BoxGeometry(gSpan + 1.8, 2.15, 1.25));
      const beam = new THREE.Mesh(beamGeo, signMat);
      beam.position.set(0, 10.2, 0);

      gateGroup.add(lp, rp, lf, rf, beam);
      group.add(gateGroup);
    }
  }

  /* ------------------------------------------------------------------------ */
  /* 8. Brake Boards, Chevrons & Digital Flag Masts (Strictly Outside Barrier)*/
  /* ------------------------------------------------------------------------ */
  const b150 = trackD(createBrakeBoardTexture('150', maxAnisotropy));
  const b100 = trackD(createBrakeBoardTexture('100', maxAnisotropy));
  const b50 = trackD(createBrakeBoardTexture('50', maxAnisotropy));
  const chevLeftTex = trackD(createChevronTexture('left', maxAnisotropy));
  const chevRightTex = trackD(createChevronTexture('right', maxAnisotropy));
  const flagTex = trackD(createDigitalFlagTexture(maxAnisotropy));

  const bMat150 = trackD(new THREE.MeshStandardMaterial({ map: b150, roughness: 0.5 }));
  const bMat100 = trackD(new THREE.MeshStandardMaterial({ map: b100, roughness: 0.5 }));
  const bMat50 = trackD(new THREE.MeshStandardMaterial({ map: b50, roughness: 0.5 }));
  const boardGeo = trackD(new THREE.BoxGeometry(2.1, 1.85, 0.16));
  const legGeo = trackD(new THREE.BoxGeometry(0.1, 2.4, 0.1));

  const chevGeo = trackD(new THREE.BoxGeometry(3.2, 1.5, 0.18));
  const chevLeftMat = trackD(new THREE.MeshStandardMaterial({ map: chevLeftTex, roughness: 0.52 }));
  const chevRightMat = trackD(
    new THREE.MeshStandardMaterial({ map: chevRightTex, roughness: 0.52 })
  );
  const flagMat = trackD(
    new THREE.MeshStandardMaterial({
      map: flagTex,
      emissiveMap: flagTex,
      emissive: 0x14b866,
      emissiveIntensity: 0.45,
      roughness: 0.3,
    })
  );
  const flagGeo = trackD(new THREE.BoxGeometry(1.15, 1.15, 0.18));
  const flagMastGeo = trackD(new THREE.BoxGeometry(0.12, 3.6, 0.12));

  const tireMat = trackD(
    new THREE.MeshStandardMaterial({ map: tireWallTex, roughness: 0.88, metalness: 0.04 })
  );
  const tireStackGeo = trackD(new THREE.BoxGeometry(1.65, wallH * 0.9, 6.2));

  const flagPositions: Array<{ x: number; y: number; z: number; yaw: number }> = [];
  const tirePositions: Array<{ x: number; y: number; z: number; yaw: number }> = [];

  for (let i = 10; i < n; i += 8) {
    if (Math.abs(track.bank[i]) > 0.25) continue;
    const cHere = Math.abs(track.curvature[i]);
    const cPrev = Math.abs(track.curvature[(i - 8 + n) % n]);
    if (cHere > 0.01 && cPrev < 0.0055) {
      const side: -1 | 1 = track.curvature[i] > 0 ? 1 : -1;
      const offsets: Array<[number, THREE.MeshStandardMaterial]> = [
        [18, bMat150],
        [12, bMat100],
        [6, bMat50],
      ];
      for (const [stepBack, mat] of offsets) {
        const idx = (i - stepBack + n) % n;
        if (Math.abs(track.bank[idx]) > 0.25) continue;
        // Strictly outside the barrier wall so zero legs ever stand on asphalt or gravel!
        const signDist = outsideBarrierLateral(track, idx, side, bOffset, 1.9);
        const bg = new THREE.Group();
        bg.position.set(
          track.posX[idx] + track.flatNormX[idx] * side * signDist,
          track.posY[idx],
          track.posZ[idx] + track.flatNormZ[idx] * side * signDist
        );
        bg.rotation.y = Math.atan2(track.tanX[idx], track.tanZ[idx]);
        const bm = new THREE.Mesh(boardGeo, mat);
        bm.position.y = wallH + 1.45;
        const legL = new THREE.Mesh(legGeo, gantrySteel);
        legL.position.set(-0.72, (wallH + 0.8) * 0.5, 0);
        const legR = new THREE.Mesh(legGeo, gantrySteel);
        legR.position.set(0.72, (wallH + 0.8) * 0.5, 0);
        bg.add(bm, legL, legR);
        group.add(bg);
      }

      const cMat = track.curvature[i] > 0 ? chevLeftMat : chevRightMat;
      for (let k = 0; k < 3; k++) {
        const idx = (i + k * 5) % n;
        if (Math.abs(track.bank[idx]) > 0.25) continue;
        // Mounted directly behind barrier wall (outside gravel!)
        const chevDist = outsideBarrierLateral(track, idx, side, bOffset, 1.65);
        const cg = new THREE.Group();
        cg.position.set(
          track.posX[idx] + track.flatNormX[idx] * side * chevDist,
          track.posY[idx],
          track.posZ[idx] + track.flatNormZ[idx] * side * chevDist
        );
        cg.rotation.y = Math.atan2(track.tanX[idx], track.tanZ[idx]);
        const cm = new THREE.Mesh(chevGeo, cMat);
        cm.position.y = wallH + 1.15;
        const cLegL = new THREE.Mesh(legGeo, gantrySteel);
        cLegL.position.set(-1.1, (wallH + 0.7) * 0.5, 0);
        const cLegR = new THREE.Mesh(legGeo, gantrySteel);
        cLegR.position.set(1.1, (wallH + 0.7) * 0.5, 0);
        cg.add(cm, cLegL, cLegR);
        group.add(cg);

        if (hasGravel) {
          // Tire stacks sit flush behind the clamped barrier face, never extending onto the road on sharp turns
          const wallLat = computeWallLateral(track, idx, side * bOffset, true);
          const tireLat = Math.sign(wallLat) * Math.max(halfW + kerbW + 0.85, Math.abs(wallLat) - 0.85);
          if (Math.abs(tireLat) > halfW + kerbW + 0.65) {
            tirePositions.push({
              x: track.posX[idx] + track.flatNormX[idx] * tireLat,
              y: track.posY[idx] + wallH * 0.45,
              z: track.posZ[idx] + track.flatNormZ[idx] * tireLat,
              yaw: Math.atan2(track.tanX[idx], track.tanZ[idx]),
            });
          }
        }
      }

      const fIdx = (i - 3 + n) % n;
      const flagDist = outsideBarrierLateral(track, fIdx, side, bOffset, 1.85);
      flagPositions.push({
        x: track.posX[fIdx] + track.flatNormX[fIdx] * side * flagDist,
        y: track.posY[fIdx],
        z: track.posZ[fIdx] + track.flatNormZ[fIdx] * side * flagDist,
        yaw: Math.atan2(track.tanX[fIdx], track.tanZ[fIdx]),
      });
    }
  }

  if (flagPositions.length > 0) {
    const flagMasts = new THREE.InstancedMesh(flagMastGeo, gantrySteel, flagPositions.length);
    const flagPanels = new THREE.InstancedMesh(flagGeo, flagMat, flagPositions.length);
    flagPositions.forEach((fp, idx) => {
      dummy.position.set(fp.x, fp.y + 1.8, fp.z);
      dummy.rotation.set(0, fp.yaw, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      flagMasts.setMatrixAt(idx, dummy.matrix);

      dummy.position.set(fp.x, fp.y + 3.55, fp.z);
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

  const applyWeather = (atmo: WeatherAtmosphere) => {
    const tPhys = trackMat as THREE.MeshPhysicalMaterial;
    const gPhys = grooveMat as THREE.MeshPhysicalMaterial;
    if (atmo.preset === 'rain') {
      rainShaderUniforms.uRainWetness.value = 1.0;
      trackMat.roughness = 0.28;
      trackMat.metalness = 0.10 + atmo.asphaltMetalnessAdd * 0.3;
      if (usePhysicalTrack) {
        tPhys.clearcoat = 0.62;
        tPhys.clearcoatRoughness = 0.22;
        gPhys.clearcoat = 0.48;
        gPhys.clearcoatRoughness = 0.26;
      }
      trackMat.envMapIntensity = usePhysicalTrack ? 1.15 : 1.05;
      grooveMat.opacity = 0.62;
      grooveMat.roughness = 0.34;
      grooveMat.metalness = 0.10;
      grooveMat.envMapIntensity = usePhysicalTrack ? 1.05 : 0.98;
      kerbMat.roughness = 0.36;
      kerbMat.metalness = 0.12;
      kerbMat.envMapIntensity = 1.18;
    } else if (atmo.preset === 'golden') {
      rainShaderUniforms.uRainWetness.value = 0.0;
      trackMat.roughness = 0.52;
      trackMat.metalness = 0.10;
      if (usePhysicalTrack) {
        tPhys.clearcoat = 0.22;
        tPhys.clearcoatRoughness = 0.36;
        gPhys.clearcoat = 0.34;
        gPhys.clearcoatRoughness = 0.30;
      }
      trackMat.envMapIntensity = 1.24;
      grooveMat.opacity = 0.76;
      grooveMat.roughness = 0.38;
      grooveMat.metalness = 0.12;
      grooveMat.envMapIntensity = 1.32;
      kerbMat.roughness = 0.54;
      kerbMat.metalness = 0.08;
      kerbMat.envMapIntensity = 1.1;
    } else if (atmo.preset === 'overcast') {
      rainShaderUniforms.uRainWetness.value = 0.12;
      trackMat.roughness = 0.66;
      trackMat.metalness = 0.06;
      if (usePhysicalTrack) {
        tPhys.clearcoat = 0.06;
        tPhys.clearcoatRoughness = 0.58;
        gPhys.clearcoat = 0.14;
        gPhys.clearcoatRoughness = 0.48;
      }
      trackMat.envMapIntensity = 0.72;
      grooveMat.opacity = 0.72;
      grooveMat.roughness = 0.52;
      grooveMat.metalness = 0.06;
      grooveMat.envMapIntensity = 0.78;
      kerbMat.roughness = 0.68;
      kerbMat.metalness = 0.05;
      kerbMat.envMapIntensity = 0.75;
    } else {
      rainShaderUniforms.uRainWetness.value = 0.0;
      trackMat.roughness = 0.62;
      trackMat.metalness = 0.08;
      if (usePhysicalTrack) {
        tPhys.clearcoat = 0.08;
        tPhys.clearcoatRoughness = 0.52;
        gPhys.clearcoat = 0.22;
        gPhys.clearcoatRoughness = 0.38;
      }
      trackMat.envMapIntensity = 0.80;
      grooveMat.opacity = 0.76;
      grooveMat.roughness = 0.44;
      grooveMat.metalness = 0.08;
      grooveMat.envMapIntensity = 0.92;
      kerbMat.roughness = 0.64;
      kerbMat.metalness = 0.06;
      kerbMat.envMapIntensity = 0.82;
    }
  };

  const updateRain = (dt: number) => {
    if (rainShaderUniforms.uRainWetness.value > 0.01) {
      rainShaderUniforms.uRainTime.value += dt;
    }
  };

  return {
    group,
    startLights,
    barrierOffset: bOffset,
    wallHeight: wallH,
    runoffWidth: runoffW,
    applyWeather,
    updateRain,
    bannerMat,
    pwConcreteMat,
    gantrySteel,
    gantryAccent,
    railMat,
    concreteTex,
    drivableMeshes: [
      trackMesh,
      leftKerbMesh,
      rightKerbMesh,
      leftVergeMesh,
      rightVergeMesh,
      leftRunoff,
      rightRunoff,
      pitMesh,
      apronMesh,
    ],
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
    const bank = applyBank ? track.bank[idx] : 0;
    const nx = applyBank ? track.normX[idx] : track.flatNormX[idx];
    const nz = applyBank ? track.normZ[idx] : track.flatNormZ[idx];
    const hideInPit = hideInPitLane && track.isPitActive[idx] === 1 ? -0.55 : 0;

    let clL = latLeft;
    let clR = latRight;
    const minClear = track.def.width * 0.5 + track.getKerbWidth() + 0.35;
    if (deflectForPitSide) {
      const mid = (latLeft + latRight) * 0.5;
      const hw = (latRight - latLeft) * 0.5;
      const nextMid = computeWallLateral(track, idx, mid, true);
      clL = nextMid - hw;
      clR = nextMid + hw;
    } else if (Math.abs(latLeft) > minClear || Math.abs(latRight) > minClear) {
      // Clamp outer runoff edge on sharp inside bends so ribbons never fold across the road
      const safeL = Math.abs(clL) > minClear ? computeWallLateral(track, idx, clL, false) : clL;
      const safeR = Math.abs(clR) > minClear ? computeWallLateral(track, idx, clR, false) : clR;
      clL = safeL;
      clR = safeR;
      if (clL > clR) {
        if (Math.abs(latLeft) > Math.abs(latRight)) clL = clR;
        else clR = clL;
      }
    }

    const yl = py + yOffset + hideInPit + Math.sin(bank) * clL;
    const yr = py + yOffset + hideInPit + Math.sin(bank) * clR;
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

    const vi = i * 6;
    positions[vi] = px + nx * latL;
    positions[vi + 1] = py + yOffset + Math.sin(bank) * latL;
    positions[vi + 2] = pz + nz * latL;
    positions[vi + 3] = px + nx * latR;
    positions[vi + 4] = py + yOffset + Math.sin(bank) * latR;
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

/** 3D chamfered kerb matching TrackData.getSurfaceOffsetAtIndex height exactly */
function buildKerbGeometry(
  track: TrackData,
  side: 'left' | 'right',
  kerbW: number,
  kerbH: number
): THREE.BufferGeometry {
  const n = track.sampleCount;
  const halfW = track.def.width * 0.5;
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const flags = side === 'left' ? track.kerbLeft : track.kerbRight;
  let vIdx = 0;
  const sign = side === 'left' ? -1 : 1;

  const pushVert = (k: number, lat: number, yAdd: number, u: number, v: number) => {
    const bank = track.bank[k];
    positions.push(
      track.posX[k] + track.normX[k] * lat,
      track.posY[k] + yAdd + Math.sin(bank) * lat,
      track.posZ[k] + track.normZ[k] * lat
    );
    uvs.push(u, v);
  };

  for (let i = 0; i < n; i++) {
    if (!flags[i]) continue;
    const iNext = (i + 1) % n;
    const lat0 = sign * halfW;
    const latMid = sign * (halfW + kerbW * 0.72);
    const latOut = sign * (halfW + kerbW);

    const v0 = (i * track.stepMeters) / 6;
    const v1 = ((i + 1) * track.stepMeters) / 6;

    // Inner ramp up to peak
    pushVert(i, lat0, TRACK_SURFACE_Y.asphalt + 0.005, 0, v0);
    pushVert(i, latMid, TRACK_SURFACE_Y.asphalt + kerbH, 0.72, v0);
    pushVert(iNext, lat0, TRACK_SURFACE_Y.asphalt + 0.005, 0, v1);
    pushVert(iNext, latMid, TRACK_SURFACE_Y.asphalt + kerbH, 0.72, v1);
    if (side === 'left') {
      indices.push(vIdx, vIdx + 2, vIdx + 1, vIdx + 1, vIdx + 2, vIdx + 3);
    } else {
      indices.push(vIdx, vIdx + 1, vIdx + 2, vIdx + 1, vIdx + 3, vIdx + 2);
    }
    vIdx += 4;

    // Outer chamfer down to verge
    pushVert(i, latMid, TRACK_SURFACE_Y.asphalt + kerbH, 0.72, v0);
    pushVert(i, latOut, TRACK_SURFACE_Y.verge, 1, v0);
    pushVert(iNext, latMid, TRACK_SURFACE_Y.asphalt + kerbH, 0.72, v1);
    pushVert(iNext, latOut, TRACK_SURFACE_Y.verge, 1, v1);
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

/**
 * Computes barrier lateral offset with smooth pit-lane flaring and inside-only
 * curvature clamping (never pulling the outer wall onto the road!).
 */
function computeWallLateral(
  track: TrackData,
  idx: number,
  lateralOffset: number,
  deflectForPitSide: boolean
): number {
  const side: -1 | 1 = lateralOffset < 0 ? -1 : 1;
  const minClear = track.def.width * 0.5 + track.getKerbWidth() + 0.65;
  const baseAbs = track.getBarrierOffset();
  const smoothWallAbs = Math.abs(track.getSmoothedBarrierLat(idx, side));
  const extraFromBase = Math.abs(lateralOffset) - baseAbs;

  if (deflectForPitSide) {
    // Track wall / catch fence / embankment / tire stack: follow smoothed barrier directly
    return side * Math.max(minClear, smoothWallAbs + extraFromBase);
  }

  // Non-barrier ribbons (verge / gravel / runoff): stay safely inside the smoothed wall
  return side * Math.min(Math.abs(lateralOffset), Math.max(minClear - 0.1, smoothWallAbs - 0.1));
}

function buildBarrierWall(
  track: TrackData,
  lateralOffset: number,
  height: number,
  yBase = -0.15,
  uvMeters = 14,
  deflectForPitSide = false,
  applyBank = false
): THREE.BufferGeometry {
  const n = track.sampleCount;
  const positions = new Float32Array((n + 1) * 2 * 3);
  const uvs = new Float32Array((n + 1) * 2 * 2);
  const indices: number[] = [];

  for (let i = 0; i <= n; i++) {
    const idx = i % n;
    const lat = computeWallLateral(track, idx, lateralOffset, deflectForPitSide);

    const bank = applyBank ? track.bank[idx] : 0;
    const bankLift = applyBank ? Math.sin(bank) * lat : 0;
    const nx = applyBank ? track.normX[idx] : track.flatNormX[idx];
    const nz = applyBank ? track.normZ[idx] : track.flatNormZ[idx];
    const x = track.posX[idx] + nx * lat;
    const y = track.posY[idx] + bankLift;
    const z = track.posZ[idx] + nz * lat;

    const vi = i * 6;
    positions[vi] = x;
    positions[vi + 1] = y + yBase;
    positions[vi + 2] = z;
    positions[vi + 3] = x;
    positions[vi + 4] = y + yBase + height;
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
        track.posY[k] + TRACK_SURFACE_Y.pitLane,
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
