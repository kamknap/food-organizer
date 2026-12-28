import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { SEED_RECIPES } from '../data/recipes';
import { getIngredient, guessIngredient } from '../data/ingredients';
import type { CustomRecipeRow, Favorite, FoodProfile, FridgeItem, HistoryItem, PlanItem, Recipe, ShoppingItem, TableName, Tables } from '../lib/types';
import { convert } from '../lib/units';
import { convertFor } from '../lib/matching';
import { OPTIONAL_TABLES, TABLES, newId, type Backend } from './backend';
import { localBackend } from './local';
import { tasteIngredients } from '../lib/recommend';
import { isoDay } from '../lib/planner';

type State = { [K in TableName]: Tables[K][] };

const empty: State = { fridge_items: [], shopping_items: [], favorites: [], recipes: [], meal_plan: [], food_profiles: [], meal_history: [] };

export type NewFridgeItem = Pick<FridgeItem, 'ingredient_id' | 'name' | 'amount' | 'unit'> & {
  expires_on?: string | null;
};
export type NewShoppingItem = Pick<ShoppingItem, 'ingredient_id' | 'name' | 'amount' | 'unit'>;

export interface NewHistoryItem {
  recipe: Recipe;
  action: HistoryItem['action'];
  /** Domyślnie dziś. */
  day?: string;
  id?: string;
}

interface DataApi {
  backend: Backend;
  userName: string;
  loading: boolean;
  error: string | null;
  fridge: FridgeItem[];
  shopping: ShoppingItem[];
  favorites: Set<string>;
  recipes: Recipe[];
  plan: PlanItem[];
  /** Tabela planu nie istnieje jeszcze w Supabase: plan zapisuje się tylko na tym urządzeniu. */
  planLocalOnly: boolean;
  profiles: FoodProfile[];
  profilesLocalOnly: boolean;
  /** Zapisuje profil osoby (jeden na osobę: nadpisuje poprzedni). */
  saveProfile(p: Omit<FoodProfile, 'id' | 'created_at'>): Promise<void>;
  addToFridge(items: NewFridgeItem[]): Promise<void>;
  updateFridge(id: string, patch: Partial<FridgeItem>): Promise<void>;
  removeFromFridge(ids: string[]): Promise<void>;
  addToShopping(items: NewShoppingItem[]): Promise<void>;
  updateShopping(id: string, patch: Partial<ShoppingItem>): Promise<void>;
  removeFromShopping(ids: string[]): Promise<void>;
  toggleFavorite(recipeId: string): Promise<void>;
  saveRecipe(recipe: Recipe): Promise<string>;
  deleteRecipe(id: string): Promise<void>;
  addPlanItems(items: Omit<PlanItem, 'created_at'>[]): Promise<void>;
  removePlanItems(ids: string[]): Promise<void>;
  /** Wybrane, ugotowane i odrzucone dania: z nich uczą się podpowiedzi. */
  history: HistoryItem[];
  historyLocalOnly: boolean;
  recordHistory(entries: NewHistoryItem[]): Promise<void>;
  removeHistory(ids: string[]): Promise<void>;
}

const Ctx = createContext<DataApi | null>(null);

export const useData = (): DataApi => {
  const v = useContext(Ctx);
  if (!v) throw new Error('useData poza DataProvider');
  return v;
};

const now = () => new Date().toISOString();

/** Pozycje dodane spoza słownika dopasowujemy do niego po nazwie (tylko w pamięci). */
const withGuessedId = <T extends { ingredient_id: string | null; name: string }>(it: T): T =>
  it.ingredient_id ? it : { ...it, ingredient_id: guessIngredient(it.name)?.id ?? null };

const rowToRecipe = (r: CustomRecipeRow): Recipe => ({
  id: r.id,
  title: r.title,
  meal_types: r.meal_types,
  tags: r.tags,
  servings: r.servings,
  time_min: r.time_min ?? undefined,
  ingredients: r.ingredients,
  steps: r.steps,
  custom: true,
  source: r.source,
});

export function DataProvider({ backend, userName, children }: { backend: Backend; userName: string; children: ReactNode }) {
  const [state, setState] = useState<State>(empty);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;
  // Plan posiłków i wywiad doszły później: dopóki ktoś nie uruchomi SQL z ich tabelami,
  // trzymamy je lokalnie, żeby reszta aplikacji działała bez zmian.
  const [localOnly, setLocalOnly] = useState<TableName[]>([]);
  const localRef = useRef(new Set<TableName>());
  const store = useCallback((t: TableName): Backend => (localRef.current.has(t) ? localBackend : backend), [backend]);

  const reload = useCallback(
    async (t: TableName) => {
      try {
        const rows = await store(t).list(t);
        setState((s) => ({ ...s, [t]: rows }));
      } catch (e) {
        if (OPTIONAL_TABLES.includes(t) && !localRef.current.has(t)) {
          localRef.current.add(t);
          setLocalOnly([...localRef.current]);
          const rows = await localBackend.list(t);
          setState((s) => ({ ...s, [t]: rows }));
          return;
        }
        setError((e as Error).message);
      }
    },
    [store],
  );

  useEffect(() => {
    let alive = true;
    Promise.all(TABLES.map(reload)).finally(() => alive && setLoading(false));
    const timers: Partial<Record<TableName, number>> = {};
    const unsubs = TABLES.map((t) =>
      backend.subscribe(t, () => {
        clearTimeout(timers[t]);
        timers[t] = window.setTimeout(() => reload(t), 150);
      }),
    );
    const onFocus = () => document.visibilityState === 'visible' && TABLES.forEach(reload);
    document.addEventListener('visibilitychange', onFocus);
    return () => {
      alive = false;
      unsubs.forEach((u) => u());
      document.removeEventListener('visibilitychange', onFocus);
    };
  }, [backend, reload]);

  /** Zmiana optymistyczna: najpierw stan lokalny, potem zapis; przy błędzie przeładowanie. */
  const mutate = useCallback(
    async <T extends TableName>(t: T, local: (rows: Tables[T][]) => Tables[T][], remote: () => Promise<void>) => {
      setState((s) => ({ ...s, [t]: local(s[t]) }));
      try {
        await remote();
        setError(null);
      } catch (e) {
        setError((e as Error).message);
        await reload(t);
      }
    },
    [reload],
  );

  const api = useMemo<DataApi>(() => {
    const updateRow =
      <T extends TableName>(t: T) =>
      (id: string, patch: Partial<Tables[T]>) =>
        mutate(
          t,
          (rows) => rows.map((r) => (r.id === id ? { ...r, ...patch } : r)),
          () => store(t).update(t, id, patch),
        );
    const removeRows = (t: TableName) => (ids: string[]) =>
      mutate(
        t,
        (rows) => rows.filter((r) => !ids.includes(r.id)),
        () => store(t).remove(t, ids),
      );

    return {
      backend,
      userName,
      loading,
      error,
      fridge: state.fridge_items.map(withGuessedId),
      shopping: state.shopping_items.map(withGuessedId),
      favorites: new Set(state.favorites.map((f) => f.recipe_id)),
      recipes: [...state.recipes.map(rowToRecipe), ...SEED_RECIPES],

      async addToFridge(items) {
        // Ten sam składnik w tej samej (lub przeliczalnej) jednostce dopisujemy do istniejącej pozycji.
        const fresh: FridgeItem[] = [];
        for (const it of items) {
          const existing = stateRef.current.fridge_items.find(
            (f) =>
              it.ingredient_id &&
              f.ingredient_id === it.ingredient_id &&
              f.amount != null &&
              it.amount != null &&
              f.unit &&
              it.unit &&
              convert(it.amount, it.unit, f.unit) != null &&
              !it.expires_on,
          );
          if (existing && it.amount != null && it.unit && existing.unit) {
            await updateRow('fridge_items')(existing.id, {
              amount: existing.amount! + convert(it.amount, it.unit, existing.unit)!,
            });
          } else {
            fresh.push({ id: newId(), created_at: now(), expires_on: null, ...it });
          }
        }
        if (fresh.length)
          await mutate(
            'fridge_items',
            (rows) => [...rows, ...fresh],
            () => backend.insert('fridge_items', fresh),
          );
      },
      updateFridge: updateRow('fridge_items'),
      removeFromFridge: removeRows('fridge_items'),

      async addToShopping(items) {
        // Ten sam produkt, który już czeka na liście, dopisujemy do istniejącej pozycji.
        const fresh: ShoppingItem[] = [];
        for (const it of items) {
          const existing = it.ingredient_id
            ? stateRef.current.shopping_items.find((s) => !s.checked && s.ingredient_id === it.ingredient_id)
            : stateRef.current.shopping_items.find((s) => !s.checked && !s.ingredient_id && s.name.toLowerCase() === it.name.toLowerCase());
          if (existing) {
            const add =
              existing.amount != null && existing.unit && it.amount != null && it.unit
                ? convertFor(it.ingredient_id, it.amount, it.unit, existing.unit)
                : null;
            if (add != null) await updateRow('shopping_items')(existing.id, { amount: Math.round((existing.amount! + add) * 100) / 100 });
            else if (existing.amount == null && it.amount != null) await updateRow('shopping_items')(existing.id, { amount: it.amount, unit: it.unit });
            continue;
          }
          fresh.push({ id: newId(), created_at: now(), checked: false, added_by: userName, ...it });
        }
        if (!fresh.length) return;
        await mutate(
          'shopping_items',
          (rows) => [...rows, ...fresh],
          () => backend.insert('shopping_items', fresh),
        );
      },
      updateShopping: updateRow('shopping_items'),
      removeFromShopping: removeRows('shopping_items'),

      async toggleFavorite(recipeId) {
        const fav = stateRef.current.favorites.find((f) => f.recipe_id === recipeId);
        if (fav) return removeRows('favorites')([fav.id]);
        const row: Favorite = { id: newId(), recipe_id: recipeId, created_at: now() };
        await mutate(
          'favorites',
          (rows) => [...rows, row],
          () => backend.insert('favorites', [row]),
        );
      },

      async saveRecipe(recipe) {
        const exists = stateRef.current.recipes.some((r) => r.id === recipe.id);
        const row: CustomRecipeRow = {
          id: exists ? recipe.id : newId(),
          title: recipe.title,
          meal_types: recipe.meal_types,
          tags: recipe.tags,
          servings: recipe.servings,
          time_min: recipe.time_min ?? null,
          ingredients: recipe.ingredients,
          steps: recipe.steps,
          source: recipe.source === 'ai' ? 'ai' : 'user',
          created_at: now(),
        };
        if (exists) {
          const { id, created_at: _c, ...patch } = row;
          await updateRow('recipes')(id, patch);
        } else {
          await mutate(
            'recipes',
            (rows) => [...rows, row],
            () => backend.insert('recipes', [row]),
          );
        }
        return row.id;
      },
      deleteRecipe: (id) => removeRows('recipes')([id]),

      plan: state.meal_plan,
      planLocalOnly: localOnly.includes('meal_plan'),
      profiles: state.food_profiles,
      profilesLocalOnly: localOnly.includes('food_profiles'),
      async saveProfile(p) {
        const existing = stateRef.current.food_profiles.find((x) => x.author === p.author);
        if (existing) return updateRow('food_profiles')(existing.id, p);
        const row: FoodProfile = { ...p, id: newId(), created_at: now() };
        await mutate(
          'food_profiles',
          (r) => [...r, row],
          () => store('food_profiles').insert('food_profiles', [row]),
        );
      },
      async addPlanItems(items) {
        const rows: PlanItem[] = items.map((it) => ({ ...it, created_at: now() }));
        await mutate(
          'meal_plan',
          (r) => [...r, ...rows],
          () => store('meal_plan').insert('meal_plan', rows),
        );
      },
      removePlanItems: removeRows('meal_plan'),

      history: state.meal_history,
      historyLocalOnly: localOnly.includes('meal_history'),
      async recordHistory(entries) {
        if (!entries.length) return;
        const rows: HistoryItem[] = entries.map((e) => ({
          id: e.id ?? newId(),
          recipe_id: e.recipe.id,
          title: e.recipe.title,
          ingredients: tasteIngredients(e.recipe),
          action: e.action,
          day: e.day ?? isoDay(new Date()),
          author: userName,
          created_at: now(),
        }));
        await mutate(
          'meal_history',
          (r) => [...r, ...rows],
          () => store('meal_history').insert('meal_history', rows),
        );
      },
      async removeHistory(ids) {
        const known = ids.filter((id) => stateRef.current.meal_history.some((h) => h.id === id));
        if (known.length) await removeRows('meal_history')(known);
      },
    };
  }, [backend, store, userName, loading, error, state, mutate, localOnly]);

  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

/** Nazwa do wyświetlenia dla pozycji w lodówce (słownik ma pierwszeństwo). */
export const itemName = (it: { ingredient_id: string | null; name: string }): string =>
  it.name || getIngredient(it.ingredient_id)?.name || '';
