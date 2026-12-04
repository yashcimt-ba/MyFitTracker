import { Info } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { BmrResult, EnergyBreakdown as EB } from '../lib/energy';
import { fmtInt } from '../lib/format';

/** Shows how total daily energy expenditure is built, keeping exercise calories distinct. */
export default function EnergyBreakdown({ energy, bmr }: { energy: EB; bmr: BmrResult }) {
  const [open, setOpen] = useState(false);
  const rows = [
    { label: 'Resting energy (BMR)', value: energy.resting, note: bmr.source === 'override' ? 'manual' : bmr.source === 'calculated' ? 'from profile' : 'default estimate' },
    { label: 'Step activity', value: energy.stepActivity, note: `${fmtInt(energy.stepsCounted)} steps` + (energy.stepsDuringExercise ? ` (excl. ${fmtInt(energy.stepsDuringExercise)} during workouts)` : '') },
    { label: 'Exercise (net)', value: energy.exerciseNet, note: energy.exerciseLogged ? `${fmtInt(energy.exerciseLogged)} logged − ${fmtInt(energy.exerciseRestingShare)} resting share` : 'no workouts' },
  ];
  return (
    <div>
      <ul className="space-y-2 text-sm">
        {rows.map((r) => (
          <li key={r.label} className="flex items-baseline justify-between gap-3">
            <span className="text-gray-600">{r.label} <span className="text-xs text-gray-400">· {r.note}</span></span>
            <span className="font-medium tabular-nums">{fmtInt(r.value)}</span>
          </li>
        ))}
        <li className="flex items-baseline justify-between border-t border-gray-100 pt-2 font-semibold">
          <span>Total burned (TDEE)</span><span className="tabular-nums">{fmtInt(energy.totalBurned)} kcal</span>
        </li>
      </ul>
      <button onClick={() => setOpen((o) => !o)} className="mt-3 flex items-center gap-1 text-xs text-gray-500 hover:text-gray-800" aria-expanded={open}>
        <Info className="h-3.5 w-3.5" /> How is this calculated?
      </button>
      {open && (
        <div className="mt-2 space-y-1.5 rounded-xl bg-gray-50 p-3 text-xs text-gray-600">
          <p><b>Exercise calories</b> are what you log per workout. <b>Total burned</b> is your whole-day expenditure: resting energy + everyday step activity + net exercise.</p>
          <p>To avoid double counting: steps you record as taken during a workout (e.g. a run) are excluded from step activity, and the resting calories your body would have burned anyway during a workout are removed from that workout, because BMR already covers them.</p>
          {bmr.source === 'default' && <p className="text-amber-700">Resting energy uses a default of {fmtInt(bmr.bmr)} kcal. <Link to="/settings" className="underline">Add your height, weight, age and sex</Link> for a personal estimate.</p>}
        </div>
      )}
    </div>
  );
}
