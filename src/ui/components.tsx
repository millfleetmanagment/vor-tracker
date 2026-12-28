import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { signal } from '@preact/signals';
import { drafts } from '../data/drafts';
import { eventsFor, now, openJobByVehicle, toast } from '../data/store';
import { isOverdue, mainReason, statusAt, timeOff } from '../domain/jobs';
import { fmtDate, fmtDateTime, fmtDuration, fromInput, thisMinute, toInput } from '../domain/time';
import { STATUS_LABEL, type Job, type Vehicle } from '../domain/types';
import { back, go } from './router';

export const Plate = ({ reg, big }: { reg: string; big?: boolean }) => <span class={`plate${big ? ' big' : ''}`}>{reg}</span>;

export type Tone = 'vor' | 'late' | 'ok' | 'plain' | 'urgent';
export const Tag = ({ tone, children }: { tone: Tone; children: ComponentChildren }) => <span class={`tag ${tone}`}>{children}</span>;

export function VehicleTag({ vehicle }: { vehicle: Vehicle }) {
  if (vehicle.archivedAt) return <Tag tone="plain">Archived</Tag>;
  return openJobByVehicle.value.has(vehicle.id) ? <Tag tone="vor">VOR</Tag> : <Tag tone="ok">On road</Tag>;
}

export function statusText(job: Job): string {
  const s = statusAt(eventsFor(job.id), job.returnedAt ?? now.value);
  return STATUS_LABEL[s?.status ?? 'diagnosis'] + (s?.status === 'external' && s.garage ? `: ${s.garage}` : '');
}

export function JobCard({ job, vehicle }: { job: Job; vehicle: Vehicle | undefined }) {
  const late = isOverdue(job, now.value);
  const others = job.faults.length - 1;
  return (
    <button class={`card job${late ? ' late' : ''}`} onClick={() => go(`/job/${job.id}`)}>
      <span class="job-top">
        <Plate reg={vehicle?.reg ?? 'Unknown'} />
        <span class="off"><small>Off road</small>{fmtDuration(timeOff(job, now.value))}</span>
      </span>
      <span class="job-reason">
        {mainReason(job)}{others > 0 && <span class="muted"> + {others} more</span>}
      </span>
      {job.faults[0]?.detail && <span class="job-detail">{job.faults[0].detail}</span>}
      <span class="tags">
        {job.priority === 'urgent' && <Tag tone="urgent">Urgent</Tag>}
        <Tag tone="plain">{statusText(job)}</Tag>
        {late && <Tag tone="late">Overdue: {fmtDate(job.expectedBack!)}</Tag>}
      </span>
      {(job.location || (job.expectedBack && !late)) && (
        <span class="job-foot">
          {job.location && <span>{job.location}</span>}
          {job.expectedBack && !late && <span>Expected back {fmtDate(job.expectedBack)}</span>}
        </span>
      )}
    </button>
  );
}

export const VehicleRow = ({ vehicle, onPick }: { vehicle: Vehicle; onPick: () => void }) => (
  <button class="card row" onClick={onPick}>
    <span class="grow">
      <Plate reg={vehicle.reg} />
      <span class="muted">{[vehicle.fleetNo, vehicle.makeModel, vehicle.depot].filter(Boolean).join(', ') || 'No details yet'}</span>
    </span>
    <VehicleTag vehicle={vehicle} />
  </button>
);

export const Empty = ({ title, children }: { title: string; children?: ComponentChildren }) => (
  <div class="empty"><h2>{title}</h2>{children}</div>
);

/** A page opened from a main screen. Back and the main action sit at the bottom, in thumb reach. */
export function Page({ title, children, action, fallback, error }: {
  title: ComponentChildren; children: ComponentChildren; action?: ComponentChildren; fallback?: string; error?: string | null;
}) {
  return (
    <>
      <main class="page sub"><h1>{title}</h1>{children}</main>
      <div class="bar">
        {error && <p class="error" role="alert">{error}</p>}
        <div class="bar-row">
          <button class="btn" onClick={() => back(fallback)}>Back</button>
          {action}
        </div>
      </div>
    </>
  );
}

/** Form state that survives the phone locking or the app being closed. */
export function useDraft<T extends object>(key: string, initial: () => T) {
  const [saved] = useState(() => drafts.get<T>(key));
  const [value, setValue] = useState<T>(() => ({ ...initial(), ...saved }));
  const [restored, setRestored] = useState(saved !== null);
  const latest = useRef(value);
  const update = (patch: Partial<T>) => {
    latest.current = { ...latest.current, ...patch };
    drafts.set(key, latest.current);
    setValue(latest.current);
  };
  const clear = () => drafts.clear(key);
  const reset = () => {
    clear();
    latest.current = initial();
    setValue(latest.current);
    setRestored(false);
  };
  const banner = restored ? (
    <div class="notice"><span>Your unsaved typing is back.</span><button class="btn small" onClick={reset}>Start again</button></div>
  ) : null;
  return { value, update, clear, banner };
}

export function Field({ label, hint, children }: { label: string; hint?: ComponentChildren; children: ComponentChildren }) {
  return <label class="field"><span class="label">{label}</span>{children}{hint && <span class="hint">{hint}</span>}</label>;
}

interface InputProps {
  placeholder?: string;
  inputMode?: 'numeric';
  autocapitalize?: 'characters';
  autocorrect?: 'off';
  spellcheck?: boolean;
  enterkeyhint?: 'search';
  class?: string;
}
type TextProps = InputProps & {
  label: string; value: string; onValue: (v: string) => void; suggestions?: string[]; hint?: string;
};
export function Text({ label, value, onValue, suggestions, hint, ...rest }: TextProps) {
  const typed = value.trim().toLowerCase();
  const chips = (suggestions ?? []).filter((s) => s.toLowerCase() !== typed && s.toLowerCase().includes(typed)).slice(0, 6);
  return (
    <div>
      <Field label={label} hint={hint}>
        <input type="text" autocomplete="off" value={value} onInput={(e) => onValue(e.currentTarget.value)} {...rest} />
      </Field>
      {chips.length > 0 && <div class="chips">{chips.map((s) => <button type="button" class="chip" key={s} onClick={() => onValue(s)}>{s}</button>)}</div>}
    </div>
  );
}
export const RegInput = (p: TextProps) => (
  <Text autocapitalize="characters" autocorrect="off" spellcheck={false} class="reg-input" {...p} />
);

export function Area({ label, value, onValue, placeholder, rows = 3 }: {
  label: string; value: string; onValue: (v: string) => void; placeholder?: string; rows?: number;
}) {
  return <Field label={label}><textarea rows={rows} value={value} placeholder={placeholder} onInput={(e) => onValue(e.currentTarget.value)} /></Field>;
}

/** Always London time. The line underneath confirms it in UK format, whatever style the phone's picker uses. */
export function DateTime({ label, value, onValue }: { label: string; value: string; onValue: (v: string) => void }) {
  const ts = fromInput(value);
  return (
    <div class="dt">
      <Field label={label}>
        <input type="datetime-local" value={value} onInput={(e) => onValue(e.currentTarget.value)} />
      </Field>
      <div class="dt-row">
        <span class="hint">{ts === null ? 'Pick a date and time' : fmtDateTime(ts)}</span>
        <button type="button" class="btn small" onClick={() => onValue(toInput(thisMinute()))}>Now</button>
      </div>
    </div>
  );
}
export function DateField({ label, value, onValue, quick }: {
  label: string; value: string; onValue: (v: string) => void; quick?: { label: string; date: string }[];
}) {
  return (
    <div class="dt">
      <Field label={label} hint={value ? fmtDate(value) : 'Not set'}>
        <input type="date" value={value} onInput={(e) => onValue(e.currentTarget.value)} />
      </Field>
      <div class="chips">
        {quick?.map((q) => <button type="button" class={`chip${q.date === value ? ' on' : ''}`} key={q.label} onClick={() => onValue(q.date)}>{q.label}</button>)}
        {value && <button type="button" class="chip" onClick={() => onValue('')}>Clear</button>}
      </div>
    </div>
  );
}

export function Choice<T extends string>({ label, options, value, onValue, grid }: {
  label: string; options: { value: T; label: string }[]; value: T | null; onValue: (v: T) => void; grid?: boolean;
}) {
  return (
    <div class="field" role="group" aria-label={label}>
      <span class="label">{label}</span>
      <div class={grid ? 'grid' : 'seg'}>
        {options.map((o) => (
          <button type="button" key={o.value} class={`pick${o.value === value ? ' on' : ''}`} aria-pressed={o.value === value} onClick={() => onValue(o.value)}>{o.label}</button>
        ))}
      </div>
    </div>
  );
}

const question = signal<{ title: string; text: string; yes: string; onYes: () => void } | null>(null);
export const confirmFirst = (title: string, text: string, yes: string, onYes: () => void) => { question.value = { title, text, yes, onYes }; };
export function ConfirmDialog() {
  const ref = useRef<HTMLDialogElement>(null);
  const q = question.value;
  useEffect(() => { if (q) ref.current?.showModal(); else ref.current?.close(); }, [q]);
  return (
    <dialog ref={ref} onClose={() => { question.value = null; }} aria-labelledby="q-title">
      {q && (
        <>
          <h2 id="q-title">{q.title}</h2>
          <p>{q.text}</p>
          <div class="stack">
            <button class="btn danger" onClick={() => { question.value = null; q.onYes(); }}>{q.yes}</button>
            <button class="btn" onClick={() => { question.value = null; }}>Cancel</button>
          </div>
        </>
      )}
    </dialog>
  );
}

export async function copyText(text: string, message: string): Promise<void> {
  let ok = true;
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const area = document.createElement('textarea');
    area.value = text;
    document.body.append(area);
    area.select();
    ok = document.execCommand('copy');
    area.remove();
  }
  toast.value = { text: ok ? message : "Couldn't copy. Try again.", error: !ok, key: Date.now() };
}
