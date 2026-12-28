import { MORE_INGREDIENTS } from './ingredients-more';
import type { Ingredient, IngredientCategory, Unit } from '../lib/types';

/**
 * Słownik ogólnych składników. Ceny są orientacyjne (zł za typowe opakowanie)
 * i służą tylko do szacowania kosztu zakupów.
 */
type Row = [id: string, name: string, unit: Unit, price?: number, pack?: number, extra?: Partial<Ingredient>];

const group = (category: IngredientCategory, rows: Row[]): Ingredient[] =>
  rows.map(([id, name, unit, price, pack, extra]) => ({ id, name, category, unit, price, pack, ...extra }));

export const INGREDIENTS: Ingredient[] = [
  ...group('nabial', [
    ['jajka', 'Jajka', 'szt', 12, 10, { aliases: ['jajko', 'jaja'] }],
    ['mleko', 'Mleko', 'ml', 4, 1000],
    ['maslo', 'Masło', 'g', 7.5, 200],
    ['smietana', 'Śmietana 18%', 'ml', 4, 200],
    ['smietanka', 'Śmietanka 30%', 'ml', 6, 200, { aliases: ['śmietanka kremówka'] }],
    ['jogurt-naturalny', 'Jogurt naturalny', 'g', 3, 400],
    ['jogurt-grecki', 'Jogurt grecki', 'g', 5, 400],
    ['twarog', 'Twaróg', 'g', 5, 250],
    ['serek-wiejski', 'Serek wiejski', 'g', 3.5, 200],
    ['ser-zolty', 'Ser żółty', 'g', 7, 150, { aliases: ['gouda', 'ser'] }],
    ['mozzarella', 'Mozzarella', 'g', 4.5, 125],
    ['parmezan', 'Parmezan', 'g', 10, 100],
    ['feta', 'Feta', 'g', 7, 200, { aliases: ['ser sałatkowy'] }],
    ['halloumi', 'Halloumi', 'g', 12, 200],
    ['camembert', 'Camembert', 'g', 8, 250],
    ['skyr', 'Skyr', 'g', 4, 150],
  ]),
  ...group('mieso', [
    ['piers-kurczaka', 'Pierś z kurczaka', 'g', 15, 500, { aliases: ['kurczak', 'filet z kurczaka'] }],
    ['udka-kurczaka', 'Udka z kurczaka', 'g', 12, 1000],
    ['piers-indyka', 'Pierś z indyka', 'g', 18, 500, { aliases: ['indyk'] }],
    ['mieso-mielone', 'Mięso mielone', 'g', 14, 500, { aliases: ['mielone'] }],
    ['boczek', 'Boczek', 'g', 8, 200],
    ['szynka', 'Szynka', 'g', 7, 150],
    ['kielbasa', 'Kiełbasa', 'g', 12, 400],
    ['losos', 'Łosoś', 'g', 25, 250],
    ['tunczyk', 'Tuńczyk w puszce', 'g', 7, 170],
    ['krewetki', 'Krewetki', 'g', 25, 250],
  ]),
  ...group('warzywa', [
    ['cebula', 'Cebula', 'szt', 0.8, 1],
    ['czerwona-cebula', 'Czerwona cebula', 'szt', 1, 1],
    ['czosnek', 'Czosnek', 'ząbek', 2, 10],
    ['ziemniaki', 'Ziemniaki', 'g', 4, 1000],
    ['batat', 'Batat', 'g', 9, 1000],
    ['marchew', 'Marchew', 'szt', 0.5, 1],
    ['pietruszka', 'Natka pietruszki', 'opak', 3, 1],
    ['koperek', 'Koperek', 'opak', 3, 1],
    ['szczypiorek', 'Szczypiorek', 'opak', 3, 1],
    ['pomidor', 'Pomidor', 'szt', 1.5, 1],
    ['pomidorki-koktajlowe', 'Pomidorki koktajlowe', 'g', 7, 250],
    ['ogorek', 'Ogórek', 'szt', 2, 1],
    ['papryka', 'Papryka', 'szt', 3, 1, { aliases: ['czerwona papryka'] }],
    ['cukinia', 'Cukinia', 'szt', 4, 1],
    ['baklazan', 'Bakłażan', 'szt', 5, 1],
    ['brokul', 'Brokuł', 'szt', 5, 1],
    ['kalafior', 'Kalafior', 'szt', 7, 1],
    ['pieczarki', 'Pieczarki', 'g', 6, 500],
    ['szpinak', 'Szpinak świeży', 'g', 6, 150],
    ['rukola', 'Rukola', 'g', 5, 100],
    ['salata', 'Sałata', 'szt', 4, 1, { aliases: ['mix sałat'] }],
    ['awokado', 'Awokado', 'szt', 5, 1],
    ['kukurydza', 'Kukurydza z puszki', 'g', 4, 340],
    ['ciecierzyca', 'Ciecierzyca z puszki', 'g', 4, 400],
    ['fasola-czerwona', 'Fasola czerwona z puszki', 'g', 4, 400],
    ['soczewica', 'Soczewica czerwona', 'g', 7, 400],
    ['imbir', 'Imbir', 'g', 3, 100],
    ['chili', 'Papryczka chili', 'szt', 1, 1],
    ['por', 'Por', 'szt', 3, 1],
    ['seler-naciowy', 'Seler naciowy', 'opak', 5, 1],
  ]),
  ...group('owoce', [
    ['jablko', 'Jabłko', 'szt', 1, 1],
    ['banan', 'Banan', 'szt', 1, 1],
    ['gruszka', 'Gruszka', 'szt', 1.5, 1],
    ['winogrona', 'Winogrona', 'g', 9, 500, { aliases: ['winogrono'] }],
    ['cytryna', 'Cytryna', 'szt', 1.5, 1],
    ['limonka', 'Limonka', 'szt', 1.5, 1],
    ['borowki', 'Borówki', 'g', 8, 125],
    ['truskawki', 'Truskawki', 'g', 10, 500],
    ['maliny', 'Maliny', 'g', 8, 125],
  ]),
  ...group('pieczywo', [
    ['chleb', 'Chleb', 'plaster', 6, 15],
    ['bulki', 'Bułki', 'szt', 1, 1],
    ['bagietka', 'Bagietka', 'szt', 4, 1],
    ['tortilla', 'Tortilla', 'szt', 7, 6, { aliases: ['placki tortilli', 'wrap'] }],
    ['ciasto-francuskie', 'Ciasto francuskie', 'opak', 6, 1],
  ]),
  ...group('suche', [
    ['ryz', 'Ryż', 'g', 5, 1000],
    ['ryz-basmati', 'Ryż basmati', 'g', 8, 1000, { aliases: ['basmati'] }],
    ['ryz-arborio', 'Ryż arborio', 'g', 9, 500],
    ['makaron', 'Makaron', 'g', 5, 500, { aliases: ['spaghetti', 'penne'] }],
    ['kasza-bulgur', 'Kasza bulgur', 'g', 5, 400],
    ['kasza-gryczana', 'Kasza gryczana', 'g', 5, 400],
    ['kuskus', 'Kuskus', 'g', 5, 400],
    ['platki-owsiane', 'Płatki owsiane', 'g', 4, 500],
    ['maka', 'Mąka pszenna', 'g', 3.5, 1000],
    ['cukier', 'Cukier', 'g', 4, 1000, { staple: true }],
    ['proszek-do-pieczenia', 'Proszek do pieczenia', 'opak', 1, 1],
    ['kakao', 'Kakao', 'g', 7, 150],
    ['czekolada', 'Czekolada gorzka', 'g', 6, 100],
    ['orzechy-wloskie', 'Orzechy włoskie', 'g', 10, 200],
    ['pestki-dyni', 'Pestki dyni', 'g', 6, 200],
    ['pestki-slonecznika', 'Pestki słonecznika', 'g', 3, 200],
    ['bulka-tarta', 'Bułka tarta', 'g', 3, 450],
    ['mleko-kokosowe', 'Mleko kokosowe', 'ml', 6, 400],
    ['pomidory-krojone', 'Pomidory krojone z puszki', 'g', 4, 400, { aliases: ['passata', 'pomidory z puszki'] }],
    ['koncentrat-pomidorowy', 'Koncentrat pomidorowy', 'g', 3, 200],
    ['bulion', 'Bulion (kostka)', 'szt', 3, 6, { aliases: ['bulion warzywny', 'bulion drobiowy', 'kostka rosołowa'] }],
    ['wino-biale', 'Białe wino', 'ml', 25, 750],
  ]),
  ...group('przyprawy', [
    ['sol', 'Sól', 'szczypta', 2, 1000, { staple: true }],
    ['pieprz', 'Pieprz', 'szczypta', 4, 50, { staple: true }],
    ['olej', 'Olej', 'łyżka', 9, 60, { staple: true, aliases: ['olej rzepakowy'] }],
    ['oliwa', 'Oliwa z oliwek', 'łyżka', 30, 60, { staple: true }],
    ['papryka-slodka', 'Papryka słodka mielona', 'łyżeczka', 3, 20, { staple: true, aliases: ['papryka słodka', 'papryka mielona'] }],
    ['papryka-wedzona', 'Papryka wędzona', 'łyżeczka', 4, 20],
    ['oregano', 'Oregano', 'łyżeczka', 3, 20, { staple: true }],
    ['bazylia-suszona', 'Bazylia suszona', 'łyżeczka', 3, 20, { staple: true }],
    ['czosnek-granulowany', 'Czosnek granulowany', 'łyżeczka', 3, 20, { staple: true, aliases: ['czosnek w proszku', 'czosnek suszony'] }],
    ['kmin-rzymski', 'Kmin rzymski', 'łyżeczka', 4, 20, { aliases: ['kumin', 'cumin', 'kumin mielony'] }],
    ['curry', 'Curry', 'łyżeczka', 4, 20],
    ['garam-masala', 'Garam masala', 'łyżeczka', 5, 20],
    ['kurkuma', 'Kurkuma', 'łyżeczka', 4, 20, { aliases: ['kurkuma mielona'] }],
    ['cynamon', 'Cynamon', 'łyżeczka', 3, 20, { aliases: ['cynamon mielony'] }],
    ['rozmaryn', 'Rozmaryn', 'łyżeczka', 3, 10],
    ['bazylia-swieza', 'Bazylia świeża', 'opak', 5, 1],
    ['cukier-waniliowy', 'Cukier waniliowy', 'opak', 1, 1],
  ]),
  ...group('sosy', [
    ['sos-sojowy', 'Sos sojowy', 'łyżka', 8, 10],
    ['majonez', 'Majonez', 'łyżka', 8, 20],
    ['musztarda', 'Musztarda', 'łyżeczka', 4, 60],
    ['ketchup', 'Ketchup', 'łyżka', 6, 30],
    ['pesto', 'Pesto', 'łyżka', 10, 12],
    ['miod', 'Miód', 'łyżeczka', 20, 80],
    ['konfitura-zurawina', 'Konfitura z żurawiny', 'łyżka', 9, 15],
    ['dzem', 'Dżem', 'łyżka', 7, 20],
    ['maslo-orzechowe', 'Masło orzechowe', 'łyżka', 12, 20],
    ['ocet', 'Ocet', 'łyżka', 3, 30, { staple: true }],
  ]),
  ...group('mrozonki', [
    ['groszek', 'Groszek mrożony', 'g', 6, 450],
    ['mieszanka-warzyw', 'Mieszanka warzyw mrożona', 'g', 8, 450],
    ['owoce-mrozone', 'Owoce mrożone', 'g', 9, 450],
  ]),
  ...MORE_INGREDIENTS,
];

const byId = new Map(INGREDIENTS.map((i) => [i.id, i]));

export const getIngredient = (id: string | null | undefined): Ingredient | undefined =>
  id ? byId.get(id) : undefined;

export const normalize = (s: string): string =>
  s
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ł/g, 'l')
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const index = INGREDIENTS.map((i) => ({
  ing: i,
  keys: [i.name, ...(i.aliases ?? [])].map(normalize),
}));

/** Składnik, którego nazwa lub alias dokładnie odpowiada tekstowi. */
export function findExact(text: string): Ingredient | undefined {
  const q = normalize(text);
  return index.find(({ keys }) => keys.includes(q))?.ing;
}

/** Wyszukiwanie po nazwie i aliasach: najpierw dopasowania od początku słowa. */
export function searchIngredients(query: string, limit = 8): Ingredient[] {
  const q = normalize(query);
  if (!q) return [];
  const scored: { ing: Ingredient; score: number }[] = [];
  for (const { ing, keys } of index) {
    let best = -1;
    for (const k of keys) {
      if (k === q) best = Math.max(best, 3);
      // Całe słowo wygrywa z początkiem dłuższego: „mąka” to Mąka pszenna, nie Makaron.
      else if (k.split(' ').includes(q)) best = Math.max(best, 2.5);
      else if (k.startsWith(q)) best = Math.max(best, 2);
      else if (k.split(' ').some((w) => w.startsWith(q))) best = Math.max(best, 1);
      else if (k.includes(q)) best = Math.max(best, 0);
    }
    if (best >= 0) scored.push({ ing, score: best });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.ing.name.length - b.ing.name.length || a.ing.name.localeCompare(b.ing.name, 'pl'))
    .slice(0, limit)
    .map((s) => s.ing);
}

/** Najlepsze dopasowanie dowolnego tekstu (np. „Trochę orzechów włoskich”) do słownika. */
export function guessIngredient(text: string): Ingredient | undefined {
  // Dokładna nazwa ma pierwszeństwo: „kumin mielony” to przyprawa, nie mięso mielone.
  const exact = findExact(text);
  if (exact) return exact;
  const t = ' ' + normalize(text) + ' ';
  let best: { ing: Ingredient; len: number } | undefined;
  for (const { ing, keys } of index) {
    for (const k of keys) {
      // Porównujemy rdzenie słów, żeby „orzechów włoskich” trafiło w „orzechy włoskie”.
      const stems = k.split(' ').map((w) => w.slice(0, Math.max(3, w.length - 2)));
      const words = t.trim().split(' ');
      const ok = stems.every((s) => words.some((w) => w.startsWith(s)));
      if (ok && (!best || k.length > best.len)) best = { ing, len: k.length };
    }
  }
  return best?.ing;
}
