import { expect, test, type Page } from '@playwright/test';

const btn = (p: Page, name: string | RegExp) => p.getByRole('button', { name, exact: typeof name === 'string' });
const saved = (p: Page) => p.getByRole('status');

async function logNew(p: Page, reg: string, reason: string) {
  await btn(p, '+ VOR').click();
  await p.getByLabel('Vehicle').fill(reg);
  await btn(p, `Add ${reg.toUpperCase()} as a new vehicle`).click();
  await btn(p, reason).click();
  await btn(p, 'Save VOR').click();
  await expect(saved(p)).toContainText('logged as VOR');
}
const count = (p: Page, label: string) => p.locator('.count', { hasText: label }).locator('b');

test('log, fix and reopen a VOR', async ({ page }) => {
  await page.goto('/');
  await logNew(page, 'zz12 abc', 'Brakes');
  await btn(page, 'Mark fixed').click();
  await expect(page.getByText('1 fault is not ticked off')).toBeVisible();
  await page.getByLabel('What did you do?').fill('New pads');
  await btn(page, 'Return anyway').click();
  await expect(saved(page)).toContainText('back on road');
  await btn(page, 'Back').click();
  await expect(count(page, 'VOR now')).toHaveText('0');
  await expect(count(page, 'On road')).toHaveText('1');
  await expect(count(page, 'Returned today')).toHaveText('1');

  await page.getByRole('searchbox').fill('abc');
  await page.getByRole('main').getByText('ZZ12 ABC').click();
  await page.getByText('New pads').click();
  await btn(page, 'Reopen job').click();
  await expect(page.getByText(/Had been marked fixed at .*New pads/)).toBeVisible();
  await btn(page, 'Mark fixed').click();
  await expect(page.getByLabel('What did you do?')).toHaveValue('New pads');
  await btn(page, 'Back').click();
  await page.goto('/');
  await expect(count(page, 'VOR now')).toHaveText('1');
  await expect(count(page, 'Returned today')).toHaveText('0');
});

test('undo removes a mistaken VOR and its new vehicle', async ({ page }) => {
  await page.goto('/');
  await logNew(page, 'ZZ12 ABC', 'Engine');
  await btn(page, 'Undo').click();
  await page.goto('/');
  await expect(page.getByText('No vehicles yet')).toBeVisible();
});

test('a vehicle already VOR opens its job and offers to add a fault', async ({ page }) => {
  await page.goto('/');
  await logNew(page, 'ZZ12 ABC', 'Engine');
  await page.goto('/');
  await btn(page, '+ VOR').click();
  await btn(page, 'Tyres').click();
  await page.getByLabel('Vehicle').fill('abc');
  await page.locator('.card', { hasText: 'ZZ12 ABC' }).click();
  await expect(page.getByText('is already VOR')).toBeVisible();
  await btn(page, 'Add a fault to it').click();
  await expect(btn(page, 'Tyres')).toHaveAttribute('aria-pressed', 'true');
  await btn(page, 'Save fault').click();
  await expect(page.locator('.fault')).toHaveCount(2);
});

test('drafts survive a reload and dates are checked in London time', async ({ page }) => {
  await page.goto('/');
  await btn(page, '+ VOR').click();
  await page.getByLabel('Vehicle').fill('ZZ12 ABC');
  await btn(page, /^Add ZZ12/).click();
  await btn(page, 'Other').click();
  const london = await page.evaluate(() => new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: '2-digit', minute: '2-digit' }).format(new Date(Date.now() - 60_000)).slice(0, 2));
  expect((await page.getByLabel('Off road from').inputValue()).slice(11, 13)).toBe(london);
  await page.reload();
  await expect(page.getByText('Your unsaved typing is back.')).toBeVisible();
  await expect(btn(page, 'Other')).toHaveAttribute('aria-pressed', 'true');
  await page.getByLabel('Off road from').fill('2099-01-01T10:00');
  await btn(page, 'Save VOR').click();
  await expect(page.getByRole('alert')).toContainText("can't be in the future");
});

test('duplicates are refused and archiving is blocked while VOR', async ({ page }) => {
  await page.goto('/');
  await logNew(page, 'ZZ12 ABC', 'Engine');
  await page.goto('/#/vehicle/new');
  await page.getByLabel('Registration').fill('zz12abc');
  await btn(page, 'Save').click();
  await expect(page.getByRole('alert')).toContainText('already in the fleet');
  await btn(page, 'Open').click();
  await expect(btn(page, 'Archive vehicle')).toBeDisabled();
});

test('status changes, external garage and notes build the timeline', async ({ page }) => {
  await page.goto('/');
  await logNew(page, 'ZZ12 ABC', 'Gearbox');
  await page.getByText('Change', { exact: true }).click();
  await btn(page, 'At external garage').click();
  await btn(page, 'Save status').click();
  await expect(page.getByRole('alert')).toContainText('garage name');
  await page.getByLabel('Garage name').fill('Test Garage');
  await btn(page, 'Save status').click();
  await expect(page.locator('.card.row')).toContainText('At external garage: Test Garage');
  await page.getByLabel('Add a note').fill('Rang for update');
  await btn(page, 'Save note').click();
  await expect(page.locator('.timeline li')).toHaveCount(3);
  await expect(page.getByLabel('Add a note')).toHaveValue('');
});

test('renaming a reason leaves old records alone', async ({ page }) => {
  await page.goto('/');
  await logNew(page, 'ZZ12 ABC', 'Engine');
  await page.goto('/#/reasons');
  await btn(page, 'Rename Engine').click();
  await page.getByLabel('Rename reason').fill('Motor');
  await btn(page, 'Save change').click();
  await page.goto('/#/');
  await expect(page.locator('.job-reason')).toHaveText('Engine');
  await btn(page, '+ VOR').click();
  await expect(btn(page, 'Motor')).toBeVisible();
});

test('sample data clears without touching real records', async ({ page }) => {
  await page.goto('/');
  await logNew(page, 'AA11 AAA', 'Engine');
  await page.goto('/#/more');
  await btn(page, 'Add sample data').click();
  await page.goto('/#/');
  await expect(count(page, 'VOR now')).toHaveText('4');
  await page.goto('/#/more');
  await btn(page, 'Clear sample data').click();
  await page.goto('/#/');
  await expect(count(page, 'VOR now')).toHaveText('1');
  await expect(count(page, 'On road')).toHaveText('0');
  await expect(page.getByText('AA11 AAA')).toBeVisible();
});

test('works in flight mode, and data survives', async ({ page, context }) => {
  await page.goto('/');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await context.setOffline(true);
  await page.reload();
  await logNew(page, 'ZZ12 ABC', 'Electrical');
  await page.reload();
  await expect(page.getByText('ZZ12 ABC')).toBeVisible();
  expect(await page.evaluate(() => document.fonts.check('700 20px "Barlow Semi Condensed"'))).toBe(true);
});

test('backup restores onto a wiped phone, and bad files change nothing', async ({ page, browser }) => {
  await page.goto('/');
  await logNew(page, 'ZZ12 ABC', 'Brakes');
  await page.goto('/#/backup');
  const [download] = await Promise.all([page.waitForEvent('download'), btn(page, 'Back up now').click()]);
  const file = await download.path();
  await expect(page.getByText(/^Last backed up/)).toBeVisible();

  const fresh = await (await browser.newContext()).newPage();
  await fresh.goto('/');
  await logNew(fresh, 'ZZ99 XYZ', 'Tyres');
  await fresh.goto('/#/backup');
  await fresh.locator('input[type=file]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"nope":1}') });
  await expect(fresh.getByRole('alert')).toContainText("isn't a VOR Tracker backup");
  await fresh.locator('input[type=file]').setInputFiles(file);
  await expect(fresh.getByText('This replaces everything on this phone now')).toBeVisible();
  await btn(fresh, 'Restore this backup').click();
  await btn(fresh, 'Replace with backup').click();
  await expect(fresh.locator('.job')).toHaveCount(1);
  await expect(fresh.locator('.job')).toContainText('ZZ12 ABC');
  await fresh.reload();
  await expect(fresh.locator('.job')).toContainText('ZZ12 ABC');
});

test('every control is at least 48px tall and nothing scrolls sideways', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 700 });
  await page.goto('/#/more');
  await btn(page, 'Add sample data').click();
  await page.goto('/#/');
  await page.locator('.job').first().click();
  const jobPath = new URL(page.url()).hash.slice(1);
  for (const path of ['/', '/fleet', '/more', '/log', '/log?past=1', '/backup', '/reasons', '/vehicle/new', '/help', jobPath, `${jobPath}/fix`, `${jobPath}/status`, `${jobPath}/fault`, `${jobPath}/edit`]) {
    await page.goto(`/#${path}`);
    await expect(page.locator('h1').first()).toBeVisible();
    const small = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>('button, select, .tick, input:not([type=checkbox])')]
      .filter((e) => e.offsetParent && e.getBoundingClientRect().height < 47.9).map((e) => `${e.className} ${e.textContent}`));
    expect(small, path).toEqual([]);
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth), path).toBeLessThanOrEqual(0);
  }
});
