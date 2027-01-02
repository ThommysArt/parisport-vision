import type { Game } from "./courts.ts";
import type { history } from "./courtSources.ts";
type Rows = ReturnType<typeof history>;
export function features(g: Game, rows: Rows, i: number) {
  function team(r: Rows[number]) {
    const mean = (get: (x: Rows[number][number]) => number, sample = r) =>
      sample.reduce((s, x) => s + get(x), 0) / sample.length;
    const margin = (x: Rows[number][number]) => x.side.points! - x.opp.points!;
    return [
      mean((x) => x.side.points!),
      mean((x) => x.opp.points!),
      mean((x) => x.side.box!.ast),
      mean((x) => x.side.box!.reb),
      mean((x) => x.side.box!.three),
      mean((x) => x.side.box!.attempts),
      mean((x) => x.side.box!.shots + 0.44 * x.side.box!.ft),
      mean((x) => x.side.box!.ast / Math.max(1, x.side.box!.made)),
      mean(margin, r.slice(0, 5)) - mean(margin),
      mean((x) => Number(x.side.winner)),
      Number(Date.parse(g.at) - Date.parse(r[0].game.at) < 36 * 3600000),
    ];
  }
  return [g.neutral ? 0 : i ? -1 : 1, ...team(rows[i]), ...team(rows[1 - i])];
}

// A team's defensive rating should respond less to its opponent's
// unusually hot or cold shooting. Retain the full effect of shot volume.
function shootingDeviation(side: Game["sides"][number]) {
  const box = side.box;
  return box && box.attempts >= box.three && box.three >= 0
    ? 3 * (box.three - 0.36 * box.attempts)
    : 0;
}

// A margin rating in points, updated by each result relative to the opponent
// at tip-off. The archive has at most ~340 days. Keep the same bounded
// lookback in evaluation even if a longer archive is available.
export const ratingDays = 330;
export function scheduleMargin(
  g: Game,
  schedule: { game: Game; age: number }[], // newest finals first
) {
  const teams = new Map<string, { rating: number; age: number; n: number }>();
  const state = (id: string, age: number) => {
    const prior = teams.get(id);
    if (!prior) return { rating: 0, rest: 0, n: 0 };
    const gap = prior.age - age;
    return {
      rating: prior.rating * 2 ** (-gap / 360),
      rest: gap < 1.5 ? -2 : 0,
      n: prior.n,
    };
  };
  const expected = (game: Game, age: number) => {
    const a = state(game.sides[0].id, age);
    const b = state(game.sides[1].id, age);
    const margin =
      (game.neutral ? 0 : 2.2) + a.rating - b.rating + a.rest - b.rest;
    return { a, b, margin };
  };
  for (let i = schedule.length - 1; i >= 0; i--) {
    const { game, age } = schedule[i];
    const [home, away] = game.sides;
    if (
      !Number.isFinite(home.points) ||
      !Number.isFinite(away.points) ||
      home.points === away.points
    )
      continue;
    const { a, b, margin } = expected(game, age);
    const delta = (error: number) => 0.05 * Math.max(-25, Math.min(25, error));
    const error = home.points! - away.points! - margin;
    teams.set(home.id, {
      rating: a.rating + delta(error + 0.7 * shootingDeviation(away)),
      age,
      n: a.n + 1,
    });
    teams.set(away.id, {
      rating: b.rating + delta(-error + 0.7 * shootingDeviation(home)),
      age,
      n: b.n + 1,
    });
  }
  const { a, b, margin } = expected(g, 0);
  // A sparse local feed cannot establish schedule strength on its own.
  const weight = 0.8 * Math.min(1, a.n / 20, b.n / 20);
  return { margin, weight };
}

// Estimate what the schedule and win ratings still miss. Positive means
// more points for the first team relative to the second. Road load and
// shot conversion are separate from the existing back-to-back adjustment.
export function matchupCorrection(
  g: Game,
  schedule: Parameters<typeof scheduleMargin>[1],
) {
  const values = g.sides.map(({ id }, side) => {
    let count = 0,
      road = 0,
      rematches = 0,
      defense = 0,
      boxes = 0;
    for (const { game, age } of schedule) {
      if (
        !(age > 0 && age <= ratingDays) ||
        game.id === g.id ||
        game.state !== "final"
      )
        continue;
      const i = game.sides.findIndex((s) => s.id === id);
      if (i < 0) continue;
      const team = game.sides[i],
        opp = game.sides[1 - i];
      if (
        !Number.isFinite(team.points) ||
        !Number.isFinite(opp.points) ||
        team.points === opp.points
      )
        continue;
      if (age <= 10 && i === 1 && !game.neutral) road++;
      // A direct win has already lifted one rating and lowered the other.
      if (opp.id === g.sides[1 - side].id)
        rematches += Math.sign(team.points! - opp.points!);
      if (count < 5 && opp.box) {
        const made = opp.box.made - opp.box.three;
        const shots = opp.box.shots - opp.box.attempts;
        if (made >= 0 && made <= shots && shots > 0 && shots <= 140) {
          defense += 2 * (made - 0.53 * shots);
          boxes++;
        }
      }
      if (++count === 50) break;
    }
    return { count, road, rematches, defense, boxes };
  });
  const [a, b] = values;
  if (Math.min(a.count, b.count) < 20) return 0;
  const two = a.boxes === 5 && b.boxes === 5 ? (a.defense - b.defense) / 5 : 0;
  const repeat = a.rematches / a.count - b.rematches / b.count;
  const adjustment = 0.15 * (b.road - a.road) - 0.05 * two - 7 * repeat;
  return Math.min(3, Math.max(-3, adjustment));
}

// Learn team strength from wins and losses separately from points scored.
// The graph re-evaluates the whole opposition at the forecast date. Its
// weighted linear equations have the form
// (6 + games) * rating = adjusted margin sum + opponent rating sum.
export function matchStrength(
  g: Game,
  schedule: Parameters<typeof scheduleMargin>[1],
  ridge: number,
  calibrated = true,
) {
  const prior = scheduleMargin(g, schedule);
  const fallback = {
    margin: ridge + prior.weight * (prior.margin - ridge),
    correction: 0,
    recalibration: 0,
    ensemble: false,
    weight: prior.weight,
    scale: 8.4,
    disagreement: false,
  };
  if (!calibrated || prior.weight < 0.8) return fallback;

  const teams = new Map<string, number>();
  const index = (id: string) => {
    if (!teams.has(id)) teams.set(id, teams.size);
    return teams.get(id)!;
  };
  const home = index(g.sides[0].id);
  const away = index(g.sides[1].id);
  for (const { game } of schedule)
    for (const side of game.sides) index(side.id);
  const n = teams.size;
  // Do not allocate an unbounded square matrix from an external feed.
  if (n < 10 || n > 64) return fallback;
  const last = new Float64Array(n).fill(Infinity);
  const slow = new Float64Array(n),
    fast = new Float64Array(n);
  const matrix = new Float64Array(n * n);
  const support = new Float64Array(n).fill(6);
  const residual = new Float64Array(n);
  const advance = (i: number, age: number) => {
    const gap = last[i] - age;
    slow[i] *= 2 ** (-gap / 360);
    fast[i] *= 2 ** (-gap / 100);
    last[i] = age;
    return gap < 1.5 ? -2 : 0;
  };
  for (let i = schedule.length - 1; i >= 0; i--) {
    const { game, age } = schedule[i];
    const [a, b] = game.sides;
    const diff = a.points! - b.points!;
    if (!Number.isFinite(a.points) || !Number.isFinite(b.points) || diff === 0)
      continue;
    const h = index(a.id),
      t = index(b.id);
    const offset = (game.neutral ? 0 : 2.2) + advance(h, age) - advance(t, age);
    function update(rating: Float64Array, gain: number) {
      const expected = rating[h] - rating[t] + offset;
      const p = 1 / (1 + Math.exp(-expected / 8.4));
      const change =
        gain * Math.max(-25, Math.min(25, 34 * (Number(diff > 0) - p)));
      rating[h] += change;
      rating[t] -= change;
    }
    update(slow, 0.025);
    update(fast, 0.11);
    const w = 2 ** (-age / 35);
    support[h] += w;
    support[t] += w;
    matrix[h * n + t] += w;
    matrix[t * n + h] += w;
    residual[h] += w * (diff - offset + 0.7 * shootingDeviation(b));
    residual[t] += w * (-diff + offset + 0.7 * shootingDeviation(a));
  }
  const site = (g.neutral ? 0 : 2.2) + advance(home, 0) - advance(away, 0);
  let current = new Float64Array(n),
    next = new Float64Array(n);
  for (let step = 0; step < 6; step++) {
    for (let i = 0; i < n; i++) {
      let total = residual[i];
      for (let j = 0; j < n; j++) total += matrix[i * n + j] * current[j];
      next[i] = total / support[i];
    }
    [current, next] = [next, current];
  }
  const graph = current[home] - current[away];
  const long = slow[home] - slow[away];
  const short = fast[home] - fast[away];
  // A fast results tracker partly repeats recent margins. In a joint
  // logistic fit the correction is negative, damping short winning streaks.
  const margin =
    1.1 * site +
    0.45 * (prior.margin - site) +
    0.5 * graph +
    0.65 * long -
    0.15 * short;
  // Training seasons showed greater outcome uncertainty before January.
  const scale = new Date(g.at).getUTCMonth() >= 9 ? 8.4 / 0.9 : 8.4;
  // The correction was fitted as a log-odds residual with 8.4 points
  // per logit. Convert it back to units of this season's margin scale.
  const correction = (matchupCorrection(g, schedule) * scale) / 8.4;
  const disagreement = (site + long) * (site + graph) < 0;
  // A residual logistic fit on 2016–22 finds a stronger November home
  // advantage and too much shrinkage when the two ratings disagree.
  const november = !g.neutral && new Date(g.at).getUTCMonth() === 10;
  const logit = (margin + correction) / scale;
  const delta = (november ? 0.9 / 8.4 : 0) + (disagreement ? 0.35 * logit : 0);
  const recalibration = scale * Math.max(-0.3, Math.min(0.3, delta));
  return {
    margin: margin + correction + recalibration,
    correction,
    recalibration,
    ensemble: true,
    weight: prior.weight,
    scale,
    disagreement,
  };
}

type OpenLine = { open?: { odds?: string; line?: string } };
export type NbaBook = {
  provider?: { id?: string };
  homeTeamOdds?: { team?: { id?: string } };
  awayTeamOdds?: { team?: { id?: string } };
  moneyline?: { home?: OpenLine; away?: OpenLine };
  pointSpread?: { home?: OpenLine; away?: OpenLine };
};

// Only use a single book's opening lines. A scheduled scoreboard sometimes
// supplies the opening handicap before it supplies two moneyline prices.
export function nbaOpening(books: NbaBook[], home: string, away: string) {
  function implied(price?: string) {
    if (!price || !/^[+-]?\d+$/.test(price)) return NaN;
    const us = Number(price);
    if (Math.abs(us) < 100 || Math.abs(us) > 100000) return NaN;
    return us < 0 ? -us / (100 - us) : 100 / (100 + us);
  }
  for (const id of ["100", "40", "58"]) {
    const book = books.find(
      (b) =>
        b?.provider?.id === id &&
        b.homeTeamOdds?.team?.id === home &&
        b.awayTeamOdds?.team?.id === away,
    );
    if (!book) continue;
    const a = implied(book.moneyline?.home?.open?.odds);
    const b = implied(book.moneyline?.away?.open?.odds);
    if (a + b >= 1 && a + b <= 1.2)
      return { logit: Math.log(a / b), source: "moneyline" as const };
    const h = book.pointSpread?.home?.open?.line,
      t = book.pointSpread?.away?.open?.line;
    if (
      typeof h === "string" &&
      typeof t === "string" &&
      /^[+-]?\d+(?:\.5)?$/.test(h) &&
      /^[+-]?\d+(?:\.5)?$/.test(t) &&
      Number(h) === -Number(t) &&
      Math.abs(Number(h)) <= 35
    )
      return { logit: -Number(h) / 8.4, source: "spread" as const };
  }
}

// Keep the score total fixed when the opening price changes the favorite.
// A roster or tempo what-if uses the independent basketball model.
export function nbaOpeningShift(
  g: Game,
  now: number,
  scenario: number,
  margin: number,
  scale: number,
) {
  const quote = g.nbaOpening;
  if (
    !quote ||
    !Number.isFinite(quote.logit) ||
    Math.abs(quote.logit) > 7 ||
    g.tour !== "NBA" ||
    scenario !== 0 ||
    !g.timed ||
    g.state !== "scheduled" ||
    !(now < Date.parse(g.at)) ||
    g.sides.some((s) => (s.points ?? 0) !== 0 || s.periods?.length || s.winner)
  )
    return;
  const calibrated =
    quote.source === "moneyline" ? 1.08 * quote.logit : quote.logit;
  return 0.8 * (scale * calibrated - margin);
}

// Draw a whole recent appearance to preserve the relationship between
// playing time, usage and the different box-score counts. Shrink the
// noisy five-game rates toward per-minute priors before adding count noise.
type PlayerBox = {
  pts: number;
  reb: number;
  ast: number;
  three: number;
  minutes: number;
};
export function playerSampler(games: PlayerBox[], random: () => number) {
  const keys = ["pts", "ast", "reb", "three"] as const;
  const prior = { pts: 0.52, ast: 0.12, reb: 0.18, three: 0.055 };
  const totals = (key: keyof PlayerBox) =>
    games.reduce((sum, g) => sum + g[key], 0);
  const minutes = totals("minutes");
  const means = keys.map(
    (key) =>
      ((totals(key) + prior[key] * 60) / (minutes + 60)) *
      (minutes / games.length),
  );
  return (pace: number) => {
    if (!Number.isFinite(pace) || pace < 0) throw Error("Invalid scoring pace");
    const game = games[Math.floor(random() * games.length)];
    const counts = keys.map((key, i) => {
      const rate = (0.65 * means[i] + 0.35 * game[key]) * pace;
      // Scoring events often add two points. Other counts change by one.
      const unit = key === "pts" ? 2 : 1;
      const limit = Math.exp(-rate / unit);
      let value = 0,
        product = random();
      while (product > limit && value < 200) {
        value += unit;
        product *= random();
      }
      return unit === 1
        ? value
        : Math.max(0, value + Math.floor(random() * 3) - 1);
    });
    counts[3] = Math.min(counts[3], Math.floor(counts[0] / 3));
    return counts;
  };
}
