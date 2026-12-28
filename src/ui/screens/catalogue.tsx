import { useState } from 'preact/hooks';
import { deleteCatalogueItem, saveCatalogueItem, uid } from '../../data/actions';
import { catalogue, db, jobs, vehicles } from '../../data/store';
import { findByPartNo, fits, fitsText, modelsIn, sameModel, searchCatalogue } from '../../domain/catalogue';
import type { CatalogueItem } from '../../domain/types';
import { Area, confirmFirst, copyText, Empty, Page, Text, useDraft } from '../components';
import { back, go } from '../router';
import { Missing } from './fleet';

export const suppliers = () =>
  [...new Set([...jobs.value.flatMap((j) => j.parts), ...catalogue.value].map((p) => p.supplier).filter(Boolean))].sort();

export function CataloguePage({ model: start }: { model: string | null }) {
  const [query, setQuery] = useState('');
  const [model, setModel] = useState(start ?? '');
  const [limit, setLimit] = useState(50);
  const models = modelsIn(vehicles.value, catalogue.value);
  const forModel = catalogue.value.filter((i) => !model || fits(i, model));
  const shown = searchCatalogue(forModel, query);
  return (
    <Page title="Parts catalogue" fallback="/parts"
      action={<button class="btn primary" onClick={() => go(`/catalogue/new${model ? `?m=${encodeURIComponent(model)}` : ''}`)}>Add a part</button>}>
      {models.length > 0 && (
        <label class="field"><span class="label">Make and model</span>
          <select value={model} onChange={(e) => { setModel(e.currentTarget.value); setLimit(50); }}>
            <option value="">All ({catalogue.value.length})</option>
            {model && !models.some((m) => m.model === model) && <option value={model}>{model}</option>}
            {models.map((m) => <option key={m.model} value={m.model}>{m.model} ({catalogue.value.filter((i) => fits(i, m.model)).length})</option>)}
          </select>
        </label>
      )}
      {catalogue.value.length > 0 && <input type="search" aria-label="Search the catalogue" placeholder="Part number or name" autocomplete="off" autocorrect="off" spellcheck={false} value={query} onInput={(e) => { setQuery(e.currentTarget.value); setLimit(50); }} />}
      <div class="list">
        {shown.slice(0, limit).map((i) => (
          <div class="card part" key={i.id}>
            <button class="part-main" aria-label={`Edit ${i.name}, ${i.partNo}`} onClick={() => go(`/catalogue/${i.id}`)}>
              <b>{i.name}</b>
              <span class="part-no">{i.partNo}</span>
              {i.supplier && <span>{i.supplier}</span>}
              {!model && <span class="muted">Fits: {fitsText(i)}</span>}
              {i.notes && <span class="muted pre">{i.notes}</span>}
            </button>
            <button class="btn small" aria-label={`Copy part number ${i.partNo}`} onClick={() => void copyText(i.partNo, `${i.partNo} copied`)}>Copy</button>
          </div>
        ))}
      </div>
      {shown.length > limit && <button class="btn" onClick={() => setLimit(limit + 100)}>Show more ({shown.length - limit} left)</button>}
      {!shown.length && (query.trim()
        ? <Empty title={`No parts match "${query.trim()}"`} />
        : <Empty title={model ? 'No parts for this model yet' : 'No parts yet'}><p>Add part numbers you use often. They'll be offered when you add a part to a VOR.</p></Empty>)}
    </Page>
  );
}

export function CatalogueForm({ id, model }: { id: string; model: string | null }) {
  const old = db.value.catalogue.get(id);
  const { value: f, update, clear, banner } = useDraft(`catalogue:${id}:${model ?? ''}`, () => ({
    name: old?.name ?? '', partNo: old?.partNo ?? '', supplier: old?.supplier ?? '', notes: old?.notes ?? '', models: old?.models ?? (model ? [model] : []),
  }));
  const [error, setError] = useState<string | null>(null);
  if (id !== 'new' && !old) return <Missing what="part" />;
  const set = (p: Partial<typeof f>) => { setError(null); update(p); };
  const models = modelsIn(vehicles.value, [...catalogue.value, { models: f.models } as CatalogueItem]);
  const twin = findByPartNo(catalogue.value.filter((i) => i.id !== id), f.partNo);
  const on = (m: string) => f.models.some((x) => sameModel(x, m));
  const save = async (another: boolean) => {
    if (!f.partNo.trim()) return setError('Enter the part number.');
    if (!f.name.trim()) return setError('Enter what the part is.');
    if (twin) return setError(`${twin.partNo} is already in the catalogue: ${twin.name}.`);
    const item: CatalogueItem = {
      id: old?.id ?? uid(), name: f.name.trim(), partNo: f.partNo.trim().toUpperCase(), supplier: f.supplier.trim(), notes: f.notes.trim(), models: f.models, createdAt: old?.createdAt ?? Date.now(),
    };
    if (!(await saveCatalogueItem(item))) return;
    if (another) {
      // Same models and supplier, ready for the next number.
      update({ name: '', partNo: '', notes: '' });
      clear();
      document.querySelector<HTMLInputElement>('#part-no input')?.focus();
      return;
    }
    clear();
    back('/catalogue');
  };
  return (
    <Page title={old ? 'Edit catalogue part' : 'Add to catalogue'} fallback="/catalogue" error={error} action={<button class="btn primary" onClick={() => void save(false)}>Save part</button>}>
      {banner}
      <div id="part-no"><Text label="Part number" value={f.partNo} onValue={(partNo) => set({ partNo })} autocapitalize="characters" autocorrect="off" spellcheck={false} /></div>
      {twin && <div class="notice"><span>Already in the catalogue: {twin.name}.</span><button class="btn small" onClick={() => go(`/catalogue/${twin.id}`)}>Open</button></div>}
      <Text label="What it is" value={f.name} onValue={(name) => set({ name })} placeholder="e.g. Front brake pads" />
      <fieldset class="field ticks">
        <legend class="label">Fits</legend>
        <span class="hint">{f.models.length ? `${f.models.length} chosen` : 'None ticked means it fits any vehicle.'}</span>
        {models.map((m) => (
          <label class="tick card" key={m.model}>
            <input type="checkbox" checked={on(m.model)} onChange={() => set({ models: on(m.model) ? f.models.filter((x) => !sameModel(x, m.model)) : [...f.models, m.model] })} />
            <span><b>{m.model}</b><small class="muted">{m.vehicles === 1 ? '1 vehicle' : `${m.vehicles} vehicles`}</small></span>
          </label>
        ))}
        {!models.length && <span class="muted">Add a make and model to your vehicles and they'll be listed here.</span>}
      </fieldset>
      <Text label="Supplier" value={f.supplier} onValue={(supplier) => set({ supplier })} suggestions={suppliers()} />
      <Area label="Notes" value={f.notes} onValue={(notes) => set({ notes })} rows={2} />
      {!old && <button class="btn" onClick={() => void save(true)}>Save and add another</button>}
      {old && <button class="btn danger-text" onClick={() => confirmFirst('Delete from the catalogue?', `${old.partNo}, ${old.name}. Parts already on VORs are not affected.`, 'Delete part', () => {
        void deleteCatalogueItem(old).then((ok) => { if (ok) { clear(); back('/catalogue'); } });
      })}>Delete from catalogue</button>}
    </Page>
  );
}

/** Catalogue parts to choose from while adding a part to a VOR. This vehicle's parts come first. */
export function CataloguePick({ model, name, partNo, onPick }: { model: string; name: string; partNo: string; onPick: (i: CatalogueItem) => void }) {
  const all = catalogue.value;
  const query = (partNo.trim() || name).trim();
  if (!all.length || findByPartNo(all, partNo)) return null;
  const right = all.filter((i) => fits(i, model));
  const found = searchCatalogue(query ? [...right, ...all.filter((i) => !fits(i, model))] : right, query);
  if (!found.length) return null;
  return (
    <section class="field" aria-label="From your catalogue">
      <span class="label">From your catalogue</span>
      <div class="list">
        {found.slice(0, 5).map((i) => (
          <button type="button" class="card pickpart" key={i.id} onClick={() => onPick(i)}>
            <b>{i.name}</b><span class="part-no">{i.partNo}</span>
            {!fits(i, model) && <span class="late-text">Not listed for this vehicle. Fits: {fitsText(i)}</span>}
          </button>
        ))}
      </div>
      {found.length > 5 && <span class="hint">{found.length - 5} more. Type a name or number to narrow it down.</span>}
    </section>
  );
}
