import { addDays, dateOf, fmtDateTime } from './time';
import type { Fault, Job, JobEvent, StatusEvent } from './types';

const DAY = 86_400_000;
export const REPEAT_DAYS = 30;

export const mainReason = (job: Job): string => job.faults[0]?.categoryName ?? 'Not recorded';
export const faultLabel = (f: Fault): string => (f.detail ? `${f.categoryName}: ${f.detail}` : f.categoryName);
export const timeOff = (job: Job, now: number): number => Math.max(0, (job.returnedAt ?? now) - job.offAt);
export const isOverdue = (job: Job, now: number): boolean =>
  job.returnedAt === null && job.expectedBack !== null && job.expectedBack < dateOf(now);

/** Oldest first. */
export const sortEvents = <T extends JobEvent>(events: T[]): T[] =>
  [...events].sort((a, b) => a.at - b.at || a.loggedAt - b.loggedAt);

/** The status in force at a moment, worked out from the timeline. Null means the default, Awaiting diagnosis. */
export function statusAt(events: JobEvent[], ts: number): StatusEvent | null {
  let current: StatusEvent | null = null;
  for (const e of sortEvents(events)) if (e.type === 'status' && e.at <= ts) current = e;
  return current;
}

/** Urgent first, then longest off road. */
export const byUrgency = (a: Job, b: Job): number =>
  Number(b.priority === 'urgent') - Number(a.priority === 'urgent') || a.offAt - b.offAt;

/** Returns what is wrong with a job's dates in plain English, or null if they are fine. */
export function checkTimes(
  job: Pick<Job, 'vehicleId' | 'offAt' | 'returnedAt'> & { id?: string },
  jobs: Job[],
  now: number,
): string | null {
  if (job.offAt > now) return "The off road time can't be in the future.";
  if (job.returnedAt !== null) {
    if (job.returnedAt < job.offAt) return "The return time can't be before it went off road.";
    if (job.returnedAt > now) return "The return time can't be in the future.";
  }
  const end = job.returnedAt ?? Infinity;
  const clash = jobs.find(
    (j) => j.vehicleId === job.vehicleId && j.id !== job.id && job.offAt < (j.returnedAt ?? Infinity) && j.offAt < end,
  );
  if (!clash) return null;
  const until = clash.returnedAt === null ? 'still open' : `to ${fmtDateTime(clash.returnedAt)}`;
  return `This overlaps another VOR for this vehicle (${fmtDateTime(clash.offAt)}, ${until}).`;
}

/** The most recent earlier job on the same vehicle with a fault in the same category, returned within 30 days. */
export function repeatOf(job: Job, jobs: Job[]): Job | null {
  if (job.notRepeat) return null;
  const categories = new Set(job.faults.map((f) => f.categoryId));
  return (
    jobs
      .filter(
        (j) =>
          j.id !== job.id && j.vehicleId === job.vehicleId && j.returnedAt !== null &&
          j.returnedAt <= job.offAt && job.offAt - j.returnedAt <= REPEAT_DAYS * DAY &&
          j.faults.some((f) => categories.has(f.categoryId)),
      )
      .sort((a, b) => b.returnedAt! - a.returnedAt!)[0] ?? null
  );
}

export const quickDates = (now: number) => {
  const today = dateOf(now);
  return [
    { label: 'Tomorrow', date: addDays(today, 1) },
    { label: '3 days', date: addDays(today, 3) },
    { label: '1 week', date: addDays(today, 7) },
    { label: '2 weeks', date: addDays(today, 14) },
  ];
};
