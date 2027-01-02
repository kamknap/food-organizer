import { toIngredients, type AiRecipe, type ImportRequest, type ImportResult, type ProfileRequest, type ProfileResult, type SpicesRequest, type SuggestRequest } from './ai';
import type { ChatRequest, ChatResult } from './chat';
import { profileForAi } from './profile';
import { historyForAi } from './recommend';
import { amountText } from './spices';
import type { Recipe, RecipeIngredient } from './types';
import { useData } from '../store/DataContext';
import { supabase } from '../store/supabase';

async function post<T>(path: string, body: unknown): Promise<T> {
  const token = (await supabase?.auth.getSession())?.data.session?.access_token;
  if (!token) throw new Error('Funkcje AI działają po zalogowaniu.');
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
    // Serwer próbuje kilku modeli; dłużej niż 3 min nie ma sensu czekać.
    signal: AbortSignal.timeout(180_000),
  }).catch((e: Error) => {
    throw new Error(e.name === 'TimeoutError' ? 'Gemini nie odpowiedział w ciągu 3 minut. Spróbuj ponownie.' : `Brak połączenia: ${e.message}`);
  });
  const data = (await res.json().catch(() => ({}))) as T & { error?: string };
  if (!res.ok || data.error) throw new Error(data.error ?? `Błąd serwera (${res.status})`);
  return data;
}

/** Wywołuje /api/suggest na naszym Workerze z tokenem zalogowanego użytkownika. */
export async function requestAi(body: SuggestRequest): Promise<AiRecipe[]> {
  const data = await post<{ recipes?: AiRecipe[] }>('/api/suggest', body);
  if (!data.recipes) throw new Error('Gemini nie zwrócił przepisów.');
  return data.recipes;
}

/** requestAi z dołączonym profilem smaku z wywiadu i historią dań. */
export function useAi(): (body: SuggestRequest) => Promise<AiRecipe[]> {
  const { profiles, history } = useData();
  const profile = profileForAi(profiles);
  return (body) => requestAi({ ...body, profile, history: historyForAi(history) });
}

export const analyzeProfile = (body: ProfileRequest) => post<ProfileResult>('/api/profile', body);

/** Przepis z linku, wklejonego tekstu albo zrzutów ekranu. */
export const importRecipe = (body: ImportRequest) => post<ImportResult>('/api/import', body);

/** Odpowiedź Gemini na pytanie o otwarty przepis. */
export async function askAboutRecipe(body: ChatRequest): Promise<string> {
  const { answer } = await post<ChatResult>('/api/chat', body);
  if (!answer) throw new Error('Gemini nie odpowiedział. Spróbuj ponownie.');
  return answer;
}

/** Przyprawy z ilościami do zapisanego przepisu, dla jego własnej liczby porcji. */
export async function requestSpices(r: Recipe): Promise<RecipeIngredient[]> {
  const body: SpicesRequest = {
    title: r.title,
    servings: r.servings,
    ingredients: r.ingredients.map((ri) => `${ri.name} ${amountText(ri)}`.trim()),
    steps: r.steps,
  };
  const data = await post<{ spices?: AiRecipe['ingredients'] }>('/api/spices', body);
  return toIngredients(data.spices ?? []);
}

/** Przepustka, z którą Nastawnik (asystent aparatu) korzysta z Gemini na naszym serwerze. */
export const nastawnikPass = async () => (await post<{ pass: string }>('/api/nastawnik-przepustka', {})).pass;
