import { Dumbbell, Footprints, Moon, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { useDeleteSteps, useGoals, useProfile, useSaveSteps, useSteps } from '../api/queries';
import { BarsChart, SERIES } from '../components/charts';
import { Button, Card, ConfirmDialog, EmptyState, IconButton, PageHeader, ProgressBar, QueryState, TextInput } from '../components/ui';
import { useDayData } from '../hooks/useDayData';
import { useToast } from '../hooks/useToast';
import { prettyDate, shiftDate, shortDate, todayISO } from '../lib/dates';
import { stepCalories } from '../lib/energy';
import { fmtInt } from '../lib/format';

export default function ActivitySteps() {
  const today = todayISO();
  const start = shiftDate(today, -29);
  const steps = useSteps(start, today);
  const goals = useGoals();
  const profile = useProfile();
  const day = useDayData(today);
  const save = useSaveSteps();
  const del = useDeleteSteps();
  const toast = useToast();

  const [date, setDate] = useState(today);
  const [value, setValue] = useState('');
  const [error, setError] = useState<string>();
  const [deleting, setDeleting] = useState<string | null>(null);

  const existing = steps.data?.find((s) => s.entry_date === date);
  const existingSteps = existing?.steps;
  useEffect(() => { setValue(existingSteps !== undefined ? String(existingSteps) : ''); }, [existingSteps, date]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const n = Number(value);
    if (value === '' || !Number.isInteger(n) || n < 0 || n > 200000) { setError('Enter whole steps between 0 and 200,000'); return; }
    if (date > today) { setError('Date cannot be in the future'); return; }
    setError(undefined);
    try { await save.mutateAsync({ entry_date: date, steps: n }); toast.success(`Steps saved for ${prettyDate(date).toLowerCase()}`); } catch (err) { toast.error(err); }
  }

  const byDate = new Map((steps.data ?? []).map((s) => [s.entry_date, s.steps]));
  const chartData = Array.from({ length: 30 }, (_, i) => { const d = shiftDate(start, i); return { day: d, steps: byDate.get(d) ?? 0 }; });
  const logged = steps.data ?? [];
  const avg = logged.length ? logged.reduce((s, x) => s + x.steps, 0) / logged.length : 0;
  const goalHit = logged.filter((s) => goals.data && s.steps >= goals.data.steps).length;

  return (
    <>
      <PageHeader title="Activity & Steps" subtitle="Daily step totals and today’s activity" />
      <div className="grid gap-4 lg:grid-cols-3">
        <Card title="Log steps">
          <form onSubmit={submit} className="space-y-3" noValidate>
            <TextInput label="Date" type="date" max={today} value={date} onChange={(e) => setDate(e.target.value)} />
            <TextInput label="Total steps for the day" type="number" inputMode="numeric" min={0} value={value} onChange={(e) => setValue(e.target.value)} error={error}
              hint={existing ? `Currently ${fmtInt(existing.steps)} – saving replaces it.` : 'Enter the total from your phone or watch.'} />
            {Number(value) > 0 && <p className="text-xs text-gray-500">≈ {fmtInt(stepCalories(Number(value), profile.data?.weight_kg))} kcal of step activity (before excluding workout steps)</p>}
            <Button type="submit" className="w-full" loading={save.isPending}>Save steps</Button>
          </form>
        </Card>

        <Card title="Today" className="lg:col-span-2">
          <div className="grid gap-4 sm:grid-cols-3">
            <div>
              <p className="flex items-center gap-2 text-sm text-gray-500"><Footprints className="h-4 w-4 text-brand-600" />Steps</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{fmtInt(day.steps)}</p>
              <div className="mt-2"><ProgressBar value={day.steps} max={goals.data?.steps ?? 0} label="Steps progress" /></div>
              <p className="mt-1 text-xs text-gray-500">Goal {fmtInt(goals.data?.steps)}</p>
            </div>
            <Link to="/gym-plan" className="rounded-xl bg-surface-2 p-3 hover:bg-gray-200">
              <p className="flex items-center gap-2 text-sm text-gray-500"><Dumbbell className="h-4 w-4 text-sky-600" />Gym Plan</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{day.workouts.length}</p>
              <p className="text-xs text-gray-500">{fmtInt(day.energy.exerciseLogged)} kcal in workout history · open plan</p>
            </Link>
            <Link to="/sleep" className="rounded-xl bg-surface-2 p-3 hover:bg-gray-200">
              <p className="flex items-center gap-2 text-sm text-gray-500"><Moon className="h-4 w-4 text-violet-600" />Sleep & energy</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{day.sleep ? `${day.sleep.sleep_hours} h` : '–'}</p>
              <p className="text-xs text-gray-500">{day.sleep ? `Energy ${day.sleep.energy_level}/5` : 'Tap to check in'}</p>
            </Link>
          </div>
        </Card>

        <Card title="Last 30 days" subtitle={logged.length ? `Avg ${fmtInt(avg)} steps on ${logged.length} logged days · goal met ${goalHit}×` : undefined} className="lg:col-span-3">
          <QueryState query={steps}>
            {() => logged.length === 0 ? <EmptyState icon={<Footprints className="h-5 w-5" />} title="No steps logged yet" description="Add today’s total using the form." /> : (
              <>
                <BarsChart data={chartData} xKey="day" labelFmt={shortDate} unit="steps" goal={goals.data?.steps} series={[{ key: 'steps', name: 'Steps', color: SERIES.brand }]} />
                <ul className="mt-4 divide-y divide-gray-100 text-sm">
                  {logged.map((s) => (
                    <li key={s.entry_date} className="flex items-center justify-between py-2">
                      <button className="text-left hover:underline" onClick={() => setDate(s.entry_date)}>{prettyDate(s.entry_date)}</button>
                      <span className="flex items-center gap-2"><span className="tabular-nums font-medium">{fmtInt(s.steps)}</span>
                        <IconButton label={`Delete steps for ${s.entry_date}`} onClick={() => setDeleting(s.entry_date)}><Trash2 className="h-4 w-4" /></IconButton></span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </QueryState>
        </Card>
      </div>
      <ConfirmDialog open={!!deleting} title="Delete step entry" message={`Delete the step total for ${deleting ? prettyDate(deleting) : ''}?`} loading={del.isPending}
        onClose={() => setDeleting(null)} onConfirm={async () => {
          try { await del.mutateAsync(deleting!); toast.success('Step entry deleted'); setDeleting(null); } catch (e) { toast.error(e); }
        }} />
    </>
  );
}
