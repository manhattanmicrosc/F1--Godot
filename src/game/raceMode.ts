import type { RaceConfig, SessionMode } from './types';

export interface PreparedRaceLaunch {
  config: RaceConfig;
  noticeTitle: string;
  noticeDetail: string;
  rollingStart: boolean;
}

/**
 * Lazy-loaded Race mode preparation helpers.
 * Only loaded when entering Quick Race, Practice, or Qualifying.
 */
export function prepareRaceLaunch(
  base: RaceConfig,
  sessionOverride?: SessionMode
): PreparedRaceLaunch {
  const sessionMode: SessionMode =
    sessionOverride ?? (base.sessionMode === 'testing' || base.sessionMode === 'time_trial' ? 'race' : (base.sessionMode ?? 'race'));

  const rollingStart = sessionMode === 'qualifying' || sessionMode === 'practice';
  const laps = sessionMode === 'race' ? (base.laps === 0 ? 5 : base.laps) : 0;

  return {
    config: {
      ...base,
      isTestingGround: false,
      twoPlayer: false,
      sessionMode,
      laps,
    },
    rollingStart,
    noticeTitle:
      sessionMode === 'qualifying'
        ? 'QUALIFYING LIVE'
        : sessionMode === 'practice'
        ? 'PRACTICE SESSION LIVE'
        : 'RACE WEEKEND',
    noticeDetail:
      sessionMode === 'qualifying'
        ? 'Set your fastest lap to claim Pole Position'
        : sessionMode === 'practice'
        ? 'Free laps · Full DRS available · Test tire pace'
        : 'Watch the five red lights',
  };
}
