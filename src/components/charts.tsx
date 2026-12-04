import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { fmt1, fmtInt } from '../lib/format';

/** Categorical slots tuned for the dark surface: blue, orange, aqua. Single-series charts use the brand lime. */
export const SERIES = { s1: '#0a84ff', s2: '#ff9f0a', s3: '#40c8e0', brand: '#92e82a', grid: '#2c2c2e', axis: '#8e8e93', goal: '#aeaeb2', surface: '#1c1c1e' };

const compact = (v: number) => (Math.abs(v) >= 1000 ? `${fmt1(v / 1000)}k` : fmtInt(v));
const axisProps = { tick: { fill: SERIES.axis, fontSize: 11 }, tickLine: false, axisLine: false } as const;

function TooltipBox({ active, payload, label, unit, labelFmt }: { active?: boolean; payload?: { name: string; value: number; color: string }[]; label?: string; unit: string; labelFmt?: (l: string) => string }) {
  if (!active || !payload?.length) return null;
  return (
    <div className="rounded-xl bg-surface-2 px-3 py-2 text-xs shadow-xl ring-1 ring-white/5">
      <p className="mb-1 font-medium text-gray-800">{labelFmt ? labelFmt(String(label)) : label}</p>
      {payload.map((p) => (
        <p key={p.name} className="flex items-center gap-2 text-gray-700">
          <span className="h-2 w-2 rounded-full" style={{ background: p.color }} />{p.name}: <span className="font-medium tabular-nums">{unit === 'h' ? fmt1(p.value) : fmtInt(p.value)} {unit}</span>
        </p>
      ))}
    </div>
  );
}

export interface SeriesDef { key: string; name: string; color: string }

export function BarsChart({ data, xKey, series, unit, goal, goalLabel, height = 240, labelFmt, stacked }: {
  data: Record<string, unknown>[]; xKey: string; series: SeriesDef[]; unit: string; goal?: number; goalLabel?: string; height?: number; labelFmt?: (l: string) => string; stacked?: boolean;
}) {
  return (
    <div style={{ height }} role="img" aria-label={`Bar chart of ${series.map((s) => s.name).join(', ')}`}>
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 4, left: -12, bottom: 0 }} barGap={2} barCategoryGap="20%">
          <CartesianGrid vertical={false} stroke={SERIES.grid} />
          <XAxis dataKey={xKey} {...axisProps} tickFormatter={labelFmt} minTickGap={8} />
          <YAxis {...axisProps} width={44} tickFormatter={compact} />
          <Tooltip cursor={{ fill: 'rgba(255,255,255,0.06)' }} content={<TooltipBox unit={unit} labelFmt={labelFmt} />} />
          {series.length > 1 && <Legend itemSorter={null} iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: SERIES.axis }} />}
          {goal !== undefined && goal > 0 && <ReferenceLine y={goal} stroke={SERIES.goal} strokeDasharray="4 4" label={{ value: goalLabel ?? 'Goal', fill: SERIES.goal, fontSize: 11, position: 'insideTopRight' }} />}
          {series.map((s, i) => (
            <Bar isAnimationActive={false} key={s.key} dataKey={s.key} name={s.name} fill={s.color} maxBarSize={28} stackId={stacked ? 'a' : undefined}
              radius={stacked ? (i === series.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]) : [4, 4, 0, 0]}
              stroke={stacked ? SERIES.surface : undefined} strokeWidth={stacked ? 2 : 0} />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}

export function LinesChart({ data, xKey, series, unit, height = 220, labelFmt, domain }: {
  data: Record<string, unknown>[]; xKey: string; series: SeriesDef[]; unit: string; height?: number; labelFmt?: (l: string) => string; domain?: [number, number];
}) {
  return (
    <div style={{ height }} role="img" aria-label={`Line chart of ${series.map((s) => s.name).join(', ')}`}>
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid vertical={false} stroke={SERIES.grid} />
          <XAxis dataKey={xKey} {...axisProps} tickFormatter={labelFmt} minTickGap={8} />
          <YAxis {...axisProps} width={48} domain={domain} allowDecimals={false} />
          <Tooltip content={<TooltipBox unit={unit} labelFmt={labelFmt} />} cursor={{ stroke: '#48484a' }} />
          {series.length > 1 && <Legend itemSorter={null} iconType="circle" iconSize={8} wrapperStyle={{ fontSize: 12, color: SERIES.axis }} />}
          {series.map((s) => (
            <Line isAnimationActive={false} key={s.key} type="monotone" dataKey={s.key} name={s.name} stroke={s.color} strokeWidth={2} connectNulls
              dot={{ r: 4, strokeWidth: 2, stroke: SERIES.surface, fill: s.color }} activeDot={{ r: 5, stroke: SERIES.surface, strokeWidth: 2 }} />
          ))}
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
