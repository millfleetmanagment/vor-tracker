import type { Photo, Snapshot, TableName, Tables } from '../domain/types';

export type Change = { [T in TableName]: { table: T; put: Tables[T] } | { table: T; del: string } }[TableName];

/**
 * Everything the app needs from a database. The rest of the app only knows this
 * interface, so a shared server database can replace IndexedDB later.
 */
export interface Storage {
  /** Everything except photos, which are loaded only when needed. */
  load(): Promise<Omit<Snapshot, 'photos'>>;
  loadPhotos(): Promise<Photo[]>;
  photosFor(jobId: string): Promise<Photo[]>;
  photo(id: string): Promise<Photo | undefined>;
  /** Which job each photo belongs to, without loading the pictures. */
  photoOwners(): Promise<{ id: string; jobId: string }[]>;
  /** All changes are saved, or none are. */
  apply(changes: Change[]): Promise<void>;
  /** Replaces all data in one step. If it fails, the old data is untouched. */
  replaceAll(data: Snapshot): Promise<void>;
}
