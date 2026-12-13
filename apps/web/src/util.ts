export const esc = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[c]!,
  );

export const pct = (n: number) =>
  n < 0.005 ? "<1%" : n > 0.995 ? ">99%" : Math.round(n * 100) + "%";

export const number = (n: number, digits = 2) => n.toFixed(digits);
export const signed = (n: number) => (n > 0 ? "+" : "") + number(n, 1);

export const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);
export const localDay = (date: Date) => {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
  return local.toISOString().slice(0, 10);
};
export const dayLabel = (at: string) =>
  new Date(at).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
export const shortDay = (day: string) =>
  new Date(day + "T12:00:00").toLocaleDateString("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
export const timeLabel = (at: string) =>
  new Date(at).toLocaleTimeString("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
  });

export function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
}

export function teamMark(name: string) {
  return `<span class="team-mark" aria-hidden="true">${esc(initials(name))}</span>`;
}

export function badge(decision: string, warnings: { level: string }[]) {
  const level = warnings.some((w) => w.level === "High")
    ? "high"
    : warnings.some((w) => w.level === "Watch")
      ? "watch"
      : "publish";
  return `<span class="badge ${esc(decision.toLowerCase())} ${level}">${esc(decision)}</span>`;
}

export function bar(label: string, value: number, cls: string) {
  return `<div class="scoreline-row">
    <span class="label">${esc(label)}</span>
    <span class="bar"><i class="${cls}" style="width:${Math.max(1.5, value * 100).toFixed(2)}%"></i></span>
    <strong class="mono">${pct(value)}</strong>
  </div>`;
}

export function probabilityStack(result: number[]) {
  return `<div class="probability-stack" aria-label="Result probabilities">
    ${result
      .map(
        (p, i) =>
          `<span class="prob-${["home", "draw", "away"][i]}" style="width:${(p * 100).toFixed(2)}%"></span>`,
      )
      .join("")}
  </div>`;
}

export const flags: Record<string, string[]> = {
  CLUB: ["🌍", "Club tournaments"],
  INT: ["🌐", "National sides"],
  E0: ["🏴󠁧󠁢󠁥󠁮󠁧󠁿", "England"],
  SP1: ["🇪🇸", "Spain"],
  D1: ["🇩🇪", "Germany"],
  F1: ["🇫🇷", "France"],
  I1: ["🇮🇹", "Italy"],
  P1: ["🇵🇹", "Portugal"],
  N1: ["🇳🇱", "Netherlands"],
  B1: ["🇧🇪", "Belgium"],
  T1: ["🇹🇷", "Türkiye"],
  SC0: ["🏴󠁧󠁢󠁳󠁣󠁴󠁿", "Scotland"],
  E1: ["🏴󠁧󠁢󠁥󠁮󠁧󠁿", "England"],
};
