import { useEffect, useState } from "react";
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
  upcoming,
  describe,
} from "./courts.ts";

export const filters = ["Schedule", "Results", "Saved"];
export function useCourts(
  sport: CourtSport,
  library: Library,
  save: (next: Library) => void,
  refresh = 0,
) {
  const [now, tick] = useState(Date.now);
  const [retry, reload] = useState(0);
  const [filter, setFilter] = useState(0);
  const [date, setDate] = useState("");
  const [query, search] = useState("");
  const [open, expand] = useState("");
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
    setFeed((prev) => ({ ...prev, loading: true, warning: "" }));
    schedule(sport, today, controller.signal).then((result) => {
      if (!controller.signal.aborted) setFeed({ ...result, loading: false });
    });
    return () => controller.abort();
  }, [today, retry, sport, refresh]);
  const index = new Map(feed.games.map((g) => [g.id, g]));
  const saved = Object.values(library.saved)
    .filter((g) => g.sport === sport)
    .map((g) => index.get(g.id) ?? g);
  const list =
    filter === 2
      ? saved
      : feed.games.filter((g) =>
          filter === 1 ? g.state === "final" : g.state !== "final",
        );
  const days =
    filter === 2 ? [...new Set(saved.map(gameDay))].sort() : dayRange(today);
  const selected = days.includes(date) ? date : "";
  const games = list.filter(
    (g) =>
      (!selected || gameDay(g) === selected) &&
      [g.title, ...g.sides.map((p) => p.name)]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  if (filter === 1) games.reverse();
  function details(g: Game) {
    const snapshot = !index.has(g.id);
    return {
      ...describe(g, feed.games, now),
      snapshot,
      canPick: !snapshot && !feed.loading && upcoming(g, now),
      winner: library.picks[g.id]?.winner,
      pick: (name: string) => save(pickWinner(library, g, name)),
    };
  }
  return {
    ...feed,
    games,
    now,
    days,
    date: selected,
    setDate,
    query,
    search,
    open,
    expand,
    filter,
    change: (i: number) => {
      setFilter(i);
      setDate("");
      expand("");
    },
    retry: () => reload((n) => n + 1),
    details,
    saved: (g: Game) => !!library.saved[g.id],
    toggle: (g: Game) => save(toggleSaved(library, g)),
    empty:
      filter === 2
        ? "No saved matches for this selection."
        : filter === 1
          ? "No completed matches for this selection."
          : "No fixtures for this selection. Check results or try another date.",
  };
}
