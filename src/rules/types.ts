import type { Material } from '../ml/classes';

export type BinId = 'mixed' | 'glass' | 'paper' | 'plastic-metal' | 'general' | 'custom';

export interface Bin {
  type: BinId;
  name: string;
  accepts: Material[];
}

export interface MaterialRule {
  /** Where this material goes in this region. */
  bin: BinId;
  /** One plain-English line, also spoken aloud. */
  instruction: string;
}

export interface RegionPreset {
  id: string;
  name: string;
  summary: string;
  bins: Partial<Record<BinId, string>>;
  materials: Record<Material, MaterialRule>;
}

export type Verdict =
  | { kind: 'correct'; material: Material; bin: string }
  | { kind: 'wrong'; material: Material; bin: string; goesIn: string; instruction: string }
  | { kind: 'unsure' }
  | { kind: 'ignored' };
