import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { useEffect, useMemo, useRef, useState } from 'react';
import { chimeCorrect, chimeWrong, speak } from '../../audio/sounds';
import { CLASS_NAMES } from '../../ml/classes';
import { judge } from '../../rules/engine';
import type { Verdict } from '../../rules/types';
import { loadEvents, logEvent, useEvents } from '../../store/events';
import { useBattery, useWakeLock } from '../../store/kiosk';
import {
  engine,
  onDetection,
  startListening,
  stopListening,
  useLive,
  whileMuted,
  type Heard,
} from '../../store/runtime';
import { activePreset, useSettings } from '../../store/settings';
import { startOfDay } from '../../store/stats';
import { BinPicker } from '../components/BinPicker';
import { Glyph } from '../components/Glyph';
import { Button, ButtonLink, cx, Notice, Page, percent, Toggle } from '../components/kit';
import { ListeningNotices, MicRecovery, SamplePlayer, useMicClaim } from '../components/Mic';
import { MOTION } from '../components/Result';

const SHOW_MS = 5000;

/** Cross-section of a bin with the phone under the lid, microphone down. */
function MountDiagram() {
  return (
    <svg
      viewBox="0 0 320 210"
      className="w-full max-w-sm text-fog"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      role="img"
      aria-label="A phone taped to the inside of a bin lid, microphone end pointing down into the bin"
    >
      <path d="M62 78l16 118h124l16-118" />
      <path d="M52 78h176" />
      <path d="M56 72L196 12" strokeWidth="4" />
      <g transform="translate(84 70) rotate(-23)" className="text-paper">
        <rect x="0" y="0" width="82" height="12" rx="2.5" stroke="currentColor" strokeWidth="1.6" />
        <circle cx="5" cy="13" r="1.6" fill="currentColor" stroke="none" />
      </g>
      <g className="text-glass" stroke="currentColor">
        <path d="M112 118a30 30 0 0 1 2 26M122 112a44 44 0 0 1 3 38M132 106a58 58 0 0 1 4 50" strokeOpacity=".8" />
      </g>
      <path d="M134 168h22v-16l-5-7v-9h-12v9l-5 7z" className="text-paper" stroke="currentColor" />
      <path d="M180 40h46" strokeDasharray="2 3" />
      <text x="232" y="44" fill="currentColor" stroke="none" fontSize="12" className="font-sans">
        phone
      </text>
      <path d="M94 92L30 104" strokeDasharray="2 3" />
      <text x="2" y="120" fill="currentColor" stroke="none" fontSize="12" className="font-sans">
        mic
      </text>
    </svg>
  );
}

function Kiosk({ onExit }: { onExit: () => void }) {
  const settings = useSettings();
  const { bin, silent, lowPower } = settings;
  const { mic, micProblem, audioRunning, samplePlaying } = useLive();
  const events = useEvents((s) => s.events);
  const [shown, setShown] = useState<{ heard: Heard; verdict: Verdict } | null>(null);
  const [wasAway, setWasAway] = useState(false);
  const [samples, setSamples] = useState(false);
  const awake = useWakeLock(true);
  const battery = useBattery(true);
  const reduce = useReducedMotion();
  const active = mic === 'on' || samplePlaying !== null;
  const model = useLive((s) => s.model);
  // Ready once the model is loaded and warmed up and the microphone has had a moment to settle.
  const [settled, setSettled] = useState(false);
  useEffect(() => {
    if (mic !== 'on') return setSettled(false);
    const t = setTimeout(() => setSettled(true), 600);
    return () => clearTimeout(t);
  }, [mic]);
  const ready = model === 'ready' && (settled || samplePlaying !== null);
  const readyRef = useRef(ready);
  readyRef.current = ready;

  useEffect(
    () =>
      onDetection((heard) => {
        if (!heard.decision || !readyRef.current) return;
        const s = useSettings.getState();
        const verdict = judge(heard.decision, s.bin, activePreset(s));
        void logEvent(heard, verdict, s.bin, s.silent);
        if (s.silent || verdict.kind === 'ignored' || verdict.kind === 'unsure') return;
        setShown({ heard, verdict });
        void whileMuted(async () => {
          if (verdict.kind === 'correct') {
            chimeCorrect(engine.ctx!);
            await new Promise((r) => setTimeout(r, 800));
            return;
          }
          chimeWrong(engine.ctx!);
          navigator.vibrate?.([120, 60, 120]);
          await new Promise((r) => setTimeout(r, 550));
          if (s.voice) await speak(verdict.instruction, s.voiceURI);
        });
      }),
    [],
  );

  // Always dark, whatever the theme: it lives inside a bin and a lit screen costs battery.
  useEffect(() => {
    const root = document.documentElement;
    const before = root.dataset['theme'];
    root.dataset['theme'] = 'dark';
    return () => {
      root.dataset['theme'] = before;
    };
  }, []);

  useEffect(() => {
    if (!shown) return;
    const t = setTimeout(() => setShown(null), SHOW_MS);
    return () => clearTimeout(t);
  }, [shown]);

  useEffect(() => {
    const seen = () => document.visibilityState === 'hidden' && setWasAway(true);
    document.addEventListener('visibilitychange', seen);
    return () => document.removeEventListener('visibilitychange', seen);
  }, []);

  const today = startOfDay(Date.now());
  const right = events.filter((e) => e.at >= today && e.verdict === 'correct' && !e.demo).length;
  const verdict = shown?.verdict;
  const wrong = verdict?.kind === 'wrong';

  return (
    <div
      className={cx(
        'fixed inset-0 z-50 flex flex-col overflow-auto text-paper transition-colors duration-300',
        wrong ? 'bg-wrong' : 'bg-ink',
      )}
    >
      <div role="status" aria-live="assertive" className="sr-only">
        {shown &&
          verdict?.kind === 'correct' &&
          `${CLASS_NAMES[verdict.material]}, ${percent(shown.heard.decision!.confidence)} confident, right bin.`}
        {shown &&
          verdict?.kind === 'wrong' &&
          `${CLASS_NAMES[verdict.material]}, ${percent(shown.heard.decision!.confidence)} confident, wrong bin: goes in the ${verdict.goesIn}.`}
      </div>
      <header className={cx('flex items-center justify-between gap-4 p-5', wrong && 'text-ink')}>
        <div>
          <h1 className="text-lg">{bin.name}</h1>
          {silent && <p className="text-sm text-fog">Silent mode: logging only, no alerts</p>}
        </div>
        <Button className={cx('bg-ink text-paper')} onClick={onExit}>
          Exit
        </Button>
      </header>

      <div className="mx-auto grid w-full max-w-xl gap-2 px-5">
        {wasAway && (
          <Notice tone="warn">
            <span className="min-w-0 flex-1">
              The app was in the background, so drops in that time were missed.{' '}
              {audioRunning ? 'Listening again now.' : 'Tap to resume.'}
            </span>
            <Button variant="quiet" onClick={() => setWasAway(false)}>
              OK
            </Button>
          </Notice>
        )}
        <ListeningNotices />
        {micProblem && !samplePlaying && !shown && <MicRecovery problem={micProblem} />}
      </div>

      <div className="relative flex flex-1 flex-col items-center justify-center px-5 py-10 text-center">
        <AnimatePresence mode="wait">
          {verdict?.kind === 'correct' && shown ? (
            <motion.div
              key={shown.heard.id}
              initial={reduce ? { opacity: 0 } : MOTION[verdict.material].initial}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0 }}
              transition={MOTION[verdict.material].transition}
              className="relative text-correct"
            >
              {!reduce && !lowPower && (
                <motion.span
                  aria-hidden
                  className="absolute left-1/2 top-1/2 -z-10 h-40 w-40 rounded-full bg-correct"
                  initial={{ x: '-50%', y: '-50%', scale: 0.4, opacity: 0.22 }}
                  animate={{ x: '-50%', y: '-50%', scale: 7, opacity: 0 }}
                  transition={{ duration: 1.6, ease: 'easeOut' }}
                />
              )}
              <div className="font-display text-material">Yes</div>
              <p className="mt-4 text-xl text-paper">{CLASS_NAMES[verdict.material]} belongs here.</p>
            </motion.div>
          ) : verdict?.kind === 'wrong' && shown ? (
            <motion.div
              key={shown.heard.id}
              initial={{ opacity: 0, scale: reduce ? 1 : 1.06 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              className="flex flex-col items-center text-ink"
            >
              <Glyph
                source={{
                  bands: shown.heard.bands,
                  decayMs: shown.heard.fingerprint.decayMs,
                  material: verdict.material,
                }}
                size={180}
                color="ink"
                grow
              />
              <div className="mt-4 font-display text-hero">Wrong bin</div>
              <p className="mt-4 text-2xl font-medium">
                {CLASS_NAMES[verdict.material]} → {verdict.goesIn}
              </p>
              <p className="mt-3 max-w-[34ch] text-lg">{verdict.instruction}</p>
            </motion.div>
          ) : (
            <motion.div key="idle" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
              <motion.div
                aria-hidden
                className="mx-auto mb-10 h-3 w-3 rounded-full bg-paper"
                animate={
                  active && ready && !reduce && !lowPower
                    ? { scale: [1, 1.7, 1], opacity: [0.9, 0.35, 0.9] }
                    : { opacity: active && ready ? 0.9 : 0.3 }
                }
                transition={{ duration: 2.8, repeat: Infinity, ease: 'easeInOut' }}
              />
              <div className="font-display text-hero">
                {active || mic === 'starting'
                  ? ready
                    ? 'Ready. Drop something in.'
                    : 'Getting ready…'
                  : 'Not listening'}
              </div>
              <p className="mt-5 text-fog">
                <motion.span
                  key={right}
                  initial={{ opacity: 0, y: reduce ? 0 : 8 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="data inline-block text-paper"
                >
                  {right}
                </motion.span>{' '}
                sorted right today
              </p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <footer
        className={cx(
          'flex flex-wrap items-center justify-between gap-x-6 gap-y-2 p-5 text-sm',
          wrong ? 'text-ink' : 'text-fog',
        )}
      >
        <span>Audio is analysed and discarded instantly.</span>
        <span className="data">
          {battery
            ? `${percent(battery.level)} ${battery.charging ? 'charging' : battery.hoursLeft ? `≈ ${battery.hoursLeft.toFixed(1)} h left` : 'battery, measuring drain'}`
            : 'Battery level hidden by this browser'}
          {awake === false && ' · screen may sleep'}
          {awake === null && ' · turn off auto-lock'}
        </span>
        {mic !== 'on' && (
          <div className="w-full">
            <div className="flex flex-wrap gap-2">
              <Button className="bg-ink text-paper" onClick={() => void startListening()}>
                Start the microphone
              </Button>
              <Button className="bg-ink text-paper" onClick={() => setSamples((v) => !v)} aria-expanded={samples}>
                Play recorded samples
              </Button>
            </div>
            {samples && (
              <div className="mt-3 max-w-xl bg-ink p-3 text-paper">
                <SamplePlayer />
              </div>
            )}
          </div>
        )}
      </footer>
    </div>
  );
}

export function Bin() {
  useMicClaim();
  const [running, setRunning] = useState(false);
  const { silent, voice, set, presetId, edited } = useSettings();
  const preset = useMemo(() => activePreset({ presetId, edited }), [presetId, edited]);
  const calibrated = useLive((s) => s.prototypes.length > 0);
  useEffect(() => void loadEvents(), []);

  if (running) {
    return (
      <Kiosk
        onExit={() => {
          if (useLive.getState().mic === 'on') stopListening();
          setRunning(false);
        }}
      />
    );
  }
  return (
    <Page
      title="Give a bin ears"
      intro="Pick the bin, fix the phone under the lid, and leave it. It only speaks up when something lands in the wrong place."
    >
      <div className="grid gap-12">
        <BinPicker />
        <section className="grid items-center gap-8 border-t pt-10 sm:grid-cols-2">
          <MountDiagram />
          <div>
            <h2 className="font-display text-heading">Mount your phone inside the lid, mic facing down.</h2>
            <p className="mt-3 text-fog">
              Tape or a magnetic case works. Keep it clear of the rim so the lid still shuts, and plug it in if you can.
            </p>
          </div>
        </section>
        <section className="border-t pt-4">
          <Toggle
            label="Speak the instruction aloud"
            hint={`For example: “${preset.materials.glass.instruction}”`}
            checked={voice}
            onChange={(v) => set({ voice: v })}
          />
          <Toggle
            label="Silent mode"
            hint="Log everything, alert nobody. Use this for the baseline fortnight of a pilot."
            checked={silent}
            onChange={(v) => set({ silent: v })}
          />
        </section>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant="primary"
            className="min-h-14 px-8 text-lg"
            onClick={() => {
              setRunning(true);
              if (useLive.getState().mic !== 'on') void startListening();
            }}
          >
            Start bin mode
          </Button>
          {!calibrated && <ButtonLink to="/calibrate">Calibrate to this bin first</ButtonLink>}
        </div>
      </div>
    </Page>
  );
}
