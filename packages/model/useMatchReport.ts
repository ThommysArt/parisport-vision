import { useEffect, useMemo, useState } from "react";
import type { Game } from "./courts.ts";
import type { EventGame } from "./feeds.ts";
import {
  courtReport,
  footballReport,
  fetchReport,
  type MatchReport,
} from "./matchReport.ts";

export function useMatchReport(game: Game | EventGame) {
  const [result, set] = useState<{ data?: MatchReport; failed?: boolean }>({});
  const [attempt, retry] = useState(0);
  const [section, change] = useState(0);
  const [expanded, toggle] = useState("");
  const tennis = "tour" in game && game.tour !== "NBA";
  const fallback = useMemo(
    () => ("tour" in game ? courtReport(game) : footballReport(game)),
    [game],
  );
  const id = game.id;
  useEffect(() => {
    if (tennis) return;
    const ctrl = new AbortController();
    set({});
    fetchReport(game, ctrl.signal)
      .then((data) => {
        if (!ctrl.signal.aborted) set({ data });
      })
      .catch(() => {
        if (!ctrl.signal.aborted) set({ failed: true });
      });
    return () => ctrl.abort();
  }, [id, attempt, tennis]);
  const r = result.data ?? fallback;
  const sections = [
    "Stats",
    ...(r.players.some((team) => team.length) ? ["Players"] : []),
    ...(r.events.length ? ["Timeline"] : []),
  ];
  const maximum = Math.max(1, ...r.flow.flatMap((x) => x.values));
  return {
    r,
    sections,
    section,
    change,
    maximum,
    expanded,
    expand: (id: string) => toggle((old) => (old === id ? "" : id)),
    retry: () => retry((n) => n + 1),
    failed: result.failed,
    loading: !tennis && !result.data && !result.failed,
  };
}
