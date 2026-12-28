import { INGREDIENTS, normalize } from '../data/ingredients';
import type { FoodProfile } from './types';

export type QuestionKind = 'single' | 'multi' | 'yesno' | 'open';

export interface Question {
  id: string;
  kind: QuestionKind;
  q: string;
  hint?: string;
  options?: string[];
}

/** Wywiad jedzeniowy: odpowiedzi trafiają do Gemini, a część od razu filtruje planer. */
export const QUESTIONS: Question[] = [
  { id: 'styl', kind: 'single', q: 'Jak się odżywiasz?', options: ['Jem wszystko', 'Fleksitariańsko, mało mięsa', 'Pescetariańsko', 'Wegetariańsko', 'Wegańsko'] },
  { id: 'nie-jem', kind: 'multi', q: 'Czego nie jesz albo nie lubisz?', hint: 'Zaznacz wszystko, co pasuje.', options: ['Grzyby', 'Ryby', 'Owoce morza', 'Wieprzowina', 'Wołowina', 'Nabiał', 'Jajka', 'Orzechy', 'Gluten', 'Kolendra', 'Oliwki', 'Ostre papryczki'] },
  { id: 'alergie', kind: 'open', q: 'Masz alergie albo nietolerancje?', hint: 'Np. laktoza, seler. Zostaw puste, jeśli nie.' },
  { id: 'kuchnie', kind: 'multi', q: 'Jakie kuchnie lubisz najbardziej?', options: ['Polska', 'Włoska', 'Azjatycka', 'Indyjska', 'Meksykańska', 'Bliskowschodnia', 'Śródziemnomorska', 'Amerykańska'] },
  { id: 'ulubione', kind: 'open', q: 'Jakie 3 dania mógłbyś jeść ciągle?' },
  { id: 'czas', kind: 'single', q: 'Ile czasu masz zwykle na gotowanie w tygodniu?', options: ['Do 15 min', '15–30 min', '30–60 min', 'Więcej, lubię gotować'] },
  { id: 'jak-czesto', kind: 'single', q: 'Jak często gotujecie w domu?', options: ['Codziennie', '4–5 razy w tygodniu', '2–3 razy w tygodniu', 'Rzadko'] },
  { id: 'na-zapas', kind: 'yesno', q: 'Lubisz gotować raz na 2–3 dni i jeść resztki?' },
  { id: 'bialko', kind: 'yesno', q: 'Zależy Ci na dużej ilości białka?' },
  { id: 'lekko', kind: 'yesno', q: 'Chcesz jeść lżej albo pilnujesz kalorii?' },
  { id: 'ostre', kind: 'single', q: 'Jak bardzo lubisz ostre jedzenie?', options: ['Wcale', 'Trochę', 'Bardzo'] },
  { id: 'sniadania', kind: 'single', q: 'Jakie śniadania wolisz?', options: ['Wytrawne', 'Na słodko', 'Jedno i drugie', 'Nie jem śniadań'] },
  { id: 'budzet', kind: 'single', q: 'Jaki tygodniowy budżet na jedzenie dla całego domu?', options: ['Do 150 zł', '150–300 zł', '300–500 zł', 'Nie ma znaczenia'] },
  { id: 'nowosci', kind: 'single', q: 'Lubisz próbować nowych rzeczy?', options: ['Wolę sprawdzone', 'Czasem', 'Uwielbiam nowości'] },
  { id: 'sprzet', kind: 'multi', q: 'Jaki masz sprzęt w kuchni?', options: ['Piekarnik', 'Airfryer', 'Mikrofalówka', 'Blender', 'Wolnowar lub multicooker', 'Grill elektryczny'] },
];

export type Answers = Record<string, string | string[]>;

/** Odpowiedź jako tekst (puste: brak odpowiedzi). */
export function answerText(a: Answers[string] | undefined): string {
  if (a == null) return '';
  return Array.isArray(a) ? a.join(', ') : a.trim();
}

/** Odpowiedzi w formie do przeczytania przez Gemini. */
export function interviewText(answers: Answers): string {
  return QUESTIONS.map((q) => {
    const a = answerText(answers[q.id]);
    return a ? `${q.q} ${a}` : null;
  })
    .filter(Boolean)
    .join('\n');
}

const byPattern = (re: RegExp) => INGREDIENTS.filter((i) => re.test(normalize(`${i.id} ${i.name}`))).map((i) => i.id);
const byCategory = (c: string, except: RegExp = /$^/) =>
  INGREDIENTS.filter((i) => i.category === c && !except.test(normalize(`${i.id} ${i.name}`))).map((i) => i.id);

const FISH = /losos|dorsz|tunczyk|makrel|sledz|ryb|pstrag|mintaj|sardyn|szprot|krewet|kalmar|malz|owoce morza|osmiorn/;

/** Odpowiedzi z listy wyboru zamienione na składniki, których planer nie proponuje. */
export const AVOID_OPTIONS: Record<string, () => string[]> = {
  Grzyby: () => byPattern(/pieczark|grzyb|boczniak|kurki|shiitake/),
  Ryby: () => byPattern(/losos|dorsz|tunczyk|makrel|sledz|ryb|pstrag|mintaj|sardyn|szprot/),
  'Owoce morza': () => byPattern(/krewet|kalmar|malz|owoce morza|osmiorn/),
  Wieprzowina: () => byPattern(/boczek|wieprz|kielbas|szynk|schab|karkow|salami|chorizo|parowk|smalec|kabanos/),
  Wołowina: () => byPattern(/wolow|stek|antrykot|rostbef/),
  Nabiał: () => byCategory('nabial', /jajk|bez laktozy|roslinn/),
  Jajka: () => byPattern(/^jajk|jajka/),
  Orzechy: () => byPattern(/orzech|migdal|nerkowc|pistacj|arachid/),
  Gluten: () => [...byCategory('pieczywo'), ...byPattern(/^maka|makaron|kuskus|bulgur|kasza manna|panko|tortill|bulk/)],
  Kolendra: () => byPattern(/kolendr/),
  Oliwki: () => byPattern(/oliwk/),
  'Ostre papryczki': () => byPattern(/chili|jalapeno|sriracha|cayenne|harissa|ostra papryczka|papryka.ostra/),
};

/** W słowniku leżą przy mięsie, ale są roślinne. */
const PLANT = new Set(['tofu', 'tempeh']);

const STYLE_AVOID: Record<string, () => string[]> = {
  Pescetariańsko: () => byCategory('mieso', FISH).filter((id) => !PLANT.has(id)),
  Wegetariańsko: () => byCategory('mieso').filter((id) => !PLANT.has(id)),
  Wegańsko: () => [...byCategory('mieso').filter((id) => !PLANT.has(id)), ...byCategory('nabial', /bez laktozy|roslinn/), ...byPattern(/^miod/)],
};

/** Składniki, których dana osoba nie je, wprost z odpowiedzi (bez czekania na Gemini). */
export function avoidFromAnswers(answers: Answers): string[] {
  const picked = answers['nie-jem'];
  return [...new Set((Array.isArray(picked) ? picked : []).flatMap((o) => AVOID_OPTIONS[o]?.() ?? []))];
}

const styleAvoid = (answers: Answers): string[] => {
  const style = answers['styl'];
  return typeof style === 'string' && STYLE_AVOID[style] ? STYLE_AVOID[style]() : [];
};

/**
 * Czego nie proponować w domu: to, czego ktoś nie je lub na co ma alergię,
 * oraz mięso tylko wtedy, gdy nikt w domu go nie je (dieta jednej osoby
 * nie wyklucza dań dla wszystkich, tym zajmuje się Gemini).
 */
export function householdAvoid(profiles: FoodProfile[]): Set<string> {
  const ids = new Set(profiles.flatMap((p) => [...avoidFromAnswers(p.answers), ...(p.avoid ?? [])]));
  if (profiles.length) {
    const [first, ...rest] = profiles.map((p) => new Set(styleAvoid(p.answers)));
    for (const id of first) if (rest.every((s) => s.has(id))) ids.add(id);
  }
  return ids;
}

export function householdPrefer(profiles: FoodProfile[]): Set<string> {
  const avoid = householdAvoid(profiles);
  return new Set(profiles.flatMap((p) => p.prefer ?? []).filter((id) => !avoid.has(id)));
}

/** Tekst profilu dla promptu Gemini: podsumowania osób i twarde ograniczenia. */
export function profileForAi(profiles: FoodProfile[]): string | undefined {
  if (!profiles.length) return undefined;
  const parts = profiles.map((p) => {
    const hard = [answerText(p.answers['styl']), answerText(p.answers['nie-jem']), answerText(p.answers['alergie'])]
      .filter(Boolean)
      .join('; ');
    return `${p.author}: ${p.summary || interviewText(p.answers)}${hard ? `\nOgraniczenia ${p.author}: ${hard}` : ''}`;
  });
  return parts.join('\n\n');
}
