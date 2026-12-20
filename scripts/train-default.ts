/**
 * Trains the bundled head from data/raw with exactly the code the app runs, evaluates it
 * leave-one-session-out, and cuts the recorded samples from recordings that are then excluded
 * from the final training. Run with `npm run train-default` after `npm run fetch-dataset`.
 * If `npm run fetch-freesound` was run too, its clips join the training of every fold but are never
 * tested on, so the score stays a score on phone recordings of dropped items.
 *
 * The head is written to data/candidate.binaural. Copy it over public/models/head/default.binaural
 * if it beats the one there.
 *
 * The parent process cuts the clips. Child processes share the embedding, then each trains one
 * fold. Intermediate files live in data/cache.
 */
import * as tf from '@tensorflow/tfjs';
import { setWasmPaths } from '@tensorflow/tfjs-backend-wasm';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { deserialize, serialize } from 'node:v8';
import { prng, rms } from '../src/audio/dsp';
import { fingerprint, glyphBands } from '../src/audio/features';
import { detectOnsets } from '../src/audio/onset';
import { CLIP_SAMPLES, MODEL_RATE, peakNormalise, PRE_ONSET_S } from '../src/audio/resample';
import { decodeWav, encodeWav } from '../src/audio/wav';
import { encodeHead } from '../src/ml/bundle';
import { CLASSES, MATERIALS, type SoundClass } from '../src/ml/classes';
import { evaluateSession, summarise, type FoldResult } from '../src/ml/evaluation';
import { trainHead, type Row, type Trained } from '../src/ml/head';
import { buildRows, type LabelledClip } from '../src/ml/pipeline';
import { rejectedBy, runYamnet, topScores } from '../src/ml/yamnet';

const ROOT = path.join(import.meta.dirname, '..');
const CACHE = path.join(ROOT, 'data/cache');
const COPIES = 4;
/** Training-only extras: fewer copies and events each, so they do not outweigh the phone recordings. */
const EXTRA = 'freesound';
const EXTRA_COPIES = 1;
const EXTRA_EVENTS = 2;
const SAMPLES_PER_MATERIAL = 3;
/** Parallel child processes, about 0.7 GB each. Set BINAURAL_JOBS to use fewer on a busy machine. */
const JOBS =
  Number(process.env['BINAURAL_JOBS']) || Math.max(1, Math.min(6, Math.floor(os.availableParallelism() / 2)));

const log = (...a: unknown[]) => console.log(`[${(performance.now() / 1000).toFixed(0)}s]`, ...a);
const save = (name: string, value: unknown) => fs.writeFileSync(path.join(CACHE, name), serialize(value));
const load = <T>(name: string) => deserialize(fs.readFileSync(path.join(CACHE, name))) as T;

interface Source {
  id: string;
  label: SoundClass;
  recording: string;
  session: string;
}

/**
 * Cut [from, from + 1 s). Many source clips end before that, so the remainder is filled with the
 * clip's own quietest 100 ms, mirrored back and forth, instead of digital silence.
 */
function cut(x: Float32Array, from: number): Float32Array {
  const n = MODEL_RATE / 10;
  let quiet = 0;
  let level = Infinity;
  for (let o = 0; o + n <= x.length; o += n / 2) {
    const r = rms(x, o, o + n);
    if (r < level) [quiet, level] = [o, r];
  }
  const room = (i: number) => x[quiet + (Math.floor(i / n) % 2 ? n - 1 - (i % n) : i % n)]!;
  const fade = 160;
  const out = new Float32Array(CLIP_SAMPLES);
  for (let i = 0; i < out.length; i++) {
    const p = from + i;
    const inside = Math.max(0, Math.min(1, (p + 1) / fade, (x.length - p) / fade));
    out[i] = (x[p] ?? 0) * inside + room(i) * (1 - inside);
  }
  return peakNormalise(out);
}

async function loadYamnet(): Promise<{ model: tf.GraphModel; names: string[] }> {
  const dir = path.join(ROOT, 'public/models/yamnet');
  const spec = JSON.parse(fs.readFileSync(path.join(dir, 'model.json'), 'utf8'));
  const groups = spec.weightsManifest as { paths: string[]; weights: tf.io.WeightsManifestEntry[] }[];
  const weights = Buffer.concat(groups.flatMap((g) => g.paths.map((p) => fs.readFileSync(path.join(dir, p)))));
  const model = await tf.loadGraphModel(
    tf.io.fromMemory({
      modelTopology: spec.modelTopology,
      weightSpecs: groups.flatMap((g) => g.weights),
      weightData: new Uint8Array(weights).buffer,
      userDefinedMetadata: spec.userDefinedMetadata,
    }),
  );
  return { model, names: JSON.parse(fs.readFileSync(path.join(dir, 'classes.json'), 'utf8')) };
}

const allRows = () => Array.from({ length: JOBS }, (_, i) => load<Row[]>(`rows-${i}`)).flat();

/** Work done in a child process: `embed <share>`, `fold <session>` or `final`. */
async function child(task: string, arg: string): Promise<void> {
  setWasmPaths(path.join(ROOT, 'public/models/wasm') + path.sep);
  await tf.setBackend('wasm');
  if (task === 'embed') {
    const { model, names } = await loadYamnet();
    const clips = load<LabelledClip[]>('clips');
    const mine = clips.filter((_, i) => i % JOBS === Number(arg));
    let rejected = 0;
    for (const c of mine) {
      const { scores } = await runYamnet(model, c.pcm);
      if (c.label !== 'background' && rejectedBy(topScores(scores, names, 1)[0])) rejected++;
    }
    const embed = async (pcm: Float32Array) => (await runYamnet(model, pcm)).pooled;
    const share = (extra: boolean) => mine.filter((c) => (c.session === EXTRA) === extra);
    const rows = await buildRows(share(false), embed, COPIES, undefined, clips);
    save(`rows-${arg}`, rows.concat(await buildRows(share(true), embed, EXTRA_COPIES, undefined, clips)));
    save(`rejected-${arg}`, rejected);
  } else if (task === 'fold') {
    save(`fold-${arg.replace(/\W/g, '_')}`, await evaluateSession(allRows(), arg));
  } else {
    const heldOut = load<Set<string>>('heldout');
    save('final', await trainHead(allRows().filter((r) => !heldOut.has(r.group))));
  }
}

/** Run child tasks, at most JOBS at a time. */
async function parallel(tasks: [string, string][]): Promise<void> {
  const queue = [...tasks];
  const run = async () => {
    for (let t = queue.shift(); t; t = queue.shift()) {
      const [task, arg] = t;
      await new Promise<void>((resolve, reject) => {
        const cli = path.join(ROOT, 'node_modules/vite-node/vite-node.mjs');
        const p = spawn(process.execPath, [cli, 'scripts/train-default.ts', task, arg], {
          cwd: ROOT,
          stdio: 'inherit',
        });
        p.on('error', reject);
        p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${task} ${arg} exited with ${code}`))));
      });
      log('finished', task, arg);
    }
  };
  await Promise.all(Array.from({ length: JOBS }, run));
}

async function main(): Promise<void> {
  fs.rmSync(CACHE, { recursive: true, force: true });
  fs.mkdirSync(CACHE, { recursive: true });

  // 1. Cut events with the app's own detector.
  const sources = JSON.parse(fs.readFileSync(path.join(ROOT, 'data/raw/index.json'), 'utf8')) as Source[];
  const clips: LabelledClip[] = [];
  const recordings: { source: Source; x: Float32Array; onsets: number[] }[] = [];
  const pre = PRE_ONSET_S * MODEL_RATE;
  for (const s of sources) {
    const x = decodeWav(fs.readFileSync(path.join(ROOT, `data/raw/${s.id}.wav`))).samples;
    const onsets = detectOnsets(x, { sampleRate: MODEL_RATE }).onsets.map((o) => o.sample);
    recordings.push({ source: s, x, onsets });
    const starts = onsets.filter((o) => o + 0.15 * MODEL_RATE < x.length).map((o) => o - pre);
    if (s.label === 'background') for (let o = 0; o + CLIP_SAMPLES <= x.length; o += 2 * CLIP_SAMPLES) starts.push(o);
    starts.forEach((from, i) =>
      clips.push({ id: `${s.id}-${i}`, label: s.label, session: s.session, group: s.recording, pcm: cut(x, from) }),
    );
  }
  const drops = recordings.filter((r) => r.source.label !== 'background');
  const detected = drops.filter((r) => r.onsets.length > 0).length;
  log(`${clips.length} clips; detector fired on ${detected} of ${drops.length} drop recordings; ${JOBS} jobs`);

  const extras = path.join(ROOT, 'data', EXTRA);
  if (fs.existsSync(extras)) {
    const list = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/freesound.json'), 'utf8')) as {
      id: string;
      label: SoundClass;
      by: string;
    }[];
    const lead = new Float32Array(MODEL_RATE / 4); // these clips often start on the impact itself
    for (const { id, label, by } of list) {
      const x = decodeWav(fs.readFileSync(path.join(extras, `${id}.wav`))).samples;
      const padded = new Float32Array(lead.length + x.length);
      padded.set(x, lead.length);
      const starts = detectOnsets(padded, { sampleRate: MODEL_RATE })
        .onsets.map((o) => o.sample - lead.length)
        .filter((o) => o + 0.15 * MODEL_RATE < x.length)
        .map((o) => o - pre);
      if (label === 'background' && !starts.length) starts.push(0);
      starts
        .slice(0, EXTRA_EVENTS)
        .forEach((from, i) =>
          clips.push({ id: `fs${id}-${i}`, label, session: EXTRA, group: `fs-${by}`, pcm: cut(x, from) }),
        );
    }
    const extra = clips.filter((c) => c.session === EXTRA);
    log('freesound clips', Object.fromEntries(CLASSES.map((c) => [c, extra.filter((e) => e.label === c).length])));
  }

  // 2. Choose demo samples at random (seeded) before any model exists, so they cannot be cherry-picked.
  const rand = prng(2024);
  const samples: { label: SoundClass; source: Source; x: Float32Array }[] = [];
  for (const label of MATERIALS) {
    const pool = recordings.flatMap((r) => {
      if (r.source.label !== label || r.x.length < 5 * MODEL_RATE) return [];
      const i = r.onsets.findIndex(
        (o, j) =>
          o > 0.3 * MODEL_RATE && (r.onsets[j + 1] ?? r.x.length) - o > MODEL_RATE && o + MODEL_RATE < r.x.length,
      );
      return i < 0 ? [] : [{ r, at: r.onsets[i]!, next: r.onsets[i + 1] ?? r.x.length }];
    });
    for (let n = 0; n < SAMPLES_PER_MATERIAL && pool.length; n++) {
      const { r, at, next } = pool.splice(Math.floor(rand() * pool.length), 1)[0]!;
      const from = Math.max(0, at - 0.5 * MODEL_RATE);
      const to = Math.min(next - 0.05 * MODEL_RATE, at + 1.5 * MODEL_RATE, r.x.length);
      samples.push({ label, source: r.source, x: r.x.slice(from, to) });
    }
  }
  const heldOut = new Set(samples.map((s) => s.source.recording));
  save('clips', clips);
  save('heldout', heldOut);

  // 3. Embed, then evaluate and train the shipped head side by side.
  await parallel(Array.from({ length: JOBS }, (_, i) => ['embed', String(i)]));
  const rejected = Array.from({ length: JOBS }, (_, i) => load<number>(`rejected-${i}`)).reduce((a, b) => a + b, 0);
  log(`speech/music gate wrongly rejects ${rejected} of ${clips.filter((c) => c.label !== 'background').length} drops`);
  const sessions = [...new Set(clips.map((c) => c.session))].filter((s) => s !== EXTRA).sort();
  await parallel([['final', ''], ...sessions.map((s): [string, string] => ['fold', s])]);

  const results = sessions.map((s) => load<FoldResult>(`fold-${s.replace(/\W/g, '_')}`));
  const evaluation = summarise(
    results.flatMap((r) => r.predictions),
    results.map((r) => r.fold),
  );
  log('LOSO accuracy', evaluation.accuracy.toFixed(3), 'macro F1', evaluation.macroF1.toFixed(3));
  console.table(evaluation.folds.map((f) => ({ ...f, unseenClasses: f.unseenClasses.join() })));
  const named = (row: number[]) => Object.fromEntries(CLASSES.map((c, j) => [c, row[j]]));
  console.table(Object.fromEntries(CLASSES.map((c, i) => [c, named(evaluation.matrix[i]!)])));
  console.table(evaluation.perClass);
  log('ECE', evaluation.reliability.eceRaw.toFixed(3), '->', evaluation.reliability.eceCalibrated.toFixed(3));

  // 4. Write the head.
  const trained = load<Trained>('final');
  const used = clips.filter((c) => !heldOut.has(c.group!));
  log('shipped head: validation accuracy', trained.valAccuracy.toFixed(3), 'T', trained.temperature.toFixed(2));
  const meta = {
    name: 'Bundled starter model',
    trainedAt: new Date().toISOString(),
    clips: used.length,
    trainingRows: used.reduce((n, c) => n + 1 + (c.session === EXTRA ? EXTRA_COPIES : COPIES), 0),
    sessions: [...new Set(used.map((c) => c.session))].sort(),
    perClass: Object.fromEntries(CLASSES.map((c) => [c, used.filter((u) => u.label === c).length])),
    valAccuracy: trained.valAccuracy,
    valLoss: trained.valLoss,
    epochs: trained.logs.length,
    source:
      'Public dataset "Mini Project - Sorting Trash" by Amanda Johansen (Edge Impulse, Apache-2.0)' +
      (used.some((c) => c.session === EXTRA) ? ', plus Freesound clips from FSD50K (CC0 and CC-BY)' : ''),
  };
  const { layers, norm, temperature } = trained;
  fs.writeFileSync(
    path.join(ROOT, 'data/candidate.binaural'),
    encodeHead({ layers, norm, temperature, meta, evaluation }),
  );

  // 5. Write the samples with the bands and decay their glyphs need.
  const sampleDir = path.join(ROOT, 'public/samples');
  fs.rmSync(sampleDir, { recursive: true, force: true });
  fs.mkdirSync(sampleDir, { recursive: true });
  const index = samples.map(({ label, source, x }, i) => {
    const file = `${label}-${(i % SAMPLES_PER_MATERIAL) + 1}.wav`;
    fs.writeFileSync(path.join(sampleDir, file), encodeWav(x, MODEL_RATE));
    const pcm = cut(x, detectOnsets(x, { sampleRate: MODEL_RATE }).onsets[0]!.sample - pre);
    return {
      file,
      label,
      recording: source.recording,
      bands: glyphBands(pcm),
      decayMs: Math.round(fingerprint(pcm).decayMs),
    };
  });
  fs.writeFileSync(path.join(sampleDir, 'index.json'), JSON.stringify(index));
  log(`${index.length} samples written`);
}

const [task, arg] = process.argv.slice(2).filter((a) => !a.endsWith('.ts'));
await (task ? child(task, arg ?? '') : main());
