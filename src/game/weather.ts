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
      swatchTop: '#243c66',
      swatchHorizon: '#ffbb70',
      accentHex: '#f59e0b',
      skyTop: '#213a66',
      skyMid: '#7d6b72',
      skyHorizon: '#e8b680',
      fogColor: '#d9b58e',
      fogDensity: Math.max(0.00048, track.fogDensity * 0.72),
      sunColor: '#ffc886',
      sunIntensity: 3.15,
      sunElevation: 16.0,
      sunAzimuth: track.sunAzimuth,
      hemiSky: '#89a7cf',
      hemiGround: '#322920',
      hemiIntensity: 0.72,
      exposure: 1.04,
      asphaltRoughnessMul: 0.58,
      asphaltMetalnessAdd: 0.04,
      gripMultiplier: 1.0,
      cloudCoverage: 0.36,
      goldenGlow: 0.42,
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
      description: 'Heavy layered grey clouds and cool diffused light',
      swatchTop: '#3f4b5b',
      swatchHorizon: '#aebac7',
      accentHex: '#94a3b8',
      skyTop: '#3d4959',
      skyMid: '#68778a',
      skyHorizon: '#adb9c6',
      fogColor: '#9eaab8',
      fogDensity: Math.max(0.00112, track.fogDensity * 1.48),
      sunColor: '#d7e0ea',
      sunIntensity: 1.75,
      sunElevation: 38,
      sunAzimuth: track.sunAzimuth,
      hemiSky: '#adb9c9',
      hemiGround: '#333b37',
      hemiIntensity: 0.92,
      exposure: 1.04,
      asphaltRoughnessMul: 0.66,
      asphaltMetalnessAdd: 0.02,
      gripMultiplier: 0.98,
      cloudCoverage: 0.68,
      goldenGlow: 0.0,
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
      description: 'Dark storm clouds, mirror-wet asphalt & dense tire spray',
      swatchTop: '#141f2e',
      swatchHorizon: '#52657a',
      accentHex: '#60a5fa',
      skyTop: '#131d2b',
      skyMid: '#28394e',
      skyHorizon: '#586c82',
      fogColor: '#4f6277',
      fogDensity: Math.max(0.00168, track.fogDensity * 2.05),
      sunColor: '#b5cde8',
      sunIntensity: 1.35,
      sunElevation: 30,
      sunAzimuth: track.sunAzimuth,
      hemiSky: '#6f88a8',
      hemiGround: '#151b23',
      hemiIntensity: 0.76,
      exposure: 1.04,
      asphaltRoughnessMul: 0.30,
      asphaltMetalnessAdd: 0.10,
      gripMultiplier: 0.89,
      cloudCoverage: 0.90,
      goldenGlow: 0.0,
      ambientParticles: 'rain',
      ambientCount: 520,
      ambientColor: '#cfe6ff',
      ambientOpacity: 0.72,
    };
  }

  // 'clear' — crisp blue sky, bright midday sun, scattered clouds
  const top = new THREE.Color('#1b5ca8');
  const hor = new THREE.Color('#cce4fa');
  const mid = new THREE.Color('#5ea0df');
  return {
    preset: 'clear',
    label: 'Circuit Clear',
    shortLabel: 'Clear',
    description: 'Crisp blue daylight, scattered clouds and sharp shadows',
    swatchTop: '#1b5ca8',
    swatchHorizon: '#cce4fa',
    accentHex: '#38bdf8',
    skyTop: '#' + top.getHexString(),
    skyMid: '#' + mid.getHexString(),
    skyHorizon: '#' + hor.getHexString(),
    fogColor: '#c3daf0',
    fogDensity: Math.max(0.00042, track.fogDensity * 0.78),
    sunColor: '#fff6e3',
    sunIntensity: 3.85,
    sunElevation: 48,
    sunAzimuth: track.sunAzimuth,
    hemiSky: '#89c2ff',
    hemiGround: '#3c4632',
    hemiIntensity: 0.72,
    exposure: 1.06,
    asphaltRoughnessMul: 0.62,
    asphaltMetalnessAdd: 0.0,
    gripMultiplier: 1.0,
    cloudCoverage: 0.24,
    goldenGlow: 0.04,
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
  grad.addColorStop(0.28, 'rgba(248,251,255,0.78)');
  grad.addColorStop(0.62, 'rgba(235,242,250,0.26)');
  grad.addColorStop(1.0, 'rgba(225,235,248,0.0)');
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
