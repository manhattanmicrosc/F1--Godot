import { CAMPAIGN_CALENDAR } from './storage';
import type { CampaignState, RaceConfig } from './types';

/**
 * Lazy-loaded Campaign mode helpers.
 * Only imported when the player opens or launches a Campaign season session.
 */
export function getCampaignRoundInfo(campaign: CampaignState | null) {
  if (!campaign) return null;
  const round = CAMPAIGN_CALENDAR[campaign.currentRound] ?? CAMPAIGN_CALENDAR[0];
  return {
    roundIndex: campaign.currentRound,
    totalRounds: CAMPAIGN_CALENDAR.length,
    trackId: round.trackId,
    country: round.country,
  };
}

export function prepareCampaignLaunch(
  base: RaceConfig,
  campaign: CampaignState,
  sessionMode: 'practice' | 'qualifying' | 'race'
): RaceConfig {
  const round = CAMPAIGN_CALENDAR[campaign.currentRound] ?? CAMPAIGN_CALENDAR[0];
  return {
    ...base,
    teamId: campaign.teamId,
    driverIndex: campaign.driverIndex,
    aiDifficulty: campaign.aiDifficulty,
    trackId: round.trackId,
    laps: sessionMode === 'race' ? campaign.raceLaps : 0,
    sessionMode,
    isTestingGround: false,
    twoPlayer: false,
    campaignRoundIndex: campaign.currentRound,
    activeTeamIds: campaign.activeTeamIds,
    customGridOrder:
      sessionMode === 'race' && campaign.qualifyingGrid.length > 0
        ? campaign.qualifyingGrid
        : undefined,
  };
}
