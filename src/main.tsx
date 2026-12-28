import '@fontsource/barlow-semi-condensed/latin-500.css';
import '@fontsource/barlow-semi-condensed/latin-600.css';
import '@fontsource/barlow-semi-condensed/latin-700.css';
import './ui/styles.css';
import { render } from 'preact';
import { openStorage } from './data/idb';
import { init, now } from './data/store';
import { startPwa } from './data/pwa';
import { App } from './ui/app';

const root = document.getElementById('app')!;

async function start() {
  await init(await openStorage(() => location.reload()));
  render(<App />, root);
}

start().catch((err: unknown) => {
  console.error(err);
  render(
    <main class="page">
      <h1>VOR Tracker couldn't open its saved data</h1>
      <p>Nothing has been deleted. Close the app fully and open it again. If you're in a private browsing window, use a normal one.</p>
      <p class="muted">{String(err)}</p>
      <button class="btn primary" onClick={() => location.reload()}>Try again</button>
    </main>,
    root,
  );
});

const tick = () => { now.value = Date.now(); };
setInterval(tick, 20_000);
document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
startPwa();
