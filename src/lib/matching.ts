import { getIngredient } from '../data/ingredients';
import { TEASPOON_GRAMS, isSpiceId } from '../data/spices';
import { convert } from './units';
import type { FridgeItem, Recipe, RecipeIngredient, ShoppingItem, Unit } from './types';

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

/** Ile gramów waży łyżka produktu sypkiego (domyślnie 15 g, tyle co łyżka płynu w ml). */
const SPOON_GRAMS: Record<string, number> = {
  maka: 10,
  'maka-pelnoziarnista': 10,
  'maka-kukurydziana': 10,
  'cukier-puder': 8,
  kakao: 7,
  'bulka-tarta': 8,
  'platki-owsiane': 6,
  ...Object.fromEntries(Object.entries(TEASPOON_GRAMS).map(([id, g]) => [id, g * 3])),
};
const SPOONS: Partial<Record<Unit, number>> = { łyżka: 1, łyżeczka: 1 / 3, szczypta: 1 / 30 };

/** Przeliczenie bez opakowań: g/kg, ml/l oraz łyżki w obie strony. */
function basic(ingId: string | null | undefined, amount: number, from: Unit, to: Unit): number | null {
  const direct = convert(amount, from, to);
  if (direct != null) return direct;
  const sf = SPOONS[from];
  const st = SPOONS[to];
  if (sf && st) return (amount * sf) / st;
  const spoon = (u: Unit) => (u === 'g' || u === 'kg' ? (SPOON_GRAMS[ingId ?? ''] ?? 15) : 15);
  // Łyżki na gramy lub mililitry: przybliżenie wystarczające do odejmowania z lodówki.
  if (sf && (to === 'g' || to === 'ml' || to === 'kg' || to === 'l')) {
    const base = to === 'kg' ? 'g' : to === 'l' ? 'ml' : to;
    return convert(amount * sf * spoon(to), base, to);
  }
  if (st && (from === 'g' || from === 'ml' || from === 'kg' || from === 'l')) {
    const base = from === 'kg' ? 'g' : from === 'l' ? 'ml' : from;
    const inBase = convert(amount, from, base)!;
    return inBase / (st * spoon(from));
  }
  return null;
}

/**
 * Przelicza ilość składnika między jednostkami, także przez łyżki i przez
 * wielkość opakowania ze słownika (np. 1 opak. masła = 200 g, olej = 60 łyżek).
 */
export function convertFor(ingId: string | null | undefined, amount: number, from: Unit, to: Unit): number | null {
  const b = basic(ingId, amount, from, to);
  if (b != null) return b;
  const ing = getIngredient(ingId);
  if (!ing?.pack || ing.unit === 'opak') return null;
  if (from === 'opak') return basic(ingId, amount * ing.pack, ing.unit, to);
  if (to === 'opak') {
    const inIng = basic(ingId, amount, from, ing.unit);
    return inIng == null ? null : inIng / ing.pack;
  }
  return null;
}

/** Suma ilości składnika w lodówce przeliczona na jednostkę `unit` (null: nie da się policzyć). */
function fridgeAmount(fridge: FridgeItem[], ingId: string, unit?: Unit): { present: boolean; amount: number | null } {
  const items = fridge.filter((f) => f.ingredient_id === ingId);
  if (!items.length) return { present: false, amount: null };
  if (!unit) return { present: true, amount: null };
  let total = 0;
  for (const it of items) {
    if (it.amount == null || !it.unit) return { present: true, amount: null };
    const c = convertFor(ingId, it.amount, it.unit, unit);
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

/** Czy brak składnika przeszkadza w ugotowaniu. Przyprawy są zawsze opcjonalne. */
export function isRequired(ri: RecipeIngredient): boolean {
  if (ri.optional || !ri.ing || isSpiceId(ri.ing)) return false;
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

/** Oleje, octy i świeże zioła są tanie i długo leżą: nie wliczają się do limitu braków. */
const countsTowardLimit = (m: MissingItem) => getIngredient(m.ingredientId)?.category !== 'przyprawy';

/**
 * „Mogę zrobić”: nic nie brakuje. „Dokup”: brakuje 1–3 składników (bez
 * przypraw), a przynajmniej 2 (lub połowę) już masz.
 */
export function suggest(
  recipes: Recipe[],
  fridge: FridgeItem[],
  servings?: number,
  maxMissing = 3,
  /** Premia (lub kara) za urozmaicenie, w skali jednego składnika. */
  bonus: (r: Recipe) => number = () => 0,
): Suggestions {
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
  const extra = new Map([...ready, ...buyFew].map((m) => [m, bonus(m.recipe)]));
  buyFew.sort((a, b) => a.missing.length - extra.get(a)! - (b.missing.length - extra.get(b)!) || a.cost - b.cost);
  ready.sort((a, b) => b.have.length + extra.get(b)! - (a.have.length + extra.get(a)!));
  return { ready, buyFew };
}

export interface Consumption {
  /** Nowe ilości pozycji w lodówce. */
  update: { id: string; amount: number }[];
  /** Pozycje zużyte w całości. */
  remove: string[];
  /** Pozycje, których ilości nie da się policzyć (brak ilości lub nieprzeliczalne jednostki). */
  unknown: string[];
}

/** Odejmuje od lodówki składniki zużyte w przepisie; zwraca zmiany do zapisania. */
export function consumeFromFridge(recipe: Recipe, fridge: FridgeItem[], servings: number): Consumption {
  const scale = servings / recipe.servings;
  const left = new Map(fridge.map((f) => [f.id, f.amount]));
  const touched = new Set<string>();
  const unknown = new Set<string>();
  for (const ri of recipe.ingredients) {
    if (!ri.ing) continue;
    const ids = [ri.ing, ...(ri.alt ?? [])];
    const items = fridge.filter((f) => f.ingredient_id && ids.includes(f.ingredient_id));
    if (!items.length) continue;
    if (ri.amount == null || !ri.unit) {
      // „Trochę”, „do smaku”: nie wiemy ile, użytkownik zdecyduje.
      if (!getIngredient(ri.ing)?.staple && !isSpiceId(ri.ing)) unknown.add(items[0].id);
      continue;
    }
    let need = ri.amount * scale;
    for (const f of items) {
      if (need <= 0.0001) break;
      const have = left.get(f.id);
      const needInItem = have != null && f.unit ? convertFor(f.ingredient_id, need, ri.unit, f.unit) : null;
      if (have == null || needInItem == null) {
        // O słoiczek przyprawy bez podanej ilości nie pytamy po każdym gotowaniu.
        if (!isSpiceId(f.ingredient_id)) unknown.add(f.id);
        need = 0;
        break;
      }
      touched.add(f.id);
      if (have - needInItem <= 0.0001) {
        left.set(f.id, 0);
        need -= convertFor(f.ingredient_id, have, f.unit!, ri.unit) ?? need;
      } else {
        left.set(f.id, have - needInItem);
        need = 0;
      }
    }
  }
  const update: Consumption['update'] = [];
  const remove: string[] = [];
  for (const id of touched) {
    const a = left.get(id)!;
    if (a <= 0.0001) remove.push(id);
    else update.push({ id, amount: Math.round(a * 1000) / 1000 });
  }
  return { update, remove, unknown: [...unknown].filter((id) => !touched.has(id)) };
}

/**
 * Ile faktycznie trafia do lodówki: w sklepie kupuje się całe opakowania,
 * więc 340 g mąki to 1 kg, a 16 jajek to 20. Bez ilości: jedno opakowanie.
 */
export function boughtAmount(d: Pick<ShoppingItem, 'ingredient_id' | 'amount' | 'unit'>): { amount: number | null; unit: ShoppingItem['unit'] } {
  const ing = getIngredient(d.ingredient_id);
  if (d.amount == null) return ing?.pack ? { amount: ing.pack, unit: ing.unit } : { amount: null, unit: null };
  if (!ing?.pack || !d.unit || ing.unit === 'opak') return { amount: d.amount, unit: d.unit };
  const inIng = convert(d.amount, d.unit, ing.unit);
  if (inIng == null) return { amount: d.amount, unit: d.unit };
  return { amount: Math.max(1, Math.ceil(inIng / ing.pack - 0.001)) * ing.pack, unit: ing.unit };
}

