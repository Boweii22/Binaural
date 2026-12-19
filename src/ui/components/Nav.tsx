import { useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { cx, Sheet } from './kit';

const icon = (d: ReactNode) => (
  <svg
    viewBox="0 0 24 24"
    className="h-5 w-5 shrink-0"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.5"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden
  >
    {d}
  </svg>
);

const ITEMS = [
  { to: '/listen', name: 'Listen', icon: icon(<path d="M3 12h3l2-7 4 14 3-10 2 3h4" />) },
  { to: '/bin', name: 'Bin mode', short: 'Bin', icon: icon(<path d="M4 7h16M6 7l1 13h10l1-13M9 4h6" />) },
  { to: '/dashboard', name: 'Your week', short: 'Week', icon: icon(<path d="M5 20v-6M10 20V9M15 20v-8M20 20V4" />) },
  {
    to: '/lab',
    name: 'Lab',
    icon: icon(<path d="M9 3h6M10 3v6L4.5 19a1.3 1.3 0 0 0 1.2 2h12.6a1.3 1.3 0 0 0 1.2-2L14 9V3M7.5 15h9" />),
  },
  {
    to: '/calibrate',
    name: 'Calibrate',
    icon: icon(
      <>
        <circle cx="12" cy="12" r="8" />
        <path d="M12 2v4M12 18v4M2 12h4M18 12h4" />
      </>,
    ),
  },
  {
    to: '/how',
    name: 'How it works',
    icon: icon(
      <>
        <circle cx="12" cy="12" r="2" />
        <circle cx="12" cy="12" r="6" />
        <circle cx="12" cy="12" r="10" />
      </>,
    ),
  },
  { to: '/impact', name: 'Impact', icon: icon(<path d="M3 6l6 6 4-4 8 9M21 11v6h-6" />) },
  { to: '/settings', name: 'Settings', icon: icon(<path d="M4 7h10M18 7h2M4 17h2M10 17h10M16 5v4M8 15v4" />) },
];
const MAIN = ITEMS.slice(0, 4);
const MORE = ITEMS.slice(4);

const linkClass = ({ isActive }: { isActive: boolean }) =>
  cx('transition-colors hover:text-paper', isActive ? 'text-paper' : 'text-fog');

/** Bottom bar on phones, left rail on larger screens. */
export function Nav() {
  const [more, setMore] = useState(false);
  return (
    <>
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 border-t bg-ink pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="grid h-16 grid-cols-5">
          {MAIN.map((i) => (
            <NavLink
              key={i.to}
              to={i.to}
              className={(s) => cx('flex flex-col items-center justify-center gap-1 text-xs', linkClass(s))}
            >
              {i.icon}
              {i.short ?? i.name}
            </NavLink>
          ))}
          <button
            type="button"
            onClick={() => setMore(true)}
            className="flex flex-col items-center justify-center gap-1 text-xs text-fog"
            aria-haspopup="dialog"
          >
            {icon(<path d="M4 8h16M4 16h16" />)}
            More
          </button>
        </div>
      </nav>
      <Sheet open={more} onClose={() => setMore(false)} title="More">
        <ul className="divide-y">
          {MORE.map((i) => (
            <li key={i.to}>
              <NavLink
                to={i.to}
                onClick={() => setMore(false)}
                className={(s) => cx('flex min-h-14 items-center gap-4', linkClass(s))}
              >
                {i.icon}
                {i.name}
              </NavLink>
            </li>
          ))}
        </ul>
      </Sheet>

      <nav
        aria-label="Main"
        className="fixed inset-y-0 left-0 z-40 hidden w-52 flex-col border-r bg-ink px-3 py-6 md:flex"
      >
        <NavLink to="/" className="mb-8 flex min-h-11 items-center px-3 font-display text-2xl">
          Binaural
        </NavLink>
        <ul className="grid gap-1">
          {ITEMS.map((i) => (
            <li key={i.to}>
              <NavLink
                to={i.to}
                className={(s) =>
                  cx(
                    'flex min-h-11 items-center gap-3 rounded px-3 text-[0.9375rem]',
                    linkClass(s),
                    s.isActive && 'bg-graphite',
                  )
                }
              >
                {i.icon}
                {i.name}
              </NavLink>
            </li>
          ))}
        </ul>
        <p className="mt-auto px-3 text-sm leading-snug text-fog">
          Sound is analysed on this device and never uploaded.
        </p>
      </nav>
    </>
  );
}
