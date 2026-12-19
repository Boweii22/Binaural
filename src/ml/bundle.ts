import { CLASSES } from './classes';
import type { Evaluation } from './evaluation';
import type { Normaliser } from './math';

export interface Layer {
  rows: number;
  cols: number;
  kernel: Float32Array;
  bias: Float32Array;
}

export interface HeadMeta {
  name: string;
  trainedAt: string;
  clips: number;
  trainingRows: number;
  sessions: string[];
  perClass: Record<string, number>;
  valAccuracy: number;
  valLoss: number;
  epochs: number;
  source: string;
}

/** A trained classifier head plus everything needed to use it honestly. */
export interface Head {
  layers: Layer[];
  norm: Normaliser;
  temperature: number;
  meta: HeadMeta;
  evaluation: Evaluation | null;
}

/** Base64 of the raw little-endian floats. */
export function toBase64(a: Float32Array): string {
  const b = new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}

/** Inverse of {@link toBase64}. */
export function fromBase64(s: unknown): Float32Array {
  if (typeof s !== 'string') throw new Error('File is damaged: missing numbers');
  const raw = atob(s);
  const b = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) b[i] = raw.charCodeAt(i);
  return new Float32Array(b.buffer);
}

/** Serialise a head to the single-file `.binaural` JSON format. */
export function encodeHead(h: Head): string {
  return JSON.stringify({
    format: 'binaural-head',
    version: 1,
    classes: CLASSES,
    temperature: h.temperature,
    norm: { mean: toBase64(h.norm.mean), std: toBase64(h.norm.std) },
    layers: h.layers.map((l) => ({ ...l, kernel: toBase64(l.kernel), bias: toBase64(l.bias) })),
    meta: h.meta,
    evaluation: h.evaluation,
  });
}

interface RawHead {
  format: string;
  version: number;
  classes: string[];
  temperature: number;
  norm: { mean: string; std: string };
  layers: { rows: number; cols: number; kernel: string; bias: string }[];
  meta: HeadMeta;
  evaluation?: Evaluation | null;
}

/** Parse and validate a `.binaural` file. Throws a readable error on anything malformed. */
export function decodeHead(text: string): Head {
  let j: RawHead;
  try {
    j = JSON.parse(text) as RawHead;
  } catch {
    throw new Error('This is not a Binaural model file');
  }
  if (j.format !== 'binaural-head' || j.version !== 1) throw new Error('This is not a Binaural model file');
  if (JSON.stringify(j.classes) !== JSON.stringify(CLASSES)) {
    throw new Error('This model was trained on a different set of classes');
  }
  const layers = j.layers.map((l): Layer => {
    const layer = { rows: l.rows, cols: l.cols, kernel: fromBase64(l.kernel), bias: fromBase64(l.bias) };
    if (layer.kernel.length !== layer.rows * layer.cols || layer.bias.length !== layer.cols) {
      throw new Error('Model file is damaged: weights do not match their shape');
    }
    return layer;
  });
  const norm = { mean: fromBase64(j.norm.mean), std: fromBase64(j.norm.std) };
  if (norm.mean.length !== layers[0]?.rows || layers.at(-1)?.cols !== CLASSES.length) {
    throw new Error('Model file is damaged: layer sizes do not line up');
  }
  return { layers, norm, temperature: j.temperature, meta: j.meta, evaluation: j.evaluation ?? null };
}
