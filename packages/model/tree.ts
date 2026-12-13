import { markets } from "./index.ts";
import { DAY } from "./fit.ts";

type Branch =
  number | { feature: number; threshold: number; low: Branch; high: Branch };
export type Forest = {
  cutoff: number;
  count: number;
  bias: number;
  trees: Branch[];
};

// Both perspectives share the same model. An away side has the opposite venue,
// rating gap, form and rest differential, with attack and defence roles swapped.
export function perspectives(x: number[], code: string) {
  const pool = [Number(code === "INT"), Number(code === "CLUB")];
  return [
    [...x, ...pool],
    [1, -x[1], -x[2], x[8], x[7], -x[5], -x[6], x[4], x[3], ...pool],
  ];
}
export function treeRates(model: Forest, vector: number[], code: string) {
  return perspectives(vector, code).map((x) => {
    let score = model.bias;
    for (let node of model.trees) {
      while (typeof node !== "number")
        node = x[node.feature] <= node.threshold ? node.low : node.high;
      score += node;
    }
    return Math.exp(Math.min(2, Math.max(-2.5, score)));
  });
}
export function treeForecast(
  model: Forest,
  vector: number[],
  code: string,
  asOf: number,
) {
  if (model.cutoff * DAY > asOf) return;
  const [a, b] = treeRates(model, vector, code);
  return markets(a, b);
}
