import { prng, rms } from '../audio/dsp';
import { CLIP_SAMPLES, MODEL_RATE, peakNormalise } from '../audio/resample';

/** Play `x` at `speed` using linear interpolation (the shifts are too small to alias audibly). */
export function changeSpeed(x: Float32Array, speed: number): Float32Array {
  const out = new Float32Array(x.length);
  for (let i = 0; i < out.length; i++) {
    const p = i * speed;
    const j = Math.floor(p);
    out[i] = (x[j] ?? 0) * (1 - (p - j)) + (x[j + 1] ?? 0) * (p - j);
  }
  return out;
}

/**
 * One augmented copy: speed +/-4%, shift +/-40 ms, background at 8-20 dB SNR, gain +/-6 dB.
 * Gain is applied to the item before the already-scaled noise is added: applied afterwards,
 * peak normalisation would cancel it.
 */
export function augment(clip: Float32Array, backgrounds: readonly Float32Array[], seed: number): Float32Array {
  const rand = prng(seed);
  const span = (a: number, b: number) => a + (b - a) * rand();
  const sped = changeSpeed(clip, span(0.96, 1.04));
  const shift = Math.round(span(-0.04, 0.04) * MODEL_RATE);
  const gain = 10 ** (span(-6, 6) / 20);
  const out = new Float32Array(CLIP_SAMPLES);
  const bg = backgrounds.length ? backgrounds[Math.floor(rand() * backgrounds.length)]! : null;
  const noise = bg ? (rms(clip) / Math.max(1e-6, rms(bg))) * 10 ** (-span(8, 20) / 20) : 0;
  const offset = bg ? Math.floor(rand() * bg.length) : 0;
  for (let i = 0; i < out.length; i++) {
    out[i] = (sped[i - shift] ?? 0) * gain + (bg ? bg[(i + offset) % bg.length]! * noise : 0);
  }
  return peakNormalise(out);
}
