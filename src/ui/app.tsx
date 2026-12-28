import type { ComponentType } from 'preact';
import { useEffect, useState } from 'preact/hooks';
import { applyUpdate, updateReady } from '../data/pwa';
import { toast, undo, vehicles } from '../data/store';
import { searchVehicles } from '../domain/reg';
import { ConfirmDialog, VehicleRow } from './components';
import { go, parsePath, path } from './router';
import { Dashboard } from './screens/dashboard';
import { Fleet, VehicleForm, VehiclePage } from './screens/fleet';
import { EventPage, FaultPage, FixPage, JobEdit, JobPage, StatusPage } from './screens/job';
import { LogVor } from './screens/log';
import { BackupPage, HelpPage, More, ReasonsPage } from './screens/more';
import { CalendarPage, DailyLog, ExportPage } from './screens/daily';
import { CatalogueForm, CataloguePage } from './screens/catalogue';
import { HistoryPage } from './screens/history';
import { ImportPage } from './screens/import';
import { PartPage, PartsScreen } from './screens/parts';
import { PhotoPage } from './screens/photos';
import { StatsPage } from './screens/stats';
import { NotePage, NotesPage } from './screens/notes';

const TABS: { to: string; label: string; icon: string; screen: ComponentType }[] = [
  { to: '/', label: 'Dashboard', icon: 'M3 12 12 4l9 8M6 10v10h12V10M10 20v-6h4v6', screen: Dashboard },
  { to: '/daily', label: 'Daily Log', icon: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4M8 14h4', screen: DailyLog },
  { to: '/fleet', label: 'Fleet', icon: 'M2 6h12v11H2zM14 10h4l4 4v3h-8M6 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4M17.5 19.5a2 2 0 1 0 0-4 2 2 0 0 0 0 4', screen: Fleet },
  { to: '/parts', label: 'Parts', icon: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9', screen: PartsScreen },
  { to: '/more', label: 'More', icon: 'M4 7h16M4 12h16M4 17h16', screen: More },
];

function MainScreen({ tab }: { tab: (typeof TABS)[number] }) {
  const [query, setQuery] = useState('');
  const found = searchVehicles(vehicles.value, query);
  const Screen = tab.screen;
  return (
    <>
      <header class="top">
        <input
          type="search" class="search" aria-label="Find a vehicle" placeholder="Find: last 3 of reg" value={query}
          autocapitalize="characters" autocomplete="off" autocorrect="off" spellcheck={false}
          onInput={(e) => setQuery(e.currentTarget.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && found.length === 1) go(`/vehicle/${found[0]!.id}`); }}
        />
      </header>
      <main class="page main">
        {query.trim() ? (
          <div class="list" aria-live="polite">
            {found.map((v) => <VehicleRow key={v.id} vehicle={v} onPick={() => go(`/vehicle/${v.id}`)} />)}
            {!found.length && <div class="empty"><h2>No vehicle matches "{query.trim().toUpperCase()}"</h2><p>Tap + VOR to log it and add it to the fleet in one go.</p></div>}
          </div>
        ) : <Screen />}
      </main>
      <div class="dock">
        <button class="btn vor-btn" onClick={() => go(query.trim() && !found.length ? `/log?q=${encodeURIComponent(query)}` : '/log')}>+ VOR</button>
        <nav aria-label="Main">
          {TABS.map((t) => (
            <button key={t.to} aria-current={t === tab ? 'page' : undefined} onClick={() => { setQuery(''); if (t !== tab) go(t.to); }}>
              <svg viewBox="0 0 24 24" aria-hidden="true"><path d={t.icon} /></svg>{t.label}
            </button>
          ))}
        </nav>
      </div>
    </>
  );
}

function Screen() {
  const { parts, query } = parsePath(path.value);
  const [a, id = '', sub, subId] = parts;
  const key = path.value;
  if (a === 'log') return <LogVor key={key} query={query} />;
  if (a === 'vehicle') {
    if (id === 'new') return <VehicleForm key={key} />;
    return sub === 'edit' ? <VehicleForm key={key} id={id} /> : <VehiclePage key={key} id={id} />;
  }
  if (a === 'job') {
    if (sub === 'fix') return <FixPage key={key} id={id} />;
    if (sub === 'edit') return <JobEdit key={key} id={id} />;
    if (sub === 'status') return <StatusPage key={key} id={id} />;
    if (sub === 'fault') return <FaultPage key={key} id={id} faultId={subId} />;
    if (sub === 'part') return <PartPage key={key} id={id} partId={subId ?? 'new'} />;
    if (sub === 'photo') return <PhotoPage key={key} jobId={id} photoId={subId ?? ''} />;
    if (sub === 'event') return <EventPage key={key} id={id} eventId={subId ?? ''} />;
    return <JobPage key={key} id={id} already={query.has('already')} />;
  }
  if (a === 'calendar') return <CalendarPage month={query.get('m')} />;
  if (a === 'import') return <ImportPage />;
  if (a === 'export') return <ExportPage />;
  if (a === 'history') return <HistoryPage query={query} />;
  if (a === 'catalogue') return id ? <CatalogueForm key={key} id={id} model={query.get('m')} /> : <CataloguePage key={key} model={query.get('m')} />;
  if (a === 'stats') return <StatsPage />;
  if (a === 'notes') return id ? <NotePage key={key} id={id} /> : <NotesPage />;
  if (a === 'backup') return <BackupPage />;
  if (a === 'reasons') return <ReasonsPage />;
  if (a === 'help') return <HelpPage />;
  return <MainScreen tab={TABS.find((t) => t.to === `/${a ?? ''}`) ?? TABS[0]!} />;
}

function Toast() {
  const t = toast.value;
  useEffect(() => {
    if (!t) return;
    const id = setTimeout(() => { if (toast.value === t) toast.value = null; }, t.undo ? 9000 : t.error ? 12000 : 3500);
    return () => clearTimeout(id);
  }, [t]);
  return (
    <div class="toasts" role="status">
      {updateReady.value && <div class="toast"><span>App update ready</span><button onClick={applyUpdate}>Restart</button></div>}
      {t && (
        <div class={`toast${t.error ? ' bad' : ''}`} key={t.key}>
          <span>{t.text}</span>
          {t.undo ? <button onClick={() => void undo()}>Undo</button> : <button onClick={() => { toast.value = null; }}>Close</button>}
        </div>
      )}
    </div>
  );
}

export const App = () => <><Screen /><Toast /><ConfirmDialog /></>;
