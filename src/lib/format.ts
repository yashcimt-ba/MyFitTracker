export const fmtInt = (n: number | null | undefined) =>
  n === null || n === undefined || Number.isNaN(Number(n)) ? '–' : Math.round(Number(n)).toLocaleString('en-IN');

export const fmt1 = (n: number | null | undefined) => {
  if (n === null || n === undefined || Number.isNaN(Number(n))) return '–';
  const v = Math.round(Number(n) * 10) / 10;
  return v.toLocaleString('en-IN', { maximumFractionDigits: 1 });
};

export const pct = (value: number, target: number) => (target > 0 ? Math.max(0, (value / target) * 100) : 0);

/** Supabase/Postgres errors → friendly messages. */
export function errorMessage(e: unknown): string {
  if (!e) return 'Something went wrong';
  const err = e as { message?: string; code?: string; details?: string };
  if (err.code === 'PGRST116') return 'Item not found or you do not have permission to change it.';
  if (err.code === '23505') return 'An item with this name already exists.';
  if (err.code === '42501' || /row-level security/i.test(err.message ?? '')) return 'You do not have permission to do that.';
  if (/Failed to fetch|NetworkError/i.test(err.message ?? '')) return 'Network error – check your connection and try again.';
  return err.message || 'Something went wrong';
}

/** Water volume: 750 → "750 ml", 2250 → "2.25 L". */
export const fmtWater = (ml: number | null | undefined) => {
  const n = ml ?? 0;
  return n >= 1000 ? `${Number((n / 1000).toFixed(2))} L` : `${fmtInt(n)} ml`;
};
