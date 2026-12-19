import { CLASS_NAMES, CLASSES, type SoundClass } from '../ml/classes';
import type { Evaluation } from '../ml/evaluation';
import type { EpochLog } from '../ml/head';
import { CLASS_TOKEN, rgba } from './color';

type Ctx = CanvasRenderingContext2D;
export const UI_FONT = '"Inter Tight Variable", sans-serif';
export const MONO_FONT = '"JetBrains Mono Variable", monospace';
const SMALL = `11px ${MONO_FONT}`;

/** Vertically centred canvas text in the UI face. */
export function text(
  c: Ctx,
  s: string,
  x: number,
  y: number,
  o: { align?: CanvasTextAlign; font?: string; color?: string } = {},
): void {
  c.font = o.font ?? `12px ${UI_FONT}`;
  c.textAlign = o.align ?? 'left';
  c.textBaseline = 'middle';
  c.fillStyle = o.color ?? rgba('fog');
  c.fillText(s, x, y);
}

/** Polyline in CSS pixels. */
export function line(
  c: Ctx,
  points: readonly [number, number][],
  color: string,
  width = 1.5,
  dash: number[] = [],
): void {
  c.beginPath();
  points.forEach(([x, y]) => c.lineTo(x, y));
  c.setLineDash(dash);
  c.strokeStyle = color;
  c.lineWidth = width;
  c.lineJoin = 'round';
  c.stroke();
  c.setLineDash([]);
}

/** Loss on the left half, accuracy on the right. Solid is validation, dashed is training. */
export function drawCurves(c: Ctx, w: number, h: number, logs: readonly EpochLog[]): void {
  const gap = 44;
  const pw = (w - gap * 2) / 2;
  const panel = (
    x0: number,
    title: string,
    max: number,
    train: (l: EpochLog) => number,
    val: (l: EpochLog) => number,
  ) => {
    const top = 28;
    const bottom = h - 24;
    const X = (i: number) => x0 + (logs.length < 2 ? 0 : (i / (logs.length - 1)) * pw);
    const Y = (v: number) => bottom - (Math.min(v, max) / max) * (bottom - top);
    text(c, title, x0, 10, { color: rgba('text') });
    for (const t of [0, 0.5, 1]) {
      line(
        c,
        [
          [x0, Y(t * max)],
          [x0 + pw, Y(t * max)],
        ],
        rgba('hairline'),
        1,
      );
      text(c, (t * max).toFixed(1), x0 - 6, Y(t * max), { align: 'right', font: SMALL });
    }
    if (logs.length === 0) return;
    line(
      c,
      logs.map((l, i) => [X(i), Y(train(l))]),
      rgba('fog'),
      1.25,
      [3, 3],
    );
    line(
      c,
      logs.map((l, i) => [X(i), Y(val(l))]),
      rgba('glass'),
      2,
    );
    text(c, `epoch ${logs.length}`, x0 + pw, h - 8, { align: 'right', font: SMALL });
  };
  const worst = Math.ceil(Math.max(1, ...logs.map((l) => Math.max(l.loss, l.valLoss))));
  panel(
    gap - 8,
    'Loss',
    worst,
    (l) => l.loss,
    (l) => l.valLoss,
  );
  panel(
    gap * 2 + pw - 4,
    'Accuracy',
    1,
    (l) => l.acc,
    (l) => l.valAcc,
  );
}

/** Stated confidence against measured accuracy. On the diagonal is honest. */
export function drawReliability(c: Ctx, w: number, h: number, r: Evaluation['reliability']): void {
  const left = 40;
  const bottom = h - 34;
  const top = 12;
  const right = w - 12;
  const X = (v: number) => left + v * (right - left);
  const Y = (v: number) => bottom - v * (bottom - top);
  for (const t of [0, 0.5, 1]) {
    line(
      c,
      [
        [left, Y(t)],
        [right, Y(t)],
      ],
      rgba('hairline'),
      1,
    );
    text(c, `${t * 100}%`, left - 6, Y(t), { align: 'right', font: SMALL });
    text(c, `${t * 100}%`, X(t), bottom + 12, { align: t === 0 ? 'left' : t === 1 ? 'right' : 'center', font: SMALL });
  }
  text(c, 'Stated confidence', (left + right) / 2, h - 7, { align: 'center' });
  line(
    c,
    [
      [X(0), Y(0)],
      [X(1), Y(1)],
    ],
    rgba('fog', 0.7),
    1,
    [2, 4],
  );
  const draw = (bins: Evaluation['reliability']['raw'], color: string, dash: number[], filled: boolean) => {
    const used = bins.filter((b) => b.count > 0);
    line(
      c,
      used.map((b) => [X(b.confidence), Y(b.accuracy)]),
      color,
      1.75,
      dash,
    );
    for (const b of used) {
      c.beginPath();
      c.arc(X(b.confidence), Y(b.accuracy), 2.5 + Math.min(5, Math.sqrt(b.count) / 4), 0, Math.PI * 2);
      c.fillStyle = filled ? color : rgba('graphite');
      c.strokeStyle = color;
      c.lineWidth = 1.5;
      c.fill();
      c.stroke();
    }
  };
  draw(r.raw, rgba('fog'), [4, 3], false);
  draw(r.calibrated, rgba('glass'), [], true);
}

export interface Point {
  id: string;
  label: SoundClass;
  x: number;
  y: number;
}

/** PCA scatter. Each class has its own mark as well as its own colour. */
export function drawScatter(c: Ctx, w: number, h: number, points: readonly Point[]): void {
  const pad = 14;
  const foot = 26;
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
  const r = 3.6;
  const mark = (label: SoundClass, x: number, y: number) => {
    c.strokeStyle = c.fillStyle = rgba(CLASS_TOKEN[label]);
    c.lineWidth = 1.4;
    c.beginPath();
    if (label === 'glass') {
      c.moveTo(x, y - r * 1.3);
      c.lineTo(x + r * 1.1, y + r * 0.8);
      c.lineTo(x - r * 1.1, y + r * 0.8);
      c.fill();
    } else if (label === 'metal' || label === 'plastic') {
      c.arc(x, y, r, 0, Math.PI * 2);
      if (label === 'metal') c.stroke();
      else c.fill();
    } else {
      c.moveTo(x - r, y - r);
      c.lineTo(x + r, y + r);
      if (label === 'background') {
        c.moveTo(x + r, y - r);
        c.lineTo(x - r, y + r);
      }
      c.stroke();
    }
  };
  for (const p of points) {
    const x = pad + ((p.x - x0) / (x1 - x0 || 1)) * (w - 2 * pad);
    mark(p.label, x, pad + ((p.y - y0) / (y1 - y0 || 1)) * (h - 2 * pad - foot));
  }
  const step = (w - 2 * pad) / CLASSES.length;
  CLASSES.forEach((k, i) => {
    mark(k, pad + i * step + 5, h - 10);
    text(c, CLASS_NAMES[k], pad + i * step + 14, h - 10);
  });
}

/** Confusion matrix for PNG export. On screen it is an interactive table. */
export function drawConfusion(c: Ctx, w: number, h: number, e: Evaluation): void {
  const left = 96;
  const top = 64;
  const cw = (w - left - 12) / CLASSES.length;
  const ch = (h - top - 12) / CLASSES.length;
  const heading = `Leave-one-session-out, n = ${e.predictions.length}, accuracy ${(e.accuracy * 100).toFixed(1)}%`;
  text(c, heading, 12, 16, { color: rgba('text'), font: `14px ${UI_FONT}` });
  CLASSES.forEach((k, i) => {
    text(c, CLASS_NAMES[k], left + (i + 0.5) * cw, top - 14, { align: 'center' });
    text(c, CLASS_NAMES[k], left - 10, top + (i + 0.5) * ch, { align: 'right' });
    const total = e.matrix[i]!.reduce((a, b) => a + b, 0);
    e.matrix[i]!.forEach((n, j) => {
      c.fillStyle = rgba(i === j ? 'glass' : 'wrong', 0.06 + (total ? n / total : 0) * 0.6);
      c.fillRect(left + j * cw + 1, top + i * ch + 1, cw - 2, ch - 2);
      text(c, String(n), left + (j + 0.5) * cw, top + (i + 0.5) * ch, {
        align: 'center',
        font: `16px ${MONO_FONT}`,
        color: rgba(n ? 'text' : 'fog'),
      });
    });
  });
}
