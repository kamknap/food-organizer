import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { IconBack } from '../components/icons';
import { toRecipe, type SuggestRequest } from '../lib/ai';
import { useAi } from '../lib/aiClient';
import { matchRecipe } from '../lib/matching';
import { MEAL_TYPES, TAGS, type MealType, type Recipe, type Tag } from '../lib/types';
import { formatQuantity } from '../lib/units';
import { useData } from '../store/DataContext';
import { useSettings } from '../store/settings';

const STORE = 'spizarnia:ai-results';
const SEEN = 'spizarnia:ai-seen';

/** Tytuły pokazane w tej sesji: „Zaproponuj inne” ma dawać naprawdę inne dania. */
const loadSeen = (): string[] => {
  try {
    return JSON.parse(sessionStorage.getItem(SEEN) ?? '[]');
  } catch {
    return [];
  }
};

const loadSaved = (): Recipe[] => {
  try {
    return JSON.parse(sessionStorage.getItem(STORE) ?? '[]');
  } catch {
    return [];
  }
};

/** Propozycje Gemini na podstawie lodówki. */
export function AiSuggest() {
  const nav = useNavigate();
  const { fridge, recipes, saveRecipe, recordHistory } = useData();
  const [settings] = useSettings();
  const ai = useAi();
  const [meal, setMeal] = useState<MealType | null>(null);
  const [tags, setTags] = useState<Tag[]>([]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [results, setResults] = useState<Recipe[]>(loadSaved);
  const [open, setOpen] = useState<string | null>(null);

  const keep = (r: Recipe[]) => {
    setResults(r);
    sessionStorage.setItem(STORE, JSON.stringify(r));
  };

  const ask = async () => {
    setBusy(true);
    setError(null);
    try {
      const body: SuggestRequest = {
        fridge: fridge.map((f) => ({ name: f.name, ing: f.ingredient_id ?? undefined, amount: f.amount, unit: f.unit })),
        meal,
        tags,
        servings: settings.people,
        note: note.trim() || undefined,
        exclude: [...new Set([...loadSeen(), ...recipes.filter((r) => r.custom).map((r) => r.title).reverse()])].slice(0, 60),
      };
      const list = await ai(body);
      sessionStorage.setItem(SEEN, JSON.stringify([...list.map((a) => a.title), ...loadSeen()].slice(0, 40)));
      keep(list.map((a) => toRecipe(a, settings.people)));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <>
      <button className="btn ghost" style={{ marginLeft: -10 }} onClick={() => nav(-1)}>
        <IconBack /> Wróć
      </button>
      <h1>Pomysły z lodówki</h1>
      <p className="muted">Gemini dobierze 3 dania do tego, co masz ({fridge.length} produktów), na {settings.people} os.</p>

      <div className="chips">
        <button className={'chip' + (!meal ? ' on' : '')} onClick={() => setMeal(null)}>
          Każdy posiłek
        </button>
        {MEAL_TYPES.map((m) => (
          <button key={m.id} className={'chip' + (meal === m.id ? ' on' : '')} onClick={() => setMeal(meal === m.id ? null : m.id)}>
            {m.label}
          </button>
        ))}
      </div>
      <div className="chips">
        {TAGS.map((t) => (
          <button key={t.id} className={'chip' + (tags.includes(t.id) ? ' on' : '')} onClick={() => setTags(toggle(tags, t.id))}>
            {t.label}
          </button>
        ))}
      </div>
      <input className="field" placeholder="Dodatkowe życzenie, np. coś azjatyckiego" value={note} onChange={(e) => setNote(e.target.value)} aria-label="Dodatkowe życzenie" />
      <div className="actions">
        <button className="btn block" onClick={ask} disabled={busy}>
          {busy ? 'Gemini myśli…' : results.length ? 'Zaproponuj inne' : 'Zaproponuj dania'}
        </button>
      </div>
      {busy && <p className="muted small">To zwykle trwa od kilkunastu sekund do minuty.</p>}
      {error && <div className="notice err">{error}</div>}

      <ul className="list">
        {results.map((r) => {
          const m = matchRecipe(r, fridge);
          const isOpen = open === r.id;
          return (
            <li key={r.id}>
              <button className="recipe-row" style={{ background: 'none', border: 0, width: '100%', textAlign: 'left', cursor: 'pointer' }} onClick={() => setOpen(isOpen ? null : r.id)}>
                <div className="t">{r.title}</div>
                <div className="m">{r.time_min ? `${r.time_min} min` : ''}</div>
                <div className="need">
                  {m.missing.length ? (
                    <>
                      Dokup: <b>{m.missing.map((x) => x.ri.name.toLowerCase()).join(', ')}</b>
                    </>
                  ) : (
                    'Masz wszystko'
                  )}
                </div>
              </button>
              {isOpen && (
                <div style={{ paddingBottom: 14 }}>
                  <ul className="ingredients">
                    {r.ingredients.map((ri, i) => (
                      <li key={i}>
                        <span className={'dot ' + (m.have.includes(ri) ? 'have' : m.missing.some((x) => x.ri === ri) ? 'miss' : '')} />
                        <span className="nm">
                          {ri.name}
                          {ri.optional && <span className="opt"> (opcjonalnie)</span>}
                        </span>
                        <span className="q">{ri.amount != null ? formatQuantity(ri.amount, ri.unit) : ri.text ?? ''}</span>
                      </li>
                    ))}
                  </ul>
                  <ol className="steps" style={{ marginTop: 10 }}>
                    {r.steps.map((s, i) => (
                      <li key={i}>
                        <span>{s}</span>
                      </li>
                    ))}
                  </ol>
                  <div className="actions">
                    <button
                      className="btn"
                      onClick={async () => {
                        const id = await saveRecipe({ ...r, id: '' });
                        keep(results.filter((x) => x.id !== r.id));
                        nav(`/przepisy/${id}`);
                      }}
                    >
                      Zapisz w przepisach
                    </button>
                    <button className="btn ghost" onClick={() => {
                        void recordHistory([{ recipe: r, action: 'rejected' }]);
                        keep(results.filter((x) => x.id !== r.id));
                      }}>
                      Odrzuć
                    </button>
                  </div>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
