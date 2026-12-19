import { useEffect, useState } from 'react';

interface Battery extends EventTarget {
  level: number;
  charging: boolean;
  dischargingTime: number;
}

/** Keep the screen awake while `active`. Re-acquires after the tab returns. Null means unsupported. */
export function useWakeLock(active: boolean): boolean | null {
  const [held, setHeld] = useState<boolean | null>('wakeLock' in navigator ? false : null);
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const acquire = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        lock = await navigator.wakeLock.request('screen');
        if (gone) return void lock.release();
        setHeld(true);
        lock.addEventListener('release', () => setHeld(false));
      } catch {
        setHeld(false);
      }
    };
    void acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      gone = true;
      document.removeEventListener('visibilitychange', acquire);
      void lock?.release();
    };
  }, [active]);
  return held;
}

export interface BatteryState {
  level: number;
  charging: boolean;
  /** Measured from this session's own drain, or the browser's estimate. Null until known. */
  hoursLeft: number | null;
}

/** Battery level with an estimate of the hours left. Null where the browser hides it (iOS, Firefox). */
export function useBattery(active: boolean): BatteryState | null {
  const [state, setState] = useState<BatteryState | null>(null);
  useEffect(() => {
    const get = (navigator as Navigator & { getBattery?: () => Promise<Battery> }).getBattery;
    if (!active || !get) return;
    let battery: Battery | null = null;
    let start = { at: Date.now(), level: 1 };
    const read = () => {
      if (!battery) return;
      if (battery.charging) start = { at: Date.now(), level: battery.level };
      const used = start.level - battery.level;
      const hours = (Date.now() - start.at) / 3_600_000;
      const measured = used >= 0.02 ? (battery.level * hours) / used : null;
      const reported = Number.isFinite(battery.dischargingTime) ? battery.dischargingTime / 3600 : null;
      setState({
        level: battery.level,
        charging: battery.charging,
        hoursLeft: battery.charging ? null : (measured ?? reported),
      });
    };
    const events = ['levelchange', 'chargingchange', 'dischargingtimechange'];
    let gone = false;
    get.call(navigator).then(
      (b) => {
        if (gone) return;
        battery = b;
        start = { at: Date.now(), level: b.level };
        read();
        events.forEach((e) => b.addEventListener(e, read));
      },
      () => {},
    );
    return () => {
      gone = true;
      events.forEach((e) => battery?.removeEventListener(e, read));
    };
  }, [active]);
  return state;
}
