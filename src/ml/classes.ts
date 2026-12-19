export const CLASSES = ['glass', 'metal', 'plastic', 'paper', 'background'] as const;
export type SoundClass = (typeof CLASSES)[number];
export type Material = Exclude<SoundClass, 'background'>;
export const MATERIALS: readonly Material[] = ['glass', 'metal', 'plastic', 'paper'];

export const CLASS_NAMES: Record<SoundClass, string> = {
  glass: 'Glass',
  metal: 'Metal',
  plastic: 'Plastic',
  paper: 'Paper',
  background: 'Background',
};

/** Narrow an unknown string to a class label. */
export function isSoundClass(v: unknown): v is SoundClass {
  return (CLASSES as readonly unknown[]).includes(v);
}
