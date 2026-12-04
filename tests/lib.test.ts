import * as XLSX from 'xlsx';
import { describe, expect, it } from 'vitest';
import { calculateBmr, dailyEnergy, stepCalories, suggestWorkoutCalories } from '../src/lib/energy';
import { buildTemplateWorkbook, parseWorkbook, summarize, TEMPLATE_COLUMNS, validateRows } from '../src/lib/excel';
import { scaleNutrition, sumNutrition, toServings } from '../src/lib/nutrition';
import { formatServing, normalizeUnit } from '../src/lib/units';

describe('nutrition (serving-size based)', () => {
  const roti = { calories: 104, protein_g: 3.1, carbs_g: 18, fat_g: 2.4, fibre_g: 2.7 };

  it('converts an amount in the serving unit to servings', () => {
    expect(toServings(150, 'amount', 100)).toBe(1.5);
    expect(toServings(3, 'servings', 1)).toBe(3);
    expect(toServings(0, 'servings', 1)).toBe(0);
    expect(toServings(-1, 'amount', 100)).toBe(0);
  });

  it('scales and sums nutrition', () => {
    expect(scaleNutrition(roti, 2.5)).toEqual({ calories: 260, protein_g: 7.75, carbs_g: 45, fat_g: 6, fibre_g: 6.75 });
    expect(sumNutrition([roti, roti]).calories).toBe(208);
  });
});

describe('units', () => {
  it('normalises India-friendly unit aliases', () => {
    expect(normalizeUnit('Grams')).toBe('g');
    expect(normalizeUnit('pcs')).toBe('piece');
    expect(normalizeUnit(' Katori ')).toBe('katori');
    expect(normalizeUnit('Bowls')).toBe('bowl');
    expect(normalizeUnit('kg')).toBeNull();
  });
  it('formats servings', () => {
    expect(formatServing(100, 'g')).toBe('100 g');
    expect(formatServing(2, 'piece')).toBe('2 pieces');
    expect(formatServing(1, 'bowl')).toBe('1 bowl');
    expect(formatServing(2, 'glass')).toBe('2 glasses');
  });
});

describe('energy model', () => {
  it('calculates BMR with Mifflin–St Jeor, override and default', () => {
    const now = new Date('2026-06-01');
    expect(calculateBmr({ weight_kg: 70, height_cm: 175, birth_year: 1996, sex: 'male', bmr_override: null }, now))
      .toEqual({ bmr: 1649, source: 'calculated' }); // 700 + 1093.75 − 150 + 5 = 1648.75
    expect(calculateBmr({ weight_kg: 70, height_cm: 175, birth_year: 1996, sex: 'male', bmr_override: 1800 }).source).toBe('override');
    expect(calculateBmr({ weight_kg: null, height_cm: null, birth_year: null, sex: null, bmr_override: null }).source).toBe('default');
  });

  it('does not double count steps taken during a logged walk/run', () => {
    const e = dailyEnergy({ bmr: 1440, weightKg: 70, steps: 10000, workouts: [{ calories_burned: 300, duration_min: 30, steps_during: 4000 }] });
    expect(e.stepsCounted).toBe(6000);
    expect(e.stepActivity).toBe(Math.round(stepCalories(6000, 70))); // 240
    // resting share during the 30-min workout (1 kcal/min) is removed from exercise
    expect(e.exerciseLogged).toBe(300);
    expect(e.exerciseRestingShare).toBe(30);
    expect(e.exerciseNet).toBe(270);
    expect(e.totalBurned).toBe(1440 + 240 + 270);
  });

  it('never produces negative contributions', () => {
    const e = dailyEnergy({ bmr: 1440, weightKg: 70, steps: 1000, workouts: [{ calories_burned: 5, duration_min: 60, steps_during: 5000 }] });
    expect(e.exerciseNet).toBe(0);
    expect(e.stepsCounted).toBe(0);
    expect(e.totalBurned).toBe(1440);
  });

  it('suggests workout calories scaled by body weight', () => {
    expect(suggestWorkoutCalories(10, 30, 70)).toBe(300);
    expect(suggestWorkoutCalories(10, 30, 84)).toBe(360);
    expect(suggestWorkoutCalories(null, 30, 70)).toBeNull();
  });
});

describe('excel import', () => {
  const categories = [{ id: 1, name: 'Dairy', sort: 1 }, { id: 2, name: 'Breads & Rotis', sort: 2 }];

  function makeFile(rows: unknown[][]): ArrayBuffer {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([[...TEMPLATE_COLUMNS], ...rows]), 'Foods');
    const out = XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer;
    return out;
  }

  it('template has the exact required columns and an instructions sheet', () => {
    const wb = buildTemplateWorkbook(['Dairy']);
    expect(wb.SheetNames).toEqual(['Foods', 'Instructions']);
    const header = XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets.Foods, { header: 1 })[0];
    expect(header).toEqual(['Food Name', 'Category', 'Serving Size', 'Serving Unit', 'Calories', 'Protein', 'Carbs', 'Fat', 'Fibre']);
    // the downloadable template parses back with no missing columns and zero data rows
    const parsed = parseWorkbook(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
    expect(parsed.missingColumns).toEqual([]);
    expect(parsed.rows).toHaveLength(0);
  });

  it('parses rows with real Excel row numbers, skipping blank rows', () => {
    const parsed = parseWorkbook(makeFile([
      ['Paneer', 'Dairy', 100, 'g', 265, 18.3, 1.2, 20.8, 0],
      [],
      ['Roti', 'breads & rotis', '1', 'pcs', '104', 3.1, 18, 2.4, 2.7],
    ]));
    expect(parsed.missingColumns).toEqual([]);
    expect(parsed.rows.map((r) => r.rowNumber)).toEqual([2, 4]);
  });

  it('reports missing columns', () => {
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([['Food Name', 'Calories'], ['X', 1]]), 'S');
    const parsed = parseWorkbook(XLSX.write(wb, { type: 'array', bookType: 'xlsx' }) as ArrayBuffer);
    expect(parsed.missingColumns).toContain('Category');
    expect(parsed.missingColumns).toContain('Fibre');
  });

  it('validates, detects duplicates (existing + in-file) and never defaults to overwrite', () => {
    const parsed = parseWorkbook(makeFile([
      ['Paneer', 'Dairy', 100, 'g', 265, 18.3, 1.2, 20.8, 0],        // duplicate of user's own food
      ['Roti', 'Breads & Rotis', 1, 'pcs', 104, 3.1, 18, 2.4, 2.7],  // duplicate of shared food
      ['Curd', 'Dairy', 100, 'g', 61, 3.5, 4.7, 3.3, 0],             // new
      ['curd ', 'Dairy', 100, 'g', 61, 3.5, 4.7, 3.3, 0],            // dup in file
      ['', 'Dairy', 100, 'g', 61, 3.5, 4.7, 3.3, 0],                 // missing name
      ['Cake', 'Bakery', 0, 'kg', 'abc', -1, 0, 0, 0],               // many errors
      ['Lassi', 'Dairy', 1, 'glass', 180, null, null, null, null],   // blanks → warnings
    ]));
    const rows = validateRows(parsed.rows, {
      categories,
      existing: [
        { id: 'a', name: 'PANEER', owner_id: 'me' },
        { id: 'b', name: 'roti', owner_id: null },
      ],
      targetOwnerId: 'me',
    });
    expect(rows.map((r) => r.status)).toEqual(['duplicate', 'duplicate', 'valid', 'duplicate_in_file', 'invalid', 'invalid', 'valid']);
    expect(rows[0].match?.scope).toBe('same');
    expect(rows[0].actions).toEqual(['skip', 'update']);
    expect(rows[0].action).toBe('skip');
    expect(rows[1].match?.scope).toBe('other');
    expect(rows[1].actions).toEqual(['skip', 'create']);
    expect(rows[2].data.serving_unit).toBe('g');
    expect(rows[3].errors[0]).toMatch(/row 4/);
    expect(rows[5].errors).toEqual(expect.arrayContaining([
      'Unknown category "Bakery"', 'Serving Size must be a number greater than 0', expect.stringMatching(/Unknown unit "kg"/),
      'Calories must be a number', 'Protein cannot be negative',
    ]));
    expect(rows[6].warnings).toHaveLength(4);
    const s = summarize(rows);
    expect(s).toMatchObject({ total: 7, valid: 2, duplicates: 2, duplicatesInFile: 1, invalid: 2, toCreate: 2, toUpdate: 0, toSkip: 5 });
  });

  it('warns when calories disagree with macros', () => {
    const parsed = parseWorkbook(makeFile([['Odd', 'Dairy', 100, 'g', 900, 10, 10, 1, 0]]));
    const [row] = validateRows(parsed.rows, { categories, existing: [], targetOwnerId: 'me' });
    expect(row.status).toBe('valid');
    expect(row.warnings[0]).toMatch(/differ from macros/);
  });
});
