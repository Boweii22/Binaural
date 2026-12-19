import { MATERIALS, type Material } from '../ml/classes';
import type { BinEvent } from './db';

/** Local midnight of the given time. */
export function startOfDay(t: number): number {
  const d = new Date(t);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

/** Local midnight `n` days away. Calendar arithmetic, so clock changes do not shift it. */
export function addDays(t: number, n: number): number {
  const d = new Date(t);
  d.setDate(d.getDate() + n);
  return startOfDay(d.getTime());
}

/** Monday 00:00, local time. */
export function startOfWeek(t: number): number {
  return addDays(t, -((new Date(t).getDay() + 6) % 7));
}

export interface Rate {
  wrong: number;
  classified: number;
  /** Wrong-bin items / all classified items. Null when nothing was classified. */
  rate: number | null;
}

/** Contamination rate. NOT SURE events are excluded and reported separately. */
export function contamination(events: readonly BinEvent[]): Rate {
  const wrong = events.filter((e) => e.verdict === 'wrong').length;
  const classified = events.filter((e) => e.verdict !== 'unsure').length;
  return { wrong, classified, rate: classified ? wrong / classified : null };
}

export interface Dashboard {
  week: Rate;
  lastWeek: Rate;
  days: { start: number; counts: Record<Material, number>; total: number }[];
  mistake: { material: Material; bin: string; goesIn: string; count: number } | null;
  streak: number;
  unsureShare: number | null;
  /** Alerts that could have been acted on: wrong-bin items flagged out loud this week. */
  flagged: number;
  weekEvents: BinEvent[];
}

/** Everything the dashboard shows, computed from the event log. */
export function dashboard(events: readonly BinEvent[], now = Date.now()): Dashboard {
  const monday = startOfWeek(now);
  const weekEvents = events.filter((e) => e.at >= monday && e.at <= now).sort((a, b) => a.at - b.at);
  const previous = events.filter((e) => e.at >= addDays(monday, -7) && e.at < monday);

  const days = Array.from({ length: 7 }, (_, i) => {
    const start = addDays(monday, i);
    const inside = weekEvents.filter((e) => e.at >= start && e.at < addDays(monday, i + 1) && e.material);
    const counts = Object.fromEntries(
      MATERIALS.map((m) => [m, inside.filter((e) => e.material === m).length]),
    ) as Record<Material, number>;
    return { start, counts, total: inside.length };
  });

  const mistakes = new Map<string, NonNullable<Dashboard['mistake']>>();
  for (const e of weekEvents) {
    if (e.verdict !== 'wrong' || !e.material) continue;
    const key = `${e.material}|${e.bin}`;
    const m = mistakes.get(key) ?? { material: e.material, bin: e.bin, goesIn: e.goesIn ?? 'another bin', count: 0 };
    m.count++;
    mistakes.set(key, m);
  }

  return {
    week: contamination(weekEvents),
    lastWeek: contamination(previous),
    days,
    mistake: [...mistakes.values()].sort((a, b) => b.count - a.count)[0] ?? null,
    streak: cleanStreak(events, now),
    unsureShare: weekEvents.length ? weekEvents.filter((e) => e.verdict === 'unsure').length / weekEvents.length : null,
    flagged: weekEvents.filter((e) => e.verdict === 'wrong' && !e.silent).length,
    weekEvents,
  };
}

/** Days with at least one correct item and no wrong ones, counting back from today. Unused days are skipped. */
export function cleanStreak(events: readonly BinEvent[], now = Date.now()): number {
  const byDay = new Map<number, { wrong: boolean; right: boolean }>();
  for (const e of events) {
    if (e.at > now) continue;
    const d = byDay.get(startOfDay(e.at)) ?? { wrong: false, right: false };
    if (e.verdict === 'wrong') d.wrong = true;
    if (e.verdict === 'correct') d.right = true;
    byDay.set(startOfDay(e.at), d);
  }
  let streak = 0;
  for (const [, d] of [...byDay].sort((a, b) => b[0] - a[0])) {
    if (d.wrong) break;
    if (d.right) streak++;
  }
  return streak;
}

export interface PilotPhase extends Rate {
  days: number;
  first: number | null;
  last: number | null;
}

/** Split the log into the pilot's two arms: silent baseline and live alerts. */
export function pilot(events: readonly BinEvent[]): { baseline: PilotPhase; alerts: PilotPhase } {
  const phase = (list: BinEvent[]): PilotPhase => {
    const at = list.map((e) => e.at);
    return {
      ...contamination(list),
      days: new Set(at.map(startOfDay)).size,
      first: at.length ? Math.min(...at) : null,
      last: at.length ? Math.max(...at) : null,
    };
  };
  return { baseline: phase(events.filter((e) => e.silent)), alerts: phase(events.filter((e) => !e.silent)) };
}
