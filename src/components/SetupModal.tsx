import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  CloudSun,
  Gauge,
  Keyboard,
  Lock,
  LockOpen,
  RotateCcw,
  Save,
  Volume2,
  X,
} from 'lucide-react';
import {
  CameraMode,
  ControlSettings,
  DEFAULT_CONTROL_SETTINGS,
  DEFAULT_KEYBINDINGS,
  DEFAULT_KEYBINDINGS_P2,
  DetailLevel,
  formatKeyCode,
  GraphicsOptionLevel,
  KeybindAction,
  QualityPreset,
  TouchControlsMode,
  TractionControlMode,
  VISUAL_PRESET_DEFAULTS,
  WeatherPreset,
} from '../game/types';
import { WEATHER_OPTIONS } from '../game/weather';

interface SetupModalProps {
  settings: ControlSettings;
  onSave: (next: ControlSettings) => void;
  onClose: () => void;
  onListeningChange: (listening: boolean) => void;
  weather?: WeatherPreset;
  onChangeWeather?: (preset: WeatherPreset) => void;
  trainingLabUnlocked: boolean;
  onUnlockTrainingLab: () => void;
  onLockTrainingLab: () => void;
}

type SetupTab = 'controls' | 'controlsP2' | 'handling' | 'visuals' | 'audio';

const KEYBIND_LABELS: Array<{ action: KeybindAction; label: string; hint: string }> = [
  { action: 'throttle', label: 'Throttle', hint: 'Progressive accelerator ramp' },
  { action: 'brake', label: 'Brake', hint: 'Trail-brake pressure curve' },
  { action: 'reverse', label: 'Reverse', hint: 'Slow down then engage reverse' },
  { action: 'steerLeft', label: 'Steer Left', hint: 'Speed-sensitive lock' },
  { action: 'steerRight', label: 'Steer Right', hint: 'Speed-sensitive lock' },
  { action: 'drs', label: 'DRS Flap', hint: 'Open or close the rear wing for extra speed' },
  { action: 'ers', label: 'Boost', hint: 'Hold for extra battery overtaking power' },
  { action: 'pit', label: 'Pit Limiter', hint: 'Request a pit stop or turn on 80 km/h limit' },
  { action: 'gearUp', label: 'Gear Up', hint: 'Shift up one gear' },
  { action: 'gearDown', label: 'Gear Down', hint: 'Shift down one gear' },
  { action: 'camera', label: 'Switch Camera', hint: 'Change between cockpit and chase views' },
  { action: 'lookBack', label: 'Look Back', hint: 'Check behind your car' },
  { action: 'pause', label: 'Pause Menu', hint: 'Pause or resume the session' },
];

const CAMERA_OPTIONS: Array<{ id: CameraMode; label: string }> = [
  { id: 'fpp', label: 'Cockpit View' },
  { id: 'halo', label: 'Halo View' },
  { id: 'tcam', label: 'TV Pod View' },
  { id: 'tpp_near', label: 'Close Chase' },
  { id: 'tpp_far', label: 'Wide Chase' },
  { id: 'showroom', label: 'Showcase' },
];

function ProgressionCurve({ exponent, color }: { exponent: number; color: string }) {
  const path = useMemo(() => {
    const pts: string[] = [];
    for (let i = 0; i <= 20; i++) {
      const t = i / 20;
      const y = Math.pow(t, exponent);
      const sx = 6 + t * 88;
      const sy = 44 - y * 36;
      pts.push(`${i === 0 ? 'M' : 'L'}${sx.toFixed(1)},${sy.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [exponent]);

  return (
    <svg viewBox="0 0 100 50" className="h-10 w-24 shrink-0 rounded-sm bg-black/40">
      <line x1="6" y1="44" x2="94" y2="8" stroke="rgba(255,255,255,0.12)" strokeDasharray="3 3" />
      <path d={path} fill="none" stroke={color} strokeWidth="2.2" />
    </svg>
  );
}

const STEER_PRESETS = [
  {
    id: 'smooth',
    label: 'Smooth',
    hint: 'Gentle keyboard taps',
    values: {
      steeringSensitivity: 0.95,
      steeringAttackRate: 1.75,
      steeringReturnRate: 5.2,
      steeringLinearity: 1.95,
      steeringMaxAngleDeg: 18,
      speedSensitiveSteer: 0.9,
    },
  },
  {
    id: 'balanced',
    label: 'Balanced',
    hint: 'All-round progressive',
    values: {
      steeringSensitivity: 1.0,
      steeringAttackRate: 2.35,
      steeringReturnRate: 6.4,
      steeringLinearity: 1.5,
      steeringMaxAngleDeg: 21,
      speedSensitiveSteer: 0.78,
    },
  },
  {
    id: 'sharp',
    label: 'Sharp',
    hint: 'Fast twitch turn-in',
    values: {
      steeringSensitivity: 1.15,
      steeringAttackRate: 4.1,
      steeringReturnRate: 9.0,
      steeringLinearity: 1.2,
      steeringMaxAngleDeg: 25,
      speedSensitiveSteer: 0.55,
    },
  },
] as const;

function SteeringTestBench({ settings }: { settings: ControlSettings }) {
  const [holdDir, setHoldDir] = useState<-1 | 0 | 1>(0);
  const [testSpeedKmh, setTestSpeedKmh] = useState(120);
  const [simState, setSimState] = useState({ raw: 0, wheelDeg: 0, maxDeg: 12 });
  const rawRef = useRef(0);
  const angleRef = useRef(0);
  const holdRef = useRef<-1 | 0 | 1>(0);
  const speedRef = useRef(testSpeedKmh);
  const settingsRef = useRef(settings);

  useEffect(() => {
    holdRef.current = holdDir;
  }, [holdDir]);
  useEffect(() => {
    speedRef.current = testSpeedKmh;
  }, [testSpeedKmh]);
  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  // Allow pressing A/D or Left/Right right inside the Handling preview
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return;
      if (e.code === settingsRef.current.keyBindings.steerLeft || e.code === 'ArrowLeft') {
        setHoldDir(1);
      } else if (e.code === settingsRef.current.keyBindings.steerRight || e.code === 'ArrowRight') {
        setHoldDir(-1);
      }
    };
    const up = (e: KeyboardEvent) => {
      if (
        e.code === settingsRef.current.keyBindings.steerLeft ||
        e.code === 'ArrowLeft' ||
        e.code === settingsRef.current.keyBindings.steerRight ||
        e.code === 'ArrowRight'
      ) {
        setHoldDir(0);
      }
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, []);

  useEffect(() => {
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      const st = settingsRef.current;
      const spd = speedRef.current;
      const target = holdRef.current;
      const linearity = Math.max(1.0, Math.min(3.0, st.steeringLinearity ?? 1.5));
      const baseMaxDeg = Math.max(12, Math.min(32, st.steeringMaxAngleDeg ?? 21));

      if (target !== 0) {
        const counter = Math.sign(target) !== Math.sign(rawRef.current) && Math.abs(rawRef.current) > 0.04;
        const absR = Math.abs(rawRef.current);
        const speedMod = 1.0 - Math.min(0.45, (spd / 350) * (0.18 + st.speedSensitiveSteer * 0.27));
        const rampShape = counter ? 2.15 : 0.58 + 0.95 * Math.pow(absR, 0.72);
        const rate = Math.max(0.8, st.steeringAttackRate) * speedMod * rampShape;
        if (target > rawRef.current) rawRef.current = Math.min(target, rawRef.current + rate * dt);
        else rawRef.current = Math.max(target, rawRef.current - rate * dt);
      } else {
        const casterBoost = 1.0 + Math.min(0.75, spd / 210);
        const ret = Math.max(1.5, st.steeringReturnRate) * casterBoost * dt;
        if (rawRef.current > 0) rawRef.current = Math.max(0, rawRef.current - ret);
        else if (rawRef.current < 0) rawRef.current = Math.min(0, rawRef.current + ret);
      }

      const floorDeg = 3.2 + (1 - st.speedSensitiveSteer) * 7.8;
      const falloff = 52 + (1 - st.speedSensitiveSteer) * 58;
      const ratio = 1 / (1 + Math.pow(spd / falloff, 1.48));
      const maxDeg = Math.min(33.2, (floorDeg + (baseMaxDeg - floorDeg) * ratio) * st.steeringSensitivity);
      const shaped = Math.sign(rawRef.current) * Math.pow(Math.abs(rawRef.current), linearity);
      const desiredDeg = shaped * maxDeg;
      angleRef.current += (desiredDeg - angleRef.current) * Math.min(1, dt * 14.5);

      setSimState({
        raw: rawRef.current,
        wheelDeg: angleRef.current,
        maxDeg,
      });
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);

  const visualTireAngle = -simState.wheelDeg * 1.45; // exaggerated slightly for clear visual preview
  const steerWheelAngle = -simState.raw * 115;

  return (
    <div className="rounded-sm border border-cyan-400/25 bg-[#071117]/80 p-3.5">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.14em] text-cyan-200">
            Live Front-Wheel & Keyboard Test
          </div>
          <div className="text-[10px] text-zinc-400">
            Hold buttons below or press A / D (Arrow Left / Right) to feel progressive ramp & return.
          </div>
        </div>
        <div className="flex items-center gap-3 text-[11px]">
          <span className="font-mono-num text-zinc-300">
            Lock{' '}
            <strong className="text-white">{simState.maxDeg.toFixed(1)}°</strong>
          </span>
          <span className="font-mono-num text-cyan-300">
            Turn{' '}
            <strong>
              {simState.wheelDeg > 0.2 ? 'L ' : simState.wheelDeg < -0.2 ? 'R ' : ''}
              {Math.abs(simState.wheelDeg).toFixed(1)}°
            </strong>
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 items-center gap-3 sm:grid-cols-[1fr_auto_1fr]">
        {/* Hold Buttons + Speed Test */}
        <div className="space-y-2">
          <div className="flex gap-1.5">
            <button
              type="button"
              onMouseDown={() => setHoldDir(1)}
              onMouseUp={() => setHoldDir(0)}
              onMouseLeave={() => setHoldDir(0)}
              onTouchStart={() => setHoldDir(1)}
              onTouchEnd={() => setHoldDir(0)}
              className={`flex-1 select-none rounded-sm border py-1.5 text-[11px] font-bold uppercase tracking-[0.1em] transition ${
                holdDir === 1
                  ? 'border-cyan-300 bg-cyan-500/30 text-white'
                  : 'border-white/15 bg-black/40 text-zinc-200 hover:border-cyan-400/50'
              }`}
            >
              Hold Left
            </button>
            <button
              type="button"
              onMouseDown={() => setHoldDir(-1)}
              onMouseUp={() => setHoldDir(0)}
              onMouseLeave={() => setHoldDir(0)}
              onTouchStart={() => setHoldDir(-1)}
              onTouchEnd={() => setHoldDir(0)}
              className={`flex-1 select-none rounded-sm border py-1.5 text-[11px] font-bold uppercase tracking-[0.1em] transition ${
                holdDir === -1
                  ? 'border-cyan-300 bg-cyan-500/30 text-white'
                  : 'border-white/15 bg-black/40 text-zinc-200 hover:border-cyan-400/50'
              }`}
            >
              Hold Right
            </button>
          </div>
          <div>
            <div className="mb-1 flex justify-between text-[10px] text-zinc-400">
              <span>Test Speed</span>
              <span className="font-mono-num text-zinc-200">{testSpeedKmh} km/h</span>
            </div>
            <input
              type="range"
              className="f1-slider"
              min={0}
              max={340}
              step={10}
              value={testSpeedKmh}
              onChange={(e) => setTestSpeedKmh(parseInt(e.target.value, 10))}
            />
          </div>
        </div>

        {/* Live Top-Down Front Axle + Steering Wheel SVG */}
        <svg viewBox="0 0 180 78" className="h-20 w-44 shrink-0 rounded-sm border border-white/10 bg-black/45">
          {/* Axle line */}
          <line x1="36" y1="39" x2="144" y2="39" stroke="rgba(255,255,255,0.22)" strokeWidth="2.5" />
          {/* Nose cone */}
          <path d="M84,12 L96,12 L100,66 L80,66 Z" fill="#1f2937" stroke="rgba(255,255,255,0.25)" strokeWidth="1.2" />
          {/* Left Front Tire */}
          <g transform={`translate(36 39) rotate(${visualTireAngle.toFixed(1)})`}>
            <rect x="-8" y="-20" width="16" height="40" rx="3" fill="#0f172a" stroke="#22d3ee" strokeWidth="1.6" />
            <line x1="0" y1="-16" x2="0" y2="-6" stroke="#22d3ee" strokeWidth="2" />
          </g>
          {/* Right Front Tire */}
          <g transform={`translate(144 39) rotate(${visualTireAngle.toFixed(1)})`}>
            <rect x="-8" y="-20" width="16" height="40" rx="3" fill="#0f172a" stroke="#22d3ee" strokeWidth="1.6" />
            <line x1="0" y1="-16" x2="0" y2="-6" stroke="#22d3ee" strokeWidth="2" />
          </g>
          {/* Center tiny F1 steering yoke */}
          <g transform={`translate(90 48) rotate(${steerWheelAngle.toFixed(1)})`}>
            <rect x="-12" y="-7" width="24" height="14" rx="4" fill="#111827" stroke="#e10600" strokeWidth="1.6" />
            <line x1="0" y1="-7" x2="0" y2="-2" stroke="#facc15" strokeWidth="2" />
          </g>
        </svg>

        {/* Raw vs Actual Bars */}
        <div className="space-y-2 text-[10px]">
          <div>
            <div className="mb-0.5 flex justify-between text-zinc-400">
              <span>Key Ramp</span>
              <span className="font-mono-num text-zinc-200">{Math.round(Math.abs(simState.raw) * 100)}%</span>
            </div>
            <div className="relative h-1.5 w-full overflow-hidden rounded-sm bg-white/10">
              <div className="absolute left-1/2 top-0 h-full w-px bg-white/30" />
              <div
                className="absolute top-0 h-full bg-amber-400"
                style={{
                  left: simState.raw >= 0 ? `${50 - Math.abs(simState.raw) * 50}%` : '50%',
                  width: `${Math.abs(simState.raw) * 50}%`,
                }}
              />
            </div>
          </div>
          <div>
            <div className="mb-0.5 flex justify-between text-zinc-400">
              <span>Wheel Output</span>
              <span className="font-mono-num text-cyan-200">
                {Math.round((Math.abs(simState.wheelDeg) / Math.max(1, simState.maxDeg)) * 100)}%
              </span>
            </div>
            <div className="relative h-1.5 w-full overflow-hidden rounded-sm bg-white/10">
              <div className="absolute left-1/2 top-0 h-full w-px bg-white/30" />
              <div
                className="absolute top-0 h-full bg-cyan-400"
                style={{
                  left:
                    simState.wheelDeg >= 0
                      ? `${50 - Math.min(50, (Math.abs(simState.wheelDeg) / Math.max(1, simState.maxDeg)) * 50)}%`
                      : '50%',
                  width: `${Math.min(50, (Math.abs(simState.wheelDeg) / Math.max(1, simState.maxDeg)) * 50)}%`,
                }}
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function SetupModal({
  settings,
  onSave,
  onClose,
  onListeningChange,
  weather = 'golden',
  onChangeWeather,
  trainingLabUnlocked,
  onUnlockTrainingLab,
  onLockTrainingLab,
}: SetupModalProps) {
  const [tab, setTab] = useState<SetupTab>('controls');
  const [cheatCode, setCheatCode] = useState('');
  const [cheatFeedback, setCheatFeedback] = useState<'idle' | 'unlocked' | 'invalid'>('idle');
  const [draft, setDraft] = useState<ControlSettings>(() => ({
    ...settings,
    keyBindings: { ...settings.keyBindings },
    keyBindingsP2: { ...(settings.keyBindingsP2 ?? DEFAULT_KEYBINDINGS_P2) },
  }));
  const [listening, setListening] = useState<{ player: 1 | 2; action: KeybindAction } | null>(null);

  // Sync draft when saved settings update externally
  useEffect(() => {
    setDraft({
      ...settings,
      keyBindings: { ...settings.keyBindings },
      keyBindingsP2: { ...(settings.keyBindingsP2 ?? DEFAULT_KEYBINDINGS_P2) },
    });
  }, [settings]);

  useEffect(() => {
    onListeningChange(Boolean(listening));
    if (!listening) return;
    const onKey = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape' && listening.action !== 'pause') {
        setListening(null);
        return;
      }
      setDraft((prev) => {
        if (listening.player === 1) {
          return {
            ...prev,
            keyBindings: {
              ...prev.keyBindings,
              [listening.action]: e.code,
            },
          };
        }
        return {
          ...prev,
          keyBindingsP2: {
            ...(prev.keyBindingsP2 ?? DEFAULT_KEYBINDINGS_P2),
            [listening.action]: e.code,
          },
        };
      });
      setListening(null);
    };
    window.addEventListener('keydown', onKey, true);
    return () => {
      window.removeEventListener('keydown', onKey, true);
      onListeningChange(false);
    };
  }, [listening, onListeningChange]);

  const p2Bindings = draft.keyBindingsP2 ?? DEFAULT_KEYBINDINGS_P2;

  const conflictMapP1 = useMemo(() => {
    const counts: Record<string, KeybindAction[]> = {};
    for (const [action, code] of Object.entries(draft.keyBindings) as Array<
      [KeybindAction, string]
    >) {
      if (!counts[code]) counts[code] = [];
      counts[code].push(action);
    }
    const conflicts = new Set<KeybindAction>();
    Object.values(counts).forEach((actions) => {
      if (actions.length > 1) {
        actions.forEach((a) => conflicts.add(a));
      }
    });
    return conflicts;
  }, [draft.keyBindings]);

  const conflictMapP2 = useMemo(() => {
    const counts: Record<string, KeybindAction[]> = {};
    for (const [action, code] of Object.entries(p2Bindings) as Array<
      [KeybindAction, string]
    >) {
      if (!counts[code]) counts[code] = [];
      counts[code].push(action);
    }
    const conflicts = new Set<KeybindAction>();
    Object.values(counts).forEach((actions) => {
      if (actions.length > 1) {
        actions.forEach((a) => conflicts.add(a));
      }
    });
    return conflicts;
  }, [p2Bindings]);

  const crossConflictsP2 = useMemo(() => {
    const p1Codes = new Set(
      (Object.entries(draft.keyBindings) as Array<[KeybindAction, string]>)
        .filter(([a]) => a !== 'pause')
        .map(([, c]) => c)
    );
    const out = new Set<KeybindAction>();
    for (const [action, code] of Object.entries(p2Bindings) as Array<
      [KeybindAction, string]
    >) {
      if (action !== 'pause' && p1Codes.has(code)) {
        out.add(action);
      }
    }
    return out;
  }, [draft.keyBindings, p2Bindings]);

  const handleSave = () => {
    onSave({
      ...draft,
      keyBindings: { ...draft.keyBindings },
      keyBindingsP2: { ...(draft.keyBindingsP2 ?? DEFAULT_KEYBINDINGS_P2) },
    });
    onClose();
  };

  const handleResetDefaults = () => {
    setDraft({
      ...DEFAULT_CONTROL_SETTINGS,
      keyBindings: { ...DEFAULT_KEYBINDINGS },
      keyBindingsP2: { ...DEFAULT_KEYBINDINGS_P2 },
    });
    setCheatCode('');
    setCheatFeedback('idle');
    onLockTrainingLab();
  };

  const handleApplyCheatCode = () => {
    const normalized = cheatCode.trim().toLowerCase();
    if (!normalized) return;
    if (normalized === 'bankai') {
      onUnlockTrainingLab();
      setCheatCode('');
      setCheatFeedback('unlocked');
    } else {
      setCheatFeedback('invalid');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-4">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-sm border border-white/15 bg-[#0d1016] text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div>
            <h2 className="font-display text-xl font-bold uppercase tracking-[0.12em] text-white">
              Settings
            </h2>
            <p className="text-[11px] text-zinc-400">
              Your controls and preferences are saved automatically.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-sm border border-white/10 p-1.5 text-zinc-400 transition hover:border-white/30 hover:text-white"
            aria-label="Close settings"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Navigation Tabs */}
        <div className="flex items-center gap-1 overflow-x-auto border-b border-white/10 bg-black/25 px-4">
          {[
            { id: 'controls' as const, label: 'P1 Controls', icon: Keyboard },
            { id: 'controlsP2' as const, label: 'P2 Controls', icon: Keyboard },
            { id: 'handling' as const, label: 'Driving & Steering', icon: Gauge },
            { id: 'visuals' as const, label: 'Weather & Visuals', icon: CloudSun },
            { id: 'audio' as const, label: 'Audio', icon: Volume2 },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => {
                setListening(null);
                setTab(id);
              }}
              className={`flex items-center gap-2 whitespace-nowrap shrink-0 border-b-2 px-3.5 py-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
                tab === id
                  ? id === 'controlsP2'
                    ? 'border-cyan-400 text-white'
                    : 'border-[#e10600] text-white'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* Tab Content */}
        <div className="f1-scroll flex-1 overflow-y-auto p-5">
          {tab === 'controls' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="flex items-center gap-1.5">
                    {(['keyboard', 'mouse', 'gamepad'] as const).map((mode) => (
                      <button
                        key={mode}
                        type="button"
                        onClick={() => setDraft((prev) => ({ ...prev, inputMode: mode }))}
                        className={`whitespace-nowrap shrink-0 rounded-sm border px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
                          draft.inputMode === mode
                            ? 'border-[#e10600] bg-[#e10600]/20 text-white'
                            : 'border-white/10 text-zinc-400 hover:border-white/25'
                        }`}
                      >
                        {mode}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1 border-l border-white/10 pl-2">
                    <span className="mr-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
                      Touch
                    </span>
                    {(['auto', 'on', 'off'] as TouchControlsMode[]).map((tm) => (
                      <button
                        key={tm}
                        type="button"
                        onClick={() => setDraft((prev) => ({ ...prev, touchControls: tm }))}
                        className={`whitespace-nowrap shrink-0 rounded-sm border px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.1em] transition ${
                          (draft.touchControls ?? 'auto') === tm
                            ? 'border-cyan-400 bg-cyan-500/20 text-white'
                            : 'border-white/10 text-zinc-400 hover:border-white/25'
                        }`}
                      >
                        {tm}
                      </button>
                    ))}
                  </div>
                </div>
                {conflictMapP1.size > 0 && (
                  <div className="flex items-center gap-1.5 rounded-sm border border-amber-400/40 bg-amber-500/12 px-2.5 py-1 text-[11px] text-amber-200">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>Duplicate P1 keybinding detected</span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {KEYBIND_LABELS.map(({ action, label, hint }) => {
                  const isListening = listening?.player === 1 && listening.action === action;
                  const hasConflict = conflictMapP1.has(action);
                  return (
                    <div
                      key={action}
                      className={`flex items-center justify-between rounded-sm border px-3 py-2 ${
                        hasConflict
                          ? 'border-amber-400/45 bg-amber-500/8'
                          : 'border-white/10 bg-white/[0.02]'
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <div className="text-xs font-semibold text-zinc-100">{label}</div>
                        <div className="truncate text-[10px] text-zinc-500">{hint}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setListening(isListening ? null : { player: 1, action })
                        }
                        className={`font-mono-num whitespace-nowrap shrink-0 rounded-sm border px-2.5 py-1 text-[11px] font-semibold transition ${
                          isListening
                            ? 'border-amber-400 bg-amber-500/25 text-amber-100'
                            : 'border-white/15 bg-black/40 text-zinc-200 hover:border-white/40'
                        }`}
                      >
                        {isListening
                          ? 'Press key...'
                          : formatKeyCode(draft.keyBindings[action])}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'controlsP2' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs text-zinc-300">
                  Dedicated keyboard layout for <span className="font-semibold text-cyan-300">Player 2</span> in vertical split-screen mode.
                </div>
                {(conflictMapP2.size > 0 || crossConflictsP2.size > 0) && (
                  <div className="flex items-center gap-1.5 rounded-sm border border-amber-400/40 bg-amber-500/12 px-2.5 py-1 text-[11px] text-amber-200">
                    <AlertTriangle className="h-3.5 w-3.5" />
                    <span>
                      {crossConflictsP2.size > 0
                        ? 'Overlaps with Player 1 key'
                        : 'Duplicate P2 keybinding'}
                    </span>
                  </div>
                )}
              </div>

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {KEYBIND_LABELS.map(({ action, label, hint }) => {
                  const isListening = listening?.player === 2 && listening.action === action;
                  const hasConflict = conflictMapP2.has(action) || crossConflictsP2.has(action);
                  return (
                    <div
                      key={action}
                      className={`flex items-center justify-between rounded-sm border px-3 py-2 ${
                        hasConflict
                          ? 'border-amber-400/45 bg-amber-500/8'
                          : 'border-cyan-500/15 bg-white/[0.02]'
                      }`}
                    >
                      <div className="min-w-0 pr-2">
                        <div className="text-xs font-semibold text-zinc-100">{label}</div>
                        <div className="truncate text-[10px] text-zinc-500">{hint}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setListening(isListening ? null : { player: 2, action })
                        }
                        className={`font-mono-num whitespace-nowrap shrink-0 rounded-sm border px-2.5 py-1 text-[11px] font-semibold transition ${
                          isListening
                            ? 'border-cyan-400 bg-cyan-500/25 text-cyan-100'
                            : 'border-white/15 bg-black/40 text-cyan-100 hover:border-cyan-400/60'
                        }`}
                      >
                        {isListening
                          ? 'Press key...'
                          : formatKeyCode(p2Bindings[action])}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'handling' && (
            <div className="space-y-4">
              {/* Progressive Keyboard Steering Presets */}
              <div className="rounded-sm border border-white/10 bg-white/[0.02] p-3">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold uppercase tracking-[0.1em] text-white">
                      Keyboard Steering Profile
                    </div>
                    <div className="text-[10px] text-zinc-400">
                      Tune how smoothly steering ramps up, centers back, and how far front wheels turn.
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    {STEER_PRESETS.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            ...preset.values,
                          }))
                        }
                        className="whitespace-nowrap rounded-sm border border-white/15 bg-black/40 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.1em] text-zinc-200 transition hover:border-cyan-400/60 hover:text-white"
                        title={preset.hint}
                      >
                        {preset.label}
                      </button>
                    ))}
                  </div>
                </div>

                <SteeringTestBench settings={draft} />
              </div>

              {/* Steering Progression Curve & Wheel Lock */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-sm border border-white/10 bg-white/[0.02] p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-semibold text-white">
                        Steering Progression Curve
                      </div>
                      <div className="font-mono-num text-[11px] text-zinc-400">
                        {(draft.steeringLinearity ?? 1.75).toFixed(2)}x · gentle center tap
                      </div>
                    </div>
                    <ProgressionCurve
                      exponent={draft.steeringLinearity ?? 1.75}
                      color="#22d3ee"
                    />
                  </div>
                  <input
                    type="range"
                    className="f1-slider"
                    min={1.0}
                    max={3.0}
                    step={0.05}
                    value={draft.steeringLinearity ?? 1.75}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        steeringLinearity: parseFloat(e.target.value),
                      }))
                    }
                  />
                </div>

                <div className="rounded-sm border border-white/10 bg-white/[0.02] p-3">
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="font-semibold text-white">Max Wheel Lock Angle</span>
                    <span className="font-mono-num text-cyan-300">
                      {Math.round(draft.steeringMaxAngleDeg ?? 21)}°
                    </span>
                  </div>
                  <div className="mb-2 text-[10px] text-zinc-500">
                    Maximum front tire turn angle at low hairpin speeds.
                  </div>
                  <input
                    type="range"
                    className="f1-slider"
                    min={12}
                    max={32}
                    step={1}
                    value={draft.steeringMaxAngleDeg ?? 21}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        steeringMaxAngleDeg: parseInt(e.target.value, 10),
                      }))
                    }
                  />
                </div>
              </div>

              {/* Steering Ramp Speeds & Speed Sensitivity */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-sm border border-white/10 bg-white/[0.02] p-3">
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-zinc-200">Turn-In Ramp Speed</span>
                    <span className="font-mono-num text-zinc-400">
                      {draft.steeringAttackRate.toFixed(2)} /s
                    </span>
                  </div>
                  <div className="mb-1.5 text-[10px] text-zinc-500">
                    Lower = smoother, slower sweep when holding A / D.
                  </div>
                  <input
                    type="range"
                    className="f1-slider"
                    min={1.0}
                    max={7.5}
                    step={0.1}
                    value={draft.steeringAttackRate}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        steeringAttackRate: parseFloat(e.target.value),
                      }))
                    }
                  />
                </div>

                <div className="rounded-sm border border-white/10 bg-white/[0.02] p-3">
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-zinc-200">Self-Centering Speed</span>
                    <span className="font-mono-num text-zinc-400">
                      {draft.steeringReturnRate.toFixed(2)} /s
                    </span>
                  </div>
                  <div className="mb-1.5 text-[10px] text-zinc-500">
                    How fast the wheels return straight after releasing a key.
                  </div>
                  <input
                    type="range"
                    className="f1-slider"
                    min={2.0}
                    max={12.0}
                    step={0.2}
                    value={draft.steeringReturnRate}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        steeringReturnRate: parseFloat(e.target.value),
                      }))
                    }
                  />
                </div>

                <div className="rounded-sm border border-white/10 bg-white/[0.02] p-3">
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-zinc-200">Speed-Sensitive Reduction</span>
                    <span className="font-mono-num text-zinc-400">
                      {Math.round(draft.speedSensitiveSteer * 100)}%
                    </span>
                  </div>
                  <div className="mb-1.5 text-[10px] text-zinc-500">
                    Reduces max wheel turn at 200–340 km/h for straight-line stability.
                  </div>
                  <input
                    type="range"
                    className="f1-slider"
                    min={0.2}
                    max={1.0}
                    step={0.02}
                    value={draft.speedSensitiveSteer}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        speedSensitiveSteer: parseFloat(e.target.value),
                      }))
                    }
                  />
                </div>

                <div className="rounded-sm border border-white/10 bg-white/[0.02] p-3">
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-zinc-200">Steering Sensitivity</span>
                    <span className="font-mono-num text-zinc-400">
                      {draft.steeringSensitivity.toFixed(2)}x
                    </span>
                  </div>
                  <div className="mb-1.5 text-[10px] text-zinc-500">
                    Overall multiplier applied to final wheel turn angle.
                  </div>
                  <input
                    type="range"
                    className="f1-slider"
                    min={0.4}
                    max={1.6}
                    step={0.05}
                    value={draft.steeringSensitivity}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        steeringSensitivity: parseFloat(e.target.value),
                      }))
                    }
                  />
                </div>
              </div>

              {/* Throttle & Brake Progression */}
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-sm border border-white/10 bg-white/[0.02] p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-semibold text-white">
                        Throttle Progression
                      </div>
                      <div className="font-mono-num text-[11px] text-zinc-400">
                        Curve {draft.throttleProgression.toFixed(2)}x
                      </div>
                    </div>
                    <ProgressionCurve
                      exponent={draft.throttleProgression}
                      color="#22c55e"
                    />
                  </div>
                  <input
                    type="range"
                    className="f1-slider"
                    min={1.0}
                    max={2.6}
                    step={0.05}
                    value={draft.throttleProgression}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        throttleProgression: parseFloat(e.target.value),
                      }))
                    }
                  />
                </div>

                <div className="rounded-sm border border-white/10 bg-white/[0.02] p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <div>
                      <div className="text-xs font-semibold text-white">
                        Brake Progression
                      </div>
                      <div className="font-mono-num text-[11px] text-zinc-400">
                        Curve {draft.brakeProgression.toFixed(2)}x
                      </div>
                    </div>
                    <ProgressionCurve
                      exponent={draft.brakeProgression}
                      color="#e10600"
                    />
                  </div>
                  <input
                    type="range"
                    className="f1-slider"
                    min={1.0}
                    max={2.6}
                    step={0.05}
                    value={draft.brakeProgression}
                    onChange={(e) =>
                      setDraft((p) => ({
                        ...p,
                        brakeProgression: parseFloat(e.target.value),
                      }))
                    }
                  />
                </div>
              </div>

              <div className="rounded-sm border border-white/10 bg-white/[0.02] p-3">
                <div className="mb-1 flex justify-between text-xs">
                  <span className="text-zinc-200">Front Brake Bias</span>
                  <span className="font-mono-num text-zinc-400">
                    {draft.brakeBias}% F
                  </span>
                </div>
                <input
                  type="range"
                  className="f1-slider"
                  min={50}
                  max={65}
                  step={1}
                  value={draft.brakeBias}
                  onChange={(e) =>
                    setDraft((p) => ({ ...p, brakeBias: parseInt(e.target.value, 10) }))
                  }
                />
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div className="rounded-sm border border-white/10 bg-white/[0.02] p-3">
                  <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                    Traction Control
                  </div>
                  <div className="flex gap-1">
                    {(['off', 'medium', 'full'] as TractionControlMode[]).map((tc) => (
                      <button
                        key={tc}
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({ ...p, tractionControl: tc }))
                        }
                        className={`flex-1 whitespace-nowrap rounded-sm border py-1.5 text-[11px] font-semibold uppercase transition ${
                          draft.tractionControl === tc
                            ? 'border-[#e10600] bg-[#e10600]/20 text-white'
                            : 'border-white/10 text-zinc-400 hover:border-white/25'
                        }`}
                      >
                        {tc}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="rounded-sm border border-white/10 bg-white/[0.02] p-3">
                  <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                    ABS Assist
                  </div>
                  <button
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, abs: !p.abs }))}
                    className={`w-full rounded-sm border py-1.5 text-[11px] font-semibold uppercase transition ${
                      draft.abs
                        ? 'border-emerald-400/50 bg-emerald-500/15 text-emerald-200'
                        : 'border-white/10 text-zinc-400'
                    }`}
                  >
                    {draft.abs ? 'Enabled' : 'Disabled'}
                  </button>
                </div>

                <div className="rounded-sm border border-white/10 bg-white/[0.02] p-3">
                  <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                    Gearbox
                  </div>
                  <div className="flex gap-1">
                    {(['auto', 'manual'] as const).map((gb) => (
                      <button
                        key={gb}
                        type="button"
                        onClick={() => setDraft((p) => ({ ...p, gearbox: gb }))}
                        className={`flex-1 rounded-sm border py-1.5 text-[11px] font-semibold uppercase transition ${
                          draft.gearbox === gb
                            ? 'border-[#e10600] bg-[#e10600]/20 text-white'
                            : 'border-white/10 text-zinc-400 hover:border-white/25'
                        }`}
                      >
                        {gb}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'visuals' && (
            <div className="space-y-4">
              {onChangeWeather && (
                <div>
                  <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                    Live Track Weather
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                    {WEATHER_OPTIONS.map((w) => {
                      const active = weather === w.id;
                      return (
                        <button
                          key={w.id}
                          type="button"
                          onClick={() => onChangeWeather(w.id)}
                          className={`overflow-hidden rounded-sm border text-left transition ${
                            active
                              ? 'border-amber-400 bg-amber-500/12'
                              : 'border-white/10 bg-white/[0.02] hover:border-white/30'
                          }`}
                        >
                          <div
                            className="h-7 w-full"
                            style={{
                              background: `linear-gradient(180deg, ${w.swatchTop}, ${w.swatchHorizon})`,
                            }}
                          />
                          <div className="px-2.5 py-1.5">
                            <div className="text-[11px] font-bold uppercase text-white">
                              {w.shortLabel}
                            </div>
                            <div
                              className="font-mono-num text-[10px]"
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
              )}

              <div>
                <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                  Default Camera
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {CAMERA_OPTIONS.map((c) => (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() =>
                        setDraft((p) => ({ ...p, defaultCamera: c.id }))
                      }
                      className={`whitespace-nowrap shrink-0 rounded-sm border px-3 py-1.5 text-[11px] font-semibold transition ${
                        draft.defaultCamera === c.id
                          ? 'border-[#e10600] bg-[#e10600]/20 text-white'
                          : 'border-white/10 text-zinc-300 hover:border-white/25'
                      }`}
                    >
                      {c.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="rounded-sm border border-white/10 bg-white/[0.02] p-3">
                  <div className="mb-1 flex justify-between text-xs">
                    <span className="text-zinc-200">Base Field of View</span>
                    <span className="font-mono-num text-zinc-400">
                      {draft.fovBase}°
                    </span>
                  </div>
                  <input
                    type="range"
                    className="f1-slider"
                    min={58}
                    max={80}
                    step={1}
                    value={draft.fovBase}
                    onChange={(e) =>
                      setDraft((p) => ({ ...p, fovBase: parseInt(e.target.value, 10) }))
                    }
                  />
                </div>

                <div className="rounded-sm border border-white/10 bg-white/[0.02] p-3">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                      Graphics Preset
                    </span>
                    <button
                      type="button"
                      onClick={() =>
                        setDraft((p) => ({
                          ...p,
                          quality: 'high',
                          gamma: 1.0,
                          exposure: 1.0,
                          ...VISUAL_PRESET_DEFAULTS.high,
                        }))
                      }
                      className="text-[9px] font-bold uppercase tracking-[0.1em] text-zinc-400 hover:text-white"
                    >
                      Reset Visuals
                    </button>
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {(
                      [
                        { id: 'low', label: 'Low', hint: 'Fastest' },
                        { id: 'medium', label: 'Medium', hint: 'Balanced' },
                        { id: 'high', label: 'High', hint: 'Best Look' },
                      ] as Array<{ id: QualityPreset; label: string; hint: string }>
                    ).map((q) => (
                      <button
                        key={q.id}
                        type="button"
                        onClick={() =>
                          setDraft((p) => ({
                            ...p,
                            quality: q.id,
                            ...VISUAL_PRESET_DEFAULTS[q.id],
                          }))
                        }
                        className={`flex flex-col items-center rounded-sm border py-1.5 transition ${
                          draft.quality === q.id
                            ? 'border-[#e10600] bg-[#e10600]/20 text-white'
                            : 'border-white/10 text-zinc-400 hover:border-white/25'
                        }`}
                      >
                        <span className="text-[11px] font-bold uppercase leading-tight">
                          {q.label}
                        </span>
                        <span className="text-[9px] opacity-75">{q.hint}</span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Calibrated Visual Controls: Gamma, Exposure, Resolution Scale, Shadows, Reflections, Detail */}
              <div className="rounded-sm border border-white/10 bg-white/[0.02] p-3">
                <div className="mb-3 flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                    Display & Rendering Controls
                  </span>
                  <span className="font-mono-num text-[9px] uppercase tracking-[0.1em] text-emerald-400/90">
                    Smooth Performance Settings
                  </span>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="text-zinc-200">Contrast</span>
                      <span className="font-mono-num text-zinc-400">
                        {(draft.gamma ?? 1.0).toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      className="f1-slider"
                      min={0.7}
                      max={1.45}
                      step={0.05}
                      value={draft.gamma ?? 1.0}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, gamma: parseFloat(e.target.value) }))
                      }
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="text-zinc-200">Brightness</span>
                      <span className="font-mono-num text-zinc-400">
                        {Math.round((draft.exposure ?? 1.0) * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      className="f1-slider"
                      min={0.65}
                      max={1.45}
                      step={0.05}
                      value={draft.exposure ?? 1.0}
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, exposure: parseFloat(e.target.value) }))
                      }
                    />
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between text-xs">
                      <span className="text-zinc-200">Screen Clarity</span>
                      <span className="font-mono-num text-zinc-400">
                        {Math.round(
                          (draft.resolutionScale ??
                            VISUAL_PRESET_DEFAULTS[draft.quality].resolutionScale) *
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
                        draft.resolutionScale ??
                        VISUAL_PRESET_DEFAULTS[draft.quality].resolutionScale
                      }
                      onChange={(e) =>
                        setDraft((p) => ({ ...p, resolutionScale: parseFloat(e.target.value) }))
                      }
                    />
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-1 gap-2.5 border-t border-white/10 pt-3 sm:grid-cols-3">
                  <div>
                    <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
                      Shadows
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(['off', 'low', 'high'] as GraphicsOptionLevel[]).map((lvl) => {
                        const active =
                          (draft.shadows ?? VISUAL_PRESET_DEFAULTS[draft.quality].shadows) === lvl;
                        return (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => setDraft((p) => ({ ...p, shadows: lvl }))}
                            className={`rounded-sm border py-1 text-[10px] font-bold uppercase transition ${
                              active
                                ? 'border-[#e10600] bg-[#e10600]/20 text-white'
                                : 'border-white/10 text-zinc-400 hover:border-white/30'
                            }`}
                          >
                            {lvl}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
                      Reflections
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(['off', 'low', 'high'] as GraphicsOptionLevel[]).map((lvl) => {
                        const active =
                          (draft.reflections ??
                            VISUAL_PRESET_DEFAULTS[draft.quality].reflections) === lvl;
                        return (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => setDraft((p) => ({ ...p, reflections: lvl }))}
                            className={`rounded-sm border py-1 text-[10px] font-bold uppercase transition ${
                              active
                                ? 'border-[#e10600] bg-[#e10600]/20 text-white'
                                : 'border-white/10 text-zinc-400 hover:border-white/30'
                            }`}
                          >
                            {lvl}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-400">
                      Track Detail
                    </div>
                    <div className="grid grid-cols-3 gap-1">
                      {(['low', 'medium', 'high'] as DetailLevel[]).map((lvl) => {
                        const active =
                          (draft.detailLevel ??
                            VISUAL_PRESET_DEFAULTS[draft.quality].detailLevel) === lvl;
                        return (
                          <button
                            key={lvl}
                            type="button"
                            onClick={() => setDraft((p) => ({ ...p, detailLevel: lvl }))}
                            className={`rounded-sm border py-1 text-[10px] font-bold uppercase transition ${
                              active
                                ? 'border-[#e10600] bg-[#e10600]/20 text-white'
                                : 'border-white/10 text-zinc-400 hover:border-white/30'
                            }`}
                          >
                            {lvl === 'medium' ? 'Med' : lvl}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 border-t border-white/10 pt-3 sm:grid-cols-5">
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        autoFpsScale: !(p.autoFpsScale ?? true),
                      }))
                    }
                    className={`flex flex-col items-center rounded-sm border px-2 py-1.5 transition ${
                      (draft.autoFpsScale ?? true)
                        ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                        : 'border-white/12 text-zinc-400 hover:border-white/30'
                    }`}
                  >
                    <span className="text-[9px] font-semibold uppercase tracking-[0.1em] opacity-80">
                      Auto Smoothness
                    </span>
                    <span className="text-[10px] font-bold uppercase">
                      {(draft.autoFpsScale ?? true) ? 'On' : 'Off'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        mirrors: !(p.mirrors ?? VISUAL_PRESET_DEFAULTS[p.quality].mirrors),
                      }))
                    }
                    className={`flex flex-col items-center rounded-sm border px-2 py-1.5 transition ${
                      (draft.mirrors ?? VISUAL_PRESET_DEFAULTS[draft.quality].mirrors)
                        ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                        : 'border-white/12 text-zinc-400 hover:border-white/30'
                    }`}
                  >
                    <span className="text-[9px] font-semibold uppercase tracking-[0.1em] opacity-80">
                      Mirrors
                    </span>
                    <span className="text-[10px] font-bold uppercase">
                      {(draft.mirrors ?? VISUAL_PRESET_DEFAULTS[draft.quality].mirrors)
                        ? 'On'
                        : 'Off'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        rainEffects: !(
                          p.rainEffects ?? VISUAL_PRESET_DEFAULTS[p.quality].rainEffects
                        ),
                      }))
                    }
                    className={`flex flex-col items-center rounded-sm border px-2 py-1.5 transition ${
                      (draft.rainEffects ?? VISUAL_PRESET_DEFAULTS[draft.quality].rainEffects)
                        ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                        : 'border-white/12 text-zinc-400 hover:border-white/30'
                    }`}
                  >
                    <span className="text-[9px] font-semibold uppercase tracking-[0.1em] opacity-80">
                      Rain FX
                    </span>
                    <span className="text-[10px] font-bold uppercase">
                      {(draft.rainEffects ?? VISUAL_PRESET_DEFAULTS[draft.quality].rainEffects)
                        ? 'On'
                        : 'Off'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, postFx: !p.postFx }))}
                    className={`flex flex-col items-center rounded-sm border px-2 py-1.5 transition ${
                      draft.postFx
                        ? 'border-amber-400/60 bg-amber-500/15 text-amber-200'
                        : 'border-white/12 text-zinc-400 hover:border-white/30'
                    }`}
                  >
                    <span className="text-[9px] font-semibold uppercase tracking-[0.1em] opacity-80">
                      Glow Effects
                    </span>
                    <span className="text-[10px] font-bold uppercase">
                      {draft.postFx ? 'On' : 'Off'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, showFps: !p.showFps }))}
                    className={`flex flex-col items-center rounded-sm border px-2 py-1.5 transition ${
                      draft.showFps
                        ? 'border-emerald-400/60 bg-emerald-500/15 text-emerald-200'
                        : 'border-white/12 text-zinc-400 hover:border-white/30'
                    }`}
                  >
                    <span className="text-[9px] font-semibold uppercase tracking-[0.1em] opacity-80">
                      FPS Counter
                    </span>
                    <span className="text-[10px] font-bold uppercase">
                      {draft.showFps ? 'On' : 'Off'}
                    </span>
                  </button>
                </div>
              </div>

              {/* Cheat Code Bar */}
              <div className="rounded-sm border border-white/10 bg-[#080b10] p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    {trainingLabUnlocked ? (
                      <LockOpen className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                    ) : (
                      <Lock className="h-3.5 w-3.5 shrink-0 text-amber-400" />
                    )}
                    <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-amber-300">
                      Cheat Code
                    </span>
                  </div>
                  <span
                    className={`whitespace-nowrap text-[11px] font-semibold uppercase tracking-[0.1em] ${
                      trainingLabUnlocked
                        ? 'text-emerald-400'
                        : cheatFeedback === 'invalid'
                          ? 'text-rose-400'
                          : 'text-zinc-500'
                    }`}
                  >
                    {trainingLabUnlocked
                      ? 'Training Lab Unlocked'
                      : cheatFeedback === 'invalid'
                        ? 'Invalid Code'
                        : 'Training Lab Locked'}
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={cheatCode}
                    onChange={(e) => {
                      setCheatCode(e.target.value);
                      if (cheatFeedback === 'invalid') setCheatFeedback('idle');
                    }}
                    onFocus={() => {
                      setListening(null);
                      onListeningChange(true);
                    }}
                    onBlur={() => onListeningChange(false)}
                    onKeyDown={(e) => {
                      e.stopPropagation();
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleApplyCheatCode();
                      }
                    }}
                    placeholder={trainingLabUnlocked ? 'Lab already unlocked' : 'Enter cheat code...'}
                    className="min-w-[180px] flex-1 rounded-sm border border-white/15 bg-black/50 px-2.5 py-1.5 text-xs text-white placeholder-zinc-500 outline-none transition focus:border-cyan-400"
                  />
                  <button
                    type="button"
                    onClick={handleApplyCheatCode}
                    className="whitespace-nowrap shrink-0 rounded-sm border border-cyan-400/50 bg-cyan-500/15 px-3.5 py-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-cyan-200 transition hover:bg-cyan-500/25"
                  >
                    Apply
                  </button>
                </div>
              </div>
            </div>
          )}

          {tab === 'audio' && (
            <div className="space-y-4">
              <div className="rounded-sm border border-white/10 bg-white/[0.02] p-4">
                <div className="mb-2 flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">Master Volume</span>
                  <span className="font-mono-num text-zinc-300">
                    {Math.round(draft.masterVolume * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  className="f1-slider"
                  min={0}
                  max={1}
                  step={0.02}
                  value={draft.masterVolume}
                  onChange={(e) =>
                    setDraft((p) => ({
                      ...p,
                      masterVolume: parseFloat(e.target.value),
                    }))
                  }
                />
                <div className="mt-4 flex items-center justify-between">
                  <span className="text-xs text-zinc-400">Engine & effects mute</span>
                  <button
                    type="button"
                    onClick={() => setDraft((p) => ({ ...p, muted: !p.muted }))}
                    className={`rounded-sm border px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
                      draft.muted
                        ? 'border-amber-400/50 bg-amber-500/15 text-amber-200'
                        : 'border-white/15 text-zinc-200 hover:border-white/35'
                    }`}
                  >
                    {draft.muted ? 'Muted' : 'Audio On'}
                  </button>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-4">
                  <span className="text-xs text-zinc-400">Live Commentary Box</span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        commentaryEnabled: p.commentaryEnabled === false ? true : false,
                      }))
                    }
                    className={`rounded-sm border px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
                      draft.commentaryEnabled !== false
                        ? 'border-[#e10600] bg-[#e10600]/20 text-white'
                        : 'border-white/15 text-zinc-400 hover:border-white/35'
                    }`}
                  >
                    {draft.commentaryEnabled !== false ? 'On' : 'Off'}
                  </button>
                </div>
                <div className="mt-3 flex items-center justify-between">
                  <div>
                    <div className="text-xs text-zinc-200">Voice Commentary</div>
                    <div className="text-[10px] text-zinc-500">
                      Smooth spoken broadcast queue (no mid-word chopping)
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={draft.commentaryEnabled === false}
                    onClick={() =>
                      setDraft((p) => ({
                        ...p,
                        voiceCommentaryEnabled: p.voiceCommentaryEnabled === false ? true : false,
                      }))
                    }
                    className={`rounded-sm border px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] transition disabled:opacity-40 ${
                      draft.voiceCommentaryEnabled !== false && draft.commentaryEnabled !== false
                        ? 'border-emerald-400/60 bg-emerald-500/20 text-emerald-100'
                        : 'border-white/15 text-zinc-400 hover:border-white/35'
                    }`}
                  >
                    {draft.voiceCommentaryEnabled !== false ? 'On' : 'Off'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/10 bg-black/30 px-5 py-3">
          <button
            type="button"
            onClick={handleResetDefaults}
            className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-sm border border-white/12 px-3 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-300 transition hover:border-white/30 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Defaults</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="whitespace-nowrap shrink-0 rounded-sm border border-white/12 px-3.5 py-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-300 transition hover:border-white/30 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="flex items-center gap-1.5 whitespace-nowrap shrink-0 rounded-sm bg-[#e10600] px-4 py-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-white transition hover:bg-[#ff1e14]"
            >
              <Save className="h-3.5 w-3.5" />
              <span>Save Settings</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
