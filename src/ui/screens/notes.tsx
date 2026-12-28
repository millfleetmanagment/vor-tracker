import { useState } from 'preact/hooks';
import { deleteNote, saveNote, uid } from '../../data/actions';
import { db, notes } from '../../data/store';
import { fmtDateTime } from '../../domain/time';
import type { Note } from '../../domain/types';
import { Area, confirmFirst, Empty, Page, Tag, useDraft } from '../components';
import { back, go } from '../router';
import { Missing } from './fleet';

export function NoteCard({ note }: { note: Note }) {
  const [title, ...rest] = note.text.split('\n');
  return (
    <button class="card note" onClick={() => go(`/notes/${note.id}`)}>
      <span class="note-top"><b>{title}</b>{note.pinned && <Tag tone="plain">Pinned</Tag>}</span>
      {rest.join('').trim() && <span class="pre clamp">{rest.join('\n').trim()}</span>}
      <small class="muted">{fmtDateTime(note.updatedAt)}</small>
    </button>
  );
}

export function NotesPage() {
  const [query, setQuery] = useState('');
  const shown = notes.value.filter((n) => n.text.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <Page title="Notes" fallback="/more" action={<button class="btn primary" onClick={() => go('/notes/new')}>New note</button>}>
      {notes.value.length > 3 && <input type="search" aria-label="Search notes" placeholder="Search notes" value={query} onInput={(e) => setQuery(e.currentTarget.value)} />}
      <div class="list">{shown.map((n) => <NoteCard key={n.id} note={n} />)}</div>
      {!shown.length && (notes.value.length
        ? <Empty title="No notes match" />
        : <Empty title="No notes yet"><p>Keep phone numbers, torque settings, or jobs to chase here. Pin one to see it on the Dashboard.</p></Empty>)}
    </Page>
  );
}

export function NotePage({ id }: { id: string }) {
  const old = db.value.notes.get(id);
  const { value: f, update, clear, banner } = useDraft(`general-note:${id}`, () => ({ text: old?.text ?? '', pinned: old?.pinned ?? false }));
  const [error, setError] = useState<string | null>(null);
  if (id !== 'new' && !old) return <Missing what="note" />;
  const save = async () => {
    if (!f.text.trim()) return setError('Write something first.');
    const t = Date.now();
    if (!(await saveNote({ id: old?.id ?? uid(), text: f.text.trim(), pinned: f.pinned, createdAt: old?.createdAt ?? t, updatedAt: t }))) return;
    clear();
    back('/notes');
  };
  return (
    <Page title={old ? 'Edit note' : 'New note'} fallback="/notes" error={error} action={<button class="btn primary" onClick={() => void save()}>Save note</button>}>
      {banner}
      <Area label="Note (the first line is the title)" rows={9} value={f.text} onValue={(text) => { setError(null); update({ text }); }} />
      <label class="tick card"><input type="checkbox" checked={f.pinned} onChange={(e) => update({ pinned: e.currentTarget.checked })} /><span><b>Pin to Dashboard</b></span></label>
      {old && <button class="btn danger-text" onClick={() => confirmFirst('Delete this note?', old.text.split('\n')[0]!, 'Delete note', () => {
        void deleteNote(old.id).then((ok) => { if (ok) { clear(); back('/notes'); } });
      })}>Delete note</button>}
    </Page>
  );
}
