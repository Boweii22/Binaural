import { useEffect, useRef, type RefObject } from 'react';

/** Size a canvas to its CSS box at device resolution and return a context scaled to CSS pixels. */
export function fit(canvas: HTMLCanvasElement): { c: CanvasRenderingContext2D; w: number; h: number } | null {
  const c = canvas.getContext('2d');
  if (!c) return null;
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  c.setTransform(dpr, 0, 0, dpr, 0, 0);
  c.clearRect(0, 0, w, h);
  return { c, w, h };
}

export type Draw = (c: CanvasRenderingContext2D, w: number, h: number) => void;

/** Redraw a static canvas whenever `draw` changes, it is resized, or the theme switches. */
export function useDrawing(draw: Draw): RefObject<HTMLCanvasElement> {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const render = () => {
      const f = fit(canvas);
      if (f && f.w > 0) draw(f.c, f.w, f.h);
    };
    render();
    const size = new ResizeObserver(render);
    size.observe(canvas);
    const theme = new MutationObserver(render);
    theme.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    return () => {
      size.disconnect();
      theme.disconnect();
    };
  }, [draw]);
  return ref;
}

/** Offer a blob as a download. */
export function download(blob: Blob, name: string): void {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
}

/** Render a drawing off-screen at 2x on the theme background and download it as PNG. */
export async function exportPng(draw: Draw, w: number, h: number, name: string, background: string): Promise<void> {
  const canvas = document.createElement('canvas');
  canvas.width = w * 2;
  canvas.height = h * 2;
  const c = canvas.getContext('2d')!;
  c.scale(2, 2);
  c.fillStyle = background;
  c.fillRect(0, 0, w, h);
  await document.fonts.ready;
  draw(c, w, h);
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/png'));
  if (blob) download(blob, name);
}
