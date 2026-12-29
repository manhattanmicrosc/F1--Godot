import {
  CAMPAIGN_CALENDAR,
  getCurrentCampaignStage,
  PRACTICE_LAPS_PER_DAY,
} from './storage';
import type { CampaignState, RaceConfig } from './types';

/**
 * Lazy-loaded Campaign mode helpers.
 * Only imported when the player opens or launches a Campaign season session.
 */
export function getCampaignRoundInfo(campaign: CampaignState | null) {
  if (!campaign) return null;
  const calendar = campaign.calendar?.length ? campaign.calendar : CAMPAIGN_CALENDAR;
  const round = calendar[campaign.currentRound] ?? calendar[0];
  return {
    roundIndex: campaign.currentRound,
    totalRounds: calendar.length,
    trackId: round.trackId,
    country: round.country,
  };
}

export function prepareCampaignLaunch(
  base: RaceConfig,
  campaign: CampaignState,
  _requestedMode?: 'practice' | 'qualifying' | 'race'
): RaceConfig | null {
  const stage = getCurrentCampaignStage(campaign);
  if (stage === 'complete') return null;

  const calendar = campaign.calendar?.length ? campaign.calendar : CAMPAIGN_CALENDAR;
  const round = calendar[campaign.currentRound] ?? calendar[0];

  // Strictly enforce real 7-day weekend order regardless of caller request:
  // Days 1-5: Practice (5 laps compulsory each) -> Day 6: Qualifying -> Day 7: Grand Prix
  const sessionMode: 'practice' | 'qualifying' | 'race' = stage;
  const laps =
    sessionMode === 'practice'
      ? PRACTICE_LAPS_PER_DAY
      : sessionMode === 'race'
        ? campaign.raceLaps
        : 0;

  return {
    ...base,
    teamId: campaign.teamId,
    driverIndex: campaign.driverIndex,
    aiDifficulty: campaign.aiDifficulty,
    trackId: round.trackId,
    weather: round.defaultWeather,
    laps,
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
