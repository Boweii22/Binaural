import { create } from 'zustand';
import type { SoundClass } from '../ml/classes';
import type { EpochLog } from '../ml/head';
import type { Point } from '../viz/charts';
import { MlClient } from '../workers/client';
import { db, getKv, setKv, type Clip } from './db';
import { saveHead } from './runtime';

interface LabState {
  clips: Clip[];
  loaded: boolean;
  points: Point[];
  phase: 'idle' | 'loading' | 'embed' | 'train' | 'evaluate' | 'done' | 'failed';
  progress: { done: number; total: number };
  logs: EpochLog[];
  message: string | null;
}

/** Lab state lives outside the screen, so a training run survives navigation. */
export const useLab = create<LabState>()(() => ({
  clips: [],
  loaded: false,
  points: [],
  phase: 'idle',
  progress: { done: 0, total: 0 },
  logs: [],
  message: null,
}));
const set = useLab.setState;

/** Read clips and the last scatter from IndexedDB. */
export async function loadLab(): Promise<void> {
  const clips = await (await db()).getAll('clips');
  set({ clips: clips.sort((a, b) => b.at - a.at), loaded: true, points: (await getKv<Point[]>('points')) ?? [] });
}

export async function addClip(clip: Clip): Promise<void> {
  await (await db()).put('clips', clip);
  set((s) => ({ clips: [clip, ...s.clips] }));
}

export async function removeClip(id: string): Promise<void> {
  await (await db()).delete('clips', id);
  set((s) => ({ clips: s.clips.filter((c) => c.id !== id) }));
}

export async function relabelClip(clip: Clip, label: SoundClass): Promise<void> {
  const next = { ...clip, label };
  await (await db()).put('clips', next);
  set((s) => ({ clips: s.clips.map((c) => (c.id === clip.id ? next : c)) }));
}

let worker: MlClient | null = null;

/** Train and evaluate in a dedicated worker, so live listening is never blocked. */
export async function train(name: string, copies: number): Promise<void> {
  if (worker) return;
  worker = new MlClient();
  set({ phase: 'loading', logs: [], message: null, progress: { done: 0, total: 0 } });
  worker.on((e) => {
    if (e.event === 'progress') set({ phase: e.phase, progress: { done: e.done, total: e.total } });
    if (e.event === 'epoch') set((s) => ({ phase: 'train', logs: [...s.logs, e.log] }));
  });
  try {
    await worker.call('init', { base: new URL('.', document.baseURI).href });
    const clips = useLab.getState().clips.map(({ id, label, session, pcm }) => ({ id, label, session, pcm }));
    const result = await worker.call('train', { clips, copies, name, evaluate: true });
    await saveHead(result.head);
    await setKv('points', result.points);
    set({ phase: 'done', points: result.points, message: result.evaluationSkipped });
  } catch (e) {
    set({ phase: 'failed', message: e instanceof Error ? e.message : String(e) });
  } finally {
    worker.dispose();
    worker = null;
  }
}

/** Abandon a running training job. */
export function cancelTraining(): void {
  worker?.dispose();
}
