import { motion } from 'framer-motion';
import { useState } from 'react';
import { startListening, useLive } from '../../store/runtime';
import { Button, ButtonLink } from '../components/kit';
import { LiveField } from '../components/LiveField';
import { ListeningNotices, MicRecovery, SamplePlayer, useMicClaim } from '../components/Mic';
import { ResultHero, SessionStrip } from '../components/Result';

const reveal = {
  initial: { opacity: 0, y: 24 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: '-15%' },
  transition: { type: 'spring', stiffness: 90, damping: 20 },
} as const;

export function Landing() {
  useMicClaim();
  const { mic, micProblem, model, latest, analysing } = useLive();
  const [samples, setSamples] = useState(false);
  const started = mic === 'on' || latest !== null;

  return (
    <div className="bg-ink">
      <section className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden px-5 py-16">
        <LiveField spectrogram={mic === 'on'} />
        <div className="relative z-10 flex w-full max-w-4xl flex-col items-center text-center">
          {micProblem ? (
            <div className="text-left">
              {latest && <ResultHero heard={latest} size={180} />}
              <div className="mt-8">
                <MicRecovery problem={micProblem} />
              </div>
            </div>
          ) : latest ? (
            <ResultHero heard={latest} />
          ) : mic === 'on' ? (
            <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
              <h1 className="font-display text-hero">{analysing ? 'Heard something…' : 'Listening…'}</h1>
              <p className="mt-5 text-lg text-fog">Tap a glass. Knock a can. Drop a paper cup on your desk.</p>
            </motion.div>
          ) : (
            // Two equal rows, so the breathing line passes through the gap between them.
            <div className="grid grid-rows-[1fr_1fr] justify-items-center gap-28">
              <motion.h1
                initial={{ y: 16 }}
                animate={{ y: 0 }}
                transition={{ duration: 1.2, ease: [0.16, 1, 0.3, 1] }}
                className="max-w-[14ch] self-end font-display text-hero"
              >
                This AI can’t see. It doesn’t need to.
              </motion.h1>
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1, delay: 1.3 }}>
                <Button
                  variant="primary"
                  className="min-h-14 px-8 text-lg"
                  disabled={mic === 'starting'}
                  onClick={() => void startListening()}
                >
                  Start listening
                </Button>
                <p className="mt-4 text-fog">
                  Then tap a glass.{' '}
                  <button
                    type="button"
                    className="min-h-11 underline decoration-fog/50 underline-offset-4 hover:text-paper"
                    onClick={() => setSamples((v) => !v)}
                    aria-expanded={samples}
                  >
                    No microphone? Play recorded samples
                  </button>
                </p>
              </motion.div>
            </div>
          )}
          {mic === 'on' && model === 'loading' && (
            <p className="mt-4 text-fog">Warming up the model. The first visit takes a moment.</p>
          )}
          <div className="mt-6 w-full max-w-xl text-left">
            <ListeningNotices />
          </div>
          {(samples || (started && !micProblem)) && (
            <div className="mt-8 flex w-full max-w-xl flex-col items-center gap-6">
              <SessionStrip />
              {samples && (
                <div className="w-full bg-ink text-left">
                  <SamplePlayer />
                </div>
              )}
              {started && (
                <div className="flex flex-wrap justify-center gap-3">
                  <ButtonLink to="/listen">Open the full instrument</ButtonLink>
                  {!samples && (
                    <Button variant="quiet" onClick={() => setSamples(true)}>
                      Play recorded samples
                    </Button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </section>

      <div className="mx-auto max-w-5xl px-5 md:px-10">
        <motion.section {...reveal} className="border-t py-24 md:py-36">
          <h2 className="max-w-[18ch] font-display text-hero">One wrong jar can spoil the load.</h2>
          <p className="mt-8 max-w-[54ch] text-lg leading-relaxed text-fog">
            Glass breaks into the paper. Food soaks the card. Sorting plants catch what they can and throw out what they
            can’t, and nobody ever tells the household which item did it. The only moment anyone can fix it is the
            second it goes in the bin.
          </p>
        </motion.section>

        <motion.section {...reveal} className="grid gap-12 border-t py-24 md:grid-cols-2 md:py-36">
          <h2 className="font-display text-title">Every material answers when it lands.</h2>
          <div className="space-y-5 text-lg leading-relaxed text-fog">
            <p>
              <span className="text-glass">Glass</span> is stiff and rings high.{' '}
              <span className="text-metal">Metal</span> clangs on several notes at once.{' '}
              <span className="text-plastic">Plastic</span> knocks and stops. <span className="text-kraft">Paper</span>{' '}
              barely speaks.
            </p>
            <p>
              Binaural measures that one second of sound, compares it with what it has learned, and names the material.
              When it can’t tell, it says so.
            </p>
          </div>
        </motion.section>

        <motion.section {...reveal} className="border-t py-24 md:py-36">
          <h2 className="max-w-[16ch] font-display text-hero">Any old phone. Any bin.</h2>
          <p className="mt-8 max-w-[54ch] text-lg leading-relaxed text-fog">
            Stick a retired phone inside the lid. It wakes to the sound of something landing, speaks up if it’s the
            wrong bin, and keeps quiet otherwise. There’s no camera, no account and no server. The audio is analysed on
            the phone and then discarded.
          </p>
          <div className="mt-10 flex flex-wrap gap-3">
            <ButtonLink to="/bin" variant="primary">
              Set up a bin
            </ButtonLink>
            <ButtonLink to="/how">See how it works</ButtonLink>
          </div>
        </motion.section>
      </div>
      <footer className="border-t px-5 py-10 text-center text-fog">Binaural. Recycling, by ear.</footer>
    </div>
  );
}
