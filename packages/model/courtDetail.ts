import type { Game, Side } from "./courts.ts";
import type { Analysis, Metric } from "./courtModel.ts";
import { normalize, profile, asOf } from "./courtSources.ts";
import men from "./chart-m.json" with { type: "json" };
import women from "./chart-w.json" with { type: "json" };
import atp from "./atp-pairs.json" with { type: "json" };
import wta from "./wta-pairs.json" with { type: "json" };
import roster from "./court-data.json" with { type: "json" };

export type PlayerRow = {
  name: string;
  role: string;
  cells: Record<string, string>;
};
export type Board = {
  title: string;
  caption: string;
  metrics: Metric[];
  names?: string[];
  zones?: { label: string; values: number[] }[];
};
export type RallyGame = {
  label: string;
  heading: string;
  points: string[];
  values: number[];
};
export const tours = ["NBA", "ATP", "WTA"] as const;
export function opponents(tour: Game["tour"]): Side[] {
  const options =
    tour === "NBA"
      ? Object.entries(roster.NBA.teams).map(([id, name]) => ({
          id,
          name,
          periods: [],
          logo: (roster.NBA.logos as Record<string, string>)[id],
        }))
      : Object.keys(roster[tour]).map((name) => ({
          id: normalize(name),
          name,
          periods: [],
        }));
  return options.sort((a, b) => a.name.localeCompare(b.name));
}
export function hypothetical(
  tour: Game["tour"],
  sides: Side[],
  format = 3,
  now = Date.now(),
): Game {
  if (!sides[0] || !sides[1] || sides[0].id === sides[1].id)
    throw Error("Select different opponents");
  return {
    id: "lab:" + tour + ":" + sides.map((x) => x.id).join(":"),
    sport: tour === "NBA" ? "Basketball" : "Tennis",
    tour,
    at: new Date(now + 86400000).toISOString(),
    timed: true,
    title: tour + " · Hypothetical matchup",
    bestOf: tour === "ATP" ? format : 3,
    venue: tour === "NBA" ? "First team at home" : "Choose surface in Simulate",
    status: "Simulation",
    state: "scheduled",
    sides: [sides[0], sides[1]],
  };
}
type PairHistory = [string, number, string][];
const archives = new Map<string, Map<string, PairHistory>>();
function date(day: string) {
  return Date.UTC(+day.slice(0, 4), +day.slice(4, 6) - 1, +day.slice(6));
}
export function meetings(g: Game, cutoff = Date.parse(g.at)) {
  if (g.tour === "NBA") return [];
  let index = archives.get(g.tour);
  if (!index) {
    index = new Map();
    for (const [key, rows] of Object.entries(
      JSON.parse((g.tour === "ATP" ? atp : wta).pairs) as Record<
        string,
        PairHistory
      >,
    )) {
      const names = key.split("|").map(normalize);
      index.set(names.join("|"), rows);
    }
    archives.set(g.tour, index);
  }
  const names = g.sides.map((s) => normalize(s.name));
  const straight = index.get(names.join("|"));
  const raw = straight ?? index.get(names.reverse().join("|")) ?? [];
  const past = raw.filter(([day]) => date(day) < cutoff);
  if (!past.length) return [];
  const out: Metric[] = [];
  for (const [code, label] of [
    ["", "Prior wins since 2016"],
    ["H", "Hard"],
    ["C", "Clay"],
    ["G", "Grass"],
  ]) {
    const subset = past.filter((x) => !code || x[2] === code);
    if (subset.length)
      out.push({
        label,
        values: [0, 1].map((i) =>
          String(subset.filter((x) => x[1] === (straight ? i : 1 - i)).length),
        ),
      });
  }
  return out;
}
const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
const pct = (x: number, y: number) =>
  y > 0 ? ((100 * x) / y).toFixed(1) + "%" : "—";
export function tactics(g: Game, a: Analysis): Board[] {
  if (g.tour === "NBA") {
    const groups = a.rows.map((rows) =>
      rows.filter((r) => r.side.box && r.opp.box),
    );
    const metrics: Metric[] = [];
    const add = (
      label: string,
      read: (b: NonNullable<Side["box"]>) => number,
      percent = false,
      def = false,
    ) => {
      metrics.push({
        label,
        values: groups.map((rs) => {
          if (!rs.length) return "—";
          const n = mean(rs.map((r) => read((def ? r.opp : r.side).box!)));
          return percent ? pct(n, 1) : n.toFixed(1);
        }),
      });
    };
    add("Shots from three", (b) => b.attempts / Math.max(1, b.shots), true);
    add("3PT accuracy", (b) => b.three / Math.max(1, b.attempts), true);
    add(
      "2PT accuracy",
      (b) => (b.made - b.three) / Math.max(1, b.shots - b.attempts),
      true,
    );
    add("Assisted makes", (b) => b.ast / Math.max(1, b.made), true);
    add("FT attempts / 100 shots", (b) => (100 * b.ft) / Math.max(1, b.shots));
    add(
      "Opponent effective FG",
      (b) => (b.made + 0.5 * b.three) / Math.max(1, b.shots),
      true,
      true,
    );
    add("3PT allowed / game", (b) => b.three, false, true);
    add("Rebounds / game", (b) => b.reb);
    const stars = a.rotation.map((t) =>
      t.filter((p) => p.role.toLowerCase() !== "out"),
    );
    for (const [label, k] of [
      ["Primary creator", "AST"],
      ["Perimeter threat", "3PM"],
      ["Top rebounder", "REB"],
    ]) {
      metrics.push({
        label,
        values: stars.map(
          (ps) =>
            [...ps].sort((a, b) => Number(b.cells[k]) - Number(a.cells[k]))[0]
              ?.name ?? "—",
        ),
      });
    }
    return [
      {
        title: "Shot profile & rotation",
        caption:
          "Recent completed games · " +
          groups.map((x) => x.length).join(" / ") +
          ". Roles use recent box scores, subject to availability.",
        metrics,
        zones: [
          {
            label: "Three-point share",
            values: groups.map((rs) =>
              rs.length
                ? mean(
                    rs.map(
                      (r) =>
                        r.side.box!.attempts / Math.max(1, r.side.box!.shots),
                    ),
                  )
                : 0,
            ),
          },
        ],
      },
    ];
  }
  const prior = g.sides.map((s) =>
    Date.parse(g.at) > Date.parse(asOf)
      ? profile(g.tour, s.name)?.all
      : undefined,
  );
  const metrics = meetings(g);
  for (const [label, num, den] of [
    ["1st serve in", 3, 2],
    ["1st serve won", 4, 3],
    ["Ace rate", 6, 2],
    ["Double faults", 7, 2],
    ["Return points won", 9, 8],
    ["Break points saved", 10, 11],
  ] as const)
    metrics.push({
      label,
      values: prior.map((x) => (x ? pct(x[num], x[den]) : "—")),
    });
  const edges = prior.map((x, i) => {
    const opp = prior[1 - i];
    if (!x || !opp) return "—";
    const first = x[4] / x[3],
      second = x[5] / (x[2] - x[3]);
    return Number.isFinite(first - second)
      ? ((first - second) * 100).toFixed(1) + " pp"
      : "—";
  });
  metrics.push({ label: "1st vs 2nd serve edge", values: edges });
  return [
    {
      title: "Serve & return plan",
      caption:
        "Season-weighted rates. The serve edge measures how much the returner gains when the first serve misses.",
      metrics,
    },
  ];
}

type Tape = [
  string,
  string,
  string,
  string,
  string,
  string,
  number[][],
  string[],
  number[][],
];
const tapes = new Map<string, Record<string, Tape[]>>();
function readTapes(tour: string) {
  if (!tapes.has(tour))
    tapes.set(tour, JSON.parse((tour === "ATP" ? men : women).tape));
  return tapes.get(tour)!;
}
export function chartDate(
  tour: string,
  key: string,
  start: string,
  starts: string[],
) {
  const found = readTapes(tour)[key]?.filter(([day]) => {
    const candidates = starts.filter(
      (d) =>
        date(day) >= date(d) - 86400000 && date(day) < date(d) + 17 * 86400000,
    );
    return (
      candidates.includes(start) &&
      candidates.every(
        (d) =>
          d === start ||
          Math.abs(date(day) - date(d)) > Math.abs(date(day) - date(start)),
      )
    );
  });
  return found?.length === 1 ? found[0][0] : undefined;
}
export function otherCharts(tour: "ATP" | "WTA", used: Set<string>) {
  const games: Game[] = [];
  for (const [key, entries] of Object.entries(readTapes(tour))) {
    for (const [
      day,
      ,
      surface,
      ,
      ,
      ,
      ,
      [a, b, event, round, best, court],
      sets,
    ] of entries) {
      if (used.has(day + key)) continue;
      const side = (name: string, i: number) => ({
        name,
        id: normalize(name),
        periods: sets[i],
        winner: sets[i].at(-1)! > sets[1 - i].at(-1)!,
      });
      games.push({
        id: ["chart", tour, day, normalize(a), normalize(b)].join(":"),
        tour,
        sport: "Tennis",
        sides: [side(a, 0), side(b, 1)],
        state: "final",
        status: "Final",
        timed: false,
        at:
          day.slice(0, 4) +
          "-" +
          day.slice(4, 6) +
          "-" +
          day.slice(6) +
          "T12:00:00Z",
        title: [tour, event, round, "Points"].join(" · "),
        venue: [surface, court].filter(Boolean).join(" · "),
        bestOf: Number(best) || 3,
        archiveDate: "Match date",
        major: /Wimbledon|Australian Open|Roland Garros|US Open/i.test(event),
      });
    }
  }
  return games;
}
export function chart(g: Game, key: string) {
  const found = readTapes(g.tour)[key]?.filter(
    ([day]) => Math.abs(date(day) - Date.parse(g.at)) < 2 * 86400000,
  );
  if (found?.length !== 1) return;
  const [, first, surface, umpire, credit, tape, strokes] = found[0];
  const swap = Number(first !== normalize(g.sides[0].name));
  const alphabet =
    "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ-_";
  const counts: Record<string, number[]> = {};
  const add = (key: string, i: number, n = 1) => {
    (counts[key] ??= [0, 0])[i] += n;
  };
  const games: RallyGame[] = [];
  const turns: { time: string; text: string }[] = [];
  const setRows: Metric[] = [];
  const setWins = [0, 0];
  const required = Math.max(
    ...g.sides.map(
      (s, i) =>
        s.periods.filter((n, k) => n > g.sides[1 - i].periods[k]).length,
    ),
  );
  let pressure = [
      [0, 0],
      [0, 0],
    ],
    service = [
      [0, 0],
      [0, 0],
    ];

  let set = 0,
    score = [0, 0],
    runs = [0, 0],
    peak = [0, 0],
    longest = 0;
  const names = g.sides.map((p) => p.name.split(" ").at(-1));
  const patterns = ["", "Wide", "Body", "T"];
  for (const encoded of tape.split(".")) {
    const totals = [0, 0],
      points: string[] = [];
    let server = 0,
      winner = 0;
    const tb = score[0] === 6 && score[1] === 6;
    for (let j = 0; j < encoded.length; j += 3) {
      const flags = alphabet.indexOf(encoded[j]),
        rally = alphabet.indexOf(encoded[j + 1]),
        shot = alphabet.indexOf(encoded[j + 2]);
      server = (flags & 1) ^ swap;
      winner = ((flags >> 1) & 1) ^ swap;
      const aim = patterns[flags >> 3],
        second = !!(flags & 4),
        finish = shot % 6;
      const bp =
        !tb && totals[1 - server] >= 3 && totals[1 - server] > totals[server];
      if (bp) {
        add("Break chances", 1 - server);
        if (winner !== server) add("Breaks taken", winner);
      }
      const leader =
        totals[0] === totals[1] ? -1 : Number(totals[1] > totals[0]);
      const gamePoint =
        leader >= 0 &&
        totals[leader] >=
          (tb ? (set === 2 * required - 2 && g.major ? 9 : 6) : 3);
      const setPoint =
        gamePoint &&
        (tb || (score[leader] >= 5 && score[leader] > score[1 - leader]));
      const matchPoint = setPoint && setWins[leader] === required - 1;
      const before = tb
        ? totals.join("–")
        : Math.min(...totals) >= 3
          ? leader < 0
            ? "Deuce"
            : "Adv " + names[leader]
          : totals.map((x) => [0, 15, 30, 40][x]).join("–");
      const stakes = [
        bp ? "BP" : "",
        matchPoint ? "Match point" : setPoint ? "Set point" : "",
      ]
        .filter(Boolean)
        .join(" · ");
      if (setPoint || (bp && winner !== server)) {
        turns.push({
          time: "S" + (set + 1) + " · " + score.join("–"),
          text:
            before +
            " · " +
            names[leader] +
            (leader === winner ? " converted " : " missed ") +
            (matchPoint
              ? "match point"
              : setPoint
                ? "set point"
                : "break point"),
        });
      }
      if (tb || bp || setPoint || Math.min(...totals) >= 3) {
        pressure[winner][0]++;
        pressure.forEach((x) => x[1]++);
      }
      service[server][1]++;
      if (winner === server) service[server][0]++;
      totals[winner]++;
      runs[winner]++;
      runs[1 - winner] = 0;
      peak[winner] = Math.max(peak[winner], runs[winner]);
      longest = Math.max(longest, rally);
      add("Charted points won", winner);
      add("Serves", server);
      add(second ? "Second serves" : "First serves", server);
      if (winner === server)
        add(second ? "Second serve points" : "First serve points", server);
      else add("Return points", winner);
      add("S" + (set + 1) + " points", winner);
      if (tb) add("Tie-break points", winner);
      if (aim) {
        add(aim + " serves", server);
        if (winner === server) add(aim + " won", server);
      }
      const result = [
        "",
        "Winner",
        "Forced error",
        "Unforced error",
        "Double fault",
        "Ace",
      ][finish];
      if (finish > 0)
        add(result, finish >= 2 && finish <= 4 ? 1 - winner : winner);
      const stroke = [
        "",
        "Forehand",
        "Backhand",
        "FH slice",
        "BH slice",
        "FH volley",
        "BH volley",
      ][Math.floor(shot / 6)];
      if (finish === 1 && stroke) add(stroke + " winners", winner);
      if (finish === 3 && stroke) add(stroke + " errors", 1 - winner);
      if (rally > 0)
        add(
          rally <= 4
            ? "1–4 shots won"
            : rally <= 8
              ? "5–8 shots won"
              : "9+ shots won",
          winner,
        );
      points.push(
        [
          before,
          names[winner] + " +1",
          names[server] + " " + (second ? "2nd" : "1st") + " " + aim,
          stakes,
          stroke,
          result,
          rally === 1 ? "1 shot" : rally ? rally + " shots" : "",
        ]
          .filter(Boolean)
          .join(" · "),
      );
    }
    score[winner]++;
    const label = "S" + (set + 1) + " · " + score.join("–");
    games.push({
      label,
      values: totals,
      heading:
        names[winner] +
        (tb ? " won tie-break" : server === winner ? " held" : " broke serve") +
        " · " +
        totals.join("–") +
        " pts",
      points,
    });
    if (score.every((v, i) => v === g.sides[i].periods[set])) {
      const title = "S" + (set + 1);
      setRows.push(
        {
          label: title + " serve pts won",
          values: service.map(
            ([win, n]) => win + "/" + n + " · " + pct(win, n),
          ),
        },
        {
          label: title + " pressure pts won",
          values: pressure.map(([win, n]) => (n ? win + "/" + n : "—")),
        },
      );
      setWins[winner]++;
      pressure = [
        [0, 0],
        [0, 0],
      ];
      service = [
        [0, 0],
        [0, 0],
      ];
      set++;
      score = [0, 0];
    }
  }
  if (set !== g.sides[0].periods.length || score.some(Boolean)) return;
  const metrics: Metric[] = [
    { label: "Longest points run", values: peak.map(String) },
  ];
  for (const [label, values] of Object.entries(counts))
    if (!label.endsWith(" won") || !patterns.includes(label.split(" ")[0]))
      metrics.push({ label, values: values.map(String) });
  for (const [j, label] of [
    "Forehands",
    "Backhands",
    "FH slices",
    "BH slices",
    "FH volleys",
    "BH volleys",
  ].entries())
    metrics.push({
      label,
      values: [0, 1].map((i) => String(strokes[i ^ swap][j])),
    });
  for (const k of patterns.slice(1))
    metrics.push({
      label: k + " serve success",
      values: [0, 1].map((i) =>
        pct(counts[k + " won"]?.[i] ?? 0, counts[k + " serves"]?.[i] ?? 0),
      ),
    });
  const zones = patterns.slice(1).map((label) => ({
    label,
    values: [0, 1].map(
      (i) =>
        (counts[label + " serves"]?.[i] ?? 0) /
        Math.max(
          1,
          patterns
            .slice(1)
            .reduce((n, k) => n + (counts[k + " serves"]?.[i] ?? 0), 0),
        ),
    ),
  }));
  return {
    games,
    counts,
    turns,
    pressure: {
      title: "Pressure by set",
      caption:
        "Charted tie-breaks, break points, set points and points from deuce onward. Each point counts once.",
      metrics: setRows,
    },
    board: {
      title: "Placement & rallies",
      zones,
      caption: [
        surface,
        umpire ? "Chair · " + umpire : "",
        "Longest rally · " + longest + " shots",
        "Tennis Abstract Match Charting Project · " +
          credit +
          " · adapted under CC BY-NC-SA 4.0",
      ]
        .filter(Boolean)
        .join(" · "),
      metrics,
    },
  };
}
