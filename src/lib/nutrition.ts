import { getIngredient } from '../data/ingredients';
import { NUTRITION } from '../data/nutrition';
import { convertFor } from './matching';
import type { Recipe, RecipeIngredient, Unit } from './types';

export interface Macros {
  kcal: number;
  protein: number;
  fat: number;
  carbs: number;
}

export interface RecipeNutrition {
  total: Macros;
  perServing: Macros;
  /** Składniki z ilością, których nie dało się policzyć (brak danych lub jednostki). */
  unknown: string[];
}

const ZERO: Macros = { kcal: 0, protein: 0, fat: 0, carbs: 0 };
/** Domyślne wagi jednostek bez danych o sztuce. */
const DEFAULT_GRAMS: Partial<Record<Unit, number>> = { garść: 30, plaster: 25, ząbek: 5 };
const PIECES: Unit[] = ['szt', 'ząbek', 'plaster', 'garść'];

/** Waga składnika w gramach (płyny: ml traktujemy jak gramy). null: nie umiem policzyć. */
export function gramsOf(ri: RecipeIngredient, scale = 1): number | null {
  const row = ri.ing ? NUTRITION[ri.ing] : undefined;
  if (!row || ri.amount == null) return null;
  const ing = getIngredient(ri.ing);
  const amount = ri.amount * scale;
  const unit = ri.unit ?? ing?.unit;
  if (!unit) return null;
  const [, , , , piece, pack] = row;
  if (PIECES.includes(unit)) {
    if (piece) return amount * piece;
    const d = DEFAULT_GRAMS[unit];
    return d ? amount * d : null;
  }
  if (unit === 'opak') {
    if (pack) return amount * pack;
    if (ing?.pack && ing.unit === 'szt' && piece) return amount * ing.pack * piece;
  }
  return convertFor(ri.ing, amount, unit, 'g') ?? convertFor(ri.ing, amount, unit, 'ml');
}

const add = (a: Macros, b: Macros): Macros => ({
  kcal: a.kcal + b.kcal,
  protein: a.protein + b.protein,
  fat: a.fat + b.fat,
  carbs: a.carbs + b.carbs,
});
const times = (a: Macros, k: number): Macros => ({ kcal: a.kcal * k, protein: a.protein * k, fat: a.fat * k, carbs: a.carbs * k });

/** Makro jednego składnika (null: brak danych). */
export function ingredientMacros(ri: RecipeIngredient, scale = 1): Macros | null {
  const g = gramsOf(ri, scale);
  if (g == null) return null;
  const [kcal, protein, fat, carbs] = NUTRITION[ri.ing!];
  return times({ kcal, protein, fat, carbs }, g / 100);
}

/**
 * Wartości odżywcze przepisu dla podanej liczby porcji. Składniki opcjonalne
 * i opisowe („do smaku”, „trochę”) pomijamy, bo zwykle niewiele zmieniają.
 */
export function recipeNutrition(recipe: Recipe, servings = recipe.servings): RecipeNutrition {
  const scale = servings / recipe.servings;
  let total = ZERO;
  const unknown: string[] = [];
  for (const ri of recipe.ingredients) {
    if (ri.optional || ri.amount == null) continue;
    const m = ingredientMacros(ri, scale);
    if (m) total = add(total, m);
    else unknown.push(ri.name);
  }
  return { total, perServing: times(total, 1 / Math.max(1, servings)), unknown };
}

/** Suma makro wielu pozycji, np. dnia z planu. */
export function sumMacros(list: Macros[]): Macros {
  return list.reduce(add, ZERO);
}
