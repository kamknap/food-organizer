import { getIngredient } from '../data/ingredients';
import { convert } from './units';
import type { FridgeItem, Recipe, RecipeIngredient, Unit } from './types';

export interface MissingItem {
  ri: RecipeIngredient;
  /** Id składnika do kupienia (pierwszy z listy). */
  ingredientId?: string;
  /** Ile brakuje (w jednostce przepisu), jeśli da się policzyć. */
  amount?: number;
  unit?: Unit;
  cost: number;
}

export interface RecipeMatch {
  recipe: Recipe;
  have: RecipeIngredient[];
  missing: MissingItem[];
  /** Szacowany koszt dokupienia brakujących składników. */
  cost: number;
}

/** Suma ilości składnika w lodówce przeliczona na jednostkę `unit` (null: nie da się policzyć). */
function fridgeAmount(fridge: FridgeItem[], ingId: string, unit?: Unit): { present: boolean; amount: number | null } {
  const items = fridge.filter((f) => f.ingredient_id === ingId);
  if (!items.length) return { present: false, amount: null };
  if (!unit) return { present: true, amount: null };
  let total = 0;
  for (const it of items) {
    if (it.amount == null || !it.unit) return { present: true, amount: null };
    const c = convert(it.amount, it.unit, unit);
    if (c == null) return { present: true, amount: null };
    total += c;
  }
  return { present: true, amount: total };
}

/** Szacowany koszt kupienia `amount` składnika: liczymy całe opakowania. */
export function estimateCost(ingId: string | undefined, amount?: number, unit?: Unit): number {
  const ing = getIngredient(ingId);
  if (!ing?.price) return 0;
  const pack = ing.pack ?? 1;
  if (amount == null || !unit) return ing.price;
  const inIngUnit = convert(amount, unit, ing.unit);
  if (inIngUnit == null) return ing.price;
  return Math.max(1, Math.ceil(inIngUnit / pack - 0.001)) * ing.price;
}

export function isRequired(ri: RecipeIngredient): boolean {
  if (ri.optional || !ri.ing) return false;
  return !getIngredient(ri.ing)?.staple;
}

/** Dopasowanie przepisu do zawartości lodówki przy danej liczbie porcji. */
export function matchRecipe(recipe: Recipe, fridge: FridgeItem[], servings = recipe.servings): RecipeMatch {
  const scale = servings / recipe.servings;
  const have: RecipeIngredient[] = [];
  const missing: MissingItem[] = [];
  for (const ri of recipe.ingredients) {
    if (!isRequired(ri)) continue;
    const need = ri.amount != null ? ri.amount * scale : undefined;
    const ids = [ri.ing!, ...(ri.alt ?? [])];
    let best: { id: string; short: number } | null = null;
    let satisfied = false;
    for (const id of ids) {
      const f = fridgeAmount(fridge, id, ri.unit);
      if (!f.present) continue;
      if (need == null || f.amount == null || f.amount >= need * 0.9) {
        satisfied = true;
        break;
      }
      const short = need - f.amount;
      if (!best || short < best.short) best = { id, short };
    }
    if (satisfied) {
      have.push(ri);
      continue;
    }
    const id = best?.id ?? ri.ing!;
    const amount = best ? best.short : need;
    missing.push({ ri, ingredientId: id, amount, unit: ri.unit, cost: estimateCost(id, amount, ri.unit) });
  }
  return { recipe, have, missing, cost: missing.reduce((s, m) => s + m.cost, 0) };
}

export interface Suggestions {
  ready: RecipeMatch[];
  buyFew: RecipeMatch[];
}

/** Przyprawy są tanie i długo leżą: nie wliczają się do limitu braków. */
const countsTowardLimit = (m: MissingItem) => getIngredient(m.ingredientId)?.category !== 'przyprawy';

/**
 * „Mogę zrobić”: nic nie brakuje. „Dokup”: brakuje 1–3 składników (bez
 * przypraw), a przynajmniej 2 (lub połowę) już masz.
 */
export function suggest(recipes: Recipe[], fridge: FridgeItem[], servings?: number, maxMissing = 3): Suggestions {
  const ready: RecipeMatch[] = [];
  const buyFew: RecipeMatch[] = [];
  for (const r of recipes) {
    const m = matchRecipe(r, fridge, servings ?? r.servings);
    const total = m.have.length + m.missing.length;
    const main = m.missing.filter(countsTowardLimit).length;
    if (m.missing.length === 0 && m.have.length > 0) ready.push(m);
    else if (main <= maxMissing && (m.have.length >= 2 || m.have.length * 2 >= total) && m.have.length > 0)
      buyFew.push(m);
  }
  buyFew.sort((a, b) => a.missing.length - b.missing.length || a.cost - b.cost);
  ready.sort((a, b) => b.have.length - a.have.length);
  return { ready, buyFew };
}

/** Odejmuje od lodówki składniki zużyte w przepisie; zwraca zmiany do zapisania. */
export function consumeFromFridge(
  recipe: Recipe,
  fridge: FridgeItem[],
  servings: number,
): { update: { id: string; amount: number }[]; remove: string[] } {
  const scale = servings / recipe.servings;
  const update: { id: string; amount: number }[] = [];
  const remove: string[] = [];
  for (const ri of recipe.ingredients) {
    if (!ri.ing || ri.amount == null || !ri.unit) continue;
    let need = ri.amount * scale;
    const ids = [ri.ing, ...(ri.alt ?? [])];
    for (const f of fridge) {
      if (need <= 0) break;
      if (!f.ingredient_id || !ids.includes(f.ingredient_id) || f.amount == null || !f.unit) continue;
      const needInItem = convert(need, ri.unit, f.unit);
      if (needInItem == null) continue;
      if (f.amount - needInItem <= 0.0001) {
        remove.push(f.id);
        need -= convert(f.amount, f.unit, ri.unit) ?? need;
      } else {
        update.push({ id: f.id, amount: f.amount - needInItem });
        need = 0;
      }
    }
  }
  return { update, remove };
}
