import { addDays, endOfMonth, format, parseISO, startOfMonth, startOfWeek, subDays } from 'date-fns';

/** Local calendar date as YYYY-MM-DD (never UTC-shifted). */
export const toISODate = (d: Date) => format(d, 'yyyy-MM-dd');
export const todayISO = () => toISODate(new Date());
export const fromISODate = (s: string) => parseISO(s);

export const shiftDate = (iso: string, days: number) => toISODate(addDays(parseISO(iso), days));

export function prettyDate(iso: string): string {
  const today = todayISO();
  if (iso === today) return 'Today';
  if (iso === shiftDate(today, -1)) return 'Yesterday';
  if (iso === shiftDate(today, 1)) return 'Tomorrow';
  return format(parseISO(iso), 'EEE, d MMM yyyy');
}

export const shortDate = (iso: string) => format(parseISO(iso), 'd MMM');
export const weekday = (iso: string) => format(parseISO(iso), 'EEE');

export type RangePreset = 'week' | 'last7' | 'month' | 'last30' | 'custom';

export function presetRange(preset: Exclude<RangePreset, 'custom'>, anchor = new Date()): { start: string; end: string } {
  switch (preset) {
    case 'week':
      return { start: toISODate(startOfWeek(anchor, { weekStartsOn: 1 })), end: toISODate(anchor) };
    case 'last7':
      return { start: toISODate(subDays(anchor, 6)), end: toISODate(anchor) };
    case 'month':
      return { start: toISODate(startOfMonth(anchor)), end: toISODate(anchor) };
    case 'last30':
      return { start: toISODate(subDays(anchor, 29)), end: toISODate(anchor) };
  }
}

export const monthRange = (iso: string) => {
  const d = parseISO(iso);
  return { start: toISODate(startOfMonth(d)), end: toISODate(endOfMonth(d)) };
};
