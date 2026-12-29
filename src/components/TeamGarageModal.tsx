import { useState } from 'react';
import { Check, X } from 'lucide-react';
import { F1_TEAMS } from '../game/teams';
import { RaceConfig } from '../game/types';

interface TeamGarageModalProps {
  raceConfig: RaceConfig;
  onSelect: (next: RaceConfig) => void;
  onClose: () => void;
}

export function TeamGarageModal({
  raceConfig,
  onSelect,
  onClose,
}: TeamGarageModalProps) {
  const isTwoPlayer = Boolean(raceConfig.twoPlayer);
  const [slot, setSlot] = useState<'p1' | 'p2'>('p1');
  const activeSlot = isTwoPlayer ? slot : 'p1';

  const currentTeamId =
    activeSlot === 'p1' ? raceConfig.teamId : (raceConfig.p2TeamId ?? 'redbull');
  const currentDriverIdx: 0 | 1 =
    activeSlot === 'p1' ? raceConfig.driverIndex : ((raceConfig.p2DriverIndex ?? 0) as 0 | 1);
  const activeTeam = F1_TEAMS.find((t) => t.id === currentTeamId) ?? F1_TEAMS[0];

  const selectTeam = (teamId: string) => {
    if (activeSlot === 'p1') {
      onSelect({
        ...raceConfig,
        teamId,
        customLivery: undefined,
      });
    } else {
      onSelect({
        ...raceConfig,
        p2TeamId: teamId,
        p2CustomLivery: undefined,
      });
    }
  };

  const selectDriver = (teamId: string, driverIndex: 0 | 1) => {
    if (activeSlot === 'p1') {
      onSelect({
        ...raceConfig,
        teamId,
        driverIndex,
        customLivery: undefined,
      });
    } else {
      onSelect({
        ...raceConfig,
        p2TeamId: teamId,
        p2DriverIndex: driverIndex,
        p2CustomLivery: undefined,
      });
    }
  };

  return (
    <div
      data-ui-scope="true"
      data-ui-priority="50"
      className="pointer-events-none fixed inset-0 z-50 flex justify-end p-4"
    >
      <div className="ui-enter-left pointer-events-none fixed bottom-5 left-5 hidden rounded-sm border border-white/15 bg-[#0b0e14]/88 px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-300 md:block">
        Drag car to rotate · Scroll to zoom · Esc back
      </div>
      <aside className="ui-enter-right pointer-events-auto flex h-full w-full max-w-md flex-col overflow-hidden rounded-sm border border-white/15 bg-[#0b0e14] text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-5 py-3.5">
          <div>
            <h2 className="font-display text-2xl font-bold uppercase tracking-[0.1em] text-white">
              Garage
            </h2>
            <p className="text-[11px] text-zinc-400">
              {F1_TEAMS.length} teams · 10 active (20 cars) · {activeTeam.shortName} #{activeTeam.drivers[currentDriverIdx].number}
            </p>
          </div>
          <button
            type="button"
            data-ui-back="true"
            onClick={onClose}
            className="rounded-sm border border-white/12 p-1.5 text-zinc-400 transition hover:border-white/35 hover:text-white"
            aria-label="Close garage"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Team Color Accent Bar */}
        <div
          className="h-1.5 w-full shrink-0"
          style={{
            background: `linear-gradient(90deg, ${activeTeam.primaryColor} 0%, ${activeTeam.secondaryColor} 65%, ${activeTeam.accentColor} 100%)`,
          }}
        />

        {/* P1 / P2 switcher in Multiplayer */}
        {isTwoPlayer && (
          <div className="flex border-b border-white/10 bg-black/30 px-4">
            <button
              type="button"
              onClick={() => setSlot('p1')}
              className={`flex-1 border-b-2 py-2.5 text-[11px] font-bold uppercase tracking-[0.14em] transition ${
                activeSlot === 'p1'
                  ? 'border-[#e10600] text-white'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Player 1
            </button>
            <button
              type="button"
              onClick={() => setSlot('p2')}
              className={`flex-1 border-b-2 py-2.5 text-[11px] font-bold uppercase tracking-[0.14em] transition ${
                activeSlot === 'p2'
                  ? 'border-cyan-400 text-cyan-200'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              Player 2
            </button>
          </div>
        )}

        {/* Team & Driver List */}
        <div className="f1-scroll flex-1 space-y-2 overflow-y-auto p-4">
          {F1_TEAMS.map((t, idx) => {
            const selected = t.id === currentTeamId;
            return (
              <div
                key={t.id}
                className={`ui-enter-right ui-stagger-${Math.min(10, idx + 1)} rounded-sm border p-3 transition ${
                  selected
                    ? activeSlot === 'p2'
                      ? 'border-cyan-400 bg-cyan-500/10'
                      : 'border-[#e10600] bg-[#e10600]/10'
                    : 'border-white/10 bg-white/[0.02] hover:border-white/25'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => selectTeam(t.id)}
                    className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                  >
                    <span
                      className="h-7 w-1.5 shrink-0"
                      style={{
                        backgroundColor:
                          t.primaryColor === '#161b18' ? t.secondaryColor : t.primaryColor,
                      }}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="truncate font-display text-lg font-bold uppercase leading-tight tracking-wide text-white">
                        {t.name}
                      </div>
                      <div className="font-mono-num mt-0.5 text-[10px] text-zinc-400">
                        Power {Math.round(t.enginePower * 100)} · Cornering{' '}
                        {Math.round(t.aeroGrip * 100)} · Grip{' '}
                        {Math.round(t.mechanicalGrip * 100)} · Top Speed{' '}
                        {Math.round(t.dragEfficiency * 100)}
                      </div>
                    </div>
                  </button>
                  {selected && (
                    <Check
                      className={`h-4 w-4 shrink-0 ${
                        activeSlot === 'p2' ? 'text-cyan-400' : 'text-[#e10600]'
                      }`}
                    />
                  )}
                </div>

                {selected && (
                  <div className="mt-2.5 grid grid-cols-2 gap-1.5 border-t border-white/10 pt-2.5">
                    {t.drivers.map((d, idx) => {
                      const dActive = currentDriverIdx === idx;
                      return (
                        <button
                          key={d.code}
                          type="button"
                          onClick={() => selectDriver(t.id, idx as 0 | 1)}
                          className={`rounded-sm border px-2.5 py-2 text-left text-[11px] transition ${
                            dActive
                              ? 'border-white/55 bg-white/12 text-white'
                              : 'border-white/10 text-zinc-400 hover:border-white/30'
                          }`}
                        >
                          <div className="font-semibold">{d.name}</div>
                          <div className="font-mono-num text-[10px] text-zinc-400">
                            #{d.number} · {d.code}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>

        {/* Footer */}
        <div className="border-t border-white/10 bg-black/35 px-5 py-3">
          <button
            type="button"
            data-ui-autofocus="true"
            onClick={onClose}
            className="ui-enter-right ui-stagger-3 w-full rounded-sm bg-[#e10600] py-2.5 text-xs font-bold uppercase tracking-[0.16em] text-white transition hover:bg-[#ff1e14]"
          >
            Use This Car
          </button>
        </div>
      </aside>
    </div>
  );
}
