import type { Day } from './daily';
import { byUrgency, faultLabel, isOverdue, mainReason, statusAt, timeOff } from './jobs';
import { outstanding, partLabel, partStage, readyToFit } from './parts';
import { dateOf, fmtDate, fmtDateTime, fmtDuration, timeOf } from './time';
import { STATUS_LABEL, type Job, type JobEvent, type Vehicle } from './types';

/** How reports look things up, so they don't depend on where data is stored. */
export interface Lookup {
  vehicle: (id: string) => Vehicle | undefined;
  events: (jobId: string) => JobEvent[];
}

export function statusOn(events: JobEvent[], at: number): string {
  const s = statusAt(events, at);
  return STATUS_LABEL[s?.status ?? 'diagnosis'] + (s?.status === 'external' && s.garage ? ` (${s.garage})` : '');
}
const name = (v: Vehicle | undefined) => `${v?.reg ?? 'Unknown'}${v?.altReg ? ` / ${v.altReg}` : ''}${v?.fleetNo ? ` (${v.fleetNo})` : ''}`;
const faults = (job: Job) => job.faults.map(faultLabel).join('; ') || 'Not recorded';

export function vorListText(open: Job[], look: Lookup, now: number): string {
  const lines = [`VOR list ${fmtDateTime(now)}`, `Vehicles off road: ${open.length}`];
  [...open].sort(byUrgency).forEach((job, i) => {
    const left = job.faults.filter((f) => !f.doneAt);
    lines.push(
      '',
      `${i + 1}. ${name(look.vehicle(job.vehicleId))}${job.priority === 'urgent' ? ' - URGENT' : ''}`,
      ...(left.length ? left.map(faultLabel) : [`${faults(job)} (fixed, not yet returned)`]),
      `Status: ${statusOn(look.events(job.id), now)}`,
    );
    if (readyToFit(job)) lines.push('Parts: all arrived, ready to fit');
    const waiting = outstanding(job).map((p) => `${partLabel(p)} ${partStage(p) === 'ordered' ? 'on order' : 'to order'}`);
    if (waiting.length) lines.push(`Parts: ${waiting.join(', ')}`);
    if (job.location) lines.push(`Location: ${job.location}`);
    lines.push(`Off road: ${fmtDuration(timeOff(job, now))} (since ${fmtDate(dateOf(job.offAt))})`);
    if (job.expectedBack) lines.push(`Expected back: ${fmtDate(job.expectedBack)}${isOverdue(job, now) ? ' - OVERDUE' : ''}`);
  });
  if (!open.length) lines.push('', 'No vehicles off road.');
  return lines.join('\n');
}

export function dayReportText(day: Day, look: Lookup, note: string): string {
  const lines = [
    `VOR day report ${fmtDate(day.date)}`,
    '',
    `VOR at start of day: ${day.start}`,
    `Went VOR: ${day.went.length}`,
    `Returned: ${day.returned.length}`,
    `${day.isToday ? `VOR now (${timeOf(day.asOf)})` : 'VOR at end of day'}: ${day.still.length}`,
  ];
  const section = (title: string, jobs: Job[], row: (j: Job) => string[]) => {
    lines.push('', title.toUpperCase());
    if (!jobs.length) lines.push('None');
    for (const j of jobs) {
      const [first, ...rest] = row(j);
      lines.push(`- ${name(look.vehicle(j.vehicleId))}: ${first}`, ...rest.map((r) => `  ${r}`));
    }
  };
  section('Returned', day.returned, (j) => [
    faults(j), `Done: ${j.fixSummary || 'Not recorded'}`, `Returned ${timeOf(j.returnedAt!)}, off road ${fmtDuration(timeOff(j, day.asOf)).toLowerCase()}`,
  ]);
  section('Went VOR', day.went, (j) => [faults(j), `Off road from ${timeOf(j.offAt)}`]);
  section('Still VOR', day.still, (j) => [
    faults(j), `${statusOn(look.events(j.id), day.asOf)}, off road ${fmtDuration(day.asOf - j.offAt).toLowerCase()}`,
  ]);
  if (note.trim()) lines.push('', 'NOTE', note.trim());
  return lines.join('\n');
}

type Cell = string | number;
/** Opens cleanly in Excel. Text that looks like a formula is made safe. */
export function toCsv(rows: Cell[][]): string {
  const cell = (c: Cell) => {
    if (typeof c === 'number') return String(c);
    const safe = /^[=+\-@\t\r]/.test(c) ? `'${c}` : c;
    return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
  };
  return `\uFEFF${rows.map((r) => r.map(cell).join(',')).join('\r\n')}\r\n`;
}
const ukDate = (d: string) => d.split('-').reverse().join('/');
const ukTime = (t: number | null) => (t === null ? '' : `${ukDate(dateOf(t))} ${timeOf(t)}`);
const hours = (ms: number) => Math.round(ms / 360_000) / 10;
const vehicleCells = (v: Vehicle | undefined): Cell[] => [v?.reg ?? 'Unknown', v?.altReg ?? '', v?.fleetNo ?? '', v?.makeModel ?? '', v?.depot ?? ''];
const VEHICLE_HEAD = ['Registration', 'Private plate', 'Fleet number', 'Make and model', 'Depot'];

/** One row per date. */
export const dayTotalsCsv = (days: Day[], note: (date: string) => string): string =>
  toCsv([
    ['Date', 'VOR at start of day', 'Went VOR', 'Returned', 'VOR at end of day', 'Note'],
    ...days.map((d): Cell[] => [ukDate(d.date), d.start, d.went.length, d.returned.length, d.still.length, note(d.date)]),
  ]);

/** One row per vehicle in each section of each date. */
export function dayDetailCsv(days: Day[], look: Lookup): string {
  const rows: Cell[][] = [['Date', 'Section', ...VEHICLE_HEAD, 'Main reason', 'Faults', 'Status', 'Off road from', 'Returned', 'Work done', 'Hours off road']];
  for (const d of days) {
    const add = (section: string, jobs: Job[]) => {
      for (const j of jobs) {
        const back = section === 'Returned';
        rows.push([
          ukDate(d.date), section, ...vehicleCells(look.vehicle(j.vehicleId)), mainReason(j), faults(j),
          section === 'Still VOR' ? statusOn(look.events(j.id), d.asOf) : '',
          ukTime(j.offAt), back ? ukTime(j.returnedAt) : '', back ? j.fixSummary : '',
          section === 'Went VOR' ? '' : hours((back ? j.returnedAt! : d.asOf) - j.offAt),
        ]);
      }
    };
    add('Returned', d.returned);
    add('Went VOR', d.went);
    add('Still VOR', d.still);
  }
  return toCsv(rows);
}

export const historyCsv = (jobs: Job[], look: Lookup): string =>
  toCsv([
    [...VEHICLE_HEAD, 'Main reason', 'Faults', 'Off road from', 'Returned', 'Hours off road', 'Work done', 'Parts', 'Mileage'],
    ...jobs.map((j): Cell[] => [
      ...vehicleCells(look.vehicle(j.vehicleId)), mainReason(j), faults(j), ukTime(j.offAt), ukTime(j.returnedAt),
      hours(j.returnedAt! - j.offAt), j.fixSummary, j.parts.map(partLabel).join('; '), j.mileage ?? '',
    ]),
  ]);

/** Everything still to order, by vehicle, to send to a supplier or stores. */
export function partsText(open: Job[], look: Lookup, now: number): string {
  const lines = [`Parts outstanding ${fmtDateTime(now)}`];
  for (const stage of ['needed', 'ordered'] as const) {
    lines.push('', stage === 'needed' ? 'TO ORDER' : 'ON ORDER');
    const rows = open.flatMap((j) => j.parts.filter((p) => partStage(p) === stage).map((p) => `- ${partLabel(p)}${p.supplier ? `, ${p.supplier}` : ''}: ${name(look.vehicle(j.vehicleId))}`));
    lines.push(...(rows.length ? rows : ['None']));
  }
  return lines.join('\n');
}
