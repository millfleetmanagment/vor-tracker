import { faultLabel, mainReason, statusAt } from '../domain/jobs';
import { mergeExisting, type Existing, type ImportRow } from '../domain/import';
import { partLabel, partStage, STAGE_LABEL } from '../domain/parts';
import { cleanReg, regKey } from '../domain/reg';
import { fmtDate, fmtDateTime } from '../domain/time';
import {
  STATUS_LABEL, type CatalogueItem, type Fault, type Job, type JobEvent, type LogEvent, type Note, type NoteEvent, type Part, type Photo, type StatusEvent, type Vehicle,
} from '../domain/types';
import { buildSample } from './sample';
import { commit, db, eventsFor, jobs, photoOwners, photosFor, vehicles } from './store';
import type { Change } from './storage';

/** Every change to the data goes through here. All return false if saving failed. */
export const uid = (): string => crypto.randomUUID();
const reg = (vehicleId: string) => db.value.vehicles.get(vehicleId)?.reg ?? 'Vehicle';
const log = (jobId: string, text: string): Change => {
  const t = Date.now();
  return { table: 'events', put: { id: uid(), jobId, at: t, loggedAt: t, type: 'log', text } satisfies LogEvent };
};
const putJob = (put: Job): Change => ({ table: 'jobs', put });

export type VehicleFields = Pick<Vehicle, 'reg' | 'altReg' | 'chassisNo' | 'fleetNo' | 'makeModel' | 'depot' | 'notes'>;
export function newVehicle(f: Partial<VehicleFields> & { reg: string }): Vehicle {
  return {
    id: uid(), reg: cleanReg(f.reg), altReg: cleanReg(f.altReg ?? ''), chassisNo: regKey(f.chassisNo ?? ''), fleetNo: f.fleetNo?.trim() ?? '', makeModel: f.makeModel?.trim() ?? '',
    depot: f.depot?.trim() ?? '', notes: f.notes?.trim() ?? '', archivedAt: null, createdAt: Date.now(),
  };
}
export const addVehicle = (v: Vehicle) => commit([{ table: 'vehicles', put: v }], `${v.reg} added`);
export function editVehicle(v: Vehicle, f: VehicleFields) {
  const put = { ...v, ...f, reg: cleanReg(f.reg), altReg: cleanReg(f.altReg), chassisNo: regKey(f.chassisNo), fleetNo: f.fleetNo.trim(), makeModel: f.makeModel.trim(), depot: f.depot.trim(), notes: f.notes.trim() };
  return commit([{ table: 'vehicles', put }], `${put.reg} saved`);
}
export const setArchived = (v: Vehicle, archived: boolean) =>
  commit([{ table: 'vehicles', put: { ...v, archivedAt: archived ? Date.now() : null } }], `${v.reg} ${archived ? 'archived' : 'back in the fleet'}`);
export const deleteVehicle = (v: Vehicle) => commit([{ table: 'vehicles', del: v.id }], `${v.reg} deleted`);

export function logVor(job: Job, addedVehicle: Vehicle | null) {
  return commit(
    [...(addedVehicle ? [{ table: 'vehicles', put: addedVehicle } as Change] : []), putJob(job)],
    `${addedVehicle?.reg ?? reg(job.vehicleId)} ${job.returnedAt === null ? 'logged as VOR' : 'past VOR saved'}`,
  );
}

export function editJob(old: Job, job: Job) {
  const diff: string[] = [];
  const note = (label: string, a: string, b: string) => { if (a !== b) diff.push(`${label}: ${a || 'blank'} → ${b || 'blank'}`); };
  note('Off road', fmtDateTime(old.offAt), fmtDateTime(job.offAt));
  if (old.returnedAt !== null && job.returnedAt !== null) note('Returned', fmtDateTime(old.returnedAt), fmtDateTime(job.returnedAt));
  note('Priority', old.priority, job.priority);
  note('Location', old.location, job.location);
  note('Mileage', String(old.mileage ?? ''), String(job.mileage ?? ''));
  note('Expected back', old.expectedBack ? fmtDate(old.expectedBack) : '', job.expectedBack ? fmtDate(job.expectedBack) : '');
  note('Work done', old.fixSummary, job.fixSummary);
  if (!diff.length) return Promise.resolve(true);
  return commit([putJob(job), log(job.id, diff.join('\n'))], 'Changes saved');
}

export async function deleteJob(job: Job) {
  const photos = (await photoOwners()).filter((p) => p.jobId === job.id);
  return commit(
    [...photos.map((p): Change => ({ table: 'photos', del: p.id })), ...eventsFor(job.id).map((e): Change => ({ table: 'events', del: e.id })), { table: 'jobs', del: job.id }],
    `VOR for ${reg(job.vehicleId)} deleted`,
  );
}

export function saveFault(job: Job, fault: Fault, makeMain = false) {
  const old = job.faults.find((f) => f.id === fault.id);
  let faults = old ? job.faults.map((f) => (f.id === fault.id ? fault : f)) : [...job.faults, fault];
  if (makeMain) faults = [fault, ...faults.filter((f) => f.id !== fault.id)];
  const text = old ? `Fault changed: ${faultLabel(old)} → ${faultLabel(fault)}` : `Fault added: ${faultLabel(fault)}`;
  const main = makeMain && job.faults[0]?.id !== fault.id;
  if (old && faultLabel(old) === faultLabel(fault) && !main) return Promise.resolve(true);
  return commit(
    [putJob({ ...job, faults }), log(job.id, old && faultLabel(old) === faultLabel(fault) ? `Main reason set to ${faultLabel(fault)}` : text)],
    old ? 'Fault saved' : 'Fault added',
  );
}
export const removeFault = (job: Job, fault: Fault) =>
  commit([putJob({ ...job, faults: job.faults.filter((f) => f.id !== fault.id) }), log(job.id, `Fault removed: ${faultLabel(fault)}`)], 'Fault removed');
export function tickFaults(job: Job, ids: string[], done: boolean) {
  const changed = job.faults.filter((f) => ids.includes(f.id) && Boolean(f.doneAt) !== done);
  const faults = job.faults.map((f) => (changed.includes(f) ? { ...f, doneAt: done ? Date.now() : null } : f));
  return commit(
    [putJob({ ...job, faults }), ...changed.map((f) => log(job.id, `${done ? 'Fault fixed' : 'Fault unticked'}: ${faultLabel(f)}`))],
    done ? (changed.length === 1 ? 'Fault ticked off' : 'Faults ticked off') : 'Fault unticked',
  );
}

const statusChange = (jobId: string, status: StatusEvent['status']): Change => {
  const t = Date.now();
  return { table: 'events', put: { id: uid(), jobId, at: t, loggedAt: t, type: 'status', status, garage: '', sentOn: null } };
};
/** Adds or updates a part. `awaiting` also moves the job to Awaiting parts. `keep` goes in the catalogue in the same save. */
export function savePart(job: Job, part: Part, awaiting = false, keep?: CatalogueItem) {
  const old = job.parts.find((p) => p.id === part.id);
  const parts = old ? job.parts.map((p) => (p.id === part.id ? part : p)) : [...job.parts, part];
  const stage = partStage(part);
  const on = stage === 'arrived' ? part.arrivedOn! : stage === 'ordered' ? part.orderedOn! : part.neededOn;
  const what = `${partLabel(part)}${part.supplier ? `, ${part.supplier}` : ''}`;
  const text = !old || partStage(old) !== stage ? `Part ${STAGE_LABEL[stage].toLowerCase()} ${fmtDate(on)}: ${what}` : `Part details changed: ${what}`;
  return commit(
    [putJob({ ...job, parts }), log(job.id, text), ...(awaiting ? [statusChange(job.id, 'parts')] : []), ...(keep ? [{ table: 'catalogue', put: keep } as Change] : [])],
    old && partStage(old) === stage ? 'Part saved' : `${part.name}: ${STAGE_LABEL[stage].toLowerCase()}`,
  );
}
export const removePart = (job: Job, part: Part) =>
  commit([putJob({ ...job, parts: job.parts.filter((p) => p.id !== part.id) }), log(job.id, `Part removed: ${partLabel(part)}`)], 'Part removed');
export const saveCatalogueItem = (put: CatalogueItem) => commit([{ table: 'catalogue', put }], `${put.partNo} saved to catalogue`);
export const deleteCatalogueItem = (i: CatalogueItem) => commit([{ table: 'catalogue', del: i.id }], `${i.partNo} deleted from catalogue`);
export const startRepair = (job: Job) => commit([statusChange(job.id, 'repair')], 'Status: In repair');

export const addPhotos = (photos: Photo[]) =>
  commit(photos.map((put): Change => ({ table: 'photos', put })), photos.length === 1 ? 'Photo added' : `${photos.length} photos added`);
export const deletePhoto = (id: string) => commit([{ table: 'photos', del: id }], 'Photo deleted');
/** Used when a VOR being logged turns out to belong on an existing job. */
export async function movePhotos(from: string, to: string) {
  const photos = await photosFor(from);
  if (photos.length) await commit(photos.map((p): Change => ({ table: 'photos', put: { ...p, jobId: to } })));
}

export function importVehicles(rows: ImportRow[], existing: Existing) {
  const added = rows.filter((r) => r.kind === 'new').map((r) => newVehicle({ reg: r.reg, ...r.details }));
  const updated = rows.map((r) => mergeExisting(r, existing)).filter((v): v is Vehicle => v !== null);
  return commit([...added, ...updated].map((put): Change => ({ table: 'vehicles', put })), `${added.length} added, ${updated.length} updated`);
}

export function setStatus(job: Job, s: Pick<StatusEvent, 'status' | 'garage' | 'sentOn' | 'at'>, existingId?: string) {
  const put: StatusEvent = { ...s, id: existingId ?? uid(), jobId: job.id, loggedAt: Date.now(), type: 'status' };
  return commit([{ table: 'events', put }], existingId ? 'Status entry saved' : `Status: ${STATUS_LABEL[s.status]}`);
}
export function addNote(jobId: string, text: string) {
  const t = Date.now();
  return commit([{ table: 'events', put: { id: uid(), jobId, at: t, loggedAt: t, type: 'note', text: text.trim() } satisfies NoteEvent }], 'Note added');
}
export const editNote = (e: NoteEvent, text: string, at: number) =>
  commit([{ table: 'events', put: { ...e, text: text.trim(), at } }], 'Note saved');
export const deleteEvent = (e: JobEvent) => commit([{ table: 'events', del: e.id }], 'Entry deleted');

export const markFixed = (job: Job, fixSummary: string, returnedAt: number) =>
  commit([putJob({ ...job, fixSummary: fixSummary.trim(), returnedAt })], `${reg(job.vehicleId)} is back on road`);

/** The return is wiped, so time off road runs on unbroken. The timeline keeps a record of the mistake. */
export function reopenJob(job: Job) {
  const t = Date.now();
  return commit(
    [
      putJob({ ...job, returnedAt: null }),
      { table: 'events', put: { id: uid(), jobId: job.id, at: t, loggedAt: t, type: 'reopened', returnedAt: job.returnedAt!, fixSummary: job.fixSummary } },
    ],
    `${reg(job.vehicleId)} is VOR again`,
  );
}
export const setNotRepeat = (job: Job, notRepeat: boolean) =>
  commit([putJob({ ...job, notRepeat })], notRepeat ? 'Repeat flag removed' : 'Repeat flag back on');

export const saveCategory = (id: string | null, name: string, order: number) =>
  commit([{ table: 'categories', put: { id: id ?? uid(), name: name.trim(), order, hidden: false } }], 'Reason saved');
export function hideCategory(id: string, hidden: boolean) {
  const c = db.value.categories.get(id);
  return c ? commit([{ table: 'categories', put: { ...c, hidden } }], hidden ? `${c.name} removed from the list` : `${c.name} is back`) : Promise.resolve(false);
}

export const saveDayNote = (date: string, text: string) =>
  commit([text.trim() ? { table: 'dayNotes', put: { id: date, text: text.trim() } } : { table: 'dayNotes', del: date }], 'Day note saved');
export const saveNote = (n: Note) => commit([{ table: 'notes', put: n }], 'Note saved');
export const deleteNote = (id: string) => commit([{ table: 'notes', del: id }], 'Note deleted');

export const loadSample = () => commit(buildSample(db.value.categories, vehicles.value), 'Sample data added');
/** Real VORs logged on a sample vehicle are kept, along with that vehicle. */
export async function clearSample() {
  const gone = jobs.value.filter((j) => j.sample);
  const goneIds = new Set(gone.map((j) => j.id));
  const inUse = new Set(jobs.value.filter((j) => !j.sample).map((j) => j.vehicleId));
  const kept = vehicles.value.filter((v) => v.sample && inUse.has(v.id));
  const photos = (await photoOwners()).filter((p) => goneIds.has(p.jobId));
  return commit(
    [
      ...photos.map((p): Change => ({ table: 'photos', del: p.id })),
      ...[...db.value.events.values()].filter((e) => goneIds.has(e.jobId)).map((e): Change => ({ table: 'events', del: e.id })),
      ...gone.map((j): Change => ({ table: 'jobs', del: j.id })),
      ...vehicles.value.filter((v) => v.sample && !inUse.has(v.id)).map((v): Change => ({ table: 'vehicles', del: v.id })),
      ...kept.map((v): Change => ({ table: 'vehicles', put: { ...v, sample: false } })),
    ],
    kept.length ? `Sample data cleared. Kept ${kept.map((v) => v.reg).join(', ')}: you logged VORs there.` : 'Sample data cleared',
  );
}

export const recordBackup = (at: number) => commit([{ table: 'meta', put: { id: 'lastBackupAt', value: at } }]);
export const currentStatus = (job: Job) => statusAt(eventsFor(job.id), job.returnedAt ?? Date.now());
export { mainReason };
