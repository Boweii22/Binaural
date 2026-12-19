import { useState } from 'react';
import { startListening, stopListening, useLive } from '../../store/runtime';
import { Button } from '../components/kit';
import { LiveField } from '../components/LiveField';
import { ListeningNotices, MicRecovery, SamplePlayer, useMicClaim } from '../components/Mic';
import { FingerprintCard, ProbabilityBars, ResultHero, SessionStrip } from '../components/Result';

export function Listen() {
  useMicClaim();
  const { mic, micProblem, latest, model, backend, analysing, samplePlaying } = useLive();
  const [samples, setSamples] = useState(false);
  const status =
    model === 'loading'
      ? 'Warming up…'
      : samplePlaying
        ? 'Playing a recorded sample'
        : analysing
          ? 'Heard something…'
          : mic === 'on'
            ? 'Listening…'
            : 'Not listening';

  return (
    <div className="pb-24 md:pb-0">
      <h1 className="sr-only">Listen</h1>
      <section className="relative flex min-h-[78dvh] flex-col overflow-hidden border-b">
        <LiveField waveAt={0.82} />
        <div className="relative z-10 flex items-center justify-between gap-4 p-5">
          <p className="text-paper">{status}</p>
          <div className="flex gap-2">
            <Button variant="quiet" onClick={() => setSamples((v) => !v)} aria-expanded={samples}>
              Samples
            </Button>
            {mic === 'on' ? (
              <Button className="bg-ink" onClick={stopListening}>
                Stop
              </Button>
            ) : (
              <Button variant="primary" disabled={mic === 'starting'} onClick={() => void startListening()}>
                Start listening
              </Button>
            )}
          </div>
        </div>
        <div className="relative z-10 mx-auto w-full max-w-xl px-5">
          <ListeningNotices />
          {samples && (
            <div className="panel mt-2 p-4">
              <SamplePlayer />
            </div>
          )}
        </div>
        <div className="relative z-10 flex flex-1 items-center justify-center bg-[radial-gradient(closest-side,rgb(var(--ink)/0.82)_35%,transparent)] px-5 py-8">
          {latest ? (
            <ResultHero heard={latest} />
          ) : micProblem ? (
            <div className="panel p-6">
              <MicRecovery problem={micProblem} />
            </div>
          ) : (
            <p className="max-w-[22ch] text-center font-display text-title text-paper">
              {mic === 'on' ? 'Drop something. Tap a glass. Knock a can.' : 'Silence is dark. Sound is light.'}
            </p>
          )}
        </div>
        <div className="relative z-10 min-h-14 px-5 pb-3">
          <SessionStrip />
        </div>
      </section>
      {latest && (
        <div className="mx-auto grid max-w-5xl gap-12 px-5 py-12 md:grid-cols-[3fr_2fr] md:px-10">
          <FingerprintCard heard={latest} />
          <section aria-label="Probabilities">
            <h2 className="font-display text-heading">What it weighed up</h2>
            <div className="mt-5">
              <ProbabilityBars heard={latest} />
            </div>
            <p className="mt-5 text-sm leading-relaxed text-fog">
              YAMNet’s own guess was “{latest.heard[0]?.name}”. Binaural listens for one second, then took{' '}
              <span className="data">{Math.round(latest.latencyMs)} ms</span> to decide
              {backend && (
                <>
                  {' '}
                  on <span className="data">{backend}</span>
                </>
              )}
              .
            </p>
          </section>
        </div>
      )}
    </div>
  );
}
