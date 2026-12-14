import { Check, Circle, FileSpreadsheet, Pill, Plus, SkipForward, Trash2 } from 'lucide-react';
import { useRef, useState, type FormEvent } from 'react';
import * as XLSX from 'xlsx';
import { useSearchParams } from 'react-router-dom';
import { useDeleteMedicine, useImportMedicines, useMedicines, useMedicineIntakes, useSaveMedicine, useSetMedicineIntake } from '../api/queries';
import { Badge, Button, Card, DateNav, EmptyState, PageHeader, QueryState, TextInput } from '../components/ui';
import { useToast } from '../hooks/useToast';
import { todayISO } from '../lib/dates';
import type { MedicineStatus } from '../types';

export default function MedicineIntake() {
  const [params, setParams] = useSearchParams();
  const today = todayISO();
  const date = params.get('date') ?? today;
  const setDate = (d: string) => setParams(d === today ? {} : { date: d }, { replace: true });
  const medicines = useMedicines();
  const intakes = useMedicineIntakes(date);
  const add = useSaveMedicine();
  const importMedicines = useImportMedicines();
  const archive = useDeleteMedicine();
  const setStatus = useSetMedicineIntake();
  const toast = useToast();
  const [name, setName] = useState('');
  const [dose, setDose] = useState('');
  const [frequency, setFrequency] = useState('');
  const [instructions, setInstructions] = useState('');
  const [error, setError] = useState<string>();
  const fileRef = useRef<HTMLInputElement>(null);

  const statusByMedicine = new Map((intakes.data ?? []).map((item) => [item.medicine_id, item.status]));
  const taken = (medicines.data ?? []).filter((m) => statusByMedicine.get(m.id) === 'taken').length;

  async function addMedicine(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) { setError('Enter a medicine name'); return; }
    setError(undefined);
    try {
      await add.mutateAsync({ name, dose, frequency, instructions });
      setName(''); setDose(''); setFrequency(''); setInstructions('');
      toast.success('Medicine added to your schedule');
    } catch (err) { toast.error(err); }
  }

  async function changeStatus(medicineId: string, status: MedicineStatus | null) {
    try { await setStatus.mutateAsync({ medicine_id: medicineId, entry_date: date, status }); }
    catch (err) { toast.error(err); }
  }

  async function importWorkbook(file: File) {
    try {
      const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array' });
      const sheet = workbook.Sheets[workbook.SheetNames[0]];
      if (!sheet) throw new Error('The workbook has no sheets.');
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' });
      const key = (row: Record<string, unknown>, label: string) => Object.keys(row).find((k) => k.trim().toLowerCase() === label.toLowerCase());
      if (!rows.length || !key(rows[0], 'Medicine Name')) throw new Error('Could not find a “Medicine Name” column.');
      const columns = {
        name: key(rows[0], 'Medicine Name')!, dose: key(rows[0], 'Dose'), frequency: key(rows[0], 'Frequency'),
        instructions: key(rows[0], 'Medicine Intake & Wait Time'),
      };
      const payload = rows.map((row) => ({
        name: String(row[columns.name] ?? '').trim(),
        dose: columns.dose ? String(row[columns.dose] ?? '').trim() : '',
        frequency: columns.frequency ? String(row[columns.frequency] ?? '').trim() : '',
        instructions: columns.instructions ? String(row[columns.instructions] ?? '').trim() : '',
      })).filter((row) => row.name);
      if (!payload.length) throw new Error('No medicine rows were found.');
      await importMedicines.mutateAsync(payload);
      toast.success(`Imported ${payload.length} medicine${payload.length === 1 ? '' : 's'}`);
    } catch (err) { toast.error(err); }
    finally { if (fileRef.current) fileRef.current.value = ''; }
  }

  return (
    <>
      <PageHeader title="Medicine Intake" subtitle="Keep a daily record of your medicines" />
      <div className="mb-4 sm:max-w-xs"><DateNav value={date} onChange={setDate} /></div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={date === today ? "Today's progress" : 'Daily progress'} action={<Pill className="h-5 w-5 text-violet-600" />}>
          <p className="text-[32px] font-bold leading-none tabular-nums">{taken}<span className="text-base font-semibold text-gray-500"> / {medicines.data?.length ?? 0} taken</span></p>
          <p className="mt-2 text-xs text-gray-500">{(medicines.data?.length ?? 0) === 0 ? 'Add medicines to start your schedule.' : `${(medicines.data?.length ?? 0) - taken} not marked as taken`}</p>
        </Card>

        <Card title="Add to schedule" action={<Button size="sm" variant="secondary" onClick={() => fileRef.current?.click()} loading={importMedicines.isPending}><FileSpreadsheet className="h-4 w-4" /> Import workbook</Button>} className="lg:col-span-2">
          <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => { const file = e.target.files?.[0]; if (file) void importWorkbook(file); }} />
          <form onSubmit={addMedicine} className="grid gap-3 sm:grid-cols-2" noValidate>
            <TextInput label="Medicine name" value={name} onChange={(e) => setName(e.target.value)} error={error} maxLength={160} placeholder="Name" />
            <TextInput label="Dose" value={dose} onChange={(e) => setDose(e.target.value)} maxLength={80} placeholder="As prescribed" />
            <TextInput label="Frequency" value={frequency} onChange={(e) => setFrequency(e.target.value)} maxLength={80} placeholder="e.g. Daily" />
            <TextInput label="Intake instructions" value={instructions} onChange={(e) => setInstructions(e.target.value)} maxLength={240} placeholder="e.g. With meal" />
            <Button type="submit" loading={add.isPending} className="sm:col-span-2"><Plus className="h-4 w-4" /> Add medicine</Button>
          </form>
        </Card>

        <Card title={date === today ? 'Today’s medicines' : 'Medicines'} subtitle="Tap a status to record it; tap again to clear." className="lg:col-span-3">
          <QueryState query={medicines}>
            {() => <QueryState query={intakes}>
              {() => (medicines.data ?? []).length === 0 ? (
                <EmptyState icon={<Pill className="h-5 w-5" />} title="No medicines in your schedule" description="Add medicines above, along with the directions you want to keep handy." />
              ) : (
                <ul className="divide-y divide-gray-100">
                  {(medicines.data ?? []).map((medicine) => {
                    const status = statusByMedicine.get(medicine.id);
                    return <li key={medicine.id} className="flex flex-col gap-3 py-3 sm:flex-row sm:items-center sm:justify-between">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2"><p className="font-medium text-gray-900">{medicine.name}</p>{medicine.dose && <Badge>{medicine.dose}</Badge>}</div>
                        {(medicine.frequency || medicine.instructions) && <p className="mt-1 text-xs text-gray-500">{[medicine.frequency, medicine.instructions].filter(Boolean).join(' · ')}</p>}
                      </div>
                      <div className="flex items-center gap-2">
                        <Button size="sm" variant={status === 'taken' ? 'primary' : 'secondary'} disabled={setStatus.isPending} onClick={() => changeStatus(medicine.id, status === 'taken' ? null : 'taken')}>
                          {status === 'taken' ? <Check className="h-4 w-4" /> : <Circle className="h-4 w-4" />} Taken
                        </Button>
                        <Button size="sm" variant={status === 'skipped' ? 'secondary' : 'ghost'} disabled={setStatus.isPending} onClick={() => changeStatus(medicine.id, status === 'skipped' ? null : 'skipped')}>
                          <SkipForward className="h-4 w-4" /> Skipped
                        </Button>
                        <button type="button" aria-label={`Remove ${medicine.name} from schedule`} title="Remove from schedule" disabled={archive.isPending} onClick={async () => {
                          try { await archive.mutateAsync(medicine.id); toast.success('Medicine removed from schedule'); } catch (err) { toast.error(err); }
                        }} className="inline-flex h-9 w-9 items-center justify-center rounded-full text-gray-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"><Trash2 className="h-4 w-4" /></button>
                      </div>
                    </li>;
                  })}
                </ul>
              )}
            </QueryState>}
          </QueryState>
        </Card>
      </div>
    </>
  );
}
