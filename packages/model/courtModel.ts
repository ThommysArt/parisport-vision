import { basketballLinks } from "./playerScenarios.ts";
import {
  careerEstimate,
  completedResult,
  formAdjustment,
  formFeatures,
  rankOnlyWinner,
  reweightPaths,
  wtaLength,
  matchLength,
  setForecast,
} from "./tennisForecast.ts";
import atpPrior from "./atp-serve.json" with { type: "json" };
import wtaPrior from "./wta-serve.json" with { type: "json" };
import {
  playerSampler,
  ratingDays,
  matchStrength,
  nbaOpeningShift,
} from "./nbaFeatures.ts";
import { predictScore } from "./nbaFit.ts";
import passing from "./passing.json" with { type: "json" };
import { type Game, marketsOpen, upcoming } from "./courts.ts";
import {
  courtHistory,
  rotationLeader,
  type history,
  profile,
  asOf,
  type Report,
} from "./courtSources.ts";
import validation from "./court-evaluation.json" with { type: "json" };

const sum = (a: number[]) => a.reduce((x, y) => x + y, 0);
const avg = (a: number[]) => sum(a) / Math.max(1, a.length);
const clamp = (x: number, l: number, h: number) => Math.max(l, Math.min(x, h));
const fmt = (x: number) => x.toFixed(1);
const pct = (x: number) => Math.round(100 * x) + "%";
const ratio = (x: number, y: number) => (y ? x / y : 0);
const rate = (a: number[], predicate: (x: number) => boolean) =>
  a.filter(predicate).length / a.length;
const median = (a: number[]) => ordered(a)[Math.floor(a.length / 2)];
const ordered = (a: number[]) => [...a].sort((a, b) => a - b);
export function band(a: number[]) {
  const sorted = ordered(a);
  return [0.1, 0.5, 0.9].map((p) => sorted[Math.floor(sorted.length * p)]);
}
export function generator(seed: string) {
  let s = 5381;
  for (const c of seed) s = Math.imul(s, 33) ^ c.charCodeAt(0);
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s + 0.5) / 4294967296;
  };
}
export const scenarios = [
  "Baseline",
  "Home leader out",
  "Away leader out",
  "Fast pace",
  "Slow pace",
];
export const surfaces = [
  "Auto",
  "Hard",
  "Clay",
  "Grass",
  "Player 1 limited",
  "Player 2 limited",
];
export type Metric = { label: string; values: string[] };
type Market = { label: string; p: number };
type Rows = ReturnType<typeof history>;
export type Analysis = {
  metrics: Metric[];
  markets: Market[];
  lines: { label: string; values: number[]; threshold: number }[];
  ranges: { label: string; band: number[] }[];
  warnings: string[];
  context: string[];
  rotation: import("./courtDetail.ts").PlayerRow[][];
  periods: Metric[];
  flow: { label: string; left: number; right: number }[];
  wins: number[];
  score: string;
  live?: string;
  rows: Rows;
  trials: number;
};
function market(out: Analysis, label: string, p: number) {
  if (Number.isFinite(p)) out.markets.push({ label, p });
}
function range(out: Analysis, label: string, values: number[]) {
  out.ranges.push({ label, band: band(values) });
}
function line(
  out: Analysis,
  label: string,
  values: number[],
  threshold = Math.floor(median(values)) + 0.5,
) {
  out.lines.push({ label, values, threshold });
}
export function eventLines(out: Analysis, changes: Record<string, number>) {
  return out.lines.map(({ label, values, threshold }) => {
    const at = changes[label] ?? threshold;
    const p = Math.round(100 * rate(values, (x) => x > at));
    return {
      label,
      at,
      options: [
        { label: label + " over " + at, side: "Over", percent: p },
        { label: label + " under " + at, side: "Under", percent: 100 - p },
      ],
    };
  });
}
type NbaSnapshot = {
  before: number;
  history: ReturnType<typeof courtHistory>;
  scores: number[];
};
function basketball(
  g: Game,
  out: Analysis,
  schedule: ReturnType<typeof courtHistory>["schedule"],
  now: number,
  scenario: number,
  report?: Report,
  replay?: NbaSnapshot,
) {
  const calibrated = !replay || Date.parse(g.at) >= Date.UTC(2023, 9, 1);
  const rows = out.rows.map((r) =>
    r.filter(
      (x) =>
        x.side.box &&
        x.opp.box &&
        x.side.points != null &&
        x.opp.points != null,
    ),
  );
  const sides = rows.map((r, i) => {
    const recent = r.slice(0, 5),
      earlier = r.slice(5);
    const points = avg(r.map((x) => x.side.points!)),
      against = avg(r.map((x) => x.opp.points!));
    const momentum = earlier.length
      ? avg(recent.map((x) => x.side.points! - x.opp.points!)) -
        avg(earlier.map((x) => x.side.points! - x.opp.points!))
      : 0;
    const rest = r.length
      ? (Date.parse(g.at) - Date.parse(r[0].game.at)) / 86400000
      : Infinity;
    const ast = avg(r.map((x) => x.side.box!.ast)),
      reb = avg(r.map((x) => x.side.box!.reb)),
      three = avg(r.map((x) => x.side.box!.three)),
      attempts = avg(r.map((x) => x.side.box!.attempts)),
      made = avg(r.map((x) => x.side.box!.made));
    const shots = avg(r.map((x) => x.side.box!.shots + 0.44 * x.side.box!.ft));
    const boxes = report?.rosters[i] ?? [],
      injuries = report?.injuries[i];
    const players = [...new Set(boxes.flat().map((p) => p.id))]
      .map((id) => {
        const games = boxes.flat().filter((p) => p.id === id);
        const pts = avg(games.map((p) => p.pts)),
          assists = avg(games.map((p) => p.ast)),
          minutes = avg(games.map((p) => p.minutes));
        const missed = injuries?.find((x) => x.id === id);
        const active = games.length / boxes.length;
        return {
          name: games[0].name,
          pts,
          assists,
          minutes,
          active,
          reb: avg(games.map((p) => p.reb)),
          threes: avg(games.map((p) => p.three)),
          games,
          status: missed?.status,
          impact: active * (pts + 1.3 * assists),
        };
      })
      .sort((a, b) => b.impact - a.impact);
    const leaderId = report && rotationLeader(report, i)?.id;
    const leader = players.find((p) => p.games[0].id === leaderId);
    const pick = report?.selected?.[i];
    let focus = pick ? players.find((p) => p.games[0].id === pick) : leader;
    const recentLog = leaderId ? report?.leaderLogs?.[leaderId] : undefined;
    const logs = pick
      ? report?.logs?.[pick]
      : recentLog && recentLog.length > (leader?.games.length ?? 0)
        ? recentLog
        : undefined;
    if (logs?.length) {
      focus = {
        name: logs[0].name,
        pts: avg(logs.map((p) => p.pts)),
        games: logs,
        status: injuries?.find((x) => x.id === pick)?.status,
        assists: avg(logs.map((p) => p.ast)),
        minutes: avg(logs.map((p) => p.minutes)),
        active: 1,
        reb: avg(logs.map((p) => p.reb)),
        threes: avg(logs.map((p) => p.three)),
        impact: 0,
      };
    }
    if (
      focus?.status?.toLowerCase() === "out" ||
      (scenario === i + 1 && focus?.games[0].id === leader?.games[0].id)
    )
      focus = undefined;
    if (pick && !focus && logs)
      out.warnings.push(
        g.sides[i].name +
          " · selected player unavailable or no playing history.",
      );
    if (focus && pick)
      out.context.push(
        focus.name +
          " · " +
          focus.games.length +
          (focus.games.length === 1 ? " game · " : " games · ") +
          fmt(focus.minutes) +
          " min · " +
          fmt(focus.pts) +
          " pts · " +
          fmt(focus.assists) +
          " ast · " +
          fmt(focus.reb) +
          " reb per appearance",
      );
    const missing = players.filter(
      (p) =>
        p.status?.toLowerCase() === "out" ||
        (scenario === i + 1 && p === leader),
    );
    const loss = Math.min(13, sum(missing.map((p) => p.impact)) * 0.26);
    const name = g.sides[i].name;
    const age = (Date.parse(g.at) - Date.parse(passing.asOf)) / 86400000;
    const tracking =
      age >= 0 && age <= 100
        ? (passing.teams as Record<string, number[]>)[name]
        : undefined;
    if (rest < 1.5) out.warnings.push(name + " · back-to-back");
    if (rest > 10 && r.length)
      out.warnings.push(name + " · long gap since last game");
    if (injuries?.length)
      out.warnings.push(
        name +
          " · " +
          injuries.map((x) => x.name + " (" + x.status + ")").join(", "),
      );
    if (loss)
      out.context.push(
        name +
          " · " +
          missing.map((p) => p.name).join(", ") +
          " unavailable in projection (−" +
          fmt(loss) +
          " pts)",
      );
    if (scenario === i + 1 && !leader)
      out.warnings.push("No rotation data for this scenario.");
    out.rotation[i] = players.map((p) => ({
      name: p.name,
      role: p.status ?? "Recent",
      cells: {
        GP: String(p.games.length),
        MIN: fmt(p.minutes),
        PTS: fmt(p.pts),
        AST: fmt(p.assists),
        REB: fmt(p.reb),
        "3PM": fmt(p.threes),
      },
    }));
    return {
      tracking,
      n: r.length,
      points,
      against,
      momentum,
      rest,
      ast,
      reb,
      three,
      attempts,
      share: ratio(ast, made),
      shots,
      loss,
      leader: focus,
    };
  });
  const field = (label: string, f: (s: (typeof sides)[number]) => string) =>
    out.metrics.push({ label, values: sides.map((s) => (s.n ? f(s) : "—")) });
  field("Games", (s) => String(s.n));
  field("Points / allowed", (s) => fmt(s.points) + " / " + fmt(s.against));
  field("Last 5 margin shift", (s) => (s.n > 5 ? fmt(s.momentum) : "—"));
  if (sides.some((s) => s.tracking)) {
    field("Passes / game", (s) => (s.tracking ? fmt(s.tracking[0]) : "—"));
    field("Potential assists", (s) => (s.tracking ? fmt(s.tracking[1]) : "—"));
    out.context.push(
      "Passing · Hoops Junkie " + passing.asOf + " season snapshot",
    );
  }
  field("Assists", (s) => fmt(s.ast));
  field("Assisted baskets", (s) => pct(s.share));
  field("Shooting trips", (s) => fmt(s.shots));
  field("Rebounds", (s) => fmt(s.reb));
  field("Threes / attempts", (s) => fmt(s.three) + " / " + fmt(s.attempts));
  field("3PT accuracy", (s) => pct(ratio(s.three, s.attempts)));
  field("Rest", (s) => fmt(s.rest) + "d");
  if (!report?.injuries.every(Boolean))
    out.warnings.push(
      "Availability unverified. No automatic penalty for uncertain players.",
    );
  if (!report?.sample.every((x) => x >= 3))
    out.warnings.push(
      "Limited player box scores. Rotation impact may be missing.",
    );
  if (sides.some((s) => s.n < 4 || s.rest > 35)) {
    if (g.state === "scheduled" && scenario === 0 && now < Date.parse(g.at)) {
      // Opening week often has enough schedule history for a winner but
      // not enough recent box scores to simulate totals or player lines.
      const prior = matchStrength(g, schedule, 0, calibrated);
      if (prior.ensemble) {
        const shift = nbaOpeningShift(
          g,
          now,
          scenario,
          prior.margin,
          prior.scale,
        );
        const win =
          1 / (1 + Math.exp(-(prior.margin + (shift ?? 0)) / prior.scale));
        out.wins = [win, 1 - win];
        out.trials = 0;
        out.context.push(
          shift === undefined
            ? "Winner only · earlier schedule ratings. Recent box scores are sparse."
            : "Winner only · earlier schedule ratings and opening prices. Recent box scores are sparse.",
        );
      }
    }
    out.warnings.push(
      "Need four recent complete box scores per team for totals.",
    );
    return;
  }
  const rng = generator(g.id),
    normal = () =>
      Math.sqrt(-2 * Math.log(rng())) * Math.cos(2 * Math.PI * rng());
  const pace = scenario === 3 ? 1.06 : scenario === 4 ? 0.94 : 1;
  if (scenario === 3 || scenario === 4)
    out.context.push("Scoring tempo " + (scenario === 3 ? "+6%" : "−6%"));
  const ridge = replay?.scores ?? sides.map((_, i) => predictScore(g, rows, i));
  const ridgeMargin = ridge[0] - ridge[1];
  const strength = matchStrength(g, schedule, ridgeMargin, calibrated);
  const shift = (strength.margin - ridgeMargin) / 2;
  if (strength.ensemble) {
    out.context.push(
      "The margin combines recent scores adjusted for opponent strength with short- and long-term win records. The total comes from recent box scores.",
    );
    if (Math.abs(strength.correction) >= 0.1)
      out.context.push(
        "Road workload, two-point defense and repeat opponents shift the projected margin by " +
          fmt(Math.abs(strength.correction)) +
          " points toward " +
          g.sides[strength.correction > 0 ? 0 : 1].name +
          ".",
      );
    if (strength.disagreement)
      out.warnings.push(
        "The recent scoring model and longer-term win record favor opposite teams.",
      );
  } else
    out.context.push(
      "Scoring margin · " +
        pct(strength.weight) +
        " opponent-adjusted results, " +
        pct(1 - strength.weight) +
        " recent box scores. Older results lose weight over time.",
    );
  const means = sides.map((s, i) => {
    // Adjust both sides equally and oppositely to preserve the ridge total.
    const base = ridge[i] + (i ? -shift : shift);
    return (
      (base +
        (s.tracking
          ? clamp((s.tracking[1] / s.tracking[0] - 0.16) * 30, -1.5, 1.5)
          : 0) -
        s.loss) *
      pace
    );
  });
  const teamMargin = means[0] - means[1];
  const openingShift = nbaOpeningShift(
    g,
    now,
    scenario,
    teamMargin,
    strength.scale,
  );
  if (openingShift !== undefined) {
    means[0] += openingShift / 2;
    means[1] -= openingShift / 2;
    out.context.push(
      "The pregame margin combines the opening " +
        g.nbaOpening!.source +
        " and team ratings. The total stays independent.",
    );
    if (teamMargin * (means[0] - means[1]) < 0)
      out.warnings.push("The opening market changed the projected winner.");
  }
  const points = [[], []] as number[][],
    threes = [[], []] as number[][],
    assists = [[], []] as number[][],
    halves = [[], []] as number[][],
    stars = [[], []] as number[][];
  const samples = sides.map(
    (s, i) =>
      s.leader &&
      playerSampler(s.leader.games, generator(g.id + (i ? "-away" : "-home"))),
  );
  const extras = sides.map(() => [[], [], []] as number[][]);
  const qHistory = rows.map((r) =>
    [0, 1, 2, 3].map((q) => avg(r.map((x) => x.side.periods[q] ?? 28))),
  );
  const qMean = qHistory.map((history, i) => {
    const periods = history.map((v) => v + 28);
    return periods.map((v) => (means[i] * v) / sum(periods));
  });
  const period = g.period ?? 0;
  const seconds = g.clock ?? NaN;
  const live =
    g.state === "live" &&
    Number.isInteger(period) &&
    period >= 1 &&
    Number.isFinite(seconds) &&
    seconds >= 0 &&
    seconds <= (period > 4 ? 300 : 720) &&
    g.sides.every((s) => Number.isInteger(s.points) && s.points! >= 0);
  // A total and clock suffice even when the feed omits the quarter splits.
  const splits =
    live &&
    g.sides.every(
      (s) =>
        s.periods.length >= period - 1 &&
        sum(s.periods.slice(0, period - 1)) <= s.points!,
    );
  const remaining = (q: number) =>
    !live || q + 1 > period ? 1 : q + 1 < period ? 0 : seconds / 720;
  const observed = (i: number, q: number) => {
    if (!splits || q + 1 > period) return 0;
    const side = g.sides[i];
    return q + 1 < period
      ? side.periods[q]
      : side.points! - sum(side.periods.slice(0, q));
  };
  if (live) {
    out.live = "Live score and clock · ";
    out.warnings.push(
      "Team scores use the live clock. Player, assists and threes estimates lack live box scores.",
    );
  }
  if (!live || splits)
    for (let q = 0; q < 4; q++)
      out.periods.push({
        label: "Q" + (q + 1) + " points",
        values: qMean.map((a, i) => fmt(observed(i, q) + a[q] * remaining(q))),
      });
  const leads = Array.from({ length: 4 }, () => [0, 0]);
  for (let j = 0; j < out.trials; j++) {
    const diff = [0, 0, 0, 0];
    const tempo = clamp(1 + 0.045 * normal(), 0.82, 1.18);
    for (let i = 0; i < 2; i++) {
      const s = sides[i],
        sample = rows[i][Math.floor(rng() * sides[i].n)],
        box = sample.side.box!;
      const triples = Math.max(
        0,
        Math.round(
          (s.three + 0.7 * (box.three - s.three) + 2.1 * normal()) *
            tempo *
            pace,
        ),
      );
      threes[i].push(triples);
      const qs = qMean[i].map((mu, q) =>
        Math.max(
          6,
          Math.round(
            mu * tempo +
              // Sample centered residuals. Subtracting the forecast here
              // silently cancels 40% of every injury or pace adjustment.
              0.4 * ((sample.side.periods[q] ?? 28) - qHistory[i][q]) +
              0.32 * (triples - s.three * pace) +
              normal() * 4.6,
          ),
        ),
      );
      if (live)
        for (let q = 0; q < 4; q++) {
          const fraction = remaining(q);
          const mean = qMean[i][q];
          // Scale scoring variance with time, so short runs still vary.
          const future = mean * fraction + (qs[q] - mean) * Math.sqrt(fraction);
          qs[q] = observed(i, q) + Math.max(0, Math.round(future));
        }
      let cumulative = 0;
      for (let q = 0; q < 4; q++) {
        cumulative += qs[q];
        diff[q] += i ? -cumulative : cumulative;
      }
      const pts =
        live && period > 4
          ? g.sides[i].points! +
            Math.max(
              0,
              Math.round(
                (11 * seconds) / 300 + normal() * 3 * Math.sqrt(seconds / 300),
              ),
            )
          : sum(qs) + (live && !splits ? g.sides[i].points! : 0);
      points[i].push(pts);
      halves[i].push(qs[0] + qs[1]);
      assists[i].push(
        Math.max(
          0,
          Math.round(
            ((0.5 * box.ast +
              0.3 * s.ast +
              0.2 * (s.tracking ? s.tracking[1] * 0.55 : s.ast)) *
              pts) /
              s.points +
              normal() * 2.2,
          ),
        ),
      );
      const samplePlayer = samples[i];
      if (samplePlayer) {
        const [score, ...other] = samplePlayer(pts / Math.max(1, s.points));
        stars[i].push(score);
        other.forEach((value, k) => extras[i][k].push(value));
      }
    }
    diff.forEach((v, q) => {
      if (v) leads[q][v > 0 ? 0 : 1]++;
    });
    if (points[0][j] === points[1][j]) {
      const a = (points[0][j] += Math.max(0, Math.round(11 + normal() * 3)));
      const b = (points[1][j] += Math.max(0, Math.round(11 + normal() * 3)));
      if (a === b) points[rng() < 0.5 ? 0 : 1][j]++;
    }
  }
  if (!live || splits)
    out.flow = leads.map(([a, b], i) => ({
      label: "Q" + (i + 1),
      left: a / out.trials,
      right: b / out.trials,
    }));
  const margins = points[0].map((x, i) => x - points[1][i]),
    totals = points[0].map((x, i) => x + points[1][i]);
  // Use one continuous margin distribution before tipoff. A change to
  // simulation count or fixture ID must not flip a close pregame pick.
  // Live projections still condition on the clock and current score.
  if (
    !live &&
    !replay &&
    g.state === "scheduled" &&
    sides.some((s) => s.leader)
  ) {
    const linked = basketballLinks(
      sides.map((s, i) => ({
        points: means[i],
        assists: s.ast,
        threes: s.three,
        rest: s.rest,
        player: {
          minutes: s.leader?.minutes ?? 0,
          points: s.leader?.pts ?? 0,
          rebounds: s.leader?.reb ?? 0,
          assists: s.leader?.assists ?? 0,
          threes: s.leader?.threes ?? 0,
        },
      })),
      g.id,
    );
    if (linked.some((p, i) => p != null && sides[i].leader)) {
      out.metrics.push({
        label: "Simulated win rate with 20+ player points",
        values: linked.map((p, i) =>
          p != null && sides[i].leader
            ? sides[i].leader!.name + " · " + pct(p)
            : "—",
        ),
      });
    }
  }
  const projected = means[0] - means[1];
  const cover = (edge: number) =>
    1 / (1 + Math.exp(-edge / (strength.scale * pace)));
  const win = live ? rate(margins, (x) => x > 0) : cover(projected);
  if (!live)
    out.context.push(
      "Win and 6+ probabilities use a historical margin distribution. Quarter and player projections use simulated scores.",
    );
  out.wins = [win, 1 - win];
  out.score = points.map(median).join(" : ");
  range(out, "Total points", totals);
  line(out, "Total points", totals);
  if (!live || (splits && period <= 2 && (period < 2 || seconds > 0)))
    line(
      out,
      "First half",
      halves[0].map((x, i) => x + halves[1][i]),
    );
  for (let i = 0; i < 2; i++) {
    const name = g.sides[i].name;
    range(out, name, points[i]);
    line(out, name + " points", points[i]);
    line(out, name + " threes", threes[i]);
    line(out, name + " assists", assists[i]);
    const star = sides[i].leader;
    if (star && star.games.length) {
      if (star.games.length < 3)
        out.warnings.push(
          star.name + " · less than three appearances. Low confidence.",
        );
      range(out, star.name + " pts", stars[i]);
      line(out, star.name + " pts if active", stars[i]);
      ["assists", "rebounds", "threes"].forEach((stat, k) => {
        line(out, star.name + " " + stat + " if active", extras[i][k]);
      });
    }
    market(
      out,
      name + " by 6+",
      live
        ? rate(margins, (x) => (i ? -x : x) >= 6)
        : cover((i ? -projected : projected) - 5.5),
    );
  }
  out.context.push(
    "Last 5 vs prior games measures scoring margin momentum. Assisted baskets measure passing that led to a field goal. Includes overtime in final totals.",
  );
}

function court(title: string) {
  if (
    /wimbledon|halle|queen.s club|eastbourne|stuttgart.*atp|mallorca|grass|bad homburg|nottingham/i.test(
      title,
    )
  )
    return "Grass";
  if (
    /roland|french open|rome|italian open|monte.carlo|madrid|barcelona|clay|umag|bastad|hamburg/i.test(
      title,
    )
  )
    return "Clay";
  if (
    /australian open|us open|indian wells|miami|hard|canadian open|shanghai|cincinnati|dubai|doha/i.test(
      title,
    )
  )
    return "Hard";
  return "All surfaces";
}
// Relative strength inferred from opponent-adjusted point margins. Older
// packs do not contain this vector. Treat partial pairs as unavailable.
export function pointGap(
  tour: Game["tour"],
  surface: string,
  a: number[] | undefined,
  b: number[] | undefined,
  rankLogRatio?: number,
) {
  if (
    !a ||
    !b ||
    a.length !== 5 ||
    b.length !== 5 ||
    !a.every(Number.isFinite) ||
    !b.every(Number.isFinite)
  )
    return;
  const delta = a.map((v, i) => v - b[i]);
  const index = ["Hard", "Clay", "Grass"].indexOf(surface);
  // Missing surface falls back to the long all-court rating.
  const court = index < 0 ? delta[1] : delta[index + 2];
  const [fast, slow] = delta;
  // Paired logistic regression on 2018–23 matches. Scale 18 converts
  // match log odds to the approximate best-of-three service gap.
  const gap =
    rankLogRatio === undefined
      ? tour === "ATP"
        ? 0.311 * fast + 0.2 * slow + 0.366 * court
        : 0.41 * fast + 0.147 * slow + 0.231 * court
      : tour === "ATP"
        ? 0.31 * fast + 0.365 * court + (0.164 * rankLogRatio) / 18
        : 0.378 * fast + 0.205 * court + (0.182 * rankLogRatio) / 18;
  return clamp(gap, -0.12, 0.12);
}
// The offline replay supplies an immutable, date-specific snapshot. An
// absent player in a replay must never resolve to the installed profile.
export type TennisSnapshot = {
  before: number;
  profiles: Map<string, Record<string, number[]>>;
  serve: Record<string, number>;
};
// Model the server and receiver separately. A short return history
// carries little weight. Older packs have no opponent observation counts.
export function matchupAceRate(
  rate: number,
  attempts: number,
  conceded: number,
  returns: number,
  baseline: number,
  surface: string,
) {
  if (!returns || !(baseline > 0)) return rate;
  const serve = (rate * attempts + 180 * baseline) / (attempts + 180);
  const opponent = (conceded + 900 * baseline) / (returns + 900);
  const speed = surface === "Grass" ? 1.18 : surface === "Clay" ? 0.82 : 1;
  return clamp(serve * speed * (opponent / baseline) ** 0.7, 0, 0.45);
}

function tennis(
  g: Game,
  out: Analysis,
  scenario: number,
  now: number,
  snapshot?: TennisSnapshot,
) {
  const calibrated = !snapshot || Date.parse(g.at) >= Date.UTC(2024, 0, 1);
  const lookup = (name: string) =>
    snapshot ? snapshot.profiles.get(name) : profile(g.tour, name);
  if (/next gen(?:eration)? (?:atp )?finals/i.test(g.title)) {
    out.warnings.push(
      "Short sets and no-ad scoring are unsupported. Withholding simulations.",
    );
    return;
  }
  const surface =
    scenario > 0 && scenario < 4 ? surfaces[scenario] : court(g.title);
  const slam =
    g.major ||
    /Wimbledon|French Open|US Open|Australian Open|Roland Garros/i.test(
      g.title,
    );
  const best =
    g.tour === "ATP" &&
    !/qualif/i.test(g.title) &&
    (g.bestOf === 5 || (!g.bestOf && slam))
      ? 5
      : 3;
  const final = /\bfinals?$/i.test(g.title) && !/semi|quarter/i.test(g.title);
  const level = [
    slam ? "Major" : "Tour",
    final ? "title match" : "",
    surface,
    "Best of " + best,
  ]
    .filter(Boolean)
    .join(" · ");
  out.context.push(level);
  if (scenario >= 4)
    out.context.push(
      g.sides[scenario - 4].name +
        " · simulated four percentage point drop on serve.",
    );
  const base = g.tour === "ATP" ? 0.64 : 0.58;
  const priors: Record<string, number> =
    snapshot?.serve ?? (g.tour === "ATP" ? atpPrior : wtaPrior);
  const sides = g.sides.map((p, i) => {
    const r = out.rows[i];
    const incomplete = (x: Rows[number][number]) =>
      /retir|walkover|withdraw|default|\bret\b|w\/o/i.test(x.game.status);
    const recent = r.filter((x) => !incomplete(x)).slice(0, 5);
    const retirement = r
      .slice(0, 5)
      .find((x) => incomplete(x) && !x.side.winner);
    if (retirement)
      out.warnings.push(
        p.name + " · recent " + retirement.game.status + ". Verify fitness.",
      );
    const stats =
      snapshot ||
      (Date.parse(g.at) > Date.parse(asOf) &&
        Date.parse(g.at) - Date.parse(asOf) < 365 * 86400000)
        ? lookup(p.name)
        : undefined;
    const all = stats?.all,
      spec = stats?.[surface];
    const val = (k: number) => (all?.[k] ?? 0) + (spec?.[k] ?? 0);
    const [height, ageAt, stamp, first, appearances] = stats?.bio ?? [];
    const yearsSince = (ymd: number) => {
      const s = String(ymd);
      return Math.max(
        0,
        (Date.parse(g.at) -
          Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6))) /
          31557600000,
      );
    };
    const age = ageAt && stamp ? ageAt + yearsSince(stamp) : undefined,
      experience = first ? yearsSince(first) : undefined;

    const cohorts = [
      height ? "cm" + Math.floor(height / 5) : "",
      age ? "age" + Math.floor(age / 3) : "",
      experience != null ? "years" + Math.min(8, Math.floor(experience)) : "",
    ].filter((k) => priors[k] != null);
    const prior = cohorts.length
      ? avg(cohorts.map((k) => priors[k]))
      : priors.base;
    const serve = (val(4) + val(5) + prior * 350) / (val(2) + 350),
      ret = (val(9) + (1 - base) * 350) / (val(8) + 350);
    const trend = avg(
      recent.map((x) => sum(x.side.periods) - sum(x.opp.periods)),
    );
    const workload = sum(
      recent
        .filter((x) => Date.parse(g.at) - Date.parse(x.game.at) < 4 * 86400000)
        .map((x) => sum(x.side.periods) + sum(x.opp.periods)),
    );
    let balance = 0,
      opposition = 0;
    for (const x of recent) {
      if (Date.parse(g.at) - Date.parse(x.game.at) > 7 * 86400000) continue;
      const result = completedResult(
        x.side.periods,
        x.opp.periods,
        x.game.bestOf,
      );
      if (result === undefined) continue;
      balance += result;
      if (stats && g.tour === "WTA") {
        const rating = lookup(x.opp.name)?.points?.[0];
        if (rating !== undefined && Number.isFinite(rating))
          opposition += rating;
      }
    }
    const pressure = (val(10) + base * 45) / (val(11) + 45);
    const elo = stats?.rating?.[0] ?? 1500;
    // Strength within the point-stat model. Tour rankings enter only the
    // separate opponent-rating estimate below.
    const strength = clamp(
      0.000085 * (elo - 1500) +
        0.003 * trend -
        0.00035 * Math.max(0, workload - 45) +
        (final || slam ? 0.07 : 0.025) * (pressure - base),
      -0.038,
      0.038,
    );
    return {
      all,
      height,
      age,
      experience,
      appearances,
      elo,
      n: all?.[0] ?? 0,
      surface: spec?.[0] ?? 0,
      serve,
      ret,
      workload,
      pressure,
      trend,
      rank: p.rank,
      ratings: calibrated ? stats?.points : undefined,
      balance,
      opposition,
      strength,
      ace: all ? ratio(val(6), val(2)) : priors.ace,
      servePoints: val(2),
      acesAllowed: val(12),
      returnSample: val(13),
      df: all ? ratio(val(7), val(2)) : priors.df,
      first: ratio(val(3), val(2)),
      firstWon: ratio(val(4), val(3)),
      secondWon: ratio(val(5), val(2) - val(3)),
    };
  });
  const field = (label: string, f: (s: (typeof sides)[number]) => string) =>
    out.metrics.push({ label, values: sides.map((s) => f(s)) });
  field("Height", (s) => (s.height ? s.height + " cm" : "—"));
  field("Age at match", (s) => (s.age ? fmt(s.age) : "—"));
  field("Years observed", (s) =>
    s.experience != null ? fmt(s.experience) + "+" : "—",
  );
  field("Matches since 2016", (s) =>
    s.appearances ? String(s.appearances) : "—",
  );
  field("Tour Elo", (s) => (s.n ? String(s.elo) : "—"));
  field("Tour rank", (s) => String(s.rank ?? "—"));
  field(
    "Weighted matches / surface",
    (s) =>
      fmt(s.n) + " / " + (surface === "All surfaces" ? "—" : fmt(s.surface)),
  );
  field("Games in last 4d", (s) => String(s.workload));
  for (const [label, k] of [
    ["First serve in", "first"],
    ["1st serve won", "firstWon"],
    ["2nd serve won", "secondWon"],
    ["Serve points won", "serve"],
    ["Return points won", "ret"],
    ["Aces per point", "ace"],
    ["Double faults", "df"],
    ["Break points saved", "pressure"],
  ] as const)
    field(label, (s) => (s.n ? pct(s[k]) : "—"));
  out.warnings.push(
    "No verified injury list. A retirement alone does not establish an injury.",
  );
  const debut = sides.some((s) => !s.n);
  if (debut) {
    const pregame =
      scenario >= 0 &&
      scenario < 4 &&
      upcoming(g, now) &&
      !g.sides.some((p) => p.winner || p.periods?.length || p.points);
    const ranks = pregame && rankOnlyWinner(sides[0].rank, sides[1].rank);
    const fresh =
      snapshot ||
      (Date.parse(g.at) > Date.parse(asOf) &&
        Date.parse(g.at) - Date.parse(asOf) < 365 * 86400000);
    if (
      !ranks ||
      !fresh ||
      !Number.isFinite(priors.ace) ||
      !Number.isFinite(priors.df)
    ) {
      if (ranks && calibrated) {
        out.wins = ranks;
        out.context.push(
          "Winner only · estimated from both tour ranks. This comparison ignores surface and serve data.",
        );
      }
      out.warnings.push(
        "Missing serve history. Withholding point and set markets.",
      );
      return;
    }
    out.warnings.push(
      "Missing serve history. Tour averages stand in for " +
        sides.flatMap((s, i) => (s.n ? [] : [g.sides[i].name])).join(" and ") +
        ".",
    );
  }
  if (sides.some((s) => s.n < 10))
    out.warnings.push("Small sample · fewer than ten matches");
  const service = sides.map(
    (s, i) => s.serve - 0.78 * (sides[1 - i].ret - (1 - base)) + s.strength,
  );
  // Shrink the gap between the service probabilities toward a separate
  // estimate of relative strength. Both players keep the same average
  // service environment, even on a surface with unusually many breaks.
  const mix = g.tour === "ATP" ? 0.25 : 0.5;
  const [left, right] = sides;
  const ranked = sides.every((s) => Number.isInteger(s.rank) && s.rank! > 0);
  const ratingGap = clamp(
    (left.elo - right.elo) * (ranked ? 0.00015 : 0.0002) +
      (ranked ? 0.012 * Math.log(right.rank! / left.rank!) : 0),
    -0.12,
    0.12,
  );
  const opponentGap = pointGap(
    g.tour,
    surface,
    left.ratings,
    right.ratings,
    ranked ? Math.log(right.rank! / left.rank!) : undefined,
  );
  const career = calibrated
    ? careerEstimate(g.tour, surface, left, right, service[0] - service[1])
    : undefined;
  // ATP without both ranks relies more heavily on opponent strength.
  const weight =
    opponentGap === undefined && career === undefined
      ? mix
      : !ranked && g.tour === "ATP"
        ? 0.9
        : 0.85;
  const rawGap = service[0] - service[1];
  const target =
    career && opponentGap !== undefined && g.tour === "ATP"
      ? 0.9 * career.gap + 0.1 * opponentGap
      : (career?.gap ?? opponentGap ?? ratingGap);
  // A 15% reduction moderates overconfidence in the estimated margin.
  // Keep the paired mean unchanged. Apply fitness scenarios afterwards.
  const scale = career || opponentGap !== undefined ? 0.85 : 1;
  const baseGap = scale * (weight * target + (1 - weight) * rawGap);
  const features = formFeatures(g.tour, left, right, baseGap);
  const correction = calibrated ? formAdjustment(g.tour, features) : 0;
  const adjustment = (baseGap + correction - rawGap) / 2;
  if (opponentGap !== undefined) {
    const courtIndex = ["Hard", "Clay", "Grass"].indexOf(surface);
    if (courtIndex >= 0 && left.ratings && right.ratings) {
      const current = left.ratings[0] - right.ratings[0];
      const specific =
        left.ratings[courtIndex + 2] - right.ratings[courtIndex + 2];
      if (current * specific < 0)
        out.warnings.push(
          "Recent point results and " +
            surface.toLowerCase() +
            " court ratings favor different players.",
        );
    }
  }
  if (career !== undefined) {
    out.context.push(
      "Serve gap · " +
        pct(weight) +
        " career, rank and court experience with " +
        career.source +
        ", " +
        pct(1 - weight) +
        " serve, return and form.",
    );
  } else if (opponentGap !== undefined) {
    out.context.push(
      "Serve gap · " +
        pct(weight) +
        " opponent-adjusted point ratings" +
        (ranked ? " and ranks" : "") +
        ", " +
        pct(1 - weight) +
        " serve, return and form.",
    );
  } else
    out.context.push(
      "Serve gap · " +
        pct(mix) +
        (ranked ? " Elo and tour ranks" : " Elo") +
        ", " +
        pct(1 - mix) +
        " serve, return and form.",
    );
  if (correction) {
    const indicator =
      g.tour === "ATP"
        ? "Recent wins and opponent-adjusted points"
        : "Recent opponent strength and ranking depth";
    out.context.push(
      indicator +
        " shift the estimated serve gap by " +
        (100 * Math.abs(correction)).toFixed(2) +
        " percentage points toward " +
        g.sides[correction > 0 ? 0 : 1].name +
        ".",
    );
  }
  const ability = service.map((p, i) =>
    clamp(
      p + (i ? -adjustment : adjustment) - (scenario === 4 + i ? 0.04 : 0),
      0.43,
      0.79,
    ),
  );
  const rng = generator(g.id),
    points = [[], []] as number[][],
    games = [[], []] as number[][],
    aces = [[], []] as number[][],
    breaks = [[], []] as number[][],
    doubles = [[], []] as number[][],
    sets = [[], []] as number[][],
    ties: number[] = [],
    stages = Array.from({ length: best }, () => [0, 0]);
  // Replay completed sets, then resume at the last reported game boundary.
  const [a, b] = g.sides.map((s) => s.periods);
  const observed: number[][] = [];
  if (g.state === "live" && a.length === b.length) {
    const won = [0, 0];
    for (let i = 0; i < a.length; i++) {
      const pair = [a[i], b[i]];
      const hi = Math.max(...pair),
        lo = Math.min(...pair);
      const complete =
        (hi === 6 && lo <= 4) || (hi === 7 && (lo === 5 || lo === 6));
      if (
        !pair.every(Number.isInteger) ||
        lo < 0 ||
        (!complete && (hi > 6 || i < a.length - 1)) ||
        Math.max(...won) > best / 2
      ) {
        observed.length = 0;
        break;
      }
      observed.push(pair);
      if (complete) won[Number(b[i] > a[i])]++;
    }
  }
  const live = observed.length > 0;
  if (live) {
    out.live = "Live sets and games · ";
    out.warnings.push(
      "Simulations start at the last reported game score. Server and current point score are unknown.",
    );
  }
  const aceRates = sides.map((s, i) =>
    matchupAceRate(
      s.ace,
      s.servePoints,
      sides[1 - i].acesAllowed,
      sides[1 - i].returnSample,
      priors.ace ?? (g.tour === "ATP" ? 0.08 : 0.04),
      surface,
    ),
  );
  if (sides.some((s) => s.returnSample > 0))
    out.metrics.push({
      label: "Ace chance vs opponent",
      values: aceRates.map(pct),
    });
  const scores = new Map<string, number>();
  for (let j = 0; j < out.trials; j++) {
    let server = rng() < 0.5 ? 0 : 1,
      tie = 0;
    const sc = [0, 0],
      gs = [0, 0],
      ps = [0, 0],
      ac = [0, 0],
      br = [0, 0],
      df = [0, 0];
    const prob = ability.map((p) => p + (rng() + rng() - 1) * 0.045);
    function point(i: number) {
      const x = rng();
      if (x < Math.min(prob[i], aceRates[i])) ac[i]++;
      if (x > 1 - sides[i].df) df[i]++;
      const w = x < prob[i] ? i : 1 - i;
      ps[w]++;
      return w;
    }
    while (Math.max(...sc) < (best + 1) / 2) {
      const set = [...(observed[sum(sc)] ?? [0, 0])];
      gs[0] += set[0];
      gs[1] += set[1];
      if (sum(set) === 13) tie++;
      while (
        Math.max(...set) < 7 &&
        (Math.max(...set) < 6 || Math.abs(set[0] - set[1]) < 2)
      ) {
        const tb = set[0] === 6 && set[1] === 6;
        const need = tb ? (slam && sum(sc) === best - 1 ? 10 : 7) : 4;
        const game = [0, 0];
        let k = 0;
        while (Math.max(...game) < need || Math.abs(game[0] - game[1]) < 2) {
          const i = tb && Math.floor((k + 1) / 2) % 2 ? 1 - server : server;
          game[point(i)]++;
          k++;
        }
        const w = game[0] > game[1] ? 0 : 1;
        if (!tb && w !== server) br[w]++;
        set[w]++;
        gs[w]++;
        server = 1 - server;
        if (tb) {
          tie++;
          break;
        }
      }
      const w = set[0] > set[1] ? 0 : 1;
      stages[sum(sc)][w]++;
      sc[w]++;
    }
    const key = sc.join("–");
    scores.set(key, (scores.get(key) ?? 0) + 1);
    for (let i = 0; i < 2; i++) {
      points[i].push(ps[i]);
      games[i].push(gs[i]);
      sets[i].push(sc[i]);
      aces[i].push(ac[i]);
      breaks[i].push(br[i]);
      doubles[i].push(df[i]);
    }
    ties.push(tie);
  }
  const forecast = live
    ? undefined
    : setForecast(ability[0], ability[1], best, slam);
  // Earlier snapshots predate the 2016–18 length calibration.
  const lengthModel =
    forecast && (!snapshot || Date.parse(g.at) >= Date.UTC(2019, 0, 1))
      ? debut
        ? matchLength(forecast, g.tour === "WTA" ? 0.43 : 0.48)
        : g.tour === "WTA" && calibrated
          ? wtaLength(forecast)
          : matchLength(
              forecast,
              g.tour === "WTA" ? 0.57 : best === 3 ? 0.7 : 0.63,
            )
      : undefined;
  if (lengthModel) {
    reweightPaths(sets, lengthModel.weights, [
      ...sets,
      ...points,
      ...games,
      ...aces,
      ...breaks,
      ...doubles,
      ties,
    ]);
    out.context.push(
      g.tour +
        " set length uses historical deciding-set rates for each possible winner.",
    );
  }
  if (!live && !snapshot && g.state === "scheduled") {
    const values = aces.map((a, i) => {
      const matches = sets[i].filter((_, j) => a[j] >= 4);
      return matches.length >= 40
        ? pct(rate(matches, (x) => x > best / 2))
        : "—";
    });
    if (values.some((x) => x !== "—"))
      out.metrics.push({ label: "Simulated win rate with 4+ aces", values });
  }
  const win = forecast?.win ?? rate(sets[0], (x) => x > best / 2);
  const setScores =
    lengthModel?.scores ??
    forecast?.scores ??
    new Map([...scores].map(([key, v]) => [key, v / out.trials]));
  const setStages =
    lengthModel?.stages ??
    forecast?.stages ??
    stages.map((s) => s.map((p) => p / out.trials));
  if (forecast)
    out.context.push(
      "Match and set chances combine nine form scenarios. Point simulations estimate game totals and player stats.",
    );
  out.wins = [win, 1 - win];
  out.score = [...setScores].sort((a, b) => b[1] - a[1])[0][0];
  setStages.forEach((s, i) => {
    if (sum(s))
      out.flow.push({
        label: "S" + (i + 1),
        left: s[0],
        right: s[1],
      });
    if (sum(s))
      out.periods.push({
        label: "Set " + (i + 1) + " if played",
        values: s.map((x) => pct(x / sum(s))),
      });
  });
  const total = games[0].map((x, i) => x + games[1][i]),
    pts = points[0].map((x, i) => x + points[1][i]);
  range(out, "Total games", total);
  const pointLabel = live ? "Remaining points" : "Total points";
  range(out, pointLabel, pts);
  line(out, "Total games", total);
  line(out, pointLabel, pts);
  market(out, "Deciding set", sum(setStages[best - 1]));
  market(
    out,
    "Any tie-break",
    rate(ties, (x) => x > 0),
  );
  for (const [score, n] of setScores) market(out, "Sets " + score, n);
  for (let i = 0; i < 2; i++) {
    const name = g.sides[i].name;
    market(out, name + " wins set 1", setStages[0][i]);
    const prefix = name + (live ? " remaining" : "");
    range(out, prefix + " aces", aces[i]);
    line(out, prefix + " aces", aces[i]);
    line(out, prefix + " breaks", breaks[i]);
    line(out, prefix + " double faults", doubles[i]);
    line(out, name + " games", games[i]);
  }
  out.context.push(
    "Simulated serve points, alternating servers, deuce and tie-breaks. Prior seasons decay annually. Years observed start at the first recorded match since 2016. Surface matches count twice. Break-point performance gets more weight in major and title matches.",
  );
}
export function analyze(
  g: Game,
  feed: Game[],
  now: number,
  scenario = 0,
  report?: Report,
  trials = 2400,
  snapshot?: TennisSnapshot | NbaSnapshot,
) {
  if (
    snapshot &&
    !(snapshot.before <= now && snapshot.before < Date.parse(g.at))
  )
    throw Error("Future court history");
  const nba = snapshot && "history" in snapshot ? snapshot : undefined;
  const tennisHistory =
    snapshot && "profiles" in snapshot ? snapshot : undefined;
  if (snapshot && (g.tour === "NBA" ? !nba : !tennisHistory))
    throw Error("Wrong court history");
  const { rows, schedule } =
    nba?.history ??
    courtHistory(g, feed, now, g.tour === "NBA" ? ratingDays : 100);
  const out: Analysis = {
    rows,
    metrics: [],
    markets: [],
    lines: [],
    ranges: [],
    warnings: [],
    context: [],
    rotation: [[], []],
    periods: [],
    flow: [],
    wins: [],
    score: "",
    trials,
  };
  if (!marketsOpen(g)) return out;
  if (g.tour === "NBA")
    basketball(g, out, schedule, now, scenario, report, nba);
  else tennis(g, out, scenario, now, tennisHistory);
  if (out.wins.length) {
    if (Math.max(...out.wins) < 0.6)
      out.warnings.push(
        "Close matchup · neither side reaches a 60% win probability.",
      );
    const check = (
      validation as Record<string, { n?: number; totalMAE?: number }>
    )[g.tour];
    if (out.ranges.length && check?.totalMAE != null && check.n)
      out.context.push(
        String(validation.asOf).slice(0, 4) +
          " historical check · " +
          check.n +
          (g.tour === "NBA" ? " games" : " matches") +
          " · mean total error " +
          check.totalMAE +
          (g.tour === "NBA" ? " points" : " games") +
          ". Excludes live availability and scenarios.",
      );
  }
  return out;
}
