/**
 * Cloudflare Worker: serwuje aplikację (assets) i obsługuje /api/suggest, /api/profile, /api/import (przepis z linku lub zrzutu), /api/spices (przyprawy do zapisanego przepisu) i /api/chat (pytania o otwarty przepis),
 * który prosi Gemini o przepisy z produktów w lodówce. Klucz Gemini jest
 * sekretem Workera (GEMINI_API_KEY), więc nie trafia do przeglądarki.
 */
import { INGREDIENTS } from '../src/data/ingredients';
import type { AiRecipe, ImportRequest, ImportResult, ProfileRequest, ProfileResult, SpicesRequest, SuggestRequest } from '../src/lib/ai';
import { MAX_QUESTION, toTurns, type ChatRequest, type ChatResult } from '../src/lib/chat';
import { isSpiceId } from '../src/data/spices';
import { fetchSource, findUrl, type Source } from './sources';
import { ADVICE_SCHEMA, corsHeaders, issuePass, readQuery, validPass } from './nastawnik';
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

const RECIPE_INGREDIENT = {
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
};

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
            items: RECIPE_INGREDIENT,
          },
          steps: { type: 'array', items: { type: 'string' } },
        },
        required: ['title', 'meal_types', 'tags', 'time_min', 'ingredients', 'steps'],
      },
    },
  },
  required: ['recipes'],
};

const PROFILE_SCHEMA = {
  type: 'object',
  properties: {
    summary: { type: 'string', description: '3–5 zdań: co ta osoba lubi, czego unika, jak gotuje' },
    avoid: { type: 'array', items: { type: 'string' }, description: 'id ze słownika: składniki, których nie je lub na które ma alergię' },
    prefer: { type: 'array', items: { type: 'string' }, description: 'id ze słownika: składniki, które lubi (do 15)' },
  },
  required: ['summary', 'avoid', 'prefer'],
};

const DICTIONARY = INGREDIENTS.map((i) => `${i.id}=${i.name}`).join('; ');

const SPICES = `- Podaj wszystkie przyprawy, także sól i pieprz, każdą jako osobny składnik z "ing" ze słownika, "amount" i "optional": true. Jednostka „łyżeczka” (0.25, 0.5, 1, 1.5…), „szczypta” przy śladowych ilościach, „szt” dla liści laurowych, ziela i goździków. Nie pisz „do smaku” i nie łącz kilku przypraw w jeden składnik.`;

const OVEN = `- Przy każdym użyciu piekarnika podaj temperaturę i tryb: „termoobieg” albo „góra-dół” (np. „Piekarnik 180°C góra-dół.”). Temperatura ma pasować do tego trybu.`;

const STYLE = `- Ilości podawaj dla podanej liczby osób. Jednostki tylko z listy: ${UNITS.join(', ')}.
- W polu "ing" wpisz id składnika ze słownika poniżej, jeśli pasuje; inaczej pusty tekst.
${SPICES}
- W krokach napisz, kiedy dodać przyprawy, po nazwie.
- Styl zwięzły i minimalistyczny: krótki tytuł, bez wstępu, 3–7 kroków w trybie rozkazującym, jedno krótkie zdanie na krok, temperatury i czasy w treści (np. „Piekarnik 190°C termoobieg.”, „Piec 15–18 min.”).
${OVEN}
Przykład stylu kroków: „Górę camemberta naciąć w kratę.”, „Smażyć na mocno rozgrzanej patelni po 3–4 min z każdej strony.”`;

/** Profil z wywiadu: propozycje pasują do niego w około połowie, ograniczenia zawsze. */
const profileBlock = (q: SuggestRequest, forDish = false) =>
  q.profile
    ? forDish
      ? `\nDomownicy (z wywiadu jedzeniowego):\n${q.profile}\nJeśli ktoś czegoś nie je lub ma alergię, użyj zamiennika, o ile nie zmienia to charakteru dania.\n`
      : `\nProfil smaku domowników (z wywiadu jedzeniowego):\n${q.profile}\n- Mniej więcej połowa propozycji ma pasować do tego profilu, reszta ma być uniwersalna i różnorodna, żeby odkrywać nowe dania.\n- Alergii i tego, czego ktoś nie je, przestrzegaj zawsze.\n`
    : '';

/** Historia wyborów: żeby Gemini nie podsuwał w kółko tego samego. */
const historyBlock = (q: SuggestRequest) =>
  q.history
    ? `\nHistoria domowników:\n${q.history.slice(0, 3000)}\n- Nie proponuj dań z tej historii ani ich bliskich odmian. Wybrane pokazują, co lubią, odrzucone, czego raczej unikać.\n- Postaw na inne główne składniki i kuchnie niż w ostatnio wybranych.\n`
    : '';

function dishPrompt(q: SuggestRequest): string {
  return `Napisz po polsku jeden sprawdzony, klasyczny przepis na: „${q.dish}”, dla ${q.servings} os.
Zwróć dokładnie 1 przepis w tablicy "recipes". Jeśli nazwa jest ogólna, wybierz najpopularniejszą domową wersję. Pole meal_types ustaw zgodnie z tym, kiedy zwykle się to je.
${profileBlock(q, true)}${STYLE}

Słownik składników (id=nazwa): ${DICTIONARY}`;
}

function browsePrompt(q: SuggestRequest): string {
  const meal = q.meal ? MEAL_TYPES.find((m) => m.id === q.meal)?.label : 'dowolny posiłek';
  const tags = (q.tags ?? []).map((t) => TAGS.find((x) => x.id === t)?.label).filter(Boolean).join(', ');
  return `Zaproponuj 3 różne, sprawdzone domowe przepisy po polsku na: ${meal}${tags ? ` (wymagania: ${tags})` : ''}, dla ${q.servings} os.
Mają być popularne i z łatwo dostępnych składników z polskiego sklepu, różne od siebie (inne główne składniki i kuchnie).
${q.note ? `Dodatkowa prośba: ${q.note}\n` : ''}${profileBlock(q)}${historyBlock(q)}${q.exclude?.length ? `- Nie proponuj dań, które już mamy: ${q.exclude.join(', ')}.\n` : ''}${STYLE}

Słownik składników (id=nazwa): ${DICTIONARY}`;
}

function prompt(q: SuggestRequest): string {
  if (q.dish) return dishPrompt(q);
  if (q.browse) return browsePrompt(q);
  const fridge = q.fridge
    .map((f) => `- ${f.name}${f.ing ? ` [${f.ing}]` : ''}${f.amount != null ? `: ${f.amount} ${f.unit ?? ''}` : ''}`)
    .join('\n');
  const meal = q.meal ? MEAL_TYPES.find((m) => m.id === q.meal)?.label : 'dowolny posiłek';
  const tags = (q.tags ?? []).map((t) => TAGS.find((x) => x.id === t)?.label).filter(Boolean).join(', ');
  return `Jesteś kucharzem, który pomaga zużyć to, co jest w domu, i oszczędzać pieniądze.
Zaproponuj 3 różne przepisy po polsku na: ${meal}${tags ? ` (wymagania: ${tags})` : ''}, dla ${q.servings} os.
${q.note ? `Dodatkowa prośba: ${q.note}\n` : ''}${profileBlock(q)}${historyBlock(q)}
W lodówce jest:
${fridge || '(pusto)'}

Zasady:
- Opieraj się głównie na produktach z lodówki. Każdy przepis może wymagać dokupienia najwyżej 3 produktów (przyprawy, sól, pieprz, olej się nie liczą).
- Przynajmniej jeden przepis ma być możliwy bez żadnych zakupów, jeśli to realne.
- Ilości podawaj dla ${q.servings} os. Jednostki tylko z listy: ${UNITS.join(', ')}.
- W polu "ing" wpisz id składnika ze słownika poniżej, jeśli pasuje; inaczej pusty tekst.
${SPICES}
- W krokach napisz, kiedy dodać przyprawy, po nazwie.
- Styl zwięzły i minimalistyczny: krótki tytuł, bez wstępu, 3–7 kroków w trybie rozkazującym, jedno krótkie zdanie na krok, temperatury i czasy w treści (np. „Piekarnik 190°C termoobieg.”, „Piec 15–18 min.”).
${OVEN}
${q.exclude?.length ? `- Nie proponuj: ${q.exclude.join(', ')}.\n` : ''}
Przykład stylu kroków: „Górę camemberta naciąć w kratę.”, „Smażyć na mocno rozgrzanej patelni po 3–4 min z każdej strony.”

Słownik składników (id=nazwa): ${DICTIONARY}`;
}

type Part = { text: string } | { inlineData: { mimeType: string; data: string } };

interface GeminiBody {
  systemInstruction?: { parts: Part[] };
  contents: { role: 'user' | 'model'; parts: Part[] }[];
  generationConfig: Record<string, unknown>;
}

async function callGemini(env: Env, model: string, body: GeminiBody, timeoutMs: number): Promise<Response> {
  const started = Date.now();
  const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': env.GEMINI_API_KEY! },
    body: JSON.stringify(body),
    // Pojedyncze wywołanie nie może wisieć: po tym czasie przechodzimy do następnej próby lub modelu.
    signal: AbortSignal.timeout(timeoutMs),
  }).catch((e: Error) => new Response(JSON.stringify({ error: e.message }), { status: e.name === 'TimeoutError' ? 504 : 500 }));
  console.log(JSON.stringify({ model, status: res.status, ms: Date.now() - started }));
  return res;
}

/**
 * Wysyła prompt do Gemini: model z ustawień, a gdy jest przeciążony lub
 * niedostępny, kolejne darmowe modele. `body` buduje zapytanie dla modelu;
 * `plain` to wersja bez dodatkowych ustawień, gdy model ich nie zna (błąd 400).
 */
async function withFallback<T>(
  env: Env,
  body: (model: string, plain: boolean) => GeminiBody,
  parse: (raw: string) => T,
  timeoutMs = 60_000,
): Promise<{ data: T; model: string } | { error: string }> {
  const models = [...new Set([env.GEMINI_MODEL || 'gemini-3.5-flash', 'gemini-3.1-flash-lite', 'gemini-2.5-flash'])];
  let last = '';
  for (const model of models) {
    for (let attempt = 0; attempt < 2; attempt++) {
      let r = await callGemini(env, model, body(model, false), timeoutMs);
      if (r.status === 400) r = await callGemini(env, model, body(model, true), timeoutMs);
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
      if (!r.ok) return { error: `Gemini: ${r.status} ${(await r.text()).slice(0, 300)}` };
      const data = (await r.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      const raw = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
      console.log(JSON.stringify({ model, chars: raw.length }));
      try {
        return { data: parse(raw), model };
      } catch {
        last = 'Gemini zwrócił nieczytelną odpowiedź. Spróbuj ponownie.';
        break;
      }
    }
  }
  return { error: last || 'Brak dostępnego modelu Gemini.' };
}

/** Odpowiedź w JSON według schematu. */
function generate<T>(env: Env, content: string | Part[], schema: object, temperature = 0.9) {
  return withFallback<T>(
    env,
    (_model, plain) => ({
      contents: [{ role: 'user', parts: typeof content === 'string' ? [{ text: content }] : content }],
      generationConfig: {
        temperature,
        // Limit długości chroni przed zapętloną, nieskończenie długą odpowiedzią.
        maxOutputTokens: 8192,
        responseMimeType: 'application/json',
        ...(plain ? {} : { responseJsonSchema: schema }),
      },
    }),
    (raw) => JSON.parse(raw.replace(/^```json\s*|```$/g, '')) as T,
  );
}

async function suggest(req: Request, env: Env): Promise<Response> {
  const q = (await req.json()) as SuggestRequest;
  const r = await generate<{ recipes?: AiRecipe[] }>(env, prompt(q), SCHEMA);
  if ('error' in r) return json({ error: r.error }, 502);
  return json({ recipes: r.data.recipes ?? [], model: r.model });
}

const VALID_IDS = new Set(INGREDIENTS.map((i) => i.id));

async function profile(req: Request, env: Env): Promise<Response> {
  const q = (await req.json()) as ProfileRequest;
  const text = `Na podstawie wywiadu jedzeniowego opisz po polsku gusta osoby „${q.author}”, tak żeby kucharz mógł dobierać jej przepisy.
W "summary" napisz 3–5 krótkich zdań w trzeciej osobie: co lubi, czego unika, ile ma czasu, jakie kuchnie i smaki, budżet. Bez wstępu i ocen.
W "avoid" podaj id składników ze słownika, których nie je albo na które ma alergię (także wynikające z diety i alergii z otwartej odpowiedzi).
W "prefer" podaj do 15 id składników ze słownika, które pasują do jej gustu.

Wywiad:
${q.interview}

Słownik składników (id=nazwa): ${DICTIONARY}`;
  const r = await generate<ProfileResult>(env, text, PROFILE_SCHEMA);
  if ('error' in r) return json({ error: r.error }, 502);
  const ids = (a: unknown) => (Array.isArray(a) ? a.filter((x): x is string => typeof x === 'string' && VALID_IDS.has(x)) : []);
  return json({ summary: String(r.data.summary ?? ''), avoid: ids(r.data.avoid), prefer: ids(r.data.prefer) });
}

const RECIPE_ITEM = (SCHEMA.properties.recipes as { items: { properties: object; required: string[] } }).items;
const IMPORT_SCHEMA = {
  type: 'object',
  properties: {
    found: { type: 'boolean', description: 'czy w materiale jest przepis (składniki lub sposób przygotowania)' },
    servings: { type: 'integer', description: 'na ile osób jest przepis w źródle; 2, jeśli nie podano' },
    recipe: { type: 'object', properties: RECIPE_ITEM.properties, required: RECIPE_ITEM.required },
  },
  required: ['found', 'servings', 'recipe'],
};

const KIND_LABEL: Record<Source['kind'], string> = {
  strona: 'strony internetowej',
  tiktok: 'opisu filmu z TikToka',
  instagram: 'podpisu posta z Instagrama',
  youtube: 'opisu filmu z YouTube',
};

function importPrompt(from: string): string {
  return `Przepisz przepis z ${from} na zwięzły polski przepis w formacie aplikacji.
- Zachowaj danie, składniki i ilości ze źródła. Przetłumacz na polski, zamień jednostki amerykańskie (cup, oz, lb, tbsp, tsp, °F) na metryczne i łyżki.
- Jeśli źródło podaje składniki bez ilości, oszacuj typowe ilości. Jeśli brakuje kroków, napisz je na podstawie składników i opisu.
- W "servings" wpisz, na ile osób jest przepis w źródle (2, jeśli nie podano); ilości mają odpowiadać tej liczbie.
- Jeśli źródło nie podaje trybu piekarnika, zachowaj temperaturę i wpisz „góra-dół”.
- Pomiń reklamy, hasztagi, historie autora i komentarze.
- Jeśli w materiale nie ma żadnego przepisu (ani składników, ani sposobu przygotowania), ustaw "found" na false i zwróć pusty przepis.
${STYLE.replace('- Ilości podawaj dla podanej liczby osób. ', '- ')}

Słownik składników (id=nazwa): ${DICTIONARY}`;
}

const MAX_IMAGES = 4;

async function importRecipe(req: Request, env: Env): Promise<Response> {
  const q = (await req.json()) as ImportRequest;
  const images = (q.images ?? []).slice(0, MAX_IMAGES).filter((i) => /^image\/(jpeg|png|webp)$/.test(i.mime) && i.data);
  let parts: Part[];
  if (images.length) {
    const from = images.length > 1 ? 'zrzutów ekranu (to kolejne części jednego przepisu)' : 'zrzutu ekranu';
    parts = [
      { text: `${importPrompt(from)}${q.text?.trim() ? `\n\nDopisek użytkownika: ${q.text.trim()}` : ''}` },
      ...images.map((i) => ({ inlineData: { mimeType: i.mime, data: i.data } })),
    ];
  } else {
    const link = q.url?.trim() || findUrl(q.text ?? '');
    const pasted = (link ? (q.text ?? '').replace(link, '') : (q.text ?? '')).trim();
    let source: Source | null = null;
    if (link) {
      source = await fetchSource(link);
      if (!source && pasted.length < 40)
        return json({ error: 'Nie udało się odczytać tego linku. Zrób zrzut ekranu przepisu albo wklej jego tekst.' }, 422);
    } else if (pasted.length < 20) {
      return json({ error: 'Wklej link, tekst przepisu albo dodaj zrzut ekranu.' }, 400);
    }
    const material = [source?.text ?? '', pasted ? `Tekst wklejony przez użytkownika:\n${pasted}` : ''].filter(Boolean).join('\n\n');
    const from = source ? KIND_LABEL[source.kind] : 'wklejonego tekstu';
    parts = [{ text: `${importPrompt(from)}\n\nMateriał:\n<<<\n${material}\n>>>` }];
  }
  const r = await generate<{ found?: boolean; servings?: number; recipe?: AiRecipe }>(env, parts, IMPORT_SCHEMA, 0.3);
  if ('error' in r) return json({ error: r.error }, 502);
  const recipe = r.data.recipe;
  if (!r.data.found || !recipe?.title || !recipe.ingredients?.length) {
    const error = images.length
      ? 'Na zrzucie nie widać przepisu. Spróbuj zrzutu z listą składników.'
      : 'Nie znalazłem przepisu w opisie. Na TikToku i Instagramie przepis bywa tylko w filmie: zrób zrzut ekranu z listą składników albo wklej tekst.';
    return json({ error }, 422);
  }
  const servings = Math.min(20, Math.max(1, Math.round(r.data.servings || 2)));
  const result: ImportResult = { recipe, servings, model: r.model };
  return json(result);
}

const SPICES_SCHEMA = {
  type: 'object',
  properties: { spices: { type: 'array', items: RECIPE_INGREDIENT } },
  required: ['spices'],
};

const SPICE_DICTIONARY = INGREDIENTS.filter((i) => isSpiceId(i.id)).map((i) => `${i.id}=${i.name}`).join('; ');

async function spices(req: Request, env: Env): Promise<Response> {
  const q = (await req.json()) as SpicesRequest;
  if (!q.title || !Array.isArray(q.ingredients) || !Array.isArray(q.steps)) return json({ error: 'Niepełny przepis.' }, 400);
  const text = `Dobierz przyprawy z ilościami do przepisu „${q.title}” dla ${q.servings} os.
- Zwróć tylko przyprawy w tablicy "spices", bez innych składników.
- Uwzględnij każdą przyprawę wymienioną w krokach. Jeśli kroki mówią tylko „doprawić” albo nic nie mówią, dobierz 2–5 typowych dla tego dania.
- Do dań na słodko dodaj tylko to, co naprawdę pasuje (np. cynamon, szczypta soli).
${SPICES}

Składniki:
${q.ingredients.map((x) => `- ${x}`).join('\n')}

Kroki:
${q.steps.map((x, i) => `${i + 1}. ${x}`).join('\n')}

Słownik przypraw (id=nazwa): ${SPICE_DICTIONARY}`;
  const r = await generate<{ spices?: AiRecipe['ingredients'] }>(env, text, SPICES_SCHEMA, 0.3);
  if ('error' in r) return json({ error: r.error }, 502);
  return json({ spices: (r.data.spices ?? []).filter((s) => isSpiceId(s.ing)) });
}

async function chat(req: Request, env: Env): Promise<Response> {
  const q = (await req.json()) as ChatRequest;
  const messages = (Array.isArray(q.messages) ? q.messages : [])
    .filter((m) => (m?.role === 'user' || m?.role === 'model') && typeof m.text === 'string' && m.text.trim())
    .map((m) => ({ role: m.role, text: m.text.slice(0, m.role === 'user' ? MAX_QUESTION : 4000) }));
  const turns = toTurns(messages);
  if (!q.recipe || turns[turns.length - 1]?.role !== 'user') return json({ error: 'Brak przepisu albo pytania.' }, 400);
  const system = `Jesteś doświadczonym kucharzem. Użytkownik ma otwarty poniższy przepis, często właśnie gotuje, i dopytuje o niego.
- Odpowiadaj po polsku, zwięźle: najpierw konkretna odpowiedź w jednym zdaniu, potem najwyżej kilka krótkich zdań lub punktów. Bez wstępu i bez powtarzania przepisu.
- Podawaj konkretne ilości, temperatury i czasy dopasowane do tego przepisu i liczby osób. Przy piekarniku podaj tryb: termoobieg albo góra-dół.
- Gdy zmiana składnika wpływa na inne kroki (czas, kolejność, ilość płynu), napisz, co jeszcze zmienić.
- Przy mięsie, rybach, jajkach i przechowywaniu trzymaj się zasad bezpieczeństwa żywności.
- Zamienniki proponuj najpierw z tego, co jest w lodówce. Nie proponuj niczego, na co domownicy mają alergię.
- Jeśli pytanie nie dotyczy gotowania ani jedzenia, napisz krótko, że pomagasz przy tym przepisie.
- Formatowanie: zwykły tekst, ewentualnie **pogrubienie** i lista z „- ”. Bez nagłówków i tabel.

Przepis:
${String(q.recipe).slice(0, 8000)}

W lodówce: ${String(q.fridge || '(pusto)').slice(0, 4000)}
${q.profile ? `\nDomownicy:\n${String(q.profile).slice(0, 4000)}` : ''}`;
  const r = await withFallback<string>(
    env,
    (model, plain) => ({
      systemInstruction: { parts: [{ text: system }] },
      contents: turns.map((m) => ({ role: m.role, parts: [{ text: m.text }] })),
      generationConfig: {
        // Limit obejmuje też „myślenie” modelu, dlatego jest większy niż sama odpowiedź.
        maxOutputTokens: 4096,
        // Krótkie myślenie, żeby odpowiedź przyszła szybko; modele 2.5 nie znają tego ustawienia.
        ...(plain || model.startsWith('gemini-2') ? {} : { thinkingConfig: { thinkingLevel: 'low' } }),
      },
    }),
    (raw) => {
      if (!raw.trim()) throw new Error('pusta odpowiedź');
      return raw.trim();
    },
    25_000,
  );
  if ('error' in r) return json({ error: r.error }, 502);
  const result: ChatResult = { answer: r.data };
  return json(result);
}

/** Przepustka dla Nastawnika; wydaje ją tylko zalogowany użytkownik (trasa jest w ROUTES). */
const nastawnikPass = async (_req: Request, env: Env) => json({ pass: await issuePass(env.GEMINI_API_KEY!) });

/** Rady do aparatu. Osobna trasa: inna domena (CORS) i przepustka zamiast logowania. */
async function nastawnik(req: Request, env: Env): Promise<Response> {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204 });
  if (req.method !== 'POST') return json({ error: 'Użyj POST' }, 405);
  if (!env.GEMINI_API_KEY) return json({ error: 'Brak klucza Gemini na serwerze (GEMINI_API_KEY).' }, 503);
  const pass = /^Bearer (.+)$/.exec(req.headers.get('authorization') ?? '')?.[1] ?? '';
  if (!(await validPass(pass, env.GEMINI_API_KEY))) return json({ error: 'Przepustka wygasła. Połącz Nastawnik ze Spiżarnią jeszcze raz.' }, 401);
  const q = await readQuery(req);
  if (!q) return json({ error: 'Niepełne albo za duże zapytanie.' }, 400);
  const r = await withFallback<Record<string, unknown>>(
    env,
    (model, plain) => ({
      systemInstruction: { parts: [{ text: q.system }] },
      contents: [{ role: 'user', parts: [...(q.image ? [{ inlineData: { mimeType: 'image/jpeg', data: q.image } }] : []), { text: q.prompt }] }],
      generationConfig: {
        maxOutputTokens: 4096,
        responseMimeType: 'application/json',
        ...(plain ? {} : { responseJsonSchema: ADVICE_SCHEMA }),
        ...(plain || model.startsWith('gemini-2') ? {} : { thinkingConfig: { thinkingLevel: 'low' } }),
      },
    }),
    (raw) => JSON.parse(raw.replace(/^```json\s*|```$/g, '')) as Record<string, unknown>,
    25_000,
  );
  return 'error' in r ? json({ error: r.error }, 502) : json(r.data);
}

const ROUTES: Record<string, (req: Request, env: Env) => Promise<Response>> = {
  '/api/suggest': suggest,
  '/api/profile': profile,
  '/api/import': importRecipe,
  '/api/spices': spices,
  '/api/chat': chat,
  '/api/nastawnik-przepustka': nastawnikPass,
};

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/api/nastawnik') {
      const res = await nastawnik(req, env).catch((e: Error) => json({ error: e.message }, 500));
      for (const [k, v] of Object.entries(corsHeaders(req))) res.headers.set(k, v);
      return res;
    }
    const route = ROUTES[url.pathname];
    if (route) {
      if (req.method !== 'POST') return json({ error: 'Użyj POST' }, 405);
      if (!env.GEMINI_API_KEY) return json({ error: 'Brak klucza Gemini na serwerze (GEMINI_API_KEY).' }, 503);
      if (!(await authorized(req, env))) return json({ error: 'Zaloguj się, żeby korzystać z funkcji AI.' }, 401);
      try {
        return await route(req, env);
      } catch (e) {
        return json({ error: (e as Error).message }, 500);
      }
    }
    return env.ASSETS.fetch(req);
  },
};
