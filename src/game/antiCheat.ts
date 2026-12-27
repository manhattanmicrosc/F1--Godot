/**
 * Simulation integrity, anti-cheat guardrails, checkpoint verification,
 * and tamper-evident persistence sealing.
 */

export const PHYSICS_SPEC = Object.freeze({
  VERSION: 2,
  CAR_BASE_MASS_KG: 798,
  ICE_POWER_W: 735_000,
  ERS_POWER_W: 125_000,
  ERS_DRAIN_PER_SEC: 0.16,
  ERS_BRAKE_REGEN_PER_SEC: 0.15,
  ERS_PASSIVE_REGEN_PER_SEC: 0.022,
  PIT_STOP_DURATION_SEC: 2.45,
  PIT_SPEED_LIMIT_KMH: 80,
  PIT_LIMITER_TARGET_MS: 21.8,
  MAX_SPEED_MS: 104.3, // 375.5 km/h — matches 8th gear at MAX_RPM (12,800)
  MAX_REVERSE_MS: -16.5,
  GRAVITY: 9.81,
  AIR_DENSITY: 1.225,
  FIXED_DT: 1 / 90,
  WHEEL_RADIUS: 0.36,
  FINAL_DRIVE: 3.92,
  MAX_RPM: 12_800,
  IDLE_RPM: 4_200,
  /** Identical base performance multipliers enforced for EVERY car (zero AI cheats) */
  SPEC_ENGINE_POWER: 1.0,
  SPEC_AERO_GRIP: 1.0,
  SPEC_DRAG_EFFICIENCY: 1.0,
  SPEC_MECHANICAL_GRIP: 1.0,
});

/**
 * Sequential 4-sector bitmask checkpoint tracker (0..0.25, 0.25..0.5, 0.5..0.75, 0.75..1.0).
 * Prevents reverse lap crossing, teleporting, or shortcut lap counting.
 */
export function updateCheckpointMask(prevMask: number, s: number): number {
  const sector = s < 0.25 ? 0 : s < 0.5 ? 1 : s < 0.75 ? 2 : 3;
  // Require sequential forward progression (sector 0 starts fresh lap mask = 0b0001)
  if (sector === 0) return prevMask | 1;
  if (sector === 1 && (prevMask & 1) !== 0) return prevMask | 2;
  if (sector === 2 && (prevMask & 3) === 3) return prevMask | 4;
  if (sector === 3 && (prevMask & 7) === 7) return prevMask | 8;
  return prevMask;
}

export function isLapCheckpointsValid(mask: number): boolean {
  return (mask & 0b1111) === 0b1111;
}

/**
 * Minimum physically achievable lap time (seconds) based on circuit length
 * and maximum theoretical speed (104.3 m/s = 375.5 km/h).
 */
export function getMinPhysicalLapSec(trackLengthMeters: number): number {
  return Math.max(8, (trackLengthMeters / PHYSICS_SPEC.MAX_SPEED_MS) * 0.92);
}

/**
 * Validates that a car's per-tick displacement is physically plausible.
 * Rejects NaN, Infinity, and impossible speed/teleport jumps.
 */
export function isDisplacementPlausible(
  dx: number,
  dz: number,
  dt: number
): boolean {
  if (!Number.isFinite(dx) || !Number.isFinite(dz) || dt <= 0) return false;
  const maxStep = PHYSICS_SPEC.MAX_SPEED_MS * dt * 1.45 + 0.5;
  return dx * dx + dz * dz <= maxStep * maxStep;
}

/** Deterministic salted FNV-1a digest for tamper-evident localStorage records. */
const INTEGRITY_SALT = 'RLGP_V2_9F4C7A2E';

export function computeIntegritySeal(payload: string): string {
  const input = `${INTEGRITY_SALT}|${payload}|${PHYSICS_SPEC.VERSION}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const c = input.charCodeAt(i);
    h1 ^= c;
    h1 = Math.imul(h1, 0x01000193);
    h2 ^= c + i;
    h2 = Math.imul(h2, 0x85ebca6b);
  }
  return `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
}

export function verifyIntegritySeal(payload: string, sig: string | undefined): boolean {
  if (!sig || typeof sig !== 'string') return false;
  return computeIntegritySeal(payload) === sig;
}

/** Computes a lightweight simulation tick digest to detect tampered worker frames. */
export function computeSimDigest(
  tick: number,
  raceElapsed: number,
  carCount: number,
  playerProgress: number
): number {
  let h = (tick * 2654435761) | 0;
  h ^= Math.round(raceElapsed * 100) * 1597334677;
  h ^= carCount * 3812015801;
  h ^= Math.round(playerProgress * 10000) * 974634777;
  return h | 0;
}

export interface SanitizedInputPacket {
  throttleHeld: boolean;
  brakeHeld: boolean;
  reverseHeld: boolean;
  leftHeld: boolean;
  rightHeld: boolean;
  drsHeld: boolean;
  ersHeld: boolean;
  lookBackHeld: boolean;
  mouseSteer: number | null;
}

/** Zero-trust input sanitizer executed at the simulation/worker boundary. */
export function sanitizePlayerInput(raw: Partial<SanitizedInputPacket> | null | undefined): SanitizedInputPacket {
  const m = raw?.mouseSteer;
  const cleanMouse =
    typeof m === 'number' && Number.isFinite(m) ? Math.max(-1, Math.min(1, m)) : null;
  return {
    throttleHeld: Boolean(raw?.throttleHeld),
    brakeHeld: Boolean(raw?.brakeHeld),
    reverseHeld: Boolean(raw?.reverseHeld),
    leftHeld: Boolean(raw?.leftHeld),
    rightHeld: Boolean(raw?.rightHeld),
    drsHeld: Boolean(raw?.drsHeld),
    ersHeld: Boolean(raw?.ersHeld),
    lookBackHeld: Boolean(raw?.lookBackHeld),
    mouseSteer: cleanMouse,
  };
}
