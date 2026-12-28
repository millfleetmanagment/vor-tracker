import { useEffect, useRef, useState } from 'preact/hooks';
import { logVor, movePhotos, newVehicle, setArchived, uid } from '../../data/actions';
import { drafts } from '../../data/drafts';
import { categories, db, jobs, now, openJobByVehicle, vehicles } from '../../data/store';
import { checkTimes, quickDates } from '../../domain/jobs';
import { cleanReg, findByReg, regKey, searchVehicles } from '../../domain/reg';
import { fromInput, thisMinute, toInput } from '../../domain/time';
import type { Job, Priority, Vehicle } from '../../domain/types';
import { Area, Choice, DateField, DateTime, Page, Plate, Plates, ReasonIcon, RegInput, Text, useDraft, VehicleRow } from '../components';
import { go } from '../router';
import { Photos } from './photos';

export const locations = () => [...new Set([...jobs.value].sort((a, b) => b.createdAt - a.createdAt).map((j) => j.location).filter(Boolean))];
export const parseMileage = (s: string): number | null | 'bad' => {
  const n = s.replace(/[,\s]/g, '');
  return !n ? null : /^\d{1,7}$/.test(n) ? Number(n) : 'bad';
};

interface LogDraft {
  /** Chosen up front, so photos can be saved before the VOR is. */
  jobId: string;
  vehicleId: string; newReg: string; search: string; categoryId: string; off: string; detail: string; mileage: string;
  location: string; priority: Priority; expected: string; more: boolean; past: boolean; returned: string; fix: string;
}

export function LogVor({ query }: { query: URLSearchParams }) {
  const past = query.has('past');
  const fromLink = query.get('v');
  // Opened from a past day in the Daily Log: start with that date.
  const day = query.get('d');
  const key = (past ? 'log-past' : 'log') + (day ? `:${day}` : '');
  const { value: f, update, clear, banner } = useDraft<LogDraft>(key, () => ({
    jobId: uid(), vehicleId: '', newReg: '', search: query.get('q') ?? '', categoryId: '', off: day ? `${day}T08:00` : toInput(thisMinute()), detail: '', mileage: '',
    location: '', priority: 'normal', expected: '', more: past, past, returned: '', fix: '',
  }));
  const [error, setError] = useState<string | null>(null);
  const saving = useRef(false);
  const set = (patch: Partial<LogDraft>) => { setError(null); update(patch); };

  const choose = (v: Vehicle) => {
    const open = openJobByVehicle.value.get(v.id);
    if (open && !f.past) {
      // Already VOR: go to that job, carrying over any fault already typed here.
      if (f.categoryId) drafts.set(`fault:${open.id}:new`, { categoryId: f.categoryId, detail: f.detail, main: false });
      void movePhotos(f.jobId, open.id);
      clear();
      go(`/job/${open.id}?already=1`, true);
      return;
    }
    set({ vehicleId: v.id, newReg: '', search: '' });
  };
  useEffect(() => {
    const v = fromLink ? db.value.vehicles.get(fromLink) : undefined;
    if (v) choose(v);
  }, []);

  const vehicle = db.value.vehicles.get(f.vehicleId);
  const picked = vehicle?.reg ?? f.newReg;
  const found = searchVehicles(vehicles.value, f.search);
  const exact = findByReg(vehicles.value, f.search);

  const save = async () => {
    if (saving.current) return;
    if (!picked) return setError('Choose a vehicle.');
    const category = db.value.categories.get(f.categoryId);
    if (!category) return setError('Choose a reason.');
    const offAt = fromInput(f.off);
    if (offAt === null) return setError('Enter when it went off road.');
    const returnedAt = f.past ? fromInput(f.returned) : null;
    if (f.past && returnedAt === null) return setError('Enter when it was returned.');
    const mileage = parseMileage(f.mileage);
    if (mileage === 'bad') return setError('Mileage must be a whole number.');
    const twin = vehicle ? undefined : findByReg(vehicles.value, f.newReg);
    const added = vehicle || twin ? null : newVehicle({ reg: f.newReg });
    const vehicleId = (vehicle ?? twin ?? added)!.id;
    const problem = checkTimes({ vehicleId, offAt, returnedAt }, jobs.value, Date.now());
    if (problem) return setError(problem);
    const job: Job = {
      id: f.jobId, vehicleId, offAt, returnedAt, mileage, location: f.location.trim(), priority: f.priority,
      faults: [{ id: uid(), categoryId: category.id, categoryName: category.name, detail: f.detail.trim(), doneAt: returnedAt }], parts: [],
      expectedBack: f.past ? null : f.expected || null, fixSummary: f.past ? f.fix.trim() : '', notRepeat: false, createdAt: Date.now(),
    };
    saving.current = true;
    const ok = await logVor(job, added);
    saving.current = false;
    if (!ok) return;
    clear();
    go(`/job/${job.id}`, true);
  };

  return (
    <Page title={f.past ? 'Log an earlier VOR' : 'Log a VOR'} error={error} action={<button class={`btn ${f.past ? 'primary' : 'vor-btn'}`} onClick={() => void save()}>{f.past ? 'Save' : 'Save VOR'}</button>}>
      {banner}
      {picked ? (
        <div class="picked">
          {vehicle ? <Plates vehicle={vehicle} big /> : <Plate reg={picked} big />}
          <span class="muted grow">{vehicle ? vehicle.makeModel : 'New vehicle'}</span>
          <button class="btn small" onClick={() => set({ vehicleId: '', newReg: '' })}>Change</button>
        </div>
      ) : (
        <>
          <RegInput label="Vehicle" placeholder="Last 3 of reg" enterkeyhint="search" value={f.search} onValue={(search) => set({ search })} />
          <div class="list">
            {found.slice(0, 6).map((v) => v.archivedAt
              ? <div class="card row" key={v.id}><span class="grow"><Plates vehicle={v} /><span class="muted">Archived</span></span>
                  <button class="btn small" onClick={() => void setArchived(v, false).then((ok) => { if (ok) choose(v); })}>Bring back</button></div>
              : <VehicleRow key={v.id} vehicle={v} onPick={() => choose(v)} />)}
          </div>
          {regKey(f.search).length > 1 && !exact && (
            <button class="btn" onClick={() => set({ newReg: cleanReg(f.search), search: '' })}>Add {cleanReg(f.search)} as a new vehicle</button>
          )}
        </>
      )}
      <Choice grid label="Reason" value={f.categoryId} onValue={(categoryId) => set({ categoryId })}
        options={categories.value.filter((c) => !c.hidden).map((c) => ({ value: c.id, label: c.name, icon: <ReasonIcon id={c.id} /> }))} />
      <DateTime label="Off road from" value={f.off} onValue={(off) => set({ off })} />
      {f.past && (
        <>
          <DateTime label="Returned" value={f.returned} onValue={(returned) => set({ returned })} />
          <Area label="What did you do?" value={f.fix} onValue={(fix) => set({ fix })} />
        </>
      )}
      {!f.more ? <button class="btn" onClick={() => update({ more: true })}>Add details (optional)</button> : (
        <>
          <Area label="Fault details" value={f.detail} onValue={(detail) => set({ detail })} rows={2} />
          <div class="field"><span class="label">Photos</span><Photos jobId={f.jobId} link={false} onAdded={() => update({})} /></div>
          <Text label="Mileage" inputMode="numeric" value={f.mileage} onValue={(mileage) => set({ mileage })} />
          {!f.past && (
            <>
              <Text label="Where it's parked" placeholder="e.g. Bay 2" value={f.location} onValue={(location) => set({ location })} suggestions={locations()} />
              <Choice label="Priority" value={f.priority} onValue={(priority) => set({ priority })} options={[{ value: 'normal', label: 'Normal' }, { value: 'urgent', label: 'Urgent' }]} />
              <DateField label="Expected back" value={f.expected} onValue={(expected) => set({ expected })} quick={quickDates(now.value)} />
            </>
          )}
        </>
      )}
      {!past && (
        <button class="btn quiet" onClick={() => set(f.past ? { past: false } : { past: true })}>
          {f.past ? 'It is still off road' : "It's already back on road"}
        </button>
      )}
    </Page>
  );
}
