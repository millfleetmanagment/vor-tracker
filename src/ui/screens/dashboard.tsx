import { loadSample } from '../../data/actions';
import { isInstalled, isIos } from '../../data/pwa';
import { db, jobs, lookup, metaNumber, notes, now, openJobs, vehicles } from '../../data/store';
import { dayLog } from '../../domain/daily';
import { byUrgency } from '../../domain/jobs';
import { vorListText } from '../../domain/report';
import { addDays, dateOf, fmtDate, fmtDateTime } from '../../domain/time';
import { NoteCard } from './notes';
import { copyText, Empty, JobCard } from '../components';
import { go } from '../router';

const WEEK = 7 * 86_400_000;

export function backupDue(): string | null {
  const real = vehicles.value.filter((v) => !v.sample);
  if (!real.length) return null;
  const last = metaNumber('lastBackupAt');
  const since = last ?? Math.min(...real.map((v) => v.createdAt));
  if (now.value - since < (last ? WEEK : 86_400_000)) return null;
  return last ? `Last backed up ${fmtDateTime(last)}. It's time for another.` : 'You have not backed up yet.';
}

export function InstallNotice() {
  if (!isIos() || isInstalled()) return null;
  return (
    <div class="notice strong">
      <span><b>Install before adding real vehicles.</b> The installed app keeps its own data, separate from this Safari page.</span>
      <button class="btn small" onClick={() => go('/help')}>How</button>
    </div>
  );
}

/** VOR total at the end of each of the last 7 days. Tap a bar to open that day. */
function WeekChart({ today }: { today: string }) {
  const days = [6, 5, 4, 3, 2, 1, 0].map((n) => dayLog(addDays(today, -n), jobs.value, now.value));
  const top = Math.max(1, ...days.map((d) => d.still.length));
  return (
    <section class="card week" aria-label="VOR at the end of each of the last 7 days">
      <span><b>VOR, last 7 days</b><span class="muted">End of each day. Tap to open.</span></span>
      <div class="bars">
        {days.map((d) => (
          <button key={d.date} onClick={() => go(`/daily?d=${d.date}`)} aria-label={`${fmtDate(d.date)}: ${d.still.length} VOR`}>
            <b>{d.still.length}</b>
            <i style={{ height: `${Math.max(3, (d.still.length / top) * 56)}px` }} />
            <span>{d.isToday ? 'Now' : fmtDate(d.date).slice(0, 3)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function Dashboard() {
  const today = dateOf(now.value);
  const active = vehicles.value.filter((v) => !v.archivedAt);
  const open = [...openJobs.value].sort(byUrgency);
  const onRoad = active.length - open.length;
  const returned = jobs.value.filter((j) => j.returnedAt !== null && dateOf(j.returnedAt) === today).length;
  const due = backupDue();
  return (
    <>
      <h1>{fmtDate(today)}</h1>
      <InstallNotice />
      {due && <div class="notice"><span>{due}</span><button class="btn small" onClick={() => go('/backup')}>Back up</button></div>}
      <div class="counts">
        <button class="count ok" onClick={() => go('/fleet?status=road')}><b>{onRoad}</b>On road</button>
        <button class="count vor" onClick={() => go('/fleet?status=vor')}><b>{open.length}</b>VOR now</button>
        <button class="count plain" onClick={() => go('/daily')}><b>{returned}</b>Returned today</button>
      </div>
      {active.length > 0 && (
        <div class="split">
          <div class="split-bar" aria-hidden="true">
            {onRoad > 0 && <i class="ok" style={{ flexGrow: onRoad }} />}
            {open.length > 0 && <i class="vor" style={{ flexGrow: open.length }} />}
          </div>
          <span><b>{Math.floor((onRoad / active.length) * 100)}%</b> of {active.length} {active.length === 1 ? 'vehicle' : 'vehicles'} on road</span>
        </div>
      )}
      {notes.value.filter((n) => n.pinned).map((n) => <NoteCard key={n.id} note={n} />)}
      {!vehicles.value.length ? (
        <Empty title="No vehicles yet">
          <p>Tap + VOR to log your first one. You can add the vehicle as you go with just its reg.</p>
          <div class="stack">
            <button class="btn" onClick={() => go('/import')}>Import my fleet list</button>
            <button class="btn" onClick={() => go('/vehicle/new')}>Add a vehicle</button>
            <button class="btn" onClick={() => void loadSample()}>Try it with sample data</button>
          </div>
        </Empty>
      ) : !open.length ? (
        <Empty title="Nothing off road"><p>Every vehicle in the fleet is on road.</p></Empty>
      ) : (
        <>
          <div class="section-head">
            <h2>Off road now <span class="num">{open.length}</span></h2>
            <button class="btn small" onClick={() => void copyText(vorListText(open, lookup, Date.now()), 'VOR list copied')}>Copy VOR list</button>
          </div>
          <div class="list">{open.map((j) => <JobCard key={j.id} job={j} vehicle={db.value.vehicles.get(j.vehicleId)} />)}</div>
        </>
      )}
      {jobs.value.length > 0 && <WeekChart today={today} />}
    </>
  );
}
