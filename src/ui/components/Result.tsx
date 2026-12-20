import { AnimatePresence, motion, useReducedMotion, type Transition } from 'framer-motion';
import { MAX_DECAY_MS } from '../../audio/features';
import { CLASS_NAMES, CLASSES, type SoundClass } from '../../ml/classes';
import { useLive, type Heard } from '../../store/runtime';
import { BG_COLOR, outcome, readFingerprint, TEXT_COLOR } from '../words';
import { ButtonLink, cx, percent } from './kit';
import { Glyph } from './Glyph';

/** Each material moves the way it sounds. */
export const MOTION: Record<SoundClass, { initial: Record<string, number>; transition: Transition }> = {
  glass: { initial: { opacity: 0, scale: 1.12, y: 0 }, transition: { type: 'spring', stiffness: 900, damping: 38 } },
  metal: {
    initial: { opacity: 0, scale: 0.94, y: -16 },
    transition: { type: 'spring', stiffness: 420, damping: 9, mass: 0.6 },
  },
  plastic: { initial: { opacity: 0, scale: 0.8, y: 34 }, transition: { type: 'spring', stiffness: 300, damping: 15 } },
  paper: { initial: { opacity: 0, scale: 1, y: -10 }, transition: { duration: 0.16, ease: 'easeOut' } },
  background: { initial: { opacity: 0, scale: 1, y: 0 }, transition: { duration: 0.3 } },
};

/** The shown class: unsure, rejected and unmodelled sounds all fall back to neutral. */
export const shownClass = (d: Heard): SoundClass =>
  d.decision && !d.decision.unsure && !d.rejected ? d.decision.label : 'background';

/** Glyph inside a ring that draws itself to the confidence. */
export function ConfidenceRing({ heard, size }: { heard: Heard; size: number }) {
  const cls = shownClass(heard);
  const confidence = heard.decision?.confidence ?? 0;
  const reduce = useReducedMotion();
  return (
    <div className={cx('relative grid place-items-center', TEXT_COLOR[cls])} style={{ width: size, height: size }}>
      <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90" aria-hidden>
        <circle cx="50" cy="50" r="48.5" fill="none" stroke="currentColor" strokeOpacity="0.18" strokeWidth="0.5" />
        {Array.from({ length: 50 }, (_, i) => (
          <line
            key={i}
            x1="97"
            x2={i % 5 ? 95.6 : 94}
            y1="50"
            y2="50"
            stroke="currentColor"
            strokeOpacity="0.4"
            strokeWidth="0.35"
            transform={`rotate(${i * 7.2} 50 50)`}
          />
        ))}
        <motion.circle
          key={heard.id}
          cx="50"
          cy="50"
          r="48.5"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.3"
          pathLength={1}
          strokeDasharray="1 1"
          initial={{ strokeDashoffset: reduce ? 1 - confidence : 1 }}
          animate={{ strokeDashoffset: 1 - confidence }}
          transition={{ duration: 0.9, ease: [0.16, 1, 0.3, 1] }}
        />
      </svg>
      <Glyph
        key={heard.id}
        source={{ bands: heard.bands, decayMs: heard.fingerprint.decayMs, material: cls }}
        size={size * 0.82}
        grow
      />
    </div>
  );
}

/** The big answer: glyph, word, remark, confidence and measured latency. */
export function ResultHero({ heard, size = 220 }: { heard: Heard; size?: number }) {
  const o = outcome(heard);
  const cls = shownClass(heard);
  const reduce = useReducedMotion();
  const m = MOTION[cls];
  const isMaterial = o.kind === 'material';
  return (
    <AnimatePresence mode="popLayout" initial={false}>
      <motion.div
        key={heard.id}
        initial={reduce ? { opacity: 0 } : m.initial}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        exit={{ opacity: 0, transition: { duration: 0.12 } }}
        transition={reduce ? { duration: 0.2 } : m.transition}
        className="flex flex-col items-center text-center"
      >
        <ConfidenceRing heard={heard} size={size} />
        <div
          className={cx(
            'mt-6 pb-2 font-display',
            isMaterial ? 'text-material' : 'text-hero',
            cls === 'metal' ? 'sheen' : TEXT_COLOR[cls],
          )}
        >
          {o.title}
        </div>
        <p className="mt-2 text-lg text-paper">{o.remark}</p>
        <p className="data mt-3 flex flex-wrap justify-center gap-x-4 text-sm text-fog">
          {heard.decision && <span>{percent(heard.decision.confidence)} sure</span>}
          <span title="Measured on this device, from the end of the one-second listening window to the decision">
            {Math.round(heard.latencyMs)} ms to think
          </span>
          {heard.source === 'sample' && <span className="text-paper">Recorded sample</span>}
        </p>
        {heard.source === 'sample' && heard.decision?.unsure && (
          <p className="mt-2 text-sm text-fog">
            Best guess: {CLASS_NAMES[heard.decision.label]} ({percent(heard.decision.confidence)})
          </p>
        )}
        {o.kind === 'no-model' && (
          <ButtonLink to="/lab" className="mt-5">
            Teach it in the Lab
          </ButtonLink>
        )}
      </motion.div>
    </AnimatePresence>
  );
}

/** Every class’s probability, so the decision is never a black box. */
export function ProbabilityBars({ heard }: { heard: Heard }) {
  const probs = heard.decision?.probs;
  if (!probs) return null;
  return (
    <dl className="grid gap-2.5">
      {CLASSES.map((c, i) => (
        <div key={c} className="grid grid-cols-[6.5rem_1fr_3.25rem] items-center gap-3 text-sm">
          <dt className={heard.decision!.label === c ? 'text-paper' : 'text-fog'}>{CLASS_NAMES[c]}</dt>
          <div className="h-2 bg-hairline" aria-hidden>
            <motion.div
              className={cx('h-full origin-left', BG_COLOR[c])}
              initial={false}
              animate={{ scaleX: probs[i]! }}
              transition={{ type: 'spring', stiffness: 260, damping: 30 }}
            />
          </div>
          <dd className="data text-right text-fog">{percent(probs[i]!, 1)}</dd>
        </div>
      ))}
    </dl>
  );
}

function Meter({
  name,
  value,
  unit,
  at,
  text,
}: {
  name: string;
  value: string;
  unit: string;
  at: number;
  text: string;
}) {
  return (
    <div>
      <div className="flex items-baseline justify-between gap-2">
        <dt className="text-sm text-fog">{name}</dt>
        <dd className="data text-[0.9375rem] text-paper">
          {value}
          <span className="ml-1 text-xs text-fog">{unit}</span>
        </dd>
      </div>
      <div className="relative mt-2 overflow-x-clip pt-1" aria-hidden>
        <div className="ticks" />
        <motion.div
          className="absolute inset-y-0 left-0 w-[calc(100%-2px)]"
          initial={false}
          animate={{ x: `${Math.max(0, Math.min(1, at)) * 100}%` }}
          transition={{ type: 'spring', stiffness: 220, damping: 24 }}
        >
          <div className="h-full w-0.5 bg-paper" />
        </motion.div>
      </div>
      <p className="mt-2 text-sm leading-snug text-fog">{text}</p>
    </div>
  );
}

const hz = (v: number) =>
  (v >= 1000 ? [(v / 1000).toFixed(1), 'kHz'] : [String(Math.round(v)), 'Hz']) as [string, string];

/** Four physical measurements of the impact, each with a one-line reading. */
export function FingerprintCard({ heard }: { heard: Heard }) {
  const f = heard.fingerprint;
  const r = readFingerprint(f);
  const [dv, du] = hz(f.dominantHz);
  const [cv, cu] = hz(f.centroid);
  const logScale = (v: number, lo: number, hi: number) => Math.log(Math.max(lo, v) / lo) / Math.log(hi / lo);
  return (
    <section aria-label="Acoustic fingerprint">
      <h2 className="font-display text-heading">{r.summary}</h2>
      <dl className="mt-5 grid gap-x-8 gap-y-6 sm:grid-cols-2">
        <Meter
          name="Decay to −20 dB"
          value={String(Math.round(f.decayMs))}
          unit="ms"
          at={logScale(f.decayMs, 10, MAX_DECAY_MS)}
          text={r.decay}
        />
        <Meter name="Loudest note" value={dv} unit={du} at={logScale(f.dominantHz, 80, 8000)} text={r.dominant} />
        <Meter name="Brightness" value={cv} unit={cu} at={f.centroid / 6000} text={r.brightness} />
        <Meter name="Thud to ring" value={r.ring.toFixed(2)} unit="/ 1" at={r.ring} text={r.ringText} />
      </dl>
    </section>
  );
}

/** The session’s last 20 detections as small glyphs. */
export function SessionStrip() {
  const history = useLive((s) => s.history);
  if (history.length === 0) return null;
  return (
    <ol aria-label="Last detections" className="flex gap-1 overflow-x-auto">
      {history.map((h) => {
        const cls = shownClass(h);
        return (
          <motion.li
            key={h.id}
            initial={{ opacity: 0, scale: 0.4 }}
            animate={{ opacity: 1, scale: 1 }}
            title={`${outcome(h).title}, ${new Date(h.at).toLocaleTimeString()}`}
          >
            <Glyph
              source={{ bands: h.bands, decayMs: h.fingerprint.decayMs, material: cls }}
              size={44}
              label={outcome(h).title}
            />
          </motion.li>
        );
      })}
    </ol>
  );
}
