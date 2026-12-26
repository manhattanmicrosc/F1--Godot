import { useEffect, useMemo, useState } from 'react';
import {
  Camera,
  CloudSun,
  CornerDownRight,
  Pause,
  RotateCw,
  Settings2,
  Wind,
  Zap,
} from 'lucide-react';
import { formatLapMs, getRearMirrorRects } from '../game/engine';
import {
  CameraMode,
  ControlSettings,
  DEFAULT_KEYBINDINGS_P2,
  formatKeyCode,
  TelemetrySnapshot,
  TIRE_SPECS,
  TireCompound,
  WeatherPreset,
} from '../game/types';
import { WEATHER_OPTIONS } from '../game/weather';

interface RaceHUDProps {
  telemetry: TelemetrySnapshot;
  trackOutline: Array<{ x: number; z: number }>;
  settings: ControlSettings;
  onCycleCamera: () => void;
  onTogglePause: () => void;
  onOpenSetup: () => void;
  onSelectNextTire: (c: TireCompound) => void;
  onTogglePit: () => void;
  onTeleportCeilingTest?: () => void;
  onToggleShowroomCam?: () => void;
  onCycleWeather?: () => void;
  onCycleCameraP2?: () => void;
  onSelectNextTireP2?: (c: TireCompound) => void;
  onTogglePitP2?: () => void;
  onRequestPit?: (playerNum?: 1 | 2) => void;
  onSetWindTunnelSpeed?: (kmh: number) => void;
  onToggleWindTunnelSmoke?: () => void;
  onEnterWindTunnel?: () => void;
  onFinishSession?: () => void;
}

const CAMERA_LABELS: Record<CameraMode, string> = {
  fpp: 'FPP Cockpit',
  tcam: 'Onboard T-Cam',
  tpp_near: 'TPP Near',
  tpp_far: 'TPP Far',
  showroom: 'Showroom Orbit',
};

const FLAG_COLORS: Record<TelemetrySnapshot['flag'], string | null> = {
  none: null,
  green: '#22c55e',
  yellow: '#facc15',
  blue: '#3b82f6',
  bw: '#f4f4f5',
  chequered: '#ffffff',
};

function pitButtonLabel(t: TelemetrySnapshot): string {
  if (t.pitLimiter) return 'PIT 80';
  if (t.pitRequested) {
    return t.pitEntryDistM !== undefined ? `BOX · ${t.pitEntryDistM}m` : 'BOX';
  }
  if (t.pitApproach && t.pitEntryDistM !== undefined) {
    return `ENTER PIT · ${t.pitEntryDistM}m`;
  }
  return 'ENTER PIT';
}

function SplitPlayerPane({
  label,
  accent,
  snap,
  kb,
  onCycleCamera,
  onSelectNextTire,
  onRequestPit,
}: {
  label: string;
  accent: string;
  snap: TelemetrySnapshot;
  kb: ControlSettings['keyBindings'];
  onCycleCamera: () => void;
  onSelectNextTire: (c: TireCompound) => void;
  onRequestPit: () => void;
}) {
  const rpmRatio = Math.min(1, snap.rpm / Math.max(1, snap.maxRpm));
  const tireSpec = TIRE_SPECS[snap.tireCompound];
  const pitLabel = pitButtonLabel(snap);

  return (
    <div className="flex h-full flex-1 flex-col justify-between p-3">
      {/* Top Row inside split half */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex items-stretch overflow-hidden rounded-sm border border-white/15 bg-[#0b0e14]/88">
          <div
            className="flex flex-col items-center justify-center px-2.5 py-1 text-white"
            style={{ backgroundColor: accent }}
          >
            <span className="text-[8px] font-bold uppercase tracking-[0.14em] opacity-90">
              {label}
            </span>
            <span className="font-mono-num font-display text-lg font-bold leading-none">
              P{snap.position}
            </span>
          </div>
          <div className="flex items-center gap-3 px-2.5 py-1">
            <div>
              <div className="text-[8px] uppercase tracking-[0.12em] text-zinc-400">Lap</div>
              <div className="font-mono-num text-xs font-bold text-white">
                {snap.lap}
                <span className="text-zinc-500">
                  /{snap.totalLaps === 0 ? '∞' : snap.totalLaps}
                </span>
              </div>
            </div>
            <div>
              <div className="text-[8px] uppercase tracking-[0.12em] text-zinc-400">Time</div>
              <div className="font-mono-num text-xs font-semibold text-white">
                {formatLapMs(snap.currentLapMs)}
              </div>
            </div>
            {snap.penaltySec > 0 && (
              <span className="rounded-sm bg-red-600/25 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-red-300">
                +{snap.penaltySec}s
              </span>
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onCycleCamera}
          className="pointer-events-auto flex items-center gap-1 whitespace-nowrap rounded-sm border border-white/15 bg-[#0b0e14]/88 px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] text-zinc-200 hover:border-white/40"
          title={`Camera (${formatKeyCode(kb.camera)})`}
        >
          <Camera className="h-3 w-3" />
          <span className="hidden lg:inline">{CAMERA_LABELS[snap.cameraMode]}</span>
        </button>
      </div>

      {/* Center Status Pills */}
      <div className="flex flex-col items-center gap-1">
        {snap.wrongWay && (
          <div className="rounded-sm border border-yellow-400/60 bg-yellow-500/25 px-3 py-0.5 text-[10px] font-bold uppercase tracking-[0.16em] text-yellow-200">
            Wrong Way
          </div>
        )}
        {snap.airborne && (
          <div className="rounded-sm border border-sky-400/60 bg-sky-500/20 px-3 py-0.5 text-[10px] font-bold uppercase tracking-[0.16em] text-sky-200">
            Airborne
          </div>
        )}
      </div>

      {/* Bottom Row inside split half */}
      <div className="flex items-end justify-between gap-2">
        {/* Compact Pit & Tire Box */}
        <div className="pointer-events-auto flex flex-col gap-1 rounded-sm border border-white/12 bg-[#0b0e14]/88 p-2">
          <div className="flex items-center gap-2">
            <span
              className="inline-flex h-4 w-4 items-center justify-center rounded-sm text-[9px] font-bold text-black"
              style={{ backgroundColor: tireSpec.color }}
            >
              {tireSpec.short}
            </span>
            <span className="font-mono-num text-[11px] font-semibold text-white">
              {Math.round(snap.tireWear * 100)}%
            </span>
            <div className="flex gap-0.5">
              {(['soft', 'medium', 'hard'] as TireCompound[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onSelectNextTire(c)}
                  className={`rounded-sm border px-1.5 py-0.5 text-[9px] font-bold transition ${
                    snap.pitNextTire === c
                      ? 'border-white/55 bg-white/15 text-white'
                      : 'border-white/10 text-zinc-400 hover:border-white/30'
                  }`}
                >
                  {TIRE_SPECS[c].short}
                </button>
              ))}
            </div>
          </div>

          <button
            type="button"
            onClick={onRequestPit}
            className={`flex items-center justify-center gap-1 whitespace-nowrap rounded-sm border px-2 py-1 text-[10px] font-bold uppercase tracking-[0.1em] transition ${
              snap.pitLimiter || snap.pitRequested
                ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                : snap.pitApproach
                  ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                  : 'border-white/15 text-zinc-200 hover:border-white/40'
            }`}
          >
            <CornerDownRight className="h-3 w-3" />
            <span>{pitLabel}</span>
          </button>
        </div>

        {/* Compact Speed / Gear / RPM */}
        <div className="w-44 overflow-hidden rounded-sm border border-white/15 bg-[#0b0e14]/90 px-2.5 py-2">
          <div className="mb-1.5 flex gap-0.5">
            {Array.from({ length: 10 }).map((_, i) => {
              const lit = rpmRatio >= (i + 1) / 10;
              const color = i < 4 ? '#22c55e' : i < 7 ? '#ef4444' : '#60a5fa';
              return (
                <span
                  key={i}
                  className="h-1 flex-1 rounded-sm"
                  style={{ backgroundColor: lit ? color : 'rgba(255,255,255,0.1)' }}
                />
              );
            })}
          </div>
          <div className="flex items-end justify-between">
            <div className="flex items-baseline gap-1">
              <span className="font-mono-num font-display text-3xl font-bold leading-none text-white">
                {Math.round(snap.speedKmh)}
              </span>
              <span className="text-[9px] font-semibold uppercase text-zinc-400">km/h</span>
            </div>
            <span
              className="font-mono-num font-display text-2xl font-bold leading-none"
              style={{ color: accent }}
            >
              {snap.gear === -1 ? 'R' : snap.gear === 0 ? 'N' : snap.gear}
            </span>
          </div>
          <div className="mt-1.5 flex items-center justify-between text-[9px] font-bold uppercase tracking-[0.1em]">
            <span className={snap.drsActive ? 'text-emerald-300' : snap.drsAvailable ? 'text-amber-300' : 'text-zinc-600'}>
              DRS {snap.drsActive ? 'OPEN' : snap.drsAvailable ? 'RDY' : 'OFF'}
            </span>
            <span className="font-mono-num text-[9px] text-zinc-400">
              {snap.steerAngleDeg !== undefined
                ? `${snap.steerAngleDeg > 0.2 ? 'L' : snap.steerAngleDeg < -0.2 ? 'R' : 'C'} ${Math.abs(snap.steerAngleDeg).toFixed(1)}°`
                : '0.0°'}
            </span>
            <span className="font-mono-num text-amber-300">
              ERS {Math.round(snap.ersCharge * 100)}%
            </span>
          </div>
          {/* Compact steering progress bar */}
          <div className="relative mt-1 h-1 w-full overflow-hidden rounded-sm bg-white/10">
            <div className="absolute left-1/2 top-0 h-full w-px bg-white/30" />
            <div
              className="absolute top-0 h-full rounded-sm transition-all duration-75"
              style={{
                backgroundColor: accent,
                left: snap.steer >= 0 ? `${50 - Math.min(50, Math.abs(snap.steer) * 50)}%` : '50%',
                width: `${Math.min(50, Math.abs(snap.steer) * 50)}%`,
              }}
            />
          </div>
        </div>
      </div>
    </div>
  );
}

export function RaceHUD({
  telemetry,
  trackOutline,
  settings,
  onCycleCamera,
  onTogglePause,
  onOpenSetup,
  onSelectNextTire,
  onTogglePit,
  onTeleportCeilingTest,
  onToggleShowroomCam,
  onCycleWeather,
  onCycleCameraP2,
  onSelectNextTireP2,
  onTogglePitP2,
  onRequestPit,
  onSetWindTunnelSpeed,
  onToggleWindTunnelSmoke,
  onEnterWindTunnel,
  onFinishSession,
}: RaceHUDProps) {
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  useEffect(() => {
    const onResize = () => setViewport({ w: window.innerWidth, h: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const isTesting = telemetry.phase === 'testing';
  const isSplit = Boolean(telemetry.twoPlayer && telemetry.player2 && !isTesting);
  const mirrorRects = useMemo(
    () => getRearMirrorRects(viewport.w, viewport.h, isSplit),
    [viewport.w, viewport.h, isSplit]
  );
  const activeWeather: WeatherPreset = telemetry.weather ?? 'golden';
  const weatherMeta =
    WEATHER_OPTIONS.find((w) => w.id === activeWeather) ?? WEATHER_OPTIONS[0];
  const rpmRatio = Math.min(1, telemetry.rpm / Math.max(1, telemetry.maxRpm));
  const flagColor = FLAG_COLORS[telemetry.flag];
  const tireSpec = TIRE_SPECS[telemetry.tireCompound];

  const minimapData = useMemo(() => {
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
    const span = Math.max(1, maxX - minX, maxZ - minZ);
    const pad = 12;
    const size = 128;
    const scale = (size - pad * 2) / span;
    const mapX = (x: number) => (x - minX) * scale + (size - (maxX - minX) * scale) / 2;
    const mapZ = (z: number) => (z - minZ) * scale + (size - (maxZ - minZ) * scale) / 2;
    const path =
      trackOutline
        .map((p, i) => `${i === 0 ? 'M' : 'L'}${mapX(p.x).toFixed(1)},${mapZ(p.z).toFixed(1)}`)
        .join(' ') + ' Z';
    return { path, mapX, mapZ, size };
  }, [trackOutline]);

  // Vertical Split-Screen Dual HUD for 2-Player Mode
  if (isSplit && telemetry.player2) {
    const kb2 = settings.keyBindingsP2 ?? DEFAULT_KEYBINDINGS_P2;
    return (
      <div className="pointer-events-none fixed inset-0 z-20 flex select-none">
        {/* Permanent Rear Camera Bezels (transparent centers let WebGL scissor show through) */}
        <div
          className="pointer-events-none fixed rounded-sm border border-white/35 shadow-[0_6px_20px_rgba(0,0,0,0.55)]"
          style={{
            left: mirrorRects.p1.left,
            top: mirrorRects.p1.top,
            width: mirrorRects.p1.width,
            height: mirrorRects.p1.height,
          }}
        >
          <span className="absolute -bottom-3.5 left-1/2 -translate-x-1/2 rounded-sm bg-[#0b0e14]/90 px-1.5 py-[1px] text-[8px] font-bold uppercase tracking-[0.16em] text-zinc-300">
            P1 Rear Cam
          </span>
        </div>
        {mirrorRects.p2 && (
          <div
            className="pointer-events-none fixed rounded-sm border border-cyan-300/45 shadow-[0_6px_20px_rgba(0,0,0,0.55)]"
            style={{
              left: mirrorRects.p2.left,
              top: mirrorRects.p2.top,
              width: mirrorRects.p2.width,
              height: mirrorRects.p2.height,
            }}
          >
            <span className="absolute -bottom-3.5 left-1/2 -translate-x-1/2 rounded-sm bg-[#0b0e14]/90 px-1.5 py-[1px] text-[8px] font-bold uppercase tracking-[0.16em] text-cyan-200">
              P2 Rear Cam
            </span>
          </div>
        )}

        {/* Left Half — Player 1 */}
        <SplitPlayerPane
          label="P1"
          accent="#e10600"
          snap={telemetry}
          kb={settings.keyBindings}
          onCycleCamera={onCycleCamera}
          onSelectNextTire={onSelectNextTire}
          onRequestPit={() => (onRequestPit ? onRequestPit(1) : onTogglePit())}
        />

        {/* Crisp Vertical Split Divider */}
        <div className="relative h-full w-[2px] shrink-0 bg-white/35">
          {/* Shared Top-Center Controls & Countdown Lights */}
          <div className="absolute left-1/2 top-3 flex -translate-x-1/2 flex-col items-center gap-2">
            <div className="pointer-events-auto flex items-center gap-1 rounded-sm border border-white/15 bg-[#0b0e14]/92 p-1 shadow-xl">
              {onCycleWeather && (
                <button
                  type="button"
                  onClick={onCycleWeather}
                  className="rounded-sm border border-white/10 p-1.5 text-zinc-200 hover:border-amber-400/50"
                  title={`Weather: ${weatherMeta.label}`}
                >
                  <CloudSun className="h-3.5 w-3.5" style={{ color: weatherMeta.accentHex }} />
                </button>
              )}
              <button
                type="button"
                onClick={onOpenSetup}
                className="rounded-sm border border-white/10 p-1.5 text-zinc-200 hover:border-white/40"
                title="Setup & P1/P2 Controls"
              >
                <Settings2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={onTogglePause}
                className="rounded-sm border border-white/10 p-1.5 text-zinc-200 hover:border-white/40"
                title="Pause"
              >
                <Pause className="h-3.5 w-3.5" />
              </button>
            </div>

            {telemetry.phase === 'countdown' && telemetry.countdownLights >= 0 && (
              <div className="flex items-center gap-2 rounded-sm border border-white/15 bg-[#0b0e14]/95 px-4 py-2 shadow-xl">
                {[0, 1, 2, 3, 4].map((idx) => (
                  <span
                    key={idx}
                    className="h-5 w-5 rounded-full border border-white/20"
                    style={{
                      backgroundColor:
                        idx < telemetry.countdownLights ? '#ef4444' : '#271212',
                      boxShadow:
                        idx < telemetry.countdownLights
                          ? '0 0 12px rgba(239,68,68,0.85)'
                          : 'none',
                    }}
                  />
                ))}
              </div>
            )}

            {telemetry.notice && (
              <div
                className={`whitespace-nowrap rounded-sm border px-3 py-1 text-center shadow-lg ${
                  telemetry.notice.tone === 'penalty'
                    ? 'border-red-500/50 bg-[#1f0d0f]/95 text-red-200'
                    : telemetry.notice.tone === 'warning'
                      ? 'border-amber-400/50 bg-[#1e180c]/95 text-amber-200'
                      : telemetry.notice.tone === 'success'
                        ? 'border-emerald-400/50 bg-[#0c1d15]/95 text-emerald-200'
                        : 'border-white/15 bg-[#0b0e14]/95 text-zinc-100'
                }`}
              >
                <div className="text-[10px] font-bold uppercase tracking-[0.14em]">
                  {telemetry.notice.title}
                </div>
                <div className="text-[9px] opacity-85">{telemetry.notice.detail}</div>
              </div>
            )}
          </div>
        </div>

        {/* Right Half — Player 2 */}
        <SplitPlayerPane
          label="P2"
          accent="#0891b2"
          snap={telemetry.player2}
          kb={kb2}
          onCycleCamera={onCycleCameraP2 ?? onCycleCamera}
          onSelectNextTire={onSelectNextTireP2 ?? onSelectNextTire}
          onRequestPit={() =>
            onRequestPit ? onRequestPit(2) : (onTogglePitP2 ?? onTogglePit)()
          }
        />
      </div>
    );
  }

  return (
    <div className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-4 select-none">
      {/* Permanent Top-Center Rear-View Camera Bezel (WebGL scissor renders inside) */}
      <div
        className="pointer-events-none fixed rounded-sm border border-white/35 shadow-[0_8px_28px_rgba(0,0,0,0.65)]"
        style={{
          left: mirrorRects.p1.left,
          top: mirrorRects.p1.top,
          width: mirrorRects.p1.width,
          height: mirrorRects.p1.height,
        }}
      >
        <div className="absolute -bottom-3.5 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-sm border border-white/15 bg-[#0b0e14]/92 px-2 py-[1px] text-[8px] font-bold uppercase tracking-[0.18em] text-zinc-200">
          Rear Cam
        </div>
      </div>

      {/* Top Row: Timing Tower / Race Control + Action Icons */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left Timing Strip */}
        <div className="flex flex-col gap-2">
          <div className="flex items-stretch overflow-hidden rounded-sm border border-white/12 bg-[#0b0e14]/90">
            <div className="flex flex-col items-center justify-center border-r border-white/10 bg-[#e10600] px-3 py-1.5 text-white">
              <span className="text-[9px] font-semibold uppercase tracking-[0.16em] opacity-85">
                {isTesting
                  ? 'TEST'
                  : telemetry.sessionMode === 'qualifying'
                    ? 'QUALI'
                    : telemetry.sessionMode === 'practice'
                      ? 'PRAC'
                      : 'POS'}
              </span>
              <span className="font-mono-num font-display text-2xl font-bold leading-none">
                {isTesting ? 'PG' : `P${telemetry.position}`}
              </span>
            </div>
            <div className="flex items-center gap-4 px-3.5 py-1.5">
              {!isTesting && telemetry.sessionMode === 'qualifying' && telemetry.sessionTimeLeftSec !== undefined ? (
                <div>
                  <div className="text-[9px] uppercase tracking-[0.15em] text-amber-300">
                    Left
                  </div>
                  <div className="font-mono-num text-sm font-bold text-amber-200">
                    {Math.floor(telemetry.sessionTimeLeftSec / 60)}:
                    {String(Math.floor(telemetry.sessionTimeLeftSec % 60)).padStart(2, '0')}
                  </div>
                </div>
              ) : !isTesting ? (
                <div>
                  <div className="text-[9px] uppercase tracking-[0.15em] text-zinc-400">
                    Lap
                  </div>
                  <div className="font-mono-num text-sm font-bold text-white">
                    {telemetry.lap}
                    <span className="text-zinc-500">
                      /{telemetry.totalLaps === 0 ? '∞' : telemetry.totalLaps}
                    </span>
                  </div>
                </div>
              ) : null}
              {telemetry.campaignRound && telemetry.campaignTotalRounds && (
                <div className="hidden md:block">
                  <div className="text-[9px] uppercase tracking-[0.15em] text-zinc-400">
                    Round
                  </div>
                  <div className="font-mono-num text-sm font-bold text-white">
                    {telemetry.campaignRound}/{telemetry.campaignTotalRounds}
                  </div>
                </div>
              )}
              <div>
                <div className="text-[9px] uppercase tracking-[0.15em] text-zinc-400">
                  Current
                </div>
                <div className="font-mono-num text-sm font-semibold text-white">
                  {formatLapMs(telemetry.currentLapMs)}
                </div>
              </div>
              <div className="hidden sm:block">
                <div className="text-[9px] uppercase tracking-[0.15em] text-zinc-400">
                  Best
                </div>
                <div className="font-mono-num text-sm font-semibold text-emerald-300">
                  {formatLapMs(telemetry.bestLapMs)}
                </div>
              </div>
              {telemetry.penaltySec > 0 && (
                <div className="rounded-sm bg-red-600/25 px-2 py-0.5 font-mono-num text-xs font-bold text-red-300">
                  +{telemetry.penaltySec}s
                </div>
              )}
              {onFinishSession &&
                (telemetry.sessionMode === 'qualifying' || telemetry.sessionMode === 'practice') && (
                  <button
                    type="button"
                    onClick={onFinishSession}
                    className="pointer-events-auto whitespace-nowrap rounded-sm border border-amber-400/50 bg-amber-500/20 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-amber-100 transition hover:bg-amber-500/35"
                  >
                    Finish
                  </button>
                )}
            </div>
            {flagColor && (
              <div
                className="w-2 shrink-0"
                style={{ backgroundColor: flagColor }}
                title={`Flag: ${telemetry.flag}`}
              />
            )}
          </div>

          {/* Proving Ground Downforce, Tunnel & Wind Tunnel Controls */}
          {isTesting && (
            <div className="flex flex-col gap-1.5">
              <div className="flex flex-wrap items-center gap-2.5 rounded-sm border border-amber-400/30 bg-[#0b0e14]/90 px-3 py-1.5 text-[11px]">
                <div>
                  <span className="text-[9px] uppercase tracking-[0.12em] text-zinc-400">
                    DF{' '}
                  </span>
                  <span className="font-mono-num font-bold text-amber-300">
                    {telemetry.downforceKg} kg
                  </span>
                </div>
                <div>
                  <span className="text-[9px] uppercase tracking-[0.12em] text-zinc-400">
                    Bank{' '}
                  </span>
                  <span className="font-mono-num font-bold text-white">
                    {telemetry.invertedAngleDeg}°
                  </span>
                </div>
                {onTeleportCeilingTest && (
                  <button
                    type="button"
                    onClick={onTeleportCeilingTest}
                    className="pointer-events-auto flex items-center gap-1 whitespace-nowrap shrink-0 rounded-sm bg-amber-500/25 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em] text-amber-200 hover:bg-amber-500/40"
                  >
                    <Zap className="h-3 w-3" />
                    <span>295 km/h Launch</span>
                  </button>
                )}
                {onEnterWindTunnel && (
                  <button
                    type="button"
                    onClick={onEnterWindTunnel}
                    className={`pointer-events-auto flex items-center gap-1 whitespace-nowrap shrink-0 rounded-sm border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em] transition ${
                      telemetry.inWindTunnel
                        ? 'border-cyan-400 bg-cyan-500/25 text-cyan-100'
                        : 'border-cyan-400/40 bg-cyan-500/15 text-cyan-200 hover:bg-cyan-500/30'
                    }`}
                  >
                    <Wind className="h-3 w-3" />
                    <span>
                      {telemetry.inWindTunnel
                        ? 'In Wind Tunnel'
                        : telemetry.windTunnelDistM !== undefined
                          ? `Wind Tunnel · ${telemetry.windTunnelDistM}m`
                          : 'Enter Wind Tunnel'}
                    </span>
                  </button>
                )}
              </div>

              {(telemetry.inWindTunnel || onSetWindTunnelSpeed) && (
                <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-sm border border-cyan-400/35 bg-[#071017]/92 px-3 py-1.5 text-[10px]">
                  <span className="flex items-center gap-1 font-bold uppercase tracking-[0.14em] text-cyan-300">
                    <Wind className="h-3 w-3" />
                    Aero Bay
                  </span>
                  {onSetWindTunnelSpeed && (
                    <div className="flex items-center gap-1">
                      {[0, 150, 250, 320].map((spd) => {
                        const active = (telemetry.windTunnelSpeedKmh ?? 250) === spd;
                        return (
                          <button
                            key={spd}
                            type="button"
                            onClick={() => onSetWindTunnelSpeed(spd)}
                            className={`rounded-sm border px-1.5 py-0.5 font-mono-num text-[9px] font-bold transition ${
                              active
                                ? 'border-cyan-300 bg-cyan-400/25 text-white'
                                : 'border-white/12 text-zinc-400 hover:border-cyan-400/50 hover:text-zinc-200'
                            }`}
                          >
                            {spd === 0 ? 'OFF' : `${spd}`}
                          </button>
                        );
                      })}
                    </div>
                  )}
                  {onToggleWindTunnelSmoke && (
                    <button
                      type="button"
                      onClick={onToggleWindTunnelSmoke}
                      className={`rounded-sm border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] transition ${
                        telemetry.windTunnelSmoke
                          ? 'border-sky-300 bg-sky-500/25 text-sky-100'
                          : 'border-white/12 text-zinc-400 hover:border-white/35'
                      }`}
                    >
                      Smoke {telemetry.windTunnelSmoke ? 'ON' : 'OFF'}
                    </button>
                  )}
                  {telemetry.inWindTunnel && (
                    <span className="font-mono-num text-cyan-200">
                      Drag {telemetry.windTunnelDragN ?? 0} N
                    </span>
                  )}
                </div>
              )}
            </div>
          )}
        </div>

        {/* Center Countdown Lights / Notices (offset cleanly below the permanent Rear Cam) */}
        <div
          className="flex flex-col items-center gap-2"
          style={{ marginTop: mirrorRects.p1.top + mirrorRects.p1.height + 10 }}
        >
          {telemetry.phase === 'countdown' && telemetry.countdownLights >= 0 && (
            <div className="flex items-center gap-2.5 rounded-sm border border-white/15 bg-[#0b0e14]/95 px-5 py-3 shadow-xl">
              {[0, 1, 2, 3, 4].map((idx) => (
                <span
                  key={idx}
                  className="h-6 w-6 rounded-full border border-white/20"
                  style={{
                    backgroundColor:
                      idx < telemetry.countdownLights ? '#ef4444' : '#271212',
                    boxShadow:
                      idx < telemetry.countdownLights
                        ? '0 0 14px rgba(239,68,68,0.85)'
                        : 'none',
                  }}
                />
              ))}
            </div>
          )}

          {telemetry.wrongWay && (
            <div className="rounded-sm border border-yellow-400/60 bg-yellow-500/20 px-4 py-1 text-xs font-bold uppercase tracking-[0.18em] text-yellow-200">
              Wrong Way
            </div>
          )}

          {telemetry.airborne && (
            <div className="rounded-sm border border-sky-400/60 bg-sky-500/20 px-4 py-1 text-xs font-bold uppercase tracking-[0.18em] text-sky-200">
              Airborne
            </div>
          )}

          {telemetry.notice && (
            <div
              className={`rounded-sm border px-4 py-1.5 text-center shadow-lg ${
                telemetry.notice.tone === 'penalty'
                  ? 'border-red-500/50 bg-[#1f0d0f]/95 text-red-200'
                  : telemetry.notice.tone === 'warning'
                    ? 'border-amber-400/50 bg-[#1e180c]/95 text-amber-200'
                    : telemetry.notice.tone === 'success'
                      ? 'border-emerald-400/50 bg-[#0c1d15]/95 text-emerald-200'
                      : 'border-white/15 bg-[#0b0e14]/95 text-zinc-100'
              }`}
            >
              <div className="text-[11px] font-bold uppercase tracking-[0.14em]">
                {telemetry.notice.title}
              </div>
              <div className="text-[10px] opacity-85">{telemetry.notice.detail}</div>
            </div>
          )}
        </div>

        {/* Top-Right Quick Actions */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          {onCycleWeather && (
            <button
              type="button"
              onClick={onCycleWeather}
              className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-sm border border-white/15 bg-[#0b0e14]/90 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-100 transition hover:border-amber-400/50"
              title="Cycle weather preset"
            >
              <CloudSun className="h-3.5 w-3.5" style={{ color: weatherMeta.accentHex }} />
              <span>{weatherMeta.shortLabel}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onCycleCamera}
            className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-sm border border-white/15 bg-[#0b0e14]/90 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-200 transition hover:border-white/35"
            title={`Camera (${formatKeyCode(settings.keyBindings.camera)})`}
          >
            <Camera className="h-3.5 w-3.5" />
            <span className="hidden md:inline">{CAMERA_LABELS[telemetry.cameraMode]}</span>
          </button>

          {isTesting && onToggleShowroomCam && (
            <button
              type="button"
              onClick={onToggleShowroomCam}
              className="flex items-center gap-1 whitespace-nowrap shrink-0 rounded-sm border border-white/15 bg-[#0b0e14]/90 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-200 transition hover:border-white/35"
              title="Toggle Showroom Orbit"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            type="button"
            onClick={onOpenSetup}
            className="rounded-sm border border-white/15 bg-[#0b0e14]/90 p-1.5 text-zinc-200 transition hover:border-white/35"
            title="Setup"
          >
            <Settings2 className="h-3.5 w-3.5" />
          </button>

          <button
            type="button"
            onClick={onTogglePause}
            className="rounded-sm border border-white/15 bg-[#0b0e14]/90 p-1.5 text-zinc-200 transition hover:border-white/35"
            title="Pause"
          >
            <Pause className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      {/* Bottom Row: Minimap + Pit Controls + Telemetry Cluster */}
      <div className="flex items-end justify-between gap-4">
        {/* Bottom-Left Minimap + Pit/Tire Strategy */}
        <div className="flex items-end gap-2.5">
          {minimapData && (
            <div className="hidden rounded-sm border border-white/12 bg-[#0b0e14]/88 p-1.5 sm:block">
              <svg width={minimapData.size} height={minimapData.size}>
                <path
                  d={minimapData.path}
                  fill="none"
                  stroke="rgba(255,255,255,0.28)"
                  strokeWidth="3.2"
                  strokeLinejoin="round"
                />
                {telemetry.minimapCars.map((c, idx) => (
                  <circle
                    key={idx}
                    cx={minimapData.mapX(c.x)}
                    cy={minimapData.mapZ(c.z)}
                    r={c.isPlayer ? 4.2 : 2.6}
                    fill={c.color}
                    stroke={c.isPlayer ? '#fff' : 'none'}
                    strokeWidth={c.isPlayer ? 1.2 : 0}
                  />
                ))}
              </svg>
            </div>
          )}

          <div className="pointer-events-auto flex flex-col gap-1.5 rounded-sm border border-white/12 bg-[#0b0e14]/90 p-2.5">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                <span
                  className="inline-flex h-5 w-5 items-center justify-center rounded-sm text-[10px] font-bold text-black"
                  style={{ backgroundColor: tireSpec.color }}
                >
                  {tireSpec.short}
                </span>
                <span className="font-mono-num text-xs font-semibold text-white">
                  {Math.round(telemetry.tireWear * 100)}%
                </span>
              </div>
              <span className="font-mono-num text-[10px] text-zinc-400">
                {telemetry.tireTemp}°C · {telemetry.fuelKg}kg
              </span>
            </div>

            <div className="flex items-center gap-1">
              {(['soft', 'medium', 'hard'] as TireCompound[]).map((c) => {
                const active = telemetry.pitNextTire === c;
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => onSelectNextTire(c)}
                    className={`whitespace-nowrap shrink-0 rounded-sm border px-2 py-0.5 text-[10px] font-bold transition ${
                      active
                        ? 'border-white/55 bg-white/15 text-white'
                        : 'border-white/10 text-zinc-400 hover:border-white/30'
                    }`}
                  >
                    {TIRE_SPECS[c].short}
                  </button>
                );
              })}
              <button
                type="button"
                onClick={onTogglePit}
                className={`ml-1 whitespace-nowrap shrink-0 rounded-sm border px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em] transition ${
                  telemetry.pitLimiter
                    ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                    : 'border-white/12 text-zinc-300 hover:border-white/30'
                }`}
              >
                {telemetry.pitLimiter ? 'LIM 80' : 'LIM'}
              </button>
            </div>

            <button
              type="button"
              onClick={() => (onRequestPit ? onRequestPit(1) : onTogglePit())}
              className={`flex items-center justify-center gap-1.5 whitespace-nowrap rounded-sm border px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] transition ${
                telemetry.pitLimiter || telemetry.pitRequested
                  ? 'border-amber-400 bg-amber-500/25 text-amber-200'
                  : telemetry.pitApproach
                    ? 'border-emerald-400/70 bg-emerald-500/20 text-emerald-200'
                    : 'border-white/15 bg-white/[0.04] text-zinc-100 hover:border-white/40'
              }`}
            >
              <CornerDownRight className="h-3.5 w-3.5" />
              <span>{pitButtonLabel(telemetry)}</span>
            </button>
          </div>
        </div>

        {/* Bottom-Right F1 Speed / Gear / DRS / ERS Cluster */}
        <div className="flex flex-col items-end gap-1.5">
          {/* Compact Bound Key Hint Row */}
          <div className="hidden items-center gap-2 text-[9px] uppercase tracking-[0.14em] text-zinc-300/75 md:flex">
            <span>
              <strong className="font-mono-num text-white">
                {formatKeyCode(settings.keyBindings.drs)}
              </strong>{' '}
              DRS
            </span>
            <span>
              <strong className="font-mono-num text-white">
                {formatKeyCode(settings.keyBindings.ers)}
              </strong>{' '}
              ERS
            </span>
            <span>
              <strong className="font-mono-num text-white">
                {formatKeyCode(settings.keyBindings.pit)}
              </strong>{' '}
              PIT
            </span>
            <span>
              <strong className="font-mono-num text-white">
                {formatKeyCode(settings.keyBindings.camera)}
              </strong>{' '}
              CAM
            </span>
          </div>

          <div className="w-64 overflow-hidden rounded-sm border border-white/15 bg-[#0b0e14]/92 px-3.5 py-2.5 shadow-xl">
            {/* Shift LED RPM Bar */}
            <div className="mb-2 flex gap-1">
              {Array.from({ length: 12 }).map((_, i) => {
                const lit = rpmRatio >= (i + 1) / 12;
                const color = i < 4 ? '#22c55e' : i < 8 ? '#ef4444' : '#60a5fa';
                return (
                  <span
                    key={i}
                    className="h-1.5 flex-1 rounded-sm"
                    style={{
                      backgroundColor: lit ? color : 'rgba(255,255,255,0.1)',
                    }}
                  />
                );
              })}
            </div>

            <div className="flex items-end justify-between">
              <div className="flex items-baseline gap-2">
                <span className="font-mono-num font-display text-4xl font-bold leading-none text-white">
                  {Math.round(telemetry.speedKmh)}
                </span>
                <div className="flex flex-col leading-tight">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                    km/h
                  </span>
                  <span className="font-mono-num text-[9px] tracking-[0.06em] text-zinc-500">
                    {(telemetry.distanceMeters / 1000).toFixed(2)} km
                  </span>
                </div>
              </div>

              <div className="flex flex-col items-end">
                <span className="text-[9px] uppercase tracking-[0.15em] text-zinc-400">
                  Gear
                </span>
                <span className="font-mono-num font-display text-3xl font-bold leading-none text-[#e10600]">
                  {telemetry.gear === -1 ? 'R' : telemetry.gear === 0 ? 'N' : telemetry.gear}
                </span>
              </div>
            </div>

            {/* Pedal + ERS + DRS Status Row */}
            <div className="mt-2.5 grid grid-cols-3 gap-2">
              <div>
                <div className="mb-0.5 flex justify-between text-[9px] uppercase text-zinc-400">
                  <span>THR</span>
                  <span className="font-mono-num">{Math.round(telemetry.throttle * 100)}</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-sm bg-white/10">
                  <div
                    className="h-full bg-emerald-400"
                    style={{ width: `${Math.round(telemetry.throttle * 100)}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="mb-0.5 flex justify-between text-[9px] uppercase text-zinc-400">
                  <span>BRK</span>
                  <span className="font-mono-num">{Math.round(telemetry.brake * 100)}</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-sm bg-white/10">
                  <div
                    className="h-full bg-[#e10600]"
                    style={{ width: `${Math.round(telemetry.brake * 100)}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="mb-0.5 flex justify-between text-[9px] uppercase text-zinc-400">
                  <span>ERS</span>
                  <span className="font-mono-num">{Math.round(telemetry.ersCharge * 100)}</span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-sm bg-white/10">
                  <div
                    className="h-full bg-amber-400"
                    style={{ width: `${Math.round(telemetry.ersCharge * 100)}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="mt-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.14em]">
              <span
                className={
                  telemetry.drsActive
                    ? 'text-emerald-300'
                    : telemetry.drsAvailable
                      ? 'text-amber-300'
                      : 'text-zinc-600'
                }
              >
                DRS {telemetry.drsActive ? 'OPEN' : telemetry.drsAvailable ? 'READY' : 'OFF'}
              </span>
              <span className="font-mono-num text-[10px] font-medium text-zinc-400">
                {telemetry.surface.toUpperCase()}
              </span>
              <span
                className={
                  telemetry.ersActive ? 'text-amber-300' : 'text-zinc-600'
                }
              >
                {telemetry.ersActive ? 'OVERTAKE' : 'ERS STD'}
              </span>
            </div>

            {/* Live Progressive Front-Wheel Steering Readout */}
            <div className="mt-2 border-t border-white/10 pt-1.5">
              <div className="mb-1 flex items-center justify-between text-[9px] uppercase tracking-[0.12em] text-zinc-400">
                <span>Wheel Turn</span>
                <span className="font-mono-num text-zinc-200">
                  {telemetry.steerAngleDeg !== undefined
                    ? `${telemetry.steerAngleDeg > 0.2 ? 'L ' : telemetry.steerAngleDeg < -0.2 ? 'R ' : ''}${Math.abs(telemetry.steerAngleDeg).toFixed(1)}°`
                    : '0.0°'}
                </span>
              </div>
              <div className="relative h-1.5 w-full overflow-hidden rounded-sm bg-white/10">
                <div className="absolute left-1/2 top-0 h-full w-px bg-white/35" />
                <div
                  className="absolute top-0 h-full rounded-sm bg-cyan-400 transition-all duration-75"
                  style={{
                    left:
                      telemetry.steer >= 0
                        ? `${50 - Math.min(50, Math.abs(telemetry.steer) * 50)}%`
                        : '50%',
                    width: `${Math.min(50, Math.abs(telemetry.steer) * 50)}%`,
                  }}
                />
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
