import * as tf from '@tensorflow/tfjs';

export const EMBEDDING_SIZE = 1024;
const SCORE_CLASSES = 521;

export interface YamnetResult {
  /** Mean score per AudioSet class. */
  scores: Float32Array;
  /** Mean-pooled then max-pooled embedding: 2048 values. */
  pooled: Float32Array;
}

/** Run frozen YAMNet on a 16 kHz clip. Outputs are identified by shape, never by position. */
export async function runYamnet(model: tf.GraphModel, clip: Float32Array): Promise<YamnetResult> {
  const [scores, mean, max] = tf.tidy(() => {
    const out = model.predict(tf.tensor1d(clip)) as tf.Tensor2D[];
    const byWidth = (w: number) => {
      const t = out.find((o) => o.shape[1] === w);
      if (!t) throw new Error(`YAMNet returned no [N, ${w}] output`);
      return t;
    };
    const embeddings = byWidth(EMBEDDING_SIZE);
    return [byWidth(SCORE_CLASSES).mean(0), embeddings.mean(0), embeddings.max(0)];
  });
  try {
    const [s, a, b] = await Promise.all([scores!.data(), mean!.data(), max!.data()]);
    const pooled = new Float32Array(2 * EMBEDDING_SIZE);
    pooled.set(a!);
    pooled.set(b!, EMBEDDING_SIZE);
    return { scores: s as Float32Array, pooled };
  } finally {
    tf.dispose([scores!, mean!, max!]);
  }
}

/** AudioSet classes that mean "somebody is talking or playing music", not "an item landed". */
const NOT_AN_ITEM = new Set([
  'Speech',
  'Child speech, kid speaking',
  'Conversation',
  'Narration, monologue',
  'Babbling',
  'Shout',
  'Yell',
  'Whispering',
  'Laughter',
  'Singing',
  'Choir',
  'Music',
  'Musical instrument',
  'Guitar',
  'Piano',
  'Television',
  'Radio',
]);

export interface HeardClass {
  name: string;
  score: number;
}

/** The n highest-scoring AudioSet classes. */
export function topScores(scores: Float32Array, names: readonly string[], n = 3): HeardClass[] {
  return Array.from(scores, (score, i) => ({ name: names[i] ?? `Class ${i}`, score }))
    .sort((a, b) => b.score - a.score)
    .slice(0, n);
}

/** Sanity gate: the rejecting class if YAMNet's own top class is confidently speech or music. */
export function rejectedBy(top: HeardClass | undefined, minScore = 0.6): string | null {
  return top && top.score >= minScore && NOT_AN_ITEM.has(top.name) ? top.name : null;
}
