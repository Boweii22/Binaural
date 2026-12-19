import * as tf from '@tensorflow/tfjs';
import { prng } from '../audio/dsp';
import type { Head, Layer } from './bundle';
import { CLASSES } from './classes';
import { argmax, fitNormaliser, fitTemperature, normalise, type Normaliser } from './math';

/**
 * Forward pass in plain typed arrays. At 0.5 M multiply-adds it takes about a millisecond and
 * avoids a second GPU round trip. Input must already be normalised. Returns logits.
 */
export function forward(layers: readonly Layer[], input: Float32Array): Float32Array {
  let x = input;
  layers.forEach((l, n) => {
    const y = l.bias.slice();
    for (let i = 0; i < l.rows; i++) {
      const v = x[i]!;
      if (v === 0) continue;
      const o = i * l.cols;
      for (let j = 0; j < l.cols; j++) y[j] = y[j]! + v * l.kernel[o + j]!;
    }
    if (n < layers.length - 1) for (let j = 0; j < y.length; j++) y[j] = Math.max(0, y[j]!);
    x = y;
  });
  return x;
}

/** One training row. Augmented copies share `clipId` with their original. */
export interface Row {
  clipId: string;
  /** Source recording. Clips cut from one recording stay on the same side of a split. */
  group: string;
  session: string;
  label: number;
  features: Float32Array;
  augmented: boolean;
}

export interface EpochLog {
  epoch: number;
  loss: number;
  acc: number;
  valLoss: number;
  valAcc: number;
}

export interface TrainOptions {
  epochs?: number;
  patience?: number;
  seed?: number;
  onEpoch?: (log: EpochLog) => void;
}

export interface Trained {
  layers: Layer[];
  norm: Normaliser;
  temperature: number;
  logs: EpochLog[];
  valAccuracy: number;
  valLoss: number;
}

/** Stratified split by source recording, so neither copies nor sibling clips straddle it. */
export function splitByGroup(rows: readonly Row[], share: number, seed: number): { train: Row[]; val: Row[] } {
  const rand = prng(seed);
  const val = new Set<string>();
  CLASSES.forEach((_, c) => {
    const ids = [...new Set(rows.filter((r) => r.label === c).map((r) => r.group))];
    for (let i = ids.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [ids[i], ids[j]] = [ids[j]!, ids[i]!];
    }
    const n = ids.length < 3 ? 0 : Math.max(1, Math.round(ids.length * share));
    ids.slice(0, n).forEach((id) => val.add(id));
  });
  return {
    train: rows.filter((r) => !val.has(r.group)),
    val: rows.filter((r) => val.has(r.group) && !r.augmented),
  };
}

/**
 * Train the classifier head: Dense(256, relu) > Dropout(0.3) > Dense(64, relu) > Dense(5, softmax),
 * L2, Adam, class weights, early stopping on validation loss, then temperature scaling.
 */
export async function trainHead(rows: readonly Row[], options: TrainOptions = {}): Promise<Trained> {
  const { epochs = 60, patience = 8, seed = 7, onEpoch } = options;
  const { train, val } = splitByGroup(rows, 0.2, seed);
  if (train.length === 0 || val.length === 0) {
    throw new Error('Not enough clips to train: record at least 3 per class');
  }
  const norm = fitNormaliser(train.map((r) => r.features));
  const dim = norm.mean.length;

  const pack = (set: Row[]) => {
    const flat = new Float32Array(set.length * dim);
    set.forEach((r, i) => flat.set(normalise(r.features, norm), i * dim));
    const labels = set.map((r) => r.label);
    return {
      x: tf.tensor2d(flat, [set.length, dim]),
      y: tf.tidy(() => tf.oneHot(tf.tensor1d(labels, 'int32'), CLASSES.length).toFloat()),
    };
  };
  const counts = CLASSES.map((_, c) => train.filter((r) => r.label === c).length);
  const present = counts.filter(Boolean).length;
  const classWeight = Object.fromEntries(counts.map((n, c) => [c, n ? Math.min(4, train.length / (present * n)) : 0]));

  const l2 = () => tf.regularizers.l2({ l2: 1e-3 });
  const init = (s: number) => tf.initializers.glorotUniform({ seed: seed + s });
  const dense = (units: number, activation: 'relu' | 'softmax', s: number, inputShape?: number[]) =>
    tf.layers.dense({
      units,
      activation,
      kernelRegularizer: l2(),
      kernelInitializer: init(s),
      ...(inputShape && { inputShape }),
    });
  const model = tf.sequential({
    layers: [
      dense(256, 'relu', 1, [dim]),
      tf.layers.dropout({ rate: 0.3, seed }),
      dense(64, 'relu', 2),
      dense(CLASSES.length, 'softmax', 3),
    ],
  });
  const optimizer = tf.train.adam(5e-4);
  model.compile({ optimizer, loss: 'categoricalCrossentropy', metrics: ['accuracy'] });

  const tr = pack(train);
  const va = pack(val);
  const logs: EpochLog[] = [];
  let best = Infinity;
  let bestEpoch = 0;
  let layers: Layer[] = [];
  const snapshot = async (): Promise<Layer[]> => {
    const w = model.getWeights();
    const data = (await Promise.all(w.map((t) => t.data()))) as Float32Array[];
    return [0, 2, 4].map((i) => ({
      rows: w[i]!.shape[0]!,
      cols: w[i]!.shape[1]!,
      kernel: data[i]!.slice(),
      bias: data[i + 1]!.slice(),
    }));
  };
  try {
    await model.fit(tr.x, tr.y, {
      epochs,
      batchSize: 32,
      shuffle: true,
      validationData: [va.x, va.y],
      classWeight,
      yieldEvery: 'never',
      verbose: 0,
      callbacks: {
        onEpochEnd: async (epoch, l) => {
          const log: EpochLog = {
            epoch: epoch + 1,
            loss: l!['loss']!,
            acc: l!['acc']!,
            valLoss: l!['val_loss']!,
            valAcc: l!['val_acc']!,
          };
          logs.push(log);
          onEpoch?.(log);
          if (log.valLoss < best) {
            best = log.valLoss;
            bestEpoch = epoch;
            layers = await snapshot();
          } else if (epoch - bestEpoch >= patience) model.stopTraining = true;
        },
      },
    });
  } finally {
    tf.dispose([tr.x, tr.y, va.x, va.y]);
    model.dispose();
    optimizer.dispose();
  }
  if (layers.length === 0) throw new Error('Training diverged: no usable weights');
  const logits = val.map((r) => forward(layers, normalise(r.features, norm)));
  const labels = val.map((r) => r.label);
  return {
    layers,
    norm,
    temperature: fitTemperature(logits, labels),
    logs,
    valAccuracy: logits.filter((z, i) => argmax(z) === labels[i]).length / labels.length,
    valLoss: best,
  };
}

/** Logits of a head for one raw feature vector. */
export function headLogits(head: Pick<Head, 'layers' | 'norm'>, features: Float32Array): Float32Array {
  return forward(head.layers, normalise(features, head.norm));
}
