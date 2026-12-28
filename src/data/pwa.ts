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

export function startPwa(): void {
  void askToPersist().catch(() => {});
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  void navigator.serviceWorker.register('./sw.js').then((reg) => {
    const waiting = () => {
      if (reg.waiting && navigator.serviceWorker.controller) updateReady.value = reg.waiting;
    };
    waiting();
    reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', waiting));
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden) reg.update().catch(() => {});
    });
  }).catch((e: unknown) => console.error(e));
  void navigator.serviceWorker.ready.then(() => { offlineReady.value = true; });
}

export function applyUpdate(): void {
  navigator.serviceWorker.addEventListener('controllerchange', () => location.reload(), { once: true });
  updateReady.value?.postMessage('activate-update');
}
