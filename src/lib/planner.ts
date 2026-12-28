import { getIngredient } from '../data/ingredients';
import { consumeFromFridge, convertFor, estimateCost, isRequired, matchRecipe, type RecipeMatch } from './matching';
import { AVOID_OPTIONS } from './profile';
import { hash, sameMain, type Learned } from './recommend';
import { MEAL_TYPES, TAGS, type FridgeItem, type MealType, type PlanItem, type Recipe, type ShoppingItem, type Tag, type Unit } from './types';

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
  tags: PlanFilter[];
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
  /** Wnioski z historii: co było niedawno i co domownicy zwykle biorą. */
  learned?: Learned;
  /** Propozycja uniwersalna: bez premii za gust i ulubione, żeby odkrywać nowe dania. */
  explore?: boolean;
}

export interface Candidate extends RecipeMatch {
  score: number;
  favorite: boolean;
  /** Ile potrzebnych składników powtarza się z innymi daniami w planie. */
  shared: number;
}

export type PlanFilter = Tag | 'tanie' | 'malo-skladnikow' | 'z-lodowki' | 'bez-glutenu' | 'bez-laktozy';

/** Filtry planera: tagi przepisów i cechy liczone z ich składników. */
export const PLAN_FILTERS: { id: PlanFilter; label: string; ai: string }[] = [
  ...TAGS.map((t) => ({ id: t.id as PlanFilter, label: t.label, ai: '' })),
  { id: 'tanie', label: 'Tanie', ai: 'tanie, do ok. 7 zł za porcję' },
  { id: 'malo-skladnikow', label: 'Mało składników', ai: 'najwyżej 5 głównych składników' },
  { id: 'z-lodowki', label: 'Z tego, co mam', ai: 'głównie z produktów z lodówki' },
  { id: 'bez-glutenu', label: 'Bez glutenu', ai: 'bez glutenu' },
  { id: 'bez-laktozy', label: 'Bez laktozy', ai: 'bez nabiału z laktozą' },
];

const isTag = (f: PlanFilter): f is Tag => TAGS.some((t) => t.id === f);

/** Szacowany koszt porcji, gdyby kupić wszystkie składniki (proporcjonalnie do opakowań). */
export function costPerServing(r: Recipe): number {
  let total = 0;
  for (const i of r.ingredients.filter(isRequired)) {
    const ing = getIngredient(i.ing);
    if (!ing?.price) continue;
    const a = i.amount != null && i.unit ? convertFor(i.ing, i.amount, i.unit, ing.unit) : null;
    total += a != null ? (ing.price * a) / (ing.pack ?? 1) : ing.price * 0.25;
  }
  return total / r.servings;
}

export const usesAny = (r: Recipe, ids: Set<string>) =>
  r.ingredients.some((i) => !i.optional && i.ing && ids.has(i.ing) && !(i.alt ?? []).some((a) => !ids.has(a)));
let gluten: Set<string> | undefined;
let lactose: Set<string> | undefined;

/** Czy przepis spełnia filtr (poza „Z tego, co mam”, które zależy od lodówki). */
export function matchesFilter(r: Recipe, f: PlanFilter): boolean {
  if (isTag(f)) return r.tags.includes(f);
  // Świeże propozycje Gemini dostały te wymagania w zapytaniu: nie odrzucamy ich po fakcie.
  if (r.source === 'ai' && !r.custom) return true;
  switch (f) {
    case 'tanie':
      return costPerServing(r) <= 7;
    case 'malo-skladnikow':
      return r.ingredients.filter(isRequired).length <= 5;
    case 'bez-glutenu':
      return !usesAny(r, (gluten ??= new Set(AVOID_OPTIONS.Gluten())));
    case 'bez-laktozy':
      return !usesAny(r, (lactose ??= new Set(AVOID_OPTIONS['Nabiał']())));
    default:
      return true;
  }
}

/** Tagi i opis filtrów dla zapytania do Gemini. */
export function filtersForAi(filters: PlanFilter[]): { tags: Tag[]; note: string } {
  return {
    tags: filters.filter(isTag),
    note: PLAN_FILTERS.filter((f) => f.ai && filters.includes(f.id)).map((f) => f.ai).join(', '),
  };
}

/**
 * Propozycje na dany posiłek, od najlepszej: najpierw to, co da się zrobić
 * z lodówki, tanie do dokupienia, ulubione i dzielące składniki z resztą planu.
 * Dania z ostatnich tygodni i kolejne z tym samym głównym składnikiem spadają.
 */
export function rankCandidates(recipes: Recipe[], o: CandidateOptions): Candidate[] {
  const plannedIngs = new Set(o.planned.flatMap((r) => r.ingredients.filter(isRequired).map((i) => i.ing!)));
  const recent = o.planned.slice(-4);
  return recipes
    .filter(
      (r) =>
        r.meal_types.includes(o.meal) &&
        o.tags.every((t) => matchesFilter(r, t)) &&
        !o.exclude.has(r.id) &&
        !(o.avoid && usesAny(r, o.avoid)),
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
        Math.min(shared, 3) * 0.6 +
        (o.explore ? 0 : (favorite ? 2 : 0) + Math.min(liked, 3) * 0.4 + (o.learned?.taste(r) ?? 0) * 3) +
        (o.learned?.recency(r.id) ?? 0) -
        sameMain(r, recent) * 0.8 +
        hash(r.id + o.seed) * 1.5;
      return { ...m, score, favorite, shared };
    })
    .filter(
      (c) =>
        !o.tags.includes('z-lodowki') ||
        (c.recipe.source === 'ai' && !c.recipe.custom) ||
        c.have.length >= Math.max(1, (c.have.length + c.missing.length) * 0.6),
    )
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
