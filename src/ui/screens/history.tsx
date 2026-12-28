import { useState } from 'preact/hooks';
import { jobs, lookup, now } from '../../data/store';
import { mainReason, timeOff } from '../../domain/jobs';
import { regKey, regKeys } from '../../domain/reg';
import { historyCsv } from '../../domain/report';
import { addDays, dateOf, fmtDateTime, fmtDuration } from '../../domain/time';
import { DateField, Empty, Page, Plates, ReasonIcon, RegInput } from '../components';
import { go } from '../router';
import { shareCsv } from './daily';

const platesOf = (vehicleId: string) => {
  const v = lookup.vehicle(vehicleId);
  return v ? regKeys(v) : [];
};

export function HistoryPage({ query }: { query: URLSearchParams }) {
  const [limit, setLimit] = useState(40);
  const today = dateOf(now.value);
  const f = { from: query.get('from') ?? '', to: query.get('to') ?? '', reg: query.get('reg') ?? '', reason: query.get('reason') ?? '' };
  // Filters live in the address, so they're still there after opening a job and coming back.
  const set = (p: Partial<typeof f>) => go(`/history?${new URLSearchParams({ ...f, ...p })}`, true);
  const closed = jobs.value.filter((j) => j.returnedAt !== null);
  const reasons = [...new Set(closed.flatMap((j) => j.faults.map((x) => x.categoryName)))].sort();
  const list = closed
    .filter((j) => {
      const date = dateOf(j.returnedAt!);
      return (!f.from || date >= f.from) && (!f.to || date <= f.to) &&
        (!f.reason || j.faults.some((x) => x.categoryName === f.reason)) &&
        (!f.reg || platesOf(j.vehicleId).some((k) => k.includes(regKey(f.reg))));
    })
    .sort((a, b) => b.returnedAt! - a.returnedAt!);
  const average = list.length ? list.reduce((n, j) => n + timeOff(j, 0), 0) / list.length : 0;
  const filtered = Object.values(f).some(Boolean);
  return (
    <Page title="History" fallback="/more" action={list.length ? <button class="btn primary" onClick={() => void shareCsv(`vor-history-${today}.csv`, historyCsv(list, lookup))}>Export {list.length === 1 ? '1 job' : `${list.length} jobs`}</button> : undefined}>
      <details class="card filters" open={filtered}>
        <summary>{filtered ? 'Filters on' : 'Filter'}</summary>
        <RegInput label="Vehicle" placeholder="Any part of the reg" value={f.reg} onValue={(reg) => set({ reg })} />
        <label class="field"><span class="label">Reason</span>
          <select value={f.reason} onChange={(e) => set({ reason: e.currentTarget.value })}>
            <option value="">All reasons</option>{reasons.map((r) => <option key={r} value={r}>{r}</option>)}
          </select>
        </label>
        <DateField label="Returned from" value={f.from} onValue={(from) => set({ from })} quick={[{ label: 'Last 7 days', date: addDays(today, -6) }, { label: 'Last 30 days', date: addDays(today, -29) }]} />
        <DateField label="Returned up to" value={f.to} onValue={(to) => set({ to })} />
        {filtered && <button class="btn" onClick={() => go('/history', true)}>Clear filters</button>}
      </details>
      {list.length > 0 && <p><b>{list.length}</b> closed {list.length === 1 ? 'job' : 'jobs'}, <b>{fmtDuration(average).toLowerCase()}</b> off road on average</p>}
      <div class="list">
        {list.slice(0, limit).map((j) => (
          <button class="card entry" key={j.id} onClick={() => go(`/job/${j.id}`)}>
            <span class="job-top"><Plates vehicle={lookup.vehicle(j.vehicleId)} /><span class="off"><small>Off road</small>{fmtDuration(timeOff(j, 0))}</span></span>
            <span class="reason"><ReasonIcon id={j.faults[0]?.categoryId} /><b class="grow">{mainReason(j)}{j.faults[0]?.detail && `: ${j.faults[0].detail}`}</b></span>
            <span class="done">{j.fixSummary || 'Work done not recorded'}</span>
            <span class="muted">Returned {fmtDateTime(j.returnedAt!)}</span>
          </button>
        ))}
      </div>
      {list.length > limit && <button class="btn" onClick={() => setLimit(limit + 40)}>Show more</button>}
      {!list.length && <Empty title={filtered ? 'No jobs match' : 'No closed jobs yet'}><p>{filtered ? 'Try clearing a filter.' : 'Vehicles you mark fixed are kept here.'}</p></Empty>}
    </Page>
  );
}
