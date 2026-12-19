import type { Fingerprint } from '../audio/features';
import type { Head } from './bundle';
import type { SoundClass } from './classes';
import type { EpochLog } from './head';
import type { Prototype } from './knn';
import type { CalibrationReport, Decision, LabelledClip } from './pipeline';
import type { HeardClass } from './yamnet';

export type Backend = 'webgl' | 'wasm' | 'cpu';

/** Everything known about one impact. Never contains audio unless `keepClip` was asked for. */
export interface Detection {
  at: number;
  /** Null when no model and no calibration exist yet. */
  decision: Decision | null;
  /** AudioSet class that made the sanity gate reject this sound, if any. */
  rejected: string | null;
  heard: HeardClass[];
  fingerprint: Fingerprint;
  bands: number[];
  features: Float32Array;
  /** Analysis time: from the last sample of the 1 s clip to the decision. */
  latencyMs: number;
  clip?: Float32Array;
}

export interface AnalysisConfig {
  /** Onset threshold multiplier k. */
  k: number;
  threshold: number;
  alpha: number;
  /** Return the prepared clip with each detection. Only the Lab sets this. */
  keepClip: boolean;
}

export interface Trace {
  samples: Float32Array;
  sampleRate: number;
  onsetSample: number;
  flux: number[];
  threshold: number[];
  clip: Float32Array;
  embedding: Float32Array;
  detection: Detection;
}

export interface TrainResult {
  head: Head;
  points: { id: string; label: SoundClass; x: number; y: number }[];
  evaluationSkipped: string | null;
}

/** Request name -> [payload, response]. */
export interface Api {
  init: [{ base: string }, { backend: Backend; fellBack: boolean }];
  configure: [AnalysisConfig, void];
  setHead: [{ head: Head | null }, void];
  setPrototypes: [{ prototypes: Prototype[] }, void];
  attach: [{ port: MessagePort; sampleRate: number }, void];
  setActive: [{ active: boolean }, void];
  /** Features of the most recent second of live audio, for background calibration. */
  captureNow: [Record<string, never>, { features: Float32Array; clip: Float32Array | null }];
  calibrationReport: [{ prototypes: Prototype[]; alpha: number }, CalibrationReport];
  trace: [{ samples: Float32Array; sampleRate: number }, Trace];
  train: [{ clips: LabelledClip[]; copies: number; name: string; evaluate: boolean }, TrainResult];
  tensors: [Record<string, never>, number | null];
}

export type WorkerEvent =
  | { event: 'onset'; at: number }
  | { event: 'detection'; detection: Detection }
  | { event: 'error'; message: string }
  | { event: 'progress'; phase: 'embed' | 'evaluate'; done: number; total: number }
  | { event: 'epoch'; log: EpochLog };

export type WorkerReply = { id: number; ok: true; result: unknown } | { id: number; ok: false; error: string };
