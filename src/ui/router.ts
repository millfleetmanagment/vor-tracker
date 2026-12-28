import { signal } from '@preact/signals';

const read = () => location.hash.slice(1) || '/';
export const path = signal(read());
const scroll = new Map<number, number>();
let depth: number = (history.state as { depth?: number } | null)?.depth ?? 0;
history.scrollRestoration = 'manual';

export function go(to: string, replace = false): void {
  scroll.set(depth, scrollY);
  if (!replace) depth++;
  history[replace ? 'replaceState' : 'pushState']({ depth }, '', `#${to}`);
  path.value = to;
  requestAnimationFrame(() => scrollTo(0, 0));
}
export function back(fallback = '/'): void {
  if (depth > 0) history.back();
  else go(fallback, true);
}
addEventListener('popstate', () => {
  scroll.set(depth, scrollY);
  depth = (history.state as { depth?: number } | null)?.depth ?? 0;
  path.value = read();
  const y = scroll.get(depth) ?? 0;
  requestAnimationFrame(() => scrollTo(0, y));
});
export const parsePath = (p: string) => {
  const [route = '/', query = ''] = p.split('?');
  return { parts: route.split('/').filter(Boolean), query: new URLSearchParams(query) };
};
