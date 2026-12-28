import { openDB, unwrap, type IDBPDatabase } from 'idb';
import { TABLES } from '../domain/backup';
import type { Snapshot, TableName } from '../domain/types';
import type { Change, Storage } from './storage';

const SCHEMA_VERSION = 4;

/** Runs writes as one transaction. If anything at all goes wrong, every write is rolled back. */
async function atomic(db: IDBPDatabase, tables: TableName[], write: (tx: IDBTransaction) => void): Promise<void> {
  const tx = unwrap(db).transaction(tables, 'readwrite', { durability: 'strict' });
  const done = new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onabort = () => reject(tx.error ?? new Error('Save was rolled back'));
  });
  try {
    write(tx);
  } catch (err) {
    done.catch(() => {});
    tx.abort();
    throw err;
  }
  return done;
}

export async function openStorage(onBlockedByUpdate: () => void, name = 'vor-tracker'): Promise<Storage> {
  const db: IDBPDatabase = await openDB(name, SCHEMA_VERSION, {
    // Upgrades only ever add to what is there. Never delete or recreate a store here.
    upgrade(d, oldVersion, _new, tx) {
      if (oldVersion < 1) {
        for (const t of ['vehicles', 'jobs', 'events', 'categories', 'dayNotes', 'photos', 'meta']) d.createObjectStore(t, { keyPath: 'id' });
      }
      if (oldVersion < 2) d.createObjectStore('notes', { keyPath: 'id' });
      if (oldVersion < 3) tx.objectStore('photos').createIndex('jobId', 'jobId');
      if (oldVersion < 4) d.createObjectStore('catalogue', { keyPath: 'id' });
    },
    blocking() {
      db.close();
      onBlockedByUpdate();
    },
  });

  return {
    async load() {
      const tx = db.transaction(TABLES);
      const get = (t: TableName) => tx.objectStore(t).getAll();
      const [vehicles, jobs, events, categories, dayNotes, notes, catalogue, meta] = await Promise.all(
        (['vehicles', 'jobs', 'events', 'categories', 'dayNotes', 'notes', 'catalogue', 'meta'] as TableName[]).map(get),
      );
      return { vehicles, jobs, events, categories, dayNotes, notes, catalogue, meta } as Omit<Snapshot, 'photos'>;
    },
    loadPhotos: () => db.getAll('photos'),
    photosFor: (jobId) => db.getAllFromIndex('photos', 'jobId', jobId),
    photo: (id) => db.get('photos', id),
    async photoOwners() {
      const out: { id: string; jobId: string }[] = [];
      let cursor = await db.transaction('photos').store.index('jobId').openKeyCursor();
      while (cursor) {
        out.push({ id: String(cursor.primaryKey), jobId: String(cursor.key) });
        cursor = await cursor.continue();
      }
      return out;
    },
    apply: (changes: Change[]) =>
      changes.length
        ? atomic(db, [...new Set(changes.map((c) => c.table))], (tx) => {
            for (const c of changes) {
              if ('put' in c) tx.objectStore(c.table).put(c.put);
              else tx.objectStore(c.table).delete(c.del);
            }
          })
        : Promise.resolve(),
    replaceAll: (data: Snapshot) =>
      atomic(db, TABLES, (tx) => {
        for (const t of TABLES) {
          tx.objectStore(t).clear();
          for (const row of data[t]) tx.objectStore(t).put(row);
        }
      }),
  };
}
