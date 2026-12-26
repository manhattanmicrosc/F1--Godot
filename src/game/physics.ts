import {
  TrackData,
  TrackSample,
  forwardWrapDist,
  inWrapRange,
} from './tracks';
import {
  AI_DIFFICULTY_SCALE,
  AeroState,
  ControlSettings,
  DriverInfo,
  RaceConfig,
  TIRE_SPECS,
  TeamInfo,
  TireCompound,
  TrackSurface,
} from './types';

// 8-speed F1 seamless gear ratios + final drive tuned to authentic telemetry (1st ~112 -> 8th ~396 km/h theoretical)
export const GEAR_RATIOS = [0, 3.95, 2.92, 2.26, 1.84, 1.56, 1.36, 1.22, 1.12];
export const FINAL_DRIVE = 3.92;
export const WHEEL_RADIUS = 0.36;
export const MAX_RPM = 12800;
export const IDLE_RPM = 4200;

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
  brakeActual: number; // after curve & ABS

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
  aeroState: AeroState;
  slipstreamFactor: number; // 0..1 drag reduction
  turbulenceFactor: number; // 0..1 downforce loss & buffeting
  buffetPhase: number;
  slipMag: number; // 0..1+ for audio/smoke

  // Tires, fuel & pit stops
  tire: TireCompound;
  tireWear: number; // 1 = fresh -> 0.15 = worn
  tireTemp: number; // C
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
  penaltySec: number;
  trackWarnings: number;
  offTrackTimer: number;
  pitSpeedPenalized: boolean;
  wrongWay: boolean;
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
}

export interface CollisionIncident {
  culprit: CarState;
  victim: CarState;
  severity: 'warning' | 'penalty_5s' | 'penalty_10s' | 'red_flag';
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
      // Progressive S-curve: starts gentle near center for fine keyboard taps, then sweeps smoothly to full lock
      const rampShape = counter ? 2.15 : 0.58 + 0.95 * Math.pow(absR, 0.72);
      const rate = Math.max(0.8, settings.steeringAttackRate) * speedMod * rampShape;
      if (target > car.steerRaw) {
        car.steerRaw = Math.min(target, car.steerRaw + rate * dt);
      } else {
        car.steerRaw = Math.max(target, car.steerRaw - rate * dt);
      }
    } else {
      const casterBoost = 1.0 + Math.min(0.75, speedKmh / 210);
      const ret = Math.max(1.5, settings.steeringReturnRate) * casterBoost * dt;
      if (car.steerRaw > 0) car.steerRaw = Math.max(0, car.steerRaw - ret);
      else if (car.steerRaw < 0) car.steerRaw = Math.min(0, car.steerRaw + ret);
    }
  }

  // Authentic speed-sensitive steering lock scaled by user's Max Wheel Lock & Speed-Sensitive slider
  const highSpeedFloorDeg = 3.2 + (1 - settings.speedSensitiveSteer) * 7.8; // 3.2° (high assist) .. 11° (low assist)
  const highSpeedFloorRad = (highSpeedFloorDeg * Math.PI) / 180;
  const falloffSpeed = 52 + (1 - settings.speedSensitiveSteer) * 58;
  const speedRatio = 1 / (1 + Math.pow(speedKmh / falloffSpeed, 1.48));
  const rawMaxRad = highSpeedFloorRad + (baseMaxLockRad - highSpeedFloorRad) * speedRatio;
  const maxSteerRad = Math.min(0.58, rawMaxRad * settings.steeringSensitivity);

  // Progressive curve: higher steeringLinearity gives ultra-fine center control
  const shapedSteer = Math.sign(car.steerRaw) * Math.pow(Math.abs(car.steerRaw), steerLinearity);
  const desiredSteerAngle = shapedSteer * maxSteerRad;
  const rackResponse = settings.inputMode === 'keyboard' ? 14.5 : 19.0;
  car.steerAngle += (desiredSteerAngle - car.steerAngle) * Math.min(1, dt * rackResponse);

  // --- Progressive Throttle & Reverse (Down Arrow) ---
  const wantsReverse = input.reverseHeld && !input.throttleHeld;
  if (gpThrottle !== null) {
    car.throttleRaw = gpThrottle;
  } else {
    const tTarget = input.throttleHeld || wantsReverse ? 1 : 0;
    if (tTarget > car.throttleRaw) {
      const build = Math.max(5.5, settings.throttleAttackRate) * (0.72 + 0.55 * car.throttleRaw);
      car.throttleRaw = Math.min(1, car.throttleRaw + build * dt);
    } else {
      car.throttleRaw = Math.max(0, car.throttleRaw - 12.0 * dt);
    }
  }
  car.throttleActual = Math.pow(car.throttleRaw, Math.max(0.8, Math.min(1.8, settings.throttleProgression)));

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

export function updateAIControls(
  car: CarState,
  allCars: CarState[],
  track: TrackData,
  raceConfig: RaceConfig,
  dt: number
): void {
  const n = track.sampleCount;
  const idx = car.trackIdx;
  const diffScale = AI_DIFFICULTY_SCALE[raceConfig.aiDifficulty];
  const driverScale = 1.005 + car.driver.skillOffset * 1.2;
  const halfW = track.def.width * 0.5;
  // Priority #2: avoid track-limit penalties by keeping a clean margin inside the white lines
  const safeMaxOff = halfW * (raceConfig.fiaRules ? 0.72 : track.hasGravel() ? 0.80 : 0.75);

  const setup = getTrackAISetup(track.def.id);
  car.aiSetupDragMul = setup.dragMul;
  car.aiSetupGripMul = setup.gripMul;
  car.aiSetupLabel = setup.label;

  const isQualifying = raceConfig.sessionMode === 'qualifying';
  const absCurv = Math.abs(track.curvature[(idx + 4) % n]);
  const nextCurvHeavy = Math.abs(track.curvature[(idx + 14) % n]);
  const isCorner = absCurv > 0.0024 || nextCurvHeavy > 0.005;
  const cornerTireMul = isCorner
    ? (0.985 + 0.085 * TIRE_SPECS[car.tire].peakGrip * (0.9 + 0.1 * car.tireWear)) * setup.paceCornerMul
    : 1.02;
  const qualiPush = isQualifying ? 1.032 : 1.0;
  const paceMul = Math.min(1.26, diffScale * driverScale * cornerTireMul * qualiPush);

  const spd = Math.abs(car.speed);
  const lineLookSamples = Math.max(5, Math.min(12, Math.round(5 + spd * 0.065)));
  const lineIdx = (idx + lineLookSamples) % n;
  const desiredOffset = Math.max(-safeMaxOff, Math.min(safeMaxOff, track.aiLineOffset[lineIdx]));

  let attackingClose = false;
  let defendingClose = false;
  let yieldingBlueFlag = false;
  let sideBySideRoom = false;
  let collisionAvoidSpeedCap = Infinity;

  // Continuous forward collision-avoidance check so AI lifts/brakes rather than punting cars ahead
  for (let i = 0; i < allCars.length; i++) {
    const other = allCars[i];
    if (other === car || other.pitStopped || other.finished) continue;
    const dx = other.x - car.x;
    const dz = other.z - car.z;
    if (dx * dx + dz * dz > 34 * 34) continue;
    const ahead = forwardWrapDist(car.s, other.s) * track.totalLength;
    if (ahead > 2.0 && ahead < 26) {
      const latGap = Math.abs(other.lateral - car.lateral);
      if (latGap < 2.65 && car.speed > other.speed + 1.5) {
        // Match or gently trail car ahead if blocked — Priority #2: avoid collisions & penalties
        const safeCap = Math.max(8, other.speed - (ahead < 10 ? 5.5 : 1.2));
        if (safeCap < collisionAvoidSpeedCap) collisionAvoidSpeedCap = safeCap;
      }
    }
  }

  car.aiLaneTimer -= dt;
  if (car.aiLaneTimer <= 0) {
    car.aiLaneTimer = 0.14 + Math.random() * 0.10;
    let override = false;
    let closestThreatDist = Infinity;

    for (let i = 0; i < allCars.length; i++) {
      const other = allCars[i];
      if (other === car || other.pitStopped || other.finished) continue;
      const dx = other.x - car.x;
      const dz = other.z - car.z;
      if (dx * dx + dz * dz > 68 * 68) continue;
      const ahead = forwardWrapDist(car.s, other.s) * track.totalLength;
      const behind = forwardWrapDist(other.s, car.s) * track.totalLength;
      const latGap = other.lateral - car.lateral;

      // Blue flag yielding: lapped backmarker smoothly moves off racing line for faster lapping car
      if (
        behind > 4 &&
        behind < 55 &&
        other.totalProgress - car.totalProgress > 0.72 &&
        other.speed > car.speed + 2.5
      ) {
        const yieldSide = car.lateral >= 0 ? 1 : -1;
        car.aiTargetOffset = yieldSide * Math.min(safeMaxOff, halfW * 0.68);
        yieldingBlueFlag = true;
        override = true;
        break;
      }

      // Immediate side-by-side wheel-to-wheel awareness: give a generous clean car-width + margin
      if ((ahead <= 7.2 && ahead >= 0) || (behind <= 7.2 && behind >= 0)) {
        if (Math.abs(latGap) < 4.5) {
          const pushSign = latGap >= 0 ? -1 : 1;
          car.aiTargetOffset = Math.max(
            -safeMaxOff,
            Math.min(safeMaxOff, other.lateral + pushSign * 3.45)
          );
          sideBySideRoom = true;
          override = true;
          break;
        }
      }

      // Overtaking logic (Priority #1: win cleanly): draft in slipstream on straights, then pull out cleanly
      if (ahead > 7.2 && ahead < 64 && ahead < closestThreatDist && Math.abs(latGap) < 6.0) {
        const closingRate = car.speed - other.speed;
        closestThreatDist = ahead;
        attackingClose = true;
        if (ahead > 22 && absCurv < 0.004 && closingRate < 9) {
          car.aiTargetOffset = Math.max(-safeMaxOff, Math.min(safeMaxOff, other.lateral));
        } else {
          const roomLeft = other.lateral - -safeMaxOff;
          const roomRight = safeMaxOff - other.lateral;
          const passSign =
            roomRight > roomLeft + 0.6 ? 1 : roomLeft > roomRight + 0.6 ? -1 : latGap > 0 ? -1 : 1;
          car.aiTargetOffset = Math.max(
            -safeMaxOff,
            Math.min(safeMaxOff, other.lateral + passSign * 3.95)
          );
        }
        override = true;
      }

      // Smart defensive positioning: cover the inside line smoothly without chopping across a nose
      if (
        !override &&
        behind > 9.5 &&
        behind < 34 &&
        Math.abs(latGap) < 6.5 &&
        other.speed > car.speed - 2
      ) {
        const nextCurv = track.curvature[(idx + 18) % n];
        if (Math.abs(nextCurv) > 0.0032) {
          const insideSide = -Math.sign(nextCurv);
          car.aiTargetOffset = insideSide * Math.min(safeMaxOff, halfW * 0.46);
        } else {
          car.aiTargetOffset = Math.max(
            -safeMaxOff,
            Math.min(safeMaxOff, other.lateral * 0.58)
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
    sideBySideRoom || yieldingBlueFlag ? 0.96 : attackingClose || defendingClose ? 0.88 : 0.72;
  const blendOffset = car.aiTargetOffset * tacticalBlend + desiredOffset * (1 - tacticalBlend);

  if (
    !isQualifying &&
    raceConfig.sessionMode !== 'practice' &&
    raceConfig.laps >= 5 &&
    !car.pitRequested &&
    !car.mandatoryStopDone &&
    car.tireWear < 0.36 &&
    car.lap < raceConfig.laps
  ) {
    car.pitRequested = true;
    car.pitNextTire = car.tire === 'soft' ? 'medium' : 'hard';
  }

  let targetLat = blendOffset;
  const isOffTrack = !car.inPitLane && Math.abs(car.lateral) > halfW + 1.1;
  if (isOffTrack) {
    // Rejoin safely toward track center without whipping across the racing line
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

  // Multi-point forward speed horizon for smooth, realistic braking before hairpins
  const speedIdxNow = (idx + 2) % n;
  const speedIdxMid = (idx + 6) % n;
  const speedIdxFar = (idx + 11) % n;
  const speedIdxVeryFar = (idx + 16) % n;
  let targetSpeed =
    Math.min(
      track.aiSpeedProfile[speedIdxNow],
      track.aiSpeedProfile[speedIdxMid],
      track.aiSpeedProfile[speedIdxFar] * 1.04,
      track.aiSpeedProfile[speedIdxVeryFar] * 1.12
    ) * paceMul;

  if (car.drsActive) targetSpeed *= 1.08;
  if (car.slipstreamFactor > 0.08) targetSpeed *= 1.06;
  if (attackingClose && !isCorner && collisionAvoidSpeedCap === Infinity) targetSpeed *= 1.035;
  if (yieldingBlueFlag) targetSpeed *= 0.84;
  if (isOffTrack) targetSpeed = Math.min(targetSpeed, 36);
  if (collisionAvoidSpeedCap < targetSpeed) targetSpeed = collisionAvoidSpeedCap;

  if (car.inPitLane && car.pitLimiter) {
    targetSpeed = Math.min(targetSpeed, 21.8);
  }

  const speedErr = targetSpeed - car.speed;
  if (speedErr >= -0.25 || spd < 12) {
    // Smooth corner-exit throttle modulation based on steering angle
    const exitCap = Math.abs(car.steerRaw) > 0.65 && spd > 22 ? 0.86 : 1.0;
    car.throttleActual += (exitCap - car.throttleActual) * Math.min(1, dt * 14);
    car.brakeActual = 0;
  } else if (speedErr > -2.4) {
    const partial = Math.max(0.35, 0.9 + speedErr * 0.25);
    car.throttleActual += (partial - car.throttleActual) * Math.min(1, dt * 14);
    car.brakeActual = 0;
  } else {
    car.throttleActual = 0;
    const brakeWant = Math.min(1.0, (-speedErr) * 0.42);
    car.brakeActual += (brakeWant - car.brakeActual) * Math.min(1, dt * 20);
  }
  car.throttleRaw = car.throttleActual;
  car.brakeRaw = car.brakeActual;

  car.drsRequested =
    car.drsAvailable && !yieldingBlueFlag && car.throttleActual > 0.5 && Math.abs(car.steerRaw) < 0.42;
  const ersThreshold = isQualifying
    ? 0.02
    : attackingClose || defendingClose
      ? 0.04
      : setup.ersStraightBias;
  car.ersActive =
    car.ersCharge > ersThreshold &&
    !yieldingBlueFlag &&
    collisionAvoidSpeedCap === Infinity &&
    car.throttleActual > 0.72 &&
    Math.abs(car.steerRaw) < 0.26;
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
  dt: number
): {
  hitWall: number;
  crossedLine: boolean;
  hitWallX?: number;
  hitWallY?: number;
  hitWallZ?: number;
  hitWallSpeed?: number;
} {
  const result: {
    hitWall: number;
    crossedLine: boolean;
    hitWallX?: number;
    hitWallY?: number;
    hitWallZ?: number;
    hitWallSpeed?: number;
  } = { hitWall: 0, crossedLine: false };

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
    if (car.pitTimer >= 2.45) {
      car.pitStopped = false;
      car.pitTimer = 0;
      car.tire = car.pitNextTire;
      car.tireWear = 1.0;
      car.tireTemp = TIRE_SPECS[car.tire].optimalTemp - 6;
      car.pitStopCount++;
      car.mandatoryStopDone = true;
      car.pitRequested = false;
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

  if (car.inPitLane) {
    car.surface = 'pit';
    surfaceGrip = 0.98;
  } else if (absLat <= halfW * 0.55) {
    car.surface = 'line';
    surfaceGrip = 1.04;
  } else if (absLat <= halfW - 0.12) {
    car.surface = 'asphalt';
    surfaceGrip = 0.97;
  } else if (onKerbSide && absLat <= halfW + kerbW + 0.15) {
    car.surface = 'kerb';
    surfaceGrip = track.getKerbGrip();
    surfaceDrag = 0.32;
  } else if (!hasGravel) {
    // Street circuit asphalt runoff (e.g. Monaco)
    car.surface = 'asphalt';
    surfaceGrip = 0.88;
    surfaceDrag = 0.35;
  } else if (absLat <= halfW + kerbW + 1.8) {
    car.surface = 'grass';
    surfaceGrip = 0.62;
    surfaceDrag = 1.45;
  } else {
    car.surface = 'gravel';
    const lowSpdEscape = 1 - Math.min(1, Math.abs(car.speed) / 9.0);
    surfaceGrip = track.getGravelGrip() + 0.18 * lowSpdEscape;
    surfaceDrag = track.getGravelDrag();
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

  const isTesting = Boolean(raceConfig.isTestingGround);
  car.drsAvailable =
    isTesting ||
    (drsEnabledByRace &&
      car.drsZone &&
      !car.inPitLane &&
      (raceConfig.laps === 0 || car.drsEligibleForZone || !raceConfig.fiaRules));
  car.drsActive =
    car.drsAvailable &&
    car.drsRequested &&
    (isTesting || (car.throttleActual > 0.35 && car.brakeActual < 0.15));

  const mass = 798 + car.fuelKg;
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
  const vSq = vLong * vLong;
  const drsDragMul = car.drsActive ? 0.72 : 1.0;
  const slipDragMul = 1.0 - car.slipstreamFactor * 0.21;
  const isHumanCar = car.isPlayer || Boolean(car.isPlayer2);
  const setupDrag = isHumanCar ? 1.0 : (car.aiSetupDragMul ?? 1.0);
  const setupGrip = isHumanCar ? 1.0 : (car.aiSetupGripMul ?? 1.0);
  const airCdA = 1.06 * setupDrag * (1 / car.team.dragEfficiency) * drsDragMul * slipDragMul;
  const aeroDrag = 0.5 * 1.225 * airCdA * vSq * Math.sign(vLong);

  const downforceCoeff =
    3.35 *
    setupGrip *
    car.team.aeroGrip *
    (car.drsActive ? 0.79 : 1.0) *
    (1 - car.turbulenceFactor * 0.25);
  const aeroDownforce = 0.5 * 1.225 * downforceCoeff * vSq;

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

  const weatherGrip =
    raceConfig.weather === 'rain'
      ? 0.89
      : raceConfig.weather === 'overcast'
        ? 0.98
        : 1.0;

  const totalGrip =
    detachedFromCeiling || car.airborne
      ? 0
      : tSpec.peakGrip *
        car.team.mechanicalGrip *
        surfaceGrip *
        weatherGrip *
        wearFactor *
        thermalFactor;

  if (car.shiftCooldown > 0) car.shiftCooldown -= dt;

  const isHuman = car.isPlayer || Boolean(car.isPlayer2);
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

  // Authentic F1 hybrid power curve (ICE ~640 kW + MGU-K 120 kW ERS boost)
  const rpmNorm = car.rpm / MAX_RPM;
  const torqueFactor =
    rpmNorm < 0.35
      ? 0.72 + (rpmNorm / 0.35) * 0.22
      : 0.94 + 0.12 * Math.sin(Math.min(1, (rpmNorm - 0.35) / 0.65) * Math.PI);

  const ersDeploying = car.ersActive && car.throttleActual > 0.18 && car.gear !== -1 && car.ersCharge > 0.02;
  if (ersDeploying) {
    car.ersCharge = Math.max(0, car.ersCharge - 0.16 * dt);
  } else if (car.brakeActual > 0.15 && vLong > 12) {
    car.ersCharge = Math.min(1, car.ersCharge + 0.15 * car.brakeActual * dt);
  } else {
    car.ersCharge = Math.min(1, car.ersCharge + 0.022 * dt);
  }

  let driveThrottle = car.throttleActual;
  const isManualNoTC = isHuman && settings.tractionControl === 'off';
  const shiftDip = car.shiftCooldown > 0.02 ? 0.80 : 1.0;

  let rawDriveForce = 0;
  if (car.gear === -1) {
    if (vLong > -16.5) {
      rawDriveForce = -driveThrottle * 6200 * Math.max(0.1, 1 - Math.abs(vLong) / 18);
    }
  } else {
    const icePowerW = 735000 * car.team.enginePower * torqueFactor * driveThrottle * shiftDip;
    const ersPowerW = ersDeploying ? 125000 * driveThrottle : 0;
    const totalPowerW = icePowerW + ersPowerW;
    // Smooth low-speed torque cap to match real 1st-gear drivetrain torque
    const speedDenom = Math.max(10.5, Math.abs(vLong));
    rawDriveForce = Math.min(18200 * driveThrottle, totalPowerW / speedDenom);
    if (car.pitLimiter && vLong > 21.7) {
      rawDriveForce *= Math.max(0, 1 - (vLong - 21.7) * 1.45);
    }
  }

  // Real road grade gravity (positive ty = uphill -> pulls backward)
  const gradeGravityForce = -mass * 9.81 * _sample.ty;

  // Longitudinal braking with downforce-boosted F1 peak G and ABS modulation
  const maxBrakeForce = normalLoad * Math.min(2.65, totalGrip * 1.62);
  const absMul = isHuman && !settings.abs && car.brakeActual > 0.88 ? 0.86 : 1.0;
  const brakeForce = car.brakeActual * maxBrakeForce * absMul;
  const longBrake = vLong > 0.25 ? -brakeForce : vLong < -0.25 ? brakeForce : 0;

  // Estimate longitudinal accel for realistic dynamic weight transfer
  const estLongForce = rawDriveForce + longBrake + gradeGravityForce - aeroDrag;
  const longAccelEst = estLongForce / mass;
  const frontWeight = Math.max(0.36, Math.min(0.57, 0.455 - longAccelEst * 0.0031));
  const rearWeight = 1 - frontWeight;
  const frontLoad = normalLoad * frontWeight;
  const rearLoad = normalLoad * rearWeight;

  // Rear traction limit (TC smoothly modulates excess throttle; TC Off lets tires spin/slide!)
  // Keep a fair low-speed breakaway floor so cars in gravel can always accelerate forward from 0 km/h
  const lowSpdBreakaway = car.surface === 'gravel' ? 2800 : 2200;
  const maxRearLongGrip = Math.max(lowSpdBreakaway, rearLoad * totalGrip * 1.32);
  let driveForce = rawDriveForce;
  let rearSpinRatio = 0;
  if (Math.abs(rawDriveForce) > maxRearLongGrip && car.gear !== -1) {
    if (!isManualNoTC) {
      const tcAllow = settings.tractionControl === 'full' ? 1.04 : 1.15;
      driveForce = Math.sign(rawDriveForce) * maxRearLongGrip * tcAllow;
      rearSpinRatio = 0.20;
    } else {
      const excess = Math.abs(rawDriveForce) - maxRearLongGrip;
      driveForce = Math.sign(rawDriveForce) * (maxRearLongGrip + excess * 0.28);
      rearSpinRatio = Math.min(0.65, excess / maxRearLongGrip);
    }
  }

  // Speed-dependent off-track drag: light breakaway from standstill, heavy drag at racing speed
  const speedDragScale = 0.14 + 0.86 * Math.min(1, Math.abs(vLong) / 9.0);
  const rollingResMag = 240 + surfaceDrag * 920 * speedDragScale;
  const rollingRes = rollingResMag * (Math.abs(vLong) > 0.05 ? Math.sign(vLong) : 0);
  const netLongForce = driveForce + longBrake + gradeGravityForce - aeroDrag - rollingRes;

  // Friction circle: heavy braking or hard throttle realistically consumes part of the tire's lateral grip budget
  const brakeLoadFrac = Math.min(0.88, Math.abs(longBrake) / Math.max(1200, normalLoad * totalGrip * 1.65));
  const driveLoadFrac = Math.min(0.82, Math.abs(driveForce) / Math.max(1200, rearLoad * totalGrip * 1.35));
  const frontLatBudget = Math.sqrt(Math.max(0.34, 1 - brakeLoadFrac * brakeLoadFrac * 0.56));
  const rearLatBudget = Math.sqrt(
    Math.max(0.32, 1 - Math.max(brakeLoadFrac * 0.68, driveLoadFrac) ** 2 * 0.58 - rearSpinRatio * 0.30)
  );

  // Balanced F1 slip-angle & planted high-speed rear stability (prevents snap-spinouts while staying crisp on turn-in)
  const vLongSafe = Math.max(2.8, Math.abs(vLong));
  const steerDir = car.steerAngle * (vLong >= -0.2 ? 1 : -1);
  const frontSlipAngle = Math.atan2(vLat + car.angularVel * 1.62, vLongSafe) - steerDir;
  const rearSlipAngle = Math.atan2(vLat - car.angularVel * 1.56, vLongSafe);

  const turbBuffet =
    car.turbulenceFactor > 0.1
      ? Math.sin(car.buffetPhase) * car.turbulenceFactor * 360
      : 0;

  const frontLatForce = -pacejkaLateral(frontSlipAngle, totalGrip * 1.04 * frontLatBudget) * frontLoad * 1.02;
  const rearLatForce = -pacejkaLateral(rearSlipAngle, totalGrip * 1.24 * rearLatBudget) * rearLoad * 1.12;

  const speedBlend = Math.min(1, Math.abs(vLong) / 3.8);
  const netLatForce = (frontLatForce + rearLatForce) * speedBlend + turbBuffet;
  const yawTorque = (frontLatForce * 1.62 - rearLatForce * 1.56) * speedBlend;
  const yawInertia = 2120;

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

    // Aero + self-aligning yaw damping tuned for crisp turn-in & calm high-speed cornering
    car.angularVel *= Math.exp(-dt * (2.65 + Math.abs(vLong) * 0.024));
    if (Math.abs(car.steerRaw) < 0.03 && Math.abs(vLong) > 8) {
      vLat *= Math.exp(-dt * 2.4);
    }
    if (Math.abs(vLong) < 0.35 && car.throttleActual < 0.02 && (car.brakeActual > 0.12 || Math.abs(vLong) < 0.08)) {
      vLong = 0;
      vLat = 0;
      car.angularVel = 0;
    }
  }

  if (vLong > 105) vLong = 105;
  if (vLong < -17) vLong = -17;

  const slip = Math.max(Math.abs(frontSlipAngle), Math.abs(rearSlipAngle));
  car.slipMag = Math.abs(vLong) > 6 ? Math.min(1.6, slip * 2.9 + rearSpinRatio * 0.65) : rearSpinRatio * 0.5;

  const distStep = Math.abs(vLong) * dt;
  car.tireWear = Math.max(
    0.15,
    car.tireWear - tSpec.wearPerMeter * distStep * (1 + car.slipMag * 0.85 + car.turbulenceFactor * 0.20)
  );
  const heatGain = (Math.abs(vLat) * 0.16 + car.brakeActual * 0.9 + car.slipMag * 1.45) * tSpec.heatRate;
  const coolLoss = (car.tireTemp - 28) * 0.025 * (0.4 + Math.min(1, Math.abs(vLong) / 80));
  car.tireTemp = Math.max(45, Math.min(142, car.tireTemp + (heatGain - coolLoss) * dt));

  car.yaw += car.angularVel * dt;
  const nfx = Math.sin(car.yaw);
  const nfz = Math.cos(car.yaw);
  const nrx = Math.cos(car.yaw);
  const nrz = -Math.sin(car.yaw);

  car.vx = vLong * nfx + vLat * nrx;
  car.vz = vLong * nfz + vLat * nrz;
  car.x += car.vx * dt;
  car.z += car.vz * dt;
  car.speed = vLong;
  car.wheelSpin += (vLong / WHEEL_RADIUS) * dt;

  // --- 4-Corner FIA Barrier Collision (per-track barrier offset & height) ---
  track.findClosest(car.x, car.z, car.s, _closestOut);
  track.sampleAtS(_closestOut.s, _sample);

  const rLenXZ = Math.hypot(_sample.nx, _sample.nz) || 1;
  const wallNx = _sample.nx / rLenXZ;
  const wallNz = _sample.nz / rLenXZ;

  const nextSurfaceBank = _sample.bank;
  {
    const baseBarrierLat = track.getBarrierOffset() - 0.12;

    let leftWallLat = -baseBarrierLat;
    let rightWallLat = baseBarrierLat;
    const pitActiveHere = track.isPitActive[_closestOut.idx] === 1;
    const pitSide = track.def.pitSide;

    if (pitActiveHere) {
      const pitOuter = track.pitOffset[_closestOut.idx] + pitSide * 5.2;
      if (pitSide < 0) {
        leftWallLat = Math.min(leftWallLat, pitOuter);
      } else {
        rightWallLat = Math.max(rightWallLat, pitOuter);
      }
    }

    const halfCarW = 0.96;
    const frontLen = 2.78;
    const rearLen = -2.28;
    const cornerLocalX = [-halfCarW, halfCarW, -halfCarW, halfCarW];
    const cornerLocalZ = [frontLen, frontLen, rearLen, rearLen];

    const wallTx = _sample.tx;
    const wallTz = _sample.tz;
    const tLenXZ = Math.hypot(wallTx, wallTz) || 1;
    const tnx = wallTx / tLenXZ;
    const tnz = wallTz / tLenXZ;

    const applyWallCollision = (
      penetration: number,
      hitSign: number,
      _hitLeverZ: number,
      contactX: number,
      contactZ: number,
      isSoftBarrier: boolean
    ) => {
      // Push cleanly out of the barrier along the true wall normal (plus slight slop)
      const outNx = -wallNx * hitSign;
      const outNz = -wallNz * hitSign;
      car.x += outNx * (penetration + 0.008);
      car.z += outNz * (penetration + 0.008);

      const invM = 1 / mass;
      const invI = 1 / 2120;
      const rxC = contactX - car.x;
      const rzC = contactZ - car.z;

      // Exact contact-point velocity (v + omega x r) in this XZ coordinate frame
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

        // Pure rigid-body restitution & Coulomb barrier friction — ZERO auto-glide or track alignment!
        const restitution = isSoftBarrier ? (impactSpeed > 14 ? 0.14 : 0.2) : 0.28;
        const rCrossN = rzC * outNx - rxC * outNz;
        const effInvMassN = invM + rCrossN * rCrossN * invI;
        const jN = (-(1 + restitution) * vn) / effInvMassN;

        car.vx += outNx * jN * invM;
        car.vz += outNz * jN * invM;
        car.angularVel += rCrossN * jN * invI;

        // Tangential Coulomb friction impulse from scraping the barrier surface
        const vt = vcpX * tnx + vcpZ * tnz;
        const rCrossT = rzC * tnx - rxC * tnz;
        const effInvMassT = invM + rCrossT * rCrossT * invI;
        const rawJT = -vt / effInvMassT;
        const mu = isSoftBarrier ? 0.42 : 0.26;
        const jT = Math.max(-mu * jN, Math.min(mu * jN, rawJT));

        car.vx += tnx * jT * invM;
        car.vz += tnz * jT * invM;
        car.angularVel += rCrossT * jT * invI;

        // Clamp unrealistic pinball spin from extreme corner spikes
        car.angularVel = Math.max(-5.5, Math.min(5.5, car.angularVel));
      } else if (penetration > 0.01) {
        // Resting contact friction against the wall without redirecting heading
        const vt = car.vx * tnx + car.vz * tnz;
        const damp = Math.min(1, 0.08 + penetration * 0.15);
        car.vx -= tnx * vt * damp * 0.15;
        car.vz -= tnz * vt * damp * 0.15;
        car.angularVel *= 0.9;
      }
    };

    let maxPenetration = 0;
    let hitSign = 0;
    let hitLeverZ = 0;
    let hitWX = car.x;
    let hitWZ = car.z;

    for (let c = 0; c < 4; c++) {
      const lx = cornerLocalX[c];
      const lz = cornerLocalZ[c];
      const wx = car.x + lz * nfx + lx * nrx;
      const wz = car.z + lz * nfz + lx * nrz;
      const cornerLat = (wx - _sample.x) * wallNx + (wz - _sample.z) * wallNz;

      if (cornerLat > rightWallLat) {
        const pen = cornerLat - rightWallLat;
        if (pen > maxPenetration) {
          maxPenetration = pen;
          hitSign = 1;
          hitLeverZ = lz;
          hitWX = wx;
          hitWZ = wz;
        }
      } else if (cornerLat < leftWallLat) {
        const pen = leftWallLat - cornerLat;
        if (pen > maxPenetration) {
          maxPenetration = pen;
          hitSign = -1;
          hitLeverZ = lz;
          hitWX = wx;
          hitWZ = wz;
        }
      }
    }

    if (maxPenetration > 0 && hitSign !== 0) {
      applyWallCollision(
        maxPenetration,
        hitSign,
        hitLeverZ,
        hitWX,
        hitWZ,
        track.def.environmentType !== 'harbour'
      );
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
        let pitLeverZ = 0;
        let pHitWX = car.x;
        let pHitWZ = car.z;

        for (let c = 0; c < 4; c++) {
          const lx = cornerLocalX[c];
          const lz = cornerLocalZ[c];
          const wx = car.x + lz * nfx + lx * nrx;
          const wz = car.z + lz * nfz + lx * nrz;
          const cornerLat = (wx - _sample.x) * wallNx + (wz - _sample.z) * wallNz;

          if (wasOnTrackSide) {
            const limit = wallCenterLat - pitSide * wallHalfThick;
            const pen = (cornerLat - limit) * pitSide;
            if (pen > pitPen) {
              pitPen = pen;
              pitHitSign = pitSide;
              pitLeverZ = lz;
              pHitWX = wx;
              pHitWZ = wz;
            }
          } else {
            const limit = wallCenterLat + pitSide * wallHalfThick;
            const pen = (limit - cornerLat) * pitSide;
            if (pen > pitPen) {
              pitPen = pen;
              pitHitSign = -pitSide;
              pitLeverZ = lz;
              pHitWX = wx;
              pHitWZ = wz;
            }
          }
        }

        if (pitPen > 0 && pitHitSign !== 0) {
          applyWallCollision(pitPen, pitHitSign, pitLeverZ, pHitWX, pHitWZ, false);
        }
      }
    }

    track.sampleAtS(car.s, _sample);
    // Exact single-source-of-truth height matching trackBuilder.ts (zero sinking or floating!)
    const roadY = track.getSurfaceHeightAt(car.s, car.lateral);
    const dirDot = nfx * _sample.tx + nfz * _sample.tz;
    const roadSlopeVy = car.speed * _sample.ty * (dirDot >= 0 ? 1 : -1);
    const nextY = car.y + (car.vy ?? 0) * dt;

    if (nextY > roadY + 0.045) {
      car.airborne = true;
      car.y = nextY;
    } else {
      const descentDiff = roadSlopeVy - (car.vy ?? 0);
      if (car.airborne && descentDiff > 2.2) {
        result.hitWall = Math.max(result.hitWall, Math.min(0.85, descentDiff / 16));
        result.hitWallX = car.x;
        result.hitWallY = roadY;
        result.hitWallZ = car.z;
        result.hitWallSpeed = descentDiff;
        car.vy = roadSlopeVy + descentDiff * 0.14;
      } else {
        car.vy = Math.max(car.vy ?? 0, roadSlopeVy);
      }
      car.y = roadY;
      car.airborne = false;
      car.fallOffset = 0;
    }
  }

  // Front-tire point distance speedometer strictly over a 1/60s rolling window (real wheel-hub world travel!)
  const ftX = car.x + nfx * 1.62 - nrx * 0.80;
  const ftY = car.y + WHEEL_RADIUS;
  const ftZ = car.z + nfz * 1.62 - nrz * 0.80;
  if (car._frontTireX === undefined || car._frontTireY === undefined || car._frontTireZ === undefined) {
    car._frontTireX = ftX;
    car._frontTireY = ftY;
    car._frontTireZ = ftZ;
    car._speedWinDist = 0;
    car._speedWinTime = 0;
  } else {
    const rawFtStep = Math.hypot(ftX - car._frontTireX, ftY - car._frontTireY, ftZ - car._frontTireZ);
    const ftStep = Number.isFinite(rawFtStep) ? Math.min(rawFtStep, 180 * dt) : 0;
    car._frontTireX = ftX;
    car._frontTireY = ftY;
    car._frontTireZ = ftZ;
    car.odometerMeters += ftStep;

    const winDist = (car._speedWinDist ?? 0) + ftStep;
    const winTime = (car._speedWinTime ?? 0) + dt;
    if (winTime >= 1 / 60 - 1e-6) {
      const measured = winDist / winTime;
      car.measuredSpeedMs =
        measured < 0.08 && Math.hypot(car.vx, car.vy ?? 0, car.vz) < 0.08 && car.throttleActual < 0.02
          ? 0
          : measured;
      car._speedWinDist = 0;
      car._speedWinTime = 0;
    } else {
      car._speedWinDist = winDist;
      car._speedWinTime = winTime;
    }
  }

  const targetPitch = Math.max(-0.045, Math.min(0.045, -longAccelEst * 0.0014));
  const latAccelEst = car.angularVel * vLong;
  const targetRoll =
    nextSurfaceBank - Math.max(-0.055, Math.min(0.055, latAccelEst * 0.0013));
  car.pitch += (targetPitch - car.pitch) * Math.min(1, dt * 10);
  let rollDiff = targetRoll - car.roll;
  while (rollDiff > Math.PI) rollDiff -= Math.PI * 2;
  while (rollDiff < -Math.PI) rollDiff += Math.PI * 2;
  car.roll += rollDiff * Math.min(1, dt * 14);

  const dotForward = nfx * _sample.tx + nfz * _sample.tz;
  car.wrongWay = dotForward < -0.35 && car.speed > 4;

  if (raceConfig.fiaRules && !car.inPitLane && Math.abs(car.lateral) > halfW + 1.55) {
    car.offTrackTimer += dt;
    if (car.offTrackTimer > 0.65) {
      car.trackWarnings++;
      car.offTrackTimer = -2.2;
      if (car.trackWarnings >= 4) {
        car.penaltySec += 5;
      }
    }
  } else {
    car.offTrackTimer = Math.max(0, car.offTrackTimer - dt * 0.8);
  }

  if (!car.finished) {
    car.currentLapTime += dt;
    const sec: 1 | 2 | 3 = car.s < 0.333 ? 1 : car.s < 0.666 ? 2 : 3;
    car.sector = sec;

    if (car.prevS > 0.82 && car.s < 0.18 && dotForward > 0.1) {
      result.crossedLine = true;
      if (car.currentLapTime > 12) {
        car.lastLapTime = car.currentLapTime;
        if (car.bestLapTime === 0 || car.lastLapTime < car.bestLapTime) {
          car.bestLapTime = car.lastLapTime;
        }
      }
      car.currentLapTime = 0;
      car.lap++;
      if (raceConfig.laps > 0 && car.lap > raceConfig.laps) {
        car.finished = true;
        car.finishTime = raceElapsed + car.penaltySec;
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

export function resolveCarCollisions(
  cars: CarState[],
  fiaRules = true,
  outIncidents?: CollisionIncident[]
): number {
  let maxPlayerImpact = 0;
  const incidents = outIncidents ?? _collisionIncidents;
  incidents.length = 0;

  const halfW = 0.99;
  const halfL = 2.48;
  const broadRadSq = 5.6 * 5.6;
  const invI = 1 / 2120;

  for (let i = 0; i < cars.length; i++) {
    const a = cars[i];
    if (a.pitStopped) continue;

    const afx = Math.sin(a.yaw);
    const afz = Math.cos(a.yaw);
    const arx = afz;
    const arz = -afx;
    const invMA = 1 / (798 + a.fuelKg);

    for (let j = i + 1; j < cars.length; j++) {
      const b = cars[j];
      if (b.pitStopped) continue;

      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const dSq = dx * dx + dz * dz;
      if (dSq > broadRadSq || dSq < 0.0001) continue;

      const bfx = Math.sin(b.yaw);
      const bfz = Math.cos(b.yaw);
      const brx = bfz;
      const brz = -bfx;

      let minOverlap = Infinity;
      let mtvX = 0;
      let mtvZ = 0;

      // Unrolled 4-axis SAT test (zero heap allocations per pair!)
      // Axis 0: (arx, arz)
      let ax = arx; let az = arz;
      let projA = halfW;
      let projB = halfW * Math.abs(brx * ax + brz * az) + halfL * Math.abs(bfx * ax + bfz * az);
      let cDist = dx * ax + dz * az;
      let ov = projA + projB - Math.abs(cDist);
      if (ov <= 0) continue;
      if (ov < minOverlap) { minOverlap = ov; const sg = cDist >= 0 ? 1 : -1; mtvX = ax * sg; mtvZ = az * sg; }

      // Axis 1: (afx, afz)
      ax = afx; az = afz;
      projA = halfL;
      projB = halfW * Math.abs(brx * ax + brz * az) + halfL * Math.abs(bfx * ax + bfz * az);
      cDist = dx * ax + dz * az;
      ov = projA + projB - Math.abs(cDist);
      if (ov <= 0) continue;
      if (ov < minOverlap) { minOverlap = ov; const sg = cDist >= 0 ? 1 : -1; mtvX = ax * sg; mtvZ = az * sg; }

      // Axis 2: (brx, brz)
      ax = brx; az = brz;
      projA = halfW * Math.abs(arx * ax + arz * az) + halfL * Math.abs(afx * ax + afz * az);
      projB = halfW;
      cDist = dx * ax + dz * az;
      ov = projA + projB - Math.abs(cDist);
      if (ov <= 0) continue;
      if (ov < minOverlap) { minOverlap = ov; const sg = cDist >= 0 ? 1 : -1; mtvX = ax * sg; mtvZ = az * sg; }

      // Axis 3: (bfx, bfz)
      ax = bfx; az = bfz;
      projA = halfW * Math.abs(arx * ax + arz * az) + halfL * Math.abs(afx * ax + afz * az);
      projB = halfL;
      cDist = dx * ax + dz * az;
      ov = projA + projB - Math.abs(cDist);
      if (ov <= 0) continue;
      if (ov < minOverlap) { minOverlap = ov; const sg = cDist >= 0 ? 1 : -1; mtvX = ax * sg; mtvZ = az * sg; }

      if (minOverlap <= 0) continue;

      const invMB = 1 / (798 + b.fuelKg);
      const totalInvM = invMA + invMB;

      const sepTotal = minOverlap * 1.04 + 0.006;
      const wA = invMA / totalInvM;
      const wB = invMB / totalInvM;
      a.x -= mtvX * sepTotal * wA;
      a.z -= mtvZ * sepTotal * wA;
      b.x += mtvX * sepTotal * wB;
      b.z += mtvZ * sepTotal * wB;

      // Scalar support points (zero tuple allocation)
      const sAR = mtvX * arx + mtvZ * arz >= 0 ? halfW : -halfW;
      const sAF = mtvX * afx + mtvZ * afz >= 0 ? halfL : -halfL;
      const sBR = -mtvX * brx - mtvZ * brz >= 0 ? halfW : -halfW;
      const sBF = -mtvX * bfx - mtvZ * bfz >= 0 ? halfL : -halfL;
      const cpX = (a.x + sAR * arx + sAF * afx + b.x + sBR * brx + sBF * bfx) * 0.5;
      const cpZ = (a.z + sAR * arz + sAF * afz + b.z + sBR * brz + sBF * bfz) * 0.5;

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
          // Favor attributing fault to the trailing car punting the car ahead, or faster striker
          const aBehind = a.totalProgress < b.totalProgress;
          const aScore = aIntoB + (aBehind ? 2.4 : 0) + (a.isPlayer || a.isPlayer2 ? 0 : 0.4);
          const bScore = bIntoA + (!aBehind ? 2.4 : 0) + (b.isPlayer || b.isPlayer2 ? 0 : 0.4);
          const culprit = aScore >= bScore ? a : b;
          const victim = culprit === a ? b : a;

          if ((culprit.stewardCooldown ?? 0) <= 0 && (victim.stewardCooldown ?? 0) <= 0) {
            culprit.stewardCooldown = 2.8;
            victim.stewardCooldown = 1.6;

            let severity: CollisionIncident['severity'] = 'warning';
            let reason = 'AVOIDABLE CONTACT';
            if (impactSpd >= 16.5) {
              severity = 'red_flag';
              reason = 'SEVERE COLLISION — TRACK BLOCKED';
              culprit.penaltySec += 10;
            } else if (impactSpd >= 9.5) {
              severity = 'penalty_10s';
              reason = 'SERIOUS COLLISION';
              culprit.penaltySec += 10;
            } else if (impactSpd >= 4.8) {
              severity = 'penalty_5s';
              reason = 'CAUSING A COLLISION';
              culprit.penaltySec += 5;
            } else {
              culprit.trackWarnings++;
            }

            if (involvesHuman || severity === 'red_flag' || severity === 'penalty_10s') {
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

