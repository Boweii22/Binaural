/**
 * Downloads the clips listed in scripts/freesound.json (CC0 and CC-BY only, from FSD50K,
 * https://zenodo.org/records/4060432) into data/freesound as 16 kHz mono, at most 10 s each.
 * They add variety to the bundled model's training. They are never used to score it.
 */
import fs from 'node:fs';
import path from 'node:path';
import { MODEL_RATE, resample } from '../src/audio/resample';
import { decodeWav, encodeWav } from '../src/audio/wav';

const ROOT = path.join(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'data/freesound');
const BASE = 'https://huggingface.co/datasets/Fhrozen/FSD50k/resolve/main/clips';
const list = JSON.parse(fs.readFileSync(path.join(ROOT, 'scripts/freesound.json'), 'utf8')) as {
  id: string;
  part: string;
}[];

fs.mkdirSync(OUT, { recursive: true });
const queue = [...list];
let done = 0;
async function worker(): Promise<void> {
  for (let c = queue.shift(); c; c = queue.shift()) {
    if (!/^\d+$/.test(c.id) || !/^(dev|eval)$/.test(c.part)) throw new Error(`Unexpected clip: ${c.part}/${c.id}`);
    const file = path.join(OUT, `${c.id}.wav`);
    if (!fs.existsSync(file)) {
      let r = await fetch(`${BASE}/${c.part}/${c.id}.wav`);
      for (let wait = 2; !r.ok && wait <= 32; wait *= 2) {
        await new Promise((next) => setTimeout(next, wait * 1000));
        r = await fetch(`${BASE}/${c.part}/${c.id}.wav`);
      }
      if (!r.ok) throw new Error(`Clip ${c.id} answered ${r.status}`);
      const { samples, sampleRate } = decodeWav(new Uint8Array(await r.arrayBuffer()));
      const x = resample(samples.subarray(0, 10 * sampleRate), sampleRate, MODEL_RATE);
      fs.writeFileSync(file, encodeWav(x, MODEL_RATE));
    }
    if (++done % 100 === 0) console.log(`${done} / ${list.length}`);
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
console.log(`${list.length} clips in data/freesound`);
