import { expect, it } from 'vitest';
import { SEED_RECIPES } from '../../data/recipes';
import { ovenModeMissing } from '../oven';

it('każda temperatura piekarnika w bazie ma tryb', () => {
  const bad = SEED_RECIPES.flatMap((r) =>
    r.steps.filter((s) => /°C|Piekarnik/.test(s) && !/\d{3}°C \(?(termoobieg|góra-dół)/.test(s)).map((s) => `${r.id}: ${s}`),
  );
  expect(bad).toEqual([]);
  // Pieczenie bez podanej temperatury też byłoby zagadką.
  expect(SEED_RECIPES.filter((r) => r.steps.some((s) => /(^|\s)(piec|zapiekać)\s/i.test(s)) && !r.steps.some((s) => /°C/.test(s))).map((r) => r.id)).toEqual([]);
});

it('wykrywa brak trybu w zapisanym przepisie', () => {
  expect(ovenModeMissing(['Piekarnik 180°C.', 'Piec 20 min.'])).toBe(true);
  expect(ovenModeMissing(['Zapiekać 25 min w 190°C.'])).toBe(true);
  expect(ovenModeMissing(['Piekarnik 190 termoobieg.'])).toBe(false);
  expect(ovenModeMissing(['Piekarnik 180°C, grzanie góra i dół.'])).toBe(false);
  expect(ovenModeMissing(['Piekarnik 180°C góra-dół.'])).toBe(false);
  expect(ovenModeMissing(['Smażyć na patelni 5 min.'])).toBe(false);
});
