import { useEffect, useState, type FormEvent } from 'react';
import { useFoodCategories, useSaveFood } from '../api/queries';
import { useAuth } from '../hooks/useAuth';
import { useToast } from '../hooks/useToast';
import { macroCalories } from '../lib/nutrition';
import { SERVING_UNITS } from '../lib/units';
import type { Food } from '../types';
import { Button, Modal, SelectInput, TextInput } from './ui';

type FormState = Record<'name' | 'category_id' | 'serving_size' | 'serving_unit' | 'calories' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fibre_g', string>;

const empty: FormState = { name: '', category_id: '', serving_size: '100', serving_unit: 'g', calories: '', protein_g: '0', carbs_g: '0', fat_g: '0', fibre_g: '0' };

export default function FoodFormModal({ open, onClose, food, isAdmin }: { open: boolean; onClose: () => void; food: Food | null; isAdmin: boolean }) {
  const { user } = useAuth();
  const cats = useFoodCategories();
  const save = useSaveFood();
  const toast = useToast();
  const [f, setF] = useState<FormState>(empty);
  const [scope, setScope] = useState<'personal' | 'shared'>('personal');
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});

  useEffect(() => {
    if (!open) return;
    setErrors({});
    if (food) {
      setF({
        name: food.name, category_id: String(food.category_id), serving_size: String(food.serving_size), serving_unit: food.serving_unit,
        calories: String(food.calories), protein_g: String(food.protein_g), carbs_g: String(food.carbs_g), fat_g: String(food.fat_g), fibre_g: String(food.fibre_g),
      });
      setScope(food.owner_id ? 'personal' : 'shared');
    } else {
      setF({ ...empty, category_id: String(cats.data?.[0]?.id ?? '') });
      setScope('personal');
    }
  }, [open, food, cats.data]);

  const set = (k: keyof FormState) => (e: { target: { value: string } }) => setF((s) => ({ ...s, [k]: e.target.value }));

  function validate() {
    const e: typeof errors = {};
    if (!f.name.trim()) e.name = 'Name is required';
    else if (f.name.trim().length > 120) e.name = 'Max 120 characters';
    if (!f.category_id) e.category_id = 'Choose a category';
    const pos = (k: keyof FormState, label: string, max: number, gt0 = false) => {
      const n = Number(f[k]);
      if (f[k] === '' || Number.isNaN(n)) e[k] = `${label} is required`;
      else if (gt0 ? n <= 0 : n < 0) e[k] = gt0 ? `${label} must be greater than 0` : `${label} cannot be negative`;
      else if (n > max) e[k] = `${label} is too large`;
    };
    pos('serving_size', 'Serving size', 100000, true);
    pos('calories', 'Calories', 10000);
    pos('protein_g', 'Protein', 1000);
    pos('carbs_g', 'Carbs', 1000);
    pos('fat_g', 'Fat', 1000);
    pos('fibre_g', 'Fibre', 1000);
    setErrors(e);
    return Object.keys(e).length === 0;
  }

  async function submit(ev: FormEvent) {
    ev.preventDefault();
    if (!validate()) return;
    try {
      await save.mutateAsync({
        id: food?.id,
        owner_id: scope === 'shared' ? null : (food?.owner_id ?? user!.id),
        name: f.name, category_id: Number(f.category_id), serving_size: Number(f.serving_size), serving_unit: f.serving_unit,
        calories: Number(f.calories), protein_g: Number(f.protein_g), carbs_g: Number(f.carbs_g), fat_g: Number(f.fat_g), fibre_g: Number(f.fibre_g),
      });
      toast.success(food ? 'Food updated' : 'Food created');
      onClose();
    } catch (e) {
      toast.error(e);
    }
  }

  const implied = macroCalories({ protein_g: Number(f.protein_g) || 0, carbs_g: Number(f.carbs_g) || 0, fat_g: Number(f.fat_g) || 0 });
  const kcal = Number(f.calories) || 0;
  const mismatch = kcal > 0 && implied > 0 && Math.abs(implied - kcal) / Math.max(kcal, implied) > 0.35;

  return (
    <Modal open={open} onClose={onClose} title={food ? 'Edit food' : 'Create custom food'}
      footer={<><Button variant="secondary" onClick={onClose}>Cancel</Button><Button type="submit" form="food-form" loading={save.isPending}>Save</Button></>}>
      <form id="food-form" onSubmit={submit} className="grid grid-cols-2 gap-3" noValidate>
        <TextInput className="col-span-2" label="Food name" value={f.name} onChange={set('name')} error={errors.name} maxLength={120} placeholder="e.g. Besan Chilla" />
        <SelectInput className="col-span-2" label="Category" value={f.category_id} onChange={set('category_id')} error={errors.category_id}>
          <option value="">Select…</option>
          {cats.data?.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </SelectInput>
        <TextInput label="Serving size" type="number" inputMode="decimal" min={0} step="any" value={f.serving_size} onChange={set('serving_size')} error={errors.serving_size} />
        <SelectInput label="Serving unit" value={f.serving_unit} onChange={set('serving_unit')}>
          {SERVING_UNITS.map((u) => <option key={u.value} value={u.value}>{u.label}</option>)}
        </SelectInput>
        <p className="col-span-2 -mb-1 text-xs text-gray-500">Nutrition per one serving ({f.serving_size || '–'} {f.serving_unit})</p>
        <TextInput label="Calories (kcal)" type="number" inputMode="decimal" min={0} step="any" value={f.calories} onChange={set('calories')} error={errors.calories} />
        <TextInput label="Protein (g)" type="number" inputMode="decimal" min={0} step="any" value={f.protein_g} onChange={set('protein_g')} error={errors.protein_g} />
        <TextInput label="Carbs (g)" type="number" inputMode="decimal" min={0} step="any" value={f.carbs_g} onChange={set('carbs_g')} error={errors.carbs_g} />
        <TextInput label="Fat (g)" type="number" inputMode="decimal" min={0} step="any" value={f.fat_g} onChange={set('fat_g')} error={errors.fat_g} />
        <TextInput label="Fibre (g)" type="number" inputMode="decimal" min={0} step="any" value={f.fibre_g} onChange={set('fibre_g')} error={errors.fibre_g} />
        {isAdmin && !food && (
          <SelectInput label="Save to" value={scope} onChange={(e) => setScope(e.target.value as 'personal' | 'shared')}>
            <option value="personal">My foods (private)</option>
            <option value="shared">Shared library (all users)</option>
          </SelectInput>
        )}
        {mismatch && (
          <p className="col-span-2 rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">
            Calories ({kcal}) differ from what the macros imply (~{Math.round(implied)} kcal). Please double-check the values.
          </p>
        )}
      </form>
    </Modal>
  );
}
