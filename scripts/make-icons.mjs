/** Draws the app icons (a glass glyph: crystalline spikes around a still centre) without a canvas. */
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const SPIKES = [0.92, 0.5, 0.74, 0.42, 1, 0.56, 0.68, 0.46, 0.86, 0.4, 0.78, 0.6, 0.95, 0.44, 0.66, 0.52];
const points = (c, r) =>
  SPIKES.flatMap((m, i) => {
    const at = (k, rad) => [c + Math.sin(k) * rad, c - Math.cos(k) * rad];
    const step = (2 * Math.PI) / SPIKES.length;
    return [at(i * step, r * m), at((i + 0.5) * step, r * 0.3)];
  });

const crcTable = Array.from({ length: 256 }, (_, n) => {
  for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1;
  return n >>> 0;
});
const crc = (b) => {
  let c = 0xffffffff;
  for (const v of b) c = crcTable[(c ^ v) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (type, data) => {
  const b = Buffer.alloc(12 + data.length);
  b.writeUInt32BE(data.length, 0);
  b.write(type, 4, 'ascii');
  data.copy(b, 8);
  b.writeUInt32BE(crc(b.subarray(4, 8 + data.length)), 8 + data.length);
  return b;
};

function png(size, radius) {
  const pts = points(size / 2, size * radius);
  const line = size * 0.011;
  const raw = Buffer.alloc(size * (size * 3 + 1));
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let d = Infinity;
      pts.forEach(([ax, ay], i) => {
        const [bx, by] = pts[(i + 1) % pts.length];
        const t = Math.max(
          0,
          Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / ((bx - ax) ** 2 + (by - ay) ** 2)),
        );
        d = Math.min(d, Math.hypot(x - ax - t * (bx - ax), y - ay - t * (by - ay)));
      });
      const centre = Math.hypot(x - size / 2, y - size / 2) - size * 0.035;
      const a = Math.max(Math.min(1, Math.max(0, line - d + 0.5)), Math.min(1, Math.max(0, 0.5 - centre)));
      const o = y * (size * 3 + 1) + 1 + x * 3;
      [7, 8, 10].forEach((bg, c) => (raw[o + c] = Math.round(bg + ([92, 225, 230][c] - bg) * a)));
    }
  }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', head),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', png(192, 0.4));
writeFileSync('public/icons/icon-512.png', png(512, 0.4));
writeFileSync('public/icons/maskable-512.png', png(512, 0.3));
const d = points(32, 27)
  .map((p) => p.map((v) => v.toFixed(1)).join(' '))
  .join('L');
writeFileSync(
  'public/icons/icon.svg',
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64"><rect width="64" height="64" rx="12" fill="#07080A"/><path d="M${d}Z" fill="none" stroke="#5CE1E6" stroke-width="1.6"/><circle cx="32" cy="32" r="2.6" fill="#5CE1E6"/></svg>`,
);
