import clsx from 'clsx';
import { AlertTriangle, CheckCircle2, Download, FileSpreadsheet, Upload, XCircle } from 'lucide-react';
import { useMemo, useRef, useState, type DragEvent } from 'react';
import { Link } from 'react-router-dom';
import { runImport, type ImportResult } from '../api/importFoods';
import { useFoodCategories, useFoods, useImportBatches, useInvalidate, useProfile } from '../api/queries';
import { Badge, Button, Card, ConfirmDialog, EmptyState, PageHeader, SelectInput, Segmented, Spinner } from '../components/ui';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { buildTemplateWorkbook, downloadWorkbook, parseWorkbook, summarize, validateRows, type RowAction, type ValidatedRow } from '../lib/excel';
import { fmt1 } from '../lib/format';
import { formatServing } from '../lib/units';

type Filter = 'all' | 'valid' | 'duplicate' | 'invalid';
const MAX_BYTES = 5 * 1024 * 1024;

export default function ExcelImport() {
  const { user } = useAuth();
  const profile = useProfile();
  const isAdmin = profile.data?.role === 'admin';
  const cats = useFoodCategories();
  const foods = useFoods();
  const batches = useImportBatches();
  const invalidate = useInvalidate();
  const toast = useToast();
  const inputRef = useRef<HTMLInputElement>(null);

  const [target, setTarget] = useState<'personal' | 'shared'>('personal');
  const [file, setFile] = useState<File | null>(null);
  const [rows, setRows] = useState<ValidatedRow[] | null>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const [parsing, setParsing] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [confirming, setConfirming] = useState(false);
  const [importing, setImporting] = useState(false);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const ready = cats.data && foods.data;

  function revalidate(raw: ReturnType<typeof parseWorkbook>['rows'], tgt: 'personal' | 'shared') {
    return validateRows(raw, {
      categories: cats.data ?? [],
      existing: (foods.data ?? []).map((f) => ({ id: f.id, name: f.name, owner_id: f.owner_id })),
      targetOwnerId: tgt === 'shared' ? null : user!.id,
    });
  }

  const [rawRows, setRawRows] = useState<ReturnType<typeof parseWorkbook>['rows']>([]);

  async function handleFile(f: File | undefined) {
    setResult(null);
    setRows(null);
    setFileError(null);
    if (!f) return;
    if (!/\.xlsx$/i.test(f.name)) { setFileError('Please choose an Excel .xlsx file.'); return; }
    if (f.size > MAX_BYTES) { setFileError('File is larger than 5 MB.'); return; }
    setParsing(true);
    try {
      const parsed = parseWorkbook(await f.arrayBuffer());
      if (parsed.missingColumns.length) {
        setFileError(`Missing required column${parsed.missingColumns.length > 1 ? 's' : ''}: ${parsed.missingColumns.join(', ')}. Download the template to see the expected format.`);
        return;
      }
      if (parsed.rows.length === 0) { setFileError('No data rows found under the header.'); return; }
      if (parsed.rows.length > 5000) { setFileError('Please import at most 5,000 rows at a time.'); return; }
      setFile(f);
      setRawRows(parsed.rows);
      setRows(revalidate(parsed.rows, target));
      setFilter('all');
    } catch {
      setFileError('Could not read this file. Make sure it is a valid .xlsx workbook.');
    } finally {
      setParsing(false);
      if (inputRef.current) inputRef.current.value = '';
    }
  }

  function changeTarget(t: 'personal' | 'shared') {
    setTarget(t);
    if (rawRows.length) setRows(revalidate(rawRows, t));
  }

  function setAction(rowNumber: number, action: RowAction) {
    setRows((rs) => rs?.map((r) => (r.rowNumber === rowNumber ? { ...r, action } : r)) ?? null);
  }

  const summary = rows ? summarize(rows) : null;
  const visible = useMemo(() => (rows ?? []).filter((r) =>
    filter === 'all' || (filter === 'duplicate' ? r.status === 'duplicate' || r.status === 'duplicate_in_file' : r.status === filter)), [rows, filter]);

  async function doImport() {
    if (!rows || !file) return;
    setImporting(true);
    try {
      const res = await runImport({ rows, file, userId: user!.id, target });
      setResult(res);
      setRows(null);
      setRawRows([]);
      setFile(null);
      invalidate('foods', 'imports');
      toast.success(`Imported ${res.inserted} new, updated ${res.updated}`);
    } catch (e) {
      toast.error(e);
    } finally {
      setImporting(false);
      setConfirming(false);
    }
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragOver(false);
    handleFile(e.dataTransfer.files?.[0]);
  }

  return (
    <>
      <PageHeader title="Excel Import" subtitle="Bulk-add foods from an .xlsx file. Review every row before anything is saved."
        actions={<Button variant="secondary" disabled={!cats.data} onClick={() => downloadWorkbook(buildTemplateWorkbook((cats.data ?? []).map((c) => c.name)), 'myfit-food-import-template.xlsx')}>
          <Download className="h-4 w-4" />Download template</Button>} />

      {!ready ? <Spinner /> : (
        <div className="space-y-4">
          <Card>
            <div className="grid gap-4 lg:grid-cols-[1fr_260px]">
              <div
                onDragOver={(e) => { e.preventDefault(); setDragOver(true); }} onDragLeave={() => setDragOver(false)} onDrop={onDrop}
                className={clsx('flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-10 text-center transition-colors', dragOver ? 'border-brand-400 bg-brand-50' : 'border-gray-200')}>
                <FileSpreadsheet className="mb-2 h-8 w-8 text-brand-600" />
                <p className="text-sm font-medium">{file ? file.name : 'Drag & drop your .xlsx file here'}</p>
                <p className="mb-3 text-xs text-gray-500">Columns: Food Name, Category, Serving Size, Serving Unit, Calories, Protein, Carbs, Fat, Fibre</p>
                <input ref={inputRef} type="file" accept=".xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" id="xlsx-file"
                  onChange={(e) => handleFile(e.target.files?.[0])} />
                <Button variant="secondary" onClick={() => inputRef.current?.click()} loading={parsing}><Upload className="h-4 w-4" />Choose file</Button>
              </div>
              <div className="space-y-3">
                {isAdmin ? (
                  <SelectInput label="Import into" value={target} onChange={(e) => changeTarget(e.target.value as 'personal' | 'shared')}
                    hint={target === 'shared' ? 'Foods will be visible to all users.' : 'Foods will be private to you.'}>
                    <option value="personal">My foods (private)</option>
                    <option value="shared">Shared library</option>
                  </SelectInput>
                ) : <p className="text-sm text-gray-600">Imported foods are added to <b>your private food list</b>.</p>}
                <ul className="space-y-1 text-xs text-gray-500">
                  <li>• Values are per one serving.</li>
                  <li>• Units: g, ml, piece, bowl, katori, cup, glass, plate, slice, tbsp, tsp, scoop.</li>
                  <li>• Existing foods are never overwritten unless you choose “Update” for that row.</li>
                </ul>
              </div>
            </div>
            {fileError && <p role="alert" className="mt-3 flex items-start gap-2 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700"><XCircle className="mt-0.5 h-4 w-4 shrink-0" />{fileError}</p>}
          </Card>

          {result && (
            <Card title="Import complete">
              <div className="grid grid-cols-2 gap-3 text-center sm:grid-cols-4">
                <div><p className="text-2xl font-semibold text-brand-700">{result.inserted}</p><p className="text-xs text-gray-500">Added</p></div>
                <div><p className="text-2xl font-semibold">{result.updated}</p><p className="text-xs text-gray-500">Updated</p></div>
                <div><p className="text-2xl font-semibold">{result.skipped}</p><p className="text-xs text-gray-500">Skipped</p></div>
                <div><p className="text-2xl font-semibold text-red-600">{result.invalid}</p><p className="text-xs text-gray-500">Invalid</p></div>
              </div>
              {result.failed.length > 0 && (
                <div className="mt-3 rounded-xl bg-amber-50 p-3 text-sm text-amber-800">
                  <p className="font-medium">{result.failed.length} row(s) could not be saved:</p>
                  <ul className="mt-1 list-disc pl-5">{result.failed.map((f) => <li key={f.rowNumber}>Row {f.rowNumber} ({f.name}): {f.message}</li>)}</ul>
                </div>
              )}
              <Link to="/foods" className="mt-3 inline-block text-sm font-medium text-brand-700 hover:underline">View food library →</Link>
            </Card>
          )}

          {rows && summary && (
            <Card title="Preview" subtitle={`${file?.name} · ${summary.total} rows`}
              action={<Button onClick={() => setConfirming(true)} disabled={summary.toCreate + summary.toUpdate === 0}>Review & import</Button>}>
              <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
                <SummaryTile label="Ready to add" value={summary.valid} tone="green" />
                <SummaryTile label="Duplicates" value={summary.duplicates + summary.duplicatesInFile} tone="amber" />
                <SummaryTile label="Invalid" value={summary.invalid} tone="red" />
                <SummaryTile label="Will be saved" value={summary.toCreate + summary.toUpdate} tone="gray" />
              </div>
              <div className="mb-3 overflow-x-auto">
                <Segmented label="Filter rows" value={filter} onChange={setFilter} options={[
                  { value: 'all', label: `All (${summary.total})` }, { value: 'valid', label: `Valid (${summary.valid})` },
                  { value: 'duplicate', label: `Duplicates (${summary.duplicates + summary.duplicatesInFile})` }, { value: 'invalid', label: `Invalid (${summary.invalid})` },
                ]} />
              </div>
              {visible.length === 0 ? <EmptyState title="No rows in this view" /> : (
                <div className="max-h-[60vh] overflow-auto rounded-xl border border-gray-100">
                  <table className="w-full text-sm">
                    <thead className="sticky top-0 bg-gray-50 text-left text-xs uppercase tracking-wide text-gray-500">
                      <tr>
                        <th className="px-3 py-2 font-medium">Row</th><th className="px-3 py-2 font-medium">Status</th><th className="px-3 py-2 font-medium">Food</th>
                        <th className="px-3 py-2 font-medium">Serving</th><th className="px-3 py-2 text-right font-medium">kcal</th>
                        <th className="hidden px-3 py-2 text-right font-medium md:table-cell">P / C / F / Fi</th><th className="px-3 py-2 font-medium">Action</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {visible.map((r) => (
                        <tr key={r.rowNumber} className={r.status === 'invalid' ? 'bg-red-50/40' : r.status.startsWith('duplicate') ? 'bg-amber-50/40' : ''}>
                          <td className="px-3 py-2 tabular-nums text-gray-500">{r.rowNumber}</td>
                          <td className="px-3 py-2"><StatusBadge row={r} /></td>
                          <td className="px-3 py-2">
                            <p className="font-medium">{r.data.name || <span className="italic text-gray-400">(blank)</span>}</p>
                            <p className="text-xs text-gray-500">{r.data.category_name}</p>
                            {r.errors.map((e) => <p key={e} className="text-xs text-red-600">{e}</p>)}
                            {r.match && <p className="text-xs text-amber-700">Matches existing “{r.match.name}” in {r.match.scope === 'same' ? 'the target library' : r.match.owner_id ? 'your foods' : 'the shared library'}</p>}
                            {r.warnings.map((w) => <p key={w} className="text-xs text-amber-600">{w}</p>)}
                          </td>
                          <td className="whitespace-nowrap px-3 py-2 text-gray-600">{r.data.serving_unit ? formatServing(r.data.serving_size, r.data.serving_unit) : '–'}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{fmt1(r.data.calories)}</td>
                          <td className="hidden whitespace-nowrap px-3 py-2 text-right tabular-nums text-gray-600 md:table-cell">{fmt1(r.data.protein_g)} / {fmt1(r.data.carbs_g)} / {fmt1(r.data.fat_g)} / {fmt1(r.data.fibre_g)}</td>
                          <td className="px-3 py-2">
                            {r.actions.length > 1 ? (
                              <select className="input py-1.5 text-xs" aria-label={`Action for row ${r.rowNumber}`} value={r.action} onChange={(e) => setAction(r.rowNumber, e.target.value as RowAction)}>
                                {r.actions.map((a) => <option key={a} value={a}>{{ create: r.status === 'duplicate' ? 'Add as new' : 'Add', update: 'Update existing', skip: 'Skip' }[a]}</option>)}
                              </select>
                            ) : <span className="text-xs text-gray-500">Skip</span>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}

          <Card title="Recent imports">
            {batches.isPending ? <Spinner /> : !batches.data?.length ? <p className="text-sm text-gray-500">No imports yet.</p> : (
              <ul className="divide-y divide-gray-100 text-sm">
                {batches.data.map((b) => (
                  <li key={b.id} className="flex flex-wrap justify-between gap-2 py-2">
                    <span className="font-medium">{b.file_name} <Badge>{b.target === 'shared' ? 'Shared' : 'Personal'}</Badge></span>
                    <span className="text-gray-500">{new Date(b.created_at).toLocaleString('en-IN')} · +{b.inserted} added · {b.updated} updated · {b.skipped} skipped · {b.invalid} invalid</span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}

      <ConfirmDialog open={confirming} tone="primary" confirmLabel="Import now" title="Confirm import" loading={importing} onClose={() => setConfirming(false)}
        onConfirm={doImport}
        message={summary && (
          <div className="space-y-2">
            <p>The following changes will be saved to <b>{target === 'shared' ? 'the shared library' : 'your foods'}</b>:</p>
            <ul className="list-disc pl-5">
              <li><b>{summary.toCreate}</b> new food(s) added</li>
              <li><b>{summary.toUpdate}</b> existing food(s) updated{summary.toUpdate > 0 && ' (you chose “Update existing”)'}</li>
              <li><b>{summary.toSkip}</b> row(s) skipped, including {summary.invalid} invalid</li>
            </ul>
          </div>
        )} />
    </>
  );
}

function SummaryTile({ label, value, tone }: { label: string; value: number; tone: 'green' | 'amber' | 'red' | 'gray' }) {
  const tones = { green: 'text-brand-700 bg-brand-50', amber: 'text-amber-700 bg-amber-50', red: 'text-red-700 bg-red-50', gray: 'text-gray-800 bg-gray-50' };
  return <div className={`rounded-xl px-3 py-2 ${tones[tone]}`}><p className="text-xl font-semibold">{value}</p><p className="text-xs">{label}</p></div>;
}

function StatusBadge({ row }: { row: ValidatedRow }) {
  if (row.status === 'valid') return <span className="inline-flex items-center gap-1 text-xs font-medium text-brand-700"><CheckCircle2 className="h-3.5 w-3.5" />Valid</span>;
  if (row.status === 'invalid') return <span className="inline-flex items-center gap-1 text-xs font-medium text-red-600"><XCircle className="h-3.5 w-3.5" />Invalid</span>;
  return <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-700"><AlertTriangle className="h-3.5 w-3.5" />{row.status === 'duplicate_in_file' ? 'Repeated in file' : 'Duplicate'}</span>;
}
