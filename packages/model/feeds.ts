import { countries, globalCodes, tournaments } from "./international.ts";
import { openingResult, quotes, type Quote } from "./quotes.ts";
import type { Fixture } from "./index.ts";
export const leagueIds: Record<string, string> = {
  "700": "E0",
  "740": "SP1",
  "720": "D1",
  "730": "I1",
  "710": "F1",
  "715": "P1",
  "725": "N1",
  "3901": "B1",
  "3946": "T1",
  "735": "SC0",
  "3914": "E1",
  ...globalCodes,
};
export const api = "https://site.api.espn.com/apis/site/v2/sports/soccer/all/";
export type EventGame = Fixture & {
  id: string;
  homeId: string;
  awayId: string;
  score?: number[];
  ended?: boolean;
  quotes?: Quote[];
  openingResult?: ReturnType<typeof openingResult>;
  goals: [number, string, number][];
  reds: [number, string][];
  pressure: number[];
};
export type Squad = {
  date?: string;
  end?: string;
  name: string;
  news: string;
  risk: number;
  impact: number;
  attack: boolean;
  form: number;
};
export type Play = {
  side: number;
  minute: number;
  weight: number;
  goal: boolean;
  player: string;
};
export type Commentary = {
  dismissals: number[];
  plays: Play[];
  minute: number;
  state: string;
  score: number[];
  clock: string;
};

// Keep remote payloads outside the app state. Missing data is not a nil-nil result.
export function scoreboard(
  payload: any,
  ids: Record<string, string>,
): EventGame[] {
  if (!Array.isArray(payload?.events)) throw Error("Schedule unavailable");
  const games: EventGame[] = [];
  for (const event of payload.events) {
    const lid = event.uid?.split("~")[1]?.slice(2);
    const league = leagueIds[lid];
    const c = event.competitions?.[0];
    if (
      !league ||
      !c?.competitors ||
      !Number.isFinite(Date.parse(event.date)) ||
      /cancel|postpon|suspend|abandon/i.test(event.status?.type?.name)
    )
      continue;
    const sides = ["home", "away"].map((side) =>
      c.competitors.find((t: any) => t.homeAway === side),
    );
    if (sides.some((t) => !t?.team)) continue;
    const [homeId, awayId] = sides.map((t) => t.team.id);
    if (!globalCodes[lid] && !ids[homeId] && !ids[awayId]) continue;
    const [home, away] = sides.map(
      (t) =>
        (league === "INT" ? countries[t.team.displayName] : ids[t.team.id]) ||
        t.team.displayName,
    );
    const goals: EventGame["goals"] = [],
      reds: EventGame["reds"] = [];
    for (const d of c.details || []) {
      const i = sides.findIndex((t) => t.team.id === d.team?.id),
        name = d.athletesInvolved?.[0]?.displayName;
      if (i < 0) continue;
      if (d.redCard && name) reds.push([i, name]);
      if (d.scoringPlay && !d.shootout)
        goals.push([
          i,
          d.ownGoal ? "" : name || "",
          Math.min(90, Math.ceil(d.clock?.value / 60) || 1),
        ]);
    }
    const scores = sides.map((t) => Number(t.score));
    const pressure = sides.map((t) => {
      const get = (name: string) =>
        Number(t.statistics?.find((s: any) => s.name === name)?.displayValue);
      const rate =
        get("totalShots") * 0.035 +
        get("shotsOnTarget") * 0.19 +
        get("wonCorners") * 0.03;
      return Number.isFinite(rate) ? rate : -1;
    });
    games.push({
      league,
      venueId: c.venue?.id,
      tournament: tournaments[lid],
      neutral: !!c.neutralSite,
      home,
      away,
      homeId,
      awayId,
      id: event.id,
      at: event.date,
      goals,
      reds,
      pressure,
      ...(event.status?.type?.completed || event.status?.type?.state === "post"
        ? { ended: true }
        : {}),
      ...(event.status?.type?.state === "pre"
        ? {
            quotes: quotes(c.odds),
            ...(globalCodes[lid] && c.timeValid !== false
              ? { openingResult: openingResult(c.odds) }
              : {}),
          }
        : {}),
      ...(event.status?.type?.completed &&
      (!globalCodes[lid] || event.status.type.name === "STATUS_FULL_TIME") &&
      scores.every(Number.isFinite)
        ? { score: scores }
        : {}),
    });
  }
  return games;
}

export function squadNews(data: any): Record<string, Squad[]> {
  const aliases: Record<string, string> = {
    Spurs: "Tottenham",
    "Man Utd": "Man United",
    "Ipswich Town": "Ipswich",
    "Coventry City": "Coventry",
    "Hull City": "Hull",
  };
  const names = new Map<number, string>(
    data.teams.map((t: any) => [t.id, aliases[t.name] || t.name]),
  );
  const out: Record<string, Squad[]> = {};
  for (const p of data.elements) {
    const team = names.get(p.team);
    if (
      !team ||
      (p.status === "u" && !/international|suspend|injur|duty/i.test(p.news))
    )
      continue;
    const risk =
      p.status === "a"
        ? 0
        : 1 -
          (p.chance_of_playing_next_round ?? (p.status === "d" ? 50 : 0)) / 100;
    const attack = p.element_type >= 3;
    const impact = Math.min(
      0.14,
      0.02 +
        0.04 * Math.min(1, p.starts / 10) +
        (attack
          ? 0.085 *
            Math.min(
              1,
              (Number(p.expected_goal_involvements) * 90) /
                Math.max(450, p.minutes),
            )
          : 0),
    );
    const form =
      p.minutes >= 180
        ? Math.max(-5, Math.min(5, Number(p.form) - Number(p.points_per_game)))
        : 0;
    if (!Number.isFinite(form + impact + risk)) continue;
    (out[team] ??= []).push({
      name: p.web_name,
      news: p.news || "",
      risk,
      impact,
      attack,
      form,
    });
  }
  if (Object.keys(out).length < 15) throw Error("Incomplete player data");
  return out;
}

export function commentary(data: any): Commentary {
  const c = data.header?.competitions?.[0];
  if (!c?.status) throw Error("No match feed");
  const sides = ["home", "away"].map((s) =>
    c.competitors.find((t: any) => t.homeAway === s),
  );
  const plays: Play[] = [];
  const seen = new Set<string>();
  for (const item of data.commentary || []) {
    const p = item.play;
    if (!p || seen.has(p.id) || p.period?.number > 2) continue;
    seen.add(p.id);
    const type = p.type?.type || "";
    const goal =
      /^goal($|-)|^penalty---scored|^own-goal/.test(type) &&
      !type.includes("disallowed");
    const weight = goal
      ? 5
      : type === "shot-on-target"
        ? 3
        : type.startsWith("shot-")
          ? 2
          : type === "corner-awarded"
            ? 1
            : 0;
    const side = sides.findIndex(
      (t) =>
        t.team.displayName === p.team?.displayName ||
        (!!p.team?.id && t.team.id === p.team.id),
    );
    if (!weight || side < 0 || !Number.isFinite(p.clock?.value)) continue;
    const minute = Math.max(
      1,
      Math.min(p.period?.number === 1 ? 45 : 90, Math.ceil(p.clock.value / 60)),
    );
    plays.push({
      side,
      minute,
      weight,
      goal,
      player: p.participants?.[0]?.athlete?.displayName || "",
    });
  }
  const dismissals = [0, 0];
  const cards = new Set<string>();
  for (const event of data.keyEvents ?? []) {
    if (
      !["red-card", "second-yellow-card"].includes(event.type?.type) ||
      cards.has(event.id) ||
      event.period?.number > 2
    )
      continue;
    const i = sides.findIndex((t) => t.team.id && t.team.id === event.team?.id);
    if (i >= 0) {
      cards.add(event.id);
      dismissals[i]++;
    }
  }
  const state = c.status.type.state;
  return {
    plays,
    dismissals,
    state,
    minute:
      state === "post"
        ? 90
        : Math.min(
            c.status.period === 1 ? 45 : 90,
            Math.max(
              Number.parseInt(c.status.displayClock, 10) || 0,
              Math.ceil((Number(c.status.clock) || 0) / 60),
              c.status.type.name === "STATUS_HALFTIME" ? 45 : 0,
              ...plays.map((p) => p.minute),
            ),
          ),
    clock: c.status.displayClock,
    score: sides.map((t) => Number(t.score || 0)),
  };
}
export type Profile = { attack: number[]; against: number[]; games: number };
export type Context = {
  press?: import("./news.ts").Report[];
  updates?: import("./recent.ts").Recent;
  scouting?: import("./review.ts").Pack;
  samples: number;
  validation: {
    validated: number;
    goals: number;
    loss: number | null;
    baseline: number | null;
  };
  games: EventGame[];
  incompleteSquads?: string[];
  squads: Record<string, Squad[]>;
  profiles: Record<string, Profile>;
  newsDate: string;
  profileDate: string;
};
export function addProfile(
  profiles: Context["profiles"],
  match: Fixture,
  plays: Play[],
) {
  if (!plays.length) return;
  [match.home, match.away].forEach((team, i) => {
    const p = (profiles[team] ??= {
      attack: Array(18).fill(0),
      against: Array(18).fill(0),
      games: 0,
    });
    p.games++;
    for (const play of plays)
      (play.side === i ? p.attack : p.against)[
        Math.floor((play.minute - 1) / 5)
      ] += play.weight;
  });
}

export function availability(
  html: string,
  clubs: Record<string, string>,
  date: string,
): Record<string, Squad[]> {
  const table = html.split('<table class="items">')[1]?.split("</tbody>")[0];
  if (!table) throw Error("Unavailable squad report");
  const out: Record<string, Squad[]> = {};
  if (!/>(Injury|Reason)</.test(table)) return out; // Yellow-card watchlists are not suspensions.
  const clean = (s: string) =>
    s
      .replace(/<[^>]+>/g, "")
      .replace(/&nbsp;/g, " ")
      .replace(/&#039;/g, "'")
      .replace(/&amp;/g, "&")
      .trim();
  for (const row of table.split(/<tr class="(?:odd|even)">/).slice(1)) {
    const name = clean(
      row.match(/\/profil\/spieler\/\d+"[^>]*>([^<]+)/)?.[1] || "",
    );
    const team = clubs[row.match(/\/startseite\/verein\/(\d+)/)?.[1] || ""];
    if (!name || !team) continue;
    const cells = row.split("</table>")[1]?.split("</td>").map(clean);
    if (!cells?.[2]) continue;
    const until = cells[3]?.match(/^(\d\d)\/(\d\d)\/(\d{4})$/);
    const end = until ? until[3] + "-" + until[2] + "-" + until[1] : undefined;
    const attack =
      !/Keeper|Centre-Back|Left-Back|Right-Back|Defensive Midfield/i.test(row);
    const news = cells[2] + (end ? " · until " + end : "");
    (out[team] ??= []).push({
      name,
      news,
      risk: 1,
      attack,
      impact: 0.035,
      form: 0,
      date,
      end,
    });
  }
  return out;
}

// Only freeze a complete team sheet, before kickoff, from the matching event.
export function teamSheet(data: any, g: EventGame, now: number) {
  const c = data?.header?.competitions?.[0];
  if (
    data?.header?.id !== g.id ||
    c?.status?.type?.state !== "pre" ||
    now >= Date.parse(g.at) ||
    Date.parse(c.date) !== Date.parse(g.at)
  )
    return;
  const lineups = [g.homeId, g.awayId].map(
    (id) =>
      data.rosters
        ?.find((t: any) => t.team?.id === id)
        ?.roster?.filter((p: any) => p.starter === true)
        .map((p: any) => p.athlete?.displayName) as string[] | undefined,
  );
  if (
    lineups.every(
      (x) => x?.length === 11 && x.every(Boolean) && new Set(x).size === 11,
    )
  )
    return lineups as string[][];
}
