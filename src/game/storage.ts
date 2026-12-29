import { F1_TEAMS, RACE_GRID_TEAMS } from './teams';
import { TRACKS } from './tracks';
import {
  AIDifficulty,
  CameraMode,
  CampaignCalendarRound,
  CampaignConstructorStanding,
  CampaignDriverStanding,
  CampaignRoundResult,
  CampaignState,
  ControlSettings,
  DEFAULT_CONTROL_SETTINGS,
  DEFAULT_KEYBINDINGS,
  DEFAULT_KEYBINDINGS_P2,
  DetailLevel,
  GraphicsOptionLevel,
  InputMode,
  KeyBindings,
  QualityPreset,
  RaceConfig,
  RaceLengthOption,
  StandingEntry,
  TouchControlsMode,
  TractionControlMode,
  VISUAL_PRESET_DEFAULTS,
  WeatherPreset,
} from './types';
import { computeIntegritySeal, verifyIntegritySeal } from './antiCheat';

const CONTROLS_KEY = 'apexgp_controls_v1';
const RACE_CONFIG_KEY = 'apexgp_race_config_v1';
const BEST_LAPS_KEY = 'apexgp_best_laps_v1';
const TRAINING_LAB_UNLOCKED_KEY = 'apexgp_training_lab_unlocked_v1';
const STEWARD_DEFAULT_KEY = 'apexgp_steward_default_off_v1';

export function loadTrainingLabUnlocked(): boolean {
  try {
    return localStorage.getItem(TRAINING_LAB_UNLOCKED_KEY) === '1';
  } catch {
    return false;
  }
}

export function saveTrainingLabUnlocked(unlocked: boolean): void {
  try {
    localStorage.setItem(TRAINING_LAB_UNLOCKED_KEY, unlocked ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

export const DEFAULT_RACE_CONFIG: RaceConfig = {
  teamId: 'ferrari',
  driverIndex: 0,
  trackId: 'monza',
  laps: 5,
  aiDifficulty: 'pro',
  aiLevel: 92,
  startTire: 'medium',
  gridStart: 'mid',
  fiaRules: false,
  carCollisions: true,
  weather: 'golden',
  twoPlayer: false,
  p2TeamId: 'redbull',
  p2DriverIndex: 0,
  p2StartTire: 'medium',
};

const VALID_INPUT_MODES: InputMode[] = ['keyboard', 'mouse', 'gamepad'];
const VALID_TC_MODES: TractionControlMode[] = ['off', 'medium', 'full'];
const VALID_CAMERAS: CameraMode[] = ['fpp', 'halo', 'tcam', 'tpp_near', 'tpp_far', 'showroom'];
const VALID_QUALITIES: QualityPreset[] = ['low', 'medium', 'high'];
const VALID_OPT_LEVELS: GraphicsOptionLevel[] = ['off', 'low', 'high'];
const VALID_DETAIL_LEVELS: DetailLevel[] = ['low', 'medium', 'high'];
const VALID_WEATHER: WeatherPreset[] = ['golden', 'clear', 'overcast', 'rain'];
const VALID_TOUCH_MODES: TouchControlsMode[] = ['auto', 'on', 'off'];

function clampNum(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function normalizeKeyBindings(raw: unknown, defaults: KeyBindings = DEFAULT_KEYBINDINGS): KeyBindings {
  const out: KeyBindings = { ...defaults };
  if (!raw || typeof raw !== 'object') return out;
  const src = raw as Record<string, unknown>;
  (Object.keys(defaults) as Array<keyof KeyBindings>).forEach((action) => {
    const val = src[action];
    if (typeof val === 'string' && val.trim().length > 0) {
      out[action] = val.trim();
    }
  });
  return out;
}

export function normalizeControlSettings(raw: unknown): ControlSettings {
  if (!raw || typeof raw !== 'object') {
    return {
      ...DEFAULT_CONTROL_SETTINGS,
      keyBindings: { ...DEFAULT_KEYBINDINGS },
      keyBindingsP2: { ...DEFAULT_KEYBINDINGS_P2 },
    };
  }
  const p = raw as Partial<ControlSettings>;
  return {
    inputMode: VALID_INPUT_MODES.includes(p.inputMode as InputMode)
      ? (p.inputMode as InputMode)
      : DEFAULT_CONTROL_SETTINGS.inputMode,
    steeringSensitivity: clampNum(
      p.steeringSensitivity,
      DEFAULT_CONTROL_SETTINGS.steeringSensitivity,
      0.4,
      1.6
    ),
    steeringAttackRate: clampNum(
      p.steeringAttackRate,
      DEFAULT_CONTROL_SETTINGS.steeringAttackRate,
      1.5,
      8.0
    ),
    steeringReturnRate: clampNum(
      p.steeringReturnRate,
      DEFAULT_CONTROL_SETTINGS.steeringReturnRate,
      2.5,
      12.0
    ),
    speedSensitiveSteer: clampNum(
      p.speedSensitiveSteer,
      DEFAULT_CONTROL_SETTINGS.speedSensitiveSteer,
      0.2,
      1.0
    ),
    steeringLinearity: clampNum(
      p.steeringLinearity,
      DEFAULT_CONTROL_SETTINGS.steeringLinearity ?? 1.5,
      1.0,
      3.0
    ),
    steeringMaxAngleDeg: clampNum(
      p.steeringMaxAngleDeg,
      DEFAULT_CONTROL_SETTINGS.steeringMaxAngleDeg ?? 21,
      12,
      32
    ),
    throttleProgression: clampNum(
      p.throttleProgression,
      DEFAULT_CONTROL_SETTINGS.throttleProgression,
      1.0,
      2.6
    ),
    throttleAttackRate: clampNum(
      p.throttleAttackRate,
      DEFAULT_CONTROL_SETTINGS.throttleAttackRate,
      1.5,
      7.5
    ),
    brakeProgression: clampNum(
      p.brakeProgression,
      DEFAULT_CONTROL_SETTINGS.brakeProgression,
      1.0,
      2.6
    ),
    brakeAttackRate: clampNum(
      p.brakeAttackRate,
      DEFAULT_CONTROL_SETTINGS.brakeAttackRate,
      2.0,
      9.0
    ),
    brakeBias: clampNum(p.brakeBias, DEFAULT_CONTROL_SETTINGS.brakeBias, 50, 65),
    tractionControl: VALID_TC_MODES.includes(p.tractionControl as TractionControlMode)
      ? (p.tractionControl as TractionControlMode)
      : DEFAULT_CONTROL_SETTINGS.tractionControl,
    gearbox: p.gearbox === 'manual' || p.gearbox === 'auto' ? p.gearbox : DEFAULT_CONTROL_SETTINGS.gearbox,
    defaultCamera: VALID_CAMERAS.includes(p.defaultCamera as CameraMode)
      ? (p.defaultCamera as CameraMode)
      : DEFAULT_CONTROL_SETTINGS.defaultCamera,
    fovBase: clampNum(p.fovBase, DEFAULT_CONTROL_SETTINGS.fovBase, 56, 82),
    quality: VALID_QUALITIES.includes(p.quality as QualityPreset)
      ? (p.quality as QualityPreset)
      : DEFAULT_CONTROL_SETTINGS.quality,
    gamma: clampNum(p.gamma, 1.0, 0.70, 1.45),
    exposure: clampNum(p.exposure, 1.0, 0.65, 1.45),
    shadows: (() => {
      const q = VALID_QUALITIES.includes(p.quality as QualityPreset)
        ? (p.quality as QualityPreset)
        : DEFAULT_CONTROL_SETTINGS.quality;
      return VALID_OPT_LEVELS.includes(p.shadows as GraphicsOptionLevel)
        ? (p.shadows as GraphicsOptionLevel)
        : VISUAL_PRESET_DEFAULTS[q].shadows;
    })(),
    reflections: (() => {
      const q = VALID_QUALITIES.includes(p.quality as QualityPreset)
        ? (p.quality as QualityPreset)
        : DEFAULT_CONTROL_SETTINGS.quality;
      return VALID_OPT_LEVELS.includes(p.reflections as GraphicsOptionLevel)
        ? (p.reflections as GraphicsOptionLevel)
        : VISUAL_PRESET_DEFAULTS[q].reflections;
    })(),
    resolutionScale: (() => {
      const q = VALID_QUALITIES.includes(p.quality as QualityPreset)
        ? (p.quality as QualityPreset)
        : DEFAULT_CONTROL_SETTINGS.quality;
      return clampNum(p.resolutionScale, VISUAL_PRESET_DEFAULTS[q].resolutionScale, 0.5, 1.25);
    })(),
    autoFpsScale:
      typeof p.autoFpsScale === 'boolean'
        ? p.autoFpsScale
        : VISUAL_PRESET_DEFAULTS[
            VALID_QUALITIES.includes(p.quality as QualityPreset)
              ? (p.quality as QualityPreset)
              : DEFAULT_CONTROL_SETTINGS.quality
          ].autoFpsScale,
    mirrors:
      typeof p.mirrors === 'boolean'
        ? p.mirrors
        : VISUAL_PRESET_DEFAULTS[
            VALID_QUALITIES.includes(p.quality as QualityPreset)
              ? (p.quality as QualityPreset)
              : DEFAULT_CONTROL_SETTINGS.quality
          ].mirrors,
    postFx:
      typeof p.postFx === 'boolean'
        ? p.postFx
        : VISUAL_PRESET_DEFAULTS[
            VALID_QUALITIES.includes(p.quality as QualityPreset)
              ? (p.quality as QualityPreset)
              : DEFAULT_CONTROL_SETTINGS.quality
          ].postFx,
    detailLevel: (() => {
      const q = VALID_QUALITIES.includes(p.quality as QualityPreset)
        ? (p.quality as QualityPreset)
        : DEFAULT_CONTROL_SETTINGS.quality;
      return VALID_DETAIL_LEVELS.includes(p.detailLevel as DetailLevel)
        ? (p.detailLevel as DetailLevel)
        : VISUAL_PRESET_DEFAULTS[q].detailLevel;
    })(),
    rainEffects:
      typeof p.rainEffects === 'boolean'
        ? p.rainEffects
        : VISUAL_PRESET_DEFAULTS[
            VALID_QUALITIES.includes(p.quality as QualityPreset)
              ? (p.quality as QualityPreset)
              : DEFAULT_CONTROL_SETTINGS.quality
          ].rainEffects,
    masterVolume: clampNum(p.masterVolume, DEFAULT_CONTROL_SETTINGS.masterVolume, 0, 1),
    muted: typeof p.muted === 'boolean' ? p.muted : DEFAULT_CONTROL_SETTINGS.muted,
    touchControls: VALID_TOUCH_MODES.includes(p.touchControls as TouchControlsMode)
      ? (p.touchControls as TouchControlsMode)
      : DEFAULT_CONTROL_SETTINGS.touchControls ?? 'auto',
    keyBindings: normalizeKeyBindings(p.keyBindings, DEFAULT_KEYBINDINGS),
    keyBindingsP2: normalizeKeyBindings(p.keyBindingsP2, DEFAULT_KEYBINDINGS_P2),
  };
}

export function loadControlSettings(): ControlSettings {
  try {
    const raw = localStorage.getItem(CONTROLS_KEY);
    if (!raw) return normalizeControlSettings(null);
    return normalizeControlSettings(JSON.parse(raw));
  } catch {
    return normalizeControlSettings(null);
  }
}

export function saveControlSettings(settings: ControlSettings): void {
  try {
    const clean = normalizeControlSettings(settings);
    localStorage.setItem(CONTROLS_KEY, JSON.stringify(clean));
  } catch {
    // ignore storage quota errors
  }
}

export function loadRaceConfig(): RaceConfig {
  try {
    const raw = localStorage.getItem(RACE_CONFIG_KEY);
    if (!raw) return { ...DEFAULT_RACE_CONFIG };
    const parsed = JSON.parse(raw) as Partial<RaceConfig>;
    const weather = VALID_WEATHER.includes(parsed.weather as WeatherPreset)
      ? (parsed.weather as WeatherPreset)
      : DEFAULT_RACE_CONFIG.weather;
    const labUnlocked = loadTrainingLabUnlocked();
    const isLockedLab = !labUnlocked && (parsed.trackId === 'proving_ground' || Boolean(parsed.isTestingGround));
    const stewardMigrated = localStorage.getItem(STEWARD_DEFAULT_KEY) === '1';
    if (!stewardMigrated) {
      localStorage.setItem(STEWARD_DEFAULT_KEY, '1');
    }
    return {
      ...DEFAULT_RACE_CONFIG,
      ...parsed,
      fiaRules: stewardMigrated ? Boolean(parsed.fiaRules) : false,
      carCollisions: typeof parsed.carCollisions === 'boolean' ? parsed.carCollisions : true,
      trackId: isLockedLab ? 'monza' : (parsed.trackId ?? DEFAULT_RACE_CONFIG.trackId),
      isTestingGround: isLockedLab ? false : parsed.isTestingGround,
      sessionMode: isLockedLab ? 'race' : parsed.sessionMode,
      driverIndex: parsed.driverIndex === 1 ? 1 : 0,
      p2DriverIndex: parsed.p2DriverIndex === 1 ? 1 : 0,
      twoPlayer: Boolean(parsed.twoPlayer),
      p2TeamId: typeof parsed.p2TeamId === 'string' ? parsed.p2TeamId : DEFAULT_RACE_CONFIG.p2TeamId,
      weather,
    };
  } catch {
    return { ...DEFAULT_RACE_CONFIG };
  }
}

export function saveRaceConfig(cfg: RaceConfig): void {
  try {
    localStorage.setItem(RACE_CONFIG_KEY, JSON.stringify(cfg));
  } catch {
    // ignore
  }
}

interface SealedRecord<T> {
  data: T;
  sig: string;
}

export function loadBestLaps(): Record<string, number> {
  try {
    const raw = localStorage.getItem(BEST_LAPS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    let map: Record<string, number> = {};
    if (
      parsed &&
      typeof parsed === 'object' &&
      'data' in parsed &&
      'sig' in parsed
    ) {
      const sealed = parsed as SealedRecord<Record<string, number>>;
      const serialized = JSON.stringify(sealed.data);
      if (!verifyIntegritySeal(serialized, sealed.sig)) {
        // Tampered record detected — ignore cleanly
        return {};
      }
      map = sealed.data;
    } else if (parsed && typeof parsed === 'object') {
      map = parsed as Record<string, number>;
    }
    const clean: Record<string, number> = {};
    for (const [trackId, ms] of Object.entries(map)) {
      if (typeof ms === 'number' && Number.isFinite(ms) && ms >= 8000 && ms < 3600000) {
        clean[trackId] = ms;
      }
    }
    return clean;
  } catch {
    return {};
  }
}

export function saveBestLap(trackId: string, lapMs: number, minPhysicalMs = 8000): boolean {
  try {
    if (!Number.isFinite(lapMs) || lapMs < minPhysicalMs || lapMs > 3600000) {
      return false;
    }
    const all = loadBestLaps();
    if (!all[trackId] || lapMs < all[trackId]) {
      all[trackId] = Math.round(lapMs);
      const serialized = JSON.stringify(all);
      const sealed: SealedRecord<Record<string, number>> = {
        data: all,
        sig: computeIntegritySeal(serialized),
      };
      localStorage.setItem(BEST_LAPS_KEY, JSON.stringify(sealed));
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

/* -------------------------------------------------------------------------- */
/*  F1 Season Campaign Persistence & Scoring                                  */
/* -------------------------------------------------------------------------- */

const CAMPAIGN_KEY = 'apexgp_campaign_v1';

export const F1_POINTS_TABLE = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
export const PRACTICE_DAYS_PER_WEEKEND = 5;
export const PRACTICE_LAPS_PER_DAY = 5;

const TRACK_GP_META: Record<
  string,
  { gpName: string; country: string; defaultWeather: WeatherPreset }
> = {
  proving_ground: { gpName: 'Proving Ground Grand Prix', country: 'TEST', defaultWeather: 'clear' },
  interlagos: { gpName: 'São Paulo Grand Prix', country: 'BRA', defaultWeather: 'clear' },
  monaco: { gpName: 'Monaco Grand Prix', country: 'MON', defaultWeather: 'golden' },
  silverstone: { gpName: 'British Grand Prix', country: 'GBR', defaultWeather: 'overcast' },
  spa: { gpName: 'Belgian Grand Prix', country: 'BEL', defaultWeather: 'rain' },
  nurburgring: { gpName: 'Eifel Grand Prix', country: 'GER', defaultWeather: 'overcast' },
  monza: { gpName: 'Italian Grand Prix', country: 'ITA', defaultWeather: 'golden' },
  suzuka: { gpName: 'Japanese Grand Prix', country: 'JPN', defaultWeather: 'clear' },
  nordschleife: { gpName: 'Nordschleife Grand Prix', country: 'GER', defaultWeather: 'golden' },
  fuji: { gpName: 'Fuji Speedway Grand Prix', country: 'JPN', defaultWeather: 'clear' },
  salt_flats_jump: { gpName: 'Hyper Canyon Grand Prix', country: 'USA', defaultWeather: 'golden' },
};

const WEATHER_CYCLE: WeatherPreset[] = ['clear', 'golden', 'overcast', 'rain'];

function buildCalendarRoundEntry(
  trackId: string,
  fallbackName: string,
  fallbackLocation: string,
  round: number
): CampaignCalendarRound {
  const meta = TRACK_GP_META[trackId];
  if (meta) {
    return {
      round,
      trackId,
      gpName: meta.gpName,
      country: meta.country,
      defaultWeather: meta.defaultWeather,
    };
  }
  const cleanCountry = fallbackLocation.split(',').pop()?.trim().slice(0, 3).toUpperCase() || 'INT';
  return {
    round,
    trackId,
    gpName: `${fallbackName} Grand Prix`,
    country: cleanCountry,
    defaultWeather: WEATHER_CYCLE[round % WEATHER_CYCLE.length],
  };
}

function shuffleArray<T>(items: T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

/**
 * Generates a freshly randomized championship calendar containing every
 * registered track in TRACKS so newly added maps automatically join the schedule.
 */
export function buildRandomCampaignCalendar(): CampaignCalendarRound[] {
  const shuffled = shuffleArray(TRACKS);
  return shuffled.map((tr, idx) =>
    buildCalendarRoundEntry(tr.id, tr.name, tr.location, idx + 1)
  );
}

/**
 * Static reference list synchronized dynamically with all registered tracks.
 */
export const CAMPAIGN_CALENDAR: CampaignCalendarRound[] = TRACKS.map((tr, idx) =>
  buildCalendarRoundEntry(tr.id, tr.name, tr.location, idx + 1)
);

export function getCurrentCampaignStage(
  state: CampaignState
): 'practice' | 'qualifying' | 'race' | 'complete' {
  const completedCurrent = state.roundResults.some((r) => r.roundIndex === state.currentRound);
  if (state.seasonComplete) return 'complete';
  if (completedCurrent) return 'complete';
  const pDays = Math.max(0, Math.min(PRACTICE_DAYS_PER_WEEKEND, state.practiceDaysCompleted ?? 0));
  if (pDays < PRACTICE_DAYS_PER_WEEKEND) return 'practice';
  if (!state.qualifyingDone) return 'qualifying';
  return 'race';
}

export function computeCampaignWeekendDay(state: {
  practiceDaysCompleted: number;
  qualifyingDone: boolean;
  roundDone: boolean;
}): number {
  if (state.roundDone || state.qualifyingDone) return PRACTICE_DAYS_PER_WEEKEND + 2; // Day 7
  if (state.practiceDaysCompleted >= PRACTICE_DAYS_PER_WEEKEND) {
    return PRACTICE_DAYS_PER_WEEKEND + 1; // Day 6
  }
  return Math.max(1, Math.min(PRACTICE_DAYS_PER_WEEKEND, state.practiceDaysCompleted + 1));
}

export function buildInitialActiveTeamIds(playerTeamId: string): string[] {
  const active: string[] = [];
  if (F1_TEAMS.some((t) => t.id === playerTeamId)) {
    active.push(playerTeamId);
  }
  for (const team of F1_TEAMS) {
    if (active.length >= RACE_GRID_TEAMS) break;
    if (!active.includes(team.id)) {
      active.push(team.id);
    }
  }
  return active;
}

export function buildEmptyStandings(
  playerTeamId: string,
  playerDriverIndex: 0 | 1,
  activeTeamIds: string[] = buildInitialActiveTeamIds(playerTeamId)
): {
  drivers: CampaignDriverStanding[];
  constructors: CampaignConstructorStanding[];
} {
  const activeSet = new Set(activeTeamIds);
  const drivers: CampaignDriverStanding[] = [];
  const constructors: CampaignConstructorStanding[] = [];
  for (const team of F1_TEAMS) {
    const teamColor =
      team.primaryColor === '#161b18' ? team.secondaryColor : team.primaryColor;
    const isActive = activeSet.has(team.id);
    constructors.push({
      teamId: team.id,
      name: team.name,
      shortName: team.shortName,
      color: teamColor,
      points: 0,
      wins: 0,
      status: isActive ? 'active' : 'reserve',
      joinedRound: isActive ? 1 : undefined,
    });
    team.drivers.forEach((d, idx) => {
      drivers.push({
        id: `${team.id}-${d.code}`,
        code: d.code,
        name: d.name,
        number: d.number,
        teamId: team.id,
        teamShort: team.shortName,
        teamColor,
        points: 0,
        wins: 0,
        podiums: 0,
        poles: 0,
        fastestLaps: 0,
        isPlayer: team.id === playerTeamId && idx === playerDriverIndex,
      });
    });
  }
  return { drivers, constructors };
}

export function createDefaultCampaignState(
  teamId = DEFAULT_RACE_CONFIG.teamId,
  driverIndex: 0 | 1 = DEFAULT_RACE_CONFIG.driverIndex,
  aiDifficulty: AIDifficulty = 'pro',
  raceLaps: RaceLengthOption = 5
): CampaignState {
  const activeTeamIds = buildInitialActiveTeamIds(teamId);
  const { drivers, constructors } = buildEmptyStandings(teamId, driverIndex, activeTeamIds);
  const calendar = buildRandomCampaignCalendar();
  return {
    seasonYear: 2026,
    teamId,
    driverIndex,
    aiDifficulty,
    raceLaps,
    calendar,
    currentRound: 0,
    practiceDaysCompleted: 0,
    weekendDay: 1,
    practiceDone: false,
    qualifyingDone: false,
    qualifyingGrid: [],
    qualifyingBestLaps: {},
    playerGridPos: null,
    roundResults: [],
    driverStandings: drivers,
    constructorStandings: constructors,
    activeTeamIds,
    usedTeamIds: [...activeTeamIds],
    relegationHistory: [],
    seasonComplete: false,
  };
}

export function loadCampaignState(): CampaignState | null {
  try {
    const raw = localStorage.getItem(CAMPAIGN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CampaignState;
    if (!parsed || !Array.isArray(parsed.driverStandings) || !Array.isArray(parsed.constructorStandings)) {
      return null;
    }
    const activeTeamIds =
      Array.isArray(parsed.activeTeamIds) && parsed.activeTeamIds.length > 0
        ? parsed.activeTeamIds.filter((id) => F1_TEAMS.some((t) => t.id === id)).slice(0, RACE_GRID_TEAMS)
        : buildInitialActiveTeamIds(parsed.teamId);
    while (activeTeamIds.length < RACE_GRID_TEAMS) {
      const next = F1_TEAMS.find((t) => !activeTeamIds.includes(t.id));
      if (!next) break;
      activeTeamIds.push(next.id);
    }
    const usedTeamIds =
      Array.isArray(parsed.usedTeamIds) && parsed.usedTeamIds.length > 0
        ? Array.from(new Set([...parsed.usedTeamIds, ...activeTeamIds]))
        : [...activeTeamIds];
    const defaults = buildEmptyStandings(parsed.teamId, parsed.driverIndex, activeTeamIds);
    const existingDrivers = new Set(parsed.driverStandings.map((d) => d.id));
    const existingConstructors = new Set(parsed.constructorStandings.map((c) => c.teamId));
    for (const d of defaults.drivers) {
      if (!existingDrivers.has(d.id)) parsed.driverStandings.push(d);
    }
    const activeSet = new Set(activeTeamIds);
    for (const c of defaults.constructors) {
      if (!existingConstructors.has(c.teamId)) parsed.constructorStandings.push(c);
    }
    for (const c of parsed.constructorStandings) {
      if (!c.status) {
        c.status = activeSet.has(c.teamId)
          ? 'active'
          : usedTeamIds.includes(c.teamId)
            ? 'dropped'
            : 'reserve';
      }
    }
    parsed.activeTeamIds = activeTeamIds;
    parsed.usedTeamIds = usedTeamIds;
    parsed.relegationHistory = Array.isArray(parsed.relegationHistory)
      ? parsed.relegationHistory
      : [];

    // Hydrate or auto-generate dynamic randomized calendar and append any newly added tracks
    const validTrackIds = new Set(TRACKS.map((t) => t.id));
    let calendar: CampaignCalendarRound[] = Array.isArray(parsed.calendar)
      ? parsed.calendar.filter((r) => r && validTrackIds.has(r.trackId))
      : [];
    if (calendar.length === 0) {
      calendar = buildRandomCampaignCalendar();
    } else {
      const existingTrackIds = new Set(calendar.map((r) => r.trackId));
      const newTracks = shuffleArray(TRACKS.filter((t) => !existingTrackIds.has(t.id)));
      if (newTracks.length > 0) {
        const additions = newTracks.map((tr, i) =>
          buildCalendarRoundEntry(tr.id, tr.name, tr.location, calendar.length + i + 1)
        );
        calendar = [...calendar, ...additions];
      }
      calendar = calendar.map((r, i) => ({ ...r, round: i + 1 }));
    }
    parsed.calendar = calendar;
    parsed.currentRound = Math.max(0, Math.min(calendar.length - 1, parsed.currentRound ?? 0));

    // Hydrate compulsory 5-day practice counter & 1..7 weekend day
    const pDays =
      typeof parsed.practiceDaysCompleted === 'number'
        ? Math.max(0, Math.min(PRACTICE_DAYS_PER_WEEKEND, Math.floor(parsed.practiceDaysCompleted)))
        : parsed.practiceDone
          ? PRACTICE_DAYS_PER_WEEKEND
          : 0;
    parsed.practiceDaysCompleted = pDays;
    parsed.practiceDone = pDays >= PRACTICE_DAYS_PER_WEEKEND;
    const roundDone = parsed.roundResults.some((r) => r.roundIndex === parsed.currentRound);
    parsed.weekendDay = computeCampaignWeekendDay({
      practiceDaysCompleted: pDays,
      qualifyingDone: Boolean(parsed.qualifyingDone),
      roundDone,
    });
    return parsed;
  } catch {
    return null;
  }
}

export function saveCampaignState(state: CampaignState): void {
  try {
    localStorage.setItem(CAMPAIGN_KEY, JSON.stringify(state));
  } catch {
    // ignore storage errors
  }
}

export function clearCampaignState(): void {
  try {
    localStorage.removeItem(CAMPAIGN_KEY);
  } catch {
    // ignore
  }
}

export function completeCampaignPracticeDay(state: CampaignState): CampaignState {
  if (state.seasonComplete) return state;
  const roundDone = state.roundResults.some((r) => r.roundIndex === state.currentRound);
  if (roundDone) return state;
  const currentDays = Math.max(
    0,
    Math.min(PRACTICE_DAYS_PER_WEEKEND, state.practiceDaysCompleted ?? 0)
  );
  if (currentDays >= PRACTICE_DAYS_PER_WEEKEND) return state;
  const nextDays = currentDays + 1;
  const practiceDone = nextDays >= PRACTICE_DAYS_PER_WEEKEND;
  const updated: CampaignState = {
    ...state,
    practiceDaysCompleted: nextDays,
    practiceDone,
    weekendDay: computeCampaignWeekendDay({
      practiceDaysCompleted: nextDays,
      qualifyingDone: false,
      roundDone: false,
    }),
  };
  saveCampaignState(updated);
  return updated;
}

export function completeCampaignQualifying(
  state: CampaignState,
  standings: StandingEntry[]
): CampaignState {
  if (state.seasonComplete) return state;
  if ((state.practiceDaysCompleted ?? 0) < PRACTICE_DAYS_PER_WEEKEND) return state;
  if (state.qualifyingDone) return state;
  const roundDone = state.roundResults.some((r) => r.roundIndex === state.currentRound);
  if (roundDone) return state;

  const gridIds = standings.map((s) => s.id);
  const bestMap: Record<string, number> = {};
  standings.forEach((s) => {
    if (s.bestLap > 0) bestMap[s.id] = s.bestLap;
  });
  const pEntry = standings.find((s) => s.isPlayer);
  const updated: CampaignState = {
    ...state,
    qualifyingDone: true,
    qualifyingGrid: gridIds,
    qualifyingBestLaps: bestMap,
    playerGridPos: pEntry ? pEntry.position : null,
    weekendDay: PRACTICE_DAYS_PER_WEEKEND + 2,
  };
  saveCampaignState(updated);
  return updated;
}

export function applyRaceResultToCampaign(
  state: CampaignState,
  standings: StandingEntry[]
): CampaignState {
  const calendar = state.calendar?.length ? state.calendar : CAMPAIGN_CALENDAR;
  const roundIdx = state.currentRound;
  const cal = calendar[roundIdx];
  if (!cal) return state;

  // Enforce strict weekend order: 5 compulsory practice days + Qualifying before GP race scoring
  if ((state.practiceDaysCompleted ?? 0) < PRACTICE_DAYS_PER_WEEKEND || !state.qualifyingDone) {
    return state;
  }

  // Prevent double-scoring the same round
  if (state.roundResults.some((r) => r.roundIndex === roundIdx)) {
    return state;
  }

  const fastest = standings
    .filter((s) => s.bestLap > 0)
    .sort((a, b) => a.bestLap - b.bestLap)[0];
  const poleId = state.qualifyingGrid[0] ?? null;

  const drivers = state.driverStandings.map((d) => ({ ...d }));
  const constructors = state.constructorStandings.map((c) => ({ ...c }));

  const classification: CampaignRoundResult['classification'] = standings.map((s) => {
    const basePts = s.position <= F1_POINTS_TABLE.length ? F1_POINTS_TABLE[s.position - 1] : 0;
    const gotFastest = Boolean(fastest && fastest.id === s.id && s.position <= 10);
    const totalPts = basePts + (gotFastest ? 1 : 0);

    const dEntry = drivers.find((d) => d.id === s.id);
    if (dEntry) {
      dEntry.points += totalPts;
      if (s.position === 1) dEntry.wins += 1;
      if (s.position <= 3) dEntry.podiums += 1;
      if (poleId && dEntry.id === poleId) dEntry.poles += 1;
      if (fastest && fastest.id === dEntry.id) dEntry.fastestLaps += 1;
    }

    const cEntry = constructors.find((c) => c.teamId === s.teamId);
    if (cEntry) {
      cEntry.points += totalPts;
      if (s.position === 1) cEntry.wins += 1;
    }

    return {
      id: s.id,
      name: s.name,
      code: s.code,
      teamId: s.teamId,
      teamShort: s.teamShort,
      teamColor: s.teamColor,
      position: s.position,
      points: totalPts,
      bestLapMs: s.bestLap,
      fastestLap: Boolean(fastest && fastest.id === s.id),
      isPlayer: s.isPlayer,
    };
  });

  drivers.sort((a, b) => b.points - a.points || b.wins - a.wins || b.podiums - a.podiums);
  constructors.sort((a, b) => b.points - a.points || b.wins - a.wins);

  const result: CampaignRoundResult = {
    roundIndex: roundIdx,
    trackId: cal.trackId,
    classification,
    poleId,
    fastestLapId: fastest ? fastest.id : null,
  };

  const nextResults = [...state.roundResults, result];
  const isFinal = roundIdx >= calendar.length - 1;

  // Every 5 races, the bottom 3 non-player active teams swap out for 3 teams from the pool.
  // The player's team and driver are strictly locked for the entire season.
  let activeTeamIds = [...(state.activeTeamIds ?? buildInitialActiveTeamIds(state.teamId))];
  let usedTeamIds = [...(state.usedTeamIds ?? activeTeamIds)];
  let relegationHistory = [...(state.relegationHistory ?? [])];

  if (!isFinal && nextResults.length % 5 === 0) {
    const blockResults = nextResults.slice(-5);
    const blockPts = new Map<string, number>();
    const blockWins = new Map<string, number>();
    for (const tid of activeTeamIds) {
      blockPts.set(tid, 0);
      blockWins.set(tid, 0);
    }
    for (const rnd of blockResults) {
      for (const entry of rnd.classification) {
        if (!blockPts.has(entry.teamId)) continue;
        blockPts.set(entry.teamId, (blockPts.get(entry.teamId) ?? 0) + entry.points);
        if (entry.position === 1) {
          blockWins.set(entry.teamId, (blockWins.get(entry.teamId) ?? 0) + 1);
        }
      }
    }

    const activeRanked = constructors
      .filter((c) => activeTeamIds.includes(c.teamId))
      .sort((a, b) => {
        const bpDiff = (blockPts.get(b.teamId) ?? 0) - (blockPts.get(a.teamId) ?? 0);
        if (bpDiff !== 0) return bpDiff;
        const bwDiff = (blockWins.get(b.teamId) ?? 0) - (blockWins.get(a.teamId) ?? 0);
        if (bwDiff !== 0) return bwDiff;
        return b.points - a.points || b.wins - a.wins;
      });

    // Protect the player's locked team so driver & team never change mid-season
    const dropEligible = activeRanked.filter((c) => c.teamId !== state.teamId);
    const dropped = dropEligible.slice(-3);
    const droppedIds = dropped.map((d) => d.teamId);
    const unusedCandidates = F1_TEAMS.filter((t) => !usedTeamIds.includes(t.id));
    let promoted = unusedCandidates.slice(0, droppedIds.length);
    if (promoted.length < droppedIds.length) {
      const inactiveFallback = constructors
        .filter((c) => !activeTeamIds.includes(c.teamId) && !promoted.some((p) => p.id === c.teamId))
        .sort((a, b) => (a.droppedAfterRound ?? 0) - (b.droppedAfterRound ?? 0))
        .map((c) => F1_TEAMS.find((t) => t.id === c.teamId))
        .filter((t): t is NonNullable<typeof t> => Boolean(t));
      promoted = [...promoted, ...inactiveFallback.slice(0, droppedIds.length - promoted.length)];
    }
    const promotedIds = promoted.map((t) => t.id);

    if (promotedIds.length > 0) {
      activeTeamIds = [
        ...activeTeamIds.filter((id) => !droppedIds.includes(id)),
        ...promotedIds,
      ];
      usedTeamIds = Array.from(new Set([...usedTeamIds, ...promotedIds]));

      for (const c of constructors) {
        if (droppedIds.includes(c.teamId)) {
          c.status = 'dropped';
          c.droppedAfterRound = nextResults.length;
        } else if (promotedIds.includes(c.teamId)) {
          c.status = 'active';
          c.joinedRound = nextResults.length + 1;
        }
      }

      relegationHistory.push({
        afterRound: nextResults.length,
        droppedTeamIds: droppedIds,
        promotedTeamIds: promotedIds,
      });
    }
  }

  const updated: CampaignState = {
    ...state,
    roundResults: nextResults,
    driverStandings: drivers,
    constructorStandings: constructors,
    activeTeamIds,
    usedTeamIds,
    relegationHistory,
    weekendDay: PRACTICE_DAYS_PER_WEEKEND + 2,
    seasonComplete: isFinal,
  };
  saveCampaignState(updated);
  return updated;
}

export function advanceCampaignRound(state: CampaignState): CampaignState {
  const calendar = state.calendar?.length ? state.calendar : CAMPAIGN_CALENDAR;
  // Only allow advancing after the current round's GP result is recorded
  const currentDone = state.roundResults.some((r) => r.roundIndex === state.currentRound);
  if (!currentDone || state.seasonComplete) return state;
  const nextRound = Math.min(calendar.length - 1, state.currentRound + 1);
  const updated: CampaignState = {
    ...state,
    currentRound: nextRound,
    practiceDaysCompleted: 0,
    weekendDay: 1,
    practiceDone: false,
    qualifyingDone: false,
    qualifyingGrid: [],
    qualifyingBestLaps: {},
    playerGridPos: null,
  };
  saveCampaignState(updated);
  return updated;
}

