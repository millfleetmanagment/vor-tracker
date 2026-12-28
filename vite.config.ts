import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';

const BUILT = Date.now();

/** Emits sw.js with the exact list of built files, so the whole app works offline after one load. */
function serviceWorker(): Plugin {
  return {
    name: 'service-worker',
    apply: 'build',
    generateBundle: {
      order: 'post',
      handler(_o, bundle) {
        const publicFiles = ['manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png'];
        const hash = createHash('sha256');
        const files = Object.keys(bundle).filter((f) => !f.endsWith('.map') && f !== 'index.html').sort();
        for (const f of [...files, 'index.html']) {
          const item = bundle[f];
          if (item) hash.update(f).update(item.type === 'chunk' ? item.code : item.source);
        }
        for (const f of publicFiles) hash.update(readFileSync(`public/${f}`));
        const template = readFileSync('src/sw.js', 'utf8');
        hash.update(template);
        const source = template
          .replace('__VERSION__', hash.digest('hex').slice(0, 12))
          .replace('__BUILT__', String(BUILT))
          .replace('__FILES__', JSON.stringify(['./', ...files, ...publicFiles]));
        this.emitFile({ type: 'asset', fileName: 'sw.js', source });
      },
    },
  };
}

export default defineConfig({
  base: './',
  define: { __BUILT__: BUILT },
  build: { target: 'safari16', assetsInlineLimit: 0 },
  plugins: [serviceWorker()],
  test: { include: ['tests/unit/**/*.test.ts'] },
} as Parameters<typeof defineConfig>[0]);
