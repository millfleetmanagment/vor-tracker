import { cpSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from '@playwright/test';
import { btn, logNew } from './helpers';

const TYPES: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png', woff2: 'font/woff2', webmanifest: 'application/manifest+json' };

test('updates are offered, install without losing data, and start by themselves on the next launch', async ({ browser }) => {
  const dir = mkdtempSync(join(tmpdir(), 'vor-'));
  cpSync('dist', dir, { recursive: true });
  const server = createServer((req, res) => {
    const name = req.url!.split('?')[0]!.replace(/\/$/, '/index.html');
    try {
      res.setHeader('content-type', TYPES[name.split('.').pop()!] ?? 'text/plain');
      res.end(readFileSync(join(dir, name)));
    } catch { res.writeHead(404).end(); }
  });
  await new Promise<void>((ok) => server.listen(0, ok));
  const url = `http://localhost:${(server.address() as { port: number }).port}/`;
  let built = /BUILT = (\d+)/.exec(readFileSync(join(dir, 'sw.js'), 'utf8'))![1]!;
  const publish = (title: string) => {
    const next = String(Number(built) + 60_000);
    const edit = (name: string, change: (s: string) => string) => writeFileSync(join(dir, name), change(readFileSync(join(dir, name), 'utf8')));
    edit('index.html', (s) => s.replace(/<title>.*<\/title>/, `<title>${title}</title>`));
    for (const f of readdirSync(join(dir, 'assets')).filter((n) => n.endsWith('.js'))) edit(`assets/${f}`, (s) => s.replaceAll(built, next));
    edit('sw.js', (s) => s.replace(/vor-app-[\w-]+/, `vor-app-${title}`).replace(built, next));
    built = next;
  };
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await page.goto(url);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await logNew(page, 'ZZ12 ABC', 'Engine');
  await page.goto(`${url}#/more`);
  await page.reload();
  await btn(page, 'Check for updates').click();
  await expect(page.getByText('You have the latest version')).toBeVisible();

  publish('two');
  await btn(page, 'Check for updates').click();
  await btn(page, 'Restart').click();
  await expect(page).toHaveTitle('two');

  // Downloaded, but the app is closed without tapping Restart.
  publish('three');
  await btn(page, 'Check for updates').click();
  await expect(btn(page, 'Restart')).toBeVisible();
  await page.evaluate(() => location.reload());
  await expect(page).toHaveTitle('three');
  await page.goto(url);
  await expect(page.locator('.job')).toContainText('ZZ12 ABC');

  // Closed fully and opened again.
  publish('four');
  await btn(page, 'More').click();
  await btn(page, 'Check for updates').click();
  await expect(btn(page, 'Restart')).toBeVisible();
  await page.goto('about:blank');
  await page.goto(url).catch(() => {}); // The app may reload itself while opening.
  await expect(page).toHaveTitle('four');
  await expect(page.locator('.job')).toContainText('ZZ12 ABC');
  await context.close();
  server.close();
});
