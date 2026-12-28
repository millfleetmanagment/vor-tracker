import { batch, computed, signal } from '@preact/signals';
import { DATA_VERSION, migrate } from '../domain/backup';
import { sortEvents } from '../domain/jobs';
import { DEFAULT_CATEGORIES, type JobEvent, type Photo, type Snapshot, type TableName, type Tables } from '../domain/types';
import { drafts } from './drafts';
import type { Change, Storage } from './storage';

type MemoryTable = Exclude<TableName, 'photos'>;
type Memory = { [T in MemoryTable]: Map<string, Tables[T]> };
const empty = (): Memory => ({
  vehicles: new Map(), jobs: new Map(), events: new Map(), categories: new Map(), dayNotes: new Map(), notes: new Map(), catalogue: new Map(), meta: new Map(),
});

export const db = signal<Memory>(empty());
/** Goes up whenever saved photos may have changed. */
export const photosChanged = signal(0);
export const toast = signal<{ text: string; undo?: Change[]; error?: boolean; key: number } | null>(null);
/** Ticks so durations and "today" stay right while the app is open. */
export const now = signal(Date.now());

export const vehicles = computed(() => [...db.value.vehicles.values()].sort((a, b) => a.reg.localeCompare(b.reg)));
export const jobs = computed(() => [...db.value.jobs.values()]);
export const openJobs = computed(() => jobs.value.filter((j) => j.returnedAt === null));
export const openJobByVehicle = computed(() => new Map(openJobs.value.map((j) => [j.vehicleId, j])));
export const categories = computed(() => [...db.value.categories.values()].sort((a, b) => a.order - b.order));
const eventsByJob = computed(() => {
  const map = new Map<string, JobEvent[]>();
  for (const e of sortEvents([...db.value.events.values()])) map.set(e.jobId, [...(map.get(e.jobId) ?? []), e]);
  return map;
});
/** Pinned first, then most recently changed. */
export const notes = computed(() => [...db.value.notes.values()].sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt - a.updatedAt));
export const catalogue = computed(() => [...db.value.catalogue.values()].sort((a, b) => a.name.localeCompare(b.name) || a.partNo.localeCompare(b.partNo)));
export const eventsFor = (jobId: string): JobEvent[] => eventsByJob.value.get(jobId) ?? [];
export const lookup = { vehicle: (id: string) => db.value.vehicles.get(id), events: eventsFor };
export const metaNumber = (id: string): number | null => {
  const v = db.value.meta.get(id)?.value;
  return typeof v === 'number' ? v : null;
};

let storage: Storage;
const channel = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('vor-tracker');

export async function init(s: Storage): Promise<void> {
  storage = s;
  await reload();
  const version = metaNumber('dataVersion');
  if (version === null) {
    // First run: set up the starting reasons. Fixed ids stop two open tabs creating doubles.
    await commit([
      ...DEFAULT_CATEGORIES.map((name, order): Change => ({
        table: 'categories', put: { id: `default-${order}`, name, order, hidden: false },
      })),
      { table: 'meta', put: { id: 'dataVersion', value: DATA_VERSION } },
    ]);
  } else if (version !== DATA_VERSION) {
    const upgraded = migrate({ ...(await storage.load()), photos: await storage.loadPhotos() }, version);
    await storage.replaceAll({ ...upgraded, meta: withVersion(upgraded.meta) });
    await reload();
  }
  // Clear out photos from VORs that were started but never saved, or undone.
  const orphans = (await storage.photoOwners()).filter((p) => !db.value.jobs.has(p.jobId) && !drafts.mention(p.jobId));
  if (orphans.length) await storage.apply(orphans.map((p) => ({ table: 'photos', del: p.id })));
  if (channel) channel.onmessage = () => void reload();
}

const withVersion = (meta: Snapshot['meta']): Snapshot['meta'] => [
  ...meta.filter((m) => m.id !== 'dataVersion'),
  { id: 'dataVersion', value: DATA_VERSION },
];

async function reload(): Promise<void> {
  const s = await storage.load();
  const next = empty();
  for (const t of Object.keys(next) as MemoryTable[]) {
    (next as Record<string, Map<string, unknown>>)[t] = new Map(s[t].map((r) => [r.id, r]));
  }
  batch(() => {
    db.value = next;
    photosChanged.value++;
  });
}

/**
 * Saves changes, then updates the screen. With `message`, shows a toast with Undo.
 * Any other save clears an old Undo, so Undo can never overwrite newer work.
 */
export async function commit(changes: Change[], message?: string): Promise<boolean> {
  const before = db.value;
  const inverse: Change[] = [];
  for (const c of changes) {
    if (c.table === 'photos') {
      const photo = await storage.photo('put' in c ? c.put.id : c.del);
      if (photo) inverse.unshift({ table: 'photos', put: photo });
      else if ('put' in c) inverse.unshift({ table: 'photos', del: c.put.id });
      continue;
    }
    const id = 'put' in c ? c.put.id : c.del;
    const old = before[c.table].get(id);
    inverse.unshift((old ? { table: c.table, put: old } : { table: c.table, del: id }) as Change);
  }
  try {
    await storage.apply(changes);
  } catch (err) {
    console.error(err);
    toast.value = { text: 'Not saved. Your phone may be out of storage. Your typing is kept, so try again.', error: true, key: Date.now() };
    return false;
  }
  const next = { ...db.value };
  for (const t of new Set(changes.map((c) => c.table))) {
    if (t !== 'photos') (next as Record<string, unknown>)[t] = new Map(next[t] as Map<string, unknown>);
  }
  for (const c of changes) {
    if (c.table === 'photos') continue;
    const map = next[c.table] as Map<string, unknown>;
    if ('put' in c) map.set(c.put.id, c.put);
    else map.delete(c.del);
  }
  batch(() => {
    now.value = Date.now();
    db.value = next;
    if (changes.some((c) => c.table === 'photos')) photosChanged.value++;
    toast.value = message ? { text: message, undo: inverse, key: Date.now() } : null;
  });
  channel?.postMessage('changed');
  return true;
}

export async function undo(): Promise<void> {
  const changes = toast.value?.undo;
  if (changes && (await commit(changes))) toast.value = { text: 'Undone', key: Date.now() };
}

export const photosFor = async (jobId: string): Promise<Photo[]> => (await storage.photosFor(jobId)).sort((a, b) => a.createdAt - b.createdAt);
export const photoOwners = () => storage.photoOwners();
export const exportAll = async (): Promise<Snapshot> => ({ ...(await storage.load()), photos: await storage.loadPhotos() });

export async function restoreAll(data: Snapshot, backupDate: number): Promise<void> {
  await storage.replaceAll({
    ...data,
    meta: [...withVersion(data.meta).filter((m) => m.id !== 'lastBackupAt'), { id: 'lastBackupAt', value: backupDate }],
  });
  drafts.clearAll();
  toast.value = null;
  await reload();
  channel?.postMessage('changed');
}
