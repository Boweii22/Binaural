import { useCallback, useState } from 'react';
import { CLASS_NAMES, CLASSES } from '../../../ml/classes';
import type { Evaluation } from '../../../ml/evaluation';
import { useLab } from '../../../store/lab';
import { useLive } from '../../../store/runtime';
import { exportPng, useDrawing, type Draw } from '../../../viz/canvas';
import { drawConfusion, drawReliability, drawScatter } from '../../../viz/charts';
import { rgba } from '../../../viz/color';
import { Button, cx, Notice, percent } from '../../components/kit';
import { TEXT_COLOR } from '../../words';
import { playClip } from './Record';

function SavePng({ draw, file }: { draw: Draw; file: string }) {
  return (
    <Button
      variant="quiet"
      className="-mr-3 -mt-2 shrink-0 text-sm"
      onClick={() => void exportPng(draw, 720, 540, file, rgba('ink'))}
    >
      Save PNG
    </Button>
  );
}

function Chart({
  title,
  note,
  draw,
  file,
  label,
}: {
  title: string;
  note: string;
  draw: Draw;
  file: string;
  label: string;
}) {
  const ref = useDrawing(draw);
  return (
    <figure className="panel flex flex-col p-5">
      <div className="mb-4 flex items-start justify-between gap-4">
        <h3 className="font-display text-2xl">{title}</h3>
        <SavePng draw={draw} file={file} />
      </div>
      <canvas ref={ref} className="h-[300px] w-full" role="img" aria-label={label} />
      <figcaption className="mt-3 text-sm text-fog">{note}</figcaption>
    </figure>
  );
}

function Matrix({ e }: { e: Evaluation }) {
  const clips = useLab((s) => s.clips);
  const [cell, setCell] = useState<[number, number] | null>(null);
  const inside = cell ? e.predictions.filter((p) => p.truth === cell[0] && p.predicted === cell[1]) : [];
  const local = inside.flatMap((p) => clips.find((c) => c.id === p.clipId) ?? []);
  const name = (i: number) => CLASS_NAMES[CLASSES[i]!];
  return (
    <figure className="panel p-5">
      <div className="mb-4 flex items-start justify-between gap-4">
        <h3 className="font-display text-2xl">Confusion matrix</h3>
        <SavePng file="confusion-matrix.png" draw={(c, w, h) => drawConfusion(c, w, h, e)} />
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[28rem] table-fixed border-separate border-spacing-0.5 text-sm">
          <caption className="sr-only">Rows are the true material, columns what the model said</caption>
          <thead>
            <tr className="text-fog">
              <th scope="col" className="w-[5.5rem] text-left font-normal">
                Actually
              </th>
              {CLASSES.map((c) => (
                <th key={c} scope="col" className="pb-2 text-xs font-normal">
                  {CLASS_NAMES[c]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {e.matrix.map((row, i) => {
              const total = row.reduce((a, b) => a + b, 0);
              return (
                <tr key={CLASSES[i]}>
                  <th scope="row" className="pr-2 text-left font-normal text-fog">
                    {name(i)}
                  </th>
                  {row.map((n, j) => (
                    <td key={j} className="p-0">
                      <button
                        type="button"
                        title={`${n} of ${total} ${name(i).toLowerCase()} clips were called ${name(j).toLowerCase()}`}
                        aria-pressed={cell?.[0] === i && cell[1] === j}
                        onClick={() => setCell([i, j])}
                        className="data h-12 w-full border border-transparent text-base hover:border-fog aria-pressed:border-paper"
                        style={{
                          backgroundColor: `rgb(var(--${i === j ? 'glass' : 'wrong'}) / ${0.05 + (total ? n / total : 0) * 0.4})`,
                        }}
                      >
                        {n}
                      </button>
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <figcaption className="mt-3 text-sm text-fog">
        {!cell && 'Rows are the truth, columns are what the model said. Choose a cell to hear its clips.'}
        {cell && inside.length === 0 && 'No clips in this cell.'}
        {inside.length > 0 &&
          local.length === 0 &&
          `${inside.length} clips. They belong to the dataset this model was trained on and aren’t stored on this device.`}
        {local.length > 0 && (
          <span className="flex flex-wrap gap-2">
            {local.slice(0, 12).map((c, i) => (
              <Button key={c.id} className="text-sm" onClick={() => playClip(c)}>
                Play {i + 1}
              </Button>
            ))}
          </span>
        )}
      </figcaption>
    </figure>
  );
}

function Tables({ e }: { e: Evaluation }) {
  return (
    <figure className="panel overflow-x-auto p-5">
      <h3 className="mb-4 font-display text-2xl">Per class</h3>
      <table className="data w-full text-sm">
        <thead className="text-fog">
          <tr>
            {['Class', 'Precision', 'Recall', 'F1', 'Clips'].map((h, i) => (
              <th key={h} scope="col" className={cx('pb-2 font-normal', i ? 'text-right' : 'text-left')}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {e.perClass.map((p, i) => (
            <tr key={CLASSES[i]} className="border-t">
              <th scope="row" className={cx('py-2.5 text-left font-normal', TEXT_COLOR[CLASSES[i]!])}>
                {CLASS_NAMES[CLASSES[i]!]}
              </th>
              {[p.precision, p.recall, p.f1].map((v, k) => (
                <td key={k} className="text-right">
                  {v.toFixed(2)}
                </td>
              ))}
              <td className="text-right text-fog">{p.support}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3 className="mb-2 mt-8 font-display text-2xl">Per held-out session</h3>
      <table className="data w-full text-sm">
        <tbody>
          {e.folds.map((f) => (
            <tr key={f.session} className="border-t">
              <th scope="row" className="py-2.5 text-left font-normal text-fog">
                {f.session}
                {f.unseenClasses.length > 0 && (
                  <span className="block text-wrong">never trained on {f.unseenClasses.join(', ')}</span>
                )}
              </th>
              <td className="text-right">{percent(f.accuracy)}</td>
              <td className="w-16 text-right text-fog">{f.tested}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

export function Evaluate() {
  const { head, headOrigin, model } = useLive();
  const points = useLab((s) => s.points);
  const e = head?.evaluation ?? null;
  const reliability = useCallback<Draw>((c, w, h) => void (e && drawReliability(c, w, h, e.reliability)), [e]);
  const scatter = useCallback<Draw>((c, w, h) => drawScatter(c, w, h, points), [points]);
  if (!head && model === 'loading') return <p className="text-fog">Loading the model…</p>;
  if (!head) return <Notice>No model yet. Record some clips and train one.</Notice>;
  if (!e) return <Notice>“{head.meta.name}” has no evaluation: it needs clips from at least two sessions.</Notice>;
  const { eceRaw, eceCalibrated } = e.reliability;
  return (
    <div className="grid gap-6 [&>*]:min-w-0">
      <div className="mb-4">
        <h2 className="font-display text-hero">{percent(e.accuracy, 1)} correct</h2>
        <p className="mt-3 max-w-[62ch] text-fog">
          on {e.predictions.length} clips from sessions the model had never heard. For each of {e.folds.length}{' '}
          sessions, a fresh model was trained on the others and tested on that one. Macro F1 is{' '}
          <span className="data text-paper">{e.macroF1.toFixed(3)}</span>.{' '}
          {headOrigin === 'own' ? 'This is your own model' : 'This is the bundled starter model'}. {head.meta.source}.
        </p>
      </div>
      <div className="grid gap-6 lg:grid-cols-2 [&>*]:min-w-0">
        <Matrix e={e} />
        <Tables e={e} />
        <Chart
          title="Is 80% sure really 80%?"
          file="reliability.png"
          draw={reliability}
          label={`Reliability diagram. Calibration error ${percent(eceRaw, 1)} before temperature scaling, ${percent(eceCalibrated, 1)} after.`}
          note={`On the dotted line, stated confidence matches measured accuracy. Hollow: before temperature scaling, error ${percent(eceRaw, 1)}. Solid: after, error ${percent(eceCalibrated, 1)}.`}
        />
        {points.length > 0 ? (
          <Chart
            title="How the sounds cluster"
            file="pca.png"
            draw={scatter}
            label="PCA scatter of clip embeddings, marked by class"
            note="Each mark is one clip, placed by PCA of its 2,060 features."
          />
        ) : (
          <div className="panel p-5 text-fog">
            <h3 className="mb-3 font-display text-2xl text-paper">How the sounds cluster</h3>
            The scatter appears after you train on this device.
          </div>
        )}
      </div>
    </div>
  );
}
