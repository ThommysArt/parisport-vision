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

      const sets = score.match(/\d+-\d+/g)?.map(s => {
        const [a, b] = s.split("-").map(Number);
        return [a, b];
      }) || [];

      const bestOf = parseInt(get("best_of"), 10) || 3;
      if (sets.length > bestOf) continue;
      if (sets.some(([a, b]) => Math.max(a, b) > 7)) continue;
      if (/ATP Cup|Next Gen/i.test(get("tourney_name"))) continue;

      matches.push({
        day,
        winner: get("winner_name"),
        loser: get("loser_name"),
        wNorm: normalizeName(get("winner_name")),
        lNorm: normalizeName(get("loser_name")),
        wRank: num("winner_rank") || undefined,
        lRank: num("loser_rank") || undefined,
        wHeight: num("winner_ht") || undefined,
        lHeight: num("loser_ht") || undefined,
        wAge: parseFloat(get("winner_age")) || undefined,
        lAge: parseFloat(get("loser_age")) || undefined,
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
  return {
    all: [0,0,0,0,0,0,0,0,0,0,0,0],
    Hard: [0,0,0,0,0,0,0,0,0,0,0,0],
    Clay: [0,0,0,0,0,0,0,0,0,0,0,0],
    Grass: [0,0,0,0,0,0,0,0,0,0,0,0],
    rating: [1500], // Elo rating
    bio: [0, 0, 0, 0, 0], // height, age, stamp, first, appearances
  };
}

function addToProfile(profile, line, surface) {
  for (let i = 0; i < 12; i++) {
    profile.all[i] += line[i];
    if (surface && profile[surface]) profile[surface][i] += line[i];
  }
  profile.bio[4]++; // appearances
}

// Elo update: K=24, expected score based on rating difference
function updateElo(winnerElo, loserElo, winnerWon) {
  const expected = 1 / (1 + Math.pow(10, (loserElo - winnerElo) / 400));
  const K = 24;
  const delta = K * ((winnerWon ? 1 : 0) - expected);
  return [winnerElo + delta, loserElo - delta];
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
        dateSnapshot.set(m.wNorm, {
          all: [...p.all], Hard: [...p.Hard], Clay: [...p.Clay], Grass: [...p.Grass],
          rating: [...p.rating], bio: [...p.bio],
        });
      }
      if (!dateSnapshot.has(m.lNorm)) {
        const p = getProfile(m.lNorm);
        dateSnapshot.set(m.lNorm, {
          all: [...p.all], Hard: [...p.Hard], Clay: [...p.Clay], Grass: [...p.Grass],
          rating: [...p.rating], bio: [...p.bio],
        });
      }
    }
    for (const m of dayMatches) {
      snapshots.set(m, { wProfile: dateSnapshot.get(m.wNorm), lProfile: dateSnapshot.get(m.lNorm) });
    }
    // Update profiles with this date's results
    for (const m of dayMatches) {
      const wProfile = getProfile(m.wNorm);
      const lProfile = getProfile(m.lNorm);
      addToProfile(wProfile, buildProfileLine(m.w, m.l, true), m.surface);
      addToProfile(lProfile, buildProfileLine(m.l, m.w, false), m.surface);
      // Update elo
      const [newW, newL] = updateElo(wProfile.rating[0], lProfile.rating[0], true);
      wProfile.rating[0] = newW;
      lProfile.rating[0] = newL;
      // Update bio
      if (m.wHeight) wProfile.bio[0] = m.wHeight;
      if (m.lHeight) lProfile.bio[0] = m.lHeight;
      if (m.wAge) wProfile.bio[1] = m.wAge;
      if (m.lAge) lProfile.bio[1] = m.lAge;
    }
  }
  return { sorted, snapshots };
}

async function evaluate(tour, matches, analyze, setDynamicProfiles) {
  console.log(`  Pre-computing profiles for ${tour}...`);
  const { sorted, snapshots } = precomputeProfiles(matches);
  console.log(`  Evaluating ${sorted.length} matches...`);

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
      // Validate the match score before generating events
      const sets = m.sets;
      const valid =
        [3, 5].includes(m.bestOf) &&
        sets.length <= m.bestOf &&
        sets.every(([x, y]) => Number.isInteger(x) && Number.isInteger(y) && Math.max(x, y) >= 6) &&
        sets.filter(([x, y]) => x > y).length === (m.bestOf + 1) / 2 &&
        sets.length > 0 &&
        sets[sets.length - 1][0] > sets[sets.length - 1][1];

      const row = {
        sets: valid ? sets : undefined,
        stats: [m.w, m.l],
      };
      const actualWinner = flip ? 0 : 1;
      const events = tennisEvents(a, names, valid ? row : undefined, m.bestOf, actualWinner);
      const sc = setCount(a, m.bestOf, valid ? sets : undefined);
      if (sc.p && sc.actual != null && sc.actual >= 0) events.push(sc);
      allEvents.push(...events);
    }
  }

  setDynamicProfiles(null);

  let report;
  try {
    report = eventReport(allEvents);
  } catch (err) {
    console.log("eventReport error:", err.message);
    for (const e of allEvents) {
      const { actual, line, p } = e;
      if (actual == null) continue;
      const invalid =
        !Number.isInteger(actual) ||
        actual < 0 ||
        (line != null && (!Number.isFinite(line) || line % 1 !== 0.5)) ||
        (line == null && actual >= (Array.isArray(p) ? p.length : 2));
      if (invalid) console.log("INVALID EVENT:", JSON.stringify(e));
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
      brier: report.brier !== null ? +report.brier.toFixed(4) : null,
      longestAt95: report.longestAt95,
      reached: report.reached,
      confident: report.confident,
      confidentHits: report.confidentHits,
    },
  };
}

console.log("Loading matches...");
const atpMatches = loadMatches("ATP");
const wtaMatches = loadMatches("WTA");
console.log(`ATP: ${atpMatches.length}, WTA: ${wtaMatches.length}`);

const { analyze } = await import("../packages/model/courtModel.ts");
const { setDynamicProfiles } = await import("../packages/model/courtSources.ts");

console.log("\nEvaluating ATP with events + elo...");
console.log("ATP:", JSON.stringify(await evaluate("ATP", atpMatches, analyze, setDynamicProfiles), null, 2));

console.log("\nEvaluating WTA with events + elo...");
console.log("WTA:", JSON.stringify(await evaluate("WTA", wtaMatches, analyze, setDynamicProfiles), null, 2));
