/**
 * Half-typed forms. Kept in localStorage because it saves instantly on every
 * keystroke, so nothing is lost if the phone locks or iOS closes the app.
 */
const PREFIX = 'vor-draft:';

export const drafts = {
  get<T>(key: string): T | null {
    try {
      const raw = localStorage.getItem(PREFIX + key);
      return raw ? (JSON.parse(raw) as T) : null;
    } catch {
      return null;
    }
  },
  set(key: string, value: unknown): void {
    try {
      localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch {
      /* Storage full: the form still works, it just isn't kept. */
    }
  },
  clear(key: string): void {
    try {
      localStorage.removeItem(PREFIX + key);
    } catch { /* nothing to clear */ }
  },
  /** Whether any half-typed form mentions this text, such as the id of a VOR not saved yet. */
  mention(text: string): boolean {
    try {
      return Object.keys(localStorage).some((k) => k.startsWith(PREFIX) && localStorage.getItem(k)!.includes(text));
    } catch {
      return true;
    }
  },
  clearAll(): void {
    try {
      for (const k of Object.keys(localStorage)) if (k.startsWith(PREFIX)) localStorage.removeItem(k);
    } catch { /* nothing to clear */ }
  },
};
