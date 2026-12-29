export type GamePhase =
  | 'opening'
  | 'countdown'
  | 'racing'
  | 'testing'
  | 'paused'
  | 'finished';

export type AppChunk =
  | 'HOME'
  | 'RACE_MODE'
  | 'GARAGE'
  | 'TEST_TRACK'
  | 'RESULTS';

export interface FastTelemetry {
  speedKmh: number;
  gear: number;
  rpmRatio: number;
  throttle: number;
  brake: number;
  ersCharge: number;
  drsActive: boolean;
}

export type CameraMode = 'fpp' | 'halo' | 'tcam' | 'tpp_near' | 'tpp_far' | 'showroom';

export type TireCompound = 'soft' | 'medium' | 'hard' | 'inter' | 'wet';

export type AeroState = 'laminar' | 'slipstream' | 'turbulent';

export type TrackSurface =
  | 'line'
  | 'asphalt'
  | 'kerb'
  | 'grass'
  | 'gravel'
  | 'pit';

export type QualityPreset = 'low' | 'medium' | 'high';

export type GraphicsOptionLevel = 'off' | 'low' | 'high';

export type DetailLevel = 'low' | 'medium' | 'high';

export const VISUAL_PRESET_DEFAULTS: Record<
  QualityPreset,
  {
    shadows: GraphicsOptionLevel;
    reflections: GraphicsOptionLevel;
    resolutionScale: number;
    autoFpsScale: boolean;
    mirrors: boolean;
    postFx: boolean;
    detailLevel: DetailLevel;
    rainEffects: boolean;
  }
> = {
  low: {
    shadows: 'off',
    reflections: 'off',
    resolutionScale: 0.65,
    autoFpsScale: true,
    mirrors: false,
    postFx: false,
    detailLevel: 'low',
    rainEffects: false,
  },
  medium: {
    shadows: 'low',
    reflections: 'low',
    resolutionScale: 0.80,
    autoFpsScale: true,
    mirrors: true,
    postFx: false,
    detailLevel: 'medium',
    rainEffects: true,
  },
  // Calibrated to sustain ~60 FPS avg on Dell Latitude E7250 (Intel HD 5500) + Firefox tab open
  high: {
    shadows: 'high',
    reflections: 'high',
    resolutionScale: 0.90,
    autoFpsScale: true,
    mirrors: true,
    postFx: false,
    detailLevel: 'medium',
    rainEffects: true,
  },
};

export type CarDetailLevel = 'hero' | 'ai';

export type InputMode = 'keyboard' | 'mouse' | 'gamepad';

export type TouchControlsMode = 'auto' | 'on' | 'off';

export type TractionControlMode = 'off' | 'medium' | 'full';

export type WeatherPreset = 'golden' | 'clear' | 'overcast' | 'rain';

export type FlagState =
  | 'none'
  | 'green'
  | 'yellow'
  | 'blue'
  | 'bw'
  | 'black'
  | 'red'
  | 'chequered';

export type AIDifficulty = 'rookie' | 'club' | 'pro' | 'legend';

export type SessionMode = 'testing' | 'practice' | 'qualifying' | 'race' | 'time_trial';

export interface LapRecord {
  carId: string;
  driverCode: string;
  teamColor: string;
  isPlayer: boolean;
  lap: number;
  position: number;
  lapTimeMs: number;
  sector1Ms: number;
  sector2Ms: number;
  sector3Ms: number;
  tire: TireCompound;
  pitted: boolean;
}

export type GameMode = 'quick' | 'campaign' | 'multiplayer' | 'testing';

export type RaceLengthOption = 0 | 3 | 5 | 10 | 15; // 0 = Practice (unlimited)

export type GridStartOption = 'front' | 'mid' | 'back';

export type KeybindAction =
  | 'throttle'
  | 'brake'
  | 'reverse'
  | 'steerLeft'
  | 'steerRight'
  | 'drs'
  | 'pit'
  | 'ers'
  | 'gearUp'
  | 'gearDown'
  | 'camera'
  | 'lookBack'
  | 'pause';

export type KeyBindings = Record<KeybindAction, string>;

export interface ControlSettings {
  inputMode: InputMode;
  steeringSensitivity: number; // 0.4 - 1.6
  steeringAttackRate: number; // 1.5 - 8.0 (progressive ramp speed)
  steeringReturnRate: number; // 2.5 - 12.0 (self-centering return speed)
  speedSensitiveSteer: number; // 0.2 - 1.0 (reduces lock at high speed)
  steeringLinearity?: number; // 1.0 - 3.0 (exponent for progressive wheel curve)
  steeringMaxAngleDeg?: number; // 12 - 32 (max front wheel lock at low speed)
  throttleProgression: number; // 1.0 - 2.6 (exponent for progressive pedal)
  throttleAttackRate: number; // 1.5 - 7.5
  brakeProgression: number; // 1.0 - 2.6
  brakeAttackRate: number; // 2.0 - 9.0
  brakeBias: number; // 50 - 65 (% front)
  tractionControl: TractionControlMode;
  gearbox: 'auto' | 'manual';
  defaultCamera: CameraMode;
  fovBase: number; // 58 - 80
  quality: QualityPreset;
  gamma?: number; // 0.70 - 1.45 (midtone brightness / gamma curve)
  exposure?: number; // 0.65 - 1.45 (overall brightness multiplier)
  shadows?: GraphicsOptionLevel; // off | low (512) | high (1024 tight)
  reflections?: GraphicsOptionLevel; // off | low | high
  resolutionScale?: number; // 0.50 - 1.25
  autoFpsScale?: boolean; // dynamically scale DPR to sustain 60 FPS
  mirrors?: boolean; // rear-view & cockpit side mirrors
  postFx?: boolean; // optional HDR bloom / contact AO / SMAA
  detailLevel?: DetailLevel; // track foliage, terrain & particle density
  rainEffects?: boolean; // puddle ripples, mist wake & screen droplets
  masterVolume: number; // 0 - 1
  muted: boolean;
  touchControls?: TouchControlsMode;
  keyBindings: KeyBindings;
  keyBindingsP2?: KeyBindings;
}

export interface CustomLiveryConfig {
  enabled: boolean;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  chassisStyle: 'matte' | 'gloss' | 'metallic';
}

export interface RaceConfig {
  teamId: string;
  driverIndex: 0 | 1;
  trackId: string;
  laps: RaceLengthOption;
  aiDifficulty: AIDifficulty;
  aiLevel?: number; // 0 - 110 scalable AI difficulty slider
  startTire: TireCompound;
  gridStart: GridStartOption;
  fiaRules: boolean;
  carCollisions?: boolean; // true = Solid Collisions, false = Ghost / Pass-Through Mode
  isTestingGround?: boolean;
  customLivery?: CustomLiveryConfig;
  weather?: WeatherPreset;
  twoPlayer?: boolean;
  p2TeamId?: string;
  p2DriverIndex?: 0 | 1;
  p2StartTire?: TireCompound;
  p2CustomLivery?: CustomLiveryConfig;
  sessionMode?: SessionMode;
  customGridOrder?: string[];
  activeTeamIds?: string[];
  campaignRoundIndex?: number;
  qualifyingDurationSec?: number;
}

export interface CampaignRoundResult {
  roundIndex: number;
  trackId: string;
  classification: Array<{
    id: string;
    name: string;
    code: string;
    teamId: string;
    teamShort: string;
    teamColor: string;
    position: number;
    points: number;
    bestLapMs: number;
    fastestLap: boolean;
    isPlayer: boolean;
  }>;
  poleId: string | null;
  fastestLapId: string | null;
}

export interface CampaignDriverStanding {
  id: string;
  code: string;
  name: string;
  number: number;
  teamId: string;
  teamShort: string;
  teamColor: string;
  points: number;
  wins: number;
  podiums: number;
  poles: number;
  fastestLaps: number;
  isPlayer: boolean;
}

export interface CampaignConstructorStanding {
  teamId: string;
  name: string;
  shortName: string;
  color: string;
  points: number;
  wins: number;
  status?: 'active' | 'dropped' | 'reserve';
  joinedRound?: number;
  droppedAfterRound?: number;
}

export interface CampaignRelegationEvent {
  afterRound: number;
  droppedTeamIds: string[];
  promotedTeamIds: string[];
  playerReassignedToTeamId?: string;
}

export interface CampaignCalendarRound {
  round: number;
  trackId: string;
  gpName: string;
  country: string;
  defaultWeather: WeatherPreset;
}

export interface CampaignState {
  seasonYear: number;
  teamId: string;
  driverIndex: 0 | 1;
  aiDifficulty: AIDifficulty;
  raceLaps: RaceLengthOption;
  calendar: CampaignCalendarRound[];
  currentRound: number;
  practiceDaysCompleted: number; // 0..5 compulsory 5-lap practice days
  weekendDay: number; // 1..5 = Practice, 6 = Qualifying, 7 = Grand Prix
  practiceDone: boolean;
  qualifyingDone: boolean;
  qualifyingGrid: string[]; // driver ids ordered P1..P22
  qualifyingBestLaps: Record<string, number>; // driver id -> best lap ms
  playerGridPos: number | null;
  roundResults: CampaignRoundResult[];
  driverStandings: CampaignDriverStanding[];
  constructorStandings: CampaignConstructorStanding[];
  activeTeamIds: string[];
  usedTeamIds: string[];
  relegationHistory?: CampaignRelegationEvent[];
  seasonComplete: boolean;
}

export interface DriverInfo {
  code: string;
  name: string;
  number: number;
  helmetColor: string;
  visorColor: string;
  skillOffset: number; // -0.025 to +0.025
}

export interface TeamInfo {
  id: string;
  name: string;
  shortName: string;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
  numberColor: string;
  enginePower: number; // 0.94 - 1.02
  aeroGrip: number; // 0.94 - 1.02
  dragEfficiency: number; // 0.95 - 1.02
  mechanicalGrip: number; // 0.95 - 1.02
  chassisStyle: 'matte' | 'gloss' | 'metallic';
  isCustomLivery?: boolean;
  drivers: [DriverInfo, DriverInfo];
}

export interface DrSZoneDef {
  detectionS: number; // 0..1 normalized arc length
  startS: number;
  endS: number;
}

export interface BoostPadDef {
  s: number; // normalized spline center
  lengthS: number; // normalized length along track
  lateral: number; // meters from centerline
  width: number; // meters wide
  boostMs: number; // target impulse / speed bonus (m/s)
  color?: string;
}

export interface LaunchGateDef {
  s: number; // normalized spline position
  label: string;
  color: string;
}

export interface TrackDefinition {
  id: string;
  name: string;
  location: string;
  country: string;
  lapsHint: string;
  lengthMeters: number;
  width: number; // meters
  pitLaneStartS: number;
  pitLaneEndS: number;
  pitBoxS: number;
  pitSide: -1 | 1; // -1 = left, 1 = right of track centerline
  drsZones: DrSZoneDef[];
  environmentType: 'forest' | 'airfield' | 'harbour' | 'sunset';
  skyTop: string;
  skyHorizon: string;
  fogColor: string;
  fogDensity: number;
  sunColor: string;
  sunIntensity: number;
  sunElevation: number; // degrees
  sunAzimuth: number; // degrees
  groundColor: string;
  groundColorAlt: string;
  kerbPrimary: string;
  kerbSecondary: string;
  ambientCool: string;
  downforceLevel: string;
  description: string;
  controlPoints: Array<[number, number, number]>; // [x, y, z] loop points
  bankingPoints?: Array<{ s: number; angle: number; span?: number }>; // corner banking in radians
  bankingSpan?: number; // default normalized spline span for banking interpolation
  runoffWidth?: number; // meters from road edge to barrier wall
  wallHeight?: number; // barrier wall height in meters
  kerbWidth?: number; // 3D kerb width in meters
  kerbHeight?: number; // 3D kerb rise height in meters
  hasGravel?: boolean; // gravel traps vs asphalt/street runoff
  gravelGrip?: number; // surface grip multiplier in gravel
  gravelDrag?: number; // rolling drag factor in gravel
  kerbGrip?: number; // surface grip multiplier on kerbs
  kerbBump?: number; // kerb rumble/vibration intensity
  asphaltTone: string;
  bestLapRef: number; // seconds reference for difficulty scaling
  grid?: TrackGridConfig;
  aiPack?: TrackAIPackConfig;
  boostPads?: BoostPadDef[];
  launchGates?: LaunchGateDef[];
}

export interface TrackGridConfig {
  /** Longitudinal distance (m) behind the start/finish line for P1 */
  startOffsetM: number;
  /** Spacing (m) between consecutive staggered starting boxes */
  slotSpacingM: number;
  /** Lateral distance (m) from centerline to each grid column */
  lateralOffsetM: number;
  /** Side of track centerline where Pole Position (P1) lines up */
  poleSide: -1 | 1;
}

export interface TrackAIPackConfig {
  /** Base circuit-specific AI pace multiplier */
  paceMul?: number;
  /** Tendency for lockups / wide moments / errors (0..1) */
  errorRate?: number;
  /** Aggression bias for late-braking dives (0..1) */
  aggression?: number;
  /** Preferred number of pit stops on longer races */
  preferredStops?: 1 | 2;
}

export interface StandingEntry {
  id: string;
  code: string;
  name: string;
  teamId: string;
  teamShort: string;
  teamColor: string;
  number: number;
  position: number;
  lap: number;
  totalProgress: number;
  gapSec: number;
  bestLap: number;
  lastLap: number;
  penaltySec: number;
  pitStops: number;
  tire: TireCompound;
  isPlayer: boolean;
  playerNum?: 1 | 2;
  finished: boolean;
  finishTime: number;
  retired?: boolean;
  retireReason?: string;
  disqualified?: boolean;
  dsqReason?: string;
}

export interface NoticeMessage {
  id: number;
  title: string;
  detail: string;
  tone: 'info' | 'warning' | 'penalty' | 'success';
  expiresAt: number;
}

export interface TelemetrySnapshot {
  phase: GamePhase;
  cameraMode: CameraMode;
  speedKmh: number;
  distanceMeters: number;
  rpm: number;
  maxRpm: number;
  gear: number; // -1 = R, 0 = N, 1..8
  throttle: number; // 0..1 progressive actual
  brake: number; // 0..1 progressive actual
  steer: number; // -1..1 progressive actual
  drsAvailable: boolean;
  drsActive: boolean;
  drsZone: boolean;
  drsEnabledByRace: boolean;
  ersCharge: number; // 0..1
  ersActive: boolean;
  aeroState: AeroState;
  slipstreamGainKmh: number;
  turbulenceLossPct: number;
  surface: TrackSurface;
  tireCompound: TireCompound;
  tireWear: number; // 0..1 (1 = fresh)
  tireTemp: number; // celsius
  brakeHealth?: number; // 0..1 (1 = fresh, 0 = failed — active in Campaign & Time Trial)
  brakesFailed?: boolean;
  showBrakeHealth?: boolean;
  drsOpenFrac?: number; // 0..1 smoothed DRS flap/effect blend
  fuelKg: number;
  inPitLane: boolean;
  pitLimiter: boolean;
  pitRequested: boolean;
  pitStopProgress: number; // 0..1 when stationary in pit box
  pitNextTire: TireCompound;
  pitSpeedWarning: boolean;
  lap: number;
  totalLaps: number;
  position: number;
  totalCars: number;
  currentLapMs: number;
  lastLapMs: number;
  bestLapMs: number;
  sector: 1 | 2 | 3;
  penaltySec: number;
  trackWarnings: number;
  flag: FlagState;
  countdownLights: number; // 0..5, -1 = GO
  jumpStart: boolean;
  wrongWay: boolean;
  gapAheadSec: number | null;
  gapBehindSec: number | null;
  standings: StandingEntry[];
  minimapCars: Array<{ x: number; z: number; color: string; isPlayer: boolean }>;
  notice: NoticeMessage | null;
  mandatoryStopDone: boolean;
  downforceKg: number;
  gravityLoadKg: number;
  invertedAngleDeg: number;
  detachedFromCeiling: boolean;
  airborne?: boolean;
  pitEntryDistM?: number;
  pitApproach?: boolean;
  steerAngleDeg?: number;
  maxSteerAngleDeg?: number;
  weather?: WeatherPreset;
  twoPlayer?: boolean;
  player2?: TelemetrySnapshot;
  sessionMode?: SessionMode;
  sessionTimeLeftSec?: number;
  campaignRound?: number;
  campaignTotalRounds?: number;
  startReactionMs?: number | null;
  startReactionLabel?: string | null;
  redFlagActive?: boolean;
  redFlagReason?: string | null;
  disqualified?: boolean;
  dsqReason?: string | null;
  blackFlagBanner?: {
    culpritCode: string;
    teamShort: string;
    reason: string;
    isPlayer: boolean;
  } | null;
  wetness?: number;
  ghostDeltaMs?: number | null;
  ghostAvailable?: boolean;
  ghostBestMs?: number;
  sectorSplitsMs?: [number | null, number | null, number | null];
  bestSectorSplitsMs?: [number | null, number | null, number | null];
  labDamagePct?: number;
  lapHistory?: LapRecord[];
  freeCamActive?: boolean;
}

export const TIRE_SPECS: Record<
  TireCompound,
  {
    label: string;
    short: string;
    color: string;
    peakGrip: number;
    wearPerMeter: number;
    optimalTemp: number;
    heatRate: number;
  }
> = {
  soft: {
    label: 'Soft C4',
    short: 'S',
    color: '#e10600',
    peakGrip: 1.07,
    wearPerMeter: 0.0000185,
    optimalTemp: 98,
    heatRate: 1.15,
  },
  medium: {
    label: 'Medium C3',
    short: 'M',
    color: '#f5c518',
    peakGrip: 1.015,
    wearPerMeter: 0.0000112,
    optimalTemp: 102,
    heatRate: 0.96,
  },
  hard: {
    label: 'Hard C2',
    short: 'H',
    color: '#e5e7eb',
    peakGrip: 0.965,
    wearPerMeter: 0.0000068,
    optimalTemp: 106,
    heatRate: 0.82,
  },
  inter: {
    label: 'Inter',
    short: 'I',
    color: '#22c55e',
    peakGrip: 0.99,
    wearPerMeter: 0.0000125,
    optimalTemp: 76,
    heatRate: 1.05,
  },
  wet: {
    label: 'Full Wet',
    short: 'W',
    color: '#38bdf8',
    peakGrip: 0.95,
    wearPerMeter: 0.0000145,
    optimalTemp: 62,
    heatRate: 0.95,
  },
};

export const AI_DIFFICULTY_SCALE: Record<AIDifficulty, number> = {
  rookie: 0.96,
  club: 1.04,
  pro: 1.12,
  legend: 1.20,
};

export const DEFAULT_KEYBINDINGS: KeyBindings = {
  throttle: 'KeyW',
  brake: 'Space',
  reverse: 'KeyS',
  steerLeft: 'KeyA',
  steerRight: 'KeyD',
  drs: 'KeyQ',
  pit: 'ShiftLeft',
  ers: 'KeyE',
  gearUp: 'KeyR',
  gearDown: 'KeyF',
  camera: 'KeyC',
  lookBack: 'KeyB',
  pause: 'Escape',
};

export const DEFAULT_KEYBINDINGS_P2: KeyBindings = {
  throttle: 'ArrowUp',
  brake: 'ShiftRight',
  reverse: 'ArrowDown',
  steerLeft: 'ArrowLeft',
  steerRight: 'ArrowRight',
  drs: 'Slash',
  pit: 'Quote',
  ers: 'Period',
  gearUp: 'BracketRight',
  gearDown: 'BracketLeft',
  camera: 'KeyM',
  lookBack: 'KeyN',
  pause: 'Escape',
};

export const DEFAULT_CONTROL_SETTINGS: ControlSettings = {
  inputMode: 'keyboard',
  steeringSensitivity: 1.0,
  steeringAttackRate: 2.35,
  steeringReturnRate: 6.4,
  speedSensitiveSteer: 0.78,
  steeringLinearity: 1.5,
  steeringMaxAngleDeg: 21,
  throttleProgression: 1.65,
  throttleAttackRate: 3.6,
  brakeProgression: 1.5,
  brakeAttackRate: 4.9,
  brakeBias: 56,
  tractionControl: 'medium',
  gearbox: 'auto',
  defaultCamera: 'tcam',
  fovBase: 64,
  quality: 'medium',
  gamma: 1.0,
  exposure: 1.0,
  shadows: VISUAL_PRESET_DEFAULTS.medium.shadows,
  reflections: VISUAL_PRESET_DEFAULTS.medium.reflections,
  resolutionScale: VISUAL_PRESET_DEFAULTS.medium.resolutionScale,
  autoFpsScale: VISUAL_PRESET_DEFAULTS.medium.autoFpsScale,
  mirrors: VISUAL_PRESET_DEFAULTS.medium.mirrors,
  postFx: VISUAL_PRESET_DEFAULTS.medium.postFx,
  detailLevel: VISUAL_PRESET_DEFAULTS.medium.detailLevel,
  rainEffects: VISUAL_PRESET_DEFAULTS.medium.rainEffects,
  masterVolume: 0.55,
  muted: false,
  touchControls: 'auto',
  keyBindings: { ...DEFAULT_KEYBINDINGS },
  keyBindingsP2: { ...DEFAULT_KEYBINDINGS_P2 },
};

export function formatKeyCode(code: string): string {
  if (code === 'ShiftLeft') return 'Left Shift';
  if (code === 'ShiftRight') return 'Right Shift';
  if (code === 'ControlLeft') return 'Left Ctrl';
  if (code === 'ControlRight') return 'Right Ctrl';
  if (code === 'AltLeft') return 'Left Alt';
  if (code === 'Space') return 'Space';
  if (code === 'Escape') return 'Esc';
  if (code === 'ArrowUp') return 'Arrow Up';
  if (code === 'ArrowDown') return 'Arrow Down';
  if (code === 'ArrowLeft') return 'Arrow Left';
  if (code === 'ArrowRight') return 'Arrow Right';
  if (code === 'Slash') return '/';
  if (code === 'Period') return '.';
  if (code === 'Comma') return ',';
  if (code === 'Quote') return "'";
  if (code === 'Semicolon') return ';';
  if (code === 'BracketLeft') return '[';
  if (code === 'BracketRight') return ']';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  return code;
}
