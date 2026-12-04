import { Dumbbell, Pencil, Trash2 } from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { useDeleteWorkout, useExerciseCategories, useExercises, useProfile, useSaveWorkout, useWorkouts } from '../api/queries';
import { Badge, Button, Card, ConfirmDialog, EmptyState, IconButton, PageHeader, QueryState, Segmented, SelectInput, TextArea, TextInput } from '../components/ui';
import { useToast } from '../hooks/useToast';
import { prettyDate, shiftDate, todayISO } from '../lib/dates';
import { suggestWorkoutCalories } from '../lib/energy';
import { fmtInt } from '../lib/format';
import type { WorkoutLog } from '../types';

type Form = { log_date: string; category_id: string; exercise_id: string; duration_min: string; calories_burned: string; steps_during: string; notes: string };
const blank = (): Form => ({ log_date: todayISO(), category_id: '', exercise_id: '', duration_min: '', calories_burned: '', steps_during: '', notes: '' });

export default function WorkoutLogs() {
  const [range, setRange] = useState<'7' | '30' | '90'>('30');
  const start = shiftDate(todayISO(), -Number(range) + 1);
  const logs = useWorkouts(start, todayISO());
  const [editing, setEditing] = useState<WorkoutLog | null>(null);
  const [deleting, setDeleting] = useState<WorkoutLog | null>(null);
  const del = useDeleteWorkout();
  const toast = useToast();

  const grouped = useMemo(() => {
    const m = new Map<string, WorkoutLog[]>();
    for (const l of logs.data ?? []) m.set(l.log_date, [...(m.get(l.log_date) ?? []), l]);
    return [...m.entries()];
  }, [logs.data]);

  return (
    <>
      <PageHeader title="Workout Logs" subtitle="Log exercise sessions – choose a category first, then an exercise" />
      <div className="grid gap-4 lg:grid-cols-[380px_1fr]">
        <WorkoutForm editing={editing} onDone={() => setEditing(null)} />
        <Card title="History" action={<Segmented label="Range" value={range} onChange={setRange} options={[{ value: '7', label: '7d' }, { value: '30', label: '30d' }, { value: '90', label: '90d' }]} />}>
          <QueryState query={logs}>
            {() => grouped.length === 0 ? (
              <EmptyState icon={<Dumbbell className="h-5 w-5" />} title="No workouts in this period" description="Use the form to log your first session." />
            ) : (
              <div className="space-y-4">
                {grouped.map(([date, items]) => (
                  <div key={date}>
                    <div className="mb-1 flex justify-between text-xs font-medium uppercase tracking-wide text-gray-500">
                      <span>{prettyDate(date)}</span>
                      <span>{fmtInt(items.reduce((s, i) => s + i.duration_min, 0))} min · {fmtInt(items.reduce((s, i) => s + i.calories_burned, 0))} kcal</span>
                    </div>
                    <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100">
                      {items.map((w) => (
                        <li key={w.id} className="flex items-center gap-2 px-3 py-2.5">
                          <div className="min-w-0 flex-1">
                            <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">{w.exercise_name}<Badge>{w.category_name}</Badge>
                              {!w.exercise_id && <Badge tone="red">Removed from master</Badge>}</p>
                            <p className="text-xs text-gray-500">{w.duration_min} min{w.steps_during ? ` · ${fmtInt(w.steps_during)} steps during` : ''}{w.notes ? ` · ${w.notes}` : ''}</p>
                          </div>
                          <span className="text-sm font-semibold tabular-nums">{fmtInt(w.calories_burned)} kcal</span>
                          <IconButton label={`Edit ${w.exercise_name}`} onClick={() => { setEditing(w); window.scrollTo({ top: 0, behavior: 'smooth' }); }}><Pencil className="h-4 w-4" /></IconButton>
                          <IconButton label={`Delete ${w.exercise_name}`} onClick={() => setDeleting(w)}><Trash2 className="h-4 w-4" /></IconButton>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>
            )}
          </QueryState>
        </Card>
      </div>
      <ConfirmDialog open={!!deleting} title="Delete workout" loading={del.isPending} onClose={() => setDeleting(null)}
        message={<>Delete <b>{deleting?.exercise_name}</b> on {deleting && prettyDate(deleting.log_date)}?</>}
        onConfirm={async () => {
          try { await del.mutateAsync(deleting!.id); toast.success('Workout deleted'); if (editing?.id === deleting!.id) setEditing(null); setDeleting(null); } catch (e) { toast.error(e); }
        }} />
    </>
  );
}

function WorkoutForm({ editing, onDone }: { editing: WorkoutLog | null; onDone: () => void }) {
  const cats = useExerciseCategories();
  const exercises = useExercises();
  const profile = useProfile();
  const save = useSaveWorkout();
  const toast = useToast();
  const [f, setF] = useState<Form>(blank);
  const [kcalTouched, setKcalTouched] = useState(false);
  const [errors, setErrors] = useState<Partial<Record<keyof Form, string>>>({});

  useEffect(() => {
    setErrors({});
    if (editing) {
      setF({
        log_date: editing.log_date, category_id: String(editing.category_id), exercise_id: editing.exercise_id ?? '',
        duration_min: String(editing.duration_min), calories_burned: String(editing.calories_burned),
        steps_during: editing.steps_during ? String(editing.steps_during) : '', notes: editing.notes ?? '',
      });
      setKcalTouched(true);
    } else { setF(blank()); setKcalTouched(false); }
  }, [editing]);

  // Dependent dropdown: only active exercises mapped to the chosen category.
  // When editing a log whose exercise is now inactive/removed, keep it shown (locked).
  const options = useMemo(() => (exercises.data ?? []).filter((e) => String(e.category_id) === f.category_id && (e.is_active || e.id === editing?.exercise_id)), [exercises.data, f.category_id, editing]);
  const exercise = (exercises.data ?? []).find((e) => e.id === f.exercise_id);
  const lockedExercise = !!editing && (!editing.exercise_id || exercise?.is_active === false);
  const suggestion = suggestWorkoutCalories(exercise?.kcal_per_min, Number(f.duration_min), profile.data?.weight_kg);

  useEffect(() => {
    if (!kcalTouched && suggestion !== null) setF((s) => ({ ...s, calories_burned: String(suggestion) }));
  }, [suggestion, kcalTouched]);

  const set = (k: keyof Form) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));

  function validate() {
    const e: typeof errors = {};
    if (!f.log_date) e.log_date = 'Date is required';
    else if (f.log_date > todayISO()) e.log_date = 'Date cannot be in the future';
    if (!f.category_id) e.category_id = 'Choose a category';
    if (!f.exercise_id && !lockedExercise) e.exercise_id = 'Choose an exercise';
    const d = Number(f.duration_min);
    if (!Number.isInteger(d) || d < 1 || d > 1440) e.duration_min = 'Enter whole minutes (1–1440)';
    const k = Number(f.calories_burned);
    if (f.calories_burned === '' || Number.isNaN(k) || k < 0 || k > 5000) e.calories_burned = 'Enter calories between 0 and 5000';
    const s = f.steps_during === '' ? 0 : Number(f.steps_during);
    if (!Number.isInteger(s) || s < 0 || s > 200000) e.steps_during = 'Enter whole steps';
    if (f.notes.length > 500) e.notes = 'Max 500 characters';
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (!validate()) return;
    try {
      await save.mutateAsync({
        id: editing?.id, log_date: f.log_date, category_id: Number(f.category_id), exercise_id: f.exercise_id || null,
        duration_min: Number(f.duration_min), calories_burned: Number(f.calories_burned),
        steps_during: f.steps_during === '' ? 0 : Number(f.steps_during), notes: f.notes.trim() || null,
      });
      toast.success(editing ? 'Workout updated' : 'Workout logged');
      if (editing) onDone();
      else { setF((s) => ({ ...blank(), log_date: s.log_date, category_id: s.category_id })); setKcalTouched(false); }
    } catch (e) { toast.error(e); }
  }

  return (
    <Card title={editing ? 'Edit workout' : 'Log a workout'} className="h-fit lg:sticky lg:top-6">
      <form onSubmit={submit} className="space-y-3" noValidate>
        <TextInput label="Date" type="date" max={todayISO()} value={f.log_date} onChange={set('log_date')} error={errors.log_date} />
        <SelectInput label="Category" value={f.category_id} disabled={lockedExercise} error={errors.category_id}
          onChange={(e) => { setF((s) => ({ ...s, category_id: e.target.value, exercise_id: '' })); if (!editing) setKcalTouched(false); }}>
          <option value="">Select category…</option>
          {cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </SelectInput>
        {lockedExercise ? (
          <div>
            <p className="label">Exercise</p>
            <p className="rounded-xl bg-gray-50 px-3 py-2.5 text-sm">{editing!.exercise_name} <Badge tone="red">{editing!.exercise_id ? 'Inactive' : 'Removed'}</Badge></p>
            <p className="mt-1 text-xs text-gray-500">This exercise is no longer available for new logs; history is kept as recorded.</p>
          </div>
        ) : (
          <SelectInput label="Exercise" value={f.exercise_id} onChange={(e) => { set('exercise_id')(e); if (!editing) setKcalTouched(false); }} disabled={!f.category_id} error={errors.exercise_id}
            hint={!f.category_id ? 'Select a category first' : options.length === 0 ? 'No active exercises in this category' : undefined}>
            <option value="">{f.category_id ? 'Select exercise…' : '—'}</option>
            {options.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
          </SelectInput>
        )}
        <div className="grid grid-cols-2 gap-3">
          <TextInput label="Duration (min)" type="number" inputMode="numeric" min={1} value={f.duration_min} onChange={set('duration_min')} error={errors.duration_min} />
          <TextInput label="Calories burned" type="number" inputMode="numeric" min={0} value={f.calories_burned}
            onChange={(e) => { setKcalTouched(true); set('calories_burned')(e); }} error={errors.calories_burned}
            hint={suggestion !== null ? <>Estimate: {suggestion} kcal{kcalTouched && Number(f.calories_burned) !== suggestion && <button type="button" className="ml-1 text-brand-700 underline" onClick={() => { setKcalTouched(false); }}>use</button>}</> : undefined} />
        </div>
        {(exercise?.is_step_based || Number(f.steps_during) > 0) && (
          <TextInput label="Steps during this workout (optional)" type="number" inputMode="numeric" min={0} value={f.steps_during} onChange={set('steps_during')} error={errors.steps_during}
            hint="If your daily step count already includes this walk/run, enter its steps so they aren't counted twice." />
        )}
        <TextArea label="Notes (optional)" value={f.notes} onChange={set('notes')} maxLength={500} error={errors.notes} placeholder="Sets, reps, how it felt…" />
        <div className="flex gap-2">
          {editing && <Button type="button" variant="secondary" onClick={onDone}>Cancel</Button>}
          <Button type="submit" className="flex-1" loading={save.isPending}>{editing ? 'Save changes' : 'Log workout'}</Button>
        </div>
      </form>
    </Card>
  );
}
