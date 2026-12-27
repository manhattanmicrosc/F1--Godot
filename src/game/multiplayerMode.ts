import { F1_TEAMS } from './teams';
import type { RaceConfig } from './types';

/**
 * Lazy-loaded 2-Player Split-Screen Multiplayer mode helper.
 * Only imported when the player selects Multiplayer.
 */
export function prepareMultiplayerConfig(base: RaceConfig): RaceConfig {
  const p2TeamId = base.p2TeamId ?? (base.teamId === 'redbull' ? 'ferrari' : 'redbull');
  let p2DriverIndex: 0 | 1 = (base.p2DriverIndex ?? 0) as 0 | 1;

  if (p2TeamId === base.teamId && p2DriverIndex === base.driverIndex) {
    p2DriverIndex = (p2DriverIndex === 0 ? 1 : 0) as 0 | 1;
  }

  // Ensure valid team exists
  const validTeam = F1_TEAMS.find((t) => t.id === p2TeamId) ?? F1_TEAMS[0];

  return {
    ...base,
    isTestingGround: false,
    twoPlayer: true,
    sessionMode: base.sessionMode === 'testing' || base.sessionMode === 'time_trial' ? 'race' : (base.sessionMode ?? 'race'),
    p2TeamId: validTeam.id,
    p2DriverIndex,
    p2StartTire: base.p2StartTire ?? 'medium',
  };
}
