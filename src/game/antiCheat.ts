/**
 * Simulation integrity, anti-cheat guardrails, checkpoint verification,
 * zero-GC bit-packed inputs, and tamper-evident persistence sealing.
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
  MAX_SPEED_MS: 104.3,
  MAX_REVERSE_MS: -16.5,
  GRAVITY: 9.81,
  AIR_DENSITY: 1.225,
  FIXED_DT: 1 / 90,
  WHEEL_RADIUS: 0.36,
  FINAL_DRIVE: 3.92,
  MAX_RPM: 12_800,
  IDLE_RPM: 4_200,
  SPEC_ENGINE_POWER: 1.0,
  SPEC_AERO_GRIP: 1.0,
  SPEC_DRAG_EFFICIENCY: 1.0,
  SPEC_MECHANICAL_GRIP: 1.0,
});

const MAX_STEP_SQ = (PHYSICS_SPEC.MAX_SPEED_MS * PHYSICS_SPEC.FIXED_DT * 1.45 + 0.5) ** 2;
const INTEGRITY_SALT = 'RLGP_V2_9F4C7A2E';

export const updateCheckpointMask = (mask: number, s: number): number => {
  const bit = 1 << ((s * 4) | 0);
  const req = bit - 1;
  return (mask & req) === req ? mask | bit : mask;
};

export function isLapCheckpointsValid(mask: number): boolean {
  return (mask & 0b1111) === 0b1111;
}

export const getMinPhysicalLapSec = (trackLengthMeters: number): number =>
  Math.max(8, (trackLengthMeters / PHYSICS_SPEC.MAX_SPEED_MS) * 0.92);

export const isDisplacementPlausible = (
  dx: number,
  dz: number,
  dt = PHYSICS_SPEC.FIXED_DT
): boolean =>
  dt > 0 &&
  dx * dx + dz * dz <=
    (dt === PHYSICS_SPEC.FIXED_DT
      ? MAX_STEP_SQ
      : (PHYSICS_SPEC.MAX_SPEED_MS * dt * 1.45 + 0.5) ** 2);

let _lastPayload = '';
let _lastSig = '';

export function computeIntegritySeal(payload: string): string {
  if (payload === _lastPayload) return _lastSig;
  const input = `${INTEGRITY_SALT}|${payload}|${PHYSICS_SPEC.VERSION}`;
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0, len = input.length; i < len; i++) {
    const c = input.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  _lastPayload = payload;
  _lastSig = `${(h1 >>> 0).toString(16).padStart(8, '0')}${(h2 >>> 0).toString(16).padStart(8, '0')}`;
  return _lastSig;
}

export const verifyIntegritySeal = (payload: string, sig?: string): boolean =>
  typeof sig === 'string' && sig.length === 16 && computeIntegritySeal(payload) === sig;

export const computeSimDigest = (
  tick: number,
  elapsed: number,
  cars: number,
  progress: number
): number =>
  (Math.imul(tick, 2654435761) ^
    Math.imul((elapsed * 100 + 0.5) | 0, 1597334677) ^
    Math.imul(cars, 3812015801) ^
    Math.imul((progress * 10000 + 0.5) | 0, 974634777)) |
  0;

export const INPUT_BITS = Object.freeze({
  THROTTLE: 1,
  BRAKE: 2,
  REVERSE: 4,
  LEFT: 8,
  RIGHT: 16,
  DRS: 32,
  ERS: 64,
  LOOK_BACK: 128,
});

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

/** Zero-GC bit-packer for sending player controls across the worker boundary. */
export function packSanitizedInput(raw: Partial<SanitizedInputPacket> | null | undefined): number {
  if (!raw) return 0;
  return (
    (raw.throttleHeld ? INPUT_BITS.THROTTLE : 0) |
    (raw.brakeHeld ? INPUT_BITS.BRAKE : 0) |
    (raw.reverseHeld ? INPUT_BITS.REVERSE : 0) |
    (raw.leftHeld ? INPUT_BITS.LEFT : 0) |
    (raw.rightHeld ? INPUT_BITS.RIGHT : 0) |
    (raw.drsHeld ? INPUT_BITS.DRS : 0) |
    (raw.ersHeld ? INPUT_BITS.ERS : 0) |
    (raw.lookBackHeld ? INPUT_BITS.LOOK_BACK : 0)
  );
}

/** Unpacks a bitmask + optional mouse steer into a reusable SanitizedInputPacket (zero GC). */
export function unpackSanitizedInputInto(
  out: SanitizedInputPacket,
  flags: number,
  mouseSteer: number | null | undefined
): SanitizedInputPacket {
  const f = flags | 0;
  out.throttleHeld = (f & INPUT_BITS.THROTTLE) !== 0;
  out.brakeHeld = (f & INPUT_BITS.BRAKE) !== 0;
  out.reverseHeld = (f & INPUT_BITS.REVERSE) !== 0;
  out.leftHeld = (f & INPUT_BITS.LEFT) !== 0;
  out.rightHeld = (f & INPUT_BITS.RIGHT) !== 0;
  out.drsHeld = (f & INPUT_BITS.DRS) !== 0;
  out.ersHeld = (f & INPUT_BITS.ERS) !== 0;
  out.lookBackHeld = (f & INPUT_BITS.LOOK_BACK) !== 0;
  out.mouseSteer =
    typeof mouseSteer === 'number' && Number.isFinite(mouseSteer)
      ? Math.max(-1, Math.min(1, mouseSteer))
      : null;
  return out;
}

/** Zero-trust input sanitizer executed at the simulation/worker boundary. */
export function sanitizePlayerInput(
  raw: Partial<SanitizedInputPacket> | null | undefined
): SanitizedInputPacket {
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
