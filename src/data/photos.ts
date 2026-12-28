import type { Photo } from '../domain/types';

const LONGEST = 1600;

/** Shrinks a camera photo to roughly 200-400 KB. Drawing it again also drops the hidden GPS location. */
export async function compress(file: Blob, jobId: string): Promise<Photo> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.src = url;
    await img.decode();
    const scale = Math.min(1, LONGEST / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext('2d')!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, 'image/jpeg', 0.75));
    canvas.width = canvas.height = 0; // Frees the memory straight away on iPhone.
    if (!blob) throw new Error('Could not compress');
    return { id: crypto.randomUUID(), jobId, type: 'image/jpeg', createdAt: Date.now(), data: await blob.arrayBuffer() };
  } finally {
    URL.revokeObjectURL(url);
  }
}
