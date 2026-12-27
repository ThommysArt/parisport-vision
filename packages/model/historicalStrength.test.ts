import { test } from "node:test";
import assert from "node:assert/strict";
import { csvRows, epoch, type Row } from "./fit.ts";
import { domesticRates, trainDomestic } from "./domestic.ts";
import {
  historyInputs,
  historyRates,
  trainHistory,
} from "./historicalStrength.ts";
import { mergeRows } from "./retrain.ts";

const cut = epoch("2024-01-01");
const parse = (prices: string) =>
  csvRows(
    "Div,Date,HomeTeam,AwayTeam,FTHG,FTAG,FTR,AvgH,AvgD,AvgA,Avg>2.5,Avg<2.5,AvgCH,AvgCD,AvgCA\n" +
      "E0,31/12/23,A,B,1,1,D," +
      prices +
      ",3.8,3.8,2",
    "E0",
  )[0];
const priced: Row[] = Array.from({ length: 400 }, (_, i) => [
  cut - 400 + i,
  "A",
  "B",
  1,
  1,
  1,
  1,
  1,
  1,
  0,
  null,
  null,
  [1.5, 0.2],
]);
const near = (x: number, y: number) => assert.ok(Math.abs(x - y) < 1e-10);

test("Historical signals use complete coherent source markets and ignore closing quotes", () => {
  const row = parse("2,3.8,3.8,1.8,2.1");
  assert.deepEqual(row.slice(9, 12), [0, null, null]);
  assert.deepEqual(row[12], [Math.log(3.8 / 2), Math.log(2.1 / 1.8)]);
  assert.deepEqual(parse("2,3.8,3.8,,2.1")[12], [Math.log(3.8 / 2)]);
  for (const invalid of ["2,,3.8,1.8,2.1", "2,2,2,,", "0,2,2,,", ",,,,"])
    assert.equal(parse(invalid)[12], undefined);
});

test("Historical signals survive sparse refreshes on matching scores and preserve xG zeros", () => {
  const quoted = parse("2,3.8,3.8,1.8,2.1");
  const measured: Row = [cut - 1, "A", "B", 1, 1, 1, 1, 0, 1, 0, 0, 1.2];
  const combined: Row = [...measured];
  combined[12] = quoted[12];
  const merged = mergeRows([measured], [quoted], cut);
  assert.deepEqual(merged, [combined]);
  assert.deepEqual(mergeRows([quoted], [measured], cut), merged);
  const sparse: Row = [cut - 1, "A", "B", 1, 1, -1, -1, -1, -1];
  assert.deepEqual(mergeRows([quoted], [sparse], cut), [quoted]);
  sparse[3] = 2;
  assert.deepEqual(mergeRows([quoted], [sparse], cut), [sparse]);
});

test("Sparse, dated and missing signals taper independently for pace and strength", () => {
  const inputs = (n: number, day = cut) =>
    historyInputs(trainHistory(priced.slice(-n)), ["A", "B"], day, false);
  assert.equal(inputs(2), undefined);
  near(inputs(3)!.weight, 1 / 6);
  assert.equal(inputs(8)!.weight, 1);
  near(inputs(8, cut + 149)!.weight, 0.5);
  assert.equal(inputs(8, cut + 179), undefined);
  assert.equal(inputs(8, cut - 1), undefined);
  const partial = priced.slice(-8).map((r): Row => {
    const next: Row = [...r];
    next[12] = [1.5];
    return next;
  });
  const result = historyRates(
    trainHistory(partial),
    ["A", "B"],
    cut,
    false,
    0,
    0.3,
  )!;
  assert.equal(result.mean, 0.3);
  assert.ok(result.gap > 0);
});

test("Only earlier completed prices affect the forecast, with symmetric neutral rates", () => {
  const future: Row = [
    cut,
    "A",
    "B",
    9,
    0,
    0,
    0,
    0,
    0,
    0,
    null,
    null,
    [-2, -1],
  ];
  const model = trainDomestic(priced, cut)!;
  assert.deepEqual(trainDomestic([future, ...priced].reverse(), cut), model);
  const legacy = trainDomestic(
    priced.map((r) => r.slice(0, 9) as Row),
    cut,
  )!;
  assert.deepEqual(model.teams, legacy.teams);
  const forecast = (m: typeof model, day: number, names = ["A", "B"]) =>
    domesticRates(m, names, true, [1, 1], day)!.rates;
  assert.notDeepEqual(forecast(model, cut), forecast(legacy, cut));
  assert.deepEqual(forecast(model, cut - 1), forecast(legacy, cut - 1));
  assert.deepEqual(forecast(model, cut + 180), forecast(legacy, cut + 180));
  const [a, b] = forecast(model, cut);
  const [c, d] = forecast(model, cut, ["B", "A"]);
  near(a, d);
  near(b, c);
});
