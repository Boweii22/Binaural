/** Synthesised interface sounds. Nothing here is a sample file. */

interface Note {
  hz: number;
  at: number;
  length: number;
  gain: number;
  type?: OscillatorType;
}

/** Play short enveloped oscillator notes. */
function play(ctx: AudioContext, notes: readonly Note[]): void {
  for (const n of notes) {
    const t = ctx.currentTime + n.at;
    const osc = ctx.createOscillator();
    const env = ctx.createGain();
    osc.type = n.type ?? 'sine';
    osc.frequency.value = n.hz;
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(n.gain, t + 0.03); // slow enough not to read as an impact
    env.gain.exponentialRampToValueAtTime(0.0001, t + n.length);
    osc.connect(env).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + n.length);
  }
}

/** Two rising notes, a fifth apart: sorted right. */
export const chimeCorrect = (ctx: AudioContext) =>
  play(ctx, [
    { hz: 587.3, at: 0, length: 0.5, gain: 0.12 },
    { hz: 880, at: 0.11, length: 0.8, gain: 0.1 },
  ]);

/** Two falling notes: wrong bin. */
export const chimeWrong = (ctx: AudioContext) =>
  play(ctx, [
    { hz: 392, at: 0, length: 0.35, gain: 0.16, type: 'triangle' },
    { hz: 293.7, at: 0.16, length: 0.6, gain: 0.16, type: 'triangle' },
  ]);

/** A soft tick acknowledging a captured drop. */
export const tick = (ctx: AudioContext) => play(ctx, [{ hz: 1174.7, at: 0, length: 0.16, gain: 0.05 }]);

/** Speak a line with the chosen voice. Returns a promise that settles when speech ends. */
export function speak(text: string, voiceURI: string | null): Promise<void> {
  return new Promise((resolve) => {
    if (!('speechSynthesis' in window)) return resolve();
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    const voice = speechSynthesis.getVoices().find((v) => v.voiceURI === voiceURI);
    if (voice) {
      u.voice = voice;
      u.lang = voice.lang;
    } else u.lang = document.documentElement.lang || 'en';
    u.onend = () => resolve();
    u.onerror = () => resolve();
    speechSynthesis.speak(u);
  });
}
