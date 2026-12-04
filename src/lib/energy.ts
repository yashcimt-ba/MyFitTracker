/**
 * Daily energy expenditure model.
 *
 *   Total burned = Resting energy (BMR, full day)
 *                + Step activity   (steps NOT already taken during a logged workout)
 *                + Exercise (net)  (logged workout calories minus the resting energy
 *                                   for the workout's duration, which BMR already counts)
 *
 * This keeps "exercise calories" (what you logged) separate from total daily energy
 * expenditure and avoids the two classic double counts:
 *   1. walking/running steps counted both as steps and as a workout;
 *   2. resting calories counted both in BMR and inside a workout's gross calories.
 */
import type { Profile } from '../types';

export const DEFAULT_BMR = 1500;
export const DEFAULT_WEIGHT_KG = 70;
/** ≈0.04 kcal per step for a 70 kg adult, scaled linearly with body weight. */
export const KCAL_PER_STEP_PER_KG = 0.04 / 70;

export interface BmrResult {
  bmr: number;
  source: 'override' | 'calculated' | 'default';
}

export function calculateBmr(profile: Pick<Profile, 'bmr_override' | 'weight_kg' | 'height_cm' | 'birth_year' | 'sex'> | null | undefined, today = new Date()): BmrResult {
  if (!profile) return { bmr: DEFAULT_BMR, source: 'default' };
  if (profile.bmr_override) return { bmr: Number(profile.bmr_override), source: 'override' };
  const { weight_kg, height_cm, birth_year, sex } = profile;
  if (weight_kg && height_cm && birth_year && sex) {
    const age = today.getFullYear() - birth_year;
    const sexAdj = sex === 'male' ? 5 : sex === 'female' ? -161 : -78; // 'other' = midpoint
    const bmr = 10 * Number(weight_kg) + 6.25 * Number(height_cm) - 5 * age + sexAdj; // Mifflin–St Jeor
    return { bmr: Math.round(Math.max(800, bmr)), source: 'calculated' };
  }
  return { bmr: DEFAULT_BMR, source: 'default' };
}

export function stepCalories(steps: number, weightKg: number | null | undefined): number {
  const w = weightKg && weightKg > 0 ? Number(weightKg) : DEFAULT_WEIGHT_KG;
  return Math.max(0, steps) * KCAL_PER_STEP_PER_KG * w;
}

export interface WorkoutForEnergy {
  calories_burned: number;
  duration_min: number;
  steps_during?: number;
}

export interface EnergyBreakdown {
  resting: number;
  stepsTotal: number;
  stepsDuringExercise: number;
  stepsCounted: number;
  stepActivity: number;
  exerciseLogged: number;
  exerciseRestingShare: number;
  exerciseNet: number;
  totalBurned: number;
}

export function dailyEnergy(args: {
  bmr: number;
  weightKg: number | null | undefined;
  steps: number;
  workouts: WorkoutForEnergy[];
}): EnergyBreakdown {
  const { bmr, weightKg, steps, workouts } = args;
  const restingPerMin = bmr / 1440;

  let exerciseLogged = 0;
  let exerciseNet = 0;
  let stepsDuringExercise = 0;
  for (const w of workouts) {
    const gross = Math.max(0, Number(w.calories_burned));
    const restShare = restingPerMin * Math.max(0, Number(w.duration_min));
    exerciseLogged += gross;
    exerciseNet += Math.max(0, gross - restShare);
    stepsDuringExercise += Math.max(0, Number(w.steps_during ?? 0));
  }
  const stepsTotal = Math.max(0, steps);
  const stepsCounted = Math.max(0, stepsTotal - stepsDuringExercise);
  const stepActivity = stepCalories(stepsCounted, weightKg);
  const totalBurned = bmr + stepActivity + exerciseNet;

  return {
    resting: Math.round(bmr),
    stepsTotal,
    stepsDuringExercise: Math.min(stepsDuringExercise, stepsTotal),
    stepsCounted,
    stepActivity: Math.round(stepActivity),
    exerciseLogged: Math.round(exerciseLogged),
    exerciseRestingShare: Math.round(exerciseLogged - exerciseNet),
    exerciseNet: Math.round(exerciseNet),
    totalBurned: Math.round(totalBurned),
  };
}

/** Suggested calories for a workout, scaled from the 70 kg reference rate. */
export function suggestWorkoutCalories(kcalPerMin: number | null | undefined, durationMin: number, weightKg: number | null | undefined): number | null {
  if (!kcalPerMin || !durationMin || durationMin <= 0) return null;
  const w = weightKg && weightKg > 0 ? Number(weightKg) : DEFAULT_WEIGHT_KG;
  return Math.round(Number(kcalPerMin) * durationMin * (w / DEFAULT_WEIGHT_KG));
}
