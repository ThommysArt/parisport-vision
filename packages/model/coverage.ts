export type Settled = {
  probabilities?: number[];
  outcome: number;
};

// Retrospective ranking of frozen forecasts. The original fixture order
// breaks ties. Missing forecasts still count towards the coverage target.
export function coverageReport(rows: Settled[]) {
  const ranked = rows.flatMap(({ probabilities: p, outcome }) => {
    if (!p) return [];
    if (
      ![2, 3].includes(p.length) ||
      !Number.isInteger(outcome) ||
      outcome < 0 ||
      outcome >= p.length ||
      p.some((v) => !Number.isFinite(v) || v < 0 || v > 1) ||
      Math.abs(p.reduce((a, b) => a + b, 0) - 1) > 1e-6
    )
      throw Error("Invalid settled forecast");
    const confidence = Math.max(...p);
    return [
      {
        confidence,
        pick: p.indexOf(confidence),
        outcome,
        football: p.length === 3,
      },
    ];
  });
  const required = Math.ceil((4 * rows.length) / 5);
  ranked.sort((a, b) => b.confidence - a.confidence);
  function score(sample: typeof ranked) {
    const hits = sample.filter((x) => x.pick === x.outcome).length;
    const misses = { unexpectedDraw: 0, drawPick: 0, reversedWinner: 0 };
    for (const x of sample) {
      if (x.outcome === x.pick) continue;
      if (x.football && x.outcome === 1) misses.unexpectedDraw++;
      else if (x.football && x.pick === 1) misses.drawPick++;
      else misses.reversedWinner++;
    }
    const n = sample.length;
    return {
      n,
      hits,
      accuracy: n ? hits / n : null,
      coverage: rows.length ? n / rows.length : 0,
      misses,
    };
  }
  const selected = score(ranked.slice(0, required));
  const all = score(ranked);
  const target = Math.ceil((19 * required) / 20);
  return {
    total: rows.length,
    required,
    target,
    all,
    selected,
    unavailable: rows.length - ranked.length,
    shortfall: Math.max(0, target - selected.hits),
    // Even an oracle allowed to discard every wrong pick first cannot
    // manufacture more correct answers than the model gave in total.
    bestPossibleHits: Math.min(required, all.hits),
    reached: required > 0 && selected.n >= required && selected.hits >= target,
  };
}
