import { create } from 'zustand';
import type { Bin, Verdict } from '../rules/types';
import { db, newId, putAll, type BinEvent } from './db';
import { demoEvents, loadSampleIndex } from './demo';
import type { Heard } from './runtime';

interface Events {
  loaded: boolean;
  events: BinEvent[];
}

/** In-memory mirror of the event log. */
export const useEvents = create<Events>()(() => ({ loaded: false, events: [] }));

/** Read the log from IndexedDB. */
export async function loadEvents(): Promise<void> {
  useEvents.setState({ loaded: true, events: await (await db()).getAll('events') });
}

/** Log one judged detection. Background noise is not an event. */
export async function logEvent(d: Heard, verdict: Verdict, bin: Bin, silent: boolean): Promise<void> {
  if (verdict.kind === 'ignored' || !d.decision) return;
  const event: BinEvent = {
    id: newId(),
    at: d.at,
    material: verdict.kind === 'unsure' ? null : verdict.material,
    confidence: d.decision.confidence,
    bin: bin.name,
    verdict: verdict.kind,
    goesIn: verdict.kind === 'wrong' ? verdict.goesIn : null,
    latencyMs: d.latencyMs,
    features: d.features,
    bands: d.bands,
    decayMs: d.fingerprint.decayMs,
    silent,
    demo: false,
  };
  await (await db()).put('events', event);
  useEvents.setState((s) => ({ events: [...s.events, event] }));
}

/** Delete demo events only. Real events are untouched. */
export async function clearDemo(): Promise<void> {
  const d = await db();
  const tx = d.transaction('events', 'readwrite');
  for (const e of await tx.store.getAll()) if (e.demo) void tx.store.delete(e.id);
  await tx.done;
  await loadEvents();
}

/** Replace any demo events with a fresh demo fortnight. */
export async function loadDemo(): Promise<void> {
  const samples = await loadSampleIndex();
  await clearDemo();
  await putAll('events', demoEvents(samples));
  await loadEvents();
}
