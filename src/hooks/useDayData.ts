import { useDiary, useGoals, useProfile, useSleep, useSteps, useWater, useWorkouts } from '../api/queries';
import { calculateBmr, dailyEnergy } from '../lib/energy';
import { sumNutrition } from '../lib/nutrition';

/** Everything needed to describe a single day, computed from actual logged data. */
export function useDayData(date: string) {
  const profile = useProfile();
  const goals = useGoals();
  const diary = useDiary(date);
  const workouts = useWorkouts(date, date);
  const steps = useSteps(date, date);
  const sleep = useSleep(date, date);
  const water = useWater(date, date);

  const queries = [profile, goals, diary, workouts, steps, sleep, water];
  const isPending = queries.some((q) => q.isPending);
  const error = queries.find((q) => q.error)?.error ?? null;

  const bmr = calculateBmr(profile.data);
  const consumed = sumNutrition(diary.data ?? []);
  const stepCount = steps.data?.[0]?.steps ?? 0;
  const energy = dailyEnergy({ bmr: bmr.bmr, weightKg: profile.data?.weight_kg, steps: stepCount, workouts: workouts.data ?? [] });

  return {
    isPending,
    error,
    refetch: () => queries.forEach((q) => q.refetch()),
    profile: profile.data,
    goals: goals.data,
    entries: diary.data ?? [],
    workouts: workouts.data ?? [],
    steps: stepCount,
    hasStepEntry: (steps.data?.length ?? 0) > 0,
    sleep: sleep.data?.[0] ?? null,
    waterEntries: water.data ?? [],
    waterMl: (water.data ?? []).reduce((s, w) => s + w.amount_ml, 0),
    bmr,
    consumed,
    energy,
    balance: Math.round(consumed.calories - energy.totalBurned),
  };
}
