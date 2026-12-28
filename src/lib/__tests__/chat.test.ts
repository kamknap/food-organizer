import { describe, expect, it } from 'vitest';
import { parseAnswer, recipeForChat, toTurns, type ChatMessage } from '../chat';
import type { Recipe } from '../types';

const recipe: Recipe = {
  id: 'x',
  title: 'Pieczone udka',
  meal_types: ['obiad'],
  tags: [],
  servings: 2,
  time_min: 65,
  ingredients: [
    { ing: 'ziemniaki', name: 'Ziemniaki', amount: 400, unit: 'g' },
    { name: 'Natka', text: 'trochę', optional: true },
  ],
  steps: ['Piekarnik 200°C góra-dół.', 'Piec 50–55 min.'],
};

describe('czat o przepisie', () => {
  it('przekazuje przepis z ilościami dla wybranej liczby osób', () => {
    const t = recipeForChat(recipe, 4);
    expect(t).toContain('Pieczone udka, ilości na 4 os., 65 min');
    expect(t).toContain('- Ziemniaki: 800 g');
    expect(t).toContain('- Natka: trochę (opcjonalnie)');
    expect(t).toContain('2. Piec 50–55 min.');
  });

  it('zaczyna od użytkownika, łączy pytania bez odpowiedzi i nie zmienia oryginału', () => {
    const m: ChatMessage[] = [
      { role: 'model', text: 'a' },
      { role: 'user', text: 'b' },
      { role: 'user', text: 'c' },
      { role: 'model', text: 'd' },
      { role: 'user', text: 'e' },
    ];
    expect(toTurns(m)).toEqual([
      { role: 'user', text: 'b\nc' },
      { role: 'model', text: 'd' },
      { role: 'user', text: 'e' },
    ]);
    expect(m[1].text).toBe('b');
  });

  it('długa rozmowa: zostają ostatnie wiadomości, z ostatnim pytaniem', () => {
    const m = Array.from({ length: 31 }, (_, i): ChatMessage => ({ role: i % 2 ? 'model' : 'user', text: String(i) }));
    const t = toTurns(m);
    expect(t.length).toBeLessThanOrEqual(12);
    expect(t[0].role).toBe('user');
    expect(t[t.length - 1].text).toBe('30');
  });

  it('rozbiera pogrubienia i listy', () => {
    expect(parseAnswer('**Nie**, krócej.\n\n- 22–30 min\n* sprawdź')).toEqual([
      { kind: 'p', spans: [{ text: 'Nie', bold: true }, { text: ', krócej.', bold: false }] },
      { kind: 'ul', items: [[{ text: '22–30 min', bold: false }], [{ text: 'sprawdź', bold: false }]] },
    ]);
  });
});
