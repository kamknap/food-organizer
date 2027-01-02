# Spiżarnia (food organizer)

Aplikacja webowa (PWA) do zarządzania jedzeniem: wirtualna lodówka, przepisy dopasowane do tego, co masz, wspólna lista zakupów. Działa na Androidzie i iPhonie (instalacja z przeglądarki) oraz na komputerze. Całość mieści się w darmowych planach.

## Co już działa (etap 1)

- **Lodówka**: wyszukiwarka ~130 ogólnych składników (bez polskich znaków też działa), ilości z jednostkami, daty ważności i „zużyj najpierw”.
- **Przepisy**: ponad 100 przepisów startowych w zwięzłym formacie, filtr posiłku (śniadanie, lunch, obiad, kolacja, na słodko) i tagów (vege, wysokobiałkowe, do 20 min), wyszukiwarka.
- Zakładki **Mogę zrobić** i **Dokup** (1–3 brakujące składniki) z szacunkowym kosztem w zł.
- **Przyprawy** w każdym przepisie, do którego pasują: osobna, opcjonalna grupa z ilością w łyżeczkach i gramach. Ich brak nie przenosi dania do „Dokup”.
- **Zapytaj Gemini** w każdym przepisie: krótka rozmowa o otwartym daniu (zamiana składników, czasy, technika). Gemini zna przepis, liczbę osób i lodówkę.
- **Porcje**: przeliczanie ilości na liczbę osób; dopasowanie do lodówki uwzględnia ilości.
- **Ulubione**, **własne przepisy** (z wklejaniem przepisu z notatek), „Ugotowane” odejmuje składniki z lodówki.
- **Wspólna lista zakupów**: dopisywanie, odhaczanie, „Przenieś kupione do lodówki”, synchronizacja na żywo między telefonami (po podłączeniu Supabase).

## Uruchomienie lokalne

```bash
npm install
npm run dev      # http://localhost:5173
npm test         # testy logiki
npm run build
```

Bez pliku `.env.local` aplikacja działa w **trybie lokalnym** (dane tylko w tej przeglądarce).

## Konfiguracja synchronizacji (Supabase, darmowo)

1. Załóż projekt na [supabase.com](https://supabase.com) (plan Free, region np. Frankfurt).
2. **SQL Editor → New query**: wklej zawartość `supabase/schema.sql` i uruchom.
3. **Authentication → Sign In / Providers → Email**: wyłącz „Confirm email”. Logowanie jest e-mailem i hasłem, więc aplikacja nie wysyła maili (darmowy plan pozwala tylko na kilka maili na godzinę). Opcjonalnie Google: skonfiguruj dostawcę w Supabase i ustaw `VITE_GOOGLE_LOGIN=true`.
4. **Authentication → URL Configuration**: dodaj adres aplikacji (np. `https://spizarnia.pages.dev`) do Site URL i Redirect URLs.
5. **Project Settings → API**: `Project URL` (bez `/rest/v1/`) i klucz `publishable` wpisz do `.env.production` (dla wersji online) lub `.env.local` (lokalnie).

Darmowy projekt Supabase jest wstrzymywany po 7 dniach bez żadnej aktywności; wznawia się go w panelu jednym kliknięciem, dane zostają.

## Hosting (Cloudflare Workers, darmowo)

Cloudflare → Workers & Pages → Create → Import a repository → `food-organizer`:

- Build command: `npm run build`
- Deploy command: `npx wrangler deploy` (konfiguracja w `wrangler.jsonc`)

Adres i publiczny klucz Supabase są w `.env.production`, więc w Cloudflare nie trzeba ustawiać zmiennych. Odświeżanie podstron obsługuje `not_found_handling: single-page-application`.

## Gemini (propozycje i przepisy z AI)

Serwer `worker/index.ts` (ten sam Worker co aplikacja) obsługuje `/api/suggest`, `/api/import`, `/api/profile`, `/api/spices` (przyprawy do zapisanego przepisu) i `/api/chat` (pytania o otwarty przepis) i woła Gemini. Klucz nigdy nie trafia do przeglądarki.

1. [Google AI Studio](https://aistudio.google.com/apikey) → Create API key (darmowy plan).
2. Cloudflare → Workers & Pages → `food-organizer` → Settings → Variables and secrets → Add → typ **Secret**, nazwa `GEMINI_API_KEY`, wartość: klucz.
3. Model ustawia `GEMINI_MODEL` w `wrangler.jsonc` (domyślnie `gemini-3.5-flash`, przy braku modelu serwer próbuje `gemini-2.5-flash`).

Z API korzystają tylko zalogowani użytkownicy (serwer sprawdza token w Supabase). W darmowym planie Google może używać zapytań do ulepszania swoich modeli.

### Nastawnik

[Nastawnik](https://kamknap.github.io/fuji/) (asystent aparatu) korzysta z tego samego klucza przez `/api/nastawnik` (`worker/nastawnik.ts`). W Spiżarni: **Ustawienia → Połącz Nastawnik**. Telefon dostaje przepustkę ważną 180 dni, która działa tylko w tym jednym miejscu. Zmiana `GEMINI_API_KEY` unieważnia wszystkie przepustki.

## Jak dobierane są dania

Planer, „Znajdź przepis” i listy „Mogę zrobić” / „Dokup” korzystają z historii (`meal_history`): co było wybrane, ugotowane i odrzucone.

- Danie z ostatniego tygodnia spada na koniec kolejki i wraca stopniowo przez kilka tygodni.
- Aplikacja uczy się, które składniki zwykle wybieracie, a które odrzucacie. Co druga propozycja pomija gust, żeby odkrywać nowe dania.
- Kolejne dania w planie unikają tego samego głównego składnika.
- Gemini dostaje historię i nie proponuje dań, które już były.

Istniejąca baza Supabase wymaga jednorazowego uruchomienia `supabase/historia-dan.sql`. Bez tego historia jest osobna na każdym telefonie.

## Struktura

- `src/data/ingredients.ts`: słownik składników z orientacyjnymi cenami opakowań.
- `src/data/recipes.ts`, `src/data/recipes-more.ts`: przepisy startowe.
- `src/data/spices.ts`, `src/lib/spices.ts`: przyprawy, waga łyżeczki, wyświetlanie ilości.
- `src/lib/recommend.ts`: historia dań, nauka gustu, różnorodność.
- `src/lib/matching.ts`: dopasowanie przepisów do lodówki, koszt, zużycie.
- `src/lib/parse.ts`: rozbiór przepisu wklejonego z notatek.
- `src/store/`: dane lokalne lub Supabase (wspólny interfejs) i synchronizacja.
- `worker/index.ts`: serwer Cloudflare, `/api/suggest` (Gemini).
- `supabase/schema.sql`: tabele, uprawnienia (RLS), gospodarstwo i kod zaproszenia.

## Następne etapy

2. Gemini Flash: wywiad o gustach, generowanie przepisów (ok. 50% według profilu), planer posiłków na N dni z lajkowaniem i listą zakupów.
3. Oszczędzanie: łączenie posiłków na kilka dni, dokładniejsze ceny, kopia na Dysku Google, skaner kodów kreskowych.
