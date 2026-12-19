import { peakAbs } from './dsp';

export const MODEL_RATE = 16000;
export const CLIP_SECONDS = 1;
export const CLIP_SAMPLES = MODEL_RATE * CLIP_SECONDS;
/** Audio kept before and after the onset; together they make the 1.0 s clip. */
export const PRE_ONSET_S = 0.1;
export const POST_ONSET_S = 0.9;

interface Kernel {
  /** Input samples advanced per `up` output samples. */
  down: number;
  up: number;
  half: number;
  /** One row of weights per fractional position of an output sample between two input samples. */
  phases: Float64Array[];
}

const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
const kernels = new Map<string, Kernel>();

/** Blackman-windowed sinc weights. They repeat every `up` outputs, so they are computed once per rate pair. */
function kernelFor(from: number, to: number): Kernel {
  const key = `${from}/${to}`;
  const known = kernels.get(key);
  if (known) return known;
  const g = gcd(from, to);
  const cutoff = Math.min(1, to / from) * 0.95;
  const half = Math.ceil(16 / cutoff);
  const phases = Array.from({ length: to / g }, (_, phase) =>
    Float64Array.from({ length: 2 * half + 1 }, (_, n) => {
      const t = n - half - phase / (to / g);
      const p = t / half;
      if (Math.abs(p) > 1) return 0;
      const a = Math.PI * cutoff * t;
      const sinc = t === 0 ? 1 : Math.sin(a) / a;
      return cutoff * sinc * (0.42 + 0.5 * Math.cos(Math.PI * p) + 0.08 * Math.cos(2 * Math.PI * p));
    }),
  );
  const kernel = { down: from / g, up: to / g, half, phases };
  kernels.set(key, kernel);
  return kernel;
}

/**
 * Band-limited polyphase resampling between integer sample rates.
 * Runs inside the worker, so it needs no OfflineAudioContext.
 */
export function resample(x: Float32Array, from: number, to: number): Float32Array {
  if (from === to) return x.slice();
  const { down, up, half, phases } = kernelFor(from, to);
  const out = new Float32Array(Math.round((x.length * to) / from));
  for (let i = 0; i < out.length; i++) {
    const weights = phases[(i * down) % up]!;
    const start = Math.floor((i * down) / up) - half;
    const last = Math.min(weights.length, x.length - start);
    let acc = 0;
    for (let n = Math.max(0, -start); n < last; n++) acc += x[start + n]! * weights[n]!;
    out[i] = acc;
  }
  return out;
}

/** Scale so the loudest sample is 1. Near-silence is returned unchanged. */
export function peakNormalise(x: Float32Array): Float32Array {
  const p = peakAbs(x);
  if (p < 1e-6) return x.slice();
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) out[i] = x[i]! / p;
  return out;
}

/** Device-rate clip to the model's input: exactly 1.0 s, 16 kHz, mono, peak-normalised. */
export function prepareClip(x: Float32Array, sampleRate: number): Float32Array {
  const r = resample(x, sampleRate, MODEL_RATE);
  const fixed = new Float32Array(CLIP_SAMPLES);
  fixed.set(r.subarray(0, CLIP_SAMPLES));
  return peakNormalise(fixed);
}
