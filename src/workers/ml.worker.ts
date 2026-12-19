/// <reference lib="webworker" />
import * as tf from '@tensorflow/tfjs';
import { setWasmPaths } from '@tensorflow/tfjs-backend-wasm';
import { fingerprint, glyphBands } from '../audio/features';
import { detectOnsets, OnsetDetector } from '../audio/onset';
import { POST_ONSET_S, PRE_ONSET_S, prepareClip } from '../audio/resample';
import { RingBuffer } from '../audio/ringBuffer';
import type { Head } from '../ml/bundle';
import { CLASSES } from '../ml/classes';
import { leaveOneSessionOut } from '../ml/evaluation';
import { trainHead } from '../ml/head';
import type { Prototype } from '../ml/knn';
import { buildRows, calibrationReport, combineFeatures, decide } from '../ml/pipeline';
import { normalise } from '../ml/math';
import { pca2d } from '../ml/pca';
import type { AnalysisConfig, Api, Backend, Detection, WorkerEvent, WorkerReply } from '../ml/types';
import { rejectedBy, runYamnet, topScores } from '../ml/yamnet';

/**
 * The analysis worker: ring buffer, onset detection, features, inference and training.
 * Audio arrives straight from the AudioWorklet, so the main thread never carries it.
 */
declare const self: DedicatedWorkerGlobalScope;

const emit = (e: WorkerEvent) => self.postMessage(e);

let model: tf.GraphModel | null = null;
let names: string[] = [];
let head: Head | null = null;
let prototypes: Prototype[] = [];
let config: AnalysisConfig = { k: 6, threshold: 0.6, alpha: 0.6, keepClip: false };
let active = false;

let sampleRate = 48000;
let ring = new RingBuffer(sampleRate * 3);
let detector = new OnsetDetector({ sampleRate });
let pending: number[] = [];
/** Analyses in flight. Their tensors are alive on purpose, so the leak check must not count them. */
let running = 0;

async function analyse(clip: Float32Array, at: number, started: number): Promise<Detection> {
  const print = fingerprint(clip);
  running++;
  const { scores, pooled } = await runYamnet(model!, clip).finally(() => running--);
  const features = combineFeatures(pooled, print);
  const heard = topScores(scores, names);
  const rejected = rejectedBy(heard[0]);
  return {
    at,
    decision: rejected ? null : decide(features, head, prototypes, config.alpha, config.threshold),
    rejected,
    heard,
    fingerprint: print,
    bands: glyphBands(clip),
    features,
    latencyMs: performance.now() - started,
  };
}

async function finish(onset: number): Promise<void> {
  const started = performance.now();
  const raw = ring.slice(onset - Math.round(PRE_ONSET_S * sampleRate), onset + Math.round(POST_ONSET_S * sampleRate));
  const clip = prepareClip(raw, sampleRate);
  const detection = await analyse(clip, Date.now(), started);
  if (config.keepClip) detection.clip = clip;
  emit({ event: 'detection', detection });
}

function onFrame(frame: Float32Array): void {
  ring.push(frame);
  if (!active || !model) return;
  const hit = detector.push(frame);
  if (hit) {
    pending.push(hit.sample);
    emit({
      event: 'onset',
      at: performance.timeOrigin + performance.now() - ((ring.written - hit.sample) / sampleRate) * 1000,
    });
  }
  while (pending.length && ring.written >= pending[0]! + POST_ONSET_S * sampleRate) {
    finish(pending.shift()!).catch((e: unknown) => emit({ event: 'error', message: String(e) }));
  }
}

/** Median of three warm inferences on a silent clip, in ms. The first (compiling) run is discarded. */
async function benchmark(): Promise<number> {
  const silent = new Float32Array(16000);
  await runYamnet(model!, silent);
  const times: number[] = [];
  for (let i = 0; i < 3; i++) {
    const t = performance.now();
    await runYamnet(model!, silent);
    times.push(performance.now() - t);
  }
  return times.sort((a, b) => a - b)[1]!;
}

/** WebGL, then WASM, then CPU. If WebGL is slow here, WASM is timed too and the faster one wins. */
async function init(base: string): Promise<{ backend: Backend; fellBack: boolean }> {
  setWasmPaths(new URL('models/wasm/', base).href);
  if (import.meta.env.DEV) tf.env().set('DEBUG', false);
  names = (await (await fetch(new URL('models/yamnet/classes.json', base))).json()) as string[];
  let failure: unknown = null;
  let best: { backend: Backend; ms: number } | null = null;
  const load = async (backend: Backend) => {
    if (!(await tf.setBackend(backend))) throw new Error(`${backend} is unavailable`);
    await tf.ready();
    model?.dispose();
    model = await tf.loadGraphModel(new URL('models/yamnet/model.json', base).href);
  };
  for (const backend of ['webgl', 'wasm', 'cpu'] as const) {
    if (backend === 'cpu' && best) break;
    try {
      await load(backend);
      const ms = await benchmark();
      if (!best || ms < best.ms) best = { backend, ms };
      if (best.ms < 40) break;
    } catch (e) {
      failure = e;
    }
  }
  if (!best) throw new Error(`The listening model could not load. ${String(failure)}`);
  if (tf.getBackend() !== best.backend) {
    await load(best.backend);
    await benchmark();
  }
  return { backend: best.backend, fellBack: best.backend === 'cpu' };
}

type Handlers = { [K in keyof Api]: (p: Api[K][0]) => Promise<Api[K][1]> | Api[K][1] };

const handlers: Handlers = {
  init: ({ base }) => init(base),
  configure: (c) => {
    config = c;
    detector.k = c.k;
  },
  setHead: (p) => {
    head = p.head;
  },
  setPrototypes: (p) => {
    prototypes = p.prototypes;
  },
  attach: ({ port, sampleRate: sr }) => {
    sampleRate = sr;
    ring = new RingBuffer(sr * 3);
    detector = new OnsetDetector({ sampleRate: sr, k: config.k });
    pending = [];
    port.onmessage = (e: MessageEvent<Float32Array>) => onFrame(e.data);
  },
  setActive: (p) => {
    if (p.active && !active) {
      // Both count samples from their own start, so they must restart together or clips are cut from the wrong place.
      ring = new RingBuffer(sampleRate * 3);
      detector = new OnsetDetector({ sampleRate, k: config.k });
    }
    active = p.active;
    pending = [];
  },
  captureNow: async () => {
    const clip = prepareClip(ring.slice(ring.written - sampleRate, ring.written), sampleRate);
    const { features } = await analyse(clip, Date.now(), performance.now());
    return { features, clip: config.keepClip ? clip : null };
  },
  calibrationReport: (p) => calibrationReport(head, p.prototypes, p.alpha),
  trace: async ({ samples, sampleRate: sr }) => {
    const { onsets, trace } = detectOnsets(samples, { sampleRate: sr, k: config.k });
    const onset = onsets[0]?.sample;
    if (onset === undefined) throw new Error('No impact found in this recording');
    const started = performance.now();
    const raw = new Float32Array(sr);
    const from = Math.round(onset - PRE_ONSET_S * sr);
    for (let i = 0; i < raw.length; i++) raw[i] = samples[from + i] ?? 0;
    const clip = prepareClip(raw, sr);
    const detection = await analyse(clip, Date.now(), started);
    return {
      samples,
      sampleRate: sr,
      onsetSample: onset,
      flux: trace.map((t) => t.flux),
      threshold: trace.map((t) => t.threshold),
      clip,
      embedding: detection.features.slice(0, 1024),
      detection,
    };
  },
  train: async ({ clips, copies, name, evaluate }) => {
    const rows = await buildRows(
      clips,
      async (c) => (await runYamnet(model!, c)).pooled,
      copies,
      (done, total) => emit({ event: 'progress', phase: 'embed', done, total }),
    );
    const trained = await trainHead(rows, { onEpoch: (log) => emit({ event: 'epoch', log }) });
    const sessions = [...new Set(clips.map((c) => c.session))].sort();
    let evaluationSkipped: string | null = null;
    let evaluation: Head['evaluation'] = null;
    if (!evaluate) evaluationSkipped = 'Evaluation was switched off for this run.';
    else if (sessions.length < 2) evaluationSkipped = 'Evaluation needs clips from at least two sessions.';
    else {
      evaluation = await leaveOneSessionOut(rows, (done, total) =>
        emit({ event: 'progress', phase: 'evaluate', done, total }),
      );
    }
    const originals = rows.filter((r) => !r.augmented);
    const points = pca2d(originals.map((r) => normalise(r.features, trained.norm)));
    return {
      head: {
        layers: trained.layers,
        norm: trained.norm,
        temperature: trained.temperature,
        meta: {
          name,
          trainedAt: new Date().toISOString(),
          clips: clips.length,
          trainingRows: rows.length,
          sessions,
          perClass: Object.fromEntries(CLASSES.map((c) => [c, clips.filter((x) => x.label === c).length])),
          valAccuracy: trained.valAccuracy,
          valLoss: trained.valLoss,
          epochs: trained.logs.length,
          source: 'Recorded and trained on this device in the Lab',
        },
        evaluation,
      },
      points: points.map(([x, y], i) => ({ id: originals[i]!.clipId, label: CLASSES[originals[i]!.label]!, x, y })),
      evaluationSkipped,
    };
  },
  tensors: () => (running ? null : tf.memory().numTensors),
};

self.onmessage = async (e: MessageEvent<{ id: number; name: keyof Api; payload: never }>) => {
  const { id, name, payload } = e.data;
  let reply: WorkerReply;
  try {
    reply = { id, ok: true, result: await handlers[name](payload) };
  } catch (err) {
    reply = { id, ok: false, error: err instanceof Error ? err.message : String(err) };
  }
  self.postMessage(reply);
};
