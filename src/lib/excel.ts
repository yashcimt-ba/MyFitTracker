import * as XLSX from 'xlsx';
import type { FoodCategory } from '../types';
import { macroCalories } from './nutrition';
import { normalizeUnit, SERVING_UNITS, type ServingUnit } from './units';

export const TEMPLATE_COLUMNS = [
  'Food Name', 'Category', 'Serving Size', 'Serving Unit', 'Calories', 'Protein', 'Carbs', 'Fat', 'Fibre',
] as const;

type FieldKey = 'name' | 'category' | 'serving_size' | 'serving_unit' | 'calories' | 'protein_g' | 'carbs_g' | 'fat_g' | 'fibre_g';

const HEADER_ALIASES: Record<string, FieldKey> = {
  foodname: 'name', name: 'name', food: 'name', item: 'name',
  category: 'category',
  servingsize: 'serving_size', serving: 'serving_size', quantity: 'serving_size', qty: 'serving_size',
  servingunit: 'serving_unit', unit: 'serving_unit', units: 'serving_unit',
  calories: 'calories', kcal: 'calories', energy: 'calories', energykcal: 'calories', calorieskcal: 'calories',
  protein: 'protein_g', proteing: 'protein_g',
  carbs: 'carbs_g', carbohydrates: 'carbs_g', carbsg: 'carbs_g', carbohydrate: 'carbs_g',
  fat: 'fat_g', fats: 'fat_g', fatg: 'fat_g',
  fibre: 'fibre_g', fiber: 'fibre_g', fibreg: 'fibre_g', fiberg: 'fibre_g',
};

const REQUIRED_FIELDS: FieldKey[] = ['name', 'category', 'serving_size', 'serving_unit', 'calories', 'protein_g', 'carbs_g', 'fat_g', 'fibre_g'];

export interface RawImportRow {
  rowNumber: number; // 1-based row number as shown in Excel
  values: Partial<Record<FieldKey, unknown>>;
}

export interface ParsedSheet {
  sheetName: string;
  rows: RawImportRow[];
  missingColumns: string[];
}

const normHeader = (h: unknown) => String(h ?? '').toLowerCase().replace(/\(.*?\)/g, '').replace(/[^a-z]/g, '');

/** Read the first worksheet that contains a "Food Name" header. */
export function parseWorkbook(data: ArrayBuffer): ParsedSheet {
  const wb = XLSX.read(data, { type: 'array' });
  for (const sheetName of wb.SheetNames) {
    const ws = wb.Sheets[sheetName];
    // blankrows:true keeps grid index aligned with sheet rows so we can report real row numbers
    const grid = XLSX.utils.sheet_to_json<unknown[]>(ws, { header: 1, blankrows: true, defval: null, raw: true });
    const headerIdx = grid.findIndex((r) => Array.isArray(r) && r.some((c) => HEADER_ALIASES[normHeader(c)] === 'name'));
    if (headerIdx === -1) continue;
    const header = grid[headerIdx] as unknown[];
    const colMap = new Map<number, FieldKey>();
    header.forEach((h, i) => {
      const key = HEADER_ALIASES[normHeader(h)];
      if (key && ![...colMap.values()].includes(key)) colMap.set(i, key);
    });
    const present = new Set(colMap.values());
    const missingColumns = REQUIRED_FIELDS.filter((f) => !present.has(f)).map((f) => TEMPLATE_COLUMNS[REQUIRED_FIELDS.indexOf(f)]);
    const rows: RawImportRow[] = [];
    const range = XLSX.utils.decode_range(ws['!ref'] ?? 'A1');
    for (let i = headerIdx + 1; i < grid.length; i++) {
      const r = grid[i] as unknown[] | undefined;
      if (!r || r.every((c) => c === null || String(c).trim() === '')) continue;
      const values: Partial<Record<FieldKey, unknown>> = {};
      colMap.forEach((key, col) => { values[key] = r[col]; });
      rows.push({ rowNumber: range.s.r + i + 1, values });
    }
    return { sheetName, rows, missingColumns };
  }
  return { sheetName: wb.SheetNames[0] ?? '', rows: [], missingColumns: [...TEMPLATE_COLUMNS] };
}

export type RowStatus = 'valid' | 'invalid' | 'duplicate' | 'duplicate_in_file';
export type RowAction = 'create' | 'update' | 'skip';

export interface ExistingFood {
  id: string;
  name: string;
  owner_id: string | null;
}

export interface ValidatedRow {
  rowNumber: number;
  status: RowStatus;
  errors: string[];
  warnings: string[];
  data: {
    name: string;
    category_id: number | null;
    category_name: string;
    serving_size: number;
    serving_unit: ServingUnit | null;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
    fibre_g: number;
  };
  /** Existing food with the same name, if any. */
  match?: ExistingFood & { scope: 'same' | 'other' };
  /** Allowed actions; first is the default. Duplicates never default to update. */
  actions: RowAction[];
  action: RowAction;
}

export const normName = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();

function toNumber(v: unknown): number | null {
  if (v === null || v === undefined) return null;
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  const s = String(v).trim().replace(/,/g, '');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

export function validateRows(
  rows: RawImportRow[],
  ctx: {
    categories: FoodCategory[];
    /** Foods visible to the user (shared library + own custom foods). */
    existing: ExistingFood[];
    /** Owner id of the import target: user id for a personal import, null for the shared library. */
    targetOwnerId: string | null;
  },
): ValidatedRow[] {
  const catByName = new Map(ctx.categories.map((c) => [normName(c.name), c]));
  const sameScope = new Map<string, ExistingFood>();
  const otherScope = new Map<string, ExistingFood>();
  for (const f of ctx.existing) {
    (f.owner_id === ctx.targetOwnerId ? sameScope : otherScope).set(normName(f.name), f);
  }
  const seenInFile = new Map<string, number>();

  return rows.map(({ rowNumber, values }) => {
    const errors: string[] = [];
    const warnings: string[] = [];

    const name = String(values.name ?? '').trim().replace(/\s+/g, ' ');
    if (!name) errors.push('Food Name is required');
    else if (name.length > 120) errors.push('Food Name must be 120 characters or fewer');

    const categoryRaw = String(values.category ?? '').trim();
    const category = catByName.get(normName(categoryRaw));
    if (!categoryRaw) errors.push('Category is required');
    else if (!category) errors.push(`Unknown category "${categoryRaw}"`);

    const size = toNumber(values.serving_size);
    if (size === null) errors.push('Serving Size is required');
    else if (Number.isNaN(size) || size <= 0) errors.push('Serving Size must be a number greater than 0');
    else if (size > 100000) errors.push('Serving Size is too large');

    const unitRaw = values.serving_unit;
    const unit = normalizeUnit(unitRaw);
    if (unitRaw === null || unitRaw === undefined || String(unitRaw).trim() === '') errors.push('Serving Unit is required');
    else if (!unit) errors.push(`Unknown unit "${String(unitRaw).trim()}" (use ${SERVING_UNITS.map((u) => u.value).join(', ')})`);

    const num = (key: FieldKey, label: string, max: number, required: boolean) => {
      const n = toNumber(values[key]);
      if (n === null) {
        if (required) errors.push(`${label} is required`);
        else warnings.push(`${label} blank – recorded as 0`);
        return 0;
      }
      if (Number.isNaN(n)) { errors.push(`${label} must be a number`); return 0; }
      if (n < 0) { errors.push(`${label} cannot be negative`); return 0; }
      if (n > max) { errors.push(`${label} looks too high (max ${max})`); return 0; }
      return Math.round(n * 100) / 100;
    };
    const calories = num('calories', 'Calories', 10000, true);
    const protein_g = num('protein_g', 'Protein', 1000, false);
    const carbs_g = num('carbs_g', 'Carbs', 1000, false);
    const fat_g = num('fat_g', 'Fat', 1000, false);
    const fibre_g = num('fibre_g', 'Fibre', 1000, false);

    if (errors.length === 0) {
      const implied = macroCalories({ protein_g, carbs_g, fat_g });
      if (calories > 0 && implied > 0 && Math.abs(implied - calories) / Math.max(calories, implied) > 0.35) {
        warnings.push(`Calories (${calories}) differ from macros (~${Math.round(implied)} kcal) – please double-check`);
      }
      if (fibre_g > carbs_g && carbs_g > 0) warnings.push('Fibre is higher than carbs – please double-check');
    }

    const data = {
      name, category_id: category?.id ?? null, category_name: category?.name ?? categoryRaw,
      serving_size: typeof size === 'number' && !Number.isNaN(size) ? size : 0, serving_unit: unit,
      calories, protein_g, carbs_g, fat_g, fibre_g,
    };

    if (errors.length > 0) {
      return { rowNumber, status: 'invalid', errors, warnings, data, actions: ['skip'], action: 'skip' };
    }

    const key = normName(name);
    const firstRow = seenInFile.get(key);
    if (firstRow !== undefined) {
      return {
        rowNumber, status: 'duplicate_in_file', errors: [`Same food name as row ${firstRow} in this file`], warnings, data,
        actions: ['skip'], action: 'skip',
      };
    }
    seenInFile.set(key, rowNumber);

    const same = sameScope.get(key);
    if (same) {
      return { rowNumber, status: 'duplicate', errors: [], warnings, data, match: { ...same, scope: 'same' }, actions: ['skip', 'update'], action: 'skip' };
    }
    const other = otherScope.get(key);
    if (other) {
      return { rowNumber, status: 'duplicate', errors: [], warnings, data, match: { ...other, scope: 'other' }, actions: ['skip', 'create'], action: 'skip' };
    }
    return { rowNumber, status: 'valid', errors: [], warnings, data, actions: ['create', 'skip'], action: 'create' };
  });
}

export function summarize(rows: ValidatedRow[]) {
  return {
    total: rows.length,
    valid: rows.filter((r) => r.status === 'valid').length,
    duplicates: rows.filter((r) => r.status === 'duplicate').length,
    duplicatesInFile: rows.filter((r) => r.status === 'duplicate_in_file').length,
    invalid: rows.filter((r) => r.status === 'invalid').length,
    toCreate: rows.filter((r) => r.action === 'create').length,
    toUpdate: rows.filter((r) => r.action === 'update').length,
    toSkip: rows.filter((r) => r.action === 'skip').length,
  };
}

/** Build the downloadable template workbook (header-only data sheet + instructions). */
export function buildTemplateWorkbook(categories: string[]): XLSX.WorkBook {
  const wb = XLSX.utils.book_new();
  const data = XLSX.utils.aoa_to_sheet([[...TEMPLATE_COLUMNS]]);
  data['!cols'] = [{ wch: 32 }, { wch: 20 }, { wch: 13 }, { wch: 13 }, { wch: 10 }, { wch: 10 }, { wch: 10 }, { wch: 8 }, { wch: 8 }];
  XLSX.utils.book_append_sheet(wb, data, 'Foods');

  const help: unknown[][] = [
    ['MyFit Tracker – Food import template'],
    [],
    ['How to use'],
    ['1. Fill one food per row in the "Foods" sheet. Keep the header row exactly as provided.'],
    ['2. Nutrition values are for ONE serving as described by Serving Size + Serving Unit (e.g. 100 g, 1 piece, 1 bowl).'],
    ['3. Protein, Carbs, Fat and Fibre are in grams. Calories are kcal.'],
    ['4. Foods whose name already exists are flagged as duplicates – you choose to skip or update them during import. Nothing is overwritten silently.'],
    [],
    ['Example rows (do not paste these into the Foods sheet unless you want them):'],
    [...TEMPLATE_COLUMNS],
    ['Chapati', 'Breads & Rotis', 1, 'piece', 104, 3.1, 18, 2.4, 2.7],
    ['Paneer Bhurji', 'Indian Dishes', 1, 'bowl', 290, 16, 8, 21, 2],
    ['Toned Milk', 'Dairy', 250, 'ml', 145, 7.5, 11.8, 7.5, 0],
    [],
    ['Allowed Serving Units'],
    ...SERVING_UNITS.map((u) => [u.value, u.label]),
    [],
    ['Allowed Categories'],
    ...categories.map((c) => [c]),
  ];
  const helpWs = XLSX.utils.aoa_to_sheet(help);
  helpWs['!cols'] = [{ wch: 34 }, { wch: 22 }];
  XLSX.utils.book_append_sheet(wb, helpWs, 'Instructions');
  return wb;
}

export function downloadWorkbook(wb: XLSX.WorkBook, fileName: string) {
  XLSX.writeFile(wb, fileName, { compression: true });
}
