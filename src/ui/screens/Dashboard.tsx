import { useCallback, useEffect, useMemo, useState } from 'react';
import { CLASS_NAMES, MATERIALS } from '../../ml/classes';
import { clearDemo, loadDemo, loadEvents, useEvents } from '../../store/events';
import { dashboard, type Dashboard as Data } from '../../store/stats';
import { exportPng, useDrawing, type Draw } from '../../viz/canvas';
import { CARD, drawWeekCard } from '../../viz/card';
import { rgba } from '../../viz/color';
import { Glyph } from '../components/Glyph';
import { Button, ButtonLink, cx, Page, percent } from '../components/kit';
import { BG_COLOR } from '../words';

/** Permanent marker while any demo event is loaded. */
function DemoBadge() {
  return (
    <div className="sticky top-3 z-30 mb-6 flex w-fit items-center gap-4 rounded border border-wrong bg-ink pl-4">
      <strong className="text-sm font-semibold text-wrong">DEMO DATA</strong>
      <Button variant="quiet" className="text-sm" onClick={() => void clearDemo()}>
        Clear it
      </Button>
    </div>
  );
}

function Days({ days }: { days: Data['days'] }) {
  const max = Math.max(1, ...days.map((d) => d.total));
  const [active, setActive] = useState<number | null>(null);
  const shown = active === null ? null : days[active]!;
  const dayName = (t: number, style: 'short' | 'long') => new Date(t).toLocaleDateString(undefined, { weekday: style });
  return (
    <section aria-labelledby="days">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 id="days" className="font-display text-heading">
          What landed, day by day
        </h2>
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-fog">
          {MATERIALS.map((m) => (
            <li key={m} className="flex items-center gap-2">
              <span className={cx('h-2.5 w-2.5', BG_COLOR[m])} aria-hidden />
              {CLASS_NAMES[m]}
            </li>
          ))}
        </ul>
      </div>
      <div
        className="mt-6 grid h-52 grid-cols-7 items-end gap-2 border-b sm:gap-4"
        onMouseLeave={() => setActive(null)}
      >
        {days.map((d, i) => (
          <button
            key={d.start}
            type="button"
            onMouseEnter={() => setActive(i)}
            onFocus={() => setActive(i)}
            onBlur={() => setActive(null)}
            aria-label={`${dayName(d.start, 'long')}: ${d.total} items. ${MATERIALS.map((m) => `${CLASS_NAMES[m]} ${d.counts[m]}`).join(', ')}`}
            className="flex h-full flex-col justify-end gap-0.5"
          >
            {MATERIALS.filter((m) => d.counts[m] > 0).map((m) => (
              <span
                key={m}
                className={cx(
                  'block w-full transition-opacity',
                  BG_COLOR[m],
                  active !== null && active !== i && 'opacity-40',
                )}
                style={{ height: `${(d.counts[m] / max) * 92}%` }}
              />
            ))}
          </button>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-7 gap-2 text-center text-sm text-fog sm:gap-4" aria-hidden>
        {days.map((d) => (
          <span key={d.start}>{dayName(d.start, 'short')}</span>
        ))}
      </div>
      <p className="data mt-4 min-h-5 text-sm text-fog" aria-hidden>
        {shown &&
          `${dayName(shown.start, 'long')}: ${MATERIALS.map((m) => `${CLASS_NAMES[m].toLowerCase()} ${shown.counts[m]}`).join(', ')}`}
      </p>
    </section>
  );
}

function ShareCard({ d, isDemo }: { d: Data; isDemo: boolean }) {
  const draw = useCallback<Draw>((c, w, h) => drawWeekCard(c, w, h, d, isDemo), [d, isDemo]);
  const preview = useCallback<Draw>(
    (c, w) => {
      c.scale(w / CARD.w, w / CARD.w);
      draw(c, CARD.w, CARD.h);
    },
    [draw],
  );
  const ref = useDrawing(preview);
  return (
    <section className="grid items-center gap-8 border-t pt-12 md:grid-cols-2">
      <canvas
        ref={ref}
        role="img"
        aria-label="Your bin this week: a mosaic of every sound glyph, with the share of items sorted right"
        className="w-full max-w-sm rounded border bg-ink"
        style={{ aspectRatio: `${CARD.w} / ${CARD.h}` }}
      />
      <div>
        <h2 className="font-display text-title">Every mark is something you threw away.</h2>
        <p className="mt-4 text-fog">Each glyph is drawn from one item’s sound. No two weeks look alike.</p>
        <Button
          variant="primary"
          className="mt-6"
          onClick={() => void exportPng(draw, CARD.w, CARD.h, 'your-bin-this-week.png', rgba('ink'))}
        >
          Save the card
        </Button>
      </div>
    </section>
  );
}

/** Sentence comparing this week with last. */
function change(d: Data): string {
  if (d.week.rate === null || d.lastWeek.rate === null) return 'Nothing from last week to compare with yet.';
  const points = Math.round((d.week.rate - d.lastWeek.rate) * 100);
  if (points === 0) return 'The same as last week.';
  return `${Math.abs(points)} points ${points < 0 ? 'lower' : 'higher'} than last week’s ${percent(d.lastWeek.rate)}.`;
}

/** One line on how the week went. */
function summary(d: Data): string {
  if (d.week.rate === null) return 'No items this week yet.';
  if (d.week.wrong === 0) return 'Clean week. Your recycling is actually getting recycled.';
  return `${d.week.wrong} of ${d.week.classified} items went in the wrong bin.`;
}

function Fact({ title, value, note }: { title: string; value: string; note?: string }) {
  return (
    <section>
      <h2 className="text-fog">{title}</h2>
      <p className="mt-2 font-display text-heading">{value}</p>
      {note && <p className="mt-2 text-fog">{note}</p>}
    </section>
  );
}

const EMPTY_BANDS = Array.from({ length: 48 }, (_, i) => 0.6 + 0.2 * Math.sin((i / 48) * Math.PI * 12));

function Empty() {
  return (
    <Page
      title="Nothing has landed yet"
      intro="Once bin mode is running, this page shows what you threw away, where it went, and whether you’re getting better at it."
    >
      <div className="flex flex-col items-start gap-8">
        <Glyph
          source={{ bands: EMPTY_BANDS, decayMs: 100, material: 'background' }}
          size={200}
          label="An empty glyph, waiting for a sound"
        />
        <div className="flex flex-wrap gap-3">
          <ButtonLink to="/bin" variant="primary">
            Start bin mode
          </ButtonLink>
          <Button onClick={() => void loadDemo()}>Load a demo week</Button>
        </div>
      </div>
    </Page>
  );
}

export function Dashboard() {
  const { loaded, events } = useEvents();
  useEffect(() => void loadEvents(), []);
  const d = useMemo(() => dashboard(events), [events]);
  const isDemo = events.some((e) => e.demo);
  if (!loaded) return <div className="min-h-dvh" aria-busy="true" />;
  if (events.length === 0) return <Empty />;

  const times = d.mistake?.count === 1 ? 'once' : `${d.mistake?.count} times`;
  return (
    <div className="mx-auto max-w-5xl px-5 pb-28 pt-12 md:px-10 md:pb-20 md:pt-16">
      {isDemo && <DemoBadge />}
      <header>
        <h1 className="text-lg text-fog">This week’s contamination rate</h1>
        <div className="mt-2 font-display text-material">{d.week.rate === null ? '–' : percent(d.week.rate)}</div>
        <p className="mt-6 text-xl">{summary(d)}</p>
        <p className="mt-1 text-fog">{change(d)}</p>
      </header>

      <div className="mt-14 grid gap-14 [&>*]:min-w-0">
        <Days days={d.days} />

        <div className="grid gap-10 border-t pt-10 sm:grid-cols-3 sm:gap-8">
          {d.mistake ? (
            <Fact
              title="Most common mistake"
              value={`${CLASS_NAMES[d.mistake.material]} in ${d.mistake.bin.toLowerCase()}, ${times}`}
              note={`It belongs in the ${d.mistake.goesIn.toLowerCase()}.`}
            />
          ) : (
            <Fact title="Most common mistake" value="None this week" />
          )}
          <Fact
            title="Clean streak"
            value={`${d.streak} ${d.streak === 1 ? 'day' : 'days'}`}
            note="Days in a row with nothing in the wrong bin. Unused days don’t count."
          />
          <Fact
            title="Not sure"
            value={d.unsureShare === null ? '–' : percent(d.unsureShare)}
            note="Sounds Binaural declined to name. They’re left out of the rate above."
          />
        </div>

        <section className="border-t pt-10">
          <h2 className="font-display text-heading">
            Up to {d.flagged} {d.flagged === 1 ? 'item' : 'items'} kept out of the wrong load this week
          </h2>
          <details className="mt-3 max-w-[62ch] text-fog">
            <summary
              className="min-h-11 cursor-pointer py-2 text-paper"
              title={`Wrong-bin alerts given this week × 1 item = ${d.flagged}`}
            >
              How this is worked out
            </summary>
            <p className="data mt-1 text-sm text-paper">wrong-bin alerts given this week × 1 item = {d.flagged}</p>
            <p className="mt-2">
              It assumes every flagged item was then moved. Binaural can’t hear whether it was, so this is an upper
              limit. No carbon figure is shown, because that would need an average weight per item and a sourced
              emissions factor.
            </p>
          </details>
        </section>

        {d.weekEvents.length > 0 && <ShareCard d={d} isDemo={isDemo} />}
      </div>
    </div>
  );
}
