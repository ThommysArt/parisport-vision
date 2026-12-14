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
  const [selected, select] = useState("Stats");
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
    ...(r.boards.length ? ["Tactics"] : []),
    ...(r.rallies.length ? ["Points"] : []),
    ...(r.players.some((team) => team.length) ? ["Players"] : []),
    ...(r.events.length ? ["Timeline"] : []),
  ];
  const section = Math.max(0, sections.indexOf(selected));
  const notes =
    tennis && section > 0
      ? r.notes.filter(
          (n) => n.includes("totals differ") || n.includes("reconstructed"),
        )
      : r.notes;
  const maximum = Math.max(1, ...r.flow.flatMap((x) => x.values));
  return {
    r,
    sections,
    section,
    notes,
    change: (i: number) => select(sections[i]),
    maximum,
    retry: () => retry((n) => n + 1),
    failed: result.failed,
    loading: !tennis && !result.data && !result.failed,
  };
}
