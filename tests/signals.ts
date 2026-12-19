import { prng } from '../src/audio/dsp';

/** Deterministic Gaussian-ish noise. */
export function noise(n: number, level: number, seed = 1): Float32Array {
  const r = prng(seed);
  return Float32Array.from({ length: n }, () => (r() + r() + r() - 1.5) * level);
}

/** Exponentially decaying partials starting at `at` seconds. `t20` is the -20 dB energy time. */
export function ping(sr: number, seconds: number, at: number, hz: number[], t20: number, level = 0.5): Float32Array {
  const x = new Float32Array(Math.round(sr * seconds));
  const start = Math.round(at * sr);
  for (let i = start; i < x.length; i++) {
    const t = (i - start) / sr;
    const env = level * 10 ** (-t / t20);
    for (const f of hz) x[i] = x[i]! + (env * Math.cos(2 * Math.PI * f * t)) / hz.length;
  }
  return x;
}

/** Voiced, syllabic signal: harmonics of a gliding pitch under a smooth 4 Hz envelope. */
export function speechLike(sr: number, seconds: number, level = 0.3): Float32Array {
  const x = new Float32Array(Math.round(sr * seconds));
  let phase = 0;
  for (let i = 0; i < x.length; i++) {
    const t = i / sr;
    phase += (2 * Math.PI * (130 + 25 * Math.sin(2 * Math.PI * 1.3 * t))) / sr;
    const env = Math.max(0, Math.sin(2 * Math.PI * 4 * t)) ** 2;
    for (let h = 1; h <= 12; h++) x[i] = x[i]! + (level * env * Math.sin(h * phase)) / h;
  }
  return x;
}

export function mix(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(Math.max(...parts.map((p) => p.length)));
  for (const p of parts) for (let i = 0; i < p.length; i++) out[i] = out[i]! + p[i]!;
  return out;
}
