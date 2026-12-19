import { openDB, type DBSchema } from 'idb';
import type { Material, SoundClass } from '../ml/classes';

/** One logged Bin-mode event. Holds derived numbers only, never audio. */
export interface BinEvent {
  id: string;
  at: number;
  material: Material | null;
  confidence: number;
  bin: string;
  verdict: 'correct' | 'wrong' | 'unsure';
  goesIn: string | null;
  latencyMs: number;
  features: Float32Array;
  bands: number[];
  decayMs: number;
  /** Logged while alerts were off (the pilot's baseline fortnight). */
  silent: boolean;
  demo: boolean;
}

/** One labelled Lab recording: 1 s, 16 kHz, mono. */
export interface Clip {
  id: string;
  label: SoundClass;
  session: string;
  at: number;
  pcm: Float32Array;
}

interface Schema extends DBSchema {
  events: { key: string; value: BinEvent; indexes: { at: number } };
  clips: { key: string; value: Clip };
  kv: { key: string; value: unknown };
}

const open = () =>
  openDB<Schema>('binaural', 1, {
    upgrade(db) {
      db.createObjectStore('events', { keyPath: 'id' }).createIndex('at', 'at');
      db.createObjectStore('clips', { keyPath: 'id' });
      db.createObjectStore('kv');
    },
  });

let handle: ReturnType<typeof open> | null = null;
export const db = () => (handle ??= open());

export const getKv = async <T>(key: string): Promise<T | undefined> =>
  (await (await db()).get('kv', key)) as T | undefined;
export const setKv = async (key: string, value: unknown) => void (await (await db()).put('kv', value, key));
export const deleteKv = async (key: string) => (await db()).delete('kv', key);

/** Insert or replace many rows in one transaction. */
export async function putAll<S extends 'events' | 'clips'>(
  store: S,
  rows: readonly Schema[S]['value'][],
): Promise<void> {
  const tx = (await db()).transaction(store, 'readwrite');
  for (const r of rows) void tx.store.put!(r);
  await tx.done;
}

/** Remove every stored event, clip, model and prototype. */
export async function wipe(): Promise<void> {
  const d = await db();
  await Promise.all([d.clear('events'), d.clear('clips'), d.clear('kv')]);
}

/** Sortable unique id. */
export const newId = () => `${Date.now().toString(36)}-${crypto.getRandomValues(new Uint32Array(1))[0]!.toString(36)}`;
