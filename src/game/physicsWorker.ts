import {
  computeSimDigest,
  PHYSICS_SPEC,
  unpackSanitizedInputInto,
  type SanitizedInputPacket,
} from './antiCheat';
import {
  evaluateAerodynamics,
  IDLE_RPM,
  isInsideDrsDetection,
  resolveCarCollisions,
  stepCarPhysics,
  updateAIControls,
  updateProgressiveControls,
  type CarState,
  type CollisionIncident,
} from './physics';
import {
  attachSharedTelemetryViews,
  beginSharedWrite,
  CAR_SLOT,
  encodeSurface,
  encodeTire,
  endSharedWrite,
  FLAG_BIT,
  FLOATS_PER_CAR,
  HDR_F32,
  HDR_I32,
  MAX_SHARED_CARS,
  type SharedTelemetryViews,
  TOTAL_SHARED_BYTES,
} from './sharedBuffer';
import { getTrackById, TrackData } from './tracks';
import type { ControlSettings, RaceConfig, WeatherPreset } from './types';
import {
  createWeatherState,
  setWeatherTarget,
  stepWeatherState,
  type WeatherState,
} from './weatherMachine';

/**
 * Dedicated Web Worker running the deterministic fixed-timestep physics engine,
 * AI racecraft, weather state machine, collision resolution, and anti-cheat checks.
 * Writes car kinematics & weather telemetry directly into SharedArrayBuffer (or a
 * double-buffered transferable ArrayBuffer fallback) with zero JSON copying.
 */

export interface PhysicsWorkerCarInit {
  id: string;
  team: CarState['team'];
  driver: CarState['driver'];
  isPlayer: boolean;
  isPlayer2: boolean;
  playerNum?: 1 | 2;
  index: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  s: number;
  lateral: number;
  tire: CarState['tire'];
  fuelKg: number;
  isTesting: boolean;
}

export type PhysicsWorkerCommand =
  | {
      type: 'init';
      buffer: ArrayBufferLike;
      isShared: boolean;
      trackId: string;
      raceConfig: RaceConfig;
      settings: ControlSettings;
      cars: PhysicsWorkerCarInit[];
    }
  | {
      type: 'step';
      dt: number;
      phaseCode: number; // 0=opening, 1=countdown, 2=racing, 3=testing, 4=paused, 5=finished
      raceElapsed: number;
      drsEnabledByRace: boolean;
      inputP1Flags: number;
      inputP1Mouse: number | null;
      inputP2Flags?: number;
      inputP2Mouse?: number | null;
      /** Returned transferable ArrayBuffer from main thread (avoids per-tick slice/alloc) */
      returnBuffer?: ArrayBuffer;
    }
  | { type: 'settings'; settings: ControlSettings }
  | { type: 'weather'; preset: WeatherPreset }
  | { type: 'config'; raceConfig: RaceConfig }
  | { type: 'setGear'; carId: string; gear: number }
  | {
      type: 'setPitState';
      carId: string;
      pitLimiter?: boolean;
      pitRequested?: boolean;
      pitNextTire?: CarState['tire'];
    }
  | {
      type: 'setCarPose';
      carId: string;
      x: number;
      y: number;
      z: number;
      yaw: number;
      s: number;
      lateral: number;
      speedMs: number;
      gear: number;
      resetLapTimers?: boolean;
    };

export interface PhysicsWorkerEvent {
  type: 'sync';
  tick: number;
  digest: number;
  /** Only populated when SharedArrayBuffer is unavailable (fallback copy) */
  fallbackBuffer?: ArrayBuffer;
  hitWallMax: number;
  hitWallX: number;
  hitWallY: number;
  hitWallZ: number;
  scrapeMax?: number;
  scrapeX?: number;
  scrapeY?: number;
  scrapeZ?: number;
  boostTriggered?: boolean;
  brakeLock?: boolean;
  boostActive?: boolean;
  bumpMax: number;
  crossedLinePlayer: boolean;
  crossedLinePlayer2: boolean;
  crossedLineCars: Array<{
    carId: string;
    lap: number;
    position: number;
    lapTimeMs: number;
    sector1Ms: number;
    sector2Ms: number;
    sector3Ms: number;
    tire: CarState['tire'];
    pitted: boolean;
  }>;
  incidents: Array<{
    culpritId: string;
    victimId: string;
    severity: CollisionIncident['severity'];
    relSpeed: number;
    reason: string;
  }>;
  carMeta?: Array<{
    bestLapTime: number;
    lastLapTime: number;
    penaltySec: number;
    trackWarnings: number;
    pitStopCount: number;
    pitTimer: number;
    finishTime: number;
    sector: 1 | 2 | 3;
    downforceKg: number;
    gravityLoadKg: number;
    slipstreamFactor: number;
    turbulenceFactor: number;
    stewardPoints: number;
    dsqReason?: string;
    drsOpenFrac?: number;
    brakeHealth?: number;
    brakesFailed?: boolean;
  }>;
}

let views: SharedTelemetryViews | null = null;
let trackData: TrackData | null = null;
let raceConfig: RaceConfig | null = null;
let settings: ControlSettings | null = null;
let cars: CarState[] = [];
let weatherState: WeatherState = createWeatherState('golden');
let simTick = 0;
let accumulator = 0;
const _p1In: SanitizedInputPacket = {
  throttleHeld: false,
  brakeHeld: false,
  reverseHeld: false,
  leftHeld: false,
  rightHeld: false,
  drsHeld: false,
  ersHeld: false,
  lookBackHeld: false,
  mouseSteer: null,
};
const _p2In: SanitizedInputPacket = {
  throttleHeld: false,
  brakeHeld: false,
  reverseHeld: false,
  leftHeld: false,
  rightHeld: false,
  drsHeld: false,
  ersHeld: false,
  lookBackHeld: false,
  mouseSteer: null,
};
let aeroTick = 0;
let evolutionTick = 0;
const incidentsTmp: CollisionIncident[] = [];

function packSharedFrame(phaseCode: number, raceElapsed: number): number {
  if (!views) return 0;
  const oddSeq = beginSharedWrite(views);

  const count = Math.min(MAX_SHARED_CARS, cars.length);
  const player = cars.find((c) => c.isPlayer) ?? cars[0];
  const digest = computeSimDigest(simTick, raceElapsed, count, player ? player.totalProgress : 0);

  views.headerI32[HDR_I32.TICK] = simTick;
  views.headerI32[HDR_I32.CAR_COUNT] = count;
  views.headerI32[HDR_I32.DIGEST] = digest;
  views.headerI32[HDR_I32.PHASE_CODE] = phaseCode;

  views.headerF32[HDR_F32.RACE_ELAPSED] = raceElapsed;
  views.headerF32[HDR_F32.WETNESS] = weatherState.wetness;
  views.headerF32[HDR_F32.CLOUD_COVERAGE] = weatherState.cloudCoverage;
  views.headerF32[HDR_F32.SUN_ELEVATION_DEG] = weatherState.sunElevationDeg;
  views.headerF32[HDR_F32.SUN_AZIMUTH_OFFSET_DEG] = weatherState.sunAzimuthOffsetDeg;
  views.headerF32[HDR_F32.AMBIENT_TEMP_C] = weatherState.ambientTempC;
  views.headerF32[HDR_F32.TRACK_TEMP_C] = weatherState.trackTempC;
  views.headerF32[HDR_F32.GRIP_FACTOR] = weatherState.gripFactor;

  const out = views.carsF32;
  for (let i = 0; i < count; i++) {
    const c = cars[i];
    const base = i * FLOATS_PER_CAR;
    let flags = 0;
    if (c.inPitLane) flags |= FLAG_BIT.IN_PIT_LANE;
    if (c.pitLimiter) flags |= FLAG_BIT.PIT_LIMITER;
    if (c.pitRequested) flags |= FLAG_BIT.PIT_REQUESTED;
    if (c.pitStopped) flags |= FLAG_BIT.PIT_STOPPED;
    if (c.wrongWay) flags |= FLAG_BIT.WRONG_WAY;
    if (c.finished) flags |= FLAG_BIT.FINISHED;
    if (c.jumpStart) flags |= FLAG_BIT.JUMP_START;
    if (c.airborne) flags |= FLAG_BIT.AIRBORNE;
    if (c.detachedFromCeiling) flags |= FLAG_BIT.DETACHED;
    if (c.mandatoryStopDone) flags |= FLAG_BIT.MANDATORY_STOP_DONE;
    if (c.pitSpeedPenalized) flags |= FLAG_BIT.PIT_SPEED_PENALIZED;
    if (c.drsAvailable) flags |= FLAG_BIT.DRS_AVAILABLE;
    if (c.disqualified) flags |= FLAG_BIT.DISQUALIFIED;
    if (c.driveThroughPending) flags |= FLAG_BIT.DRIVE_THROUGH;

    out[base + CAR_SLOT.X] = c.x;
    out[base + CAR_SLOT.Y] = c.y;
    out[base + CAR_SLOT.Z] = c.z;
    out[base + CAR_SLOT.YAW] = c.yaw;
    out[base + CAR_SLOT.PITCH] = c.pitch;
    out[base + CAR_SLOT.ROLL] = c.roll;
    out[base + CAR_SLOT.VX] = c.vx;
    out[base + CAR_SLOT.VY] = c.vy ?? 0;
    out[base + CAR_SLOT.VZ] = c.vz;
    out[base + CAR_SLOT.SPEED_MS] = c.speed;
    out[base + CAR_SLOT.WHEEL_SPIN] = c.wheelSpin;
    out[base + CAR_SLOT.STEER_ANGLE] = c.steerAngle;
    out[base + CAR_SLOT.STEER_RAW] = c.steerRaw;
    out[base + CAR_SLOT.THROTTLE] = c.throttleActual;
    out[base + CAR_SLOT.BRAKE] = c.brakeActual;
    out[base + CAR_SLOT.GEAR] = c.gear;
    out[base + CAR_SLOT.RPM] = c.rpm;
    out[base + CAR_SLOT.ERS_CHARGE] = c.ersCharge;
    out[base + CAR_SLOT.ERS_ACTIVE] = c.ersActive ? 1 : 0;
    out[base + CAR_SLOT.DRS_ACTIVE] = c.drsActive ? 1 : 0;
    out[base + CAR_SLOT.DRS_ZONE] = c.drsZone ? 1 : 0;
    out[base + CAR_SLOT.SLIP_MAG] = c.slipMag;
    out[base + CAR_SLOT.SURFACE_CODE] = encodeSurface(c.surface);
    out[base + CAR_SLOT.TIRE_CODE] = encodeTire(c.tire);
    out[base + CAR_SLOT.TIRE_WEAR] = c.tireWear;
    out[base + CAR_SLOT.TIRE_TEMP] = c.tireTemp;
    out[base + CAR_SLOT.FUEL_KG] = c.fuelKg;
    out[base + CAR_SLOT.FLAGS_BITS] = flags;
    out[base + CAR_SLOT.LAP] = c.lap;
    out[base + CAR_SLOT.TOTAL_PROGRESS] = c.totalProgress;
    out[base + CAR_SLOT.CURRENT_LAP_S] = c.currentLapTime;
    out[base + CAR_SLOT.ODOMETER_M] = c.odometerMeters;
  }

  endSharedWrite(views, oddSeq);
  return digest;
}

self.onmessage = (event: MessageEvent<PhysicsWorkerCommand>) => {
  const msg = event.data;
  if (!msg || typeof msg !== 'object') return;

  if (msg.type === 'init') {
    views = attachSharedTelemetryViews(msg.buffer, msg.isShared);
    raceConfig = msg.raceConfig;
    settings = msg.settings;
    trackData = new TrackData(getTrackById(msg.trackId));
    const sm = msg.raceConfig.sessionMode ?? 'race';
    trackData.initEvolution(
      msg.raceConfig.weather ?? 'golden',
      sm === 'qualifying' || sm === 'race'
    );
    weatherState = createWeatherState(msg.raceConfig.weather ?? 'golden');
    simTick = 0;
    accumulator = 0;
    aeroTick = 0;
    evolutionTick = 0;

    cars = msg.cars.map((c) => ({
      id: c.id,
      team: c.team,
      driver: c.driver,
      isPlayer: c.isPlayer,
      isPlayer2: c.isPlayer2,
      playerNum: c.playerNum,
      index: c.index,
      x: c.x,
      y: c.y,
      z: c.z,
      vx: 0,
      vy: 0,
      vz: 0,
      yaw: c.yaw,
      angularVel: 0,
      speed: 0,
      measuredSpeedMs: 0,
      odometerMeters: 0,
      pitch: 0,
      roll: 0,
      wheelSpin: 0,
      s: c.s,
      prevS: c.s,
      lateral: c.lateral,
      surface: 'asphalt',
      trackIdx: trackData!.sampleIndex(c.s),
      steerRaw: 0,
      steerAngle: 0,
      throttleRaw: 0,
      brakeRaw: 0,
      throttleActual: 0,
      brakeActual: 0,
      gear: 1,
      rpm: IDLE_RPM,
      shiftCooldown: 0,
      ersCharge: 1,
      ersActive: false,
      drsRequested: false,
      drsZone: false,
      drsAvailable: true,
      drsActive: false,
      aeroState: 'laminar',
      slipstreamFactor: 0,
      turbulenceFactor: 0,
      buffetPhase: c.index * 1.1,
      slipMag: 0,
      tire: c.tire,
      tireWear: 1,
      tireTemp: 98,
      fuelKg: c.fuelKg,
      inPitLane: false,
      pitLimiter: false,
      pitRequested: false,
      pitNextTire: c.tire === 'soft' ? 'medium' : 'hard',
      pitStopped: false,
      pitTimer: 0,
      pitStopCount: 0,
      mandatoryStopDone: false,
      lap: 1,
      totalProgress: c.s - 1,
      currentLapTime: 0,
      lastLapTime: 0,
      bestLapTime: 0,
      sector: 3,
      penaltySec: 0,
      trackWarnings: 0,
      offTrackTimer: 0,
      pitSpeedPenalized: false,
      wrongWay: false,
      finished: false,
      finishTime: 0,
      jumpStart: false,
      lastDrsGapCheckSec: 0,
      drsEligibleForZone: c.isTesting,
      downforceKg: 0,
      gravityLoadKg: Math.round(PHYSICS_SPEC.CAR_BASE_MASS_KG + c.fuelKg),
      invertedAngleDeg: 0,
      detachedFromCeiling: false,
      airborne: false,
      aiSkill: 0,
      aiTargetOffset: c.lateral,
      aiLaneTimer: (c.index % 7) * 0.08,
      aiMistakeOffset: 0,
      checkpointMask: 0,
    }));

    packSharedFrame(0, 0);
    return;
  }

  if (msg.type === 'settings') {
    settings = msg.settings;
    return;
  }
  if (msg.type === 'config') {
    raceConfig = msg.raceConfig;
    if (msg.raceConfig.weather) {
      setWeatherTarget(weatherState, msg.raceConfig.weather);
    }
    return;
  }
  if (msg.type === 'weather') {
    setWeatherTarget(weatherState, msg.preset);
    return;
  }
  if (msg.type === 'setGear') {
    const target = cars.find((c) => c.id === msg.carId);
    if (target) target.gear = Math.max(-1, Math.min(8, Math.round(msg.gear)));
    return;
  }
  if (msg.type === 'setPitState') {
    const target = cars.find((c) => c.id === msg.carId);
    if (target) {
      if (typeof msg.pitLimiter === 'boolean') target.pitLimiter = msg.pitLimiter;
      if (typeof msg.pitRequested === 'boolean') target.pitRequested = msg.pitRequested;
      if (msg.pitNextTire) target.pitNextTire = msg.pitNextTire;
    }
    return;
  }
  if (msg.type === 'setCarPose') {
    const target = cars.find((c) => c.id === msg.carId);
    if (target) {
      target.x = msg.x;
      target.y = msg.y;
      target.z = msg.z;
      target.yaw = msg.yaw;
      target.s = msg.s;
      target.prevS = msg.s;
      target.lateral = msg.lateral;
      target.speed = msg.speedMs;
      target.measuredSpeedMs = Math.abs(msg.speedMs);
      target.vx = Math.sin(msg.yaw) * msg.speedMs;
      target.vz = Math.cos(msg.yaw) * msg.speedMs;
      target.vy = 0;
      target.angularVel = 0;
      target.pitch = 0;
      target.roll = 0;
      target.airborne = false;
      if (msg.resetLapTimers) {
        target.currentLapTime = 0;
        target.s1TimeMs = 0;
        target.s2TimeMs = 0;
        target.sector = 1;
        target.checkpointMask = 0;
        target.penaltySec = 0;
        target.trackWarnings = 0;
        target.drsActive = false;
        target.drsOpenFrac = 0;
        target.ersCharge = 1;
        target.tireWear = 1;
        target.brakeHealth = 1;
        target.brakesFailed = false;
      }
      target.gear = msg.gear;
      target.pitLimiter = false;
    }
    return;
  }

  if (msg.type === 'step' && trackData && raceConfig && settings && views) {
    const dt = Math.min(0.05, Math.max(0.001, Number.isFinite(msg.dt) ? msg.dt : 0.016));
    const FIXED_DT = PHYSICS_SPEC.FIXED_DT;
    accumulator = Math.min(0.05, accumulator + dt);

    if (msg.returnBuffer && !views.isShared) {
      views = attachSharedTelemetryViews(msg.returnBuffer, false);
    }
    const isCountingDown = msg.phaseCode === 1;
    const isActive = msg.phaseCode === 1 || msg.phaseCode === 2 || msg.phaseCode === 3;
    const p1In = unpackSanitizedInputInto(_p1In, msg.inputP1Flags, msg.inputP1Mouse);
    const p2In = unpackSanitizedInputInto(_p2In, msg.inputP2Flags ?? 0, msg.inputP2Mouse ?? null);

    let hitWallMax = 0;
    let hitWallX = 0;
    let hitWallY = 0;
    let hitWallZ = 0;
    let scrapeMax = 0;
    let scrapeX = 0;
    let scrapeY = 0;
    let scrapeZ = 0;
    let boostTriggered = false;
    let brakeLock = false;
    let boostActive = false;
    let bumpMax = 0;
    let crossedLinePlayer = false;
    let crossedLinePlayer2 = false;
    const crossedLineCars: PhysicsWorkerEvent['crossedLineCars'] = [];
    let elapsed = msg.raceElapsed;
    const outIncidents: PhysicsWorkerEvent['incidents'] = [];

    if (isActive) {
      let substeps = 0;
      while (accumulator >= FIXED_DT && substeps < 4) {
        accumulator -= FIXED_DT;
        substeps++;
        simTick++;
        if (!isCountingDown) {
          elapsed += FIXED_DT;
          stepWeatherState(weatherState, FIXED_DT, true);
        }

        if (aeroTick === 0) {
          evaluateAerodynamics(cars, trackData, FIXED_DT * 3);
        }
        aeroTick = (aeroTick + 1) % 3;

        if (!isCountingDown) {
          if (evolutionTick === 0) {
            trackData.stepEvolution(cars, (raceConfig.weather ?? 'golden') === 'rain', FIXED_DT * 9);
          }
          evolutionTick = (evolutionTick + 1) % 9;
        }

        for (let i = 0; i < cars.length; i++) {
          const c = cars[i];
          c.drsEligibleForZone =
            Boolean(raceConfig.isTestingGround) ||
            (msg.drsEnabledByRace && isInsideDrsDetection(c, cars, trackData));

          if (c.isPlayer) {
            updateProgressiveControls(c, p1In, settings, FIXED_DT, 0);
          } else if (c.isPlayer2) {
            updateProgressiveControls(c, p2In, settings, FIXED_DT, 1);
          } else if (!isCountingDown) {
            updateAIControls(c, cars, trackData, raceConfig, FIXED_DT);
          }

          const res = stepCarPhysics(
            c,
            trackData,
            settings,
            raceConfig,
            elapsed,
            msg.drsEnabledByRace,
            isCountingDown,
            FIXED_DT,
            weatherState.wetness
          );

          if ((c.isPlayer || c.isPlayer2) && res.hitWall > hitWallMax) {
            hitWallMax = res.hitWall;
            hitWallX = res.hitWallX ?? c.x;
            hitWallY = res.hitWallY ?? c.y + 0.34;
            hitWallZ = res.hitWallZ ?? c.z;
          }
          if ((c.isPlayer || c.isPlayer2) && res.scrapeIntensity > scrapeMax) {
            scrapeMax = res.scrapeIntensity;
            scrapeX = res.scrapeX ?? c.x;
            scrapeY = res.scrapeY ?? c.y + 0.34;
            scrapeZ = res.scrapeZ ?? c.z;
          }
          if (c.isPlayer) {
            if (res.boostTriggered) boostTriggered = true;
            if (c.frontWheelLock) brakeLock = true;
            if ((c.boostTimer ?? 0) > 0) boostActive = true;
          }
          if (res.crossedLine) {
            if (c.isPlayer) crossedLinePlayer = true;
            if (c.isPlayer2) crossedLinePlayer2 = true;
            if (c.lastLapTime > 0 && !raceConfig.isTestingGround && raceConfig.sessionMode !== 'time_trial') {
              let pos = 1;
              for (let r = 0; r < cars.length; r++) {
                if (cars[r] !== c && cars[r].totalProgress > c.totalProgress) pos++;
              }
              crossedLineCars.push({
                carId: c.id,
                lap: Math.max(1, c.lap - 1),
                position: pos,
                lapTimeMs: Math.round(c.lastLapTime * 1000),
                sector1Ms: c.lastS1Ms ?? 0,
                sector2Ms: c.lastS2Ms ?? 0,
                sector3Ms: c.lastS3Ms ?? 0,
                tire: c.tire,
                pitted: Boolean(c.lastLapPitted),
              });
            }
          }
        }

        const carCollisionsEnabled =
          Boolean(raceConfig.carCollisions ?? true) && raceConfig.sessionMode !== 'time_trial';
        const bump = resolveCarCollisions(
          cars,
          Boolean(raceConfig.fiaRules),
          incidentsTmp,
          carCollisionsEnabled
        );
        if (bump > bumpMax) bumpMax = bump;
        for (let k = 0; k < incidentsTmp.length; k++) {
          const inc = incidentsTmp[k];
          outIncidents.push({
            culpritId: inc.culprit.id,
            victimId: inc.victim.id,
            severity: inc.severity,
            relSpeed: inc.relSpeed,
            reason: inc.reason,
          });
        }
      }
    }

    const digest = packSharedFrame(msg.phaseCode, elapsed);
    const shouldSendMeta =
      crossedLinePlayer ||
      crossedLinePlayer2 ||
      outIncidents.length > 0 ||
      simTick % 6 === 0;
    const ev: PhysicsWorkerEvent = {
      type: 'sync',
      tick: simTick,
      digest,
      hitWallMax,
      hitWallX,
      hitWallY,
      hitWallZ,
      scrapeMax,
      scrapeX,
      scrapeY,
      scrapeZ,
      boostTriggered,
      brakeLock,
      boostActive,
      bumpMax,
      crossedLinePlayer,
      crossedLinePlayer2,
      crossedLineCars,
      incidents: outIncidents,
      carMeta: shouldSendMeta
        ? cars.map((c) => ({
            bestLapTime: c.bestLapTime,
            lastLapTime: c.lastLapTime,
            penaltySec: c.penaltySec,
            trackWarnings: c.trackWarnings,
            pitStopCount: c.pitStopCount,
            pitTimer: c.pitTimer,
            finishTime: c.finishTime,
            sector: c.sector,
            downforceKg: c.downforceKg,
            gravityLoadKg: c.gravityLoadKg,
            slipstreamFactor: c.slipstreamFactor,
            turbulenceFactor: c.turbulenceFactor,
            stewardPoints: c.stewardPoints ?? 0,
            dsqReason: c.dsqReason,
            drsOpenFrac: c.drsOpenFrac ?? (c.drsActive ? 1 : 0),
            brakeHealth: c.brakeHealth ?? 1,
            brakesFailed: Boolean(c.brakesFailed),
          }))
        : undefined,
    };
    if (!views.isShared) {
      const outBuf =
        msg.returnBuffer && msg.returnBuffer.byteLength >= TOTAL_SHARED_BYTES
          ? msg.returnBuffer
          : (views.buffer as ArrayBuffer).slice(0);
      const wasViewsBuffer = outBuf === views.buffer;
      ev.fallbackBuffer = outBuf;
      self.postMessage(ev, { transfer: [outBuf] });
      if (wasViewsBuffer) {
        // outBuf is detached after transfer (byteLength === 0), so allocate with TOTAL_SHARED_BYTES
        views = attachSharedTelemetryViews(new ArrayBuffer(TOTAL_SHARED_BYTES), false);
      }
    } else {
      self.postMessage(ev);
    }
  }
};
