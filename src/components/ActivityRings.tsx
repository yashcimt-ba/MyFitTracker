export interface Ring { label: string; value: number; goal: number; color: string }

/**
 * Concentric progress rings (outer → inner). Progress past 100 % keeps winding
 * round the ring, with a small shadowed cap so the overlap stays readable.
 */
export default function ActivityRings({ rings, size = 160, stroke }: { rings: Ring[]; size?: number; stroke?: number }) {
  const sw = stroke ?? Math.round(size / 9.5);
  const gap = Math.max(2, Math.round(sw / 7));
  const c = size / 2;
  const summary = rings.map((r) => `${r.label} ${Math.round(r.goal > 0 ? (r.value / r.goal) * 100 : 0)}%`).join(', ');

  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={summary} className="shrink-0">
      <defs>
        <filter id="ring-cap-shadow" x="-50%" y="-50%" width="200%" height="200%">
          <feDropShadow dx="0" dy="0" stdDeviation={sw / 6} floodColor="#000" floodOpacity="0.6" />
        </filter>
      </defs>
      {rings.map((r, i) => {
        const radius = c - sw / 2 - i * (sw + gap);
        if (radius <= sw / 2) return null;
        const circ = 2 * Math.PI * radius;
        const pct = r.goal > 0 ? Math.max(0, r.value / r.goal) : 0;
        const shown = Math.min(pct, 1);
        const over = pct > 1;
        // angle of the leading cap, measured from 12 o'clock
        const ang = ((pct % 1) * 360 - 90) * (Math.PI / 180);
        return (
          <g key={r.label}>
            <circle cx={c} cy={c} r={radius} fill="none" stroke={r.color} strokeOpacity={0.22} strokeWidth={sw} />
            {pct > 0 && (
              <circle cx={c} cy={c} r={radius} fill="none" stroke={r.color} strokeWidth={sw} strokeLinecap="round"
                strokeDasharray={`${shown * circ} ${circ}`} transform={`rotate(-90 ${c} ${c})`}
                style={{ transition: 'stroke-dasharray .8s cubic-bezier(.2,.9,.3,1)' }} />
            )}
            {over && (
              <circle cx={c + radius * Math.cos(ang)} cy={c + radius * Math.sin(ang)} r={sw / 2} fill={r.color} filter="url(#ring-cap-shadow)" />
            )}
          </g>
        );
      })}
    </svg>
  );
}
