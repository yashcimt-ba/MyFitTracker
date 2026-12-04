import type { Nutrition } from '../types';

export const ZERO_NUTRITION: Nutrition = { calories: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fibre_g: 0 };

const round2 = (n: number) => Math.round(n * 100) / 100;

/**
 * Number of servings represented by an amount.
 *  - mode "servings": amount is already a count of servings (e.g. 2 rotis when serving = 1 piece)
 *  - mode "amount":   amount is in the food's serving unit (e.g. 150 g when serving = 100 g → 1.5)
 * Mirrors the database: totals = per-serving value × servings (rounded to 2 dp).
 */
export function toServings(amount: number, mode: 'servings' | 'amount', servingSize: number): number {
  if (!Number.isFinite(amount) || amount <= 0 || servingSize <= 0) return 0;
  return mode === 'servings' ? amount : amount / servingSize;
}

export function scaleNutrition(perServing: Nutrition, servings: number): Nutrition {
  return {
    calories: round2(perServing.calories * servings),
    protein_g: round2(perServing.protein_g * servings),
    carbs_g: round2(perServing.carbs_g * servings),
    fat_g: round2(perServing.fat_g * servings),
    fibre_g: round2(perServing.fibre_g * servings),
  };
}

export function sumNutrition(items: Nutrition[]): Nutrition {
  return items.reduce<Nutrition>(
    (acc, i) => ({
      calories: acc.calories + Number(i.calories),
      protein_g: acc.protein_g + Number(i.protein_g),
      carbs_g: acc.carbs_g + Number(i.carbs_g),
      fat_g: acc.fat_g + Number(i.fat_g),
      fibre_g: acc.fibre_g + Number(i.fibre_g),
    }),
    { ...ZERO_NUTRITION },
  );
}

/** Energy implied by macros (Atwater: 4/4/9 kcal per g). Used only for sanity warnings. */
export function macroCalories(n: Pick<Nutrition, 'protein_g' | 'carbs_g' | 'fat_g'>): number {
  return n.protein_g * 4 + n.carbs_g * 4 + n.fat_g * 9;
}
