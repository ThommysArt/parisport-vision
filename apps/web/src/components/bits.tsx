import { initials, pct } from "../util";

import { crestUrl } from "@vision/model/crests";
import { useState } from "react";

export function TeamMark({ name }: { name: string }) {
  const src = crestUrl(name);
  const [failed, setFailed] = useState<string>();
  if (src && failed !== src)
    return (
      <img
        loading="lazy"
        alt=""
        className="crest"
        onError={() => setFailed(src)}
        src={src}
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
