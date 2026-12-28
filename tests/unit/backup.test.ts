import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { openStorage } from '../../src/data/idb';
import { decodeBackup, encodeBackup } from '../../src/domain/backup';
import type { Snapshot } from '../../src/domain/types';

const sample = (): Snapshot => ({
  vehicles: [{ id: 'v1', reg: 'ZZ12 ABC', altReg: '', chassisNo: '', fleetNo: '1', makeModel: 'Van', depot: 'A', notes: '', archivedAt: null, createdAt: 1 }],
  jobs: [{
    id: 'j1', vehicleId: 'v1', offAt: 10, returnedAt: null, parts: [{ id: 'pt1', name: 'Shells', partNo: 'X1', qty: 2, supplier: 'S', neededOn: '2026-12-28', orderedOn: null, arrivedOn: null }], mileage: 5, location: '', priority: 'normal', expectedBack: '2026-12-30', fixSummary: '',
    notRepeat: false, createdAt: 1, faults: [{ id: 'f1', categoryId: 'c1', categoryName: 'Engine', detail: 'Knock', doneAt: null }],
  }],
  events: [{ id: 'e1', jobId: 'j1', at: 12, loggedAt: 12, type: 'note', text: 'Bottom end' }],
  categories: [{ id: 'c1', name: 'Engine', order: 0, hidden: false }],
  dayNotes: [{ id: '2026-12-28', text: 'Quiet' }],
  notes: [{ id: 'n1', text: 'Torque', pinned: true, createdAt: 1, updatedAt: 2 }],
  catalogue: [{ id: 'k1', name: 'Shells', partNo: 'X1', supplier: 'S', notes: '', models: ['Van'], createdAt: 1 }],
  photos: [{ id: 'p1', jobId: 'j1', type: 'image/jpeg', createdAt: 12, data: Uint8Array.from({ length: 70_000 }, (_, i) => i % 256).buffer }],
  meta: [{ id: 'dataVersion', value: 1 }],
});

describe('backup file', () => {
  it('restores everything, photos byte for byte', async () => {
    const db = await openStorage(() => {}, 'restore');
    const { data, createdAt } = decodeBackup(encodeBackup(sample(), 99).join(''));
    await db.replaceAll(data);
    expect(createdAt).toBe(99);
    const loaded = { ...(await db.load()), photos: await db.loadPhotos() };
    expect(loaded).toEqual(sample());
    expect(new Uint8Array(loaded.photos[0]!.data)).toEqual(new Uint8Array(sample().photos[0]!.data));
  });
  it('still restores a Stage 1 backup, which had no notes', () => {
    const f = JSON.parse(encodeBackup(sample(), 99).join(''));
    f.version = 1;
    delete f.data.notes;
    delete f.data.jobs[0].parts;
    delete f.data.vehicles[0].altReg;
    delete f.data.vehicles[0].chassisNo;
    delete f.counts.notes;
    delete f.data.catalogue;
    delete f.counts.catalogue;
    const { data } = decodeBackup(JSON.stringify(f));
    expect(data).toEqual({ ...sample(), notes: [], catalogue: [], jobs: [{ ...sample().jobs[0], parts: [] }] });
  });
  const broken = (change: (f: any) => void) => {
    const f = JSON.parse(encodeBackup(sample(), 99).join(''));
    change(f);
    return () => decodeBackup(JSON.stringify(f));
  };
  it('refuses damaged, foreign or newer files', () => {
    expect(() => decodeBackup(encodeBackup(sample(), 99).join('').slice(0, -20))).toThrow(/damaged/);
    expect(() => decodeBackup('{"a":1}')).toThrow(/isn't a VOR Tracker/);
    expect(() => decodeBackup('null')).toThrow(/isn't a VOR Tracker/);
    expect(broken((f) => { f.version = 99; })).toThrow(/newer version/);
    expect(broken((f) => { f.data.jobs = []; })).toThrow(/incomplete/);
    expect(broken((f) => { f.data.vehicles[0].id = 'other'; })).toThrow(/missing/);
    expect(broken((f) => { f.data.jobs[0].offAt = 'yesterday'; })).toThrow(/invalid record in jobs/);
    expect(broken((f) => { f.data.photos[0].data = '***'; })).toThrow(/photos/);
  });
});

it('keeps the old data if a replace fails part way', async () => {
  const db = await openStorage(() => {}, 'atomic');
  await db.replaceAll(sample());
  const bad = sample();
  bad.photos = [{ id: 'p2', data: () => {} } as never];
  await expect(db.replaceAll({ ...bad, vehicles: [] })).rejects.toBeTruthy();
  expect((await db.load()).vehicles).toHaveLength(1);
});
