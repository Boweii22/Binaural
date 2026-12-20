import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { deleteKv, getKv, setKv } from './db';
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
}

const local = () => {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
};
/**
 * Settings live in IndexedDB, mirrored to localStorage so they load before first paint (the theme is read
 * there by index.html). If localStorage has been cleared, they come back from IndexedDB.
 */
const storage = {
  getItem: (name: string): string | null | Promise<string | null> => {
    const l = local()?.getItem(name) ?? null;
    if (l !== null) return l;
    return getKv<string>(name).then(
      (v) => {
        if (v) local()?.setItem(name, v); // put the mirror back for the next first paint
        return v ?? null;
      },
      () => null,
    );
  },
  setItem: (name: string, value: string) => {
    local()?.setItem(name, value);
    void setKv(name, value).catch(() => undefined);
  },
  removeItem: (name: string) => {
    local()?.removeItem(name);
    void deleteKv(name).catch(() => undefined);
  },
};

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
};

export const useSettings = create<Settings & { set: (s: Partial<Settings>) => void; reset: () => void }>()(
  persist((set) => ({ ...defaults, set: (s) => set(s), reset: () => set(defaults) }), {
    name: 'binaural-settings',
    version: 1,
    storage: createJSONStorage(() => storage),
  }),
);

/** Slider position to onset multiplier k: 12 (deaf) at 0, 6 in the middle, 3 (jumpy) at 1. */
export const sensitivityToK = (s: number) => 12 * 4 ** -s;

/** All presets with the user's edits applied. */
export const allPresets = (edited: Settings['edited']) => PRESETS.map((p) => edited[p.id] ?? p);

/** The active region preset. */
export const activePreset = (s: Pick<Settings, 'presetId' | 'edited'>): RegionPreset =>
  allPresets(s.edited).find((p) => p.id === s.presetId) ?? PRESETS[0]!;
