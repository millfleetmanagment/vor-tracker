import { useState } from 'preact/hooks';
import { importVehicles } from '../../data/actions';
import { vehicles } from '../../data/store';
import { FIELDS, guessColumns, mergeExisting, parseTable, planImport, type Details, type Existing, type Field, type Mapping } from '../../domain/import';
import { Area, Choice, Page, Plate, Tag, useDraft } from '../components';
import { go } from '../router';

const DETAIL_LABEL: Record<keyof Details, string> = { altReg: 'Private plate', chassisNo: 'Chassis number', fleetNo: 'Fleet number', makeModel: 'Make and model', depot: 'Depot', notes: 'Notes' };

/** Excel on Windows often saves CSVs in an older encoding, so fall back to it. */
async function readText(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes[0] === 0x50 && bytes[1] === 0x4b) throw new Error('This is an Excel workbook. Save it as CSV first, or copy the rows and paste them below.');
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export function ImportPage() {
  const { value: f, update, clear, banner } = useDraft<{ text: string; choices: { header: boolean; mapping: Mapping } | null; existing: Existing }>(
    'import-list', () => ({ text: '', choices: null, existing: 'fill' }));
  const [error, setError] = useState<string | null>(null);
  const [limit, setLimit] = useState(30);
  const rows = parseTable(f.text);
  const { header, mapping } = f.choices ?? guessColumns(rows);
  const setText = (text: string) => { setError(null); setLimit(30); update({ text, choices: null, existing: 'fill' }); };
  const setMap = (field: Field, v: string) => update({ choices: { header, mapping: { ...mapping, [field]: v === '' ? null : Number(v) } } });
  const plan = mapping.reg === null ? [] : planImport(rows, header, mapping, vehicles.value);
  const count = (k: string) => plan.filter((r) => r.kind === k).length;
  const updates = plan.filter((r) => mergeExisting(r, f.existing)).length;
  const differing = plan.filter((r) => r.changes.length).length;
  const total = count('new') + updates;
  const width = Math.max(0, ...rows.slice(0, 50).map((r) => r.length));
  const columns = Array.from({ length: width }, (_, i) => {
    const example = rows[header ? 1 : 0]?.[i];
    return `${header && rows[0]?.[i] ? rows[0][i] : `Column ${i + 1}`}${example ? ` (${example.slice(0, 20)})` : ''}`;
  });

  const load = async (file: File | undefined) => {
    if (!file) return;
    try {
      setText(await readText(file));
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const paste = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text.trim()) setText(text);
      else setError('Nothing has been copied yet. Copy your list first.');
    } catch {
      setError("Couldn't paste. Press and hold in the box below, then tap Paste.");
    }
  };
  const added = count('new');
  const vehicleCount = (n: number) => `${n} ${n === 1 ? 'vehicle' : 'vehicles'}`;
  const action = !updates ? `Add ${vehicleCount(added)}` : !added ? `Update ${vehicleCount(updates)}` : `Add ${added}, update ${updates}`;
  const run = async () => {
    if (!(await importVehicles(plan, f.existing))) return;
    clear();
    go('/fleet', true);
  };

  return (
    <Page title="Import vehicles" fallback="/fleet" error={error}
      action={total > 0 ? <button class="btn primary" onClick={() => void run()}>{action}</button> : undefined}>
      {banner}
      {!rows.length && <p>Copy the rows from your spreadsheet and paste them here, or choose a CSV file. You'll see everything before it's added.</p>}
      <button class={`btn${rows.length ? '' : ' primary'}`} onClick={() => void paste()}>Paste copied list</button>
      <label class="btn file">Choose a CSV file<input type="file" onChange={(e) => { void load(e.currentTarget.files?.[0]); e.currentTarget.value = ''; }} /></label>
      <Area label="Or paste rows" rows={rows.length ? 3 : 6} value={f.text} onValue={setText} />
      {rows.length > 0 && (
        <>
          <details class="card filters" open={mapping.reg === null}>
          <summary>Columns: {FIELDS.filter((x) => mapping[x.field] !== null).map((x) => x.label.split(',')[0]).join(', ') || 'none matched'}</summary>
          <label class="tick card"><input type="checkbox" checked={header} onChange={(e) => update({ choices: { header: e.currentTarget.checked, mapping } })} /><span><b>The first row is headings</b></span></label>
          {FIELDS.map(({ field, label }) => (
            <label class="field" key={field}><span class="label">{label}</span>
              <select value={mapping[field] === null ? '' : String(mapping[field])} onChange={(e) => setMap(field, e.currentTarget.value)}>
                <option value="">Not in my list</option>
                {columns.map((c, i) => <option key={i} value={String(i)}>{c}</option>)}
              </select>
            </label>
          ))}
          </details>
          {mapping.reg === null ? <p class="error" role="alert">Choose which column has the registration.</p> : (
            <>
              <h2>Check before adding</h2>
              <div class="tags">
                <Tag tone="ok">{count('new')} new</Tag>
                {count('exists') > 0 && <Tag tone="late">{count('exists')} already in fleet</Tag>}
                {count('repeat') > 0 && <Tag tone="late">{count('repeat')} repeated in the list</Tag>}
                {count('no-reg') > 0 && <Tag tone="plain">{count('no-reg')} with no reg</Tag>}
              </div>
              {!total && <p><b>Nothing to add or update.</b> Your fleet already has everything in this list.</p>}
              {(count('repeat') > 0 || count('no-reg') > 0) && <p class="muted">Repeats after the first and rows with no reg are left out.</p>}
              {differing > 0 && (
                <>
                  <Choice label={`${differing} already in the fleet with different details`} value={f.existing} onValue={(existing) => update({ existing })}
                    options={[{ value: 'fill', label: 'Fill blanks' }, { value: 'keep', label: 'Keep mine' }, { value: 'replace', label: 'Use the list' }]} />
                  <p class="muted">{f.existing === 'keep' ? 'Nothing already saved will change.' : f.existing === 'fill' ? 'Only empty details are filled in. What you have entered stays the same.' : 'Your saved details are overwritten where the list differs. Blank cells are ignored.'}</p>
                </>
              )}
              <div class="list">
                {plan.slice(0, limit).map((r) => {
                  const next = mergeExisting(r, f.existing);
                  return (
                    <div class="card entry" key={r.line}>
                      <span class="job-top">
                        {r.reg ? <Plate reg={r.reg} /> : <b>Row {r.line}</b>}
                        {r.kind === 'new' ? <Tag tone="ok">New</Tag> : r.kind === 'exists' ? <Tag tone="late">{next ? 'Will update' : r.existing!.archivedAt ? 'In fleet, archived' : 'In fleet, no change'}</Tag> : <Tag tone="plain">{r.kind === 'repeat' ? 'Repeat, left out' : 'No reg, left out'}</Tag>}
                      </span>
                      {r.kind !== 'exists' && <span>{Object.values(r.details).filter(Boolean).join(', ') || 'No other details'}</span>}
                      {r.clash && <span>Private plate {r.clash} is already on another vehicle, so it's left out.</span>}
                      {r.changes.map((c) => <span key={c}>{DETAIL_LABEL[c]}: {r.existing![c] || 'blank'} {next && next[c] !== r.existing![c] ? '→' : 'kept, list says'} {r.details[c]}</span>)}
                    </div>
                  );
                })}
              </div>
              {plan.length > limit && <button class="btn" onClick={() => setLimit(limit + 100)}>Show more ({plan.length - limit} left)</button>}
            </>
          )}
        </>
      )}
    </Page>
  );
}
