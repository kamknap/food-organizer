import { describe, expect, it } from 'vitest';
import { SEED_RECIPES } from '../../data/recipes';
import { INGREDIENTS, findExact, getIngredient, guessIngredient, searchIngredients } from '../../data/ingredients';
import { consumeFromFridge, estimateCost, matchRecipe, suggest } from '../matching';
import { parseIngredientLine, parseRecipeText } from '../parse';
import { formatQuantity, roundAmount } from '../units';
import type { FridgeItem } from '../types';

let n = 0;
const fridge = (ingredient_id: string, amount: number | null = null, unit: FridgeItem['unit'] = null): FridgeItem => ({
  id: String(++n),
  ingredient_id,
  name: ingredient_id,
  amount,
  unit,
  expires_on: null,
  created_at: '',
});

describe('dane', () => {
  it('każdy składnik przepisu istnieje w słowniku', () => {
    for (const r of SEED_RECIPES)
      for (const ri of r.ingredients)
        for (const id of [ri.ing, ...(ri.alt ?? [])].filter(Boolean))
          expect(getIngredient(id), `${r.id}: ${id}`).toBeDefined();
  });
  it('id składników są unikalne', () => {
    expect(new Set(INGREDIENTS.map((i) => i.id)).size).toBe(INGREDIENTS.length);
  });
  it('wyszukiwanie ignoruje polskie znaki', () => {
    expect(searchIngredients('maslo')[0].id).toBe('maslo');
    expect(searchIngredients('kurczak').map((i) => i.id)).toContain('piers-kurczaka');
  });
});

describe('dopasowanie', () => {
  it('przykład Kamila: ryż, cebula, koncentrat, masło → dokup do butter chicken / halloumi', () => {
    const f = [fridge('ryz-basmati'), fridge('cebula'), fridge('koncentrat-pomidorowy'), fridge('maslo')];
    const s = suggest(SEED_RECIPES, f);
    const ids = s.buyFew.map((m) => m.recipe.id);
    expect(ids).toContain('halloumi-tikka');
    const halloumi = s.buyFew.find((m) => m.recipe.id === 'halloumi-tikka')!;
    expect(halloumi.missing.map((m) => m.ingredientId)).toContain('halloumi');
    expect(halloumi.cost).toBeGreaterThan(0);
  });

  it('za mało produktu liczy się jako brak z różnicą', () => {
    const r = SEED_RECIPES.find((x) => x.id === 'pasta-jajeczna')!;
    const f = [fridge('jajka', 2, 'szt'), fridge('majonez'), fridge('musztarda'), fridge('szczypiorek'), fridge('chleb')];
    const m = matchRecipe(r, f, 2);
    expect(m.missing).toHaveLength(1);
    expect(m.missing[0].amount).toBe(2);
    // Na 4 osoby brakuje 6 jajek.
    expect(matchRecipe(r, f, 4).missing[0].amount).toBe(6);
  });

  it('zamiennik spełnia wymaganie', () => {
    const r = SEED_RECIPES.find((x) => x.id === 'halloumi-tikka')!;
    const m = matchRecipe(r, [fridge('ryz')]);
    expect(m.have.map((h) => h.ing)).toContain('ryz-basmati');
  });

  it('przelicza kg na g', () => {
    const r = SEED_RECIPES.find((x) => x.id === 'butter-chicken')!;
    const m = matchRecipe(r, [fridge('piers-kurczaka', 1, 'kg')]);
    expect(m.have.map((h) => h.ing)).toContain('piers-kurczaka');
  });

  it('koszt liczy całe opakowania', () => {
    expect(estimateCost('jajka', 12, 'szt')).toBe(24);
    expect(estimateCost('halloumi', 200, 'g')).toBe(12);
  });

  it('zużycie odejmuje z lodówki', () => {
    const r = SEED_RECIPES.find((x) => x.id === 'pasta-jajeczna')!;
    const eggs = fridge('jajka', 10, 'szt');
    const res = consumeFromFridge(r, [eggs], 2);
    expect(res.update).toEqual([{ id: eggs.id, amount: 6 }]);
  });
});

describe('zużycie i słownik', () => {
  it('przelicza opakowania przez wielkość opakowania', () => {
    const r = SEED_RECIPES.find((x) => x.id === 'halloumi-tikka')!;
    const butter = fridge('maslo', 1, 'opak');
    const res = consumeFromFridge(r, [butter], 2);
    expect(res.update).toEqual([{ id: butter.id, amount: 0.85 }]);
  });
  it('pozycje bez ilości trafiają do „nie umiem policzyć”', () => {
    const r = SEED_RECIPES.find((x) => x.id === 'pasta-jajeczna')!;
    const eggs = fridge('jajka');
    expect(consumeFromFridge(r, [eggs], 2).unknown).toEqual([eggs.id]);
  });
  it('rozpoznaje produkty z ekranu Kamila', () => {
    expect(findExact('Grana padano')?.id).toBe('grana-padano');
    expect(findExact('olej rzepakowy')?.id).toBe('olej');
    expect(guessIngredient('Mleko bez laktozy')?.id).toBe('mleko-bez-laktozy');
    expect(guessIngredient('Ser z niebieską pleśnią')?.id).toBe('ser-plesniowy');
    expect(guessIngredient('Cheddar tarty')?.id).toBe('cheddar');
    expect(guessIngredient('Bulion warzywny')?.id).toBe('bulion');
    expect(guessIngredient('Skrobia ziemniaczana')?.id).toBe('skrobia-ziemniaczana');
    expect(guessIngredient('Mandarynka')?.id).toBe('mandarynka');
    expect(guessIngredient('Chałka')?.id).toBe('chalka');
    expect(guessIngredient('Cukier trzcinowy')?.id).toBe('cukier-trzcinowy');
    expect(INGREDIENTS.length).toBeGreaterThan(300);
  });
});

describe('jednostki', () => {
  it('zaokrągla i odmienia', () => {
    expect(roundAmount(333.3, 'g')).toBe(330);
    expect(formatQuantity(2, 'łyżka')).toBe('2 łyżki');
    expect(formatQuantity(5, 'łyżka')).toBe('5 łyżek');
    expect(formatQuantity(0.5, 'szt')).toBe('½ szt.');
  });
});

describe('parser wklejonego przepisu', () => {
  it('rozbiera linie składników', () => {
    expect(parseIngredientLine('• Camembert 250g')).toMatchObject({ ing: 'camembert', amount: 250, unit: 'g' });
    expect(parseIngredientLine('• 2 dojrzałe awokado')).toMatchObject({ ing: 'awokado', amount: 2, unit: 'szt' });
    expect(parseIngredientLine('Oliwa z oliwek (1 łyżka)')).toMatchObject({ ing: 'oliwa', amount: 1, unit: 'łyżka' });
    expect(parseIngredientLine('1 mały ząbek czosnku (opcjonalnie)')).toMatchObject({ optional: true });
    expect(parseIngredientLine('Trochę orzechów włoskich')).toMatchObject({ ing: 'orzechy-wloskie', text: 'trochę' });
    expect(parseIngredientLine('3–4 garście świeżego szpinaku lub rukoli')).toMatchObject({
      ing: 'szpinak',
      amount: 4,
      unit: 'garść',
      alt: ['rukola'],
    });
  });

  it('rozbiera cały przepis w formacie z notatek', () => {
    const p = parseRecipeText(`Camembert w cieście
• Camembert 250g
• Ciasto francuskie
• Jajko
1. Piekarnik 190 termoobieg.
2. Górę camemberta nacinamy
w kratę.`);
    expect(p.title).toBe('Camembert w cieście');
    expect(p.ingredients).toHaveLength(3);
    expect(p.ingredients[1].ing).toBe('ciasto-francuskie');
    expect(p.steps).toEqual(['Piekarnik 190 termoobieg.', 'Górę camemberta nacinamy w kratę.']);
  });
});

describe('przeliczanie przy odejmowaniu', () => {
  const recipe = (ing: string, amount: number, unit: FridgeItem['unit']) =>
    ({ id: 'r', title: 't', meal_types: [], tags: [], servings: 2, steps: [], ingredients: [{ ing, name: ing, amount, unit: unit! }] }) as Parameters<typeof consumeFromFridge>[0];
  it('mąka 1 kg minus 4 łyżki (po 10 g)', () => {
    expect(consumeFromFridge(recipe('maka', 4, 'łyżka'), [fridge('maka', 1, 'kg')], 2).update[0].amount).toBeCloseTo(0.96);
    expect(consumeFromFridge(recipe('maka', 4, 'łyżka'), [fridge('maka', 1, 'opak')], 2).update[0].amount).toBeCloseTo(0.96);
  });
  it('olej w opakowaniu, przepis w łyżkach albo mililitrach', () => {
    expect(consumeFromFridge(recipe('olej', 2, 'łyżka'), [fridge('olej', 1, 'opak')], 2).update[0].amount).toBeCloseTo(1 - 2 / 60);
    expect(consumeFromFridge(recipe('olej', 30, 'ml'), [fridge('olej', 1, 'opak')], 2).update[0].amount).toBeCloseTo(1 - 2 / 60);
    expect(consumeFromFridge(recipe('olej', 1, 'łyżeczka'), [fridge('olej', 500, 'ml')], 2).update[0].amount).toBeCloseTo(495);
  });
});

describe('zakupy do lodówki', () => {
  it('kupione trafiają w całych opakowaniach', async () => {
    const { boughtAmount } = await import('../matching');
    expect(boughtAmount({ ingredient_id: 'maka', amount: 340, unit: 'g' })).toEqual({ amount: 1000, unit: 'g' });
    expect(boughtAmount({ ingredient_id: 'jajka', amount: 16, unit: 'szt' })).toEqual({ amount: 20, unit: 'szt' });
    expect(boughtAmount({ ingredient_id: 'maka', amount: null, unit: null })).toEqual({ amount: 1000, unit: 'g' });
    expect(boughtAmount({ ingredient_id: null, amount: 2, unit: 'szt' })).toEqual({ amount: 2, unit: 'szt' });
  });
});

it('„mąka” podpowiada mąkę przed makaronem', () => {
  expect(searchIngredients('mąka')[0].id).toBe('maka');
  expect(searchIngredients('ryż')[0].name.toLowerCase()).toContain('ryż');
});
