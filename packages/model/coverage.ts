export type Settled = {
  probabilities?: number[];
  outcome: number;
};

// Retrospective ranking of frozen forecasts. The original fixture order
// breaks ties. Missing forecasts still count towards the coverage target.
export function coverageReport(rows: Settled[], percent = 80) {
  if (!Number.isInteger(percent) || percent < 1 || percent > 100)
    throw Error("Expected an integer coverage percentage from 1 to 100");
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
        draw: p.length === 3 ? p[1] : 0,
      },
    ];
  });
  const required = Math.ceil((percent * rows.length) / 100);
  ranked.sort((a, b) => b.confidence - a.confidence);
  function score(sample: typeof ranked) {
    const hits = sample.filter((x) => x.pick === x.outcome).length;
    const misses = { unexpectedDraw: 0, drawPick: 0, reversedWinner: 0 };
    let expectedHits = 0,
      expectedDraws = 0,
      draws = 0,
      brier = 0;
    for (const x of sample) {
      expectedHits += x.confidence;
      expectedDraws += x.draw;
      draws += Number(x.football && x.outcome === 1);
      brier += (x.confidence - Number(x.outcome === x.pick)) ** 2;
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
      meanConfidence: n ? expectedHits / n : null,
      // Binary scoring rule for the top pick being correct across sports.
      pickBrier: n ? brier / n : null,
      draws,
      expectedDraws,
      coverage: rows.length ? n / rows.length : 0,
      misses,
    };
  }
  // Check every longer prefix too. A single miss at the rounded boundary
  // can be offset by further correct picks. Never reorder tied forecasts.
  let hits = 0,
    longestAt95 = 0;
  for (const [i, row] of ranked.entries()) {
    if (row.pick === row.outcome) hits++;
    if (20 * hits >= 19 * (i + 1)) longestAt95 = i + 1;
  }
  const selected = score(ranked.slice(0, required));
  const all = score(ranked);
  const target = Math.ceil((19 * required) / 20);
  return {
    total: rows.length,
    required,
    longestAt95,
    target,
    all,
    selected,
    unavailable: rows.length - ranked.length,
    shortfall:
      longestAt95 >= required ? 0 : Math.max(0, target - selected.hits),
    // Even an oracle allowed to discard every wrong pick first cannot
    // manufacture more correct answers than the model gave in total.
    bestPossibleHits: Math.min(required, all.hits),
    reached: required > 0 && longestAt95 >= required,
  };
}
