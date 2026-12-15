import { useEffect, useState } from "react";
import {
  marketsOpen,
  reconcileGames,
  upcoming,
  schedule,
  dateKey,
  type Library,
  type CourtSport,
  dayRange,
} from "./courts.ts";
import { suggestions } from "./courtSlip.ts";
export function useCourtSlip(
  library: Library,
  save: (next: Library) => void,
  sport: CourtSport,
) {
  const [pending, wait] = useState(false),
    [error, fail] = useState("");
  const [days, range] = useState(0),
    [list, show] = useState<ReturnType<typeof suggestions>>([]);
  const [count, change] = useState(3);
  const [request, run] = useState(0);
  useEffect(() => {
    if (!request) return;
    const ctrl = new AbortController();
    const now = Date.now(),
      today = dateKey(new Date(now)),
      end = dayRange(today)[[7, 8, 14][days]];
    wait(true);
    fail("");
    show([]);
    schedule(sport, today, ctrl.signal)
      .then((result) => {
        if (ctrl.signal.aborted) return;
        const picks = suggestions(result.games, library, now, today, end);
        show(picks);
        fail(
          result.warning ||
            (!picks.length
              ? "No eligible games with enough history in this range."
              : ""),
        );
      })
      .catch(() => {
        if (!ctrl.signal.aborted) fail("Schedule unavailable.");
      })
      .finally(() => {
        if (!ctrl.signal.aborted) wait(false);
      });
    return () => ctrl.abort();
  }, [request, sport, days]);
  const available = list.filter(
    (p) => !library.picks[p.game.id] && marketsOpen(p.game),
  );
  const add = (rows: typeof available) => {
    const picks = { ...library.picks };
    for (const p of rows)
      if (!picks[p.game.id] && marketsOpen(p.game)) picks[p.game.id] = p;
    save({ ...library, picks });
  };
  return {
    pending,
    error,
    count,
    change,
    days,
    range,
    available,
    add,
    build: () => run((n) => n + 1),
  };
}

// The schedule screen may be unmounted while the user reviews a slip.
export function usePickStatus(
  library: Library,
  save: (next: Library) => void,
  now: number,
) {
  const minute = Math.floor(now / 60000);
  useEffect(() => {
    const sports = new Set(
      Object.values(library.picks)
        .filter(({ game }) => marketsOpen(game) && !upcoming(game, now))
        .map(({ game }) => game.sport),
    );
    if (!sports.size) return;
    const ctrl = new AbortController();
    const today = dateKey(new Date(now));
    Promise.all(
      [...sports].map((sport) => schedule(sport, today, ctrl.signal)),
    ).then((boards) => {
      if (ctrl.signal.aborted) return;
      const next = reconcileGames(
        library,
        boards.flatMap((b) => b.games),
      );
      if (next !== library) save(next);
    });
    return () => ctrl.abort();
  }, [library, minute]);
}
