import { describe, expect, it } from 'vitest';
import { byUrgency, checkTimes, isOverdue, repeatOf, statusAt } from '../../src/domain/jobs';
import { cleanReg, findByReg, searchVehicles } from '../../src/domain/reg';
import { vorListText } from '../../src/domain/report';
import { fromInput } from '../../src/domain/time';
import type { Job, JobEvent, Vehicle } from '../../src/domain/types';

const t = (s: string) => fromInput(s)!;
const NOW = t('2026-12-28T12:00');
let n = 0;
export const job = (off: string, back: string | null, extra: Partial<Job> = {}): Job => ({
  id: `j${++n}`, vehicleId: 'v1', offAt: t(off), returnedAt: back ? t(back) : null, parts: [], mileage: null, location: '', priority: 'normal',
  faults: [{ id: `f${n}`, categoryId: 'brakes', categoryName: 'Brakes', detail: '', doneAt: null }],
  expectedBack: null, fixSummary: '', notRepeat: false, createdAt: 0, ...extra,
});
const van = (reg: string, extra: Partial<Vehicle> = {}): Vehicle => ({ id: reg, reg, altReg: '', chassisNo: '', fleetNo: '', makeModel: '', depot: '', notes: '', archivedAt: null, createdAt: 0, ...extra });

describe('dates', () => {
  it('rejects future, reversed and overlapping times', () => {
    expect(checkTimes(job('2026-12-28T12:01', null), [], NOW)).toMatch(/future/);
    expect(checkTimes(job('2026-12-27T10:00', '2026-12-27T09:00'), [], NOW)).toMatch(/before/);
    expect(checkTimes(job('2026-12-27T10:00', '2026-12-28T13:00'), [], NOW)).toMatch(/future/);
    const old = job('2026-12-10T10:00', '2026-12-12T10:00');
    expect(checkTimes(job('2026-12-11T10:00', null), [old], NOW)).toMatch(/overlaps/);
    expect(checkTimes(job('2026-12-09T10:00', null), [old], NOW)).toMatch(/overlaps/);
    expect(checkTimes(job('2026-12-12T10:00', null), [old], NOW)).toBeNull();
    expect(checkTimes(job('2026-12-11T10:00', null, { vehicleId: 'v2' }), [old], NOW)).toBeNull();
    expect(checkTimes(old, [old], NOW)).toBeNull();
  });
  it('is overdue only once the expected date has fully passed', () => {
    expect(isOverdue(job('2026-12-20T10:00', null, { expectedBack: '2026-12-28' }), NOW)).toBe(false);
    expect(isOverdue(job('2026-12-20T10:00', null, { expectedBack: '2026-12-27' }), NOW)).toBe(true);
  });
});

describe('repeats', () => {
  const old = job('2026-11-20T10:00', '2026-11-28T12:00');
  it('flags the same category within 30 days', () => {
    expect(repeatOf(job('2026-12-28T12:00', null), [old])).toBe(old);
    expect(repeatOf(job('2026-12-28T12:01', null), [old])).toBeNull();
  });
  it('ignores other categories, other vehicles and cleared flags', () => {
    const base = job('2026-12-10T10:00', null);
    expect(repeatOf({ ...base, faults: [{ ...base.faults[0]!, categoryId: 'tyres' }] }, [old])).toBeNull();
    expect(repeatOf({ ...base, vehicleId: 'v2' }, [old])).toBeNull();
    expect(repeatOf({ ...base, notRepeat: true }, [old])).toBeNull();
  });
});

describe('status and order', () => {
  it('works out the status on any date, including backdated entries', () => {
    const ev = (at: string, status: 'parts' | 'repair', loggedAt: number): JobEvent => ({ id: at, jobId: 'x', at: t(at), loggedAt, type: 'status', status, garage: '', sentOn: null });
    const events = [ev('2026-12-20T10:00', 'repair', 1), ev('2026-12-18T10:00', 'parts', 2)];
    expect(statusAt(events, t('2026-12-17T10:00'))).toBeNull();
    expect(statusAt(events, t('2026-12-19T10:00'))?.status).toBe('parts');
    expect(statusAt(events, NOW)?.status).toBe('repair');
  });
  it('sorts urgent first, then longest off road', () => {
    const a = job('2026-12-20T10:00', null), b = job('2026-12-01T10:00', null), c = job('2026-12-27T10:00', null, { priority: 'urgent' });
    expect([a, b, c].sort(byUrgency)).toEqual([c, b, a]);
  });
});

describe('registrations', () => {
  const fleet = [van('AB12 CDE'), van('XY21 ZDE'), van('CDE 123')];
  it('ignores case and spaces', () => {
    expect(cleanReg('  ab12  cde ')).toBe('AB12 CDE');
    expect(findByReg(fleet, 'ab12cde')?.reg).toBe('AB12 CDE');
  });
  it('puts reg endings first', () => {
    expect(searchVehicles(fleet, 'cde').map((v) => v.reg)).toEqual(['AB12 CDE', 'CDE 123']);
    expect(searchVehicles(fleet, 'zde').map((v) => v.reg)).toEqual(['XY21 ZDE']);
  });
});

it('writes a dated VOR list', () => {
  const j = job('2026-12-25T08:00', null, { location: 'Bay 2', priority: 'urgent', expectedBack: '2026-12-27' });
  expect(vorListText([j], { vehicle: () => van('AB12 CDE', { fleetNo: 'V1' }), events: () => [] }, NOW)).toBe(
    ['VOR list Mon 28/12/2026 12:00', 'Vehicles off road: 1', '', '1. AB12 CDE (V1) - URGENT', 'Brakes', 'Status: Awaiting diagnosis', 'Location: Bay 2',
      'Off road: 3 days 4 hours (since Fri 25/12/2026)', 'Expected back: Sun 27/12/2026 - OVERDUE'].join('\n'),
  );
});
