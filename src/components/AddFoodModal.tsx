import { Search } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { useAddEntry, useFoodCategories, useFoods, useRecentFoodIds } from '../api/queries';
import { useToast } from '../hooks/useToast';
import { fmt1, fmtInt } from '../lib/format';
import { scaleNutrition, toServings } from '../lib/nutrition';
import { formatServing, isMeasuredUnit } from '../lib/units';
import { MEALS, type Food, type Meal } from '../types';
import { Badge, Button, EmptyState, Modal, QueryState, SeedBadge, SelectInput, Segmented, TextInput } from './ui';

export default function AddFoodModal({ open, onClose, date, meal: initialMeal }: { open: boolean; onClose: () => void; date: string; meal: Meal }) {
  const foods = useFoods();
  const categories = useFoodCategories();
  const recent = useRecentFoodIds();
  const add = useAddEntry();
  const toast = useToast();

  const [meal, setMeal] = useState<Meal>(initialMeal);
  const [search, setSearch] = useState('');
  const [category, setCategory] = useState<number | 'all'>('all');
  const [selected, setSelected] = useState<Food | null>(null);
  const [mode, setMode] = useState<'servings' | 'amount'>('servings');
  const [amount, setAmount] = useState('1');

  useEffect(() => {
    if (open) { setMeal(initialMeal); setSelected(null); setSearch(''); }
  }, [open, initialMeal]);

  const pick = (f: Food) => {
    setSelected(f);
    const measured = isMeasuredUnit(f.serving_unit);
    setMode(measured ? 'amount' : 'servings');
    setAmount(measured ? String(f.serving_size) : '1');
  };

  const list = useMemo(() => {
    const all = (foods.data ?? []).filter((f) => f.is_active);
    const q = search.trim().toLowerCase();
    let r = all.filter((f) => (category === 'all' || f.category_id === category) && (!q || f.name.toLowerCase().includes(q)));
    if (!q && category === 'all' && recent.data?.length) {
      const recentSet = new Map(recent.data.map((id, i) => [id, i]));
      r = [...r].sort((a, b) => (recentSet.get(a.id) ?? 999) - (recentSet.get(b.id) ?? 999));
    }
    return r.slice(0, 80);
  }, [foods.data, search, category, recent.data]);

  const amountNum = Number(amount);
  const servings = selected ? toServings(amountNum, mode, selected.serving_size) : 0;
  const amountError = amount !== '' && (!(amountNum > 0) || servings > 100) ? 'Enter a quantity greater than 0 (max 100 servings)' : undefined;
  const preview = selected ? scaleNutrition(selected, servings) : null;
  const recentIds = new Set(recent.data ?? []);

  async function save() {
    if (!selected || !(servings > 0) || amountError) return;
    try {
      await add.mutateAsync({ entry_date: date, meal, food_id: selected.id, servings: Math.round(servings * 1000) / 1000 });
      toast.success(`${selected.name} added to ${MEALS.find((m) => m.key === meal)!.label}`);
      setSelected(null);
      setSearch('');
    } catch (e) {
      toast.error(e);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title={selected ? 'Set quantity' : 'Add food'} wide
      footer={selected ? (
        <>
          <Button variant="secondary" onClick={() => setSelected(null)}>Back</Button>
          <Button onClick={save} loading={add.isPending} disabled={!(servings > 0) || !!amountError}>Add to diary</Button>
        </>
      ) : undefined}>
      {!selected ? (
        <div className="space-y-3">
          <div className="flex flex-col gap-2 sm:flex-row">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-gray-400" />
              <input className="input pl-9" placeholder="Search foods (e.g. roti, dal, paneer)" aria-label="Search foods"
                value={search} onChange={(e) => setSearch(e.target.value)} autoFocus />
            </div>
            <select className="input sm:w-48" aria-label="Category" value={category}
              onChange={(e) => setCategory(e.target.value === 'all' ? 'all' : Number(e.target.value))}>
              <option value="all">All categories</option>
              {categories.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </div>
          <QueryState query={foods}>
            {() => list.length === 0 ? (
              <EmptyState title="No foods found" description="Try another search, or create a custom food in the Food Library." />
            ) : (
              <ul className="divide-y divide-gray-100 rounded-xl border border-gray-100">
                {list.map((f) => (
                  <li key={f.id}>
                    <button onClick={() => pick(f)} className="flex w-full items-center justify-between gap-3 px-3 py-2.5 text-left hover:bg-brand-50/50">
                      <div className="min-w-0">
                        <p className="flex flex-wrap items-center gap-1.5 text-sm font-medium text-gray-900">
                          <span className="truncate">{f.name}</span>
                          {f.is_seed && <SeedBadge />}
                          {f.owner_id && <Badge tone="blue">My food</Badge>}
                          {recentIds.has(f.id) && !search && <Badge>Recent</Badge>}
                        </p>
                        <p className="text-xs text-gray-500">{formatServing(f.serving_size, f.serving_unit)} · P {fmt1(f.protein_g)} · C {fmt1(f.carbs_g)} · F {fmt1(f.fat_g)} · Fi {fmt1(f.fibre_g)}</p>
                      </div>
                      <span className="shrink-0 text-sm font-semibold text-gray-800">{fmtInt(f.calories)} kcal</span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </QueryState>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="rounded-xl bg-gray-50 p-3">
            <p className="font-medium">{selected.name}</p>
            <p className="text-xs text-gray-500">Per {formatServing(selected.serving_size, selected.serving_unit)}: {fmtInt(selected.calories)} kcal · P {fmt1(selected.protein_g)} g · C {fmt1(selected.carbs_g)} g · F {fmt1(selected.fat_g)} g · Fibre {fmt1(selected.fibre_g)} g</p>
          </div>
          <SelectInput label="Meal" value={meal} onChange={(e) => setMeal(e.target.value as Meal)}>
            {MEALS.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
          </SelectInput>
          <div>
            <Segmented label="Quantity type" value={mode} onChange={(m) => {
              setMode(m);
              setAmount(m === 'servings' ? String(Math.round(servings * 100) / 100 || 1) : String(Math.round(servings * selected.serving_size * 100) / 100 || selected.serving_size));
            }} options={[{ value: 'servings', label: 'Servings' }, { value: 'amount', label: `Amount (${selected.serving_unit})` }]} />
          </div>
          <TextInput
            label={mode === 'servings' ? `Number of servings (1 serving = ${formatServing(selected.serving_size, selected.serving_unit)})` : `Amount in ${selected.serving_unit}`}
            type="number" inputMode="decimal" min={0} step="any" value={amount} onChange={(e) => setAmount(e.target.value)} error={amountError} />
          {mode === 'servings' && (
            <div className="flex flex-wrap gap-2">
              {[0.5, 1, 1.5, 2, 3].map((n) => (
                <button key={n} type="button" onClick={() => setAmount(String(n))}
                  className={`rounded-full border px-3 py-1 text-sm ${Number(amount) === n ? 'border-brand-500 bg-brand-50 text-brand-700' : 'border-gray-200 text-gray-600'}`}>{n}×</button>
              ))}
            </div>
          )}
          {preview && (
            <div className="grid grid-cols-5 gap-2 rounded-xl bg-brand-50 p-3 text-center">
              {[['kcal', preview.calories, fmtInt], ['Protein', preview.protein_g, fmt1], ['Carbs', preview.carbs_g, fmt1], ['Fat', preview.fat_g, fmt1], ['Fibre', preview.fibre_g, fmt1]].map(([l, v, f]) => (
                <div key={l as string}>
                  <p className="text-base font-semibold text-gray-900">{(f as (n: number) => string)(v as number)}{l !== 'kcal' && <span className="text-xs font-normal"> g</span>}</p>
                  <p className="text-[11px] text-gray-500">{l as string}</p>
                </div>
              ))}
            </div>
          )}
          <p className="text-xs text-gray-500">= {fmt1(servings)} serving{servings === 1 ? '' : 's'}. Totals are calculated from the food’s per-serving values.</p>
        </div>
      )}
    </Modal>
  );
}
