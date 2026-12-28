import { recipeNutrition } from './nutrition';
import { amountText } from './spices';
import type { FridgeItem, Recipe } from './types';
import { formatQuantity } from './units';

export interface ChatMessage {
  role: 'user' | 'model';
  text: string;
}

/** Zapytanie do /api/chat: rozmowa o jednym, otwartym przepisie. */
export interface ChatRequest {
  /** Przepis jako tekst, już przeliczony na wybraną liczbę osób. */
  recipe: string;
  fridge?: string;
  profile?: string;
  messages: ChatMessage[];
}

export interface ChatResult {
  answer: string;
}

export const MAX_QUESTION = 1000;
/** Tyle ostatnich wiadomości pamięta Gemini; starsze tylko zużywałyby limit. */
const MAX_TURNS = 12;

/** Przepis dokładnie taki, jaki widać na ekranie (z ilościami dla wybranej liczby osób). */
export function recipeForChat(r: Recipe, servings: number): string {
  const scale = servings / r.servings;
  const n = recipeNutrition(r, servings).perServing;
  const lines = r.ingredients.map((ri) => {
    const q = amountText(ri, scale);
    return `- ${ri.name}${q ? `: ${q}` : ''}${ri.optional ? ' (opcjonalnie)' : ''}`;
  });
  return [
    `${r.title}, ilości na ${servings} os.${r.time_min ? `, ${r.time_min} min` : ''}`,
    n.kcal > 0
      ? `Porcja (orientacyjnie): ${Math.round(n.kcal)} kcal, białko ${Math.round(n.protein)} g, tłuszcz ${Math.round(n.fat)} g, węglowodany ${Math.round(n.carbs)} g`
      : '',
    `Składniki:\n${lines.join('\n')}`,
    `Kroki:\n${r.steps.map((s, i) => `${i + 1}. ${s}`).join('\n')}`,
  ]
    .filter(Boolean)
    .join('\n\n');
}

export const fridgeForChat = (fridge: FridgeItem[]): string =>
  fridge.map((f) => [f.name, formatQuantity(f.amount, f.unit)].filter(Boolean).join(' ')).join(', ');

/**
 * Ostatnie wiadomości w kształcie, którego wymaga Gemini: zaczyna użytkownik,
 * a role się przeplatają (pytanie bez odpowiedzi łączy się z następnym).
 */
export function toTurns(messages: ChatMessage[]): ChatMessage[] {
  const out: ChatMessage[] = [];
  for (const m of messages.slice(-MAX_TURNS)) {
    const last = out[out.length - 1];
    if (!last && m.role === 'model') continue;
    if (last?.role === m.role) last.text += `\n${m.text}`;
    else out.push({ ...m });
  }
  return out;
}

export interface Span {
  text: string;
  bold: boolean;
}
export type Block = { kind: 'p'; spans: Span[] } | { kind: 'ul'; items: Span[][] };

const spans = (line: string): Span[] =>
  line
    .split(/(\*\*[^*]+\*\*)/)
    .filter(Boolean)
    .map((s) => (/^\*\*[^*]+\*\*$/.test(s) ? { text: s.slice(2, -2), bold: true } : { text: s, bold: false }));

/** Prosty Markdown z odpowiedzi: akapity, listy punktowane i pogrubienia. */
export function parseAnswer(text: string): Block[] {
  const out: Block[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    const item = /^[-*•]\s+(.*)$/.exec(line);
    if (item) {
      const last = out[out.length - 1];
      if (last?.kind === 'ul') last.items.push(spans(item[1]));
      else out.push({ kind: 'ul', items: [spans(item[1])] });
    } else out.push({ kind: 'p', spans: spans(line.replace(/^#+\s+/, '')) });
  }
  return out;
}
