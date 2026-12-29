import type { TrackSurface, TireCompound } from './types';

/**
 * Zero-overhead binary memory layout shared between the Web Worker physics engine
 * and the main-thread Three.js renderer.
 * Uses SharedArrayBuffer + Atomics when cross-origin isolated, and gracefully falls
 * back to transferable ArrayBuffer ping-pong when SAB is restricted by the host iframe.
 */

export const MAX_SHARED_CARS = 28;
/** Header bytes (64 bytes, 16-byte aligned for Float32Array / Int32Array / DataView). */
export const HEADER_BYTES = 64;
/** Float32 fields packed per car (32 floats = 128 bytes per car). */
export const FLOATS_PER_CAR = 32;
export const CAR_BYTES = FLOATS_PER_CAR * 4;
export const TOTAL_SHARED_BYTES = HEADER_BYTES + MAX_SHARED_CARS * CAR_BYTES;

/** Int32 header field offsets (byte offset / 4). */
export const HDR_I32 = Object.freeze({
  SEQ: 0, // Atomics lock-free sequence counter (even = stable, odd = writing)
  TICK: 1,
  CAR_COUNT: 2,
  DIGEST: 3, // Anti-cheat simulation digest
  COUNTDOWN_LIGHTS: 4, // 0..5, -1 = GO
  PHASE_CODE: 5, // 0=opening, 1=countdown, 2=racing, 3=testing, 4=paused, 5=finished
  RED_FLAG_ACTIVE: 6,
  FLAGS: 7,
});

/** Float32 header field offsets (byte offset / 4). */
export const HDR_F32 = Object.freeze({
  RACE_ELAPSED: 8,
  WETNESS: 9,
  CLOUD_COVERAGE: 10,
  SUN_ELEVATION_DEG: 11,
  SUN_AZIMUTH_OFFSET_DEG: 12,
  AMBIENT_TEMP_C: 13,
  TRACK_TEMP_C: 14,
  GRIP_FACTOR: 15,
});

/** Float32 slot indices inside each car's 32-float stride. */
export const CAR_SLOT = Object.freeze({
  X: 0,
  Y: 1,
  Z: 2,
  YAW: 3,
  PITCH: 4,
  ROLL: 5,
  VX: 6,
  VY: 7,
  VZ: 8,
  SPEED_MS: 9,
  WHEEL_SPIN: 10,
  STEER_ANGLE: 11,
  STEER_RAW: 12,
  THROTTLE: 13,
  BRAKE: 14,
  GEAR: 15,
  RPM: 16,
  ERS_CHARGE: 17,
  ERS_ACTIVE: 18,
  DRS_ACTIVE: 19,
  DRS_ZONE: 20,
  SLIP_MAG: 21,
  SURFACE_CODE: 22,
  TIRE_CODE: 23,
  TIRE_WEAR: 24,
  TIRE_TEMP: 25,
  FUEL_KG: 26,
  FLAGS_BITS: 27, // bitmask: pitLane|pitLimiter|pitRequested|pitStopped|wrongWay|finished|jumpStart|airborne
  LAP: 28,
  TOTAL_PROGRESS: 29,
  CURRENT_LAP_S: 30,
  ODOMETER_M: 31,
});

export const FLAG_BIT = Object.freeze({
  IN_PIT_LANE: 1 << 0,
  PIT_LIMITER: 1 << 1,
  PIT_REQUESTED: 1 << 2,
  PIT_STOPPED: 1 << 3,
  WRONG_WAY: 1 << 4,
  FINISHED: 1 << 5,
  JUMP_START: 1 << 6,
  AIRBORNE: 1 << 7,
  DETACHED: 1 << 8,
  MANDATORY_STOP_DONE: 1 << 9,
  PIT_SPEED_PENALIZED: 1 << 10,
  DRS_AVAILABLE: 1 << 11,
  DISQUALIFIED: 1 << 12,
  DRIVE_THROUGH: 1 << 13,
});

const SURFACE_LIST: readonly TrackSurface[] = Object.freeze([
  'line',
  'asphalt',
  'kerb',
  'grass',
  'gravel',
  'pit',
]);

const TIRE_LIST: readonly TireCompound[] = Object.freeze(['soft', 'medium', 'hard', 'inter', 'wet']);

export function encodeSurface(s: TrackSurface): number {
  const idx = SURFACE_LIST.indexOf(s);
  return idx >= 0 ? idx : 1;
}

export function decodeSurface(code: number): TrackSurface {
  return SURFACE_LIST[Math.max(0, Math.min(SURFACE_LIST.length - 1, code | 0))];
}

export function encodeTire(t: TireCompound): number {
  const idx = TIRE_LIST.indexOf(t);
  return idx >= 0 ? idx : 1;
}

export function decodeTire(code: number): TireCompound {
  return TIRE_LIST[Math.max(0, Math.min(TIRE_LIST.length - 1, code | 0))];
}

export interface SharedTelemetryViews {
  readonly buffer: ArrayBufferLike;
  readonly isShared: boolean;
  readonly headerI32: Int32Array;
  readonly headerF32: Float32Array;
  readonly headerView: DataView;
  readonly carsF32: Float32Array;
}

export function canUseSharedArrayBuffer(): boolean {
  try {
    return (
      typeof SharedArrayBuffer !== 'undefined' &&
      typeof Atomics !== 'undefined' &&
      Boolean((globalThis as { crossOriginIsolated?: boolean }).crossOriginIsolated)
    );
  } catch {
    return false;
  }
}

export function createSharedTelemetryBuffer(preferShared = true): SharedTelemetryViews {
  const useShared = preferShared && canUseSharedArrayBuffer();
  const buffer: ArrayBufferLike = useShared
    ? new SharedArrayBuffer(TOTAL_SHARED_BYTES)
    : new ArrayBuffer(TOTAL_SHARED_BYTES);
  return attachSharedTelemetryViews(buffer, useShared);
}

export function attachSharedTelemetryViews(
  buffer: ArrayBufferLike,
  isShared: boolean
): SharedTelemetryViews {
  const safeShared = isShared && canUseSharedArrayBuffer();
  const safeBuffer: ArrayBufferLike =
    buffer && buffer.byteLength >= TOTAL_SHARED_BYTES
      ? buffer
      : safeShared
        ? new SharedArrayBuffer(TOTAL_SHARED_BYTES)
        : new ArrayBuffer(TOTAL_SHARED_BYTES);
  const actualShared =
    typeof SharedArrayBuffer !== 'undefined' && safeBuffer instanceof SharedArrayBuffer;
  return {
    buffer: safeBuffer,
    isShared: actualShared,
    headerI32: new Int32Array(safeBuffer, 0, HEADER_BYTES / 4),
    headerF32: new Float32Array(safeBuffer, 0, HEADER_BYTES / 4),
    headerView: new DataView(safeBuffer, 0, HEADER_BYTES),
    carsF32: new Float32Array(safeBuffer, HEADER_BYTES, MAX_SHARED_CARS * FLOATS_PER_CAR),
  };
}

export function beginSharedWrite(views: SharedTelemetryViews): number {
  if (views.isShared) {
    const seq = Atomics.load(views.headerI32, HDR_I32.SEQ);
    Atomics.store(views.headerI32, HDR_I32.SEQ, seq + 1); // odd = write in progress
    return seq + 1;
  }
  const seq = views.headerI32[HDR_I32.SEQ] + 1;
  views.headerI32[HDR_I32.SEQ] = seq;
  return seq;
}

export function endSharedWrite(views: SharedTelemetryViews, oddSeq: number): void {
  if (views.isShared) {
    Atomics.store(views.headerI32, HDR_I32.SEQ, oddSeq + 1); // even = stable snapshot
    Atomics.notify(views.headerI32, HDR_I32.SEQ, 1);
  } else {
    views.headerI32[HDR_I32.SEQ] = oddSeq + 1;
  }
}

export function readSharedSeq(views: SharedTelemetryViews): number {
  return views.isShared
    ? Atomics.load(views.headerI32, HDR_I32.SEQ)
    : views.headerI32[HDR_I32.SEQ];
}
