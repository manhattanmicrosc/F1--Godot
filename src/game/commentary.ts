import { TelemetrySnapshot } from './types';

export type CommentaryTone = 'hype' | 'info' | 'alert' | 'podium';

export interface CommentaryLine {
  id: number;
  text: string;
  tag: string;
  tone: CommentaryTone;
  timestampMs: number;
}

export interface CommentaryInput {
  nowMs: number;
  phase: TelemetrySnapshot['phase'];
  driverCode: string;
  driverName: string;
  teamShort: string;
  position: number;
  totalCars: number;
  lap: number;
  totalLaps: number;
  speedKmh: number;
  drsActive: boolean;
  ersActive: boolean;
  surface: TelemetrySnapshot['surface'];
  inPitLane: boolean;
  pitStopProgress: number;
  gapAheadSec: number | null;
  aheadCode: string | null;
  gapBehindSec: number | null;
  behindCode: string | null;
  bestLapMs: number;
  trackName: string;
  reactionMs: number | null;
  reactionLabel: string | null;
}

function pick<T>(items: T[], seed: number): T {
  return items[Math.abs(Math.floor(seed)) % items.length];
}

function fmtSec(ms: number): string {
  const s = ms / 1000;
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${rem.toFixed(3).padStart(6, '0')}`;
}

/**
 * Lightweight, fast, broadcast-style Formula 1 live commentary engine.
 * Reacts to real telemetry events with rotating energetic lines and smart cooldowns.
 */
export class RaceCommentaryEngine {
  private nextId = 1;
  private current: CommentaryLine | null = null;
  private lastLineAtMs = 0;
  private lastEventAt: Record<string, number> = {};
  private lastPos = -1;
  private lastLap = 0;
  private lastDrs = false;
  private lastPhase: TelemetrySnapshot['phase'] = 'opening';
  private lastPitActive = false;
  private reactionCalled = false;
  private topSpeedCalled = false;

  public reset(): void {
    this.current = null;
    this.lastLineAtMs = 0;
    this.lastEventAt = {};
    this.lastPos = -1;
    this.lastLap = 0;
    this.lastDrs = false;
    this.lastPhase = 'opening';
    this.lastPitActive = false;
    this.reactionCalled = false;
    this.topSpeedCalled = false;
  }

  public getCurrent(nowMs: number): CommentaryLine | null {
    if (!this.current) return null;
    if (nowMs - this.current.timestampMs > 5600) {
      return null;
    }
    return this.current;
  }

  private canFire(key: string, nowMs: number, cooldownMs: number): boolean {
    const prev = this.lastEventAt[key] ?? -Infinity;
    return nowMs - prev >= cooldownMs;
  }

  public emit(
    key: string,
    text: string,
    tag: string,
    tone: CommentaryTone,
    nowMs: number,
    priority: 'low' | 'normal' | 'high' | 'urgent' = 'normal',
    cooldownMs = 4500
  ): void {
    if (!this.canFire(key, nowMs, cooldownMs)) return;

    const sinceLast = nowMs - this.lastLineAtMs;
    if (priority === 'low' && sinceLast < 5200) return;
    if (priority === 'normal' && sinceLast < 2400) return;
    if (priority === 'high' && sinceLast < 950) return;

    this.lastEventAt[key] = nowMs;
    this.lastLineAtMs = nowMs;
    this.current = {
      id: this.nextId++,
      text,
      tag,
      tone,
      timestampMs: nowMs,
    };
  }

  public onStartLightsOut(driverCode: string, trackName: string, nowMs: number): void {
    const lines = [
      `AND IT'S LIGHTS OUT AND AWAY WE GO at ${trackName}!`,
      `FIVE LIGHTS OUT — ${trackName} erupts! Go, go, go ${driverCode}!`,
      `GREEN LIGHT, ${driverCode}! Flat out into Turn 1!`,
    ];
    this.emit('lights_out', pick(lines, nowMs), 'START', 'hype', nowMs, 'urgent', 8000);
  }

  public onContact(culpritCode: string, victimCode: string, heavy: boolean, nowMs: number): void {
    const lines = heavy
      ? [
          `MASSIVE CONTACT between ${culpritCode} and ${victimCode}! Carbon everywhere!`,
          `OH NO! Huge shunt — ${culpritCode} collects ${victimCode}!`,
          `DRAMA!! Heavy impact with ${culpritCode} and ${victimCode}!`,
        ]
      : [
          `WHEEL TO WHEEL! ${culpritCode} and ${victimCode} rubbing paint!`,
          `Oh, close call! Contact between ${culpritCode} and ${victimCode}!`,
          `Elbows out! ${culpritCode} leans right into ${victimCode}!`,
        ];
    this.emit(
      'contact',
      pick(lines, nowMs + culpritCode.length),
      heavy ? 'INCIDENT' : 'CONTACT',
      'alert',
      nowMs,
      heavy ? 'urgent' : 'high',
      heavy ? 3200 : 4200
    );
  }

  public onPersonalBest(driverCode: string, lapMs: number, nowMs: number): void {
    const time = fmtSec(lapMs);
    const lines = [
      `PURPLE PACE! ${driverCode} smashes a personal best — ${time}!`,
      `BOOM! ${time} for ${driverCode} — right on the ragged edge!`,
      `FLYING! ${driverCode} drops the hammer: ${time}!`,
    ];
    this.emit('pb', pick(lines, lapMs), 'FASTEST', 'podium', nowMs, 'high', 5000);
  }

  public onFinish(driverCode: string, position: number, nowMs: number): void {
    const lines =
      position === 1
        ? [
            `CHEQUERED FLAG! ${driverCode} WINS THE GRAND PRIX! Pure brilliance!`,
            `YES!! P1! ${driverCode} takes the victory — what a drive!`,
          ]
        : position <= 3
          ? [
              `PODIUM! ${driverCode} storms across the line in P${position}!`,
              `BRILLIANT DRIVE! ${driverCode} brings home a trophy — P${position}!`,
            ]
          : [
              `FLAG! ${driverCode} crosses the line in P${position} — hard fought to the end!`,
              `All over! P${position} for ${driverCode} after a relentless race!`,
            ];
    this.emit('finish', pick(lines, nowMs), 'FINISH', position <= 3 ? 'podium' : 'hype', nowMs, 'urgent', 6000);
  }

  public update(inp: CommentaryInput): CommentaryLine | null {
    const { nowMs } = inp;

    if (inp.phase === 'opening' || inp.phase === 'countdown') {
      if (this.lastPhase !== inp.phase && inp.phase === 'countdown') {
        this.emit(
          'grid_ready',
          `Engines screaming on the grid at ${inp.trackName} — watch those five red lights!`,
          'GRID',
          'hype',
          nowMs,
          'urgent',
          10000
        );
      }
      this.lastPhase = inp.phase;
      this.lastPos = inp.position;
      this.lastLap = inp.lap;
      this.lastDrs = inp.drsActive;
      return this.getCurrent(nowMs);
    }

    if (inp.phase === 'finished') {
      this.lastPhase = inp.phase;
      return this.getCurrent(nowMs);
    }

    this.lastPhase = inp.phase;

    // 1. Reaction time callout right after lights out
    if (
      !this.reactionCalled &&
      inp.reactionMs !== null &&
      inp.reactionLabel &&
      inp.lap === 1
    ) {
      this.reactionCalled = true;
      if (inp.reactionLabel === 'JUMP START') {
        this.emit(
          'reaction',
          `OH NO! JUMP START from ${inp.driverCode}! Stewards won't miss that!`,
          'JUMP',
          'alert',
          nowMs,
          'urgent',
          10000
        );
      } else if (inp.reactionMs < 200) {
        this.emit(
          'reaction',
          `LIGHTNING ${inp.reactionMs}ms reaction! ${inp.driverCode} rockets off the line!`,
          'LAUNCH',
          'hype',
          nowMs,
          'high',
          10000
        );
      } else if (inp.reactionMs >= 420) {
        this.emit(
          'reaction',
          `Slow getaway — ${inp.reactionMs}ms! ${inp.driverCode} needs to defend into Turn 1!`,
          'LAUNCH',
          'alert',
          nowMs,
          'high',
          10000
        );
      }
    }

    // 2. Overtakes & position swings
    if (this.lastPos > 0 && inp.position !== this.lastPos && inp.speedKmh > 65) {
      const gained = inp.position < this.lastPos;
      if (gained) {
        const rival = inp.behindCode ? ` past ${inp.behindCode}` : '';
        const lines = [
          `GET IN THERE! ${inp.driverCode} dives${rival} for P${inp.position}!`,
          `BRILLIANT MOVE! ${inp.driverCode} sweeps${rival} into P${inp.position}!`,
          `SENT IT! ${inp.driverCode} climbs to P${inp.position}!`,
        ];
        this.emit(
          'pos_gain',
          pick(lines, nowMs + inp.position),
          `P${inp.position}`,
          'hype',
          nowMs,
          'high',
          2600
        );
      } else {
        const rival = inp.aheadCode ? `${inp.aheadCode} slips` : 'Rival slips';
        const lines = [
          `${rival} past ${inp.driverCode} — down to P${inp.position}! Time to strike back!`,
          `Oh! ${inp.driverCode} loses a spot to P${inp.position} — stay in the slipstream!`,
        ];
        this.emit(
          'pos_loss',
          pick(lines, nowMs + inp.position),
          `P${inp.position}`,
          'alert',
          nowMs,
          'normal',
          3800
        );
      }
    }
    this.lastPos = inp.position;

    // 3. Lap milestones / Final lap
    if (inp.lap > this.lastLap && inp.lap >= 2) {
      if (inp.totalLaps > 0 && inp.lap === inp.totalLaps) {
        this.emit(
          'final_lap',
          `FINAL LAP! Heart rate soaring — ${inp.driverCode} holding P${inp.position}!`,
          'FINAL LAP',
          'hype',
          nowMs,
          'urgent',
          12000
        );
      } else {
        this.emit(
          'lap_up',
          `Lap ${inp.lap} of ${inp.totalLaps || '∞'} — ${inp.driverCode} P${inp.position}, flat chat!`,
          `LAP ${inp.lap}`,
          'info',
          nowMs,
          'normal',
          6000
        );
      }
      this.topSpeedCalled = false;
    }
    this.lastLap = inp.lap;

    // 4. Manual DRS activation call
    if (inp.drsActive && !this.lastDrs && inp.speedKmh > 130) {
      const lines = [
        `DRS OPEN! ${inp.driverCode} dumps the drag at ${Math.round(inp.speedKmh)} km/h!`,
        `WING FLIPPED OPEN! Look at that top-end surge from ${inp.driverCode}!`,
        `DRS ON — straight-line rocket mode engaged!`,
      ];
      this.emit('drs_on', pick(lines, nowMs), 'DRS', 'hype', nowMs, 'normal', 6800);
    }
    this.lastDrs = inp.drsActive;

    // 5. Extreme speed trap call
    if (!this.topSpeedCalled && inp.speedKmh >= 325) {
      this.topSpeedCalled = true;
      this.emit(
        'speed_trap',
        `${Math.round(inp.speedKmh)} KM/H!! Absolute blistering pace from the ${inp.teamShort}!`,
        'SPEED',
        'hype',
        nowMs,
        'normal',
        9000
      );
    }

    // 6. Pit stop call
    if (inp.inPitLane && !this.lastPitActive) {
      this.emit(
        'pit_in',
        `BOX, BOX! ${inp.driverCode} dives into the pits!`,
        'PIT',
        'info',
        nowMs,
        'high',
        9000
      );
    } else if (!inp.inPitLane && this.lastPitActive) {
      this.emit(
        'pit_out',
        `GO, GO, GO! ${inp.driverCode} rockets out of the pit lane!`,
        'PIT EXIT',
        'hype',
        nowMs,
        'high',
        9000
      );
    }
    this.lastPitActive = inp.inPitLane;

    // 7. Off-track gravel/grass rally moment
    if ((inp.surface === 'gravel' || inp.surface === 'grass') && inp.speedKmh > 110) {
      const lines = [
        `WIDE onto the ${inp.surface}! ${inp.driverCode} hanging on by the fingertips!`,
        `Off the road! Big moment in the ${inp.surface} for ${inp.driverCode}!`,
      ];
      this.emit('offtrack', pick(lines, nowMs), 'OFF TRACK', 'alert', nowMs, 'normal', 7500);
    }

    // 8. Close wheel-to-wheel battle
    if (
      inp.gapAheadSec !== null &&
      inp.gapAheadSec > 0 &&
      inp.gapAheadSec < 0.55 &&
      inp.speedKmh > 150 &&
      inp.aheadCode
    ) {
      this.emit(
        'battle',
        `Nose to gearbox! ${inp.driverCode} just ${inp.gapAheadSec.toFixed(2)}s off ${inp.aheadCode}!`,
        'BATTLE',
        'hype',
        nowMs,
        'low',
        9500
      );
    } else if (
      inp.gapBehindSec !== null &&
      inp.gapBehindSec > 0 &&
      inp.gapBehindSec < 0.5 &&
      inp.speedKmh > 150 &&
      inp.behindCode
    ) {
      this.emit(
        'defend',
        `DEFEND! ${inp.behindCode} filling the mirrors — only ${inp.gapBehindSec.toFixed(2)}s back!`,
        'DEFEND',
        'alert',
        nowMs,
        'low',
        9500
      );
    }

    // 9. Keep commentary lively if quiet for > 10s
    if (inp.speedKmh > 140 && nowMs - this.lastLineAtMs > 10500) {
      const lines = [
        `${inp.driverCode} flat out in P${inp.position} — ${Math.round(inp.speedKmh)} km/h on the charge!`,
        `Clean rhythm from the ${inp.teamShort}, hunting down every apex!`,
        `Committed! ${inp.driverCode} carrying massive speed through this sector!`,
      ];
      this.emit('pace', pick(lines, nowMs), 'LIVE', 'info', nowMs, 'low', 11000);
    }

    return this.getCurrent(nowMs);
  }
}
