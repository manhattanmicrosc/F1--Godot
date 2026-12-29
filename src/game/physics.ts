import {
  AnalyticalSurfaceHit,
  TrackData,
  TrackSample,
  forwardWrapDist,
  inWrapRange,
} from './tracks';
import {
  AeroState,
  ControlSettings,
  DriverInfo,
  RaceConfig,
  TIRE_SPECS,
  TeamInfo,
  TireCompound,
  TrackSurface,
} from './types';
import {
  PHYSICS_SPEC,
  getMinPhysicalLapSec,
  isDisplacementPlausible,
  isLapCheckpointsValid,
  updateCheckpointMask,
} from './antiCheat';
import { testOBBOverlap2D } from './spatialMath';
import { TERRAIN_MATERIALS, resolveEffectiveTerrainGrip } from './terrainMaterials';

// Calibrated 8-speed F1 seamless gear ratios + final drive:
// 1st ~108 -> 2nd ~146 -> 3rd ~186 -> 4th ~227 -> 5th ~267 -> 6th ~306 -> 7th ~344 -> 8th ~375.5 km/h @ 12,800 RPM
export const GEAR_RATIOS = [0, 4.10, 3.04, 2.38, 1.95, 1.66, 1.45, 1.29, 1.18];
export const FINAL_DRIVE = PHYSICS_SPEC.FINAL_DRIVE;
export const WHEEL_RADIUS = PHYSICS_SPEC.WHEEL_RADIUS;
export const MAX_RPM = PHYSICS_SPEC.MAX_RPM;
export const IDLE_RPM = PHYSICS_SPEC.IDLE_RPM;

export function getGearMaxSpeedMs(gear: number): number {
  if (gear === -1) return Math.abs(PHYSICS_SPEC.MAX_REVERSE_MS);
  const g = Math.max(1, Math.min(8, Math.round(gear)));
  const ratio = GEAR_RATIOS[g] * FINAL_DRIVE;
  return (MAX_RPM / ratio) * ((Math.PI * 2 * WHEEL_RADIUS) / 60);
}

export function getGearForSpeedMs(speedMs: number): number {
  if (speedMs < -0.5) return -1;
  const absSpd = Math.abs(speedMs);
  for (let g = 1; g <= 8; g++) {
    if (absSpd <= getGearMaxSpeedMs(g) * 0.96) return g;
  }
  return 8;
}

export function getRpmForSpeedAndGear(speedMs: number, gear: number): number {
  const ratio =
    gear === -1
      ? 4.65 * FINAL_DRIVE
      : GEAR_RATIOS[Math.max(1, Math.min(8, gear))] * FINAL_DRIVE;
  const wheelRpm = (Math.abs(speedMs) / WHEEL_RADIUS) * (60 / (Math.PI * 2));
  return Math.max(IDLE_RPM, Math.min(MAX_RPM, wheelRpm * ratio));
}

export interface CarState {
  id: string;
  team: TeamInfo;
  driver: DriverInfo;
  isPlayer: boolean;
  isPlayer2?: boolean;
  playerNum?: 1 | 2;
  index: number;

  // Spatial kinematics (world XYZ + yaw)
  x: number;
  y: number;
  z: number;
  vx: number;
  vy?: number; // permanent real vertical velocity (m/s)
  vz: number;
  yaw: number; // radians, 0 faces +Z
  angularVel: number; // yaw rate rad/s
  speed: number; // m/s signed forward (physics longitudinal velocity)
  measuredSpeedMs: number; // true m/s derived from actual world distance traveled
  odometerMeters: number; // cumulative meters traveled
  pitch: number;
  roll: number;
  wheelSpin: number;

  // Track coordinates
  s: number; // 0..1 spline progress
  prevS: number;
  lateral: number; // meters from centerline (+ right)
  surface: TrackSurface;
  trackIdx: number;

  // Progressive analog control states (0..1 / -1..1)
  steerRaw: number; // -1..1 ramp
  steerAngle: number; // front wheel radians
  throttleRaw: number; // 0..1 ramp
  brakeRaw: number; // 0..1 ramp
  throttleActual: number; // after curve & TC
  brakeActual: number; // after curve (no ABS)
  frontWheelLock?: boolean;
  boostTimer?: number;
  wallScrapeIntensity?: number;
  wallScrapeX?: number;
  wallScrapeY?: number;
  wallScrapeZ?: number;

  // Drivetrain & ERS
  gear: number; // -1 R, 0 N, 1..8
  rpm: number;
  shiftCooldown: number;
  ersCharge: number; // 0..1
  ersActive: boolean;

  // Aero flow & DRS
  drsRequested: boolean;
  drsZone: boolean;
  drsAvailable: boolean;
  drsActive: boolean;
  drsOpenFrac?: number; // 0..1 smoothed aerodynamic transition
  aeroState: AeroState;
  slipstreamFactor: number; // 0..1 drag reduction
  turbulenceFactor: number; // 0..1 downforce loss & buffeting
  buffetPhase: number;
  slipMag: number; // 0..1+ for audio/smoke

  // Tires, brakes, fuel & pit stops
  tire: TireCompound;
  tireWear: number; // 1 = fresh -> 0.15 = worn
  tireTemp: number; // C
  brakeHealth?: number; // 1 = fresh -> 0 = failed (Campaign & Time Trial)
  brakesFailed?: boolean;
  fuelKg: number;
  inPitLane: boolean;
  pitLimiter: boolean;
  pitRequested: boolean;
  pitNextTire: TireCompound;
  pitStopped: boolean;
  pitTimer: number;
  pitStopCount: number;
  mandatoryStopDone: boolean;

  // Race timing & FIA rules
  lap: number; // 1-indexed when racing
  totalProgress: number; // lap + s
  currentLapTime: number;
  lastLapTime: number;
  bestLapTime: number;
  sector: 1 | 2 | 3;
  s1TimeMs?: number;
  s2TimeMs?: number;
  lastS1Ms?: number;
  lastS2Ms?: number;
  lastS3Ms?: number;
  lapPitted?: boolean;
  lastLapPitted?: boolean;
  penaltySec: number;
  trackWarnings: number;
  offTrackTimer: number;
  pitSpeedPenalized: boolean;
  wrongWay: boolean;
  wrongWayTimer?: number;
  stewardPoints?: number;
  driveThroughPending?: boolean;
  disqualified?: boolean;
  dsqReason?: string;
  finished: boolean;
  finishTime: number;
  jumpStart: boolean;
  lastDrsGapCheckSec: number;
  drsEligibleForZone: boolean;

  // Downforce & inverted ceiling telemetry
  downforceKg: number;
  gravityLoadKg: number;
  invertedAngleDeg: number;
  detachedFromCeiling: boolean;
  airborne?: boolean;
  fallOffset?: number;
  tunnelArc?: number;
  tunnelArcVel?: number;
  inTunnel?: boolean;
  _speedWinDist?: number;
  _speedWinTime?: number;
  _frontTireX?: number;
  _frontTireY?: number;
  _frontTireZ?: number;
  _prevX?: number;
  _prevZ?: number;
  _prevYFL?: number;
  _prevYFR?: number;
  _prevYRL?: number;
  _prevYRR?: number;
  _prevYFW?: number;
  _prevYRD?: number;
  _suspPitchVel?: number;
  _suspRollVel?: number;
  _suspHeaveVel?: number;
  _suspY?: number;
  inWindTunnel?: boolean;
  windTunnelDragN?: number;

  // AI parameters
  aiSkill: number;
  aiTargetOffset: number;
  aiLaneTimer: number;
  aiMistakeOffset: number;
  stewardCooldown?: number;
  aiSetupDragMul?: number;
  aiSetupGripMul?: number;
  aiSetupLabel?: string;
  // Compact Micro-RL policy (4 scalar weights, zero allocations)
  rlBrakeBias?: number;
  rlThrottleBias?: number;
  rlErsSave?: number;
  rlAggression?: number;
  rlTimer?: number;
  rlRefProgress?: number;
  rlIncidentPenalty?: number;
  aiErrorTimer?: number;
  aiStopPlan?: 1 | 2;
  aiPitWearTarget?: number;
  aiReliabilityLoss?: number;
  /** Sequential 4-sector anti-cheat checkpoint bitmask (must reach 0b1111 to count a lap). */
  checkpointMask?: number;
}

export interface CollisionIncident {
  culprit: CarState;
  victim: CarState;
  severity: 'warning' | 'penalty_5s' | 'penalty_10s' | 'drive_through' | 'red_flag' | 'dsq';
  relSpeed: number;
  reason: string;
}

export interface TrackAISetup {
  label: string;
  dragMul: number; // <1.0 = lower drag (faster straights), >1.0 = higher drag
  gripMul: number; // >1.0 = higher aero grip (faster corners)
  paceCornerMul: number;
  ersStraightBias: number;
}

const TRACK_AI_SETUPS: Record<string, TrackAISetup> = {
  monza: { label: 'Low-Drag Monza', dragMul: 0.90, gripMul: 0.96, paceCornerMul: 1.0, ersStraightBias: 0.08 },
  spa: { label: 'Low-Drag Spa', dragMul: 0.93, gripMul: 1.01, paceCornerMul: 1.02, ersStraightBias: 0.08 },
  proving_ground: { label: 'Top-Speed Aero', dragMul: 0.91, gripMul: 1.02, paceCornerMul: 1.02, ersStraightBias: 0.05 },
  monaco: { label: 'Max-DF Monaco', dragMul: 1.09, gripMul: 1.09, paceCornerMul: 1.05, ersStraightBias: 0.16 },
  interlagos: { label: 'High-DF Interlagos', dragMul: 1.03, gripMul: 1.05, paceCornerMul: 1.03, ersStraightBias: 0.12 },
  suzuka: { label: 'High-DF Suzuka', dragMul: 1.02, gripMul: 1.06, paceCornerMul: 1.04, ersStraightBias: 0.12 },
  nurburgring: { label: 'High-DF GP', dragMul: 1.04, gripMul: 1.05, paceCornerMul: 1.03, ersStraightBias: 0.12 },
  silverstone: { label: 'Balanced Fast Aero', dragMul: 0.97, gripMul: 1.03, paceCornerMul: 1.03, ersStraightBias: 0.10 },
  nordschleife: { label: 'Endurance Balanced', dragMul: 0.96, gripMul: 1.04, paceCornerMul: 1.02, ersStraightBias: 0.14 },
  salt_flats_jump: { label: 'Apex Skyworks Hyper', dragMul: 0.89, gripMul: 1.04, paceCornerMul: 1.04, ersStraightBias: 0.05 },

};

const DEFAULT_AI_SETUP: TrackAISetup = {
  label: 'Balanced Aero',
  dragMul: 1.0,
  gripMul: 1.0,
  paceCornerMul: 1.0,
  ersStraightBias: 0.12,
};

export function getTrackAISetup(trackId: string): TrackAISetup {
  return TRACK_AI_SETUPS[trackId] ?? DEFAULT_AI_SETUP;
}

export interface PlayerInputState {
  throttleHeld: boolean;
  brakeHeld: boolean;
  reverseHeld: boolean;
  leftHeld: boolean;
  rightHeld: boolean;
  drsHeld: boolean;
  ersHeld: boolean;
  lookBackHeld: boolean;
  mouseSteer: number | null; // -1..1 when mouse mode enabled
}

// Reusable temp sample to avoid allocations in 120Hz loop
const _sample: TrackSample = {
  x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 1, nx: 1, ny: 0, nz: 0,
  curvature: 0, bank: 0, width: 14, s: 0, dist: 0,
};
const _sampleAhead: TrackSample = {
  x: 0, y: 0, z: 0, tx: 0, ty: 0, tz: 1, nx: 1, ny: 0, nz: 0,
  curvature: 0, bank: 0, width: 14, s: 0, dist: 0,
};
const _closestOut = { s: 0, lateral: 0, idx: 0, distSq: 0 };

const makeSurfaceHit = (): AnalyticalSurfaceHit => ({
  y: 0,
  splineY: 0,
  nx: 0,
  ny: 1,
  nz: 0,
  s: 0,
  ribbonLat: 0,
  bank: 0,
  nearEdge: false,
  offTrack: false,
  onRampOrCrest: false,
});

// Preallocated zero-GC scratch hits for 6-point hybrid analytical + swept ground solver
const _surfC = makeSurfaceHit();
const _surfFL = makeSurfaceHit();
const _surfFR = makeSurfaceHit();
const _surfRL = makeSurfaceHit();
const _surfRR = makeSurfaceHit();
const _surfFW = makeSurfaceHit();
const _surfRD = makeSurfaceHit();
const _surfSweep = makeSurfaceHit();

function pacejkaLateral(slipAngleRad: number, peakMu: number): number {
  const B = 8.4;
  const C = 1.48;
  const E = -0.18;
  const bx = B * slipAngleRad;
  return peakMu * Math.sin(C * Math.atan(bx - E * (bx - Math.atan(bx))));
}

export function updateProgressiveControls(
  car: CarState,
  input: PlayerInputState,
  settings: ControlSettings,
  dt: number,
  gamepadIndex: 0 | 1 = 0
): void {
  let gpSteer: number | null = null;
  let gpThrottle: number | null = null;
  let gpBrake: number | null = null;
  if (settings.inputMode === 'gamepad' && typeof navigator !== 'undefined' && navigator.getGamepads) {
    const pads = navigator.getGamepads();
    const gp = pads[gamepadIndex] ?? (gamepadIndex === 0 ? pads[0] : null);
    if (gp) {
      const dead = (v: number) => (Math.abs(v) < 0.08 ? 0 : Math.sign(v) * ((Math.abs(v) - 0.08) / 0.92));
      gpSteer = -dead(gp.axes[0] ?? 0);
      gpThrottle = gp.buttons[7]?.value ?? 0;
      gpBrake = gp.buttons[6]?.value ?? 0;
    }
  }

  const speedKmh = Math.abs(car.speed) * 3.6;

  // --- Truly Progressive Humanized Steering (keyboard, mouse, gamepad) ---
  const steerLinearity = Math.max(1.0, Math.min(3.0, settings.steeringLinearity ?? 1.5));
  const baseMaxLockDeg = Math.max(12, Math.min(32, settings.steeringMaxAngleDeg ?? 21));
  const baseMaxLockRad = (baseMaxLockDeg * Math.PI) / 180;

  if (gpSteer !== null) {
    car.steerRaw += (gpSteer - car.steerRaw) * Math.min(1, dt * 13);
  } else if (settings.inputMode === 'mouse' && input.mouseSteer !== null) {
    const target = Math.max(-1, Math.min(1, -input.mouseSteer * settings.steeringSensitivity));
    car.steerRaw += (target - car.steerRaw) * Math.min(1, dt * 14);
  } else {
    const target = (input.leftHeld ? 1 : 0) - (input.rightHeld ? 1 : 0);
    if (target !== 0) {
      const counter = Math.sign(target) !== Math.sign(car.steerRaw) && Math.abs(car.steerRaw) > 0.04;
      const absR = Math.abs(car.steerRaw);
      // Respect user's attack rate directly (gentle micro-corrections on tap, full sweep on hold)
      const speedMod = 1.0 - Math.min(0.45, (speedKmh / 350) * (0.18 + settings.speedSensitiveSteer * 0.27));
      // Progressive S-curve: crisp micro-corrections on keyboard taps, smooth sweep on hold
      const rampShape = counter ? 2.25 : 0.56 + 0.96 * Math.pow(absR, 0.72);
      const rate = Math.max(0.8, settings.steeringAttackRate) * speedMod * rampShape;
      if (target > car.steerRaw) {
        car.steerRaw = Math.min(target, car.steerRaw + rate * dt);
      } else {
        car.steerRaw = Math.max(target, car.steerRaw - rate * dt);
      }
    } else {
      const casterBoost = 1.0 + Math.min(0.85, speedKmh / 195);
      const ret = Math.max(1.8, settings.steeringReturnRate) * casterBoost * dt;
      if (car.steerRaw > 0) car.steerRaw = Math.max(0, car.steerRaw - ret);
      else if (car.steerRaw < 0) car.steerRaw = Math.min(0, car.steerRaw + ret);
    }
  }

  // Authentic speed-sensitive steering lock scaled by user's Max Wheel Lock & Speed-Sensitive slider
  const highSpeedFloorDeg = 3.4 + (1 - settings.speedSensitiveSteer) * 7.6; // 3.4° (high assist) .. 11° (low assist)
  const highSpeedFloorRad = (highSpeedFloorDeg * Math.PI) / 180;
  const falloffSpeed = 54 + (1 - settings.speedSensitiveSteer) * 58;
  const speedRatio = 1 / (1 + Math.pow(speedKmh / falloffSpeed, 1.46));
  const rawMaxRad = highSpeedFloorRad + (baseMaxLockRad - highSpeedFloorRad) * speedRatio;
  const maxSteerRad = Math.min(0.58, rawMaxRad * settings.steeringSensitivity);

  // Progressive curve: higher steeringLinearity gives ultra-fine center control
  const shapedSteer = Math.sign(car.steerRaw) * Math.pow(Math.abs(car.steerRaw), steerLinearity);
  const desiredSteerAngle = shapedSteer * maxSteerRad;
  const rackResponse = settings.inputMode === 'keyboard' ? 15.5 : 19.5;
  car.steerAngle += (desiredSteerAngle - car.steerAngle) * Math.min(1, dt * rackResponse);

  // --- Progressive Throttle & Reverse (Down Arrow) ---
  const wantsReverse = input.reverseHeld && !input.throttleHeld;
  if (gpThrottle !== null && (gpThrottle > 0.02 || (!input.throttleHeld && !wantsReverse))) {
    car.throttleRaw = gpThrottle;
  } else {
    const tTarget = input.throttleHeld || wantsReverse ? 1 : 0;
    if (tTarget > car.throttleRaw) {
      const build = Math.max(8.5, settings.throttleAttackRate) * (0.78 + 0.55 * car.throttleRaw);
      car.throttleRaw = Math.min(1, car.throttleRaw + build * dt);
      if (car.throttleRaw >= 0.992) car.throttleRaw = 1;
    } else if (tTarget < car.throttleRaw) {
      car.throttleRaw = Math.max(0, car.throttleRaw - 10.5 * dt);
    }
  }
  car.throttleActual =
    car.throttleRaw >= 0.995
      ? 1
      : Math.pow(car.throttleRaw, Math.max(0.8, Math.min(1.8, settings.throttleProgression)));

  const brakingBeforeReverse = wantsReverse && car.speed > 0.8;

  // --- Progressive Brake (Space) ---
  if (gpBrake !== null) {
    car.brakeRaw = gpBrake;
  } else {
    const bTarget = input.brakeHeld || brakingBeforeReverse ? 1 : 0;
    if (bTarget > car.brakeRaw) {
      car.brakeRaw = Math.min(1, car.brakeRaw + Math.max(6.5, settings.brakeAttackRate) * dt);
    } else {
      car.brakeRaw = Math.max(0, car.brakeRaw - 14.0 * dt);
    }
  }
  car.brakeActual = Math.pow(car.brakeRaw, Math.max(0.8, Math.min(1.8, settings.brakeProgression)));

  // Auto-engage Reverse gear (-1) when holding Down Arrow near standstill
  if ((car.isPlayer || car.isPlayer2) && settings.gearbox === 'auto') {
    if (wantsReverse && car.speed <= 0.8) {
      car.gear = -1;
    } else if (!wantsReverse && car.gear === -1) {
      car.gear = 1;
    }
  }

  car.drsRequested = input.drsHeld;
  car.ersActive = input.ersHeld && car.ersCharge > 0.02 && car.throttleActual > 0.25 && !car.pitLimiter;
}

export function difficultyToAiLevel(diff: RaceConfig['aiDifficulty']): number {
  if (diff === 'rookie') return 55;
  if (diff === 'club') return 75;
  if (diff === 'pro') return 92;
  return 104;
}

export function aiLevelToPaceScale(level: number): number {
  const clamped = Math.max(0, Math.min(110, level));
  // Strict fair curve (never exceeds 1.0 physical limit!):
  // 0 -> 0.72, 55 -> 0.86, 75 -> 0.91, 92 -> 0.955, 100 -> 0.975, 110 -> 1.00
  return 0.72 + (clamped / 110) * 0.28;
}

/**
 * Symmetric equal-spec wet/dry tire compound grip curve shared identically by player and AI.
 * Slicks drop off steeply in standing water; Inters excel on damp/drying lines; Full Wets dominate heavy rain.
 */
export function computeTireWeatherGrip(compound: TireCompound, wetness: number): number {
  const w = Math.max(0, Math.min(1, wetness));
  if (compound === 'wet') {
    if (w >= 0.6) return 1.04 + (w - 0.6) * 0.1; // 1.04..1.08 in heavy rain
    if (w >= 0.25) return 0.90 + ((w - 0.25) / 0.35) * 0.14; // 0.90..1.04 damp
    return 0.76 + (w / 0.25) * 0.14; // 0.76..0.90 dry overheating penalty
  }
  if (compound === 'inter') {
    if (w >= 0.18 && w <= 0.68) {
      const peak = 1 - Math.abs(w - 0.43) / 0.25;
      return 0.99 + Math.max(0, peak) * 0.05; // up to 1.04 on damp/drying track
    }
    if (w < 0.18) return 0.92 + (w / 0.18) * 0.07; // 0.92..0.99 drying
    return 0.99 - ((w - 0.68) / 0.32) * 0.11; // 0.99..0.88 heavy rain
  }
  // Slicks (soft / medium / hard): full dry grip, strong hydroplane loss in wet
  if (w <= 0.08) return 1.0;
  if (w <= 0.35) return 1.0 - ((w - 0.08) / 0.27) * 0.16; // 1.00..0.84
  return 0.84 - ((w - 0.35) / 0.65) * 0.26; // 0.84..0.58
}

export function updateAIControls(
  car: CarState,
  allCars: CarState[],
  track: TrackData,
  raceConfig: RaceConfig,
  dt: number
): void {
  const n = track.sampleCount;
  const idx = car.trackIdx;
  const aiLevel =
    typeof raceConfig.aiLevel === 'number'
      ? Math.max(0, Math.min(110, raceConfig.aiLevel))
      : difficultyToAiLevel(raceConfig.aiDifficulty);
  const diffScale = aiLevelToPaceScale(aiLevel);
  const aiPack = track.def.aiPack;
  const trackPaceMul = aiPack?.paceMul ?? 1.0;
  const trackAggression = aiPack?.aggression ?? 0.75;
  const trackErrorRate = aiPack?.errorRate ?? 0.012;
  const driverScale = 1.0 + car.driver.skillOffset * 1.18;
  const halfW = track.def.width * 0.5;
  const safeMaxOff = halfW * (raceConfig.fiaRules ? 0.72 : track.hasGravel() ? 0.80 : 0.75);

  // Lazy-init tiny zero-allocation micro-RL weights & strategy plan
  if (car.rlBrakeBias === undefined) car.rlBrakeBias = 0;
  if (car.rlThrottleBias === undefined) car.rlThrottleBias = 0;
  if (car.rlErsSave === undefined) car.rlErsSave = 0;
  if (car.rlAggression === undefined) car.rlAggression = trackAggression;
  if (car.rlTimer === undefined) car.rlTimer = 1.5 + (car.index % 7) * 0.28;
  if (car.rlRefProgress === undefined) car.rlRefProgress = car.totalProgress;
  if (car.rlIncidentPenalty === undefined) car.rlIncidentPenalty = 0;
  if (car.aiStopPlan === undefined) {
    const preferred = aiPack?.preferredStops ?? 1;
    car.aiStopPlan = raceConfig.laps >= 10 && (preferred === 2 || car.index % 3 === 0) ? 2 : 1;
  }
  if (car.aiPitWearTarget === undefined) {
    // Undercut/overcut stagger across grid so pack never stacks on the exact same lap
    const stagger = ((car.index % 5) - 2) * 0.032;
    car.aiPitWearTarget = (car.aiStopPlan === 2 ? 0.52 : 0.36) + stagger;
  }
  if (car.aiReliabilityLoss === undefined) car.aiReliabilityLoss = 0;

  // Weather adaptation (symmetric with player grip model)
  const isRain = raceConfig.weather === 'rain';
  const isOvercast = raceConfig.weather === 'overcast';
  const weatherPaceMul = isRain ? 0.905 : isOvercast ? 0.985 : 1.0;

  // Compact online Micro-RL update every ~2.6s (literally ~10 scalar ops per car)
  car.rlTimer -= dt;
  if (car.rlTimer <= 0 && !car.pitStopped && !car.finished) {
    car.rlTimer = 2.4 + (car.index % 5) * 0.14;
    const progressDelta = car.totalProgress - car.rlRefProgress;
    car.rlRefProgress = car.totalProgress;
    const offTrackNow = !car.inPitLane && Math.abs(car.lateral) > halfW + 0.5 ? 1 : 0;
    const slipCost = Math.max(0, car.slipMag - 0.55) * 0.6;
    const reward = progressDelta * 36 - offTrackNow * 0.45 - slipCost - (car.rlIncidentPenalty ?? 0);
    car.rlIncidentPenalty = 0;

    // Clipped lightweight policy step (tiny bounds prevent unstable runaway)
    const lr = 0.015;
    if (reward < -0.08 || offTrackNow > 0 || slipCost > 0.12) {
      car.rlBrakeBias = Math.max(-0.08, Math.min(0.08, car.rlBrakeBias - lr * 1.4));
      car.rlThrottleBias = Math.max(-0.06, Math.min(0.06, car.rlThrottleBias - lr));
      car.rlErsSave = Math.max(-0.06, Math.min(0.14, car.rlErsSave + lr * 0.5));
    } else if (reward > 0.12) {
      car.rlBrakeBias = Math.max(-0.08, Math.min(0.08, car.rlBrakeBias + lr * 0.6));
      car.rlThrottleBias = Math.max(-0.06, Math.min(0.06, car.rlThrottleBias + lr * 0.8));
      car.rlErsSave = Math.max(-0.06, Math.min(0.14, car.rlErsSave - lr * 0.3));
    }

    // Occasional realistic lockup/wide error or tiny reliability derate on longer races
    if (
      trackErrorRate > 0 &&
      car.speed > 26 &&
      car.lap >= 1 &&
      (!car.aiErrorTimer || car.aiErrorTimer <= 0)
    ) {
      const skillFactor = Math.max(0.25, 1.35 - aiLevel / 110 - car.driver.skillOffset * 4);
      const wearPressure = car.tireWear < 0.45 ? 1.85 : 1.0;
      const rainPressure = isRain ? 1.55 : 1.0;
      const chance = trackErrorRate * 0.085 * skillFactor * wearPressure * rainPressure;
      if (Math.random() < chance) {
        car.aiErrorTimer = 0.55 + Math.random() * 0.65;
        car.aiMistakeOffset = (Math.random() < 0.5 ? -1 : 1) * (1.2 + Math.random() * 1.1);
      }
      // Subtle rare mechanical reliability drop (recovers partially after pit stop)
      if (raceConfig.laps >= 10 && car.aiReliabilityLoss === 0 && Math.random() < 0.0018) {
        car.aiReliabilityLoss = 0.035 + Math.random() * 0.03;
      }
    }
  }
  if (car.aiErrorTimer && car.aiErrorTimer > 0) {
    car.aiErrorTimer = Math.max(0, car.aiErrorTimer - dt);
    if (car.aiErrorTimer === 0) car.aiMistakeOffset = 0;
  }

  const setup = getTrackAISetup(track.def.id);
  car.aiSetupDragMul = setup.dragMul;
  car.aiSetupGripMul = setup.gripMul;
  car.aiSetupLabel = setup.label;

  // ---------------------------------------------------------------------------
  // AI Goal Hierarchy (strict priority order, zero allocations):
  //   1. Win: push hardest for P1 / defend the lead decisively
  //   2. Better Position: hunt down and cleanly overtake cars ahead
  //   3. Avoid Crashes & Finish: predictive braking, leave room, survive worn tires
  // ---------------------------------------------------------------------------
  let aheadCount = 0;
  let leaderProgress = car.totalProgress;
  let nextAheadGapM = Infinity;
  for (let i = 0; i < allCars.length; i++) {
    const other = allCars[i];
    if (other === car || other.finished) continue;
    if (other.totalProgress > car.totalProgress) {
      aheadCount++;
      if (other.totalProgress > leaderProgress) leaderProgress = other.totalProgress;
      const gapM = (other.totalProgress - car.totalProgress) * track.totalLength;
      if (gapM > 0 && gapM < nextAheadGapM) nextAheadGapM = gapM;
    }
  }
  const rank = aheadCount + 1;
  const gapToLeaderM = Math.max(0, (leaderProgress - car.totalProgress) * track.totalLength);
  const goalWin = rank === 1 || (rank <= 3 && gapToLeaderM < 120);
  const goalBetterPos = !goalWin && nextAheadGapM < 95;
  const goalFinishSafe = car.tireWear < 0.34 || isRain;

  const isQualifying = raceConfig.sessionMode === 'qualifying';
  const absCurv = Math.abs(track.curvature[(idx + 4) % n]);
  const nextCurvHeavy = Math.abs(track.curvature[(idx + 14) % n]);
  const isCorner = absCurv > 0.0024 || nextCurvHeavy > 0.005;
  const cornerTireMul = isCorner
    ? Math.min(1.0, 0.95 + 0.05 * TIRE_SPECS[car.tire].peakGrip * (0.88 + 0.12 * car.tireWear))
    : 1.0;
  const qualiPush = isQualifying ? 1.015 : 1.0;
  const goalPaceMul = goalWin ? 1.014 : goalBetterPos ? 1.008 : 1.0;
  const survivalCornerCap = goalFinishSafe && isCorner ? (isRain ? 0.96 : 0.975) : 1.0;
  const rlPaceBias = 1 + (car.rlBrakeBias ?? 0) * 0.35 + (car.rlThrottleBias ?? 0) * 0.25;
  const errorSlow = car.aiErrorTimer && car.aiErrorTimer > 0 ? 0.91 : 1.0;
  const reliabMul = 1 - (car.aiReliabilityLoss ?? 0);
  // Hard cap at 1.0 so AI driving target never asks for superhuman speed above shared physics
  const paceMul = Math.min(
    1.0,
    diffScale *
      Math.min(1.0, trackPaceMul) *
      Math.min(1.015, driverScale) *
      cornerTireMul *
      qualiPush *
      goalPaceMul *
      survivalCornerCap *
      weatherPaceMul *
      rlPaceBias *
      errorSlow *
      reliabMul
  );

  const spd = Math.abs(car.speed);
  const lineLookSamples = Math.max(5, Math.min(13, Math.round(5 + spd * 0.072)));
  const lineIdx = (idx + lineLookSamples) % n;
  const baseLine = Math.max(-safeMaxOff, Math.min(safeMaxOff, track.aiLineOffset[lineIdx] + car.aiMistakeOffset));
  let desiredOffset = Math.max(-safeMaxOff, Math.min(safeMaxOff, baseLine));

  // Target upcoming turbo boost pads on circuits that feature them
  const pads = track.def.boostPads;
  if (pads && pads.length > 0 && !car.pitRequested) {
    for (let pIdx = 0; pIdx < pads.length; pIdx++) {
      const pad = pads[pIdx];
      const distS = forwardWrapDist(car.s, pad.s);
      if (distS > 0 && distS < 0.028) {
        desiredOffset = Math.max(-safeMaxOff, Math.min(safeMaxOff, pad.lateral));
        break;
      }
    }
  }

  let attackingClose = false;
  let defendingClose = false;
  let yieldingBlueFlag = false;
  let sideBySideRoom = false;
  let drsTrainTow = false;
  let collisionAvoidSpeedCap = Infinity;
  let leftClear = true;
  let rightClear = true;

  // Goal 3 (Avoid Crashes & Finish): Predictive time-to-collision braking & flank awareness
  for (let i = 0; i < allCars.length; i++) {
    const other = allCars[i];
    if (other === car || other.pitStopped || other.finished) continue;
    const dx = other.x - car.x;
    const dz = other.z - car.z;
    if (dx * dx + dz * dz > 44 * 44) continue;
    const ahead = forwardWrapDist(car.s, other.s) * track.totalLength;
    const behind = forwardWrapDist(other.s, car.s) * track.totalLength;
    const latDelta = other.lateral - car.lateral;
    const absLat = Math.abs(latDelta);

    // Track if overtaking lanes left/right are occupied before changing lines
    if ((ahead >= 0 && ahead < 13.5) || (behind >= 0 && behind < 8.5)) {
      if (latDelta > 1.2 && latDelta < 4.6) rightClear = false;
      if (latDelta < -1.2 && latDelta > -4.6) leftClear = false;
    }

    if (ahead > 1.8 && ahead < 34 && absLat < 2.85) {
      const closing = car.speed - other.speed;
      const safeDist = 4.6 + Math.max(0, closing) * (isCorner || isRain ? 1.05 : 0.82);
      if (closing > 0.6 && ahead < safeDist + 10) {
        const ttc = Math.max(0.05, (ahead - 3.8) / closing);
        if (ttc < 1.45 || ahead < 11.5) {
          const margin = ahead < 8.5 ? 6.4 : ahead < 14 ? 3.2 : 1.1;
          const safeCap = Math.max(6, other.speed - margin);
          if (safeCap < collisionAvoidSpeedCap) collisionAvoidSpeedCap = safeCap;
        }
      } else if (ahead < 8.8 && car.speed >= other.speed - 0.5) {
        const safeCap = Math.max(6, other.speed - 3.2);
        if (safeCap < collisionAvoidSpeedCap) collisionAvoidSpeedCap = safeCap;
      }
    }
  }

  car.aiLaneTimer -= dt;
  if (car.aiLaneTimer <= 0) {
    car.aiLaneTimer = 0.12 + Math.random() * 0.08;
    let override = false;
    let closestThreatDist = Infinity;

    for (let i = 0; i < allCars.length; i++) {
      const other = allCars[i];
      if (other === car || other.pitStopped || other.finished) continue;
      const dx = other.x - car.x;
      const dz = other.z - car.z;
      if (dx * dx + dz * dz > 76 * 76) continue;
      const ahead = forwardWrapDist(car.s, other.s) * track.totalLength;
      const behind = forwardWrapDist(other.s, car.s) * track.totalLength;
      const latGap = other.lateral - car.lateral;

      // Blue flag yielding for faster lapping car (Goal 3: avoid crash & finish cleanly)
      if (
        behind > 4 &&
        behind < 55 &&
        other.totalProgress - car.totalProgress > 0.72 &&
        other.speed > car.speed + 2.4
      ) {
        const yieldSide = car.lateral >= 0 ? 1 : -1;
        car.aiTargetOffset = yieldSide * Math.min(safeMaxOff, halfW * 0.68);
        yieldingBlueFlag = true;
        override = true;
        break;
      }

      // Wheel-to-wheel side-by-side courtesy — always leave a full car width to avoid contact
      if ((ahead <= 8.2 && ahead >= 0) || (behind <= 8.2 && behind >= 0)) {
        if (Math.abs(latGap) < 4.7) {
          const pushSign = latGap >= 0 ? -1 : 1;
          car.aiTargetOffset = Math.max(
            -safeMaxOff,
            Math.min(safeMaxOff, other.lateral + pushSign * 3.65)
          );
          sideBySideRoom = true;
          override = true;
          break;
        }
      }

      // Goal 1 (Win) & Goal 2 (Better Position): Clean slipstream tow & decisive overtake
      if (ahead > 7.5 && ahead < 78 && ahead < closestThreatDist && Math.abs(latGap) < 6.8) {
        const closingRate = car.speed - other.speed;
        closestThreatDist = ahead;
        attackingClose = true;
        if (ahead > 24 && absCurv < 0.0046 && closingRate < (goalWin ? 8.2 : 6.8)) {
          // Sit cleanly in slipstream tow to build speed for a pass
          drsTrainTow = true;
          car.aiTargetOffset = Math.max(-safeMaxOff, Math.min(safeMaxOff, other.lateral));
        } else {
          // Only pull out into a clear lane so we never swerve into an adjacent car
          const nextCurv = track.curvature[(idx + 16) % n];
          const insideBias =
            Math.abs(nextCurv) > 0.003 && (goalWin || (car.rlAggression ?? 0.75) > 0.62)
              ? -Math.sign(nextCurv)
              : 0;
          const roomLeft = other.lateral - -safeMaxOff;
          const roomRight = safeMaxOff - other.lateral;
          const canGoRight = rightClear && roomRight > 3.5;
          const canGoLeft = leftClear && roomLeft > 3.5;
          let passSign = 0;
          if (insideBias > 0 && canGoRight) passSign = 1;
          else if (insideBias < 0 && canGoLeft) passSign = -1;
          else if (canGoRight && canGoLeft) passSign = roomRight >= roomLeft ? 1 : -1;
          else if (canGoRight) passSign = 1;
          else if (canGoLeft) passSign = -1;

          if (passSign !== 0) {
            car.aiTargetOffset = Math.max(
              -safeMaxOff,
              Math.min(safeMaxOff, other.lateral + passSign * 4.0)
            );
          } else {
            // Both flanks blocked — tuck behind safely and let forward TTC braking protect the nose
            car.aiTargetOffset = Math.max(-safeMaxOff, Math.min(safeMaxOff, other.lateral));
          }
        }
        override = true;
      }

      // Goal 1 (Win): Defend lead/position cleanly on inside without late weaving
      if (
        !override &&
        behind > 9.5 &&
        behind < (goalWin ? 46 : 36) &&
        Math.abs(latGap) < 6.5 &&
        other.speed > car.speed - (goalWin ? 3.2 : 2.2)
      ) {
        const nextCurv = track.curvature[(idx + 18) % n];
        if (Math.abs(nextCurv) > 0.0032) {
          const insideSide = -Math.sign(nextCurv);
          car.aiTargetOffset = insideSide * Math.min(safeMaxOff, halfW * 0.48);
        } else {
          car.aiTargetOffset = Math.max(
            -safeMaxOff,
            Math.min(safeMaxOff, other.lateral * (goalWin ? 0.64 : 0.56))
          );
        }
        defendingClose = true;
        override = true;
      }
    }

    if (!override) {
      car.aiTargetOffset = desiredOffset;
    }
  } else if (car.aiTargetOffset === 0 && Math.abs(desiredOffset) > 0.2) {
    car.aiTargetOffset = desiredOffset;
  }

  const tacticalBlend =
    sideBySideRoom || yieldingBlueFlag ? 0.96 : attackingClose || defendingClose ? 0.90 : 0.72;
  const blendOffset = car.aiTargetOffset * tacticalBlend + desiredOffset * (1 - tacticalBlend);

  // Smart 1-stop / 2-stop pit windows & compound selection (reacts to weather & undercut stagger)
  const stopsNeeded = car.aiStopPlan ?? 1;
  const localLineWet = track.lineWetness[idx] ?? 0;
  const onWetCompound = car.tire === 'inter' || car.tire === 'wet';
  const needWeatherStop =
    raceConfig.laps >= 3 &&
    ((isRain && localLineWet >= 0.62 && car.tire !== 'wet') ||
      (isOvercast && localLineWet >= 0.22 && localLineWet < 0.62 && car.tire !== 'inter') ||
      (!isRain && localLineWet < 0.12 && onWetCompound));
  if (
    !isQualifying &&
    raceConfig.sessionMode !== 'practice' &&
    !car.pitRequested &&
    car.lap < raceConfig.laps &&
    (needWeatherStop ||
      (raceConfig.laps >= 5 &&
        car.pitStopCount < stopsNeeded &&
        car.tireWear < (car.aiPitWearTarget ?? 0.36)))
  ) {
    car.pitRequested = true;
    const lapsLeft = raceConfig.laps - car.lap;
    if (isRain && localLineWet >= 0.58) {
      car.pitNextTire = 'wet';
    } else if (localLineWet >= 0.18) {
      car.pitNextTire = 'inter';
    } else if (lapsLeft <= 3) {
      car.pitNextTire = 'soft';
    } else if (car.tire === 'soft') {
      car.pitNextTire = lapsLeft >= 6 ? 'hard' : 'medium';
    } else {
      car.pitNextTire = 'medium';
    }
  }

  let targetLat = blendOffset;
  const isOffTrack = !car.inPitLane && Math.abs(car.lateral) > halfW + 1.1;
  if (isOffTrack) {
    targetLat = Math.sign(car.lateral) * halfW * 0.32;
  } else if (car.pitRequested && track.isPitActive[idx]) {
    targetLat = track.pitOffset[idx];
    car.pitLimiter = true;
  } else if (!car.inPitLane) {
    car.pitLimiter = false;
  }

  const lookDist = isOffTrack
    ? Math.max(8, Math.min(18, 6.5 + spd * 0.18))
    : Math.max(10.5, Math.min(38, 8.2 + spd * 0.3));
  const lookS = track.wrapS(car.s + lookDist / track.totalLength);
  track.sampleAtS(lookS, _sampleAhead);

  const tx = _sampleAhead.x + _sampleAhead.nx * targetLat;
  const tz = _sampleAhead.z + _sampleAhead.nz * targetLat;
  const dx = tx - car.x;
  const dz = tz - car.z;
  const desiredYaw = Math.atan2(dx, dz);
  let yawErr = desiredYaw - car.yaw;
  while (yawErr > Math.PI) yawErr -= Math.PI * 2;
  while (yawErr < -Math.PI) yawErr += Math.PI * 2;

  const speedKmh = spd * 3.6;
  const aiMaxLock = Math.min(0.4, 0.04 + 0.35 / (1 + Math.pow(speedKmh / 68, 1.44)));
  const steerGain = isOffTrack ? 4.0 : isCorner ? 3.8 : 3.25;
  const steerCmd = Math.max(-1, Math.min(1, yawErr * steerGain));
  car.steerRaw += (steerCmd - car.steerRaw) * Math.min(1, dt * 18);
  car.steerAngle = car.steerRaw * aiMaxLock;

  // Multi-point forward speed horizon adjusted for wet weather & RL braking confidence
  const brakeLookExtra = isRain ? 4 : 0;
  const speedIdxNow = (idx + 2) % n;
  const speedIdxMid = (idx + 6 + brakeLookExtra) % n;
  const speedIdxFar = (idx + 11 + brakeLookExtra) % n;
  const speedIdxVeryFar = (idx + 17 + brakeLookExtra) % n;
  let targetSpeed =
    Math.min(
      track.aiSpeedProfile[speedIdxNow],
      track.aiSpeedProfile[speedIdxMid],
      track.aiSpeedProfile[speedIdxFar] * 1.05,
      track.aiSpeedProfile[speedIdxVeryFar] * 1.14
    ) * paceMul;

  if (car.drsActive || (car.drsOpenFrac ?? 0) > 0.05) {
    targetSpeed *= 1 + 0.05 * (car.drsOpenFrac ?? (car.drsActive ? 1 : 0));
  }
  if ((car.boostTimer ?? 0) > 0) targetSpeed *= 1.16;
  if (car.slipstreamFactor > 0.07 || drsTrainTow) targetSpeed *= 1.036;
  if (attackingClose && !isCorner && collisionAvoidSpeedCap === Infinity) targetSpeed *= 1.018;
  if (yieldingBlueFlag) targetSpeed *= 0.84;
  if (isOffTrack) targetSpeed = Math.min(targetSpeed, 34);
  if (collisionAvoidSpeedCap < targetSpeed) targetSpeed = collisionAvoidSpeedCap;
  targetSpeed = Math.min(targetSpeed, PHYSICS_SPEC.MAX_SPEED_MS);

  if (car.inPitLane && car.pitLimiter) {
    targetSpeed = Math.min(targetSpeed, 21.8);
  }

  const speedErr = targetSpeed - car.speed;
  if (speedErr >= -0.25 || spd < 12) {
    const exitCap =
      Math.abs(car.steerRaw) > 0.62 && spd > 22
        ? isRain
          ? 0.74
          : 0.90
        : 1.0;
    car.throttleActual += (exitCap - car.throttleActual) * Math.min(1, dt * 16);
    car.brakeActual = 0;
  } else if (speedErr > -2.4) {
    const partial = Math.max(0.32, 0.92 + speedErr * 0.25);
    car.throttleActual += (partial - car.throttleActual) * Math.min(1, dt * 15);
    car.brakeActual = 0;
  } else {
    car.throttleActual = 0;
    // Trail-brake cleanly without ABS lockup
    const steerBrakeScale = Math.abs(car.steerRaw) > 0.45 ? 0.82 : 1.0;
    const brakeWant = Math.min(isRain ? 0.86 : 0.94, (-speedErr) * (isRain ? 0.34 : 0.44) * steerBrakeScale);
    car.brakeActual += (brakeWant - car.brakeActual) * Math.min(1, dt * 22);
  }
  car.throttleRaw = car.throttleActual;
  car.brakeRaw = car.brakeActual;

  // Active aero / DRS: deploy cleanly on straights, stow under heavy steering/braking/rain cornering
  car.drsRequested =
    car.drsAvailable &&
    !yieldingBlueFlag &&
    !isOffTrack &&
    car.throttleActual > 0.55 &&
    Math.abs(car.steerRaw) < (isRain ? 0.24 : 0.38);

  // Tactical ERS deployment: strong corner-exit punch & straight-line overtakes
  const exitBoostZone = !isCorner && spd > 28 && spd < 74;
  const ersThreshold = isQualifying
    ? 0.02
    : goalWin && (attackingClose || defendingClose || exitBoostZone)
      ? 0.02
      : attackingClose || defendingClose || goalBetterPos
        ? 0.04
        : Math.max(0.06, Math.min(0.36, setup.ersStraightBias + (car.rlErsSave ?? 0) + (isRain ? 0.08 : 0)));
  car.ersActive =
    car.ersCharge > ersThreshold &&
    !yieldingBlueFlag &&
    collisionAvoidSpeedCap === Infinity &&
    car.throttleActual > 0.68 &&
    Math.abs(car.steerRaw) < 0.28;
}

export function evaluateAerodynamics(cars: CarState[], track: TrackData, dt: number): void {
  const n = cars.length;
  for (let i = 0; i < n; i++) {
    const c = cars[i];
    let bestTow = 0;
    let bestTurb = 0;

    const fx = Math.sin(c.yaw);
    const fz = Math.cos(c.yaw);
    const rx = Math.cos(c.yaw);
    const rz = -Math.sin(c.yaw);

    for (let j = 0; j < n; j++) {
      if (i === j) continue;
      const lead = cars[j];
      if (lead.speed < 25) continue;

      const dx = lead.x - c.x;
      const dz = lead.z - c.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > 54 * 54 || dSq < 2.2 * 2.2) continue;

      const ahead = dx * fx + dz * fz;
      if (ahead < 4.5 || ahead > 52) continue;

      const latOffset = Math.abs(dx * rx + dz * rz);
      const wakeHalfWidth = 2.0 + (ahead / 52) * 2.4;
      if (latOffset > wakeHalfWidth) continue;

      const latWeight = 1 - latOffset / wakeHalfWidth;

      const towWeight = ahead < 10 ? (ahead - 4.5) / 5.5 : 1 - (ahead - 10) / 42;
      const tow = Math.max(0, towWeight * latWeight);
      if (tow > bestTow) bestTow = tow;

      if (ahead < 28) {
        const turb = Math.max(0, (1 - (ahead - 4.5) / 23.5) * latWeight);
        if (turb > bestTurb) bestTurb = turb;
      }
    }

    c.slipstreamFactor += (bestTow - c.slipstreamFactor) * Math.min(1, dt * 6);
    c.turbulenceFactor += (bestTurb - c.turbulenceFactor) * Math.min(1, dt * 6);

    if (c.slipstreamFactor > 0.14 && Math.abs(c.steerAngle) < 0.14) {
      c.aeroState = 'slipstream';
    } else if (c.turbulenceFactor > 0.18) {
      c.aeroState = 'turbulent';
    } else {
      c.aeroState = 'laminar';
    }

    c.buffetPhase += dt * (18 + c.turbulenceFactor * 16);
    c.drsZone = track.isDrsZone[c.trackIdx] === 1;
  }
}

export function stepCarPhysics(
  car: CarState,
  track: TrackData,
  settings: ControlSettings,
  raceConfig: RaceConfig,
  raceElapsed: number,
  drsEnabledByRace: boolean,
  isCountingDown: boolean,
  dt: number,
  weatherWetness?: number
): {
  hitWall: number;
  crossedLine: boolean;
  hitWallX?: number;
  hitWallY?: number;
  hitWallZ?: number;
  hitWallSpeed?: number;
  scrapeIntensity: number;
  scrapeX?: number;
  scrapeY?: number;
  scrapeZ?: number;
  boostTriggered?: boolean;
} {
  const result: {
    hitWall: number;
    crossedLine: boolean;
    hitWallX?: number;
    hitWallY?: number;
    hitWallZ?: number;
    hitWallSpeed?: number;
    scrapeIntensity: number;
    scrapeX?: number;
    scrapeY?: number;
    scrapeZ?: number;
    boostTriggered?: boolean;
  } = { hitWall: 0, crossedLine: false, scrapeIntensity: 0 };
  car.wallScrapeIntensity = 0;
  car.frontWheelLock = false;

  if (car.pitStopped) {
    car.vx = 0;
    car.vy = 0;
    car.vz = 0;
    car.speed = 0;
    car.measuredSpeedMs = 0;
    car._speedWinDist = 0;
    car._speedWinTime = 0;
    car._frontTireX = undefined;
    car.rpm = IDLE_RPM + 1200 + Math.sin(raceElapsed * 42) * 350;
    car.pitTimer += dt;
    if (car.pitTimer >= PHYSICS_SPEC.PIT_STOP_DURATION_SEC) {
      car.pitStopped = false;
      car.pitTimer = 0;
      car.tire = car.pitNextTire;
      car.tireWear = 1.0;
      car.tireTemp = TIRE_SPECS[car.tire].optimalTemp - 6;
      car.brakeHealth = 1.0;
      car.brakesFailed = false;
      car.pitStopCount++;
      car.mandatoryStopDone = true;
      car.pitRequested = false;
      car.lapPitted = true;
    }
    return result;
  }

  if (isCountingDown) {
    if ((car.isPlayer || car.isPlayer2) && car.throttleActual > 0.65 && !car.jumpStart) {
      car.jumpStart = true;
      car.penaltySec += 5;
    }
    car.vx = 0;
    car.vy = 0;
    car.vz = 0;
    car.speed = 0;
    car.measuredSpeedMs = 0;
    car.airborne = false;
    car._frontTireX = undefined;
    car._prevX = undefined;
    car._prevZ = undefined;
    car._prevYFL = undefined;
    car._prevYFR = undefined;
    car._prevYRL = undefined;
    car._prevYRR = undefined;
    car._prevYFW = undefined;
    car._prevYRD = undefined;
    car._suspPitchVel = 0;
    car._suspRollVel = 0;
    car._suspHeaveVel = 0;
    car._suspY = undefined;
    car.rpm = IDLE_RPM + car.throttleActual * 6800;
    car.gear = 1;
    return result;
  }

  const prevLat = car.lateral;
  const GRAVITY = 9.81;
  // Permanent real gravity acting on the car every single tick (grounded OR jumping OR falling!)
  car.vy = (car.vy ?? 0) - GRAVITY * dt;

  track.findClosest(car.x, car.z, car.s, _closestOut);
  car.prevS = car.s;
  car.s = _closestOut.s;
  car.lateral = _closestOut.lateral;
  car.trackIdx = _closestOut.idx;
  track.sampleAtS(car.s, _sample);

  const inPitSeg = track.isPitActive[car.trackIdx] === 1;
  const pitCenter = track.pitOffset[car.trackIdx];
  const wasInPitLane = car.inPitLane;
  car.inPitLane = inPitSeg && Math.abs(car.lateral - pitCenter) < 5.6;
  // Auto-engage 80 km/h limiter when entering pit lane if player requested a pit stop
  if (car.inPitLane && !wasInPitLane && car.pitRequested) {
    car.pitLimiter = true;
  }

  const halfW = track.def.width * 0.5;
  const kerbW = track.getKerbWidth();
  const hasGravel = track.hasGravel();
  const absLat = Math.abs(car.lateral);
  let surfaceGrip = 1.0;
  let surfaceDrag = 0.0;

  car.inTunnel = false;
  car.tunnelArc = undefined;
  car.tunnelArcVel = 0;
  car.inWindTunnel = false;
  car.windTunnelDragN = 0;

  const onKerbSide =
    car.lateral < 0 ? track.kerbLeft[car.trackIdx] === 1 : track.kerbRight[car.trackIdx] === 1;

  const wetness =
    typeof weatherWetness === 'number'
      ? Math.max(0, Math.min(1, weatherWetness))
      : raceConfig.weather === 'rain'
        ? 1.0
        : raceConfig.weather === 'overcast'
          ? 0.16
          : 0.0;

  if (car.inPitLane) {
    car.surface = 'pit';
  } else if (absLat <= halfW * 0.55) {
    car.surface = 'line';
  } else if (absLat <= halfW - 0.12) {
    car.surface = 'asphalt';
  } else if (onKerbSide && absLat <= halfW + kerbW + 0.15) {
    car.surface = 'kerb';
  } else if (!hasGravel) {
    // Street circuit asphalt runoff (e.g. Monaco)
    car.surface = 'asphalt';
  } else if (absLat <= halfW + kerbW + 1.8) {
    car.surface = 'grass';
  } else {
    car.surface = 'gravel';
  }

  const lineWet = track.lineWetness[car.trackIdx] ?? wetness;
  const hasWater = wetness > 0.005 || lineWet > 0.005;
  const localWetness = !hasWater
    ? 0
    : car.surface === 'line'
      ? lineWet
      : Math.min(1, lineWet * 1.35 + 0.12);

  const material = TERRAIN_MATERIALS[car.surface];
  surfaceGrip = resolveEffectiveTerrainGrip(
    material,
    localWetness,
    car.speed,
    track.getKerbGrip(),
    track.getGravelGrip()
  );
  if (car.surface === 'line') {
    const dynLineGrip = 1.0 + (track.rubberGrip[car.trackIdx] ?? 0) * 0.075;
    surfaceGrip *= dynLineGrip / material.gripMultiplier;
  }
  surfaceDrag =
    car.surface === 'gravel'
      ? track.getGravelDrag()
      : !hasGravel && absLat > halfW - 0.12 && !car.inPitLane && car.surface === 'asphalt'
        ? 0.35
        : material.rollingDrag;
  if (!hasGravel && absLat > halfW + kerbW + 0.15 && !car.inPitLane && car.surface === 'asphalt') {
    surfaceGrip *= 0.91;
  }

  // Trigger pit stop cleanly when pulling into the marked pit box
  if (car.inPitLane && !car.pitStopped && car.pitTimer === 0) {
    const dToBox = Math.abs(forwardWrapDist(car.s, track.def.pitBoxS) * track.totalLength);
    const dToBoxWrap = Math.abs(car.s - track.def.pitBoxS) * track.totalLength;
    const nearBox = dToBox < 16 || dToBoxWrap < 16;
    const readyToStop =
      (car.pitRequested && Math.abs(car.speed) < 36) ||
      ((car.isPlayer || car.isPlayer2) && Math.abs(car.speed) < 12.5 && !car.mandatoryStopDone);
    if (nearBox && readyToStop) {
      car.pitStopped = true;
      car.pitTimer = 0.001;
      return result;
    }
  }

  if (raceConfig.fiaRules && car.inPitLane && car.speed * 3.6 > 86 && !car.pitSpeedPenalized) {
    car.pitSpeedPenalized = true;
    car.penaltySec += 5;
  }
  if (!car.inPitLane) {
    car.pitSpeedPenalized = false;
  }

  const isHuman = Boolean(car.isPlayer || car.isPlayer2);
  const isTestTrack = Boolean(raceConfig.isTestingGround);
  if (isHuman) {
    // 100% manual DRS control for players: only opens or closes when toggled by the player
    car.drsAvailable = true;
    car.drsActive = car.drsRequested;
  } else {
    car.drsAvailable = isTestTrack ? true : drsEnabledByRace && car.drsZone;
    car.drsActive =
      car.drsAvailable &&
      car.drsRequested &&
      car.throttleActual > 0.35 &&
      car.brakeActual < 0.15;
  }

  const mass = PHYSICS_SPEC.CAR_BASE_MASS_KG + car.fuelKg;
  if (car.throttleActual > 0.2 && car.speed > 10) {
    car.fuelKg = Math.max(2, car.fuelKg - 0.042 * car.throttleActual * dt);
  }

  const fx = Math.sin(car.yaw);
  const fz = Math.cos(car.yaw);
  const rx = Math.cos(car.yaw);
  const rz = -Math.sin(car.yaw);

  let vLong = car.vx * fx + car.vz * fz;
  let vLat = car.vx * rx + car.vz * rz;

  const tSpec = TIRE_SPECS[car.tire];
  const wearFactor = 0.72 + 0.28 * Math.pow(car.tireWear, 0.75);
  const tempDiff = Math.abs(car.tireTemp - tSpec.optimalTemp);
  const thermalFactor = Math.max(0.84, 1 - Math.max(0, tempDiff - 14) * 0.0045);

  if (car.stewardCooldown && car.stewardCooldown > 0) {
    car.stewardCooldown = Math.max(0, car.stewardCooldown - dt);
  }
  // Smooth aerodynamic DRS ramp (gentle progressive open & brisk smooth close)
  const drsTargetFrac = car.drsActive ? 1.0 : 0.0;
  const drsRate = car.drsActive ? 4.2 : 6.4;
  const prevDrsFrac = car.drsOpenFrac ?? 0;
  const nextDrsFrac = prevDrsFrac + (drsTargetFrac - prevDrsFrac) * (1 - Math.exp(-drsRate * dt));
  car.drsOpenFrac = nextDrsFrac < 0.002 ? 0 : nextDrsFrac > 0.998 ? 1 : nextDrsFrac;

  const vSq = vLong * vLong;
  const drsDragMul = 1.0 - 0.28 * car.drsOpenFrac;
  const slipDragMul = 1.0 - car.slipstreamFactor * 0.21;
  // Equal-spec parity: EVERY car (player & AI) uses the EXACT same circuit aero setup & spec constants
  const trackAero = getTrackAISetup(track.def.id);
  const setupDrag = trackAero.dragMul;
  const setupGrip = trackAero.gripMul;
  const airCdA =
    1.06 *
    setupDrag *
    (1 / PHYSICS_SPEC.SPEC_DRAG_EFFICIENCY) *
    drsDragMul *
    slipDragMul;
  const aeroDrag = 0.5 * PHYSICS_SPEC.AIR_DENSITY * airCdA * vSq * Math.sign(vLong);

  const downforceCoeff =
    3.35 *
    setupGrip *
    PHYSICS_SPEC.SPEC_AERO_GRIP *
    (1.0 - 0.21 * car.drsOpenFrac) *
    (1 - car.turbulenceFactor * 0.25);
  const aeroDownforce = 0.5 * PHYSICS_SPEC.AIR_DENSITY * downforceCoeff * vSq;

  const activeBank = _sample.bank;
  const gravityNormal = mass * GRAVITY * Math.cos(activeBank);
  const rawNormalLoad = gravityNormal + aeroDownforce;
  const detachedFromCeiling = Boolean(car.airborne) || rawNormalLoad <= 0;
  const normalLoad = Math.max(0, rawNormalLoad);

  car.downforceKg = Math.round(aeroDownforce / GRAVITY);
  car.gravityLoadKg = Math.round(gravityNormal / GRAVITY);
  car.invertedAngleDeg = Math.round(
    (((activeBank * 180) / Math.PI) % 360 + 360) % 360
  );
  car.detachedFromCeiling = detachedFromCeiling;

  // Equal-spec wet/dry compound grip applied symmetrically to player & AI
  const weatherCompoundGrip = computeTireWeatherGrip(car.tire, localWetness);
  const totalGrip =
    detachedFromCeiling || car.airborne
      ? 0
      : tSpec.peakGrip *
        weatherCompoundGrip *
        PHYSICS_SPEC.SPEC_MECHANICAL_GRIP *
        surfaceGrip *
        wearFactor *
        thermalFactor;

  if (car.shiftCooldown > 0) car.shiftCooldown -= dt;

  // Smooth 8-speed seamless gearbox with anti-hunt hysteresis
  if (!isHuman || settings.gearbox === 'auto') {
    if (car.gear === -1 && vLong <= 0.8) {
      // Hold Reverse gear while backing up
    } else {
      const wheelSpeedRpm = (Math.abs(vLong) / WHEEL_RADIUS) * (60 / (Math.PI * 2));
      const gCur = Math.max(1, Math.min(8, car.gear));
      const estRpm = wheelSpeedRpm * GEAR_RATIOS[gCur] * FINAL_DRIVE;
      if (car.gear < 1) car.gear = 1;
      if (estRpm > 12250 && car.gear < 8 && car.shiftCooldown <= 0 && car.throttleActual > 0.2) {
        car.gear++;
        car.shiftCooldown = 0.065;
      } else if (estRpm < 8350 && car.gear > 1 && car.shiftCooldown <= 0) {
        car.gear--;
        car.shiftCooldown = 0.075;
      }
    }
  }

  const activeRatio =
    car.gear === -1
      ? 4.65 * FINAL_DRIVE
      : GEAR_RATIOS[Math.max(1, Math.min(8, car.gear))] * FINAL_DRIVE;
  const wheelRpm = (Math.abs(vLong) / WHEEL_RADIUS) * (60 / (Math.PI * 2));
  const rawRpm = wheelRpm * activeRatio;
  const targetRpm = Math.max(
    IDLE_RPM,
    Math.min(MAX_RPM, rawRpm + (car.gear === -1 ? car.throttleActual * 1800 : car.throttleActual * 420))
  );
  car.rpm += (targetRpm - car.rpm) * Math.min(1, dt * 26);

  // Upgraded F1 V6 Hybrid Turbo power curve (punchy mid-range + crisp top-end + turbo boost pads)
  const rpmNorm = car.rpm / MAX_RPM;
  const torqueFactor =
    rpmNorm < 0.32
      ? 0.78 + (rpmNorm / 0.32) * 0.24
      : 1.02 + 0.14 * Math.sin(Math.min(1, (rpmNorm - 0.32) / 0.68) * Math.PI);

  if ((car.boostTimer ?? 0) > 0) {
    car.boostTimer = Math.max(0, (car.boostTimer ?? 0) - dt);
  }

  // Evaluate interactive track boost pads (real turbo speed impulse!)
  const boostPads = track.def.boostPads;
  if (boostPads && boostPads.length > 0 && !car.airborne && car.speed > 4) {
    for (let bp = 0; bp < boostPads.length; bp++) {
      const pad = boostPads[bp];
      const halfLen = pad.lengthS * 0.55;
      const dS = Math.abs(forwardWrapDist(pad.s - halfLen, car.s) - halfLen);
      const halfPadW = pad.width * 0.5 + 0.75;
      if (dS <= halfLen && Math.abs(car.lateral - pad.lateral) <= halfPadW) {
        if ((car.boostTimer ?? 0) < 0.45) {
          result.boostTriggered = true;
        }
        car.boostTimer = 1.25;
        car.ersCharge = Math.min(1, car.ersCharge + dt * 0.55);
        break;
      }
    }
  }
  const boostActive = (car.boostTimer ?? 0) > 0;

  const ersDeploying = (car.ersActive || boostActive) && car.throttleActual > 0.18 && car.gear !== -1 && (car.ersCharge > 0.02 || boostActive);
  if (car.ersActive && !boostActive && car.throttleActual > 0.18 && car.gear !== -1 && car.ersCharge > 0.02) {
    car.ersCharge = Math.max(0, car.ersCharge - PHYSICS_SPEC.ERS_DRAIN_PER_SEC * dt);
  } else if (car.brakeActual > 0.15 && vLong > 12) {
    car.ersCharge = Math.min(1, car.ersCharge + PHYSICS_SPEC.ERS_BRAKE_REGEN_PER_SEC * 1.15 * car.brakeActual * dt);
  } else {
    car.ersCharge = Math.min(1, car.ersCharge + PHYSICS_SPEC.ERS_PASSIVE_REGEN_PER_SEC * 1.1 * dt);
  }

  let driveThrottle = car.throttleActual;
  const isManualNoTC = isHuman && settings.tractionControl === 'off';
  const shiftDip = car.shiftCooldown > 0.02 ? 0.86 : 1.0;

  // Authentic per-gear rev limiter: prevents exceeding a gear's physical redline speed
  const gearMaxSpdMs = getGearMaxSpeedMs(car.gear) * (boostActive ? 1.14 : 1.0);
  const revRatio = gearMaxSpdMs > 0 ? Math.abs(vLong) / gearMaxSpdMs : 0;
  const revLimiterCut =
    car.gear === -1
      ? 1.0
      : revRatio >= 1.0
        ? 0.0
        : revRatio > 0.975
          ? (1.0 - revRatio) / 0.025
          : 1.0;

  let rawDriveForce = 0;
  if (car.gear === -1) {
    if (vLong > PHYSICS_SPEC.MAX_REVERSE_MS) {
      rawDriveForce = -driveThrottle * 6600 * Math.max(0.1, 1 - Math.abs(vLong) / 18);
    }
  } else {
    const icePowerW =
      PHYSICS_SPEC.ICE_POWER_W *
      1.045 *
      PHYSICS_SPEC.SPEC_ENGINE_POWER *
      torqueFactor *
      driveThrottle *
      shiftDip *
      revLimiterCut;
    const ersPowerW = ersDeploying ? PHYSICS_SPEC.ERS_POWER_W * (boostActive ? 1.55 : 1.08) * Math.max(boostActive ? 0.75 : 0, driveThrottle) * revLimiterCut : 0;
    const boostPadForce = boostActive ? 6800 : 0;
    const totalPowerW = icePowerW + ersPowerW;
    // Smooth low-speed torque cap matching real 1st-gear drivetrain torque
    const speedDenom = Math.max(10.0, Math.abs(vLong));
    rawDriveForce = Math.min((boostActive ? 22800 : 19200) * Math.max(boostActive ? 0.75 : 0, driveThrottle) * revLimiterCut, totalPowerW / speedDenom) + boostPadForce;
    // Crisp lift-off engine braking in mid/high RPM
    if (driveThrottle < 0.04 && Math.abs(vLong) > 8 && car.gear >= 1) {
      rawDriveForce -= (420 + rpmNorm * 1150) * Math.sign(vLong);
    }
    if (car.pitLimiter && vLong > PHYSICS_SPEC.PIT_LIMITER_TARGET_MS - 0.1) {
      rawDriveForce *= Math.max(0, 1 - (vLong - (PHYSICS_SPEC.PIT_LIMITER_TARGET_MS - 0.1)) * 1.45);
    }
  }

  // Real road grade gravity (positive ty = uphill -> pulls backward)
  const gradeGravityForce = -mass * 9.81 * _sample.ty;

  // Brake health & wear (active for players in Campaign and Time Trial — only pit stop restores failed brakes!)
  const brakeHealthActive =
    isHuman &&
    !isTestTrack &&
    (typeof raceConfig.campaignRoundIndex === 'number' || raceConfig.sessionMode === 'time_trial');
  if (car.brakeHealth === undefined) car.brakeHealth = 1.0;

  // Longitudinal braking — ZERO ABS: exceeding peak grip triggers genuine front wheel lockup!
  const maxBrakeForce = normalLoad * Math.min(2.68, totalGrip * 1.62);
  const biasRatio = (settings.brakeBias ?? 56) * 0.01;
  const requestedBrake = car.brakeActual * maxBrakeForce;
  const estFrontBrakeShare = requestedBrake * biasRatio;
  const frontGripPeak = normalLoad * 0.49 * totalGrip * 1.52;
  const frontWheelLock =
    !car.brakesFailed && vLong > 8 && car.brakeActual > 0.72 && estFrontBrakeShare > frontGripPeak;
  car.frontWheelLock = frontWheelLock;

  if (brakeHealthActive && !car.airborne && car.brakeActual > 0.08 && Math.abs(vLong) > 3.5) {
    if (!car.brakesFailed) {
      const hardScale = Math.pow(car.brakeActual, 2.2);
      const speedScale = 0.45 + Math.min(1.65, Math.abs(vLong) / 65);
      const lockMul = frontWheelLock ? 1.45 : 1.0;
      const wearDelta = (0.0022 + hardScale * 0.0125) * speedScale * lockMul * dt;
      car.brakeHealth = Math.max(0, car.brakeHealth - wearDelta);
      if (car.brakeHealth <= 0.0005) {
        car.brakeHealth = 0;
        car.brakesFailed = true;
      }
    }
  }

  // Failed brakes lose almost all hydraulic stopping power and emit metal-on-metal scraping until repaired in pits
  const failedBrakeMul = car.brakesFailed ? 0.14 : 1.0;
  if (car.brakesFailed && car.brakeActual > 0.12 && Math.abs(vLong) > 3.5) {
    const scrapePow = Math.min(1, 0.45 + Math.abs(vLong) / 52) * Math.min(1, car.brakeActual + 0.25);
    const fxScrape = Math.sin(car.yaw);
    const fzScrape = Math.cos(car.yaw);
    const scrapeX = car.x + fxScrape * 1.65;
    const scrapeZ = car.z + fzScrape * 1.65;
    if (scrapePow > result.scrapeIntensity) {
      result.scrapeIntensity = scrapePow;
      result.scrapeX = scrapeX;
      result.scrapeY = car.y + 0.28;
      result.scrapeZ = scrapeZ;
    }
    car.wallScrapeIntensity = Math.max(car.wallScrapeIntensity ?? 0, scrapePow);
    car.wallScrapeX = scrapeX;
    car.wallScrapeY = car.y + 0.28;
    car.wallScrapeZ = scrapeZ;
  }

  const lockEfficiency = frontWheelLock ? 0.80 : 1.0;
  const brakeForce = requestedBrake * lockEfficiency * failedBrakeMul;
  const longBrake = vLong > 0.25 ? -brakeForce : vLong < -0.25 ? brakeForce : 0;

  // Estimate longitudinal accel for crisp dynamic weight transfer (stronger nose bite under trail-braking)
  const estLongForce = rawDriveForce + longBrake + gradeGravityForce - aeroDrag;
  const longAccelEst = estLongForce / mass;
  const frontWeight = Math.max(0.35, Math.min(0.60, 0.458 - longAccelEst * 0.0038));
  const rearWeight = 1 - frontWeight;
  const frontLoad = normalLoad * frontWeight;
  const rearLoad = normalLoad * rearWeight;

  // Rear traction limit (TC smoothly modulates excess throttle; TC Off lets tires spin/slide!)
  const lowSpdBreakaway = car.surface === 'gravel' ? 2800 : 2200;
  const maxRearLongGrip = Math.max(lowSpdBreakaway, rearLoad * totalGrip * 1.34);
  let driveForce = rawDriveForce;
  let rearSpinRatio = 0;
  if (Math.abs(rawDriveForce) > maxRearLongGrip && car.gear !== -1 && !boostActive) {
    if (!isManualNoTC) {
      const tcAllow = settings.tractionControl === 'full' ? 1.05 : 1.16;
      driveForce = Math.sign(rawDriveForce) * maxRearLongGrip * tcAllow;
      rearSpinRatio = 0.20;
    } else {
      const excess = Math.abs(rawDriveForce) - maxRearLongGrip;
      driveForce = Math.sign(rawDriveForce) * (maxRearLongGrip + excess * 0.32);
      rearSpinRatio = Math.min(0.68, excess / maxRearLongGrip);
    }
  }

  // Speed-dependent off-track drag: light breakaway from standstill, heavy drag at racing speed
  const speedDragScale = 0.14 + 0.86 * Math.min(1, Math.abs(vLong) / 9.0);
  const rollingResMag = 240 + surfaceDrag * 920 * speedDragScale;
  const rollingRes = rollingResMag * (Math.abs(vLong) > 0.05 ? Math.sign(vLong) : 0);
  const netLongForce = driveForce + longBrake + gradeGravityForce - aeroDrag - rollingRes;

  // Friction circle: trail-braking loads & rotates the nose smoothly; locked front wheels lose turning authority!
  const brakeLoadFrac = Math.min(0.92, Math.abs(longBrake) / Math.max(1200, normalLoad * totalGrip * 1.62));
  const driveLoadFrac = Math.min(0.80, Math.abs(driveForce) / Math.max(1200, rearLoad * totalGrip * 1.38));
  const frontLatBudget = frontWheelLock
    ? 0.34
    : Math.sqrt(Math.max(0.42, 1 - brakeLoadFrac * brakeLoadFrac * 0.46));
  // Subtle on-throttle differential stability keeps corner exits planted and progressive
  const diffLockBonus = driveLoadFrac > 0.15 && Math.abs(vLong) > 12 ? 0.055 : 0;
  const rearLatBudget = Math.sqrt(
    Math.max(0.40, 1 - Math.max(brakeLoadFrac * 0.56, driveLoadFrac) ** 2 * 0.46 - rearSpinRatio * 0.24)
  ) + diffLockBonus;

  // Balanced F1 slip-angle dynamics: crisp front turn-in with planted high-speed rear stability
  const vLongSafe = Math.max(2.6, Math.abs(vLong));
  const steerDir = car.steerAngle * (vLong >= -0.2 ? 1 : -1);
  const frontSlipAngle = Math.atan2(vLat + car.angularVel * 1.64, vLongSafe) - steerDir;
  const rearSlipAngle = Math.atan2(vLat - car.angularVel * 1.56, vLongSafe);

  const turbBuffet =
    car.turbulenceFactor > 0.1
      ? Math.sin(car.buffetPhase) * car.turbulenceFactor * 300
      : 0;

  const frontLatForce = -pacejkaLateral(frontSlipAngle, totalGrip * 1.09 * frontLatBudget) * frontLoad * 1.09;
  const rearLatForce = -pacejkaLateral(rearSlipAngle, totalGrip * 1.28 * rearLatBudget) * rearLoad * 1.18;

  const speedBlend = Math.min(1, Math.abs(vLong) / 3.2);
  const netLatForce = (frontLatForce + rearLatForce) * speedBlend + turbBuffet;
  const yawTorque = (frontLatForce * 1.64 - rearLatForce * 1.56) * speedBlend;
  const yawInertia = 2080;

  // Zero tire drive/brake/steering forces while airborne — only real air drag + permanent gravity!
  if (car.airborne) {
    const airRes = Math.min(1, (0.5 * 1.225 * airCdA * Math.abs(vLong)) / mass);
    vLong -= vLong * airRes * dt;
    vLat *= Math.exp(-dt * 0.25);
    car.angularVel *= Math.exp(-dt * 0.35);
  } else {
    const prevVLong = vLong;
    vLong += (netLongForce / mass) * dt;
    // Prevent rolling resistance from flipping velocity negative while pressing forward throttle
    if (car.gear >= 1 && car.throttleActual > 0.06 && prevVLong >= -0.05 && vLong < 0) {
      vLong = 0;
    }
    vLat += (netLatForce / mass) * dt;
    car.angularVel += (yawTorque / yawInertia) * dt;

    // Aero + self-aligning yaw damping tuned for crisp turn-in & calm chicane exits
    car.angularVel *= Math.exp(-dt * (3.05 + Math.abs(vLong) * 0.024));
    if (Math.abs(car.steerRaw) < 0.03 && Math.abs(vLong) > 8) {
      vLat *= Math.exp(-dt * 2.9);
    }
    if (Math.abs(vLong) < 0.35 && car.throttleActual < 0.02 && (car.brakeActual > 0.12 || Math.abs(vLong) < 0.08)) {
      vLong = 0;
      vLat = 0;
      car.angularVel = 0;
    }
  }

  if (vLong > PHYSICS_SPEC.MAX_SPEED_MS) vLong = PHYSICS_SPEC.MAX_SPEED_MS;
  if (vLong < PHYSICS_SPEC.MAX_REVERSE_MS) vLong = PHYSICS_SPEC.MAX_REVERSE_MS;

  const slip = Math.max(Math.abs(frontSlipAngle), Math.abs(rearSlipAngle));
  car.slipMag =
    Math.abs(vLong) > 6
      ? Math.min(1.8, slip * 2.9 + rearSpinRatio * 0.65 + (car.frontWheelLock ? 0.52 : 0))
      : rearSpinRatio * 0.5;

  const distStep = Math.abs(vLong) * dt;
  car.tireWear = Math.max(
    0.15,
    car.tireWear -
      tSpec.wearPerMeter *
        material.wearMultiplier *
        distStep *
        (1 + car.slipMag * 0.85 + car.turbulenceFactor * 0.20 + (car.frontWheelLock ? 1.1 : 0))
  );
  const heatGain = (Math.abs(vLat) * 0.16 + car.brakeActual * 0.95 + car.slipMag * 1.45 + (car.frontWheelLock ? 1.6 : 0)) * tSpec.heatRate;
  const ambientCoolingTemp = 28 - wetness * 10;
  const coolLoss = (car.tireTemp - ambientCoolingTemp) * 0.025 * (0.4 + Math.min(1, Math.abs(vLong) / 80));
  car.tireTemp = Math.max(45, Math.min(142, car.tireTemp + (heatGain - coolLoss) * dt));

  car.yaw += car.angularVel * dt;
  const nfx = Math.sin(car.yaw);
  const nfz = Math.cos(car.yaw);
  const nrx = Math.cos(car.yaw);
  const nrz = -Math.sin(car.yaw);

  car.vx = vLong * nfx + vLat * nrx;
  car.vz = vLong * nfz + vLat * nrz;
  const stepX = car.vx * dt;
  const stepZ = car.vz * dt;
  if (isDisplacementPlausible(stepX, stepZ, dt)) {
    car.x += stepX;
    car.z += stepZ;
  } else {
    car.vx = 0;
    car.vz = 0;
    vLong = 0;
  }
  car.speed = vLong;
  car.wheelSpin += (vLong / WHEEL_RADIUS) * dt;

  // --- World-Space 6-Point + Front-Wing Sideways Wall Containment & Scraping Solver ---
  track.findClosest(car.x, car.z, car.s, _closestOut);
  track.sampleAtS(_closestOut.s, _sample);

  const rLenXZ = Math.hypot(_sample.nx, _sample.nz) || 1;
  const wallNx = _sample.nx / rLenXZ;
  const wallNz = _sample.nz / rLenXZ;

  const nextSurfaceBank = _sample.bank;
  {
    const idx = _closestOut.idx;
    let leftWallLat = track.getSmoothedBarrierLat(idx, -1) + 0.14;
    let rightWallLat = track.getSmoothedBarrierLat(idx, 1) - 0.14;
    const pitActiveHere = track.isPitActive[idx] === 1;
    const pitSide = track.def.pitSide;

    if (pitActiveHere) {
      const pitOuter = track.pitOffset[idx] + pitSide * 5.2;
      if (pitSide < 0) {
        leftWallLat = Math.min(leftWallLat, pitOuter);
      } else {
        rightWallLat = Math.max(rightWallLat, pitOuter);
      }
    }

    // 6 real extreme contact points (FL, FR, RL, RR tires + Front Wing Tip + Rear Diffuser)
    // plus wide front-wing outer endplate corners so wing tips never clip sideways into walls.
    const wallPtLocalX = [0.92, -0.92, 0.92, -0.92, 0.0, 0.0, 0.98, -0.98];
    const wallPtLocalZ = [1.72, 1.72, -1.72, -1.72, 2.85, -2.45, 2.65, 2.65];

    const wallTx = _sample.tx;
    const wallTz = _sample.tz;
    const tLenXZ = Math.hypot(wallTx, wallTz) || 1;
    const tnx = wallTx / tLenXZ;
    const tnz = wallTz / tLenXZ;

    const recordScrape = (penetration: number, contactX: number, contactZ: number) => {
      const slideSpd = Math.abs(car.vx * tnx + car.vz * tnz);
      if (slideSpd > 2.0) {
        const sInt = Math.min(1, (slideSpd / 46) * (0.55 + Math.min(0.45, penetration * 4.5)));
        if (sInt > result.scrapeIntensity) {
          result.scrapeIntensity = sInt;
          result.scrapeX = contactX;
          result.scrapeY = car.y + 0.34;
          result.scrapeZ = contactZ;
          car.wallScrapeIntensity = sInt;
          car.wallScrapeX = contactX;
          car.wallScrapeY = car.y + 0.34;
          car.wallScrapeZ = contactZ;
        }
      }
    };

    const applyWallCollision = (
      penetration: number,
      hitSign: number,
      contactX: number,
      contactZ: number,
      isSoftBarrier: boolean
    ) => {
      // Push cleanly out of the barrier along the true wall normal (plus slight slop)
      const outNx = -wallNx * hitSign;
      const outNz = -wallNz * hitSign;
      car.x += outNx * (penetration + 0.012);
      car.z += outNz * (penetration + 0.012);

      recordScrape(penetration, contactX, contactZ);

      const invM = 1 / mass;
      const invI = 1 / 2120;
      const rxC = contactX - car.x;
      const rzC = contactZ - car.z;

      const vcpX = car.vx + car.angularVel * rzC;
      const vcpZ = car.vz - car.angularVel * rxC;

      const vn = vcpX * outNx + vcpZ * outNz;
      if (vn < -0.1) {
        const impactSpeed = -vn;
        const hitMag = Math.min(1, impactSpeed / 14);
        if (hitMag > result.hitWall) {
          result.hitWall = hitMag;
          result.hitWallX = contactX;
          result.hitWallY = car.y + 0.34;
          result.hitWallZ = contactZ;
          result.hitWallSpeed = impactSpeed;
        }

        const restitution = isSoftBarrier ? (impactSpeed > 14 ? 0.14 : 0.2) : 0.26;
        const rCrossN = rzC * outNx - rxC * outNz;
        const effInvMassN = invM + rCrossN * rCrossN * invI;
        const jN = (-(1 + restitution) * vn) / effInvMassN;

        car.vx += outNx * jN * invM;
        car.vz += outNz * jN * invM;
        car.angularVel += rCrossN * jN * invI;

        const vt = vcpX * tnx + vcpZ * tnz;
        const rCrossT = rzC * tnx - rxC * tnz;
        const effInvMassT = invM + rCrossT * rCrossT * invI;
        const rawJT = -vt / effInvMassT;
        const mu = isSoftBarrier ? 0.38 : 0.24;
        const jT = Math.max(-mu * jN, Math.min(mu * jN, rawJT));

        car.vx += tnx * jT * invM;
        car.vz += tnz * jT * invM;
        car.angularVel += rCrossT * jT * invI;

        car.angularVel = Math.max(-5.5, Math.min(5.5, car.angularVel));
      } else if (penetration > 0.004) {
        const vt = car.vx * tnx + car.vz * tnz;
        const damp = Math.min(1, 0.08 + penetration * 0.16);
        car.vx -= tnx * vt * damp * 0.12;
        car.vz -= tnz * vt * damp * 0.12;
        car.angularVel *= 0.9;
      }
    };

    let maxPenetration = 0;
    let hitSign = 0;
    let hitWX = car.x;
    let hitWZ = car.z;
    let nearScrapePen = 0;
    let nearWX = car.x;
    let nearWZ = car.z;

    for (let c = 0; c < wallPtLocalX.length; c++) {
      const lx = wallPtLocalX[c];
      const lz = wallPtLocalZ[c];
      const wx = car.x + lz * nfx + lx * nrx;
      const wz = car.z + lz * nfz + lx * nrz;
      const cornerLat = (wx - _sample.x) * wallNx + (wz - _sample.z) * wallNz;

      if (cornerLat > rightWallLat) {
        const pen = cornerLat - rightWallLat;
        if (pen > maxPenetration) {
          maxPenetration = pen;
          hitSign = 1;
          hitWX = wx;
          hitWZ = wz;
        }
      } else if (cornerLat < leftWallLat) {
        const pen = leftWallLat - cornerLat;
        if (pen > maxPenetration) {
          maxPenetration = pen;
          hitSign = -1;
          hitWX = wx;
          hitWZ = wz;
        }
      } else if (rightWallLat - cornerLat < 0.09) {
        const gap = 0.09 - (rightWallLat - cornerLat);
        if (gap > nearScrapePen) {
          nearScrapePen = gap;
          nearWX = wx;
          nearWZ = wz;
        }
      } else if (cornerLat - leftWallLat < 0.09) {
        const gap = 0.09 - (cornerLat - leftWallLat);
        if (gap > nearScrapePen) {
          nearScrapePen = gap;
          nearWX = wx;
          nearWZ = wz;
        }
      }
    }

    if (maxPenetration > 0 && hitSign !== 0) {
      applyWallCollision(
        maxPenetration,
        hitSign,
        hitWX,
        hitWZ,
        track.def.environmentType !== 'harbour'
      );
      // Hard anti-tunneling safety clamp ensuring no part of any car can pass through barriers
      let minClampedLat = Infinity;
      let maxClampedLat = -Infinity;
      for (let c = 0; c < wallPtLocalX.length; c++) {
        const lx = wallPtLocalX[c];
        const lz = wallPtLocalZ[c];
        const wx = car.x + lz * nfx + lx * nrx;
        const wz = car.z + lz * nfz + lx * nrz;
        const lat = (wx - _sample.x) * wallNx + (wz - _sample.z) * wallNz;
        if (lat < minClampedLat) minClampedLat = lat;
        if (lat > maxClampedLat) maxClampedLat = lat;
      }
      if (minClampedLat < leftWallLat) {
        const push = leftWallLat - minClampedLat;
        car.x += wallNx * push;
        car.z += wallNz * push;
      } else if (maxClampedLat > rightWallLat) {
        const push = maxClampedLat - rightWallLat;
        car.x -= wallNx * push;
        car.z -= wallNz * push;
      }
    } else if (nearScrapePen > 0) {
      recordScrape(nearScrapePen * 0.5, nearWX, nearWZ);
    }

    // Solid concrete pit wall separating the main straight from the working pit lane
    if (pitActiveHere) {
      const totalPitLen = forwardWrapDist(track.def.pitLaneStartS, track.def.pitLaneEndS);
      const pitT = totalPitLen > 0 ? forwardWrapDist(track.def.pitLaneStartS, _closestOut.s) / totalPitLen : 0;
      if (pitT >= 0.14 && pitT <= 0.86) {
        const wallCenterLat = pitSide * (halfW + 3.2);
        const wallHalfThick = 0.42;
        const wasOnTrackSide = prevLat * pitSide < wallCenterLat * pitSide;

        let pitPen = 0;
        let pitHitSign = 0;
        let pHitWX = car.x;
        let pHitWZ = car.z;

        for (let c = 0; c < wallPtLocalX.length; c++) {
          const lx = wallPtLocalX[c];
          const lz = wallPtLocalZ[c];
          const wx = car.x + lz * nfx + lx * nrx;
          const wz = car.z + lz * nfz + lx * nrz;
          const cornerLat = (wx - _sample.x) * wallNx + (wz - _sample.z) * wallNz;

          if (wasOnTrackSide) {
            const limit = wallCenterLat - pitSide * wallHalfThick;
            const pen = (cornerLat - limit) * pitSide;
            if (pen > pitPen) {
              pitPen = pen;
              pitHitSign = pitSide;
              pHitWX = wx;
              pHitWZ = wz;
            }
          } else {
            const limit = wallCenterLat + pitSide * wallHalfThick;
            const pen = (limit - cornerLat) * pitSide;
            if (pen > pitPen) {
              pitPen = pen;
              pitHitSign = -pitSide;
              pHitWX = wx;
              pHitWZ = wz;
            }
          }
        }

        if (pitPen > 0 && pitHitSign !== 0) {
          applyWallCollision(pitPen, pitHitSign, pHitWX, pHitWZ, false);
        }
      }
    }

    track.sampleAtS(car.s, _sample);
    const dirDot = nfx * _sample.tx + nfz * _sample.tz;
    const headingSign = dirDot >= 0 ? 1 : -1;

    // --- Hybrid Ground-Collision Solver (Primary Analytical + 6-Point Swept Fallback) ---
    // Local car coords: +X = (nrx, nrz), +Z = forward (nfx, nfz).
    // 6 real extreme world-space points: FL, FR, RL, RR tires + Front Wing Tip + Rear Diffuser.
    const wxFL = car.x + nrx * 0.92 + nfx * 1.72;
    const wzFL = car.z + nrz * 0.92 + nfz * 1.72;
    const wxFR = car.x - nrx * 0.92 + nfx * 1.72;
    const wzFR = car.z - nrz * 0.92 + nfz * 1.72;
    const wxRL = car.x + nrx * 0.92 - nfx * 1.72;
    const wzRL = car.z + nrz * 0.92 - nfz * 1.72;
    const wxRR = car.x - nrx * 0.92 - nfx * 1.72;
    const wzRR = car.z - nrz * 0.92 - nfz * 1.72;
    const wxFW = car.x + nfx * 2.85;
    const wzFW = car.z + nfz * 2.85;
    const wxRD = car.x - nfx * 2.45;
    const wzRD = car.z - nfz * 2.45;

    // 1. Primary Analytical Surface Query (Zero-Raycast Fast Path)
    track.queryAnalyticalSurface(car.x, car.z, car.s, _surfC);
    track.queryAnalyticalSurface(wxFL, wzFL, _surfC.s, _surfFL);
    track.queryAnalyticalSurface(wxFR, wzFR, _surfC.s, _surfFR);
    track.queryAnalyticalSurface(wxRL, wzRL, _surfC.s, _surfRL);
    track.queryAnalyticalSurface(wxRR, wzRR, _surfC.s, _surfRR);
    track.queryAnalyticalSurface(wxFW, wzFW, _surfC.s, _surfFW);
    track.queryAnalyticalSurface(wxRD, wzRD, _surfC.s, _surfRD);

    let yFL = _surfFL.y;
    let yFR = _surfFR.y;
    let yRL = _surfRL.y;
    let yRR = _surfRR.y;
    let yFW = _surfFW.y;
    let yRD = _surfRD.y;

    // 2. Swept Analytical Fallback (only when airborne/landing, steep ramp/crest, near edge, or off-spline)
    const needsSweptFallback =
      Boolean(car.airborne) ||
      (car.vy ?? 0) < -2.0 ||
      _surfC.nearEdge ||
      _surfC.offTrack ||
      _surfC.onRampOrCrest ||
      _surfFL.nearEdge ||
      _surfFR.nearEdge ||
      _surfRL.nearEdge ||
      _surfRR.nearEdge;

    if (needsSweptFallback && car._prevX !== undefined && car._prevZ !== undefined) {
      const prevDx = car.x - car._prevX;
      const prevDz = car.z - car._prevZ;
      const stepDistSq = prevDx * prevDx + prevDz * prevDz;
      // Only sweep intermediate positions when the car moved meaningfully this tick
      if (stepDistSq > 0.04) {
        const subMid1 = 0.35;
        const subMid2 = 0.7;
        for (let pass = 0; pass < 2; pass++) {
          const frac = pass === 0 ? subMid1 : subMid2;
          const offBackX = prevDx * (1 - frac);
          const offBackZ = prevDz * (1 - frac);
          track.queryAnalyticalSurface(wxFL - offBackX, wzFL - offBackZ, _surfC.s, _surfSweep);
          if (_surfSweep.y > yFL && Math.abs(_surfSweep.y - yFL) < 1.8) yFL = _surfSweep.y;
          track.queryAnalyticalSurface(wxFR - offBackX, wzFR - offBackZ, _surfC.s, _surfSweep);
          if (_surfSweep.y > yFR && Math.abs(_surfSweep.y - yFR) < 1.8) yFR = _surfSweep.y;
          track.queryAnalyticalSurface(wxRL - offBackX, wzRL - offBackZ, _surfC.s, _surfSweep);
          if (_surfSweep.y > yRL && Math.abs(_surfSweep.y - yRL) < 1.8) yRL = _surfSweep.y;
          track.queryAnalyticalSurface(wxRR - offBackX, wzRR - offBackZ, _surfC.s, _surfSweep);
          if (_surfSweep.y > yRR && Math.abs(_surfSweep.y - yRR) < 1.8) yRR = _surfSweep.y;
          track.queryAnalyticalSurface(wxFW - offBackX, wzFW - offBackZ, _surfC.s, _surfSweep);
          if (_surfSweep.y > yFW && Math.abs(_surfSweep.y - yFW) < 1.8) yFW = _surfSweep.y;
          track.queryAnalyticalSurface(wxRD - offBackX, wzRD - offBackZ, _surfC.s, _surfSweep);
          if (_surfSweep.y > yRD && Math.abs(_surfSweep.y - yRD) < 1.8) yRD = _surfSweep.y;
        }
      }
    }

    // Guard extreme cliff/launch-lip drop-offs (>2.5m below highest contact) so jump lips don't pitch nose straight down
    let maxH = yFL;
    if (yFR > maxH) maxH = yFR;
    if (yRL > maxH) maxH = yRL;
    if (yRR > maxH) maxH = yRR;
    if (yFW > maxH) maxH = yFW;
    if (yRD > maxH) maxH = yRD;
    const minValidH = maxH - 2.5;
    const cFL = yFL > minValidH ? yFL : minValidH;
    const cFR = yFR > minValidH ? yFR : minValidH;
    const cRL = yRL > minValidH ? yRL : minValidH;
    const cRR = yRR > minValidH ? yRR : minValidH;
    const cFW = yFW > minValidH ? yFW : minValidH;
    const cRD = yRD > minValidH ? yRD : minValidH;

    // 3. Closed-form 6-point plane fit blended smoothly with analytical surface normal
    const slopeX = (0.92 * (cFL - cFR + cRL - cRR)) / 3.3856;
    const sumH = cFL + cFR + cRL + cRR + cFW + cRD;
    const sumZH = 1.72 * (cFL + cFR - cRL - cRR) + 2.85 * cFW - 2.45 * cRD;
    const planeY0 = (25.9586 * sumH - 0.4 * sumZH) / 155.5916;
    const slopeZ = (6 * sumZH - 0.4 * sumH) / 155.5916;

    // Local projections of the analytical surface normal into car axes (+X = right, +Z = forward)
    const nDotR = _surfC.nx * nrx + _surfC.nz * nrz;
    const nDotF = _surfC.nx * nfx + _surfC.nz * nfz;
    const nySafe = Math.max(0.35, _surfC.ny);
    const normPitch = Math.atan2(nDotF, nySafe);
    const normRoll = -Math.atan2(nDotR, nySafe);

    const planePitch = -Math.atan(slopeZ);
    const planeRoll = Math.atan(slopeX);

    // Blend smoothly toward analytical normal on banked bowls / fast transitions while keeping 6-point crease tracking
    const normWeight = Math.abs(_surfC.bank) > 0.08 ? 0.35 : 0.18;
    const roadSlopePitch = Math.max(-0.58, Math.min(0.58, planePitch * (1 - normWeight) + normPitch * normWeight));
    const roadBankRoll = Math.max(-0.68, Math.min(0.68, planeRoll * (1 - normWeight) + normRoll * normWeight));

    // Keep speedometer strictly coupled to drivetrain longitudinal wheel speed
    const ftStep = Math.abs(car.speed) * dt;
    car.odometerMeters += Number.isFinite(ftStep) ? ftStep : 0;
    const absSpeedMs = Math.abs(car.speed);
    car.measuredSpeedMs =
      absSpeedMs < 0.08 && car.throttleActual < 0.02 ? 0 : absSpeedMs;

    const dynPitch = Math.max(-0.007, Math.min(0.028, -longAccelEst * (longAccelEst > 0 ? 0.00045 : 0.00088)));
    const targetPitch = roadSlopePitch + dynPitch;
    const latAccelEst = car.angularVel * vLong;
    const dynRoll = Math.max(-0.022, Math.min(0.022, latAccelEst * 0.00062));
    const targetRoll = roadBankRoll - dynRoll;

    // Critically-damped 2nd-order suspension spring-damper for pitch & roll to absorb micro-rattling
    // on kerbs, triangle seams, and high-frequency ripples without losing responsiveness on hills/banking.
    const suspOmegaP = 10.5;
    const suspZetaP = 0.96;
    const pErr = targetPitch - car.pitch;
    // Soft micro-deadzone filters sub-milliradian surface chatter
    const filteredPErr = Math.abs(pErr) < 0.0012 ? pErr * 0.25 : pErr;
    let pVel = car._suspPitchVel ?? 0;
    pVel += (suspOmegaP * suspOmegaP * filteredPErr - 2 * suspZetaP * suspOmegaP * pVel) * dt;
    const maxPitchVel = 3.2;
    if (pVel > maxPitchVel) pVel = maxPitchVel;
    else if (pVel < -maxPitchVel) pVel = -maxPitchVel;
    car._suspPitchVel = pVel;
    car.pitch += pVel * dt;

    let rollDiff = targetRoll - car.roll;
    while (rollDiff > Math.PI) rollDiff -= Math.PI * 2;
    while (rollDiff < -Math.PI) rollDiff += Math.PI * 2;
    const suspOmegaR = 11.2;
    const suspZetaR = 0.97;
    const filteredRErr = Math.abs(rollDiff) < 0.0014 ? rollDiff * 0.25 : rollDiff;
    let rVel = car._suspRollVel ?? 0;
    rVel += (suspOmegaR * suspOmegaR * filteredRErr - 2 * suspZetaR * suspOmegaR * rVel) * dt;
    const maxRollVel = 3.6;
    if (rVel > maxRollVel) rVel = maxRollVel;
    else if (rVel < -maxRollVel) rVel = -maxRollVel;
    car._suspRollVel = rVel;
    car.roll += rVel * dt;

    // Exact non-penetration floor height under current damped YXZ orientation (pitch, roll) + rest clearance:
    // Guarantees zero of the 6 extreme points (4 tires, front wing tip, rear diffuser) or belly can sink!
    const sinP = Math.sin(car.pitch);
    const cosP = Math.cos(car.pitch);
    const sinRcosP = Math.sin(car.roll) * cosP;
    let roadY = planeY0;
    if (_surfC.y > roadY) roadY = _surfC.y;
    const reqFL = cFL - (0.92 * sinRcosP - 1.72 * sinP);
    const reqFR = cFR - (-0.92 * sinRcosP - 1.72 * sinP);
    const reqRL = cRL - (0.92 * sinRcosP + 1.72 * sinP);
    const reqRR = cRR - (-0.92 * sinRcosP + 1.72 * sinP);
    const reqFW = cFW + 2.85 * sinP;
    const reqRD = cRD - 2.45 * sinP;
    if (reqFL > roadY) roadY = reqFL;
    if (reqFR > roadY) roadY = reqFR;
    if (reqRL > roadY) roadY = reqRL;
    if (reqRR > roadY) roadY = reqRR;
    if (reqFW > roadY) roadY = reqFW;
    if (reqRD > roadY) roadY = reqRD;
    roadY += 0.006;

    const roadSlopeVy = car.speed * _sample.ty * headingSign;
    const nextY = car.y + (car.vy ?? 0) * dt;

    // Swept vertical landing check: prevents fast descents from ever tunneling past roadY
    const prevCarY = car.y;
    const sweptDownLanding = prevCarY >= roadY - 0.15 && nextY <= roadY + 0.045;

    if (nextY > roadY + 0.045 && !sweptDownLanding) {
      car.airborne = true;
      car.y = nextY;
      car._suspY = nextY;
      car._suspHeaveVel = car.vy ?? 0;
    } else {
      const descentDiff = roadSlopeVy - (car.vy ?? 0);
      if (car.airborne && descentDiff > 2.4) {
        result.hitWall = Math.max(result.hitWall, Math.min(0.85, descentDiff / 16));
        result.hitWallX = car.x;
        result.hitWallY = roadY;
        result.hitWallZ = car.z;
        result.hitWallSpeed = descentDiff;
        car.vy = roadSlopeVy + descentDiff * 0.06;
      } else {
        car.vy = Math.max(car.vy ?? 0, roadSlopeVy);
      }
      // Lightweight heave suspension cushion: absorbs tiny downward/crest jitters while enforcing hard roadY floor
      const prevSuspY = car._suspY !== undefined ? car._suspY : roadY;
      let hVel = car._suspHeaveVel ?? 0;
      const heaveErr = roadY - prevSuspY;
      if (Math.abs(heaveErr) > 0.45) {
        car._suspY = roadY;
        car._suspHeaveVel = 0;
        car.y = roadY;
      } else {
        const heaveOmega = 14.0;
        const heaveZeta = 0.98;
        hVel += (heaveOmega * heaveOmega * heaveErr - 2 * heaveZeta * heaveOmega * hVel) * dt;
        const nextSuspY = prevSuspY + hVel * dt;
        if (nextSuspY < roadY) {
          // Enforce strict non-penetration floor while killing downward oscillation
          car._suspY = roadY;
          car._suspHeaveVel = Math.max(0, hVel * 0.2);
          car.y = roadY;
        } else {
          // Cap upward suspension cushion slightly so car stays planted on road crests
          const clampedSuspY = Math.min(nextSuspY, roadY + 0.055);
          car._suspY = clampedSuspY;
          car._suspHeaveVel = clampedSuspY < nextSuspY ? 0 : hVel;
          car.y = clampedSuspY;
        }
      }
      car.airborne = false;
      car.fallOffset = 0;
    }

    // Store current frame coordinates for next tick's swept ground check (zero allocations)
    car._prevX = car.x;
    car._prevZ = car.z;
    car._prevYFL = car.y + 0.92 * sinRcosP - 1.72 * sinP;
    car._prevYFR = car.y - 0.92 * sinRcosP - 1.72 * sinP;
    car._prevYRL = car.y + 0.92 * sinRcosP + 1.72 * sinP;
    car._prevYRR = car.y - 0.92 * sinRcosP + 1.72 * sinP;
    car._prevYFW = car.y - 2.85 * sinP;
    car._prevYRD = car.y + 2.45 * sinP;
  }

  const dotForward = nfx * _sample.tx + nfz * _sample.tz;
  car.wrongWay = dotForward < -0.35 && car.speed > 4;

  // Serve pending Drive-Through penalty cleanly upon passing through the pit lane
  if (car.driveThroughPending && car.inPitLane && !car.disqualified) {
    car.driveThroughPending = false;
  }

  // Safely ghost and guide disqualified cars off the racing line so they stop interfering
  if (car.disqualified) {
    car.throttleActual = 0;
    car.throttleRaw = 0;
    if (Math.abs(car.speed) > 10) {
      car.vx *= Math.pow(0.22, dt);
      car.vz *= Math.pow(0.22, dt);
      car.speed *= Math.pow(0.22, dt);
    }
    const targetSafeLat = Math.sign(car.lateral || 1) * (halfW + 3.2);
    car.lateral += (targetSafeLat - car.lateral) * Math.min(1, dt * 1.4);
  }

  if (raceConfig.fiaRules && !car.disqualified && !car.inPitLane) {
    // Wrong-way driving escalation -> warning -> DSQ
    if (car.wrongWay) {
      car.wrongWayTimer = (car.wrongWayTimer ?? 0) + dt;
      if (car.wrongWayTimer > 6.5) {
        car.disqualified = true;
        car.dsqReason = 'DRIVING WRONG WAY';
        car.finished = true;
        car.finishTime = 999999;
      } else if (car.wrongWayTimer > 2.6 && (car.stewardCooldown ?? 0) <= 0) {
        car.stewardCooldown = 2.6;
        car.stewardPoints = (car.stewardPoints ?? 0) + 2;
        car.trackWarnings++;
      }
    } else {
      car.wrongWayTimer = Math.max(0, (car.wrongWayTimer ?? 0) - dt * 1.6);
    }

    // Track limits & heavy corner-cutting escalation
    const offDist = Math.abs(car.lateral) - halfW;
    if (offDist > 1.55) {
      const cutSeverity = offDist > 4.2 ? 1.85 : 1.0;
      car.offTrackTimer += dt * cutSeverity;
      if (car.offTrackTimer > 0.65) {
        car.trackWarnings++;
        car.stewardPoints = (car.stewardPoints ?? 0) + (offDist > 4.2 ? 2 : 1);
        car.offTrackTimer = -2.2;
        const pts = car.stewardPoints;
        if (pts >= 10) {
          car.disqualified = true;
          car.dsqReason = 'REPEATED TRACK LIMIT VIOLATIONS';
          car.finished = true;
          car.finishTime = 999999;
        } else if (pts >= 7) {
          car.driveThroughPending = true;
          car.penaltySec += 10;
        } else if (car.trackWarnings >= 4) {
          car.penaltySec += 5;
        }
      }
    } else {
      car.offTrackTimer = Math.max(0, car.offTrackTimer - dt * 0.8);
    }
  } else {
    car.offTrackTimer = Math.max(0, car.offTrackTimer - dt * 0.8);
  }

  if (!car.finished) {
    car.currentLapTime += dt;
    const sec: 1 | 2 | 3 = car.s < 0.333 ? 1 : car.s < 0.666 ? 2 : 3;
    if (car.sector === 1 && sec === 2 && !car.s1TimeMs) {
      car.s1TimeMs = Math.round(car.currentLapTime * 1000);
    } else if (car.sector === 2 && sec === 3 && !car.s2TimeMs) {
      const totalMs = Math.round(car.currentLapTime * 1000);
      car.s2TimeMs = car.s1TimeMs ? Math.max(0, totalMs - car.s1TimeMs) : 0;
    }
    car.sector = sec;
    // Sequential 4-sector anti-cheat checkpoint tracking (blocks shortcuts/reverse-crossing)
    car.checkpointMask = updateCheckpointMask(car.checkpointMask ?? 0, car.s);

    if (car.prevS > 0.82 && car.s < 0.18 && dotForward > 0.1) {
      const checkpointsOk =
        car.lap === 1 && (car.checkpointMask ?? 0) === 0
          ? true
          : isLapCheckpointsValid(car.checkpointMask ?? 0);
      const minPhysLap = getMinPhysicalLapSec(track.totalLength);
      if (checkpointsOk || car.lap === 0) {
        result.crossedLine = true;
        const lapMs = Math.round(car.currentLapTime * 1000);
        const s1 = car.s1TimeMs ?? 0;
        const s2 = car.s2TimeMs ?? 0;
        car.lastS1Ms = s1;
        car.lastS2Ms = s2;
        car.lastS3Ms = s1 > 0 && s2 > 0 ? Math.max(0, lapMs - s1 - s2) : 0;
        car.lastLapPitted = Boolean(car.lapPitted);
        car.s1TimeMs = 0;
        car.s2TimeMs = 0;
        car.lapPitted = false;
        if (car.currentLapTime >= minPhysLap) {
          car.lastLapTime = car.currentLapTime;
          if (car.bestLapTime === 0 || car.lastLapTime < car.bestLapTime) {
            car.bestLapTime = car.lastLapTime;
          }
        }
        car.currentLapTime = 0;
        car.checkpointMask = 1; // entered sector 0 of new lap
        car.lap++;
        if (raceConfig.laps > 0 && car.lap > raceConfig.laps) {
          car.finished = true;
          car.finishTime = raceElapsed + car.penaltySec;
        }
      }
    }
  }

  car.totalProgress = car.lap + (car.lap === 0 && car.s > 0.5 ? car.s - 1 : car.s);
  return result;
}

/**
 * Zero-allocation 2D Oriented Bounding Box (OBB) rigid-body car-to-car collision
 * with accurate contact points, effective mass impulses, angular momentum, Coulomb friction,
 * and legit FIA steward fault attribution (penalties for AI & players + Red Flag severity).
 */
const _collisionIncidents: CollisionIncident[] = [];

const _obbContact = { overlap: 0, mtvX: 0, mtvZ: 0, cpX: 0, cpZ: 0 };

export function resolveCarCollisions(
  cars: CarState[],
  fiaRules = true,
  outIncidents?: CollisionIncident[],
  carCollisionsEnabled = true
): number {
  let maxPlayerImpact = 0;
  const incidents = outIncidents ?? _collisionIncidents;
  incidents.length = 0;
  // Gran Turismo-style Ghost / Pass-Through Mode: zero car-to-car contact physics or penalties
  if (!carCollisionsEnabled) return 0;

  const halfW = 0.99;
  const halfL = 2.48;
  const broadRadSq = 5.6 * 5.6;
  const invI = 1 / 2120;

  for (let i = 0; i < cars.length; i++) {
    const a = cars[i];
    if (a.pitStopped || a.disqualified) continue;

    const afx = Math.sin(a.yaw);
    const afz = Math.cos(a.yaw);
    const invMA = 1 / (PHYSICS_SPEC.CAR_BASE_MASS_KG + a.fuelKg);

    for (let j = i + 1; j < cars.length; j++) {
      const b = cars[j];
      if (b.pitStopped || b.disqualified) continue;

      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > broadRadSq || dSq < 0.0001) continue;

      if (
        !testOBBOverlap2D(
          a.x,
          a.z,
          a.yaw,
          halfW,
          halfL,
          b.x,
          b.z,
          b.yaw,
          halfW,
          halfL,
          _obbContact
        )
      ) {
        continue;
      }

      const bfx = Math.sin(b.yaw);
      const bfz = Math.cos(b.yaw);
      const minOverlap = _obbContact.overlap;
      const mtvX = _obbContact.mtvX;
      const mtvZ = _obbContact.mtvZ;

      const invMB = 1 / (PHYSICS_SPEC.CAR_BASE_MASS_KG + b.fuelKg);
      const totalInvM = invMA + invMB;

      const sepTotal = minOverlap * 1.04 + 0.006;
      const wA = invMA / totalInvM;
      const wB = invMB / totalInvM;
      a.x -= mtvX * sepTotal * wA;
      a.z -= mtvZ * sepTotal * wA;
      b.x += mtvX * sepTotal * wB;
      b.z += mtvZ * sepTotal * wB;

      const cpX = _obbContact.cpX;
      const cpZ = _obbContact.cpZ;

      const rAX = cpX - a.x;
      const rAZ = cpZ - a.z;
      const rBX = cpX - b.x;
      const rBZ = cpZ - b.z;

      const vAX = a.vx + a.angularVel * rAZ;
      const vAZ = a.vz - a.angularVel * rAX;
      const vBX = b.vx + b.angularVel * rBZ;
      const vBZ = b.vz - b.angularVel * rBX;

      const rvx = vBX - vAX;
      const rvz = vBZ - vAZ;
      const relNorm = rvx * mtvX + rvz * mtvZ;

      if (relNorm < 0) {
        const impactSpd = -relNorm;
        const restitution = impactSpd > 6 ? 0.32 : 0.18;
        const rACrossN = rAZ * mtvX - rAX * mtvZ;
        const rBCrossN = rBZ * mtvX - rBX * mtvZ;
        const effInvMassN =
          totalInvM + rACrossN * rACrossN * invI + rBCrossN * rBCrossN * invI;
        const jN = (-(1 + restitution) * relNorm) / effInvMassN;

        a.vx -= mtvX * jN * invMA;
        a.vz -= mtvZ * jN * invMA;
        b.vx += mtvX * jN * invMB;
        b.vz += mtvZ * jN * invMB;
        a.angularVel -= rACrossN * jN * invI;
        b.angularVel += rBCrossN * jN * invI;

        const tx = -mtvZ;
        const tz = mtvX;
        const relTang = rvx * tx + rvz * tz;
        const rACrossT = rAZ * tx - rAX * tz;
        const rBCrossT = rBZ * tx - rBX * tz;
        const effInvMassT =
          totalInvM + rACrossT * rACrossT * invI + rBCrossT * rBCrossT * invI;
        const rawJT = -relTang / effInvMassT;
        const mu = 0.28;
        const jT = Math.max(-mu * jN, Math.min(mu * jN, rawJT));

        a.vx -= tx * jT * invMA;
        a.vz -= tz * jT * invMA;
        b.vx += tx * jT * invMB;
        b.vz += tz * jT * invMB;
        a.angularVel -= rACrossT * jT * invI;
        b.angularVel += rBCrossT * jT * invI;

        a.angularVel = Math.max(-5.5, Math.min(5.5, a.angularVel));
        b.angularVel = Math.max(-5.5, Math.min(5.5, b.angularVel));

        a.speed = a.vx * afx + a.vz * afz;
        b.speed = b.vx * bfx + b.vz * bfz;

        const involvesHuman = a.isPlayer || b.isPlayer || Boolean(a.isPlayer2) || Boolean(b.isPlayer2);
        if (involvesHuman) {
          const hit = Math.min(1, impactSpd / 13);
          if (hit > maxPlayerImpact) maxPlayerImpact = hit;
        }

        // Legit FIA Steward collision investigation & fault attribution (for AI and players!)
        if (fiaRules && impactSpd >= 2.8) {
          const aIntoB = a.vx * mtvX + a.vz * mtvZ;
          const bIntoA = -(b.vx * mtvX + b.vz * mtvZ);
          // Symmetric fault attribution: zero bias between human and AI cars
          const aBehind = a.totalProgress < b.totalProgress;
          const aScore = aIntoB + (aBehind ? 2.4 : 0);
          const bScore = bIntoA + (!aBehind ? 2.4 : 0);
          const culprit = aScore >= bScore ? a : b;
          const victim = culprit === a ? b : a;

          if ((culprit.stewardCooldown ?? 0) <= 0 && (victim.stewardCooldown ?? 0) <= 0) {
            culprit.stewardCooldown = 2.6;
            victim.stewardCooldown = 1.6;
            culprit.rlIncidentPenalty = (culprit.rlIncidentPenalty ?? 0) + 0.35;

            let severity: CollisionIncident['severity'] = 'warning';
            let reason = 'AVOIDABLE CONTACT';
            const addPts =
              impactSpd >= 18.5
                ? 5
                : impactSpd >= 13.0
                  ? 3
                  : impactSpd >= 8.5
                    ? 2
                    : impactSpd >= 4.6
                      ? 1
                      : 0;
            culprit.stewardPoints = (culprit.stewardPoints ?? 0) + addPts;
            const pts = culprit.stewardPoints;

            if (pts >= 9 || impactSpd >= 21.5) {
              severity = 'dsq';
              reason = impactSpd >= 21.5 ? 'RECKLESS HIGH-SPEED RAMMING' : 'REPEATED DANGEROUS DRIVING';
              culprit.disqualified = true;
              culprit.dsqReason = reason;
              culprit.finished = true;
              culprit.finishTime = 999999;
            } else if (impactSpd >= 16.5) {
              severity = 'red_flag';
              reason = 'SEVERE COLLISION — TRACK BLOCKED';
              culprit.penaltySec += 10;
            } else if (pts >= 6) {
              severity = 'drive_through';
              reason = 'REPEAT AVOIDABLE COLLISIONS';
              culprit.driveThroughPending = true;
              culprit.penaltySec += 10;
            } else if (impactSpd >= 9.5 || pts >= 4) {
              severity = 'penalty_10s';
              reason = 'SERIOUS COLLISION';
              culprit.penaltySec += 10;
            } else if (impactSpd >= 4.8 || pts >= 2) {
              severity = 'penalty_5s';
              reason = 'CAUSING A COLLISION';
              culprit.penaltySec += 5;
            } else {
              culprit.trackWarnings++;
            }

            if (involvesHuman || severity === 'red_flag' || severity === 'dsq' || severity === 'drive_through' || severity === 'penalty_10s') {
              incidents.push({ culprit, victim, severity, relSpeed: impactSpd, reason });
            }
          }
        }
      }
    }
  }
  return maxPlayerImpact;
}

export function isInsideDrsDetection(car: CarState, cars: CarState[], track: TrackData): boolean {
  for (const dz of track.def.drsZones) {
    if (inWrapRange(car.s, dz.startS, dz.endS)) {
      for (const other of cars) {
        if (other === car) continue;
        const aheadMeters = forwardWrapDist(car.s, other.s) * track.totalLength;
        const gapSec = aheadMeters / Math.max(30, car.speed);
        if (aheadMeters > 4 && gapSec <= 1.05) {
          return true;
        }
      }
    }
  }
  return false;
}

