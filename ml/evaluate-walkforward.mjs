import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const cache = process.env.COURT_CACHE || ".court-cache";
const serveStatsDir = "/tmp/tennis-serve-stats";

function parseCSVLine(line) { return line.split(","); }

function normalizeName(name) {
  return name.normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");
}

function loadMatches(tour) {
  const matches = [];
  const years = Array.from({ length: 11 }, (_, i) => 2016 + i);
  for (const year of years) {
    const path = tour === "ATP"
      ? join(serveStatsDir, `atp_${year}.csv`)
      : join(cache, `${year}_wta.csv`);
    if (!existsSync(path)) continue;
    let content = readFileSync(path, "utf8");
    if (content.charCodeAt(0) === 0xFEFF) content = content.slice(1);
    const lines = content.split("\n").filter(l => l.trim());
    const header = parseCSVLine(lines[0]);
    const idx = {};
    header.forEach((h, i) => { idx[h] = i; });
    for (let i = 1; i < lines.length; i++) {
      const parts = parseCSVLine(lines[i]);
      if (parts.length < header.length) continue;
      const get = (k) => parts[idx[k]] || "";
      const num = (k) => { const v = get(k); return v ? parseInt(v, 10) || 0 : 0; };
      const score = get("score");
      if (/RET|W\/O|DEF/i.test(score)) continue;
      if (!/^\d+-\d+/.test(score)) continue;
      if (num("w_svpt") < 12 || num("l_svpt") < 12) continue;
      const day = get("tourney_date");
      if (day.length !== 8) continue;
      matches.push({
        day,
        winner: get("winner_name"),
        loser: get("loser_name"),
        wNorm: normalizeName(get("winner_name")),
        lNorm: normalizeName(get("loser_name")),
        surface: get("surface"),
        score,
        bestOf: parseInt(get("best_of"), 10) || 3,
        tourney: get("tourney_name"),
        w: { svpt: num("w_svpt"), firstIn: num("w_1stIn"), firstWon: num("w_1stWon"), secondWon: num("w_2ndWon"), ace: num("w_ace"), df: num("w_df"), bpSaved: num("w_bpSaved"), bpFaced: num("w_bpFaced") },
        l: { svpt: num("l_svpt"), firstIn: num("l_1stIn"), firstWon: num("l_1stWon"), secondWon: num("l_2ndWon"), ace: num("l_ace"), df: num("l_df"), bpSaved: num("l_bpSaved"), bpFaced: num("l_bpFaced") },
      });
    }
  }
  return matches;
}

function buildProfileLine(player, opp, isWinner) {
  return [
    1, isWinner ? 1 : 0, player.svpt, player.firstIn, player.firstWon,
    player.secondWon, player.ace, player.df, opp.svpt,
    opp.svpt - opp.firstWon - opp.secondWon,
    player.bpSaved, player.bpFaced,
  ];
}

function emptyProfile() {
  return { all: [0,0,0,0,0,0,0,0,0,0,0,0], Hard: [0,0,0,0,0,0,0,0,0,0,0,0], Clay: [0,0,0,0,0,0,0,0,0,0,0,0], Grass: [0,0,0,0,0,0,0,0,0,0,0,0] };
}

function addToProfile(profile, line, surface) {
  for (let i = 0; i < 12; i++) {
    profile.all[i] += line[i];
    if (surface && profile[surface]) profile[surface][i] += line[i];
  }
}

// Pre-compute profile snapshot for each match (from prior matches only, date-frozen)
function precomputeProfiles(matches) {
  const sorted = [...matches].sort((a, b) => a.day.localeCompare(b.day));
  const profiles = new Map();
  const getProfile = (norm) => {
    if (!profiles.has(norm)) profiles.set(norm, emptyProfile());
    return profiles.get(norm);
  };

  // Group by date
  const byDate = new Map();
  for (const m of sorted) {
    if (!byDate.has(m.day)) byDate.set(m.day, []);
    byDate.get(m.day).push(m);
  }
  const dates = [...byDate.keys()].sort();

  // For each date, snapshot profiles BEFORE updating with that date's results
  const snapshots = new Map(); // match index -> { wProfile, lProfile }
  for (const day of dates) {
    const dayMatches = byDate.get(day);
    // Snapshot: create shallow copies of current profiles
    const dateSnapshot = new Map();
    for (const m of dayMatches) {
      const wNorm = m.wNorm, lNorm = m.lNorm;
      if (!dateSnapshot.has(wNorm)) {
        const p = getProfile(wNorm);
        dateSnapshot.set(wNorm, { all: [...p.all], Hard: [...p.Hard], Clay: [...p.Clay], Grass: [...p.Grass] });
      }
      if (!dateSnapshot.has(lNorm)) {
        const p = getProfile(lNorm);
        dateSnapshot.set(lNorm, { all: [...p.all], Hard: [...p.Hard], Clay: [...p.Clay], Grass: [...p.Grass] });
      }
    }
    // Store snapshot reference for each match
    for (const m of dayMatches) {
      snapshots.set(m, { wProfile: dateSnapshot.get(m.wNorm), lProfile: dateSnapshot.get(m.lNorm) });
    }
    // Now update profiles with this date's results
    for (const m of dayMatches) {
      addToProfile(getProfile(m.wNorm), buildProfileLine(m.w, m.l, true), m.surface);
      addToProfile(getProfile(m.lNorm), buildProfileLine(m.l, m.w, false), m.surface);
    }
  }
  return { sorted, snapshots };
}

async function evaluate(tour, matches, analyze, setDynamicProfiles) {
  console.log(`  Pre-computing profiles for ${tour}...`);
  const { sorted, snapshots } = precomputeProfiles(matches);
  console.log(`  Evaluating ${sorted.length} matches...`);

  const results = [];
  let modelCount = 0, missingCount = 0;
  const progressInterval = Math.max(1, Math.floor(sorted.length / 20));

  for (let i = 0; i < sorted.length; i++) {
    const m = sorted[i];
    if (i % progressInterval === 0) {
      console.log(`  [${tour}] ${i}/${sorted.length} (${(i/sorted.length*100).toFixed(0)}%)`);
    }
    const snap = snapshots.get(m);
    const dateProfiles = new Map([
      [m.wNorm, snap.wProfile],
      [m.lNorm, snap.lProfile],
    ]);
    setDynamicProfiles({ [tour]: dateProfiles });

    const at = `${m.day.slice(0,4)}-${m.day.slice(4,6)}-${m.day.slice(6)}T12:00Z`;
    const flip = i % 2 === 0;
    const names = flip ? [m.winner, m.loser] : [m.loser, m.winner];
    const winnerIdx = flip ? 0 : 1;

    const g = {
      id: `eval:${i}`, at, tour,
      sides: names.map((name, idx) => ({ name, id: String(idx) })),
      title: m.tourney, bestOf: m.bestOf, state: "scheduled", timed: true,
    };

    const a = analyze(g, [], Date.parse(at) + 1, 0, undefined, 1);
    const hasModel = a.wins.length > 0;
    if (hasModel) modelCount++; else missingCount++;

    if (hasModel) {
      const wins = a.wins;
      const winnerCorrect = wins[winnerIdx] >= 0.5 ? 1 : 0;
      const winnerBrier = (1 - wins[winnerIdx]) ** 2;

      // --- Event predictions ---
      // 1. Deciding set (over/under max sets)
      let decidingCorrect = null, decidingProb = null;
      const decidingMarket = a.markets.find(m => m.label === "Deciding set");
      if (decidingMarket) {
        decidingProb = decidingMarket.p;
        const maxSets = m.bestOf === 5 ? 5 : 3;
        const setCount = (m.score.match(/\d+-\d+/g) || []).length;
        const actualDeciding = setCount === maxSets ? 1 : 0;
        const predictedOver = decidingProb > 0.5 ? 1 : 0;
        decidingCorrect = predictedOver === actualDeciding ? 1 : 0;
      }

      // 2. Total games over/under
      let totalGamesCorrect = null;
      const totalGamesLine = a.lines.find(l => l.label === "Total games");
      if (totalGamesLine && totalGamesLine.values.length > 0) {
        const threshold = totalGamesLine.threshold;
        const pOver = totalGamesLine.values.filter(v => v > threshold).length / totalGamesLine.values.length;
        const predictedOver = pOver > 0.5 ? 1 : 0;
        const actualTotal = m.score.replace(/\(\d+\)/g, "").match(/\d+/g)?.reduce((x, y) => x + Number(y), 0) || 0;
        const actualOver = actualTotal > threshold ? 1 : 0;
        totalGamesCorrect = predictedOver === actualOver ? 1 : 0;
      }

      results.push({
        correct: winnerCorrect,
        brier: winnerBrier,
        decidingCorrect,
        decidingProb,
        totalGamesCorrect,
      });
    }
  }

  setDynamicProfiles(null);
  const n = results.length;
  const accuracy = n > 0 ? results.filter(r => r.correct).length / n : 0;
  const brier = n > 0 ? results.reduce((a, r) => a + r.brier, 0) / n : 0;

  // Event accuracies
  const decidingResults = results.filter(r => r.decidingCorrect !== null);
  const decidingAccuracy = decidingResults.length > 0
    ? decidingResults.filter(r => r.decidingCorrect).length / decidingResults.length
    : null;
  const totalGamesResults = results.filter(r => r.totalGamesCorrect !== null);
  const totalGamesAccuracy = totalGamesResults.length > 0
    ? totalGamesResults.filter(r => r.totalGamesCorrect).length / totalGamesResults.length
    : null;

  return {
    totalMatches: modelCount + missingCount,
    withModel: modelCount,
    missingModel: missingCount,
    modelPct: +((modelCount / (modelCount + missingCount)) * 100).toFixed(1),
    scoredN: n,
    accuracy: +(accuracy * 100).toFixed(2),
    brier: +brier.toFixed(4),
    events: {
      decidingSet: decidingAccuracy !== null ? {
        n: decidingResults.length,
        accuracy: +(decidingAccuracy * 100).toFixed(2),
      } : null,
      totalGames: totalGamesAccuracy !== null ? {
        n: totalGamesResults.length,
        accuracy: +(totalGamesAccuracy * 100).toFixed(2),
      } : null,
    },
  };
}

console.log("Loading matches...");
const atpMatches = loadMatches("ATP");
const wtaMatches = loadMatches("WTA");
console.log(`ATP: ${atpMatches.length}, WTA: ${wtaMatches.length}`);

const { analyze } = await import("../packages/model/courtModel.ts");
const { setDynamicProfiles } = await import("../packages/model/courtSources.ts");

console.log("\nEvaluating ATP...");
console.log("ATP:", await evaluate("ATP", atpMatches, analyze, setDynamicProfiles));

console.log("\nEvaluating WTA...");
console.log("WTA:", await evaluate("WTA", wtaMatches, analyze, setDynamicProfiles));
