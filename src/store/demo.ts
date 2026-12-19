import { prng } from '../audio/dsp';
import type { Material } from '../ml/classes';
import { binFor, judge, PRESETS } from '../rules/engine';
import type { BinEvent } from './db';
import { addDays, startOfWeek } from './stats';

export interface SampleInfo {
  file: string;
  label: Material;
  recording: string;
  bands: number[];
  decayMs: number;
}

/** The recorded samples shipped in public/samples. */
export async function loadSampleIndex(): Promise<SampleInfo[]> {
  const r = await fetch(new URL('samples/index.json', document.baseURI));
  // Dev servers answer missing files with index.html, so check the content too.
  const text = r.ok ? await r.text() : '';
  if (!text.startsWith('[')) throw new Error('The recorded samples are missing from this build');
  return JSON.parse(text) as SampleInfo[];
}

/**
 * Two invented weeks of events, every one flagged `demo`. Verdicts still come from the real rules
 * engine and glyphs from the real recorded samples; only the household is fictional.
 */
export function demoEvents(samples: readonly SampleInfo[], now = Date.now()): BinEvent[] {
  const rand = prng(42);
  const preset = PRESETS[0]!;
  const bin = binFor(preset, 'mixed');
  const events: BinEvent[] = [];
  const monday = startOfWeek(now);
  for (let day = -7; day < 7; day++) {
    const items = 5 + Math.floor(rand() * 6);
    for (let i = 0; i < items; i++) {
      const at = addDays(monday, day) + (7 + rand() * 15) * 3_600_000;
      const r = rand();
      const glassShare = day < 0 ? 0.22 : 0.09;
      const material: Material = r < glassShare ? 'glass' : r < 0.45 ? 'metal' : r < 0.75 ? 'plastic' : 'paper';
      const options = samples.filter((s) => s.label === material);
      const sample = options[Math.floor(rand() * options.length)];
      const unsure = rand() < 0.08;
      const confidence = unsure ? 0.4 + rand() * 0.18 : 0.7 + rand() * 0.28;
      const latencyMs = 40 + rand() * 40;
      if (at > now || !sample) continue;
      const verdict = judge({ label: material, unsure }, bin, preset);
      events.push({
        id: `demo-${day}-${i}`,
        at,
        material: unsure ? null : material,
        confidence,
        bin: bin.name,
        verdict: verdict.kind === 'ignored' ? 'unsure' : verdict.kind,
        goesIn: verdict.kind === 'wrong' ? verdict.goesIn : null,
        latencyMs,
        features: new Float32Array(0),
        bands: sample.bands,
        decayMs: sample.decayMs,
        silent: false,
        demo: true,
      });
    }
  }
  return events;
}
