import type { SoundClass } from '../ml/classes';

/** CSS token behind each class. */
export const CLASS_TOKEN: Record<SoundClass, string> = {
  glass: 'glass',
  metal: 'metal',
  plastic: 'plastic',
  paper: 'paper',
  background: 'unsure',
};

/** Read a token as [r, g, b], 0-255, in the current theme. */
export function token(name: string): [number, number, number] {
  const v = getComputedStyle(document.documentElement).getPropertyValue(`--${name}`).trim().split(/\s+/).map(Number);
  return [v[0] ?? 0, v[1] ?? 0, v[2] ?? 0];
}

/** Canvas colour string for a token. */
export const rgba = (name: string, alpha = 1) => `rgba(${token(name).join(',')},${alpha})`;

export const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
