import { api, commentary, type EventGame } from "./feeds.ts";
import { type Game } from "./courts.ts";
import { feedJson } from "./feedCache.ts";
import tennisIndex from "./tennis-reports.json" with { type: "json" };
import { normalize } from "./courtSources.ts";

type Pair = [number, number];
type Row = { label: string; values: string[] };
type Performance = { name: string; role: string; line: string; extra: string };
export type MatchReport = {
  names: string[];
  score: string;
  headline: string;
  notes: string[];
  flow: { label: string; values: Pair }[];
  flowTitle: string;
  stats: Row[];
  players: Performance[][];
  events: { time: string; text: string }[];
};
const empty = (names: string[], score: string): MatchReport => ({
  names,
  score,
  headline: "",
  flowTitle: "",
  notes: [],
  stats: [],
  players: [[], []],
  events: [],
  flow: [],
});
const human = (s: string) =>
  s.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/^./, (m) => m.toUpperCase());
const total = (a: number[]) => a.reduce((s, n) => s + n, 0);
function row(
  r: MatchReport,
  label: string,
  values: (number | string | undefined | null)[],
) {
  if (values.some((v) => v != null && v !== ""))
    r.stats.push({
      label,
      values: values.map((v) => (v != null && v !== "" ? String(v) : "—")),
    });
}
type Stat = {
  name: string;
  label?: string;
  displayValue?: string;
  value?: number;
  abbreviation?: string;
};
type Play = {
  id: string;
  clock?: { displayValue: string };
  period?: { number: number };
  homeScore?: number;
  awayScore?: number;
  type?: { type?: string; text?: string };
  text?: string;
  shortText?: string;
  scoringPlay?: boolean;
  team?: { id: string };
  participants?: { athlete?: { displayName?: string } }[];
};
type Summary = {
  header?: {
    id?: string;
    competitions?: {
      status?: { type?: { completed?: boolean } };
      competitors?: { team: { id: string }; score?: string }[];
    }[];
  };
  boxscore?: {
    teams?: { team: { id: string }; statistics: Stat[] }[];
    players?: {
      team: { id: string };
      statistics: {
        names: string[];
        labels?: string[];
        athletes: {
          athlete: { displayName: string };
          starter: boolean;
          didNotPlay?: boolean;
          reason?: string;
          stats: string[];
        }[];
      }[];
    }[];
  };
  rosters?: {
    team: { id: string };
    formation?: string;
    roster: {
      athlete: { displayName: string };
      starter: boolean;
      position?: { abbreviation: string };
      stats?: Stat[];
    }[];
  }[];
  keyEvents?: Play[];
  plays?: Play[];
  commentary?: { play?: Play }[];
  gameInfo?: {
    attendance?: number;
    venue?: { fullName?: string };
    officials?: { displayName?: string }[];
  };
};
function statRows(r: MatchReport, sets: Stat[][], football = false) {
  const ratio: Record<string, [string, string]> = {
    shotPct: ["shotsOnTarget", "totalShots"],
    passPct: ["accuratePasses", "totalPasses"],
    crossPct: ["accurateCrosses", "totalCrosses"],
    longballPct: ["accurateLongBalls", "totalLongBalls"],
    tacklePct: ["effectiveTackles", "totalTackles"],
  };
  const all = new Map(
    sets
      .flat()
      .filter((x) => x?.name)
      .map((x) => [x.name, x]),
  );
  for (const [name, stat] of all) {
    const label = stat.label || human(name);
    row(
      r,
      label,
      sets.map((list) => {
        const read = (key: string) =>
          list.find((s) => s.name === key)?.displayValue;
        const value = read(name);
        if (football && ratio[name]) {
          const [made, total] = ratio[name].map((k) => Number(read(k)));
          if (total === 0) return;
          if (total > 0 && Number.isFinite(made))
            return ((100 * made) / total).toFixed(1) + "%";
          if (Number(value) <= 1) return (Number(value) * 100).toFixed(1) + "%";
        }
        if (
          (/Pct$/.test(name) || name === "leadPercentage") &&
          value &&
          !value.includes("%")
        )
          return value + "%";
        return value;
      }),
    );
  }
}
function extra(r: MatchReport, data: Summary, ids: string[], football = false) {
  const info = data.gameInfo;
  const context = [
    info?.venue?.fullName,
    info?.attendance ? info.attendance.toLocaleString() + " attending" : "",
    info?.officials
      ?.map((x) => x.displayName)
      .filter(Boolean)
      .join(", "),
  ]
    .filter(Boolean)
    .join(" · ");
  if (context) r.notes.push(context);
  const sets = ids.map(
    (id) =>
      data.boxscore?.teams?.find((t) => String(t.team.id) === id)?.statistics ??
      [],
  );
  if (sets.some((set) => set.length)) {
    const prior = r.stats;
    r.stats = [];
    statRows(r, sets, football);
    const value = (i: number, key: string) =>
      sets[i].find((x) => x.name === key)?.displayValue;
    const pct = (n: number, d: number) =>
      Number.isFinite(n / d) && d > 0
        ? ((100 * n) / d).toFixed(1) + "%"
        : undefined;
    if (!football) {
      const lines = ids.map((_, i) => {
        const [made, shots] = (
          value(i, "fieldGoalsMade-fieldGoalsAttempted") ?? ""
        )
          .split("-")
          .map(Number);
        const threes = Number(
          value(
            i,
            "threePointFieldGoalsMade-threePointFieldGoalsAttempted",
          )?.split("-")[0],
        );
        const free = Number(
          value(i, "freeThrowsMade-freeThrowsAttempted")?.split("-")[1],
        );
        const possessions =
          shots +
          0.44 * free -
          Number(value(i, "offensiveRebounds")) +
          Number(value(i, "totalTurnovers"));
        return {
          efg: pct(made + 0.5 * threes, shots),
          ast: pct(Number(value(i, "assists")), made),
          possessions,
        };
      });
      row(
        r,
        "Effective FG",
        lines.map((x) => x.efg),
      );
      row(
        r,
        "Assisted baskets",
        lines.map((x) => x.ast),
      );
      const pace = total(lines.map((x) => x.possessions)) / 2;
      if (pace > 0) {
        row(
          r,
          "Est. points per 100",
          r.score
            .split(" – ")
            .map((s) =>
              Number.isFinite(Number(s))
                ? ((100 * Number(s)) / pace).toFixed(1)
                : undefined,
            ),
        );
      }
    }
    for (const item of prior)
      if (!r.stats.some((x) => x.label === item.label)) r.stats.push(item);
  }
}
function validate(data: Summary, id: string) {
  const event = data.header?.competitions?.[0];
  if (String(data.header?.id) !== id || !event?.status?.type?.completed)
    throw Error("No confirmed final summary");
}
function addEvent(r: MatchReport, p: Play, nba = false) {
  const text = p.text || p.shortText || p.type?.text;
  if (!text) return;
  const time =
    (nba && p.period
      ? (Number(p.period.number) > 4
          ? "OT" + (Number(p.period.number) - 4)
          : "Q" + p.period.number) + " "
      : "") + (p.clock?.displayValue ?? "");
  if (!r.events.some((e) => e.time === time && e.text === text))
    r.events.push({ time, text });
}
export function footballReport(g: EventGame, data?: Summary) {
  const r = empty([g.home, g.away], g.score?.join(" – ") ?? "");
  const ids = [g.homeId, g.awayId];
  r.headline = "Full time";
  if (!data) {
    for (const [i, name, m] of g.goals)
      r.events.push({
        time: m + "′",
        text: r.names[i] + " · Goal · " + (name || "Scorer unavailable"),
      });
    for (const [i, name] of g.reds)
      r.events.push({ time: "", text: r.names[i] + " · Red card · " + name });
    return r;
  }
  validate(data, g.id);
  extra(r, data, ids, true);
  const shots = ids.map(
    (id) =>
      data.boxscore?.teams?.find((t) => String(t.team.id) === id)?.statistics,
  );
  const count = (i: number, key: string) =>
    Number(shots[i]?.find((s) => s.name === key)?.displayValue);
  row(
    r,
    "Goals per shot",
    ids.map((_, i) =>
      count(i, "totalShots") > 0 && g.score
        ? ((100 * g.score[i]) / count(i, "totalShots")).toFixed(1) + "%"
        : undefined,
    ),
  );
  row(
    r,
    "Shots off target",
    ids.map((_, i) => {
      const missed = count(i, "totalShots") - count(i, "shotsOnTarget");
      return missed >= 0 ? missed : undefined;
    }),
  );
  const teams = ids.map((id) =>
    data.rosters?.find((t) => String(t.team.id) === id),
  );
  row(
    r,
    "Formation",
    teams.map((t) => t?.formation),
  );
  const plays = commentary(data).plays;
  if (plays.length) {
    r.flowTitle = "Pressure in regulation · weighted shots, corners and goals";
    for (let m = 0; m < 90; m += 5) {
      const values: Pair = [0, 0];
      for (const p of plays)
        if (p.minute > m && p.minute <= m + 5) values[p.side] += p.weight;
      r.flow.push({ label: m + 5 + "′", values });
    }
    const peak = r.flow.reduce((a, b) =>
      Math.max(...a.values) >= Math.max(...b.values) ? a : b,
    );
    const i = peak.values[0] > peak.values[1] ? 0 : 1;
    if (peak.values[0] !== peak.values[1])
      r.notes.push(
        r.names[i] +
          " had the strongest five-minute spell, ending at " +
          peak.label +
          ".",
      );
  }
  const issues =
    /goal|penalty|card|substitution|delay|injur|var-|offside|woodwork|crossbar|post|disallow|suspend|abandon/i;
  const seen = new Set<string>();
  const incidents = [
    ...(data.keyEvents ?? []),
    ...(data.commentary ?? []).flatMap((x) => (x.play ? [x.play] : [])),
  ].filter((p) => {
    if (seen.has(p.id)) return false;
    if (
      !issues.test(p.type?.type ?? "") &&
      !/injur|crossbar|hits the post|VAR decision/i.test(p.text ?? "")
    )
      return false;
    seen.add(p.id);
    return true;
  });
  for (const p of incidents.sort(
    (a, b) =>
      Number.parseInt(a.clock?.displayValue ?? "0") -
      Number.parseInt(b.clock?.displayValue ?? "0"),
  ))
    addEvent(r, p);
  teams.forEach((team, i) => {
    for (const p of team?.roster ?? []) {
      const stats = p.stats ?? [];
      const n = (name: string) => stats.find((x) => x.name === name)?.value;
      if (!p.starter && !n("appearances") && !n("subIns")) continue;
      const fields =
        p.position?.abbreviation === "G"
          ? [
              ["saves", "SV"],
              ["shotsFaced", "Faced"],
              ["goalsConceded", "GA"],
            ]
          : [
              ["totalGoals", "G"],
              ["goalAssists", "A"],
              ["totalShots", "SH"],
              ["shotsOnTarget", "SOT"],
            ];
      r.players[i].push({
        name: p.athlete.displayName,
        role: [p.position?.abbreviation, p.starter ? "XI" : "Sub"]
          .filter(Boolean)
          .join(" · "),
        line: fields
          .filter(([k]) => n(k) != null)
          .map(([k, l]) => n(k) + " " + l)
          .join(" · "),
        extra: stats
          .filter((x) => x.value != null && x.name !== "appearances")
          .map((x) => human(x.name) + " " + x.value)
          .join(" · "),
      });
    }
  });
  return r;
}
type Rates = [string, string, (number | null)[], (number | null)[]];
let rates: Record<string, Record<string, Rates[]>> | undefined;
function tennisReport(g: Game, r: MatchReport) {
  const [a, b] = g.sides;
  const n = Math.min(a.periods.length, b.periods.length);
  r.flowTitle = "Games won in each set";
  const wins = [0, 0];
  for (let k = 0; k < n; k++) {
    const x = a.periods[k],
      y = b.periods[k];
    const label = "S" + (k + 1);
    r.flow.push({ label, values: [x, y] });
    const tb = g.sides.map((s) => s.tiebreaks?.[k]);
    if (tb.every((t) => t != null)) row(r, label + " tie-break", tb);
    if (Math.max(x, y) >= 6 && (Math.abs(x - y) >= 2 || Math.max(x, y) === 7))
      wins[x > y ? 0 : 1]++;
  }
  if (n) {
    row(
      r,
      "Games won",
      g.sides.map((s) => total(s.periods)),
    );
    row(r, "Sets won", wins);
    row(
      r,
      "Games won %",
      g.sides.map(
        (s) =>
          Math.round(
            (100 * total(s.periods)) /
              Math.max(1, total(a.periods) + total(b.periods)),
          ) + "%",
      ),
    );
    r.score = a.periods
      .slice(0, n)
      .map((v, i) => v + "–" + b.periods[i])
      .join("  ");
    const winner = g.sides.findIndex((s) => s.winner);
    if (
      winner >= 0 &&
      g.sides[winner].periods[0] < g.sides[1 - winner].periods[0]
    )
      r.notes.push(r.names[winner] + " recovered from losing the first set.");
  }
  row(
    r,
    "Tournament seed",
    g.sides.map((s) => s.seed),
  );
  const key = g.sides
    .map((s) => normalize(s.name) + ":" + s.periods.join(","))
    .sort()
    .join("|");
  rates ??= JSON.parse(tennisIndex.rates);
  const matches = rates?.[g.tour]?.[key]?.filter(([day]) => {
    const dt = Date.UTC(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6));
    const gap = Date.parse(g.at) - dt;
    return gap >= -86400000 && gap < 17 * 86400000;
  });
  if (matches?.length === 1) {
    const [, name, first, second] = matches[0];
    const lines =
      name === normalize(a.name) ? [first, second] : [second, first];
    [
      "First serve in",
      "1st serve won",
      "2nd serve won",
      "Service points won",
      "Ace rate",
      "Double fault rate",
      "Break points saved",
      "All points won",
      "Service games held",
    ].forEach((label, k) =>
      row(
        r,
        label,
        lines.map((l) => (l[k] != null ? l[k] + "%" : null)),
      ),
    );
    for (const [index, label] of [
      [3, "Return points won"],
      [1, "1st serve returns won"],
      [2, "2nd serve returns won"],
      [6, "Break points converted"],
      [8, "Return games won"],
    ] as const) {
      row(
        r,
        label,
        [...lines]
          .reverse()
          .map((l) =>
            l[index] != null ? (100 - l[index]).toFixed(1) + "%" : null,
          ),
      );
    }
    r.notes.push("Serve and return rates · TennisMyLife match archive");
  } else if (!g.sides.some((s) => Object.keys(s.observed ?? {}).length))
    r.notes.push("Serve and return statistics unavailable for this match.");
}
export function courtReport(g: Game, data?: Summary) {
  const r = empty(
    g.sides.map((s) => s.name),
    g.sides.map((s) => s.points ?? "—").join(" – "),
  );
  r.headline = g.status;
  r.notes.push(...(g.notes ?? []));
  statRows(
    r,
    g.sides.map((s) =>
      Object.entries(s.observed ?? {}).map(([name, displayValue]) => ({
        name,
        displayValue,
      })),
    ),
  );
  if (g.tour !== "NBA") {
    tennisReport(g, r);
    return r;
  }
  r.flowTitle = "Quarter scoring";
  for (let i = 0; i < Math.min(...g.sides.map((s) => s.periods.length)); i++)
    r.flow.push({
      label: i < 4 ? "Q" + (i + 1) : "OT" + (i - 3),
      values: [g.sides[0].periods[i], g.sides[1].periods[i]],
    });
  if (!data) return r;
  validate(data, g.id.slice(4));
  const ids = g.sides.map((s) => s.id);
  extra(r, data, ids);
  for (const [i, id] of ids.entries()) {
    const team = data.boxscore?.players?.find((t) => String(t.team.id) === id);
    for (const group of team?.statistics ?? [])
      for (const p of group.athletes ?? []) {
        const keys = group.labels ?? group.names;
        const fields = keys
          .map((label, j) => [label, p.stats?.[j]])
          .filter((x) => x[1] != null);
        r.players[i].push({
          name: p.athlete.displayName,
          role: p.didNotPlay ? "DNP" : p.starter ? "Starter" : "Bench",
          line: p.didNotPlay
            ? p.reason || "Did not play"
            : fields
                .filter(([l]) => ["PTS", "REB", "AST", "MIN"].includes(l))
                .map(([l, x]) => x + " " + l)
                .join(" · "),
          extra: fields.map(([l, x]) => l + " " + x).join(" · "),
        });
      }
  }
  let margin = 0,
    lastLead = 0,
    changes = 0,
    run = 0,
    longest = 0;
  const peaks = [0, 0],
    buckets = new Map<string, Pair>();
  for (const p of data.plays ?? []) {
    if (
      /technical|flagrant|eject|injur|challenge|review|delay|suspend|altercation|disqualif/i.test(
        (p.type?.text ?? "") + " " + p.text,
      )
    )
      addEvent(r, p, true);
    if (!p.scoringPlay || p.homeScore == null || p.awayScore == null) continue;
    const current = p.homeScore - p.awayScore;
    const delta = current - margin;
    margin = current;
    const lead = Math.sign(margin);
    if (lead && lastLead && lead !== lastLead) changes++;
    if (lead) lastLead = lead;
    peaks[0] = Math.max(peaks[0], margin);
    peaks[1] = Math.max(peaks[1], -margin);
    if (!delta || Math.abs(delta) > 4) continue;
    run = Math.sign(run) === Math.sign(delta) ? run + delta : delta;
    if (Math.abs(run) > Math.abs(longest)) longest = run;
    const q = p.period?.number;
    const clock = p.clock?.displayValue?.split(":").map(Number);
    if (q && clock?.length === 2 && clock.every(Number.isFinite)) {
      const key =
        q > 4
          ? "OT" + (q - 4)
          : "Q" +
            q +
            " · " +
            Math.min(
              3,
              Math.max(1, Math.ceil((720 - clock[0] * 60 - clock[1]) / 240)),
            );
      const values = buckets.get(key) ?? [0, 0];
      values[delta > 0 ? 0 : 1] += Math.abs(delta);
      buckets.set(key, values);
    }
    if (q && q >= 4 && Math.abs(margin) <= 3 && Number(clock?.[0]) < 2)
      addEvent(r, p, true);
  }
  if (longest) {
    r.notes.unshift(
      changes +
        " lead changes · " +
        r.names[longest > 0 ? 0 : 1] +
        " had the longest unanswered run (" +
        Math.abs(longest) +
        "–0).",
    );
    if (!r.stats.some((s) => s.label === "Largest Lead"))
      row(r, "Peak lead from plays", peaks);
  }
  if (buckets.size) {
    for (const q of r.flow) row(r, q.label, q.values);
    r.flowTitle = "Points by four-minute stretch · OT by period";
    r.flow = [...buckets].map(([label, values]) => ({ label, values }));
  }
  return r;
}
export async function fetchReport(g: Game | EventGame, signal: AbortSignal) {
  if ("tour" in g) {
    if (g.tour !== "NBA") return courtReport(g);
    return courtReport(
      g,
      await feedJson(
        "https://site.api.espn.com/apis/site/v2/sports/basketball/nba/summary?event=" +
          encodeURIComponent(g.id.slice(4)),
        signal,
      ),
    );
  }
  return footballReport(
    g,
    await feedJson(api + "summary?event=" + encodeURIComponent(g.id), signal),
  );
}
