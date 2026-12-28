import { useEffect, useRef, useState } from 'react';
import { askAboutRecipe } from '../lib/aiClient';
import { MAX_QUESTION, fridgeForChat, parseAnswer, recipeForChat, type ChatMessage, type Span } from '../lib/chat';
import { profileForAi } from '../lib/profile';
import type { Recipe } from '../lib/types';
import { useData } from '../store/DataContext';
import { IconChat, IconSend, IconX } from './icons';

const read = (key: string): ChatMessage[] => {
  try {
    return JSON.parse(sessionStorage.getItem(key) ?? '[]');
  } catch {
    return [];
  }
};

const Spans = ({ list }: { list: Span[] }) => list.map((s, i) => (s.bold ? <strong key={i}>{s.text}</strong> : s.text));

const Answer = ({ text }: { text: string }) =>
  parseAnswer(text).map((b, i) =>
    b.kind === 'p' ? (
      <p key={i}>
        <Spans list={b.spans} />
      </p>
    ) : (
      <ul key={i}>
        {b.items.map((it, j) => (
          <li key={j}>
            <Spans list={it} />
          </li>
        ))}
      </ul>
    ),
  );

/** Przycisk i okno rozmowy z Gemini o otwartym przepisie. Rozmowa zostaje do zamknięcia aplikacji. */
export function RecipeChat({ recipe, servings, missing }: { recipe: Recipe; servings: number; missing?: string }) {
  const { fridge, profiles } = useData();
  const key = `spizarnia:czat:${recipe.id}`;
  const [messages, setMessages] = useState(() => read(key));
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const dialog = useRef<HTMLDialogElement>(null);
  const log = useRef<HTMLDivElement>(null);

  // Klawiatura telefonu zasłania dół ekranu: okno trzyma się widocznej części.
  useEffect(() => {
    const vv = window.visualViewport;
    if (!open || !vv) return;
    const fit = () => {
      dialog.current?.style.setProperty('top', `${vv.offsetTop}px`);
      dialog.current?.style.setProperty('height', `${vv.height}px`);
    };
    fit();
    vv.addEventListener('resize', fit);
    vv.addEventListener('scroll', fit);
    return () => {
      vv.removeEventListener('resize', fit);
      vv.removeEventListener('scroll', fit);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    // Po odpowiedzi pokazujemy jej początek, w pozostałych przypadkach koniec rozmowy.
    const last = log.current?.querySelector('.msg:last-of-type');
    if (messages[messages.length - 1]?.role === 'model') last?.scrollIntoView({ block: 'start' });
    else log.current?.scrollTo({ top: log.current.scrollHeight });
  }, [open, messages, busy, error]);

  const save = (next: ChatMessage[]) => {
    setMessages(next);
    try {
      sessionStorage.setItem(key, JSON.stringify(next));
    } catch {
      // Brak miejsca w pamięci przeglądarki: rozmowa działa dalej, tylko się nie zapisze.
    }
  };

  const send = async (next: ChatMessage[]) => {
    save(next);
    setError(null);
    setBusy(true);
    try {
      const answer = await askAboutRecipe({
        recipe: recipeForChat(recipe, servings),
        fridge: fridgeForChat(fridge),
        profile: profileForAi(profiles),
        messages: next,
      });
      save([...next, { role: 'model', text: answer }]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const ask = (question: string) => {
    const text = question.trim();
    if (!text || busy) return;
    setDraft('');
    void send([...messages, { role: 'user', text }]);
  };

  const unanswered = !busy && messages[messages.length - 1]?.role === 'user';
  const ideas = [
    ...(missing ? [`Czym mogę zastąpić: ${missing}?`] : []),
    'Co mogę przygotować wcześniej?',
    'Jak przechować i odgrzać resztki?',
    'Z czym to podać?',
  ];

  return (
    <>
      <button
        className="btn chat-open"
        onClick={() => {
          dialog.current?.showModal();
          setOpen(true);
        }}
      >
        <IconChat /> Zapytaj Gemini
      </button>
      <dialog
        ref={dialog}
        className="chat"
        aria-label={`Rozmowa o przepisie: ${recipe.title}`}
        onClose={() => setOpen(false)}
        onClick={(e) => e.target === e.currentTarget && dialog.current?.close()}
      >
        <div className="chat-panel">
          <div className="chat-head">
            <div className="grow">
              <strong>Zapytaj Gemini</strong>
              <span className="muted small">{recipe.title}</span>
            </div>
            {messages.length > 0 && !busy && (
              <button
                className="btn ghost"
                onClick={() => {
                  save([]);
                  setError(null);
                }}
              >
                Wyczyść
              </button>
            )}
            <button className="icon-btn" aria-label="Zamknij rozmowę" onClick={() => dialog.current?.close()}>
              <IconX />
            </button>
          </div>
          <div className="chat-log" ref={log} aria-live="polite">
            {messages.length === 0 && (
              <>
                <p className="muted">Gemini widzi ten przepis, liczbę osób i Twoją lodówkę. Pytaj o zamianę składników, czasy albo technikę.</p>
                <div className="chat-ideas">
                  {ideas.map((q) => (
                    <button key={q} className="chip" onClick={() => ask(q)}>
                      {q}
                    </button>
                  ))}
                </div>
              </>
            )}
            {messages.map((m, i) => (
              <div key={i} className={'msg ' + m.role}>
                {m.role === 'model' ? <Answer text={m.text} /> : m.text}
              </div>
            ))}
            {busy && <p className="muted chat-wait">Gemini pisze…</p>}
            {unanswered && (
              <div className="notice err" role="alert">
                {error ?? 'To pytanie nie dostało odpowiedzi.'}{' '}
                <button className="btn ghost" onClick={() => void send(messages)}>
                  Spróbuj ponownie
                </button>
              </div>
            )}
          </div>
          <form
            className="chat-form"
            onSubmit={(e) => {
              e.preventDefault();
              ask(draft);
            }}
          >
            <textarea
              className="field"
              rows={1}
              maxLength={MAX_QUESTION}
              placeholder="Pytanie o ten przepis"
              aria-label="Pytanie o przepis"
              enterKeyHint="send"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return;
                e.preventDefault();
                ask(draft);
              }}
            />
            <button className="btn chat-send" type="submit" aria-label="Wyślij pytanie" disabled={busy || !draft.trim()}>
              <IconSend />
            </button>
          </form>
        </div>
      </dialog>
    </>
  );
}
