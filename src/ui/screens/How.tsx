import { useEffect, useRef, useState, type ReactNode } from 'react';
import { decodeWav } from '../../audio/wav';
import { CLASS_NAMES } from '../../ml/classes';
import type { Trace } from '../../ml/types';
import { binFor, judge } from '../../rules/engine';
import { loadSampleIndex } from '../../store/demo';
import { trace, useLive } from '../../store/runtime';
import { activePreset, useSettings } from '../../store/settings';
import { fit } from '../../viz/canvas';
import { drawStep, STEPS, type Step } from '../../viz/walkthrough';
import { ButtonLink, Notice, percent } from '../components/kit';

/** The loaded model's own held-out score, so this page can never claim more than was measured. */
function MeasuredAccuracy() {
  const e = useLive((s) => s.head?.evaluation);
  if (!e) return null;
  return (
    <>
      On recording sessions it had never heard, it was right{' '}
      <span className="data text-paper">{percent(e.accuracy)}</span> of the time.
    </>
  );
}

/** Run the first recorded glass sample through the real pipeline, keeping every stage. */
function useTrace(): { t: Trace | null; error: string | null } {
  const [t, setT] = useState<Trace | null>(null);
  const [error, setError] = useState<string | null>(null);
  const ready = useLive((s) => s.model === 'ready');
  useEffect(() => {
    if (!ready) return;
    (async () => {
      const glass = (await loadSampleIndex()).find((s) => s.label === 'glass');
      if (!glass) throw new Error('No recorded glass sample is installed');
      const r = await fetch(new URL(`samples/${glass.file}`, document.baseURI));
      const { samples, sampleRate } = decodeWav(new Uint8Array(await r.arrayBuffer()));
      setT(await trace(samples, sampleRate));
    })().catch((e: Error) => setError(e.message));
  }, [ready]);
  return { t, error };
}

/** The sentence for the final step, judged by the rules engine on the traced result. */
function Verdict({ t }: { t: Trace }) {
  const settings = useSettings();
  const preset = activePreset(settings);
  const d = t.detection.decision;
  if (!d) return <p>With no trained model there is nothing to judge yet.</p>;
  const v = judge(d, binFor(preset, 'mixed'), preset);
  const bin = preset.bins.mixed ?? 'first bin';
  return (
    <>
      <p>
        The rules are a plain list per region: which material goes where, and one sentence to say about it. No AI is
        involved in this step.
      </p>
      <p className="text-paper">
        {v.kind === 'wrong' &&
          `${CLASS_NAMES[v.material]} in the ${bin.toLowerCase()}, under “${preset.name}”: wrong bin. “${v.instruction}”`}
        {v.kind === 'correct' &&
          `${CLASS_NAMES[v.material]} in the ${bin.toLowerCase()}, under “${preset.name}”: right bin. A quiet chime, nothing more.`}
        {v.kind === 'unsure' &&
          `On this recording the model was only ${percent(d.confidence)} sure, so it stays quiet and logs “not sure”.`}
        {v.kind === 'ignored' && 'On this recording the model heard background noise, so nothing happens.'}
      </p>
    </>
  );
}

const COPY: Record<Exclude<Step, 'verdict'>, { title: string; body: (t: Trace) => ReactNode }> = {
  wave: {
    title: 'Something lands.',
    body: () =>
      'The microphone runs raw. Phones normally clean up sound for calls, and that would erase the very thing we need: the sharp edge of an impact.',
  },
  onset: {
    title: 'Was that an impact?',
    body: () =>
      'Every 11 milliseconds at most, the phone measures how much the spectrum just changed. The bar it must clear moves with the room, so a humming fridge raises it. Impacts also have to rise in under 15 milliseconds, which rules out most speech and music.',
  },
  cut: {
    title: 'Keep one second. Forget the rest.',
    body: () =>
      'A tenth of a second before the impact, nine tenths after. Everything outside that window is overwritten within three seconds.',
  },
  spectrogram: {
    title: 'Sound, unrolled.',
    body: () => 'Split by pitch over time, materials look different. Glass holds bright lines. Card is a smudge.',
  },
  embedding: {
    title: 'What a well-travelled ear notices.',
    body: (t) => (
      <>
        YAMNet, a network Google trained on AudioSet, turns the clip into 1,024 numbers. Its own best guess for this
        recording was “{t.detection.heard[0]?.name}”. We keep the numbers and ignore the guess, unless it confidently
        hears speech or music.
      </>
    ),
  },
  physical: {
    title: 'What a physicist would measure.',
    body: (t) => (
      <>
        Pitch, brightness, noisiness, and how fast it fades. This one fell by 20 decibels in{' '}
        <span className="data text-paper">{Math.round(t.detection.fingerprint.decayMs)} ms</span>. These twelve numbers
        join the network’s, and they’re the ones we can explain.
      </>
    ),
  },
  probabilities: {
    title: 'A small network takes the vote.',
    body: (t) => (
      <>
        It weighs up everything above and gives each material a share. <MeasuredAccuracy /> From clip to answer took{' '}
        <span className="data text-paper">{Math.round(t.detection.latencyMs)} ms</span> just now, on this device.
      </>
    ),
  },
};

function Walkthrough({ t }: { t: Trace }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const items = useRef<(HTMLLIElement | null)[]>([]);
  useEffect(() => {
    let frame = 0;
    const render = () => {
      frame = 0;
      if (!canvas.current) return;
      const line = innerHeight * 0.72;
      let index = 0;
      let progress = 0;
      items.current.forEach((el, i) => {
        const r = el?.getBoundingClientRect();
        if (r && r.top < line) {
          index = i;
          progress = Math.min(1, (line - r.top) / r.height);
        }
      });
      if (index === 0) progress = 1; // the panel is on screen before any scrolling, so never show it empty
      const f = fit(canvas.current);
      if (f) drawStep(f.c, f.w, f.h, t, STEPS[index]!, progress);
    };
    const ask = () => (frame ||= requestAnimationFrame(render));
    ask();
    window.addEventListener('scroll', ask, { passive: true });
    window.addEventListener('resize', ask);
    const theme = new MutationObserver(ask);
    theme.observe(document.documentElement, { attributeFilter: ['data-theme'] });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', ask);
      window.removeEventListener('resize', ask);
      theme.disconnect();
    };
  }, [t]);
  return (
    <div className="md:grid md:grid-cols-[1.15fr_1fr] md:gap-14">
      <div className="sticky top-0 z-10 bg-ink py-3 md:h-dvh md:py-16">
        <canvas
          ref={canvas}
          className="panel h-[42dvh] w-full md:h-full"
          role="img"
          aria-label="The pipeline stage described in the text, drawn from a real recording of glass"
        />
      </div>
      <ol>
        {STEPS.map((s, i) => (
          <li
            key={s}
            ref={(el) => {
              items.current[i] = el;
            }}
            className="flex min-h-[58dvh] flex-col justify-center py-10 md:min-h-[85dvh]"
          >
            <h2 className="font-display text-title">{s === 'verdict' ? 'Right bin, or not?' : COPY[s].title}</h2>
            <div className="mt-4 max-w-[46ch] space-y-3 text-lg leading-relaxed text-fog">
              {s === 'verdict' ? <Verdict t={t} /> : <p>{COPY[s].body(t)}</p>}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

const WHY = [
  ['It works in the dark.', 'The inside of a bin has no light. Sound carries anyway.'],
  [
    'Nothing to wipe clean.',
    'A lens under a bin lid gets splashed and cracked. A microphone can sit behind a small hole.',
  ],
  ['It can’t see you.', 'No image is ever taken, and the second of sound is thrown away once it has been read.'],
  ['It runs on old hardware.', 'One second of audio is far less to process than video, so a retired phone is enough.'],
];

const LIMITS = [
  [
    'The starter model is weak.',
    'It learned from one person’s phone and a library of public sounds. Record your own bin in the Lab before you rely on it.',
  ],
  ['Soft items are quiet.', 'Film, crisp packets and tissue often make no impact at all. Binaural will miss them.'],
  ['Dirt is silent.', 'It can’t tell a clean jar from one half full of sauce.'],
  ['A full bin muffles.', 'Landing on a pile damps the ring, so expect more “not sure” as the bin fills up.'],
  ['One second is a window.', 'Two items dropped together are heard as one.'],
];

export function How() {
  const { t, error } = useTrace();
  return (
    <div className="mx-auto max-w-6xl px-5 pb-28 pt-12 md:px-10 md:pt-16">
      <header className="mb-10">
        <h1 className="max-w-[14ch] font-display text-hero">One second, taken apart.</h1>
        <p className="mt-6 max-w-[56ch] text-lg leading-relaxed text-fog">
          Follow a real recording of glass through the real pipeline. Every picture below was computed on your device
          when this page opened.
        </p>
      </header>
      {error && <Notice tone="warn">{error}</Notice>}
      {t ? (
        <Walkthrough t={t} />
      ) : (
        !error && (
          <div className="grid min-h-[60dvh] place-items-center text-fog">Running the recording through the model…</div>
        )
      )}

      <section className="border-t py-20">
        <h2 className="font-display text-title">Why not a camera?</h2>
        <dl className="mt-10 grid gap-x-12 gap-y-8 sm:grid-cols-2">
          {WHY.map(([a, b]) => (
            <div key={a}>
              <dt className="text-xl">{a}</dt>
              <dd className="mt-2 max-w-[44ch] text-fog">{b}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className="border-t py-20">
        <h2 className="font-display text-title">What it can’t do</h2>
        <dl className="mt-10 grid gap-x-12 gap-y-8 sm:grid-cols-2">
          {LIMITS.map(([a, b]) => (
            <div key={a}>
              <dt className="text-xl">{a}</dt>
              <dd className="mt-2 max-w-[44ch] text-fog">{b}</dd>
            </div>
          ))}
        </dl>
        <h3 className="mt-14 font-display text-heading">Next</h3>
        <p className="mt-3 max-w-[60ch] text-fog">
          Far more recordings, from far more bins. More materials, starting with foil and cartons. A cheap microphone
          lid that runs without a phone.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink to="/lab" variant="primary">
            See the evaluation
          </ButtonLink>
          <ButtonLink to="/listen">Try it</ButtonLink>
        </div>
      </section>
      <section className="border-t py-20">
        <h2 className="font-display text-title">Credits</h2>
        <p className="mt-6 max-w-[60ch] text-fog">
          Starter model trained on Edge Impulse’s ‘Sorting Trash’ dataset (Apache-2.0) and clips from FSD50K (Freesound,
          Creative Commons licences; see the FSD50K attribution list). Audio features from Google’s YAMNet.
        </p>
      </section>
    </div>
  );
}
