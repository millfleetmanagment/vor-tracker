import { regKey, regKeys } from './reg';
import { isDate } from './time';
import { STATUSES, type Snapshot, type TableName } from './types';

/** Bump when record shapes change, and add a step to `migrate`. Used for saved data and old backups alike. */
export const DATA_VERSION = 6;
export const TABLES: TableName[] = ['vehicles', 'jobs', 'events', 'categories', 'dayNotes', 'notes', 'catalogue', 'photos', 'meta'];
const FORMAT = 'vor-tracker-backup';

export interface Backup {
  createdAt: number;
  data: Snapshot;
}

/** Upgrades older records one version at a time. Must only add or convert, never drop. */
export function migrate(data: Snapshot, fromVersion: number): Snapshot {
  if (fromVersion > DATA_VERSION) throw new Error('This data was saved by a newer version of the app. Update the app first.');
  // Version 2 added notes. Version 3 added parts to each job. Version 4 added private plates.
  // Version 5 added the parts catalogue. Version 6 added chassis numbers.
  return {
    ...data,
    vehicles: data.vehicles.map((v) => (v ? { ...v, altReg: v.altReg ?? '', chassisNo: v.chassisNo ?? '' } : v)),
    notes: data.notes ?? [],
    catalogue: data.catalogue ?? [],
    jobs: data.jobs.map((j) => (j ? { ...j, parts: j.parts ?? [] } : j)),
  };
}

function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromBase64(s: string): ArrayBuffer {
  const bin = atob(s);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

/** Returned in pieces, so a phone full of photos never needs one enormous string. Join them to get the file. */
export function encodeBackup(all: Snapshot, createdAt: number): string[] {
  // Photos added to a VOR that hasn't been saved yet belong to no job, so they stay out.
  const jobs = new Set(all.jobs.map((j) => j.id));
  const data = { ...all, photos: all.photos.filter((p) => jobs.has(p.jobId)) };
  const { photos, ...rest } = data;
  const head = JSON.stringify({
    format: FORMAT,
    version: DATA_VERSION,
    createdAt,
    counts: Object.fromEntries(TABLES.map((t) => [t, data[t].length])),
    data: rest,
  });
  // Reopen the last two brackets to add photos one at a time.
  return [
    `${head.slice(0, -2)},"photos":[`,
    ...photos.map((p, i) => (i ? ',' : '') + JSON.stringify({ ...p, data: toBase64(p.data) })),
    ']}}',
  ];
}

type Rec = Record<string, unknown>;
const str = (v: unknown) => typeof v === 'string';
const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
const numOrNull = (v: unknown) => v === null || num(v);
const dateOrNull = (v: unknown) => v === null || isDate(v);

const VALID: Record<TableName, (r: Rec) => boolean> = {
  vehicles: (r) =>
    str(r.reg) && regKey(r.reg as string) !== '' && [r.altReg, r.chassisNo, r.fleetNo, r.makeModel, r.depot, r.notes].every(str) &&
    numOrNull(r.archivedAt) && num(r.createdAt),
  jobs: (r) =>
    str(r.vehicleId) && num(r.offAt) && numOrNull(r.returnedAt) &&
    (r.returnedAt === null || (r.returnedAt as number) >= (r.offAt as number)) &&
    Array.isArray(r.faults) && r.faults.length > 0 &&
    r.faults.every((f: Rec) => f && [f.id, f.categoryId, f.categoryName, f.detail].every(str) && numOrNull(f.doneAt)) &&
    Array.isArray(r.parts) &&
    r.parts.every((p: Rec) => p && [p.id, p.name, p.partNo, p.supplier].every(str) && num(p.qty) && isDate(p.neededOn) && dateOrNull(p.orderedOn) && dateOrNull(p.arrivedOn)) &&
    numOrNull(r.mileage) && str(r.location) && (r.priority === 'normal' || r.priority === 'urgent') &&
    dateOrNull(r.expectedBack) && str(r.fixSummary) && typeof r.notRepeat === 'boolean' && num(r.createdAt),
  events: (r) =>
    str(r.jobId) && num(r.at) && num(r.loggedAt) &&
    (r.type === 'status'
      ? STATUSES.includes(r.status as never) && str(r.garage) && dateOrNull(r.sentOn)
      : r.type === 'reopened'
        ? num(r.returnedAt) && str(r.fixSummary)
        : (r.type === 'note' || r.type === 'log') && str(r.text)),
  categories: (r) => str(r.name) && num(r.order) && typeof r.hidden === 'boolean',
  dayNotes: (r) => isDate(r.id) && str(r.text),
  notes: (r) => str(r.text) && typeof r.pinned === 'boolean' && num(r.createdAt) && num(r.updatedAt),
  catalogue: (r) => [r.name, r.partNo, r.supplier, r.notes].every(str) && Array.isArray(r.models) && r.models.every(str) && num(r.createdAt),
  photos: (r) => str(r.jobId) && str(r.type) && num(r.createdAt) && str(r.data),
  meta: (r) => ['string', 'number', 'boolean'].includes(typeof r.value),
};

/** Checks a backup file completely before anything is replaced. Throws a readable message if it isn't usable. */
export function decodeBackup(text: string): Backup {
  let file: Rec;
  try {
    file = JSON.parse(text) as Rec;
  } catch {
    throw new Error("This file is damaged or isn't a VOR Tracker backup.");
  }
  if (!file || typeof file !== 'object' || file.format !== FORMAT) throw new Error("This isn't a VOR Tracker backup file.");
  if (!num(file.version) || !num(file.createdAt)) throw new Error('This backup is damaged: its header is incomplete.');
  if ((file.version as number) > DATA_VERSION) {
    throw new Error('This backup was made by a newer version of the app. Update the app, then try again.');
  }
  const raw = file.data as Record<string, Rec[]> | undefined;
  const counts = file.counts as Record<string, number> | undefined;
  for (const t of TABLES) {
    if (t === 'notes' && (file.version as number) < 2) continue;
    if (t === 'catalogue' && (file.version as number) < 5) continue;
    const rows = raw?.[t];
    if (!Array.isArray(rows) || rows.length !== counts?.[t]) throw new Error(`This backup is damaged: ${t} are incomplete.`);
  }
  const data = migrate(raw as unknown as Snapshot, file.version as number);
  for (const t of TABLES) {
    const ids = new Set<string>();
    for (const row of data[t] as unknown as Rec[]) {
      if (!row || !str(row.id) || ids.has(row.id as string) || !VALID[t](row)) {
        throw new Error(`This backup is damaged: it has an invalid record in ${t}.`);
      }
      ids.add(row.id as string);
    }
  }
  const vehicles = new Set(data.vehicles.map((v) => v.id));
  const jobs = new Set(data.jobs.map((j) => j.id));
  const plates = data.vehicles.flatMap(regKeys);
  if (new Set(plates).size !== plates.length) {
    throw new Error('This backup is damaged: it has duplicate registrations.');
  }
  if (data.jobs.some((j) => !vehicles.has(j.vehicleId)) || [...data.events, ...data.photos].some((r) => !jobs.has(r.jobId))) {
    throw new Error('This backup is damaged: some records point to vehicles or jobs that are missing.');
  }
  let photos;
  try {
    photos = data.photos.map((p) => ({ ...p, data: fromBase64(p.data as unknown as string) }));
  } catch {
    throw new Error("This backup is damaged: some photos can't be read.");
  }
  return { createdAt: file.createdAt as number, data: { ...data, photos } };
}
