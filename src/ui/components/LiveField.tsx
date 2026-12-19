import { useEffect, useRef, useState } from 'react';
import { engine, onDetection, useLive } from '../../store/runtime';
import { useSettings } from '../../store/settings';
import { fit } from '../../viz/canvas';
import { CLASS_TOKEN, reducedMotion, rgba, token } from '../../viz/color';
import { Spectrogram } from '../../viz/spectrogram';
import { shownClass } from './Result';

const IDLE_AFTER_MS = 10_000;
const IDLE_FRAME_MS = 1000 / 15;

/** Draw the current waveform through the vertical middle of the canvas. */
function drawWave(
  canvas: HTMLCanvasElement,
  samples: Float32Array<ArrayBuffer>,
  analyser: AnalyserNode | null,
  color: string,
  gain: number,
  at: number,
) {
  const f = fit(canvas);
  if (!f) return;
  const { c, w, h } = f;
  if (analyser) analyser.getFloatTimeDomainData(samples);
  else {
    // Nothing is listening yet: the line breathes.
    const t = performance.now() / 1000;
    const breath = reducedMotion() ? 0 : 0.012 * (1 + Math.sin(t * 1.4));
    for (let i = 0; i < samples.length; i++) {
      const p = i / samples.length;
      samples[i] = breath * Math.sin(p * 22 + t * 1.8) * Math.sin(p * Math.PI) ** 2;
    }
  }
  c.strokeStyle = color;
  c.lineWidth = 1.25;
  c.beginPath();
  for (let x = 0; x <= w; x += 1.5) {
    const v = samples[Math.min(samples.length - 1, Math.floor((x / w) * samples.length))]!;
    c.lineTo(x, h * at - Math.max(-1, Math.min(1, v * gain)) * h * Math.min(0.46, 1 - at));
  }
  c.stroke();
}

/**
 * The live sound field: spectrogram waterfall, waveform on top, a shockwave at each impact and a
 * brief wash of the material’s colour. Drops to 15 fps when nothing is happening.
 */
export function LiveField({ spectrogram = true, waveAt = 0.5 }: { spectrogram?: boolean; waveAt?: number }) {
  const glRef = useRef<HTMLCanvasElement>(null);
  const waveRef = useRef<HTMLCanvasElement>(null);
  const washRef = useRef<HTMLDivElement>(null);
  const lowPower = useSettings((s) => s.lowPower);
  const [noGl, setNoGl] = useState(false);
  const showField = spectrogram && !lowPower && !noGl;

  useEffect(() => {
    if (lowPower) return;
    let field: Spectrogram | null = null;
    if (showField && glRef.current) {
      try {
        field = new Spectrogram(glRef.current);
      } catch {
        setNoGl(true);
        return;
      }
    }
    const samples = new Float32Array(2048);
    let frame = 0;
    let drawn = 0;
    let busyUntil = performance.now() + IDLE_AFTER_MS;
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      if (now > busyUntil && now - drawn < IDLE_FRAME_MS) return;
      drawn = now;
      const { mic, samplePlaying } = useLive.getState();
      const live = mic === 'on' || samplePlaying !== null ? engine.analyser : null;
      field?.draw(live);
      if (waveRef.current)
        drawWave(waveRef.current, samples, live, rgba('text', field ? 0.55 : 0.9), live ? 2.5 : 1, waveAt);
    };
    frame = requestAnimationFrame(loop);

    const calm = reducedMotion();
    const offOnset = useLive.subscribe((s, prev) => {
      if (s.onsetAt === prev.onsetAt || s.onsetAt === null) return;
      busyUntil = performance.now() + IDLE_AFTER_MS;
      if (!calm) field?.ripple(1200, (Date.now() - s.onsetAt) / 1000, token('text'), 0.55);
    });
    const offDetection = onDetection((d) => {
      const name = CLASS_TOKEN[shownClass(d)];
      const { onsetAt } = useLive.getState();
      if (!calm) field?.ripple(d.fingerprint.dominantHz, (Date.now() - (onsetAt ?? Date.now())) / 1000, token(name), 1);
      if (washRef.current) {
        washRef.current.style.backgroundColor = rgba(name);
        washRef.current.animate([{ opacity: 0.08 }, { opacity: 0 }], { duration: 1400, easing: 'ease-out' });
      }
    });
    const theme = new MutationObserver(() => field?.theme());
    theme.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    return () => {
      cancelAnimationFrame(frame);
      offOnset();
      offDetection();
      theme.disconnect();
    };
  }, [lowPower, showField, waveAt]);

  return (
    <div className="absolute inset-0 overflow-hidden" aria-hidden>
      {showField && <canvas ref={glRef} className="absolute inset-0 h-full w-full" />}
      {!lowPower && <canvas ref={waveRef} className="absolute inset-0 h-full w-full" />}
      <div ref={washRef} className="absolute inset-0 opacity-0" />
    </div>
  );
}
