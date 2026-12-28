import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { btn } from './helpers';

test('stats add up and link through', async ({ page }) => {
  await page.goto('/#/more');
  await btn(page, 'Add sample data').click();
  await page.goto('/#/stats');
  await expect(page.locator('.sum b')).toHaveText(['7', '3', '2']);
  await expect(page.locator('.hbars li').first()).toContainText('Electrical');
  await btn(page, 'All').click();
  await page.locator('.card.row').first().click();
  await expect(page.locator('.facts')).toContainText('VORs');
});

for (const scheme of ['light', 'dark'] as const) {
  test(`every screen passes accessibility and contrast checks in ${scheme} mode`, async ({ browser }) => {
    test.slow();
    const page = await (await browser.newContext({ colorScheme: scheme, viewport: { width: 390, height: 844 } })).newPage();
    await page.goto('/#/more');
    await btn(page, 'Add sample data').click();
    await page.goto('/#/');
    await page.locator('.job').first().click();
    const job = new URL(page.url()).hash.slice(1);
    for (const path of ['/', '/daily', '/fleet', '/parts', '/more', '/stats', '/catalogue', '/catalogue/new', '/calendar', '/history', '/notes', '/log', '/import', '/backup', job, `${job}/fix`, `${job}/status`, `${job}/part/new`]) {
      await page.goto(`/#${path}`);
      await expect(page.locator('h1, h2').first()).toBeVisible();
      const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa']).analyze();
      expect.soft(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 3).map((x) => x.target).join(' | ')}`), path).toEqual([]);
    }
  });
}

test('stays quick with years of records', async ({ page }) => {
  await page.goto('/#/backup');
  const now = Date.now();
  const vehicles = Array.from({ length: 300 }, (_, i) => ({ id: `v${i}`, reg: `ZZ${10 + (i % 90)} T${String.fromCharCode(65 + (i % 26))}${String.fromCharCode(65 + Math.floor(i / 26))}`, altReg: '', fleetNo: String(i), makeModel: 'Coach', depot: 'A', notes: '', archivedAt: null, createdAt: now }));
  const jobs = Array.from({ length: 6000 }, (_, i) => {
    const offAt = now - (Math.floor(i / 300) + 1) * 40 * 86_400_000 + (i % 300) * 60_000;
    return { id: `j${i}`, vehicleId: `v${i % 300}`, offAt, returnedAt: i < 30 ? null : offAt + 50 * 3_600_000, faults: [{ id: `f${i}`, categoryId: `default-${i % 9}`, categoryName: `R${i % 9}`, detail: '', doneAt: null }], parts: [], mileage: null, location: '', priority: 'normal', expectedBack: null, fixSummary: 'x', notRepeat: false, createdAt: offAt };
  });
  const events = jobs.flatMap((j, i) => [1, 2, 3].map((k) => ({ id: `e${i}-${k}`, jobId: j.id, at: j.offAt + k * 60_000, loggedAt: now, type: 'note', text: 'n' })));
  const data = { vehicles, jobs, events, categories: [{ id: 'default-0', name: 'R0', order: 0, hidden: false }], dayNotes: [], notes: [], photos: [], meta: [] };
  const counts = Object.fromEntries(Object.entries(data).map(([k, v]) => [k, v.length]));
  await page.locator('input[type=file]').setInputFiles({ name: 'big.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ format: 'vor-tracker-backup', version: 4, createdAt: now, counts, data })) });
  await btn(page, 'Restore this backup').click();
  await btn(page, 'Replace with backup').click();
  await expect(page.locator('.job')).toHaveCount(30);
  const times: Record<string, number> = {};
  for (const path of ['/daily', '/calendar', '/stats', '/history', '/fleet', '/']) {
    times[path] = await page.evaluate((p) => new Promise<number>((ok) => {
      const t = performance.now();
      location.hash = p;
      requestAnimationFrame(() => setTimeout(() => ok(performance.now() - t)));
    }), path);
  }
  console.log(JSON.stringify(times));
  expect(Math.max(...Object.values(times))).toBeLessThan(1000);
});
