import { useCallback, useEffect, useRef, useState } from 'react';
import { MODEL_RATE } from '../../../audio/resample';
import { CLASS_NAMES, CLASSES, type SoundClass } from '../../../ml/classes';
import { newId, type Clip } from '../../../store/db';
import { addClip, relabelClip, removeClip, useLab } from '../../../store/lab';
import {
  captureNow,
  engine,
  onDetection,
  setKeepClip,
  startListening,
  stopListening,
  useLive,
  whileMuted,
} from '../../../store/runtime';
import { useDrawing, type Draw } from '../../../viz/canvas';
import { CLASS_TOKEN, rgba } from '../../../viz/color';
import { Button, cx, fieldClass, Segmented } from '../../components/kit';
import { ListeningNotices, MicRecovery } from '../../components/Mic';
import { TEXT_COLOR } from '../../words';

/** Play a stored clip without the recorder hearing it. */
export const playClip = (c: Clip) => void whileMuted(() => engine.preview(c.pcm, MODEL_RATE));

function ClipCard({ clip }: { clip: Clip }) {
  const draw = useCallback<Draw>(
    (c, w, h) => {
      c.fillStyle = rgba(CLASS_TOKEN[clip.label]);
      const n = Math.floor(w / 2);
      const per = clip.pcm.length / n;
      for (let i = 0; i < n; i++) {
        let m = 0;
        for (let j = Math.floor(i * per); j < (i + 1) * per; j++) m = Math.max(m, Math.abs(clip.pcm[j] ?? 0));
        const bar = Math.max(1, m * h);
        c.fillRect(i * 2, (h - bar) / 2, 1, bar);
      }
    },
    [clip],
  );
  const ref = useDrawing(draw);
  return (
    <li className="panel p-3">
      <button
        type="button"
        onClick={() => playClip(clip)}
        aria-label={`Play ${CLASS_NAMES[clip.label]} clip from ${clip.session}`}
        className="block w-full"
      >
        <canvas ref={ref} className="h-12 w-full" />
      </button>
      <div className="mt-2 flex items-center gap-1">
        <select
          aria-label="Label"
          value={clip.label}
          onChange={(e) => void relabelClip(clip, e.target.value as SoundClass)}
          className={cx('min-h-11 min-w-0 flex-1 rounded bg-graphite text-sm', TEXT_COLOR[clip.label])}
        >
          {CLASSES.map((c) => (
            <option key={c} value={c}>
              {CLASS_NAMES[c]}
            </option>
          ))}
        </select>
        <Button variant="quiet" className="text-sm" onClick={() => void removeClip(clip.id)}>
          Delete
        </Button>
      </div>
      <p className="truncate text-sm text-fog">{clip.session}</p>
    </li>
  );
}

export function Record() {
  const clips = useLab((s) => s.clips);
  const { mic, micProblem, model } = useLive();
  const [label, setLabel] = useState<SoundClass>('glass');
  const [session, setSession] = useState('kitchen-bin-A');
  const [armed, setArmed] = useState(false);
  const [shown, setShown] = useState(24);
  const [busy, setBusy] = useState(false);
  const now = useRef({ label, session, armed });
  now.current = { label, session, armed };
  const sessionName = () => now.current.session.trim() || 'untitled';

  useEffect(() => {
    setKeepClip(true);
    const off = onDetection((d) => {
      if (!now.current.armed || !d.clip || d.source !== 'mic') return;
      void addClip({ id: d.id, label: now.current.label, session: sessionName(), at: d.at, pcm: d.clip });
    });
    return () => {
      off();
      setKeepClip(false);
    };
  }, []);

  const recordRoom = async () => {
    setBusy(true);
    for (let i = 0; i < 5; i++) {
      await new Promise((r) => setTimeout(r, 1000));
      const { clip } = await captureNow();
      if (clip) await addClip({ id: newId(), label: 'background', session: sessionName(), at: Date.now(), pcm: clip });
    }
    setBusy(false);
  };
  const on = armed && mic === 'on';

  return (
    <div className="grid gap-8">
      <ListeningNotices />
      <div className="grid gap-5">
        <Segmented
          label="What are you dropping?"
          value={label}
          onChange={setLabel}
          options={CLASSES.map((c) => ({
            value: c,
            label: (
              <>
                {CLASS_NAMES[c]}
                <span className="data ml-2 text-sm">{clips.filter((x) => x.label === c).length}</span>
              </>
            ),
          }))}
        />
        <label className="grid max-w-sm gap-2">
          Session
          <input className={fieldClass} value={session} maxLength={40} onChange={(e) => setSession(e.target.value)} />
          <span className="text-sm text-fog">
            One name per bin and room. Evaluation holds out a whole session at a time.
          </span>
        </label>
        {micProblem && <MicRecovery problem={micProblem} />}
        <div className="flex flex-wrap items-center gap-3">
          <Button
            variant={on ? 'danger' : 'primary'}
            disabled={model !== 'ready'}
            onClick={() => {
              if (on) {
                setArmed(false);
                stopListening();
              } else void startListening().then(setArmed);
            }}
          >
            {on ? 'Stop recording' : 'Arm the recorder'}
          </Button>
          {on && label === 'background' && (
            <Button disabled={busy} onClick={() => void recordRoom()}>
              {busy ? 'Recording the room…' : 'Record 5 s of room noise'}
            </Button>
          )}
          <span role="status" className="text-fog">
            {on
              ? `Armed. Every drop is saved as ${CLASS_NAMES[label].toLowerCase()}.`
              : `${clips.length} clips recorded`}
          </span>
        </div>
      </div>
      <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
        {clips.slice(0, shown).map((c) => (
          <ClipCard key={c.id} clip={c} />
        ))}
      </ul>
      {clips.length > shown && (
        <Button onClick={() => setShown(shown + 48)}>Show more ({clips.length - shown} left)</Button>
      )}
    </div>
  );
}
