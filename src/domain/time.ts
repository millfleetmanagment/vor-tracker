/** All calendar maths is done in Europe/London, whatever the phone's own time zone is. */
const HOUR = 3_600_000;
const parts = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/London', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});
const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

/** 'YYYY-MM-DDTHH:MM' in London: the format date-time inputs use. */
export function toInput(ts: number): string {
  const p: Record<string, string> = {};
  for (const x of parts.formatToParts(ts)) p[x.type] = x.value;
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
}

/**
 * London wall-clock time to a timestamp, or null if it isn't a real date.
 * When clocks go back, the repeated hour means the first one. When they go
 * forward, the skipped hour lands on the hour after.
 */
export function fromInput(s: string): number | null {
  const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(s);
  if (!m) return null;
  const utc = Date.UTC(+m[1]!, +m[2]! - 1, +m[3]!, +m[4]!, +m[5]!);
  if (Number.isNaN(utc) || new Date(utc).toISOString().slice(0, 16) !== s.slice(0, 16)) return null;
  for (const ts of [utc - HOUR, utc]) if (toInput(ts) === s.slice(0, 16)) return ts;
  return utc;
}

export const dateOf = (ts: number): string => toInput(ts).slice(0, 10);
export const timeOf = (ts: number): string => toInput(ts).slice(11);
/** Midnight at the start of a date. */
export const dayStart = (date: string): number => fromInput(`${date}T00:00`)!;
export function addDays(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}
export const isDate = (s: unknown): s is string =>
  typeof s === 'string' && /^\d{4}-\d\d-\d\d$/.test(s) && fromInput(`${s}T12:00`) !== null;

/** Mon 28/12/2026 */
export function fmtDate(date: string): string {
  const [y, m, d] = date.split('-');
  return `${DAYS[new Date(`${date}T12:00:00Z`).getUTCDay()]} ${d}/${m}/${y}`;
}
/** Mon 28/12/2026 14:05 */
export const fmtDateTime = (ts: number): string => `${fmtDate(dateOf(ts))} ${timeOf(ts)}`;

const plural = (n: number, unit: string) => `${n} ${unit}${n === 1 ? '' : 's'}`;
/** Under 24 hours as hours, otherwise days and hours. */
export function fmtDuration(ms: number): string {
  const hours = Math.floor(ms / HOUR);
  if (hours < 1) return 'Under 1 hour';
  if (hours < 24) return plural(hours, 'hour');
  const rest = hours % 24;
  return plural(Math.floor(hours / 24), 'day') + (rest ? ` ${plural(rest, 'hour')}` : '');
}
/** The current minute, so "now" matches what the time picker shows. */
export const thisMinute = (): number => Math.floor(Date.now() / 60_000) * 60_000;
