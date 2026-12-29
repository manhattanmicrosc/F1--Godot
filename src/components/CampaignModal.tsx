import { useState } from 'react';
import {
  Calendar,
  Check,
  ChevronRight,
  Flag,
  Lock,
  Play,
  RotateCcw,
  Timer,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { formatLapMs } from '../game/engine';
import {
  CAMPAIGN_CALENDAR,
  F1_POINTS_TABLE,
  getCurrentCampaignStage,
  PRACTICE_DAYS_PER_WEEKEND,
  PRACTICE_LAPS_PER_DAY,
} from '../game/storage';
import { F1_TEAMS } from '../game/teams';
import { getTrackById, TRACKS } from '../game/tracks';
import {
  AIDifficulty,
  CampaignState,
  RaceLengthOption,
  SessionMode,
} from '../game/types';

interface CampaignModalProps {
  campaign: CampaignState | null;
  defaultTeamId: string;
  defaultDriverIndex: 0 | 1;
  onStartNewCampaign: (
    teamId: string,
    driverIndex: 0 | 1,
    aiDifficulty: AIDifficulty,
    raceLaps: RaceLengthOption
  ) => void;
  onLaunchSession: (sessionMode: SessionMode) => void;
  onAdvanceRound: () => void;
  onResetCampaign: () => void;
  onClose: () => void;
}

type CampaignTab = 'weekend' | 'calendar' | 'drivers' | 'constructors';

export function CampaignModal({
  campaign,
  defaultTeamId,
  defaultDriverIndex,
  onStartNewCampaign,
  onLaunchSession,
  onAdvanceRound,
  onResetCampaign,
  onClose,
}: CampaignModalProps) {
  const [tab, setTab] = useState<CampaignTab>('weekend');
  const [newTeamId, setNewTeamId] = useState(defaultTeamId);
  const [newDriverIdx, setNewDriverIdx] = useState<0 | 1>(defaultDriverIndex);
  const [newDiff, setNewDiff] = useState<AIDifficulty>('pro');
  const [newLaps, setNewLaps] = useState<RaceLengthOption>(5);

  if (!campaign) {
    const pickedTeam = F1_TEAMS.find((t) => t.id === newTeamId) ?? F1_TEAMS[0];
    return (
      <div
        data-ui-scope="true"
        data-ui-priority="55"
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-4"
      >
        <div className="ui-enter-left flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-sm border border-white/15 bg-[#0b0e14] text-zinc-100 shadow-2xl">
          <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
            <div className="ui-enter-left ui-stagger-0">
              <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#e10600]">
                2026 World Championship · {TRACKS.length} Auto-Shuffled Rounds
              </div>
              <h2 className="font-display text-3xl font-bold uppercase tracking-wide text-white">
                Start New Season
              </h2>
            </div>
            <button
              type="button"
              data-ui-back="true"
              onClick={onClose}
              className="ui-enter-right ui-stagger-1 rounded-sm border border-white/12 p-1.5 text-zinc-400 hover:border-white/35 hover:text-white"
              aria-label="Close campaign"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="f1-scroll flex-1 space-y-5 overflow-y-auto p-6">
            <div>
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
                <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
                  Select Constructor ({F1_TEAMS.length} Teams · Locked All Season)
                </div>
                <div className="text-[10px] font-semibold uppercase tracking-[0.12em] text-amber-300/90">
                  5×5-Lap Practice · Qualifying · Grand Prix
                </div>
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {F1_TEAMS.map((t) => {
                  const active = t.id === newTeamId;
                  return (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setNewTeamId(t.id)}
                      className={`rounded-sm border px-3 py-2 text-left transition ${
                        active
                          ? 'border-[#e10600] bg-[#e10600]/12 text-white'
                          : 'border-white/10 bg-white/[0.02] text-zinc-300 hover:border-white/30'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className="h-3.5 w-1 shrink-0"
                          style={{
                            backgroundColor:
                              t.primaryColor === '#161b18' ? t.secondaryColor : t.primaryColor,
                          }}
                        />
                        <span className="truncate font-display text-base font-bold uppercase">
                          {t.shortName}
                        </span>
                      </div>
                      <div className="font-mono-num mt-0.5 text-[10px] text-zinc-500">
                        Speed {Math.round(t.enginePower * 100)} · Grip {Math.round(t.aeroGrip * 100)}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
                  Driver Seat
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {pickedTeam.drivers.map((d, idx) => (
                    <button
                      key={d.code}
                      type="button"
                      onClick={() => setNewDriverIdx(idx as 0 | 1)}
                      className={`rounded-sm border px-3 py-2 text-left transition ${
                        newDriverIdx === idx
                          ? 'border-white/55 bg-white/12 text-white'
                          : 'border-white/10 text-zinc-400 hover:border-white/30'
                      }`}
                    >
                      <div className="text-xs font-semibold">{d.name}</div>
                      <div className="font-mono-num text-[10px] text-zinc-400">
                        #{d.number} · {d.code}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
                  AI Difficulty
                </div>
                <div className="grid grid-cols-4 gap-1.5">
                  {(['rookie', 'club', 'pro', 'legend'] as AIDifficulty[]).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => setNewDiff(d)}
                      className={`rounded-sm border py-2 text-[10px] font-bold uppercase tracking-wider transition ${
                        newDiff === d
                          ? 'border-[#e10600] bg-[#e10600]/20 text-white'
                          : 'border-white/10 text-zinc-400 hover:border-white/30'
                      }`}
                    >
                      {d}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div>
              <div className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
                Grand Prix Distance
              </div>
              <div className="grid grid-cols-4 gap-2">
                {([3, 5, 10, 15] as RaceLengthOption[]).map((l) => (
                  <button
                    key={l}
                    type="button"
                    onClick={() => setNewLaps(l)}
                    className={`rounded-sm border py-2 font-mono-num text-xs font-bold uppercase transition ${
                      newLaps === l
                        ? 'border-white/55 bg-white/12 text-white'
                        : 'border-white/10 text-zinc-400 hover:border-white/30'
                    }`}
                  >
                    {l} Laps
                  </button>
                ))}
              </div>
            </div>
          </div>

          <div className="ui-enter-right ui-stagger-2 flex items-center justify-end gap-2 border-t border-white/10 bg-black/35 px-6 py-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-sm border border-white/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-300 hover:border-white/35"
            >
              Cancel
            </button>
            <button
              type="button"
              data-ui-autofocus="true"
              onClick={() => onStartNewCampaign(newTeamId, newDriverIdx, newDiff, newLaps)}
              className="flex items-center gap-2 rounded-sm bg-[#e10600] px-5 py-2 text-xs font-bold uppercase tracking-[0.16em] text-white transition hover:bg-[#ff1e14]"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span>Begin Season</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const calendar = campaign.calendar?.length ? campaign.calendar : CAMPAIGN_CALENDAR;
  const cal = calendar[campaign.currentRound] ?? calendar[0];
  const track = getTrackById(cal.trackId);
  const currentRoundResult = campaign.roundResults.find(
    (r) => r.roundIndex === campaign.currentRound
  );
  const playerStanding = campaign.driverStandings.find((d) => d.isPlayer);
  const playerPos = playerStanding
    ? campaign.driverStandings.indexOf(playerStanding) + 1
    : null;
  const champion = campaign.driverStandings[0];
  const lockedTeam = F1_TEAMS.find((t) => t.id === campaign.teamId) ?? F1_TEAMS[0];
  const lockedDriver = lockedTeam.drivers[campaign.driverIndex] ?? lockedTeam.drivers[0];
  const practiceDaysDone = Math.max(
    0,
    Math.min(PRACTICE_DAYS_PER_WEEKEND, campaign.practiceDaysCompleted ?? 0)
  );
  const currentStage = getCurrentCampaignStage(campaign);
  const activeDay = campaign.weekendDay ?? 1;

  return (
    <div
      data-ui-scope="true"
      data-ui-priority="55"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/72 p-4"
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col overflow-hidden rounded-sm border border-white/15 bg-[#0b0e14] text-zinc-100 shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-6 py-4">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#e10600]">
              {campaign.seasonComplete
                ? `${campaign.seasonYear} Season Complete`
                : `Round ${campaign.currentRound + 1} of ${calendar.length} · Day ${activeDay}/7 · ${campaign.aiDifficulty.toUpperCase()} AI`}
            </div>
            <h2 className="font-display text-3xl font-bold uppercase tracking-wide text-white">
              {campaign.seasonComplete ? `${champion?.name ?? 'Champion'} Wins Title` : cal.gpName}
            </h2>
          </div>
          <div className="flex items-center gap-4">
            {playerStanding && (
              <div className="text-right">
                <div className="text-[9px] uppercase tracking-[0.16em] text-zinc-400">
                  Championship
                </div>
                <div className="font-mono-num text-base font-bold text-white">
                  P{playerPos} · {playerStanding.points} pts
                </div>
              </div>
            )}
            <button
              type="button"
              data-ui-back="true"
              onClick={onClose}
              className="ui-enter-right ui-stagger-1 rounded-sm border border-white/12 p-1.5 text-zinc-400 hover:border-white/35 hover:text-white"
              aria-label="Close campaign"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="flex border-b border-white/10 bg-black/30 px-4">
          {[
            { id: 'weekend' as const, label: 'Race Weekend', icon: Flag },
            { id: 'calendar' as const, label: 'Calendar', icon: Calendar },
            { id: 'drivers' as const, label: 'Drivers', icon: Users },
            { id: 'constructors' as const, label: 'Constructors', icon: Trophy },
          ].map((item, tabIdx) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`ui-enter-left ui-stagger-${tabIdx + 1} flex items-center gap-2 whitespace-nowrap border-b-2 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-[0.12em] transition ${
                  active
                    ? 'border-[#e10600] text-white'
                    : 'border-transparent text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Body */}
        <div className="f1-scroll flex-1 overflow-y-auto p-6">
          {tab === 'weekend' && (
            <div className="space-y-5">
              <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-4">
                <div>
                  <div className="text-[10px] font-semibold uppercase tracking-[0.16em] text-zinc-400">
                    {track.location} · {cal.country}
                  </div>
                  <div className="font-display text-2xl font-bold uppercase text-white">
                    {track.name}
                  </div>
                  <div className="mt-1 text-xs text-zinc-400">
                    {(track.lengthMeters / 1000).toFixed(2)} km · {track.downforceLevel} Downforce ·{' '}
                    {campaign.raceLaps} Laps GP · Points: {F1_POINTS_TABLE.slice(0, 6).join('-')}...
                  </div>
                </div>
                {campaign.playerGridPos && !currentRoundResult && (
                  <div className="rounded-sm border border-emerald-400/40 bg-emerald-500/10 px-3 py-1.5 text-right">
                    <div className="text-[9px] font-bold uppercase tracking-[0.14em] text-emerald-300">
                      Starting Grid
                    </div>
                    <div className="font-mono-num font-display text-2xl font-bold leading-none text-white">
                      P{campaign.playerGridPos}
                    </div>
                  </div>
                )}
              </div>

              {/* Post-R5 Relegation & Promotion Event Summary */}
              {campaign.relegationHistory && campaign.relegationHistory.length > 0 && (() => {
                const lastCut = campaign.relegationHistory[campaign.relegationHistory.length - 1];
                const droppedNames = lastCut.droppedTeamIds.map(
                  (id) => F1_TEAMS.find((t) => t.id === id)?.shortName ?? id
                );
                const promotedNames = lastCut.promotedTeamIds.map(
                  (id) => F1_TEAMS.find((t) => t.id === id)?.shortName ?? id
                );
                const reassignedName = lastCut.playerReassignedToTeamId
                  ? F1_TEAMS.find((t) => t.id === lastCut.playerReassignedToTeamId)?.shortName
                  : null;
                return (
                  <div className="rounded-sm border border-amber-400/45 bg-amber-500/[0.08] px-4 py-3 text-xs">
                    <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-amber-300">
                      Grid Shakeup After Round {lastCut.afterRound}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-zinc-200">
                      <span>
                        <strong className="text-red-300">Dropped:</strong> {droppedNames.join(', ')}
                      </span>
                      <span>
                        <strong className="text-emerald-300">Promoted:</strong> {promotedNames.join(', ')}
                      </span>
                    </div>
                    {reassignedName && (
                      <div className="mt-1 text-[11px] font-semibold text-white">
                        Your former team was relegated — you signed with {reassignedName} to continue the season.
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Locked Season Contract Banner */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-sm border border-white/12 bg-white/[0.03] px-4 py-2.5">
                <div className="flex items-center gap-2.5">
                  <Lock className="h-3.5 w-3.5 text-amber-300" />
                  <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-400">
                    Locked for Season
                  </span>
                  <span
                    className="h-3 w-1 rounded-[1px]"
                    style={{
                      backgroundColor:
                        lockedTeam.primaryColor === '#161b18'
                          ? lockedTeam.secondaryColor
                          : lockedTeam.primaryColor,
                    }}
                  />
                  <span className="text-xs font-semibold text-white">
                    {lockedTeam.name} · #{lockedDriver.number} {lockedDriver.name}
                  </span>
                </div>
                <div className="text-[10px] font-semibold uppercase tracking-[0.14em] text-zinc-400">
                  Sequential Weekend · No Skipping
                </div>
              </div>

              {/* 7-Day Mandatory F1 Weekend Progression */}
              <div className="space-y-2">
                <div className="flex items-center justify-between text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-400">
                  <span>Mandatory 7-Day Schedule</span>
                  <span className="font-mono-num text-zinc-300">
                    Practice {practiceDaysDone}/{PRACTICE_DAYS_PER_WEEKEND} Days ·{' '}
                    {PRACTICE_LAPS_PER_DAY} Laps Each
                  </span>
                </div>

                {/* Days 1-5: Compulsory Practice */}
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                  {Array.from({ length: PRACTICE_DAYS_PER_WEEKEND }, (_, idx) => {
                    const dayNum = idx + 1;
                    const done = practiceDaysDone >= dayNum || Boolean(currentRoundResult);
                    const isActive =
                      !done &&
                      currentStage === 'practice' &&
                      practiceDaysDone === idx;
                    return (
                      <div
                        key={dayNum}
                        className={`rounded-sm border p-3 transition ${
                          done
                            ? 'border-emerald-400/35 bg-emerald-500/[0.06]'
                            : isActive
                              ? 'border-[#e10600]/80 bg-[#e10600]/[0.12]'
                              : 'border-white/10 bg-black/25 opacity-60'
                        }`}
                      >
                        <div className="flex items-center justify-between">
                          <span className="font-mono-num text-[10px] font-bold uppercase tracking-wider text-zinc-300">
                            Day {dayNum}
                          </span>
                          {done ? (
                            <Check className="h-3.5 w-3.5 text-emerald-400" />
                          ) : !isActive ? (
                            <Lock className="h-3 w-3 text-zinc-500" />
                          ) : (
                            <Timer className="h-3.5 w-3.5 text-[#ff4d45]" />
                          )}
                        </div>
                        <div className="mt-1 font-display text-lg font-bold uppercase leading-none text-white">
                          FP{dayNum}
                        </div>
                        <div className="font-mono-num mt-1 text-[10px] text-zinc-400">
                          {PRACTICE_LAPS_PER_DAY} Laps
                        </div>
                        {done ? (
                          <div className="mt-2 text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                            Completed
                          </div>
                        ) : isActive ? (
                          <button
                            type="button"
                            data-ui-autofocus="true"
                            onClick={() => onLaunchSession('practice')}
                            className="mt-2.5 flex w-full items-center justify-center gap-1 rounded-sm bg-[#e10600] py-1.5 text-[10px] font-bold uppercase tracking-wider text-white transition hover:bg-[#ff1e14]"
                          >
                            <Play className="h-3 w-3 fill-current" />
                            <span>Start</span>
                          </button>
                        ) : (
                          <div className="mt-2 text-[9px] font-bold uppercase tracking-wider text-zinc-500">
                            Locked
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Day 6: Qualifying & Day 7: Grand Prix */}
                <div className="grid grid-cols-1 gap-3 pt-1 sm:grid-cols-2">
                  {/* Day 6: Qualifying */}
                  <div
                    className={`flex flex-col justify-between rounded-sm border p-4 ${
                      campaign.qualifyingDone || currentRoundResult
                        ? 'border-emerald-400/35 bg-emerald-500/[0.06]'
                        : currentStage === 'qualifying'
                          ? 'border-amber-400/75 bg-amber-500/[0.1]'
                          : 'border-white/10 bg-black/25 opacity-60'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-amber-300">
                          Day 6 · Qualifying
                        </span>
                        {campaign.qualifyingDone || currentRoundResult ? (
                          <Check className="h-4 w-4 text-emerald-400" />
                        ) : currentStage !== 'qualifying' ? (
                          <Lock className="h-3.5 w-3.5 text-zinc-500" />
                        ) : null}
                      </div>
                      <h3 className="mt-1 font-display text-2xl font-bold uppercase text-white">
                        Qualifying Shootout
                      </h3>
                      <p className="mt-1 text-xs text-zinc-400">
                        {campaign.qualifyingDone && campaign.playerGridPos
                          ? `Grid slot locked at P${campaign.playerGridPos} for the Grand Prix.`
                          : currentStage === 'qualifying'
                            ? 'All 5 practice days complete. Lock your starting grid position.'
                            : 'Complete all 5 compulsory 5-lap practice days to unlock.'}
                      </p>
                    </div>
                    {currentStage === 'qualifying' ? (
                      <button
                        type="button"
                        data-ui-autofocus="true"
                        onClick={() => onLaunchSession('qualifying')}
                        className="mt-4 flex items-center justify-center gap-1.5 rounded-sm bg-amber-500 py-2 text-[11px] font-bold uppercase tracking-[0.14em] text-black transition hover:bg-amber-400"
                      >
                        <Timer className="h-3.5 w-3.5" />
                        <span>Start Qualifying</span>
                      </button>
                    ) : (
                      <div className="mt-4 rounded-sm border border-white/10 bg-black/30 py-2 text-center text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                        {campaign.qualifyingDone || currentRoundResult
                          ? `Locked · P${campaign.playerGridPos ?? '—'}`
                          : 'Locked Until Day 6'}
                      </div>
                    )}
                  </div>

                  {/* Day 7: Grand Prix */}
                  <div
                    className={`flex flex-col justify-between rounded-sm border p-4 ${
                      currentRoundResult
                        ? 'border-emerald-400/35 bg-emerald-500/[0.06]'
                        : currentStage === 'race'
                          ? 'border-[#e10600]/80 bg-[#e10600]/[0.12]'
                          : 'border-white/10 bg-black/25 opacity-60'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#ff4d45]">
                          Day 7 · Race Day
                        </span>
                        {currentRoundResult ? (
                          <Check className="h-4 w-4 text-emerald-400" />
                        ) : currentStage !== 'race' ? (
                          <Lock className="h-3.5 w-3.5 text-zinc-500" />
                        ) : null}
                      </div>
                      <h3 className="mt-1 font-display text-2xl font-bold uppercase text-white">
                        Grand Prix
                      </h3>
                      <p className="mt-1 text-xs text-zinc-400">
                        {campaign.raceLaps}-lap championship race with pit stops and points.
                        {currentStage !== 'race' && !currentRoundResult
                          ? ' Unlocks after Qualifying.'
                          : ''}
                      </p>
                    </div>
                    {currentRoundResult && !campaign.seasonComplete ? (
                      <button
                        type="button"
                        data-ui-autofocus="true"
                        onClick={onAdvanceRound}
                        className="mt-4 flex items-center justify-center gap-1.5 rounded-sm bg-emerald-600 py-2 text-[11px] font-bold uppercase tracking-[0.14em] text-white transition hover:bg-emerald-500"
                      >
                        <span>Next Round (Day 1)</span>
                        <ChevronRight className="h-3.5 w-3.5" />
                      </button>
                    ) : currentStage === 'race' ? (
                      <button
                        type="button"
                        data-ui-autofocus="true"
                        onClick={() => onLaunchSession('race')}
                        className="mt-4 flex items-center justify-center gap-1.5 rounded-sm bg-[#e10600] py-2 text-[11px] font-bold uppercase tracking-[0.14em] text-white transition hover:bg-[#ff1e14]"
                      >
                        <Play className="h-3.5 w-3.5 fill-current" />
                        <span>Race from P{campaign.playerGridPos ?? 12}</span>
                      </button>
                    ) : (
                      <div className="mt-4 rounded-sm border border-white/10 bg-black/30 py-2 text-center text-[10px] font-bold uppercase tracking-[0.14em] text-zinc-400">
                        {campaign.seasonComplete ? 'Season Complete' : 'Locked Until Day 7'}
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {currentRoundResult && (
                <div className="rounded-sm border border-white/10 bg-black/25 p-4">
                  <div className="mb-2 text-[10px] font-bold uppercase tracking-[0.16em] text-zinc-400">
                    Round {campaign.currentRound + 1} Podium & Result
                  </div>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                    {currentRoundResult.classification.slice(0, 3).map((r) => (
                      <div
                        key={r.id}
                        className="flex items-center justify-between rounded-sm border border-white/10 bg-white/[0.03] px-3 py-2"
                      >
                        <div className="flex items-center gap-2">
                          <span className="font-mono-num text-sm font-bold text-amber-300">
                            P{r.position}
                          </span>
                          <span className="text-xs font-semibold text-white">{r.name}</span>
                        </div>
                        <span className="font-mono-num text-[11px] font-bold text-zinc-300">
                          +{r.points}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'calendar' && (
            <div className="space-y-2">
              {calendar.map((round, idx) => {
                const tr = getTrackById(round.trackId);
                const res = campaign.roundResults.find((r) => r.roundIndex === idx);
                const isCur = idx === campaign.currentRound;
                const winner = res?.classification[0];
                const playerRes = res?.classification.find((c) => c.isPlayer);
                return (
                  <div
                    key={round.trackId}
                    className={`flex items-center justify-between rounded-sm border px-4 py-3 ${
                      isCur
                        ? 'border-[#e10600]/65 bg-[#e10600]/10'
                        : res
                        ? 'border-white/10 bg-white/[0.02]'
                        : 'border-white/8 bg-black/20 opacity-80'
                    }`}
                  >
                    <div className="flex items-center gap-4">
                      <div className="font-mono-num text-xs font-bold text-zinc-400">
                        R{String(round.round).padStart(2, '0')}
                      </div>
                      <div>
                        <div className="font-display text-lg font-bold uppercase leading-tight text-white">
                          {round.gpName}
                        </div>
                        <div className="text-[11px] text-zinc-400">
                          {tr.name} · {round.country}
                        </div>
                      </div>
                    </div>
                    <div className="text-right font-mono-num text-xs">
                      {res ? (
                        <div>
                          <div className="font-bold text-white">WIN: {winner?.code}</div>
                          <div className="text-[10px] text-emerald-300">
                            You: P{playerRes?.position} (+{playerRes?.points})
                          </div>
                        </div>
                      ) : isCur ? (
                        <span className="text-[11px] font-bold uppercase tracking-wider text-[#ff5a52]">
                          Active
                        </span>
                      ) : (
                        <span className="text-[11px] text-zinc-500">Upcoming</span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {tab === 'drivers' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 rounded-sm border border-white/10 bg-black/30 px-3 py-2 text-[10px]">
                <span className="font-bold uppercase tracking-[0.14em] text-zinc-400">
                  Points:
                </span>
                {F1_POINTS_TABLE.map((pts, i) => (
                  <span key={i} className="font-mono-num text-zinc-200">
                    <span className="text-zinc-500">P{i + 1}:</span>
                    <span className="font-semibold text-white">{pts}</span>
                  </span>
                ))}
                <span className="font-mono-num text-purple-300 font-semibold">
                  Fastest Lap: +1 (Top 10)
                </span>
              </div>
              <div className="f1-scroll overflow-x-auto rounded-sm border border-white/10 bg-black/20">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead className="border-b border-white/10 bg-black/35 text-[9px] uppercase tracking-[0.13em] text-zinc-400">
                    <tr>
                      <th className="py-2 pl-2.5">Pos</th>
                      <th className="py-2">Driver</th>
                      <th className="py-2">Team</th>
                      {calendar.map((rnd) => (
                        <th key={rnd.round} className="px-1 py-2 text-center">
                          R{rnd.round}
                        </th>
                      ))}
                      <th className="px-1.5 py-2 text-center">Wins</th>
                      <th className="px-1.5 py-2 text-center">Podiums</th>
                      <th className="px-1.5 py-2 text-center">Fast</th>
                      <th className="px-1.5 py-2 text-right">Gap</th>
                      <th className="py-2 pr-2.5 text-right">Pts</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 font-mono-num">
                    {campaign.driverStandings.map((d, idx) => {
                      const leaderPts = campaign.driverStandings[0]?.points ?? 0;
                      const gap = idx === 0 ? '—' : `-${leaderPts - d.points}`;
                      return (
                        <tr
                          key={d.id}
                          className={
                            d.isPlayer
                              ? 'bg-[#e10600]/16 font-semibold text-white'
                              : 'text-zinc-300 hover:bg-white/[0.02]'
                          }
                        >
                          <td className="py-2 pl-2.5 font-bold">{idx + 1}</td>
                          <td className="whitespace-nowrap py-2 font-sans">
                            <span
                              className="mr-2 inline-block h-2.5 w-1"
                              style={{ backgroundColor: d.teamColor }}
                            />
                            {d.name}
                          </td>
                          <td className="whitespace-nowrap py-2 font-sans text-zinc-400">
                            {d.teamShort}
                          </td>
                          {calendar.map((rnd, rIdx) => {
                            const rRes = campaign.roundResults.find(
                              (rr) => rr.roundIndex === rIdx
                            );
                            const entry = rRes?.classification.find((c) => c.id === d.id);
                            return (
                              <td
                                key={rnd.round}
                                className={`px-1 py-2 text-center text-[10px] ${
                                  !entry
                                    ? 'text-zinc-700'
                                    : entry.points >= 25
                                      ? 'font-bold text-amber-300'
                                      : entry.points > 0
                                        ? 'text-emerald-300'
                                        : 'text-zinc-500'
                                }`}
                              >
                                {entry ? entry.points : '·'}
                              </td>
                            );
                          })}
                          <td className="px-1.5 py-2 text-center">{d.wins}</td>
                          <td className="px-1.5 py-2 text-center">{d.podiums}</td>
                          <td className="px-1.5 py-2 text-center text-purple-300">
                            {d.fastestLaps}
                          </td>
                          <td className="px-1.5 py-2 text-right text-zinc-400">{gap}</td>
                          <td className="py-2 pr-2.5 text-right font-bold text-white">
                            {d.points}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'constructors' && (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 rounded-sm border border-white/10 bg-black/30 px-3 py-2 text-[10px] text-zinc-400">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <span className="font-bold uppercase tracking-[0.14em] text-zinc-200">
                    20-Team Championship
                  </span>
                  <span>
                    {campaign.activeTeamIds?.length ?? 10} Active ({(campaign.activeTeamIds?.length ?? 10) * 2} cars) · Bottom 3 replaced every 5 GP
                  </span>
                </div>
                {campaign.roundResults.length < calendar.length - 1 && (() => {
                  const completed = campaign.roundResults.length;
                  const nextCutRound = (Math.floor(completed / 5) + 1) * 5;
                  const remaining = nextCutRound - completed;
                  if (nextCutRound >= calendar.length) return null;
                  return (
                    <span className="font-bold uppercase tracking-[0.14em] text-red-300">
                      Team swap after R{nextCutRound} ({remaining} {remaining === 1 ? 'race' : 'races'})
                    </span>
                  );
                })()}
              </div>

              {campaign.relegationHistory && campaign.relegationHistory.length > 0 && (() => {
                const lastCut = campaign.relegationHistory[campaign.relegationHistory.length - 1];
                const droppedNames = lastCut.droppedTeamIds.map(
                  (id) => F1_TEAMS.find((t) => t.id === id)?.shortName ?? id
                );
                const promotedNames = lastCut.promotedTeamIds.map(
                  (id) => F1_TEAMS.find((t) => t.id === id)?.shortName ?? id
                );
                return (
                  <div className="rounded-sm border border-amber-400/40 bg-amber-500/[0.08] px-3 py-2 text-[11px] text-zinc-200">
                    <strong className="uppercase tracking-wider text-amber-300">R{lastCut.afterRound} Swap:</strong>{' '}
                    Dropped <span className="text-red-300">{droppedNames.join(', ')}</span> · Promoted{' '}
                    <span className="text-emerald-300">{promotedNames.join(', ')}</span>
                  </div>
                );
              })()}

              <div className="f1-scroll overflow-x-auto rounded-sm border border-white/10 bg-black/20">
                <table className="w-full min-w-[680px] text-left text-xs">
                  <thead className="border-b border-white/10 bg-black/35 text-[9px] uppercase tracking-[0.13em] text-zinc-400">
                    <tr>
                      <th className="py-2 pl-2.5">Pos</th>
                      <th className="py-2">Constructor</th>
                      <th className="px-2 py-2 text-center">Status</th>
                      {calendar.map((rnd) => (
                        <th key={rnd.round} className="px-1 py-2 text-center">
                          R{rnd.round}
                        </th>
                      ))}
                      <th className="px-2 py-2 text-center">Wins</th>
                      <th className="px-2 py-2 text-right">Gap</th>
                      <th className="py-2 pr-2.5 text-right">Points</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/5 font-mono-num">
                    {(() => {
                      const activeIds = campaign.activeTeamIds ?? [];
                      const activeRankedIds = campaign.constructorStandings
                        .filter((x) => activeIds.includes(x.teamId))
                        .map((x) => x.teamId);
                      const dropZoneSet =
                        campaign.roundResults.length < 5
                          ? new Set(activeRankedIds.slice(-3))
                          : new Set<string>();
                      const sorted = [...campaign.constructorStandings].sort((a, b) => {
                        const rank = (s?: string) => (s === 'active' ? 0 : s === 'reserve' ? 1 : 2);
                        const rd = rank(a.status) - rank(b.status);
                        if (rd !== 0) return rd;
                        return b.points - a.points || b.wins - a.wins;
                      });
                      const leaderPts = sorted[0]?.points ?? 0;
                      return sorted.map((c, idx) => {
                        const gap = idx === 0 ? '—' : `-${leaderPts - c.points}`;
                        const isDropZone = dropZoneSet.has(c.teamId);
                        const isDropped = c.status === 'dropped';
                        const isReserve = c.status === 'reserve';
                        const isNew = c.status === 'active' && (c.joinedRound ?? 1) > 1;
                        return (
                          <tr
                            key={c.teamId}
                            className={
                              isDropped
                                ? 'bg-red-950/20 text-zinc-500'
                                : isReserve
                                  ? 'text-zinc-500 opacity-80'
                                  : isDropZone
                                    ? 'bg-red-500/[0.08] text-zinc-200 hover:bg-red-500/[0.12]'
                                    : 'text-zinc-200 hover:bg-white/[0.02]'
                            }
                          >
                            <td className="py-2.5 pl-2.5 font-bold">{idx + 1}</td>
                            <td className="whitespace-nowrap py-2.5 font-sans font-semibold text-white">
                              <span
                                className="mr-2 inline-block h-2.5 w-1"
                                style={{ backgroundColor: c.color }}
                              />
                              <span className={isDropped ? 'line-through text-zinc-400' : ''}>
                                {c.name}
                              </span>
                            </td>
                            <td className="px-2 py-2.5 text-center font-sans">
                              {isDropped ? (
                                <span className="rounded-sm bg-red-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-red-300">
                                  Out (R{c.droppedAfterRound ?? 5})
                                </span>
                              ) : isReserve ? (
                                <span className="rounded-sm bg-zinc-700/40 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-zinc-400">
                                  Reserve
                                </span>
                              ) : isDropZone ? (
                                <span className="rounded-sm bg-red-500/25 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-red-200">
                                  At Risk
                                </span>
                              ) : isNew ? (
                                <span className="rounded-sm bg-emerald-500/20 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-emerald-300">
                                  New (R{c.joinedRound})
                                </span>
                              ) : (
                                <span className="rounded-sm bg-white/8 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-zinc-300">
                                  Active
                                </span>
                              )}
                            </td>
                            {calendar.map((rnd, rIdx) => {
                              const rRes = campaign.roundResults.find(
                                (rr) => rr.roundIndex === rIdx
                              );
                              const teamEntries = rRes
                                ? rRes.classification.filter((e) => e.teamId === c.teamId)
                                : [];
                              const rPts =
                                teamEntries.length > 0
                                  ? teamEntries.reduce((sum, e) => sum + e.points, 0)
                                  : null;
                              return (
                                <td
                                  key={rnd.round}
                                  className={`px-1 py-2.5 text-center text-[10px] ${
                                    rPts === null
                                      ? 'text-zinc-700'
                                      : rPts > 0
                                        ? 'text-emerald-300'
                                        : 'text-zinc-500'
                                  }`}
                                >
                                  {rPts === null ? '·' : rPts}
                                </td>
                              );
                            })}
                            <td className="px-2 py-2.5 text-center">{c.wins}</td>
                            <td className="px-2 py-2.5 text-right text-zinc-400">{gap}</td>
                            <td className="py-2.5 pr-2.5 text-right font-bold text-white">
                              {c.points}
                            </td>
                          </tr>
                        );
                      });
                    })()}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between border-t border-white/10 bg-black/35 px-6 py-3.5">
          <button
            type="button"
            onClick={onResetCampaign}
            className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-[0.12em] text-zinc-400 hover:text-red-300"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>Reset Season</span>
          </button>
          <div className="flex items-center gap-2">
            {Object.keys(campaign.qualifyingBestLaps).length > 0 && playerStanding && (
              <span className="font-mono-num mr-2 hidden text-[11px] text-emerald-300 sm:inline">
                Best Qualifying: {formatLapMs(campaign.qualifyingBestLaps[playerStanding.id] ?? 0)}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-sm border border-white/15 px-4 py-2 text-xs font-semibold uppercase tracking-[0.14em] text-zinc-200 hover:border-white/35"
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
