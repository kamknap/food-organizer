import { describe, expect, it } from 'vitest';
import { getIngredient, guessIngredient } from '../../data/ingredients';
import { SEED_RECIPES } from '../../data/recipes';
import { consumeFromFridge, matchRecipe, suggest } from '../matching';
import { amountText, isSpice, mergeSpices, needsSpices, spicesWithoutAmount } from '../spices';
import type { FridgeItem, Recipe } from '../types';

const recipe = (id: string) => SEED_RECIPES.find((r) => r.id === id)!;
const fridge = (ingredient_id: string, amount: number | null = null, unit: FridgeItem['unit'] = null): FridgeItem => ({
  id: ingredient_id, ingredient_id, name: ingredient_id, amount, unit, expires_on: null, created_at: '',
});
const custom = (ingredients: Recipe['ingredients'], steps: string[]): Recipe => ({
  id: 'c', title: 'Zapisany', meal_types: [], tags: [], servings: 2, custom: true, ingredients, steps,
});

describe('przyprawy w bazie przepisów', () => {
  /** Dania na słodko, do których żadna przyprawa nie jest potrzebna. */
  const WITHOUT = ['smoothie-bowl', 'pudding-chia-mango', 'grzanki-ricotta-gruszka', 'tiramisu', 'mus-czekoladowy'];
  it('każdy przepis ma przyprawy z ilością', () => {
    for (const r of SEED_RECIPES) {
      const spices = r.ingredients.filter(isSpice);
      expect(spices.length > 0, r.id).toBe(!WITHOUT.includes(r.id));
      for (const s of spices) expect(s.amount, `${r.id}: ${s.name}`).toBeGreaterThan(0);
      expect(new Set(spices.map((s) => s.ing)).size, r.id).toBe(spices.length);
    }
  });
  it('każda przyprawa z kroków jest na liście składników', () => {
    expect(SEED_RECIPES.flatMap((r) => spicesWithoutAmount(r).map((s) => `${r.id}: ${s}`))).toEqual([]);
  });
});

describe('ilości przypraw', () => {
  const sol = (amount: number, unit: 'łyżeczka' | 'g' | 'szczypta' | 'łyżka') => ({ ing: 'sol', name: 'Sól', amount, unit });
  it('łyżeczki i gramy, także po przeliczeniu porcji', () => {
    expect(amountText(sol(0.5, 'łyżeczka'))).toBe('½ łyżeczki (3\u00a0g)');
    expect(amountText(sol(0.5, 'łyżeczka'), 2)).toBe('1 łyżeczka (6\u00a0g)');
    expect(amountText(sol(6, 'g'))).toBe('1 łyżeczka (6\u00a0g)');
    expect(amountText(sol(1, 'łyżka'))).toBe('1 łyżka (18\u00a0g)');
    expect(amountText(sol(1, 'szczypta'))).toBe('szczypta');
    expect(amountText(sol(0.25, 'łyżeczka'), 0.5)).toBe('szczypta');
    expect(amountText({ ing: 'lisc-laurowy', name: 'Liść laurowy', amount: 2, unit: 'szt' })).toBe('2 szt.');
    expect(amountText({ ing: 'maka', name: 'Mąka', amount: 2, unit: 'łyżka' })).toBe('2 łyżki');
  });
});

describe('przyprawy są opcjonalne', () => {
  it('brak przypraw nie przenosi dania do „Dokup”', () => {
    const r = recipe('butter-chicken');
    const f = r.ingredients.filter((i) => !isSpice(i)).map((i) => fridge(i.ing!));
    expect(matchRecipe(r, f).missing).toEqual([]);
    expect(suggest([r], f).ready).toHaveLength(1);
  });
  it('dotyczy też zapisanych przepisów bez oznaczenia „opcjonalnie”', () => {
    const r = custom([{ ing: 'jajka', name: 'Jajka', amount: 2, unit: 'szt' }, { ing: 'curry', name: 'Curry', amount: 1, unit: 'łyżeczka' }], []);
    expect(matchRecipe(r, [fridge('jajka')]).missing).toEqual([]);
  });
  it('odejmuje znaną ilość z lodówki, a o przyprawy bez ilości nie pyta', () => {
    const r = recipe('spaghetti-bolognese');
    expect(consumeFromFridge(r, [fridge('oregano', 20, 'g')], 4).update).toEqual([{ id: 'oregano', amount: 18 }]);
    expect(consumeFromFridge(r, [fridge('sol')], 4)).toEqual({ update: [], remove: [], unknown: [] });
  });
});

describe('uzupełnianie zapisanych przepisów', () => {
  const r = custom(
    [{ ing: 'jajka', name: 'Jajka', amount: 2, unit: 'szt' }, { ing: 'sol', name: 'Sól, pieprz', text: 'do smaku' }, { ing: 'curry', name: 'Curry', amount: 1, unit: 'łyżeczka' }],
    ['Doprawić solą i pieprzem.', 'Dodać fasolę.'],
  );
  it('wykrywa brak ilości i dokłada przyprawy bez zmiany reszty', () => {
    expect(spicesWithoutAmount(r)).toEqual(['sol', 'pieprz']);
    expect(needsSpices(r)).toBe(true);
    const next = mergeSpices(r, [
      { ing: 'sol', name: 'Sól', amount: 0.25, unit: 'łyżeczka' },
      { ing: 'pieprz', name: 'Pieprz', amount: 0.25, unit: 'łyżeczka' },
      { ing: 'curry', name: 'Curry', amount: 3, unit: 'łyżeczka' },
      { ing: 'cebula', name: 'Cebula', amount: 1, unit: 'szt' },
    ]);
    expect(next.ingredients.map((i) => [i.ing, i.amount])).toEqual([['jajka', 2], ['curry', 1], ['sol', 0.25], ['pieprz', 0.25]]);
    expect(needsSpices(next)).toBe(false);
    expect(mergeSpices(r, [])).toBe(r);
  });
  it('„fasola” to nie sól', () => {
    expect(spicesWithoutAmount(custom([], ['Dodać fasolę z fasoli, wymieszać z fasolą.']))).toEqual([]);
  });
});

it('kumin i inne potoczne nazwy trafiają do przypraw', () => {
  for (const n of ['Kumin', 'kumin mielony', 'Cumin', 'Papryka słodka', 'Czosnek w proszku', 'Cynamon mielony', 'Kurkuma mielona', 'Imbir mielony'])
    expect(getIngredient(guessIngredient(n)?.id)?.category, n).toBe('przyprawy');
  expect(guessIngredient('kumin')?.id).toBe('kmin-rzymski');
  expect(guessIngredient('mięso mielone')?.id).toBe('mieso-mielone');
});
