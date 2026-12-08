import { useEffect, useState, type FormEvent } from 'react';
import { useGoals, useProfile, useUpdateGoals } from '../api/queries';
import { Button, Card, PageHeader, QueryState, TextInput } from '../components/ui';
import { useToast } from '../hooks/useToast';
import { calculateBmr } from '../lib/energy';
import { fmtInt } from '../lib/format';
import type { Goals as GoalsT } from '../types';

type Key = 'calories' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fibre_g' | 'steps' | 'sleep_hours' | 'water_ml';
const FIELDS: { key: Key; label: string; unit: string; min: number; max: number; step?: string; int?: boolean }[] = [
  { key: 'calories', label: 'Calories', unit: 'kcal / day', min: 800, max: 6000, int: true },
  { key: 'protein_g', label: 'Protein', unit: 'g / day', min: 0, max: 500, int: true },
  { key: 'carbs_g', label: 'Carbohydrates', unit: 'g / day', min: 0, max: 1000, int: true },
  { key: 'fat_g', label: 'Fat', unit: 'g / day', min: 0, max: 400, int: true },
  { key: 'fibre_g', label: 'Fibre', unit: 'g / day', min: 0, max: 150, int: true },
  { key: 'steps', label: 'Steps', unit: 'steps / day', min: 0, max: 100000, int: true },
  { key: 'sleep_hours', label: 'Sleep', unit: 'hours / night', min: 3, max: 14, step: '0.5' },
  { key: 'water_ml', label: 'Water', unit: 'ml / day', min: 0, max: 10000, step: '50', int: true },
];

export default function Goals() {
  const goals = useGoals();
  return (
    <>
      <PageHeader title="Goals" subtitle="Daily targets used across the dashboard and reports" />
      <QueryState query={goals}>{(g) => <GoalsForm goals={g} />}</QueryState>
    </>
  );
}

function GoalsForm({ goals }: { goals: GoalsT }) {
  const update = useUpdateGoals();
  const profile = useProfile();
  const toast = useToast();
  const [f, setF] = useState<Record<Key, string>>({} as Record<Key, string>);
  const [errors, setErrors] = useState<Partial<Record<Key, string>>>({});

  useEffect(() => {
    setF(Object.fromEntries(FIELDS.map((x) => [x.key, String(goals[x.key])])) as Record<Key, string>);
  }, [goals]);

  const macroKcal = (Number(f.protein_g) || 0) * 4 + (Number(f.carbs_g) || 0) * 4 + (Number(f.fat_g) || 0) * 9;
  const kcal = Number(f.calories) || 0;
  const bmr = calculateBmr(profile.data);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const errs: typeof errors = {};
    for (const x of FIELDS) {
      const n = Number(f[x.key]);
      if (f[x.key] === '' || Number.isNaN(n) || n < x.min || n > x.max) errs[x.key] = `Enter a value between ${x.min} and ${fmtInt(x.max)}`;
      else if (x.int && !Number.isInteger(n)) errs[x.key] = 'Enter a whole number';
    }
    setErrors(errs);
    if (Object.keys(errs).length) return;
    try {
      await update.mutateAsync(Object.fromEntries(FIELDS.map((x) => [x.key, Number(f[x.key])])) as Partial<GoalsT>);
      toast.success('Goals saved');
    } catch (err) { toast.error(err); }
  }

  return (
    <form onSubmit={submit} noValidate className="grid gap-4 lg:grid-cols-[1fr_320px]">
      <Card>
        <div className="grid gap-4 sm:grid-cols-2">
          {FIELDS.map((x) => (
            <TextInput key={x.key} label={`${x.label} (${x.unit})`} type="number" inputMode="decimal" min={x.min} max={x.max} step={x.step ?? '1'}
              value={f[x.key] ?? ''} onChange={(e) => setF((s) => ({ ...s, [x.key]: e.target.value }))} error={errors[x.key]} />
          ))}
        </div>
        <div className="mt-5 flex justify-end"><Button type="submit" loading={update.isPending}>Save goals</Button></div>
      </Card>
      <div className="space-y-4">
        <Card title="Macro check">
          <p className="text-sm text-gray-600">Your macro targets add up to <b>{fmtInt(macroKcal)} kcal</b> (protein & carbs 4 kcal/g, fat 9 kcal/g) vs a calorie target of <b>{fmtInt(kcal)} kcal</b>.</p>
          {kcal > 0 && Math.abs(macroKcal - kcal) / kcal > 0.1 && <p className="mt-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">These differ by more than 10% – consider adjusting.</p>}
        </Card>
        <Card title="Reference">
          <p className="text-sm text-gray-600">Estimated resting energy (BMR): <b>{fmtInt(bmr.bmr)} kcal</b>{bmr.source === 'default' && ' (default – complete your profile in Settings)'}.</p>
          <p className="mt-2 text-xs text-gray-500">The calorie target is how much you plan to eat. Your daily burn is calculated separately from resting energy, steps and workouts.</p>
        </Card>
      </div>
    </form>
  );
}
