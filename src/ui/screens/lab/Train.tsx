import { useCallback, useState } from 'react';
import { CLASS_NAMES, CLASSES } from '../../../ml/classes';
import { cancelTraining, train, useLab } from '../../../store/lab';
import { useDrawing, type Draw } from '../../../viz/canvas';
import { drawCurves } from '../../../viz/charts';
import { Button, Notice, percent, Segmented } from '../../components/kit';

const PHASE = {
  idle: '',
  loading: 'Loading the model',
  embed: 'Augmenting and embedding',
  train: 'Training',
  evaluate: 'Testing on held-out sessions',
  done: 'Finished',
  failed: 'Stopped',
};

export function Train({ onDone }: { onDone: () => void }) {
  const { clips, phase, progress, logs, message } = useLab();
  const [copies, setCopies] = useState('4');
  const sessions = new Set(clips.map((c) => c.session)).size;
  const missing = CLASSES.filter((c) => clips.filter((x) => x.label === c).length < 3);
  const running = !['idle', 'done', 'failed'].includes(phase);
  const counting = phase === 'embed' || phase === 'evaluate';
  const draw = useCallback<Draw>((c, w, h) => drawCurves(c, w, h, logs), [logs]);
  const ref = useDrawing(draw);
  return (
    <div className="grid gap-8">
      <div className="grid gap-4">
        {missing.length > 0 && (
          <Notice>
            Record at least 3 clips of each class. Still short:{' '}
            {missing.map((m) => CLASS_NAMES[m].toLowerCase()).join(', ')}.
          </Notice>
        )}
        {missing.length === 0 && sessions < 2 && (
          <Notice>You have one session. Training works, but evaluation needs a second room or bin to test on.</Notice>
        )}
        <div className="grid max-w-md gap-2">
          <span>Augmented copies per clip</span>
          <Segmented
            label="Augmented copies per clip"
            value={copies}
            onChange={setCopies}
            options={['0', '2', '4', '8'].map((v) => ({ value: v, label: v }))}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {running ? (
            <Button variant="danger" onClick={cancelTraining}>
              Cancel
            </Button>
          ) : (
            <Button
              variant="primary"
              disabled={missing.length > 0}
              onClick={() => void train(`Lab model, ${new Date().toLocaleDateString()}`, Number(copies))}
            >
              Train on {clips.length} clips
            </Button>
          )}
          <span role="status" className="text-fog">
            {PHASE[phase]}
            {counting && (
              <span className="data">
                {' '}
                {progress.done} / {progress.total}
              </span>
            )}
          </span>
        </div>
        {counting && (
          <div className="h-1 bg-hairline" aria-hidden>
            <div
              className="h-full origin-left bg-paper transition-transform"
              style={{ transform: `scaleX(${progress.done / Math.max(1, progress.total)})` }}
            />
          </div>
        )}
        {message && <Notice tone={phase === 'failed' ? 'warn' : 'info'}>{message}</Notice>}
      </div>
      <figure className="panel p-4">
        <canvas
          ref={ref}
          className="h-64 w-full"
          role="img"
          aria-label={
            logs.length
              ? `Training curves after ${logs.length} epochs. Validation accuracy ${percent(logs.at(-1)!.valAcc)}.`
              : 'Training curves, empty until you train'
          }
        />
        <figcaption className="mt-3 text-sm text-fog">
          Solid: validation clips. Dashed: training clips, including augmented copies.
        </figcaption>
      </figure>
      {phase === 'done' && <Button onClick={onDone}>See how it did</Button>}
    </div>
  );
}
