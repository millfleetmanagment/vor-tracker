/** Timestamps are epoch milliseconds. Calendar dates are 'YYYY-MM-DD' in Europe/London. */
export type Status = 'diagnosis' | 'parts' | 'repair' | 'external';
export type Priority = 'normal' | 'urgent';

export interface Vehicle {
  id: string;
  reg: string;
  /** A private plate the vehicle also carries. Either one finds it. Empty if none. */
  altReg: string;
  /** Chassis number (VIN), for looking up parts. Empty if not known. */
  chassisNo: string;
  fleetNo: string;
  makeModel: string;
  depot: string;
  notes: string;
  archivedAt: number | null;
  createdAt: number;
  sample?: boolean;
}

export interface Fault {
  id: string;
  categoryId: string;
  /** Name at the time of logging, so renaming a category never alters old records. */
  categoryName: string;
  detail: string;
  doneAt: number | null;
}

export type PartStage = 'needed' | 'ordered' | 'arrived';
export interface Part {
  id: string;
  name: string;
  partNo: string;
  qty: number;
  supplier: string;
  /** Dates also say what stage it's at. A part already in stock can arrive without being ordered. */
  neededOn: string;
  orderedOn: string | null;
  arrivedOn: string | null;
}

export interface Job {
  id: string;
  vehicleId: string;
  offAt: number;
  returnedAt: number | null;
  /** The first fault is the main reason. */
  faults: Fault[];
  parts: Part[];
  mileage: number | null;
  location: string;
  priority: Priority;
  expectedBack: string | null;
  fixSummary: string;
  notRepeat: boolean;
  createdAt: number;
  sample?: boolean;
}

interface EventBase {
  id: string;
  jobId: string;
  /** When it happened (can be backdated). */
  at: number;
  /** When it was entered. */
  loggedAt: number;
}
export interface StatusEvent extends EventBase {
  type: 'status';
  status: Status;
  garage: string;
  sentOn: string | null;
}
export interface NoteEvent extends EventBase {
  type: 'note';
  text: string;
}
export interface ReopenedEvent extends EventBase {
  type: 'reopened';
  returnedAt: number;
  fixSummary: string;
}
/** Automatic entries: faults added or ticked, details edited. */
export interface LogEvent extends EventBase {
  type: 'log';
  text: string;
}
export type JobEvent = StatusEvent | NoteEvent | ReopenedEvent | LogEvent;

export interface Category {
  id: string;
  name: string;
  order: number;
  hidden: boolean;
}
export interface DayNote {
  /** The date itself. */
  id: string;
  text: string;
}
/** General notes, not tied to a job. The first line is the title. */
export interface Note {
  id: string;
  text: string;
  /** Pinned notes also show on the Dashboard. */
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}
/** A part number worth keeping. Adding one to a VOR copies it, so later edits never alter old records. */
export interface CatalogueItem {
  id: string;
  name: string;
  partNo: string;
  supplier: string;
  notes: string;
  /** Makes and models it fits. Empty means any vehicle. */
  models: string[];
  createdAt: number;
}
export interface Photo {
  id: string;
  jobId: string;
  type: string;
  createdAt: number;
  data: ArrayBuffer;
}
export interface Meta {
  id: string;
  value: number | string | boolean;
}

export interface Tables {
  vehicles: Vehicle;
  jobs: Job;
  events: JobEvent;
  categories: Category;
  dayNotes: DayNote;
  notes: Note;
  catalogue: CatalogueItem;
  photos: Photo;
  meta: Meta;
}
export type TableName = keyof Tables;
export type Snapshot = { [T in TableName]: Tables[T][] };

export const STATUS_LABEL: Record<Status, string> = {
  diagnosis: 'Awaiting diagnosis',
  parts: 'Awaiting parts',
  repair: 'In repair',
  external: 'At external garage',
};
export const STATUSES = Object.keys(STATUS_LABEL) as Status[];

export const DEFAULT_CATEGORIES = [
  'Engine', 'Gearbox', 'Brakes', 'Electrical', 'Tyres', 'Suspension/Steering', 'Bodywork', 'MOT/Inspection', 'Other',
];
