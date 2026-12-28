import type { Vehicle } from './types';

/** Stored form: capitals, single spaces. */
export const cleanReg = (s: string): string => s.toUpperCase().replace(/\s+/g, ' ').trim();
/** Comparison form: capitals, no spaces or dashes. */
export const regKey = (s: string): string => s.toUpperCase().replace(/[\s-]+/g, '');

/** Both plates, in comparison form. */
export const regKeys = (v: Pick<Vehicle, 'reg' | 'altReg'>): string[] => [v.reg, v.altReg].map(regKey).filter(Boolean);

export const findByReg = (vehicles: Vehicle[], reg: string): Vehicle | undefined => {
  const key = regKey(reg);
  return key ? vehicles.find((v) => regKeys(v).includes(key)) : undefined;
};

/** Reg endings rank first, so the last 3 characters find the vehicle. */
export function searchVehicles(vehicles: Vehicle[], query: string): Vehicle[] {
  const key = regKey(query);
  if (!key) return [];
  const words = query.trim().toUpperCase();
  const rank = (v: Vehicle): number => {
    const regs = regKeys(v);
    if (regs.includes(key)) return 0;
    if (regs.some((r) => r.endsWith(key))) return 1;
    if (regs.some((r) => r.includes(key))) return 2;
    if (regKey(v.fleetNo).includes(key)) return 3;
    if (v.makeModel.toUpperCase().includes(words)) return 4;
    // Only longer searches, so the last 3 of a reg never brings up a chassis number.
    if (key.length >= 5 && v.chassisNo.includes(key)) return 5;
    if (v.notes.toUpperCase().includes(words)) return 5;
    return 9;
  };
  return vehicles
    .map((v) => ({ v, r: rank(v) + (v.archivedAt ? 0.5 : 0) }))
    .filter((x) => x.r < 9)
    .sort((a, b) => a.r - b.r || a.v.reg.localeCompare(b.v.reg))
    .map((x) => x.v);
}
