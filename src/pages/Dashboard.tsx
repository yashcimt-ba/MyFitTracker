import { format, parseISO } from 'date-fns';
import { Droplet, Dumbbell, Flame, Footprints, Moon, Pill, Plus, Scale, Utensils, Zap } from 'lucide-react';
import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useMedicines, useMedicineIntakes, useSaveSteps } from '../api/queries';
import ActivityRings from '../components/ActivityRings';
import AddFoodModal from '../components/AddFoodModal';
import EnergyBreakdown from '../components/EnergyBreakdown';
import { Button, Card, DateNav, ErrorState, IconButton, ProgressBar, Skeleton } from '../components/ui';
import { useDayData } from '../hooks/useDayData';
import { useToast } from '../hooks/useToast';
import { todayISO } from '../lib/dates';
import { fmt1, fmtInt, fmtWater } from '../lib/format';
import { sumNutrition } from '../lib/nutrition';
import { MEALS, type Meal } from '../types';
import { Avatar } from './Settings';

const RING = { move: '#fa114f', exercise: '#92e82a', stand: '#1eeaef' };

function Tile({ label, value, unit, sub, color, icon, to, className }: { label: string; value: string; unit?: string; sub?: ReactNode; color: string; icon: ReactNode; to?: string; className?: string }) {
  const body = (
    <>
      <div className="flex items-center justify-between">
        <span className="text-[15px] font-semibold" style={{ color }}>{label}</span>
        <span style={{ color }}>{icon}</span>
      </div>
      <p className="mt-3 text-[28px] font-bold leading-none tracking-tight tabular-nums">{value}<span className="ml-1 text-sm font-semibold uppercase text-gray-500">{unit}</span></p>
      {sub && <p className="mt-1.5 text-xs leading-snug text-gray-500">{sub}</p>}
    </>
  );
  const cls = `card block p-4 transition-colors active:bg-surface-2 ${className ?? ''}`;
  return to ? <Link to={to} className={cls}>{body}</Link> : <div className={cls}>{body}</div>;
}

function RingStat({ label, value, goal, unit, color }: { label: string; value: number; goal: number; unit: string; color: string }) {
  return (
    <div>
      <p className="text-[15px] font-semibold text-gray-900">{label}</p>
      <p className="text-[22px] font-bold leading-tight tabular-nums sm:text-2xl" style={{ color }}>
        {fmtInt(value)}<span className="text-[15px]">/{fmtInt(goal)}</span><span className="ml-0.5 text-[13px] font-bold uppercase">{unit}</span>
      </p>
    </div>
  );
}

export default function Dashboard() {
  const [params, setParams] = useSearchParams();
  const date = params.get('date') ?? todayISO();
  const setDate = (d: string) => setParams(d === todayISO() ? {} : { date: d }, { replace: true });
  const d = useDayData(date);
  const medicines = useMedicines();
  const medicineIntakes = useMedicineIntakes(date);
  const [addMeal, setAddMeal] = useState<Meal | null>(null);
  const dq = date !== todayISO() ? `?date=${date}` : '';
  const takenMedicines = (medicines.data ?? []).filter((medicine) =>
    medicineIntakes.data?.some((intake) => intake.medicine_id === medicine.id && intake.status === 'taken'),
  ).length;
  const medicineSummary = medicines.isPending || medicineIntakes.isPending || medicines.isError || medicineIntakes.isError
    ? 'Open daily log'
    : `${takenMedicines} of ${medicines.data?.length ?? 0} taken`;

  return (
    <>
      <div className="mb-4 flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="eyebrow">{format(parseISO(date), 'EEEE, d MMM')}</p>
          <h1 className="text-[34px] font-bold leading-tight tracking-tight">Summary</h1>
        </div>
        <Link to="/profile" aria-label="Profile" className="mb-1 lg:hidden"><Avatar profile={d.profile} size={36} /></Link>
      </div>
      <div className="mb-5 sm:max-w-xs"><DateNav value={date} onChange={setDate} /></div>

      {d.error ? <ErrorState error={d.error} onRetry={d.refetch} /> : d.isPending || !d.goals ? (
        <div className="space-y-3"><Skeleton className="h-48 bg-surface" /><div className="grid grid-cols-2 gap-3">{Array.from({ length: 4 }).map((_, i) => <Skeleton key={i} className="h-28 bg-surface" />)}</div></div>
      ) : (
        <div className="space-y-6">
          <section aria-labelledby="activity-h">
            <h2 id="activity-h" className="mb-2 text-[22px] font-bold tracking-tight">Activity</h2>
            <div className="grid gap-3 lg:grid-cols-3">
              <div className="card flex items-center gap-5 p-4 sm:gap-8 sm:p-6 lg:col-span-2">
                <div className="flex-1 space-y-2.5 sm:space-y-3">
                  <RingStat label="Eaten" value={d.consumed.calories} goal={d.goals.calories} unit="kcal" color={RING.move} />
                  <RingStat label="Steps" value={d.steps} goal={d.goals.steps} unit="" color={RING.exercise} />
                  <RingStat label="Protein" value={d.consumed.protein_g} goal={d.goals.protein_g} unit="g" color={RING.stand} />
                </div>
                <div className="sm:hidden"><ActivityRings size={136} rings={[
                  { label: 'Calories', value: d.consumed.calories, goal: d.goals.calories, color: RING.move },
                  { label: 'Steps', value: d.steps, goal: d.goals.steps, color: RING.exercise },
                  { label: 'Protein', value: d.consumed.protein_g, goal: d.goals.protein_g, color: RING.stand },
                ]} /></div>
                <div className="hidden sm:block"><ActivityRings size={190} rings={[
                  { label: 'Calories', value: d.consumed.calories, goal: d.goals.calories, color: RING.move },
                  { label: 'Steps', value: d.steps, goal: d.goals.steps, color: RING.exercise },
                  { label: 'Protein', value: d.consumed.protein_g, goal: d.goals.protein_g, color: RING.stand },
                ]} /></div>
              </div>
              <StepsCard date={date} steps={d.steps} goal={d.goals.steps} />
            </div>
          </section>

          <section aria-labelledby="highlights-h">
            <h2 id="highlights-h" className="mb-2 text-[22px] font-bold tracking-tight">Highlights</h2>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
              <Tile label="Burned" color="#ff9f0a" icon={<Flame className="h-5 w-5" />} value={fmtInt(d.energy.totalBurned)} unit="kcal" sub="Resting + steps + exercise" />
              <Tile label="Balance" color={d.balance > 0 ? '#ff453a' : '#30d158'} icon={<Scale className="h-5 w-5" />}
                value={`${d.balance > 0 ? '+' : ''}${fmtInt(d.balance)}`} unit="kcal"
                sub={d.balance < 0 ? 'Deficit' : d.balance > 0 ? 'Surplus' : 'Balanced'} />
              <Tile label="Workout history" color={RING.exercise} icon={<Dumbbell className="h-5 w-5" />} to="/gym-plan"
                value={fmtInt(d.workouts.reduce((s, w) => s + w.duration_min, 0))} unit="min"
                sub={`${fmtInt(d.energy.exerciseLogged)} kcal · ${d.workouts.length} session${d.workouts.length === 1 ? '' : 's'}`} />
              <Tile label="Sleep" color="#bf5af2" icon={<Moon className="h-5 w-5" />} to={`/sleep${dq}`}
                value={d.sleep ? fmt1(d.sleep.sleep_hours) : '–'} unit="hr"
                sub={d.sleep ? <span className="inline-flex items-center gap-1">Energy {d.sleep.energy_level}/5 <Zap className="h-3 w-3 text-amber-500" /></span> : 'Tap to check in'} />
              <Tile label="Water" color="#40c8e0" icon={<Droplet className="h-5 w-5" />} to={`/water${dq}`} className="col-span-2 lg:col-span-1"
                value={d.waterMl >= 1000 ? fmt1(d.waterMl / 1000) : fmtInt(d.waterMl)} unit={d.waterMl >= 1000 ? 'L' : 'ml'}
                sub={d.goals.water_ml ? `${Math.min(100, Math.round((d.waterMl / d.goals.water_ml) * 100))}% of ${fmtWater(d.goals.water_ml)}` : 'Tap to log'} />
              <Tile label="Medicines" color="#bf5af2" icon={<Pill className="h-5 w-5" />} to={`/medicines${dq}`} className="col-span-2 lg:col-span-1"
                value={medicines.isPending || medicines.isError ? '—' : `${takenMedicines}/${medicines.data?.length ?? 0}`} sub={medicineSummary} />
            </div>
          </section>

          <div className="grid gap-3 lg:grid-cols-3">
            <Card title="Nutrition" subtitle="Progress towards today's targets" className="lg:col-span-2"
              action={<Link to={`/diary${dq}`} className="text-sm font-semibold text-brand-500">Diary</Link>}>
              <div className="space-y-3.5">
                {([
                  ['Calories', d.consumed.calories, d.goals.calories, 'kcal', 'rose'],
                  ['Protein', d.consumed.protein_g, d.goals.protein_g, 'g', 'sky'],
                  ['Carbs', d.consumed.carbs_g, d.goals.carbs_g, 'g', 'amber'],
                  ['Fat', d.consumed.fat_g, d.goals.fat_g, 'g', 'violet'],
                  ['Fibre', d.consumed.fibre_g, d.goals.fibre_g, 'g', 'brand'],
                ] as const).map(([label, v, t, u, tone]) => (
                  <div key={label}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span className="font-medium text-gray-800">{label}</span>
                      <span className="tabular-nums text-gray-500">{u === 'kcal' ? fmtInt(v) : fmt1(v)} / {fmtInt(t)} {u}</span>
                    </div>
                    <ProgressBar value={v} max={t} tone={tone} label={`${label} progress`} warnOver={label === 'Calories' || label === 'Carbs' || label === 'Fat'} />
                  </div>
                ))}
              </div>
            </Card>

            <Card title="Energy burned" subtitle="Total daily energy expenditure">
              <EnergyBreakdown energy={d.energy} bmr={d.bmr} />
            </Card>
          </div>

          <Card title="Meals" action={<Link to={`/diary${dq}`} className="text-sm font-semibold text-brand-500">Show all</Link>}>
            <ul className="-mx-1 grid gap-1 sm:grid-cols-2 sm:gap-2">
              {MEALS.map((m) => {
                const items = d.entries.filter((e) => e.meal === m.key);
                const n = sumNutrition(items);
                return (
                  <li key={m.key} className="flex items-center gap-3 rounded-xl px-1 py-2 sm:bg-surface-2 sm:px-3">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-50 text-move"><Utensils className="h-[18px] w-[18px]" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-semibold">{m.label}</p>
                      <p className="truncate text-xs text-gray-500">{items.length ? `${items.length} item${items.length > 1 ? 's' : ''} · ${fmtInt(n.calories)} kcal · P ${fmt1(n.protein_g)} g` : 'Nothing logged'}</p>
                    </div>
                    <IconButton label={`Add food to ${m.label}`} onClick={() => setAddMeal(m.key)} className="bg-brand-50 text-brand-500 hover:bg-brand-100 hover:text-brand-500"><Plus className="h-5 w-5" /></IconButton>
                  </li>
                );
              })}
            </ul>
          </Card>

          <Card title="Workout history" action={<Link to="/gym-plan" className="text-sm font-semibold text-brand-500">Open Gym Plan</Link>}>
            {d.workouts.length === 0 ? <p className="text-sm text-gray-500">No workouts logged for this day.</p> : (
              <ul className="divide-y divide-gray-100">
                {d.workouts.map((w) => (
                  <li key={w.id} className="flex items-center gap-3 py-2.5">
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-500"><Dumbbell className="h-[18px] w-[18px]" /></span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[15px] font-semibold">{w.exercise_name}</p>
                      <p className="text-xs text-gray-500">{w.category_name} · {w.duration_min} min</p>
                    </div>
                    <span className="text-[15px] font-bold tabular-nums text-move">{fmtInt(w.calories_burned)}<span className="ml-0.5 text-[11px] uppercase">kcal</span></span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      )}
      <AddFoodModal open={addMeal !== null} onClose={() => setAddMeal(null)} date={date} meal={addMeal ?? 'breakfast'} />
    </>
  );
}

function StepsCard({ date, steps, goal }: { date: string; steps: number; goal: number }) {
  const save = useSaveSteps();
  const toast = useToast();
  const [value, setValue] = useState('');
  const [error, setError] = useState<string>();

  async function submit(e: FormEvent) {
    e.preventDefault();
    const n = Number(value);
    if (!Number.isInteger(n) || n < 0 || n > 200000) { setError('Enter whole steps between 0 and 200,000'); return; }
    setError(undefined);
    try {
      await save.mutateAsync({ entry_date: date, steps: n });
      toast.success('Steps saved');
      setValue('');
    } catch (err) { toast.error(err); }
  }

  return (
    <Card title="Steps" action={<Footprints className="h-5 w-5 text-brand-500" />}>
      <p className="text-[28px] font-bold leading-none tabular-nums text-brand-500">{fmtInt(steps)} <span className="text-sm font-semibold text-gray-500">/ {fmtInt(goal)}</span></p>
      <div className="mt-2"><ProgressBar value={steps} max={goal} label="Steps progress" /></div>
      <form onSubmit={submit} className="mt-4 flex gap-2" noValidate>
        <input className="input min-w-0" type="number" inputMode="numeric" min={0} placeholder="Total steps for the day" aria-label="Total steps for the day"
          value={value} onChange={(e) => setValue(e.target.value)} aria-invalid={!!error} />
        <Button type="submit" loading={save.isPending} disabled={value === ''}>Save</Button>
      </form>
      {error && <p className="mt-1 text-xs text-red-600">{error}</p>}
      <p className="mt-1 text-xs text-gray-500">Saving replaces the day’s total.</p>
    </Card>
  );
}
