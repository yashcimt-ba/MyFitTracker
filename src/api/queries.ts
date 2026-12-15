/**
 * Data access layer – every read/write goes to Supabase (RLS scopes data to the
 * signed-in user). React Query provides caching plus loading/error states.
 */
import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useAuth } from '../hooks/useAuth';
import { affected, supabase, unwrap } from '../lib/supabase';
import type {
  DailySummary, Exercise, ExerciseCategory, Food, FoodCategory, FoodEntry, Goals, ImportBatch, Meal,
  Medicine, MedicineIntake, MedicineStatus, Profile, SleepCheckin, StepEntry, WaterEntry, WorkoutLog,
} from '../types';

const num = <T extends object>(row: T, keys: (keyof T)[]): T => {
  const out = { ...row };
  for (const k of keys) if (out[k] !== null && out[k] !== undefined) (out as Record<keyof T, unknown>)[k] = Number(out[k]);
  return out;
};

export const qk = {
  profile: ['profile'] as const,
  goals: ['goals'] as const,
  foodCategories: ['food-categories'] as const,
  foods: ['foods'] as const,
  diary: (date: string) => ['diary', date] as const,
  recentFoods: ['recent-foods'] as const,
  exerciseCategories: ['exercise-categories'] as const,
  exercises: ['exercises'] as const,
  workouts: (start: string, end: string) => ['workouts', start, end] as const,
  steps: (start: string, end: string) => ['steps', start, end] as const,
  sleep: (start: string, end: string) => ['sleep', start, end] as const,
  water: (start: string, end: string) => ['water', start, end] as const,
  medicines: ['medicines'] as const,
  medicineIntakes: (date: string) => ['medicine-intakes', date] as const,
  summary: (start: string, end: string) => ['summary', start, end] as const,
  imports: ['imports'] as const,
  users: ['users'] as const,
};

/** Invalidate every query whose key starts with one of the given prefixes. */
function useInvalidate() {
  const qc = useQueryClient();
  return (...prefixes: string[]) =>
    qc.invalidateQueries({ predicate: (q) => prefixes.includes(String((q.queryKey as QueryKey)[0])) });
}

// ---------------------------------------------------------------------------
// Profile & goals
// ---------------------------------------------------------------------------
const PROFILE_NUMS: (keyof Profile)[] = ['height_cm', 'weight_kg', 'bmr_override', 'birth_year'];

export function useProfile() {
  const { user } = useAuth();
  return useQuery({
    queryKey: qk.profile,
    enabled: !!user,
    queryFn: async () => num(unwrap(await supabase.from('profiles').select('*').eq('id', user!.id).single()) as Profile, PROFILE_NUMS),
    refetchInterval: 10_000,
  });
}

export function useUpdateProfile() {
  const { user } = useAuth();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (patch: Partial<Omit<Profile, 'id' | 'role' | 'created_at'>>) =>
      unwrap(await supabase.from('profiles').update(patch).eq('id', user!.id).select().single()),
    onSuccess: () => invalidate('profile'),
  });
}

export function useGoals() {
  const { user } = useAuth();
  return useQuery({
    queryKey: qk.goals,
    enabled: !!user,
    queryFn: async () => num(unwrap(await supabase.from('goals').select('*').eq('user_id', user!.id).single()) as Goals, ['sleep_hours']),
  });
}

export function useUpdateGoals() {
  const { user } = useAuth();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (patch: Partial<Omit<Goals, 'user_id'>>) =>
      unwrap(await supabase.from('goals').update(patch).eq('user_id', user!.id).select().single()),
    onSuccess: () => invalidate('goals'),
  });
}

export function useUsers(enabled: boolean) {
  return useQuery({
    queryKey: qk.users,
    enabled,
    queryFn: async () => unwrap(await supabase.from('profiles').select('id, full_name, role, is_blocked, created_at').order('created_at')) as Pick<Profile, 'id' | 'full_name' | 'role' | 'is_blocked' | 'created_at'>[],
  });
}

export function useSetUserBlocked() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, blocked }: { id: string; blocked: boolean }) => {
      const { data, error } = await supabase.functions.invoke('admin-user-access', { body: { user_id: id, blocked } });
      if (error) throw error;
      return data as { ok: boolean; blocked: boolean };
    },
    onSuccess: () => invalidate('users', 'profile'),
  });
}

export function useSetRole() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, role }: { id: string; role: Profile['role'] }) =>
      unwrap(await supabase.from('profiles').update({ role }).eq('id', id).select().single()),
    onSuccess: () => invalidate('users', 'profile'),
  });
}

// ---------------------------------------------------------------------------
// Foods
// ---------------------------------------------------------------------------
const FOOD_NUMS: (keyof Food)[] = ['serving_size', 'calories', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g'];

export function useFoodCategories() {
  return useQuery({
    queryKey: qk.foodCategories,
    staleTime: 10 * 60_000,
    queryFn: async () => unwrap(await supabase.from('food_categories').select('*').order('sort').order('name')) as FoodCategory[],
  });
}

/** All foods visible to the user (shared library + own custom foods). */
export function useFoods() {
  return useQuery({
    queryKey: qk.foods,
    queryFn: async () => {
      const rows: Food[] = [];
      // page through in case the library grows beyond the 1000-row API limit
      for (let from = 0; ; from += 1000) {
        const page = unwrap(await supabase.from('foods').select('*').order('name').range(from, from + 999)) as Food[];
        rows.push(...page.map((f) => num(f, FOOD_NUMS)));
        if (page.length < 1000) break;
      }
      return rows;
    },
  });
}

export type FoodInput = Pick<Food, 'name' | 'category_id' | 'serving_size' | 'serving_unit' | 'calories' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fibre_g'> & { owner_id: string | null; is_active?: boolean };

export function useSaveFood() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, ...input }: FoodInput & { id?: string }) => {
      const payload = { ...input, name: input.name.trim().replace(/\s+/g, ' ') };
      return id
        ? unwrap(await supabase.from('foods').update(payload).eq('id', id).select().single())
        : unwrap(await supabase.from('foods').insert(payload).select().single());
    },
    onSuccess: () => invalidate('foods'),
  });
}

export function useSetFoodActive() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, is_active }: { id: string; is_active: boolean }) =>
      unwrap(await supabase.from('foods').update({ is_active }).eq('id', id).select().single()),
    onSuccess: () => invalidate('foods'),
  });
}

export function useDeleteFood() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => affected(await supabase.from('foods').delete().eq('id', id).select()),
    onSuccess: () => invalidate('foods'),
  });
}

// ---------------------------------------------------------------------------
// Food diary
// ---------------------------------------------------------------------------
const ENTRY_NUMS: (keyof FoodEntry)[] = [
  'serving_size', 'kcal_per_serving', 'protein_per_serving', 'carbs_per_serving', 'fat_per_serving', 'fibre_per_serving',
  'servings', 'calories', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g',
];

export function useDiary(date: string) {
  return useQuery({
    queryKey: qk.diary(date),
    queryFn: async () =>
      (unwrap(await supabase.from('food_entries').select('*').eq('entry_date', date).order('created_at')) as FoodEntry[]).map((e) => num(e, ENTRY_NUMS)),
  });
}

export function useRecentFoodIds() {
  return useQuery({
    queryKey: qk.recentFoods,
    queryFn: async () => {
      const rows = unwrap(await supabase.from('food_entries').select('food_id').not('food_id', 'is', null).order('created_at', { ascending: false }).limit(60)) as { food_id: string }[];
      return [...new Set(rows.map((r) => r.food_id))].slice(0, 12);
    },
  });
}

export function useAddEntry() {
  const invalidate = useInvalidate();
  return useMutation({
    // Nutrition is snapshotted & calculated by the database from food_id × servings.
    mutationFn: async (input: { entry_date: string; meal: Meal; food_id: string; servings: number }) =>
      unwrap(await supabase.from('food_entries').insert(input).select().single()),
    onSuccess: () => invalidate('diary', 'summary', 'recent-foods'),
  });
}

export function useUpdateEntry() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, ...patch }: { id: string; servings?: number; meal?: Meal; entry_date?: string }) =>
      unwrap(await supabase.from('food_entries').update(patch).eq('id', id).select().single()),
    onSuccess: () => invalidate('diary', 'summary'),
  });
}

export function useDeleteEntry() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => affected(await supabase.from('food_entries').delete().eq('id', id).select()),
    onSuccess: () => invalidate('diary', 'summary'),
  });
}

export function useCopyMeal() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ entries, toDate }: { entries: FoodEntry[]; toDate: string }) => {
      const rows = entries.filter((e) => e.food_id).map((e) => ({ entry_date: toDate, meal: e.meal, food_id: e.food_id!, servings: e.servings }));
      if (rows.length === 0) throw new Error('These entries reference foods that were removed and cannot be copied.');
      return unwrap(await supabase.from('food_entries').insert(rows).select());
    },
    onSuccess: () => invalidate('diary', 'summary'),
  });
}

// ---------------------------------------------------------------------------
// Workout master & logs
// ---------------------------------------------------------------------------
export function useExerciseCategories() {
  return useQuery({
    queryKey: qk.exerciseCategories,
    staleTime: 10 * 60_000,
    queryFn: async () => unwrap(await supabase.from('exercise_categories').select('*').order('sort')) as ExerciseCategory[],
  });
}

export function useExercises() {
  return useQuery({
    queryKey: qk.exercises,
    queryFn: async () =>
      (unwrap(await supabase.from('exercises').select('*').order('name')) as Exercise[]).map((e) => num(e, ['kcal_per_min'])),
  });
}

export type ExerciseInput = Pick<Exercise, 'category_id' | 'name' | 'kcal_per_min' | 'is_step_based' | 'is_active'>;

export function useSaveExercise() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, ...input }: ExerciseInput & { id?: string }) => {
      const payload = { ...input, name: input.name.trim().replace(/\s+/g, ' ') };
      return id
        ? unwrap(await supabase.from('exercises').update(payload).eq('id', id).select().single())
        : unwrap(await supabase.from('exercises').insert(payload).select().single());
    },
    onSuccess: () => invalidate('exercises'),
  });
}

export function useDeleteExercise() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => affected(await supabase.from('exercises').delete().eq('id', id).select()),
    onSuccess: () => invalidate('exercises', 'workouts'),
  });
}

export function useExerciseUsage(id: string | null) {
  return useQuery({
    queryKey: ['exercise-usage', id],
    enabled: !!id,
    queryFn: async () => {
      const { count, error } = await supabase.from('workout_logs').select('id', { count: 'exact', head: true }).eq('exercise_id', id!);
      if (error) throw error;
      return count ?? 0;
    },
  });
}

const LOG_NUMS: (keyof WorkoutLog)[] = ['calories_burned', 'duration_min', 'steps_during'];

export function useWorkouts(start: string, end: string) {
  return useQuery({
    queryKey: qk.workouts(start, end),
    queryFn: async () =>
      (unwrap(await supabase.from('workout_logs').select('*').gte('log_date', start).lte('log_date', end)
        .order('log_date', { ascending: false }).order('created_at', { ascending: false })) as WorkoutLog[]).map((w) => num(w, LOG_NUMS)),
  });
}

export type WorkoutInput = Pick<WorkoutLog, 'log_date' | 'category_id' | 'exercise_id' | 'duration_min' | 'calories_burned' | 'steps_during' | 'notes'>;

export function useSaveWorkout() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ id, ...input }: WorkoutInput & { id?: string }) =>
      id
        ? unwrap(await supabase.from('workout_logs').update(input).eq('id', id).select().single())
        : unwrap(await supabase.from('workout_logs').insert(input).select().single()),
    onSuccess: () => invalidate('workouts', 'summary'),
  });
}

export function useDeleteWorkout() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => affected(await supabase.from('workout_logs').delete().eq('id', id).select()),
    onSuccess: () => invalidate('workouts', 'summary'),
  });
}

// ---------------------------------------------------------------------------
// Steps & sleep
// ---------------------------------------------------------------------------
export function useSteps(start: string, end: string) {
  return useQuery({
    queryKey: qk.steps(start, end),
    queryFn: async () =>
      unwrap(await supabase.from('step_entries').select('*').gte('entry_date', start).lte('entry_date', end).order('entry_date', { ascending: false })) as StepEntry[],
  });
}

export function useSaveSteps() {
  const { user } = useAuth();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ entry_date, steps }: { entry_date: string; steps: number }) =>
      unwrap(await supabase.from('step_entries').upsert({ user_id: user!.id, entry_date, steps }, { onConflict: 'user_id,entry_date' }).select().single()),
    onSuccess: () => invalidate('steps', 'summary'),
  });
}

export function useDeleteSteps() {
  const { user } = useAuth();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (entry_date: string) =>
      affected(await supabase.from('step_entries').delete().eq('user_id', user!.id).eq('entry_date', entry_date).select()),
    onSuccess: () => invalidate('steps', 'summary'),
  });
}

export function useSleep(start: string, end: string) {
  return useQuery({
    queryKey: qk.sleep(start, end),
    queryFn: async () =>
      (unwrap(await supabase.from('sleep_checkins').select('*').gte('entry_date', start).lte('entry_date', end).order('entry_date', { ascending: false })) as SleepCheckin[])
        .map((s) => num(s, ['sleep_hours'])),
  });
}

export function useSaveSleep() {
  const { user } = useAuth();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (input: Omit<SleepCheckin, 'user_id' | 'updated_at'>) =>
      unwrap(await supabase.from('sleep_checkins').upsert({ ...input, user_id: user!.id }, { onConflict: 'user_id,entry_date' }).select().single()),
    onSuccess: () => invalidate('sleep', 'summary'),
  });
}

export function useDeleteSleep() {
  const { user } = useAuth();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (entry_date: string) =>
      affected(await supabase.from('sleep_checkins').delete().eq('user_id', user!.id).eq('entry_date', entry_date).select()),
    onSuccess: () => invalidate('sleep', 'summary'),
  });
}

// ---------------------------------------------------------------------------
// Water intake – many entries per day; the day's total is their sum.
// ---------------------------------------------------------------------------
export function useWater(start: string, end: string) {
  return useQuery({
    queryKey: qk.water(start, end),
    queryFn: async () =>
      unwrap(await supabase.from('water_entries').select('*').gte('entry_date', start).lte('entry_date', end)
        .order('entry_date', { ascending: false }).order('created_at', { ascending: false })) as WaterEntry[],
  });
}

export function useAddWater() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (input: { entry_date: string; amount_ml: number }) =>
      unwrap(await supabase.from('water_entries').insert(input).select().single()) as WaterEntry,
    onSuccess: () => invalidate('water', 'summary'),
  });
}

export function useDeleteWater() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => affected(await supabase.from('water_entries').delete().eq('id', id).select()),
    onSuccess: () => invalidate('water', 'summary'),
  });
}

// ---------------------------------------------------------------------------
// Medicine schedule and daily intake log
// ---------------------------------------------------------------------------
export function useMedicines() {
  return useQuery({
    queryKey: qk.medicines,
    queryFn: async () => unwrap(await supabase.from('medicines').select('*').eq('is_active', true).order('name')) as Medicine[],
  });
}

export function useSaveMedicine() {
  const { user } = useAuth();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (input: { name: string; dose?: string; frequency?: string; instructions?: string }) =>
      unwrap(await supabase.from('medicines').insert({ ...input, user_id: user!.id, name: input.name.trim() }).select().single()) as Medicine,
    onSuccess: () => invalidate('medicines'),
  });
}

export function useImportMedicines() {
  const { user } = useAuth();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (rows: { name: string; dose?: string; frequency?: string; instructions?: string }[]) =>
      unwrap(await supabase.from('medicines').insert(rows.map((row) => ({ ...row, user_id: user!.id, name: row.name.trim() })).filter((row) => row.name)).select()) as Medicine[],
    onSuccess: () => invalidate('medicines'),
  });
}

export function useDeleteMedicine() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async (id: string) => affected(await supabase.from('medicines').update({ is_active: false }).eq('id', id).select()),
    onSuccess: () => invalidate('medicines'),
  });
}

export function useMedicineIntakes(date: string) {
  return useQuery({
    queryKey: qk.medicineIntakes(date),
    queryFn: async () => unwrap(await supabase.from('medicine_intakes').select('*').eq('entry_date', date).order('created_at')) as MedicineIntake[],
  });
}

export function useSetMedicineIntake() {
  const { user } = useAuth();
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: async ({ medicine_id, entry_date, status }: { medicine_id: string; entry_date: string; status: MedicineStatus | null }) => {
      if (status === null) return affected(await supabase.from('medicine_intakes').delete().eq('medicine_id', medicine_id).eq('entry_date', entry_date).select());
      return unwrap(await supabase.from('medicine_intakes').upsert({ user_id: user!.id, medicine_id, entry_date, status }, { onConflict: 'medicine_id,entry_date' }).select().single());
    },
    onSuccess: () => invalidate('medicine-intakes'),
  });
}

// ---------------------------------------------------------------------------
// Summary / reports
// ---------------------------------------------------------------------------
export async function fetchSummary(start: string, end: string): Promise<DailySummary[]> {
  const rows = unwrap(await supabase.rpc('daily_summary', { p_start: start, p_end: end })) as DailySummary[];
  return rows.map((r) => num(r, ['calories', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g', 'exercise_kcal', 'sleep_hours']));
}

export function useSummary(start: string, end: string) {
  return useQuery({ queryKey: qk.summary(start, end), queryFn: () => fetchSummary(start, end) });
}

// ---------------------------------------------------------------------------
// Import batches
// ---------------------------------------------------------------------------
export function useImportBatches() {
  return useQuery({
    queryKey: qk.imports,
    queryFn: async () => unwrap(await supabase.from('import_batches').select('*').order('created_at', { ascending: false }).limit(10)) as ImportBatch[],
  });
}

export { useInvalidate };
