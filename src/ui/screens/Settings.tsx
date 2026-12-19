import { useEffect, useRef, useState, type ReactNode } from 'react';
import { speak } from '../../audio/sounds';
import { decodeHead, encodeHead } from '../../ml/bundle';
import { CLASS_NAMES, MATERIALS } from '../../ml/classes';
import { binFor, presetProblem, PRESETS } from '../../rules/engine';
import type { BinId, RegionPreset } from '../../rules/types';
import { exportAll, importAll } from '../../store/backup';
import { wipe } from '../../store/db';
import { clearDemo, loadDemo, loadEvents, useEvents } from '../../store/events';
import { restoreBundledHead, saveHead, useLive } from '../../store/runtime';
import { activePreset, sensitivityToK, useSettings } from '../../store/settings';
import { download } from '../../viz/canvas';
import { BinPicker } from '../components/BinPicker';
import { Button, fieldClass, Flash, Page, percent, Segmented, Sheet, Slider, Toggle } from '../components/kit';

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="border-t py-8 first:border-t-0 first:pt-0">
      <h2 className="mb-4 font-display text-heading">{title}</h2>
      {children}
    </section>
  );
}

/** Edit which bin each material goes in and what is said about it. */
function PresetEditor({ onClose }: { onClose: () => void }) {
  const settings = useSettings();
  const [draft, setDraft] = useState<RegionPreset>(() => structuredClone(activePreset(settings)));
  const problem = presetProblem(draft);
  const save = (preset: RegionPreset, edited: typeof settings.edited) => {
    const { bin } = settings;
    settings.set({ edited, bin: bin.type === 'custom' ? bin : binFor(preset, bin.type) });
    onClose();
  };
  const restore = () => {
    const rest = { ...settings.edited };
    delete rest[draft.id];
    save(
      PRESETS.find((p) => p.id === draft.id)!,
      rest,
    );
  };
  return (
    <div className="grid gap-6">
      {MATERIALS.map((m) => {
        const rule = draft.materials[m];
        const update = (patch: Partial<typeof rule>) =>
          setDraft({ ...draft, materials: { ...draft.materials, [m]: { ...rule, ...patch } } });
        return (
          <fieldset key={m} className="grid gap-2">
            <legend className="mb-2">{CLASS_NAMES[m]} goes in</legend>
            <select
              aria-label={`Bin for ${m}`}
              className={fieldClass}
              value={rule.bin}
              onChange={(e) => update({ bin: e.target.value as BinId })}
            >
              {Object.entries(draft.bins).map(([id, name]) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
            <textarea
              aria-label={`Instruction for ${m}`}
              rows={2}
              maxLength={160}
              className={`${fieldClass} py-2`}
              value={rule.instruction}
              onChange={(e) => update({ instruction: e.target.value })}
            />
          </fieldset>
        );
      })}
      {problem && <p className="text-wrong">{problem}</p>}
      <div className="flex flex-wrap gap-3">
        <Button
          variant="primary"
          disabled={problem !== null}
          onClick={() => save(draft, { ...settings.edited, [draft.id]: draft })}
        >
          Save rules
        </Button>
        {settings.edited[draft.id] && <Button onClick={restore}>Restore the original</Button>}
      </div>
    </div>
  );
}

function VoicePicker() {
  const { voiceURI, set, presetId, edited } = useSettings();
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);
  useEffect(() => {
    if (!('speechSynthesis' in window)) return;
    const read = () => setVoices(speechSynthesis.getVoices());
    read();
    speechSynthesis.addEventListener?.('voiceschanged', read);
    return () => speechSynthesis.removeEventListener?.('voiceschanged', read);
  }, []);
  if (voices.length === 0) return <p className="text-sm text-fog">This browser has no voices to choose from.</p>;
  return (
    <div className="flex flex-wrap items-end gap-3">
      <label className="grid min-w-0 flex-1 gap-2">
        Voice
        <select
          className={fieldClass}
          value={voiceURI ?? ''}
          onChange={(e) => set({ voiceURI: e.target.value || null })}
        >
          <option value="">Device default</option>
          {voices.map((v) => (
            <option key={v.voiceURI} value={v.voiceURI}>
              {v.name} ({v.lang})
            </option>
          ))}
        </select>
      </label>
      <Button onClick={() => void speak(activePreset({ presetId, edited }).materials.glass.instruction, voiceURI)}>
        Hear it
      </Button>
    </div>
  );
}

/** A button that opens a file and reports how it went. */
function FileButton({
  label,
  accept,
  onFile,
}: {
  label: string;
  accept: string;
  onFile: (f: File) => Promise<string>;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const [note, setNote] = useState<string | null>(null);
  return (
    <>
      <Button onClick={() => ref.current?.click()}>{label}</Button>
      <input
        ref={ref}
        type="file"
        accept={accept}
        hidden
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onFile(f).then(setNote, (err: Error) => setNote(err.message));
        }}
      />
      <Flash text={note} />
    </>
  );
}

export function Settings() {
  const s = useSettings();
  const { head, headOrigin } = useLive();
  const hasDemo = useEvents((e) => e.events.some((x) => x.demo));
  const [editing, setEditing] = useState(false);
  const [wiping, setWiping] = useState(false);
  useEffect(() => void loadEvents(), []);

  return (
    <Page title="Settings">
      <Section title="Hearing">
        <Slider
          label="Sensitivity"
          hint="Higher catches softer drops, and more false alarms. The number is how far above the room’s own noise a sound must rise."
          value={s.sensitivity}
          onChange={(sensitivity) => s.set({ sensitivity })}
          format={(v) => `k = ${sensitivityToK(v).toFixed(1)}`}
        />
        <Slider
          label="Say “not sure” below"
          hint="Under this confidence, Binaural won’t name a material."
          min={0.3}
          max={0.95}
          value={s.threshold}
          onChange={(threshold) => s.set({ threshold })}
          format={(v) => percent(v)}
        />
        <Slider
          label="Trust the general model"
          hint="After calibration, the rest of the vote goes to your own bin’s drops."
          value={s.alpha}
          onChange={(alpha) => s.set({ alpha })}
          format={(v) => percent(v)}
        />
      </Section>

      <Section title="Bin and region">
        <BinPicker />
        <Button className="mt-6" onClick={() => setEditing(true)}>
          Edit the region’s rules
        </Button>
        <Sheet open={editing} onClose={() => setEditing(false)} title="Region rules">
          {editing && <PresetEditor key={s.presetId} onClose={() => setEditing(false)} />}
        </Sheet>
      </Section>

      <Section title="Alerts">
        <div className="divide-y">
          <Toggle label="Speak instructions aloud" checked={s.voice} onChange={(voice) => s.set({ voice })} />
          {s.voice && (
            <div className="py-4">
              <VoicePicker />
            </div>
          )}
          <Toggle
            label="Silent mode"
            hint="Log only, no alerts. For the baseline half of a pilot."
            checked={s.silent}
            onChange={(silent) => s.set({ silent })}
          />
          <Toggle
            label="Interface sounds"
            hint="A soft tick for each drop captured while calibrating."
            checked={s.uiSounds}
            onChange={(uiSounds) => s.set({ uiSounds })}
          />
        </div>
      </Section>

      <Section title="Display">
        <Segmented
          label="Theme"
          value={s.theme}
          onChange={(theme) => s.set({ theme })}
          options={[
            { value: 'system', label: 'Match device' },
            { value: 'dark', label: 'Dark' },
            { value: 'light', label: 'Lab paper' },
          ]}
        />
        <Toggle
          label="Low power mode"
          hint="Switches the live visuals off. Detection keeps running."
          checked={s.lowPower}
          onChange={(lowPower) => s.set({ lowPower })}
        />
      </Section>

      <Section title="Model">
        <p className="mb-4 max-w-[58ch] text-fog">
          {head ? `In use: ${head.meta.name}, trained on ${head.meta.clips} clips.` : 'No model loaded.'}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {head && (
            <Button
              onClick={() => download(new Blob([encodeHead(head)], { type: 'application/json' }), 'model.binaural')}
            >
              Export model
            </Button>
          )}
          <FileButton
            label="Import a model"
            accept=".binaural,application/json"
            onFile={async (f) => {
              const h = decodeHead(await f.text());
              await saveHead(h);
              return `Now using ${h.meta.name}.`;
            }}
          />
          {headOrigin === 'own' && <Button onClick={() => void restoreBundledHead()}>Use the bundled model</Button>}
        </div>
      </Section>

      <Section title="Your data">
        <div className="flex flex-wrap items-center gap-3">
          {hasDemo ? (
            <Button onClick={() => void clearDemo()}>Clear demo data</Button>
          ) : (
            <Button onClick={() => void loadDemo()}>Load demo week</Button>
          )}
          <Button onClick={() => void exportAll().then((b) => download(b, 'binaural-backup.zip'))}>
            Export everything
          </Button>
          <FileButton
            label="Import a backup"
            accept=".zip"
            onFile={async (f) => {
              await importAll(f);
              setTimeout(() => location.reload(), 800);
              return 'Restored. Reloading…';
            }}
          />
          <Button variant="danger" onClick={() => setWiping(true)}>
            Wipe everything
          </Button>
        </div>
        <Sheet open={wiping} onClose={() => setWiping(false)} title="Wipe everything?">
          <p className="text-fog">
            This deletes every event, clip, calibration, your own model and your settings from this device. There’s no
            copy anywhere else.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <Button
              variant="danger"
              onClick={() =>
                void wipe().then(() => {
                  s.reset();
                  location.reload();
                })
              }
            >
              Wipe this device
            </Button>
            <Button onClick={() => setWiping(false)}>Keep it</Button>
          </div>
        </Sheet>
      </Section>

      <Section title="Privacy">
        <div className="max-w-[60ch] space-y-3 text-fog">
          <p>Binaural has no server. Nothing you do here is sent anywhere, and it works with the network off.</p>
          <p>
            In bin mode, each second of audio is analysed in memory and discarded. The log keeps the time, the material,
            the confidence, the verdict and numbers that describe the sound. No recording is kept.
          </p>
          <p>
            The Lab is the one place that stores audio: the clips you choose to record, on this device, until you delete
            them.
          </p>
        </div>
      </Section>
    </Page>
  );
}
