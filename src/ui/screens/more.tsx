import { useState } from 'preact/hooks';
import { clearSample, hideCategory, loadSample, recordBackup, saveCategory } from '../../data/actions';
import { saveFile } from '../../data/files';
import { checkForUpdate, isInstalled, isIos, offlineReady, persisted } from '../../data/pwa';
import { categories, db, exportAll, jobs, metaNumber, notes, restoreAll, toast, vehicles } from '../../data/store';
import { decodeBackup, encodeBackup, type Backup } from '../../domain/backup';
import { fmtDateTime, toInput } from '../../domain/time';
import { Choice, confirmFirst, Icon, Page, Text } from '../components';
import { go } from '../router';
import { backupDue } from './dashboard';

type Theme = 'auto' | 'light' | 'dark';
const readTheme = (): Theme => (document.documentElement.dataset.theme as Theme) || 'auto';
function applyTheme(t: Theme) {
  if (t === 'auto') {
    delete document.documentElement.dataset.theme;
    localStorage.removeItem('vor-theme');
  } else {
    document.documentElement.dataset.theme = t;
    localStorage.setItem('vor-theme', t);
  }
}

const Item = ({ icon, title, text, to }: { icon: string; title: string; text: string; to: string }) => (
  <button class="card row" onClick={() => go(to)}><Icon d={icon} /><span class="grow"><b>{title}</b><span class="muted">{text}</span></span></button>
);

export function More() {
  const [theme, setTheme] = useState(readTheme);
  const hasSample = vehicles.value.some((v) => v.sample) || jobs.value.some((j) => j.sample);
  const last = metaNumber('lastBackupAt');
  return (
    <>
      <h1>More</h1>
      <div class="list">
        <Item icon="M5 3h14v18H5zM9 8h6M9 12h6M9 16h3" title="Notes" text={notes.value.length ? `${notes.value.length} saved` : 'Anything worth remembering'} to="/notes" />
        <Item icon="M12 7v5l3.500 2M3.500 12a8.500 8.500 0 1 0 2.500-6L3.500 8.500M3.500 4v4.500H8" title="History" text="Closed jobs, with filters and export" to="/history" />
        <Item icon="M5 20V10M12 20V4M19 20v-7M3 20h18" title="Stats" text="Reasons, averages and worst vehicles" to="/stats" />
        <Item icon="M4 6h16v14H4zM4 10h16M8 3v4M16 3v4" title="Calendar" text="What went VOR and returned each day" to="/calendar" />
        <Item icon="M12 3v12M7 10l5 5 5-5M4 20h16" title="Export daily log" text="Any dates, as a spreadsheet file" to="/export" />
        <button class="card row" onClick={() => go('/backup')}><Icon d="M4 7c0-5 16-5 16 0v10c0 5-16 5-16 0zM4 7c0 5 16 5 16 0M4 12c0 5 16 5 16 0" /><span class="grow"><b>Backup and restore</b><span class="muted">{backupDue() ?? (last ? `Last backed up ${fmtDateTime(last)}` : 'Not backed up yet')}</span></span></button>
        <Item icon="M12 15V3M7 8l5-5 5 5M4 20h16" title="Import vehicles" text="From a spreadsheet or CSV file" to="/import" />
        <button class="card row" onClick={() => go('/reasons')}><Icon d="M4 6h2M4 12h2M4 18h2M10 6h10M10 12h10M10 18h10" /><span class="grow"><b>Reasons</b><span class="muted">Edit the list you choose from</span></span></button>
        <button class="card row" onClick={() => go('/help')}><Icon d="M7 2.500h10v19H7zM11 18.500h2" /><span class="grow"><b>Install and offline</b><span class="muted">{isInstalled() ? 'Installed on this phone' : 'How to add it to your home screen'}</span></span></button>
      </div>
      <Choice label="Screen colours" value={theme} onValue={(t) => { applyTheme(t); setTheme(t); }}
        options={[{ value: 'auto', label: 'Match phone' }, { value: 'light', label: 'Light' }, { value: 'dark', label: 'Dark' }]} />
      <h2>Sample data</h2>
      {hasSample
        ? <><p class="muted">Clearing removes only the made-up vehicles and their VORs.</p><button class="btn" onClick={() => void clearSample()}>Clear sample data</button></>
        : <><p class="muted">Adds seven made-up vehicles to try things out.</p><button class="btn" onClick={() => void loadSample()}>Add sample data</button></>}
      <Version />
    </>
  );
}

function Version() {
  const [busy, setBusy] = useState(false);
  const check = async () => {
    setBusy(true);
    const result = await checkForUpdate();
    setBusy(false);
    const text = { latest: 'You have the latest version', found: 'Update found. Tap Restart when it appears.', offline: "Couldn't check. Try again with signal." }[result];
    toast.value = { text, key: Date.now() };
  };
  return (
    <>
      <h2>App version</h2>
      <p class="muted">{fmtDateTime(__BUILT__)}</p>
      <button class="btn" disabled={busy} onClick={() => void check()}>{busy ? 'Checking…' : 'Check for updates'}</button>
    </>
  );
}

export function BackupPage() {
  const [ready, setReady] = useState<{ file: File; at: number } | null>(null);
  const [busy, setBusy] = useState(false);
  const [found, setFound] = useState<Backup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const last = metaNumber('lastBackupAt');

  const send = async (b: { file: File; at: number }) => {
    const result = await saveFile(b.file);
    if (result === 'tap-again') return setReady(b);
    setReady(null);
    if (result === 'saved' && (await recordBackup(b.at))) toast.value = { text: 'Backup saved', key: Date.now() };
  };
  const backup = async () => {
    setBusy(true);
    setError(null);
    try {
      const at = Date.now();
      const name = `vor-tracker-backup-${toInput(at).replace('T', '-').replace(':', '')}.json`;
      await send({ file: new File(encodeBackup(await exportAll(), at), name, { type: 'application/json' }), at });
    } catch (e) {
      console.error(e);
      setError("The backup couldn't be made. Try again.");
    } finally {
      setBusy(false);
    }
  };
  const read = async (file: File | undefined) => {
    setFound(null);
    setError(null);
    if (!file) return;
    try {
      setFound(decodeBackup(await file.text()));
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const count = (v: number, j: number, p?: number) => `${v} vehicles, ${j} VORs${p === undefined ? '' : `, ${p} photos`}`;
  return (
    <Page title="Backup and restore" fallback="/more">
      <p>{last ? <>Last backed up <b>{fmtDateTime(last)}</b>.</> : 'Not backed up yet.'}</p>
      <button class="btn primary" disabled={busy} onClick={() => void (ready ? send(ready) : backup())}>{busy ? 'Making backup…' : ready ? 'Backup ready: tap to save' : 'Back up now'}</button>
      <p class="muted">One file with everything in it. On iPhone, choose Save to Files. It isn't encrypted, so keep it somewhere private.</p>
      <h2>Restore</h2>
      <p class="muted">Choose a backup file. It's checked first, and nothing changes until you confirm.</p>
      <label class="btn file">Choose backup file<input type="file" onChange={(e) => { void read(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} /></label>
      {error && <p class="error" role="alert">{error}</p>}
      {found && (
        <div class="notice late col">
          <span><b>Backup from {fmtDateTime(found.createdAt)}</b><br />{count(found.data.vehicles.length, found.data.jobs.length, found.data.photos.length)}</span>
          <span>This replaces everything on this phone now: {count(vehicles.value.length, jobs.value.length)}.</span>
          <button class="btn danger" onClick={() => confirmFirst('Replace all data?', "The data on this phone now will be gone. You can't undo this, so back up first if you might need it.", 'Replace with backup', () => {
            restoreAll(found.data, found.createdAt).then(
              () => { setFound(null); toast.value = { text: 'Backup restored', key: Date.now() }; go('/', true); },
              (e: unknown) => { console.error(e); setError('The restore failed. Your existing data has not been changed.'); },
            );
          })}>Restore this backup</button>
        </div>
      )}
    </Page>
  );
}

export function ReasonsPage() {
  const [editing, setEditing] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const save = async () => {
    const clean = name.trim();
    if (!clean) return setError('Enter a name.');
    const twin = categories.value.find((c) => c.id !== editing && c.name.toLowerCase() === clean.toLowerCase());
    if (twin) return setError(twin.hidden ? `${twin.name} was removed earlier. Bring it back below.` : `${twin.name} is already in the list.`);
    const old = editing ? db.value.categories.get(editing) : undefined;
    const order = old?.order ?? Math.max(0, ...categories.value.map((c) => c.order)) + 1;
    if (await saveCategory(editing, clean, order)) { setEditing(null); setName(''); setError(null); }
  };
  const shown = categories.value.filter((c) => !c.hidden);
  const hidden = categories.value.filter((c) => c.hidden);
  return (
    <Page title="Reasons" fallback="/more" error={error} action={name.trim() ? <button class="btn primary" onClick={() => void save()}>{editing ? 'Save change' : 'Add reason'}</button> : undefined}>
      <p class="muted">Changes apply to new faults only. Old records keep the name they were logged with.</p>
      <Text label={editing ? 'Rename reason' : 'New reason'} value={name} onValue={(v) => { setError(null); setName(v); }} />
      <div class="list">
        {shown.map((c) => (
          <div class="card row" key={c.id}>
            <b class="grow">{c.name}</b>
            <button class="btn small" aria-label={`Rename ${c.name}`} onClick={() => { setEditing(c.id); setName(c.name); scrollTo(0, 0); }}>Rename</button>
            <button class="btn small" aria-label={`Remove ${c.name}`} disabled={shown.length === 1} onClick={() => void hideCategory(c.id, true)}>Remove</button>
          </div>
        ))}
      </div>
      {hidden.length > 0 && <><h2>Removed</h2><div class="list">{hidden.map((c) => (
        <div class="card row" key={c.id}><span class="grow muted">{c.name}</span><button class="btn small" onClick={() => void hideCategory(c.id, false)}>Bring back</button></div>
      ))}</div></>}
    </Page>
  );
}

export function HelpPage() {
  return (
    <Page title="Install and offline" fallback="/more">
      {isInstalled() ? <p><b>Installed.</b> You're using the home screen app.</p> : isIos() ? (
        <ol class="steps">
          <li>In Safari, tap the <b>Share</b> button (a square with an arrow pointing up). It may be behind the three dots.</li>
          <li>Scroll down and tap <b>Add to Home Screen</b>.</li>
          <li>If you see <b>Open as Web App</b>, leave it on. Tap <b>Add</b>.</li>
          <li>Open VOR Tracker from your home screen <b>once while you have signal</b>.</li>
          <li>Add your real vehicles there, not in Safari.</li>
        </ol>
      ) : <p>Open your browser's menu and choose <b>Install app</b> or <b>Add to home screen</b>.</p>}
      <dl class="facts">
        <div><dt>Works offline</dt><dd>{offlineReady.value ? 'Ready' : 'Not yet: keep it open with signal'}</dd></div>
        <div><dt>Storage protected</dt><dd>{persisted.value ? 'Yes' : 'Not confirmed by the phone'}</dd></div>
      </dl>
      <p class="muted">Your data stays on this phone. Deleting the app from your home screen deletes its data, so back up first.</p>
    </Page>
  );
}
