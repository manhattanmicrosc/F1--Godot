import { useEffect, useMemo, useState } from 'react';
import {
  CloudSun,
  Flag,
  Home,
  Map as MapIcon,
  Play,
  RotateCcw,
  Settings2,
  Sliders,
  Trophy,
} from 'lucide-react';
import { formatLapMs } from '../game/engine';
import {
  ControlSettings,
  GraphicsOptionLevel,
  QualityPreset,
  SessionMode,
  TelemetrySnapshot,
  TIRE_SPECS,
  VISUAL_PRESET_DEFAULTS,
  WeatherPreset,
} from '../game/types';
import { WEATHER_OPTIONS } from '../game/weather';

type PauseTab = 'map' | 'weather' | 'settings' | 'session';

const PAUSE_TABS: Array<{ id: PauseTab; label: string; icon: typeof MapIcon }> = [
  { id: 'map', label: 'Map', icon: MapIcon },
  { id: 'weather', label: 'Weather', icon: CloudSun },
  { id: 'settings', label: 'Settings', icon: Sliders },
  { id: 'session', label: 'Race Order', icon: Trophy },
];

interface PauseMenuProps {
  trackName: string;
  trackLengthM?: number;
  sessionMode: SessionMode;
  activeWeather: WeatherPreset;
  telemetry: TelemetrySnapshot | null;
  trackOutline: Array<{ x: number; z: number }>;
  settings: ControlSettings;
  disabledKeys?: boolean;
  onResume: () => void;
  onRestart: () => void;
  onOpenSetup: () => void;
  onReturnMenu: () => void;
  onFinishSession?: () => void;
  onChangeWeather: (preset: WeatherPreset) => void;
  onUpdateSettings: (next: ControlSettings) => void;
  carCollisions?: boolean;
  fiaRules?: boolean;
  onToggleCarCollisions?: (enabled: boolean) => void;
  onToggleFiaRules?: (enabled: boolean) => void;
  onResetTimeTrialLap?: () => void;
}

export function PauseMenu({
  trackName,
  trackLengthM,
  sessionMode,
  activeWeather,
  telemetry,
  trackOutline,
  settings,
  disabledKeys = false,
  onResume,
  onRestart,
  onOpenSetup,
  onReturnMenu,
  onFinishSession,
  onChangeWeather,
  onUpdateSettings,
  carCollisions = true,
  fiaRules = false,
  onToggleCarCollisions,
  onToggleFiaRules,
  onResetTimeTrialLap,
}: PauseMenuProps) {
  const [tab, setTab] = useState<PauseTab>('map');

  useEffect(() => {
    if (disabledKeys) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'ArrowRight') {
        e.preventDefault();
        setTab((cur) => {
          const idx = PAUSE_TABS.findIndex((t) => t.id === cur);
          return PAUSE_TABS[(idx + 1) % PAUSE_TABS.length].id;
        });
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        setTab((cur) => {
          const idx = PAUSE_TABS.findIndex((t) => t.id === cur);
          return PAUSE_TABS[(idx - 1 + PAUSE_TABS.length) % PAUSE_TABS.length].id;
        });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [disabledKeys]);

  const mapData = useMemo(() => {
    if (trackOutline.length < 2) return null;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    for (const pt of trackOutline) {
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (pt.z < minZ) minZ = pt.z;
      if (pt.z > maxZ) maxZ = pt.z;
    }
    const width = 560;
    const height = 300;
    const pad = 28;
    const scaleX = (width - pad * 2) / Math.max(1, maxX - minX);
    const scaleZ = (height - pad * 2) / Math.max(1, maxZ - minZ);
    const scale = Math.min(scaleX, scaleZ);
    const mapX = (x: number) => (x - minX) * scale + (width - (maxX - minX) * scale) / 2;
    const mapZ = (z: number) => (z - minZ) * scale + (height - (maxZ - minZ) * scale) / 2;
    const path =
      trackOutline
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${mapX(p.x).toFixed(1)},${mapZ(p.z).toFixed(1)}`)
        .join(' ') + ' Z';
    return {
      width,
      height,
      path,
      startX: mapX(trackOutline[0].x),
      startZ: mapZ(trackOutline[0].z),
      mapX,
      mapZ,
    };
  }, [trackOutline]);

  const sessionLabel =
    sessionMode === 'qualifying'
      ? 'QUALIFYING'
      : sessionMode === 'practice'
        ? 'PRACTICE'
        : sessionMode === 'time_trial'
          ? 'TIME TRIAL'
          : sessionMode === 'testing'
            ? 'TESTING GROUND'
            : 'GRAND PRIX';

  const weatherMeta =
    WEATHER_OPTIONS.find((w) => w.id === activeWeather) ?? WEATHER_OPTIONS[0];
  const tireSpec = telemetry ? TIRE_SPECS[telemetry.tireCompound] : null;
  const canFinishEarly = sessionMode === 'practice' || sessionMode === 'qualifying';

  return (
    <div
      className="fixed inset-0 z-30 flex flex-col justify-between overflow-hidden text-zinc-100 select-none"
      style={{
        background:
          'linear-gradient(125deg, rgba(6,8,12,0.92) 0%, rgba(10,13,20,0.84) 55%, rgba(14,8,10,0.9) 100%)',
      }}
    >
      {/* Top GTA-Style Header Bar */}
      <div className="border-b border-white/12 bg-black/45 px-5 pt-4 sm:px-10 sm:pt-6">
        <div className="mx-auto max-w-6xl">
          <div className="flex flex-wrap items-end justify-between gap-4 pb-4">
            <div className="min-w-0">
              <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[0.26em] text-[#e10600]">
                <span className="inline-block h-2 w-6 -skew-x-12 bg-[#e10600]" />
                <span>{sessionLabel}</span>
                <span className="text-zinc-500">·</span>
                <span className="text-zinc-300">{trackName}</span>
              </div>
              <h2 className="font-display mt-0.5 text-4xl font-black uppercase tracking-[0.06em] text-white sm:text-5xl leading-none">
                Paused
              </h2>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {telemetry && sessionMode !== 'testing' && (
                <div className="flex items-stretch overflow-hidden rounded-sm border border-white/15 bg-[#0b0e14]">
                  <div className="bg-[#e10600] px-3 py-1.5 font-display text-lg font-black leading-none text-white">
                    {telemetry.disqualified ? 'DSQ' : `P${telemetry.position}`}
                  </div>
                  <div className="flex items-center gap-2.5 px-3 py-1 font-mono-num text-xs font-bold text-zinc-200">
                    <span>
                      LAP {telemetry.lap}
                      <span className="text-zinc-500">
                        /{telemetry.totalLaps === 0 ? '∞' : telemetry.totalLaps}
                      </span>
                    </span>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-1.5 rounded-sm border border-white/15 bg-[#0b0e14] px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-200">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: weatherMeta.accentHex }}
                />
                <span>{weatherMeta.shortLabel}</span>
              </div>

              <button
                type="button"
                onClick={onResume}
                className="flex items-center gap-1.5 rounded-sm border border-white/25 bg-white/10 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-white transition hover:border-white/50 hover:bg-white/20"
              >
                <span className="rounded-sm bg-black/55 px-1.5 py-0.5 font-mono-num text-[9px] text-zinc-200">
                  ESC
                </span>
                <span>Resume</span>
              </button>
            </div>
          </div>

          {/* Horizontal GTA Navigation Tabs */}
          <div className="flex items-center gap-1 overflow-x-auto">
            {PAUSE_TABS.map(({ id, label, icon: Icon }) => {
              const active = tab === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setTab(id)}
                  className={`flex items-center gap-2 whitespace-nowrap border-b-[3px] px-4 py-2.5 text-xs font-extrabold uppercase tracking-[0.18em] transition ${
                    active
                      ? 'border-[#e10600] bg-white/[0.06] text-white'
                      : 'border-transparent text-zinc-400 hover:bg-white/[0.03] hover:text-zinc-200'
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Center Content Area */}
      <div className="f1-scroll flex-1 overflow-y-auto px-5 py-6 sm:px-10">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 lg:grid-cols-[1fr_300px]">
          {/* Primary Tab Panel */}
          <div className="min-w-0">
            {tab === 'map' && (
              <div className="flex flex-col gap-4">
                <div className="relative overflow-hidden rounded-sm border border-white/15 bg-[#090c12]/92 p-4">
                  <div className="mb-2 flex items-center justify-between">
                    <div className="text-[10px] font-bold uppercase tracking-[0.18em] text-zinc-400">
                      Track Map
                    </div>
                    <div className="font-mono-num text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
                      {trackLengthM ? `${(trackLengthM / 1000).toFixed(2)} KM` : trackName}
                    </div>
                  </div>
                  {mapData ? (
                    <svg
                      viewBox={`0 0 ${mapData.width} ${mapData.height}`}
                      className="h-56 w-full sm:h-72"
                    >
                      {/* Outer track edge */}
                      <path
                        d={mapData.path}
                        fill="none"
                        stroke="rgba(255,255,255,0.14)"
                        strokeWidth="12"
                        strokeLinejoin="round"
                      />
                      {/* Inner racing tarmac */}
                      <path
                        d={mapData.path}
                        fill="none"
                        stroke="rgba(255,255,255,0.52)"
                        strokeWidth="4.5"
                        strokeLinejoin="round"
                      />
                      {/* Start/Finish Marker */}
                      <circle
                        cx={mapData.startX}
                        cy={mapData.startZ}
                        r={5}
                        fill="#ffffff"
                        stroke="#090c12"
                        strokeWidth={2}
                      />
                      {/* Live Car Positions */}
                      {telemetry?.minimapCars.map((c, idx) => (
                        <circle
                          key={idx}
                          cx={mapData.mapX(c.x)}
                          cy={mapData.mapZ(c.z)}
                          r={c.isPlayer ? 7.5 : 4.2}
                          fill={c.color}
                          stroke={c.isPlayer ? '#ffffff' : 'rgba(0,0,0,0.65)'}
                          strokeWidth={c.isPlayer ? 2.2 : 1}
                        />
                      ))}
                    </svg>
                  ) : (
                    <div className="flex h-56 items-center justify-center text-xs uppercase tracking-[0.16em] text-zinc-500">
                      Track map unavailable
                    </div>
                  )}
                </div>

                {/* Telemetry Stat Strip */}
                {telemetry && (
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <div className="rounded-sm border border-white/12 bg-[#0b0e14]/90 px-3.5 py-2.5">
                      <div className="text-[9px] font-bold uppercase tracking-[0.16em] text-zinc-400">
                        Current Lap
                      </div>
                      <div className="font-mono-num mt-0.5 text-lg font-bold text-white">
                        {formatLapMs(telemetry.currentLapMs)}
                      </div>
                    </div>
                    <div className="rounded-sm border border-white/12 bg-[#0b0e14]/90 px-3.5 py-2.5">
                      <div className="text-[9px] font-bold uppercase tracking-[0.16em] text-zinc-400">
                        Best Lap
                      </div>
                      <div className="font-mono-num mt-0.5 text-lg font-bold text-emerald-300">
                        {formatLapMs(telemetry.bestLapMs)}
                      </div>
                    </div>
                    <div className="rounded-sm border border-white/12 bg-[#0b0e14]/90 px-3.5 py-2.5">
                      <div className="text-[9px] font-bold uppercase tracking-[0.16em] text-zinc-400">
                        Tires & Fuel
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 font-mono-num text-sm font-bold text-white">
                        {tireSpec && (
                          <span
                            className="inline-flex h-4 w-4 items-center justify-center rounded-sm text-[9px] font-black text-black"
                            style={{ backgroundColor: tireSpec.color }}
                          >
                            {tireSpec.short}
                          </span>
                        )}
                        <span>{Math.round(telemetry.tireWear * 100)}%</span>
                        <span className="text-zinc-500">·</span>
                        <span className="text-zinc-300">{telemetry.fuelKg}kg</span>
                      </div>
                    </div>
                    <div className="rounded-sm border border-white/12 bg-[#0b0e14]/90 px-3.5 py-2.5">
                      <div className="text-[9px] font-bold uppercase tracking-[0.16em] text-zinc-400">
                        Stewards
                      </div>
                      <div
                        className={`font-mono-num mt-0.5 text-sm font-black uppercase ${
                          telemetry.disqualified
                            ? 'text-[#ff2a22]'
                            : telemetry.penaltySec > 0
                              ? 'text-red-400'
                              : telemetry.trackWarnings > 0
                                ? 'text-amber-300'
                                : 'text-emerald-300'
                        }`}
                      >
                        {telemetry.disqualified
                          ? 'BLACK FLAG DSQ'
                          : telemetry.penaltySec > 0
                            ? `+${telemetry.penaltySec}s PEN`
                            : telemetry.trackWarnings > 0
                              ? `${telemetry.trackWarnings} WARN`
                              : 'CLEAN'}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {tab === 'weather' && (
              <div className="rounded-sm border border-white/15 bg-[#090c12]/92 p-5">
                <div className="mb-1 text-xs font-extrabold uppercase tracking-[0.18em] text-white">
                  Live Track Weather
                </div>
                <p className="mb-4 text-xs text-zinc-400">
                  Switch skies, cloud cover, lighting, and wet tarmac grip instantaneously.
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {WEATHER_OPTIONS.map((w) => {
                    const active = activeWeather === w.id;
                    return (
                      <button
                        key={w.id}
                        type="button"
                        onClick={() => onChangeWeather(w.id)}
                        className={`overflow-hidden rounded-sm border text-left transition ${
                          active
                            ? 'border-[#e10600] bg-white/[0.06] ring-1 ring-[#e10600]/60'
                            : 'border-white/12 bg-white/[0.02] hover:border-white/35'
                        }`}
                      >
                        <div
                          className="h-14 w-full"
                          style={{
                            background: `linear-gradient(180deg, ${w.swatchTop}, ${w.swatchHorizon})`,
                          }}
                        />
                        <div className="flex items-center justify-between px-3.5 py-2.5">
                          <div>
                            <div className="font-display text-lg font-bold uppercase tracking-wide text-white leading-tight">
                              {w.label}
                            </div>
                            <div
                              className="font-mono-num text-[11px] font-semibold"
                              style={{ color: w.accentHex }}
                            >
                              {w.gripLabel}
                            </div>
                          </div>
                          {active && (
                            <span className="rounded-sm bg-[#e10600] px-2 py-0.5 text-[9px] font-black uppercase tracking-[0.14em] text-white">
                              Active
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {tab === 'settings' && (
              <div className="space-y-3 rounded-sm border border-white/15 bg-[#090c12]/92 p-5">
                <div className="mb-2 text-xs font-extrabold uppercase tracking-[0.18em] text-white">
                  Quick Preferences
                </div>

                {/* Race Rules Group */}
                {(onToggleCarCollisions || onToggleFiaRules) && (
                  <div className="space-y-2.5 rounded-sm border border-white/10 bg-white/[0.025] p-3">
                    <div className="text-[9px] font-bold uppercase tracking-[0.18em] text-zinc-400">
                      Race Rules
                    </div>
                    {onToggleCarCollisions && (
                      <div className="flex items-center justify-between gap-2">
                        <div>
                          <div className="text-xs font-bold uppercase tracking-wide text-zinc-100">
                            Car Contact
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            Solid collisions or transparent pass-through cars
                          </div>
                        </div>
                        <div className="flex shrink-0 gap-1">
                          <button
                            type="button"
                            onClick={() => onToggleCarCollisions(true)}
                            className={`rounded-sm border px-2.5 py-1 text-[10px] font-bold uppercase transition ${
                              carCollisions
                                ? 'border-white/60 bg-white/15 text-white'
                                : 'border-white/12 text-zinc-400 hover:border-white/35'
                            }`}
                          >
                            Solid Cars
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleCarCollisions(false)}
                            className={`rounded-sm border px-2.5 py-1 text-[10px] font-bold uppercase transition ${
                              !carCollisions
                                ? 'border-sky-400/70 bg-sky-500/20 text-sky-200'
                                : 'border-white/12 text-zinc-400 hover:border-white/35'
                            }`}
                          >
                            Ghost (No Crashes)
                          </button>
                        </div>
                      </div>
                    )}
                    {onToggleFiaRules && (
                      <div className="flex items-center justify-between gap-2 border-t border-white/[0.08] pt-2.5">
                        <div>
                          <div className="text-xs font-bold uppercase tracking-wide text-zinc-100">
                            Penalties &amp; Rules
                          </div>
                          <div className="text-[11px] text-zinc-400">
                            Track limits warnings, time penalties, and flags
                          </div>
                        </div>
                        <div className="flex shrink-0 gap-1">
                          <button
                            type="button"
                            onClick={() => onToggleFiaRules(false)}
                            className={`rounded-sm border px-2.5 py-1 text-[10px] font-bold uppercase transition ${
                              !fiaRules
                                ? 'border-white/60 bg-white/15 text-white'
                                : 'border-white/12 text-zinc-400 hover:border-white/35'
                            }`}
                          >
                            Off
                          </button>
                          <button
                            type="button"
                            onClick={() => onToggleFiaRules(true)}
                            className={`rounded-sm border px-2.5 py-1 text-[10px] font-bold uppercase transition ${
                              fiaRules
                                ? 'border-[#e10600] bg-[#e10600]/25 text-white'
                                : 'border-white/12 text-zinc-400 hover:border-white/35'
                            }`}
                          >
                            On
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wide text-zinc-100">
                      Graphics Quality
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Choose the best balance of visuals and smoothness
                    </div>
                  </div>
                  <div className="flex gap-1.5">
                    {(['low', 'medium', 'high'] as QualityPreset[]).map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() =>
                          onUpdateSettings({
                            ...settings,
                            quality: q,
                            ...VISUAL_PRESET_DEFAULTS[q],
                          })
                        }
                        className={`rounded-sm border px-3 py-1 text-[10px] font-bold uppercase tracking-[0.12em] transition ${
                          settings.quality === q
                            ? 'border-[#e10600] bg-[#e10600]/25 text-white'
                            : 'border-white/12 text-zinc-400 hover:border-white/35'
                        }`}
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 border-b border-white/10 pb-3 sm:grid-cols-2">
                  <div>
                    <div className="mb-1 flex justify-between text-[11px]">
                      <span className="font-bold uppercase tracking-wide text-zinc-200">Contrast</span>
                      <span className="font-mono-num text-zinc-400">
                        {(settings.gamma ?? 1.0).toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      className="f1-slider"
                      min={0.7}
                      max={1.45}
                      step={0.05}
                      value={settings.gamma ?? 1.0}
                      onChange={(e) =>
                        onUpdateSettings({ ...settings, gamma: parseFloat(e.target.value) })
                      }
                    />
                  </div>
                  <div>
                    <div className="mb-1 flex justify-between text-[11px]">
                      <span className="font-bold uppercase tracking-wide text-zinc-200">
                        Screen Clarity
                      </span>
                      <span className="font-mono-num text-zinc-400">
                        {Math.round(
                          (settings.resolutionScale ??
                            VISUAL_PRESET_DEFAULTS[settings.quality].resolutionScale) *
                            100
                        )}
                        %
                      </span>
                    </div>
                    <input
                      type="range"
                      className="f1-slider"
                      min={0.5}
                      max={1.25}
                      step={0.05}
                      value={
                        settings.resolutionScale ??
                        VISUAL_PRESET_DEFAULTS[settings.quality].resolutionScale
                      }
                      onChange={(e) =>
                        onUpdateSettings({
                          ...settings,
                          resolutionScale: parseFloat(e.target.value),
                        })
                      }
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3 border-b border-white/10 pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-zinc-200">
                      Shadows
                    </span>
                    <div className="flex gap-1">
                      {(['off', 'low', 'high'] as GraphicsOptionLevel[]).map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => onUpdateSettings({ ...settings, shadows: lvl })}
                          className={`rounded-sm border px-2 py-0.5 text-[9px] font-bold uppercase transition ${
                            (settings.shadows ??
                              VISUAL_PRESET_DEFAULTS[settings.quality].shadows) === lvl
                              ? 'border-[#e10600] bg-[#e10600]/25 text-white'
                              : 'border-white/12 text-zinc-400 hover:border-white/35'
                          }`}
                        >
                          {lvl}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-bold uppercase tracking-wide text-zinc-200">
                      Reflections
                    </span>
                    <div className="flex gap-1">
                      {(['off', 'low', 'high'] as GraphicsOptionLevel[]).map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => onUpdateSettings({ ...settings, reflections: lvl })}
                          className={`rounded-sm border px-2 py-0.5 text-[9px] font-bold uppercase transition ${
                            (settings.reflections ??
                              VISUAL_PRESET_DEFAULTS[settings.quality].reflections) === lvl
                              ? 'border-[#e10600] bg-[#e10600]/25 text-white'
                              : 'border-white/12 text-zinc-400 hover:border-white/35'
                          }`}
                        >
                          {lvl}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wide text-zinc-100">
                      Live FPS Counter
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Show frame rate & frame time (ms) in the HUD
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, showFps: !settings.showFps })}
                    className={`rounded-sm border px-3.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] transition ${
                      settings.showFps
                        ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                        : 'border-white/15 text-zinc-400 hover:border-white/35'
                    }`}
                  >
                    {settings.showFps ? 'On' : 'Off'}
                  </button>
                </div>

                <div className="flex items-center justify-between border-b border-white/10 pb-3">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wide text-zinc-100">
                      Broadcast Commentary
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Live callouts for weather, DRS trains, penalties & DSQ
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onUpdateSettings({
                        ...settings,
                        commentaryEnabled: settings.commentaryEnabled === false ? true : false,
                      })
                    }
                    className={`rounded-sm border px-3.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] transition ${
                      settings.commentaryEnabled !== false
                        ? 'border-[#e10600] bg-[#e10600]/25 text-white'
                        : 'border-white/15 text-zinc-400 hover:border-white/35'
                    }`}
                  >
                    {settings.commentaryEnabled !== false ? 'On' : 'Off'}
                  </button>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wide text-zinc-100">
                      Engine & Effects Audio
                    </div>
                    <div className="text-[11px] text-zinc-400">
                      Mute or unmute all race audio immediately
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onUpdateSettings({ ...settings, muted: !settings.muted })}
                    className={`rounded-sm border px-3.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] transition ${
                      settings.muted
                        ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                        : 'border-emerald-400/60 bg-emerald-500/20 text-emerald-200'
                    }`}
                  >
                    {settings.muted ? 'Muted' : 'Audio On'}
                  </button>
                </div>
              </div>
            )}

            {tab === 'session' && (
              <div className="overflow-hidden rounded-sm border border-white/15 bg-[#090c12]/92">
                <div className="border-b border-white/10 px-4 py-2.5 text-[10px] font-extrabold uppercase tracking-[0.18em] text-zinc-300">
                  Live Classification
                </div>
                <div className="divide-y divide-white/[0.06]">
                  {(telemetry?.standings ?? []).slice(0, 12).map((row) => (
                    <div
                      key={row.id}
                      className={`flex items-center justify-between px-4 py-2 text-xs ${
                        row.isPlayer ? 'bg-[#e10600]/16 font-bold text-white' : 'text-zinc-200'
                      }`}
                    >
                      <div className="flex items-center gap-3">
                        <span className="w-7 font-mono-num text-[11px] font-bold text-zinc-400">
                          {row.disqualified ? 'DSQ' : `P${row.position}`}
                        </span>
                        <span
                          className="h-3 w-1 rounded-sm"
                          style={{ backgroundColor: row.teamColor }}
                        />
                        <span className="w-10 font-mono-num font-bold">{row.code}</span>
                        <span className="hidden text-[11px] text-zinc-400 sm:inline">
                          {row.teamShort}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 font-mono-num text-[11px]">
                        <span
                          className="inline-flex h-4 w-4 items-center justify-center rounded-sm text-[9px] font-black text-black"
                          style={{ backgroundColor: TIRE_SPECS[row.tire].color }}
                        >
                          {TIRE_SPECS[row.tire].short}
                        </span>
                        {row.disqualified ? (
                          <span className="font-bold text-[#ff2a22]">DSQ</span>
                        ) : row.position === 1 ? (
                          <span className="text-zinc-400">LEADER</span>
                        ) : (
                          <span className="text-zinc-300">+{row.gapSec.toFixed(2)}s</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right-Hand GTA Action Column */}
          <div className="flex flex-col gap-2">
            <div className="mb-1 text-[10px] font-extrabold uppercase tracking-[0.2em] text-zinc-400">
              Actions
            </div>
            <button
              type="button"
              onClick={onResume}
              className="group flex items-center justify-between rounded-sm bg-[#e10600] px-4 py-3 text-left text-xs font-black uppercase tracking-[0.18em] text-white transition hover:bg-[#ff1e14]"
            >
              <span className="flex items-center gap-2.5">
                <Play className="h-4 w-4 fill-current" />
                <span>Resume</span>
              </span>
              <span className="rounded-sm bg-black/30 px-1.5 py-0.5 font-mono-num text-[9px]">
                ESC
              </span>
            </button>

            {sessionMode === 'time_trial' && onResetTimeTrialLap && (
              <button
                type="button"
                onClick={onResetTimeTrialLap}
                className="flex items-center justify-between rounded-sm border border-sky-400/50 bg-sky-500/15 px-4 py-2.5 text-left text-xs font-bold uppercase tracking-[0.16em] text-sky-100 transition hover:bg-sky-500/25"
              >
                <span className="flex items-center gap-2.5">
                  <RotateCcw className="h-3.5 w-3.5" />
                  <span>Reset Lap</span>
                </span>
                <span className="rounded-sm bg-black/35 px-1.5 py-0.5 font-mono-num text-[9px]">
                  BKSP
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={onRestart}
              className="flex items-center gap-2.5 rounded-sm border border-white/15 bg-white/[0.05] px-4 py-2.5 text-left text-xs font-bold uppercase tracking-[0.16em] text-zinc-100 transition hover:border-white/40 hover:bg-white/[0.12]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Restart Session</span>
            </button>

            <button
              type="button"
              onClick={onOpenSetup}
              className="flex items-center gap-2.5 rounded-sm border border-white/15 bg-white/[0.05] px-4 py-2.5 text-left text-xs font-bold uppercase tracking-[0.16em] text-zinc-100 transition hover:border-white/40 hover:bg-white/[0.12]"
            >
              <Settings2 className="h-3.5 w-3.5" />
              <span>All Settings</span>
            </button>

            {canFinishEarly && onFinishSession && (
              <button
                type="button"
                onClick={onFinishSession}
                className="flex items-center gap-2.5 rounded-sm border border-amber-400/50 bg-amber-500/15 px-4 py-2.5 text-left text-xs font-bold uppercase tracking-[0.16em] text-amber-100 transition hover:bg-amber-500/25"
              >
                <Flag className="h-3.5 w-3.5" />
                <span>End Session</span>
              </button>
            )}

            <button
              type="button"
              onClick={onReturnMenu}
              className="mt-2 flex items-center gap-2.5 rounded-sm border border-white/10 bg-black/35 px-4 py-2.5 text-left text-xs font-semibold uppercase tracking-[0.16em] text-zinc-400 transition hover:border-white/35 hover:text-white"
            >
              <Home className="h-3.5 w-3.5" />
              <span>Return to Menu</span>
            </button>
          </div>
        </div>
      </div>

      {/* Bottom Key Hints Strip */}
      <div className="border-t border-white/10 bg-black/55 px-5 py-2.5 sm:px-10">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-400">
          <div className="flex flex-wrap items-center gap-4">
            <span>
              <strong className="font-mono-num text-white">ESC</strong> Resume
            </span>
            <span>
              <strong className="font-mono-num text-white">← →</strong> Switch Tab
            </span>
          </div>
          <span className="font-mono-num text-zinc-500">
            {telemetry ? `${telemetry.fps} FPS` : ''}
          </span>
        </div>
      </div>
    </div>
  );
}
