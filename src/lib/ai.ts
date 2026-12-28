import type { MealType, Recipe, RecipeIngredient, Tag } from './types';
import { UNITS, type Unit } from './types';
import { getIngredient } from '../data/ingredients';

/** Zapytanie do /api/suggest (serwer na Cloudflare woła Gemini). */
export interface SuggestRequest {
  fridge: { name: string; ing?: string; amount?: number | null; unit?: string | null }[];
  meal?: MealType | null;
  tags?: Tag[];
  servings: number;
  note?: string;
  exclude?: string[];
  /** Konkretne danie do wygenerowania (np. z wyszukiwarki): wtedy jeden przepis, niezależnie od lodówki. */
  dish?: string;
  /** Przeglądanie bazy: popularne dania bez opierania się na lodówce. */
  browse?: boolean;
  /** Profil smaku domowników z wywiadu jedzeniowego. */
  profile?: string;
  /** Ostatnio wybrane i odrzucone dania. */
  history?: string;
}

/** Zapytanie do /api/profile: odpowiedzi z wywiadu jedzeniowego. */
export interface ProfileRequest {
  author: string;
  interview: string;
}

export interface ProfileResult {
  summary: string;
  avoid: string[];
  prefer: string[];
}

/** Zapytanie do /api/import: link, wklejony tekst albo zrzuty ekranu (base64 bez nagłówka data:). */
export interface ImportRequest {
  url?: string;
  text?: string;
  images?: { mime: string; data: string }[];
}

export interface ImportResult {
  recipe: AiRecipe;
  /** Na ile osób jest przepis w źródle. */
  servings: number;
  model: string;
}

/** Zapytanie do /api/spices: zapisany przepis, w którym brakuje przypraw lub ich ilości. */
export interface SpicesRequest {
  title: string;
  servings: number;
  ingredients: string[];
  steps: string[];
}

export interface AiRecipe {
  title: string;
  meal_types: MealType[];
  tags: Tag[];
  time_min: number;
  ingredients: { ing: string; name: string; amount: number | null; unit: string | null; text: string; optional: boolean }[];
  steps: string[];
}

/** Zamienia odpowiedź modelu na przepis aplikacji, odrzucając nieznane id i jednostki. */
export function toRecipe(a: AiRecipe, servings: number): Recipe {
  return {
    id: 'ai-' + Math.random().toString(36).slice(2),
    title: a.title,
    meal_types: a.meal_types,
    tags: a.tags,
    servings,
    time_min: a.time_min || undefined,
    ingredients: toIngredients(a.ingredients),
    steps: a.steps,
    source: 'ai',
  };
}

export function toIngredients(list: AiRecipe['ingredients']): RecipeIngredient[] {
  return list.map((x) => {
    const ing = getIngredient(x.ing) ? x.ing : undefined;
    const unit = UNITS.includes(x.unit as Unit) ? (x.unit as Unit) : undefined;
    const amount = typeof x.amount === 'number' && x.amount > 0 && unit ? x.amount : undefined;
    return {
      ...(ing ? { ing } : {}),
      name: x.name,
      ...(amount != null ? { amount, unit } : {}),
      ...(amount == null && x.text ? { text: x.text } : {}),
      ...(x.optional ? { optional: true } : {}),
    };
  });
}
