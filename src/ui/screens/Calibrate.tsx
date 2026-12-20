import { motion } from 'framer-motion';
import { useEffect, useRef, useState } from 'react';
import { tick } from '../../audio/sounds';
import { CLASS_NAMES, MATERIALS } from '../../ml/classes';
import type { Prototype } from '../../ml/knn';
import type { CalibrationReport } from '../../ml/pipeline';
import {
  calibrationReport,
  captureNow,
  engine,
  onDetection,
  savePrototypes,
  startListening,
  useLive,
  type Heard,
} from '../../store/runtime';
import { exportAll } from '../../store/backup';
import { useSettings } from '../../store/settings';
import { download } from '../../viz/canvas';
import { Glyph } from '../components/Glyph';
import { Button, ButtonLink, cx, Notice, Page, percent } from '../components/kit';
import { LiveField } from '../components/LiveField';
import { ListeningNotices, MicRecovery, useMicClaim } from '../components/Mic';
import { TEXT_COLOR } from '../words';

const MIN = 3;
const MAX = 5;
const NOISE_SECONDS = 5;

const PROMPT = {
  glass: {
    title: 'Drop something glass into your bin.',
    hint: 'A jar or a small bottle. Let go from where you normally would.',
  },
  metal: { title: 'Now something metal.', hint: 'A drinks can or a food tin. Empty ones sound best.' },
  plastic: { title: 'Now something plastic.', hint: 'A bottle, pot or tub.' },
  paper: { title: 'Now paper or card.', hint: 'A cup, a cereal box, a folded envelope. Let it land flat.' },
};

type Drop = Pick<Heard, 'id' | 'features' | 'bands' | 'fingerprint'>;

export function Calibrate() {
  useMicClaim();
  const { mic, micProblem, model, prototypes } = useLive();
  const alpha = useSettings((s) => s.alpha);
  const [step, setStep] = useState(-1);
  const [drops, setDrops] = useState<Drop[][]>(MATERIALS.map(() => []));
  const [noise, setNoise] = useState<Float32Array[]>([]);
  const [report, setReport] = useState<CalibrationReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const stepRef = useRef(step);
  stepRef.current = step;

  useEffect(
    () =>
      onDetection((d) => {
        const s = stepRef.current;
        if (s < 0 || s >= MATERIALS.length || d.rejected || d.source === 'sample') return;
        setDrops((all) => all.map((list, i) => (i === s && list.length < MAX ? [...list, d] : list)));
        if (useSettings.getState().uiSounds) tick(engine.ctx!);
      }),
    [],
  );

  const restart = () => {
    setDrops(MATERIALS.map(() => []));
    setNoise([]);
    setReport(null);
    setStep(0);
  };

  const recordNoise = async () => {
    setError(null);
    try {
      const heard: Float32Array[] = [];
      for (let i = 0; i < NOISE_SECONDS; i++) {
        await new Promise((r) => setTimeout(r, 1000));
        heard.push((await captureNow()).features);
        setNoise([...heard]);
      }
      const next: Prototype[] = [
        ...MATERIALS.flatMap((label, i) => drops[i]!.map((d) => ({ label, features: d.features }))),
        ...heard.map((features) => ({ label: 'background' as const, features })),
      ];
      setReport(await calibrationReport(next, alpha));
      await savePrototypes(next);
      setStep(MATERIALS.length + 1);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setNoise([]);
    }
  };

  if (step === -1) {
    return (
      <Page
        title="Tune it to your bin"
        intro="Every bin has its own echo. Drop a few things you already have, and Binaural learns how they sound in yours. It takes about two minutes."
      >
        <ol className="mb-10 grid gap-3 border-y py-6 text-lg">
          <li>Three to five drops each of glass, metal, plastic and paper.</li>
          <li>Five seconds of ordinary kitchen noise.</li>
          <li>A before-and-after score, measured on your own drops.</li>
        </ol>
        <div className="grid gap-4">
          <ListeningNotices />
          {micProblem ? (
            <MicRecovery problem={micProblem} />
          ) : (
            <div className="flex flex-wrap items-center gap-3">
              <Button
                variant="primary"
                disabled={model !== 'ready' || mic === 'starting'}
                onClick={() => void (async () => (mic === 'on' || (await startListening())) && restart())()}
              >
                {model === 'loading' ? 'Warming up…' : 'Start calibrating'}
              </Button>
              {prototypes.length > 0 && (
                <>
                  <span className="text-fog">
                    Calibrated with {prototypes.filter((p) => p.label !== 'background').length} drops.
                  </span>
                  <Button variant="danger" onClick={() => void savePrototypes([])}>
                    Forget calibration
                  </Button>
                </>
              )}
            </div>
          )}
        </div>
      </Page>
    );
  }

  if (step > MATERIALS.length && report) {
    const gain = report.before === null ? null : Math.round((report.after - report.before) * report.tested);
    return (
      <Page title="Your bin’s acoustic profile">
        <ul className="grid grid-cols-2 gap-x-4 gap-y-8 border-y py-8 sm:grid-cols-4">
          {MATERIALS.map((m, i) => {
            const d = drops[i]![0]!;
            return (
              <li key={m} className={cx('flex flex-col items-center gap-3', TEXT_COLOR[m])}>
                <Glyph source={{ bands: d.bands, decayMs: d.fingerprint.decayMs, material: m }} size={130} grow />
                {CLASS_NAMES[m]}
              </li>
            );
          })}
        </ul>
        <dl className="my-10 flex flex-wrap gap-x-16 gap-y-6">
          <div>
            <dt className="text-fog">Before</dt>
            <dd className="font-display text-hero">{report.before === null ? 'No model' : percent(report.before)}</dd>
          </div>
          <div>
            <dt className="text-fog">After</dt>
            <dd className={cx('font-display text-hero', gain !== null && gain > 0 && 'text-correct')}>
              {percent(report.after)}
            </dd>
          </div>
        </dl>
        <p className="max-w-[58ch] text-fog">
          {gain !== null && gain > 0 && `Calibration named ${gain} more of your ${report.tested} drops correctly. `}
          {gain === 0 && 'The score is the same before and after on these drops. '}
          {gain !== null &&
            gain < 0 &&
            'Calibration made these drops worse. Try more distinct items, or raise the blend in Settings. '}
          Each drop was scored with itself removed from the calibration set, so it can’t simply match itself. With only{' '}
          {report.tested} drops, treat this as an indication.
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink to="/bin" variant="primary">
            Start bin mode
          </ButtonLink>
          <Button onClick={restart}>Calibrate again</Button>
          <Button variant="quiet" onClick={() => void exportAll().then((b) => download(b, 'binaural-backup.zip'))}>
            Export a backup
          </Button>
        </div>
      </Page>
    );
  }

  const onNoise = step === MATERIALS.length;
  const material = MATERIALS[Math.min(step, MATERIALS.length - 1)]!;
  const list = drops[step] ?? [];
  return (
    <section className="relative flex min-h-dvh flex-col overflow-hidden pb-20 md:pb-0">
      <LiveField spectrogram={false} waveAt={0.76} />
      <div className="relative z-10 flex items-center justify-between p-5">
        <p className="text-fog">
          Step <span className="data text-paper">{step + 1}</span> of <span className="data">5</span>
        </p>
        <Button variant="quiet" onClick={() => setStep(-1)}>
          Cancel
        </Button>
      </div>
      <div className="relative z-10 mx-auto w-full max-w-xl px-5">
        <ListeningNotices />
        {error && <Notice tone="warn">{error}</Notice>}
        {mic === 'off' && micProblem && <MicRecovery problem={micProblem} />}
      </div>
      <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-5 text-center">
        <h1 className="max-w-[18ch] font-display text-title">
          {onNoise ? 'Five seconds of normal kitchen noise.' : PROMPT[material].title}
        </h1>
        <p className="mt-3 text-fog">
          {onNoise ? 'Talk, run the tap, shut a drawer. Just don’t drop anything in the bin.' : PROMPT[material].hint}
        </p>
        <motion.div
          key={`${step}-${onNoise ? noise.length : list.length}`}
          initial={{ scale: 1.25, opacity: 0.4 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ type: 'spring', stiffness: 400, damping: 20 }}
          className={cx(
            'data my-8 text-[clamp(6rem,26vw,12rem)] font-light leading-none',
            onNoise ? 'text-paper' : TEXT_COLOR[material],
          )}
          aria-live="polite"
        >
          {onNoise ? NOISE_SECONDS - noise.length : list.length}
          {!onNoise && <span className="text-4xl text-fog">/{MIN}</span>}
        </motion.div>
        <ul className="flex min-h-16 gap-3" aria-label="Captured drops">
          {list.map((d) => (
            <li key={d.id}>
              <Glyph source={{ bands: d.bands, decayMs: d.fingerprint.decayMs, material }} size={60} grow />
            </li>
          ))}
        </ul>
      </div>
      <div className="relative z-10 flex flex-wrap justify-center gap-3 p-6">
        {onNoise ? (
          <NoiseButton disabled={mic !== 'on'} run={recordNoise} />
        ) : (
          <>
            <Button
              disabled={list.length === 0}
              onClick={() => setDrops((all) => all.map((l, i) => (i === step ? l.slice(0, -1) : l)))}
            >
              Redo the last one
            </Button>
            <Button variant="primary" disabled={list.length < MIN} onClick={() => setStep(step + 1)}>
              {list.length < MIN ? `${MIN - list.length} to go` : 'Next'}
            </Button>
          </>
        )}
      </div>
    </section>
  );
}

function NoiseButton({ disabled, run }: { disabled: boolean; run: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      variant="primary"
      disabled={disabled || busy}
      onClick={() => {
        setBusy(true);
        void run().finally(() => setBusy(false));
      }}
    >
      {busy ? 'Recording…' : 'Record the room'}
    </Button>
  );
}
