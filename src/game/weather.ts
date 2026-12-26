import * as THREE from 'three';
import { TrackDefinition, WeatherPreset } from './types';

export interface WeatherAtmosphere {
  preset: WeatherPreset;
  label: string;
  shortLabel: string;
  description: string;
  swatchTop: string;
  swatchHorizon: string;
  accentHex: string;
  skyTop: string;
  skyMid: string;
  skyHorizon: string;
  fogColor: string;
  fogDensity: number;
  sunColor: string;
  sunIntensity: number;
  sunElevation: number;
  sunAzimuth: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  exposure: number;
  asphaltRoughnessMul: number;
  asphaltMetalnessAdd: number;
  gripMultiplier: number;
  cloudCoverage: number; // 0..1 shift
  goldenGlow: number; // 0..1 volumetric Mie sun warmth
  ambientParticles: 'wind' | 'pollen' | 'mist' | 'rain';
  ambientCount: number;
  ambientColor: string;
  ambientOpacity: number;
}

export const WEATHER_OPTIONS: Array<{
  id: WeatherPreset;
  label: string;
  shortLabel: string;
  subtitle: string;
  gripLabel: string;
  swatchTop: string;
  swatchHorizon: string;
  accentHex: string;
}> = [
  {
    id: 'golden',
    label: 'Golden Hour',
    shortLabel: 'Golden',
    subtitle: 'Low amber sun, warm Mie haze, sunlit dust motes & skid sparks',
    gripLabel: 'Optimal 100%',
    swatchTop: '#1f325c',
    swatchHorizon: '#f5a957',
    accentHex: '#f59e0b',
  },
  {
    id: 'clear',
    label: 'Circuit Clear',
    shortLabel: 'Clear',
    subtitle: 'Native track daylight with crisp sky and natural shadow contrast',
    gripLabel: 'Optimal 100%',
    swatchTop: '#24589c',
    swatchHorizon: '#cfe2f4',
    accentHex: '#38bdf8',
  },
  {
    id: 'overcast',
    label: 'Overcast',
    shortLabel: 'Overcast',
    subtitle: 'Cool diffused European cloud deck with drifting atmospheric mist',
    gripLabel: 'Cool 98%',
    swatchTop: '#4a5568',
    swatchHorizon: '#b6c2cf',
    accentHex: '#94a3b8',
  },
  {
    id: 'rain',
    label: 'Wet Storm',
    shortLabel: 'Rain',
    subtitle: 'Falling rain streaks, wet reflective tarmac, rooster-tail spray',
    gripLabel: 'Wet 89%',
    swatchTop: '#1e293b',
    swatchHorizon: '#64748b',
    accentHex: '#60a5fa',
  },
];

export function resolveWeatherAtmosphere(
  track: TrackDefinition,
  preset: WeatherPreset = 'golden'
): WeatherAtmosphere {
  if (preset === 'golden') {
    return {
      preset: 'golden',
      label: 'Golden Hour',
      shortLabel: 'Golden',
      description: 'Warm low-angle sunlight, amber Mie scattering haze & floating golden dust motes',
      swatchTop: '#1f325c',
      swatchHorizon: '#f5a957',
      accentHex: '#f59e0b',
      skyTop: '#1d2f58',
      skyMid: '#7d5260',
      skyHorizon: '#f4a962',
      fogColor: '#dfa670',
      fogDensity: Math.max(0.00072, track.fogDensity * 1.12),
      sunColor: '#ffbe66',
      sunIntensity: 2.95,
      sunElevation: 13.5,
      sunAzimuth: track.sunAzimuth,
      hemiSky: '#8fa9d0',
      hemiGround: '#6e4a2a',
      hemiIntensity: 1.05,
      exposure: 1.12,
      asphaltRoughnessMul: 0.88,
      asphaltMetalnessAdd: 0.05,
      gripMultiplier: 1.0,
      cloudCoverage: 0.08,
      goldenGlow: 1.0,
      ambientParticles: 'motes',
      ambientCount: 220,
      ambientColor: '#ffd480',
      ambientOpacity: 0.78,
    };
  }

  if (preset === 'overcast') {
    return {
      preset: 'overcast',
      label: 'Overcast',
      shortLabel: 'Overcast',
      description: 'Diffused silver cloud deck and cool ambient lighting',
      swatchTop: '#4a5568',
      swatchHorizon: '#b6c2cf',
      accentHex: '#94a3b8',
      skyTop: '#4b5a6e',
      skyMid: '#7b8a9b',
      skyHorizon: '#bac6d3',
      fogColor: '#b5c1cd',
      fogDensity: Math.max(0.00095, track.fogDensity * 1.28),
      sunColor: '#e2e8f0',
      sunIntensity: 1.45,
      sunElevation: 38,
      sunAzimuth: track.sunAzimuth,
      hemiSky: '#c7d3e0',
      hemiGround: '#475049',
      hemiIntensity: 1.22,
      exposure: 1.02,
      asphaltRoughnessMul: 0.96,
      asphaltMetalnessAdd: 0.02,
      gripMultiplier: 0.98,
      cloudCoverage: 0.24,
      goldenGlow: 0.08,
      ambientParticles: 'mist',
      ambientCount: 120,
      ambientColor: '#cbd5e1',
      ambientOpacity: 0.32,
    };
  }

  if (preset === 'rain') {
    return {
      preset: 'rain',
      label: 'Wet Storm',
      shortLabel: 'Rain',
      description: 'Wet reflective asphalt, angled rain streaks & tire water spray',
      swatchTop: '#1e293b',
      swatchHorizon: '#64748b',
      accentHex: '#60a5fa',
      skyTop: '#1c2635',
      skyMid: '#37485d',
      skyHorizon: '#6f8196',
      fogColor: '#6c7e92',
      fogDensity: Math.max(0.00145, track.fogDensity * 1.85),
      sunColor: '#c7d8eb',
      sunIntensity: 0.95,
      sunElevation: 32,
      sunAzimuth: track.sunAzimuth,
      hemiSky: '#8fa4bd',
      hemiGround: '#2f3742',
      hemiIntensity: 1.15,
      exposure: 0.98,
      asphaltRoughnessMul: 0.48,
      asphaltMetalnessAdd: 0.24,
      gripMultiplier: 0.89,
      cloudCoverage: 0.36,
      goldenGlow: 0.0,
      ambientParticles: 'rain',
      ambientCount: 380,
      ambientColor: '#cfe6ff',
      ambientOpacity: 0.58,
    };
  }

  // 'clear' — native circuit weather
  const top = new THREE.Color(track.skyTop);
  const hor = new THREE.Color(track.skyHorizon);
  const mid = top.clone().lerp(hor, 0.45);
  return {
    preset: 'clear',
    label: 'Circuit Clear',
    shortLabel: 'Clear',
    description: 'Native circuit daylight and crisp atmospheric contrast',
    swatchTop: track.skyTop,
    swatchHorizon: track.skyHorizon,
    accentHex: '#38bdf8',
    skyTop: '#' + top.getHexString(),
    skyMid: '#' + mid.getHexString(),
    skyHorizon: track.skyHorizon,
    fogColor: track.fogColor,
    fogDensity: track.fogDensity,
    sunColor: track.sunColor,
    sunIntensity: track.sunIntensity,
    sunElevation: track.sunElevation,
    sunAzimuth: track.sunAzimuth,
    hemiSky: track.ambientCool,
    hemiGround: '#3f4a37',
    hemiIntensity: 0.96,
    exposure: 1.08,
    asphaltRoughnessMul: 1.0,
    asphaltMetalnessAdd: 0.0,
    gripMultiplier: 1.0,
    cloudCoverage: 0.0,
    goldenGlow: track.environmentType === 'sunset' ? 0.55 : 0.14,
    ambientParticles: 'pollen',
    ambientCount: 110,
    ambientColor: '#fff4d4',
    ambientOpacity: 0.38,
  };
}

/** Soft radial glow sprite for smoke, gravel dust, golden motes, and wet spray */
export function createSoftParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255,255,255,1.0)');
  grad.addColorStop(0.28, 'rgba(255,250,235,0.82)');
  grad.addColorStop(0.62, 'rgba(255,240,200,0.28)');
  grad.addColorStop(1.0, 'rgba(255,240,200,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Crisp elongated spark / golden streak sprite */
export function createSparkTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const half = size / 2;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0.0, 'rgba(255,255,240,1.0)');
  grad.addColorStop(0.2, 'rgba(255,215,115,0.92)');
  grad.addColorStop(0.55, 'rgba(255,140,40,0.35)');
  grad.addColorStop(1.0, 'rgba(255,90,0,0.0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
