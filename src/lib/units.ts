/** India-friendly serving units – must match the `serving_unit` domain in the database. */
export const SERVING_UNITS = [
  { value: 'g', label: 'grams (g)' },
  { value: 'ml', label: 'millilitres (ml)' },
  { value: 'piece', label: 'piece' },
  { value: 'bowl', label: 'bowl' },
  { value: 'katori', label: 'katori' },
  { value: 'cup', label: 'cup' },
  { value: 'glass', label: 'glass' },
  { value: 'plate', label: 'plate' },
  { value: 'slice', label: 'slice' },
  { value: 'tbsp', label: 'tablespoon (tbsp)' },
  { value: 'tsp', label: 'teaspoon (tsp)' },
  { value: 'scoop', label: 'scoop' },
] as const;

export type ServingUnit = (typeof SERVING_UNITS)[number]['value'];

const UNIT_ALIASES: Record<string, ServingUnit> = {
  g: 'g', gm: 'g', gms: 'g', gram: 'g', grams: 'g', gr: 'g',
  ml: 'ml', millilitre: 'ml', millilitres: 'ml', milliliter: 'ml', milliliters: 'ml',
  piece: 'piece', pieces: 'piece', pc: 'piece', pcs: 'piece', nos: 'piece', no: 'piece', unit: 'piece', units: 'piece',
  bowl: 'bowl', bowls: 'bowl',
  katori: 'katori', katoris: 'katori', katoras: 'katori',
  cup: 'cup', cups: 'cup',
  glass: 'glass', glasses: 'glass',
  plate: 'plate', plates: 'plate',
  slice: 'slice', slices: 'slice',
  tbsp: 'tbsp', tablespoon: 'tbsp', tablespoons: 'tbsp',
  tsp: 'tsp', teaspoon: 'tsp', teaspoons: 'tsp',
  scoop: 'scoop', scoops: 'scoop',
};

/** Normalise a free-text unit (e.g. "Grams", "pcs") to a canonical unit, or null if unknown. */
export function normalizeUnit(raw: unknown): ServingUnit | null {
  if (raw === null || raw === undefined) return null;
  const key = String(raw).trim().toLowerCase().replace(/\.$/, '');
  return UNIT_ALIASES[key] ?? null;
}

/** Units measured by weight/volume, where users naturally enter an amount (150 g) rather than a count. */
export function isMeasuredUnit(unit: string): boolean {
  return unit === 'g' || unit === 'ml';
}

export function formatServing(size: number, unit: string): string {
  const n = Number(size);
  const s = Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
  if (unit === 'g' || unit === 'ml') return `${s} ${unit}`;
  const plural = n !== 1 && !['g', 'ml', 'tbsp', 'tsp'].includes(unit);
  return `${s} ${unit}${plural ? (unit === 'glass' ? 'es' : 's') : ''}`;
}
