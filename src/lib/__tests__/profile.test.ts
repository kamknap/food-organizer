import { describe, expect, it } from 'vitest';
import { SEED_RECIPES } from '../../data/recipes';
import { AVOID_OPTIONS, QUESTIONS, avoidFromAnswers, householdAvoid, interviewText, profileForAi } from '../profile';
import { rankCandidates } from '../planner';
import type { FoodProfile } from '../types';

const profile = (author: string, answers: FoodProfile['answers'], extra: Partial<FoodProfile> = {}): FoodProfile => ({
  id: author,
  author,
  answers,
  summary: '',
  avoid: [],
  prefer: [],
  created_at: '',
  ...extra,
});

describe('wywiad jedzeniowy', () => {
  it('ma 15 pytań z unikalnymi id, każdego rodzaju', () => {
    expect(QUESTIONS).toHaveLength(15);
    expect(new Set(QUESTIONS.map((q) => q.id)).size).toBe(15);
    expect(new Set(QUESTIONS.map((q) => q.kind))).toEqual(new Set(['single', 'multi', 'yesno', 'open']));
  });

  it('każda opcja „czego nie jesz” wskazuje składniki ze słownika', () => {
    const opts = QUESTIONS.find((q) => q.id === 'nie-jem')!.options!;
    for (const o of opts) expect(AVOID_OPTIONS[o]?.().length, o).toBeGreaterThan(0);
  });

  it('grzyby i jajka znikają z planera', () => {
    const avoid = householdAvoid([profile('Kamil', { 'nie-jem': ['Grzyby', 'Jajka'] })]);
    expect(avoid.has('jajka')).toBe(true);
    const c = rankCandidates(SEED_RECIPES, { meal: 'sniadanie', tags: [], fridge: [], favorites: new Set(), servings: 2, exclude: new Set(), planned: [], seed: 's', avoid });
    expect(c.some((x) => x.recipe.id === 'pasta-jajeczna')).toBe(false);
    expect(c.length).toBeGreaterThan(0);
  });

  it('dieta jednej osoby nie wyklucza mięsa dla całego domu', () => {
    const veg = profile('A', { styl: 'Wegetariańsko' });
    expect(householdAvoid([veg, profile('B', { styl: 'Jem wszystko' })]).has('piers-kurczaka')).toBe(false);
    expect(householdAvoid([veg]).has('piers-kurczaka')).toBe(true);
    expect(avoidFromAnswers({ styl: 'Wegetariańsko' })).toEqual([]);
  });

  it('tekst dla Gemini zawiera odpowiedzi i ograniczenia', () => {
    const p = profile('Kamil', { kuchnie: ['Włoska', 'Indyjska'], alergie: 'seler', 'na-zapas': 'Tak' });
    expect(interviewText(p.answers)).toContain('Włoska, Indyjska');
    const t = profileForAi([p, profile('Ola', {}, { summary: 'Lubi słodkie śniadania.' })])!;
    expect(t).toContain('Ograniczenia Kamil: seler');
    expect(t).toContain('Ola: Lubi słodkie śniadania.');
    expect(profileForAi([])).toBeUndefined();
  });
});
