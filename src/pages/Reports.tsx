import { addMonths, addWeeks, endOfMonth, endOfWeek, format, parseISO, startOfMonth, startOfWeek } from 'date-fns';
import { BarChart3, ChevronLeft, ChevronRight, Download } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGoals, useProfile, useSummary } from '../api/queries';
import { BarsChart, LinesChart, SERIES } from '../components/charts';
import { Button, Card, EmptyState, IconButton, PageHeader, QueryState, Segmented, Skeleton } from '../components/ui';
import { useToast } from '../hooks/useToast';
import { shortDate, toISODate, todayISO, weekday } from '../lib/dates';
import { exportRange, summaryEnergy } from '../lib/export';
import { fmt1, fmtInt, fmtWater } from '../lib/format';

type Period = 'week' | 'month' | 'custom';

export default function Reports() {
  const [period, setPeriod] = useState<Period>('week');
  const [anchor, setAnchor] = useState(todayISO());
  const [custom, setCustom] = useState({ start: toISODate(addWeeks(new Date(), -2)), end: todayISO() });
  const profile = useProfile();
  const goals = useGoals();
  const toast = useToast();
  const navigate = useNavigate();
  const [exporting, setExporting] = useState(false);

  const { start, end, label } = useMemo(() => {
    const a = parseISO(anchor);
    if (period === 'week') {
      const s = startOfWeek(a, { weekStartsOn: 1 }), e = endOfWeek(a, { weekStartsOn: 1 });
      return { start: toISODate(s), end: toISODate(e), label: `${format(s, 'd MMM')} – ${format(e, 'd MMM yyyy')}` };
    }
    if (period === 'month') {
      const s = startOfMonth(a), e = endOfMonth(a);
      return { start: toISODate(s), end: toISODate(e), label: format(s, 'MMMM yyyy') };
    }
    return { start: custom.start, end: custom.end, label: `${shortDate(custom.start)} – ${shortDate(custom.end)}` };
  }, [period, anchor, custom]);

  // Never include future days in the analysis
  const effectiveEnd = end > todayISO() ? todayISO() : end;
  const validRange = start <= effectiveEnd && (parseISO(effectiveEnd).getTime() - parseISO(start).getTime()) / 86400000 <= 400;
  const summary = useSummary(start, validRange ? effectiveEnd : start);

  const rows = useMemo(() => (summary.data ?? []).map((s) => {
    const e = summaryEnergy(s, profile.data);
    return { ...s, burned: e.totalBurned, exerciseNet: e.exerciseNet, balance: s.food_entries ? Math.round(s.calories - e.totalBurned) : null };
  }), [summary.data, profile.data]);

  const stats = useMemo(() => {
    const foodDays = rows.filter((r) => r.food_entries > 0);
    const stepDays = rows.filter((r) => r.steps > 0);
    const sleepDays = rows.filter((r) => r.sleep_hours !== null);
    const waterDays = rows.filter((r) => r.water_ml > 0);
    const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
    return {
      days: rows.length,
      foodDays: foodDays.length,
      avgIn: avg(foodDays.map((r) => r.calories)),
      avgBurned: avg(foodDays.map((r) => r.burned)),
      avgBalance: avg(foodDays.map((r) => r.balance ?? 0)),
      avgProtein: avg(foodDays.map((r) => r.protein_g)),
      avgCarbs: avg(foodDays.map((r) => r.carbs_g)),
      avgFat: avg(foodDays.map((r) => r.fat_g)),
      avgFibre: avg(foodDays.map((r) => r.fibre_g)),
      exerciseMin: rows.reduce((s, r) => s + r.exercise_min, 0),
      exerciseKcal: rows.reduce((s, r) => s + r.exercise_kcal, 0),
      workouts: rows.reduce((s, r) => s + r.workouts, 0),
      avgSteps: avg(stepDays.map((r) => r.steps)),
      stepDays: stepDays.length,
      avgSleep: avg(sleepDays.map((r) => r.sleep_hours!)),
      avgEnergy: avg(sleepDays.map((r) => r.energy_level!)),
      sleepDays: sleepDays.length,
      avgWater: avg(waterDays.map((r) => r.water_ml)),
      waterDays: waterDays.length,
    };
  }, [rows]);

  const hasData = rows.some((r) => r.food_entries || r.workouts || r.steps || r.water_ml || r.sleep_hours !== null);
  const xFmt = period === 'week' ? weekday : shortDate;

  function shift(dir: 1 | -1) {
    const a = parseISO(anchor);
    setAnchor(toISODate(period === 'week' ? addWeeks(a, dir) : addMonths(a, dir)));
  }

  async function doExport() {
    setExporting(true);
    try { await exportRange(start, effectiveEnd, profile.data); toast.success('Export downloaded'); } catch (e) { toast.error(e); } finally { setExporting(false); }
  }

  return (
    <>
      <PageHeader title="Trends" subtitle="Weekly and monthly analytics from your logged data"
        actions={<Button variant="secondary" onClick={doExport} loading={exporting} disabled={!validRange}><Download className="h-4 w-4" />Export .xlsx</Button>} />

      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Segmented label="Period" value={period} onChange={(p) => { setPeriod(p); setAnchor(todayISO()); }}
          options={[{ value: 'week', label: 'Weekly' }, { value: 'month', label: 'Monthly' }, { value: 'custom', label: 'Custom' }]} />
        {period !== 'custom' ? (
          <div className="flex w-full items-center justify-between gap-1 rounded-full bg-surface p-1 sm:w-auto">
            <IconButton label="Previous period" onClick={() => shift(-1)}><ChevronLeft className="h-4 w-4" /></IconButton>
            <span className="min-w-36 px-1 text-center text-sm font-medium">{label}</span>
            <IconButton label="Next period" disabled={end >= todayISO()} onClick={() => shift(1)}><ChevronRight className="h-4 w-4" /></IconButton>
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <input type="date" className="input w-auto bg-surface" aria-label="Start date" value={custom.start} max={todayISO()} onChange={(e) => setCustom((c) => ({ ...c, start: e.target.value }))} />
            <span className="text-gray-400">to</span>
            <input type="date" className="input w-auto bg-surface" aria-label="End date" value={custom.end} max={todayISO()} onChange={(e) => setCustom((c) => ({ ...c, end: e.target.value }))} />
          </div>
        )}
      </div>
      {!validRange && <p role="alert" className="mb-4 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">Choose a start date on or before the end date (max 400 days).</p>}

      {validRange && (
        <QueryState query={summary} loading={<div className="grid gap-4 sm:grid-cols-4">{Array.from({ length: 8 }).map((_, i) => <Skeleton key={i} className="h-24" />)}</div>}>
          {() => !hasData ? (
            <EmptyState icon={<BarChart3 className="h-5 w-5" />} title="No data logged in this period" description="Reports are built only from what you actually log – food, workouts, steps, sleep and water." />
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-5">
                <Kpi label="Avg calories in" value={fmtInt(stats.avgIn)} unit="kcal" sub={`${stats.foodDays} of ${stats.days} days with food logged`} target={goals.data?.calories} />
                <Kpi label="Avg total burned" value={fmtInt(stats.avgBurned)} unit="kcal" sub="On food-logged days" />
                <Kpi label="Avg balance" value={stats.avgBalance === null ? '–' : `${stats.avgBalance > 0 ? '+' : ''}${fmtInt(stats.avgBalance)}`} unit="kcal" sub={stats.avgBalance !== null && stats.avgBalance < 0 ? 'Average deficit' : 'Average surplus'} />
                <Kpi label="Exercise" value={fmtInt(stats.exerciseMin)} unit="min" sub={`${stats.workouts} workouts · ${fmtInt(stats.exerciseKcal)} kcal logged`} />
                <Kpi label="Avg protein" value={fmt1(stats.avgProtein)} unit="g" target={goals.data?.protein_g} />
                <Kpi label="Avg fibre" value={fmt1(stats.avgFibre)} unit="g" target={goals.data?.fibre_g} />
                <Kpi label="Avg steps" value={fmtInt(stats.avgSteps)} sub={`${stats.stepDays} days logged`} target={goals.data?.steps} />
                <Kpi label="Avg sleep" value={fmt1(stats.avgSleep)} unit="h" sub={stats.avgEnergy !== null ? `Energy ${fmt1(stats.avgEnergy)}/5 · ${stats.sleepDays} check-ins` : 'No check-ins'} />
                <Kpi label="Avg water" value={stats.avgWater === null ? '–' : fmtWater(Math.round(stats.avgWater))} sub={`${stats.waterDays} days logged`} />
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <Card title="Calories in vs total burned" subtitle="Total burned = resting + steps + net exercise">
                  <BarsChart data={rows} xKey="day" labelFmt={xFmt} unit="kcal"
                    series={[{ key: 'calories', name: 'Calories in', color: SERIES.s1 }, { key: 'burned', name: 'Total burned', color: SERIES.s2 }]} />
                </Card>
                <Card title="Macros per day" subtitle="Grams of protein, carbs and fat">
                  <BarsChart data={rows} xKey="day" labelFmt={xFmt} unit="g" stacked
                    series={[{ key: 'protein_g', name: 'Protein', color: SERIES.s1 }, { key: 'carbs_g', name: 'Carbs', color: SERIES.s2 }, { key: 'fat_g', name: 'Fat', color: SERIES.s3 }]} />
                </Card>
                <Card title="Steps" subtitle={`Goal ${fmtInt(goals.data?.steps)}`}>
                  <BarsChart data={rows} xKey="day" labelFmt={xFmt} unit="steps" goal={goals.data?.steps} series={[{ key: 'steps', name: 'Steps', color: SERIES.brand }]} />
                </Card>
                <Card title="Exercise minutes">
                  <BarsChart data={rows} xKey="day" labelFmt={xFmt} unit="min" series={[{ key: 'exercise_min', name: 'Exercise', color: SERIES.brand }]} />
                </Card>
                <Card title="Sleep hours" subtitle={`Goal ${fmt1(goals.data?.sleep_hours)} h`}>
                  <LinesChart data={rows} xKey="day" labelFmt={xFmt} unit="h" series={[{ key: 'sleep_hours', name: 'Sleep', color: SERIES.s1 }]} />
                </Card>
                <Card title="Water intake" subtitle={`Goal ${fmtWater(goals.data?.water_ml)}`}>
                  <BarsChart data={rows} xKey="day" labelFmt={xFmt} unit="ml" goal={goals.data?.water_ml || undefined} series={[{ key: 'water_ml', name: 'Water', color: SERIES.s3 }]} />
                </Card>
              </div>

              <Card title="Date-wise history" subtitle="Select a day to open its food diary">
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-surface-2/60 text-left text-xs uppercase tracking-wide text-gray-500">
                      <tr>{['Date', 'In', 'Burned', 'Balance', 'Protein', 'Carbs', 'Fat', 'Fibre', 'Steps', 'Exercise', 'Sleep', 'Energy', 'Water'].map((h, i) =>
                        <th key={h} className={`whitespace-nowrap px-3 py-2 font-medium ${i ? 'text-right' : 'sticky left-0 z-10 bg-surface'}`}>{h}</th>)}</tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {[...rows].reverse().map((r) => (
                        <tr key={r.day} className="group cursor-pointer hover:bg-surface-2 active:bg-surface-2" tabIndex={0}
                          onClick={() => navigate(`/diary?date=${r.day}`)} onKeyDown={(e) => e.key === 'Enter' && navigate(`/diary?date=${r.day}`)}>
                          <td className="sticky left-0 z-10 whitespace-nowrap bg-surface px-3 py-2 font-medium group-hover:bg-surface-2">{format(parseISO(r.day), 'EEE d MMM')}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{r.food_entries ? fmtInt(r.calories) : '–'}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{fmtInt(r.burned)}</td>
                          <td className={`px-3 py-2 text-right tabular-nums ${r.balance !== null && r.balance < 0 ? 'text-brand-500' : r.balance !== null && r.balance > 0 ? 'text-red-600' : ''}`}>{r.balance === null ? '–' : `${r.balance > 0 ? '+' : ''}${fmtInt(r.balance)}`}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{r.food_entries ? fmt1(r.protein_g) : '–'}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{r.food_entries ? fmt1(r.carbs_g) : '–'}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{r.food_entries ? fmt1(r.fat_g) : '–'}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{r.food_entries ? fmt1(r.fibre_g) : '–'}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{r.steps ? fmtInt(r.steps) : '–'}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{r.exercise_min ? `${r.exercise_min} min` : '–'}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{r.sleep_hours !== null ? `${fmt1(r.sleep_hours)} h` : '–'}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{r.energy_level ?? '–'}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{r.water_ml ? fmtWater(r.water_ml) : '–'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <p className="mt-2 text-xs text-gray-500">Burned includes resting energy for every day, even when nothing else was logged. Balance is shown only for days with food logged.</p>
              </Card>
            </div>
          )}
        </QueryState>
      )}
    </>
  );
}

function Kpi({ label, value, unit, sub, target }: { label: string; value: string; unit?: string; sub?: string; target?: number }) {
  return (
    <div className="card p-4">
      <p className="text-[13px] font-semibold text-gray-600">{label}</p>
      <p className="mt-1.5 text-2xl font-bold leading-none tracking-tight tabular-nums">{value}{unit && <span className="ml-1 text-xs font-semibold uppercase text-gray-500">{unit}</span>}</p>
      {(sub || target) && <p className="mt-0.5 text-xs text-gray-500">{sub}{sub && target ? ' · ' : ''}{target ? `target ${fmtInt(target)}` : ''}</p>}
    </div>
  );
}
