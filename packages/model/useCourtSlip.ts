import { useEffect, useState } from "react";
import {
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
    (p) => !library.picks[p.game.id] && upcoming(p.game, Date.now()),
  );
  const add = (rows: typeof available) => {
    const picks = { ...library.picks };
    for (const p of rows)
      if (!picks[p.game.id] && upcoming(p.game, Date.now()))
        picks[p.game.id] = p;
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
