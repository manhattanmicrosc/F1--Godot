import type { StandingEntry, TireCompound } from './types';

export interface WorkerCarInput {
  id: string;
  code: string;
  name: string;
  teamId: string;
  teamShort: string;
  teamColor: string;
  number: number;
  lap: number;
  totalProgress: number;
  bestLapTime: number;
  lastLapTime: number;
  penaltySec: number;
  pitStopCount: number;
  tire: TireCompound;
  isPlayer: boolean;
  isPlayer2: boolean;
  finished: boolean;
  finishTime: number;
  speed: number;
  x: number;
  z: number;
  disqualified?: boolean;
  dsqReason?: string;
}

export interface StandingsWorkerRequest {
  seq: number;
  activeMode: string;
  totalLength: number;
  cars: WorkerCarInput[];
}

export interface StandingsWorkerResponse {
  seq: number;
  sortedIds: string[];
  standings: StandingEntry[];
  minimapCars: Array<{ x: number; z: number; color: string; isPlayer: boolean }>;
}

self.onmessage = (event: MessageEvent<StandingsWorkerRequest>) => {
  const { seq, activeMode, totalLength, cars } = event.data;

  const sorted = [...cars].sort((a, b) => {
    if (activeMode === 'qualifying') {
      const aHas = a.bestLapTime > 0;
      const bHas = b.bestLapTime > 0;
      if (aHas && bHas) return a.bestLapTime - b.bestLapTime;
      if (aHas) return -1;
      if (bHas) return 1;
      return b.totalProgress - a.totalProgress;
    }
    if (a.disqualified && !b.disqualified) return 1;
    if (!a.disqualified && b.disqualified) return -1;
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.totalProgress - a.totalProgress;
  });

  const leader = sorted[0];
  const standings: StandingEntry[] = leader
    ? sorted.map((c, idx) => {
        const gapDist = (leader.totalProgress - c.totalProgress) * totalLength;
        const gapSec =
          activeMode === 'qualifying'
            ? idx === 0
              ? 0
              : leader.bestLapTime > 0 && c.bestLapTime > 0
                ? Math.max(0.001, c.bestLapTime - leader.bestLapTime)
                : 0
            : idx === 0
              ? 0
              : Math.max(0.05, gapDist / Math.max(48, leader.speed || 58));
        return {
          id: c.id,
          code: c.code,
          name: c.name,
          teamId: c.teamId,
          teamShort: c.teamShort,
          teamColor: c.teamColor,
          number: c.number,
          position: idx + 1,
          lap: c.lap,
          totalProgress: c.totalProgress,
          gapSec,
          bestLap: c.bestLapTime * 1000,
          lastLap: c.lastLapTime * 1000,
          penaltySec: c.penaltySec,
          pitStops: c.pitStopCount,
          tire: c.tire,
          isPlayer: c.isPlayer,
          playerNum: c.isPlayer ? 1 : c.isPlayer2 ? 2 : undefined,
          finished: c.finished,
          finishTime: c.finishTime * 1000,
          disqualified: Boolean(c.disqualified),
          dsqReason: c.dsqReason,
        };
      })
    : [];

  const minimapCars = cars.map((c) => ({
    x: c.x,
    z: c.z,
    color: c.isPlayer ? '#e10600' : c.isPlayer2 ? '#22d3ee' : c.teamColor,
    isPlayer: c.isPlayer || c.isPlayer2,
  }));

  const response: StandingsWorkerResponse = {
    seq,
    sortedIds: sorted.map((c) => c.id),
    standings,
    minimapCars,
  };
  self.postMessage(response);
};
