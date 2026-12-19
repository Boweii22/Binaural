import { describe, expect, it } from 'vitest';
import { binFor, judge, presetProblem, PRESETS } from '../src/rules/engine';
import type { BinEvent } from '../src/store/db';
import { demoEvents } from '../src/store/demo';
import { addDays, dashboard, pilot, startOfWeek } from '../src/store/stats';
import { glyphSeed } from '../src/viz/glyph';

const [separate, mixed, , four] = PRESETS as [
  (typeof PRESETS)[0],
  (typeof PRESETS)[0],
  (typeof PRESETS)[0],
  (typeof PRESETS)[0],
];
const sure = (label: 'glass' | 'metal' | 'plastic' | 'paper' | 'background') => ({ label, unsure: false });

describe('rules engine', () => {
  it('ships complete presets', () => {
    expect(PRESETS).toHaveLength(4);
    for (const p of PRESETS) expect(presetProblem(p)).toBeNull();
  });

  it('sends glass to the glass box where it is collected separately', () => {
    const v = judge(sure('glass'), binFor(separate, 'mixed'), separate);
    expect(v).toMatchObject({ kind: 'wrong', goesIn: 'Glass box', bin: 'Mixed recycling' });
    expect(judge(sure('glass'), binFor(mixed, 'mixed'), mixed).kind).toBe('correct');
    expect(judge(sure('glass'), binFor(separate, 'glass'), separate).kind).toBe('correct');
  });

  it('accepts only its own materials in a four-bin system', () => {
    const paper = binFor(four, 'paper');
    expect(paper.accepts).toEqual(['paper']);
    expect(judge(sure('metal'), paper, four)).toMatchObject({ kind: 'wrong', goesIn: 'Plastic & metal bin' });
  });

  it('flags recyclables in general waste', () => {
    for (const p of PRESETS) expect(judge(sure('metal'), binFor(p, 'general'), p).kind).toBe('wrong');
  });

  it('never judges an unsure result, and ignores background', () => {
    const bin = binFor(separate, 'mixed');
    expect(judge({ label: 'glass', unsure: true }, bin, separate)).toEqual({ kind: 'unsure' });
    expect(judge(sure('background'), bin, separate)).toEqual({ kind: 'ignored' });
  });

  it('never tells you to use the bin you just used', () => {
    const picky = { type: 'custom' as const, name: 'Mixed recycling', accepts: [] };
    expect(judge(sure('paper'), picky, separate)).toMatchObject({ kind: 'wrong', goesIn: 'another bin' });
  });

  it('spots incomplete edits', () => {
    const broken = structuredClone(separate);
    broken.materials.paper.instruction = ' ';
    expect(presetProblem(broken)).toContain('paper');
  });
});

const NOW = new Date(2026, 5, 18, 20).getTime(); // a Thursday
const event = (day: number, verdict: BinEvent['verdict'], extra: Partial<BinEvent> = {}): BinEvent => ({
  id: `${day}-${verdict}-${JSON.stringify(extra)}`,
  at: addDays(NOW, day) + 3_600_000,
  material: verdict === 'unsure' ? null : 'glass',
  confidence: 0.9,
  bin: 'Mixed recycling',
  verdict,
  goesIn: verdict === 'wrong' ? 'Glass box' : null,
  latencyMs: 50,
  features: new Float32Array(0),
  bands: [],
  decayMs: 100,
  silent: false,
  demo: false,
  ...extra,
});

describe('dashboard', () => {
  it('starts weeks on Monday', () => {
    expect(new Date(startOfWeek(NOW)).getDay()).toBe(1);
    expect(startOfWeek(new Date(2026, 5, 21, 23).getTime())).toBe(startOfWeek(NOW)); // Sunday
  });

  it('computes the rate from classified items only, and compares weeks', () => {
    const d = dashboard(
      [
        event(0, 'correct'),
        event(0, 'wrong'),
        event(-1, 'correct'),
        event(-1, 'correct', { id: 'x' }),
        event(0, 'unsure'),
        event(-7, 'wrong'),
      ],
      NOW,
    );
    expect(d.week).toEqual({ wrong: 1, classified: 4, rate: 0.25 });
    expect(d.lastWeek.rate).toBe(1);
    expect(d.unsureShare).toBeCloseTo(0.2);
    expect(d.mistake).toMatchObject({ material: 'glass', count: 1, goesIn: 'Glass box' });
    expect(d.days.reduce((a, x) => a + x.total, 0)).toBe(4);
  });

  it('reports no rate rather than zero when nothing happened', () => {
    expect(dashboard([], NOW).week.rate).toBeNull();
  });

  it('counts clean days, skipping unused ones, until the last mistake', () => {
    expect(
      dashboard([event(0, 'correct'), event(-2, 'correct'), event(-3, 'wrong'), event(-4, 'correct')], NOW).streak,
    ).toBe(2);
    expect(dashboard([event(0, 'wrong'), event(-1, 'correct')], NOW).streak).toBe(0);
  });

  it('does not credit silent mode with keeping items out', () => {
    expect(dashboard([event(0, 'wrong', { silent: true }), event(0, 'wrong')], NOW).flagged).toBe(1);
  });

  it('splits the pilot into its two halves', () => {
    const p = pilot([event(-10, 'wrong', { silent: true }), event(0, 'correct')]);
    expect(p.baseline.rate).toBe(1);
    expect(p.alerts.rate).toBe(0);
  });
});

describe('demo data', () => {
  const samples = (['glass', 'metal', 'plastic', 'paper'] as const).map((label) => ({
    file: '',
    label,
    recording: '',
    bands: [1],
    decayMs: 50,
  }));
  it('is always flagged, never in the future, and repeatable', () => {
    const a = demoEvents(samples, NOW);
    expect(a.length).toBeGreaterThan(20);
    expect(a.every((e) => e.demo && e.at <= NOW)).toBe(true);
    expect(demoEvents(samples, NOW)).toEqual(a);
  });
});

it('glyph seeds depend on the sound and nothing else', () => {
  const g = { bands: [0.1, 0.9, 0.4], decayMs: 120, material: 'paper' as const };
  expect(glyphSeed(g)).toBe(glyphSeed({ ...g, bands: [...g.bands] }));
  expect(glyphSeed(g)).not.toBe(glyphSeed({ ...g, bands: [0.1, 0.9, 0.41] }));
});
