import { regKey } from '../domain/reg';
import { addDays, dateOf } from '../domain/time';
import type { Category, Job, JobEvent, Part, Status, Vehicle } from '../domain/types';
import type { Change } from './storage';

/** Made-up vehicles only. ZZ is not a real registration prefix, so these can't clash with a real fleet. */
export function buildSample(categories: Map<string, Category>, existing: Vehicle[]): Change[] {
  const HOUR = 3_600_000;
  const now = Math.floor(Date.now() / 60_000) * 60_000;
  const ago = (hours: number) => now - hours * HOUR;
  const uid = () => crypto.randomUUID();
  const out: Change[] = [];
  const taken = new Set(existing.map((v) => regKey(v.reg)));

  const vehicle = (reg: string, fleetNo: string, makeModel: string, depot: string): Vehicle => {
    const v: Vehicle = { id: uid(), reg, altReg: '', chassisNo: '', fleetNo, makeModel, depot, notes: '', archivedAt: null, createdAt: now, sample: true };
    if (!taken.has(regKey(reg))) out.push({ table: 'vehicles', put: v });
    return v;
  };
  const job = (v: Vehicle, reason: string, detail: string, off: number, back: number | null, extra: Partial<Job> = {}, steps: [number, Status | string][] = []) => {
    if (taken.has(regKey(v.reg))) return;
    const cat = [...categories.values()].find((c) => c.name === reason) ?? [...categories.values()][0]!;
    const j: Job = {
      id: uid(), vehicleId: v.id, offAt: ago(off), returnedAt: back === null ? null : ago(back),
      faults: [{ id: uid(), categoryId: cat.id, categoryName: cat.name, detail, doneAt: back === null ? null : ago(back) }],
      parts: [], mileage: null, location: '', priority: 'normal', expectedBack: null, fixSummary: '', notRepeat: false,
      createdAt: ago(off), sample: true, ...extra,
    };
    out.push({ table: 'jobs', put: j });
    for (const [h, s] of steps) {
      const base = { id: uid(), jobId: j.id, at: ago(h), loggedAt: ago(h) };
      const e: JobEvent = s === 'parts' || s === 'repair' || s === 'external'
        ? { ...base, type: 'status', status: s, garage: s === 'external' ? 'Example Gearbox Centre' : '', sentOn: s === 'external' ? dateOf(ago(h)) : null }
        : { ...base, type: 'note', text: s };
      out.push({ table: 'events', put: e });
    }
  };
  const today = dateOf(now);
  const part = (name: string, partNo: string, supplier: string, needed: number, ordered: number | null, arrived: number | null): Part => ({
    id: uid(), name, partNo, qty: 1, supplier, neededOn: addDays(today, -needed),
    orderedOn: ordered === null ? null : addDays(today, -ordered), arrivedOn: arrived === null ? null : addDays(today, -arrived),
  });
  const a = vehicle('ZZ19 KVT', 'V101', 'Ford Transit 350', 'North');
  const b = vehicle('ZZ21 HNB', 'V102', 'Mercedes Sprinter 314', 'North');
  const c = vehicle('ZZ68 WRC', 'T201', 'DAF LF 180', 'South');
  const d = vehicle('ZZ70 LMD', 'T202', 'Iveco Eurocargo', 'South');
  const e = vehicle('ZZ22 PXA', 'V103', 'Vauxhall Vivaro', 'North');
  vehicle('ZZ23 GFE', 'V104', 'Ford Transit Custom', 'South');
  vehicle('ZZ18 TJS', 'V105', 'Renault Master', 'North');

  job(a, 'Brakes', 'Front discs below limit', 24 * 40, 24 * 38, { fixSummary: 'Front discs and pads replaced' });
  job(a, 'Brakes', 'Pulling to the left under braking', 24 * 12, null,
    { priority: 'urgent', location: 'Bay 2', mileage: 84210, parts: [part('Nearside front caliper', 'EX-4471', 'Example Motor Factors', 11, 10, null), part('Brake fluid 1L', '', '', 11, null, null)], expectedBack: addDays(today, 3) },
    [[24 * 11, 'Nearside caliper seized'], [24 * 11 - 1, 'parts']]);
  job(c, 'Gearbox', 'Jumping out of 4th', 24 * 19 + 5, null, { location: 'Off site', expectedBack: addDays(today, -2) }, [[24 * 17, 'external']]);
  job(d, 'Electrical', 'Offside headlight out', 5, null, { location: 'Back of yard', parts: [part('Headlight bulb H7', '', 'Example Motor Factors', 0, 0, 0)] }, [[3, 'repair']]);
  job(b, 'Electrical', 'Battery drain overnight', 24 * 15, 24 * 13, { fixSummary: 'Replaced faulty alternator' });
  job(b, 'Electrical', "Won't start", 27, 2, { fixSummary: 'New battery fitted, earth strap cleaned' });
  job(e, 'Tyres', 'Nearside rear cut in sidewall', 24 * 6 + 3, 24 * 6, { fixSummary: 'New tyre fitted' });
  return out;
}
