import { useState } from 'react';
import { ChevronRight, Home, ListOrdered, RotateCcw, Trophy } from 'lucide-react';
import { formatLapMs } from '../game/engine';
import { F1_POINTS_TABLE } from '../game/storage';
import { SessionMode, StandingEntry, TIRE_SPECS } from '../game/types';

interface FinishOverlayProps {
  standings: StandingEntry[];
  trackName: string;
  sessionMode?: SessionMode;
  isCampaign?: boolean;
  campaignRound?: number;
  campaignTotalRounds?: number;
  onRestart: () => void;
  onReturnOpening: () => void;
  onProceedNext?: () => void;
  proceedLabel?: string;
  onOpenCampaign?: () => void;
}

type FinishTab = 'classification' | 'summary';

export function FinishOverlay({
  standings,
  trackName,
  sessionMode = 'race',
  isCampaign = false,
  campaignRound,
  campaignTotalRounds,
  onRestart,
  onReturnOpening,
  onProceedNext,
  proceedLabel,
  onOpenCampaign,
}: FinishOverlayProps) {
  const [tab, setTab] = useState<FinishTab>('classification');
  const player = standings.find((s) => s.isPlayer);
  const fastest = standings
    .filter((s) => s.bestLap > 0)
    .sort((a, b) => a.bestLap - b.bestLap)[0];

  const isQualifying = sessionMode === 'qualifying';
  const isPractice = sessionMode === 'practice';

  const headerTag = isQualifying
    ? 'Qualifying Classification'
    : isPractice
      ? 'Practice Results'
      : 'Chequered Flag';

  const headline = isQualifying
    ? player
      ? player.position === 1
        ? 'Pole Position'
        : `Qualified P${player.position}`
      : 'Qualifying Complete'
    : isPractice
      ? 'Practice Complete'
      : player
        ? `Finished P${player.position}`
        : 'Race Classification';

  return (
    <div className="fixed inset-0 z-40 flex items-center justify-center bg-black/78 p-4">
      <div className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-sm border border-white/15 bg-[#0b0e14] text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#e10600]">
              {headerTag}
              {isCampaign && campaignRound && campaignTotalRounds
                ? ` · Round ${campaignRound}/${campaignTotalRounds}`
                : ''}
              {` · ${trackName}`}
            </div>
            <h2 className="font-display text-3xl font-bold uppercase tracking-wide text-white">
              {headline}
            </h2>
          </div>
          {player && (
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-[0.16em] text-zinc-400">
                Best Lap
              </div>
              <div className="font-mono-num text-lg font-bold text-emerald-300">
                {formatLapMs(player.bestLap)}
              </div>
            </div>
          )}
        </div>

        {/* Tabs */}
        <div className="flex border-b border-white/10 bg-black/25 px-4">
          <button
            type="button"
            onClick={() => setTab('classification')}
            className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
              tab === 'classification'
                ? 'border-[#e10600] text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <ListOrdered className="h-3.5 w-3.5" />
            <span>Classification</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('summary')}
            className={`flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
              tab === 'summary'
                ? 'border-[#e10600] text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Trophy className="h-3.5 w-3.5" />
            <span>Session Summary</span>
          </button>
        </div>

        {/* Content */}
        <div className="f1-scroll flex-1 overflow-y-auto p-4">
          {tab === 'classification' && (
            <table className="w-full text-left text-xs">
              <thead className="border-b border-white/10 text-[10px] uppercase tracking-[0.14em] text-zinc-400">
                <tr>
                  <th className="py-2 pl-2">Pos</th>
                  <th className="py-2">Driver</th>
                  <th className="py-2">Team</th>
                  <th className="py-2 text-right">{isQualifying ? 'Delta' : 'Gap'}</th>
                  <th className="py-2 text-right">Best Lap</th>
                  <th className="py-2 text-center">Tire</th>
                  {isCampaign && !isQualifying && !isPractice ? (
                    <th className="py-2 pr-2 text-right">Pts</th>
                  ) : (
                    <th className="py-2 pr-2 text-right">Pen</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5 font-mono-num">
                {standings.map((s) => {
                  const basePts =
                    s.position <= F1_POINTS_TABLE.length ? F1_POINTS_TABLE[s.position - 1] : 0;
                  const flBonus = fastest && fastest.id === s.id && s.position <= 10 ? 1 : 0;
                  return (
                    <tr
                      key={s.id}
                      className={
                        s.isPlayer ? 'bg-[#e10600]/16 font-semibold text-white' : 'text-zinc-300'
                      }
                    >
                      <td className="py-2 pl-2 font-bold">{s.position}</td>
                      <td className="py-2 font-sans">
                        <span
                          className="mr-2 inline-block h-2.5 w-1"
                          style={{ backgroundColor: s.teamColor }}
                        />
                        {s.name}
                      </td>
                      <td className="py-2 font-sans text-zinc-400">{s.teamShort}</td>
                      <td className="py-2 text-right">
                        {s.position === 1
                          ? isQualifying
                            ? 'POLE'
                            : 'LEADER'
                          : s.gapSec > 0
                            ? `+${s.gapSec.toFixed(isQualifying ? 3 : 2)}s`
                            : '—'}
                      </td>
                      <td className="py-2 text-right text-emerald-300">
                        {formatLapMs(s.bestLap)}
                      </td>
                      <td className="py-2 text-center">
                        <span
                          className="inline-block rounded-sm px-1.5 py-0.5 text-[10px] font-bold text-black"
                          style={{ backgroundColor: TIRE_SPECS[s.tire].color }}
                        >
                          {TIRE_SPECS[s.tire].short}
                        </span>
                      </td>
                      {isCampaign && !isQualifying && !isPractice ? (
                        <td className="py-2 pr-2 text-right font-bold text-amber-300">
                          {basePts + flBonus > 0 ? `+${basePts + flBonus}` : '—'}
                        </td>
                      ) : (
                        <td className="py-2 pr-2 text-right text-red-300">
                          {s.penaltySec > 0 ? `+${s.penaltySec}s` : '—'}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}

          {tab === 'summary' && (
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <div className="rounded-sm border border-white/10 bg-white/[0.025] p-4">
                <div className="text-[10px] uppercase tracking-[0.14em] text-zinc-400">
                  {isQualifying ? 'Grid Position' : 'Your Finish'}
                </div>
                <div className="mt-1 font-display text-3xl font-bold text-white">
                  {player ? `P${player.position}` : '—'}
                </div>
                <div className="mt-1 text-[11px] text-zinc-400">
                  {player ? `${player.pitStops} pit stop(s)` : ''}
                </div>
              </div>

              <div className="rounded-sm border border-white/10 bg-white/[0.025] p-4">
                <div className="text-[10px] uppercase tracking-[0.14em] text-zinc-400">
                  Fastest Lap
                </div>
                <div className="mt-1 font-mono-num text-xl font-bold text-emerald-300">
                  {fastest ? formatLapMs(fastest.bestLap) : '--:--.---'}
                </div>
                <div className="mt-1 text-[11px] text-zinc-400">
                  {fastest ? fastest.name : '—'}
                </div>
              </div>

              <div className="rounded-sm border border-white/10 bg-white/[0.025] p-4">
                <div className="text-[10px] uppercase tracking-[0.14em] text-zinc-400">
                  {isCampaign && !isQualifying && !isPractice ? 'Points Scored' : 'Time Penalties'}
                </div>
                <div className="mt-1 font-mono-num text-3xl font-bold text-white">
                  {isCampaign && !isQualifying && !isPractice && player
                    ? `+${(player.position <= 10 ? F1_POINTS_TABLE[player.position - 1] : 0) + (fastest?.id === player.id && player.position <= 10 ? 1 : 0)}`
                    : player && player.penaltySec > 0
                      ? `+${player.penaltySec}s`
                      : 'Clean'}
                </div>
                <div className="mt-1 text-[11px] text-zinc-400">
                  {isQualifying ? 'Locked for Grand Prix start' : 'Race control status'}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/10 bg-black/35 px-6 py-3.5">
          {onOpenCampaign && isCampaign && (
            <button
              type="button"
              onClick={onOpenCampaign}
              className="mr-auto flex items-center gap-1.5 whitespace-nowrap rounded-sm border border-white/15 px-3.5 py-2 text-xs font-semibold uppercase tracking-[0.12em] text-zinc-200 transition hover:border-white/35 hover:text-white"
            >
              <Trophy className="h-3.5 w-3.5 text-amber-400" />
              <span>Standings</span>
            </button>
          )}
          <button
            type="button"
            onClick={onReturnOpening}
            className="flex items-center gap-1.5 whitespace-nowrap rounded-sm border border-white/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-200 transition hover:border-white/35 hover:text-white"
          >
            <Home className="h-3.5 w-3.5" />
            <span>Main Menu</span>
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="flex items-center gap-1.5 whitespace-nowrap rounded-sm border border-white/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-200 transition hover:border-white/35 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
          {onProceedNext && proceedLabel && (
            <button
              type="button"
              onClick={onProceedNext}
              className="flex items-center gap-1.5 whitespace-nowrap rounded-sm bg-[#e10600] px-5 py-2 text-xs font-bold uppercase tracking-[0.16em] text-white transition hover:bg-[#ff1e14]"
            >
              <span>{proceedLabel}</span>
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
