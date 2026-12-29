import type { AppChunk } from '../game/types';

interface LoadingScreenProps {
  progress: number;
  label: string;
  trackName?: string;
  chunk?: AppChunk;
}

export function LoadingScreen({ progress, label }: LoadingScreenProps) {
  const clamped = Math.max(4, Math.min(100, Math.round(progress)));
  const status =
    label === 'Ready' || clamped >= 100
      ? 'Ready'
      : label === 'Syncing...' || clamped >= 75
        ? 'Syncing...'
        : 'Loading...';

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#090b0f] text-white px-6"
      role="status"
      aria-live="polite"
      aria-label="Loading Redline GP"
    >
      <div className="w-56 flex flex-col items-center gap-2.5">
        <div className="w-full h-1 rounded-full bg-white/15 overflow-hidden">
          <div
            className="h-full bg-[#e10600] transition-all duration-100 ease-out"
            style={{ width: `${clamped}%` }}
          />
        </div>
        <div className="w-full flex items-center justify-between text-[11px] font-semibold uppercase tracking-[0.14em] text-white/75">
          <span>{status}</span>
          <span className="font-mono text-white">{clamped}%</span>
        </div>
      </div>
    </div>
  );
}
