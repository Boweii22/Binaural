/** Encode mono float samples as 16-bit PCM WAV. */
export function encodeWav(x: Float32Array, sampleRate: number): Uint8Array {
  const bytes = new Uint8Array(44 + x.length * 2);
  const v = new DataView(bytes.buffer);
  const text = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  text(0, 'RIFF');
  v.setUint32(4, 36 + x.length * 2, true);
  text(8, 'WAVEfmt ');
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true);
  v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true);
  v.setUint32(28, sampleRate * 2, true);
  v.setUint16(32, 2, true);
  v.setUint16(34, 16, true);
  text(36, 'data');
  v.setUint32(40, x.length * 2, true);
  for (let i = 0; i < x.length; i++) {
    v.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, x[i]!)) * 32767), true);
  }
  return bytes;
}

/** Decode 16-bit PCM WAV; extra channels are averaged to mono. */
export function decodeWav(bytes: Uint8Array): { samples: Float32Array; sampleRate: number } {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.byteLength < 44 || v.getUint32(0, false) !== 0x52494646) throw new Error('Not a WAV file');
  let o = 12;
  let channels = 1;
  let sampleRate = 16000;
  let bits = 16;
  while (o + 8 <= bytes.byteLength) {
    const id = v.getUint32(o, false);
    const size = v.getUint32(o + 4, true);
    if (id === 0x666d7420) {
      channels = v.getUint16(o + 10, true);
      sampleRate = v.getUint32(o + 12, true);
      bits = v.getUint16(o + 22, true);
    } else if (id === 0x64617461) {
      if (bits !== 16) throw new Error(`Unsupported WAV bit depth: ${bits}`);
      const frames = Math.floor(Math.min(size, bytes.byteLength - o - 8) / (2 * channels));
      const samples = new Float32Array(frames);
      for (let i = 0; i < frames; i++) {
        let s = 0;
        for (let c = 0; c < channels; c++) s += v.getInt16(o + 8 + (i * channels + c) * 2, true);
        samples[i] = s / channels / 32768;
      }
      return { samples, sampleRate };
    }
    o += 8 + size + (size % 2);
  }
  throw new Error('WAV file has no audio data');
}
