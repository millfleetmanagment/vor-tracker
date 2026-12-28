import { signal } from '@preact/signals';

export const updateReady = signal<ServiceWorker | null>(null);
export const offlineReady = signal(false);
export const persisted = signal<boolean | null>(null);

export const isInstalled = (): boolean =>
  matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;
export const isIos = (): boolean =>
  /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export async function askToPersist(): Promise<void> {
  if (!navigator.storage?.persist) return;
  persisted.value = (await navigator.storage.persisted()) || (await navigator.storage.persist());
}

let registration: ServiceWorkerRegistration | null = null;

export async function checkForUpdate(): Promise<'latest' | 'found' | 'offline'> {
  if (updateReady.value) return 'found';
  if (!registration) return 'offline';
  try {
    await registration.update();
  } catch {
    return 'offline';
  }
  return registration.installing || registration.waiting ? 'found' : 'latest';
}

/** Asks the installed version what it is. If this page is a different one, reloads onto it, once. */
function matchInstalledVersion(): void {
  const { port1, port2 } = new MessageChannel();
  port1.onmessage = (e: MessageEvent<number>) => {
    const installed = String(e.data);
    if (installed === String(__BUILT__) || sessionStorage.getItem('vor-reloaded-for') === installed) return;
    sessionStorage.setItem('vor-reloaded-for', installed);
    location.reload();
  };
  navigator.serviceWorker.controller?.postMessage('version', [port2]);
}

export function startPwa(): void {
  void askToPersist().catch(() => {});
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  // Catches a switch that happened before this page was listening, as well as later ones.
  matchInstalledVersion();
  navigator.serviceWorker.addEventListener('controllerchange', matchInstalledVersion);
  void navigator.serviceWorker.register('./sw.js').then((reg) => {
    registration = reg;
    // Downloaded last time but never started: switch now, before anything has been tapped.
    if (reg.waiting && navigator.serviceWorker.controller) {
      updateReady.value = reg.waiting;
      applyUpdate();
      return;
    }
    const watch = () => {
      const worker = reg.installing;
      worker?.addEventListener('statechange', () => {
        if (worker.state === 'installed' && navigator.serviceWorker.controller) updateReady.value = worker;
      });
    };
    // The download may already have begun by the time we get here, so check as well as listen.
    watch();
    reg.addEventListener('updatefound', watch);
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) reg.update().catch(() => {});
    });
  }).catch((e: unknown) => console.error(e));
  void navigator.serviceWorker.ready.then(() => { offlineReady.value = true; });
}

export function applyUpdate(): void {
  updateReady.value?.postMessage('activate-update');
}
