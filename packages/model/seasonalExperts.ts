// Seasonal experts for all sports.
// Account for transfers, injuries, and seasonal performance patterns.

import { poisson } from "./index.ts";

// ============ SEASONAL CONTEXT ============

export type SeasonalContext = {
  // Football-specific
  isTransferWindow?: boolean; // January or summer transfer window
  transferImpact?: number; // -1 to 1, negative = team weakened
  injuryCount?: number; // Number of key players injured
  // All sports
  daysIntoSeason?: number; // Days since season start
  seasonProgress?: number; // 0-1, fraction of season completed
  recentForm?: number; // Recent win rate (0-1)
  formTrend?: number; // -1 to 1, improving or declining
};

// ============ FOOTBALL SEASONAL EXPERT ============

export class FootballSeasonalExpert {
  /**
   * Adjust goal rates based on seasonal factors.
   */
  adjust(
    homeRate: number,
    awayRate: number,
    context: SeasonalContext,
  ): { homeRate: number; awayRate: number; adjustments: string[] } {
    const adjustments: string[] = [];
    let hRate = homeRate;
    let aRate = awayRate;

    // Transfer window effect
    if (context.isTransferWindow) {
      if (context.transferImpact && context.transferImpact < -0.1) {
        hRate *= 1 + context.transferImpact * 0.3;
        adjustments.push(`Transfer window: home team weakened (${(context.transferImpact * 100).toFixed(0)}%)`);
      }
      if (context.transferImpact && context.transferImpact > 0.1) {
        aRate *= 1 + context.transferImpact * 0.3;
        adjustments.push(`Transfer window: away team strengthened (+${(context.transferImpact * 100).toFixed(0)}%)`);
      }
    }

    // Injury effect
    if (context.injuryCount && context.injuryCount > 0) {
      const injuryPenalty = Math.min(0.2, context.injuryCount * 0.05);
      hRate *= 1 - injuryPenalty;
      adjustments.push(`Injuries: ${context.injuryCount} key players out (-${(injuryPenalty * 100).toFixed(0)}%)`);
    }

    // Season progression: early season teams are more volatile
    if (context.seasonProgress !== undefined && context.seasonProgress < 0.2) {
      // Early season: higher variance, regress to mean
      const regression = 0.1 * (1 - context.seasonProgress / 0.2);
      hRate = hRate * (1 - regression) + 1.35 * regression;
      aRate = aRate * (1 - regression) + 1.35 * regression;
      adjustments.push(`Early season: regressing to mean (+${(regression * 100).toFixed(0)}%)`);
    }

    // Form trend
    if (context.formTrend !== undefined && Math.abs(context.formTrend) > 0.2) {
      const formAdjustment = context.formTrend * 0.15;
      hRate *= 1 + formAdjustment;
      adjustments.push(`Form trend: ${context.formTrend > 0 ? 'improving' : 'declining'} (${(Math.abs(formAdjustment) * 100).toFixed(0)}%)`);
    }

    return { homeRate: hRate, awayRate: aRate, adjustments };
  }
}

// ============ NBA SEASONAL EXPERT ============

export class NBASeasonalExpert {
  /**
   * Adjust scoring means based on seasonal factors.
   */
  adjust(
    homeMean: number,
    awayMean: number,
    context: SeasonalContext,
  ): { homeMean: number; awayMean: number; adjustments: string[] } {
    const adjustments: string[] = [];
    let hMean = homeMean;
    let aMean = awayMean;

    // Injury effect (NBA has more roster moves)
    if (context.injuryCount && context.injuryCount > 0) {
      const injuryPenalty = Math.min(0.15, context.injuryCount * 0.03);
      hMean *= 1 - injuryPenalty;
      adjustments.push(`Injuries: ${context.injuryCount} players out (-${(injuryPenalty * 100).toFixed(0)}%)`);
    }

    // Season progression: early season adjustment
    if (context.seasonProgress !== undefined && context.seasonProgress < 0.15) {
      const regression = 0.08 * (1 - context.seasonProgress / 0.15);
      hMean = hMean * (1 - regression) + 110 * regression;
      aMean = aMean * (1 - regression) + 110 * regression;
      adjustments.push(`Early season: regressing to mean`);
    }

    // Form trend
    if (context.formTrend !== undefined && Math.abs(context.formTrend) > 0.15) {
      const formAdjustment = context.formTrend * 0.1;
      hMean *= 1 + formAdjustment;
      adjustments.push(`Form: ${context.formTrend > 0 ? 'hot' : 'cold'} streak`);
    }

    return { homeMean: hMean, awayMean: aMean, adjustments };
  }
}

// ============ TENNIS SEASONAL EXPERT ============

export class TennisSeasonalExpert {
  /**
   * Adjust service gap based on seasonal factors.
   */
  adjust(
    serviceGap: number,
    context: SeasonalContext,
  ): { serviceGap: number; adjustments: string[] } {
    const adjustments: string[] = [];
    let gap = serviceGap;

    // Season progression: players improve over the season
    if (context.seasonProgress !== undefined && context.seasonProgress < 0.3) {
      const improvement = 0.02 * (1 - context.seasonProgress / 0.3);
      gap += improvement;
      adjustments.push(`Early season: form improving (+${(improvement * 100).toFixed(1)}%)`);
    }

    // Form trend
    if (context.formTrend !== undefined && Math.abs(context.formTrend) > 0.1) {
      const formAdjustment = context.formTrend * 0.03;
      gap += formAdjustment;
      adjustments.push(`Form: ${context.formTrend > 0 ? 'improving' : 'declining'}`);
    }

    // Injury effect
    if (context.injuryCount && context.injuryCount > 0) {
      const injuryPenalty = Math.min(0.05, context.injuryCount * 0.02);
      gap -= injuryPenalty;
      adjustments.push(`Injury concerns (-${(injuryPenalty * 100).toFixed(1)}%)`);
    }

    return { serviceGap: gap, adjustments };
  }
}

// ============ FACTORY ============

export function createSeasonalExperts() {
  return {
    football: new FootballSeasonalExpert(),
    nba: new NBASeasonalExpert(),
    tennis: new TennisSeasonalExpert(),
  };
}

// ============ SEASONAL CALENDAR ============

/**
 * Determine if a date is in a transfer window for football.
 */
export function isFootballTransferWindow(date: Date): boolean {
  const month = date.getMonth() + 1; // 1-12
  const day = date.getDate();
  
  // January transfer window: Jan 1 - Feb 1
  if (month === 1 || (month === 2 && day <= 1)) return true;
  
  // Summer transfer window: Jun 15 - Sep 1
  if (month === 6 && day >= 15) return true;
  if (month === 7 || month === 8) return true;
  if (month === 9 && day <= 1) return true;
  
  return false;
}

/**
 * Calculate season progress for football (approximate).
 */
export function footballSeasonProgress(date: Date): number {
  const month = date.getMonth() + 1;
  const day = date.getDate();
  
  // Season starts mid-August, ends mid-May
  const seasonStart = new Date(date.getFullYear(), 7, 15); // Aug 15
  const seasonEnd = new Date(date.getFullYear() + 1, 4, 15); // May 15 next year
  
  let current = date;
  if (month >= 8) {
    // Aug-Dec: current season
    current = date;
  } else {
    // Jan-May: previous season
    current = new Date(date.getFullYear() - 1, month - 1, day);
  }
  
  const totalDays = (seasonEnd.getTime() - seasonStart.getTime()) / (1000 * 60 * 60 * 24);
  const elapsedDays = (current.getTime() - seasonStart.getTime()) / (1000 * 60 * 60 * 24);
  
  return Math.max(0, Math.min(1, elapsedDays / totalDays));
}

/**
 * Calculate season progress for NBA (approximate).
 */
export function nbaSeasonProgress(date: Date): number {
  const month = date.getMonth() + 1;
  
  // NBA season: mid-October to mid-June
  const seasonStart = new Date(date.getFullYear(), 9, 15); // Oct 15
  const seasonEnd = new Date(date.getFullYear() + 1, 5, 15); // Jun 15 next year
  
  let current = date;
  if (month >= 10 || month <= 6) {
    if (month >= 10) {
      current = date;
    } else {
      current = new Date(date.getFullYear() - 1, month - 1, date.getDate());
    }
  } else {
    // Off-season
    return 0;
  }
  
  const totalDays = (seasonEnd.getTime() - seasonStart.getTime()) / (1000 * 60 * 60 * 24);
  const elapsedDays = (current.getTime() - seasonStart.getTime()) / (1000 * 60 * 60 * 24);
  
  return Math.max(0, Math.min(1, elapsedDays / totalDays));
}

/**
 * Calculate season progress for tennis (approximate).
 */
export function tennisSeasonProgress(date: Date): number {
  const month = date.getMonth() + 1;
  
  // Tennis season: mid-January to mid-November
  const seasonStart = new Date(date.getFullYear(), 0, 15); // Jan 15
  const seasonEnd = new Date(date.getFullYear(), 10, 15); // Nov 15
  
  const totalDays = (seasonEnd.getTime() - seasonStart.getTime()) / (1000 * 60 * 60 * 24);
  const elapsedDays = (date.getTime() - seasonStart.getTime()) / (1000 * 60 * 60 * 24);
  
  return Math.max(0, Math.min(1, elapsedDays / totalDays));
}
