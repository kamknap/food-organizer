import { getIngredient } from '../data/ingredients';
import { consumeFromFridge, convertFor, estimateCost, isRequired, matchRecipe, type RecipeMatch } from './matching';
import { MEAL_TYPES, type FridgeItem, type MealType, type PlanItem, type Recipe, type ShoppingItem, type Tag, type Unit } from './types';

export interface Slot {
  day: string;
  meal: MealType;
}

export const slotKey = (s: Slot) => `${s.day}:${s.meal}`;

/** Data lokalna jako RRRR-MM-DD (bez przesunięcia strefy jak w toISOString). */
export function isoDay(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return isoDay(new Date(y, m - 1, d + n));
}

const WEEKDAYS = ['Niedziela', 'Poniedziałek', 'Wtorek', 'Środa', 'Czwartek', 'Piątek', 'Sobota'];

/** „Wtorek 22.12” */
export function dayLabel(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const date = new Date(y, m - 1, d);
  return `${WEEKDAYS[date.getDay()]} ${String(d).padStart(2, '0')}.${String(m).padStart(2, '0')}`;
}

/** Wszystkie posiłki planu po kolei: dzień po dniu, w kolejności pór dnia. */
export function planSlots(start: string, days: number, meals: MealType[]): Slot[] {
  const ordered = MEAL_TYPES.map((m) => m.id).filter((m) => meals.includes(m));
  const out: Slot[] = [];
  for (let i = 0; i < days; i++) for (const meal of ordered) out.push({ day: addDays(start, i), meal });
  return out;
}

export interface Cooked {
  recipe: Recipe;
  servings: number;
}

/**
 * Ugotowane dania z planu (bez resztek), z dopasowanymi przepisami. Dni
 * przed `from` pomijamy: te dania już zjedzono, a lodówka jest po nich.
 */
export function cookedFromPlan(plan: PlanItem[], recipes: Recipe[], from = ''): Cooked[] {
  const byId = new Map(recipes.map((r) => [r.id, r]));
  return [...plan]
    .filter((p) => !p.leftover_of && p.day >= from)
    .sort((a, b) => a.day.localeCompare(b.day) || mealOrder(a.meal) - mealOrder(b.meal))
    .flatMap((p) => {
      const recipe = byId.get(p.recipe_id);
      return recipe ? [{ recipe, servings: p.servings }] : [];
    });
}

const mealOrder = (m: MealType) => MEAL_TYPES.findIndex((x) => x.id === m);

/** Lodówka po ugotowaniu podanych dań (to, czego zabraknie, po prostu się nie odejmuje). */
export function fridgeAfter(fridge: FridgeItem[], cooked: Cooked[]): FridgeItem[] {
  let left = fridge;
  for (const c of cooked) {
    const { update, remove } = consumeFromFridge(c.recipe, left, c.servings);
    const amounts = new Map(update.map((u) => [u.id, u.amount]));
    left = left.filter((f) => !remove.includes(f.id)).map((f) => (amounts.has(f.id) ? { ...f, amount: amounts.get(f.id)! } : f));
  }
  return left;
}

export interface CandidateOptions {
  meal: MealType;
  tags: Tag[];
  /** Lodówka pomniejszona o dania już zaplanowane. */
  fridge: FridgeItem[];
  favorites: Set<string>;
  servings: number;
  /** Przepisy odrzucone albo już użyte w planie. */
  exclude: Set<string>;
  /** Dania już w planie: wspólne składniki to mniej zakupów i mniej marnowania. */
  planned: Recipe[];
  /** Ziarno, żeby kolejność była stabilna dla danego posiłku, ale różna między posiłkami. */
  seed: string;
  /** Składniki, których ktoś w domu nie je (z wywiadu jedzeniowego). */
  avoid?: Set<string>;
  /** Składniki, które domownicy lubią. */
  prefer?: Set<string>;
}

export interface Candidate extends RecipeMatch {
  score: number;
  favorite: boolean;
  /** Ile potrzebnych składników powtarza się z innymi daniami w planie. */
  shared: number;
}

const hash = (s: string) => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
};

/**
 * Propozycje na dany posiłek, od najlepszej: najpierw to, co da się zrobić
 * z lodówki, tanie do dokupienia, ulubione i dzielące składniki z resztą planu.
 */
export function rankCandidates(recipes: Recipe[], o: CandidateOptions): Candidate[] {
  const plannedIngs = new Set(o.planned.flatMap((r) => r.ingredients.filter(isRequired).map((i) => i.ing!)));
  return recipes
    .filter(
      (r) =>
        r.meal_types.includes(o.meal) &&
        o.tags.every((t) => r.tags.includes(t)) &&
        !o.exclude.has(r.id) &&
        !r.ingredients.some((i) => !i.optional && i.ing && o.avoid?.has(i.ing) && !(i.alt ?? []).some((a) => !o.avoid!.has(a))),
    )
    .map((r) => {
      const m = matchRecipe(r, o.fridge, o.servings);
      const total = m.have.length + m.missing.length;
      const favorite = o.favorites.has(r.id);
      const shared = r.ingredients.filter((i) => isRequired(i) && plannedIngs.has(i.ing!)).length;
      const liked = r.ingredients.filter((i) => i.ing && o.prefer?.has(i.ing)).length;
      const score =
        (total ? (m.have.length / total) * 4 : 0) -
        m.missing.length * 0.3 -
        m.cost / 25 +
        (favorite ? 2 : 0) +
        Math.min(shared, 3) * 0.6 +
        Math.min(liked, 3) * 0.4 +
        hash(r.id + o.seed) * 0.8;
      return { ...m, score, favorite, shared };
    })
    .sort((a, b) => b.score - a.score);
}

/** Kolejne dni z tym samym posiłkiem, które są jeszcze wolne (do zjedzenia resztek). */
export function leftoverSlots(slot: Slot, n: number, free: (s: Slot) => boolean, lastDay: string): Slot[] {
  const out: Slot[] = [];
  for (let i = 1; i < n; i++) {
    const s = { day: addDays(slot.day, i), meal: slot.meal };
    if (s.day > lastDay || !free(s)) break;
    out.push(s);
  }
  return out;
}

export interface PlanShoppingItem {
  ingredient_id: string | null;
  name: string;
  amount: number | null;
  unit: Unit | null;
  cost: number;
}

/**
 * Zakupy na cały plan: dania liczone po kolei na lodówce, która się
 * opróżnia, braki sumowane po składniku, bez tego, co już jest na liście.
 */
export function shoppingForPlan(cooked: Cooked[], fridge: FridgeItem[], shopping: ShoppingItem[]): PlanShoppingItem[] {
  const need = new Map<string, { name: string; amount: number | null; unit: Unit | null }>();
  let left = fridge;
  for (const c of cooked) {
    const m = matchRecipe(c.recipe, left, c.servings);
    for (const miss of m.missing) {
      const id = miss.ingredientId ?? miss.ri.ing!;
      const cur = need.get(id);
      const amount = miss.amount ?? null;
      const unit = miss.unit ?? null;
      if (!cur) {
        need.set(id, { name: getIngredient(id)?.name ?? miss.ri.name, amount, unit });
        continue;
      }
      if (cur.amount != null && cur.unit && amount != null && unit) {
        const add = convertFor(id, amount, unit, cur.unit);
        cur.amount = add == null ? null : cur.amount + add;
      } else if (cur.amount == null && amount != null && unit && !cur.unit) {
        cur.amount = amount;
        cur.unit = unit;
      }
    }
    left = fridgeAfter(left, [c]);
  }

  const out: PlanShoppingItem[] = [];
  for (const [id, n] of need) {
    const listed = shopping.filter((s) => !s.checked && s.ingredient_id === id);
    let amount = n.amount;
    if (listed.length) {
      // Już na liście: odejmujemy, ile się da; bez ilości uznajemy, że jest kupowane.
      if (amount == null || !n.unit) continue;
      for (const s of listed) {
        const c = s.amount != null && s.unit ? convertFor(id, s.amount, s.unit, n.unit) : null;
        amount = c == null ? 0 : amount - c;
      }
      if (amount <= 0.0001) continue;
    }
    out.push({
      ingredient_id: id,
      name: n.name,
      amount: amount == null ? null : Math.round(amount * 100) / 100,
      unit: amount == null ? null : n.unit,
      cost: estimateCost(id, amount ?? undefined, n.unit ?? undefined),
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name, 'pl'));
}
