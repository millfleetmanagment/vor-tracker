import type { CatalogueItem } from './types';

/** For comparing part numbers and models: ignores capitals, spaces and punctuation. */
const plain = (s: string): string => s.toUpperCase().replace(/[^A-Z0-9]/g, '');
export const sameModel = (a: string, b: string): boolean => plain(a) === plain(b);
/** No models listed means it fits anything. */
export const fits = (item: CatalogueItem, model: string): boolean => !item.models.length || item.models.some((m) => sameModel(m, model));
export const fitsText = (item: CatalogueItem): string => (item.models.length ? item.models.join(', ') : 'Any vehicle');

export function findByPartNo(items: CatalogueItem[], partNo: string): CatalogueItem | undefined {
  const key = plain(partNo);
  return key ? items.find((i) => plain(i.partNo) === key) : undefined;
}

/** Every word must appear somewhere, in any order. Part numbers match with or without spaces and dashes. */
export function searchCatalogue(items: CatalogueItem[], query: string): CatalogueItem[] {
  const words = query.toUpperCase().split(/\s+/).filter(Boolean);
  const number = plain(query);
  return items.filter((i) => {
    const text = [i.name, i.partNo, i.supplier, i.notes].join(' ').toUpperCase();
    return words.every((w) => text.includes(w)) || (number !== '' && plain(i.partNo).includes(number));
  });
}

/** Distinct makes and models, each with how many vehicles have it. */
export function modelsIn(vehicles: { makeModel: string; archivedAt: number | null }[], items: CatalogueItem[]): { model: string; vehicles: number }[] {
  const found = new Map<string, { model: string; vehicles: number }>();
  const add = (model: string, n: number) => {
    const key = plain(model);
    if (!key) return;
    const old = found.get(key);
    if (old) old.vehicles += n;
    else found.set(key, { model, vehicles: n });
  };
  for (const v of vehicles) if (!v.archivedAt) add(v.makeModel, 1);
  // Models no longer in the fleet stay selectable while a part still lists them.
  for (const i of items) for (const m of i.models) add(m, 0);
  return [...found.values()].sort((a, b) => a.model.localeCompare(b.model));
}
