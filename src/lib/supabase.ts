import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const anonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

export const isSupabaseConfigured = Boolean(url && anonKey && !url.includes('your-project-ref'));

export const supabase: SupabaseClient = createClient(
  url || 'http://localhost:54321',
  anonKey || 'missing-anon-key',
  { auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } },
);

/** Throw Supabase errors so React Query surfaces them as error states. */
export function unwrap<T>(res: { data: T | null; error: unknown }): T {
  if (res.error) throw res.error;
  return res.data as T;
}

/** For delete/update ... select(): fail loudly if RLS or a stale id meant nothing changed. */
export function affected<T>(res: { data: T[] | null; error: unknown }): T[] {
  const rows = unwrap(res);
  if (!rows || rows.length === 0) throw new Error('Nothing was changed – the item may have been removed or you lack permission.');
  return rows;
}
