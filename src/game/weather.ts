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
  ambientParticles: 'wind' | 'pollen' | 'mist' | 'rain' | 'motes';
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
    subtitle: 'Warm sunset light',
    gripLabel: 'Dry 100%',
    swatchTop: '#1f325c',
    swatchHorizon: '#f5a957',
    accentHex: '#f59e0b',
  },
  {
    id: 'clear',
    label: 'Clear',
    shortLabel: 'Clear',
    subtitle: 'Bright daylight',
    gripLabel: 'Dry 100%',
    swatchTop: '#24589c',
    swatchHorizon: '#cfe2f4',
    accentHex: '#38bdf8',
  },
  {
    id: 'overcast',
    label: 'Overcast',
    shortLabel: 'Overcast',
    subtitle: 'Cool clouds',
    gripLabel: 'Cool 98%',
    swatchTop: '#4a5568',
    swatchHorizon: '#b6c2cf',
    accentHex: '#94a3b8',
  },
  {
    id: 'rain',
    label: 'Rain',
    shortLabel: 'Rain',
    subtitle: 'Wet track',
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
      description: 'Warm low-angle sunlight and amber Mie scattering haze',
      swatchTop: '#335280',
      swatchHorizon: '#ffd59e',
      accentHex: '#f59e0b',
      skyTop: '#2b436e',
      skyMid: '#9a7a78',
      skyHorizon: '#ffd396',
      fogColor: '#efc490',
      fogDensity: Math.max(0.00058, track.fogDensity * 0.92),
      sunColor: '#ffd18a',
      sunIntensity: 3.15,
      sunElevation: 10.5,
      sunAzimuth: track.sunAzimuth,
      hemiSky: '#a8c3e6',
      hemiGround: '#4a3d31',
      hemiIntensity: 1.08,
      exposure: 1.18,
      asphaltRoughnessMul: 0.72,
      asphaltMetalnessAdd: 0.08,
      gripMultiplier: 1.0,
      cloudCoverage: 0.14,
      goldenGlow: 1.0,
      ambientParticles: 'motes',
      ambientCount: 0,
      ambientColor: '#ffd480',
      ambientOpacity: 0.0,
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
      sunIntensity: 1.55,
      sunElevation: 36,
      sunAzimuth: track.sunAzimuth,
      hemiSky: '#c7d3e0',
      hemiGround: '#475049',
      hemiIntensity: 1.26,
      exposure: 1.08,
      asphaltRoughnessMul: 0.88,
      asphaltMetalnessAdd: 0.04,
      gripMultiplier: 0.98,
      cloudCoverage: 0.24,
      goldenGlow: 0.08,
      ambientParticles: 'mist',
      ambientCount: 0,
      ambientColor: '#cbd5e1',
      ambientOpacity: 0.0,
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
      skyTop: '#1b2838',
      skyMid: '#3a4e66',
      skyHorizon: '#7e93ab',
      fogColor: '#75889e',
      fogDensity: Math.max(0.00135, track.fogDensity * 1.72),
      sunColor: '#d4e4f7',
      sunIntensity: 1.15,
      sunElevation: 28,
      sunAzimuth: track.sunAzimuth,
      hemiSky: '#9bb4d1',
      hemiGround: '#29323d',
      hemiIntensity: 1.22,
      exposure: 1.06,
      asphaltRoughnessMul: 0.34,
      asphaltMetalnessAdd: 0.30,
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
    ambientCount: 0,
    ambientColor: '#fff4d4',
    ambientOpacity: 0.0,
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
