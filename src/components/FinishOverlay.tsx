import { useMemo, useState } from 'react';
import { Activity, ChevronRight, Home, ListOrdered, RotateCcw, Trophy } from 'lucide-react';
import { formatLapMs } from '../game/engine';
import { F1_POINTS_TABLE } from '../game/storage';
import { LapRecord, SessionMode, StandingEntry, TIRE_SPECS } from '../game/types';

interface FinishOverlayProps {
  standings: StandingEntry[];
  lapHistory?: LapRecord[];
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

type FinishTab = 'classification' | 'summary' | 'charts';

export function FinishOverlay({
  standings,
  lapHistory = [],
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
  const [hoveredCarId, setHoveredCarId] = useState<string | null>(null);
  const player = standings.find((s) => s.isPlayer);
  const fastest = standings
    .filter((s) => s.bestLap > 0)
    .sort((a, b) => a.bestLap - b.bestLap)[0];

  const chartData = useMemo(() => {
    if (!lapHistory || lapHistory.length === 0) return null;
    const byCar = new Map<string, LapRecord[]>();
    let maxLap = 1;
    let maxPos = Math.max(1, standings.length);
    let overallS1 = Infinity;
    let overallS2 = Infinity;
    let overallS3 = Infinity;

    for (const r of lapHistory) {
      if (r.lap > maxLap) maxLap = r.lap;
      if (r.position > maxPos) maxPos = r.position;
      if (r.sector1Ms > 0 && r.sector1Ms < overallS1) overallS1 = r.sector1Ms;
      if (r.sector2Ms > 0 && r.sector2Ms < overallS2) overallS2 = r.sector2Ms;
      if (r.sector3Ms > 0 && r.sector3Ms < overallS3) overallS3 = r.sector3Ms;
      let list = byCar.get(r.carId);
      if (!list) {
        list = [];
        byCar.set(r.carId, list);
      }
      list.push(r);
    }
    byCar.forEach((list) => list.sort((a, b) => a.lap - b.lap));

    const sectorRows = standings.slice(0, 12).map((s) => {
      const laps = byCar.get(s.id) ?? [];
      let bestS1 = Infinity;
      let bestS2 = Infinity;
      let bestS3 = Infinity;
      for (const l of laps) {
        if (l.sector1Ms > 0 && l.sector1Ms < bestS1) bestS1 = l.sector1Ms;
        if (l.sector2Ms > 0 && l.sector2Ms < bestS2) bestS2 = l.sector2Ms;
        if (l.sector3Ms > 0 && l.sector3Ms < bestS3) bestS3 = l.sector3Ms;
      }
      const hasAll = bestS1 < Infinity && bestS2 < Infinity && bestS3 < Infinity;
      return {
        standing: s,
        bestS1: bestS1 < Infinity ? bestS1 : 0,
        bestS2: bestS2 < Infinity ? bestS2 : 0,
        bestS3: bestS3 < Infinity ? bestS3 : 0,
        theoreticalMs: hasAll ? bestS1 + bestS2 + bestS3 : 0,
      };
    });

    return {
      byCar,
      maxLap,
      maxPos,
      overallS1: overallS1 < Infinity ? overallS1 : 0,
      overallS2: overallS2 < Infinity ? overallS2 : 0,
      overallS3: overallS3 < Infinity ? overallS3 : 0,
      sectorRows,
    };
  }, [lapHistory, standings]);

  const isQualifying = sessionMode === 'qualifying';
  const isPractice = sessionMode === 'practice';

  const headerTag = isQualifying
    ? 'Qualifying Results'
    : isPractice
      ? 'Practice Results'
      : 'Race Finished';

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
    <div
      data-ui-scope="true"
      data-ui-priority="45"
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/78 p-4"
    >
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
            className={`ui-enter-left ui-stagger-1 flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
              tab === 'classification'
                ? 'border-[#e10600] text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <ListOrdered className="h-3.5 w-3.5" />
            <span>Results</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('summary')}
            className={`ui-enter-left ui-stagger-2 flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
              tab === 'summary'
                ? 'border-[#e10600] text-white'
                : 'border-transparent text-zinc-400 hover:text-zinc-200'
            }`}
          >
            <Trophy className="h-3.5 w-3.5" />
            <span>Summary</span>
          </button>
          {chartData && (
            <button
              type="button"
              onClick={() => setTab('charts')}
              className={`ui-enter-left ui-stagger-3 flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
                tab === 'charts'
                  ? 'border-[#e10600] text-white'
                  : 'border-transparent text-zinc-400 hover:text-zinc-200'
              }`}
            >
              <Activity className="h-3.5 w-3.5" />
              <span>Charts</span>
            </button>
          )}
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
                    <th className="py-2 pr-2 text-right">Points</th>
                  ) : (
                    <th className="py-2 pr-2 text-right">Penalty</th>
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
                  {isQualifying ? 'Locked for race start' : 'Penalties & warnings'}
                </div>
              </div>
            </div>
          )}

          {tab === 'charts' && chartData && (
            <div className="space-y-5">
              {/* Position-Change Bump Chart (Pure SVG) */}
              <div className="rounded-sm border border-white/10 bg-white/[0.02] p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
                    Position Progression (Hover line to highlight)
                  </span>
                  <span className="text-[10px] text-zinc-500">
                    Dots mark pit-stop laps
                  </span>
                </div>
                <svg viewBox="0 0 800 320" className="w-full">
                  {/* Horizontal position grid lines */}
                  {Array.from({ length: Math.min(5, chartData.maxPos) }).map((_, i) => {
                    const posVal = Math.max(1, Math.round(1 + (i * (chartData.maxPos - 1)) / Math.max(1, Math.min(4, chartData.maxPos - 1))));
                    const y = 20 + ((posVal - 1) / Math.max(1, chartData.maxPos - 1)) * 270;
                    return (
                      <g key={posVal}>
                        <line x1={42} y1={y} x2={780} y2={y} stroke="rgba(255,255,255,0.08)" strokeDasharray="3 4" />
                        <text x={32} y={y + 4} textAnchor="end" fontSize={10} fill="#71717a" fontFamily="monospace">
                          P{posVal}
                        </text>
                      </g>
                    );
                  })}
                  {/* Lap X labels */}
                  {Array.from({ length: chartData.maxLap }).map((_, idx) => {
                    const lap = idx + 1;
                    const x =
                      chartData.maxLap <= 1
                        ? 410
                        : 42 + ((lap - 1) / (chartData.maxLap - 1)) * 738;
                    return (
                      <text key={lap} x={x} y={310} textAnchor="middle" fontSize={10} fill="#71717a" fontFamily="monospace">
                        L{lap}
                      </text>
                    );
                  })}
                  {/* Driver polylines */}
                  {standings.map((s) => {
                    const laps = chartData.byCar.get(s.id);
                    if (!laps || laps.length === 0) return null;
                    const pts = laps
                      .map((r) => {
                        const x =
                          chartData.maxLap <= 1
                            ? 410
                            : 42 + ((r.lap - 1) / (chartData.maxLap - 1)) * 738;
                        const y = 20 + ((r.position - 1) / Math.max(1, chartData.maxPos - 1)) * 270;
                        return `${x.toFixed(1)},${y.toFixed(1)}`;
                      })
                      .join(' ');
                    const isActive = hoveredCarId === s.id || (s.isPlayer && hoveredCarId === null);
                    return (
                      <g
                        key={s.id}
                        onMouseEnter={() => setHoveredCarId(s.id)}
                        onMouseLeave={() => setHoveredCarId(null)}
                        className="cursor-pointer"
                      >
                        <polyline
                          fill="none"
                          stroke={s.teamColor}
                          strokeWidth={isActive ? 3.5 : 1.75}
                          strokeOpacity={isActive ? 1 : 0.35}
                          strokeLinejoin="round"
                          strokeLinecap="round"
                          points={pts}
                        />
                        {laps
                          .filter((r) => r.pitted)
                          .map((r) => {
                            const x =
                              chartData.maxLap <= 1
                                ? 410
                                : 42 + ((r.lap - 1) / (chartData.maxLap - 1)) * 738;
                            const y = 20 + ((r.position - 1) / Math.max(1, chartData.maxPos - 1)) * 270;
                            return (
                              <circle
                                key={`${s.id}-${r.lap}`}
                                cx={x}
                                cy={y}
                                r={isActive ? 4.5 : 3.2}
                                fill={TIRE_SPECS[r.tire].color}
                                stroke="#0b0e14"
                                strokeWidth={1.2}
                              />
                            );
                          })}
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Sector Splits & Theoretical Best Lap Table */}
              <div className="rounded-sm border border-white/10 bg-white/[0.02] p-3">
                <div className="mb-2 flex items-center justify-between text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
                  <span>Sector Times &amp; Ideal Lap</span>
                  <span className="flex items-center gap-3 text-[9px]">
                    <span className="text-[#a855f7]">■ Overall Best</span>
                    <span className="text-[#22c55e]">■ Personal Best</span>
                  </span>
                </div>
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 text-[10px] uppercase tracking-[0.12em] text-zinc-400">
                    <tr>
                      <th className="py-1.5 pl-1">Driver</th>
                      <th className="py-1.5 text-right">Best S1</th>
                      <th className="py-1.5 text-right">Best S2</th>
                      <th className="py-1.5 text-right">Best S3</th>
                      <th className="py-1.5 pr-1 text-right">Ideal Best</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 font-mono-num">
                    {chartData.sectorRows.map(({ standing: s, bestS1, bestS2, bestS3, theoreticalMs }) => (
                      <tr key={s.id} className={s.isPlayer ? 'bg-[#e10600]/14 text-white' : 'text-zinc-300'}>
                        <td className="py-1.5 pl-1 font-sans">
                          <span className="mr-2 inline-block h-2.5 w-1" style={{ backgroundColor: s.teamColor }} />
                          {s.code}
                        </td>
                        <td className={`py-1.5 text-right ${bestS1 > 0 && bestS1 === chartData.overallS1 ? 'font-bold text-[#a855f7]' : bestS1 > 0 ? 'text-[#22c55e]' : 'text-zinc-600'}`}>
                          {bestS1 > 0 ? (bestS1 / 1000).toFixed(3) : '—'}
                        </td>
                        <td className={`py-1.5 text-right ${bestS2 > 0 && bestS2 === chartData.overallS2 ? 'font-bold text-[#a855f7]' : bestS2 > 0 ? 'text-[#22c55e]' : 'text-zinc-600'}`}>
                          {bestS2 > 0 ? (bestS2 / 1000).toFixed(3) : '—'}
                        </td>
                        <td className={`py-1.5 text-right ${bestS3 > 0 && bestS3 === chartData.overallS3 ? 'font-bold text-[#a855f7]' : bestS3 > 0 ? 'text-[#22c55e]' : 'text-zinc-600'}`}>
                          {bestS3 > 0 ? (bestS3 / 1000).toFixed(3) : '—'}
                        </td>
                        <td className="py-1.5 pr-1 text-right font-semibold text-zinc-100">
                          {theoreticalMs > 0 ? formatLapMs(theoreticalMs) : '—'}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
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
            data-ui-back="true"
            onClick={onReturnOpening}
            className="ui-enter-right ui-stagger-1 flex items-center gap-1.5 whitespace-nowrap rounded-sm border border-white/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-200 transition hover:border-white/35 hover:text-white"
          >
            <Home className="h-3.5 w-3.5" />
            <span>Main Menu</span>
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="ui-enter-right ui-stagger-2 flex items-center gap-1.5 whitespace-nowrap rounded-sm border border-white/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-200 transition hover:border-white/35 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Race Again</span>
          </button>
          {onProceedNext && proceedLabel && (
            <button
              type="button"
              data-ui-autofocus="true"
              onClick={onProceedNext}
              className="ui-enter-right ui-stagger-3 flex items-center gap-1.5 whitespace-nowrap rounded-sm bg-[#e10600] px-5 py-2 text-xs font-bold uppercase tracking-[0.16em] text-white transition hover:bg-[#ff1e14]"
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
