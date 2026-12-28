import { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronRight,
  CloudSun,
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
import { F1_TEAMS } from '../game/teams';
import { getTrackById, TRACKS } from '../game/tracks';
import {
  AIDifficulty,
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

interface OpeningOverlayProps {
  raceConfig: RaceConfig;
  bestLaps: Record<string, number>;
  campaign: CampaignState | null;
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
  const [weatherMenuOpen, setWeatherMenuOpen] = useState(false);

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
      {/* Subtle perimeter vignette so text reads sharply while leaving the live 3D grid open */}
      <div
        className="pointer-events-none fixed inset-0 -z-10"
        style={{
          background:
            'linear-gradient(180deg, rgba(8,10,14,0.58) 0%, rgba(8,10,14,0.0) 28%, rgba(8,10,14,0.0) 58%, rgba(8,10,14,0.78) 100%)',
        }}
      />

      {/* TOP BAR: Brand left, Weather + Settings strictly TOP RIGHT */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-[0.26em] text-[#ff3b30]">
            Formula 1 · {F1_TEAMS.length * 2} Cars
          </div>
          <h1 className="font-display text-5xl font-extrabold uppercase leading-[0.9] tracking-tight text-white sm:text-6xl">
            Redline <span className="text-[#e10600]">GP</span>
          </h1>
          <div className="mt-1.5 text-xs text-zinc-300">
            {selectedTrack.name} · {p1Team.shortName} #{p1Driver.number}{' '}
            {p1Driver.code}
            {bestLapMs > 0 ? (
              <span className="font-mono-num ml-2 text-emerald-300">
                Best {formatLapMs(bestLapMs)}
              </span>
            ) : null}
          </div>
        </div>

        {/* Top-Right Controls: Weather + Settings */}
        <div className="pointer-events-auto relative flex items-center gap-2">
          <div className="relative">
            <button
              type="button"
              onClick={() => setWeatherMenuOpen((v) => !v)}
              className="flex items-center gap-2 whitespace-nowrap rounded-sm border border-white/18 bg-[#0b0e14]/92 px-3.5 py-2 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-100 transition hover:border-amber-400/60"
            >
              <CloudSun
                className="h-4 w-4"
                style={{ color: weatherMeta.accentHex }}
              />
              <span>{weatherMeta.shortLabel}</span>
              <ChevronDown className="h-3.5 w-3.5 text-zinc-400" />
            </button>

            {weatherMenuOpen && (
              <div className="absolute right-0 top-full mt-1.5 w-44 overflow-hidden rounded-sm border border-white/15 bg-[#0b0e14] shadow-2xl">
                {WEATHER_OPTIONS.map((w) => {
                  const active = w.id === activeWeather;
                  return (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => {
                        onChangeWeather(w.id);
                        setWeatherMenuOpen(false);
                      }}
                      className={`flex w-full items-center justify-between px-3.5 py-2.5 text-left text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
                        active
                          ? 'bg-amber-500/20 text-white'
                          : 'text-zinc-300 hover:bg-white/8 hover:text-white'
                      }`}
                    >
                      <span>{w.label}</span>
                      <span
                        className="h-2 w-2 rounded-full"
                        style={{ backgroundColor: w.accentHex }}
                      />
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={() => {
              setWeatherMenuOpen(false);
              onOpenSetup();
            }}
            className="flex items-center gap-2 whitespace-nowrap rounded-sm border border-white/18 bg-[#0b0e14]/92 px-3.5 py-2 text-[11px] font-bold uppercase tracking-[0.14em] text-zinc-100 transition hover:border-white/45"
          >
            <Settings2 className="h-4 w-4 text-zinc-200" />
            <span>Settings</span>
          </button>
        </div>
      </div>

      {/* WINDOW 1: Clean Main Menu Mode Rail over Live 3D Grid */}
      {activePanel === null && (
        <div className="flex flex-col items-start gap-3 lg:flex-row lg:items-end lg:justify-between">
          {/* Primary Mode Navigation */}
          <div className="pointer-events-auto flex w-full max-w-xs flex-col gap-1.5">
          {/* Quick Race */}
          <button
            type="button"
            onClick={() => togglePanel('quick')}
            className={`group flex items-center justify-between rounded-sm border px-4 py-3 text-left transition ${
              activePanel === 'quick'
                ? 'border-[#e10600] bg-[#e10600] text-white'
                : 'border-white/15 bg-[#0b0e14]/92 text-white hover:border-[#e10600]/80 hover:bg-[#141821]'
            }`}
          >
            <span className="flex items-center gap-3">
              <Flag className="h-4 w-4 shrink-0" />
              <span className="font-display text-xl font-bold uppercase tracking-[0.08em]">
                Quick Race
              </span>
            </span>
            <ChevronRight className="h-4 w-4 opacity-70 transition group-hover:translate-x-0.5" />
          </button>

          {/* Campaign */}
          <button
            type="button"
            onClick={() => {
              setActivePanel(null);
              onOpenCampaign();
            }}
            className="group flex items-center justify-between rounded-sm border border-white/15 bg-[#0b0e14]/92 px-4 py-3 text-left text-white transition hover:border-amber-400/75 hover:bg-[#141821]"
          >
            <span className="flex items-center gap-3">
              <Trophy className="h-4 w-4 shrink-0 text-amber-400" />
              <span>
                <span className="block font-display text-xl font-bold uppercase leading-none tracking-[0.08em]">
                  Campaign
                </span>
                <span className="mt-0.5 block text-[10px] font-medium uppercase tracking-[0.12em] text-zinc-400">
                  {campaign && campaignRoundMeta
                    ? campaign.seasonComplete
                      ? 'Finished'
                      : `R${campaign.currentRound + 1}/${CAMPAIGN_CALENDAR.length} · ${campaignRoundMeta.country}`
                    : `${CAMPAIGN_CALENDAR.length}-Race Season`}
                </span>
              </span>
            </span>
            <ChevronRight className="h-4 w-4 opacity-70 transition group-hover:translate-x-0.5" />
          </button>

          {/* Multiplayer */}
          <button
            type="button"
            onClick={() => togglePanel('multiplayer')}
            className={`group flex items-center justify-between rounded-sm border px-4 py-3 text-left transition ${
              activePanel === 'multiplayer'
                ? 'border-cyan-400 bg-cyan-600 text-white'
                : 'border-white/15 bg-[#0b0e14]/92 text-white hover:border-cyan-400/75 hover:bg-[#141821]'
            }`}
          >
            <span className="flex items-center gap-3">
              <Users className="h-4 w-4 shrink-0 text-cyan-300" />
              <span className="font-display text-xl font-bold uppercase tracking-[0.08em]">
                Multiplayer
              </span>
            </span>
            <ChevronRight className="h-4 w-4 opacity-70 transition group-hover:translate-x-0.5" />
          </button>

          {/* Time Trial (Ghost Car) */}
          <button
            type="button"
            onClick={() => {
              setActivePanel(null);
              onStartTimeTrial();
            }}
            className="group flex items-center justify-between rounded-sm border border-white/15 bg-[#0b0e14]/92 px-4 py-2.5 text-left text-white transition hover:border-sky-400/75 hover:bg-[#141821]"
          >
            <span className="flex items-center gap-3">
              <Timer className="h-4 w-4 shrink-0 text-sky-400" />
              <span>
                <span className="block font-display text-lg font-bold uppercase leading-none tracking-[0.08em]">
                  Time Trial
                </span>
                <span className="mt-0.5 block text-[10px] font-medium uppercase tracking-[0.12em] text-zinc-400">
                  Solo · Race Your Best Ghost
                </span>
              </span>
            </span>
            <ChevronRight className="h-4 w-4 opacity-70 transition group-hover:translate-x-0.5" />
          </button>

          {/* Testing Ground & Garage compact row */}
          <div className="grid grid-cols-2 gap-1.5">
            {trainingLabUnlocked ? (
              <button
                type="button"
                onClick={onStartTestingGround}
                className="flex items-center justify-center gap-2 rounded-sm border border-white/15 bg-[#0b0e14]/92 px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-zinc-100 transition hover:border-emerald-400/70 hover:bg-[#141821]"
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
              className="flex items-center justify-center gap-2 rounded-sm border border-white/15 bg-[#0b0e14]/92 px-3 py-2.5 text-[11px] font-bold uppercase tracking-[0.12em] text-zinc-100 transition hover:border-white/45 hover:bg-[#141821]"
            >
              <Wrench className="h-3.5 w-3.5 text-zinc-300" />
              <span>Garage</span>
            </button>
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
