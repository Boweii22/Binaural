import { CLASSES, type SoundClass } from './classes';
import { normalise, softmax, type Normaliser } from './math';

/** One calibration drop from the user's own bin. Raw features, so it survives a model change. */
export interface Prototype {
  label: SoundClass;
  features: Float32Array;
}

export const KNN_TAU = 0.1;

/** 1 - cosine similarity. */
export function cosineDistance(a: Float32Array, b: Float32Array): number {
  let ab = 0;
  let aa = 0;
  let bb = 0;
  for (let i = 0; i < a.length; i++) {
    ab += a[i]! * b[i]!;
    aa += a[i]! * a[i]!;
    bb += b[i]! * b[i]!;
  }
  return aa && bb ? 1 - ab / Math.sqrt(aa * bb) : 1;
}

/**
 * p_knn = softmax(-d / tau), where d is the mean cosine distance to the two nearest prototypes
 * of each class. Classes without prototypes get zero. Returns null if there are none at all.
 */
export function knnProbabilities(
  x: Float32Array,
  prototypes: readonly Prototype[],
  norm: Normaliser,
  tau = KNN_TAU,
): number[] | null {
  if (prototypes.length === 0) return null;
  const q = normalise(x, norm);
  const scores = CLASSES.map((c) => {
    const d = prototypes
      .filter((p) => p.label === c)
      .map((p) => cosineDistance(q, normalise(p.features, norm)))
      .sort((a, b) => a - b)
      .slice(0, 2);
    return d.length ? -d.reduce((a, b) => a + b, 0) / d.length / tau : -Infinity;
  });
  return softmax(scores);
}

/** p_final = alpha x p_head + (1 - alpha) x p_knn. Falls back to whichever source exists. */
export function blend(head: number[] | null, knn: number[] | null, alpha: number): number[] | null {
  if (!head) return knn;
  if (!knn) return head;
  return head.map((p, i) => alpha * p + (1 - alpha) * knn[i]!);
}
