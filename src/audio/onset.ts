import { magnitudeSpectrum, medianMad, quantile, rms } from './dsp';
import { RingBuffer } from './ringBuffer';

export const HOP = 512;
const FFT_SIZE = 1024;

export interface OnsetOptions {
  sampleRate: number;
  /** Threshold multiplier k: median + k x MAD. Lower is more sensitive. */
  k?: number;
  refractoryMs?: number;
  maxAttackMs?: number;
  minCrest?: number;
}

export interface Onset {
  /** Absolute sample index of the start of the impact. */
  sample: number;
  flux: number;
  threshold: number;
  /** Peak over RMS in the window around the impact. */
  crest: number;
  /** 10% to 90% rise time. */
  attackMs: number;
}

export interface OnsetFrame {
  rms: number;
  flux: number;
  threshold: number;
}

/** Absolute floors keep digital silence (MAD = 0) from triggering on dither. */
const RMS_FLOOR = 0.003;
const FLUX_FLOOR = 0.00004;
const PRE_MS = 100;
const POST_MS = 45;

/** Peak, crest factor and 10-90% attack of a short window containing one impact. */
export function impulsiveness(
  window: Float32Array,
  sampleRate: number,
): { crest: number; attackMs: number; start: number } {
  const step = Math.max(1, Math.round(sampleRate / 2000)); // 0.5 ms envelope
  const env = new Float32Array(Math.floor(window.length / step));
  let peak = 0;
  let peakAt = 0;
  for (let i = 0; i < env.length; i++) {
    let m = 0;
    for (let j = 0; j < step; j++) m = Math.max(m, Math.abs(window[i * step + j]!));
    env[i] = m;
    if (m > peak) {
      peak = m;
      peakAt = i;
    }
  }
  let hi = peakAt;
  while (hi > 0 && env[hi - 1]! >= 0.9 * peak) hi--;
  let lo = hi;
  // "Quiet" is 10% of the peak, or the room's own floor when the drop is faint. The floor comes from
  // the window's quietest tenth, so a slow swell (speech, music) cannot raise it and look fast.
  const low = Math.max(0.1 * peak, Math.min(0.4 * peak, 3 * quantile(env, 0.1)));
  // The envelope of a tone dips between cycles: only stop once it stays low for 2 ms.
  const quiet = (i: number) => {
    for (let j = 0; j < 4; j++) if ((env[i - j] ?? 0) > low) return false;
    return true;
  };
  while (lo > 0 && !quiet(lo)) lo--;
  return {
    crest: peak / Math.max(1e-9, rms(window)),
    attackMs: ((hi - lo) * step * 1000) / sampleRate,
    start: lo * step,
  };
}

/**
 * Streaming impact detector.
 *
 * 1. Per hop: RMS and spectral flux (half-wave rectified magnitude difference).
 * 2. Candidate when both exceed an adaptive threshold (rolling median + k x MAD over 2 s).
 * 3. Candidate must then look like an impact: high crest factor and a fast attack.
 * 4. A refractory period swallows bounces.
 */
export class OnsetDetector {
  k: number;
  last: OnsetFrame = { rms: 0, flux: 0, threshold: 0 };
  private readonly sr: number;
  private readonly refractory: number;
  private readonly maxAttackMs: number;
  private readonly minCrest: number;
  private readonly ring: RingBuffer;
  private readonly historyLength: number;
  private fluxHistory: number[] = [];
  private rmsHistory: number[] = [];
  private previous: Float32Array | null = null;
  private pending: { at: number; flux: number; threshold: number } | null = null;
  private lastTrigger = -Infinity;

  constructor(options: OnsetOptions) {
    this.sr = options.sampleRate;
    this.k = options.k ?? 6;
    this.refractory = ((options.refractoryMs ?? 450) / 1000) * this.sr;
    this.maxAttackMs = options.maxAttackMs ?? 15;
    this.minCrest = options.minCrest ?? 2.6;
    this.ring = new RingBuffer(Math.ceil(this.sr * 0.4));
    this.historyLength = Math.ceil((2 * this.sr) / HOP);
  }

  /** Feed exactly HOP samples. Returns an onset about 45 ms after the impact, or null. */
  push(frame: Float32Array): Onset | null {
    this.ring.push(frame);
    const now = this.ring.written;
    const mag = magnitudeSpectrum(this.ring.slice(now - FFT_SIZE, now), 0, FFT_SIZE);
    let flux = 0;
    if (this.previous) {
      for (let i = 0; i < mag.length; i++) flux += Math.max(0, mag[i]! - this.previous[i]!);
      flux /= mag.length;
    }
    this.previous = mag;
    const level = rms(frame);

    const f = medianMad(this.fluxHistory);
    const r = medianMad(this.rmsHistory);
    const threshold = Math.max(FLUX_FLOOR, f.median + this.k * 1.4826 * f.mad);
    const rmsThreshold = Math.max(RMS_FLOOR, r.median + this.k * 0.5 * 1.4826 * r.mad);
    this.last = { rms: level, flux, threshold };

    let onset: Onset | null = null;
    if (this.pending) {
      if (now - this.pending.at >= (POST_MS / 1000) * this.sr) onset = this.resolve(now);
    } else if (
      flux > threshold &&
      level > rmsThreshold &&
      now - this.lastTrigger > this.refractory &&
      this.fluxHistory.length > 4
    ) {
      this.pending = { at: now, flux, threshold };
    }

    this.fluxHistory.push(flux);
    this.rmsHistory.push(level);
    if (this.fluxHistory.length > this.historyLength) {
      this.fluxHistory.shift();
      this.rmsHistory.shift();
    }
    return onset;
  }

  /** Apply the impulsiveness gate to the pending candidate. */
  private resolve(now: number): Onset | null {
    const { at, flux, threshold } = this.pending!;
    this.pending = null;
    const from = Math.max(0, at - Math.round((PRE_MS / 1000) * this.sr));
    const gate = impulsiveness(this.ring.slice(from, now), this.sr);
    if (gate.crest < this.minCrest || gate.attackMs > this.maxAttackMs) return null;
    const sample = from + gate.start;
    this.lastTrigger = sample;
    return { sample, flux, threshold, crest: gate.crest, attackMs: gate.attackMs };
  }
}

/** Run the streaming detector over a whole buffer. Returns onsets and the per-hop trace. */
export function detectOnsets(x: Float32Array, options: OnsetOptions): { onsets: Onset[]; trace: OnsetFrame[] } {
  const detector = new OnsetDetector(options);
  const onsets: Onset[] = [];
  const trace: OnsetFrame[] = [];
  const tail = Math.ceil((POST_MS / 1000) * options.sampleRate) + HOP;
  for (let o = 0; o < x.length + tail; o += HOP) {
    const frame = new Float32Array(HOP);
    frame.set(x.subarray(Math.min(o, x.length), Math.min(o + HOP, x.length)));
    const hit = detector.push(frame);
    if (hit) onsets.push(hit);
    if (o < x.length) trace.push(detector.last);
  }
  return { onsets, trace };
}
