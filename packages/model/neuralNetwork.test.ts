import { describe, it } from "node:test";
import assert from "node:assert";
import {
  createNetwork,
  forward,
  predict,
  train,
  featuresToVector,
  type NeuralFeatures,
} from "./neuralNetwork.ts";

describe("neuralNetwork", () => {
  it("should create a network with correct dimensions", () => {
    const network = createNetwork(15, [32, 16], 3);
    assert.strictEqual(network.inputSize, 15);
    assert.strictEqual(network.outputSize, 3);
    assert.deepStrictEqual(network.hiddenSizes, [32, 16]);
    assert.strictEqual(network.weights.length, 3); // input->hidden1, hidden1->hidden2, hidden2->output
    assert.strictEqual(network.weights[0].length, 15); // 15 inputs
    assert.strictEqual(network.weights[0][0].length, 32); // 32 hidden units
  });

  it("should produce valid probabilities", () => {
    const network = createNetwork(15, [32, 16], 3);
    const features: NeuralFeatures = {
      homeAttack: 1.5,
      homeDefence: 1.2,
      awayAttack: 1.3,
      awayDefence: 1.4,
      homeForm: 0.6,
      awayForm: 0.5,
      homePressure: 12,
      awayPressure: 10,
      headToHead: 0,
      isNeutral: 0,
    };

    const probs = predict(network, features);
    assert.strictEqual(probs.length, 3);

    // Should sum to 1
    const sum = probs.reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(sum - 1) < 1e-10);

    // All should be positive
    assert.ok(probs.every((p) => p > 0 && p < 1));
  });

  it("should train and improve predictions", () => {
    const network = createNetwork(15, [32, 16], 3, 42);

    // Create synthetic training data where home team always wins
    const samples = [];
    for (let i = 0; i < 100; i++) {
      samples.push({
        features: {
          homeAttack: 2.0 + Math.random() * 0.5,
          homeDefence: 1.0 + Math.random() * 0.3,
          awayAttack: 1.0 + Math.random() * 0.3,
          awayDefence: 1.5 + Math.random() * 0.5,
          homeForm: 0.8,
          awayForm: 0.4,
          homePressure: 15,
          awayPressure: 8,
          headToHead: 1,
          isNeutral: 0,
        },
        label: 0, // home win
      });
    }

    const history = train(network, samples, 50, 0.01);

    // Loss should decrease
    assert.ok(history[history.length - 1] < history[0]);

    // Test prediction
    const testFeatures: NeuralFeatures = {
      homeAttack: 2.2,
      homeDefence: 1.1,
      awayAttack: 1.1,
      awayDefence: 1.6,
      homeForm: 0.8,
      awayForm: 0.4,
      homePressure: 15,
      awayPressure: 8,
      headToHead: 1,
      isNeutral: 0,
    };

    const probs = predict(network, testFeatures);
    // Home win should have highest probability after training
    assert.ok(probs[0] > probs[1] && probs[0] > probs[2]);
  });

  it("should handle optional features", () => {
    const network = createNetwork(15, [32, 16], 3);
    const features: NeuralFeatures = {
      homeAttack: 1.5,
      homeDefence: 1.2,
      awayAttack: 1.3,
      awayDefence: 1.4,
      homeForm: 0.6,
      awayForm: 0.5,
      homePressure: 12,
      awayPressure: 10,
      headToHead: 0,
      isNeutral: 0,
      // Optional features not provided
    };

    const vec = featuresToVector(features);
    assert.strictEqual(vec.length, 15);
    // Optional features should be 0
    assert.strictEqual(vec[10], 0); // homeXg
    assert.strictEqual(vec[11], 0); // awayXg
    assert.strictEqual(vec[12], 0); // marketHome
  });

  it("should handle features with market odds", () => {
    const network = createNetwork(15, [32, 16], 3);
    const features: NeuralFeatures = {
      homeAttack: 1.5,
      homeDefence: 1.2,
      awayAttack: 1.3,
      awayDefence: 1.4,
      homeForm: 0.6,
      awayForm: 0.5,
      homePressure: 12,
      awayPressure: 10,
      headToHead: 0,
      isNeutral: 0,
      homeXg: 1.8,
      awayXg: 1.2,
      marketHome: 0.5,
      marketDraw: 0.25,
      marketAway: 0.25,
    };

    const vec = featuresToVector(features);
    assert.strictEqual(vec[10], 1.8); // homeXg
    assert.strictEqual(vec[12], 0.5); // marketHome

    const probs = predict(network, features);
    assert.strictEqual(probs.length, 3);
  });
});
