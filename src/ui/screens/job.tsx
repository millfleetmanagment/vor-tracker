import { useState } from 'preact/hooks';
import {
  addNote, currentStatus, deleteEvent, deleteJob, editJob, editNote, markFixed, removeFault, reopenJob, saveFault,
  setNotRepeat, setStatus, tickFaults, uid,
} from '../../data/actions';
import { categories, db, eventsFor, jobs, now } from '../../data/store';
import { checkTimes, faultLabel, isOverdue, mainReason, quickDates, repeatOf, timeOff } from '../../domain/jobs';
import { outstanding, readyToFit } from '../../domain/parts';
import { dateOf, fmtDate, fmtDateTime, fmtDuration, fromInput, thisMinute, toInput } from '../../domain/time';
import { STATUS_LABEL, STATUSES, type Job, type JobEvent, type Priority, type Status } from '../../domain/types';
import { Area, Choice, confirmFirst, DateField, DateTime, Page, Plates, ReasonIcon, statusText, Tag, Text, useDraft } from '../components';
import { back, go } from '../router';
import { Missing } from './fleet';
import { JobParts, PartsWarning } from './parts';
import { Photos } from './photos';
import { locations, parseMileage } from './log';

const regOf = (job: Job) => db.value.vehicles.get(job.vehicleId)?.reg ?? 'Unknown';

function describe(e: JobEvent): { title: string; text?: string } {
  switch (e.type) {
    case 'status':
      return {
        title: STATUS_LABEL[e.status],
        text: e.status === 'external' ? [e.garage, e.sentOn && `sent ${fmtDate(e.sentOn)}`].filter(Boolean).join(', ') : undefined,
      };
    case 'note': return { title: 'Note', text: e.text };
    case 'reopened': return { title: 'Reopened', text: `Had been marked fixed at ${fmtDateTime(e.returnedAt)}${e.fixSummary ? `: ${e.fixSummary}` : ''}` };
    case 'log': return { title: e.text };
  }
}

function Timeline({ job }: { job: Job }) {
  const rows: { at: number; title: string; text?: string; id?: string; tone?: string }[] = [
    { at: job.offAt, title: 'Went off road', text: 'Awaiting diagnosis', tone: 'vor' },
    ...eventsFor(job.id).map((e) => ({ at: e.at, ...describe(e), id: e.type === 'note' || e.type === 'status' ? e.id : undefined })),
  ];
  if (job.returnedAt !== null) rows.push({ at: job.returnedAt, title: 'Back on road', text: job.fixSummary, tone: 'ok' });
  rows.sort((a, b) => b.at - a.at);
  return (
    <ol class="timeline">
      {rows.map((r, i) => (
        <li key={r.id ?? i} class={r.tone}>
          <time>{fmtDateTime(r.at)}</time>
          <b class="pre">{r.title}</b>
          {r.text && <p class="pre">{r.text}</p>}
          {r.id && <button class="btn small quiet" aria-label={`Edit ${r.title}`} onClick={() => go(`/job/${job.id}/event/${r.id}`)}>Edit</button>}
        </li>
      ))}
    </ol>
  );
}

export function JobPage({ id, already }: { id: string; already: boolean }) {
  const job = db.value.jobs.get(id);
  const note = useDraft(`note:${id}`, () => ({ text: '' }));
  const [error, setError] = useState<string | null>(null);
  if (!job) return <Missing what="VOR" />;
  const open = job.returnedAt === null;
  const repeat = repeatOf(job, jobs.value);
  const late = isOverdue(job, now.value);
  const reopen = () => {
    const problem = checkTimes({ ...job, returnedAt: null }, jobs.value, Date.now());
    if (problem) setError(`Can't reopen. ${problem}`);
    else void reopenJob(job);
  };
  return (
    <Page error={error}
      title={<><button class="plate-link" onClick={() => go(`/vehicle/${job.vehicleId}`)}><Plates vehicle={db.value.vehicles.get(job.vehicleId)} big /></button> {open ? <Tag tone="vor">VOR</Tag> : <Tag tone="ok">Fixed</Tag>}</>}
      action={open
        ? <button class="btn go" onClick={() => go(`/job/${id}/fix`)}>Mark fixed</button>
        : <button class="btn" onClick={reopen}>Reopen job</button>}>
      {already && open && (
        <div class="notice strong col">
          <span><b>{regOf(job)} is already VOR.</b> This is its open job.</span>
          <button class="btn" onClick={() => go(`/job/${id}/fault`)}>Add a fault to it</button>
          <button class="btn quiet" onClick={() => go(`/log?v=${job.vehicleId}&past=1`)}>Log an earlier, finished VOR</button>
        </div>
      )}
      <p class="headline"><small>{open ? 'Off road for' : 'Was off road for'}</small>{fmtDuration(timeOff(job, now.value))}</p>
      <div class="tags">
        {job.priority === 'urgent' && <Tag tone="urgent">Urgent</Tag>}
        {late && <Tag tone="late">Overdue: {fmtDate(job.expectedBack!)}</Tag>}
        {readyToFit(job) && <Tag tone="ready">Ready to fit</Tag>}
        {repeat && <Tag tone="late">Repeat fault</Tag>}
      </div>
      {repeat && (
        <div class="notice col">
          <span>{mainReason(repeat)} fault was fixed on {fmtDateTime(repeat.returnedAt!)}, within 30 days of this one.</span>
          <div class="pair">
            <button class="btn small" onClick={() => go(`/job/${repeat.id}`)}>See that job</button>
            <button class="btn small" onClick={() => void setNotRepeat(job, true)}>Not a repeat</button>
          </div>
        </div>
      )}

      {open && (
        <button class="card row" onClick={() => go(`/job/${id}/status`)}>
          <span class="grow"><small class="muted">Status</small><b>{statusText(job)}</b></span><span class="link">Change</span>
        </button>
      )}

      <h2>Faults</h2>
      <div class="list">
        {job.faults.map((f) => (
          <div class={`card fault${f.doneAt ? ' done' : ''}`} key={f.id}>
            <label class="tick">
              <input type="checkbox" checked={Boolean(f.doneAt)} onChange={() => void tickFaults(job, [f.id], !f.doneAt)} />
              <ReasonIcon id={f.categoryId} />
              <span><b>{f.categoryName}</b>{f.detail && <span class="pre">{f.detail}</span>}<small class="muted">{f.doneAt ? `Fixed ${fmtDateTime(f.doneAt)}` : 'Not fixed yet'}</small></span>
            </label>
            <button class="btn small quiet" aria-label={`Edit ${f.categoryName}`} onClick={() => go(`/job/${id}/fault/${f.id}`)}>Edit</button>
          </div>
        ))}
      </div>
      {open && <button class="btn" onClick={() => go(`/job/${id}/fault`)}>Add a fault</button>}

      <JobParts job={job} />

      <h2>Photos</h2>
      <Photos jobId={id} />

      <div class="section-head"><h2>Details</h2><button class="btn small" onClick={() => go(`/job/${id}/edit`)}>Edit</button></div>
      <dl class="facts">
        <div><dt>Off road from</dt><dd>{fmtDateTime(job.offAt)}</dd></div>
        {!open && <div><dt>Returned</dt><dd>{fmtDateTime(job.returnedAt!)}</dd></div>}
        {!open && <div><dt>What was done</dt><dd class="pre">{job.fixSummary || 'Not recorded'}</dd></div>}
        {open && <div><dt>Parked</dt><dd>{job.location || 'Not set'}</dd></div>}
        {open && <div><dt>Expected back</dt><dd>{job.expectedBack ? fmtDate(job.expectedBack) : 'Not set'}</dd></div>}
        <div><dt>Mileage</dt><dd>{job.mileage === null ? 'Not set' : job.mileage.toLocaleString('en-GB')}</dd></div>
      </dl>

      <h2>Notes and timeline</h2>
      <Area label="Add a note" rows={2} value={note.value.text} onValue={(text) => note.update({ text })} />
      <button class="btn" disabled={!note.value.text.trim()} onClick={() => {
        void addNote(id, note.value.text).then((ok) => { if (ok) { note.update({ text: '' }); note.clear(); } });
      }}>Save note</button>
      <Timeline job={job} />
      <button class="btn danger-text" onClick={() => confirmFirst('Delete this VOR?', `This removes the whole record for ${regOf(job)}, including its notes, parts, photos and timeline. If it was only closed or dated wrongly, edit it instead.`, 'Delete VOR', () => {
        void deleteJob(job).then((ok) => { if (ok) back('/'); });
      })}>Delete this VOR</button>
    </Page>
  );
}

export function FixPage({ id }: { id: string }) {
  const job = db.value.jobs.get(id);
  const { value: f, update, clear, banner } = useDraft(`fix:${id}`, () => ({ fix: job?.fixSummary ?? '', returned: toInput(thisMinute()) }));
  const [error, setError] = useState<string | null>(null);
  if (!job) return <Missing what="VOR" />;
  if (job.returnedAt !== null) return <Page title={`${regOf(job)} is already back on road`}><button class="btn" onClick={() => go(`/job/${id}`, true)}>Open the job</button></Page>;
  const left = job.faults.filter((x) => !x.doneAt);
  const ts = fromInput(f.returned);
  const save = async () => {
    if (ts === null) return setError('Enter when it was returned.');
    const problem = checkTimes({ ...job, returnedAt: ts }, jobs.value, Date.now());
    if (problem) return setError(problem);
    if (!(await markFixed(job, f.fix, ts))) return;
    clear();
    back(`/job/${id}`);
  };
  return (
    <Page title={`Mark ${regOf(job)} fixed`} error={error} fallback={`/job/${id}`}
      action={<button class="btn go" onClick={() => void save()}>{left.length || outstanding(job).length ? 'Return anyway' : 'Back on road'}</button>}>
      {banner}
      {left.length > 0 && (
        <div class="notice late col">
          <span><b>{left.length === 1 ? '1 fault is' : `${left.length} faults are`} not ticked off:</b></span>
          <ul>{left.map((x) => <li key={x.id}>{faultLabel(x)}</li>)}</ul>
          <button class="btn" onClick={() => void tickFaults(job, left.map((x) => x.id), true)}>{left.length === 1 ? 'Tick it off' : 'Tick all off'}</button>
        </div>
      )}
      <PartsWarning job={job} />
      <Area label="What did you do?" value={f.fix} onValue={(fix) => update({ fix })} placeholder="e.g. Replaced front pads and discs" />
      <DateTime label="Returned" value={f.returned} onValue={(returned) => { setError(null); update({ returned }); }} />
      {ts !== null && ts >= job.offAt && <p class="headline"><small>Total time off road</small>{fmtDuration(ts - job.offAt)}</p>}
    </Page>
  );
}

export function JobEdit({ id }: { id: string }) {
  const job = db.value.jobs.get(id);
  const { value: f, update, clear, banner } = useDraft(`edit:${id}`, () => ({
    off: job ? toInput(job.offAt) : '', returned: job?.returnedAt ? toInput(job.returnedAt) : '', fix: job?.fixSummary ?? '',
    mileage: String(job?.mileage ?? ''), location: job?.location ?? '', priority: (job?.priority ?? 'normal') as Priority, expected: job?.expectedBack ?? '',
  }));
  const [error, setError] = useState<string | null>(null);
  if (!job) return <Missing what="VOR" />;
  const closed = job.returnedAt !== null;
  const set = (p: Partial<typeof f>) => { setError(null); update(p); };
  // Keep the exact original moment if untouched: the repeated hour in October looks identical in the picker.
  const read = (s: string, old: number | null) => (old !== null && s === toInput(old) ? old : fromInput(s));
  const save = async () => {
    const offAt = read(f.off, job.offAt);
    const returnedAt = closed ? read(f.returned, job.returnedAt) : null;
    if (offAt === null || (closed && returnedAt === null)) return setError('Enter a full date and time.');
    const mileage = parseMileage(f.mileage);
    if (mileage === 'bad') return setError('Mileage must be a whole number.');
    const next: Job = { ...job, offAt, returnedAt, mileage, location: f.location.trim(), priority: f.priority, expectedBack: f.expected || null, fixSummary: closed ? f.fix.trim() : job.fixSummary };
    const problem = checkTimes(next, jobs.value, Date.now());
    if (problem) return setError(problem);
    if (!(await editJob(job, next))) return;
    clear();
    back(`/job/${id}`);
  };
  return (
    <Page title={`Edit ${regOf(job)} VOR`} error={error} fallback={`/job/${id}`} action={<button class="btn primary" onClick={() => void save()}>Save</button>}>
      {banner}
      <DateTime label="Off road from" value={f.off} onValue={(off) => set({ off })} />
      {closed && <DateTime label="Returned" value={f.returned} onValue={(returned) => set({ returned })} />}
      {closed && <Area label="What did you do?" value={f.fix} onValue={(fix) => set({ fix })} />}
      <Text label="Mileage" inputMode="numeric" value={f.mileage} onValue={(mileage) => set({ mileage })} />
      <Text label="Where it's parked" value={f.location} onValue={(location) => set({ location })} suggestions={locations()} />
      <Choice label="Priority" value={f.priority} onValue={(priority) => set({ priority })} options={[{ value: 'normal', label: 'Normal' }, { value: 'urgent', label: 'Urgent' }]} />
      <DateField label="Expected back" value={f.expected} onValue={(expected) => set({ expected })} quick={closed ? undefined : quickDates(now.value)} />
    </Page>
  );
}

export function FaultPage({ id, faultId }: { id: string; faultId?: string }) {
  const job = db.value.jobs.get(id);
  const old = job?.faults.find((x) => x.id === faultId);
  const { value: f, update, clear, banner } = useDraft(`fault:${id}:${faultId ?? 'new'}`, () => ({ categoryId: old?.categoryId ?? '', detail: old?.detail ?? '', main: false }));
  const [error, setError] = useState<string | null>(null);
  if (!job || (faultId && !old)) return <Missing what="fault" />;
  const shown = categories.value.filter((c) => !c.hidden || c.id === old?.categoryId);
  const options = shown.map((c) => ({ value: c.id, label: c.id === old?.categoryId ? old.categoryName : c.name, icon: <ReasonIcon id={c.id} /> }));
  if (old && !options.some((o) => o.value === old.categoryId)) options.unshift({ value: old.categoryId, label: old.categoryName, icon: <ReasonIcon id={old.categoryId} /> });
  const save = async () => {
    const option = options.find((o) => o.value === f.categoryId);
    if (!option) return setError('Choose a reason.');
    const fault = { id: old?.id ?? uid(), categoryId: option.value, categoryName: option.label, detail: f.detail.trim(), doneAt: old?.doneAt ?? null };
    if (!(await saveFault(job, fault, f.main))) return;
    clear();
    back(`/job/${id}`);
  };
  const isMain = old && job.faults[0]?.id === old.id;
  return (
    <Page title={old ? 'Edit fault' : `Add a fault to ${regOf(job)}`} error={error} fallback={`/job/${id}`} action={<button class="btn primary" onClick={() => void save()}>Save fault</button>}>
      {banner}
      <Choice grid label="Reason" value={f.categoryId} onValue={(categoryId) => { setError(null); update({ categoryId }); }} options={options} />
      <Area label="Fault details" value={f.detail} onValue={(detail) => update({ detail })} />
      {isMain ? <p class="muted">This is the main reason for the VOR.</p> : (
        <label class="tick card"><input type="checkbox" checked={f.main} onChange={(e) => update({ main: e.currentTarget.checked })} /><span><b>Make this the main reason</b></span></label>
      )}
      {old && job.faults.length > 1 && (
        <button class="btn danger-text" onClick={() => confirmFirst('Delete this fault?', faultLabel(old), 'Delete fault', () => {
          void removeFault(job, old).then((ok) => { if (ok) { clear(); back(`/job/${id}`); } });
        })}>Delete fault</button>
      )}
    </Page>
  );
}

const garages = () => [...new Set([...db.value.events.values()].flatMap((e) => (e.type === 'status' && e.garage ? [e.garage] : [])))];

function StatusForm({ job, eventId }: { job: Job; eventId?: string }) {
  const found = eventId ? db.value.events.get(eventId) : undefined;
  const old = found?.type === 'status' ? found : undefined;
  const { value: f, update, clear, banner } = useDraft(`status:${job.id}:${eventId ?? 'new'}`, () => {
    const current = old ?? currentStatus(job);
    const at = old ? toInput(old.at) : toInput(thisMinute());
    return { status: (current?.status ?? 'diagnosis') as Status, garage: current?.garage ?? '', sent: current?.sentOn ?? at.slice(0, 10), at };
  });
  const [error, setError] = useState<string | null>(null);
  const set = (p: Partial<typeof f>) => { setError(null); update(p); };
  const save = async () => {
    const at = old && f.at === toInput(old.at) ? old.at : fromInput(f.at);
    if (at === null) return setError('Enter when the status changed.');
    if (at < job.offAt) return setError(`That's before it went off road (${fmtDateTime(job.offAt)}).`);
    if (at > (job.returnedAt ?? Date.now())) return setError(job.returnedAt ? "That's after it was returned." : "The time can't be in the future.");
    const external = f.status === 'external';
    if (external && !f.garage.trim()) return setError('Enter the garage name.');
    if (external && f.sent > dateOf(Date.now())) return setError("The date sent can't be in the future.");
    if (!(await setStatus(job, { status: f.status, garage: external ? f.garage.trim() : '', sentOn: external ? f.sent || dateOf(at) : null, at }, old?.id))) return;
    clear();
    back(`/job/${job.id}`);
  };
  return (
    <Page title={`${regOf(job)} status`} error={error} fallback={`/job/${job.id}`} action={<button class="btn primary" onClick={() => void save()}>Save status</button>}>
      {banner}
      <Choice grid label="Status" value={f.status} onValue={(status) => set({ status })} options={STATUSES.map((s) => ({ value: s, label: STATUS_LABEL[s] }))} />
      {f.status === 'external' && (
        <>
          <Text label="Garage name" value={f.garage} onValue={(garage) => set({ garage })} suggestions={garages()} />
          <DateField label="Date sent" value={f.sent} onValue={(sent) => set({ sent })} />
        </>
      )}
      <DateTime label="Changed at" value={f.at} onValue={(at) => set({ at })} />
      {old && <DeleteEntry event={old} jobId={job.id} />}
    </Page>
  );
}
export function StatusPage({ id }: { id: string }) {
  const job = db.value.jobs.get(id);
  return job ? <StatusForm job={job} /> : <Missing what="VOR" />;
}

const DeleteEntry = ({ event, jobId }: { event: JobEvent; jobId: string }) => (
  <button class="btn danger-text" onClick={() => confirmFirst('Delete this entry?', 'It will be removed from the timeline.', 'Delete entry', () => {
    void deleteEvent(event).then((ok) => { if (ok) back(`/job/${jobId}`); });
  })}>Delete this entry</button>
);

export function EventPage({ id, eventId }: { id: string; eventId: string }) {
  const job = db.value.jobs.get(id);
  const e = db.value.events.get(eventId);
  if (!job || !e || (e.type !== 'note' && e.type !== 'status')) return <Missing what="entry" />;
  return e.type === 'status' ? <StatusForm job={job} eventId={eventId} /> : <NoteForm event={e} />;
}
function NoteForm({ event }: { event: Extract<JobEvent, { type: 'note' }> }) {
  const { value: f, update, clear, banner } = useDraft(`note-edit:${event.id}`, () => ({ text: event.text, at: toInput(event.at) }));
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const at = f.at === toInput(event.at) ? event.at : fromInput(f.at);
    if (!f.text.trim()) return setError('The note is empty. Delete it instead if you no longer need it.');
    if (at === null || at > Date.now()) return setError("Enter a time that isn't in the future.");
    if (!(await editNote(event, f.text, at))) return;
    clear();
    back(`/job/${event.jobId}`);
  };
  return (
    <Page title="Edit note" error={error} fallback={`/job/${event.jobId}`} action={<button class="btn primary" onClick={() => void save()}>Save note</button>}>
      {banner}
      <Area label="Note" value={f.text} onValue={(text) => update({ text })} rows={5} />
      <DateTime label="Time" value={f.at} onValue={(at) => update({ at })} />
      <DeleteEntry event={event} jobId={event.jobId} />
    </Page>
  );
}
