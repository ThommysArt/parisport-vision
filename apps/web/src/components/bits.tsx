import { initials, pct } from "../util";

export function TeamMark({ name }: { name: string }) {
  return (
    <span className="team-mark" aria-hidden="true">
      {initials(name)}
    </span>
  );
}

export function DecisionBadge({
  decision,
  warnings,
}: {
  decision: string;
  warnings: { level: string }[];
}) {
  const level = warnings.some((w) => w.level === "High")
    ? "high"
    : warnings.some((w) => w.level === "Watch")
      ? "watch"
      : "publish";
  return (
    <span className={`badge ${decision.toLowerCase()} ${level}`}>
      {decision}
    </span>
  );
}

export function ProbabilityStack({ result }: { result: number[] }) {
  return (
    <div
      className="probability-stack"
      aria-label="Result probabilities"
    >
      {result.map((p, i) => (
        <span
          key={i}
          className={`prob-${["home", "draw", "away"][i]}`}
          style={{ width: (p * 100).toFixed(2) + "%" }}
        />
      ))}
    </div>
  );
}

export function ScorelineBar({
  label,
  value,
  cls,
}: {
  label: string;
  value: number;
  cls: string;
}) {
  return (
    <div className="scoreline-row">
      <span className="label">{label}</span>
      <span className="bar">
        <i
          className={cls}
          style={{ width: Math.max(1.5, value * 100).toFixed(2) + "%" }}
        />
      </span>
      <strong className="mono">{pct(value)}</strong>
    </div>
  );
}

export function ResultRow({ label, p }: { label: string; p: number[] }) {
  const top = Math.max(...p);
  return (
    <div className="result-row">
      <span>{label}</span>
      {p.map((n, i) => (
        <strong key={i} className={n === top ? "mint" : ""}>
          {pct(n)}
        </strong>
      ))}
    </div>
  );
}

export function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="stat">
      <span>{label}</span>
      <strong>{value}</strong>
    </div>
  );
}
