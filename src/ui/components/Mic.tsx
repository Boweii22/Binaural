import { useEffect, useState } from 'react';
import type { MicProblem } from '../../audio/engine';
import { CLASS_NAMES } from '../../ml/classes';
import { loadSampleIndex, type SampleInfo } from '../../store/demo';
import { boot, playSample, startListening, stopListening, useLive } from '../../store/runtime';
import { Glyph } from './Glyph';
import { Button, ButtonLink, cx, Notice } from './kit';

let claims = 0;

/**
 * Hold the microphone while a listening screen is open. If it was already on, it stays on across
 * navigation; when the last listening screen closes, it is released.
 */
export function useMicClaim(): void {
  useEffect(() => {
    claims++;
    return () => {
      claims--;
      setTimeout(() => claims === 0 && useLive.getState().mic === 'on' && stopListening(), 400);
    };
  }, []);
}

const COPY: Record<MicProblem, { title: string; text: string }> = {
  denied: {
    title: 'The microphone is blocked',
    text: 'Binaural needs it to hear things land. The sound never leaves this device.',
  },
  missing: { title: 'No microphone found', text: 'Plug one in, or open Binaural on a phone.' },
  busy: { title: 'Something else has the microphone', text: 'Close the other app or call, then try again.' },
  insecure: {
    title: 'This page needs HTTPS',
    text: 'Browsers only allow the microphone on secure addresses or localhost.',
  },
};

/** Steps for the browser actually in use. */
function steps(): string[] {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (ios)
    return [
      'Open the page menu in the address bar.',
      'Choose Website Settings, then Microphone, then Allow.',
      'Reload this page.',
    ];
  if (/Android/.test(ua))
    return ['Tap the icon to the left of the address.', 'Open Permissions and allow Microphone.', 'Reload this page.'];
  if (/Firefox/.test(ua))
    return ['Click the microphone icon in the address bar.', 'Remove the block.', 'Reload this page and choose Allow.'];
  if (/Safari/.test(ua) && !/Chrome/.test(ua))
    return ['Open Safari, then Settings for This Website.', 'Set Microphone to Allow.', 'Reload this page.'];
  return ['Click the icon to the left of the address.', 'Set Microphone to Allow.', 'Reload this page.'];
}

/** Elegant dead-end handling: what went wrong, how to fix it, and a way to carry on regardless. */
export function MicRecovery({ problem }: { problem: MicProblem }) {
  return (
    <section className="mx-auto max-w-md" aria-labelledby="mic-problem">
      <h2 id="mic-problem" className="font-display text-heading">
        {COPY[problem].title}
      </h2>
      <p className="mt-2 text-fog">{COPY[problem].text}</p>
      {problem === 'denied' && (
        <ol className="mt-4 grid gap-2">
          {steps().map((s, i) => (
            <li key={s} className="flex gap-3">
              <span className="data text-fog">{i + 1}</span>
              {s}
            </li>
          ))}
        </ol>
      )}
      <div className="mt-5">
        <Button variant="primary" onClick={() => void startListening()}>
          Try again
        </Button>
      </div>
      <p className="mb-3 mt-8 text-fog">Or carry on without a microphone:</p>
      <SamplePlayer />
    </section>
  );
}

/** Real stored recordings, played through the same pipeline as the microphone. */
export function SamplePlayer() {
  const [samples, setSamples] = useState<SampleInfo[]>([]);
  const [error, setError] = useState<string | null>(null);
  const playing = useLive((s) => s.samplePlaying);
  const ready = useLive((s) => s.model === 'ready');
  useEffect(() => {
    loadSampleIndex().then(setSamples, (e: Error) => setError(e.message));
  }, []);
  if (error) return <Notice tone="warn">{error}</Notice>;
  return (
    <div>
      <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6">
        {samples.map((s, i) => {
          const n = samples.slice(0, i + 1).filter((x) => x.label === s.label).length;
          return (
            <li key={s.file}>
              <button
                type="button"
                disabled={!ready || playing !== null}
                onClick={() => void playSample(s.file).catch((e: Error) => setError(e.message))}
                aria-label={`Play recorded sample: ${CLASS_NAMES[s.label]} ${n}`}
                className={cx(
                  'flex w-full flex-col items-center gap-1 rounded border bg-graphite px-1 py-2 transition-colors hover:border-fog disabled:opacity-50',
                  playing === s.file && 'border-paper !opacity-100',
                )}
              >
                <Glyph source={{ bands: s.bands, decayMs: s.decayMs, material: s.label }} size={44} />
                <span className="text-sm text-fog">
                  {CLASS_NAMES[s.label]} {n}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
      <p className="mt-3 text-sm text-fog">
        Real recordings, kept out of the model’s training. Each one runs through the same pipeline as the microphone.
      </p>
      <p className="mt-2 text-sm text-fog">
        The starter model is cautious by design. Calibrate it to your own bin (Bin → Calibrate) for confident answers.
      </p>
    </div>
  );
}

/** Conditions that affect every listening screen. */
export function ListeningNotices() {
  const { model, modelError, head, prototypes, slowBackend, mic, audioRunning } = useLive();
  return (
    <div className="grid gap-2 empty:hidden">
      {model === 'failed' && (
        <Notice tone="warn">
          <span className="min-w-0 flex-1">{modelError}</span>
          <Button onClick={() => void boot()}>Try again</Button>
        </Notice>
      )}
      {model === 'ready' && !head && prototypes.length === 0 && (
        <Notice>
          <span className="min-w-0 flex-1">No trained model yet, so Binaural can hear impacts but not name them.</span>
          <ButtonLink to="/lab">Open the Lab</ButtonLink>
        </Notice>
      )}
      {slowBackend && <Notice>No graphics acceleration here. Results will take longer than usual.</Notice>}
      {mic === 'on' && !audioRunning && (
        <Notice tone="warn">Listening was paused by your device. Tap anywhere to carry on.</Notice>
      )}
    </div>
  );
}
