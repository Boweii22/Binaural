/** Project rows to 2D with PCA: power iteration on the N x N Gram matrix (N is far below D here). */
export function pca2d(rows: readonly Float32Array[]): [number, number][] {
  const n = rows.length;
  if (n < 3) return rows.map(() => [0, 0]);
  const d = rows[0]!.length;
  const mean = new Float64Array(d);
  for (const r of rows) for (let i = 0; i < d; i++) mean[i] = mean[i]! + r[i]! / n;
  const centred = rows.map((r) => Float64Array.from(r, (v, i) => v - mean[i]!));
  const gram = centred.map(() => new Float64Array(n));
  for (let i = 0; i < n; i++) {
    for (let j = i; j < n; j++) {
      let s = 0;
      for (let k = 0; k < d; k++) s += centred[i]![k]! * centred[j]![k]!;
      gram[i]![j] = s;
      gram[j]![i] = s;
    }
  }
  const axes = [0, 1].map((axis) => {
    let v = Float64Array.from({ length: n }, (_, i) => Math.sin(i * (axis + 1.7) + 1));
    let lambda = 0;
    for (let it = 0; it < 80; it++) {
      const w = new Float64Array(n);
      for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) w[i] = w[i]! + gram[i]![j]! * v[j]!;
      lambda = Math.hypot(...w) || 1;
      v = w.map((x) => x / lambda);
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) gram[i]![j] = gram[i]![j]! - lambda * v[i]! * v[j]!;
    return v.map((x) => x * Math.sqrt(lambda));
  });
  return rows.map((_, i) => [axes[0]![i]!, axes[1]![i]!]);
}
