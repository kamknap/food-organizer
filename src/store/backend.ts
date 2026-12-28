import type { TableName, Tables } from '../lib/types';

/** Wspólny interfejs danych: lokalnie (localStorage) albo Supabase (synchronizacja). */
export interface Backend {
  kind: 'local' | 'supabase';
  list<T extends TableName>(table: T): Promise<Tables[T][]>;
  insert<T extends TableName>(table: T, rows: Tables[T][]): Promise<void>;
  update<T extends TableName>(table: T, id: string, patch: Partial<Tables[T]>): Promise<void>;
  remove(table: TableName, ids: string[]): Promise<void>;
  /** Wywołuje `onChange`, gdy ktoś inny zmieni dane w tabeli. */
  subscribe(table: TableName, onChange: () => void): () => void;
}

export const TABLES: TableName[] = ['fridge_items', 'shopping_items', 'favorites', 'recipes', 'meal_plan', 'food_profiles', 'meal_history'];

/** Tabele dodane później: dopóki nie ma ich w Supabase, dane zostają na urządzeniu. */
export const OPTIONAL_TABLES: TableName[] = ['meal_plan', 'food_profiles', 'meal_history'];

export const newId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
        const r = (Math.random() * 16) | 0;
        return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
      });
