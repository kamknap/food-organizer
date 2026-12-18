import type { AiRecipe, SuggestRequest } from './ai';
import { supabase } from '../store/supabase';

/** Wywołuje /api/suggest na naszym Workerze z tokenem zalogowanego użytkownika. */
export async function requestAi(body: SuggestRequest): Promise<AiRecipe[]> {
  const token = (await supabase?.auth.getSession())?.data.session?.access_token;
  if (!token) throw new Error('Funkcje AI działają po zalogowaniu.');
  const res = await fetch('/api/suggest', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const data = (await res.json().catch(() => ({}))) as { recipes?: AiRecipe[]; error?: string };
  if (!res.ok || !data.recipes) throw new Error(data.error ?? `Błąd serwera (${res.status})`);
  return data.recipes;
}
