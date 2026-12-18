import { describe, expect, it } from 'vitest';
import { SEED_RECIPES as RECIPES } from '../../data/recipes';
import { gramsOf, recipeNutrition } from '../nutrition';
import type { Recipe } from '../types';

describe('kalorie i makro', () => {
  it('liczy wagę w różnych jednostkach', () => {
    expect(gramsOf({ ing: 'jajka', name: 'Jajka', amount: 2, unit: 'szt' })).toBe(110);
    expect(gramsOf({ ing: 'maka', name: 'Mąka', amount: 2, unit: 'łyżka' })).toBe(20);
    expect(gramsOf({ ing: 'mleko', name: 'Mleko', amount: 0.5, unit: 'l' })).toBe(500);
    expect(gramsOf({ ing: 'maslo', name: 'Masło', amount: 1, unit: 'opak' })).toBe(200);
    expect(gramsOf({ ing: 'czosnek', name: 'Czosnek', amount: 2, unit: 'ząbek' })).toBe(10);
    expect(gramsOf({ name: 'Coś', amount: 2, unit: 'szt' })).toBeNull();
  });

  it('dzieli przepis na porcje', () => {
    const r: Recipe = {
      id: 't', title: 'Jajecznica', meal_types: ['sniadanie'], tags: [], servings: 2, steps: [],
      ingredients: [
        { ing: 'jajka', name: 'Jajka', amount: 4, unit: 'szt' },
        { ing: 'maslo', name: 'Masło', amount: 10, unit: 'g' },
        { ing: 'sol', name: 'Sól', text: 'do smaku' },
        { name: 'Tajemnica', amount: 1, unit: 'szt' },
      ],
    };
    const n = recipeNutrition(r);
    expect(Math.round(n.total.kcal)).toBe(Math.round(220 * 1.43 + 74));
    expect(n.perServing.kcal).toBeCloseTo(n.total.kcal / 2);
    expect(n.unknown).toEqual(['Tajemnica']);
    const four = recipeNutrition(r, 4);
    expect(four.total.kcal).toBeCloseTo(n.total.kcal * 2);
    expect(four.perServing.kcal).toBeCloseTo(n.perServing.kcal);
  });

  it('policzy wszystkie składniki przepisów startowych', () => {
    const unknown = RECIPES.flatMap((r) => recipeNutrition(r).unknown.map((u) => `${r.id}: ${u}`));
    expect(unknown).toEqual([]);
  });
});
