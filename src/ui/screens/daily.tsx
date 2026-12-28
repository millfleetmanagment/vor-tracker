import type { ComponentChildren } from 'preact';
import { useState } from 'preact/hooks';
import { saveDayNote } from '../../data/actions';
import { saveFile } from '../../data/files';
import { db, jobs, lookup, now, openJobs, toast } from '../../data/store';
import { addMonths, datesBetween, dayLog, monthGrid, type Day } from '../../domain/daily';
import { byUrgency, faultLabel, timeOff } from '../../domain/jobs';
import { dayDetailCsv, dayReportText, dayTotalsCsv, statusOn } from '../../domain/report';
import { addDays, dateOf, fmtDate, fmtDuration, isDate, timeOf } from '../../domain/time';
import type { Job } from '../../domain/types';
import { Area, copyText, DateField, Icon, Page, Plate, ReasonIcon, Tag, useDraft } from '../components';
import { back, go, parsePath, path } from '../router';

const LEFT = 'M15 5l-7 7 7 7';
const RIGHT = 'M9 5l7 7-7 7';

function Entry({ job, children, side }: { job: Job; children?: ComponentChildren; side: ComponentChildren }) {
  return (
    <button class="card entry" onClick={() => go(`/job/${job.id}`)}>
      <span class="job-top"><Plate reg={lookup.vehicle(job.vehicleId)?.reg ?? 'Unknown'} /><span class="off">{side}</span></span>
      <span class="reason"><ReasonIcon id={job.faults[0]?.categoryId} /><span class="grow">{job.faults.map((f) => <b key={f.id}>{faultLabel(f)}</b>)}</span></span>
      {children}
    </button>
  );
}

function Section({ title, tone, jobs: list, none, children }: { title: string; tone: string; jobs: Job[]; none: string; children: (j: Job) => ComponentChildren }) {
  return (
    <section class={`day-section ${tone}`}>
      <h2>{title} <span class="num">{list.length}</span></h2>
      {list.length ? <div class="list">{list.map(children)}</div> : <p class="muted">{none}</p>}
    </section>
  );
}

function DayNote({ date }: { date: string }) {
  const saved = db.value.dayNotes.get(date)?.text ?? '';
  const { value: f, update, clear } = useDraft(`day:${date}`, () => ({ text: saved }));
  return (
    <>
      <Area label="Note for this day" rows={2} value={f.text} onValue={(text) => update({ text })} />
      {f.text.trim() !== saved && <button class="btn" onClick={() => void saveDayNote(date, f.text).then((ok) => { if (ok) clear(); })}>Save day note</button>}
    </>
  );
}

export function DailyLog() {
  const today = dateOf(now.value);
  const asked = parsePath(path.value).query.get('d');
  const date = asked && isDate(asked) ? asked : today;
  const open = (d: string) => go(d === today ? '/daily' : `/daily?d=${d}`, true);
  const heading = date === today ? 'Today' : date === addDays(today, -1) ? 'Yesterday' : date === addDays(today, 1) ? 'Tomorrow' : null;
  return (
    <>
      <div class="day-nav">
        <button class="btn arrow" aria-label="Previous day" onClick={() => open(addDays(date, -1))}><Icon d={LEFT} /></button>
        <button class="day-title" aria-label={`${fmtDate(date)}. Open calendar`} onClick={() => go(`/calendar?m=${date.slice(0, 7)}`)}>
          {heading && <small>{heading}</small>}<h1>{fmtDate(date)}</h1><span class="link">Calendar</span>
        </button>
        <button class="btn arrow" aria-label="Next day" onClick={() => open(addDays(date, 1))}><Icon d={RIGHT} /></button>
      </div>
      {date > today ? <FutureDay date={date} today={() => open(today)} /> : <PastDay date={date} today={() => open(today)} />}
      <DayNote key={date} date={date} />
    </>
  );
}

const dueOn = (date: string) => openJobs.value.filter((j) => j.expectedBack === date).sort(byUrgency);

/** Nothing has happened yet, so this shows what's expected. The full log starts at midnight. */
function FutureDay({ date, today }: { date: string; today: () => void }) {
  const due = dueOn(date);
  return (
    <>
      <button class="btn" onClick={today}>Back to today</button>
      <Section title="Expected back" tone="late" jobs={due} none="Nothing has this as its expected back date.">
        {(j) => <Entry key={j.id} job={j} side={<><small>Off road</small>{fmtDuration(timeOff(j, now.value))}</>} />}
      </Section>
      <p class="muted">The log for this day starts by itself at midnight.</p>
    </>
  );
}

function PastDay({ date, today }: { date: string; today: () => void }) {
  const day = dayLog(date, jobs.value, now.value);
  return (
    <>
      <div class="sum">
        <div><b>{day.start}</b>Start of day</div>
        <div class="vor"><b>+{day.went.length}</b>Went VOR</div>
        <div class="ok"><b>−{day.returned.length}</b>Returned</div>
        <div class="total"><b>{day.still.length}</b>{day.isToday ? 'VOR now' : 'End of day'}</div>
      </div>
      <div class="pair">
        <button class="btn" onClick={() => void copyText(dayReportText(day, lookup, db.value.dayNotes.get(date)?.text ?? ''), 'Day report copied')}>Copy day report</button>
        {day.isToday ? <button class="btn" onClick={() => go('/export')}>Export dates</button> : <button class="btn" onClick={today}>Back to today</button>}
      </div>
      <Section title="Returned" tone="ok" jobs={day.returned} none="Nothing returned.">
        {(j) => (
          <Entry key={j.id} job={j} side={<><small>Returned</small>{timeOf(j.returnedAt!)}</>}>
            <span class="done">{j.fixSummary || 'Work done not recorded'}</span>
            <span class="muted">Off road for {fmtDuration(timeOff(j, now.value)).toLowerCase()}</span>
          </Entry>
        )}
      </Section>
      <Section title="Went VOR" tone="vor" jobs={day.went} none="Nothing went off road.">
        {(j) => (
          <Entry key={j.id} job={j} side={<><small>Off road</small>{timeOf(j.offAt)}</>}>
            {day.returned.includes(j) && <span class="tags"><Tag tone="ok">Back the same day</Tag></span>}
          </Entry>
        )}
      </Section>
      {!day.isToday && <button class="btn" onClick={() => go(`/log?d=${date}`)}>Add a VOR to this day</button>}
      <Section title={day.isToday ? 'Still VOR' : 'Still VOR at end of day'} tone="vor" jobs={day.still} none="Nothing off road.">
        {(j) => (
          <Entry key={j.id} job={j} side={<><small>Off road</small>{fmtDuration(day.asOf - j.offAt)}</>}>
            <span class="tags">{j.priority === 'urgent' && <Tag tone="urgent">Urgent</Tag>}<Tag tone="plain">{statusOn(lookup.events(j.id), day.asOf)}</Tag></span>
          </Entry>
        )}
      </Section>
    </>
  );
}

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

export function CalendarPage({ month: asked }: { month: string | null }) {
  const today = dateOf(now.value);
  const month = asked && /^\d{4}-(0[1-9]|1[0-2])$/.test(asked) ? asked : today.slice(0, 7);
  const show = (m: string) => go(`/calendar?m=${m}`, true);
  const days = monthGrid(month).map((d) => (d && d <= today ? dayLog(d, jobs.value, now.value) : d));
  const real = days.filter((d): d is Day => d !== null && typeof d === 'object');
  const total = (pick: (d: Day) => Job[]) => real.reduce((n, d) => n + pick(d).length, 0);
  return (
    <Page title="Calendar" fallback="/daily" action={<button class="btn primary" onClick={() => go('/daily', true)}>Go to today</button>}>
      <div class="day-nav">
        <button class="btn arrow" aria-label="Previous month" onClick={() => show(addMonths(month, -1))}><Icon d={LEFT} /></button>
        <h2 class="grow">{MONTHS[Number(month.slice(5)) - 1]} {month.slice(0, 4)}</h2>
        <button class="btn arrow" aria-label="Next month" onClick={() => show(addMonths(month, 1))}><Icon d={RIGHT} /></button>
      </div>
      <p class="key"><span><i class="vor">+2</i> went VOR</span><span><i class="ok">−1</i> returned</span><span><i class="due">1</i> due back</span></p>
      <div class="cal">
        {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((d) => <span class="cal-head" key={d}>{d}</span>)}
        {days.map((d, i) => {
          if (d === null) return <span key={i} />;
          const due = dueOn(typeof d === 'string' ? d : d.date).length;
          if (typeof d === 'string') {
            return (
              <button key={d} class="future" aria-label={`${fmtDate(d)}: ${due} due back`} onClick={() => go(`/daily?d=${d}`, true)}>
                <b>{Number(d.slice(8))}</b>{due > 0 && <i class="due">{due}</i>}
              </button>
            );
          }
          return (
            <button key={d.date} class={d.isToday ? 'today' : ''} aria-label={`${fmtDate(d.date)}: ${d.went.length} went VOR, ${d.returned.length} returned`} onClick={() => go(`/daily?d=${d.date}`, true)}>
              <b>{Number(d.date.slice(8))}</b>
              {d.went.length > 0 && <i class="vor">+{d.went.length}</i>}
              {d.returned.length > 0 && <i class="ok">−{d.returned.length}</i>}
              {d.isToday && due > 0 && <i class="due">{due}</i>}
            </button>
          );
        })}
      </div>
      <p class="muted">This month: {total((d) => d.went)} went VOR, {total((d) => d.returned)} returned.</p>
    </Page>
  );
}

export async function shareCsv(name: string, csv: string): Promise<void> {
  const result = await saveFile(new File([csv], name, { type: 'text/csv' }));
  if (result !== 'cancelled') toast.value = { text: result === 'saved' ? 'File ready' : 'Tap export again to save the file', key: Date.now() };
}

export function ExportPage() {
  const today = dateOf(now.value);
  const [from, setFrom] = useState(addDays(today, -6));
  const [to, setTo] = useState(today);
  const [error, setError] = useState<string | null>(null);
  const run = (kind: 'totals' | 'detail') => {
    if (!isDate(from) || !isDate(to)) return setError('Choose both dates.');
    if (from > to) return setError('The first date must be before the last.');
    if (to > today) return setError("The last date can't be in the future.");
    if (datesBetween(from, addDays(from, 366)).at(-1)! < to) return setError('Choose a year or less at a time.');
    setError(null);
    const days = datesBetween(from, to).map((d) => dayLog(d, jobs.value, Date.now()));
    const csv = kind === 'totals' ? dayTotalsCsv(days, (d) => db.value.dayNotes.get(d)?.text ?? '') : dayDetailCsv(days, lookup);
    void shareCsv(`vor-daily-${kind}-${from}-to-${to}.csv`, csv);
  };
  return (
    <Page title="Export daily log" fallback="/more" error={error}>
      <DateField label="From" value={from} onValue={setFrom} quick={[{ label: 'Last 7 days', date: addDays(today, -6) }, { label: 'Last 30 days', date: addDays(today, -29) }]} />
      <DateField label="To" value={to} onValue={setTo} quick={[{ label: 'Today', date: today }]} />
      <button class="btn primary" onClick={() => run('detail')}>Export every vehicle</button>
      <p class="muted">One row for each vehicle that returned, went VOR or was still VOR, each day.</p>
      <button class="btn" onClick={() => run('totals')}>Export daily totals</button>
      <p class="muted">One row per day with the four totals and your day note.</p>
      <button class="btn quiet" onClick={() => back('/more')}>Done</button>
    </Page>
  );
}
