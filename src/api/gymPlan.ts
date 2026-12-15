import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useAuth } from '../hooks/useAuth';
import { supabase, unwrap } from '../lib/supabase';
import workoutData from '../data/gymPlan.json';

export const GYM_DAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export const GYM_SESSIONS = ['Upper Body', 'Lower Body', 'Full Body Machine', 'Cardio + Core'] as const;
export type GymSession = typeof GYM_SESSIONS[number] | 'Rest';
export interface GymExercise { phase: string; exercise: string; sets: string; reps: string; youtube: string; notes: string }
export interface GymWeekPlan { schedule: GymSession[]; sessions: Record<string, GymExercise[]> }
export interface GymWeekRecord { plan: GymWeekPlan; customized: boolean }
export const DEFAULT_GYM_SCHEDULE: GymSession[] = ['Upper Body', 'Lower Body', 'Rest', 'Full Body Machine', 'Cardio + Core', 'Rest', 'Rest'];
export const gymScheduleKey = ['gym-plan-schedule'] as const;
export const gymProgressKey = (date: string) => ['gym-plan-progress', date] as const;
export const gymWeekKey = (weekStart: string) => ['gym-plan-week', weekStart] as const;
const DEFAULT_GYM_DATA = workoutData as Record<string, GymExercise[]>;

function validSession(value: unknown): value is GymSession {
  return value === 'Rest' || GYM_SESSIONS.includes(value as typeof GYM_SESSIONS[number]);
}

function normalizePlan(value: unknown): GymWeekPlan | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Partial<GymWeekPlan>;
  if (!Array.isArray(raw.schedule) || raw.schedule.length !== 7 || !raw.schedule.every(validSession) || !raw.sessions || typeof raw.sessions !== 'object') return null;
  const sessions: Record<string, GymExercise[]> = {};
  for (const name of GYM_SESSIONS) {
    const rows = (raw.sessions as Record<string, unknown>)[name];
    if (!Array.isArray(rows)) return null;
    sessions[name] = rows.filter((row): row is GymExercise => !!row && typeof row === 'object'
      && ['phase', 'exercise', 'sets', 'reps', 'youtube', 'notes'].every((key) => typeof (row as Record<string, unknown>)[key] === 'string'));
  }
  return { schedule: raw.schedule, sessions };
}

export function useGymSchedule() {
  const { user } = useAuth();
  return useQuery({
    queryKey: gymScheduleKey,
    enabled: !!user,
    queryFn: async () => {
      const rows = unwrap(await supabase.from('gym_plan_schedule').select('weekday,session_name').order('weekday')) as { weekday: number; session_name: string }[];
      const schedule = [...DEFAULT_GYM_SCHEDULE];
      for (const row of rows) if (row.weekday >= 0 && row.weekday < 7 && (GYM_SESSIONS.includes(row.session_name as typeof GYM_SESSIONS[number]) || row.session_name === 'Rest')) schedule[row.weekday] = row.session_name as GymSession;
      return schedule;
    },
  });
}

export function useSaveGymDay() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ weekday, session_name }: { weekday: number; session_name: GymSession }) => unwrap(await supabase.from('gym_plan_schedule').upsert({ user_id: user!.id, weekday, session_name }, { onConflict: 'user_id,weekday' }).select().single()),
    onSuccess: () => qc.invalidateQueries({ queryKey: gymScheduleKey }),
  });
}

export function useGymWeek(weekStart: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: gymWeekKey(weekStart),
    enabled: !!user && !!weekStart,
    queryFn: async (): Promise<GymWeekRecord> => {
      const saved = unwrap(await supabase.from('gym_plan_weeks').select('plan_data').eq('week_start', weekStart).maybeSingle()) as { plan_data: unknown } | null;
      if (saved) {
        const plan = normalizePlan(saved.plan_data);
        if (!plan) throw new Error('This week’s saved gym plan is invalid. Import a valid Excel plan to replace it.');
        return { plan, customized: true };
      }
      const rows = unwrap(await supabase.from('gym_plan_schedule').select('weekday,session_name').order('weekday')) as { weekday: number; session_name: string }[];
      const schedule = [...DEFAULT_GYM_SCHEDULE];
      for (const row of rows) if (row.weekday >= 0 && row.weekday < 7 && validSession(row.session_name)) schedule[row.weekday] = row.session_name;
      return { plan: { schedule, sessions: DEFAULT_GYM_DATA }, customized: false };
    },
  });
}

export function useSaveGymWeek() {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ week_start, plan }: { week_start: string; plan: GymWeekPlan }) => unwrap(await supabase.from('gym_plan_weeks')
      .upsert({ user_id: user!.id, week_start, plan_data: plan }, { onConflict: 'user_id,week_start' }).select().single()),
    onSuccess: (_data, input) => qc.invalidateQueries({ queryKey: gymWeekKey(input.week_start) }),
  });
}

export function useGymProgress(date: string) {
  const { user } = useAuth();
  return useQuery({
    queryKey: gymProgressKey(date),
    enabled: !!user && !!date,
    queryFn: async () => {
      const rows = unwrap(await supabase.from('gym_plan_progress').select('exercise_key,set_number').eq('workout_date', date)) as { exercise_key: string; set_number: number }[];
      return new Set(rows.map((r) => `${r.exercise_key}::${r.set_number}`));
    },
  });
}

export function useToggleGymSet(date: string) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ exercise_key, set_number, completed }: { exercise_key: string; set_number: number; completed: boolean }) => {
      const query = supabase.from('gym_plan_progress');
      if (completed) return unwrap(await query.upsert({ user_id: user!.id, workout_date: date, exercise_key, set_number, completed }, { onConflict: 'user_id,workout_date,exercise_key,set_number' }).select().single());
      return unwrap(await query.delete().eq('user_id', user!.id).eq('workout_date', date).eq('exercise_key', exercise_key).eq('set_number', set_number).select());
    },
    onMutate: async ({ exercise_key, set_number, completed }) => {
      const key = gymProgressKey(date);
      await qc.cancelQueries({ queryKey: key });
      const before = qc.getQueryData<Set<string>>(key) ?? new Set<string>();
      const next = new Set(before);
      const token = `${exercise_key}::${set_number}`;
      if (completed) next.add(token); else next.delete(token);
      qc.setQueryData(key, next);
      return { before };
    },
    onError: (_err, _input, context) => { if (context) qc.setQueryData(gymProgressKey(date), context.before); },
    onSettled: () => qc.invalidateQueries({ queryKey: gymProgressKey(date) }),
  });
}

export function useResetGymDay(date: string) {
  const { user } = useAuth();
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => unwrap(await supabase.from('gym_plan_progress').delete().eq('user_id', user!.id).eq('workout_date', date).select()),
    onSuccess: () => qc.invalidateQueries({ queryKey: gymProgressKey(date) }),
  });
}
