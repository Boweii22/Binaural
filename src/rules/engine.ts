import { MATERIALS, type Material, type SoundClass } from '../ml/classes';
import fourBins from './presets/four-bins.json';
import singleStream from './presets/single-stream.json';
import ukGlassMixed from './presets/uk-glass-mixed.json';
import ukGlassSeparate from './presets/uk-glass-separate.json';
import type { Bin, BinId, RegionPreset, Verdict } from './types';

export const PRESETS = [ukGlassSeparate, ukGlassMixed, singleStream, fourBins] as RegionPreset[];

/** Materials the region sends to a given bin. */
export function acceptedBy(preset: RegionPreset, bin: BinId): Material[] {
  return MATERIALS.filter((m) => preset.materials[m].bin === bin);
}

/** A bin of the given type, as the region defines it. General waste accepts nothing recyclable. */
export function binFor(preset: RegionPreset, type: BinId): Bin {
  return {
    type,
    name: preset.bins[type] ?? (type === 'general' ? 'General waste' : 'My bin'),
    accepts: acceptedBy(preset, type),
  };
}

/**
 * Judge one detection. Background is ignored, low confidence is "not sure", and otherwise the bin's
 * own accepted list decides, so a custom bin can differ from its region.
 */
export function judge(detection: { label: SoundClass; unsure: boolean }, bin: Bin, preset: RegionPreset): Verdict {
  if (detection.unsure) return { kind: 'unsure' };
  if (detection.label === 'background') return { kind: 'ignored' };
  const material = detection.label;
  if (bin.accepts.includes(material)) return { kind: 'correct', material, bin: bin.name };
  const rule = preset.materials[material];
  const goesIn = preset.bins[rule.bin] ?? 'another bin';
  // A custom bin can refuse something its region would put there; naming the same bin would be nonsense.
  return goesIn === bin.name
    ? {
        kind: 'wrong',
        material,
        bin: bin.name,
        goesIn: 'another bin',
        instruction: `This bin doesn't take ${material}.`,
      }
    : { kind: 'wrong', material, bin: bin.name, goesIn, instruction: rule.instruction };
}

/** Validate a user-edited preset before it is stored. Returns a problem in plain English, or null. */
export function presetProblem(p: RegionPreset): string | null {
  if (!p.name.trim()) return 'Give the preset a name.';
  for (const m of MATERIALS) {
    const r = p.materials[m];
    if (!p.bins[r.bin]) return `Choose a bin for ${m}.`;
    if (!r.instruction.trim()) return `Write an instruction for ${m}.`;
  }
  return null;
}
