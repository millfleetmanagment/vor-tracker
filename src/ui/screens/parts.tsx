import { useState } from 'preact/hooks';
import { currentStatus, removePart, savePart, startRepair, uid } from '../../data/actions';
import { catalogue, db, jobs, lookup, now, openJobs } from '../../data/store';
import { findByPartNo, fits } from '../../domain/catalogue';
import { byUrgency } from '../../domain/jobs';
import { checkPart, outstanding, partLabel, partStage, readyToFit, STAGE_LABEL } from '../../domain/parts';
import { partsText } from '../../domain/report';
import { dateOf, fmtDate } from '../../domain/time';
import type { Job, Part, PartStage } from '../../domain/types';
import { Chassis, Choice, confirmFirst, copyText, DateField, Empty, Icon, Page, Plates, Tag, Text, useDraft } from '../components';
import { back, go } from '../router';
import { CataloguePick, suppliers } from './catalogue';
import { Missing } from './fleet';

const allParts = () => jobs.value.flatMap((j) => j.parts);
const names = () => [...new Set(allParts().map((p) => p.name))].sort();

const when = (p: Part) =>
  p.arrivedOn ? `Arrived ${fmtDate(p.arrivedOn)}` : p.orderedOn ? `Ordered ${fmtDate(p.orderedOn)}` : `Needed since ${fmtDate(p.neededOn)}`;

/** One part, with a single tap to move it on: needed, ordered, arrived. */
function PartCard({ job, part, showVehicle }: { job: Job; part: Part; showVehicle?: boolean }) {
  const stage = partStage(part);
  const today = () => dateOf(Date.now());
  return (
    <div class={`card part ${stage}`}>
      <button class="part-main" aria-label={`Edit ${part.name}`} onClick={() => go(`/job/${job.id}/part/${part.id}`)}>
        {showVehicle && <span class="job-top"><Plates vehicle={lookup.vehicle(job.vehicleId)} />{job.priority === 'urgent' && <Tag tone="urgent">Urgent</Tag>}</span>}
        <b>{part.qty > 1 && `${part.qty} × `}{part.name}</b>
        {(part.partNo || part.supplier) && <span>{[part.partNo, part.supplier].filter(Boolean).join(', ')}</span>}
        <span class="muted">{when(part)}</span>
      </button>
      {stage === 'needed' && <button class="btn small" onClick={() => void savePart(job, { ...part, orderedOn: today() })}>Mark ordered</button>}
      {stage === 'ordered' && <button class="btn small" onClick={() => void savePart(job, { ...part, arrivedOn: today() })}>Mark arrived</button>}
      {stage === 'arrived' && <Tag tone="plain">Arrived</Tag>}
    </div>
  );
}

const CatalogueLink = () => (
  <button class="card row" onClick={() => go('/catalogue')}>
    <Icon d="M4 4.500h6a2 2 0 0 1 2 2V20a2 2 0 0 0-2-2H4zM20 4.500h-6a2 2 0 0 0-2 2V20a2 2 0 0 1 2-2h6z" />
    <span class="grow"><b>Parts catalogue</b><span class="muted">{catalogue.value.length ? `${catalogue.value.length} saved part ${catalogue.value.length === 1 ? 'number' : 'numbers'}` : 'Save the part numbers you use'}</span></span>
  </button>
);

export function PartsScreen() {
  const open = [...openJobs.value].sort(byUrgency);
  const group = (stage: PartStage) => open.flatMap((job) => job.parts.filter((p) => partStage(p) === stage).map((part) => ({ job, part })));
  const needed = group('needed');
  const ordered = group('ordered');
  const ready = open.filter(readyToFit);
  if (!needed.length && !ordered.length && !ready.length) {
    return <><h1>Parts</h1><CatalogueLink /><Empty title="No parts outstanding"><p>Open a VOR and tap "Add a part". Everything you're waiting for shows up here.</p></Empty></>;
  }
  const section = (title: string, list: typeof needed, none: string) => (
    <section class="day-section">
      <h2>{title} <span class="num">{list.length}</span></h2>
      {list.length ? <div class="list">{list.map((x) => <PartCard key={x.part.id} {...x} showVehicle />)}</div> : <p class="muted">{none}</p>}
    </section>
  );
  return (
    <>
      <div class="section-head"><h1>Parts</h1><button class="btn small" onClick={() => void copyText(partsText(open, lookup, Date.now()), 'Parts list copied')}>Copy parts list</button></div>
      <CatalogueLink />
      {ready.length > 0 && (
        <section class="day-section">
          <h2>Ready to fit <span class="num">{ready.length}</span></h2>
          <div class="list">
            {ready.map((j) => (
              <button class="card entry" key={j.id} onClick={() => go(`/job/${j.id}`)}>
                <span class="job-top"><Plates vehicle={lookup.vehicle(j.vehicleId)} /><Tag tone="ready">Ready to fit</Tag></span>
                <span>{j.parts.map(partLabel).join(', ')}</span>
              </button>
            ))}
          </div>
        </section>
      )}
      {section('Needed', needed, 'Nothing to order.')}
      {section('Ordered', ordered, 'Nothing on order.')}
    </>
  );
}

/** The parts block on a VOR. */
export function JobParts({ job }: { job: Job }) {
  const open = job.returnedAt === null;
  const ready = readyToFit(job);
  if (!open && !job.parts.length) return null;
  return (
    <>
      <h2>Parts {job.parts.length > 0 && <span class="num">{job.parts.length}</span>}</h2>
      {ready && (
        <div class="notice ready">
          <span><b>Ready to fit.</b> {job.parts.length === 1 ? 'The part has' : 'All parts have'} arrived.</span>
          {currentStatus(job)?.status !== 'repair' && <button class="btn small" onClick={() => void startRepair(job)}>Start repair</button>}
        </div>
      )}
      {job.parts.length > 0 && <div class="list">{job.parts.map((p) => <PartCard key={p.id} job={job} part={p} />)}</div>}
      {open && <button class="btn" onClick={() => go(`/job/${job.id}/part/new`)}>Add a part</button>}
    </>
  );
}

export function PartPage({ id, partId }: { id: string; partId: string }) {
  const job = db.value.jobs.get(id);
  const old = job?.parts.find((p) => p.id === partId);
  const today = dateOf(now.value);
  const status = job ? (currentStatus(job)?.status ?? 'diagnosis') : 'diagnosis';
  const { value: f, update, clear, banner } = useDraft(`part:${id}:${partId}`, () => ({
    name: old?.name ?? '', partNo: old?.partNo ?? '', qty: String(old?.qty ?? 1), supplier: old?.supplier ?? '', stage: (old ? partStage(old) : 'needed') as PartStage,
    neededOn: old?.neededOn ?? today, orderedOn: old?.orderedOn ?? '', arrivedOn: old?.arrivedOn ?? '', awaiting: !old && status === 'diagnosis', keep: false,
  }));
  const [error, setError] = useState<string | null>(null);
  if (!job || (partId !== 'new' && !old)) return <Missing what="part" />;
  const set = (p: Partial<typeof f>) => { setError(null); update(p); };
  const setStage = (stage: PartStage) => set({
    stage,
    orderedOn: stage === 'ordered' ? f.orderedOn || today : f.orderedOn,
    arrivedOn: stage === 'arrived' ? f.arrivedOn || today : f.arrivedOn,
  });
  const qty = Number(f.qty);
  const canAwait = !old && job.returnedAt === null && status !== 'parts' && f.stage !== 'arrived';
  const model = db.value.vehicles.get(job.vehicleId)?.makeModel ?? '';
  const known = findByPartNo(catalogue.value, f.partNo);
  // Offered when the number is new, or is saved but not for this make and model.
  const canKeep = f.partNo.trim() !== '' && f.name.trim() !== '' && (!known || !fits(known, model)) && (!known || model !== '');
  const save = async () => {
    if (!f.neededOn) return setError('Enter the date it was needed.');
    if (f.stage === 'ordered' && !f.orderedOn) return setError('Enter the date it was ordered.');
    if (f.stage === 'arrived' && !f.arrivedOn) return setError('Enter the date it arrived.');
    const part: Part = {
      id: old?.id ?? uid(), name: f.name.trim(), partNo: f.partNo.trim().toUpperCase(), qty, supplier: f.supplier.trim(), neededOn: f.neededOn,
      orderedOn: f.stage === 'needed' ? null : f.orderedOn || null, arrivedOn: f.stage === 'arrived' ? f.arrivedOn : null,
    };
    const problem = checkPart(part, dateOf(Date.now()));
    if (problem) return setError(problem);
    const keep = !canKeep || !f.keep ? undefined
      : known ? { ...known, models: [...known.models, model] }
        : { id: uid(), name: part.name, partNo: part.partNo, supplier: part.supplier, notes: '', models: model ? [model] : [], createdAt: Date.now() };
    if (!(await savePart(job, part, canAwait && f.awaiting, keep))) return;
    clear();
    back(`/job/${id}`);
  };
  return (
    <Page title={old ? 'Edit part' : 'Add a part'} fallback={`/job/${id}`} error={error} action={<button class="btn primary" onClick={() => void save()}>Save part</button>}>
      {banner}
      <Chassis vehicle={db.value.vehicles.get(job.vehicleId)} />
      {!old && <CataloguePick model={model} name={f.name} partNo={f.partNo} onPick={(i) => set({ name: i.name, partNo: i.partNo, supplier: i.supplier || f.supplier })} />}
      <Text label="Part name" value={f.name} onValue={(name) => set({ name })} suggestions={f.name.trim().length > 1 ? names() : []} />
      <Text label="Part number" value={f.partNo} onValue={(partNo) => set({ partNo })} autocapitalize="characters" autocorrect="off" spellcheck={false} />
      {canKeep && <label class="tick card"><input type="checkbox" checked={f.keep} onChange={(e) => set({ keep: e.currentTarget.checked })} /><span><b>{known ? 'It fits this model too' : 'Save to my catalogue'}</b><small class="muted">{model ? `For ${model}` : 'For any vehicle'}</small></span></label>}
      <div class="field" role="group" aria-label="Quantity">
        <span class="label">Quantity</span>
        <div class="stepper">
          <button class="btn" aria-label="One fewer" disabled={!(qty > 1)} onClick={() => set({ qty: String(qty - 1) })}>−</button>
          <input type="text" inputMode="numeric" aria-label="Quantity" value={f.qty} onInput={(e) => set({ qty: e.currentTarget.value })} />
          <button class="btn" aria-label="One more" onClick={() => set({ qty: String((qty || 0) + 1) })}>+</button>
        </div>
      </div>
      <Text label="Supplier" value={f.supplier} onValue={(supplier) => set({ supplier })} suggestions={suppliers()} />
      <Choice label="Stage" value={f.stage} onValue={setStage} options={(['needed', 'ordered', 'arrived'] as const).map((s) => ({ value: s, label: STAGE_LABEL[s] }))} />
      {canAwait && <label class="tick card"><input type="checkbox" checked={f.awaiting} onChange={(e) => set({ awaiting: e.currentTarget.checked })} /><span><b>Set status to Awaiting parts</b></span></label>}
      <DateField label="Needed" value={f.neededOn} onValue={(neededOn) => set({ neededOn })} />
      {f.stage !== 'needed' && <DateField label="Ordered" value={f.orderedOn} onValue={(orderedOn) => set({ orderedOn })} />}
      {f.stage === 'arrived' && <DateField label="Arrived" value={f.arrivedOn} onValue={(arrivedOn) => set({ arrivedOn })} />}
      {old && <button class="btn danger-text" onClick={() => confirmFirst('Delete this part?', partLabel(old), 'Delete part', () => {
        void removePart(job, old).then((ok) => { if (ok) { clear(); back(`/job/${id}`); } });
      })}>Delete part</button>}
    </Page>
  );
}

export const PartsWarning = ({ job }: { job: Job }) => {
  const left = outstanding(job);
  if (!left.length) return null;
  return (
    <div class="notice late col">
      <span><b>{left.length === 1 ? '1 part has' : `${left.length} parts have`} not arrived:</b></span>
      <ul>{left.map((p) => <li key={p.id}>{partLabel(p)}, {partStage(p) === 'ordered' ? 'on order' : 'not ordered'}</li>)}</ul>
    </div>
  );
};
