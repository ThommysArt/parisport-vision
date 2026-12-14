import extras from "./result-supplements.json" with { type: "json" };
import { api, commentary, type EventGame } from "./feeds.ts";
import { type Game } from "./courts.ts";
import { feedJson } from "./feedCache.ts";
import tennisIndex from "./tennis-reports.json" with { type: "json" };
import {
  chart,
  chartDate,
  otherCharts,
  meetings,
  type Board,
  type RallyGame,
  type PlayerRow,
} from "./courtDetail.ts";
import { normalize } from "./courtSources.ts";

type Pair = [number, number];
type Row = { label: string; values: string[] };
type Performance = PlayerRow & { line: string; extra: string };
export type MatchReport = {
  names: string[];
  score: string;
  headline: string;
  boards: Board[];
  rallies: RallyGame[];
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
  boards: [],
  rallies: [],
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
  shootingPlay?: boolean;
  pointsAttempted?: number;
  coordinate?: { x: number; y: number };
  team?: { id: string };
  participants?: { athlete?: { id?: string; displayName?: string } }[];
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
          athlete: { id?: string; displayName: string };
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
      athlete: { id?: string; displayName: string };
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
type Domestic = [string, number[], string, (string | null)[][]];
type NbaReport = {
  scores: number[];
  players: string[][][];
  late: number[];
  second: number[];
  bench: number[];
  lead: number[];
  stats: Record<string, (string | null)[]>;
  streak: number[];
  periods: Record<string, Pair>;
};
let domestic: Record<string, Domestic> | undefined,
  archive: Record<string, NbaReport> | undefined;
function supplement(r: MatchReport, g: Game, full: boolean) {
  archive ??= JSON.parse(extras.nba);
  const record = archive?.[g.id.slice(4)];
  if (!record || record.scores.some((score, i) => score !== g.sides[i].points))
    return;
  if (!full)
    for (const [label, pair] of Object.entries(record.stats)) {
      if (!r.stats.some((s) => s.label.toLowerCase() === label.toLowerCase()))
        row(r, label, pair);
    }
  row(r, "2nd half incl. OT", record.second);
  row(r, "Clutch points", record.late);
  row(r, "Bench points", record.bench);
  row(r, "Longest run", record.streak);
  r.notes.push(
    "Ball Exclusives season archive · clutch scoring in the last five minutes of Q4 or OT with a pre-shot margin of five or less.",
  );
  const columns = [
    "MIN",
    "PTS",
    "REB",
    "AST",
    "3PT",
    "FG",
    "FT",
    "STL",
    "BLK",
    "TO",
    "OREB",
    "DREB",
    "PF",
    "+/-",
  ];
  record.players.forEach((players, i) => {
    if (r.players[i].length) return;
    r.players[i] = players.map(([name, pos, starter, ...stats]) => ({
      name,
      role: pos + " · " + (Number(starter) ? "Starter" : "Bench"),
      cells: Object.fromEntries(stats.map((v, j) => [columns[j], v])),
      line: stats[1] + " PTS",
      extra: "",
    }));
  });
  if (!full && Object.keys(record.periods).length) {
    r.flow = Object.entries(record.periods).map(([time, values]) => ({
      label: time.startsWith("OT") ? time : "Q" + time,
      values,
    }));
    r.flowTitle = "Points by four-minute stretch · OT by period";
    row(r, "Peak lead", record.lead);
    if (record.bench.length)
      r.boards.push({
        title: "Scoring rotation",
        caption: "Ball Exclusives · archived contributions",
        metrics: [
          {
            label: "Starting five points",
            values: record.scores.map((n, i) => String(n - record.bench[i])),
          },
          { label: "Bench points", values: record.bench.map(String) },
          { label: "Clutch points", values: record.late.map(String) },
        ],
      });
  }
}
export function footballReport(g: EventGame, data?: Summary) {
  const r = empty([g.home, g.away], g.score?.join(" – ") ?? "");
  const ids = [g.homeId, g.awayId];
  r.headline = "Full time";
  domestic ??= JSON.parse(extras.football);
  const found = domestic?.[[g.league, g.home, g.away].join("|")];
  if (
    found &&
    Math.abs(Date.parse(g.at) - Date.parse(found[0])) < 36 * 3600000 &&
    found[1].every((v, i) => g.score?.[i] === v)
  ) {
    r.notes.push(
      ["Football-Data.co.uk", found[2] ? "Referee · " + found[2] : ""]
        .filter(Boolean)
        .join(" · "),
    );
    [
      "Half-time",
      "Expected goals (xG)",
      "SHOTS",
      "ON GOAL",
      "Corner Kicks",
      "Fouls",
      "Yellow Cards",
      "Red Cards",
    ].forEach((label, i) => row(r, label, found[3][i]));
  }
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
        cells: Object.fromEntries(
          [
            ["totalGoals", "G"],
            ["goalAssists", "A"],
            ["totalShots", "SH"],
            ["shotsOnTarget", "SOT"],
            ["saves", "SV"],
            ["shotsFaced", "Faced"],
            ["goalsConceded", "GA"],
            ["foulsCommitted", "FC"],
            ["foulsSuffered", "FS"],
            ["yellowCards", "YC"],
            ["redCards", "RC"],
            ["ownGoals", "OG"],
            ["offsides", "OFF"],
            ["totalPasses", "Pass"],
            ["accuratePasses", "Acc"],
            ["totalTackles", "TKL"],
            ["interceptions", "INT"],
          ].flatMap(([k, l]) => (n(k) != null ? [[l, String(n(k))]] : [])),
        ),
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
type Rates = [
  string,
  string,
  number[],
  number[],
  string,
  number,
  string,
  string,
  string,
  string,
  string,
  string,
  string,
  string[],
  string[],
  string[],
  string[],
];
let rates: Record<string, Record<string, Rates[]>> | undefined;
let archiveGames: Game[] | undefined;
export function tennisArchive() {
  if (archiveGames) return archiveGames;
  rates ??= JSON.parse(tennisIndex.rates);
  const games: Game[] = [];
  for (const tour of ["ATP", "WTA"] as const) {
    const used = new Set<string>();
    for (const [key, entries] of Object.entries(rates![tour])) {
      for (const row of entries) {
        const [win, lose, event, num, score] = row[16];
        const sets = [...score.matchAll(/(\d+)-(\d+)(?:\((\d+)\))?/g)];
        if (!sets.length) continue;
        const side = (name: string, i: number, eventRank: string) => {
          const rank = Number(eventRank);
          return {
            name,
            id: normalize(name),
            winner: i === 0,
            rankAtEvent: Number.isInteger(rank) && rank > 0 ? rank : undefined,
            periods: sets.map((x) => +x[1 + i]),
            tiebreaks: sets.map((x) =>
              x[3] && Math.max(+x[1], +x[2]) === 7
                ? +x[i + 1] === 7
                  ? Math.max(7, +x[3] + 2)
                  : +x[3]
                : null,
            ),
          };
        };
        const date = chartDate(
          tour,
          key,
          row[0],
          entries.map((x) => x[0]),
        );
        if (date) used.add(date + key);
        const day = date ?? row[0];
        const title = row[13][0];
        games.push({
          id: ["archive", tour, event, num].join(":"),
          tour,
          sport: "Tennis",
          sides: [side(win, 0, row[9]), side(lose, 1, row[10])],
          state: "final",
          status: row[12] || "Final",
          timed: false,
          at:
            day.slice(0, 4) +
            "-" +
            day.slice(4, 6) +
            "-" +
            day.slice(6) +
            "T12:00:00Z",
          title: [tour, title, row[11], date ? "Points" : ""]
            .filter(Boolean)
            .join(" · "),
          venue: row[4],
          major: /Wimbledon|Australian Open|Roland Garros|US Open/i.test(title),
          archiveDate: date ? "Match date" : "Tournament start",
        });
      }
    }
    games.push(...otherCharts(tour, used));
  }
  archiveGames = games.sort((a, b) => b.at.localeCompare(a.at));
  return archiveGames;
}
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
  const matches = rates?.[g.tour]?.[key]?.filter(
    ([day, , , , , , , , , , , , , , , , info]) => {
      if (g.id.startsWith("archive:"))
        return g.id === ["archive", g.tour, info[2], info[3]].join(":");
      if (g.id.startsWith("chart:")) return false;
      const dt = Date.UTC(
        +day.slice(0, 4),
        +day.slice(4, 6) - 1,
        +day.slice(6),
      );
      const gap = Date.parse(g.at) - dt;
      return gap >= -86400000 && gap < 17 * 86400000;
    },
  );
  if (matches?.length === 1) {
    const [
      day,
      name,
      first,
      second,
      surface,
      minutes,
      indoor,
      hand1,
      hand2,
      rank1,
      rank2,
      round,
      ending,
      [event, drawSize, bestOf],
      bio1,
      bio2,
    ] = matches[0];
    const lines =
      name === normalize(a.name) ? [first, second] : [second, first];
    const ordered = (x: string, y: string) =>
      name === normalize(a.name) ? [x, y] : [y, x];
    r.notes.unshift(
      [
        event,
        surface,
        indoor === "I" ? "Indoor" : indoor === "O" ? "Outdoor" : "",
        round === "F" ? "Final" : round,
        minutes ? Math.floor(minutes / 60) + "h " + (minutes % 60) + "m" : "",
        ending,
        drawSize ? "Draw of " + drawSize : "",
        bestOf ? "Best of " + bestOf : "",
      ]
        .filter(Boolean)
        .join(" · "),
    );
    row(r, "Rank at event", ordered(rank1, rank2));
    [
      "Nation",
      "Age at event",
      "Height (cm)",
      "Ranking points",
      "Entry",
      "Event seed",
      "First season observed",
      "Prior matches since 2016",
    ].forEach((label, i) => {
      if (i === 5 && g.sides.every((s) => s.seed != null)) return;
      row(
        r,
        label,
        ordered(bio1[i], bio2[i]).map((v) =>
          i === 1 && v ? Number(v).toFixed(1) : v,
        ),
      );
    });
    row(
      r,
      "Plays",
      ordered(hand1, hand2).map((h) =>
        h === "R" ? "Right" : h === "L" ? "Left" : "—",
      ),
    );
    const metric = (
      label: string,
      read: (l: number[], opp: number[]) => string | number | undefined,
    ) =>
      row(
        r,
        label,
        lines.map((l, i) => read(l, lines[1 - i])),
      );
    metric("Points won", (l) => l[9] + l[10]);
    metric("Aces", (l) => l[11]);
    metric("Double faults", (l) => l[12]);
    metric("First serves in", (l) => l[15] + "/" + l[16]);
    metric("1st serve points", (l) => l[17] + "/" + l[15]);
    metric("2nd serve points", (l) => l[18] + "/" + (l[16] - l[15]));
    metric("Serve points", (l) => l[9] + "/" + l[16]);
    metric("Return points", (l, q) => l[10] + "/" + q[16]);
    metric("Breaks saved", (l) => l[13] + "/" + l[14]);
    metric("Breaks converted", (_, q) => q[14] - q[13] + "/" + q[14]);
    metric("Holds", (l) =>
      l[19] ? l[19] - l[14] + l[13] + "/" + l[19] : undefined,
    );
    metric("Dominance ratio", (l, q) =>
      l[16] > l[9]
        ? (l[10] / q[16] / (1 - l[9] / l[16])).toFixed(2)
        : undefined,
    );
    for (const [i, l] of lines.entries())
      r.players[i].push({
        name: r.names[i],
        role: "Singles",
        line: "",
        extra: "",
        cells: {
          PTS: String(l[9] + l[10]),
          ACE: String(l[11]),
          DF: String(l[12]),
          "1st%": String(l[0]),
          "1st W%": String(l[1]),
          "2nd W%": String(l[2]),
          "Ret W": String(l[10]),
          "BP saved": l[13] + "/" + l[14],
        },
      });
    const diff = lines.map((l, i) => l[10] - lines[1 - i][10]);
    if (diff[0])
      r.notes.push(
        r.names[diff[0] > 0 ? 0 : 1] +
          " won " +
          Math.abs(diff[0]) +
          " more return points.",
      );
    const win = (v: number) => (Number.isFinite(v) ? v.toFixed(1) + "%" : "—");
    const serve = lines.map((l) => l[1] - l[2]);
    r.boards.push({
      title: "Service pressure",
      caption:
        "The drop from first to second serve shows where returns made the most difference.",
      metrics: [
        {
          label: "First serve edge",
          values: serve.map((n, i) =>
            lines[i][2] == null ? "—" : n.toFixed(1) + " pp",
          ),
        },
        {
          label: "2nd returns won",
          values: [...lines]
            .reverse()
            .map((l) => (l[2] == null ? "—" : win(100 - l[2]))),
        },
        {
          label: "BP per return game",
          values: [...lines]
            .reverse()
            .map((l) => (l[19] ? (l[14] / l[19]).toFixed(2) : "—")),
        },
        {
          label: "Breaks conceded",
          values: lines.map((l) => String(l[14] - l[13])),
        },
        ...meetings(
          g,
          Date.UTC(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6)),
        ),
      ],
      zones: ["First ball won", "Second ball won", "Lost on serve"].map(
        (label, i) => ({
          label,
          values: lines.map((l) => [l[17], l[18], l[16] - l[9]][i] / l[16]),
        }),
      ),
    });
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
  }
  const detail =
    g.archiveDate === "Tournament start" ? undefined : chart(g, key);
  if (
    !detail &&
    matches?.length !== 1 &&
    !g.sides.some((s) => Object.keys(s.observed ?? {}).length)
  )
    r.notes.push("Serve and return statistics unavailable for this match.");
  if (detail) {
    r.rallies = detail.games;
    if (matches?.length !== 1) {
      r.notes.push("Statistics reconstructed from the charted points.");
      const count = (label: string, i: number) =>
        detail.counts[label]?.[i] ?? 0;
      for (const field of [
        "Charted points won",
        "Serves",
        "First serves",
        "First serve points",
        "Second serves",
        "Second serve points",
        "Return points",
        "Break chances",
        "Breaks taken",
        "Ace",
        "Double fault",
        "Winner",
        "Unforced error",
        "Forced error",
      ])
        row(
          r,
          field,
          [0, 1].map((i) => count(field, i)),
        );
      r.names.forEach((name, i) =>
        r.players[i].push({
          name,
          role: "Charted",
          line: "",
          extra: "",
          cells: {
            PTS: String(count("Charted points won", i)),
            ACE: String(count("Ace", i)),
            DF: String(count("Double fault", i)),
            W: String(count("Winner", i)),
            UE: String(count("Unforced error", i)),
            "BP won":
              count("Breaks taken", i) + "/" + count("Break chances", i),
          },
        }),
      );
    }
    r.boards.unshift(detail.board, detail.pressure);
    r.events.push(...detail.turns);
    r.notes.push(
      "Point log · Tennis Abstract Match Charting Project · CC BY-NC-SA 4.0",
    );
    const points = detail.games.reduce((n, x) => n + x.points.length, 0);
    if (
      matches?.length === 1 &&
      points !== matches[0][2][16] + matches[0][3][16]
    )
      r.notes.push(
        "Chart and TennisMyLife totals differ. Point log uses the charted sample.",
      );
  } else if (!r.boards.length) {
    const metrics = meetings(g, Date.parse(g.at) - 17 * 86400000);
    if (metrics.length)
      r.boards.push({
        title: "Previous meetings",
        caption:
          "Historical results before this tournament window. Serve placement unavailable.",
        metrics,
      });
  }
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
  if (!data) {
    supplement(r, g, false);
    return r;
  }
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
          cells: Object.fromEntries(fields),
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
  const shots = ["At rim", "Short two", "Long two", "Three"];
  const attempts = ids.map(() => shots.map(() => [0, 0]));
  const links = ids.map(() => new Map<string, number>());
  const players = new Map(
    data.boxscore?.players?.flatMap((t) =>
      t.statistics.flatMap((s) =>
        s.athletes.map((a) => [a.athlete.id, a.athlete.displayName] as const),
      ),
    ),
  );
  for (const p of data.plays ?? []) {
    const i = ids.indexOf(String(p.team?.id));
    if (
      i < 0 ||
      !p.shootingPlay ||
      !p.pointsAttempted ||
      p.pointsAttempted === 1
    )
      continue;
    const distance = Number(
      p.text?.match(/(\d+)-foot/)?.[1] ??
        (p.coordinate ? Math.hypot(p.coordinate.x - 25, p.coordinate.y) : NaN),
    );
    const zone =
      p.pointsAttempted === 3
        ? 3
        : distance <= 4
          ? 0
          : distance <= 10
            ? 1
            : distance <= 28
              ? 2
              : -1;
    if (zone >= 0) {
      attempts[i][zone][1]++;
      if (p.scoringPlay) attempts[i][zone][0]++;
    }
    if (p.scoringPlay && /assists/i.test(p.text ?? "")) {
      const [finisher, passer] =
        p.participants?.map((q) => players.get(q.athlete?.id)) ?? [];
      if (finisher && passer) {
        const key = passer + " → " + finisher;
        links[i].set(key, (links[i].get(key) ?? 0) + 1);
      }
    }
  }
  const tally = attempts.map((row) => total(row.map((x) => x[1])));
  if (tally.some(Boolean) || r.players.some((t) => t.length)) {
    const board: Board = {
      title: "Shot selection & rotation",
      caption:
        "Classified field goals · at rim ≤4 ft, short two ≤10 ft. Connections count assisted makes.",
      zones: shots.map((label, j) => ({
        label,
        values: attempts.map((list, i) => list[j][1] / Math.max(1, tally[i])),
      })),
      metrics: shots.map((label, j) => ({
        label,
        values: attempts.map((list) => (list[j][1] ? list[j].join("/") : "—")),
      })),
    };
    for (const role of ["Starter", "Bench"])
      board.metrics.push({
        label: role + " points",
        values: r.players.map((t) =>
          t.some((p) => p.role === role && p.cells.PTS != null)
            ? String(
                total(
                  t
                    .filter((p) => p.role === role)
                    .map((p) => Number(p.cells.PTS ?? 0)),
                ),
              )
            : "—",
        ),
      });
    const sorted = links.map((m) => [...m].sort((a, b) => b[1] - a[1]));
    for (let j = 0; j < Math.max(...sorted.map((l) => l.length)); j++)
      board.metrics.push({
        label: "Assist link " + (j + 1),
        values: sorted.map((l) => (l[j] ? l[j][0] + " ×" + l[j][1] : "—")),
      });
    r.boards.push(board);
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
  supplement(r, g, !!buckets.size);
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
