import { Copy, Pencil, Plus, Trash2, Utensils } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useCopyMeal, useDeleteEntry, useDiary, useGoals, useUpdateEntry } from '../api/queries';
import AddFoodModal from '../components/AddFoodModal';
import { Button, Card, ConfirmDialog, DateNav, EmptyState, IconButton, Modal, PageHeader, QueryState, SelectInput, Skeleton, TextInput } from '../components/ui';
import { useToast } from '../hooks/useToast';
import { prettyDate, shiftDate, todayISO } from '../lib/dates';
import { fmt1, fmtInt } from '../lib/format';
import { scaleNutrition, sumNutrition } from '../lib/nutrition';
import { formatServing } from '../lib/units';
import { MEALS, type FoodEntry, type Meal } from '../types';

export default function FoodDiary() {
  const [params, setParams] = useSearchParams();
  const date = params.get('date') ?? todayISO();
  const setDate = (d: string) => setParams(d === todayISO() ? {} : { date: d }, { replace: true });
  const diary = useDiary(date);
  const goals = useGoals();
  const [addMeal, setAddMeal] = useState<Meal | null>(null);
  const [editing, setEditing] = useState<FoodEntry | null>(null);
  const [deleting, setDeleting] = useState<FoodEntry | null>(null);
  const del = useDeleteEntry();
  const copy = useCopyMeal();
  const prevDate = shiftDate(date, -1);
  const prevDiary = useDiary(prevDate);
  const toast = useToast();

  const total = sumNutrition(diary.data ?? []);

  async function copyFromPrevious(meal: Meal) {
    const items = (prevDiary.data ?? []).filter((e) => e.meal === meal);
    try {
      await copy.mutateAsync({ entries: items, toDate: date });
      toast.success(`Copied ${items.length} item${items.length > 1 ? 's' : ''} from ${prettyDate(prevDate).toLowerCase()}`);
    } catch (e) { toast.error(e); }
  }

  return (
    <>
      <PageHeader title="Food Diary" subtitle="Log meals by serving – nutrition is calculated automatically"
        actions={<><DateNav value={date} onChange={setDate} /><Button onClick={() => setAddMeal('breakfast')}><Plus className="h-4 w-4" />Add food</Button></>} />

      <Card className="mb-4">
        <div className="grid grid-cols-5 gap-1 text-center sm:gap-2">
          {([['Calories', total.calories, goals.data?.calories, 'kcal'], ['Protein', total.protein_g, goals.data?.protein_g, 'g'], ['Carbs', total.carbs_g, goals.data?.carbs_g, 'g'], ['Fat', total.fat_g, goals.data?.fat_g, 'g'], ['Fibre', total.fibre_g, goals.data?.fibre_g, 'g']] as const).map(([l, v, t, u]) => (
            <div key={l}>
              <p className="text-base font-semibold tabular-nums sm:text-xl">{u === 'kcal' ? fmtInt(v) : fmt1(v)}</p>
              <p className="text-[11px] text-gray-500 sm:text-xs">{l}{t !== undefined && <span className="hidden sm:inline"> / {fmtInt(t)} {u}</span>}</p>
            </div>
          ))}
        </div>
      </Card>

      <QueryState query={diary} loading={<div className="space-y-3">{MEALS.map((m) => <Skeleton key={m.key} className="h-24" />)}</div>}>
        {(entries) => (
          <div className="grid gap-4 lg:grid-cols-2">
            {MEALS.map((m) => {
              const items = entries.filter((e) => e.meal === m.key);
              const n = sumNutrition(items);
              const prevItems = (prevDiary.data ?? []).filter((e) => e.meal === m.key);
              return (
                <Card key={m.key} title={m.label} subtitle={items.length ? `${fmtInt(n.calories)} kcal · P ${fmt1(n.protein_g)} · C ${fmt1(n.carbs_g)} · F ${fmt1(n.fat_g)} · Fi ${fmt1(n.fibre_g)} g` : undefined}
                  action={<Button size="sm" variant="secondary" onClick={() => setAddMeal(m.key)} aria-label={`Add food to ${m.label}`}><Plus className="h-4 w-4" />Add</Button>}>
                  {items.length === 0 ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-surface-2/60 px-3 py-3 text-sm text-gray-500">
                      <span className="flex items-center gap-2"><Utensils className="h-4 w-4" /> Nothing logged</span>
                      {prevItems.length > 0 && (
                        <Button size="sm" variant="ghost" onClick={() => copyFromPrevious(m.key)} loading={copy.isPending}>
                          <Copy className="h-4 w-4" /> Copy from {prettyDate(prevDate).toLowerCase()}
                        </Button>
                      )}
                    </div>
                  ) : (
                    <ul className="divide-y divide-gray-100">
                      {items.map((e) => (
                        <li key={e.id} className="flex items-center gap-2 py-2.5">
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium">{e.food_name}</p>
                            <p className="text-xs text-gray-500">
                              {formatServing(e.servings * e.serving_size, e.serving_unit)}{e.servings !== 1 && <span className="text-gray-400"> ({fmt1(e.servings)} × {formatServing(e.serving_size, e.serving_unit)})</span>} · P {fmt1(e.protein_g)} · C {fmt1(e.carbs_g)} · F {fmt1(e.fat_g)}
                            </p>
                          </div>
                          <span className="text-sm font-semibold tabular-nums">{fmtInt(e.calories)}</span>
                          <IconButton label={`Edit ${e.food_name}`} onClick={() => setEditing(e)}><Pencil className="h-4 w-4" /></IconButton>
                          <IconButton label={`Delete ${e.food_name}`} onClick={() => setDeleting(e)}><Trash2 className="h-4 w-4" /></IconButton>
                        </li>
                      ))}
                    </ul>
                  )}
                </Card>
              );
            })}
            {entries.length === 0 && (
              <div className="lg:col-span-2">
                <EmptyState title={`No food logged for ${prettyDate(date).toLowerCase()}`} description="Tap “Add” on a meal to search the food library and log what you ate." />
              </div>
            )}
          </div>
        )}
      </QueryState>

      <AddFoodModal open={addMeal !== null} onClose={() => setAddMeal(null)} date={date} meal={addMeal ?? 'breakfast'} />
      <EditEntryModal entry={editing} onClose={() => setEditing(null)} />
      <ConfirmDialog open={!!deleting} title="Delete entry" message={<>Remove <b>{deleting?.food_name}</b> from {deleting?.meal}?</>}
        loading={del.isPending} onClose={() => setDeleting(null)}
        onConfirm={async () => {
          try { await del.mutateAsync(deleting!.id); toast.success('Entry deleted'); setDeleting(null); } catch (e) { toast.error(e); }
        }} />
    </>
  );
}

function EditEntryModal({ entry, onClose }: { entry: FoodEntry | null; onClose: () => void }) {
  const update = useUpdateEntry();
  const toast = useToast();
  const [servings, setServings] = useState('1');
  const [meal, setMeal] = useState<Meal>('breakfast');
  useEffect(() => { if (entry) { setServings(String(entry.servings)); setMeal(entry.meal); } }, [entry]);
  const n = Number(servings);
  const valid = n > 0 && n <= 100;
  const preview = entry && valid ? scaleNutrition({ calories: entry.kcal_per_serving, protein_g: entry.protein_per_serving, carbs_g: entry.carbs_per_serving, fat_g: entry.fat_per_serving, fibre_g: entry.fibre_per_serving }, n) : null;

  return (
    <Modal open={!!entry} onClose={onClose} title="Edit entry"
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button>
        <Button disabled={!valid} loading={update.isPending} onClick={async () => {
          try { await update.mutateAsync({ id: entry!.id, servings: n, meal }); toast.success('Entry updated'); onClose(); } catch (e) { toast.error(e); }
        }}>Save</Button></>}>
      {entry && (
        <div className="space-y-4">
          <p className="font-medium">{entry.food_name} <span className="text-sm font-normal text-gray-500">· 1 serving = {formatServing(entry.serving_size, entry.serving_unit)}</span></p>
          <SelectInput label="Meal" value={meal} onChange={(e) => setMeal(e.target.value as Meal)}>
            {MEALS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </SelectInput>
          <TextInput label="Servings" type="number" inputMode="decimal" step="any" min={0} value={servings} onChange={(e) => setServings(e.target.value)}
            error={!valid ? 'Enter servings between 0 and 100' : undefined}
            hint={valid ? `= ${formatServing(n * entry.serving_size, entry.serving_unit)}` : undefined} />
          {preview && <p className="text-sm text-gray-700">{fmtInt(preview.calories)} kcal · P {fmt1(preview.protein_g)} g · C {fmt1(preview.carbs_g)} g · F {fmt1(preview.fat_g)} g · Fibre {fmt1(preview.fibre_g)} g</p>}
          <p className="text-xs text-gray-500">Nutrition values were saved with this entry, so later edits to the food in the library won’t change your history.</p>
        </div>
      )}
    </Modal>
  );
}
