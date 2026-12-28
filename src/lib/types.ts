export type Unit =
  | 'g' | 'kg' | 'ml' | 'l' | 'szt' | 'łyżka' | 'łyżeczka'
  | 'szczypta' | 'garść' | 'ząbek' | 'opak' | 'plaster';

export const UNITS: Unit[] = ['g', 'kg', 'ml', 'l', 'szt', 'łyżka', 'łyżeczka', 'szczypta', 'garść', 'ząbek', 'opak', 'plaster'];

export type MealType = 'sniadanie' | 'lunch' | 'obiad' | 'kolacja' | 'slodkie';

export const MEAL_TYPES: { id: MealType; label: string }[] = [
  { id: 'sniadanie', label: 'Śniadanie' },
  { id: 'lunch', label: 'Lunch' },
  { id: 'obiad', label: 'Obiad' },
  { id: 'kolacja', label: 'Kolacja' },
  { id: 'slodkie', label: 'Na słodko' },
];

export type Tag = 'vege' | 'wysokobialkowe' | 'szybkie';

export const TAGS: { id: Tag; label: string }[] = [
  { id: 'vege', label: 'Vege' },
  { id: 'wysokobialkowe', label: 'Wysokobiałkowe' },
  { id: 'szybkie', label: 'Do 20 min' },
];

export type IngredientCategory =
  | 'nabial' | 'mieso' | 'warzywa' | 'owoce' | 'pieczywo' | 'suche'
  | 'przyprawy' | 'sosy' | 'mrozonki' | 'inne';

export const CATEGORY_LABELS: Record<IngredientCategory, string> = {
  nabial: 'Nabiał i jajka',
  mieso: 'Mięso i ryby',
  warzywa: 'Warzywa',
  owoce: 'Owoce',
  pieczywo: 'Pieczywo',
  suche: 'Produkty suche',
  przyprawy: 'Przyprawy',
  sosy: 'Sosy i przetwory',
  mrozonki: 'Mrożonki',
  inne: 'Inne',
};

/** Ogólny składnik ze słownika (nie konkretny produkt marki). */
export interface Ingredient {
  id: string;
  name: string;
  category: IngredientCategory;
  unit: Unit;
  /** Orientacyjna cena opakowania w zł. */
  price?: number;
  /** Wielkość opakowania w jednostce `unit`. */
  pack?: number;
  /** Zawsze w domu (sól, pieprz, olej): nie liczy się jako brakujący. */
  staple?: boolean;
  aliases?: string[];
}

export interface RecipeIngredient {
  /** Id ze słownika; bez niego składnik nie bierze udziału w dopasowaniu. */
  ing?: string;
  name: string;
  amount?: number;
  unit?: Unit;
  /** Ilość opisowa, np. „trochę”. */
  text?: string;
  optional?: boolean;
  /** Zamienniki (id ze słownika), np. cytryna lub limonka. */
  alt?: string[];
}

export interface Recipe {
  id: string;
  title: string;
  meal_types: MealType[];
  tags: Tag[];
  servings: number;
  time_min?: number;
  ingredients: RecipeIngredient[];
  steps: string[];
  /** Przepis dodany przez użytkownika (zapisany w bazie). */
  custom?: boolean;
  source?: 'seed' | 'user' | 'ai';
}

export interface FridgeItem {
  id: string;
  ingredient_id: string | null;
  name: string;
  amount: number | null;
  unit: Unit | null;
  expires_on: string | null;
  created_at: string;
}

export interface ShoppingItem {
  id: string;
  ingredient_id: string | null;
  name: string;
  amount: number | null;
  unit: Unit | null;
  checked: boolean;
  added_by: string | null;
  created_at: string;
}

export interface Favorite {
  id: string;
  recipe_id: string;
  created_at: string;
}

export interface CustomRecipeRow {
  id: string;
  title: string;
  meal_types: MealType[];
  tags: Tag[];
  servings: number;
  time_min: number | null;
  ingredients: RecipeIngredient[];
  steps: string[];
  source: 'user' | 'ai';
  created_at: string;
}

/** Jedno danie w planie posiłków. Resztki wskazują ugotowane wcześniej danie (leftover_of). */
export interface PlanItem {
  id: string;
  /** Data w formacie RRRR-MM-DD (czas lokalny). */
  day: string;
  meal: MealType;
  recipe_id: string;
  /** Ile porcji ugotować (dla resztek: ile porcji zjeść). */
  servings: number;
  leftover_of: string | null;
  created_at: string;
}

/** Wynik wywiadu jedzeniowego jednej osoby. */
export interface FoodProfile {
  id: string;
  /** Imię osoby z gospodarstwa (jedna ankieta na osobę). */
  author: string;
  answers: Record<string, string | string[]>;
  /** Podsumowanie od Gemini (puste, dopóki analiza się nie uda). */
  summary: string;
  /** Id składników do unikania i lubianych, wskazane przez Gemini. */
  avoid: string[];
  prefer: string[];
  created_at: string;
}

/** Co domownicy zrobili z daniem: na tym uczą się podpowiedzi i stąd wiadomo, co było niedawno. */
export interface HistoryItem {
  /** Dla dań z planu to samo id co w planie, żeby usunięcie z planu cofało wpis. */
  id: string;
  recipe_id: string;
  title: string;
  /** Składniki z chwili zapisu: odrzucone pomysły Gemini nie trafiają do bazy przepisów. */
  ingredients: string[];
  action: 'taken' | 'cooked' | 'rejected';
  /** Dzień posiłku (RRRR-MM-DD). */
  day: string;
  author: string;
  created_at: string;
}

export interface Tables {
  fridge_items: FridgeItem;
  shopping_items: ShoppingItem;
  favorites: Favorite;
  recipes: CustomRecipeRow;
  meal_plan: PlanItem;
  food_profiles: FoodProfile;
  meal_history: HistoryItem;
}

export type TableName = keyof Tables;
