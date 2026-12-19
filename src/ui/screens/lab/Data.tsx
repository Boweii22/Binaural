import { useRef, useState } from 'react';
import { encodeHead } from '../../../ml/bundle';
import { exportDataset, importDataset } from '../../../store/backup';
import { loadLab, useLab } from '../../../store/lab';
import { restoreBundledHead, useLive } from '../../../store/runtime';
import { download } from '../../../viz/canvas';
import { Button, Flash } from '../../components/kit';

export function Data() {
  const clips = useLab((s) => s.clips);
  const { head, headOrigin } = useLive();
  const [note, setNote] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const read = async (file: File) => {
    setNote('Reading…');
    try {
      const n = await importDataset(file);
      await loadLab();
      setNote(`Added ${n} clips.`);
    } catch (e) {
      setNote(e instanceof Error ? e.message : String(e));
    }
  };

  return (
    <div className="grid gap-10">
      <section>
        <h2 className="font-display text-heading">Dataset</h2>
        <p className="mt-2 max-w-[58ch] text-fog">
          A zip of WAV clips with a labels.json. Importing adds to what’s here.
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <Button disabled={clips.length === 0} onClick={() => download(exportDataset(clips), 'binaural-dataset.zip')}>
            Export {clips.length} clips
          </Button>
          <Button onClick={() => input.current?.click()}>Import a zip</Button>
          <input
            ref={input}
            type="file"
            accept=".zip"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (file) void read(file);
            }}
          />
          <Flash text={note} />
        </div>
      </section>
      <section className="border-t pt-8">
        <h2 className="font-display text-heading">Model in use</h2>
        {head ? (
          <>
            <p className="mt-2 max-w-[58ch] text-fog">
              {head.meta.name}. Trained {new Date(head.meta.trainedAt).toLocaleDateString()} on {head.meta.clips} clips
              from {head.meta.sessions.length} sessions, {head.meta.epochs} epochs. Temperature{' '}
              <span className="data">{head.temperature.toFixed(2)}</span>. {head.meta.source}.
            </p>
            <div className="mt-4 flex flex-wrap gap-3">
              <Button
                onClick={() => download(new Blob([encodeHead(head)], { type: 'application/json' }), 'model.binaural')}
              >
                Export model
              </Button>
              {headOrigin === 'own' && (
                <Button variant="danger" onClick={() => void restoreBundledHead()}>
                  Go back to the bundled model
                </Button>
              )}
            </div>
          </>
        ) : (
          <p className="mt-2 text-fog">None yet.</p>
        )}
      </section>
    </div>
  );
}
