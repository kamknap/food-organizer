import { getIngredient } from '../data/ingredients';
import { isRequired } from './matching';
import type { HistoryItem, Recipe } from './types';

/**
 * Uczenie się na historii: co domownicy brali, gotowali i odrzucali. Zamiast
 * sieci neuronowej (dwie osoby dają za mało danych) liczymy, jak często dany
 * składnik był brany, i ściągamy wynik do średniej, dopóki prób jest mało.
 */

/** Najczęstszy powód wrażenia „znowu to samo”: ten sam główny składnik. */
export function mainIngredient(r: Recipe): string | undefined {
  const req = r.ingredients.filter(isRequired);
  return (req.find((i) => getIngredient(i.ing)?.category === 'mieso') ?? req[0])?.ing;
}

/** Składniki, które mówią coś o guście (bez soli, oleju i innych podstaw). */
export const tasteIngredients = (r: Recipe): string[] => [...new Set(r.ingredients.filter(isRequired).map((i) => i.ing!))];

const DAY = 86_400_000;
const daysBetween = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY);

/** Odrzucenie to często „nie dziś”, więc waży mniej niż wzięcie dania. */
const WEIGHT: Record<HistoryItem['action'], number> = { taken: 1, cooked: 1, rejected: 0.5 };
/** Ile „przeciętnych” prób dokładamy do każdego składnika, zanim uwierzymy danym. */
const PRIOR = 4;

export interface Learned {
  /** Kara za niedawne danie: od -4 (w ostatnim tygodniu) do 0. */
  recency(recipeId: string): number;
  /** Dopasowanie do gustu z historii, od -1 do 1 (0: nic nie wiadomo). */
  taste(r: Recipe): number;
  /** Czy danie było brane lub gotowane w ostatnich `days` dniach. */
  eatenWithin(recipeId: string, days: number): boolean;
}

export function learn(history: HistoryItem[], today: string): Learned {
  const eaten = new Map<string, string>();
  const rejected = new Map<string, string>();
  const pos = new Map<string, number>();
  const all = new Map<string, number>();
  let posTotal = 0;
  let total = 0;
  for (const h of history) {
    const last = h.action === 'rejected' ? rejected : eaten;
    if (h.day > (last.get(h.recipe_id) ?? '')) last.set(h.recipe_id, h.day);
    const w = WEIGHT[h.action];
    const good = h.action === 'rejected' ? 0 : w;
    total += w;
    posTotal += good;
    for (const ing of h.ingredients) {
      all.set(ing, (all.get(ing) ?? 0) + w);
      pos.set(ing, (pos.get(ing) ?? 0) + good);
    }
  }
  const base = total ? posTotal / total : 0.5;

  return {
    recency(id) {
      const e = eaten.get(id);
      const r = rejected.get(id);
      // Przez tydzień pełna kara, potem maleje o połowę co półtora tygodnia.
      const ate = e ? -4 * 0.5 ** (Math.max(0, daysBetween(e, today) - 7) / 10.5) : 0;
      const no = r ? -2 * 0.5 ** (Math.max(0, daysBetween(r, today)) / 14) : 0;
      return Math.min(ate, no);
    },
    taste(r) {
      const known = tasteIngredients(r).filter((i) => all.has(i));
      if (!known.length) return 0;
      const main = mainIngredient(r);
      let sum = 0;
      let norm = 0;
      for (const i of known) {
        // O daniu decyduje główny składnik, nie ryż czy czosnek.
        const w = i === main ? 3 : 1;
        sum += w * ((pos.get(i)! + PRIOR * base) / (all.get(i)! + PRIOR) - base);
        norm += w * w;
      }
      // Kilka składników razem mówi więcej niż jeden, ale nie wprost proporcjonalnie.
      return Math.max(-1, Math.min(1, (sum / Math.sqrt(norm)) * 2));
    },
    eatenWithin(id, days) {
      const e = eaten.get(id);
      return !!e && daysBetween(e, today) <= days;
    },
  };
}

/** Kilka kolejnych dań z tym samym głównym składnikiem nuży: ile ich było ostatnio. */
export function sameMain(r: Recipe, recent: Recipe[]): number {
  const m = mainIngredient(r);
  return m ? recent.filter((x) => mainIngredient(x) === m).length : 0;
}

/** Stała „losowa” liczba 0–1 dla tekstu: ta sama kolejność przy każdym renderze. */
export const hash = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return ((h >>> 0) % 1000) / 1000;
};

/** Historia w kilku zdaniach dla Gemini, od najnowszych. undefined: jeszcze nic nie wiadomo. */
export function historyForAi(history: HistoryItem[]): string | undefined {
  const newest = [...history].sort((a, b) => b.day.localeCompare(a.day) || b.created_at.localeCompare(a.created_at));
  const titles = (want: (h: HistoryItem) => boolean, n: number) => [...new Set(newest.filter(want).map((h) => h.title))].slice(0, n);
  const eaten = titles((h) => h.action !== 'rejected', 25);
  const rejected = titles((h) => h.action === 'rejected', 25).filter((t) => !eaten.includes(t));
  const lines = [
    eaten.length ? `Ostatnio wybrane dania: ${eaten.join(', ')}.` : '',
    rejected.length ? `Ostatnio odrzucone dania: ${rejected.join(', ')}.` : '',
  ].filter(Boolean);
  return lines.length ? lines.join('\n') : undefined;
}
