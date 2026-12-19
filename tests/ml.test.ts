import { describe, expect, it } from 'vitest';
import { prng } from '../src/audio/dsp';
import { decodeHead, encodeHead, type Head } from '../src/ml/bundle';
import { CLASSES } from '../src/ml/classes';
import { perClassMetrics, reliability } from '../src/ml/evaluation';
import { forward, splitByGroup, type Row } from '../src/ml/head';
import { blend, knnProbabilities, type Prototype } from '../src/ml/knn';
import { argmax, fitTemperature, nll, softmax } from '../src/ml/math';
import { pca2d } from '../src/ml/pca';
import { calibrationReport, decide } from '../src/ml/pipeline';

const unit = { mean: new Float32Array(4), std: new Float32Array(4).fill(1) };
const proto = (label: Prototype['label'], ...v: number[]): Prototype => ({ label, features: Float32Array.from(v) });

/** A head that always answers glass. */
const glassHead: Head = {
  layers: [{ rows: 4, cols: 5, kernel: new Float32Array(20), bias: Float32Array.from([3, 0, 0, 0, 0]) }],
  norm: unit,
  temperature: 1,
  meta: {
    name: 't',
    trainedAt: '',
    clips: 0,
    trainingRows: 0,
    sessions: [],
    perClass: {},
    valAccuracy: 0,
    valLoss: 0,
    epochs: 0,
    source: '',
  },
  evaluation: null,
};

describe('temperature scaling', () => {
  const rand = prng(3);
  // Labels drawn from the model's own softmax are calibrated at T = 1 by construction.
  const logits = Array.from({ length: 3000 }, () => Array.from({ length: 5 }, () => rand() * 5));
  const labels = logits.map((z) => {
    let u = rand();
    return Math.max(
      0,
      softmax(z).findIndex((p) => (u -= p) <= 0),
    );
  });

  it('recovers the temperature that was applied', () => {
    expect(fitTemperature(logits, labels)).toBeCloseTo(1, 0);
    const hot = logits.map((z) => z.map((v) => v * 3)); // three times overconfident
    const T = fitTemperature(hot, labels);
    expect(T).toBeGreaterThan(2.6);
    expect(T).toBeLessThan(3.4);
    expect(nll(hot, labels, T)).toBeLessThan(nll(hot, labels, 1));
  });

  it('never changes the answer', () => {
    for (const z of logits.slice(0, 50)) expect(argmax(softmax(z, 4))).toBe(argmax(z));
  });
});

describe('kNN adaptation', () => {
  const prototypes = [
    proto('glass', 1, 0, 0, 0),
    proto('glass', 0.9, 0.1, 0, 0),
    proto('metal', 0, 1, 0, 0),
    proto('metal', 0.1, 0.9, 0, 0),
  ];

  it('follows the nearest prototypes and gives unseen classes zero', () => {
    const p = knnProbabilities(Float32Array.from([0, 1, 0.05, 0]), prototypes, unit)!;
    expect(argmax(p)).toBe(CLASSES.indexOf('metal'));
    expect(p.reduce((a, b) => a + b)).toBeCloseTo(1);
    expect(p[CLASSES.indexOf('paper')]).toBe(0);
  });

  it('blends with weight alpha and falls back when one side is missing', () => {
    expect(blend([1, 0], [0, 1], 0.6)).toEqual([0.6, 0.4]);
    expect(blend(null, [0, 1], 0.6)).toEqual([0, 1]);
    expect(blend([1, 0], null, 0.6)).toEqual([1, 0]);
    expect(blend(null, null, 0.6)).toBeNull();
  });

  it('can overturn a wrong head', () => {
    const x = Float32Array.from([0, 1, 0, 0]);
    expect(decide(x, glassHead, [], 1, 0)!.label).toBe('glass');
    expect(decide(x, glassHead, prototypes, 0.4, 0)!.label).toBe('metal');
    expect(decide(x, null, [], 0.6, 0)).toBeNull();
  });

  it('says not sure below the threshold', () => {
    expect(decide(new Float32Array(4), glassHead, [], 1, 0.99)!.unsure).toBe(true);
    expect(decide(new Float32Array(4), glassHead, [], 1, 0.5)!.unsure).toBe(false);
  });

  it('scores calibration without letting a drop match itself', () => {
    // Each label appears once, so with itself removed no drop can be right through kNN alone.
    const lonely = [proto('glass', 1, 0, 0, 0), proto('metal', 0, 1, 0, 0)];
    expect(calibrationReport(null, lonely, 0.6).after).toBe(0);
    expect(calibrationReport(null, prototypes, 0.6)).toEqual({ before: null, after: 1, tested: 4 });
    expect(calibrationReport(glassHead, prototypes, 0.4)).toEqual({ before: 0.5, after: 1, tested: 4 });
  });
});

describe('training plumbing', () => {
  it('keeps every clip of a recording on one side of the split', () => {
    const rows: Row[] = Array.from({ length: 200 }, (_, i) => ({
      clipId: `c${i}`,
      group: `g${Math.floor(i / 4)}`,
      session: 's',
      label: Math.floor(i / 40),
      features: new Float32Array(1),
      augmented: i % 2 === 1,
    }));
    const { train, val } = splitByGroup(rows, 0.2, 1);
    const inVal = new Set(val.map((r) => r.group));
    expect(val.length).toBeGreaterThan(0);
    expect(train.some((r) => inVal.has(r.group))).toBe(false);
    expect(val.some((r) => r.augmented)).toBe(false);
  });

  it('runs a forward pass with relu between layers only', () => {
    const layers = [
      { rows: 2, cols: 2, kernel: Float32Array.from([1, -1, 1, -1]), bias: Float32Array.from([0, 0]) },
      { rows: 2, cols: 1, kernel: Float32Array.from([-2, 5]), bias: Float32Array.from([1]) },
    ];
    expect([...forward(layers, Float32Array.from([1, 2]))]).toEqual([-5]);
  });

  it('round-trips a model file and rejects damaged ones', () => {
    const text = encodeHead(glassHead);
    expect([...decodeHead(text).layers[0]!.bias]).toEqual([3, 0, 0, 0, 0]);
    expect(() => decodeHead('<!doctype html>')).toThrow('not a Binaural model');
    expect(() => decodeHead(text.replace('"rows":4', '"rows":3'))).toThrow('damaged');
  });

  it('computes precision, recall and F1', () => {
    const [a] = perClassMetrics([
      [8, 2],
      [4, 6],
    ]);
    expect(a!.precision).toBeCloseTo(8 / 12);
    expect(a!.recall).toBeCloseTo(0.8);
    expect(a!.f1).toBeCloseTo((2 * (8 / 12) * 0.8) / (8 / 12 + 0.8));
  });

  it('measures calibration error', () => {
    const items = Array.from({ length: 100 }, (_, i) => ({ confidence: 0.95, correct: i < 50 }));
    expect(reliability(items).ece).toBeCloseTo(0.45);
  });

  it('PCA separates two clouds on its first axis', () => {
    const r = prng(5);
    const rows = Array.from({ length: 40 }, (_, i) =>
      Float32Array.from({ length: 12 }, (_, k) => r() * 0.2 + (i < 20 && k < 6 ? 3 : 0)),
    );
    const x = pca2d(rows).map((p) => p[0]);
    const sides = x.map(Math.sign);
    expect(new Set(sides.slice(0, 20)).size).toBe(1);
    expect(sides[0]).toBe(-sides[39]!);
  });
});
