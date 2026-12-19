import { fingerprint, physicalVector, type Fingerprint } from '../audio/features';
import { augment } from './augment';
import type { Head } from './bundle';
import { CLASSES, type SoundClass } from './classes';
import { headLogits, type Row } from './head';
import { blend, knnProbabilities, type Prototype } from './knn';
import { argmax, softmax, type Normaliser } from './math';

/** Pooled YAMNet embedding (2048) followed by the physical features (12). */
export function combineFeatures(pooled: Float32Array, print: Fingerprint): Float32Array {
  const physical = physicalVector(print);
  const out = new Float32Array(pooled.length + physical.length);
  out.set(pooled);
  out.set(physical, pooled.length);
  return out;
}

export interface Decision {
  probs: number[];
  headProbs: number[] | null;
  knnProbs: number[] | null;
  label: SoundClass;
  confidence: number;
  unsure: boolean;
}

/** Until a head exists, prototypes are compared with unit statistics. */
function identityNorm(dim: number): Normaliser {
  return { mean: new Float32Array(dim), std: new Float32Array(dim).fill(1) };
}

/** Calibrated head + few-shot prototypes + "not sure" threshold. Null if there is nothing to decide with. */
export function decide(
  features: Float32Array,
  head: Head | null,
  prototypes: readonly Prototype[],
  alpha: number,
  threshold: number,
): Decision | null {
  const headProbs = head ? softmax(headLogits(head, features), head.temperature) : null;
  const knnProbs = knnProbabilities(features, prototypes, head?.norm ?? identityNorm(features.length));
  const probs = blend(headProbs, knnProbs, alpha);
  if (!probs) return null;
  const best = argmax(probs);
  return {
    probs,
    headProbs,
    knnProbs,
    label: CLASSES[best]!,
    confidence: probs[best]!,
    unsure: probs[best]! < threshold,
  };
}

export interface CalibrationReport {
  before: number | null;
  after: number;
  tested: number;
}

/**
 * Accuracy on the calibration drops before and after adaptation. Each drop is scored with its own
 * prototype removed; otherwise it would match itself and the gain would be fiction.
 */
export function calibrationReport(
  head: Head | null,
  prototypes: readonly Prototype[],
  alpha: number,
): CalibrationReport {
  const items = prototypes.filter((p) => p.label !== 'background');
  let before = 0;
  let after = 0;
  for (const p of items) {
    if (head && decide(p.features, head, [], 1, 0)!.label === p.label) before++;
    const others = prototypes.filter((q) => q !== p);
    if (decide(p.features, head, others, alpha, 0)?.label === p.label) after++;
  }
  const n = Math.max(1, items.length);
  return { before: head ? before / n : null, after: after / n, tested: items.length };
}

export interface LabelledClip {
  id: string;
  label: SoundClass;
  session: string;
  /** Source recording, if several clips were cut from one. Defaults to the clip itself. */
  group?: string;
  /** Prepared clip: 1 s, 16 kHz, peak-normalised. */
  pcm: Float32Array;
}

/** Stable seed from a clip's id, so augmentation does not depend on processing order. */
const seedOf = (id: string) => [...id].reduce((h, ch) => Math.imul(h ^ ch.charCodeAt(0), 16777619), 2166136261) >>> 0;

/**
 * Embed every clip plus `copies` augmented versions. `embed` is YAMNet, injected so this runs anywhere.
 * `pool` is where background noise is drawn from, when `clips` is only a share of the dataset.
 */
export async function buildRows(
  clips: readonly LabelledClip[],
  embed: (clip: Float32Array) => Promise<Float32Array>,
  copies: number,
  onProgress?: (done: number, total: number) => void,
  pool: readonly LabelledClip[] = clips,
): Promise<Row[]> {
  const rows: Row[] = [];
  const total = clips.length * (copies + 1);
  for (const c of clips) {
    // Noise comes only from the clip's own session, so a held-out session never leaks into training.
    const backgrounds = pool
      .filter((b) => b.label === 'background' && b.session === c.session && b.id !== c.id)
      .map((b) => b.pcm);
    for (let k = 0; k <= copies; k++) {
      const pcm = k === 0 ? c.pcm : augment(c.pcm, backgrounds, seedOf(c.id) + k);
      const features = combineFeatures(await embed(pcm), fingerprint(pcm));
      rows.push({
        clipId: c.id,
        group: c.group ?? c.id,
        session: c.session,
        label: CLASSES.indexOf(c.label),
        features,
        augmented: k > 0,
      });
      onProgress?.(rows.length, total);
    }
  }
  return rows;
}
