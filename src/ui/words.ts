import type { Fingerprint } from '../audio/features';
import { CLASS_NAMES, type Material } from '../ml/classes';
import type { Heard } from '../store/runtime';

/** Text colour per class. Full class names so Tailwind can see them. */
export const TEXT_COLOR = {
  glass: 'text-glass',
  metal: 'text-metal',
  plastic: 'text-plastic',
  paper: 'text-kraft',
  background: 'text-fog',
} as const;

export const BG_COLOR = {
  glass: 'bg-glass',
  metal: 'bg-metal',
  plastic: 'bg-plastic',
  paper: 'bg-kraft',
  background: 'bg-unsure',
} as const;

const REMARK: Record<Material, string> = {
  glass: 'That rang like glass.',
  metal: 'That clanged like metal.',
  plastic: 'That knocked like plastic.',
  paper: 'That settled like paper.',
};

export interface Outcome {
  kind: 'material' | 'unsure' | 'background' | 'rejected' | 'no-model';
  title: string;
  remark: string;
}

/** What to say about a detection, in one title and one line. */
export function outcome(d: Heard): Outcome {
  if (d.rejected) {
    return {
      kind: 'rejected',
      title: 'Not an item',
      remark: `I heard ${d.rejected.toLowerCase()}, not something landing.`,
    };
  }
  const v = d.decision;
  if (!v)
    return {
      kind: 'no-model',
      title: 'Heard you',
      remark: 'I can hear it, but I haven’t been taught any materials yet.',
    };
  if (v.unsure) return { kind: 'unsure', title: 'Not sure', remark: 'I’d rather ask than guess.' };
  if (v.label === 'background')
    return { kind: 'background', title: 'Just noise', remark: 'A knock or a bump. Nothing to sort.' };
  return { kind: 'material', title: CLASS_NAMES[v.label], remark: REMARK[v.label] };
}

/** Plain-English reading of each fingerprint meter. Describes the sound, not the prediction. */
export function readFingerprint(f: Fingerprint) {
  const bright = f.centroid > 3200 ? 'Bright' : f.centroid > 1800 ? 'Balanced' : 'Dark';
  const ringing = f.decayMs > 350 ? 'a long ring' : f.decayMs > 120 ? 'a short ring' : 'a quick stop';
  // Ring score: long decay and a tonal spectrum both read as ringing.
  const long = Math.max(0, Math.min(1, Math.log2(f.decayMs / 30) / 5));
  const tonal = Math.max(0, Math.min(1, -Math.log10(f.flatness + 1e-4) / 3));
  const ring = 0.65 * long + 0.35 * tonal;
  return {
    summary: `${bright}, with ${ringing}`,
    ring,
    decay:
      f.decayMs > 350
        ? 'Keeps vibrating. Stiff materials do.'
        : f.decayMs > 120
          ? 'Fades within a blink.'
          : 'Damped almost at once, as soft materials are.',
    dominant:
      f.dominantHz > 2500
        ? 'Its strongest note is high.'
        : f.dominantHz > 700
          ? 'Its strongest note is mid-range.'
          : 'Its strongest note is low.',
    brightness:
      f.centroid > 3200
        ? 'Most energy sits in the treble.'
        : f.centroid > 1800
          ? 'Energy is spread evenly.'
          : 'Most energy sits low down.',
    ringText: ring > 0.6 ? 'More ring than thud.' : ring > 0.35 ? 'Somewhere between.' : 'More thud than ring.',
  };
}

/** Sentence for the screen-reader live region. */
export function announce(d: Heard): string {
  const o = outcome(d);
  return o.kind === 'material'
    ? `${o.title}, ${Math.round(d.decision!.confidence * 100)}% confident.`
    : `${o.title}. ${o.remark}`;
}
