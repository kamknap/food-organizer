/**
 * Cloudflare Worker: serwuje aplikację (assets) i obsługuje /api/suggest,
 * który prosi Gemini o przepisy z produktów w lodówce. Klucz Gemini jest
 * sekretem Workera (GEMINI_API_KEY), więc nie trafia do przeglądarki.
 */
import { INGREDIENTS } from '../src/data/ingredients';
import type { AiRecipe, SuggestRequest } from '../src/lib/ai';
import { MEAL_TYPES, TAGS, UNITS } from '../src/lib/types';

interface Env {
  ASSETS: { fetch(req: Request): Promise<Response> };
  GEMINI_API_KEY?: string;
  GEMINI_MODEL?: string;
  SUPABASE_URL: string;
  SUPABASE_KEY: string;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json; charset=utf-8' } });

/** Tylko zalogowani członkowie (sprawdzamy token w Supabase), żeby nikt obcy nie zużywał limitu Gemini. */
async function authorized(req: Request, env: Env): Promise<boolean> {
  const auth = req.headers.get('authorization');
  if (!auth?.startsWith('Bearer ')) return false;
  const r = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, { headers: { apikey: env.SUPABASE_KEY, authorization: auth } });
  return r.ok;
}

const SCHEMA = {
  type: 'object',
  properties: {
    recipes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          title: { type: 'string' },
          meal_types: { type: 'array', items: { type: 'string', enum: MEAL_TYPES.map((m) => m.id) } },
          tags: { type: 'array', items: { type: 'string', enum: TAGS.map((t) => t.id) } },
          time_min: { type: 'integer' },
          ingredients: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                ing: { type: 'string', description: 'id ze słownika albo pusty tekst' },
                name: { type: 'string' },
                amount: { type: ['number', 'null'] },
                unit: { type: ['string', 'null'], enum: [...UNITS, null] },
                text: { type: 'string', description: 'ilość opisowa, np. „trochę”, gdy brak amount' },
                optional: { type: 'boolean' },
              },
              required: ['ing', 'name', 'amount', 'unit', 'text', 'optional'],
            },
          },
          steps: { type: 'array', items: { type: 'string' } },
        },
        required: ['title', 'meal_types', 'tags', 'time_min', 'ingredients', 'steps'],
      },
    },
  },
  required: ['recipes'],
};

const DICTIONARY = INGREDIENTS.map((i) => `${i.id}=${i.name}`).join('; ');

const STYLE = `- Ilości podawaj dla podanej liczby osób. Jednostki tylko z listy: ${UNITS.join(', ')}.
- W polu "ing" wpisz id składnika ze słownika poniżej, jeśli pasuje; inaczej pusty tekst.
- Styl zwięzły i minimalistyczny: krótki tytuł, bez wstępu, 3–7 kroków w trybie rozkazującym, jedno krótkie zdanie na krok, temperatury i czasy w treści (np. „Piekarnik 190°C termoobieg.”, „Piec 15–18 min.”).
Przykład stylu kroków: „Górę camemberta naciąć w kratę.”, „Smażyć na mocno rozgrzanej patelni po 3–4 min z każdej strony.”`;

function dishPrompt(q: SuggestRequest): string {
  return `Napisz po polsku jeden sprawdzony, klasyczny przepis na: „${q.dish}”, dla ${q.servings} os.
Zwróć dokładnie 1 przepis w tablicy "recipes". Jeśli nazwa jest ogólna, wybierz najpopularniejszą domową wersję. Pole meal_types ustaw zgodnie z tym, kiedy zwykle się to je.
${STYLE}

Słownik składników (id=nazwa): ${DICTIONARY}`;
}

function prompt(q: SuggestRequest): string {
  if (q.dish) return dishPrompt(q);
  const fridge = q.fridge
    .map((f) => `- ${f.name}${f.ing ? ` [${f.ing}]` : ''}${f.amount != null ? `: ${f.amount} ${f.unit ?? ''}` : ''}`)
    .join('\n');
  const meal = q.meal ? MEAL_TYPES.find((m) => m.id === q.meal)?.label : 'dowolny posiłek';
  const tags = (q.tags ?? []).map((t) => TAGS.find((x) => x.id === t)?.label).filter(Boolean).join(', ');
  return `Jesteś kucharzem, który pomaga zużyć to, co jest w domu, i oszczędzać pieniądze.
Zaproponuj 3 różne przepisy po polsku na: ${meal}${tags ? ` (wymagania: ${tags})` : ''}, dla ${q.servings} os.
${q.note ? `Dodatkowa prośba: ${q.note}\n` : ''}
W lodówce jest:
${fridge || '(pusto)'}

Zasady:
- Opieraj się głównie na produktach z lodówki. Każdy przepis może wymagać dokupienia najwyżej 3 produktów (przyprawy, sól, pieprz, olej się nie liczą).
- Przynajmniej jeden przepis ma być możliwy bez żadnych zakupów, jeśli to realne.
- Ilości podawaj dla ${q.servings} os. Jednostki tylko z listy: ${UNITS.join(', ')}.
- W polu "ing" wpisz id składnika ze słownika poniżej, jeśli pasuje; inaczej pusty tekst.
- Styl zwięzły i minimalistyczny: krótki tytuł, bez wstępu, 3–7 kroków w trybie rozkazującym, jedno krótkie zdanie na krok, temperatury i czasy w treści (np. „Piekarnik 190°C termoobieg.”, „Piec 15–18 min.”).
${q.exclude?.length ? `- Nie proponuj: ${q.exclude.join(', ')}.\n` : ''}
Przykład stylu kroków: „Górę camemberta naciąć w kratę.”, „Smażyć na mocno rozgrzanej patelni po 3–4 min z każdej strony.”

Słownik składników (id=nazwa): ${DICTIONARY}`;
}

async function callGemini(env: Env, model: string, text: string, withSchema: boolean): Promise<Response> {
  const started = Date.now();
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY! },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text }] }],
      generationConfig: {
        temperature: 0.9,
        // Limit długości chroni przed zapętloną, nieskończenie długą odpowiedzią.
        maxOutputTokens: 8192,
        responseMimeType: 'application/json',
        ...(withSchema ? { responseJsonSchema: SCHEMA } : {}),
      },
    }),
    // Pojedyncze wywołanie nie może wisieć: po 40 s przechodzimy do następnej próby lub modelu.
    signal: AbortSignal.timeout(40_000),
  }).catch((e: Error) => new Response(JSON.stringify({ error: e.message }), { status: e.name === 'TimeoutError' ? 504 : 500 }));
  console.log(JSON.stringify({ model, status: res.status, ms: Date.now() - started, schema: withSchema }));
  return res;
}

async function suggest(req: Request, env: Env): Promise<Response> {
  if (!env.GEMINI_API_KEY) return json({ error: 'Brak klucza Gemini na serwerze (GEMINI_API_KEY).' }, 503);
  if (!(await authorized(req, env))) return json({ error: 'Zaloguj się, żeby korzystać z propozycji AI.' }, 401);
  const q = (await req.json()) as SuggestRequest;
  const text = prompt(q);
  // Model z ustawień, a gdy jest przeciążony lub niedostępny, kolejne darmowe modele.
  const models = [...new Set([env.GEMINI_MODEL || 'gemini-3.5-flash', 'gemini-3.1-flash-lite', 'gemini-2.5-flash'])];
  let last = '';
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      let r = await callGemini(env, model, text, true);
      if (r.status === 400) r = await callGemini(env, model, text, false);
      if (r.status === 404) {
        last = `Model ${model} niedostępny`;
        break;
      }
      if (r.status === 503 || r.status === 500 || r.status === 504 || r.status === 429) {
        // Przeciążenie lub limit tego modelu: chwila przerwy i ponowna próba, potem następny model.
        last =
          r.status === 429
            ? 'Wyczerpany darmowy limit Gemini. Spróbuj za kilka minut.'
            : r.status === 504
              ? 'Gemini nie odpowiedział na czas. Spróbuj ponownie.'
              : 'Gemini jest teraz przeciążony. Spróbuj za chwilę.';
        if (r.status === 504) break; // po przekroczeniu czasu od razu następny model
        if (attempt === 0) await new Promise((res) => setTimeout(res, 1500));
        continue;
      }
      if (!r.ok) return json({ error: `Gemini: ${r.status} ${(await r.text()).slice(0, 300)}` }, 502);
      const data = (await r.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      const raw = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
      console.log(JSON.stringify({ model, chars: raw.length, dish: q.dish ?? null }));
      try {
        const parsed = JSON.parse(raw.replace(/^```json\s*|```$/g, '')) as { recipes: AiRecipe[] };
        return json({ recipes: parsed.recipes ?? [], model });
      } catch {
        last = 'Gemini zwrócił nieczytelną odpowiedź. Spróbuj ponownie.';
        break;
      }
    }
  }
  return json({ error: last || 'Brak dostępnego modelu Gemini.' }, 502);
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/api/suggest') {
      if (req.method !== 'POST') return json({ error: 'Użyj POST' }, 405);
      try {
        return await suggest(req, env);
      } catch (e) {
        return json({ error: (e as Error).message }, 500);
      }
    }
    return env.ASSETS.fetch(req);
  },
};
