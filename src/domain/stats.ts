import { addMonths } from './daily';
import { mainReason, repeatOf, timeOff } from './jobs';
import { dateOf, dayStart } from './time';
import type { Job } from './types';

export interface Stats {
  total: number;
  open: number;
  repeats: number;
  /** Average for jobs that have been returned, or null if there are none. */
  averageMs: number | null;
  /** All time off road for these jobs, counting open ones up to now. */
  totalMs: number;
  reasons: { reason: string; categoryId: string; count: number; averageMs: number | null }[];
  vehicles: { vehicleId: string; count: number; totalMs: number }[];
}

const average = (jobs: Job[]): number | null => {
  const done = jobs.filter((j) => j.returnedAt !== null);
  return done.length ? done.reduce((n, j) => n + (j.returnedAt! - j.offAt), 0) / done.length : null;
};
function groupBy(jobs: Job[], key: (j: Job) => string): [string, Job[]][] {
  const map = new Map<string, Job[]>();
  for (const j of jobs) {
    const list = map.get(key(j));
    if (list) list.push(j);
    else map.set(key(j), [j]);
  }
  return [...map];
}

/** Figures for every VOR that started on or after `from` (or all of them if null). */
export function stats(jobs: Job[], from: string | null, now: number): Stats {
  const since = from ? dayStart(from) : -Infinity;
  const list = jobs.filter((j) => j.offAt >= since);
  const byVehicle = new Map(groupBy(jobs, (j) => j.vehicleId));
  const total = (js: Job[]) => js.reduce((n, j) => n + timeOff(j, now), 0);
  return {
    total: list.length,
    open: list.filter((j) => j.returnedAt === null).length,
    repeats: list.filter((j) => repeatOf(j, byVehicle.get(j.vehicleId)!)).length,
    averageMs: average(list),
    totalMs: total(list),
    reasons: groupBy(list, mainReason)
      .map(([reason, js]) => ({ reason, categoryId: js[0]!.faults[0]?.categoryId ?? '', count: js.length, averageMs: average(js) }))
      .sort((a, b) => b.count - a.count || a.reason.localeCompare(b.reason)),
    vehicles: groupBy(list, (j) => j.vehicleId)
      .map(([vehicleId, js]) => ({ vehicleId, count: js.length, totalMs: total(js) }))
      .sort((a, b) => b.count - a.count || b.totalMs - a.totalMs),
  };
}

/** VORs started in each of the last `n` months, oldest first, including empty months. */
export function byMonth(jobs: Job[], n: number, now: number): { month: string; count: number }[] {
  const last = dateOf(now).slice(0, 7);
  const counts = new Map<string, number>();
  for (const j of jobs) {
    const m = dateOf(j.offAt).slice(0, 7);
    counts.set(m, (counts.get(m) ?? 0) + 1);
  }
  return Array.from({ length: n }, (_, i) => addMonths(last, i - n + 1)).map((month) => ({ month, count: counts.get(month) ?? 0 }));
}
