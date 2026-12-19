import { CLASS_NAMES, MATERIALS } from '../../ml/classes';
import { binFor } from '../../rules/engine';
import type { BinId } from '../../rules/types';
import { activePreset, allPresets, useSettings } from '../../store/settings';
import { cx, fieldClass, Segmented } from './kit';

/** Region and bin choice, shared by Bin mode setup and Settings. */
export function BinPicker() {
  const { presetId, edited, bin, set } = useSettings();
  const preset = activePreset({ presetId, edited });
  const types = [...(Object.keys(preset.bins) as BinId[]), 'custom' as const];
  return (
    <div className="grid gap-6">
      <label className="grid gap-2">
        Where you live
        <select
          className={fieldClass}
          value={presetId}
          onChange={(e) => {
            const next = allPresets(edited).find((p) => p.id === e.target.value)!;
            const type = next.bins[bin.type]
              ? bin.type
              : 'mixed' in next.bins
                ? 'mixed'
                : (Object.keys(next.bins)[0] as BinId);
            set({ presetId: next.id, bin: bin.type === 'custom' ? bin : binFor(next, type) });
          }}
        >
          {allPresets(edited).map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <span className="text-sm text-fog">{preset.summary}</span>
      </label>
      <div className="grid gap-2">
        <span>Which bin is this?</span>
        <Segmented
          label="Bin type"
          value={bin.type}
          options={types.map((t) => ({ value: t, label: t === 'custom' ? 'Custom' : preset.bins[t] }))}
          onChange={(t) =>
            set({
              bin: t === 'custom' ? { type: 'custom', name: 'My bin', accepts: [...bin.accepts] } : binFor(preset, t),
            })
          }
        />
      </div>
      {bin.type === 'custom' && (
        <label className="grid gap-2">
          Bin name
          <input
            className={fieldClass}
            value={bin.name}
            maxLength={32}
            onChange={(e) => set({ bin: { ...bin, name: e.target.value } })}
          />
        </label>
      )}
      <fieldset className="grid gap-2">
        <legend className="mb-2">It accepts</legend>
        <div className="flex flex-wrap gap-2">
          {MATERIALS.map((m) => {
            const on = bin.accepts.includes(m);
            return (
              <label
                key={m}
                className={cx(
                  'flex min-h-11 cursor-pointer items-center gap-2 rounded border px-4 has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus',
                  on ? 'border-paper' : 'text-fog',
                )}
              >
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={on}
                  onChange={() =>
                    set({ bin: { ...bin, accepts: on ? bin.accepts.filter((x) => x !== m) : [...bin.accepts, m] } })
                  }
                />
                <span aria-hidden>{on ? '✓' : '–'}</span>
                {CLASS_NAMES[m]}
              </label>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}
