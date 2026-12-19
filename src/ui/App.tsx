import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { onDetection } from '../store/runtime';
import { useSettings } from '../store/settings';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Nav } from './components/Nav';
import { Landing } from './screens/Landing';
import { Listen } from './screens/Listen';
import { announce } from './words';

const Bin = lazy(() => import('./screens/Bin').then((m) => ({ default: m.Bin })));
const Calibrate = lazy(() => import('./screens/Calibrate').then((m) => ({ default: m.Calibrate })));
const Lab = lazy(() => import('./screens/Lab').then((m) => ({ default: m.Lab })));
const Dashboard = lazy(() => import('./screens/Dashboard').then((m) => ({ default: m.Dashboard })));
const How = lazy(() => import('./screens/How').then((m) => ({ default: m.How })));
const Impact = lazy(() => import('./screens/Impact').then((m) => ({ default: m.Impact })));
const Settings = lazy(() => import('./screens/Settings').then((m) => ({ default: m.Settings })));

/** Apply the theme setting, following the system when asked to. */
function useTheme() {
  const theme = useSettings((s) => s.theme);
  useEffect(() => {
    const system = matchMedia('(prefers-color-scheme: light)');
    const apply = () => {
      const light = theme === 'light' || (theme === 'system' && system.matches);
      document.documentElement.dataset['theme'] = light ? 'light' : 'dark';
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', light ? '#F4F1EA' : '#07080A');
    };
    apply();
    system.addEventListener('change', apply);
    return () => system.removeEventListener('change', apply);
  }, [theme]);
}

/** Reads each detection to screen readers. Bin mode has its own, with the verdict. */
function Announcer() {
  const [text, setText] = useState('');
  const { pathname } = useLocation();
  useEffect(() => onDetection((d) => setText(announce(d))), []);
  return (
    <div role="status" aria-live="polite" className="sr-only">
      {pathname === '/bin' ? '' : text}
    </div>
  );
}

export function App() {
  useTheme();
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0); // returns a promise in newer browsers, so it must not be the effect’s result
  }, [pathname]);
  const landing = pathname === '/';
  const screen = (el: ReactNode) => <ErrorBoundary key={pathname}>{el}</ErrorBoundary>;
  return (
    <>
      <a
        href="#main"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main')?.focus();
        }}
        className="sr-only z-50 rounded bg-paper px-4 py-3 text-ink focus:not-sr-only focus:fixed focus:left-4 focus:top-4"
      >
        Skip to content
      </a>
      {!landing && <Nav />}
      <main id="main" tabIndex={-1} className={landing ? 'outline-none' : 'outline-none md:pl-52'}>
        <Suspense fallback={<div className="min-h-dvh" aria-busy="true" />}>
          <Routes>
            <Route path="/" element={screen(<Landing />)} />
            <Route path="/listen" element={screen(<Listen />)} />
            <Route path="/bin" element={screen(<Bin />)} />
            <Route path="/calibrate" element={screen(<Calibrate />)} />
            <Route path="/lab" element={screen(<Lab />)} />
            <Route path="/dashboard" element={screen(<Dashboard />)} />
            <Route path="/how" element={screen(<How />)} />
            <Route path="/impact" element={screen(<Impact />)} />
            <Route path="/settings" element={screen(<Settings />)} />
            <Route path="*" element={screen(<Landing />)} />
          </Routes>
        </Suspense>
      </main>
      <Announcer />
    </>
  );
}
