import { useEffect, useState } from 'preact/hooks';
import { addPhotos, deletePhoto } from '../../data/actions';
import { saveFile } from '../../data/files';
import { compress } from '../../data/photos';
import { photosChanged, photosFor, toast } from '../../data/store';
import { fmtDateTime, toInput } from '../../domain/time';
import type { Photo } from '../../domain/types';
import { confirmFirst, Icon, Page } from '../components';
import { back, go } from '../router';

type Shown = Photo & { url: string };
function usePhotos(jobId: string): Shown[] | null {
  const [photos, setPhotos] = useState<Shown[] | null>(null);
  const version = photosChanged.value;
  useEffect(() => {
    let live = true;
    let made: Shown[] = [];
    void photosFor(jobId).then((list) => {
      if (!live) return;
      made = list.map((p) => ({ ...p, url: URL.createObjectURL(new Blob([p.data], { type: p.type })) }));
      setPhotos(made);
    });
    return () => {
      live = false;
      for (const p of made) URL.revokeObjectURL(p.url);
    };
  }, [jobId, version]);
  return photos;
}

/** `onAdded` lets the log form remember it has photos before the VOR is saved. */
export function Photos({ jobId, onAdded, link = true }: { jobId: string; onAdded?: () => void; link?: boolean }) {
  const photos = usePhotos(jobId);
  const [busy, setBusy] = useState(false);
  const add = async (input: HTMLInputElement) => {
    const files = [...(input.files ?? [])];
    input.value = '';
    if (!files.length) return;
    setBusy(true);
    onAdded?.();
    const done: Photo[] = [];
    let failed = 0;
    for (const f of files) {
      try {
        done.push({ ...(await compress(f, jobId)), createdAt: Date.now() + done.length });
      } catch (e) {
        console.error(e);
        failed++;
      }
    }
    if (done.length) await addPhotos(done);
    if (failed) toast.value = { text: failed === 1 ? "1 photo couldn't be read. Try another." : `${failed} photos couldn't be read.`, error: true, key: Date.now() };
    setBusy(false);
  };
  return (
    <div class="stack">
      {photos && photos.length > 0 && (
        <div class="photos">
          {photos.map((p, i) => link
            ? <button key={p.id} aria-label={`Open photo ${i + 1}`} onClick={() => go(`/job/${jobId}/photo/${p.id}`)}><img src={p.url} alt="" /></button>
            : <button key={p.id} aria-label={`Remove photo ${i + 1}`} onClick={() => confirmFirst('Remove this photo?', "It won't be saved with this VOR.", 'Remove photo', () => void deletePhoto(p.id))}><img src={p.url} alt="" /><span>Remove</span></button>)}
        </div>
      )}
      <div class="pair">
        <label class="btn file icon-btn"><Icon d="M3 7h4l2-3h6l2 3h4v13H3zM16 13a4 4 0 1 1-8 0 4 4 0 0 1 8 0" />{busy ? 'Saving…' : 'Take photo'}
          <input type="file" accept="image/*" capture="environment" disabled={busy} onChange={(e) => void add(e.currentTarget)} /></label>
        <label class="btn file icon-btn"><Icon d="M3 4h18v16H3zM3 16l5-5 5 5 3-3 5 5M16 9v0" />Choose
          <input type="file" accept="image/*" multiple disabled={busy} onChange={(e) => void add(e.currentTarget)} /></label>
      </div>
    </div>
  );
}

export function PhotoPage({ jobId, photoId }: { jobId: string; photoId: string }) {
  const photos = usePhotos(jobId);
  const p = photos?.find((x) => x.id === photoId);
  const home = `/job/${jobId}`;
  if (!p) return <Page title={photos ? "This photo isn't here any more" : 'Photo'} fallback={home}>{null}</Page>;
  const share = () => saveFile(new File([p.data], `vor-photo-${toInput(p.createdAt).replace('T', '-').replace(':', '')}.jpg`, { type: p.type }));
  return (
    <Page title="Photo" fallback={home} action={<button class="btn primary" onClick={() => void share()}>Share or save</button>}>
      <p class="muted">{fmtDateTime(p.createdAt)}</p>
      <img class="photo-full" src={p.url} alt={`Photo taken ${fmtDateTime(p.createdAt)}`} />
      <button class="btn danger-text" onClick={() => confirmFirst('Delete this photo?', 'It will be removed from this VOR.', 'Delete photo', () => {
        void deletePhoto(p.id).then((ok) => { if (ok) back(home); });
      })}>Delete photo</button>
    </Page>
  );
}
