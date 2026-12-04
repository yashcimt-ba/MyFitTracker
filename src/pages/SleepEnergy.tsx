import clsx from 'clsx';
import { Moon, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useDeleteSleep, useGoals, useSaveSleep, useSleep } from '../api/queries';
import { LinesChart, SERIES } from '../components/charts';
import { Button, Card, ConfirmDialog, EmptyState, IconButton, PageHeader, QueryState, TextArea, TextInput } from '../components/ui';
import { useToast } from '../hooks/useToast';
import { prettyDate, shiftDate, shortDate, todayISO } from '../lib/dates';
import { fmt1 } from '../lib/format';

const QUALITY = ['Very poor', 'Poor', 'Okay', 'Good', 'Excellent'];
const ENERGY = ['Exhausted', 'Low', 'Moderate', 'Good', 'Energetic'];

function Scale({ label, value, onChange, labels }: { label: string; value: number; onChange: (v: number) => void; labels: string[] }) {
  return (
    <fieldset>
      <legend className="label">{label}</legend>
      <div className="grid grid-cols-5 gap-1.5">
        {labels.map((l, i) => (
          <button key={l} type="button" onClick={() => onChange(i + 1)} aria-pressed={value === i + 1}
            className={clsx('rounded-xl border px-1 py-2 text-center transition-colors', value === i + 1 ? 'border-brand-500 bg-brand-50 text-brand-800' : 'border-gray-200 text-gray-600 hover:bg-gray-50')}>
            <span className="block text-base font-semibold">{i + 1}</span>
            <span className="block text-[10px] leading-tight">{l}</span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}

export default function SleepEnergy() {
  const [params] = useSearchParams();
  const today = todayISO();
  const start = shiftDate(today, -29);
  const sleep = useSleep(start, today);
  const goals = useGoals();
  const save = useSaveSleep();
  const del = useDeleteSleep();
  const toast = useToast();

  const [date, setDate] = useState(params.get('date') ?? today);
  const [hours, setHours] = useState('');
  const [quality, setQuality] = useState(0);
  const [energy, setEnergy] = useState(0);
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [deleting, setDeleting] = useState<string | null>(null);

  const existing = sleep.data?.find((s) => s.entry_date === date);
  const existingKey = existing ? `${existing.entry_date}-${existing.updated_at}` : null;
  useEffect(() => {
    setErrors({});
    setHours(existing ? String(existing.sleep_hours) : '');
    setQuality(existing?.sleep_quality ?? 0);
    setEnergy(existing?.energy_level ?? 0);
    setNotes(existing?.notes ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [existingKey, date]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    const h = Number(hours);
    if (hours === '' || Number.isNaN(h) || h < 0 || h > 24) errs.hours = 'Enter hours between 0 and 24';
    if (!quality) errs.quality = 'Rate your sleep quality';
    if (!energy) errs.energy = 'Rate your energy level';
    if (date > today) errs.date = 'Date cannot be in the future';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    try {
      await save.mutateAsync({ entry_date: date, sleep_hours: h, sleep_quality: quality, energy_level: energy, notes: notes.trim() || null });
      toast.success('Check-in saved');
    } catch (err) { toast.error(err); }
  }

  const chart = Array.from({ length: 30 }, (_, i) => {
    const d = shiftDate(start, i);
    const s = sleep.data?.find((x) => x.entry_date === d);
    return { day: d, sleep_hours: s ? s.sleep_hours : null, energy: s ? s.energy_level : null };
  });

  return (
    <>
      <PageHeader title="Sleep & Energy" subtitle="A quick daily check-in – how you slept and how you feel" />
      <div className="grid gap-4 lg:grid-cols-[380px_1fr]">
        <Card title={existing ? 'Update check-in' : 'Daily check-in'} className="h-fit">
          <form onSubmit={submit} className="space-y-4" noValidate>
            <TextInput label="Date" type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} error={errors.date} />
            <TextInput label="Hours slept (last night)" type="number" inputMode="decimal" step="0.25" min={0} max={24} value={hours} onChange={(e) => setHours(e.target.value)} error={errors.hours}
              hint={goals.data ? `Goal: ${fmt1(goals.data.sleep_hours)} h` : undefined} />
            <div><Scale label="Sleep quality" value={quality} onChange={setQuality} labels={QUALITY} />{errors.quality && <p className="mt-1 text-xs text-red-600">{errors.quality}</p>}</div>
            <div><Scale label="Energy level today" value={energy} onChange={setEnergy} labels={ENERGY} />{errors.energy && <p className="mt-1 text-xs text-red-600">{errors.energy}</p>}</div>
            <TextArea label="Notes (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} maxLength={500} placeholder="Woke up at night, late caffeine…" />
            <Button type="submit" className="w-full" loading={save.isPending}>{existing ? 'Update' : 'Save check-in'}</Button>
          </form>
        </Card>
        <div className="space-y-4">
          <Card title="Last 30 days">
            <QueryState query={sleep}>
              {(list) => list.length === 0 ? <EmptyState icon={<Moon className="h-5 w-5" />} title="No check-ins yet" description="Log how you slept to see trends here." /> : (
                <div className="grid gap-4 md:grid-cols-2">
                  <div><p className="mb-1 text-xs font-medium text-gray-500">Sleep hours</p><LinesChart data={chart} xKey="day" labelFmt={shortDate} unit="h" height={180} series={[{ key: 'sleep_hours', name: 'Sleep', color: SERIES.s1 }]} /></div>
                  <div><p className="mb-1 text-xs font-medium text-gray-500">Energy (1–5)</p><LinesChart data={chart} xKey="day" labelFmt={shortDate} unit="/5" height={180} domain={[0, 5]} series={[{ key: 'energy', name: 'Energy', color: SERIES.s2 }]} /></div>
                </div>
              )}
            </QueryState>
          </Card>
          <Card title="History">
            {!sleep.data?.length ? <p className="text-sm text-gray-500">No entries.</p> : (
              <ul className="divide-y divide-gray-100 text-sm">
                {sleep.data.map((s) => (
                  <li key={s.entry_date} className="flex items-center gap-2 py-2">
                    <div className="flex-1">
                      <p className="font-medium">{prettyDate(s.entry_date)}</p>
                      <p className="text-xs text-gray-500">{fmt1(s.sleep_hours)} h · quality {s.sleep_quality}/5 · energy {s.energy_level}/5{s.notes ? ` · ${s.notes}` : ''}</p>
                    </div>
                    <IconButton label={`Edit check-in for ${s.entry_date}`} onClick={() => { setDate(s.entry_date); window.scrollTo({ top: 0, behavior: 'smooth' }); }}><Pencil className="h-4 w-4" /></IconButton>
                    <IconButton label={`Delete check-in for ${s.entry_date}`} onClick={() => setDeleting(s.entry_date)}><Trash2 className="h-4 w-4" /></IconButton>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
      <ConfirmDialog open={!!deleting} title="Delete check-in" message={`Delete the check-in for ${deleting ? prettyDate(deleting) : ''}?`} loading={del.isPending}
        onClose={() => setDeleting(null)} onConfirm={async () => {
          try { await del.mutateAsync(deleting!); toast.success('Check-in deleted'); setDeleting(null); } catch (e) { toast.error(e); }
        }} />
    </>
  );
}
