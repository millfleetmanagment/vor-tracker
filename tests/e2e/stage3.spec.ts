import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { btn, logNew, saved } from './helpers';

/** A large, detailed picture, like one from a phone camera. */
async function bigPhoto(page: Page): Promise<Buffer> {
  const b64 = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 4000; c.height = 3000;
    const g = c.getContext('2d')!;
    for (let i = 0; i < 4000; i++) { g.fillStyle = `hsl(${(i * 47) % 360} 60% 50%)`; g.fillRect((i * 379) % 4000, (i * 211) % 3000, 90, 70); }
    return c.toDataURL('image/jpeg', 0.95).split(',')[1]!;
  });
  return Buffer.from(b64, 'base64');
}
const upload = async (page: Page, buffer: Buffer) =>
  page.locator('input[capture]').setInputFiles({ name: 'IMG.jpg', mimeType: 'image/jpeg', buffer });

test('parts go from needed to ordered to arrived, then ready to fit', async ({ page }) => {
  await page.goto('/');
  await logNew(page, 'ZZ12 ABC', 'Brakes');
  await btn(page, 'Add a part').click();
  await page.getByLabel('Part name').fill('Front pads');
  await page.getByLabel('Supplier').fill('Test Factors');
  await btn(page, 'One more').click();
  await btn(page, 'Save part').click();
  await expect(page.locator('.card.row').first()).toContainText('Awaiting parts');
  await btn(page, 'Mark fixed').click();
  await expect(page.getByText('1 part has not arrived')).toBeVisible();
  await btn(page, 'Back').click();

  await page.goto('/#/parts');
  await expect(page.locator('.part')).toContainText('2 × Front pads');
  await btn(page, 'Mark ordered').click();
  await btn(page, 'Copy parts list').click();
  await expect(saved(page)).toContainText('copied');
  expect(await page.evaluate(() => navigator.clipboard.readText())).toContain('ON ORDER\n- 2 x Front pads, Test Factors: ZZ12 ABC');
  await btn(page, 'Mark arrived').click();
  await expect(page.locator('.tag.ready')).toBeVisible();
  await page.goto('/#/');
  await expect(page.locator('.job')).toContainText('Ready to fit');
  await page.locator('.job').click();
  await expect(page.locator('.timeline')).toContainText('Part arrived');
  await btn(page, 'Start repair').click();
  await expect(page.locator('.card.row').first()).toContainText('In repair');
});

test('photos are compressed, work offline, and come back from a backup', async ({ page, context, browser }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  const photo = await bigPhoto(page);
  await context.setOffline(true);
  await logNew(page, 'ZZ12 ABC', 'Bodywork');
  await upload(page, photo);
  await expect(page.locator('.photos img')).toHaveCount(1);
  await btn(page, 'Open photo 1').click();
  await expect.poll(() => page.locator('.photo-full').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1600);
  await btn(page, 'Delete photo').click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete photo' }).click();
  await expect(page.locator('.photos')).toHaveCount(0);
  await btn(page, 'Undo').click();
  await expect(page.locator('.photos img')).toHaveCount(1);
  await context.setOffline(false);

  await page.goto('/#/backup');
  const [d] = await Promise.all([page.waitForEvent('download'), btn(page, 'Back up now').click()]);
  const file = await d.path();
  const saved64 = JSON.parse(readFileSync(file, 'utf8')).data.photos[0].data as string;
  expect(saved64.length * 0.75).toBeLessThan(photo.length / 3);

  const fresh = await (await browser.newContext()).newPage();
  await fresh.goto('/#/backup');
  await fresh.locator('input[type=file]').setInputFiles(file);
  await expect(fresh.getByText('1 photos')).toBeVisible();
  await btn(fresh, 'Restore this backup').click();
  await btn(fresh, 'Replace with backup').click();
  await fresh.locator('.job').click();
  await expect.poll(() => fresh.locator('.photos img').evaluate((i: HTMLImageElement) => i.naturalWidth)).toBe(1600);
});

test('a photo taken while logging survives the phone locking, and is binned if the VOR is undone', async ({ page }) => {
  await page.goto('/');
  const photo = await bigPhoto(page);
  await btn(page, '+ VOR').click();
  await btn(page, 'Add details (optional)').click();
  await upload(page, photo);
  await expect(page.locator('.photos img')).toHaveCount(1);
  await page.reload();
  await expect(page.locator('.photos img')).toHaveCount(1);
  await page.getByLabel('Vehicle').fill('ZZ12 ABC');
  await btn(page, /^Add ZZ12/).click();
  await btn(page, 'Other').click();
  await btn(page, 'Save VOR').click();
  await expect(saved(page)).toContainText('logged as VOR');
  await expect(page.locator('.photos img')).toHaveCount(1);
  await btn(page, 'Undo').click();
  await expect(saved(page)).toContainText('Undone');
  await page.reload();
  await expect(page.getByText("isn't here any more")).toBeVisible();
  const left = await page.evaluate(() => new Promise((ok) => {
    const r = indexedDB.open('vor-tracker');
    r.onsuccess = () => { const q = r.result.transaction('photos').objectStore('photos').count(); q.onsuccess = () => { ok(q.result); r.result.close(); }; };
  }));
  expect(left).toBe(0);
});

test('pasted rows import with a preview, and existing vehicles are never overwritten without asking', async ({ page }) => {
  await page.goto('/');
  await logNew(page, 'ZZ12 ABC', 'Engine');
  await page.goto('/#/import');
  await page.getByLabel('Or paste rows').fill('Reg\tFleet No\tMake\tModel\tDepot\nzz12abc\tV1\tFord\tTransit\tNorth\nZZ13 ABC\tV2\tDAF\tLF\tSouth\nZZ13ABC\tV2\tDAF\tLF\tSouth');
  await expect(page.getByText('1 new')).toBeVisible();
  await expect(page.getByText('1 repeated in the list')).toBeVisible();
  await btn(page, 'Keep mine').click();
  await expect(btn(page, 'Add 1 vehicle')).toBeVisible();
  await btn(page, 'Fill blanks').click();
  await btn(page, 'Add 1, update 1').click();
  await expect(saved(page)).toContainText('1 added, 1 updated');
  await expect(page.locator('.card.row')).toHaveCount(2);
  await expect(page.getByText('V2, DAF LF, South')).toBeVisible();
  await btn(page, 'Undo').click();
  await expect(page.locator('.card.row')).toHaveCount(1);
  await expect(page.getByText('No details yet')).toBeVisible();
});

test('pasting details for vehicles already in the fleet takes one tap, and keeps what was typed', async ({ page }) => {
  await page.goto('/#/import');
  const paste = async (text: string) => {
    await page.evaluate((t) => navigator.clipboard.writeText(t), text);
    await btn(page, 'Paste copied list').click();
  };
  await paste('Fleet,Registration,Notes,Depot\n1,ZZ18 AAA,QQ 702,North\n2,ZZ19 BBB,,');
  await btn(page, 'Add 2 vehicles').click();
  await expect(saved(page)).toContainText('2 added');
  await page.goto('/#/import');
  const list = 'Fleet,Registration,Private plate,Make and model,Depot\n1,ZZ18 AAA,QQ 702,Test Coach,South\n2,ZZ19 BBB,,Test Bus,';
  await paste(list);
  await btn(page, 'Update 2 vehicles').click();
  await expect(page.getByText('1, Test Coach, North')).toBeVisible();
  await expect(page.getByText('QQ 702')).toBeVisible();
  await page.goto('/#/import');
  await paste(list.replace('South', 'North'));
  await expect(page.getByText('Nothing to add or update.')).toBeVisible();
});

test('a private plate can be added, and finds the vehicle everywhere', async ({ page }) => {
  await page.goto('/');
  await logNew(page, 'ZZ18 AAA', 'Engine');
  await page.locator('.plate-link').click();
  await btn(page, 'Edit details').click();
  await page.getByLabel(/^Private plate/).fill('qq 702');
  await btn(page, 'Save').click();
  await expect(saved(page)).toContainText('saved');
  await page.goto('/#/');
  await page.getByRole('searchbox').fill('702');
  await expect(page.locator('.card.row')).toContainText('ZZ18 AAA');
  await btn(page, '+ VOR').click();
  await page.getByLabel('Vehicle').fill('QQ702');
  await page.locator('.card', { hasText: 'QQ 702' }).click();
  await expect(page.getByText('is already VOR')).toBeVisible();
});

test('import reads CSV files and explains Excel workbooks', async ({ page }) => {
  await page.goto('/#/import');
  const file = page.locator('input[type=file]');
  await file.setInputFiles({ name: 'fleet.xlsx', mimeType: 'application/octet-stream', buffer: Buffer.from('PK\u0003\u0004') });
  await expect(page.getByRole('alert')).toContainText('Save it as CSV');
  await file.setInputFiles({ name: 'fleet.csv', mimeType: 'text/csv', buffer: Buffer.from('Registration,Depot\nZZ14 ABC,Caf\xe9', 'latin1') });
  await expect(page.locator('.entry')).toContainText('Café');
});
