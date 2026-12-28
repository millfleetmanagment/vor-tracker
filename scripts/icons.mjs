// Draws the app icons. Run: node scripts/icons.mjs
import { chromium } from '@playwright/test';
const svg = (scale) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="100%" height="100%">
<rect width="512" height="512" fill="#16191c"/>
<g transform="translate(256 256) scale(${scale}) translate(-256 -256)">
<rect x="46" y="146" width="420" height="160" rx="24" fill="#ffd400"/>
<text x="256" y="272" text-anchor="middle" font-family="Liberation Sans Narrow, Arial, sans-serif" font-weight="700" font-size="138" letter-spacing="6" fill="#111">VOR</text>
<rect x="46" y="338" width="264" height="30" rx="15" fill="#23a25b"/><rect x="326" y="338" width="140" height="30" rx="15" fill="#e0343c"/>
</g></svg>`;
const browser = await chromium.launch(process.env.CHROMIUM ? { executablePath: process.env.CHROMIUM } : {});
for (const [name, size, scale] of [['icon-180', 180, 1], ['icon-192', 192, 1], ['icon-512', 512, 1], ['icon-maskable-512', 512, 0.78]]) {
  const page = await browser.newPage({ viewport: { width: size, height: size } });
  await page.setContent(`<body style="margin:0">${svg(scale)}</body>`);
  await page.screenshot({ path: `public/${name}.png` });
}
await browser.close();
