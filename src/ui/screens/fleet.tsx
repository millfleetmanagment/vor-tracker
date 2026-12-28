import { useState } from 'preact/hooks';
import { addVehicle, deleteVehicle, editVehicle, newVehicle, setArchived, type VehicleFields } from '../../data/actions';
import { catalogue, db, jobs, now, openJobByVehicle, vehicles } from '../../data/store';
import { mainReason, timeOff } from '../../domain/jobs';
import { fits } from '../../domain/catalogue';
import { findByReg, regKey } from '../../domain/reg';
import { fmtDateTime, fmtDuration } from '../../domain/time';
import { Area, Chassis, confirmFirst, Empty, JobCard, Page, Plates, RegInput, Text, useDraft, VehicleRow, VehicleTag } from '../components';
import { back, go, parsePath, path } from '../router';

const depots = () => [...new Set(vehicles.value.map((v) => v.depot).filter(Boolean))].sort();
type Show = 'all' | 'vor' | 'road' | 'archived';
const SHOW: { value: Show; label: string }[] = [
  { value: 'all', label: 'All' }, { value: 'vor', label: 'VOR' }, { value: 'road', label: 'On road' }, { value: 'archived', label: 'Archived' },
];

export function Fleet() {
  const { query } = parsePath(path.value);
  const show = (query.get('status') ?? 'all') as Show;
  const depot = query.get('depot') ?? '';
  const filter = (status: string, d: string) => go(`/fleet?${new URLSearchParams({ status, depot: d })}`, true);
  const list = vehicles.value.filter((v) => {
    if (depot && v.depot !== depot) return false;
    if (show === 'archived') return v.archivedAt !== null;
    if (v.archivedAt) return false;
    return show === 'all' || openJobByVehicle.value.has(v.id) === (show === 'vor');
  });
  return (
    <>
      <div class="section-head"><h1>Fleet</h1><span class="tags"><button class="btn small" onClick={() => go('/import')}>Import</button><button class="btn small" onClick={() => go('/vehicle/new')}>Add vehicle</button></span></div>
      <div class="chips" role="group" aria-label="Status">
        {SHOW.map((s) => <button key={s.value} class={`chip${s.value === show ? ' on' : ''}`} aria-pressed={s.value === show} onClick={() => filter(s.value, depot)}>{s.label}</button>)}
      </div>
      {depots().length > 0 && (
        <label class="field"><span class="label">Depot</span>
          <select value={depot} onChange={(e) => filter(show, e.currentTarget.value)}>
            <option value="">All depots</option>
            {depots().map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </label>
      )}
      <p class="muted">{list.length} {list.length === 1 ? 'vehicle' : 'vehicles'}</p>
      <div class="list">{list.map((v) => <VehicleRow key={v.id} vehicle={v} onPick={() => go(`/vehicle/${v.id}`)} />)}</div>
      {!list.length && (vehicles.value.length
        ? <Empty title="No vehicles match"><button class="btn" onClick={() => filter('all', '')}>Show all</button></Empty>
        : <Empty title="No vehicles yet"><p>Import your spreadsheet, add them one at a time, or add each one as you log its VOR.</p><button class="btn primary" onClick={() => go('/import')}>Import a list</button></Empty>)}
    </>
  );
}

export function VehicleForm({ id }: { id?: string }) {
  const existing = id ? db.value.vehicles.get(id) : undefined;
  const { value: f, update, clear, banner } = useDraft<VehicleFields>(`vehicle:${id ?? 'new'}`, () => ({
    reg: existing?.reg ?? '', altReg: existing?.altReg ?? '', chassisNo: existing?.chassisNo ?? '', fleetNo: existing?.fleetNo ?? '', makeModel: existing?.makeModel ?? '', depot: existing?.depot ?? '', notes: existing?.notes ?? '',
  }));
  const [error, setError] = useState<string | null>(null);
  if (id && !existing) return <Missing what="vehicle" />;
  const others = vehicles.value.filter((v) => v.id !== id);
  const chassis = regKey(f.chassisNo);
  const sameChassis = chassis ? others.find((v) => v.chassisNo === chassis) : undefined;
  const twin = findByReg(others, f.reg) ?? findByReg(others, f.altReg);
  const save = async () => {
    if (!f.reg.trim()) return setError('Enter the registration.');
    if (regKey(f.reg) === regKey(f.altReg)) return setError('Both plates are the same. Leave the private plate blank.');
    if (twin) return setError(`${twin.reg} is already in the fleet${twin.archivedAt ? ' (archived)' : ''}.`);
    const added = newVehicle(f);
    if (!(await (existing ? editVehicle(existing, f) : addVehicle(added)))) return;
    clear();
    if (existing) back();
    else go(`/vehicle/${added.id}`, true);
  };
  return (
    <Page title={existing ? `Edit ${existing.reg}` : 'Add vehicle'} error={error} fallback="/fleet" action={<button class="btn primary" onClick={() => void save()}>Save</button>}>
      {banner}
      <RegInput label="Registration" value={f.reg} onValue={(reg) => { setError(null); update({ reg }); }} />
      {twin && <div class="notice"><span>{twin.reg} is already in the fleet.</span><button class="btn small" onClick={() => go(`/vehicle/${twin.id}`)}>Open</button></div>}
      <RegInput label="Private plate (if it has one)" value={f.altReg} onValue={(altReg) => { setError(null); update({ altReg }); }} />
      <RegInput label="Chassis number" value={f.chassisNo} onValue={(chassisNo) => update({ chassisNo })}
        hint={chassis.length > 8 && chassis.length !== 17 ? `A full one is 17 characters. This has ${chassis.length}.` : undefined} />
      {sameChassis && <div class="notice"><span>{sameChassis.reg} has the same chassis number. Check it's right.</span></div>}
      <Text label="Fleet number" value={f.fleetNo} onValue={(fleetNo) => update({ fleetNo })} />
      <Text label="Make and model" value={f.makeModel} onValue={(makeModel) => update({ makeModel })} />
      <Text label="Depot" value={f.depot} onValue={(depot) => update({ depot })} suggestions={depots()} />
      <Area label="Notes" value={f.notes} onValue={(notes) => update({ notes })} />
    </Page>
  );
}

export const Missing = ({ what }: { what: string }) => (
  <Page title={`This ${what} isn't here any more`}><p>It was deleted or undone.</p><button class="btn" onClick={() => go('/', true)}>Go to Dashboard</button></Page>
);

export function VehiclePage({ id }: { id: string }) {
  const v = db.value.vehicles.get(id);
  if (!v) return <Missing what="vehicle" />;
  const all = jobs.value.filter((j) => j.vehicleId === id).sort((a, b) => b.offAt - a.offAt);
  const open = openJobByVehicle.value.get(id);
  const total = all.reduce((sum, j) => sum + timeOff(j, now.value), 0);
  const past = all.filter((j) => j !== open);
  return (
    <Page title={<><Plates vehicle={v} big /> <VehicleTag vehicle={v} /></>} fallback="/fleet"
      action={v.archivedAt
        ? <button class="btn primary" onClick={() => void setArchived(v, false)}>Bring back to fleet</button>
        : open ? <button class="btn go" onClick={() => go(`/job/${open.id}/fix`)}>Mark fixed</button>
          : <button class="btn vor-btn" onClick={() => go(`/log?v=${v.id}`)}>+ VOR</button>}>
      <dl class="facts">
        <div><dt>Fleet number</dt><dd>{v.fleetNo || 'Not set'}</dd></div>
        <div><dt>Make and model</dt><dd>{v.makeModel || 'Not set'}</dd></div>
        <div><dt>Depot</dt><dd>{v.depot || 'Not set'}</dd></div>
        <div><dt>VORs</dt><dd>{all.length}</dd></div>
        <div><dt>Total time off road</dt><dd>{all.length ? fmtDuration(total) : 'None'}</dd></div>
      </dl>
      {v.chassisNo ? <Chassis vehicle={v} /> : <button class="btn" onClick={() => go(`/vehicle/${id}/edit`)}>Add chassis number</button>}
      {v.notes && <p class="pre">{v.notes}</p>}
      {open && <><h2>Current VOR</h2><JobCard job={open} vehicle={v} /></>}
      <h2>History</h2>
      {past.length ? (
        <div class="list">
          {past.map((j) => (
            <button class="card stackcard" key={j.id} onClick={() => go(`/job/${j.id}`)}>
              <b>{mainReason(j)}{j.faults[0]?.detail && `: ${j.faults[0].detail}`}</b>
              <span>{j.fixSummary || 'Work done not recorded'}</span>
              <span class="muted">{fmtDateTime(j.offAt)} to {fmtDateTime(j.returnedAt!)}, {fmtDuration(timeOff(j, now.value)).toLowerCase()}</span>
            </button>
          ))}
        </div>
      ) : <p class="muted">{open ? 'No earlier VORs.' : 'This vehicle has never been VOR.'}</p>}
      <div class="stack">
        {v.makeModel && <button class="btn" onClick={() => go(`/catalogue?m=${encodeURIComponent(v.makeModel)}`)}>Parts for this model ({catalogue.value.filter((i) => fits(i, v.makeModel)).length})</button>}
        <button class="btn" onClick={() => go(`/vehicle/${id}/edit`)}>Edit details</button>
        {!v.archivedAt && <button class="btn" disabled={Boolean(open)} onClick={() => void setArchived(v, true)}>Archive vehicle</button>}
        {open && <p class="muted">You can archive this vehicle once its VOR is marked fixed.</p>}
        {!all.length && (
          <button class="btn danger-text" onClick={() => confirmFirst(`Delete ${v.reg}?`, 'It has no VOR history, so nothing else is lost.', 'Delete vehicle', () => {
            void deleteVehicle(v).then((ok) => { if (ok) back('/fleet'); });
          })}>Delete vehicle</button>
        )}
      </div>
    </Page>
  );
}
