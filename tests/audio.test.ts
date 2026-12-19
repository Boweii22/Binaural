import { describe, expect, it } from 'vitest';
import { fft, peakAbs } from '../src/audio/dsp';
import { attackTime, decayTime, fingerprint, glyphBands, GLYPH_BANDS } from '../src/audio/features';
import { detectOnsets } from '../src/audio/onset';
import { prepareClip, resample } from '../src/audio/resample';
import { RingBuffer } from '../src/audio/ringBuffer';
import { decodeWav, encodeWav } from '../src/audio/wav';
import { mix, noise, ping, speechLike } from './signals';

describe.each([44100, 48000])('onset detector at %i Hz', (sr) => {
  it('finds impacts in noise, at the right time', () => {
    const times = [1, 2, 3.2];
    const x = mix(noise(sr * 4, 0.004), ...times.map((t) => ping(sr, 4, t, [1800, 4200], 0.15, 0.4)));
    const { onsets } = detectOnsets(x, { sampleRate: sr });
    expect(onsets).toHaveLength(3);
    onsets.forEach((o, i) => expect(Math.abs(o.sample / sr - times[i]!)).toBeLessThan(0.01));
  });

  it('works from digital silence', () => {
    const { onsets } = detectOnsets(ping(sr, 2, 1, [900], 0.05), { sampleRate: sr });
    expect(onsets).toHaveLength(1);
  });

  it('ignores steady noise, steady tones and speech-like sound', () => {
    const tone = Float32Array.from({ length: sr * 4 }, (_, i) => 0.3 * Math.sin((2 * Math.PI * 440 * i) / sr));
    for (let i = 0; i < sr; i++) tone[i] = tone[i]! * (i / sr); // faded in
    for (const x of [noise(sr * 6, 0.2), tone, mix(noise(sr * 5, 0.003), speechLike(sr, 5))]) {
      expect(detectOnsets(x, { sampleRate: sr }).onsets).toHaveLength(0);
    }
  });

  it('treats bounces inside 450 ms as one drop', () => {
    const x = mix(
      noise(sr * 3, 0.003),
      ping(sr, 3, 1, [2000], 0.05),
      ping(sr, 3, 1.2, [2000], 0.05),
      ping(sr, 3, 1.4, [2000], 0.05),
    );
    expect(detectOnsets(x, { sampleRate: sr }).onsets).toHaveLength(1);
  });

  it('triggers on quieter drops when sensitivity rises', () => {
    const x = mix(noise(sr * 3, 0.02), ping(sr, 3, 1.5, [3000], 0.03, 0.09));
    const count = (k: number) => detectOnsets(x, { sampleRate: sr, k }).onsets.length;
    expect(count(3)).toBeGreaterThanOrEqual(count(40));
    expect(count(3)).toBe(1);
    expect(count(40)).toBe(0);
  });
});

describe('features', () => {
  const sr = 16000;
  it('locates the centroid and resonance of a pure tone', () => {
    const x = Float32Array.from({ length: sr }, (_, i) => Math.sin((2 * Math.PI * 2000 * i) / sr));
    const f = fingerprint(x);
    expect(f.centroid).toBeGreaterThan(1950);
    expect(f.centroid).toBeLessThan(2050);
    expect(Math.abs(f.dominantHz - 2000)).toBeLessThan(5);
    expect(f.zcr).toBeCloseTo(0.25, 2);
    expect(f.flatness).toBeLessThan(0.01);
    expect(f.hfRatio).toBeLessThan(0.01);
  });

  it('rates white noise as flat and bright', () => {
    const f = fingerprint(noise(sr, 1));
    expect(f.flatness).toBeGreaterThan(0.8);
    expect(f.hfRatio).toBeGreaterThan(0.4);
  });

  it.each([30, 100, 250, 600])('measures a %i ms decay within 20%', (ms) => {
    const x = mix(ping(sr, 1, 0.1, [1500, 3100], ms / 1000), noise(sr, 0.0005));
    expect(Math.abs(decayTime(x, sr) - ms) / ms).toBeLessThan(0.2);
  });

  it('separates sharp from slow attacks', () => {
    const slow = Float32Array.from({ length: sr }, (_, i) => Math.min(1, i / 3200) * Math.sin(i * 0.9));
    expect(attackTime(ping(sr, 1, 0.1, [1000], 0.2), sr)).toBeLessThan(3);
    expect(attackTime(slow, sr)).toBeGreaterThan(100);
  });

  it('orders resonances by strength', () => {
    const x = mix(ping(sr, 1, 0.1, [1200], 0.4, 0.6), ping(sr, 1, 0.1, [3700], 0.4, 0.3));
    const { peaks } = fingerprint(x);
    expect(Math.abs(peaks[0]!.hz - 1200)).toBeLessThan(10);
    expect(Math.abs(peaks[1]!.hz - 3700)).toBeLessThan(10);
    expect(peaks[1]!.magnitude).toBeLessThan(peaks[0]!.magnitude);
  });

  it('gives the same glyph bands for the same audio', () => {
    const x = ping(sr, 1, 0.1, [1200, 5000], 0.3);
    expect(glyphBands(x)).toEqual(glyphBands(x.slice()));
    expect(glyphBands(x)).toHaveLength(GLYPH_BANDS);
    expect(Math.max(...glyphBands(x))).toBe(1);
  });
});

describe('plumbing', () => {
  it('FFT puts a bin-centred cosine in its bin', () => {
    const re = Float32Array.from({ length: 64 }, (_, i) => Math.cos((2 * Math.PI * 5 * i) / 64));
    const im = new Float32Array(64);
    fft(re, im);
    expect(re[5]).toBeCloseTo(32, 3);
    expect(Math.abs(re[6]!)).toBeLessThan(1e-3);
  });

  it('resampling keeps the passband and removes what would alias', () => {
    const tone = (hz: number) =>
      Float32Array.from({ length: 48000 }, (_, i) => Math.sin((2 * Math.PI * hz * i) / 48000));
    const middle = (x: Float32Array) => peakAbs(x.subarray(2000, 14000));
    expect(middle(resample(tone(1000), 48000, 16000))).toBeCloseTo(1, 1);
    expect(middle(resample(tone(11000), 48000, 16000))).toBeLessThan(0.01);
  });

  it.each([44100, 48000])('cached resampling weights match the direct formula from %i Hz', (from) => {
    const x = noise(from / 10, 0.5);
    const y = resample(x, from, 16000);
    const ratio = from / 16000;
    const cutoff = 0.95 / ratio;
    const half = Math.ceil(16 / cutoff);
    for (const i of [0, 1, 7, 401, 800, y.length - 1]) {
      let acc = 0;
      for (let j = 0; j < x.length; j++) {
        const t = j - i * ratio;
        if (Math.abs(t) > half) continue;
        const a = Math.PI * cutoff * t;
        const w = 0.42 + 0.5 * Math.cos((Math.PI * t) / half) + 0.08 * Math.cos((2 * Math.PI * t) / half);
        acc += x[j]! * (t === 0 ? 1 : Math.sin(a) / a) * w * cutoff;
      }
      expect(y[i]).toBeCloseTo(acc, 5);
    }
  });

  it('prepares exactly one second at 16 kHz, peak 1', () => {
    const c = prepareClip(ping(44100, 1, 0.1, [1000], 0.2, 0.1), 44100);
    expect(c).toHaveLength(16000);
    expect(peakAbs(c)).toBeCloseTo(1, 5);
  });

  it('ring buffer returns the right samples across the wrap', () => {
    const r = new RingBuffer(10);
    for (let i = 0; i < 4; i++) r.push(Float32Array.from([0, 1, 2, 3], (v) => v + i * 4));
    expect([...r.slice(8, 14)]).toEqual([8, 9, 10, 11, 12, 13]);
    expect([...r.slice(4, 8)]).toEqual([0, 0, 6, 7]);
  });

  it('WAV round-trips', () => {
    const x = ping(16000, 0.1, 0, [500], 0.1);
    const back = decodeWav(encodeWav(x, 16000));
    expect(back.sampleRate).toBe(16000);
    back.samples.forEach((v, i) => expect(Math.abs(v - x[i]!)).toBeLessThan(1e-3));
  });
});
