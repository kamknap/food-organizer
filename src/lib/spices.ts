import { TEASPOON_GRAMS, isSpiceId } from '../data/spices';
import { convertFor } from './matching';
import type { Recipe, RecipeIngredient } from './types';
import { formatQuantity, roundAmount } from './units';

export const isSpice = (ri: RecipeIngredient): boolean => isSpiceId(ri.ing);

/** Przyprawy pokazujemy w osobnej, opcjonalnej grupie pod resztą składników. */
export const splitSpices = (list: RecipeIngredient[]) => ({
  main: list.filter((ri) => !isSpice(ri)),
  spices: list.filter(isSpice),
});

/** Ilość do wyświetlenia; przyprawy w łyżeczkach i gramach, np. „½ łyżeczki (3 g)”. */
export function amountText(ri: RecipeIngredient, scale = 1): string {
  if (ri.amount == null) return ri.text ?? '';
  const amount = ri.amount * scale;
  const perSpoon = ri.ing ? TEASPOON_GRAMS[ri.ing] : undefined;
  const spoons = perSpoon && ri.unit ? convertFor(ri.ing, amount, ri.unit, 'łyżeczka') : null;
  if (!perSpoon || spoons == null) return formatQuantity(amount, ri.unit);
  if (spoons < 0.2) return 'szczypta';
  const [n, unit] = spoons >= 3 ? ([spoons / 3, 'łyżka'] as const) : ([spoons, 'łyżeczka'] as const);
  const grams = roundAmount(n, unit) * (unit === 'łyżka' ? 3 : 1) * perSpoon;
  const g = Math.max(0.5, Math.round(grams * 2) / 2).toLocaleString('pl-PL');
  return `${formatQuantity(n, unit)} (${g}\u00a0g)`;
}

/** Jak przyprawy nazywają się w krokach i które składniki je pokrywają. */
const IN_STEPS: [RegExp, string[]][] = [
  [/(^|[^a-ząćęłńóśźż])(sól|soli|solą|posol|osol)/, ['sol']],
  [/pieprz/, ['pieprz', 'pieprz-ziolowy', 'pieprz-cayenne']],
  [/słodk\S* papry[kc]|papry[kc]\S* słodk/, ['papryka-slodka']],
  [/wędzon\S* papry[kc]|papry[kc]\S* wędzon/, ['papryka-wedzona']],
  [/oregano/, ['oregano']],
  [/(^|\s)kmin/, ['kmin-rzymski']],
  [/kurkum/, ['kurkuma']],
  [/garam/, ['garam-masala', 'curry']],
  [/cynamon/, ['cynamon']],
  [/majeran/, ['majeranek']],
  [/tymian/, ['tymianek']],
  [/rozmaryn/, ['rozmaryn']],
  [/chili/, ['chili-platki', 'chili', 'pieprz-cayenne', 'papryka-ostra']],
  [/gałk/, ['galka']],
  [/laurow/, ['lisc-laurowy']],
];

/** Przyprawy, o których mówią kroki, a których ilości nie ma na liście składników. */
export function spicesWithoutAmount(r: Pick<Recipe, 'ingredients' | 'steps'>): string[] {
  const text = r.steps.join('\n').toLowerCase();
  const known = new Set(r.ingredients.filter((ri) => ri.amount != null).flatMap((ri) => [ri.ing, ...(ri.alt ?? [])]));
  return IN_STEPS.filter(([re, ids]) => re.test(text) && !ids.some((id) => known.has(id))).map(([, ids]) => ids[0]);
}

/** Czy zapisany przepis warto uzupełnić o przyprawy. */
export const needsSpices = (r: Recipe): boolean =>
  !!r.custom && (spicesWithoutAmount(r).length > 0 || !r.ingredients.some((ri) => isSpice(ri) && ri.amount != null));

/** Dokłada przyprawy do przepisu: ilości już podane zostają, wpisy „do smaku” ustępują konkretnym. */
export function mergeSpices(r: Recipe, spices: RecipeIngredient[]): Recipe {
  const fresh = spices.filter((s) => isSpice(s) && s.amount != null);
  if (!fresh.length) return r;
  const kept = r.ingredients.filter((ri) => !isSpice(ri) || ri.amount != null);
  const have = new Set(kept.map((ri) => ri.ing));
  return { ...r, ingredients: [...kept, ...fresh.filter((s) => !have.has(s.ing)).map((s) => ({ ...s, optional: true }))] };
}
