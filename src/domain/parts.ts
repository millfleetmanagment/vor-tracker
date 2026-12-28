import type { Job, Part, PartStage } from './types';

export const STAGE_LABEL: Record<PartStage, string> = { needed: 'Needed', ordered: 'Ordered', arrived: 'Arrived' };
export const partStage = (p: Part): PartStage => (p.arrivedOn ? 'arrived' : p.orderedOn ? 'ordered' : 'needed');
export const outstanding = (job: Job): Part[] => job.parts.filter((p) => !p.arrivedOn);
/** Every part has arrived, so the job can go ahead. */
export const readyToFit = (job: Job): boolean => job.returnedAt === null && job.parts.length > 0 && outstanding(job).length === 0;
export const partLabel = (p: Part): string => `${p.qty > 1 ? `${p.qty} x ` : ''}${p.name}${p.partNo ? ` (${p.partNo})` : ''}`;

export function checkPart(p: Part, today: string): string | null {
  if (!p.name) return 'Enter the part name.';
  if (!Number.isInteger(p.qty) || p.qty < 1 || p.qty > 9999) return 'Quantity must be a whole number, 1 or more.';
  const dates = [p.neededOn, p.orderedOn, p.arrivedOn].filter((d): d is string => d !== null);
  if (dates.some((d) => d > today)) return "Part dates can't be in the future.";
  if (dates.some((d, i) => i > 0 && d < dates[i - 1]!)) return 'The dates are out of order: needed, then ordered, then arrived.';
  return null;
}
