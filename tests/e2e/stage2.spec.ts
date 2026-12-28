import { expect, test, type Page } from '@playwright/test';
import { addDays, dateOf } from '../../src/domain/time';
import { btn, logNew, saved } from './helpers';

const today = () => dateOf(Date.now());
const yesterday = () => addDays(today(), -1);
const sums = (p: Page) => p.locator('.sum b').allTextContents();

test("entering yesterday's VOR today updates yesterday's log", async ({ page }) => {
  await page.goto('/#/daily');
  await expect.poll(() => sums(page)).toEqual(['0', '+0', '−0', '0']);
  await btn(page, 'Previous day').click();
  await expect(page.getByText('Yesterday')).toBeVisible();
  await btn(page, 'Add a VOR to this day').click();
  await expect(page.getByLabel('Off road from')).toHaveValue(`${yesterday()}T08:00`);
  await page.getByLabel('Vehicle').fill('ZZ12 ABC');
  await btn(page, /^Add ZZ12/).click();
  await btn(page, 'Brakes').click();
  await btn(page, 'Save VOR').click();
  await expect(saved(page)).toContainText('logged as VOR');
  await btn(page, 'Back').click();
  await expect.poll(() => sums(page)).toEqual(['0', '+1', '−0', '1']);
  await btn(page, 'Next day').click();
  await expect.poll(() => sums(page)).toEqual(['1', '+0', '−0', '1']);

  await page.goto('/#/calendar');
  await page.goto(`/#/calendar?m=${yesterday().slice(0, 7)}`);
  await page.getByRole('button', { name: /: 1 went VOR, 0 returned/ }).click();
  await expect.poll(() => sums(page)).toEqual(['0', '+1', '−0', '1']);
});

test('new days open by themselves at midnight, and future dates show what is due back', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-31T23:58:00Z') });
  await page.goto('/');
  await logNew(page, 'ZZ12 ABC', 'Brakes');
  await btn(page, 'Edit').last().click();
  await page.getByLabel('Expected back').fill('2027-01-04');
  await btn(page, 'Save').click();
  await expect(saved(page)).toContainText('Changes saved');
  await page.goto('/#/daily');
  await expect(page.getByRole('heading', { name: 'Thu 31/12/2026' })).toBeVisible();
  await page.clock.runFor(3 * 60_000);
  await expect(page.getByRole('heading', { name: 'Fri 01/01/2027' })).toBeVisible();
  await expect.poll(() => sums(page)).toEqual(['1', '+0', '−0', '1']);
  await page.goto('/#/calendar');
  await expect(page.getByRole('heading', { name: 'January 2027' })).toBeVisible();
  await btn(page, 'Mon 04/01/2027: 1 due back').click();
  await expect(page.locator('.entry')).toContainText('ZZ12 ABC');
  await page.goto('/#/calendar');
  await btn(page, 'Next month').click();
  await expect(page.getByRole('heading', { name: 'February 2027' })).toBeVisible();
});

test('off and back the same day shows in both sections, and the report copies', async ({ page }) => {
  await page.goto('/');
  await logNew(page, 'ZZ12 ABC', 'Tyres');
  await btn(page, 'Mark fixed').click();
  await page.getByLabel('What did you do?').fill('New tyre');
  await btn(page, 'Return anyway').click();
  await expect(saved(page)).toContainText('back on road');
  await page.goto('/#/daily');
  await expect.poll(() => sums(page)).toEqual(['0', '+1', '−1', '0']);
  await expect(page.locator('.entry')).toHaveCount(2);
  await page.getByLabel('Note for this day').fill('Quiet one');
  await btn(page, 'Save day note').click();
  await expect(btn(page, 'Save day note')).toBeHidden();
  await btn(page, 'Copy day report').click();
  await expect(saved(page)).toContainText('copied');
  const text = await page.evaluate(() => navigator.clipboard.readText());
  expect(text).toContain('Done: New tyre');
  expect(text).toContain('Quiet one');
});

test('history filters and exports, and notes save and pin', async ({ page }) => {
  await page.goto('/#/more');
  await btn(page, 'Add sample data').click();
  await page.goto('/#/history');
  await expect(page.locator('.entry')).toHaveCount(4);
  await page.getByText('Filter', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Reason' }).selectOption('Electrical');
  await expect(page.locator('.entry')).toHaveCount(2);
  const [file] = await Promise.all([page.waitForEvent('download'), btn(page, 'Export 2 jobs').click()]);
  expect(file.suggestedFilename()).toBe(`vor-history-${today()}.csv`);
  await page.goto('/#/export');
  const [detail] = await Promise.all([page.waitForEvent('download'), btn(page, 'Export every vehicle').click()]);
  expect(detail.suggestedFilename()).toContain('vor-daily-detail-');

  await page.goto('/#/notes');
  await btn(page, 'New note').click();
  await page.getByLabel(/^Note/).fill('Ring tyre supplier\nAsk about stock');
  await page.reload();
  await expect(page.getByLabel(/^Note/)).toHaveValue(/Ring tyre/);
  await page.getByText('Pin to Dashboard').click();
  await btn(page, 'Save note').click();
  await expect(saved(page)).toContainText('Note saved');
  await page.goto('/#/');
  await expect(page.locator('.note')).toContainText('Ring tyre supplier');
});

test('updating from an older app keeps every saved record', async ({ page }) => {
  await page.route('**/blank', (r) => r.fulfill({ contentType: 'text/html', body: 'x' }));
  await page.goto('/blank');
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((ok) => {
      const r = indexedDB.open('vor-tracker', 1);
      r.onupgradeneeded = () => { for (const t of ['vehicles', 'jobs', 'events', 'categories', 'dayNotes', 'photos', 'meta']) r.result.createObjectStore(t, { keyPath: 'id' }); };
      r.onsuccess = () => ok(r.result);
    });
    const tx = db.transaction([...db.objectStoreNames], 'readwrite');
    const put = (t: string, v: unknown) => tx.objectStore(t).put(v);
    const t = Date.now() - 3_600_000;
    put('vehicles', { id: 'v', reg: 'ZZ77 OLD', fleetNo: '', makeModel: '', depot: '', notes: '', archivedAt: null, createdAt: t });
    put('jobs', { id: 'j', vehicleId: 'v', offAt: t, returnedAt: null, mileage: null, location: 'Bay 9', priority: 'normal', expectedBack: null, fixSummary: '', notRepeat: false, createdAt: t, faults: [{ id: 'f', categoryId: 'default-0', categoryName: 'Engine', detail: 'Old fault', doneAt: null }] });
    put('events', { id: 'e', jobId: 'j', at: t, loggedAt: t, type: 'note', text: 'Old note' });
    put('photos', { id: 'p', jobId: 'j', type: 'image/jpeg', createdAt: t, data: new Uint8Array([1, 2, 3]).buffer });
    put('categories', { id: 'default-0', name: 'My engine name', order: 0, hidden: false });
    put('meta', { id: 'dataVersion', value: 1 });
    await new Promise((ok) => { tx.oncomplete = ok; });
    db.close();
  });
  await page.goto('/');
  await expect(page.locator('.job')).toContainText('ZZ77 OLD');
  await page.locator('.job').click();
  await expect(page.getByText('Old note')).toBeVisible();
  await page.goto('/#/backup');
  const [d] = await Promise.all([page.waitForEvent('download'), btn(page, 'Back up now').click()]);
  const { readFileSync } = await import('node:fs');
  const file = JSON.parse(readFileSync(await d.path(), 'utf8'));
  expect(file.version).toBe(6);
  expect(file.data.vehicles[0].altReg).toBe('');
  expect(file.data.vehicles[0].chassisNo).toBe('');
  expect(file.data.catalogue).toEqual([]);
  expect(file.data.jobs[0].parts).toEqual([]);
  expect(file.data.photos[0].data).toBe('AQID');
  expect(file.data.categories.map((c: { name: string }) => c.name)).toEqual(['My engine name']);
});
