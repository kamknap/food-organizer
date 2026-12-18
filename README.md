# Spiżarnia (food organizer)

Aplikacja webowa (PWA) do zarządzania jedzeniem: wirtualna lodówka, przepisy dopasowane do tego, co masz, wspólna lista zakupów. Działa na Androidzie i iPhonie (instalacja z przeglądarki) oraz na komputerze. Całość mieści się w darmowych planach.

## Co już działa (etap 1)

- **Lodówka**: wyszukiwarka ~130 ogólnych składników (bez polskich znaków też działa), ilości z jednostkami, daty ważności i „zużyj najpierw”.
- **Przepisy**: 24 przepisy startowe w zwięzłym formacie, filtr posiłku (śniadanie, lunch, obiad, kolacja, na słodko) i tagów (vege, wysokobiałkowe, do 20 min), wyszukiwarka.
- Zakładki **Mogę zrobić** i **Dokup** (1–3 brakujące składniki, przyprawy się nie liczą) z szacunkowym kosztem w zł.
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
3. **Authentication → Providers → Google**: włącz i wklej Client ID / Secret z Google Cloud Console (OAuth client typu „Web”, redirect URI podany przez Supabase). Logowanie linkiem e-mail działa bez tego kroku.
4. **Authentication → URL Configuration**: dodaj adres aplikacji (np. `https://spizarnia.pages.dev`) do Site URL i Redirect URLs.
5. **Project Settings → API**: skopiuj `Project URL` i `anon public key` do `.env.local` (wzór w `.env.example`) oraz do zmiennych środowiskowych hostingu.

Darmowy projekt Supabase jest wstrzymywany po 7 dniach bez żadnej aktywności; wznawia się go w panelu jednym kliknięciem, dane zostają.

## Hosting (Cloudflare Pages, darmowo)

Cloudflare → Workers & Pages → Create → Pages → połącz z tym repozytorium:

- Build command: `npm run build`
- Output directory: `dist`
- Zmienne: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`

Plik `public/_redirects` obsługuje odświeżanie podstron.

## Struktura

- `src/data/ingredients.ts`: słownik składników z orientacyjnymi cenami opakowań.
- `src/data/recipes.ts`: przepisy startowe.
- `src/lib/matching.ts`: dopasowanie przepisów do lodówki, koszt, zużycie.
- `src/lib/parse.ts`: rozbiór przepisu wklejonego z notatek.
- `src/store/`: dane lokalne lub Supabase (wspólny interfejs) i synchronizacja.
- `supabase/schema.sql`: tabele, uprawnienia (RLS), gospodarstwo i kod zaproszenia.

## Następne etapy

2. Gemini Flash: wywiad o gustach, generowanie przepisów (ok. 50% według profilu), planer posiłków na N dni z lajkowaniem i listą zakupów.
3. Oszczędzanie: łączenie posiłków na kilka dni, dokładniejsze ceny, kopia na Dysku Google, skaner kodów kreskowych.
