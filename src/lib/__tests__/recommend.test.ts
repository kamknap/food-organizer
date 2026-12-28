import { describe, expect, it } from 'vitest';
import { getIngredient } from '../../data/ingredients';
import { SEED_RECIPES } from '../../data/recipes';
import { suggest } from '../matching';
import { recipeNutrition } from '../nutrition';
import { addDays, matchesFilter, PLAN_FILTERS, rankCandidates, type CandidateOptions } from '../planner';
import { historyForAi, learn, mainIngredient, tasteIngredients } from '../recommend';
import type { HistoryItem, Recipe } from '../types';

const TODAY = '2026-12-28';
let n = 0;
const entry = (r: Recipe, action: HistoryItem['action'], daysAgo = 0): HistoryItem => ({
  id: 'h' + ++n,
  recipe_id: r.id,
  title: r.title,
  ingredients: tasteIngredients(r),
  action,
  day: addDays(TODAY, -daysAgo),
  author: 'test',
  created_at: '',
});
const recipe = (id: string) => SEED_RECIPES.find((r) => r.id === id)!;
const base: CandidateOptions = { meal: 'obiad', tags: [], fridge: [], favorites: new Set(), servings: 2, exclude: new Set(), planned: [], seed: 's' };

describe('historia dań', () => {
  it('niedawne danie spada, a po kilku tygodniach wraca', () => {
    const r = recipe('lasagne');
    const at = (d: number) => learn([entry(r, 'taken', d)], TODAY).recency(r.id);
    expect(at(0)).toBe(-4);
    expect(at(7)).toBe(-4);
    expect(at(21)).toBeGreaterThan(at(10));
    expect(at(60)).toBeGreaterThan(-0.2);
    expect(at(-3)).toBe(-4); // zaplanowane na za trzy dni
    expect(learn([], TODAY).recency(r.id)).toBe(0);
  });

  it('wczorajsze danie nie wygrywa, nawet jeśli jest ulubione', () => {
    const favorites = new Set(['lasagne']);
    const learned = learn([entry(recipe('lasagne'), 'taken', 1)], TODAY);
    const pos = rankCandidates(SEED_RECIPES, { ...base, favorites, learned }).findIndex((c) => c.recipe.id === 'lasagne');
    expect(pos).toBeGreaterThan(10);
  });

  it('uczy się składników także dla dań, których jeszcze nie było', () => {
    const tofu = SEED_RECIPES.filter((r) => mainIngredient(r) === 'tofu');
    const beef = recipe('gulasz-wolowy');
    const h = [
      ...Array.from({ length: 5 }, () => entry(beef, 'taken', 30)),
      ...Array.from({ length: 5 }, () => entry(tofu[0], 'rejected', 30)),
    ];
    const l = learn(h, TODAY);
    expect(l.taste(recipe('wolowina-brokul'))).toBeGreaterThan(0);
    expect(l.taste(tofu[1])).toBeLessThan(0);
    expect(l.taste(tofu[1])).toBeGreaterThanOrEqual(-1);
  });

  it('propozycja uniwersalna pomija gust i ulubione', () => {
    const favorites = new Set(['lasagne']);
    const score = (o: Partial<CandidateOptions>) => rankCandidates([recipe('lasagne')], { ...base, ...o })[0].score;
    expect(score({ favorites })).toBeGreaterThan(score({}));
    expect(score({ favorites, explore: true })).toBeCloseTo(score({}));
  });

  it('ten sam główny składnik pod rząd obniża wynik', () => {
    const score = (planned: Recipe[]) => rankCandidates([recipe('schabowy')], { ...base, planned })[0].score;
    const other = { ...recipe('schabowy'), id: 'x', ingredients: recipe('schabowy').ingredients.filter((i) => i.ing === 'schab') };
    const neutral = { ...other, ingredients: [{ ing: 'tofu', name: 'Tofu' }, { ing: 'schab', name: 'Schab' }] };
    expect(score([other])).toBeLessThan(score([neutral]));
  });

  it('listy: niedawne danie schodzi niżej, ale nie znika', () => {
    const f = recipe('leczo').ingredients.concat(recipe('chili-con-carne').ingredients).map((i, k) => ({ id: 'f' + k, ingredient_id: i.ing!, name: i.name, amount: null, unit: null, expires_on: null, created_at: '' }));
    const l = learn([entry(recipe('chili-con-carne'), 'cooked', 1)], TODAY);
    const { ready } = suggest(SEED_RECIPES, f, 2, 3, (r) => l.recency(r.id));
    const plain = suggest(SEED_RECIPES, f, 2).ready;
    const at = (list: typeof ready) => list.findIndex((m) => m.recipe.id === 'chili-con-carne');
    expect(ready.length).toBe(plain.length);
    expect(at(ready)).toBeGreaterThan(at(plain));
  });

  it('dla Gemini: wybrane i odrzucone tytuły, bez powtórzeń', () => {
    expect(historyForAi([])).toBeUndefined();
    const t = historyForAi([entry(recipe('leczo'), 'taken'), entry(recipe('leczo'), 'cooked'), entry(recipe('dal'), 'rejected')])!;
    expect(t.match(/Leczo/g)).toHaveLength(1);
    expect(t).toContain('odrzucone dania: Dal');
  });
});

describe('baza przepisów', () => {
  it('unikalne id i tytuły', () => {
    expect(new Set(SEED_RECIPES.map((r) => r.id)).size).toBe(SEED_RECIPES.length);
    expect(new Set(SEED_RECIPES.map((r) => r.title)).size).toBe(SEED_RECIPES.length);
  });
  it('tagi zgadzają się z treścią', () => {
    for (const r of SEED_RECIPES) {
      const meat = r.ingredients.some((i) => {
        const g = getIngredient(i.ing);
        return g && ((g.category === 'mieso' && !['tofu', 'tempeh'].includes(g.id)) || ['sardynki', 'tunczyk-oliwa', 'sos-rybny'].includes(g.id));
      });
      if (r.tags.includes('vege')) expect(meat, r.id).toBe(false);
      if (r.tags.includes('szybkie')) expect(r.time_min, r.id).toBeLessThanOrEqual(20);
      if (r.tags.includes('wysokobialkowe')) expect(recipeNutrition(r).perServing.protein, r.id).toBeGreaterThanOrEqual(15);
    }
  });
  it('kaloryczność porcji jest prawdopodobna', () => {
    for (const r of SEED_RECIPES) {
      const k = recipeNutrition(r).perServing.kcal;
      expect(k, `${r.id}: ${k}`).toBeGreaterThan(60);
      expect(k, `${r.id}: ${k}`).toBeLessThan(1400);
    }
  });
  it('każdy posiłek ma z czego wybierać przy każdym filtrze', () => {
    for (const meal of ['sniadanie', 'lunch', 'obiad', 'kolacja'] as const)
      for (const f of PLAN_FILTERS.filter((x) => x.id !== 'z-lodowki')) {
        const c = SEED_RECIPES.filter((r) => r.meal_types.includes(meal) && matchesFilter(r, f.id));
        expect(c.length, `${meal} ${f.id}`).toBeGreaterThanOrEqual(5);
      }
  });
});
