import { describe, expect, it } from 'vitest';
import { addDays, dateOf, dayStart, fmtDate, fmtDateTime, fmtDuration, fromInput, isDate, toInput } from '../../src/domain/time';

const H = 3_600_000;
describe('Europe/London time', () => {
  it('formats UK dates with the right weekday', () => {
    expect(fmtDate('2026-12-28')).toBe('Mon 28/12/2026');
    expect(fmtDateTime(Date.UTC(2026, 6, 1, 13, 5))).toBe('Wed 01/07/2026 14:05');
  });
  it('round-trips winter and summer times', () => {
    for (const s of ['2026-01-15T09:30', '2026-07-15T00:00', '2026-12-31T23:59']) expect(toInput(fromInput(s)!)).toBe(s);
    expect(fromInput('2026-07-15T12:00')).toBe(Date.UTC(2026, 6, 15, 11));
  });
  it('handles clock changes: 23 and 25 hour days', () => {
    expect(dayStart('2026-03-30') - dayStart('2026-03-29')).toBe(23 * H);
    expect(dayStart('2026-10-26') - dayStart('2026-10-25')).toBe(25 * H);
    expect(fromInput('2026-10-25T01:30')).toBe(Date.UTC(2026, 9, 25, 0, 30));
    expect(toInput(fromInput('2026-03-29T01:30')!)).toBe('2026-03-29T02:30');
  });
  it('puts late summer evenings on the right London day', () => {
    expect(dateOf(Date.UTC(2026, 6, 1, 23, 30))).toBe('2026-07-02');
  });
  it('rejects dates that do not exist', () => {
    expect(fromInput('2026-02-30T10:00')).toBeNull();
    expect(fromInput('')).toBeNull();
    expect(isDate('2026-13-01')).toBe(false);
    expect(isDate('2026-02-28')).toBe(true);
  });
  it('steps across months and years', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });
  it('shows hours under a day, then days and hours', () => {
    expect(fmtDuration(20 * 60_000)).toBe('Under 1 hour');
    expect(fmtDuration(H)).toBe('1 hour');
    expect(fmtDuration(23.9 * H)).toBe('23 hours');
    expect(fmtDuration(24 * H)).toBe('1 day');
    expect(fmtDuration(76 * H)).toBe('3 days 4 hours');
  });
});
