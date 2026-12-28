export type SaveResult = 'saved' | 'cancelled' | 'tap-again';

/**
 * Offers a file through the phone's share sheet (Save to Files, Mail and so on), or downloads it.
 * iOS only allows sharing right after a tap, so slow files can need a second one.
 */
export async function saveFile(file: File): Promise<SaveResult> {
  if (navigator.maxTouchPoints > 0 && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file] });
      return 'saved';
    } catch (e) {
      const name = (e as Error).name;
      if (name === 'AbortError') return 'cancelled';
      if (name === 'NotAllowedError' && !navigator.userActivation?.isActive) return 'tap-again';
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  return 'saved';
}
