import { eventLines, analyze, scenarios, surfaces } from "./courtModel.ts";
import {
  rotation,
  archived,
  playerLog,
  healthNews,
  history,
  scout,
  type Report,
  asOf,
} from "./courtSources.ts";
import { useEffect, useState, useMemo } from "react";
import {
  type CourtSport,
  type Library,
  type Game,
  dateKey,
  gameDay,
  dayRange,
  schedule,
  toggleSaved,
  pickWinner,
  pickEvent,
  marketsOpen,
  reconcileGames,
  describe,
} from "./courts.ts";

import { tennisArchive } from "./matchReport.ts";
export const filters = ["Schedule", "Results", "Saved", "Archive"];
export function useCourts(
  sport: CourtSport,
  library: Library,
  save: (next: Library) => void,
  refresh = 0,
  detail?: Game,
) {
  const [now, tick] = useState(Date.now);
  const [retry, reload] = useState(0);
  const [filter, setFilter] = useState(0);
  const [date, setDate] = useState("");
  const [query, search] = useState("");
  const [limit, more] = useState(24);
  const [charted, onlyPoints] = useState(false);
  const archive = filter === 3;
  useEffect(() => more(24), [query, filter, charted, sport, date]);
  const [feed, setFeed] = useState<{
    games: Game[];
    warning: string;
    loading: boolean;
  }>({ games: [], warning: "", loading: true });
  const today = dateKey(new Date(now));
  useEffect(() => {
    const timer = setInterval(() => tick(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    let finished = false;
    const days = dayRange(today);
    setFeed((prev) => ({
      games: prev.games.filter(
        (game) => game.sport === sport && days.includes(gameDay(game)),
      ),
      loading: true,
      warning: "",
    }));
    schedule(sport, today, controller.signal, true).then(({ games }) => {
      if (!controller.signal.aborted && !finished && games.length)
        setFeed((prev) => (prev.games.length ? prev : { ...prev, games }));
    });
    schedule(sport, today, controller.signal).then((result) => {
      finished = true;
      if (!controller.signal.aborted) setFeed({ ...result, loading: false });
    });
    return () => controller.abort();
  }, [today, retry, sport, refresh]);
  useEffect(() => {
    if (feed.loading) return;
    const live = feed.games.some(
      (g) =>
        g.state === "live" ||
        (g.state === "scheduled" &&
          g.timed &&
          Date.parse(g.at) <= Date.now() + 30000 &&
          Date.parse(g.at) > Date.now() - 6 * 3600000),
    );
    const next = Math.min(
      3600000,
      ...feed.games
        .filter(
          (g) =>
            g.state === "scheduled" && g.timed && Date.parse(g.at) > Date.now(),
        )
        .map((g) => Date.parse(g.at) - Date.now()),
    );
    const timer = setTimeout(
      () => reload((n) => n + 1),
      live
        ? 30000
        : Math.max(1000, Math.min(next, feed.warning ? 60000 : 3600000)),
    );
    return () => clearTimeout(timer);
  }, [feed]);
  const index = new Map(feed.games.map((g) => [g.id, g]));
  useEffect(() => {
    const next = reconcileGames(library, feed.games);
    if (next !== library) save(next);
  }, [feed.games]);
  const saved = Object.values(library.saved)
    .filter((g) => g.sport === sport)
    .map((g) => index.get(g.id) ?? g);
  const list = archive
    ? sport === "Basketball"
      ? archived
      : tennisArchive()
    : filter === 2
      ? saved
      : feed.games.filter((g) =>
          filter === 1 ? g.state === "final" : g.state !== "final",
        );
  const days = archive
    ? [...new Set(list.map(gameDay))].sort().reverse()
    : filter === 2
      ? [...new Set(saved.map(gameDay))].sort()
      : dayRange(today);
  const selected = days.includes(date) ? date : "";
  const games = list.filter(
    (g) =>
      (!archive ||
        sport !== "Tennis" ||
        !charted ||
        g.archiveDate === "Match date") &&
      (!selected || gameDay(g) === selected) &&
      [g.title, ...g.sides.map((p) => p.name)]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  if (filter === 1) games.reverse();
  if (archive && sport === "Basketball")
    games.sort((a, b) => b.at.localeCompare(a.at));
  const selectedGame = detail ? (index.get(detail.id) ?? detail) : undefined;
  const [players, setPlayers] = useState<string[]>(["", ""]);
  const [logs, updateLogs] = useState<NonNullable<Report["logs"]>>({});
  const [report, setReport] = useState<{ game: Game; data: Report }>();
  const [changes, changeLines] = useState<Record<string, number>>({});
  const [news, setNews] = useState<{ game: Game; items?: string[] }>();
  const [section, changeSection] = useState(0);
  const [scenario, simulate] = useState(0);
  const active =
    selectedGame &&
    (index.has(selectedGame.id) || selectedGame.id.startsWith("lab:")) &&
    marketsOpen(selectedGame)
      ? selectedGame
      : undefined;
  useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    if (active.tour !== "NBA") {
      healthNews(active, controller.signal).then((items) => {
        if (!controller.signal.aborted) setNews({ game: active, items });
      });
      return () => controller.abort();
    }
    scout(
      active,
      history(active, feed.games, Date.now()),
      controller.signal,
    ).then((data) => {
      if (!controller.signal.aborted) setReport({ game: active, data });
    });
    return () => controller.abort();
  }, [active, feed.games]);
  const scouting = active && report?.game === active ? report.data : undefined;
  const choices = useMemo(
    () => (scouting ? [0, 1].map((i) => rotation(scouting, i)) : [[], []]),
    [scouting],
  );
  useEffect(() => {
    if (!active || !scouting) return;
    const controller = new AbortController();
    players.forEach((id, i) => {
      const p = choices[i].find((x) => x.id === id);
      if (!p || !id || logs[id]) return;
      playerLog(p, active, controller.signal)
        .catch(() => [])
        .then((rows) => {
          if (!controller.signal.aborted)
            updateLogs((prev) => ({ ...prev, [id]: rows }));
        });
    });
    return () => controller.abort();
  }, [active, scouting, players, choices]);
  const analysis = useMemo(
    () =>
      active
        ? analyze(
            active,
            feed.games,
            Date.now(),
            scenario,
            scouting ? { ...scouting, selected: players, logs } : undefined,
            1200,
          )
        : undefined,
    [active, feed.games, scenario, scouting, players, logs],
  );
  function details(g: Game) {
    const hypothetical = g.id.startsWith("lab:");
    const snapshot = !hypothetical && !g.archiveDate && !index.has(g.id);
    const fallback = describe(g, feed.games, now);
    const prediction = analysis?.wins.length ? analysis : undefined;
    return {
      ...fallback,
      players,
      choices,
      selecting: players.some((id) => id && !logs[id]),
      choose: (i: number, id: string) =>
        setPlayers((prev) => prev.map((v, j) => (i === j ? id : v))),
      analysis:
        analysis && news?.game === active && news?.items?.length
          ? { ...analysis, warnings: [...news.items, ...analysis.warnings] }
          : analysis,
      lines: analysis ? eventLines(analysis, changes) : [],
      adjust: (key: string, at: number) =>
        changeLines((prev) => ({ ...prev, [key]: Math.max(0.5, at) })),
      section,
      changeSection,
      scenario,
      simulate,
      asOf,
      loadingPlayers: active?.tour === "NBA" && !scouting,
      sections: ["Overview", "Stats", "Markets", "Simulate", "Tactics"],
      options: g.tour === "NBA" ? scenarios : surfaces,
      percent: prediction
        ? [
            Math.round(prediction.wins[0] * 100),
            100 - Math.round(prediction.wins[0] * 100),
          ]
        : snapshot
          ? undefined
          : fallback.percent,
      explanation: prediction
        ? (prediction.live ??
            (g.state === "live" ? "Pre-match baseline · " : "")) +
          (prediction.ranges.length
            ? prediction.trials +
              " simulations · Experimental · Central 80% ranges · Data through "
            : "Winner only · Experimental · Data through ") +
          asOf
        : (g.state === "live" ? "Pre-match baseline · " : "") +
          fallback.explanation,
      event: (label: string, p: number) =>
        save(
          pickEvent(
            library,
            g,
            label,
            Date.now(),
            p,
            !!analysis?.warnings.length,
          ),
        ),
      selectedEvent: library.picks[g.id]?.market
        ? library.picks[g.id].winner
        : undefined,
      snapshot,
      canPick:
        !players.some((id) => id && !logs[id]) &&
        !hypothetical &&
        !snapshot &&
        !feed.loading &&
        marketsOpen(g),
      winner: library.picks[g.id]?.winner,
      pick: (name: string) => {
        const side = g.sides.findIndex((x) => x.name === name);
        const p =
          prediction?.wins[side] ??
          (fallback.percent ? fallback.percent[side] / 100 : undefined);
        save(
          pickWinner(
            library,
            g,
            name,
            Date.now(),
            p,
            !prediction || !!analysis?.warnings.length,
          ),
        );
      },
    };
  }
  return {
    ...feed,
    selectedGame,
    archive,
    charted,
    onlyPoints,
    total: games.length,
    games: archive ? games.slice(0, limit) : games,
    more: () => more((n) => n + 24),
    loading: !archive && feed.loading,
    warning: archive ? "" : feed.warning,
    now,
    days,
    date: selected,
    setDate,
    query,
    search,
    filter,
    change: (i: number) => {
      setFilter(i);
      setDate("");
    },
    retry: () => reload((n) => n + 1),
    details,
    saved: (g: Game) => !!library.saved[g.id],
    toggle: (g: Game) => save(toggleSaved(library, g)),
    empty: archive
      ? "No archive matches for this selection."
      : filter === 2
        ? "No saved matches for this selection."
        : filter === 1
          ? "No completed matches for this selection."
          : "No fixtures for this selection. Check results or try another date.",
  };
}
