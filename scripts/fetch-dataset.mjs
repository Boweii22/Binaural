/**
 * Downloads the public "Mini Project - Sorting Trash" recordings (Amanda Johansen, Apache-2.0,
 * https://studio.edgeimpulse.com/public/574071/live) into data/raw. Used to train the bundled model.
 */
import { mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '../data/raw');
const API = 'https://studio.edgeimpulse.com/v1/api/574071/raw-data';
const LABELS = { Glas: 'glass', Metal: 'metal', Plasik: 'plastic', Pap: 'paper', Noise: 'background' };

await mkdir(out, { recursive: true });
const index = [];
for (const category of ['training', 'testing']) {
  const list = await (await fetch(`${API}?category=${category}&limit=2000`)).json();
  if (!list.success) throw new Error(`Dataset listing failed: ${list.error}`);
  for (const s of list.samples) {
    if (!Number.isInteger(s.id) || !(s.label in LABELS)) throw new Error(`Unexpected sample: ${s.id} ${s.label}`);
    index.push({
      id: String(s.id),
      label: LABELS[s.label],
      // The recording a clip was cut from, and the date and hour it was made.
      recording: s.filename.split('.')[1],
      session: s.created.slice(0, 13).replace('T', ' ') + 'h',
    });
  }
}
index.sort((a, b) => Number(a.id) - Number(b.id));
const queue = [...index];
let done = 0;
const worker = async () => {
  for (let s = queue.shift(); s; s = queue.shift()) {
    const file = path.join(out, `${s.id}.wav`);
    if (!(await stat(file).catch(() => null))) {
      const r = await fetch(`${API}/${s.id}/wav?axisIx=0`);
      if (!r.ok) throw new Error(`Clip ${s.id} answered ${r.status}`);
      await writeFile(file, new Uint8Array(await r.arrayBuffer()));
    }
    if (++done % 100 === 0) console.log(`${done} / ${index.length}`);
  }
};
await Promise.all(Array.from({ length: 6 }, worker));
await writeFile(path.join(out, 'index.json'), JSON.stringify(index, null, 1));
console.log(`${index.length} recordings in data/raw`);
