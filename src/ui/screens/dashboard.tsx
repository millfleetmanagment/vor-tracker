import { loadSample } from '../../data/actions';
import { isInstalled, isIos } from '../../data/pwa';
import { db, eventsFor, jobs, metaNumber, now, openJobs, vehicles } from '../../data/store';
import { byUrgency } from '../../domain/jobs';
import { vorListText } from '../../domain/report';
import { dateOf, fmtDate, fmtDateTime } from '../../domain/time';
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
        <div class="count plain"><b>{returned}</b>Returned today</div>
      </div>
      {!vehicles.value.length ? (
        <Empty title="No vehicles yet">
          <p>Tap + VOR to log your first one. You can add the vehicle as you go with just its reg.</p>
          <div class="stack">
            <button class="btn" onClick={() => go('/vehicle/new')}>Add a vehicle</button>
            <button class="btn" onClick={() => void loadSample()}>Try it with sample data</button>
          </div>
        </Empty>
      ) : !open.length ? (
        <Empty title="Nothing off road"><p>Every vehicle in the fleet is on road.</p></Empty>
      ) : (
        <>
          <div class="section-head">
            <h2>Off road now</h2>
            <button class="btn small" onClick={() => void copyText(vorListText(open, (id) => db.value.vehicles.get(id), eventsFor, Date.now()), 'VOR list copied')}>Copy VOR list</button>
          </div>
          <div class="list">{open.map((j) => <JobCard key={j.id} job={j} vehicle={db.value.vehicles.get(j.vehicleId)} />)}</div>
        </>
      )}
    </>
  );
}
