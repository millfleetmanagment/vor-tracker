import type { Vehicle } from './types';

/** Stored form: capitals, single spaces. */
export const cleanReg = (s: string): string => s.toUpperCase().replace(/\s+/g, ' ').trim();
/** Comparison form: capitals, no spaces or dashes. */
export const regKey = (s: string): string => s.toUpperCase().replace(/[\s-]+/g, '');

export const findByReg = (vehicles: Vehicle[], reg: string): Vehicle | undefined => {
  const key = regKey(reg);
  return key ? vehicles.find((v) => regKey(v.reg) === key) : undefined;
};

/** Reg endings rank first, so the last 3 characters find the vehicle. */
export function searchVehicles(vehicles: Vehicle[], query: string): Vehicle[] {
  const key = regKey(query);
  if (!key) return [];
  const words = query.trim().toUpperCase();
  const rank = (v: Vehicle): number => {
    const reg = regKey(v.reg);
    if (reg === key) return 0;
    if (reg.endsWith(key)) return 1;
    if (reg.includes(key)) return 2;
    if (regKey(v.fleetNo).includes(key)) return 3;
    if (v.makeModel.toUpperCase().includes(words)) return 4;
    return 9;
  };
  return vehicles
    .map((v) => ({ v, r: rank(v) + (v.archivedAt ? 0.5 : 0) }))
    .filter((x) => x.r < 9)
    .sort((a, b) => a.r - b.r || a.v.reg.localeCompare(b.v.reg))
    .map((x) => x.v);
}
