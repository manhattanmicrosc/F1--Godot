import { TelemetrySnapshot } from './types';

export type CommentaryTone = 'hype' | 'info' | 'alert' | 'podium';

export type CommentaryPriority = 'low' | 'normal' | 'high' | 'urgent';

export interface CommentaryLine {
  id: number;
  text: string;
  tag: string;
  tone: CommentaryTone;
  priority: CommentaryPriority;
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
  weather?: string;
  wetness?: number;
  tireTemp?: number;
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
  private lastWeather = '';
  private lastPhraseIdx: Record<string, number> = {};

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
    this.lastWeather = '';
    this.lastPhraseIdx = {};
  }

  private pickFresh(key: string, items: string[]): string {
    if (items.length <= 1) return items[0] ?? '';
    const prev = this.lastPhraseIdx[key] ?? -1;
    let idx = Math.floor(Math.random() * items.length);
    if (idx === prev) idx = (idx + 1 + Math.floor(Math.random() * (items.length - 1))) % items.length;
    this.lastPhraseIdx[key] = idx;
    return items[idx];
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
      priority,
      timestampMs: nowMs,
    };
  }

  public onStartLightsOut(driverCode: string, trackName: string, nowMs: number): void {
    const lines = [
      `AND IT'S LIGHTS OUT AND AWAY WE GO! ${trackName} erupts — flat out into Turn 1!`,
      `FIVE LIGHTS OUT! Away we go at ${trackName} — go, go, go ${driverCode}!`,
      `IT'S LIGHTS OUT! ${driverCode} launches into the roar of ${trackName}!`,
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
      this.pickFresh('contact', lines),
      heavy ? 'INCIDENT' : 'CONTACT',
      'alert',
      nowMs,
      heavy ? 'urgent' : 'high',
      heavy ? 3200 : 4200
    );
  }

  public onPenalty(
    driverCode: string,
    teamShort: string,
    penaltyLabel: string,
    reason: string,
    nowMs: number
  ): void {
    const lines = [
      `STEWARDS DECISION! ${penaltyLabel} handed to ${driverCode} (${teamShort}) — ${reason}!`,
      `Race Control drops the hammer: ${penaltyLabel} for ${driverCode} after ${reason}!`,
      `Unmistakable from the FIA stewards — ${driverCode} picks up ${penaltyLabel} for ${reason}!`,
    ];
    this.emit(
      `pen_${driverCode}`,
      this.pickFresh('penalty', lines),
      'STEWARDS',
      'alert',
      nowMs,
      'high',
      3800
    );
  }

  public onBlackFlag(
    driverCode: string,
    teamShort: string,
    reason: string,
    isPlayer: boolean,
    nowMs: number
  ): void {
    const lines = isPlayer
      ? [
          `BLACK FLAG!! Race Control has DISQUALIFIED ${driverCode} for ${reason}! Race over!`,
          `STUNNING SCENES! Black flag waved at ${driverCode} (${teamShort}) — removed from classification!`,
        ]
      : [
          `BLACK FLAG! ${driverCode} of ${teamShort} is DISQUALIFIED for ${reason}!`,
          `DISQUALIFIED! Stewards throw the black flag at ${driverCode} — straight off the classification!`,
        ];
    this.emit(
      'black_flag',
      this.pickFresh('black_flag', lines),
      'BLACK FLAG',
      'alert',
      nowMs,
      'urgent',
      1500
    );
  }

  public onWeatherShift(weather: string, trackName: string, nowMs: number): void {
    const map: Record<string, string[]> = {
      rain: [
        `DARK CLOUDS roll over ${trackName}! Spray erupting off the rear tires — grip dropping fast!`,
        `THE HEAVENS OPEN at ${trackName}! Mirror-wet tarmac out there — watch the braking zones!`,
      ],
      overcast: [
        `Thick grey cloud cover moving across ${trackName} — track temperatures cooling down.`,
        `Diffused light and heavy skies over ${trackName} — teams watching the radar nervously.`,
      ],
      golden: [
        `Low golden sunlight slicing across ${trackName} — dazzling reflections down the main straight!`,
        `Golden hour magic at ${trackName}, visibility dropping into the low-sun corners!`,
      ],
      clear: [
        `Bright blue skies over ${trackName}! Crisp grip and peak track temperature for pure attack!`,
        `Conditions clearing fast at ${trackName} — dry line lighting up with rubber!`,
      ],
    };
    const pool = map[weather];
    if (!pool) return;
    this.emit(
      `wx_${weather}`,
      this.pickFresh(`wx_${weather}`, pool),
      'WEATHER',
      weather === 'rain' ? 'alert' : 'info',
      nowMs,
      'high',
      6000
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

    // 8b. Weather change & wet-track grip struggles / tire overheating / DRS train
    if (inp.weather && inp.weather !== this.lastWeather) {
      if (this.lastWeather !== '') {
        this.onWeatherShift(inp.weather, inp.trackName, nowMs);
      }
      this.lastWeather = inp.weather;
    }

    if ((inp.wetness ?? 0) > 0.5 && inp.speedKmh > 130 && (inp.surface === 'kerb' || inp.surface === 'grass')) {
      this.emit(
        'wet_slip',
        this.pickFresh('wet_slip', [
          `Aquaplaning risk! ${inp.driverCode} fighting for traction on the soaked tarmac!`,
          `Zero grip on the wet kerbs — heroic car control from ${inp.driverCode}!`,
        ]),
        'WET GRIP',
        'alert',
        nowMs,
        'normal',
        9000
      );
    }

    if ((inp.tireTemp ?? 95) >= 118 && inp.speedKmh > 120) {
      this.emit(
        'tire_hot',
        this.pickFresh('tire_hot', [
          `Rear tires overheating on ${inp.driverCode}'s ${inp.teamShort} — blistering risk!`,
          `Thermal degradation biting hard for ${inp.driverCode} — manage the traction zones!`,
        ]),
        'TIRES',
        'alert',
        nowMs,
        'low',
        15000
      );
    }

    if (
      inp.gapAheadSec !== null &&
      inp.gapAheadSec > 0.45 &&
      inp.gapAheadSec < 1.0 &&
      inp.gapBehindSec !== null &&
      inp.gapBehindSec > 0.4 &&
      inp.gapBehindSec < 1.0 &&
      inp.speedKmh > 180
    ) {
      this.emit(
        'drs_train',
        this.pickFresh('drs_train', [
          `Classic DRS TRAIN! ${inp.driverCode} sandwiched between ${inp.aheadCode ?? 'ahead'} and ${inp.behindCode ?? 'behind'}!`,
          `Bumper to bumper in a high-speed DRS train — one late-braking dive will break it open!`,
        ]),
        'DRS TRAIN',
        'hype',
        nowMs,
        'normal',
        13000
      );
    }

    // 9. Keep commentary lively if quiet for > 10s
    if (inp.speedKmh > 140 && nowMs - this.lastLineAtMs > 10500) {
      const lines = [
        `${inp.driverCode} flat out in P${inp.position} — ${Math.round(inp.speedKmh)} km/h on the charge!`,
        `Clean rhythm from the ${inp.teamShort}, hunting down every apex!`,
        `Committed! ${inp.driverCode} carrying massive speed through this sector!`,
        `Late on the brakes, crisp turn-in — ${inp.driverCode} maximizing every meter of track!`,
      ];
      this.emit('pace', this.pickFresh('pace', lines), 'LIVE', 'info', nowMs, 'low', 11000);
    }

    return this.getCurrent(nowMs);
  }
}

interface SpokenClause {
  text: string;
  rate: number;
  pitch: number;
  pauseAfterMs: number;
}

interface QueuedUtterance {
  id: number;
  clauses: SpokenClause[];
  priority: CommentaryPriority;
  tone: CommentaryTone;
}

const PRIORITY_RANK: Record<CommentaryPriority, number> = {
  low: 0,
  normal: 1,
  high: 2,
  urgent: 3,
};

function sanitizeForSpeech(raw: string): string {
  return raw
    .replace(/\bDRS\b/gi, 'D R S')
    .replace(/\bERS\b/gi, 'E R S')
    .replace(/\bKM\/H\b/gi, 'kilometers per hour')
    .replace(/\bkm\/h\b/gi, 'kilometers per hour')
    .replace(/\b(\d+)ms\b/gi, '$1 milliseconds')
    .replace(/\bP(\d{1,2})\b/g, 'P $1')
    .replace(/(\d+):(\d{2})\.(\d{3})/g, (_m, min, sec, ms) => {
      const mNum = parseInt(min, 10);
      const sNum = parseInt(sec, 10);
      return `${mNum} ${mNum === 1 ? 'minute' : 'minutes'} ${sNum} point ${ms.slice(0, 2)}`;
    })
    .replace(/(\d+\.\d+)s\b/g, '$1 seconds')
    .replace(/∞/g, 'unlimited')
    .replace(/!{2,}/g, '!')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

/**
 * Splits a commentary line into short, punchy Grand Prix broadcast beats
 * with rising energy on opening calls and crisp conviction on follow-through.
 */
function buildBroadcastClauses(
  rawText: string,
  tone: CommentaryTone,
  priority: CommentaryPriority
): SpokenClause[] {
  const clean = sanitizeForSpeech(rawText);
  if (!clean) return [];

  const parts = clean
    .split(/(?<=[!?.])\s+|\s+—\s+/)
    .map((p) => p.replace(/—/g, ', ').trim())
    .filter((p) => p.length > 0);

  if (parts.length === 0) return [];

  const isUrgent = priority === 'urgent';
  const isHype = tone === 'hype' || tone === 'podium';
  const isAlert = tone === 'alert';

  return parts.slice(0, 3).map((text, idx, arr) => {
    const isLast = idx === arr.length - 1;
    const isShout = text.endsWith('!') || /^[A-Z\s,]+[!.]?$/.test(text);
    let rate = 1.14;
    let pitch = 1.02;

    if (isUrgent && idx === 0) {
      rate = 1.24;
      pitch = isAlert ? 1.18 : 1.22;
    } else if (isUrgent) {
      rate = 1.18;
      pitch = isAlert ? 1.06 : 1.10;
    } else if (isHype) {
      rate = idx === 0 ? 1.22 : 1.15;
      pitch = idx === 0 ? (isShout ? 1.18 : 1.12) : 1.05;
    } else if (isAlert) {
      rate = idx === 0 ? 1.24 : 1.16;
      pitch = idx === 0 ? 1.15 : 1.02;
    } else {
      rate = 1.14;
      pitch = idx === 0 ? 1.03 : 0.98;
    }

    return {
      text,
      rate,
      pitch,
      pauseAfterMs: isLast ? 170 : 65,
    };
  });
}

function scoreBroadcastVoice(v: SpeechSynthesisVoice): number {
  const name = v.name || '';
  const lang = v.lang || '';
  let score = 0;

  if (/^en[-_]GB/i.test(lang)) score += 120;
  else if (/^en[-_](AU|IE|NZ)/i.test(lang)) score += 90;
  else if (/^en[-_]US/i.test(lang)) score += 70;
  else if (/^en([-_]|$)/i.test(lang)) score += 50;
  else return -100;

  if (/natural|neural|online|premium|enhanced|studio/i.test(name)) score += 65;
  if (/google uk english male/i.test(name)) score += 80;
  if (/\b(ryan|george|arthur|daniel|oliver|alfie|elliot|graham|thomas|guy|brian|andrew|christopher|james|liam|william)\b/i.test(name)) {
    score += 45;
  }
  if (/microsoft/i.test(name) && /online|natural/i.test(name)) score += 30;
  if (/espeak|festival|compact/i.test(name)) score -= 40;
  if (v.localService) score += 8;

  return score;
}

/**
 * Broadcast-style Grand Prix voice announcer.
 * Ranks natural English (en-GB preferred) commentator voices, splits lines
 * into dynamic rhythmic clauses with live pitch/pace swings, and queues
 * speech cleanly so calls never clip or stall across desktop/mobile WebViews.
 */
export class VoiceAnnouncer {
  private enabled = true;
  private volume = 0.85;
  private paused = false;
  private supported = false;
  private preferredVoice: SpeechSynthesisVoice | null = null;
  private queue: QueuedUtterance[] = [];
  private speaking = false;
  private lastSpokenId = -1;
  private gapTimer: number | null = null;
  private watchdogTimer: number | null = null;
  private voicesBound = false;

  constructor() {
    this.supported =
      typeof window !== 'undefined' &&
      'speechSynthesis' in window &&
      typeof SpeechSynthesisUtterance !== 'undefined';
    if (this.supported) {
      this.pickVoice();
      if (!this.voicesBound) {
        this.voicesBound = true;
        try {
          window.speechSynthesis.addEventListener('voiceschanged', this.handleVoicesChanged);
        } catch {
          // Older WebViews only support property assignment
        }
      }
    }
  }

  private handleVoicesChanged = (): void => {
    this.pickVoice();
  };

  private pickVoice(): void {
    if (!this.supported) return;
    try {
      const voices = window.speechSynthesis.getVoices();
      if (!voices || voices.length === 0) return;
      let best: SpeechSynthesisVoice | null = null;
      let bestScore = -Infinity;
      for (const v of voices) {
        const s = scoreBroadcastVoice(v);
        if (s > bestScore) {
          bestScore = s;
          best = v;
        }
      }
      this.preferredVoice = best ?? voices[0] ?? null;
    } catch {
      this.preferredVoice = null;
    }
  }

  public setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    if (!enabled) {
      this.clear();
    }
  }

  public setVolume(masterVolume: number, muted: boolean): void {
    this.volume = muted ? 0 : Math.max(0, Math.min(1, masterVolume * 1.2));
    if (muted) {
      this.clear();
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (!this.supported) return;
    try {
      if (paused) {
        window.speechSynthesis.pause();
      } else {
        window.speechSynthesis.resume();
        if (!this.speaking && this.queue.length > 0) {
          this.drain();
        }
      }
    } catch {
      // ignore WebView speech quirks
    }
  }

  public unlock(): void {
    if (!this.supported) return;
    try {
      window.speechSynthesis.resume();
      this.pickVoice();
    } catch {
      // ignore
    }
  }

  public enqueue(line: CommentaryLine | null): void {
    if (!line || !this.supported || !this.enabled || this.volume <= 0.01) return;
    if (line.id === this.lastSpokenId) return;
    this.lastSpokenId = line.id;

    const clauses = buildBroadcastClauses(line.text, line.tone, line.priority);
    if (clauses.length === 0) return;

    // Only interrupt mid-sentence for truly urgent moments
    if (line.priority === 'urgent' && this.speaking) {
      this.cancelActive();
      this.queue.length = 0;
    }

    // Keep queue bounded so commentary stays live and never lags behind the race
    if (this.queue.length >= 2) {
      const rank = PRIORITY_RANK[line.priority];
      const dropIdx = this.queue.findIndex((q) => PRIORITY_RANK[q.priority] < rank);
      if (dropIdx >= 0) {
        this.queue.splice(dropIdx, 1);
      } else if (rank < PRIORITY_RANK.high) {
        return;
      } else {
        this.queue.shift();
      }
    }

    this.queue.push({ id: line.id, clauses, priority: line.priority, tone: line.tone });
    if (!this.speaking && this.gapTimer === null && !this.paused) {
      this.drain();
    }
  }

  private drain(): void {
    if (!this.supported || !this.enabled || this.paused || this.volume <= 0.01) return;
    if (this.speaking) return;

    const next = this.queue.shift();
    if (!next || next.clauses.length === 0) return;
    this.speakClause(next, 0);
  }

  private speakClause(item: QueuedUtterance, index: number): void {
    if (!this.supported || !this.enabled || this.paused || this.volume <= 0.01) {
      this.speaking = false;
      return;
    }
    const clause = item.clauses[index];
    if (!clause) {
      this.speaking = false;
      this.drain();
      return;
    }

    try {
      if (window.speechSynthesis.paused) {
        window.speechSynthesis.resume();
      }
      const utter = new SpeechSynthesisUtterance(clause.text);
      if (this.preferredVoice) {
        utter.voice = this.preferredVoice;
        utter.lang = this.preferredVoice.lang;
      } else {
        utter.lang = 'en-GB';
      }
      utter.rate = clause.rate;
      utter.pitch = clause.pitch;
      utter.volume = this.volume;

      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        this.clearWatchdog();
        const hasMore = index + 1 < item.clauses.length;
        if (this.gapTimer !== null) {
          window.clearTimeout(this.gapTimer);
        }
        this.gapTimer = window.setTimeout(() => {
          this.gapTimer = null;
          if (hasMore) {
            this.speakClause(item, index + 1);
          } else {
            this.speaking = false;
            this.drain();
          }
        }, clause.pauseAfterMs);
      };

      utter.onend = finish;
      utter.onerror = finish;

      this.speaking = true;
      const maxMs = Math.max(3200, Math.min(9500, clause.text.length * 100));
      this.clearWatchdog();
      this.watchdogTimer = window.setTimeout(finish, maxMs);

      window.speechSynthesis.speak(utter);
    } catch {
      this.speaking = false;
      this.clearWatchdog();
    }
  }

  private clearWatchdog(): void {
    if (this.watchdogTimer !== null) {
      window.clearTimeout(this.watchdogTimer);
      this.watchdogTimer = null;
    }
  }

  private cancelActive(): void {
    this.clearWatchdog();
    if (this.gapTimer !== null) {
      window.clearTimeout(this.gapTimer);
      this.gapTimer = null;
    }
    this.speaking = false;
    if (!this.supported) return;
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore
    }
  }

  public clear(): void {
    this.queue.length = 0;
    this.cancelActive();
  }

  public dispose(): void {
    this.clear();
    if (this.supported && this.voicesBound) {
      this.voicesBound = false;
      try {
        window.speechSynthesis.removeEventListener('voiceschanged', this.handleVoicesChanged);
      } catch {
        // ignore
      }
    }
  }
}

