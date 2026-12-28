import type { RecipeIngredient, Unit } from '../lib/types';
import { getIngredient } from './ingredients';

/** Ile gramów ma płaska łyżeczka przyprawy (wartości orientacyjne). */
export const TEASPOON_GRAMS: Record<string, number> = {
  sol: 6,
  pieprz: 2.3,
  'pieprz-ziolowy': 2.3,
  'pieprz-cayenne': 1.8,
  'papryka-slodka': 2.3,
  'papryka-ostra': 2.3,
  'papryka-wedzona': 2.3,
  'chili-platki': 1.8,
  oregano: 1,
  'bazylia-suszona': 0.7,
  majeranek: 0.6,
  tymianek: 1,
  rozmaryn: 1.2,
  'ziola-prowansalskie': 1,
  'czosnek-granulowany': 3,
  'cebula-granulowana': 2.4,
  'kmin-rzymski': 2.1,
  'kolendra-mielona': 1.8,
  curry: 2,
  'garam-masala': 2,
  kurkuma: 3,
  sumak: 2.5,
  'imbir-mielony': 1.8,
  galka: 2.2,
  kardamon: 2,
  cynamon: 2.6,
  'przyprawa-gyros': 2.5,
  'przyprawa-kurczak': 2.5,
};
/** Przyprawy liczone na sztuki. */
const BY_PIECE = new Set(['lisc-laurowy', 'ziele-angielskie', 'gozdziki']);

/**
 * Suche przyprawy. W kategorii „przyprawy” są też oleje, octy i świeża
 * bazylia, więc sama kategoria nie wystarczy.
 */
export const isSpiceId = (id?: string | null): boolean => !!id && (id in TEASPOON_GRAMS || BY_PIECE.has(id));

/** Przyprawa w przepisie z bazy: zawsze opcjonalna, domyślnie w łyżeczkach. */
export const spice = (ing: string, amount: number, unit: Unit = 'łyżeczka'): RecipeIngredient => ({
  ing,
  name: getIngredient(ing)?.name ?? ing,
  amount,
  unit,
  optional: true,
});
