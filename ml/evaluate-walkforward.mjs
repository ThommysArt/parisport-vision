import { readFileSync, existsSync } from "node:fs";
import { join } from "node:path";

const cache = process.env.COURT_CACHE || ".court-cache";
const serveStatsDir = "/tmp/tennis-serve-stats";

// Parse CSV line (simple split, no quoted fields with commas in this data)
function parseCSVLine(line) {
  const parts = line.split(",");
  return parts;
}

// Read all matches from CSV files with serve stats
function loadMatches(tour) {
  const matches = [];
  const years = tour === "ATP"
    ? Array.from({ length: 11 }, (_, i) => 2016 + i) // 2016-2026
    : Array.from({ length: 11 }, (_, i) => 2016 + i);

  for (const year of years) {
    let path;
    if (tour === "ATP") {
      path = join(serveStatsDir, `atp_${year}.csv`);
    } else {
      path = join(cache, `${year}_wta.csv`);
    }
    if (!existsSync(path)) continue;

    let content = readFileSync(path, "utf8");
    // Strip BOM if present
    if (content.charCodeAt(0) === 0xFEFF) content = content.slice(1);
    const lines = content.split("\n").filter(l => l.trim());
    const header = parseCSVLine(lines[0]);
    const idx = {};
    header.forEach((h, i) => { idx[h] = i; });

    for (let i = 1; i < lines.length; i++) {
      const parts = parseCSVLine(lines[i]);
      if (parts.length < header.length) continue;

      const get = (key) => parts[idx[key]] || "";
      const num = (key) => {
        const v = get(key);
        return v ? parseInt(v, 10) || 0 : 0;
      };

      const score = get("score");
      if (/RET|W\/O|DEF/i.test(score)) continue;
      if (!/^\d+-\d+/.test(score)) continue;

      const wSvpt = num("w_svpt"), lSvpt = num("l_svpt");
      if (wSvpt < 12 || lSvpt < 12) continue;

      const day = get("tourney_date");
      if (day.length !== 8) continue;

      matches.push({
        day,
        winner: get("winner_name"),
        loser: get("loser_name"),
        surface: get("surface"),
        score,
        bestOf: parseInt(get("best_of"), 10) || 3,
        tourney: get("tourney_name"),
        round: get("round"),
        // Winner stats
        w: {
          svpt: wSvpt,
          firstIn: num("w_1stIn"),
          firstWon: num("w_1stWon"),
          secondWon: num("w_2ndWon"),
          ace: num("w_ace"),
          df: num("w_df"),
          bpSaved: num("w_bpSaved"),
          bpFaced: num("w_bpFaced"),
        },
        // Loser stats
        l: {
          svpt: lSvpt,
          firstIn: num("l_1stIn"),
          firstWon: num("l_1stWon"),
          secondWon: num("l_2ndWon"),
          ace: num("l_ace"),
          df: num("l_df"),
          bpSaved: num("l_bpSaved"),
          bpFaced: num("l_bpFaced"),
        },
      });
    }
  }
  return matches;
}

// Build the 12-element profile line for a player in a match
function buildLine(player, opp, isWinner) {
  return [
    1,                                    // matches
    isWinner ? 1 : 0,                     // wins
    player.svpt,                          // service points
    player.firstIn,                       // first serves in
    player.firstWon,                      // first serves won
    player.secondWon,                     // second serves won
    player.ace,                           // aces
    player.df,                            // double faults
    opp.svpt,                             // return points (opp svpt)
    opp.svpt - opp.firstWon - opp.secondWon, // return points won
    player.bpSaved,                       // break points saved
    player.bpFaced,                       // break points faced
  ];
}

// Initialize empty profile
function emptyProfile() {
  return {
    all: [0,0,0,0,0,0,0,0,0,0,0,0],
    Hard: [0,0,0,0,0,0,0,0,0,0,0,0],
    Clay: [0,0,0,0,0,0,0,0,0,0,0,0],
    Grass: [0,0,0,0,0,0,0,0,0,0,0,0],
  };
}

function addToProfile(profile, line, surface) {
  for (let i = 0; i < 12; i++) {
    profile.all[i] += line[i];
    if (surface && profile[surface]) {
      profile[surface][i] += line[i];
    }
  }
}

// Normalize name for profile lookup
function normalizeName(name) {
  return name.normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");
}

// Main walk-forward evaluation
function evaluate(tour, matches, analyze, setDynamicProfiles) {
  // Sort by date
  const sorted = [...matches].sort((a, b) => a.day.localeCompare(b.day));

  // Running profiles per player
  const profiles = new Map(); // normalizedName -> profile object

  const getProfile = (name) => {
    const key = normalizeName(name);
    if (!profiles.has(key)) profiles.set(key, emptyProfile());
    return profiles.get(key);
  };

  const results = [];
  let withWins = 0;
  const progressInterval = Math.max(1, Math.floor(sorted.length / 20));

  for (let idx = 0; idx < sorted.length; idx++) {
    const m = sorted[idx];
    if (idx % progressInterval === 0) {
      console.log(`  [${tour}] ${idx}/${sorted.length} (${(idx/sorted.length*100).toFixed(0)}%)`);
    }
    const at = `${m.day.slice(0,4)}-${m.day.slice(4,6)}-${m.day.slice(6)}T12:00Z`;

    // Build dynamic profiles for both players (from PRIOR matches only)
    const wProfile = getProfile(m.winner);
    const lProfile = getProfile(m.loser);

    const dynamicProfiles = {
      [tour]: new Map([
        [normalizeName(m.winner), wProfile],
        [normalizeName(m.loser), lProfile],
      ]),
    };
    setDynamicProfiles(dynamicProfiles);

    // Alternate p1/p2
    const flip = results.length % 2 === 0;
    const names = flip ? [m.winner, m.loser] : [m.loser, m.winner];
    const winnerIdx = flip ? 0 : 1;

    const g = {
      id: `eval:${results.length}`,
      at,
      tour,
      sides: names.map((name, i) => ({ name, id: String(i) })),
      title: m.tourney,
      bestOf: m.bestOf,
      state: "scheduled",
      timed: true,
    };

    const a = analyze(g, [], Date.parse(at) + 1, 0, undefined, 10);
    let wins = a.wins;
    if (wins.length) withWins++;
    else wins = [0.5, 0.5]; // fallback

    const correct = wins[winnerIdx] >= 0.5 ? 1 : 0;
    const brier = (1 - wins[winnerIdx]) ** 2;

    // Total games from score
    const total = m.score.replace(/\(\d+\)/g, "").match(/\d+/g)?.reduce((x, y) => x + Number(y), 0) || 0;

    results.push({ correct, brier, total, hasModel: a.wins.length > 0 });

    // Update running profiles with this match's stats
    const wLine = buildLine(m.w, m.l, true);
    const lLine = buildLine(m.l, m.w, false);
    addToProfile(wProfile, wLine, m.surface);
    addToProfile(lProfile, lLine, m.surface);
  }

  setDynamicProfiles(null);

  const n = results.length;
  const accuracy = results.filter(r => r.correct).length / n;
  const brier = results.reduce((a, r) => a + r.brier, 0) / n;
  const modelCount = results.filter(r => r.hasModel).length;

  return {
    n,
    withModel: modelCount,
    modelPct: +((modelCount / n) * 100).toFixed(1),
    accuracy: +(accuracy * 100).toFixed(2),
    brier: +brier.toFixed(4),
  };
}

// Main
console.log("Loading matches...");
const atpMatches = loadMatches("ATP");
const wtaMatches = loadMatches("WTA");
console.log(`ATP: ${atpMatches.length} matches`);
console.log(`WTA: ${wtaMatches.length} matches`);

// Import model
const { analyze } = await import("../packages/model/courtModel.ts");
const { setDynamicProfiles } = await import("../packages/model/courtSources.ts");

console.log("\nEvaluating ATP (walk-forward)...");
const atpResult = evaluate("ATP", atpMatches, analyze, setDynamicProfiles);
console.log("ATP:", atpResult);

console.log("\nEvaluating WTA (walk-forward)...");
const wtaResult = evaluate("WTA", wtaMatches, analyze, setDynamicProfiles);
console.log("WTA:", wtaResult);
