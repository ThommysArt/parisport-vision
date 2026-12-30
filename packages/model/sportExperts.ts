// Multi-sport expert system.
// Dedicated experts for football, NBA, and tennis.

import { markets, poisson } from "./index.ts";

// ============ SHARED TYPES ============

export type ExpertPrediction = {
  probabilities: number[];
  confidence: number;
  pick: number;
  label: string;
};

// ============ FOOTBALL EXPERTS ============

export class FootballWinnerExpert {
  predict(homeRate: number, awayRate: number, dependence = 0): ExpertPrediction {
    const m = markets(homeRate, awayRate, dependence);
    const pick = m.result.indexOf(Math.max(...m.result));
    return {
      probabilities: m.result,
      confidence: Math.max(...m.result),
      pick,
      label: "football_winner",
    };
  }
}

export class FootballTotalGoalsExpert {
  predict(homeRate: number, awayRate: number): ExpertPrediction[] {
    const totalRate = homeRate + awayRate;
    const p = poisson(totalRate);
    const predictions: ExpertPrediction[] = [];
    const lines = [0.5, 1.5, 2.5, 3.5, 4.5];

    for (const threshold of lines) {
      let pOver = 0;
      for (let goals = Math.ceil(threshold); goals < p.length; goals++) {
        pOver += p[goals];
      }
      const pUnder = 1 - pOver;
      predictions.push({
        probabilities: [pUnder, pOver],
        confidence: Math.max(pOver, pUnder),
        pick: pOver > 0.5 ? 1 : 0,
        label: `football_over_${threshold}`,
      });
    }
    return predictions;
  }
}

export class FootballBTTSEpert {
  predict(homeRate: number, awayRate: number): ExpertPrediction {
    const pHomeScore = 1 - Math.exp(-homeRate);
    const pAwayScore = 1 - Math.exp(-awayRate);
    const pBoth = pHomeScore * pAwayScore;
    return {
      probabilities: [1 - pBoth, pBoth],
      confidence: Math.max(pBoth, 1 - pBoth),
      pick: pBoth > 0.5 ? 1 : 0,
      label: "football_btts",
    };
  }
}

// ============ NBA EXPERTS ============

export class NBAWinnerExpert {
  predict(homeMargin: number, scale: number): ExpertPrediction {
    // Logistic model for NBA winner
    const p = 1 / (1 + Math.exp(-homeMargin / scale));
    const probs = [p, 1 - p];
    const pick = p > 0.5 ? 0 : 1;
    return {
      probabilities: probs,
      confidence: Math.max(p, 1 - p),
      pick,
      label: "nba_winner",
    };
  }
}

export class NBATotalPointsExpert {
  predict(homeMean: number, awayMean: number): ExpertPrediction[] {
    // NBA total points typically range from 180 to 240
    // Use normal distribution approximation
    const totalMean = homeMean + awayMean;
    const totalStd = Math.sqrt(homeMean + awayMean) * 1.2; // Approximate std
    const predictions: ExpertPrediction[] = [];
    const lines = [200.5, 210.5, 220.5, 230.5];

    for (const threshold of lines) {
      // Normal CDF approximation
      const z = (threshold - totalMean) / totalStd;
      const pOver = 1 - normalCDF(z);
      const pUnder = 1 - pOver;
      predictions.push({
        probabilities: [pUnder, pOver],
        confidence: Math.max(pOver, pUnder),
        pick: pOver > 0.5 ? 1 : 0,
        label: `nba_over_${threshold}`,
      });
    }
    return predictions;
  }
}

export class NBAPlayerPointsExpert {
  predict(playerMean: number, playerStd: number): ExpertPrediction[] {
    const predictions: ExpertPrediction[] = [];
    const lines = [15.5, 20.5, 25.5, 30.5];

    for (const threshold of lines) {
      const z = (threshold - playerMean) / playerStd;
      const pOver = 1 - normalCDF(z);
      const pUnder = 1 - pOver;
      predictions.push({
        probabilities: [pUnder, pOver],
        confidence: Math.max(pOver, pUnder),
        pick: pOver > 0.5 ? 1 : 0,
        label: `nba_player_over_${threshold}`,
      });
    }
    return predictions;
  }
}

// ============ TENNIS EXPERTS ============

export class TennisWinnerExpert {
  predict(serviceGap: number): ExpertPrediction {
    // Tennis winner based on service gap
    // serviceGap is the difference in service point win probability
    const p = 1 / (1 + Math.exp(-serviceGap * 18)); // Scale factor
    const probs = [p, 1 - p];
    const pick = p > 0.5 ? 0 : 1;
    return {
      probabilities: probs,
      confidence: Math.max(p, 1 - p),
      pick,
      label: "tennis_winner",
    };
  }
}

export class TennisTotalGamesExpert {
  predict(player1Serve: number, player2Serve: number, bestOf = 3): ExpertPrediction[] {
    // Estimate total games based on serve percentages
    // Better servers lead to shorter matches
    const avgServe = (player1Serve + player2Serve) / 2;
    const expectedGames = bestOf === 3 ? 18 + (0.64 - avgServe) * 40 : 28 + (0.64 - avgServe) * 60;
    const std = 4;

    const predictions: ExpertPrediction[] = [];
    const lines = [17.5, 21.5, 25.5, 29.5];

    for (const threshold of lines) {
      const z = (threshold - expectedGames) / std;
      const pOver = 1 - normalCDF(z);
      const pUnder = 1 - pOver;
      predictions.push({
        probabilities: [pUnder, pOver],
        confidence: Math.max(pOver, pUnder),
        pick: pOver > 0.5 ? 1 : 0,
        label: `tennis_over_${threshold}`,
      });
    }
    return predictions;
  }
}

export class TennisAcesExpert {
  predict(playerServe: number, acesPerMatch: number): ExpertPrediction[] {
    const predictions: ExpertPrediction[] = [];
    const lines = [3.5, 5.5, 7.5];

    for (const threshold of lines) {
      // Poisson approximation for aces
      const p = poisson(acesPerMatch);
      let pOver = 0;
      for (let aces = Math.ceil(threshold); aces < p.length; aces++) {
        pOver += p[aces];
      }
      const pUnder = 1 - pOver;
      predictions.push({
        probabilities: [pUnder, pOver],
        confidence: Math.max(pOver, pUnder),
        pick: pOver > 0.5 ? 1 : 0,
        label: `tennis_aces_over_${threshold}`,
      });
    }
    return predictions;
  }
}

// ============ HELPER ============

function normalCDF(z: number): number {
  // Approximation of normal CDF
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

// ============ FACTORY ============

export function createFootballExperts(homeRate: number, awayRate: number, dependence = 0) {
  return {
    winner: new FootballWinnerExpert().predict(homeRate, awayRate, dependence),
    totalGoals: new FootballTotalGoalsExpert().predict(homeRate, awayRate),
    btts: new FootballBTTSEpert().predict(homeRate, awayRate),
  };
}

export function createNBAExperts(homeMean: number, awayMean: number, homeMargin: number, scale: number) {
  return {
    winner: new NBAWinnerExpert().predict(homeMargin, scale),
    totalPoints: new NBATotalPointsExpert().predict(homeMean, awayMean),
  };
}

export function createTennisExperts(player1Serve: number, player2Serve: number, serviceGap: number, bestOf = 3) {
  return {
    winner: new TennisWinnerExpert().predict(serviceGap),
    totalGames: new TennisTotalGamesExpert().predict(player1Serve, player2Serve, bestOf),
  };
}
