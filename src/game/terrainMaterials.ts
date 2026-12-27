import type { TrackSurface } from './types';

/**
 * Strictly typed discriminated union describing every drivable terrain material.
 * Shared across physics simulation (worker/main) and particle/audio feedback.
 */
interface TerrainMaterialBase {
  readonly gripMultiplier: number;
  readonly rollingDrag: number;
  readonly wetGripSensitivity: number; // 0 = unaffected, 1 = full wet penalty
  readonly bumpIntensity: number;
  readonly wearMultiplier: number;
  readonly trackLimitViolation: boolean;
  readonly dustEnabled: boolean;
  readonly sparkChance: number;
}

export interface RacingLineMaterial extends TerrainMaterialBase {
  readonly kind: 'line';
  readonly rubberedBonus: number;
}

export interface AsphaltMaterial extends TerrainMaterialBase {
  readonly kind: 'asphalt';
  readonly isRunoff: boolean;
}

export interface KerbMaterial extends TerrainMaterialBase {
  readonly kind: 'kerb';
  readonly rumbleFreqHz: number;
}

export interface GrassMaterial extends TerrainMaterialBase {
  readonly kind: 'grass';
  readonly dustRgb: readonly [number, number, number];
}

export interface GravelMaterial extends TerrainMaterialBase {
  readonly kind: 'gravel';
  readonly lowSpeedEscapeGrip: number;
  readonly dustRgb: readonly [number, number, number];
}

export interface PitLaneMaterial extends TerrainMaterialBase {
  readonly kind: 'pit';
  readonly speedLimitKmh: number;
}

export type TerrainMaterial =
  | RacingLineMaterial
  | AsphaltMaterial
  | KerbMaterial
  | GrassMaterial
  | GravelMaterial
  | PitLaneMaterial;

export const TERRAIN_MATERIALS: Readonly<Record<TrackSurface, TerrainMaterial>> = Object.freeze({
  line: Object.freeze<RacingLineMaterial>({
    kind: 'line',
    gripMultiplier: 1.04,
    rollingDrag: 0.0,
    wetGripSensitivity: 1.0,
    bumpIntensity: 0.0,
    wearMultiplier: 1.0,
    trackLimitViolation: false,
    dustEnabled: false,
    sparkChance: 0.28,
    rubberedBonus: 0.04,
  }),
  asphalt: Object.freeze<AsphaltMaterial>({
    kind: 'asphalt',
    gripMultiplier: 0.97,
    rollingDrag: 0.0,
    wetGripSensitivity: 0.92,
    bumpIntensity: 0.0,
    wearMultiplier: 1.02,
    trackLimitViolation: false,
    dustEnabled: false,
    sparkChance: 0.22,
    isRunoff: false,
  }),
  kerb: Object.freeze<KerbMaterial>({
    kind: 'kerb',
    gripMultiplier: 0.9,
    rollingDrag: 0.32,
    wetGripSensitivity: 1.15,
    bumpIntensity: 0.04,
    wearMultiplier: 1.18,
    trackLimitViolation: false,
    dustEnabled: false,
    sparkChance: 0.42,
    rumbleFreqHz: 42,
  }),
  grass: Object.freeze<GrassMaterial>({
    kind: 'grass',
    gripMultiplier: 0.62,
    rollingDrag: 1.45,
    wetGripSensitivity: 1.25,
    bumpIntensity: 0.055,
    wearMultiplier: 0.72,
    trackLimitViolation: true,
    dustEnabled: true,
    sparkChance: 0.0,
    dustRgb: [0.42, 0.55, 0.3] as const,
  }),
  gravel: Object.freeze<GravelMaterial>({
    kind: 'gravel',
    gripMultiplier: 0.44,
    rollingDrag: 5.8,
    wetGripSensitivity: 0.6,
    bumpIntensity: 0.085,
    wearMultiplier: 1.35,
    trackLimitViolation: true,
    dustEnabled: true,
    sparkChance: 0.0,
    lowSpeedEscapeGrip: 0.18,
    dustRgb: [0.78, 0.68, 0.46] as const,
  }),
  pit: Object.freeze<PitLaneMaterial>({
    kind: 'pit',
    gripMultiplier: 0.98,
    rollingDrag: 0.0,
    wetGripSensitivity: 0.85,
    bumpIntensity: 0.0,
    wearMultiplier: 0.7,
    trackLimitViolation: false,
    dustEnabled: false,
    sparkChance: 0.0,
    speedLimitKmh: 80,
  }),
});

export function resolveEffectiveTerrainGrip(
  material: TerrainMaterial,
  wetness: number,
  speedMs: number,
  trackKerbGrip: number,
  trackGravelGrip: number
): number {
  let baseGrip = material.gripMultiplier;
  switch (material.kind) {
    case 'kerb':
      baseGrip = trackKerbGrip;
      break;
    case 'gravel': {
      const lowSpdEscape = 1 - Math.min(1, Math.abs(speedMs) / 9.0);
      baseGrip = trackGravelGrip + material.lowSpeedEscapeGrip * lowSpdEscape;
      break;
    }
    case 'line':
    case 'asphalt':
    case 'grass':
    case 'pit':
      break;
  }
  const wetLoss = Math.max(0, Math.min(1, wetness)) * 0.11 * material.wetGripSensitivity;
  return Math.max(0.28, baseGrip * (1 - wetLoss));
}
