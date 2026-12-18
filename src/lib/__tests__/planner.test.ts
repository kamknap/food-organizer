import { describe, expect, it } from 'vitest';
import { SEED_RECIPES } from '../../data/recipes';
import { addDays, dayLabel, fridgeAfter, leftoverSlots, planSlots, rankCandidates, shoppingForPlan } from '../planner';
import type { FridgeItem, ShoppingItem } from '../types';

let n = 0;
const fridge = (ingredient_id: string, amount: number | null = null, unit: FridgeItem['unit'] = null): FridgeItem => ({
  id: 'f' + ++n,
  ingredient_id,
  name: ingredient_id,
  amount,
  unit,
  expires_on: null,
  created_at: '',
});
const recipe = (id: string) => SEED_RECIPES.find((r) => r.id === id)!;

describe('planer', () => {
  it('daty liczy lokalnie, także przez koniec miesiąca', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(dayLabel('2026-12-22')).toBe('Wtorek 22.12');
  });

  it('układa posiłki dzień po dniu w kolejności pór dnia', () => {
    const s = planSlots('2026-12-21', 2, ['kolacja', 'sniadanie']);
    expect(s.map((x) => `${x.day.slice(8)} ${x.meal}`)).toEqual(['21 sniadanie', '21 kolacja', '22 sniadanie', '22 kolacja']);
  });

  it('resztki trafiają na kolejne wolne dni, nie dalej niż koniec planu', () => {
    const slot = { day: '2026-12-21', meal: 'sniadanie' as const };
    expect(leftoverSlots(slot, 2, () => true, '2026-12-23').map((s) => s.day)).toEqual(['2026-12-22']);
    expect(leftoverSlots(slot, 3, () => true, '2026-12-21')).toEqual([]);
    expect(leftoverSlots(slot, 3, (s) => s.day !== '2026-12-22', '2026-12-25')).toEqual([]);
  });

  it('filtruje po posiłku i diecie, pomija odrzucone', () => {
    const c = rankCandidates(SEED_RECIPES, {
      meal: 'obiad',
      tags: ['vege'],
      fridge: [],
      favorites: new Set(),
      servings: 2,
      exclude: new Set(['halloumi-tikka']),
      planned: [],
      seed: 'x',
    });
    expect(c.length).toBeGreaterThan(0);
    expect(c.every((x) => x.recipe.meal_types.includes('obiad') && x.recipe.tags.includes('vege'))).toBe(true);
    expect(c.some((x) => x.recipe.id === 'halloumi-tikka')).toBe(false);
  });

  it('wyżej stawia to, co masz w lodówce, i ulubione', () => {
    const base = { meal: 'sniadanie' as const, tags: [], servings: 2, exclude: new Set<string>(), planned: [], seed: 's' };
    const pj = recipe('pasta-jajeczna');
    const withEggs = rankCandidates(SEED_RECIPES, { ...base, favorites: new Set(), fridge: pj.ingredients.filter((i) => i.ing).map((i) => fridge(i.ing!)) });
    expect(withEggs[0].recipe.id).toBe('pasta-jajeczna');
    const fav = rankCandidates(SEED_RECIPES, { ...base, favorites: new Set(['camembert-w-ciescie']), fridge: [] });
    expect(fav.findIndex((c) => c.recipe.id === 'camembert-w-ciescie')).toBeLessThan(3);
  });

  it('zakupy na plan sumują braki i odejmują lodówkę oraz listę zakupów', () => {
    const pj = recipe('pasta-jajeczna');
    const eggs = pj.ingredients.find((i) => i.ing === 'jajka')!;
    // Pasta jajeczna na 2 dni dla 2 osób = 4 porcje; drugi raz jeszcze 2 porcje.
    const cooked = [
      { recipe: pj, servings: 4 },
      { recipe: pj, servings: 2 },
    ];
    const perServing = eggs.amount! / pj.servings;
    const fr = [fridge('jajka', 2, 'szt')];
    const list = shoppingForPlan(cooked, fr, []);
    const e = list.find((x) => x.ingredient_id === 'jajka')!;
    expect(e.amount).toBeCloseTo(perServing * 6 - 2);
    const onList: ShoppingItem = { id: 's', ingredient_id: 'jajka', name: 'Jajka', amount: 2, unit: 'szt', checked: false, added_by: null, created_at: '' };
    expect(shoppingForPlan(cooked, fr, [onList]).find((x) => x.ingredient_id === 'jajka')!.amount).toBeCloseTo(perServing * 6 - 4);
  });

  it('kolejne dania widzą lodówkę po poprzednich', () => {
    const pj = recipe('pasta-jajeczna');
    const left = fridgeAfter([fridge('jajka', 10, 'szt')], [{ recipe: pj, servings: pj.servings }]);
    const eggs = pj.ingredients.find((i) => i.ing === 'jajka')!;
    expect(left[0].amount).toBeCloseTo(10 - eggs.amount!);
  });
});
