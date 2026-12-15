export type Role = 'user' | 'admin';
export type Meal = 'breakfast' | 'lunch' | 'snacks' | 'dinner';
export type Sex = 'male' | 'female' | 'other';

export const MEALS: { key: Meal; label: string }[] = [
  { key: 'breakfast', label: 'Breakfast' },
  { key: 'lunch', label: 'Lunch' },
  { key: 'snacks', label: 'Snacks' },
  { key: 'dinner', label: 'Dinner' },
];

export interface Profile {
  id: string;
  full_name: string | null;
  avatar_path: string | null;
  role: Role;
  is_blocked: boolean;
  sex: Sex | null;
  birth_year: number | null;
  height_cm: number | null;
  weight_kg: number | null;
  bmr_override: number | null;
  created_at: string;
}

export interface Goals {
  user_id: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fibre_g: number;
  steps: number;
  sleep_hours: number;
  water_ml: number;
}

export interface FoodCategory {
  id: number;
  name: string;
  sort: number;
}

export interface Nutrition {
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fibre_g: number;
}

export interface Food extends Nutrition {
  id: string;
  owner_id: string | null;
  name: string;
  category_id: number;
  serving_size: number;
  serving_unit: string;
  is_seed: boolean;
  is_active: boolean;
  created_at: string;
  updated_at: string;
}

export interface FoodEntry extends Nutrition {
  id: string;
  user_id: string;
  entry_date: string;
  meal: Meal;
  food_id: string | null;
  food_name: string;
  serving_size: number;
  serving_unit: string;
  kcal_per_serving: number;
  protein_per_serving: number;
  carbs_per_serving: number;
  fat_per_serving: number;
  fibre_per_serving: number;
  servings: number;
  created_at: string;
}

export interface ExerciseCategory {
  id: number;
  name: string;
  sort: number;
}

export interface Exercise {
  id: string;
  category_id: number;
  name: string;
  kcal_per_min: number | null;
  is_step_based: boolean;
  is_active: boolean;
  is_seed: boolean;
  created_at: string;
}

export interface WorkoutLog {
  id: string;
  user_id: string;
  log_date: string;
  category_id: number;
  exercise_id: string | null;
  category_name: string;
  exercise_name: string;
  duration_min: number;
  calories_burned: number;
  steps_during: number;
  notes: string | null;
  created_at: string;
}

export interface StepEntry {
  user_id: string;
  entry_date: string;
  steps: number;
  updated_at: string;
}

export interface SleepCheckin {
  user_id: string;
  entry_date: string;
  sleep_hours: number;
  sleep_quality: number;
  energy_level: number;
  notes: string | null;
  updated_at: string;
}

export interface WaterEntry {
  id: string;
  user_id: string;
  entry_date: string;
  amount_ml: number;
  created_at: string;
}

export type MedicineStatus = 'taken' | 'skipped';
export interface Medicine {
  id: string;
  user_id: string;
  name: string;
  dose: string | null;
  frequency: string | null;
  instructions: string | null;
  is_active: boolean;
  created_at: string;
}
export interface MedicineIntake {
  id: string;
  user_id: string;
  medicine_id: string;
  entry_date: string;
  status: MedicineStatus;
  medicine_name?: string;
  created_at: string;
}

export interface DailySummary {
  day: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  fibre_g: number;
  food_entries: number;
  exercise_kcal: number;
  exercise_min: number;
  workouts: number;
  steps_during_exercise: number;
  steps: number;
  sleep_hours: number | null;
  sleep_quality: number | null;
  energy_level: number | null;
  water_ml: number;
}

export interface ImportBatch {
  id: string;
  file_name: string;
  target: 'personal' | 'shared';
  total_rows: number;
  inserted: number;
  updated: number;
  skipped: number;
  invalid: number;
  created_at: string;
}
