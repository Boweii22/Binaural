import { fft, hann, rms, welch } from './dsp';
import { MODEL_RATE } from './resample';

/** Physical description of one impact: the "acoustic fingerprint". */
export interface Fingerprint {
  /** Spectral centre of mass in Hz. "Brightness". */
  centroid: number;
  /** Frequency below which 85% of the energy sits. */
  rolloff: number;
  /** 0 = pure tone, 1 = white noise. */
  flatness: number;
  /** Zero crossings per sample, 0 to 1. */
  zcr: number;
  /** Strongest resonance in Hz. */
  dominantHz: number;
  /** Top three resonances, strongest first, magnitude relative to the strongest. */
  peaks: { hz: number; magnitude: number }[];
  /** Time for the energy to fall by 20 dB after the peak, in ms. */
  decayMs: number;
  /** 10% to 90% rise time in ms. */
  attackMs: number;
  /** Share of energy above 4 kHz. */
  hfRatio: number;
}

export const MAX_DECAY_MS = 2000;
export const GLYPH_BANDS = 48;

const ENV_MS = 5;

/** Power envelope in 5 ms blocks. */
export function energyEnvelope(x: Float32Array, sampleRate: number): Float32Array {
  const n = Math.round((ENV_MS / 1000) * sampleRate);
  const env = new Float32Array(Math.floor(x.length / n));
  for (let i = 0; i < env.length; i++) env[i] = rms(x, i * n, (i + 1) * n) ** 2;
  return env;
}

/**
 * Time to -20 dB, from a least-squares line through the log-energy envelope after its peak.
 * The fit stops where the sound meets the clip's noise floor, so hiss does not read as ringing.
 */
export function decayTime(x: Float32Array, sampleRate: number): number {
  const env = energyEnvelope(x, sampleRate);
  let peakAt = 0;
  for (let i = 1; i < env.length; i++) if (env[i]! > env[peakAt]!) peakAt = i;
  const peak = env[peakAt]!;
  if (peak <= 0) return 0;
  const db = Array.from(env, (e) => 10 * Math.log10(Math.max(1e-12, e / peak)));
  const floor = [...db].sort((a, b) => a - b)[Math.floor(db.length * 0.1)]!;
  const stop = Math.max(-30, Math.min(-6, floor + 6));
  let sxy = 0;
  let sxx = 0;
  let count = 0;
  // Line is constrained through the peak (0 ms, 0 dB).
  for (let i = peakAt + 1; i < db.length && count < MAX_DECAY_MS / ENV_MS; i++) {
    const below = db[i]! < stop && (db[i + 1] ?? -99) < stop;
    const t = (i - peakAt) * ENV_MS;
    sxy += t * Math.max(db[i]!, stop);
    sxx += t * t;
    count++;
    if (below) break;
  }
  if (count === 0 || sxy >= 0) return count === 0 ? ENV_MS : MAX_DECAY_MS;
  return Math.min(MAX_DECAY_MS, Math.max(ENV_MS, -20 / (sxy / sxx)));
}

/** 10% to 90% amplitude rise before the peak, in ms, at 1 ms resolution. */
export function attackTime(x: Float32Array, sampleRate: number): number {
  const n = Math.max(1, Math.round(sampleRate / 1000));
  const env = new Float32Array(Math.floor(x.length / n));
  let at = 0;
  for (let i = 0; i < env.length; i++) {
    for (let j = 0; j < n; j++) env[i] = Math.max(env[i]!, Math.abs(x[i * n + j]!));
    if (env[i]! > env[at]!) at = i;
  }
  const peak = env[at]!;
  let hi = at;
  while (hi > 0 && env[hi - 1]! >= 0.9 * peak) hi--;
  let lo = hi;
  while (lo > 0 && env[lo]! > 0.1 * peak) lo--;
  return hi - lo;
}

/** Magnitude spectrum of the 512 ms that starts at the impact, at 1.95 Hz resolution. */
function impactSpectrum(x: Float32Array): Float32Array {
  const n = 8192;
  let at = 0;
  for (let i = 0; i < x.length; i++) if (Math.abs(x[i]!) > Math.abs(x[at]!)) at = i;
  const from = Math.max(0, Math.min(at - 160, x.length - n));
  const re = new Float32Array(n);
  const im = new Float32Array(n);
  const w = hann(2 * n); // decaying half-window: no taper on the attack itself
  for (let i = 0; i < n; i++) re[i] = (x[from + i] ?? 0) * w[n + i]!;
  fft(re, im);
  const out = new Float32Array(n / 2);
  for (let i = 0; i < out.length; i++) out[i] = Math.hypot(re[i]!, im[i]!);
  return out;
}

/** Strongest three local maxima at least a third of an octave apart. */
function topPeaks(mag: Float32Array, binHz: number): { hz: number; magnitude: number }[] {
  const found: { hz: number; magnitude: number }[] = [];
  const candidates: number[] = [];
  for (let i = Math.ceil(80 / binHz); i < mag.length - 1; i++) {
    if (mag[i]! >= mag[i - 1]! && mag[i]! > mag[i + 1]!) candidates.push(i);
  }
  candidates.sort((a, b) => mag[b]! - mag[a]!);
  for (const i of candidates) {
    const hz = i * binHz;
    if (found.every((p) => Math.abs(Math.log2(p.hz / hz)) > 1 / 3)) {
      found.push({ hz, magnitude: mag[i]! });
      if (found.length === 3) break;
    }
  }
  const top = found[0]?.magnitude || 1;
  while (found.length < 3) found.push({ hz: found[0]?.hz ?? 0, magnitude: 0 });
  return found.map((p) => ({ hz: p.hz, magnitude: p.magnitude / top }));
}

/** Compute the acoustic fingerprint of a prepared 16 kHz clip. */
export function fingerprint(x: Float32Array, sampleRate = MODEL_RATE): Fingerprint {
  const n = 512;
  const power = welch(x, n, n / 2);
  const binHz = sampleRate / n;
  let total = 0;
  let weighted = 0;
  let hf = 0;
  let logSum = 0;
  for (let i = 1; i < power.length; i++) {
    const p = power[i]!;
    total += p;
    weighted += p * i * binHz;
    if (i * binHz > 4000) hf += p;
    logSum += Math.log(p + 1e-12);
  }
  let acc = 0;
  let roll = 0;
  for (let i = 1; i < power.length; i++) {
    acc += power[i]!;
    if (acc >= 0.85 * total) {
      roll = i * binHz;
      break;
    }
  }
  const bins = power.length - 1;
  let crossings = 0;
  for (let i = 1; i < x.length; i++) if (x[i]! >= 0 !== x[i - 1]! >= 0) crossings++;
  const spectrum = impactSpectrum(x);
  const peaks = topPeaks(spectrum, sampleRate / (spectrum.length * 2));
  return {
    centroid: total > 0 ? weighted / total : 0,
    rolloff: roll,
    flatness: total > 0 ? Math.exp(logSum / bins) / (total / bins + 1e-12) : 0,
    zcr: crossings / x.length,
    dominantHz: peaks[0]!.hz,
    peaks,
    decayMs: decayTime(x, sampleRate),
    attackMs: attackTime(x, sampleRate),
    hfRatio: total > 0 ? hf / total : 0,
  };
}

export const PHYSICAL_NAMES = [
  'centroid',
  'rolloff',
  'log flatness',
  'zero crossings',
  'log peak 1',
  'log peak 2',
  'log peak 3',
  'peak 2 magnitude',
  'peak 3 magnitude',
  'log decay',
  'log attack',
  'HF ratio',
] as const;

/** Flatten a fingerprint into the model's physical features. Scale-free ones are log-transformed. */
export function physicalVector(f: Fingerprint): Float32Array {
  const log2 = (v: number) => Math.log2(Math.max(1, v));
  return Float32Array.from([
    f.centroid / 1000,
    f.rolloff / 1000,
    Math.log10(f.flatness + 1e-6),
    f.zcr,
    log2(f.peaks[0]!.hz),
    log2(f.peaks[1]!.hz),
    log2(f.peaks[2]!.hz),
    f.peaks[1]!.magnitude,
    f.peaks[2]!.magnitude,
    log2(f.decayMs),
    log2(f.attackMs),
    f.hfRatio,
  ]);
}

/** Log-spaced band magnitudes in 0..1 (60 dB range): the only input a glyph needs. */
export function glyphBands(x: Float32Array, sampleRate = MODEL_RATE): number[] {
  const mag = impactSpectrum(x);
  const binHz = sampleRate / (mag.length * 2);
  const lo = Math.log(120);
  const hi = Math.log(Math.min(7800, sampleRate / 2));
  const bands: number[] = [];
  for (let b = 0; b < GLYPH_BANDS; b++) {
    const from = Math.floor(Math.exp(lo + ((hi - lo) * b) / GLYPH_BANDS) / binHz);
    const to = Math.max(from + 1, Math.ceil(Math.exp(lo + ((hi - lo) * (b + 1)) / GLYPH_BANDS) / binHz));
    let m = 0;
    for (let i = from; i < to; i++) m = Math.max(m, mag[i] ?? 0);
    bands.push(m);
  }
  const top = Math.max(...bands, 1e-9);
  return bands.map((m) => Math.round(Math.max(0, 1 + (20 * Math.log10(m / top + 1e-9)) / 60) * 1000) / 1000);
}
