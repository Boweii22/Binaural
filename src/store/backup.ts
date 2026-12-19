import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate';
import { MODEL_RATE, resample } from '../audio/resample';
import { decodeWav, encodeWav } from '../audio/wav';
import { fromBase64, toBase64 } from '../ml/bundle';
import { isSoundClass } from '../ml/classes';
import type { Prototype } from '../ml/knn';
import { db, getKv, newId, putAll, setKv, type BinEvent, type Clip } from './db';
import { useSettings, type Settings } from './settings';

interface LabelEntry {
  file: string;
  id: string;
  label: string;
  session: string;
  at: number;
}

type Files = Record<string, Uint8Array>;
type Packed<T> = Omit<T, 'features'> & { features: string };

/** WAV files plus labels.json. */
function datasetFiles(clips: readonly Clip[]): Files {
  const files: Files = {};
  const labels: LabelEntry[] = clips.map((c) => {
    const file = `clips/${c.label}/${c.id}.wav`;
    files[file] = encodeWav(c.pcm, MODEL_RATE);
    return { file, id: c.id, label: c.label, session: c.session, at: c.at };
  });
  files['labels.json'] = strToU8(JSON.stringify(labels, null, 1));
  return files;
}

function readDataset(files: Files): Clip[] {
  const raw = files['labels.json'];
  if (!raw) throw new Error('This zip has no labels.json');
  const labels = JSON.parse(strFromU8(raw)) as LabelEntry[];
  return labels.map((l) => {
    const wav = files[l.file];
    if (!wav || !isSoundClass(l.label)) {
      throw new Error(`labels.json mentions ${l.file}, which is missing or mislabelled`);
    }
    const { samples, sampleRate } = decodeWav(wav);
    const pcm = new Float32Array(MODEL_RATE);
    pcm.set(resample(samples, sampleRate, MODEL_RATE).subarray(0, MODEL_RATE));
    return {
      id: String(l.id || newId()),
      label: l.label,
      session: String(l.session || 'imported'),
      at: Number(l.at) || Date.now(),
      pcm,
    };
  });
}

const zip = (files: Files) =>
  new Blob([zipSync(files, { level: 6 }) as Uint8Array<ArrayBuffer>], { type: 'application/zip' });

async function unzip(file: Blob): Promise<Files> {
  try {
    return unzipSync(new Uint8Array(await file.arrayBuffer()));
  } catch {
    throw new Error('This file is not a readable zip');
  }
}

/** Dataset zip for the repository or another device. */
export const exportDataset = (clips: readonly Clip[]) => zip(datasetFiles(clips));

/** Add a dataset zip to the Lab. Returns how many clips were read. */
export async function importDataset(file: Blob): Promise<number> {
  const clips = readDataset(await unzip(file));
  await putAll('clips', clips);
  return clips.length;
}

/** Everything Binaural stores: events, clips, model, calibration and settings. */
export async function exportAll(): Promise<Blob> {
  const d = await db();
  const events = await d.getAll('events');
  const prototypes = (await getKv<Prototype[]>('prototypes')) ?? [];
  const backup = {
    format: 'binaural-backup',
    version: 1,
    settings: useSettings.getState(), // JSON.stringify drops the store's functions
    head: (await getKv<string>('head')) ?? null,
    prototypes: prototypes.map((p) => ({ ...p, features: toBase64(p.features) })),
    events: events.map((e) => ({ ...e, features: toBase64(e.features) })),
  };
  return zip({ ...datasetFiles(await d.getAll('clips')), 'binaural.json': strToU8(JSON.stringify(backup)) });
}

/** Restore a backup made by {@link exportAll}. Existing rows with the same id are replaced. */
export async function importAll(file: Blob): Promise<void> {
  const files = await unzip(file);
  const raw = files['binaural.json'];
  if (!raw) throw new Error('This is not a Binaural backup');
  const j = JSON.parse(strFromU8(raw)) as {
    format: string;
    settings: Partial<Settings>;
    head: string | null;
    prototypes: Packed<Prototype>[];
    events: Packed<BinEvent>[];
  };
  if (j.format !== 'binaural-backup') throw new Error('This is not a Binaural backup');
  const events = j.events.map((e) => ({ ...e, features: fromBase64(e.features) }));
  const prototypes = j.prototypes.map((p) => ({ ...p, features: fromBase64(p.features) }));
  const clips = readDataset(files);
  await putAll('events', events);
  await putAll('clips', clips);
  await setKv('prototypes', prototypes);
  if (j.head) await setKv('head', j.head);
  useSettings.getState().set(j.settings);
}
