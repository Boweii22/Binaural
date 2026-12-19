import { create } from 'zustand';
import { AudioEngine, MicError, type MicProblem } from '../audio/engine';
import { decodeHead, encodeHead, type Head } from '../ml/bundle';
import type { Prototype } from '../ml/knn';
import type { Backend, Detection } from '../ml/types';
import { MlClient } from '../workers/client';
import { deleteKv, getKv, newId, setKv } from './db';
import { sensitivityToK, useSettings } from './settings';

export interface Heard extends Detection {
  id: string;
  source: 'mic' | 'sample';
}

interface Live {
  model: 'loading' | 'ready' | 'failed';
  modelError: string | null;
  backend: Backend | null;
  slowBackend: boolean;
  head: Head | null;
  headOrigin: 'bundled' | 'own' | null;
  prototypes: Prototype[];
  mic: 'off' | 'starting' | 'on';
  micProblem: MicProblem | null;
  /** False while the OS has suspended audio although we are supposed to be listening. */
  audioRunning: boolean;
  /** Wall-clock time of the last impact, before it has been analysed. */
  onsetAt: number | null;
  analysing: boolean;
  samplePlaying: string | null;
  latest: Heard | null;
  history: Heard[];
}

export const useLive = create<Live>()(() => ({
  model: 'loading',
  modelError: null,
  backend: null,
  slowBackend: false,
  head: null,
  headOrigin: null,
  prototypes: [],
  mic: 'off',
  micProblem: null,
  audioRunning: true,
  onsetAt: null,
  analysing: false,
  samplePlaying: null,
  latest: null,
  history: [],
}));

const set = useLive.setState;
const client = new MlClient();
export const engine = new AudioEngine((port, sampleRate) => client.call('attach', { port, sampleRate }, [port]));

const listeners = new Set<(d: Heard) => void>();
/** Subscribe to finished detections. Returns the unsubscribe function. */
export function onDetection(l: (d: Heard) => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

let keepClip = false;
let muted = false;

/** Push current settings to the worker. */
function configure(): void {
  const s = useSettings.getState();
  void client.call('configure', { k: sensitivityToK(s.sensitivity), threshold: s.threshold, alpha: s.alpha, keepClip });
}

/** Ask the worker to return prepared clips (Lab only). */
export function setKeepClip(v: boolean): void {
  keepClip = v;
  configure();
}

/** Ignore detections while the app itself is making noise. */
export async function whileMuted(work: () => Promise<void>): Promise<void> {
  muted = true;
  try {
    await work();
  } finally {
    setTimeout(() => (muted = false), 400);
  }
}

client.on((e) => {
  if (e.event === 'onset') {
    if (!muted) set({ onsetAt: e.at, analysing: true });
  } else if (e.event === 'detection') {
    set({ analysing: false });
    if (muted) return;
    const heard: Heard = { ...e.detection, id: newId(), source: useLive.getState().samplePlaying ? 'sample' : 'mic' };
    set((s) => ({ latest: heard, history: [...s.history, heard].slice(-20) }));
    listeners.forEach((l) => l(heard));
  } else if (e.event === 'error') set({ analysing: false, modelError: e.message });
});

engine.onRunning = (running) => set({ audioRunning: running });
engine.onMicLost = () => set({ mic: 'off', micProblem: 'missing' });

/** Load YAMNet, warm it up, then load the user's head or the bundled one. */
export async function boot(): Promise<void> {
  set({ model: 'loading', modelError: null });
  try {
    const [{ backend, fellBack }] = await Promise.all([
      client.call('init', { base: new URL('.', document.baseURI).href }),
      loadHead(),
      loadPrototypes(),
    ]);
    configure();
    set({ model: 'ready', backend, slowBackend: fellBack });
    await client.call('setActive', { active: useLive.getState().mic === 'on' });
  } catch (e) {
    set({ model: 'failed', modelError: e instanceof Error ? e.message : String(e) });
  }
}

async function activateHead(head: Head | null, origin: Live['headOrigin']): Promise<void> {
  await client.call('setHead', { head });
  set({ head, headOrigin: head ? origin : null });
}

async function loadHead(): Promise<void> {
  const own = await getKv<string>('head').catch(() => undefined);
  if (own) return activateHead(decodeHead(own), 'own');
  const r = await fetch(new URL('models/head/default.binaural', document.baseURI));
  // Dev servers answer missing files with index.html, so check the content too.
  const text = r.ok ? await r.text() : '';
  await activateHead(text.startsWith('{') ? decodeHead(text) : null, 'bundled');
}

async function loadPrototypes(): Promise<void> {
  const prototypes = (await getKv<Prototype[]>('prototypes').catch(() => undefined)) ?? [];
  await client.call('setPrototypes', { prototypes });
  set({ prototypes });
}

/** Store and activate a head trained or imported by the user. */
export async function saveHead(head: Head): Promise<void> {
  await setKv('head', encodeHead(head));
  await activateHead(head, 'own');
}

/** Forget the user's head and go back to the bundled one. */
export async function restoreBundledHead(): Promise<void> {
  await deleteKv('head');
  await loadHead();
}

/** Store and activate calibration prototypes. */
export async function savePrototypes(prototypes: Prototype[]): Promise<void> {
  await setKv('prototypes', prototypes);
  await client.call('setPrototypes', { prototypes });
  set({ prototypes });
}

/** Start listening. Returns false, with `micProblem` set, if the browser says no. */
export async function startListening(): Promise<boolean> {
  set({ mic: 'starting', micProblem: null });
  try {
    await engine.startMic();
    await client.call('setActive', { active: true });
    set({ mic: 'on', audioRunning: engine.ctx?.state === 'running' });
    return true;
  } catch (e) {
    set({ mic: 'off', micProblem: e instanceof MicError ? e.problem : 'missing' });
    return false;
  }
}

/** Release the microphone. */
export function stopListening(): void {
  engine.stopMic();
  void client.call('setActive', { active: false });
  set({ mic: 'off', analysing: false });
}

/** Run one recorded sample through the live pipeline and wait for its result. */
export async function playSample(file: string): Promise<void> {
  if (useLive.getState().samplePlaying) return;
  set({ samplePlaying: file });
  const wasOn = useLive.getState().mic === 'on';
  try {
    await engine.ensure();
    const wav = await (await fetch(new URL(`samples/${file}`, document.baseURI))).arrayBuffer();
    await client.call('setActive', { active: true });
    let off = () => {};
    const result = new Promise<void>((resolve) => {
      off = onDetection(() => resolve());
      setTimeout(resolve, 4000);
    });
    await engine.playSample(wav);
    await result;
    off();
  } finally {
    if (!wasOn) await client.call('setActive', { active: false });
    set({ samplePlaying: null, analysing: false });
  }
}

export const trace = (samples: Float32Array, sampleRate: number) => client.call('trace', { samples, sampleRate });
export const captureNow = () => client.call('captureNow', {});
export const calibrationReport = (prototypes: Prototype[], alpha: number) =>
  client.call('calibrationReport', { prototypes, alpha });

useSettings.subscribe(configure);

if (import.meta.env.DEV) {
  // Tensor-leak check: the count must be flat between detections.
  let baseline = 0;
  onDetection(() => {
    void client.call('tensors', {}).then((n) => {
      if (n === null) return;
      if (baseline && n > baseline) console.warn(`Tensor leak: ${baseline} -> ${n}`);
      baseline ||= n;
    });
  });
}
