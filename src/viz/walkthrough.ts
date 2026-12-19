import { magnitudeSpectrum } from '../audio/dsp';
import { PHYSICAL_NAMES, physicalVector } from '../audio/features';
import { HOP } from '../audio/onset';
import { CLASS_NAMES, CLASSES } from '../ml/classes';
import type { Trace } from '../ml/types';
import { line, MONO_FONT, text, UI_FONT } from './charts';
import { CLASS_TOKEN, rgba, token } from './color';
import { drawGlyph } from './glyph';

type Ctx = CanvasRenderingContext2D;
export const STEPS = [
  'wave',
  'onset',
  'cut',
  'spectrogram',
  'embedding',
  'physical',
  'probabilities',
  'verdict',
] as const;
export type Step = (typeof STEPS)[number];

function wave(c: Ctx, x: Float32Array, x0: number, w: number, mid: number, amp: number, color: string): void {
  c.fillStyle = color;
  const n = Math.floor(w / 1.5);
  for (let i = 0; i < n; i++) {
    const a = Math.floor((i / n) * x.length);
    const b = Math.max(a + 1, Math.floor(((i + 1) / n) * x.length));
    let m = 0;
    for (let j = a; j < b; j++) m = Math.max(m, Math.abs(x[j]!));
    const h = Math.max(1, m * amp * 2);
    c.fillRect(x0 + i * 1.5, mid - h / 2, 1, h);
  }
}

let cached: { clip: Float32Array; theme: string; image: HTMLCanvasElement } | null = null;

/** Spectrogram of the prepared clip, drawn once per theme and reused while scrolling. */
function spectrogramImage(clip: Float32Array): HTMLCanvasElement {
  const theme = document.documentElement.dataset['theme'] ?? 'dark';
  if (cached?.clip === clip && cached.theme === theme) return cached.image;
  const n = 512;
  const cols = 160;
  const image = document.createElement('canvas');
  image.width = cols;
  image.height = n / 2;
  const c = image.getContext('2d')!;
  const data = c.createImageData(cols, n / 2);
  const [ink, glass, paper] = [token('ink'), token('glass'), token('text')];
  for (let x = 0; x < cols; x++) {
    const mag = magnitudeSpectrum(clip, Math.floor((x / cols) * (clip.length - n)), n);
    for (let y = 0; y < n / 2; y++) {
      const v = Math.max(0, Math.min(1, 1 + Math.log10(mag[y]! + 1e-5) / 3.6));
      const o = ((n / 2 - 1 - y) * cols + x) * 4;
      for (let k = 0; k < 3; k++) {
        data.data[o + k] =
          v < 0.7
            ? ink[k]! + ((glass[k]! - ink[k]!) * v) / 0.7
            : glass[k]! + ((paper[k]! - glass[k]!) * (v - 0.7)) / 0.3;
      }
      data.data[o + 3] = 255;
    }
  }
  c.putImageData(data, 0, 0);
  cached = { clip, theme, image };
  return image;
}

/** Draw one stage of the pipeline from a real trace. `p` runs 0 to 1 as the step scrolls by. */
export function drawStep(c: Ctx, w: number, h: number, t: Trace, step: Step, p: number): void {
  const pad = 20;
  const iw = w - 2 * pad;
  const mid = h / 2;
  const ease = 1 - (1 - Math.min(1, p * 1.6)) ** 3;
  const d = t.detection;

  if (step === 'wave') {
    c.save();
    c.beginPath();
    c.rect(pad, 0, iw * ease, h);
    c.clip();
    wave(c, t.samples, pad, iw, mid, h * 0.38, rgba('text'));
    c.restore();
    text(c, `${(t.samples.length / t.sampleRate).toFixed(2)} s of audio`, pad, h - 14);
  } else if (step === 'onset') {
    wave(c, t.samples, pad, iw, h * 0.24, h * 0.18, rgba('fog', 0.7));
    const top = Math.max(...t.flux) * 1.05;
    const y = (v: number) => h * 0.9 - Math.sqrt(Math.max(0, v) / top) * h * 0.42;
    const x = (i: number) => pad + ((i * HOP) / t.samples.length) * iw;
    line(
      c,
      t.flux.map((v, i) => [x(i), y(v)]),
      rgba('glass'),
      1.6,
    );
    const shown = Math.ceil(t.threshold.length * ease);
    line(
      c,
      t.threshold.slice(0, shown).map((v, i) => [x(i), y(v)]),
      rgba('wrong'),
      1.6,
      [5, 4],
    );
    const ox = pad + (t.onsetSample / t.samples.length) * iw;
    if (ease > t.onsetSample / t.samples.length)
      line(
        c,
        [
          [ox, 8],
          [ox, h * 0.9],
        ],
        rgba('text'),
        1,
      );
    text(c, 'spectral change', pad, h * 0.46, { color: rgba('glass') });
    text(c, 'adaptive threshold', pad + 110, h * 0.46, { color: rgba('wrong') });
  } else if (step === 'cut') {
    const from = ((t.onsetSample - 0.1 * t.sampleRate) / t.samples.length) * iw;
    const width = (t.sampleRate / t.samples.length) * iw;
    c.globalAlpha = 1 - 0.75 * ease;
    wave(c, t.samples, pad, iw, mid, h * 0.36, rgba('text'));
    c.globalAlpha = 1;
    const x0 = pad + from * (1 - ease);
    const cw = width + (iw - width) * ease;
    c.fillStyle = rgba('graphite');
    c.fillRect(x0, mid - h * 0.4, cw, h * 0.8);
    wave(c, t.clip, x0, cw, mid, h * 0.36, rgba('glass'));
    c.strokeStyle = rgba('glass');
    c.strokeRect(x0, mid - h * 0.4, cw, h * 0.8);
    text(c, '1.0 s, 16 kHz, loudest point set to 1', pad, h - 12);
  } else if (step === 'spectrogram') {
    c.imageSmoothingEnabled = true;
    const image = spectrogramImage(t.clip);
    c.drawImage(image, 0, 0, Math.max(1, image.width * ease), image.height, pad, 12, iw * ease, h - 46);
    text(c, '0 to 8 kHz, bottom to top. Time runs left to right.', pad, h - 14);
  } else if (step === 'embedding') {
    const size = Math.min(iw, h - 48);
    const cell = size / 32;
    const x0 = (w - size) / 2;
    const top = Math.max(...t.embedding, 1e-6);
    const count = Math.floor(1024 * ease);
    for (let i = 0; i < count; i++) {
      const v = t.embedding[i]! / top;
      c.fillStyle = v > 0 ? rgba('glass', 0.15 + 0.85 * v) : rgba('hairline', 0.6);
      c.fillRect(x0 + (i % 32) * cell, 10 + Math.floor(i / 32) * cell, cell - 1, cell - 1);
    }
    const active = t.embedding.filter((v) => v > 0).length;
    text(c, `1,024 values, ${active} of them active`, w / 2, h - 16, { align: 'center' });
  } else if (step === 'physical') {
    const values = physicalVector(d.fingerprint);
    const rows = values.length;
    const rh = Math.min(30, (h - 20) / rows);
    const y0 = (h - rows * rh) / 2;
    values.forEach((v, i) => {
      const a = Math.max(0, Math.min(1, ease * rows - i));
      c.globalAlpha = a;
      const y = y0 + (i + 0.5) * rh;
      text(c, PHYSICAL_NAMES[i]!, pad, y, { font: `13px ${UI_FONT}` });
      text(c, v.toFixed(2), w - pad, y, { align: 'right', font: `13px ${MONO_FONT}`, color: rgba('text') });
      line(
        c,
        [
          [pad, y + rh / 2],
          [w - pad, y + rh / 2],
        ],
        rgba('hairline'),
        1,
      );
      c.globalAlpha = 1;
    });
  } else if (step === 'probabilities') {
    const probs = d.decision?.probs;
    if (!probs) return text(c, 'No trained model on this device yet', w / 2, mid, { align: 'center' });
    const rh = Math.min(56, (h - 30) / CLASSES.length);
    const y0 = (h - rh * CLASSES.length) / 2;
    CLASSES.forEach((k, i) => {
      const y = y0 + i * rh;
      text(c, CLASS_NAMES[k], pad, y + 10, { font: `14px ${UI_FONT}`, color: rgba('text') });
      text(c, `${(probs[i]! * 100).toFixed(1)}%`, w - pad, y + 10, { align: 'right', font: `13px ${MONO_FONT}` });
      c.fillStyle = rgba('hairline');
      c.fillRect(pad, y + 24, iw, 6);
      c.fillStyle = rgba(CLASS_TOKEN[k]);
      c.fillRect(pad, y + 24, iw * probs[i]! * ease, 6);
    });
  } else {
    const label = d.decision && !d.decision.unsure ? d.decision.label : 'background';
    const size = Math.min(w, h) * 0.8;
    drawGlyph(
      c,
      { bands: d.bands, decayMs: d.fingerprint.decayMs, material: label },
      w / 2,
      mid,
      size,
      rgba(CLASS_TOKEN[label]),
      ease,
    );
  }
}
