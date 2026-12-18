import { guessIngredient } from '../data/ingredients';
import type { RecipeIngredient, Unit } from './types';

const UNIT_WORDS: [RegExp, Unit][] = [
  [/^(kg|kilogram\w*)$/, 'kg'],
  [/^(g|gr|gram\w*|dag)$/, 'g'],
  [/^(ml|mililitr\w*)$/, 'ml'],
  [/^(l|litr\w*)$/, 'l'],
  [/^(szt|sztuk\w*)\.?$/, 'szt'],
  [/^łyżecz\w*$/, 'łyżeczka'],
  [/^łyż\w*$/, 'łyżka'],
  [/^szczypt\w*$/, 'szczypta'],
  [/^garś\w*|garści\w*$/, 'garść'],
  [/^ząb\w*$/, 'ząbek'],
  [/^(opak\w*|paczk\w*)\.?$/, 'opak'],
  [/^plast\w*$/, 'plaster'],
];

const VAGUE = /^(trochę|troche|odrobin\w*|garść|do smaku|opcjonalnie)(?=\s|$)/i;

function parseNumber(s: string): number | undefined {
  const t = s.replace(',', '.').replace('½', '0.5').replace('¼', '0.25').replace('¾', '0.75');
  if (/^\d+\/\d+$/.test(t)) {
    const [a, b] = t.split('/').map(Number);
    return b ? a / b : undefined;
  }
  // Zakres „3–4” bierzemy jako górną wartość.
  const range = t.match(/^(\d+(?:\.\d+)?)[-–](\d+(?:\.\d+)?)$/);
  if (range) return Number(range[2]);
  const n = Number(t);
  return Number.isFinite(n) ? n : undefined;
}

function matchUnit(word: string): Unit | undefined {
  const w = word.toLowerCase().replace(/[().,]/g, '');
  return UNIT_WORDS.find(([re]) => re.test(w))?.[1];
}

/** Rozbiera jedną linię składnika, np. „Camembert 250g” albo „2 łyżeczki pestek dyni”. */
export function parseIngredientLine(line: string): RecipeIngredient {
  let text = line.replace(/^[\s•\-*–·]+/, '').trim();
  const optional = /\(?opcjonalnie\)?/i.test(text);
  text = text.replace(/\s*\(?opcjonalnie\)?/i, '').trim();

  let amount: number | undefined;
  let unit: Unit | undefined;
  let name = text;
  let vague: string | undefined;

  // Wzór: ilość na początku („2 dojrzałe awokado”, „1 łyżka oliwy”).
  const lead = text.match(/^(\d+(?:[.,]\d+)?(?:\/\d+)?(?:[-–]\d+)?|[½¼¾])\s*([^\s\d]+)?\s*(.*)$/);
  // Wzór: ilość na końcu („Camembert 250g”, „Oliwa z oliwek (1 łyżka)”).
  const tail = text.match(/^(.*?)[\s(]+(\d+(?:[.,]\d+)?(?:[-–]\d+)?)\s*([^\s\d)]+)?\)?$/);

  if (lead) {
    amount = parseNumber(lead[1]);
    const u = lead[2] ? matchUnit(lead[2]) : undefined;
    if (u) {
      unit = u;
      name = lead[3];
    } else {
      name = [lead[2], lead[3]].filter(Boolean).join(' ');
      unit = 'szt';
    }
  } else if (tail) {
    const u = tail[3] ? matchUnit(tail[3]) : undefined;
    if (u || !tail[3]) {
      name = tail[1];
      amount = parseNumber(tail[2]);
      unit = u ?? 'szt';
    }
  } else {
    const v = text.match(VAGUE);
    if (v) {
      vague = v[0].toLowerCase();
      name = text.slice(v[0].length).trim();
    }
  }

  name = name.replace(/^(z|ze)\s+/i, '').trim();
  name = name.charAt(0).toUpperCase() + name.slice(1);
  const ing = guessIngredient(name);
  const alt = / lub | albo /i.test(name)
    ? name
        .split(/ lub | albo /i)
        .slice(1)
        .map((p) => guessIngredient(p)?.id)
        .filter((id): id is string => !!id && id !== ing?.id)
    : undefined;

  return {
    ...(ing ? { ing: ing.id } : {}),
    name: name || line.trim(),
    ...(amount != null ? { amount, unit } : {}),
    ...(vague ? { text: vague } : {}),
    ...(optional ? { optional } : {}),
    ...(alt?.length ? { alt } : {}),
  };
}

export interface ParsedRecipe {
  title: string;
  ingredients: RecipeIngredient[];
  steps: string[];
}

/**
 * Rozbiera przepis wklejony z notatek: pierwsza linia bez punktora to tytuł,
 * linie z punktorem to składniki, numerowane to kroki.
 */
export function parseRecipeText(raw: string): ParsedRecipe {
  const lines = raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  let title = '';
  const ingredients: RecipeIngredient[] = [];
  const steps: string[] = [];
  let inSteps = false;
  for (const line of lines) {
    const step = line.match(/^(\d+)[.)]\s+(.*)$/);
    if (step) {
      inSteps = true;
      steps.push(step[2]);
      continue;
    }
    if (/^[•\-*–·]/.test(line)) {
      ingredients.push(parseIngredientLine(line));
      continue;
    }
    if (!title && !ingredients.length && !steps.length) {
      title = line.replace(/[:.]$/, '');
      continue;
    }
    if (/^(składniki|przygotowanie|sposób)/i.test(line)) {
      inSteps = /^(przygotowanie|sposób)/i.test(line);
      continue;
    }
    // Kontynuacja poprzedniego kroku (zawinięta linia) albo składnik bez punktora.
    if (inSteps && steps.length) steps[steps.length - 1] += ' ' + line;
    else ingredients.push(parseIngredientLine(line));
  }
  return { title, ingredients, steps };
}
