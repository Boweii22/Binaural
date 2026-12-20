import { useEffect, useMemo } from 'react';
import { loadEvents, useEvents } from '../../store/events';
import { useSettings } from '../../store/settings';
import { pilot, type PilotPhase } from '../../store/stats';
import { ButtonLink, Page, percent, Toggle } from '../components/kit';

const CIRCULAR =
  'https://www.circularonline.co.uk/news/over-half-a-million-tonnes-of-recycling-rejected-due-to-contamination-lga/';

/** Published figures, each with the year it describes. */
const FACTS = [
  {
    value: '525,000 tonnes',
    text: 'of household recycling in England rejected at the point of sorting in 2019/20.',
    by: 'Local Government Association, via Circular Online',
    href: CIRCULAR,
  },
  {
    value: '£48 million',
    text: 'or more a year in extra costs from that contamination, on 2019/20 tonnages.',
    by: 'Local Government Association, via Circular Online',
    href: CIRCULAR,
  },
  {
    value: '4 in 5',
    text: 'UK households put things in their recycling that aren’t collected locally. Drinking and cookware glass is among the most common.',
    by: 'WRAP Recycling Tracker, 2020',
    href: 'https://wrap.org.uk/content/recycling-tracker-report-0',
  },
];

function Stats() {
  return (
    <ul className="grid gap-8 md:grid-cols-3">
      {FACTS.map((f) => (
        <li key={f.value} className="grid content-start gap-3 border-t pt-4">
          <p className="font-display text-title">{f.value}</p>
          <p>{f.text}</p>
          <a
            href={f.href}
            target="_blank"
            rel="noreferrer"
            className="flex min-h-11 items-center text-sm text-fog underline underline-offset-4"
          >
            {f.by}
          </a>
        </li>
      ))}
    </ul>
  );
}

function Phase({ name, phase, text }: { name: string; phase: PilotPhase; text: string }) {
  const date = (t: number | null) =>
    t ? new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
  return (
    <div className="panel p-5">
      <h3 className="text-lg">{name}</h3>
      <p className="mt-1 text-sm text-fog">{text}</p>
      <p className="mt-5 font-display text-title">{phase.rate === null ? 'No data yet' : percent(phase.rate, 1)}</p>
      <p className="data mt-2 text-sm text-fog">
        {phase.rate === null
          ? '0 of 14 days'
          : `${phase.wrong} wrong of ${phase.classified} items, ${phase.days} of 14 days, ${date(phase.first)} to ${date(phase.last)}`}
      </p>
    </div>
  );
}

function CouncilDiagram() {
  return (
    <svg
      viewBox="0 0 720 220"
      className="w-full min-w-[36rem] text-fog"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      role="img"
      aria-label="Households share only weekly counts. The council sees totals and uses them to target education back to households."
    >
      {Array.from({ length: 12 }, (_, i) => (
        <path key={i} d={`M${20 + (i % 4) * 42} ${54 + Math.floor(i / 4) * 44}l14-12 14 12v16h-28z`} />
      ))}
      <path d="M200 102h110m-7-5l7 5-7 5" />
      <g className="text-paper" stroke="currentColor">
        <rect x="324" y="54" width="130" height="96" rx="4" />
        {[24, 52, 36, 16].map((h, i) => (
          <path key={h} d={`M${350 + i * 26} 136v-${h}`} strokeWidth="10" strokeOpacity="0.6" />
        ))}
      </g>
      <path d="M468 102h96m-7-5l7 5-7 5" />
      <path
        className="text-paper"
        stroke="currentColor"
        d="M580 130V88l50-26 50 26v42zM596 130V98m17 32V98m34 32V98m17 32V98M572 138h116"
      />
      <path d="M630 150v36H90v-28m-5 7l5-7 5 7" strokeDasharray="3 4" />
      <g fill="currentColor" stroke="none" fontSize="14" className="font-sans">
        <text x="20" y="20">
          Households
        </text>
        <text x="324" y="40">
          Weekly counts only
        </text>
        <text x="580" y="40">
          Council
        </text>
        <text x="270" y="206">
          Education where it’s needed
        </text>
      </g>
    </svg>
  );
}

const WEEKS = [
  ['Weeks 1 and 2, baseline.', 'Silent mode. Binaural logs every item and says nothing, so habits don’t change.'],
  ['Weeks 3 and 4, live.', 'Alerts on. Same household, same bin, same phone.'],
  [
    'A weekly bin audit.',
    'Someone empties the bin and counts each material by hand. That checks the device’s labels against the truth, in both halves.',
  ],
];

export function Impact() {
  const { silent, set } = useSettings();
  const events = useEvents((s) => s.events);
  useEffect(() => void loadEvents(), []);
  const { baseline, alerts } = useMemo(() => pilot(events.filter((e) => !e.demo)), [events]);
  const difference =
    baseline.rate !== null && alerts.rate !== null ? Math.round((alerts.rate - baseline.rate) * 1000) / 10 : null;

  return (
    <Page
      wide
      title="Does it work? Here’s how we’d find out."
      intro="The target is one number: the share of items a household puts in the wrong bin. Binaural can measure it, try to lower it, and show whether it did."
    >
      <div className="grid gap-20 [&>*]:min-w-0">
        <section>
          <h2 className="mb-8 font-display text-heading">The problem in numbers</h2>
          <Stats />
        </section>

        <section className="border-t pt-12">
          <h2 className="font-display text-title">A four-week pilot anyone can run</h2>
          <ol className="mt-8 grid max-w-[64ch] gap-5 text-lg">
            {WEEKS.map(([name, text]) => (
              <li key={name}>
                <strong className="font-medium">{name}</strong> <span className="text-fog">{text}</span>
              </li>
            ))}
          </ol>
          <div className="mt-8 max-w-xl border-y">
            <Toggle
              label="Silent mode"
              hint="Log only, no alerts. Switch it off after the first fortnight."
              checked={silent}
              onChange={(v) => set({ silent: v })}
            />
          </div>
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            <Phase name="Baseline" text="Events logged in silent mode" phase={baseline} />
            <Phase name="With alerts" text="Events logged with alerts on" phase={alerts} />
          </div>
          <p className="mt-4 text-fog">
            {difference === null
              ? 'This device’s own pilot results appear here as it logs them. Demo data is never counted.'
              : `Difference so far: ${difference > 0 ? '+' : ''}${difference} percentage points. One household can’t prove an effect. A real pilot needs many.`}
          </p>
        </section>

        <section className="border-t pt-12">
          <h2 className="font-display text-title">What it costs to deploy</h2>
          <div className="mt-8 grid gap-10 md:grid-cols-2">
            <div>
              <p className="font-display text-hero">£0</p>
              <p className="mt-3 max-w-[40ch] text-fog">
                With a phone you’ve already retired. Open the link, calibrate, close the lid.
              </p>
            </div>
            <div>
              <p className="font-display text-hero text-fog">About £8</p>
              <p className="mt-3 max-w-[40ch] text-fog">
                For a purpose-built lid: an ESP32 with an I2S microphone. This is our parts estimate for future
                hardware. It isn’t built yet.
              </p>
            </div>
          </div>
        </section>

        <section className="border-t pt-12">
          <h2 className="font-display text-title">From one bin to a whole council</h2>
          <p className="mt-4 max-w-[60ch] text-fog">
            Households could choose to share weekly counts, never audio. A council would see which areas struggle with
            which material and send help there. This part is a proposal: the app shares nothing today.
          </p>
          <div
            className="mt-8 overflow-x-auto"
            tabIndex={0}
            role="group"
            aria-label="Council diagram, scrolls sideways"
          >
            <CouncilDiagram />
          </div>
        </section>

        <div className="flex flex-wrap gap-3 border-t pt-10">
          <ButtonLink to="/bin" variant="primary">
            Start a pilot on this phone
          </ButtonLink>
          <ButtonLink to="/lab">See the model’s evaluation</ButtonLink>
        </div>
      </div>
    </Page>
  );
}
