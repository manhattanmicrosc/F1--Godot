import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Flag,
  FlaskConical,
  Lock,
  Play,
  Settings2,
  Timer,
  Trophy,
  Users,
  Wrench,
} from 'lucide-react';
import { formatLapMs } from '../game/engine';
import { CAMPAIGN_CALENDAR } from '../game/storage';
import { F1_TEAMS, RACE_GRID_SIZE } from '../game/teams';
import { getTrackById, TRACKS } from '../game/tracks';
import {
  AIDifficulty,
  CameraMode,
  CampaignState,
  GridStartOption,
  RaceConfig,
  RaceLengthOption,
  SessionMode,
  TIRE_SPECS,
  TireCompound,
  WeatherPreset,
} from '../game/types';
import { WEATHER_OPTIONS } from '../game/weather';

const CAMERA_GROUPS: Array<{
  group: 'FPP' | 'TPP';
  label: string;
  items: Array<{ id: CameraMode; label: string }>;
}> = [
  {
    group: 'FPP',
    label: 'FPP · Cockpit',
    items: [
      { id: 'halo', label: 'Halo View' },
      { id: 'fpp', label: 'Driver Cockpit' },
    ],
  },
  {
    group: 'TPP',
    label: 'TPP · Chase',
    items: [
      { id: 'tpp_near', label: 'Near Chase' },
      { id: 'tpp_far', label: 'Long Chase' },
    ],
  },
];

interface OpeningOverlayProps {
  raceConfig: RaceConfig;
  bestLaps: Record<string, number>;
  campaign: CampaignState | null;
  cameraMode: CameraMode;
  onChangeCameraMode: (mode: CameraMode) => void;
  onChangeConfig: (next: RaceConfig) => void;
  onStartRace: (sessionOverride?: SessionMode) => void;
  onStartTimeTrial: () => void;
  onStartTestingGround: () => void;
  trainingLabUnlocked: boolean;
  onOpenCampaign: () => void;
  onOpenSetup: () => void;
  onOpenGarage: () => void;
  onChangeWeather: (preset: WeatherPreset) => void;
}

type ActivePanel = 'quick' | 'multiplayer' | null;

const GP_TRACKS = TRACKS.filter((t) => t.id !== 'proving_ground');

export function OpeningOverlay({
  raceConfig,
  bestLaps,
  campaign,
  cameraMode,
  onChangeCameraMode,
  onChangeConfig,
  onStartRace,
  onStartTimeTrial,
  onStartTestingGround,
  trainingLabUnlocked,
  onOpenCampaign,
  onOpenSetup,
  onOpenGarage,
  onChangeWeather,
}: OpeningOverlayProps) {
  const [activePanel, setActivePanel] = useState<ActivePanel>(null);

  const selectedTrack = useMemo(
    () =>
      getTrackById(
        raceConfig.trackId === 'proving_ground' ? 'monza' : raceConfig.trackId
      ),
    [raceConfig.trackId]
  );

  const activeWeather: WeatherPreset = raceConfig.weather ?? 'golden';
  const weatherMeta =
    WEATHER_OPTIONS.find((w) => w.id === activeWeather) ?? WEATHER_OPTIONS[0];

  const p1Team = F1_TEAMS.find((t) => t.id === raceConfig.teamId) ?? F1_TEAMS[0];
  const p1Driver = p1Team.drivers[raceConfig.driverIndex];
  const p2Team =
    F1_TEAMS.find((t) => t.id === (raceConfig.p2TeamId ?? 'redbull')) ??
    F1_TEAMS[1];
  const p2Driver = p2Team.drivers[(raceConfig.p2DriverIndex ?? 0) as 0 | 1];

  const sessionMode: SessionMode =
    raceConfig.sessionMode === 'practice' || raceConfig.sessionMode === 'qualifying'
      ? raceConfig.sessionMode
      : 'race';

  const bestLapMs = bestLaps[selectedTrack.id] ?? 0;
  const campaignRoundMeta = campaign
    ? CAMPAIGN_CALENDAR[campaign.currentRound] ?? CAMPAIGN_CALENDAR[0]
    : null;

  const togglePanel = (panel: 'quick' | 'multiplayer') => {
    const nextPanel = activePanel === panel ? null : panel;
    setActivePanel(nextPanel);
    if (nextPanel === 'multiplayer' && !raceConfig.twoPlayer) {
      onChangeConfig({ ...raceConfig, twoPlayer: true });
    } else if (nextPanel === 'quick' && raceConfig.twoPlayer) {
      onChangeConfig({ ...raceConfig, twoPlayer: false });
    }
  };

  return (
    <div
      className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 sm:p-7"
      style={{
        paddingTop: 'max(1rem, env(safe-area-inset-top))',
        paddingBottom: 'max(1rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(1rem, env(safe-area-inset-left))',
        paddingRight: 'max(1rem, env(safe-area-inset-right))',
      }}
    >
      {/* Layered perimeter vignette (zero backdrop-blur for silky GPU performance) */}
      <div
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'radial-gradient(ellipse 75% 70% at 62% 52%, rgba(8,10,14,0) 0%, rgba(8,10,14,0.42) 68%, rgba(8,10,14,0.82) 100%), linear-gradient(180deg, rgba(8,10,14,0.68) 0%, rgba(8,10,14,0) 26%, rgba(8,10,14,0) 64%, rgba(8,10,14,0.84) 100%)',
        }}
      />

      {/* TOP BAR: Motorsport Brand Left, Settings strictly Top-Right */}
      <div className="flex items-start justify-between gap-4">
        <div className="relative pl-3.5">
          <div className="absolute bottom-1 left-0 top-1 w-1 rounded-full bg-[#e10600]" />
          <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.26em] text-[#ff3b30]">
            <span>Formula 1 · {RACE_GRID_SIZE} Cars</span>
            <span className="hidden text-zinc-600 sm:inline">•</span>
            <span className="hidden text-zinc-400 sm:inline">{F1_TEAMS.length}-Team Championship</span>
          </div>
          <h1 className="font-display text-5xl font-extrabold uppercase leading-[0.88] tracking-tight text-white sm:text-6xl">
            Redline <span className="text-[#e10600]">GP</span>
          </h1>
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 text-xs text-zinc-300">
            <span className="font-semibold text-white">{selectedTrack.name}</span>
            <span className="text-zinc-600">·</span>
            <span>
              {p1Team.shortName} #{p1Driver.number} {p1Driver.code}
            </span>
            {bestLapMs > 0 ? (
              <span className="font-mono-num text-emerald-300">
                PB {formatLapMs(bestLapMs)}
              </span>
            ) : null}
          </div>
        </div>

        {/* Top-Right Controls: Settings only (weather is chosen strictly during race setup) */}
        <div className="pointer-events-auto relative flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenSetup}
            className="flex items-center gap-2 whitespace-nowrap rounded-sm border border-white/18 bg-[#0b0e14]/92 px-3.5 py-2 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-100 transition duration-200 hover:border-white/45 hover:bg-[#141923]"
          >
            <Settings2 className="h-4 w-4 text-zinc-200" />
            <span>Settings</span>
          </button>
        </div>
      </div>

      {/* WINDOW 1: Refined Main Menu Mode Rail + Selected Entry Telemetry Card */}
      {activePanel === null && (
        <div className="flex flex-col items-start gap-4 lg:flex-row lg:items-end lg:justify-between">
          {/* Primary Mode Navigation */}
          <div className="pointer-events-auto flex w-full max-w-xs flex-col gap-1.5">
            {/* Quick Race */}
            <button
              type="button"
              onClick={() => togglePanel('quick')}
              className="group flex items-center justify-between rounded-sm border border-[#e10600]/65 bg-[#0b0e14]/94 px-4 py-3 text-left text-white shadow-lg transition duration-200 hover:border-[#ff2b24] hover:bg-[#1a0d10]"
            >
              <span className="flex items-center gap-3">
                <Flag className="h-4 w-4 shrink-0 text-[#ff3b30]" />
                <span>
                  <span className="block font-display text-xl font-bold uppercase leading-none tracking-[0.08em]">
                    Quick Race
                  </span>
                  <span className="mt-1 block text-[9px] font-bold uppercase tracking-[0.16em] text-zinc-400">
                    {RACE_GRID_SIZE} Cars · Practice · Quali · GP
                  </span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 opacity-70 transition duration-200 group-hover:translate-x-1" />
            </button>

            {/* Campaign */}
            <button
              type="button"
              onClick={() => {
                setActivePanel(null);
                onOpenCampaign();
              }}
              className="group flex items-center justify-between rounded-sm border border-white/15 bg-[#0b0e14]/92 px-4 py-3 text-left text-white transition duration-200 hover:border-amber-400/75 hover:bg-[#141821]"
            >
              <span className="flex items-center gap-3">
                <Trophy className="h-4 w-4 shrink-0 text-amber-400" />
                <span>
                  <span className="block font-display text-xl font-bold uppercase leading-none tracking-[0.08em]">
                    Campaign
                  </span>
                  <span className="mt-1 block text-[9px] font-bold uppercase tracking-[0.16em] text-zinc-400">
                    {campaign && campaignRoundMeta
                      ? campaign.seasonComplete
                        ? 'Season Finished'
                        : `R${campaign.currentRound + 1}/${CAMPAIGN_CALENDAR.length} · ${campaignRoundMeta.country} · Cut R5`
                      : `${F1_TEAMS.length} Teams · Bottom 3 Cut R5`}
                  </span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 opacity-70 transition duration-200 group-hover:translate-x-1" />
            </button>

            {/* Multiplayer */}
            <button
              type="button"
              onClick={() => togglePanel('multiplayer')}
              className="group flex items-center justify-between rounded-sm border border-white/15 bg-[#0b0e14]/92 px-4 py-3 text-left text-white transition duration-200 hover:border-cyan-400/75 hover:bg-[#141821]"
            >
              <span className="flex items-center gap-3">
                <Users className="h-4 w-4 shrink-0 text-cyan-300" />
                <span>
                  <span className="block font-display text-xl font-bold uppercase leading-none tracking-[0.08em]">
                    Multiplayer
                  </span>
                  <span className="mt-1 block text-[9px] font-bold uppercase tracking-[0.16em] text-zinc-400">
                    2-Player Split Screen
                  </span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 opacity-70 transition duration-200 group-hover:translate-x-1" />
            </button>

            {/* Time Trial (Ghost Car) */}
            <button
              type="button"
              onClick={() => {
                setActivePanel(null);
                onStartTimeTrial();
              }}
              className="group flex items-center justify-between rounded-sm border border-white/15 bg-[#0b0e14]/92 px-4 py-2.5 text-left text-white transition duration-200 hover:border-sky-400/75 hover:bg-[#141821]"
            >
              <span className="flex items-center gap-3">
                <Timer className="h-4 w-4 shrink-0 text-sky-400" />
                <span>
                  <span className="block font-display text-lg font-bold uppercase leading-none tracking-[0.08em]">
                    Time Trial
                  </span>
                  <span className="mt-0.5 block text-[9px] font-bold uppercase tracking-[0.16em] text-zinc-400">
                    Solo · Chase PB Ghost
                  </span>
                </span>
              </span>
              <ChevronRight className="h-4 w-4 opacity-70 transition duration-200 group-hover:translate-x-1" />
            </button>

            {/* Testing Ground & Garage compact row */}
            <div className="grid grid-cols-2 gap-1.5">
              {trainingLabUnlocked ? (
                <button
                  type="button"
                  onClick={onStartTestingGround}
                  className="flex items-center justify-center gap-2 rounded-sm border border-white/15 bg-[#0b0e14]/92 px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-zinc-100 transition duration-200 hover:border-emerald-400/70 hover:bg-[#141821]"
                >
                  <FlaskConical className="h-3.5 w-3.5 text-emerald-400" />
                  <span>Test Track</span>
                </button>
              ) : (
                <button
                  type="button"
                  disabled
                  title="Enter the unlock code in Settings to open the Test Track"
                  className="flex cursor-not-allowed items-center justify-center gap-2 rounded-sm border border-white/10 bg-[#0b0e14]/65 px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-zinc-500"
                >
                  <Lock className="h-3.5 w-3.5 text-zinc-500" />
                  <span>Test Track</span>
                </button>
              )}
              <button
                type="button"
                onClick={onOpenGarage}
                className="flex items-center justify-center gap-2 rounded-sm border border-white/15 bg-[#0b0e14]/92 px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-zinc-100 transition duration-200 hover:border-white/45 hover:bg-[#141821]"
              >
                <Wrench className="h-3.5 w-3.5 text-zinc-300" />
                <span>Garage</span>
              </button>
            </div>
          </div>

          {/* Right-side Compact Selected Entry Telemetry Card */}
          <div className="pointer-events-none hidden w-72 overflow-hidden rounded-sm border border-white/15 bg-[#0b0e14]/90 shadow-2xl lg:block">
            <div
              className="h-1 w-full"
              style={{
                background: `linear-gradient(90deg, ${p1Team.primaryColor} 0%, ${p1Team.secondaryColor} 70%, ${p1Team.accentColor} 100%)`,
              }}
            />
            <div className="space-y-3 p-4">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[9px] font-bold uppercase tracking-[0.2em] text-zinc-500">
                    Next Entry · {selectedTrack.country}
                  </div>
                  <div className="truncate font-display text-2xl font-bold uppercase leading-tight text-white">
                    {selectedTrack.name}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-1.5 rounded-sm border border-white/12 bg-white/[0.04] px-2 py-1">
                  <span
                    className="h-2 w-2 rounded-full"
                    style={{ backgroundColor: weatherMeta.accentHex }}
                  />
                  <span className="text-[9px] font-bold uppercase tracking-[0.12em] text-zinc-200">
                    {weatherMeta.shortLabel}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2 border-y border-white/10 py-2.5">
                <div>
                  <div className="text-[8px] font-bold uppercase tracking-[0.16em] text-zinc-500">
                    Length
                  </div>
                  <div className="font-mono-num text-xs font-bold text-white">
                    {(selectedTrack.lengthMeters / 1000).toFixed(2)} km
                  </div>
                </div>
                <div>
                  <div className="text-[8px] font-bold uppercase tracking-[0.16em] text-zinc-500">
                    Downforce
                  </div>
                  <div className="text-xs font-bold uppercase text-zinc-200">
                    {selectedTrack.downforceLevel}
                  </div>
                </div>
                <div>
                  <div className="text-[8px] font-bold uppercase tracking-[0.16em] text-zinc-500">
                    Best Lap
                  </div>
                  <div className="font-mono-num text-xs font-bold text-emerald-300">
                    {bestLapMs > 0 ? formatLapMs(bestLapMs) : '--:--'}
                  </div>
                </div>
              </div>

              <div className="flex items-center justify-between text-[11px]">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className="h-3.5 w-1 shrink-0 rounded-sm"
                    style={{
                      backgroundColor:
                        p1Team.primaryColor === '#161b18' ? p1Team.secondaryColor : p1Team.primaryColor,
                    }}
                  />
                  <span className="truncate font-semibold text-white">{p1Team.shortName}</span>
                </div>
                <span className="font-mono-num font-bold text-zinc-300">
                  #{p1Driver.number} {p1Driver.code}
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* WINDOW 2: Dedicated Centered Race Settings Window (Quick Race / Multiplayer) */}
      {activePanel !== null && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[#06080d]/72 p-3 sm:p-6">
        {activePanel === 'quick' && (
          <div className="f1-scroll max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-sm border border-white/18 bg-[#0b0e14]/97 p-5 text-zinc-100 shadow-2xl sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3 border-b border-white/12 pb-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setActivePanel(null)}
                  className="flex items-center gap-1.5 rounded-sm border border-white/18 bg-white/[0.04] px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-200 transition hover:border-white/45 hover:bg-white/[0.1]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back</span>
                </button>
                <div>
                  <h2 className="font-display text-2xl font-bold uppercase leading-none tracking-wide text-white sm:text-3xl">
                    Quick Race
                  </h2>
                  <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                    Race Settings
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenGarage}
                className="rounded-sm border border-white/15 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-200 hover:border-white/40"
              >
                {p1Team.shortName} · #{p1Driver.number}
              </button>
            </div>

            <div className="space-y-4">
              {/* Circuit Picker */}
              <div>
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                  Circuit ({GP_TRACKS.length})
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {GP_TRACKS.map((t) => {
                    const active = selectedTrack.id === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() =>
                          onChangeConfig({
                            ...raceConfig,
                            trackId: t.id,
                            isTestingGround: false,
                            customGridOrder: undefined,
                          })
                        }
                        className={`rounded-sm border px-2 py-1.5 text-left transition ${
                          active
                            ? 'border-[#e10600] bg-[#e10600]/18 text-white'
                            : 'border-white/10 bg-white/[0.02] text-zinc-300 hover:border-white/30'
                        }`}
                      >
                        <div className="truncate font-display text-sm font-bold uppercase leading-tight">
                          {t.id === 'nordschleife'
                            ? 'Nordschleife'
                            : t.id === 'nurburgring'
                              ? 'Nürburgring'
                              : t.id === 'interlagos'
                                ? 'Interlagos'
                                : t.id === 'silverstone'
                                  ? 'Silverstone'
                                  : t.id.charAt(0).toUpperCase() + t.id.slice(1)}
                        </div>
                        <div className="text-[9px] text-zinc-500">{t.country}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Session Format: Practice / Qualifying / Grand Prix */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                    Mode
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'practice', label: 'Practice' },
                        { id: 'qualifying', label: 'Qualifying' },
                        { id: 'race', label: 'Race' },
                      ] as Array<{ id: SessionMode; label: string }>
                    ).map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() =>
                          onChangeConfig({
                            ...raceConfig,
                            sessionMode: s.id,
                            laps: s.id === 'practice' ? 0 : raceConfig.laps === 0 ? 5 : raceConfig.laps,
                            customGridOrder: undefined,
                          })
                        }
                        className={`rounded-sm border py-1.5 text-[10px] font-bold uppercase tracking-wide transition ${
                          sessionMode === s.id
                            ? 'border-white/60 bg-white/14 text-white'
                            : 'border-white/10 text-zinc-400 hover:border-white/30'
                        }`}
                      >
                        {s.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                    <span>Difficulty</span>
                    <span className="font-mono-num text-white">
                      {Math.round(
                        raceConfig.aiLevel ??
                          (raceConfig.aiDifficulty === 'rookie'
                            ? 55
                            : raceConfig.aiDifficulty === 'club'
                              ? 75
                              : raceConfig.aiDifficulty === 'pro'
                                ? 92
                                : 104)
                      )}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {(['rookie', 'club', 'pro', 'legend'] as AIDifficulty[]).map(
                      (d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() =>
                            onChangeConfig({
                              ...raceConfig,
                              aiDifficulty: d,
                              aiLevel:
                                d === 'rookie'
                                  ? 55
                                  : d === 'club'
                                    ? 75
                                    : d === 'pro'
                                      ? 92
                                      : 104,
                            })
                          }
                          className={`rounded-sm border py-1.5 text-[10px] font-bold uppercase transition ${
                            raceConfig.aiDifficulty === d
                              ? 'border-[#e10600] bg-[#e10600]/20 text-white'
                              : 'border-white/10 text-zinc-400 hover:border-white/30'
                          }`}
                        >
                          {d}
                        </button>
                      )
                    )}
                  </div>
                  <input
                    type="range"
                    className="f1-slider mt-1.5"
                    min={0}
                    max={110}
                    step={1}
                    value={
                      raceConfig.aiLevel ??
                      (raceConfig.aiDifficulty === 'rookie'
                        ? 55
                        : raceConfig.aiDifficulty === 'club'
                          ? 75
                          : raceConfig.aiDifficulty === 'pro'
                            ? 92
                            : 104)
                    }
                    onChange={(e) => {
                      const val = parseInt(e.target.value, 10);
                      const mapped: AIDifficulty =
                        val < 65 ? 'rookie' : val < 85 ? 'club' : val < 99 ? 'pro' : 'legend';
                      onChangeConfig({ ...raceConfig, aiLevel: val, aiDifficulty: mapped });
                    }}
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                    Laps
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {([3, 5, 10, 15] as RaceLengthOption[]).map((l) => (
                      <button
                        key={l}
                        type="button"
                        disabled={sessionMode !== 'race'}
                        onClick={() => onChangeConfig({ ...raceConfig, laps: l })}
                        className={`font-mono-num rounded-sm border py-1.5 text-[10px] font-bold transition disabled:opacity-35 ${
                          raceConfig.laps === l
                            ? 'border-white/55 bg-white/14 text-white'
                            : 'border-white/10 text-zinc-400 hover:border-white/30'
                        }`}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                    Tires
                  </div>
                  <div className="grid grid-cols-5 gap-1">
                    {(['soft', 'medium', 'hard', 'inter', 'wet'] as TireCompound[]).map((c) => {
                      const active = raceConfig.startTire === c;
                      const accentColor = TIRE_SPECS[c].color;
                      return (
                        <button
                          key={c}
                          type="button"
                          onClick={() =>
                            onChangeConfig({ ...raceConfig, startTire: c })
                          }
                          title={TIRE_SPECS[c].label}
                          style={
                            active
                              ? { borderColor: accentColor, backgroundColor: `${accentColor}26` }
                              : undefined
                          }
                          className={`rounded-sm border py-1.5 text-[10px] font-bold uppercase transition ${
                            active
                              ? 'text-white'
                              : 'border-white/10 text-zinc-400 hover:border-white/30'
                          }`}
                        >
                          {TIRE_SPECS[c].short}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                    Start Position
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['front', 'mid', 'back'] as GridStartOption[]).map((g) => (
                      <button
                        key={g}
                        type="button"
                        disabled={sessionMode !== 'race'}
                        onClick={() =>
                          onChangeConfig({
                            ...raceConfig,
                            gridStart: g,
                            customGridOrder: undefined,
                          })
                        }
                        className={`rounded-sm border py-1.5 text-[10px] font-bold uppercase transition disabled:opacity-35 ${
                          raceConfig.gridStart === g
                            ? 'border-white/60 bg-white/14 text-white'
                            : 'border-white/10 text-zinc-400 hover:border-white/30'
                        }`}
                      >
                        {g}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Track Weather (selectable strictly during Race Setup) */}
              <div>
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                  Track Weather
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {WEATHER_OPTIONS.map((w) => {
                    const active = activeWeather === w.id;
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => onChangeWeather(w.id)}
                        className={`overflow-hidden rounded-sm border text-left transition ${
                          active
                            ? 'border-[#e10600] bg-[#e10600]/16 ring-1 ring-[#e10600]/50'
                            : 'border-white/10 bg-white/[0.02] hover:border-white/30'
                        }`}
                      >
                        <div
                          className="h-4 w-full"
                          style={{
                            background: `linear-gradient(180deg, ${w.swatchTop}, ${w.swatchHorizon})`,
                          }}
                        />
                        <div className="px-2 py-1">
                          <div className="text-[10px] font-bold uppercase text-white">
                            {w.shortLabel}
                          </div>
                          <div
                            className="font-mono-num text-[9px]"
                            style={{ color: w.accentHex }}
                          >
                            {w.gripLabel}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Camera Perspective (FPP vs TPP) */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                  <span>Camera View</span>
                  <span className="text-[9px] text-zinc-500">
                    {cameraMode === 'fpp' || cameraMode === 'halo'
                      ? 'FPP · Wheel Telemetry'
                      : 'TPP · 2D Speedometer'}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {CAMERA_GROUPS.map((g) => (
                    <div
                      key={g.group}
                      className="rounded-sm border border-white/10 bg-white/[0.02] p-2"
                    >
                      <div className="mb-1.5 text-[9px] font-bold uppercase tracking-[0.14em] text-zinc-500">
                        {g.label}
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        {g.items.map((item) => {
                          const active = cameraMode === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => onChangeCameraMode(item.id)}
                              className={`rounded-sm border px-2 py-1.5 text-[10px] font-bold uppercase tracking-[0.06em] transition ${
                                active
                                  ? 'border-[#e10600] bg-[#e10600]/20 text-white'
                                  : 'border-white/10 text-zinc-400 hover:border-white/30 hover:text-zinc-200'
                              }`}
                            >
                              {item.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5 rounded-sm border border-white/10 bg-white/[0.02] p-2.5">
                <div className="text-[9px] font-bold uppercase tracking-[0.18em] text-zinc-500">
                  Race Rules
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-300">
                    Car Contact
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => onChangeConfig({ ...raceConfig, carCollisions: true })}
                      className={`rounded-sm border px-2.5 py-1 text-[10px] font-bold uppercase transition ${
                        (raceConfig.carCollisions ?? true)
                          ? 'border-white/60 bg-white/14 text-white'
                          : 'border-white/10 text-zinc-400 hover:border-white/30'
                      }`}
                    >
                      Solid Cars
                    </button>
                    <button
                      type="button"
                      onClick={() => onChangeConfig({ ...raceConfig, carCollisions: false })}
                      className={`rounded-sm border px-2.5 py-1 text-[10px] font-bold uppercase transition ${
                        !(raceConfig.carCollisions ?? true)
                          ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                          : 'border-white/10 text-zinc-400 hover:border-white/30'
                      }`}
                    >
                      Ghost (No Crashes)
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-300">
                    Penalties &amp; Rules
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      disabled={sessionMode !== 'race'}
                      onClick={() => onChangeConfig({ ...raceConfig, fiaRules: false })}
                      className={`rounded-sm border px-2.5 py-1 text-[10px] font-bold uppercase transition disabled:opacity-35 ${
                        !raceConfig.fiaRules
                          ? 'border-white/60 bg-white/14 text-white'
                          : 'border-white/10 text-zinc-400 hover:border-white/30'
                      }`}
                    >
                      Off
                    </button>
                    <button
                      type="button"
                      disabled={sessionMode !== 'race'}
                      onClick={() => onChangeConfig({ ...raceConfig, fiaRules: true })}
                      className={`rounded-sm border px-2.5 py-1 text-[10px] font-bold uppercase transition disabled:opacity-35 ${
                        raceConfig.fiaRules
                          ? 'border-[#e10600] bg-[#e10600]/25 text-white'
                          : 'border-white/10 text-zinc-400 hover:border-white/30'
                      }`}
                    >
                      On
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => onStartRace(sessionMode)}
                className="flex w-full items-center justify-center gap-2 rounded-sm bg-[#e10600] py-3 text-xs font-bold uppercase tracking-[0.18em] text-white transition hover:bg-[#ff1e14]"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>
                  {sessionMode === 'qualifying'
                    ? 'Start Qualifying'
                    : sessionMode === 'practice'
                      ? 'Start Practice'
                      : 'Start Race'}
                </span>
              </button>
            </div>
          </div>
        )}

        {activePanel === 'multiplayer' && (
          <div className="f1-scroll max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-sm border border-cyan-400/40 bg-[#0b0e14]/97 p-5 text-zinc-100 shadow-2xl sm:p-6">
            <div className="mb-4 flex items-center justify-between gap-3 border-b border-white/12 pb-3">
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => setActivePanel(null)}
                  className="flex items-center gap-1.5 rounded-sm border border-white/18 bg-white/[0.04] px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-200 transition hover:border-white/45 hover:bg-white/[0.1]"
                >
                  <ArrowLeft className="h-3.5 w-3.5" />
                  <span>Back</span>
                </button>
                <div>
                  <h2 className="font-display text-2xl font-bold uppercase leading-none tracking-wide text-white sm:text-3xl">
                    2-Player Split Screen
                  </h2>
                  <div className="mt-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-cyan-300/80">
                    Race Setup
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={onOpenGarage}
                className="rounded-sm border border-cyan-400/35 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-cyan-200 hover:border-cyan-300"
              >
                Choose Cars
              </button>
            </div>

            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-2.5">
                <div className="rounded-sm border border-[#e10600]/45 bg-[#e10600]/8 p-3">
                  <div className="text-[9px] font-bold uppercase tracking-[0.16em] text-[#ff5a52]">
                    Player 1 · WASD
                  </div>
                  <div className="font-display text-lg font-bold uppercase text-white">
                    {p1Team.shortName}
                  </div>
                  <div className="text-[11px] text-zinc-300">
                    #{p1Driver.number} {p1Driver.name}
                  </div>
                </div>
                <div className="rounded-sm border border-cyan-400/45 bg-cyan-500/8 p-3">
                  <div className="text-[9px] font-bold uppercase tracking-[0.16em] text-cyan-300">
                    Player 2 · Arrows
                  </div>
                  <div className="font-display text-lg font-bold uppercase text-white">
                    {p2Team.shortName}
                  </div>
                  <div className="text-[11px] text-zinc-300">
                    #{p2Driver.number} {p2Driver.name}
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                  Circuit
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {GP_TRACKS.map((t) => {
                    const active = selectedTrack.id === t.id;
                    return (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() =>
                          onChangeConfig({
                            ...raceConfig,
                            twoPlayer: true,
                            trackId: t.id,
                            isTestingGround: false,
                          })
                        }
                        className={`rounded-sm border px-2 py-1.5 text-left transition ${
                          active
                            ? 'border-cyan-400 bg-cyan-500/20 text-white'
                            : 'border-white/10 bg-white/[0.02] text-zinc-300 hover:border-white/30'
                        }`}
                      >
                        <div className="truncate font-display text-sm font-bold uppercase leading-tight">
                          {t.id === 'nordschleife'
                            ? 'Nordschleife'
                            : t.id === 'nurburgring'
                              ? 'Nürburgring'
                              : t.id === 'interlagos'
                                ? 'Interlagos'
                                : t.id === 'silverstone'
                                  ? 'Silverstone'
                                  : t.id.charAt(0).toUpperCase() + t.id.slice(1)}
                        </div>
                        <div className="text-[9px] text-zinc-500">{t.country}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                    Laps
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {([3, 5, 10, 15] as RaceLengthOption[]).map((l) => (
                      <button
                        key={l}
                        type="button"
                        onClick={() =>
                          onChangeConfig({ ...raceConfig, twoPlayer: true, laps: l })
                        }
                        className={`font-mono-num rounded-sm border py-1.5 text-[10px] font-bold transition ${
                          raceConfig.laps === l
                            ? 'border-cyan-400 bg-cyan-500/20 text-white'
                            : 'border-white/10 text-zinc-400 hover:border-white/30'
                        }`}
                      >
                        {l}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                    AI Strength
                  </div>
                  <div className="grid grid-cols-4 gap-1">
                    {(['rookie', 'club', 'pro', 'legend'] as AIDifficulty[]).map(
                      (d) => (
                        <button
                          key={d}
                          type="button"
                          onClick={() =>
                            onChangeConfig({
                              ...raceConfig,
                              twoPlayer: true,
                              aiDifficulty: d,
                            })
                          }
                          className={`rounded-sm border py-1.5 text-[10px] font-bold uppercase transition ${
                            raceConfig.aiDifficulty === d
                              ? 'border-cyan-400 bg-cyan-500/20 text-white'
                              : 'border-white/10 text-zinc-400 hover:border-white/30'
                          }`}
                        >
                          {d}
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>

              {/* Track Weather (selectable strictly during Race Setup) */}
              <div>
                <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                  Track Weather
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                  {WEATHER_OPTIONS.map((w) => {
                    const active = activeWeather === w.id;
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => onChangeWeather(w.id)}
                        className={`overflow-hidden rounded-sm border text-left transition ${
                          active
                            ? 'border-cyan-400 bg-cyan-500/20 ring-1 ring-cyan-400/50'
                            : 'border-white/10 bg-white/[0.02] hover:border-white/30'
                        }`}
                      >
                        <div
                          className="h-4 w-full"
                          style={{
                            background: `linear-gradient(180deg, ${w.swatchTop}, ${w.swatchHorizon})`,
                          }}
                        />
                        <div className="px-2 py-1">
                          <div className="text-[10px] font-bold uppercase text-white">
                            {w.shortLabel}
                          </div>
                          <div
                            className="font-mono-num text-[9px]"
                            style={{ color: w.accentHex }}
                          >
                            {w.gripLabel}
                          </div>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Camera Perspective (FPP vs TPP) */}
              <div>
                <div className="mb-1.5 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                  <span>Camera View</span>
                  <span className="text-[9px] text-zinc-500">
                    {cameraMode === 'fpp' || cameraMode === 'halo'
                      ? 'FPP · Wheel Telemetry'
                      : 'TPP · 2D Speedometer'}
                  </span>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {CAMERA_GROUPS.map((g) => (
                    <div
                      key={g.group}
                      className="rounded-sm border border-white/10 bg-white/[0.02] p-2"
                    >
                      <div className="mb-1.5 text-[9px] font-bold uppercase tracking-[0.14em] text-zinc-500">
                        {g.label}
                      </div>
                      <div className="grid grid-cols-2 gap-1">
                        {g.items.map((item) => {
                          const active = cameraMode === item.id;
                          return (
                            <button
                              key={item.id}
                              type="button"
                              onClick={() => onChangeCameraMode(item.id)}
                              className={`rounded-sm border px-2 py-1.5 text-[10px] font-bold uppercase tracking-[0.06em] transition ${
                                active
                                  ? 'border-cyan-400 bg-cyan-500/20 text-white'
                                  : 'border-white/10 text-zinc-400 hover:border-white/30 hover:text-zinc-200'
                              }`}
                            >
                              {item.label}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              <div className="space-y-1.5 rounded-sm border border-white/10 bg-white/[0.02] p-2.5">
                <div className="text-[9px] font-bold uppercase tracking-[0.18em] text-zinc-500">
                  Race Rules
                </div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-300">
                    Car Contact
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onChangeConfig({ ...raceConfig, twoPlayer: true, carCollisions: true })
                      }
                      className={`rounded-sm border px-2.5 py-1 text-[10px] font-bold uppercase transition ${
                        (raceConfig.carCollisions ?? true)
                          ? 'border-cyan-400 bg-cyan-500/20 text-white'
                          : 'border-white/10 text-zinc-400 hover:border-white/30'
                      }`}
                    >
                      Solid Cars
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeConfig({ ...raceConfig, twoPlayer: true, carCollisions: false })
                      }
                      className={`rounded-sm border px-2.5 py-1 text-[10px] font-bold uppercase transition ${
                        !(raceConfig.carCollisions ?? true)
                          ? 'border-sky-400 bg-sky-500/25 text-sky-100'
                          : 'border-white/10 text-zinc-400 hover:border-white/30'
                      }`}
                    >
                      Ghost (No Crashes)
                    </button>
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 border-t border-white/[0.06] pt-1.5">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-300">
                    Penalties &amp; Rules
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        onChangeConfig({ ...raceConfig, twoPlayer: true, fiaRules: false })
                      }
                      className={`rounded-sm border px-2.5 py-1 text-[10px] font-bold uppercase transition ${
                        !raceConfig.fiaRules
                          ? 'border-cyan-400 bg-cyan-500/20 text-white'
                          : 'border-white/10 text-zinc-400 hover:border-white/30'
                      }`}
                    >
                      Off
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onChangeConfig({ ...raceConfig, twoPlayer: true, fiaRules: true })
                      }
                      className={`rounded-sm border px-2.5 py-1 text-[10px] font-bold uppercase transition ${
                        raceConfig.fiaRules
                          ? 'border-cyan-400 bg-cyan-500/20 text-white'
                          : 'border-white/10 text-zinc-400 hover:border-white/30'
                      }`}
                    >
                      On
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  onChangeConfig({
                    ...raceConfig,
                    twoPlayer: true,
                    sessionMode: 'race',
                  });
                  onStartRace('race');
                }}
                className="flex w-full items-center justify-center gap-2 rounded-sm bg-cyan-600 py-3 text-xs font-bold uppercase tracking-[0.18em] text-white transition hover:bg-cyan-500"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>Start Race</span>
              </button>
            </div>
          </div>
        )}
        </div>
      )}
    </div>
  );
}
