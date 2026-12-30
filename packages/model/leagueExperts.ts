// League-specific experts for football.
// Each league gets specialized treatment based on its characteristics:
// - Bundesliga (D1): high scoring (3.10 avg goals)
// - Netherlands (N1): highest scoring (3.11 avg goals)
// - Championship (E1): low scoring (2.55 avg goals)
// - etc.

import { markets } from "./index.ts";

export type LeagueProfile = {
  code: string;
  name: string;
  avgGoals: number;
  drawRate: number;
  // Seasonal adjustments
  transferWindowEffect: number; // How much transfers affect this league
  earlySeasonVolatility: number; // How volatile early season is
};

// League profiles based on historical data analysis
const LEAGUE_PROFILES: Record<string, LeagueProfile> = {
  E0: { code: "E0", name: "Premier League", avgGoals: 2.83, drawRate: 0.237, transferWindowEffect: 0.15, earlySeasonVolatility: 0.1 },
  SP1: { code: "SP1", name: "La Liga", avgGoals: 2.65, drawRate: 0.261, transferWindowEffect: 0.12, earlySeasonVolatility: 0.08 },
  D1: { code: "D1", name: "Bundesliga", avgGoals: 3.10, drawRate: 0.247, transferWindowEffect: 0.18, earlySeasonVolatility: 0.12 },
  I1: { code: "I1", name: "Serie A", avgGoals: 2.75, drawRate: 0.254, transferWindowEffect: 0.14, earlySeasonVolatility: 0.09 },
  F1: { code: "F1", name: "Ligue 1", avgGoals: 2.73, drawRate: 0.251, transferWindowEffect: 0.13, earlySeasonVolatility: 0.08 },
  P1: { code: "P1", name: "Liga Portugal", avgGoals: 2.61, drawRate: 0.241, transferWindowEffect: 0.11, earlySeasonVolatility: 0.07 },
  N1: { code: "N1", name: "Eredivisie", avgGoals: 3.11, drawRate: 0.236, transferWindowEffect: 0.20, earlySeasonVolatility: 0.15 },
  B1: { code: "B1", name: "Belgian Pro League", avgGoals: 2.87, drawRate: 0.245, transferWindowEffect: 0.16, earlySeasonVolatility: 0.11 },
  T1: { code: "T1", name: "Süper Lig", avgGoals: 2.82, drawRate: 0.250, transferWindowEffect: 0.14, earlySeasonVolatility: 0.10 },
  SC0: { code: "SC0", name: "Scottish Premiership", avgGoals: 2.72, drawRate: 0.237, transferWindowEffect: 0.12, earlySeasonVolatility: 0.08 },
  E1: { code: "E1", name: "Championship", avgGoals: 2.55, drawRate: 0.264, transferWindowEffect: 0.10, earlySeasonVolatility: 0.06 },
};

export class LeagueExpert {
  private profile: LeagueProfile;

  constructor(code: string) {
    this.profile = LEAGUE_PROFILES[code] ?? {
      code,
      name: code,
      avgGoals: 2.7,
      drawRate: 0.25,
      transferWindowEffect: 0.12,
      earlySeasonVolatility: 0.08,
    };
  }

  /**
   * Get league-specific adjustments for a match.
   */
  adjust(
    homeRate: number,
    awayRate: number,
    context: {
      day: number;
      isTransferWindow?: boolean;
      seasonProgress?: number;
      injuryCount?: number;
    },
  ): { homeRate: number; awayRate: number; adjustments: string[] } {
    const adjustments: string[] = [];
    let hRate = homeRate;
    let aRate = awayRate;

    // League-specific baseline adjustment
    // If the league is high-scoring, boost rates slightly
    const leagueAvg = this.profile.avgGoals;
    const currentAvg = (homeRate + awayRate) / 2;
    if (Math.abs(currentAvg - leagueAvg / 2) > 0.3) {
      const correction = (leagueAvg / 2 - currentAvg) * 0.1;
      hRate += correction;
      aRate += correction;
      adjustments.push(`League avg adjustment (${this.profile.name}): +${correction.toFixed(2)} goals`);
    }

    // Transfer window effect (league-specific)
    if (context.isTransferWindow) {
      const effect = this.profile.transferWindowEffect;
      hRate *= 1 - effect * 0.1;
      aRate *= 1 - effect * 0.1;
      adjustments.push(`Transfer window (${this.profile.name}): -${(effect * 10).toFixed(0)}% scoring`);
    }

    // Early season volatility (league-specific)
    if (context.seasonProgress !== undefined && context.seasonProgress < 0.2) {
      const volatility = this.profile.earlySeasonVolatility;
      const regression = volatility * (1 - context.seasonProgress / 0.2);
      hRate = hRate * (1 - regression) + (leagueAvg / 2) * regression;
      aRate = aRate * (1 - regression) + (leagueAvg / 2) * regression;
      adjustments.push(`Early season (${this.profile.name}): regressing to mean`);
    }

    // Injury effect (league-specific sensitivity)
    if (context.injuryCount && context.injuryCount > 0) {
      const injurySensitivity = this.profile.transferWindowEffect * 0.5;
      const penalty = Math.min(0.15, context.injuryCount * injurySensitivity * 0.1);
      hRate *= 1 - penalty;
      aRate *= 1 - penalty;
      adjustments.push(`Injuries (${this.profile.name}): -${(penalty * 100).toFixed(0)}%`);
    }

    return { homeRate: hRate, awayRate: aRate, adjustments };
  }

  /**
   * Get league profile info.
   */
  getProfile(): LeagueProfile {
    return this.profile;
  }
}

/**
 * Factory: create league expert for a given league code.
 */
export function createLeagueExpert(leagueCode: string): LeagueExpert {
  return new LeagueExpert(leagueCode);
}

/**
 * Get all league profiles.
 */
export function getLeagueProfiles(): LeagueProfile[] {
  return Object.values(LEAGUE_PROFILES);
}
