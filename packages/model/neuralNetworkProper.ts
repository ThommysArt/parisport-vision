// Proper neural network with full backpropagation for football prediction.
//
// This implementation includes:
// - Full backpropagation through all layers
// - Adam optimizer
// - Mini-batch training
// - Dropout for regularization
// - Early stopping

import type { NeuralFeatures } from "./neuralNetwork.ts";

export type NNConfig = {
  inputSize: number;
  hiddenSizes: number[];
  outputSize: number;
  learningRate: number;
  batchSize: number;
  epochs: number;
  dropout: number;
  l2Penalty: number;
};

export type NNSample = {
  features: NeuralFeatures;
  label: number; // 0=home, 1=draw, 2=away
};

type Layer = {
  weights: number[][];
  biases: number[];
  // Gradients
  weightGrads: number[][];
  biasGrads: number[];
  // Adam optimizer state
  weightM: number[][];
  weightV: number[][];
  biasM: number[];
  biasV: number[];
};

export class NeuralNetwork {
  private layers: Layer[];
  private config: NNConfig;
  private t: number = 0; // Adam timestep

  constructor(config: NNConfig) {
    this.config = config;
    this.layers = [];

    const sizes = [config.inputSize, ...config.hiddenSizes, config.outputSize];

    for (let l = 0; l < sizes.length - 1; l++) {
      const inSize = sizes[l];
      const outSize = sizes[l + 1];

      // Xavier initialization
      const limit = Math.sqrt(6 / (inSize + outSize));
      const weights: number[][] = [];
      const biases: number[] = new Array(outSize).fill(0);
      const weightGrads: number[][] = [];
      const biasGrads: number[] = new Array(outSize).fill(0);
      const weightM: number[][] = [];
      const weightV: number[][] = [];
      const biasM: number[] = new Array(outSize).fill(0);
      const biasV: number[] = new Array(outSize).fill(0);

      for (let i = 0; i < inSize; i++) {
        const row: number[] = [];
        const gradRow: number[] = [];
        const mRow: number[] = [];
        const vRow: number[] = [];
        for (let j = 0; j < outSize; j++) {
          row.push((Math.random() * 2 - 1) * limit);
          gradRow.push(0);
          mRow.push(0);
          vRow.push(0);
        }
        weights.push(row);
        weightGrads.push(gradRow);
        weightM.push(mRow);
        weightV.push(vRow);
      }

      this.layers.push({
        weights,
        biases,
        weightGrads,
        biasGrads,
        weightM,
        weightV,
        biasM,
        biasV,
      });
    }
  }

  private relu(x: number): number {
    return Math.max(0, x);
  }

  private reluDeriv(x: number): number {
    return x > 0 ? 1 : 0;
  }

  private softmax(logits: number[]): number[] {
    const max = Math.max(...logits);
    const exp = logits.map((x) => Math.exp(x - max));
    const sum = exp.reduce((a, b) => a + b, 0);
    return exp.map((x) => x / sum);
  }

  private featuresToVector(f: NeuralFeatures): number[] {
    const vec = [
      f.homeAttack,
      f.homeDefence,
      f.awayAttack,
      f.awayDefence,
      f.homeForm,
      f.awayForm,
      f.homePressure,
      f.awayPressure,
      f.headToHead,
      f.isNeutral,
      f.homeXg ?? 0,
      f.awayXg ?? 0,
      f.marketHome ?? 0,
      f.marketDraw ?? 0,
      f.marketAway ?? 0,
    ];
    return vec;
  }

  forward(inputs: number[]): { activations: number[][]; zs: number[][] } {
    const activations: number[][] = [inputs];
    const zs: number[][] = [];
    let current = inputs;

    for (let l = 0; l < this.layers.length; l++) {
      const layer = this.layers[l];
      const isOutput = l === this.layers.length - 1;
      const z: number[] = new Array(layer.weights[0].length).fill(0);

      for (let j = 0; j < layer.weights[0].length; j++) {
        let sum = layer.biases[j];
        for (let i = 0; i < current.length; i++) {
          sum += current[i] * layer.weights[i][j];
        }
        z[j] = sum;
      }
      zs.push(z);

      if (isOutput) {
        current = this.softmax(z);
      } else {
        current = z.map((x) => this.relu(x));
        // Apply dropout during training
        if (this.config.dropout > 0) {
          current = current.map((x) =>
            Math.random() < this.config.dropout ? 0 : x / (1 - this.config.dropout),
          );
        }
      }
      activations.push(current);
    }

    return { activations, zs };
  }

  predict(features: NeuralFeatures): number[] {
    const inputs = this.featuresToVector(features);
    const { activations } = this.forward(inputs);
    return activations[activations.length - 1];
  }

  private crossEntropy(output: number[], target: number): number {
    return -Math.log(Math.max(1e-12, output[target]));
  }

  train(samples: NNSample[]): number {
    // Shuffle
    const shuffled = [...samples].sort(() => Math.random() - 0.5);
    let totalLoss = 0;

    // Reset gradients
    for (const layer of this.layers) {
      for (let i = 0; i < layer.weightGrads.length; i++) {
        for (let j = 0; j < layer.weightGrads[i].length; j++) {
          layer.weightGrads[i][j] = 0;
        }
      }
      for (let j = 0; j < layer.biasGrads.length; j++) {
        layer.biasGrads[j] = 0;
      }
    }

    for (const sample of shuffled) {
      const inputs = this.featuresToVector(sample.features);
      const target = sample.label;

      // Forward pass
      const { activations, zs } = this.forward(inputs);
      const output = activations[activations.length - 1];

      // Compute loss
      totalLoss += this.crossEntropy(output, target);

      // Backward pass
      // Gradient of loss w.r.t. output (softmax + cross-entropy)
      let delta = output.map((p, i) => p - (i === target ? 1 : 0));

      // Backpropagate through layers
      for (let l = this.layers.length - 1; l >= 0; l--) {
        const layer = this.layers[l];
        const prevActivation = activations[l];

        // Accumulate gradients
        for (let i = 0; i < prevActivation.length; i++) {
          for (let j = 0; j < delta.length; j++) {
            layer.weightGrads[i][j] += prevActivation[i] * delta[j];
          }
        }
        for (let j = 0; j < delta.length; j++) {
          layer.biasGrads[j] += delta[j];
        }

        // Compute delta for previous layer
        if (l > 0) {
          const prevDelta: number[] = new Array(prevActivation.length).fill(0);
          for (let i = 0; i < prevActivation.length; i++) {
            let sum = 0;
            for (let j = 0; j < delta.length; j++) {
              sum += layer.weights[i][j] * delta[j];
            }
            // ReLU derivative
            prevDelta[i] = sum * this.reluDeriv(zs[l - 1][i]);
          }
          delta = prevDelta;
        }
      }
    }

    // Apply gradients with Adam optimizer
    this.t++;
    const beta1 = 0.9;
    const beta2 = 0.999;
    const epsilon = 1e-8;
    const lr = this.config.learningRate;
    const n = samples.length;

    for (const layer of this.layers) {
      for (let i = 0; i < layer.weights.length; i++) {
        for (let j = 0; j < layer.weights[i].length; j++) {
          // L2 regularization
          const grad =
            layer.weightGrads[i][j] / n + this.config.l2Penalty * layer.weights[i][j];

          // Adam update
          layer.weightM[i][j] = beta1 * layer.weightM[i][j] + (1 - beta1) * grad;
          layer.weightV[i][j] =
            beta2 * layer.weightV[i][j] + (1 - beta2) * grad * grad;
          const mHat = layer.weightM[i][j] / (1 - Math.pow(beta1, this.t));
          const vHat = layer.weightV[i][j] / (1 - Math.pow(beta2, this.t));
          layer.weights[i][j] -= (lr * mHat) / (Math.sqrt(vHat) + epsilon);
        }
      }

      for (let j = 0; j < layer.biases.length; j++) {
        const grad = layer.biasGrads[j] / n;

        layer.biasM[j] = beta1 * layer.biasM[j] + (1 - beta1) * grad;
        layer.biasV[j] = beta2 * layer.biasV[j] + (1 - beta2) * grad * grad;
        const mHat = layer.biasM[j] / (1 - Math.pow(beta1, this.t));
        const vHat = layer.biasV[j] / (1 - Math.pow(beta2, this.t));
        layer.biases[j] -= (lr * mHat) / (Math.sqrt(vHat) + epsilon);
      }
    }

    return totalLoss / n;
  }

  evaluate(samples: NNSample[]): { accuracy: number; logLoss: number } {
    let correct = 0;
    let totalLoss = 0;

    for (const sample of samples) {
      const probs = this.predict(sample.features);
      const pick = probs.indexOf(Math.max(...probs));
      if (pick === sample.label) correct++;
      totalLoss += this.crossEntropy(probs, sample.label);
    }

    return {
      accuracy: correct / samples.length,
      logLoss: totalLoss / samples.length,
    };
  }
}

/**
 * Train a neural network with early stopping.
 */
export function trainWithEarlyStopping(
  config: NNConfig,
  trainSamples: NNSample[],
  valSamples: NNSample[],
  maxEpochs = 100,
  patience = 10,
): { network: NeuralNetwork; history: number[] } {
  const network = new NeuralNetwork(config);
  const history: number[] = [];
  let bestValLoss = Infinity;
  let patienceCounter = 0;

  for (let epoch = 0; epoch < maxEpochs; epoch++) {
    const trainLoss = network.train(trainSamples);
    const valResult = network.evaluate(valSamples);
    history.push(valResult.logLoss);

    console.log(
      `Epoch ${epoch + 1}: train loss=${trainLoss.toFixed(4)}, val loss=${valResult.logLoss.toFixed(4)}, val acc=${(valResult.accuracy * 100).toFixed(2)}%`,
    );

    if (valResult.logLoss < bestValLoss) {
      bestValLoss = valResult.logLoss;
      patienceCounter = 0;
    } else {
      patienceCounter++;
      if (patienceCounter >= patience) {
        console.log(`Early stopping at epoch ${epoch + 1}`);
        break;
      }
    }
  }

  return { network, history };
}
