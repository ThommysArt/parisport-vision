import { describe, it } from "node:test";
import assert from "node:assert";
import {
  logit,
  expit,
  combineLogit,
  combineThreeWay,
  combineTwoWay,
  oddsToProbabilities,
  learnOptimalWeight,
  adaptiveWeight,
} from "./marketEnsemble.ts";

describe("marketEnsemble", () => {
  it("should convert between logit and expit correctly", () => {
    assert.ok(Math.abs(logit(0.5) - 0) < 1e-10);
    assert.ok(Math.abs(expit(0) - 0.5) < 1e-10);
    assert.ok(Math.abs(expit(logit(0.7)) - 0.7) < 1e-10);
    assert.ok(Math.abs(logit(expit(2.3)) - 2.3) < 1e-10);
  });

  it("should combine probabilities using logit", () => {
    // Model: 60% home, Market: 40% home, weight 0.5
    const combined = combineLogit(0.6, 0.4, 0.5);
    // logit(0.6) = 0.405, logit(0.4) = -0.405
    // combined = 0.5 * 0.405 + 0.5 * (-0.405) = 0
    // expit(0) = 0.5
    assert.ok(Math.abs(combined - 0.5) < 1e-10);
  });

  it("should combine three-way forecasts", () => {
    const model = [0.5, 0.3, 0.2];
    const market = [0.4, 0.25, 0.35];
    const combined = combineThreeWay(model, market, 0.5);

    // Should sum to 1
    const sum = combined.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - 1) < 1e-10);

    // All probabilities should be positive
    assert.ok(combined.every((p) => p > 0 && p < 1));
  });

  it("should combine two-way forecasts", () => {
    const model = [0.6, 0.4];
    const market = [0.55, 0.45];
    const combined = combineTwoWay(model, market, 0.3);

    const sum = combined.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - 1) < 1e-10);

    // With weight 0.3, result should be closer to model
    assert.ok(combined[0] > 0.55 && combined[0] < 0.6);
  });

  it("should convert odds to probabilities", () => {
    const odds = [2.0, 3.5, 4.0];
    const probs = oddsToProbabilities(odds);

    // Should sum to 1 (after removing overround)
    const sum = probs.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - 1) < 1e-10);

    // Home should have highest probability (lowest odds)
    assert.ok(probs[0] > probs[1] && probs[0] > probs[2]);
  });

  it("should learn optimal weight", () => {
    // Create samples where market is better
    const samples = [];
    for (let i = 0; i < 100; i++) {
      samples.push({
        modelP: 0.55, // Model is slightly wrong
        marketP: 0.9, // Market is right
        actual: 1,
      });
    }
    // Add some where model is right
    for (let i = 0; i < 20; i++) {
      samples.push({
        modelP: 0.9,
        marketP: 0.55,
        actual: 1,
      });
    }

    const weight = learnOptimalWeight(samples);
    // Should favor the market since it's more often correct
    assert.ok(weight > 0.5);
  });

  it("should compute adaptive weight", () => {
    // High model confidence, low market liquidity → trust model
    const w1 = adaptiveWeight(0.95, 0.3, 0.5);
    assert.ok(w1 < 0.5);

    // Low model confidence, high market liquidity → trust market
    const w2 = adaptiveWeight(0.55, 0.95, 0.8);
    assert.ok(w2 > 0.5);
  });
});
