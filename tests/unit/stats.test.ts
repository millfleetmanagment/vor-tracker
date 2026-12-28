import { expect, it } from 'vitest';
import { byMonth, stats } from '../../src/domain/stats';
import { fromInput } from '../../src/domain/time';
import type { Job } from '../../src/domain/types';

const t = (s: string) => fromInput(s)!;
const NOW = t('2026-12-28T12:00');
let n = 0;
const job = (vehicleId: string, reason: string, off: string, back: string | null) => ({
  id: `j${++n}`, vehicleId, offAt: t(off), returnedAt: back ? t(back) : null, notRepeat: false,
  faults: [{ id: 'f', categoryId: reason, categoryName: reason, detail: '', doneAt: null }],
}) as unknown as Job;
const H = 3_600_000;
const jobs = [
  job('a', 'Brakes', '2026-12-01T10:00', '2026-12-01T20:00'),
  job('a', 'Brakes', '2026-12-20T10:00', '2026-12-21T06:00'),
  job('b', 'Tyres', '2026-12-28T06:00', null),
  job('b', 'Engine', '2026-07-01T00:30', '2026-07-02T00:30'),
];

it('counts a period, averaging only returned jobs', () => {
  const s = stats(jobs, '2026-12-01', NOW);
  expect(s).toMatchObject({ total: 3, open: 1, repeats: 1, averageMs: 15 * H, totalMs: 36 * H });
  expect(s.reasons.map((r) => [r.reason, r.count, r.averageMs])).toEqual([['Brakes', 2, 15 * H], ['Tyres', 1, null]]);
  expect(s.vehicles).toEqual([{ vehicleId: 'a', count: 2, totalMs: 30 * H }, { vehicleId: 'b', count: 1, totalMs: 6 * H }]);
  expect(stats(jobs, null, NOW).total).toBe(4);
  expect(stats([], null, NOW)).toMatchObject({ total: 0, averageMs: null });
});
it('still spots a repeat when the first job was before the period', () => {
  expect(stats(jobs, '2026-12-15', NOW).repeats).toBe(1);
});
it('groups by London month, with empty months shown', () => {
  expect(byMonth(jobs, 6, NOW).map((m) => m.count)).toEqual([1, 0, 0, 0, 0, 3]);
});
