import { useState } from 'preact/hooks';
import { jobs, lookup, now } from '../../data/store';
import { byMonth, stats } from '../../domain/stats';
import { addDays, dateOf, fmtDate, fmtDuration } from '../../domain/time';
import { Empty, Page, Plates, ReasonIcon } from '../components';
import { go } from '../router';
import { MONTHS } from './daily';

const PERIODS = [
  { label: '30 days', days: 30 }, { label: '90 days', days: 90 }, { label: '12 months', days: 365 }, { label: 'All', days: null },
];

export function StatsPage() {
  const [days, setDays] = useState<number | null>(90);
  const [all, setAll] = useState(false);
  const today = dateOf(now.value);
  const from = days === null ? null : addDays(today, 1 - days);
  const s = stats(jobs.value, from, now.value);
  const months = byMonth(jobs.value, 6, now.value);
  const topMonth = Math.max(1, ...months.map((m) => m.count));
  const topReason = Math.max(1, ...s.reasons.map((r) => r.count));
  const average = (ms: number | null) => (ms === null ? 'none returned yet' : `${fmtDuration(ms).toLowerCase()} average`);
  if (!jobs.value.length) return <Page title="Stats" fallback="/more"><Empty title="No VORs to count yet"><p>Figures appear here once you've logged some.</p></Empty></Page>;
  return (
    <Page title="Stats" fallback="/more">
      <div class="seg" role="group" aria-label="Period">
        {PERIODS.map((p) => <button key={p.label} class={`pick${p.days === days ? ' on' : ''}`} aria-pressed={p.days === days} onClick={() => { setDays(p.days); setAll(false); }}>{p.label}</button>)}
      </div>
      <p class="muted">VORs that started {from ? `since ${fmtDate(from)}` : 'at any time'}.</p>
      {!s.total ? <Empty title="No VORs in this period"><p>Try a longer one.</p></Empty> : (
        <>
          <div class="card">
            <p class="headline"><small>Average time off road</small>{s.averageMs === null ? 'None returned yet' : fmtDuration(s.averageMs)}</p>
          </div>
          <div class="sum three">
            <div><b>{s.total}</b>VORs</div>
            <div class="vor"><b>{s.open}</b>Still off road</div>
            <div><b>{s.repeats}</b>Repeat faults</div>
          </div>
          <h2>By reason</h2>
          <ul class="card hbars">
            {s.reasons.map((r) => (
              <li key={r.reason}>
                <ReasonIcon id={r.categoryId} />
                <span class="grow">
                  <span class="hbar-top"><b>{r.reason}</b><b>{r.count}</b></span>
                  <i style={{ width: `${(r.count / topReason) * 100}%` }} />
                  <span class="muted">{average(r.averageMs)}</span>
                </span>
              </li>
            ))}
          </ul>
          <h2>Off road most often</h2>
          <div class="list">
            {s.vehicles.slice(0, all ? undefined : 5).map((v) => (
              <button class="card row" key={v.vehicleId} onClick={() => go(`/vehicle/${v.vehicleId}`)}>
                <span class="grow"><Plates vehicle={lookup.vehicle(v.vehicleId)} /><span class="muted">{fmtDuration(v.totalMs)} off road in total</span></span>
                <span class="times"><b>{v.count}</b>{v.count === 1 ? 'VOR' : 'VORs'}</span>
              </button>
            ))}
          </div>
          {!all && s.vehicles.length > 5 && <button class="btn" onClick={() => setAll(true)}>Show all {s.vehicles.length}</button>}
        </>
      )}
      <section class="card week" aria-label="VORs started in each of the last 6 months">
        <span><b>Went VOR, last 6 months</b><span class="muted">Tap a month to open its calendar.</span></span>
        <div class="bars six">
          {months.map((m) => {
            const name = MONTHS[Number(m.month.slice(5)) - 1]!;
            return (
              <button key={m.month} aria-label={`${name} ${m.month.slice(0, 4)}: ${m.count} went VOR`} onClick={() => go(`/calendar?m=${m.month}`)}>
                <b>{m.count}</b><i style={{ height: `${Math.max(3, (m.count / topMonth) * 80)}px` }} /><span>{name.slice(0, 3)}</span>
              </button>
            );
          })}
        </div>
      </section>
    </Page>
  );
}
