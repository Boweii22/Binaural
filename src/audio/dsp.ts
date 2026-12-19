/** Small, allocation-light DSP primitives shared by the detector, features and visuals. */

/** In-place radix-2 complex FFT. `re`/`im` length must be a power of two. */
export function fft(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i]!;
      re[i] = re[j]!;
      re[j] = tr;
      const ti = im[i]!;
      im[i] = im[j]!;
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    const half = len >> 1;
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < half; k++) {
        const a = i + k;
        const b = a + half;
        const xr = re[b]! * cr - im[b]! * ci;
        const xi = re[b]! * ci + im[b]! * cr;
        re[b] = re[a]! - xr;
        im[b] = im[a]! - xi;
        re[a] = re[a]! + xr;
        im[a] = im[a]! + xi;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

const windows = new Map<number, Float32Array>();

/** Periodic Hann window, cached by length. */
export function hann(n: number): Float32Array {
  let w = windows.get(n);
  if (!w) {
    w = new Float32Array(n);
    for (let i = 0; i < n; i++) w[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
    windows.set(n, w);
  }
  return w;
}

/** Hann-windowed magnitude spectrum (n/2 bins) of `x` starting at `offset`; zero-pads past the end. */
export function magnitudeSpectrum(x: Float32Array, offset: number, n: number): Float32Array {
  const re = new Float32Array(n);
  const im = new Float32Array(n);
  const w = hann(n);
  for (let i = 0; i < n; i++) re[i] = (x[offset + i] ?? 0) * w[i]!;
  fft(re, im);
  const out = new Float32Array(n / 2);
  for (let i = 0; i < out.length; i++) out[i] = Math.hypot(re[i]!, im[i]!) / (n / 4);
  return out;
}

/** Mean power spectrum over overlapping frames (Welch). */
export function welch(x: Float32Array, n: number, hop: number, from = 0, to = x.length): Float32Array {
  const acc = new Float32Array(n / 2);
  let frames = 0;
  for (let o = from; o === from || o + n <= to; o += hop) {
    const m = magnitudeSpectrum(x, o, n);
    for (let i = 0; i < acc.length; i++) acc[i] = acc[i]! + m[i]! * m[i]!;
    frames++;
  }
  for (let i = 0; i < acc.length; i++) acc[i] = acc[i]! / frames;
  return acc;
}

/** Root-mean-square level of `x[from, to)`. */
export function rms(x: Float32Array, from = 0, to = x.length): number {
  let s = 0;
  for (let i = from; i < to; i++) s += x[i]! * x[i]!;
  return Math.sqrt(s / Math.max(1, to - from));
}

/** Largest absolute sample. */
export function peakAbs(x: Float32Array): number {
  let p = 0;
  for (let i = 0; i < x.length; i++) p = Math.max(p, Math.abs(x[i]!));
  return p;
}

/** Quantile (nearest rank) of an unsorted list. */
export function quantile(values: ArrayLike<number>, q: number): number {
  if (values.length === 0) return 0;
  const s = Float64Array.from(values).sort();
  return s[Math.min(s.length - 1, Math.floor(q * s.length))]!;
}

/** Median and median absolute deviation: the robust centre and spread of the onset threshold. */
export function medianMad(values: ArrayLike<number>): { median: number; mad: number } {
  const median = quantile(values, 0.5);
  const dev = new Float64Array(values.length);
  for (let i = 0; i < dev.length; i++) dev[i] = Math.abs(values[i]! - median);
  return { median, mad: quantile(dev, 0.5) };
}

/** Deterministic PRNG (mulberry32), so training, glyphs and demo data are reproducible. */
export function prng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
