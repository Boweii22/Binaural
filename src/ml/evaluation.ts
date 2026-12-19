import { CLASSES } from './classes';
import { headLogits, trainHead, type Row } from './head';
import { argmax, softmax } from './math';

export interface Prediction {
  clipId: string;
  session: string;
  truth: number;
  predicted: number;
  confidenceRaw: number;
  confidence: number;
}

export interface ReliabilityBin {
  from: number;
  count: number;
  confidence: number;
  accuracy: number;
}

export interface Evaluation {
  method: 'leave-one-session-out';
  folds: { session: string; tested: number; accuracy: number; unseenClasses: string[] }[];
  accuracy: number;
  /** matrix[truth][predicted] */
  matrix: number[][];
  perClass: { precision: number; recall: number; f1: number; support: number }[];
  macroF1: number;
  reliability: { raw: ReliabilityBin[]; calibrated: ReliabilityBin[]; eceRaw: number; eceCalibrated: number };
  predictions: Prediction[];
}

/** Confusion matrix indexed [truth][predicted]. */
export function confusion(p: readonly Pick<Prediction, 'truth' | 'predicted'>[]): number[][] {
  const m = CLASSES.map(() => CLASSES.map(() => 0));
  for (const x of p) m[x.truth]![x.predicted]!++;
  return m;
}

/** Precision, recall and F1 per class. Undefined ratios are reported as 0. */
export function perClassMetrics(m: readonly (readonly number[])[]): Evaluation['perClass'] {
  return m.map((row, c) => {
    const tp = row[c]!;
    const support = row.reduce((a, b) => a + b, 0);
    const predicted = m.reduce((a, r) => a + r[c]!, 0);
    const precision = predicted ? tp / predicted : 0;
    const recall = support ? tp / support : 0;
    return { precision, recall, f1: tp ? (2 * precision * recall) / (precision + recall) : 0, support };
  });
}

/** Ten-bin reliability diagram and expected calibration error. */
export function reliability(items: readonly { confidence: number; correct: boolean }[]): {
  bins: ReliabilityBin[];
  ece: number;
} {
  const bins: ReliabilityBin[] = [];
  let ece = 0;
  for (let b = 0; b < 10; b++) {
    const inside = items.filter((x) => Math.min(9, Math.floor(x.confidence * 10)) === b);
    const n = inside.length;
    const confidence = n ? inside.reduce((a, x) => a + x.confidence, 0) / n : 0;
    const accuracy = n ? inside.filter((x) => x.correct).length / n : 0;
    bins.push({ from: b / 10, count: n, confidence, accuracy });
    if (n) ece += (n / items.length) * Math.abs(confidence - accuracy);
  }
  return { bins, ece };
}

/** Pool per-clip predictions into the full report. */
export function summarise(predictions: Prediction[], folds: Evaluation['folds']): Evaluation {
  const matrix = confusion(predictions);
  const perClass = perClassMetrics(matrix);
  const supported = perClass.filter((c) => c.support > 0);
  const correct = (p: Prediction) => p.truth === p.predicted;
  const raw = reliability(predictions.map((p) => ({ confidence: p.confidenceRaw, correct: correct(p) })));
  const cal = reliability(predictions.map((p) => ({ confidence: p.confidence, correct: correct(p) })));
  return {
    method: 'leave-one-session-out',
    folds,
    accuracy: predictions.filter(correct).length / Math.max(1, predictions.length),
    matrix,
    perClass,
    macroF1: supported.reduce((a, c) => a + c.f1, 0) / Math.max(1, supported.length),
    reliability: { raw: raw.bins, calibrated: cal.bins, eceRaw: raw.ece, eceCalibrated: cal.ece },
    predictions,
  };
}

export interface FoldResult {
  predictions: Prediction[];
  fold: Evaluation['folds'][number];
}

/** One fold: train on every other session, test on this one's original clips. */
export async function evaluateSession(rows: readonly Row[], session: string): Promise<FoldResult> {
  const train = rows.filter((r) => r.session !== session);
  const test = rows.filter((r) => r.session === session && !r.augmented);
  const model = await trainHead(train);
  const predictions = test.map((r): Prediction => {
    const z = headLogits(model, r.features);
    const predicted = argmax(z);
    return {
      clipId: r.clipId,
      session,
      truth: r.label,
      predicted,
      confidenceRaw: softmax(z)[predicted]!,
      confidence: softmax(z, model.temperature)[predicted]!,
    };
  });
  const seen = new Set(train.map((r) => r.label));
  return {
    predictions,
    fold: {
      session,
      tested: test.length,
      accuracy: predictions.filter((p) => p.truth === p.predicted).length / Math.max(1, test.length),
      unseenClasses: [...new Set(test.map((r) => r.label))].filter((c) => !seen.has(c)).map((c) => CLASSES[c]!),
    },
  };
}

/**
 * Leave-one-environment-out cross-validation: every session is held out once. Augmented copies are
 * used for training only, never for testing.
 */
export async function leaveOneSessionOut(
  rows: readonly Row[],
  onFold?: (done: number, total: number) => void,
): Promise<Evaluation> {
  const sessions = [...new Set(rows.map((r) => r.session))].sort();
  if (sessions.length < 2) throw new Error('Evaluation needs clips from at least two sessions');
  const results: FoldResult[] = [];
  for (const session of sessions) {
    onFold?.(results.length, sessions.length);
    results.push(await evaluateSession(rows, session));
  }
  onFold?.(sessions.length, sessions.length);
  return summarise(
    results.flatMap((r) => r.predictions),
    results.map((r) => r.fold),
  );
}
