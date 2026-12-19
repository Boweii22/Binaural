import { useCallback, useEffect, useRef } from 'react';
import { CLASS_NAMES } from '../../ml/classes';
import { useDrawing, type Draw } from '../../viz/canvas';
import { CLASS_TOKEN, reducedMotion, rgba } from '../../viz/color';
import { drawGlyph, type GlyphSource } from '../../viz/glyph';

/** A detection’s sound glyph. `size` is in CSS pixels; `grow` unfolds it once on mount. */
export function Glyph({
  source,
  size,
  grow = false,
  label,
  color,
}: {
  source: GlyphSource;
  size: number;
  grow?: boolean;
  label?: string;
  /** Override token, e.g. while the result is unsure. */
  color?: string;
}) {
  const progress = useRef(grow && !reducedMotion() ? 0 : 1);
  const tokenName = color ?? CLASS_TOKEN[source.material];
  const draw = useCallback<Draw>(
    (c, w, h) => drawGlyph(c, source, w / 2, h / 2, Math.min(w, h), rgba(tokenName), progress.current),
    [source, tokenName],
  );
  const ref = useDrawing(draw);

  useEffect(() => {
    if (progress.current === 1) return;
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 700);
      progress.current = 1 - 2 ** (-10 * t) * (1 - t);
      const canvas = ref.current;
      const c = canvas?.getContext('2d');
      if (canvas && c) {
        c.clearRect(0, 0, canvas.clientWidth, canvas.clientHeight);
        draw(c, canvas.clientWidth, canvas.clientHeight);
      }
      if (t < 1) frame = requestAnimationFrame(step);
      else progress.current = 1;
    };
    frame = requestAnimationFrame(step);
    return () => {
      cancelAnimationFrame(frame);
      progress.current = 1;
    };
  }, [draw, ref]);

  return (
    <canvas
      ref={ref}
      role="img"
      aria-label={label ?? `${CLASS_NAMES[source.material]} sound glyph`}
      style={{ width: size, height: size }}
      className="shrink-0"
    />
  );
}
