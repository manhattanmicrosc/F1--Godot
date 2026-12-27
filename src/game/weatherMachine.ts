import type { WeatherPreset } from './types';

export interface WeatherState {
  current: WeatherPreset;
  target: WeatherPreset;
  transitionProgress: number; // 0..1
  wetness: number; // 0 (bone dry) .. 1 (heavy rain)
  cloudCoverage: number; // 0..1
  sunElevationDeg: number;
  sunAzimuthOffsetDeg: number;
  ambientTempC: number;
  trackTempC: number;
  gripFactor: number; // identical for ALL cars (player & AI)
  fogDensityMul: number;
}

interface WeatherTargetSpec {
  readonly wetness: number;
  readonly cloudCoverage: number;
  readonly sunElevationDeg: number;
  readonly ambientTempC: number;
  readonly trackTempC: number;
  readonly gripFactor: number;
  readonly fogDensityMul: number;
}

export const WEATHER_STATE_SPECS: Readonly<Record<WeatherPreset, WeatherTargetSpec>> = Object.freeze({
  golden: Object.freeze({
    wetness: 0.0,
    cloudCoverage: 0.08,
    sunElevationDeg: 13.5,
    ambientTempC: 23,
    trackTempC: 34,
    gripFactor: 1.0,
    fogDensityMul: 1.12,
  }),
  clear: Object.freeze({
    wetness: 0.0,
    cloudCoverage: 0.0,
    sunElevationDeg: 44.0,
    ambientTempC: 27,
    trackTempC: 42,
    gripFactor: 1.0,
    fogDensityMul: 1.0,
  }),
  overcast: Object.freeze({
    wetness: 0.16,
    cloudCoverage: 0.62,
    sunElevationDeg: 38.0,
    ambientTempC: 18,
    trackTempC: 25,
    gripFactor: 0.98,
    fogDensityMul: 1.28,
  }),
  rain: Object.freeze({
    wetness: 1.0,
    cloudCoverage: 0.95,
    sunElevationDeg: 32.0,
    ambientTempC: 14,
    trackTempC: 17,
    gripFactor: 0.89,
    fogDensityMul: 1.85,
  }),
});

export function createWeatherState(preset: WeatherPreset = 'golden'): WeatherState {
  const spec = WEATHER_STATE_SPECS[preset];
  return {
    current: preset,
    target: preset,
    transitionProgress: 1,
    wetness: spec.wetness,
    cloudCoverage: spec.cloudCoverage,
    sunElevationDeg: spec.sunElevationDeg,
    sunAzimuthOffsetDeg: 0,
    ambientTempC: spec.ambientTempC,
    trackTempC: spec.trackTempC,
    gripFactor: spec.gripFactor,
    fogDensityMul: spec.fogDensityMul,
  };
}

export function setWeatherTarget(state: WeatherState, nextPreset: WeatherPreset): void {
  if (state.target === nextPreset) return;
  state.target = nextPreset;
  state.transitionProgress = 0;
}

/**
 * Predictable finite-state weather & day-night sun-angle progression.
 * Drives lighting, tire temperatures, wetness, and grip uniformly across all cars.
 */
export function stepWeatherState(state: WeatherState, dt: number, advanceSun = true): void {
  const target = WEATHER_STATE_SPECS[state.target];
  // Rain builds slightly faster than asphalt dries
  const rate = state.target === 'rain' ? 0.22 : state.target === 'overcast' ? 0.16 : 0.14;
  const k = Math.min(1, dt * rate);

  state.wetness += (target.wetness - state.wetness) * k;
  state.cloudCoverage += (target.cloudCoverage - state.cloudCoverage) * k;
  state.sunElevationDeg += (target.sunElevationDeg - state.sunElevationDeg) * k;
  state.ambientTempC += (target.ambientTempC - state.ambientTempC) * k;
  state.trackTempC += (target.trackTempC - state.trackTempC) * k;
  state.gripFactor += (target.gripFactor - state.gripFactor) * k;
  state.fogDensityMul += (target.fogDensityMul - state.fogDensityMul) * k;

  if (advanceSun) {
    // Gentle realistic solar drift (~0.08 deg/sec -> subtle dynamic shadow movement)
    state.sunAzimuthOffsetDeg = (state.sunAzimuthOffsetDeg + dt * 0.08) % 360;
  }

  const diff =
    Math.abs(target.wetness - state.wetness) +
    Math.abs(target.gripFactor - state.gripFactor);
  if (diff < 0.002) {
    state.current = state.target;
    state.transitionProgress = 1;
  } else {
    state.transitionProgress = Math.min(0.999, state.transitionProgress + k);
  }
}
