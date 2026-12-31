import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { eventReport } from "../packages/model/events.ts";
import { tennisEvents, setCount } from "./tennis-events.mjs";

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

      // Parse sets
      const sets = score.match(/\d+-\d+/g)?.map(s => {
        const [a, b] = s.split("-").map(Number);
        return [a, b];
      }) || [];

      // Filter out non-standard scoring (ATP Cup, Next Gen Finals use 4-game sets)
      const bestOf = parseInt(get("best_of"), 10) || 3;
      if (sets.length > bestOf) continue; // More sets than best-of allows
      if (sets.some(([a, b]) => Math.max(a, b) > 7)) continue; // Invalid set score
      if (/ATP Cup|Next Gen/i.test(get("tourney_name"))) continue;

      matches.push({
        day,
        winner: get("winner_name"),
        loser: get("loser_name"),
        wNorm: normalizeName(get("winner_name")),
        lNorm: normalizeName(get("loser_name")),
        wRank: num("winner_rank") || undefined,
        lRank: num("loser_rank") || undefined,
        surface: get("surface"),
        score,
        bestOf,
        tourney: get("tourney_name"),
        sets,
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

function precomputeProfiles(matches) {
  const sorted = [...matches].sort((a, b) => a.day.localeCompare(b.day));
  const profiles = new Map();
  const getProfile = (norm) => {
    if (!profiles.has(norm)) profiles.set(norm, emptyProfile());
    return profiles.get(norm);
  };

  const byDate = new Map();
  for (const m of sorted) {
    if (!byDate.has(m.day)) byDate.set(m.day, []);
    byDate.get(m.day).push(m);
  }
  const dates = [...byDate.keys()].sort();

  const snapshots = new Map();
  for (const day of dates) {
    const dayMatches = byDate.get(day);
    const dateSnapshot = new Map();
    for (const m of dayMatches) {
      if (!dateSnapshot.has(m.wNorm)) {
        const p = getProfile(m.wNorm);
        dateSnapshot.set(m.wNorm, { all: [...p.all], Hard: [...p.Hard], Clay: [...p.Clay], Grass: [...p.Grass] });
      }
      if (!dateSnapshot.has(m.lNorm)) {
        const p = getProfile(m.lNorm);
        dateSnapshot.set(m.lNorm, { all: [...p.all], Hard: [...p.Hard], Clay: [...p.Clay], Grass: [...p.Grass] });
      }
    }
    for (const m of dayMatches) {
      snapshots.set(m, { wProfile: dateSnapshot.get(m.wNorm), lProfile: dateSnapshot.get(m.lNorm) });
    }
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

  // Collect all events across all matches
  const allEvents = [];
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
      sides: names.map((name, idx) => ({
        name,
        id: String(idx),
        rank: flip ? (idx === 0 ? m.wRank : m.lRank) : (idx === 0 ? m.lRank : m.wRank),
      })),
      title: m.tourney, bestOf: m.bestOf, state: "scheduled", timed: true,
    };

    const a = analyze(g, [], Date.parse(at) + 1, 0, undefined, 1);
    const hasModel = a.wins.length > 0;
    if (hasModel) modelCount++; else missingCount++;

    if (hasModel) {
      // Build the row object expected by tennisEvents
      // tennisEvents expects stats[0]=winner, stats[1]=loser, always.
      // The 'winner' parameter (index in names) handles the name mapping.
      const row = {
        sets: m.sets, // always [winnerGames, loserGames]
        stats: [m.w, m.l], // always [winnerStats, loserStats]
      };
      // Determine actual winner index (0 = first name, 1 = second name)
      const actualWinner = flip ? 0 : 1; // winner is always m.winner
      const events = tennisEvents(a, names, row, m.bestOf, actualWinner);
      // Also add set count distribution
      const sc = setCount(a, m.bestOf, row.sets);
      if (sc.p) events.push(sc);
      // Filter out events with invalid actual values
      const validEvents = events.filter(e => {
        if (e.actual == null) return false;
        if (!Number.isInteger(e.actual) || e.actual < 0) return false;
        if (e.line != null && (!Number.isFinite(e.line) || e.line % 1 !== 0.5)) return false;
        return true;
      });
      allEvents.push(...validEvents);
    }
  }

  setDynamicProfiles(null);

  // Use eventReport to compute accuracy at 85% coverage
  let report;
  try {
    report = eventReport(allEvents);
  } catch (err) {
    // Find and log invalid events
    console.log("eventReport error:", err.message);
    for (const e of allEvents) {
      const { actual, line, p } = e;
      if (actual == null) continue;
      const invalid =
        !Number.isInteger(actual) ||
        actual < 0 ||
        (line != null && (!Number.isFinite(line) || line % 1 !== 0.5)) ||
        (line == null && actual >= (Array.isArray(p) ? p.length : 2));
      if (invalid) {
        console.log("INVALID EVENT:", JSON.stringify(e));
      }
    }
    throw err;
  }

  return {
    totalMatches: modelCount + missingCount,
    withModel: modelCount,
    missingModel: missingCount,
    modelPct: +((modelCount / (modelCount + missingCount)) * 100).toFixed(1),
    totalEvents: allEvents.length,
    report: {
      tests: report.tests,
      issued: report.issued,
      settled: report.settled,
      hits: report.hits,
      required: report.required,
      accuracy: report.accuracy !== null ? +(report.accuracy * 100).toFixed(2) : null,
      selectedHits: report.selectedHits,
      selectedSettled: report.selectedSettled,
      brier: report.brier !== null ? +report.brier.toFixed(4) : null,
      longestAt95: report.longestAt95,
      reached: report.reached,
      verified: report.verified ? {
        prefix: report.verified.prefix,
        accuracy: +(report.verified.accuracy * 100).toFixed(2),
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

console.log("\nEvaluating ATP with events...");
console.log("ATP:", JSON.stringify(await evaluate("ATP", atpMatches, analyze, setDynamicProfiles), null, 2));

console.log("\nEvaluating WTA with events...");
console.log("WTA:", JSON.stringify(await evaluate("WTA", wtaMatches, analyze, setDynamicProfiles), null, 2));
