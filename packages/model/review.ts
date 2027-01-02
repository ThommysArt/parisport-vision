import { clubForecast, clubStyle } from "./club.ts";
import { nationalForecast, nationalMargin } from "./national.ts";
import { domesticRates } from "./domestic.ts";
import { treeForecast, type Forest } from "./tree.ts";
import forest from "./trees.json" with { type: "json" };
import { location } from "./conditions.ts";
import { DAY } from "./fit.ts";
import type { Fixture, League, Player } from "./index.ts";
import { markets } from "./index.ts";
import { specialist } from "./specialists.ts";
import type { Context } from "./feeds.ts";

export type Athlete = {
  name: string;
  position: string;
  starts: number;
  games: number;
  goals: number;
  assists: number;
  minutes: number;
  load: number;
  chance: number;
  shots: number;
  onTarget?: number;
  last: string;
  career?: number[];
  links?: string[];
};
export type Profile = {
  matches: number;
  last: string;
  formation: string;
  possession: number | null;
  crosses: number | null;
  direct: number | null;
  corners: number | null;
  saves: number | null;
  shots: number | null;
  rotation: number | null;
  coach?: { name: string; date: string; changes: number } | null;
  roster: Athlete[];
};
export type Pack = {
  asOf: string;
  teams: Record<string, Profile>;
  summaries: number;
  appearances: number;
};
export type Warning = {
  title: string;
  detail: string;
  level: "High" | "Watch" | "Info";
  market: string;
};
type Side = {
  team: string;
  profile?: Profile;
  attack: number;
  defence: number;
  out: string[];
  absenceCount: number;
  candidates: Player[];
  recent: Context["games"];
};
const percent = (v: number) => Math.round(v * 100) + "%";
const average = (r: number[][], i: number) =>
  r.reduce((n, x) => n + x[i], 0) / Math.max(1, r.length);
function lineup(roster: Athlete[], confirmed?: string[]) {
  if (confirmed?.length === 11)
    return confirmed.map(
      (name) =>
        roster.find((p) => p.name === name) ?? {
          name,
          position: "—",
          games: 0,
          goals: 0,
          assists: 0,
          minutes: 0,
          load: 0,
          starts: 0,
          shots: 0,
          chance: 1,
          last: "",
        },
    );
  const keep = roster.find((p) => p.position === "G");
  const field = roster.filter(
    (p) => p.position !== "G" && p.position !== "SUB",
  );
  const defenders = field
    .filter((p) => /^(CD|LB|RB|D|LWB|RWB)/.test(p.position))
    .slice(0, 3);
  const forwards = field.filter((p) => /^F|^S/.test(p.position)).slice(0, 1);
  const xi = [...new Set([...defenders, ...forwards, ...field])].slice(0, 10);
  return keep ? [keep, ...xi] : xi;
}
export function review(
  model: League,
  match: Fixture,
  context: Context,
  sides: Side[],
  base: ReturnType<typeof markets>,
  now: number,
  treeModel: Forest = forest,
) {
  const kick = Date.parse(match.at) || now,
    day = Math.floor(kick / DAY);
  const expert = specialist(model, match, day);
  const warnings: Warning[] = [];
  const warn = (
    title: string,
    detail: string,
    level: Warning["level"] = "Watch",
    market = "Result",
  ) => warnings.push({ title, detail, level, market });
  const pack = context.scouting;
  const profiles = sides.map((s) => s.profile);
  const confirmed = match.lineups;
  if (!confirmed && context.incompleteSquads?.includes(match.league))
    warn(
      "Partial squad coverage",
      "Some injury or suspension reports were unavailable at the last fit. Check the starting lineups.",
      "Watch",
      "Squad",
    );
  const venue = location(
    match.venueId,
    "awayId" in match ? String(match.awayId) : undefined,
  );
  const weather =
    match.weather &&
    match.weather.at <= Math.min(now, kick) &&
    now - match.weather.at < 12 * 3600000
      ? match.weather
      : undefined;
  if (weather && (weather.temp > 31 || weather.rain >= 3 || weather.wind >= 35))
    warn(
      "Weather exposure",
      weather.temp +
        " °C, " +
        weather.rain +
        " mm rain, " +
        weather.wind +
        " km/h wind forecast.",
      "Watch",
      "Goals",
    );
  const absent = sides.reduce((n, side) => n + side.absenceCount, 0);
  if (absent)
    warn(
      absent <= 4 ? "Routine absences" : "Squad disruption",
      sides.map((s) => s.team + " " + s.absenceCount).join(" · ") +
        ". Individual effects included in the forecast.",
      absent <= 4 ? "Info" : absent <= 7 ? "Watch" : "High",
      "Squad",
    );
  const stress = [0, 0],
    fatigue = [0, 0];
  const xi = sides.map((s, i) => {
    const p = profiles[i],
      other = profiles[1 - i],
      f = expert?.teams[i];
    const label = s.team + " · ";
    const starters = lineup(
      (p?.roster ?? []).filter((x) => !s.out.includes(x.name)),
      confirmed?.[i],
    );
    const rest = s.recent.length
      ? (kick - Date.parse(s.recent[0].at)) / DAY
      : f
        ? day - f.last
        : 99;
    const load =
      p && kick - Date.parse(p.last) < 7 * DAY
        ? starters.filter((v) => v.load >= 300).length
        : 0;
    if (rest <= 3.25 || load >= 5) {
      fatigue[i] = 0.11;
      warn(
        "Short recovery",
        label +
          (load >= 5
            ? load + " projected starters played 300+ minutes in 14 days."
            : Math.round(rest * 24) + " hours since the previous match."),
        "Watch",
        "Late goals",
      );
    }
    if (i === 1 && !match.neutral && (venue?.distance ?? 0) > 1000 && rest < 5)
      warn(
        "Travel and recovery",
        label +
          venue!.distance +
          " km between usual home city and venue, with under five days rest.",
      );
    const next = context.games.find(
      (g) =>
        [g.home, g.away].includes(s.team) &&
        Date.parse(g.at) > kick &&
        Date.parse(g.at) - kick < 4 * DAY,
    );
    if (
      !confirmed?.[i] &&
      p &&
      p.rotation !== null &&
      p.rotation >= 3.5 &&
      (next || rest < 4)
    ) {
      warn(
        "Rotation risk",
        label +
          p.rotation.toFixed(1) +
          " average XI changes with a tight schedule.",
        "Watch",
        "Scorers",
      );
      stress[i] += 0.04;
    }
    if (p && p.matches >= 4) {
      const disrupted = starters.filter((v) =>
        v.links?.some((n) => s.out.includes(n)),
      );
      if (disrupted.length >= 2)
        warn(
          "Partnership disruption",
          label +
            disrupted.length +
            " projected starters lose a frequent co-starter.",
        );
      if ((p.saves ?? 0) > 4.4)
        warn(
          "Keeper workload",
          label +
            p.saves!.toFixed(1) +
            " saves per game. Shot quality is unavailable.",
          "Watch",
          "Clean sheet",
        );
      if ((p.possession ?? 0) > 56 && (other?.direct ?? 0) > 54)
        warn(
          "Style mismatch",
          label +
            "high possession meets " +
            other!.direct +
            " opposing long balls per game.",
        );
      if ((p.corners ?? 0) > 6.5 && (other?.saves ?? 0) > 3.5)
        warn(
          "Set-piece pressure",
          label +
            p.corners!.toFixed(1) +
            " corners per game against a busy keeper.",
          "Info",
          "Goals",
        );
      const rising = starters.find((x) => x.goals >= 2 && x.games <= 6);
      if (rising)
        warn(
          "Emerging scorer",
          label +
            rising.name +
            " has " +
            rising.goals +
            " goals in " +
            rising.games +
            " appearances.",
          "Info",
          "Scorers",
        );
      if (
        p.coach &&
        p.coach.changes >= 2 &&
        kick - Date.parse(p.coach.date) < 180 * DAY
      )
        warn(
          "Manager changes",
          label +
            p.coach.changes +
            " changes in the last 20 archived team sheets.",
        );
      if (confirmed?.[i]) {
        const missing = p.roster.filter(
          (x) => x.chance > 0.7 && !starters.some((y) => y.name === x.name),
        );
        if (missing.length >= 5)
          warn(
            "Unexpected lineup",
            label + missing.length + " regular starters missing.",
            missing.length >= 7 ? "High" : "Watch",
          );
      }
    }
    if (f) {
      const recent = f.recent.slice(0, 5),
        older = f.recent.slice(5);
      if (f.played < 8 || day - f.last > 200)
        warn(
          "Limited history",
          label +
            f.played +
            " matches in this pool. Last played " +
            (day - f.last) +
            " days ago.",
          "High",
        );
      if (recent.length === 5 && recent.every((x) => x[6])) {
        const gap = average(recent, 1) - average(recent, 3),
          against = average(recent, 2) - average(recent, 4);
        const source = recent.every((x) => x[5]) ? "xG" : "chance proxy";
        // Require repeat losses AND a sustained chance deficit. A cold finishing
        // streak alone is weak evidence of a change in scoring strength.
        if (
          day - f.last <= 45 &&
          recent.filter((x) => x[1] < x[2]).length >= 3 &&
          recent.filter((x) => x[3] < x[4]).length >= 4
        ) {
          const creation = average(recent, 3),
            conceded = average(recent, 4);
          const attack = Math.max(0, base[i ? "away" : "home"] - creation);
          const defence = Math.max(0, conceded - base[i ? "home" : "away"]);
          if (attack + defence > 0.3) {
            s.attack -= Math.min(0.09, attack * 0.08);
            s.defence += Math.min(0.09, defence * 0.08);
            warn(
              "Sustained slump",
              label +
                source +
                " over five games: " +
                creation.toFixed(2) +
                " created, " +
                conceded.toFixed(2) +
                " allowed per game. " +
                (attack > defence
                  ? "Reduced attacking projection."
                  : "Raised opponent scoring projection."),
              "Info",
              "Goals",
            );
          }
        }
        if (gap > 0.65)
          warn(
            "Finishing regression",
            label +
              "scored " +
              gap.toFixed(2) +
              " above " +
              source +
              " per game over five.",
            "Watch",
            "Goals",
          );
        if (gap - against > 1 && f.form > 0.18) {
          warn(
            "False form",
            label + "results outpace the underlying chance balance.",
            "High",
          );
          stress[i] += 0.08;
        }
        if (gap - against < -0.9)
          warn(
            "Hidden strength",
            label + "chance balance exceeds recent results.",
            "Info",
          );
        if (
          older.length === 5 &&
          average(recent, 4) - average(older, 4) > 0.55
        ) {
          warn(
            "Defensive slide",
            label +
              "opponents are creating more chances than in the previous five.",
            "Info",
            "Clean sheet",
          );
        }
        if (older.length === 5 && average(recent, 3) - average(older, 3) > 0.65)
          warn(
            "Attacking resurgence",
            label + "chance creation improved over the last five.",
            "Info",
            "Goals",
          );
      }
      const conceded = context.profiles[s.team]?.against;
      if (
        conceded &&
        conceded.reduce((n, v) => n + v, 0) > 10 &&
        conceded.slice(-3).reduce((n, v) => n + v, 0) >
          conceded.reduce((n, v) => n + v, 0) * 0.4
      )
        warn(
          "Late pressure",
          label +
            "more than 40% of sampled pressure conceded after 75 minutes.",
          "Watch",
          "Late goals",
        );
    }
    return starters;
  });
  const domestic = match.league !== "INT" && match.league !== "CLUB";
  const table =
    expert && domestic
      ? Object.entries(expert.league.teams)
          .filter(([, v]) => v.season === expert.teams[0].season && v.games > 0)
          .sort((a, b) => b[1].points - a[1].points)
      : [];
  const standings =
    table.length >= 10
      ? sides.map(({ team }) => {
          const f = expert!.league.teams[team];
          return {
            points: f.points,
            played: f.games,
            rank: 1 + table.filter(([, x]) => x.points > f.points).length,
            drawRank:
              1 +
              table.filter(([k, x]) => k !== team && x.points > f.points + 1)
                .length,
            winRank:
              1 +
              table.filter(([k, x]) => k !== team && x.points > f.points + 3)
                .length,
          };
        })
      : undefined;
  if (
    standings &&
    standings.every((t) => t.played >= 25 && t.drawRank === t.winRank)
  )
    warn(
      "Standings sensitivity",
      "A draw and a win give each side the same immediate points rank with other teams held fixed. This does not establish intent.",
      "Info",
    );
  const primary = [base.home, base.away];
  const global = match.league === "CLUB" || match.league === "INT";
  const blended = primary.map((v, i) => {
    const weight = expert ? (global ? 0.42 : 0.28) : 0;
    return expert
      ? Math.exp(
          (1 - weight) * Math.log(v) + weight * Math.log(expert.rates[i]),
        )
      : v;
  });
  const calibrated = domestic
    ? domesticRates(
        expert?.league.dynamic,
        [match.home, match.away],
        !!match.neutral,
        blended,
        day,
        primary,
      )
    : undefined;
  // Apply current lineup and form changes after combining pre-match rates.
  const rates = calibrated?.rates ?? blended;
  const candidate = markets(
    rates[0] * Math.exp(sides[0].attack + sides[1].defence),
    rates[1] * Math.exp(sides[1].attack + sides[0].defence),
    calibrated?.dependence,
  );
  // Select the scoring strategy per pool. Monthly replay injects a frozen forest.
  const trees = expert
    ? treeForecast(treeModel, expert.vector, match.league, Math.min(kick, now))
    : undefined;
  const ratingsOnly = match.league === "INT";
  if (
    ratingsOnly &&
    (base.home - base.away) *
      (nationalMargin(match, expert?.league.national) ?? 0) <
      0
  )
    warn(
      "Opposing team ratings",
      "The goal model and opponent-adjusted margins favor opposite teams.",
      "Watch",
    );
  const useTrees = match.league === "CLUB" && !!trees;
  const clubMargin = useTrees
    ? nationalMargin(match, expert?.league.club)
    : undefined;
  if (
    trees &&
    clubMargin !== undefined &&
    (trees.home - trees.away) * clubMargin < 0
  )
    warn(
      "Opposing club ratings",
      "Boosted trees and the combined domestic and international record favor opposite clubs.",
      "Watch",
    );
  const adjustments = sides.map((s, i) => s.attack + sides[1 - i].defence);
  const m = ratingsOnly
    ? nationalForecast(
        base.home,
        base.away,
        adjustments,
        match,
        expert?.league.national,
      )
    : useTrees && trees
      ? clubForecast(
          trees,
          base,
          adjustments,
          !!match.neutral,
          clubMargin,
          clubStyle(match, expert?.league.club),
        )
      : candidate;
  const challenger = expert
    ? // Give both models the same team news so known absences do not
      // masquerade as disagreement about underlying strength.
      markets(
        expert.rates[0] * Math.exp(sides[0].attack + sides[1].defence),
        expert.rates[1] * Math.exp(sides[1].attack + sides[0].defence),
      )
    : undefined;
  const gap = challenger
    ? Math.max(...m.result.map((p, i) => Math.abs(p - challenger.result[i])))
    : 0;
  if (gap > 0.1)
    warn(
      "Specialist disagreement",
      "Result estimates differ by up to " + percent(gap) + ".",
      gap > 0.18 ? "High" : "Watch",
    );
  const fav = m.result[0] >= m.result[2] ? 0 : 1;
  if (m.result[fav * 2] > 0.5 && stress[fav] >= 0.08)
    warn(
      "Favorite at risk",
      sides[fav].team + " leads the forecast but has material adverse signals.",
      "Watch",
    );
  if (Math.max(...m.result) < 0.4)
    warn("Open contest", "No result reaches 40%.", "Watch");
  if (!confirmed && !profiles.every((p) => p && p.matches >= 3))
    warn(
      "Limited squad evidence",
      "Recent lineups are incomplete. Check the team sheets.",
      "Watch",
      "Scorers",
    );
  if (kick - Date.parse(context.newsDate) > 10 * DAY)
    warn(
      "News needs refresh",
      "Squad reports are more than ten days from kickoff.",
      "Watch",
      "Scorers",
    );
  const risk = expert?.risk;
  const tagged =
    "homeId" in match && "awayId" in match
      ? [String(match.homeId), String(match.awayId)]
      : [];
  const reports = (context.press ?? [])
    .filter(
      (r) =>
        r.observed <= Math.min(now, kick) &&
        Date.parse(r.published) <= now &&
        kick - Date.parse(r.published) < 14 * DAY &&
        r.teams.some((k) => tagged.includes(k)),
    )
    .sort((a, b) => b.published.localeCompare(a.published))
    .slice(0, 5);
  if (
    reports.some(
      (r) => r.topic === "Coach change" || r.topic === "Club developments",
    )
  )
    warn(
      "Club news",
      "Recent coverage names one of these teams. Review the source before drawing conclusions.",
      "Info",
      "Context",
    );
  // Count independent sources only. A single lineup issue can surface twice.
  const high = new Set(
    warnings
      .filter((w) => w.level === "High")
      .map((w) =>
        ["Unexpected lineup", "Squad disruption"].includes(w.title)
          ? "Squad"
          : w.title,
      ),
  ).size;
  const decision =
    high >= 2 || gap > 0.22
      ? "Abstain"
      : high
        ? "Reconsider"
        : !confirmed && warnings.some((w) => w.title === "Rotation risk")
          ? "Wait"
          : warnings.some((w) => w.level === "Watch") || (risk ?? 0) > 0.52
            ? "Qualify"
            : "Publish";
  warnings.sort(
    (a, b) =>
      ["High", "Watch", "Info"].indexOf(a.level) -
      ["High", "Watch", "Info"].indexOf(b.level),
  );
  return {
    m,
    trees,
    useTrees,
    clubMargin,
    ratingsOnly,
    candidate,
    warnings,
    decision,
    risk,
    expert,
    challenger,
    profiles,
    xi,
    fatigue,
    venue,
    weather,
    standings,
    reports,
  };
}
