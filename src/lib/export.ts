import * as XLSX from 'xlsx';
import { fetchSummary } from '../api/queries';
import type { FoodEntry, Profile, SleepCheckin, StepEntry, WaterEntry, WorkoutLog } from '../types';
import { calculateBmr, dailyEnergy } from './energy';
import { supabase, unwrap } from './supabase';

async function fetchAll<T>(table: string, dateCol: string, start: string, end: string, order: string[]): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    let q = supabase.from(table).select('*').gte(dateCol, start).lte(dateCol, end);
    for (const o of order) q = q.order(o);
    const page = unwrap(await q.range(from, from + 999)) as T[];
    out.push(...page);
    if (page.length < 1000) break;
  }
  return out;
}

/** Combine a per-day summary row with the energy model (shared by Reports and the export). */
export function summaryEnergy(s: { exercise_kcal: number; exercise_min: number; steps: number; steps_during_exercise: number }, profile: Profile | undefined) {
  const bmr = calculateBmr(profile).bmr;
  // Per-day aggregate: one combined workout with the day's total minutes/calories/steps.
  return dailyEnergy({
    bmr, weightKg: profile?.weight_kg, steps: s.steps,
    workouts: s.exercise_min || s.exercise_kcal ? [{ calories_burned: s.exercise_kcal, duration_min: s.exercise_min, steps_during: s.steps_during_exercise }] : [],
  });
}

/** Export all actual logged data for a date range to a multi-sheet .xlsx file. */
export async function exportRange(start: string, end: string, profile: Profile | undefined) {
  const [summary, food, workouts, steps, sleep, water] = await Promise.all([
    fetchSummary(start, end),
    fetchAll<FoodEntry>('food_entries', 'entry_date', start, end, ['entry_date', 'created_at']),
    fetchAll<WorkoutLog>('workout_logs', 'log_date', start, end, ['log_date', 'created_at']),
    fetchAll<StepEntry>('step_entries', 'entry_date', start, end, ['entry_date']),
    fetchAll<SleepCheckin>('sleep_checkins', 'entry_date', start, end, ['entry_date']),
    fetchAll<WaterEntry>('water_entries', 'entry_date', start, end, ['entry_date', 'created_at']),
  ]);

  const wb = XLSX.utils.book_new();
  const add = (name: string, rows: Record<string, unknown>[], empty: string[]) =>
    XLSX.utils.book_append_sheet(wb, rows.length ? XLSX.utils.json_to_sheet(rows) : XLSX.utils.aoa_to_sheet([empty]), name);

  add('Daily Summary', summary.map((s) => {
    const e = summaryEnergy(s, profile);
    return {
      Date: s.day, 'Calories In': Math.round(s.calories), 'Protein (g)': s.protein_g, 'Carbs (g)': s.carbs_g, 'Fat (g)': s.fat_g, 'Fibre (g)': s.fibre_g,
      'Resting kcal': e.resting, 'Step kcal': e.stepActivity, 'Exercise kcal (logged)': e.exerciseLogged, 'Exercise kcal (net)': e.exerciseNet,
      'Total Burned': e.totalBurned, Balance: s.food_entries ? Math.round(s.calories - e.totalBurned) : null,
      Steps: s.steps, 'Exercise min': s.exercise_min, 'Sleep h': s.sleep_hours, 'Sleep quality': s.sleep_quality, Energy: s.energy_level, 'Water (ml)': s.water_ml,
    };
  }), ['Date']);
  add('Food Diary', food.map((f) => ({
    Date: f.entry_date, Meal: f.meal, Food: f.food_name, Servings: Number(f.servings), 'Serving Size': Number(f.serving_size), 'Serving Unit': f.serving_unit,
    Calories: Number(f.calories), 'Protein (g)': Number(f.protein_g), 'Carbs (g)': Number(f.carbs_g), 'Fat (g)': Number(f.fat_g), 'Fibre (g)': Number(f.fibre_g),
  })), ['Date', 'Meal', 'Food']);
  add('Workouts', workouts.map((w) => ({
    Date: w.log_date, Category: w.category_name, Exercise: w.exercise_name, 'Duration (min)': w.duration_min, 'Calories burned': Number(w.calories_burned),
    'Steps during': w.steps_during, Notes: w.notes ?? '',
  })), ['Date', 'Category', 'Exercise']);
  add('Steps', steps.map((s) => ({ Date: s.entry_date, Steps: s.steps })), ['Date', 'Steps']);
  add('Sleep & Energy', sleep.map((s) => ({ Date: s.entry_date, 'Sleep hours': Number(s.sleep_hours), 'Sleep quality (1-5)': s.sleep_quality, 'Energy (1-5)': s.energy_level, Notes: s.notes ?? '' })), ['Date']);
  add('Water', water.map((w) => ({ Date: w.entry_date, Time: new Date(w.created_at).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }), 'Amount (ml)': w.amount_ml })), ['Date', 'Time', 'Amount (ml)']);

  XLSX.writeFile(wb, `myfit-export-${start}_to_${end}.xlsx`, { compression: true });
}
