import { initials, pct } from "../util";

import ids from "@vision/model/team-ids.json";
import { useState } from "react";
const logos = new Map(Object.entries(ids).map(([id, name]) => [name, id]));
export function TeamMark({ name }: { name: string }) {
  const id = logos.get(name);
  const [failed, setFailed] = useState<string>();
  if (id && failed !== id)
    return (
      <img
        loading="lazy"
        alt=""
        className="crest"
        onError={() => setFailed(id)}
        src={`https://a.espncdn.com/i/teamlogos/soccer/500/${id}.png`}
      />
    );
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
