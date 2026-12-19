import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import { binFor, PRESETS } from '../rules/engine';
import type { Bin, RegionPreset } from '../rules/types';

export interface Settings {
  /** 0 to 1. See {@link sensitivityToK}. */
  sensitivity: number;
  threshold: number;
  alpha: number;
  presetId: string;
  /** User edits, keyed by preset id. Shipped presets are never mutated. */
  edited: Record<string, RegionPreset>;
  bin: Bin;
  voice: boolean;
  voiceURI: string | null;
  silent: boolean;
  uiSounds: boolean;
  lowPower: boolean;
  theme: 'system' | 'dark' | 'light';
  stats: { value: string; source: string }[];
}

const defaults: Settings = {
  sensitivity: 0.5,
  threshold: 0.6,
  alpha: 0.6,
  presetId: PRESETS[0]!.id,
  edited: {},
  bin: binFor(PRESETS[0]!, 'mixed'),
  voice: true,
  voiceURI: null,
  silent: false,
  uiSounds: false,
  lowPower: false,
  theme: 'system',
  stats: [1, 2, 3].map(() => ({ value: '', source: '' })),
};

export const useSettings = create<Settings & { set: (s: Partial<Settings>) => void; reset: () => void }>()(
  persist((set) => ({ ...defaults, set: (s) => set(s), reset: () => set(defaults) }), {
    name: 'binaural-settings',
    version: 1,
  }),
);

/** Slider position to onset multiplier k: 12 (deaf) at 0, 6 in the middle, 3 (jumpy) at 1. */
export const sensitivityToK = (s: number) => 12 * 4 ** -s;

/** All presets with the user's edits applied. */
export const allPresets = (edited: Settings['edited']) => PRESETS.map((p) => edited[p.id] ?? p);

/** The active region preset. */
export const activePreset = (s: Pick<Settings, 'presetId' | 'edited'>): RegionPreset =>
  allPresets(s.edited).find((p) => p.id === s.presetId) ?? PRESETS[0]!;
