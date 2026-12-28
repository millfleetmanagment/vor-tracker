import { byUrgency, faultLabel, isOverdue, statusAt, timeOff } from './jobs';
import { dateOf, fmtDate, fmtDateTime, fmtDuration } from './time';
import { STATUS_LABEL, type Job, type JobEvent, type Vehicle } from './types';

export function vorListText(
  open: Job[],
  vehicle: (id: string) => Vehicle | undefined,
  events: (jobId: string) => JobEvent[],
  now: number,
): string {
  const lines = [`VOR list ${fmtDateTime(now)}`, `Vehicles off road: ${open.length}`];
  [...open].sort(byUrgency).forEach((job, i) => {
    const v = vehicle(job.vehicleId);
    const s = statusAt(events(job.id), now);
    const status = STATUS_LABEL[s?.status ?? 'diagnosis'] + (s?.status === 'external' && s.garage ? ` (${s.garage})` : '');
    lines.push(
      '',
      `${i + 1}. ${v?.reg ?? 'Unknown'}${v?.fleetNo ? ` (${v.fleetNo})` : ''}${job.priority === 'urgent' ? ' - URGENT' : ''}`,
      ...job.faults.filter((f) => !f.doneAt).map(faultLabel),
      `Status: ${status}`,
    );
    if (job.location) lines.push(`Location: ${job.location}`);
    lines.push(`Off road: ${fmtDuration(timeOff(job, now))} (since ${fmtDate(dateOf(job.offAt))})`);
    if (job.expectedBack) lines.push(`Expected back: ${fmtDate(job.expectedBack)}${isOverdue(job, now) ? ' - OVERDUE' : ''}`);
  });
  if (!open.length) lines.push('', 'No vehicles off road.');
  return lines.join('\n');
}
