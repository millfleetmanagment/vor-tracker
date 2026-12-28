import { describe, expect, it } from 'vitest';
import { addMonths, datesBetween, dayLog, monthGrid } from '../../src/domain/daily';
import { dayDetailCsv, dayReportText, dayTotalsCsv, historyCsv, toCsv } from '../../src/domain/report';
import { addDays, dateOf, dayStart, fromInput } from '../../src/domain/time';
import type { Job, JobEvent } from '../../src/domain/types';

const t = (s: string) => fromInput(s)!;
const NOW = t('2026-12-28T12:00');
let n = 0;
const job = (off: string, back: string | null, extra: Partial<Job> = {}): Job => ({
  id: `j${++n}`, vehicleId: 'v', offAt: t(off), returnedAt: back ? t(back) : null, parts: [], mileage: null, location: '', priority: 'normal',
  faults: [{ id: 'f', categoryId: 'c', categoryName: 'Brakes', detail: 'Worn', doneAt: null }], expectedBack: null, fixSummary: '', notRepeat: false, createdAt: 0, ...extra,
});
const totals = (date: string, jobs: Job[]) => {
  const d = dayLog(date, jobs, NOW);
  return [d.start, d.went.length, d.returned.length, d.still.length];
};
const status: JobEvent = { id: 'e', jobId: 'x', at: t('2026-12-23T09:00'), loggedAt: 0, type: 'status', status: 'parts', garage: '', sentOn: null };
const look = { vehicle: () => ({ id: 'v', reg: 'ZZ12 ABC', altReg: '', chassisNo: '', fleetNo: 'V1', makeModel: 'Van, long', depot: '', notes: '', archivedAt: null, createdAt: 0 }), events: () => [status] };

describe('daily log', () => {
  it('shows a VOR lasting several days on every one of them', () => {
    const jobs = [job('2026-12-20T10:00', '2026-12-23T15:00')];
    expect(['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-22', '2026-12-23', '2026-12-24'].map((d) => totals(d, jobs)))
      .toEqual([[0, 0, 0, 0], [0, 1, 0, 1], [1, 0, 0, 1], [1, 0, 0, 1], [1, 0, 1, 0], [0, 0, 0, 0]]);
  });
  it('lists off and back the same day in both sections', () => {
    expect(totals('2026-12-20', [job('2026-12-20T09:00', '2026-12-20T11:00')])).toEqual([0, 1, 1, 0]);
  });
  it('puts exactly midnight in the new day', () => {
    const jobs = [job('2026-12-20T00:00', '2026-12-21T00:00')];
    expect(totals('2026-12-19', jobs)).toEqual([0, 0, 0, 0]);
    expect(totals('2026-12-20', jobs)).toEqual([0, 1, 0, 1]);
    expect(totals('2026-12-21', jobs)).toEqual([1, 0, 1, 0]);
  });
  it('measures past days to midnight and today to now', () => {
    const jobs = [job('2026-12-26T12:00', null)];
    expect(dayLog('2026-12-27', jobs, NOW).asOf).toBe(dayStart('2026-12-28') - 1);
    expect(dayLog('2026-12-28', jobs, NOW).asOf).toBe(NOW);
  });
  it('balances on every date, for hundreds of random jobs across both clock changes', () => {
    let seed = 7;
    const rnd = (max: number) => (seed = (seed * 48271) % 2147483647) % max;
    const base = dayStart('2026-01-01');
    const jobs = Array.from({ length: 600 }, () => {
      const offAt = base + rnd(361 * 24 * 4) * 900_000;
      const back = offAt + rnd(4 * 24 * 12) * 900_000;
      return job('2026-01-01T00:00', null, { offAt, returnedAt: rnd(8) === 0 || back > NOW ? null : back });
    }).filter((j) => j.offAt <= NOW);
    let previousEnd: number | null = null;
    for (const d of datesBetween('2025-12-31', dateOf(NOW))) {
      const [start, went, back, end] = totals(d, jobs) as [number, number, number, number];
      expect(start + went - back, d).toBe(end);
      if (previousEnd !== null) expect(start, d).toBe(previousEnd);
      previousEnd = end;
    }
  });
});

describe('calendar', () => {
  it('starts weeks on Monday and covers the whole month', () => {
    const g = monthGrid('2026-12');
    expect(g.indexOf('2026-12-01')).toBe(1);
    expect(g.filter(Boolean)).toHaveLength(31);
    expect(g.length % 7).toBe(0);
    expect(addMonths('2026-12', 1)).toBe('2027-01');
    expect(addMonths('2026-01', -1)).toBe('2025-12');
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  });
});

describe('reports', () => {
  const jobs = [
    job('2026-12-22T10:00', null),
    job('2026-12-23T08:00', '2026-12-23T11:00', { fixSummary: 'New pads' }),
  ];
  it('writes a dated day report using the status on that date', () => {
    expect(dayReportText(dayLog('2026-12-23', jobs, NOW), look, 'Ramp 2 out of use')).toBe(`VOR day report Wed 23/12/2026

VOR at start of day: 1
Went VOR: 1
Returned: 1
VOR at end of day: 1

RETURNED
- ZZ12 ABC (V1): Brakes: Worn
  Done: New pads
  Returned 11:00, off road 3 hours

WENT VOR
- ZZ12 ABC (V1): Brakes: Worn
  Off road from 08:00

STILL VOR
- ZZ12 ABC (V1): Brakes: Worn
  Awaiting parts, off road 1 day 13 hours

NOTE
Ramp 2 out of use`);
    expect(dayReportText(dayLog('2026-12-22', jobs, NOW), look, '')).toContain('Awaiting diagnosis');
    expect(dayReportText(dayLog('2026-12-28', jobs, NOW), look, '')).toContain('VOR now (12:00): 1');
  });
  it('writes CSVs Excel can open safely', () => {
    expect(toCsv([['a"b', 'c,d', '=1+1', 5]])).toBe('\uFEFF"a""b","c,d",\'=1+1,5\r\n');
    const days = [dayLog('2026-12-23', jobs, NOW)];
    expect(dayTotalsCsv(days, () => 'x').split('\r\n')[1]).toBe('23/12/2026,1,1,1,1,x');
    expect(dayDetailCsv(days, look).trim().split('\r\n')).toHaveLength(4);
    expect(historyCsv([jobs[1]!], look)).toContain('"Van, long",,Brakes,Brakes: Worn,23/12/2026 08:00,23/12/2026 11:00,3,New pads,,');
  });
});
