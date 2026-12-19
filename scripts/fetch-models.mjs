/**
 * Downloads YAMNet (TF.js graph model) and the AudioSet class names, and copies the TF.js WASM
 * binaries, into public/models so the app never needs a CDN. Safe to re-run.
 */
import { gunzipSync } from 'fflate';
import { copyFile, mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'public/models/yamnet');
const wasmOut = path.join(root, 'public/models/wasm');
const ARCHIVE = 'https://www.kaggle.com/api/v1/models/google/yamnet/tfJs/tfjs/1/download';
const CLASS_MAP =
  'https://raw.githubusercontent.com/tensorflow/models/master/research/audioset/yamnet/yamnet_class_map.csv';
const WASM = ['tfjs-backend-wasm.wasm', 'tfjs-backend-wasm-simd.wasm', 'tfjs-backend-wasm-threaded-simd.wasm'];
/** Only plain files with these exact names are taken from the archive. */
const WANTED = /^(?:\.\/)?(model\.json|group1-shard[1-4]of4\.bin)$/;

const get = async (url) => {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url} answered ${r.status}`);
  return new Uint8Array(await r.arrayBuffer());
};
const exists = (p) =>
  stat(p).then(
    (s) => s.size > 0,
    () => false,
  );

/** Minimal tar reader: yields each entry's name and bytes. */
function* untar(bytes) {
  const text = new TextDecoder();
  for (let o = 0; o + 512 <= bytes.length;) {
    const name = text.decode(bytes.subarray(o, o + 100)).split('\0')[0];
    if (!name) return;
    const size = parseInt(text.decode(bytes.subarray(o + 124, o + 136)), 8) || 0;
    yield { name, data: bytes.subarray(o + 512, o + 512 + size) };
    o += 512 + Math.ceil(size / 512) * 512;
  }
}

await mkdir(out, { recursive: true });
await mkdir(wasmOut, { recursive: true });

if (await exists(path.join(out, 'model.json'))) console.log('YAMNet already present');
else {
  console.log('Downloading YAMNet (about 15 MB)...');
  let files = 0;
  let model = null;
  for (const { name, data } of untar(gunzipSync(await get(ARCHIVE)))) {
    const m = WANTED.exec(name);
    if (!m) continue;
    if (m[1] === 'model.json') model = data;
    else await writeFile(path.join(out, m[1]), data);
    files++;
  }
  if (files !== 5 || !model) throw new Error(`Expected 5 model files, got ${files}`);
  await writeFile(path.join(out, 'model.json'), model); // last, so a partial download is retried
}

if (!(await exists(path.join(out, 'classes.json')))) {
  const csv = new TextDecoder()
    .decode(await get(CLASS_MAP))
    .trim()
    .split(/\r?\n/)
    .slice(1);
  const names = csv.map((l) => l.replace(/^\d+,[^,]+,/, '').replace(/^"|"$/g, ''));
  if (names.length !== 521) throw new Error(`Expected 521 class names, got ${names.length}`);
  await writeFile(path.join(out, 'classes.json'), JSON.stringify(names));
}

const dist = path.join(root, 'node_modules/@tensorflow/tfjs-backend-wasm/dist');
for (const f of WASM) await copyFile(path.join(dist, f), path.join(wasmOut, f));
console.log('Models ready in public/models');
