import type { Dashboard } from '../store/stats';
import { text, UI_FONT } from './charts';
import { CLASS_TOKEN, rgba } from './color';
import { drawGlyph } from './glyph';

export const CARD = { w: 540, h: 675 };
const SERIF = '"Instrument Serif", Georgia, serif';

/** "Your bin this week": the week's sounds as a mosaic, with the rate underneath. */
export function drawWeekCard(c: CanvasRenderingContext2D, w: number, h: number, d: Dashboard, isDemo: boolean): void {
  const pad = w * 0.07;
  text(c, 'Your bin this week', pad, pad + 14, { font: `34px ${SERIF}`, color: rgba('text') });
  const items = d.weekEvents.slice(-63);
  const top = pad + 54;
  const area = { w: w - 2 * pad, h: h * 0.56 };
  const cols = Math.max(4, Math.ceil(Math.sqrt((Math.max(1, items.length) * area.w) / area.h)));
  const rows = Math.ceil(items.length / cols);
  const cell = Math.min(area.w / cols, area.h / Math.max(1, rows));
  items.forEach((e, i) => {
    const x = pad + ((i % cols) + 0.5) * (area.w / cols);
    const y = top + (Math.floor(i / cols) + 0.5) * cell;
    const material = e.material ?? 'background';
    drawGlyph(c, { bands: e.bands, decayMs: e.decayMs, material }, x, y, cell * 0.92, rgba(CLASS_TOKEN[material]));
  });
  const y = h - pad - 78;
  const rate = d.week.rate === null ? 'No items yet' : `${Math.round((1 - d.week.rate) * 100)}% in the right bin`;
  text(c, rate, pad, y, { font: `46px ${SERIF}`, color: rgba('text') });
  text(c, `${d.week.classified} items heard. No sound was recorded.`, pad, y + 38, { font: `15px ${UI_FONT}` });
  text(c, 'Binaural', w - pad, h - pad, { align: 'right', font: `20px ${SERIF}`, color: rgba('text') });
  if (isDemo) text(c, 'DEMO DATA', pad, h - pad, { font: `600 13px ${UI_FONT}`, color: rgba('wrong') });
}
