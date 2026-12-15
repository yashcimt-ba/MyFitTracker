import { Fragment, useMemo, useRef, useState } from 'react';
import { ArrowLeft, ArrowRight, Check, Copy, Download, ExternalLink, RotateCcw, Upload } from 'lucide-react';
import { useGymProgress, useGymWeek, useResetGymDay, useSaveGymWeek, useToggleGymSet, GYM_DAYS, GYM_SESSIONS, type GymSession, type GymWeekPlan } from '../api/gymPlan';
import { Badge, Button, Card, ConfirmDialog, PageHeader, QueryState, Segmented } from '../components/ui';
import { useToast } from '../hooks/useToast';
import { shiftDate, todayISO } from '../lib/dates';
import { downloadGymPlanTemplate, parseGymPlanWorkbook } from '../lib/gymPlanWorkbook';

type Exercise = GymWeekPlan['sessions'][string][number];
type View = 'track' | 'table' | 'plan';

function dateForWeekday(weekday: number, weekOffset: number) {
  const mondayOffset = (new Date().getDay() + 6) % 7;
  return shiftDate(todayISO(), -mondayOffset + weekOffset * 7 + weekday);
}

function setCount(raw: string) {
  const circuit = raw.match(/^\s*(\d+)\s*(?:sets?|rounds?)\s+of\s+circuit\s+\d+/i);
  const count = circuit ? Number(circuit[1]) : Number(raw.trim());
  return Number.isInteger(count) && count > 0 ? Math.min(count, 30) : 1;
}

function safeYoutube(value: string) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && (url.hostname === 'youtube.com' || url.hostname.endsWith('.youtube.com') || url.hostname === 'youtu.be') ? url.href : '';
  } catch { return ''; }
}

const phaseColor = (phase: string) => phase.toLowerCase().includes('warm') ? 'text-amber-400' : phase.toLowerCase().includes('cool') ? 'text-sky-400' : 'text-brand-500';

export default function GymPlan() {
  const [view, setView] = useState<View>('track');
  const [weekOffset, setWeekOffset] = useState(0);
  const [selectedDay, setSelectedDay] = useState((new Date().getDay() + 6) % 7);
  const [resetArmed, setResetArmed] = useState(false);
  const [confirmCopy, setConfirmCopy] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const monday = dateForWeekday(0, weekOffset);
  const nextMonday = shiftDate(monday, 7);
  const week = useGymWeek(monday);
  const nextWeek = useGymWeek(nextMonday);
  const saveWeek = useSaveGymWeek();
  const toast = useToast();
  const date = dateForWeekday(selectedDay, weekOffset);
  const session = week.data?.plan.schedule[selectedDay] ?? 'Rest';
  const progress = useGymProgress(date);
  const toggle = useToggleGymSet(date);
  const reset = useResetGymDay(date);
  const rows = session === 'Rest' ? [] : (week.data?.plan.sessions[session] ?? []);
  const grouped = useMemo(() => {
    const groups = new Map<string, { row: Exercise; index: number }[]>();
    rows.forEach((row, index) => groups.set(row.phase, [...(groups.get(row.phase) ?? []), { row, index }]));
    return [...groups.entries()];
  }, [rows]);
  const total = rows.reduce((sum, row) => sum + setCount(row.sets), 0);
  const completed = progress.data?.size ?? 0;
  const percent = total ? Math.round(completed / total * 100) : 0;
  const sunday = dateForWeekday(6, weekOffset);
  const weekLabel = `${new Date(`${monday}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${new Date(`${sunday}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;

  async function changeDay(weekday: number, next: string, currentPlan: GymWeekPlan) {
    try {
      const updated: GymWeekPlan = { ...currentPlan, schedule: [...currentPlan.schedule] };
      updated.schedule[weekday] = next as GymSession;
      await saveWeek.mutateAsync({ week_start: monday, plan: updated });
      toast.success(`${GYM_DAYS[weekday]} updated to ${next}`);
    } catch (error) { toast.error(error); }
  }

  async function importWorkbook(file: File) {
    try {
      const imported = parseGymPlanWorkbook(await file.arrayBuffer());
      await saveWeek.mutateAsync({ week_start: monday, plan: imported });
      toast.success(`Gym plan imported for the week of ${monday}`);
    } catch (error) { toast.error(error); }
    finally { if (fileInput.current) fileInput.current.value = ''; }
  }

  async function repeatNextWeek(plan: GymWeekPlan) {
    try {
      await saveWeek.mutateAsync({ week_start: nextMonday, plan });
      setConfirmCopy(false);
      toast.success(`Plan copied to the week of ${nextMonday}`);
    } catch (error) { toast.error(error); }
  }

  return (
    <>
      <PageHeader title="Gym Plan" subtitle="Yash’s weekly training plan, built into MyFit Tracker" />
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <Button variant="secondary" size="sm" aria-label="Previous week" onClick={() => setWeekOffset((n) => n - 1)}><ArrowLeft className="h-4 w-4" /></Button>
          <span className="min-w-28 text-center text-sm font-semibold tabular-nums">{weekLabel}</span>
          <Button variant="secondary" size="sm" aria-label="Next week" onClick={() => setWeekOffset((n) => n + 1)}><ArrowRight className="h-4 w-4" /></Button>
          {weekOffset !== 0 && <Button variant="ghost" size="sm" onClick={() => setWeekOffset(0)}>This week</Button>}
        </div>
        <Segmented label="Gym plan view" value={view} onChange={(v) => setView(v as View)} options={[{ value: 'track', label: 'Track' }, { value: 'table', label: 'Table' }, { value: 'plan', label: 'Weekly Plan' }]} />
      </div>

      <input ref={fileInput} type="file" accept=".xlsx,.xls" className="hidden" aria-label="Import weekly gym plan"
        onChange={(e) => { const file = e.target.files?.[0]; if (file && week.data) void importWorkbook(file); }} />
      <QueryState query={week}>
        {(weekRecord) => view === 'plan' ? (
          <div className="max-w-2xl">
            <Card title="Weekly schedule" subtitle={`${weekLabel} · This plan is saved for this week. Use Repeat next week to carry it forward.`}>
              <div className="space-y-2">
                {GYM_DAYS.map((day, i) => <div key={day} className="grid grid-cols-[100px_minmax(0,1fr)] items-center gap-3 rounded-xl bg-surface-2 px-3 py-2">
                  <span className="text-sm font-semibold">{day}</span>
                  <select aria-label={`${day} workout`} className="input" value={weekRecord.plan.schedule[i]} disabled={saveWeek.isPending} onChange={(e) => void changeDay(i, e.target.value, weekRecord.plan)}>
                    {[...GYM_SESSIONS, 'Rest'].map((name) => <option key={name} value={name}>{name}</option>)}
                  </select>
                </div>)}
              </div>
            </Card>
            <div className="mt-4 flex flex-wrap gap-2">
              <Button variant="secondary" onClick={() => downloadGymPlanTemplate(weekRecord.plan)}><Download className="h-4 w-4" />Export Excel template</Button>
              <Button variant="secondary" onClick={() => fileInput.current?.click()} disabled={saveWeek.isPending}><Upload className="h-4 w-4" />Import Excel plan</Button>
              <Button variant="secondary" onClick={() => nextWeek.data?.customized ? setConfirmCopy(true) : void repeatNextWeek(weekRecord.plan)}
                disabled={saveWeek.isPending || nextWeek.isPending}><Copy className="h-4 w-4" />{nextWeek.data?.customized ? 'Replace next week with this plan' : 'Repeat next week'}</Button>
            </div>
            <p className="mt-2 text-xs text-gray-500">Imports replace the selected week’s schedule and workout sheets. Other weeks and completed set history stay as they are.</p>
          </div>
        ) : (
          <>
            <div className="mb-5 grid grid-cols-7 gap-1.5 sm:gap-2" role="tablist" aria-label="Choose workout date">
              {GYM_DAYS.map((day, i) => {
                const d = dateForWeekday(i, weekOffset);
                const active = i === selectedDay;
                const dailyCount = i === selectedDay && progress.data ? progress.data.size : 0;
                return <button key={day} role="tab" aria-selected={active} onClick={() => { setSelectedDay(i); setResetArmed(false); }}
                  className={`min-w-0 rounded-xl px-1.5 py-2.5 text-center transition-colors sm:px-3 ${active ? 'bg-brand-500 text-black' : 'bg-surface text-gray-600 hover:bg-surface-2'}`}>
                  <span className="block text-xs font-semibold sm:text-sm">{day.slice(0, 3)}</span>
                  <span className="mt-0.5 block text-[10px] opacity-75">{new Date(`${d}T12:00:00`).getDate()}</span>
                  <span className="mt-1 block truncate text-[9px] opacity-75 sm:text-[10px]">{weekRecord.plan.schedule[i] === 'Full Body Machine' ? 'Full Body' : weekRecord.plan.schedule[i] === 'Cardio + Core' ? 'Cardio' : weekRecord.plan.schedule[i]}</span>
                  {dailyCount > 0 && <span className="mt-1 block text-[9px] font-bold">{dailyCount} ✓</span>}
                </button>;
              })}
            </div>
            {session === 'Rest' ? <Card className="max-w-2xl">
              <div className="flex items-center gap-3"><span className="flex h-11 w-11 items-center justify-center rounded-full bg-brand-50 text-brand-600"><Check className="h-5 w-5" /></span><div><p className="text-lg font-semibold">Rest day</p><p className="text-sm text-gray-500">Recovery is part of the plan. Your next session is ready when you are.</p></div></div>
            </Card> : view === 'table' ? (
              <Card title={`${session} · ${GYM_DAYS[selectedDay]}`}>
                <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead className="text-xs uppercase tracking-wide text-gray-500"><tr><th className="py-2 pr-3">Exercise</th><th className="py-2 pr-3">Sets</th><th className="py-2 pr-3">Reps / Time</th><th className="py-2">Form</th></tr></thead>
                  <tbody>{grouped.map(([phase, items]) => <Fragment key={phase}><tr><td colSpan={4} className={`border-t border-gray-100 py-2 font-semibold uppercase tracking-wide ${phaseColor(phase)}`}>{phase}</td></tr>{items.map(({ row, index }) => <tr key={`${phase}-${index}`} className="border-t border-gray-100"><td className="py-2.5 pr-3">{row.exercise}</td><td className="py-2.5 pr-3">{row.sets || '—'}</td><td className="py-2.5 pr-3">{row.reps || '—'}</td><td className="py-2.5">{safeYoutube(row.youtube) && <a className="inline-flex items-center gap-1 text-brand-500 hover:underline" href={safeYoutube(row.youtube)} target="_blank" rel="noopener noreferrer">Watch <ExternalLink className="h-3 w-3" /></a>}</td></tr>)}</Fragment>)}</tbody>
                </table></div>
              </Card>
            ) : (
              <>
                <Card className="mb-4 max-w-3xl" title={<span className="capitalize">{session}</span>} subtitle={`${GYM_DAYS[selectedDay]} · ${new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: 'long', day: 'numeric', year: 'numeric' })} · ${rows.length} exercises`}>
                  <div className="mt-4 flex items-end justify-between"><div><p className="text-sm text-gray-500">Session progress</p><p className="text-lg font-semibold tabular-nums">{completed} of {total} sets</p></div><p className="text-2xl font-bold text-brand-500">{percent}%</p></div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-gray-200"><div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${percent}%` }} /></div>
                </Card>
                <div className="max-w-3xl space-y-4">
                  {grouped.map(([phase, items]) => <section key={phase}>
                    <h2 className={`mb-2 flex items-center gap-2 text-sm font-bold uppercase tracking-wide ${phaseColor(phase)}`}><span className="h-2.5 w-2.5 rounded-sm bg-current" />{phase}</h2>
                    <div className="overflow-hidden rounded-2xl border border-white/5 bg-surface">
                      {items.map(({ row, index }) => {
                        const key = `${row.phase}::${row.exercise}::${index}`;
                        const count = setCount(row.sets);
                        const checked = Array.from({ length: count }, (_, i) => progress.data?.has(`${key}::${i}`) ?? false).filter(Boolean).length;
                        return <article key={key} className="border-b border-white/5 p-3.5 last:border-0 sm:p-4">
                          <div className="flex items-start justify-between gap-3"><div className="min-w-0"><h3 className="font-semibold text-gray-900">{row.exercise}</h3><p className="mt-0.5 text-xs text-gray-500">{row.sets && !/^\d+\s*(?:sets?|rounds?)\s+of\s+circuit/i.test(row.sets) ? `${row.sets} sets · ` : ''}{row.reps}{row.notes ? ` · ${row.notes}` : ''}</p></div>
                            <div className="flex shrink-0 items-center gap-2">{checked > 0 && <Badge tone="green">{checked}/{count}</Badge>}{safeYoutube(row.youtube) && <a aria-label={`Watch ${row.exercise} form`} title="Watch form" className="rounded-full p-2 text-brand-500 hover:bg-surface-2" href={safeYoutube(row.youtube)} target="_blank" rel="noopener noreferrer"><ExternalLink className="h-4 w-4" /></a>}</div></div>
                          <div className="mt-3 flex flex-wrap gap-2">{Array.from({ length: count }, (_, i) => {
                            const done = progress.data?.has(`${key}::${i}`) ?? false;
                            return <button key={i} disabled={toggle.isPending} aria-pressed={done} onClick={() => toggle.mutate({ exercise_key: key, set_number: i, completed: !done }, { onError: toast.error })}
                              className={`min-h-10 rounded-xl border px-3 text-xs font-semibold transition-colors ${done ? 'border-brand-500 bg-brand-500 text-black' : 'border-white/10 bg-surface-2 text-gray-600 hover:border-brand-500/60'}`}>
                              {done && <Check className="mr-1 inline h-3.5 w-3.5" />}{count === 1 && !row.sets ? 'Done' : `Set ${i + 1}`}
                            </button>;
                          })}</div>
                        </article>;
                      })}
                    </div>
                  </section>)}
                  <div className="flex justify-end"><Button variant="secondary" size="sm" onClick={() => { if (resetArmed) reset.mutate(undefined, { onSuccess: () => { setResetArmed(false); toast.success('Workout progress cleared'); }, onError: toast.error }); else { setResetArmed(true); window.setTimeout(() => setResetArmed(false), 4000); } }} loading={reset.isPending}><RotateCcw className="h-4 w-4" />{resetArmed ? 'Tap again to clear this day' : 'Reset day'}</Button></div>
                </div>
              </>
            )}
          </>
        )}
      </QueryState>
      <ConfirmDialog open={confirmCopy} title="Replace next week's plan?"
        message={`The week beginning ${nextMonday} already has a saved plan. Replace it with the plan from ${monday}?`}
        confirmLabel="Replace plan" tone="primary" loading={saveWeek.isPending} onClose={() => setConfirmCopy(false)}
        onConfirm={() => { if (week.data) void repeatNextWeek(week.data.plan); }} />
    </>
  );
}
