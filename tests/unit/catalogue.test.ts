import { expect, it } from 'vitest';
import { findByPartNo, fits, modelsIn, searchCatalogue } from '../../src/domain/catalogue';

const item = (id: string, name: string, partNo: string, models: string[] = []) => ({ id, name, partNo, supplier: '', notes: '', models, createdAt: 0 });
const pads = item('1', 'Front brake pads', 'EX-44 71', ['Test Coach 3']);
const belt = item('2', 'Fan belt', 'EX9000');

it('matches part numbers whatever the spacing, dashes or capitals', () => {
  expect(findByPartNo([pads, belt], 'ex4471')).toBe(pads);
  expect(findByPartNo([pads], '-')).toBeUndefined();
  expect(searchCatalogue([pads, belt], '4471')).toEqual([pads]);
  expect(searchCatalogue([pads, belt], 'pads front')).toEqual([pads]);
  expect(searchCatalogue([pads, belt], '')).toHaveLength(2);
});
it('keeps similar models apart, and treats no models as fitting anything', () => {
  expect(fits(pads, 'test coach  3')).toBe(true);
  expect(fits(pads, 'Test Coach 3A')).toBe(false);
  expect(fits(belt, 'Test Coach 3A')).toBe(true);
});
it('lists fleet models once, plus any only the catalogue mentions', () => {
  const v = (makeModel: string, archivedAt: number | null = null) => ({ makeModel, archivedAt });
  expect(modelsIn([v('Bus A'), v('bus a'), v(''), v('Gone', 1)], [pads])).toEqual([{ model: 'Bus A', vehicles: 2 }, { model: 'Test Coach 3', vehicles: 0 }]);
});
