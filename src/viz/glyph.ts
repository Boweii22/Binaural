import { prng } from '../audio/dsp';
import { MAX_DECAY_MS } from '../audio/features';
import type { SoundClass } from '../ml/classes';

export interface GlyphSource {
  /** Band magnitudes, 0 to 1, low to high frequency. */
  bands: readonly number[];
  decayMs: number;
  material: SoundClass;
}

type Ctx = CanvasRenderingContext2D;
const TAU = Math.PI * 2;

/** Average the bands down to n values. */
function reduceBands(bands: readonly number[], n: number): number[] {
  return Array.from({ length: n }, (_, i) => {
    const part = bands.slice(Math.floor((i * bands.length) / n), Math.max(1, Math.floor(((i + 1) * bands.length) / n)));
    return part.reduce((a, b) => a + b, 0) / Math.max(1, part.length);
  });
}

/** Seed derived from the sound itself, so the same audio always draws the same glyph. */
export function glyphSeed(g: GlyphSource): number {
  let h = 2166136261 ^ Math.round(g.decayMs);
  for (const b of g.bands) h = Math.imul(h ^ Math.round(b * 1000), 16777619);
  return h >>> 0;
}

/** Sharp crystalline spikes with facet lines. */
function glass(c: Ctx, bands: readonly number[], r: number, echoes: number): void {
  const n = bands.length;
  for (let e = 0; e < echoes; e++) {
    const s = 1 - e * 0.17;
    c.globalAlpha = 1 - e * 0.28;
    c.beginPath();
    bands.forEach((b, i) => {
      const tip = r * s * (0.3 + 0.7 * b ** 1.6);
      const a = (i / n) * TAU;
      const half = ((i + 0.5) / n) * TAU;
      c.lineTo(Math.sin(a) * tip, -Math.cos(a) * tip);
      c.lineTo(Math.sin(half) * r * s * 0.27, -Math.cos(half) * r * s * 0.27);
    });
    c.closePath();
    c.lineJoin = 'miter';
    c.stroke();
  }
  c.globalAlpha = 0.45;
  c.beginPath();
  bands.forEach((b, i) => {
    if (b < 0.6) return;
    const a = (i / n) * TAU;
    const tip = r * (0.3 + 0.7 * b ** 1.6);
    c.moveTo(0, 0);
    c.lineTo(Math.sin(a) * tip, -Math.cos(a) * tip);
  });
  c.stroke();
}

/** Concentric rings whose weight follows the spectrum around the circle. */
function metal(c: Ctx, bands: readonly number[], r: number, echoes: number, line: number): void {
  const rings = 3 + echoes;
  const n = bands.length;
  for (let k = 0; k < rings; k++) {
    const radius = r * (0.22 + (0.78 * (k + 1)) / rings);
    for (let i = 0; i < n; i++) {
      const b = bands[(i + k * 3) % n]!;
      c.globalAlpha = 0.18 + 0.82 * b ** 2;
      c.lineWidth = line * (0.5 + 2.2 * b ** 2);
      c.beginPath();
      c.arc(0, 0, Math.max(0, radius - line * 1.5), (i / n) * TAU - TAU / 4, ((i + 1.04) / n) * TAU - TAU / 4);
      c.stroke();
    }
  }
}

/** Soft bulbous lobes. */
function plastic(c: Ctx, bands: readonly number[], r: number, echoes: number): void {
  const lobes = reduceBands(bands, 9);
  const top = Math.max(...lobes, 0.01);
  for (let e = 0; e < Math.min(3, echoes + 1); e++) {
    const s = 1 - e * 0.28;
    c.beginPath();
    for (let i = 0; i <= 180; i++) {
      const p = (i / 180) * lobes.length;
      const j = Math.floor(p) % lobes.length;
      const bump = Math.sin((p % 1) * Math.PI) ** 0.7;
      const radius = r * s * (0.42 + 0.58 * bump * (0.35 + (0.65 * lobes[j]!) / top));
      const a = (p / lobes.length) * TAU;
      c.lineTo(Math.sin(a) * radius, -Math.cos(a) * radius);
    }
    c.closePath();
    c.globalAlpha = 0.16;
    c.fill();
    c.globalAlpha = 1 - e * 0.3;
    c.lineJoin = 'round';
    c.stroke();
  }
}

/** Fibrous hatching: short strokes scattered across the disc, denser where the sound was. */
function paper(c: Ctx, bands: readonly number[], r: number, rand: () => number): void {
  c.lineCap = 'round';
  const n = bands.length;
  for (let i = 0; i < n * 5; i++) {
    const b = bands[i % n]!;
    const a = ((i % n) / n) * TAU + (rand() - 0.5) * 0.25;
    const at = r * (0.12 + rand() * 0.8 * (0.35 + 0.65 * b));
    const tilt = a + Math.PI / 2 + (rand() - 0.5) * 1.5;
    const half = r * (0.04 + 0.11 * b);
    const x = Math.sin(a) * at;
    const y = -Math.cos(a) * at;
    c.globalAlpha = 0.25 + 0.7 * b * rand();
    c.beginPath();
    c.moveTo(x - Math.sin(tilt) * half, y + Math.cos(tilt) * half);
    c.lineTo(x + Math.sin(tilt) * half, y - Math.cos(tilt) * half);
    c.stroke();
  }
}

/** A ring of dots: heard, but not named. */
function unknown(c: Ctx, bands: readonly number[], r: number, line: number): void {
  bands.forEach((b, i) => {
    const a = (i / bands.length) * TAU;
    const radius = r * (0.45 + 0.5 * b);
    c.globalAlpha = 0.4 + 0.6 * b;
    c.beginPath();
    c.arc(Math.sin(a) * radius, -Math.cos(a) * radius, line * 0.9, 0, TAU);
    c.fill();
  });
}

/**
 * Draw a sound glyph centred at (x, y). Angle is frequency (low at 12 o'clock, clockwise), radius is
 * magnitude, and longer decays add echo outlines. Base shape depends on the material, so the four
 * stay distinguishable without colour.
 */
export function drawGlyph(
  c: Ctx,
  g: GlyphSource,
  x: number,
  y: number,
  size: number,
  color: string,
  progress = 1,
): void {
  const r = (size / 2) * 0.94 * progress;
  if (r < 0.5 || g.bands.length === 0) return;
  const small = size < 64;
  const bands = small ? reduceBands(g.bands, 24) : g.bands;
  const line = Math.max(small ? 1 : 1.1, size / 170);
  const echoes = Math.max(
    1,
    Math.min(3, Math.round(1 + (3 * Math.log2(Math.max(1, g.decayMs / 25))) / Math.log2(MAX_DECAY_MS / 25))),
  );
  c.save();
  c.translate(x, y);
  c.strokeStyle = color;
  c.fillStyle = color;
  c.lineWidth = line;
  if (g.material === 'glass') glass(c, bands, r, small ? 1 : echoes);
  else if (g.material === 'metal') metal(c, bands, r, small ? 0 : echoes, line);
  else if (g.material === 'plastic') plastic(c, bands, r, small ? 0 : echoes);
  else if (g.material === 'paper') paper(c, bands, r, prng(glyphSeed(g)));
  else unknown(c, bands, r, line);
  c.restore();
}
