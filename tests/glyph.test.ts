import { expect, it } from 'vitest';
import { CLASSES } from '../src/ml/classes';
import { drawGlyph } from '../src/viz/glyph';

/** Canvas stand-in that, like a browser, refuses a circle with a negative radius. */
function strictCanvas() {
  let drawn = 0;
  const arc = (_x: number, _y: number, radius: number) => {
    if (radius < 0) throw new Error(`negative radius ${radius}`);
    drawn++;
  };
  const stroke = () => drawn++;
  const c = new Proxy({ arc, stroke } as Record<string, unknown>, { get: (t, k) => t[k as string] ?? (() => {}) });
  return { c: c as unknown as CanvasRenderingContext2D, drawn: () => drawn };
}

it.each(CLASSES)('draws the %s glyph at every stage of its unfolding', (material) => {
  const source = { bands: Array.from({ length: 48 }, (_, i) => (i % 7) / 6), decayMs: 300, material };
  const { c, drawn } = strictCanvas();
  for (const size of [60, 130, 180, 600])
    for (let p = 0; p <= 1; p += 0.002) drawGlyph(c, source, 0, 0, size, 'white', p);
  expect(drawn()).toBeGreaterThan(0);
});
