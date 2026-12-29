import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  CloudSun,
  CornerDownRight,
  Move3d,
  Pause,
  RotateCw,
  Settings2,
  Zap,
} from 'lucide-react';
import { formatLapMs, getRearMirrorRects } from '../game/engine';
import {
  CameraMode,
  ControlSettings,
  DEFAULT_KEYBINDINGS_P2,
  FastTelemetry,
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
  onTeleportHighSpeedTest?: () => void;
  onToggleShowroomCam?: () => void;
  onCycleWeather?: () => void;
  onCycleCameraP2?: () => void;
  onSelectNextTireP2?: (c: TireCompound) => void;
  onTogglePitP2?: () => void;
  onRequestPit?: (playerNum?: 1 | 2) => void;
  onFinishSession?: () => void;
  onRepairLabCar?: () => void;
  onToggleFreeCam?: () => void;
  onResetTimeTrialLap?: () => void;
  registerFastTelemetry?: (fn: ((t: FastTelemetry) => void) | null) => void;
}

const CAMERA_LABELS: Record<CameraMode, string> = {
  fpp: 'Cockpit View',
  halo: 'Halo View',
  tcam: 'TV Pod View',
  tpp_near: 'Close Chase',
  tpp_far: 'Wide Chase',
  showroom: 'Showcase View',
};

const FLAG_COLORS: Record<TelemetrySnapshot['flag'], string | null> = {
  none: null,
  green: '#22c55e',
  yellow: '#facc15',
  blue: '#3b82f6',
  bw: '#f4f4f5',
  red: '#ef4444',
  black: '#111827',
  chequered: '#ffffff',
};

function pitButtonLabel(t: TelemetrySnapshot): string {
  if (t.pitLimiter) return 'Limiter On';
  if (t.pitRequested) {
    return t.pitEntryDistM !== undefined ? `Pit In · ${t.pitEntryDistM}m` : 'Pit In';
  }
  if (t.pitApproach && t.pitEntryDistM !== undefined) {
    return `Pit Stop · ${t.pitEntryDistM}m`;
  }
  return 'Pit Stop';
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
              {(['soft', 'medium', 'hard', 'inter', 'wet'] as TireCompound[]).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => onSelectNextTire(c)}
                  style={
                    snap.pitNextTire === c
                      ? { borderColor: TIRE_SPECS[c].color, backgroundColor: `${TIRE_SPECS[c].color}26` }
                      : undefined
                  }
                  className={`rounded-sm border px-1.5 py-0.5 text-[9px] font-bold transition ${
                    snap.pitNextTire === c
                      ? 'text-white'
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
          {/* Mini Throttle / Brake Bars */}
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            <div className="h-1 w-full overflow-hidden rounded-sm bg-white/10">
              <div
                className="h-full bg-emerald-400"
                style={{ width: `${Math.round(snap.throttle * 100)}%` }}
              />
            </div>
            <div className="h-1 w-full overflow-hidden rounded-sm bg-white/10">
              <div
                className="h-full bg-[#e10600]"
                style={{ width: `${Math.round(snap.brake * 100)}%` }}
              />
            </div>
          </div>
          <div className="mt-1 flex items-center justify-between text-[9px] font-bold uppercase tracking-[0.1em]">
            <span className={snap.drsActive ? 'text-emerald-300' : 'text-zinc-500'}>
              DRS {snap.drsActive ? 'On' : 'Off'}
            </span>
            <span className="font-mono-num text-[8px] text-zinc-400">
              {snap.surface.toUpperCase()}
            </span>
            <span className="font-mono-num text-amber-300">
              Boost {Math.round(snap.ersCharge * 100)}%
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
          {/* Compact live keybinding hint */}
          <div className="mt-1 flex items-center justify-between border-t border-white/10 pt-1 text-[8px] uppercase tracking-[0.08em] text-zinc-400">
            <span>
              {formatKeyCode(kb.throttle)}/{formatKeyCode(kb.reverse)}/{formatKeyCode(kb.steerLeft)}/{formatKeyCode(kb.steerRight)}
            </span>
            <span>
              Brake {formatKeyCode(kb.brake)} · DRS {formatKeyCode(kb.drs)}
            </span>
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
  onTeleportHighSpeedTest,
  onToggleShowroomCam,
  onCycleWeather,
  onCycleCameraP2,
  onSelectNextTireP2,
  onTogglePitP2,
  onRequestPit,
  onFinishSession,
  onRepairLabCar,
  onToggleFreeCam,
  onResetTimeTrialLap,
  registerFastTelemetry,
}: RaceHUDProps) {
  const [viewport, setViewport] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));

  // Direct DOM refs for 60 Hz telemetry (speed, gear, RPM shift LEDs, pedals, DRS) without React re-renders
  const speedTextRef = useRef<HTMLSpanElement | null>(null);
  const gearTextRef = useRef<HTMLSpanElement | null>(null);
  const shiftLedRefs = useRef<Array<HTMLSpanElement | null>>([]);
  const gasTextRef = useRef<HTMLSpanElement | null>(null);
  const gasBarRef = useRef<HTMLDivElement | null>(null);
  const brakeTextRef = useRef<HTMLSpanElement | null>(null);
  const brakeBarRef = useRef<HTMLDivElement | null>(null);
  const ersTextRef = useRef<HTMLSpanElement | null>(null);
  const ersBarRef = useRef<HTMLDivElement | null>(null);
  const drsBadgeRef = useRef<HTMLSpanElement | null>(null);

  // Smooth fade-in state for controls indicator after loading finishes
  const [controlsVisible, setControlsVisible] = useState(false);

  useEffect(() => {
    const raf = requestAnimationFrame(() => setControlsVisible(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  useEffect(() => {
    if (!registerFastTelemetry) return;
    registerFastTelemetry((t) => {
      if (speedTextRef.current) {
        speedTextRef.current.textContent = String(t.speedKmh);
      }
      if (gearTextRef.current) {
        gearTextRef.current.textContent = t.gear === -1 ? 'R' : t.gear === 0 ? 'N' : String(t.gear);
      }
      const leds = shiftLedRefs.current;
      for (let i = 0; i < 12; i++) {
        const el = leds[i];
        if (!el) continue;
        const lit = t.rpmRatio >= (i + 1) / 12;
        el.style.backgroundColor = lit
          ? i < 4
            ? '#22c55e'
            : i < 8
              ? '#ef4444'
              : '#60a5fa'
          : 'rgba(255,255,255,0.1)';
      }
      const gPct = Math.round(t.throttle * 100);
      const bPct = Math.round(t.brake * 100);
      const ePct = Math.round(t.ersCharge * 100);
      if (gasTextRef.current) gasTextRef.current.textContent = String(gPct);
      if (gasBarRef.current) gasBarRef.current.style.width = `${gPct}%`;
      if (brakeTextRef.current) brakeTextRef.current.textContent = String(bPct);
      if (brakeBarRef.current) brakeBarRef.current.style.width = `${bPct}%`;
      if (ersTextRef.current) ersTextRef.current.textContent = String(ePct);
      if (ersBarRef.current) ersBarRef.current.style.width = `${ePct}%`;
      if (drsBadgeRef.current) {
        drsBadgeRef.current.textContent = t.drsActive ? 'DRS On' : 'DRS Off';
        drsBadgeRef.current.className = t.drsActive ? 'text-emerald-300' : 'text-zinc-500';
      }
    });
    return () => registerFastTelemetry(null);
  }, [registerFastTelemetry]);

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
        {/* Permanent Rear Camera Bezels (respects Mirrors visual option) */}
        {(settings.mirrors ?? settings.quality !== 'low') && (
          <>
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
          </>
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
    <div
      className="pointer-events-none fixed inset-0 z-20 flex flex-col justify-between p-3 sm:p-4 select-none"
      style={{
        paddingTop: 'max(0.75rem, env(safe-area-inset-top))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
      }}
    >
      {/* Zero-WebGL-cost screen rain droplets & speed streaks during Rain weather */}
      {activeWeather === 'rain' && (settings.rainEffects ?? settings.quality !== 'low') && (
        <div className="pointer-events-none fixed inset-0 overflow-hidden" aria-hidden="true">
          {((settings.detailLevel ?? settings.quality) === 'low' ? 10 : 18) > 0 &&
            Array.from({ length: (settings.detailLevel ?? settings.quality) === 'low' ? 10 : 18 }).map((_, idx) => {
              const seed = (idx * 37 + 13) % 100;
              const leftPct = (seed * 7.3) % 98;
              const topPct = (idx * 19.7 + 7) % 92;
              const speedFactor = Math.min(1, telemetry.speedKmh / 240);
              const size = 2.5 + (idx % 3) * 1.4;
              const streakH = size + speedFactor * (14 + (idx % 4) * 6);
              return (
                <span
                  key={idx}
                  className="absolute rounded-full"
                  style={{
                    left: `${leftPct}%`,
                    top: `${topPct}%`,
                    width: `${size}px`,
                    height: `${streakH}px`,
                    opacity: 0.16 + speedFactor * 0.22,
                    transform: `rotate(${(leftPct - 50) * 0.28}deg)`,
                    background:
                      'linear-gradient(180deg, rgba(210,232,255,0.08) 0%, rgba(220,238,255,0.72) 85%, rgba(255,255,255,0.88) 100%)',
                  }}
                />
              );
            })}
        </div>
      )}

      {/* Permanent Top-Center Rear-View Camera Bezel (respects Mirrors visual option) */}
      {(settings.mirrors ?? settings.quality !== 'low') && (
        <div
          className="pointer-events-none fixed rounded-sm border-2 border-zinc-200/45 shadow-[0_8px_24px_rgba(0,0,0,0.72),inset_0_0_0_1px_rgba(0,0,0,0.65)]"
          style={{
            left: mirrorRects.p1.left,
            top: mirrorRects.p1.top,
            width: mirrorRects.p1.width,
            height: mirrorRects.p1.height,
          }}
        >
          <div className="absolute left-1.5 top-1 rounded-sm bg-black/55 px-1.5 py-[1px] text-[7px] font-bold uppercase tracking-[0.18em] text-zinc-200/90">
            Rear
          </div>
        </div>
      )}

      {/* Top Row: Timing Tower / Race Control + Action Icons */}
      <div className="flex items-start justify-between gap-4">
        {/* Top-Left Timing Strip */}
        <div className="flex flex-col gap-2">
          <div className="flex items-stretch overflow-hidden rounded-sm border border-white/12 bg-[#0b0e14]/90">
            <div className="flex flex-col items-center justify-center border-r border-white/10 bg-[#e10600] px-2 py-1 text-white">
              <span className="text-[7px] font-semibold uppercase tracking-[0.14em] opacity-85">
                {isTesting
                  ? 'Test Track'
                  : telemetry.sessionMode === 'time_trial'
                    ? 'Time Trial'
                    : telemetry.sessionMode === 'qualifying'
                      ? 'Qualifying'
                      : telemetry.sessionMode === 'practice'
                        ? 'Practice'
                        : 'Position'}
              </span>
              <span className="font-mono-num font-display text-lg font-bold leading-none">
                {isTesting ? 'Lab' : telemetry.sessionMode === 'time_trial' ? 'Best' : `P${telemetry.position}`}
              </span>
            </div>
            <div className="flex items-center gap-2.5 px-2.5 py-1">
              {!isTesting && telemetry.sessionMode === 'qualifying' && telemetry.sessionTimeLeftSec !== undefined ? (
                <div>
                  <div className="text-[7px] uppercase tracking-[0.14em] text-amber-300">
                    Time Left
                  </div>
                  <div className="font-mono-num text-xs font-bold leading-tight text-amber-200">
                    {Math.floor(telemetry.sessionTimeLeftSec / 60)}:
                    {String(Math.floor(telemetry.sessionTimeLeftSec % 60)).padStart(2, '0')}
                  </div>
                </div>
              ) : !isTesting ? (
                <div>
                  <div className="text-[7px] uppercase tracking-[0.14em] text-zinc-400">
                    Lap
                  </div>
                  <div className="font-mono-num text-xs font-bold leading-tight text-white">
                    {telemetry.lap}
                    <span className="text-zinc-500">
                      /{telemetry.totalLaps === 0 ? '∞' : telemetry.totalLaps}
                    </span>
                  </div>
                </div>
              ) : null}
              {telemetry.campaignRound && telemetry.campaignTotalRounds && (
                <div className="hidden md:block">
                  <div className="text-[7px] uppercase tracking-[0.14em] text-zinc-400">
                    Round
                  </div>
                  <div className="font-mono-num text-xs font-bold leading-tight text-white">
                    {telemetry.campaignRound}/{telemetry.campaignTotalRounds}
                  </div>
                </div>
              )}
              <div>
                <div className="text-[7px] uppercase tracking-[0.14em] text-zinc-400">
                  Lap Time
                </div>
                <div className="font-mono-num text-xs font-semibold leading-tight text-white">
                  {formatLapMs(telemetry.currentLapMs)}
                </div>
              </div>
              <div className="hidden sm:block">
                <div className="text-[7px] uppercase tracking-[0.14em] text-zinc-400">
                  Best Lap
                </div>
                <div className="font-mono-num text-xs font-semibold leading-tight text-emerald-300">
                  {formatLapMs(telemetry.bestLapMs)}
                </div>
              </div>
              {telemetry.penaltySec > 0 && (
                <div className="rounded-sm bg-red-600/25 px-1.5 py-0.5 font-mono-num text-[10px] font-bold text-red-300">
                  +{telemetry.penaltySec}s
                </div>
              )}
              {onFinishSession &&
                (telemetry.sessionMode === 'qualifying' || telemetry.sessionMode === 'practice') && (
                  <button
                    type="button"
                    onClick={onFinishSession}
                    className="pointer-events-auto whitespace-nowrap rounded-sm border border-amber-400/50 bg-amber-500/20 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-amber-100 transition hover:bg-amber-500/35"
                  >
                    Finish
                  </button>
                )}
            </div>
            {flagColor && (
              <div
                className="w-1.5 shrink-0"
                style={{ backgroundColor: flagColor }}
                title={`Flag: ${telemetry.flag}`}
              />
            )}
          </div>

          {/* Time Trial Delta, Sector Splits & Instant Lap Reset */}
          {telemetry.sessionMode === 'time_trial' && (
            <div className="flex flex-col gap-1.5 rounded-sm border border-sky-400/35 bg-[#0b0e14]/90 px-3 py-2 text-[11px]">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <span className="text-[9px] font-bold uppercase tracking-[0.16em] text-sky-300">
                    Delta
                  </span>
                  {telemetry.ghostDeltaMs !== null && telemetry.ghostDeltaMs !== undefined ? (
                    <span
                      className={`font-mono-num text-sm font-black ${
                        telemetry.ghostDeltaMs <= 0 ? 'text-emerald-300' : 'text-red-400'
                      }`}
                    >
                      {telemetry.ghostDeltaMs <= 0 ? '' : '+'}
                      {(telemetry.ghostDeltaMs / 1000).toFixed(3)}s
                    </span>
                  ) : (
                    <span className="font-mono-num text-[10px] font-semibold text-zinc-400">
                      {telemetry.ghostAvailable ? formatLapMs(telemetry.ghostBestMs ?? 0) : 'Set First Time'}
                    </span>
                  )}
                </div>
                {onResetTimeTrialLap && (
                  <button
                    type="button"
                    onClick={onResetTimeTrialLap}
                    className="pointer-events-auto rounded-sm border border-sky-400/45 bg-sky-500/18 px-2 py-0.5 text-[9px] font-bold uppercase tracking-[0.12em] text-sky-100 transition hover:bg-sky-500/32"
                    title="Restart lap from start line (Backspace)"
                  >
                    Restart Lap
                  </button>
                )}
              </div>
              <div className="grid grid-cols-3 gap-1.5 border-t border-white/10 pt-1.5">
                {(['S1', 'S2', 'S3'] as const).map((label, idx) => {
                  const split = telemetry.sectorSplitsMs?.[idx] ?? null;
                  const best = telemetry.bestSectorSplitsMs?.[idx] ?? null;
                  const color =
                    split === null
                      ? 'text-zinc-500'
                      : best === null || split <= best
                        ? 'text-emerald-300'
                        : 'text-amber-300';
                  return (
                    <div
                      key={label}
                      className={`rounded-sm border px-1.5 py-0.5 text-center font-mono-num text-[9px] font-bold ${
                        telemetry.sector === idx + 1
                          ? 'border-sky-400/60 bg-sky-500/15'
                          : 'border-white/10 bg-black/25'
                      }`}
                    >
                      <span className="mr-1 text-zinc-400">{label}</span>
                      <span className={color}>
                        {split !== null ? `${(split / 1000).toFixed(2)}` : '--.--'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Proving Ground Downforce, Visual Damage Repair & High-Speed Launch Controls */}
          {isTesting && (
            <div className="flex flex-wrap items-center gap-2.5 rounded-sm border border-amber-400/30 bg-[#0b0e14]/90 px-3 py-1.5 text-[11px]">
              <div>
                <span className="text-[9px] uppercase tracking-[0.12em] text-zinc-400">
                  Downforce{' '}
                </span>
                <span className="font-mono-num font-bold text-amber-300">
                  {telemetry.downforceKg} kg
                </span>
              </div>
              <div>
                <span className="text-[9px] uppercase tracking-[0.12em] text-zinc-400">
                  Tilt{' '}
                </span>
                <span className="font-mono-num font-bold text-white">
                  {telemetry.invertedAngleDeg}°
                </span>
              </div>
              <div className="flex items-center gap-1.5 border-l border-white/10 pl-2">
                <span className="text-[9px] uppercase tracking-[0.12em] text-zinc-400">
                  Damage{' '}
                </span>
                <span
                  className={`font-mono-num font-bold ${
                    (telemetry.labDamagePct ?? 0) > 40
                      ? 'text-red-400'
                      : (telemetry.labDamagePct ?? 0) > 10
                        ? 'text-amber-300'
                        : 'text-emerald-300'
                  }`}
                >
                  {telemetry.labDamagePct ?? 0}%
                </span>
                {onRepairLabCar && (telemetry.labDamagePct ?? 0) > 0 && (
                  <button
                    type="button"
                    onClick={onRepairLabCar}
                    className="pointer-events-auto whitespace-nowrap rounded-sm border border-emerald-400/50 bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.1em] text-emerald-200 hover:bg-emerald-500/35"
                  >
                    Repair
                  </button>
                )}
              </div>
              {onTeleportHighSpeedTest && (
                <button
                  type="button"
                  onClick={onTeleportHighSpeedTest}
                  className="pointer-events-auto flex items-center gap-1 whitespace-nowrap shrink-0 rounded-sm bg-amber-500/25 px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.1em] text-amber-200 hover:bg-amber-500/40"
                >
                  <Zap className="h-3 w-3" />
                  <span>295 km/h Launch</span>
                </button>
              )}
            </div>
          )}
        </div>

        {/* Center Countdown Lights / Notices (offset cleanly below the permanent Rear Cam) */}
        <div
          className="flex flex-col items-center gap-2"
          style={{
            marginTop:
              !(settings.mirrors ?? settings.quality !== 'low')
                ? 12
                : mirrorRects.p1.top + mirrorRects.p1.height + 10,
          }}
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

          {telemetry.redFlagActive && (
            <div className="rounded-sm border border-red-400/80 bg-red-600/90 px-4 py-1 text-center shadow-xl">
              <div className="text-xs font-extrabold uppercase tracking-[0.2em] text-white">
                Red Flag
              </div>
              {telemetry.redFlagReason && (
                <div className="text-[10px] font-medium text-red-100">
                  {telemetry.redFlagReason}
                </div>
              )}
            </div>
          )}

          {(telemetry.blackFlagBanner || telemetry.disqualified) && (
            <div className="overflow-hidden rounded-sm border-2 border-white bg-[#0a0c10] px-5 py-2 text-center shadow-2xl">
              <div className="flex items-center justify-center gap-2 text-xs font-black uppercase tracking-[0.22em] text-white">
                <span className="inline-block h-2.5 w-2.5 border border-white/70 bg-black" />
                <span className="text-[#ff2a22]">Black Flag — Disqualified</span>
                <span className="inline-block h-2.5 w-2.5 border border-white/70 bg-black" />
              </div>
              <div className="mt-0.5 text-[11px] font-semibold text-zinc-200">
                {telemetry.blackFlagBanner
                  ? `${telemetry.blackFlagBanner.isPlayer ? 'YOU' : telemetry.blackFlagBanner.culpritCode} (${telemetry.blackFlagBanner.teamShort}) · ${telemetry.blackFlagBanner.reason}`
                  : `Removed from classification · ${telemetry.dsqReason ?? 'Repeated FIA infractions'}`}
              </div>
            </div>
          )}

          {telemetry.startReactionMs !== null &&
            telemetry.startReactionMs !== undefined &&
            telemetry.lap === 1 &&
            telemetry.currentLapMs < 8500 &&
            telemetry.phase === 'racing' && (
              <div className="flex items-center gap-2 rounded-sm border border-emerald-400/40 bg-[#0b0e14]/92 px-2.5 py-1 font-mono-num text-[11px] shadow-lg">
                <span className="text-[8px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                  React
                </span>
                <span
                  className={`font-bold ${
                    telemetry.startReactionLabel === 'JUMP START'
                      ? 'text-red-400'
                      : telemetry.startReactionMs < 190
                        ? 'text-emerald-300'
                        : telemetry.startReactionMs < 290
                          ? 'text-cyan-300'
                          : telemetry.startReactionMs < 420
                            ? 'text-amber-300'
                            : 'text-zinc-200'
                  }`}
                >
                  {telemetry.startReactionLabel === 'JUMP START'
                    ? 'JUMP'
                    : `${(telemetry.startReactionMs / 1000).toFixed(3)}s`}
                </span>
                {telemetry.startReactionLabel && telemetry.startReactionLabel !== 'JUMP START' && (
                  <span className="rounded-sm bg-white/10 px-1.5 py-[1px] text-[8px] font-bold uppercase tracking-[0.12em] text-zinc-200">
                    {telemetry.startReactionLabel}
                  </span>
                )}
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

          {telemetry.freeCamActive && isTesting && (
            <div className="rounded-sm border border-amber-400/45 bg-[#0b0e14]/90 px-3 py-1 text-[10px] font-semibold uppercase tracking-[0.14em] text-amber-200">
              WASD Move · Q/E Height · Drag Mouse Look · Scroll Speed · G Exit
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
          {settings.showFps && (
            <div
              className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-sm border border-white/15 bg-[#0b0e14]/90 px-2 py-1.5 font-mono-num text-[10px] font-bold"
              title="Live frame rate & frame time"
            >
              <span
                className={
                  telemetry.fps >= 52
                    ? 'text-emerald-300'
                    : telemetry.fps >= 38
                      ? 'text-amber-300'
                      : 'text-red-400'
                }
              >
                {telemetry.fps} FPS
              </span>
              {telemetry.frameTimeMs !== undefined && (
                <span className="text-zinc-400">{telemetry.frameTimeMs.toFixed(1)}ms</span>
              )}
            </div>
          )}
          {onCycleWeather && (
            <button
              type="button"
              onClick={onCycleWeather}
              className="hidden sm:flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-sm border border-white/15 bg-[#0b0e14]/90 px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-100 transition hover:border-amber-400/50"
              title="Cycle weather preset"
            >
              <CloudSun className="h-3.5 w-3.5" style={{ color: weatherMeta.accentHex }} />
              <span className="hidden md:inline">{weatherMeta.shortLabel}</span>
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
              title="Toggle Showroom Orbit (V)"
            >
              <RotateCw className="h-3.5 w-3.5" />
            </button>
          )}

          {isTesting && onToggleFreeCam && (
            <button
              type="button"
              onClick={onToggleFreeCam}
              className={`flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-sm border px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] transition ${
                telemetry.freeCamActive
                  ? 'border-amber-400/70 bg-amber-500/25 text-amber-200'
                  : 'border-white/15 bg-[#0b0e14]/90 text-zinc-200 hover:border-white/35'
              }`}
              title="Toggle Free Cam (G)"
            >
              <Move3d className="h-3.5 w-3.5" />
              <span className="hidden md:inline">Free Cam</span>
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
              {(['soft', 'medium', 'hard', 'inter', 'wet'] as TireCompound[]).map((c) => {
                const active = telemetry.pitNextTire === c;
                const wet = telemetry.wetness ?? (activeWeather === 'rain' ? 0.85 : activeWeather === 'overcast' ? 0.25 : 0);
                const recommended =
                  (wet >= 0.65 && c === 'wet') ||
                  (wet >= 0.15 && wet < 0.65 && c === 'inter') ||
                  (wet < 0.15 && (telemetry.tireCompound === 'inter' || telemetry.tireCompound === 'wet') && c === 'soft');
                return (
                  <button
                    key={c}
                    type="button"
                    onClick={() => onSelectNextTire(c)}
                    title={recommended ? `${TIRE_SPECS[c].label} (Recommended)` : TIRE_SPECS[c].label}
                    style={
                      active
                        ? { borderColor: TIRE_SPECS[c].color, backgroundColor: `${TIRE_SPECS[c].color}26` }
                        : recommended
                          ? { borderColor: TIRE_SPECS[c].color }
                          : undefined
                    }
                    className={`whitespace-nowrap shrink-0 rounded-sm border px-1.5 py-0.5 text-[10px] font-bold transition ${
                      active
                        ? 'text-white'
                        : recommended
                          ? 'text-white ring-1 ring-white/25'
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
                {telemetry.pitLimiter ? '80 km/h On' : 'Limiter'}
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

        {/* Bottom-Center Live Race Commentary Box (Desktop) */}
        {settings.commentaryEnabled !== false && telemetry.commentary && (
          <div className="mx-3 mb-0.5 hidden max-w-lg flex-1 overflow-hidden rounded-sm border border-white/15 bg-[#0b0e14]/92 shadow-xl md:block">
            <div className="flex items-stretch">
              <div
                className={`flex shrink-0 items-center px-2.5 text-[9px] font-extrabold uppercase tracking-[0.16em] text-white ${
                  telemetry.commentary.tone === 'alert'
                    ? 'bg-[#e10600]'
                    : telemetry.commentary.tone === 'podium'
                      ? 'bg-amber-500 text-black'
                      : telemetry.commentary.tone === 'hype'
                        ? 'bg-emerald-600'
                        : 'bg-zinc-700'
                }`}
              >
                {telemetry.commentary.tag}
              </div>
              <div className="flex-1 px-3 py-1.5 text-[11px] font-semibold leading-snug tracking-[0.01em] text-zinc-100">
                {telemetry.commentary.text}
              </div>
            </div>
          </div>
        )}

        {/* Compact Mobile Commentary Strip (stays clear of left/right touch pedals) */}
        {settings.commentaryEnabled !== false && telemetry.commentary && (
          <div
            className="pointer-events-none fixed inset-x-3 top-14 z-20 mx-auto max-w-sm overflow-hidden rounded-sm border border-white/15 bg-[#0b0e14]/90 shadow-lg md:hidden"
            style={{ top: 'max(4.5rem, calc(env(safe-area-inset-top) + 4rem))' }}
          >
            <div className="flex items-stretch">
              <div
                className={`flex shrink-0 items-center px-2 text-[8px] font-extrabold uppercase tracking-[0.14em] text-white ${
                  telemetry.commentary.tone === 'alert'
                    ? 'bg-[#e10600]'
                    : telemetry.commentary.tone === 'podium'
                      ? 'bg-amber-500 text-black'
                      : telemetry.commentary.tone === 'hype'
                        ? 'bg-emerald-600'
                        : 'bg-zinc-700'
                }`}
              >
                {telemetry.commentary.tag}
              </div>
              <div className="truncate px-2 py-1 text-[10px] font-semibold text-zinc-100">
                {telemetry.commentary.text}
              </div>
            </div>
          </div>
        )}

        {/* Bottom-Right F1 Speed / Gear / DRS / ERS Cluster */}
        <div className="flex flex-col items-end gap-1.5">
          {/* Smooth Fade-In Controls Indicator (appears cleanly after loading screen clears) */}
          <div
            className={`hidden items-center gap-2 rounded-sm border border-white/12 bg-[#0b0e14]/88 px-2.5 py-1 text-[9px] uppercase tracking-[0.14em] text-zinc-300 transition-opacity duration-700 ease-out md:flex ${
              controlsVisible ? 'opacity-100' : 'opacity-0'
            }`}
          >
            <span>
              <strong className="font-mono-num text-white">
                {formatKeyCode(settings.keyBindings.throttle)}/{formatKeyCode(settings.keyBindings.brake)}
              </strong>{' '}
              Drive
            </span>
            <span>
              <strong className="font-mono-num text-white">
                {formatKeyCode(settings.keyBindings.steerLeft)}/{formatKeyCode(settings.keyBindings.steerRight)}
              </strong>{' '}
              Steer
            </span>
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
              Boost
            </span>
            <span>
              <strong className="font-mono-num text-white">
                {formatKeyCode(settings.keyBindings.pit)}
              </strong>{' '}
              Pit
            </span>
            <span>
              <strong className="font-mono-num text-white">
                {formatKeyCode(settings.keyBindings.camera)}
              </strong>{' '}
              View
            </span>
          </div>

          <div className="w-64 overflow-hidden rounded-sm border border-white/15 bg-[#0b0e14]/92 px-3.5 py-2.5 shadow-xl">
            {/* Shift LED RPM Bar (direct DOM refs for 60 Hz updates with zero React re-render) */}
            <div className="mb-2 flex gap-1">
              {Array.from({ length: 12 }).map((_, i) => {
                const lit = rpmRatio >= (i + 1) / 12;
                const color = i < 4 ? '#22c55e' : i < 8 ? '#ef4444' : '#60a5fa';
                return (
                  <span
                    key={i}
                    ref={(el) => {
                      shiftLedRefs.current[i] = el;
                    }}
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
                <span
                  ref={speedTextRef}
                  className="font-mono-num font-display text-4xl font-bold leading-none text-white"
                >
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
                <span
                  ref={gearTextRef}
                  className="font-mono-num font-display text-3xl font-bold leading-none text-[#e10600]"
                >
                  {telemetry.gear === -1 ? 'R' : telemetry.gear === 0 ? 'N' : telemetry.gear}
                </span>
              </div>
            </div>

            {/* Pedal + Boost + DRS Status Row */}
            <div className="mt-2.5 grid grid-cols-3 gap-2">
              <div>
                <div className="mb-0.5 flex justify-between text-[9px] uppercase text-zinc-400">
                  <span>Gas</span>
                  <span ref={gasTextRef} className="font-mono-num">
                    {Math.round(telemetry.throttle * 100)}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-sm bg-white/10">
                  <div
                    ref={gasBarRef}
                    className="h-full bg-emerald-400"
                    style={{ width: `${Math.round(telemetry.throttle * 100)}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="mb-0.5 flex justify-between text-[9px] uppercase text-zinc-400">
                  <span>Brake</span>
                  <span ref={brakeTextRef} className="font-mono-num">
                    {Math.round(telemetry.brake * 100)}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-sm bg-white/10">
                  <div
                    ref={brakeBarRef}
                    className="h-full bg-[#e10600]"
                    style={{ width: `${Math.round(telemetry.brake * 100)}%` }}
                  />
                </div>
              </div>
              <div>
                <div className="mb-0.5 flex justify-between text-[9px] uppercase text-zinc-400">
                  <span>Boost</span>
                  <span ref={ersTextRef} className="font-mono-num">
                    {Math.round(telemetry.ersCharge * 100)}
                  </span>
                </div>
                <div className="h-1.5 w-full overflow-hidden rounded-sm bg-white/10">
                  <div
                    ref={ersBarRef}
                    className="h-full bg-amber-400"
                    style={{ width: `${Math.round(telemetry.ersCharge * 100)}%` }}
                  />
                </div>
              </div>
            </div>

            <div className="mt-2 flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.14em]">
              <span
                ref={drsBadgeRef}
                className={
                  telemetry.drsActive ? 'text-emerald-300' : 'text-zinc-500'
                }
              >
                DRS {telemetry.drsActive ? 'On' : 'Off'}
              </span>
              <span className="font-mono-num text-[10px] font-medium text-zinc-400">
                {telemetry.surface.toUpperCase()}
              </span>
              <span
                className={
                  telemetry.ersActive ? 'text-amber-300' : 'text-zinc-600'
                }
              >
                {telemetry.ersActive ? 'Boost On' : 'Boost Ready'}
              </span>
            </div>

            {/* Live Progressive Front-Wheel Steering Readout */}
            <div className="mt-2 border-t border-white/10 pt-1.5">
              <div className="mb-1 flex items-center justify-between text-[9px] uppercase tracking-[0.12em] text-zinc-400">
                <span>Steering</span>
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
