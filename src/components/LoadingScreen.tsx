import type { AppChunk } from '../game/types';

interface LoadingScreenProps {
  progress: number;
  label: string;
  trackName?: string;
  chunk?: AppChunk;
}

const TIPS = [
  'Use the brake early before tight corners for a cleaner exit speed.',
  'Press C to switch between Cockpit, TV Pod, and Chase camera views.',
  'Hold Boost on long straights to gain extra overtaking speed.',
  'Switch to Ghost (No Crashes) in settings to make other cars transparent.',
  'Rain makes the track slippery — switch to Wet or Intermediate tires.',
];

export function LoadingScreen({ progress, label, trackName, chunk }: LoadingScreenProps) {
  const clamped = Math.max(4, Math.min(100, Math.round(progress)));
  const tipIndex = Math.floor(clamped / 25) % TIPS.length;
  const heading =
    chunk === 'GARAGE'
      ? 'Garage Showroom'
      : chunk === 'HOME'
        ? 'Showroom Ready'
        : chunk === 'TEST_TRACK'
          ? 'Test Track'
          : trackName
            ? trackName
            : 'Preparing Circuit';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#090b0f] text-white px-6"
      role="status"
      aria-live="polite"
      aria-label="Loading Redline GP"
    >
      <div className="w-full max-w-md flex flex-col items-center gap-6">
        <div className="flex flex-col items-center gap-1.5 text-center">
          <div className="text-[11px] font-bold uppercase tracking-[0.28em] text-[#e10600]">
            Redline GP
          </div>
          <h1 className="text-2xl sm:text-3xl font-black uppercase tracking-tight text-white">
            {heading}
          </h1>
        </div>

        <div className="w-full flex flex-col gap-2">
          <div className="w-full h-2 rounded-full bg-white/10 overflow-hidden border border-white/10">
            <div
              className="h-full bg-[#e10600] transition-all duration-200 ease-out"
              style={{ width: `${clamped}%` }}
            />
          </div>
          <div className="flex items-center justify-between text-xs font-medium text-white/75">
            <span>{label}</span>
            <span className="font-mono font-bold text-white">{clamped}%</span>
          </div>
        </div>

        <p className="text-center text-xs text-white/50 leading-relaxed max-w-sm">
          {TIPS[tipIndex]}
        </p>
      </div>
    </div>
  );
}
