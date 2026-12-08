import { format, parseISO } from 'date-fns';
import { Droplet, GlassWater, Milk, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAddWater, useDeleteWater, useGoals, useWater } from '../api/queries';
import { BarsChart, SERIES } from '../components/charts';
import { Button, Card, ConfirmDialog, DateNav, EmptyState, IconButton, PageHeader, ProgressBar, QueryState, TextInput } from '../components/ui';
import { useToast } from '../hooks/useToast';
import { prettyDate, shiftDate, shortDate, todayISO } from '../lib/dates';
import { fmtWater } from '../lib/format';
import type { WaterEntry } from '../types';

const QUICK = [
  { ml: 150, label: 'Cup', icon: Milk },
  { ml: 250, label: 'Glass', icon: GlassWater },
  { ml: 500, label: 'Bottle', icon: Droplet },
  { ml: 1000, label: 'Large', icon: Droplet },
];

const WATER_COLOR = '#40c8e0';

export default function WaterIntake() {
  const [params, setParams] = useSearchParams();
  const today = todayISO();
  const date = params.get('date') ?? today;
  const setDate = (d: string) => setParams(d === today ? {} : { date: d }, { replace: true });

  const chartEnd = date;
  const chartStart = shiftDate(chartEnd, -13);
  const range = useWater(chartStart, chartEnd);
  const goals = useGoals();
  const add = useAddWater();
  const del = useDeleteWater();
  const toast = useToast();

  const [custom, setCustom] = useState('');
  const [error, setError] = useState<string>();
  const [deleting, setDeleting] = useState<WaterEntry | null>(null);

  const goal = goals.data?.water_ml ?? 0;
  const dayEntries = (range.data ?? []).filter((w) => w.entry_date === date);
  const total = dayEntries.reduce((s, w) => s + w.amount_ml, 0);
  const remaining = Math.max(0, goal - total);

  async function log(ml: number) {
    if (date > today) { toast.error('Date cannot be in the future'); return; }
    try {
      await add.mutateAsync({ entry_date: date, amount_ml: ml });
      toast.success(`Added ${fmtWater(ml)}`);
    } catch (err) { toast.error(err); }
  }

  async function submitCustom(e: FormEvent) {
    e.preventDefault();
    const n = Number(custom);
    if (custom === '' || !Number.isInteger(n) || n < 1 || n > 5000) { setError('Enter a whole amount between 1 and 5,000 ml'); return; }
    setError(undefined);
    await log(n);
    setCustom('');
  }

  const byDate = new Map<string, number>();
  for (const w of range.data ?? []) byDate.set(w.entry_date, (byDate.get(w.entry_date) ?? 0) + w.amount_ml);
  const chartData = Array.from({ length: 14 }, (_, i) => { const d = shiftDate(chartStart, i); return { day: d, water_ml: byDate.get(d) ?? 0 }; });
  const loggedDays = [...byDate.values()];
  const avg = loggedDays.length ? loggedDays.reduce((a, b) => a + b, 0) / loggedDays.length : 0;
  const goalHit = goal > 0 ? loggedDays.filter((v) => v >= goal).length : 0;

  return (
    <>
      <PageHeader title="Water Intake" subtitle="Log each drink â€“ your daily total adds up automatically" />
      <div className="mb-4 sm:max-w-xs"><DateNav value={date} onChange={setDate} /></div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Card title={date === today ? 'Today' : prettyDate(date)} action={<Droplet className="h-5 w-5" style={{ color: WATER_COLOR }} />}>
          <p className="text-[32px] font-bold leading-none tabular-nums" style={{ color: WATER_COLOR }}>
            {fmtWater(total)} <span className="text-sm font-semibold text-gray-500">/ {fmtWater(goal)}</span>
          </p>
          <div className="mt-2"><ProgressBar value={total} max={goal} tone="sky" label="Water progress" /></div>
          <p className="mt-1.5 text-xs text-gray-500">
            {goal === 0 ? 'No water goal set â€“ add one in Goals.' : remaining > 0 ? `${fmtWater(remaining)} to go` : 'Goal reached â€“ nice work!'}
          </p>
        </Card>

        <Card title="Add a drink" className="lg:col-span-2">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {QUICK.map(({ ml, label, icon: Icon }) => (
              <button key={ml} type="button" disabled={add.isPending || date > today} onClick={() => log(ml)}
                className="flex flex-col items-center gap-1 rounded-2xl bg-surface-2 px-2 py-3 transition-colors hover:bg-gray-200 active:scale-[0.97] disabled:opacity-50">
                <Icon className="h-5 w-5" style={{ color: WATER_COLOR }} />
                <span className="text-[15px] font-semibold tabular-nums">+{fmtWater(ml)}</span>
                <span className="text-[11px] text-gray-500">{label}</span>
              </button>
            ))}
          </div>
          <form onSubmit={submitCustom} className="mt-4 flex items-start gap-2" noValidate>
            <TextInput className="min-w-0 flex-1" label="Custom amount (ml)" type="number" inputMode="numeric" min={1} max={5000}
              value={custom} onChange={(e) => setCustom(e.target.value)} error={error} placeholder="e.g. 330" />
            <Button type="submit" className="mt-6" loading={add.isPending} disabled={custom === ''}>Add</Button>
          </form>
        </Card>

        <Card title="Entries" subtitle={dayEntries.length ? `${dayEntries.length} drink${dayEntries.length === 1 ? '' : 's'}` : undefined}>
          <QueryState query={range}>
            {() => dayEntries.length === 0 ? (
              <EmptyState icon={<GlassWater className="h-5 w-5" />} title="No water logged" description="Tap a quick-add button to log a drink." />
            ) : (
              <ul className="divide-y divide-gray-100 text-sm">
                {dayEntries.map((w) => (
                  <li key={w.id} className="flex items-center justify-between py-2">
                    <span className="text-gray-500">{format(parseISO(w.created_at), 'h:mm a')}</span>
                    <span className="flex items-center gap-2">
                      <span className="font-medium tabular-nums">{fmtWater(w.amount_ml)}</span>
                      <IconButton label={`Delete ${fmtWater(w.amount_ml)} entry`} onClick={() => setDeleting(w)}><Trash2 className="h-4 w-4" /></IconButton>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </QueryState>
        </Card>

        <Card title="Last 14 days" className="lg:col-span-2"
          subtitle={loggedDays.length ? `Avg ${fmtWater(Math.round(avg))} on ${loggedDays.length} logged days Â· goal met ${goalHit}Ã—` : undefined}>
          <QueryState query={range}>
            {() => loggedDays.length === 0
              ? <EmptyState icon={<Droplet className="h-5 w-5" />} title="No history yet" description="Your daily totals will appear here." />
              : <BarsChart data={chartData} xKey="day" labelFmt={shortDate} unit="ml" goal={goal || undefined} series={[{ key: 'water_ml', name: 'Water', color: SERIES.s3 }]} />}
          </QueryState>
        </Card>
      </div>

      <ConfirmDialog open={!!deleting} title="Delete water entry" loading={del.isPending}
        message={deleting ? `Delete ${fmtWater(deleting.amount_ml)} logged at ${format(parseISO(deleting.created_at), 'h:mm a')}?` : ''}
        onClose={() => setDeleting(null)} onConfirm={async () => {
          try { await del.mutateAsync(deleting!.id); toast.success('Water entry deleted'); setDeleting(null); } catch (e) { toast.error(e); }
        }} />
    </>
  );
}
