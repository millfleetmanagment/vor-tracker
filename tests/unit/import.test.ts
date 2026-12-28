import { describe, expect, it } from 'vitest';
import { guessColumns, mergeExisting, parseTable, planImport } from '../../src/domain/import';
import { checkPart, outstanding, partStage, readyToFit } from '../../src/domain/parts';
import { findByReg, searchVehicles } from '../../src/domain/reg';
import type { Job, Part, Vehicle } from '../../src/domain/types';

const fleet: Vehicle[] = [{ id: '1', reg: 'ZZ12 ABC', altReg: '', chassisNo: '', fleetNo: 'V1', makeModel: '', depot: 'North', notes: '', archivedAt: null, createdAt: 0 }];

describe('import', () => {
  it('reads CSV with quotes, semicolons and pasted tabs', () => {
    expect(parseTable('\uFEFFReg,Note\r\nAB1,"a, ""b""\nc"\r\n\r\n')).toEqual([['Reg', 'Note'], ['AB1', 'a, "b"\nc']]);
    expect(parseTable('a;b\n1;2')).toEqual([['a', 'b'], ['1', '2']]);
    expect(parseTable('ZZ12 ABC\tV1\t\nZZ13 ABC\tV2, x\t')).toEqual([['ZZ12 ABC', 'V1', ''], ['ZZ13 ABC', 'V2, x', '']]);
    expect(parseTable('')).toEqual([]);
  });
  it('matches columns from headings, or finds the reg without them', () => {
    const a = guessColumns(parseTable('Fleet No.,Reg No,Make,Model,Depot\n1,ZZ12ABC,Ford,Transit,N'));
    expect(a).toEqual({ header: true, mapping: { altReg: null, chassisNo: null, fleetNo: 0, reg: 1, makeModel: 2, model: 3, depot: 4, notes: null } });
    const b = guessColumns(parseTable('Ford,ZZ12 ABC\nDAF,ZZ13 ABC'));
    expect([b.header, b.mapping.reg]).toEqual([false, 1]);
  });
  const rows = parseTable('Reg,Make,Depot\nzz12abc,Ford,South\nZZ13 ABC,DAF,\nzz13abc,DAF,\n,Iveco,\n');
  const { header, mapping } = guessColumns(rows);
  const plan = planImport(rows, header, mapping, fleet);
  it('spots new, existing, repeated and missing regs', () => {
    expect(plan.map((r) => r.kind)).toEqual(['exists', 'new', 'repeat', 'no-reg']);
    expect(plan[0]!.changes).toEqual(['makeModel', 'depot']);
  });
  it('never changes an existing vehicle unless told to', () => {
    expect(mergeExisting(plan[0]!, 'keep')).toBeNull();
    expect(mergeExisting(plan[0]!, 'fill')).toEqual({ ...fleet[0], makeModel: 'Ford' });
    expect(mergeExisting(plan[0]!, 'replace')).toEqual({ ...fleet[0], makeModel: 'Ford', depot: 'South' });
    expect(mergeExisting(plan[1]!, 'replace')).toBeNull();
  });
});

describe('private plates', () => {
  const v = { ...fleet[0]!, id: '2', reg: 'ZZ18 AAA', altReg: 'QQ 702' };
  const plan = (text: string, saved: Vehicle[] = []) => { const r = parseTable(text); const g = guessColumns(r); return planImport(r, g.header, g.mapping, saved); };
  it('finds a vehicle by either plate, or by its notes', () => {
    expect(findByReg([v], 'qq702')).toBe(v);
    expect(searchVehicles([v], '702')).toEqual([v]);
    expect(searchVehicles([{ ...v, notes: 'Tail lift' }], 'tail lift')).toHaveLength(1);
  });
  it('splits both plates out of one cell or reads their own column', () => {
    expect(plan('Fleet,Registration\n1,ZZ18 AAA (QQ 702)')[0]).toMatchObject({ reg: 'ZZ18 AAA', kind: 'new', details: { altReg: 'QQ 702' } });
    expect(plan('Reg,Private plate\nZZ18 AAA,qq 702')[0]!.details.altReg).toBe('QQ 702');
  });
  it('fills in the plate and tidies it out of Notes, but keeps other notes', () => {
    const [row] = plan('Reg,Private plate\nZZ18 AAA,QQ 702', [{ ...v, altReg: '', notes: 'QQ 702' }]);
    expect(mergeExisting(row!, 'fill')).toMatchObject({ altReg: 'QQ 702', notes: '' });
    const [other] = plan('Reg,Private plate\nZZ18 AAA,QQ 702', [{ ...v, altReg: '', notes: 'Tail lift' }]);
    expect(mergeExisting(other!, 'fill')).toMatchObject({ altReg: 'QQ 702', notes: 'Tail lift' });
  });
  it('reads chassis numbers, and finds them only from longer searches', () => {
    expect(plan('Reg,Chassis No\nZZ18 AAA,zz9k4x2 0001234567')[0]!.details.chassisNo).toBe('ZZ9K4X20001234567');
    expect(plan('Reg,VIN\nZZ18 AAA,1234567')[0]!.details.chassisNo).toBe('1234567');
    const c = { ...v, chassisNo: 'ZZ9K4X20001234567' };
    expect(searchVehicles([c], '34567')).toEqual([c]);
    expect(searchVehicles([c], '567')).toEqual([]);
  });
  it('never gives one plate to two vehicles', () => {
    expect(plan('Reg,Private plate\nZZ19 BBB,QQ 702', [v])[0]).toMatchObject({ kind: 'new', clash: 'QQ 702', details: { altReg: '' } });
    expect(plan('Reg\nQQ 702', [v])[0]!.kind).toBe('exists');
  });
});

describe('parts', () => {
  const part = (o: string | null, a: string | null): Part => ({ id: 'p', name: 'Pads', partNo: '', qty: 1, supplier: '', neededOn: '2026-12-01', orderedOn: o, arrivedOn: a });
  const job = (...parts: Part[]) => ({ returnedAt: null, parts }) as unknown as Job;
  it('is ready to fit only when every part has arrived', () => {
    const here = part('2026-12-02', '2026-12-03');
    expect([part(null, null), part('2026-12-02', null), here].map(partStage)).toEqual(['needed', 'ordered', 'arrived']);
    expect(readyToFit(job())).toBe(false);
    expect(readyToFit(job(here, part('2026-12-02', null)))).toBe(false);
    expect(readyToFit(job(here, part(null, '2026-12-02')))).toBe(true);
    expect(outstanding(job(here, part(null, null)))).toHaveLength(1);
  });
  it('checks quantity and date order', () => {
    expect(checkPart(part('2026-12-02', '2026-12-01'), '2026-12-28')).toMatch(/order/);
    expect(checkPart(part('2026-12-29', null), '2026-12-28')).toMatch(/future/);
    expect(checkPart({ ...part(null, null), qty: NaN }, '2026-12-28')).toMatch(/Quantity/);
    expect(checkPart(part(null, '2026-12-28'), '2026-12-28')).toBeNull();
  });
});
