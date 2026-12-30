import { report, track, type RecordEntry } from "@vision/model/audit";
import type { ModelData } from "./model";

// Keep demo fixtures and real forecasts separate, even on a reused origin.
export const journalKey =
  import.meta.env.MODE === "demo" ? "pv-demo-journal" : "pv-journal";
let entries: RecordEntry[] = [];
let loaded = false;
let temporary = false;

function readJournal() {
  try {
    const rows = JSON.parse(
      localStorage.getItem(journalKey) ?? "[]",
    ) as RecordEntry[];
    if (!Array.isArray(rows)) return [];
    return rows.filter(
      (r) =>
        r?.id &&
        typeof r.recorded === "number" &&
        r.recorded < Date.parse(r.kickoff) &&
        [
          r.base,
          r.context,
          r.headline ?? r.context,
          r.price ?? r.context,
        ].every(
          (p) =>
            Array.isArray(p) &&
            p.length === 3 &&
            p.every((x) => Number.isFinite(x) && x >= 0 && x <= 1) &&
            Math.abs(p.reduce((a, b) => a + b, 0) - 1) < 1e-6,
        ) &&
        (r.outcome === undefined || [0, 1, 2].includes(r.outcome)) &&
        (r.updates === undefined ||
          (Array.isArray(r.updates) &&
            r.updates.every((u) => typeof u?.stage === "string"))),
    );
  } catch {
    return [];
  }
}

export function recordForecasts(data: ModelData, now: number) {
  if (!loaded) {
    entries = readJournal();
    loaded = true;
  }
  const next = track(
    entries,
    data.context,
    data.leagues,
    data.players,
    now,
    data.checked,
  );
  if (next === entries) return;
  entries = next;
  try {
    localStorage.setItem(journalKey, JSON.stringify(entries));
    temporary = false;
  } catch {
    temporary = true;
  }
}

export function journalSummary() {
  return { ...report(entries), temporary };
}
