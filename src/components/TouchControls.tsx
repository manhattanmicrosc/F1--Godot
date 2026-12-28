import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, CornerDownRight, Eye, Flame, Wind } from 'lucide-react';

export interface TouchInputPatch {
  throttleHeld?: boolean;
  brakeHeld?: boolean;
  reverseHeld?: boolean;
  leftHeld?: boolean;
  rightHeld?: boolean;
  ersHeld?: boolean;
  lookBackHeld?: boolean;
  toggleDrs?: boolean;
}

interface TouchControlsProps {
  drsActive: boolean;
  ersActive: boolean;
  pitActive: boolean;
  onInput: (patch: TouchInputPatch) => void;
  onCycleCamera: () => void;
  onRequestPit: () => void;
}

function HoldButton({
  className,
  activeClass,
  onChange,
  ariaLabel,
  children,
}: {
  className: string;
  activeClass: string;
  onChange: (held: boolean) => void;
  ariaLabel: string;
  children: React.ReactNode;
}) {
  const [active, setActive] = useState(false);
  const pointerIdRef = useRef<number | null>(null);

  const release = useCallback(() => {
    if (pointerIdRef.current !== null) {
      pointerIdRef.current = null;
      setActive(false);
      onChange(false);
    }
  }, [onChange]);

  useEffect(() => {
    return () => {
      if (pointerIdRef.current !== null) {
        onChange(false);
      }
    };
  }, [onChange]);

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      onPointerDown={(e) => {
        e.preventDefault();
        e.stopPropagation();
        e.currentTarget.setPointerCapture?.(e.pointerId);
        pointerIdRef.current = e.pointerId;
        setActive(true);
        onChange(true);
      }}
      onPointerUp={(e) => {
        e.preventDefault();
        if (pointerIdRef.current === e.pointerId) release();
      }}
      onPointerCancel={(e) => {
        if (pointerIdRef.current === e.pointerId) release();
      }}
      onPointerLeave={(e) => {
        if (e.buttons === 0 && pointerIdRef.current === e.pointerId) release();
      }}
      onContextMenu={(e) => e.preventDefault()}
      style={{ touchAction: 'none' }}
      className={`pointer-events-auto select-none rounded-sm border transition-transform active:scale-95 ${className} ${
        active ? activeClass : ''
      }`}
    >
      {children}
    </button>
  );
}

/**
 * Multi-touch mobile & tablet racing controls with pointer-capture tracking,
 * safe-area inset padding, and zero backdrop-blur so WebGL stays fast.
 */
export function TouchControls({
  drsActive,
  ersActive,
  pitActive,
  onInput,
  onCycleCamera,
  onRequestPit,
}: TouchControlsProps) {
  const steerLeft = useCallback((held: boolean) => onInput({ leftHeld: held }), [onInput]);
  const steerRight = useCallback((held: boolean) => onInput({ rightHeld: held }), [onInput]);
  const brake = useCallback((held: boolean) => onInput({ brakeHeld: held }), [onInput]);
  const throttle = useCallback((held: boolean) => onInput({ throttleHeld: held }), [onInput]);
  const ers = useCallback((held: boolean) => onInput({ ersHeld: held }), [onInput]);

  return (
    <div
      className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex items-end justify-between px-3 pb-3 sm:px-5 sm:pb-5"
      style={{
        paddingLeft: 'max(0.75rem, env(safe-area-inset-left))',
        paddingRight: 'max(0.75rem, env(safe-area-inset-right))',
        paddingBottom: 'max(0.75rem, env(safe-area-inset-bottom))',
      }}
    >
      {/* Left Cluster: Steering */}
      <div className="flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <HoldButton
            ariaLabel="Steer Left"
            onChange={steerLeft}
            className="flex h-14 w-14 items-center justify-center border-white/25 bg-[#0b0e14]/82 text-white sm:h-16 sm:w-16 md:h-20 md:w-20"
            activeClass="border-cyan-300 bg-cyan-500/35 text-white"
          >
            <ChevronLeft className="h-7 w-7 sm:h-8 sm:w-8 md:h-9 md:w-9" />
          </HoldButton>
          <HoldButton
            ariaLabel="Steer Right"
            onChange={steerRight}
            className="flex h-14 w-14 items-center justify-center border-white/25 bg-[#0b0e14]/82 text-white sm:h-16 sm:w-16 md:h-20 md:w-20"
            activeClass="border-cyan-300 bg-cyan-500/35 text-white"
          >
            <ChevronRight className="h-7 w-7 sm:h-8 sm:w-8 md:h-9 md:w-9" />
          </HoldButton>
        </div>
      </div>

      {/* Right Cluster: Aero/Pit pills + Brake & Throttle Pedals */}
      <div className="flex flex-col items-end gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onCycleCamera();
            }}
            style={{ touchAction: 'none' }}
            className="pointer-events-auto flex h-10 w-10 select-none items-center justify-center rounded-sm border border-white/20 bg-[#0b0e14]/82 text-zinc-200 active:scale-95"
            aria-label="Cycle Camera"
          >
            <Eye className="h-4 w-4" />
          </button>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onRequestPit();
            }}
            style={{ touchAction: 'none' }}
            className={`pointer-events-auto flex h-10 select-none items-center gap-1 rounded-sm border px-2.5 text-[10px] font-bold uppercase tracking-[0.12em] active:scale-95 ${
              pitActive
                ? 'border-amber-400 bg-amber-500/30 text-amber-100'
                : 'border-white/20 bg-[#0b0e14]/82 text-zinc-200'
            }`}
          >
            <CornerDownRight className="h-3.5 w-3.5" />
            <span>Pit</span>
          </button>
          <HoldButton
            ariaLabel="ERS Boost"
            onChange={ers}
            className={`flex h-10 items-center gap-1 px-2.5 text-[10px] font-bold uppercase tracking-[0.12em] ${
              ersActive
                ? 'border-amber-400 bg-amber-500/35 text-amber-100'
                : 'border-white/20 bg-[#0b0e14]/82 text-amber-200'
            }`}
            activeClass="border-amber-300 bg-amber-500/45 text-white"
          >
            <Flame className="h-3.5 w-3.5" />
            <span>Boost</span>
          </HoldButton>
          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onInput({ toggleDrs: true });
            }}
            style={{ touchAction: 'none' }}
            className={`pointer-events-auto flex h-10 select-none items-center gap-1 rounded-sm border px-2.5 text-[10px] font-bold uppercase tracking-[0.12em] active:scale-95 ${
              drsActive
                ? 'border-emerald-400 bg-emerald-500/35 text-emerald-100'
                : 'border-white/20 bg-[#0b0e14]/82 text-zinc-200'
            }`}
          >
            <Wind className="h-3.5 w-3.5" />
            <span>DRS</span>
          </button>
        </div>

        <div className="flex items-end gap-2">
          <HoldButton
            ariaLabel="Brake"
            onChange={brake}
            className="flex h-14 w-14 flex-col items-center justify-center border-red-400/45 bg-[#1e0c0f]/84 text-[10px] font-extrabold uppercase tracking-[0.14em] text-red-200 sm:h-16 sm:w-16 md:h-20 md:w-20"
            activeClass="border-[#ff3b30] bg-[#e10600]/55 text-white"
          >
            <span>Brake</span>
          </HoldButton>
          <HoldButton
            ariaLabel="Throttle"
            onChange={throttle}
            className="flex h-16 w-16 flex-col items-center justify-center border-emerald-400/50 bg-[#0a1d14]/86 text-[11px] font-extrabold uppercase tracking-[0.14em] text-emerald-200 sm:h-20 sm:w-20 md:h-24 md:w-24"
            activeClass="border-emerald-300 bg-emerald-500/50 text-white"
          >
            <span>GAS</span>
          </HoldButton>
        </div>
      </div>
    </div>
  );
}
