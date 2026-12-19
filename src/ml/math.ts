/** Softmax with temperature. T > 1 softens, T < 1 sharpens. */
export function softmax(logits: ArrayLike<number>, temperature = 1): number[] {
  const z = Array.from(logits, (v) => v / temperature);
  const m = Math.max(...z);
  const e = z.map((v) => Math.exp(v - m));
  const s = e.reduce((a, b) => a + b, 0);
  return e.map((v) => v / s);
}

export function argmax(v: ArrayLike<number>): number {
  let best = 0;
  for (let i = 1; i < v.length; i++) if (v[i]! > v[best]!) best = i;
  return best;
}

/** Mean negative log-likelihood of the true labels at temperature T. */
export function nll(logits: readonly ArrayLike<number>[], labels: readonly number[], T: number): number {
  let s = 0;
  logits.forEach((z, i) => (s -= Math.log(Math.max(1e-12, softmax(z, T)[labels[i]!]!))));
  return s / Math.max(1, logits.length);
}

/**
 * Temperature scaling (Guo et al., 2017): the single T that minimises validation NLL,
 * found by golden-section search over log T in [0.25, 10]. Never changes the argmax.
 */
export function fitTemperature(logits: readonly ArrayLike<number>[], labels: readonly number[]): number {
  if (logits.length === 0) return 1;
  const phi = (Math.sqrt(5) - 1) / 2;
  let a = Math.log(0.25);
  let b = Math.log(10);
  for (let i = 0; i < 40; i++) {
    const c = b - phi * (b - a);
    const d = a + phi * (b - a);
    if (nll(logits, labels, Math.exp(c)) < nll(logits, labels, Math.exp(d))) b = d;
    else a = c;
  }
  return Math.exp((a + b) / 2);
}

export interface Normaliser {
  mean: Float32Array;
  std: Float32Array;
}

/** Per-dimension mean and standard deviation, with a floor so dead units stay at zero. */
export function fitNormaliser(rows: readonly Float32Array[]): Normaliser {
  const d = rows[0]!.length;
  const mean = new Float32Array(d);
  const std = new Float32Array(d);
  for (const r of rows) for (let i = 0; i < d; i++) mean[i] = mean[i]! + r[i]! / rows.length;
  for (const r of rows) for (let i = 0; i < d; i++) std[i] = std[i]! + (r[i]! - mean[i]!) ** 2 / rows.length;
  for (let i = 0; i < d; i++) std[i] = Math.max(0.02, Math.sqrt(std[i]!));
  return { mean, std };
}

/** Standardise one vector, clipped to +/-6 sigma so an odd recording cannot blow up the head. */
export function normalise(x: Float32Array, n: Normaliser): Float32Array {
  const out = new Float32Array(x.length);
  for (let i = 0; i < x.length; i++) {
    out[i] = Math.max(-6, Math.min(6, (x[i]! - n.mean[i]!) / n.std[i]!));
  }
  return out;
}
