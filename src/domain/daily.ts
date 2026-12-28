import { byUrgency } from './jobs';
import { addDays, dateOf, dayStart } from './time';
import type { Job } from './types';

export interface Day {
  date: string;
  isToday: boolean;
  /** The moment the day is viewed from: its last millisecond, or now if it's today. */
  asOf: number;
  start: number;
  went: Job[];
  returned: Job[];
  still: Job[];
}

/** Everything about one date, worked out from saved dates. Start + went - returned = still, always. */
export function dayLog(date: string, jobs: Job[], now: number): Day {
  const from = dayStart(date);
  const to = dayStart(addDays(date, 1));
  const within = (t: number | null) => t !== null && t >= from && t < to;
  const offAt = (t: number) => (j: Job) => j.offAt < t && (j.returnedAt === null || j.returnedAt >= t);
  return {
    date,
    isToday: date === dateOf(now),
    asOf: Math.min(to - 1, now),
    start: jobs.filter(offAt(from)).length,
    went: jobs.filter((j) => within(j.offAt)).sort((a, b) => a.offAt - b.offAt),
    returned: jobs.filter((j) => within(j.returnedAt)).sort((a, b) => a.returnedAt! - b.returnedAt!),
    still: jobs.filter(offAt(to)).sort(byUrgency),
  };
}

export function datesBetween(from: string, to: string): string[] {
  const out: string[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Weeks (Monday first) covering a 'YYYY-MM' month. Null for days outside it. */
export function monthGrid(month: string): (string | null)[] {
  const first = `${month}-01`;
  const lead = (new Date(`${first}T12:00:00Z`).getUTCDay() + 6) % 7;
  const cells: (string | null)[] = Array<null>(lead).fill(null);
  for (let d = first; d.startsWith(month); d = addDays(d, 1)) cells.push(d);
  while (cells.length % 7) cells.push(null);
  return cells;
}
export const addMonths = (month: string, n: number): string => {
  const [y, m] = month.split('-').map(Number) as [number, number];
  return new Date(Date.UTC(y, m - 1 + n, 15)).toISOString().slice(0, 7);
};
