import { Eye, EyeOff, Lock, Pencil, Plus, Trash2 } from 'lucide-react';
import { useEffect, useState, type FormEvent } from 'react';
import { useDeleteExercise, useExerciseCategories, useExercises, useExerciseUsage, useProfile, useSaveExercise } from '../api/queries';
import { Badge, Button, Card, ConfirmDialog, EmptyState, IconButton, Modal, PageHeader, QueryState, SeedBadge, Segmented, SelectInput, TextInput, Toggle } from '../components/ui';
import { useToast } from '../hooks/useToast';
import type { Exercise } from '../types';

export default function WorkoutMaster() {
  const profile = useProfile();
  const isAdmin = profile.data?.role === 'admin';
  const cats = useExerciseCategories();
  const exercises = useExercises();
  const save = useSaveExercise();
  const del = useDeleteExercise();
  const toast = useToast();
  const [cat, setCat] = useState<string>('all');
  const [status, setStatus] = useState<'all' | 'active' | 'inactive'>('all');
  const [editing, setEditing] = useState<Exercise | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [removing, setRemoving] = useState<Exercise | null>(null);
  const usage = useExerciseUsage(removing?.id ?? null);

  async function toggleActive(e: Exercise) {
    try {
      await save.mutateAsync({ id: e.id, category_id: e.category_id, name: e.name, kcal_per_min: e.kcal_per_min, is_step_based: e.is_step_based, is_active: !e.is_active });
      toast.success(e.is_active ? `${e.name} deactivated – existing logs are unchanged` : `${e.name} reactivated`);
    } catch (err) { toast.error(err); }
  }

  return (
    <>
      <PageHeader title="Workout Master" subtitle="Exercises available when logging workouts"
        actions={isAdmin && <Button onClick={() => { setEditing(null); setFormOpen(true); }}><Plus className="h-4 w-4" />Add exercise</Button>} />
      {!isAdmin && profile.data && (
        <p className="mb-4 flex items-center gap-2 rounded-xl bg-gray-50 px-3 py-2 text-sm text-gray-600"><Lock className="h-4 w-4" />Read-only: only admins can add, edit, deactivate or remove exercises.</p>
      )}
      <div className="mb-4 flex flex-wrap gap-2">
        <Segmented label="Category" value={cat} onChange={setCat} options={[{ value: 'all', label: 'All' }, ...(cats.data ?? []).map((c) => ({ value: String(c.id), label: c.name }))]} />
        <Segmented label="Status" value={status} onChange={setStatus} options={[{ value: 'all', label: 'All' }, { value: 'active', label: 'Active' }, { value: 'inactive', label: 'Inactive' }]} />
      </div>
      <QueryState query={exercises}>
        {(list) => (
          <div className="grid gap-4 md:grid-cols-2">
            {(cats.data ?? []).filter((c) => cat === 'all' || String(c.id) === cat).map((c) => {
              const items = list.filter((e) => e.category_id === c.id && (status === 'all' || (status === 'active') === e.is_active));
              return (
                <Card key={c.id} title={c.name} subtitle={`${items.length} exercise${items.length === 1 ? '' : 's'}`}>
                  {items.length === 0 ? <EmptyState title="No exercises" description={isAdmin ? 'Add one with “Add exercise”.' : undefined} /> : (
                    <ul className="divide-y divide-gray-100">
                      {items.map((e) => (
                        <li key={e.id} className={`flex items-center gap-2 py-2 ${e.is_active ? '' : 'opacity-60'}`}>
                          <div className="min-w-0 flex-1">
                            <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium">{e.name}
                              {e.is_seed && <SeedBadge />}{e.is_step_based && <Badge tone="blue">Steps</Badge>}{!e.is_active && <Badge tone="red">Inactive</Badge>}</p>
                            <p className="text-xs text-gray-500">{e.kcal_per_min ? `~${e.kcal_per_min} kcal/min (70 kg ref.)` : 'No calorie estimate'}</p>
                          </div>
                          {isAdmin && (
                            <>
                              <IconButton label={`Edit ${e.name}`} onClick={() => { setEditing(e); setFormOpen(true); }}><Pencil className="h-4 w-4" /></IconButton>
                              <IconButton label={e.is_active ? `Deactivate ${e.name}` : `Activate ${e.name}`} onClick={() => toggleActive(e)} disabled={save.isPending}>
                                {e.is_active ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}</IconButton>
                              <IconButton label={`Remove ${e.name}`} onClick={() => setRemoving(e)}><Trash2 className="h-4 w-4" /></IconButton>
                            </>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              );
            })}
          </div>
        )}
      </QueryState>
      {isAdmin && <ExerciseForm open={formOpen} onClose={() => setFormOpen(false)} exercise={editing} />}
      <ConfirmDialog open={!!removing} title="Remove exercise" loading={del.isPending} onClose={() => setRemoving(null)} confirmLabel="Remove"
        message={
          <div className="space-y-2">
            <p>Remove <b>{removing?.name}</b> permanently from the master list?</p>
            {usage.isPending ? <p className="text-gray-400">Checking usage…</p> : usage.data ? (
              <p className="rounded-lg bg-amber-50 px-3 py-2 text-amber-800">It is used in {usage.data} of your workout log{usage.data > 1 ? 's' : ''} (other users may also use it). Those logs keep the exercise name and calories. Consider <b>deactivating</b> instead.</p>
            ) : <p>It is not used in any of your workout logs.</p>}
          </div>
        }
        onConfirm={async () => {
          try { await del.mutateAsync(removing!.id); toast.success('Exercise removed – history preserved'); setRemoving(null); } catch (e) { toast.error(e); }
        }} />
    </>
  );
}

function ExerciseForm({ open, onClose, exercise }: { open: boolean; onClose: () => void; exercise: Exercise | null }) {
  const cats = useExerciseCategories();
  const save = useSaveExercise();
  const toast = useToast();
  const [name, setName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [kcal, setKcal] = useState('');
  const [stepBased, setStepBased] = useState(false);
  const [active, setActive] = useState(true);
  const [errors, setErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setName(exercise?.name ?? '');
    setCategoryId(exercise ? String(exercise.category_id) : String(cats.data?.[0]?.id ?? ''));
    setKcal(exercise?.kcal_per_min ? String(exercise.kcal_per_min) : '');
    setStepBased(exercise?.is_step_based ?? false);
    setActive(exercise?.is_active ?? true);
  }, [open, exercise, cats.data]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (!name.trim()) errs.name = 'Name is required';
    else if (name.trim().length > 80) errs.name = 'Max 80 characters';
    if (!categoryId) errs.category = 'Choose a category';
    const k = kcal === '' ? null : Number(kcal);
    if (k !== null && (Number.isNaN(k) || k < 0 || k > 30)) errs.kcal = 'Between 0 and 30';
    setErrors(errs);
    if (Object.keys(errs).length) return;
    try {
      await save.mutateAsync({ id: exercise?.id, name, category_id: Number(categoryId), kcal_per_min: k, is_step_based: stepBased, is_active: active });
      toast.success(exercise ? 'Exercise updated' : 'Exercise added');
      onClose();
    } catch (err) { toast.error(err); }
  }

  return (
    <Modal open={open} onClose={onClose} title={exercise ? 'Edit exercise' : 'Add exercise'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="exercise-form" loading={save.isPending}>Save</Button></>}>
      <form id="exercise-form" onSubmit={submit} className="space-y-3" noValidate>
        <TextInput label="Exercise name" value={name} onChange={(e) => setName(e.target.value)} error={errors.name} maxLength={80} />
        <SelectInput label="Category" value={categoryId} onChange={(e) => setCategoryId(e.target.value)} error={errors.category}
          hint={exercise ? 'Changing the category does not alter existing logs.' : undefined}>
          {cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </SelectInput>
        <TextInput label="Calories per minute (optional)" type="number" inputMode="decimal" step="any" min={0} value={kcal} onChange={(e) => setKcal(e.target.value)} error={errors.kcal}
          hint="Used to suggest calories for a 70 kg person; scaled by each user's weight." />
        <Toggle label="Step-based activity" description="Walking/running – lets users record steps taken during the workout to avoid double counting." checked={stepBased} onChange={setStepBased} />
        <Toggle label="Active" description="Inactive exercises can't be chosen for new logs. Existing logs stay intact." checked={active} onChange={setActive} />
      </form>
    </Modal>
  );
}
