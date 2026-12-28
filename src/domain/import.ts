import { cleanReg, regKey, regKeys } from './reg';
import type { Vehicle } from './types';

export type Field = 'reg' | 'altReg' | 'chassisNo' | 'fleetNo' | 'makeModel' | 'model' | 'depot' | 'notes';
export const FIELDS: { field: Field; label: string; match: RegExp }[] = [
  { field: 'reg', label: 'Registration', match: /^(vehicle)?(reg|registration|vrm|vrn|numberplate|plate)(no|number|mark)?$/ },
  { field: 'altReg', label: 'Private plate', match: /^(private|cherished|personal)(reg|registration|plate|number)?$|^(altreg|alternativereg)$/ },
  { field: 'chassisNo', label: 'Chassis number', match: /^(chassis|vin|chassisvin|vinchassis)(no|number)?$/ },
  { field: 'fleetNo', label: 'Fleet number', match: /^(fleet|unit|asset|vehicle)(no|number|id|num)$|^fleet$/ },
  { field: 'makeModel', label: 'Make and model', match: /^(make|manufacturer|makemodel|makeandmodel|vehicletype|description|vehicle)$/ },
  { field: 'model', label: 'Model, if in its own column', match: /^model$/ },
  { field: 'depot', label: 'Depot', match: /^(depot|site|location|base|branch|yard)(name)?$/ },
  { field: 'notes', label: 'Notes', match: /^(notes?|comments?|remarks?)$/ },
];
export type Mapping = Record<Field, number | null>;

/** Reads CSV or rows pasted from a spreadsheet (tabs), including quoted cells with commas and line breaks. */
export function parseTable(text: string): string[][] {
  const src = text.replace(/^\uFEFF/, '');
  const first = src.slice(0, /[\r\n]/.exec(src.trimStart())?.index ?? src.length);
  const delimiter = first.includes('\t') ? '\t' : first.split(';').length > first.split(',').length ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  const endCell = () => { row.push(cell.trim()); cell = ''; };
  const endRow = () => { endCell(); if (row.some(Boolean)) rows.push(row); row = []; };
  for (let i = 0; i < src.length; i++) {
    const c = src[i]!;
    if (quoted) {
      if (c !== '"') cell += c;
      else if (src[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"' && cell.trim() === '') { quoted = true; cell = ''; }
    else if (c === delimiter) endCell();
    else if (c === '\n' || c === '\r') { if (c === '\r' && src[i + 1] === '\n') i++; endRow(); }
    else cell += c;
  }
  endRow();
  return rows;
}

const looksLikeReg = (s: string) => /^(?=.*\d)(?=.*[A-Z])[A-Z0-9]{3,8}$/.test(regKey(s));

/** Best guess at which column is which. The user can change any of it. */
export function guessColumns(rows: string[][]): { header: boolean; mapping: Mapping } {
  const mapping: Mapping = { reg: null, altReg: null, chassisNo: null, fleetNo: null, makeModel: null, model: null, depot: null, notes: null };
  const heads = (rows[0] ?? []).map((h) => h.toLowerCase().replace(/[^a-z]/g, ''));
  for (const { field, match } of FIELDS) {
    const i = heads.findIndex((h, n) => match.test(h) && !Object.values(mapping).includes(n));
    if (i >= 0) mapping[field] = i;
  }
  const header = Object.values(mapping).some((v) => v !== null);
  if (mapping.reg === null) {
    const body = rows.slice(header ? 1 : 0, 30);
    const scores = (rows[0] ?? []).map((_, n) => (Object.values(mapping).includes(n) ? 0 : body.filter((r) => looksLikeReg(r[n] ?? '')).length));
    const best = Math.max(0, ...scores);
    if (best > 0) mapping.reg = scores.indexOf(best);
  }
  return { header, mapping };
}

export type Details = Pick<Vehicle, 'altReg' | 'chassisNo' | 'fleetNo' | 'makeModel' | 'depot' | 'notes'>;
const DETAILS: (keyof Details)[] = ['altReg', 'chassisNo', 'fleetNo', 'makeModel', 'depot', 'notes'];
export interface ImportRow {
  line: number;
  reg: string;
  details: Details;
  kind: 'new' | 'exists' | 'repeat' | 'no-reg';
  existing?: Vehicle;
  /** Details in the file that differ from what is saved. Blank cells never count. */
  changes: (keyof Details)[];
  /** A private plate left out because another vehicle has it. */
  clash?: string;
}

export function planImport(rows: string[][], header: boolean, mapping: Mapping, fleet: Vehicle[]): ImportRow[] {
  const byReg = new Map(fleet.flatMap((v) => regKeys(v).map((k) => [k, v] as const)));
  const seen = new Set<string>();
  return rows.slice(header ? 1 : 0).map((r, i) => {
    const get = (f: Field) => (mapping[f] === null ? '' : (r[mapping[f]] ?? '').trim());
    // Lists often show both plates in one cell: AB12 CDE (XYZ 123).
    const both = /^(.+?)\s*\((.+)\)$/.exec(get('reg'));
    const reg = cleanReg(both ? both[1]! : get('reg'));
    let altReg = cleanReg(get('altReg') || (both?.[2] ?? ''));
    const key = regKey(reg);
    const existing = byReg.get(key);
    const altKey = regKey(altReg);
    let clash: string | undefined;
    if (altKey && (altKey === key || seen.has(altKey) || (byReg.has(altKey) && byReg.get(altKey) !== existing))) {
      if (altKey !== key) clash = altReg;
      altReg = '';
    }
    const details = { altReg, chassisNo: regKey(get('chassisNo')), fleetNo: get('fleetNo'), makeModel: [get('makeModel'), get('model')].filter(Boolean).join(' '), depot: get('depot'), notes: get('notes') };
    const kind = !key ? 'no-reg' : seen.has(key) ? 'repeat' : existing ? 'exists' : 'new';
    seen.add(key);
    if (altReg) seen.add(regKey(altReg));
    return {
      line: i + (header ? 2 : 1), reg, details, kind, existing, clash,
      changes: kind === 'exists' ? DETAILS.filter((d) => details[d] && details[d] !== existing![d]) : [],
    };
  });
}

export type Existing = 'keep' | 'fill' | 'replace';
/** What a vehicle already in the fleet would become. Null means it stays exactly as it is. */
export function mergeExisting(row: ImportRow, how: Existing): Vehicle | null {
  if (row.kind !== 'exists' || how === 'keep') return null;
  const use = row.changes.filter((c) => how === 'replace' || !row.existing![c]);
  if (!use.length) return null;
  const next: Vehicle = { ...row.existing!, ...Object.fromEntries(use.map((c) => [c, row.details[c]])) };
  // A plate kept in Notes until now has a proper place, so don't show it twice.
  if (use.includes('altReg') && regKey(next.notes) === regKey(next.altReg)) next.notes = '';
  return next;
}
