import { useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Coverage } from '../components/Coverage';
import { IconHeart } from '../components/icons';
import { normalize } from '../data/ingredients';
import { matchRecipe, suggest, type RecipeMatch } from '../lib/matching';
import { MEAL_TYPES, TAGS, type MealType, type Tag } from '../lib/types';
import { useData } from '../store/DataContext';
import { useSettings } from '../store/settings';
import { useAi } from '../lib/aiClient';
import { toRecipe } from '../lib/ai';

type TabId = 'ready' | 'buy' | 'all' | 'fav';

const zl = (n: number) => `ok. ${Math.round(n)} zł`;

function RecipeRow({ m, showMissing }: { m: RecipeMatch; showMissing?: boolean }) {
  const r = m.recipe;
  const meta = [r.time_min ? `${r.time_min} min` : null, r.custom ? (r.source === 'ai' ? 'z AI' : 'Twój przepis') : null]
    .filter(Boolean)
    .join(', ');
  return (
    <li>
      <Link className="recipe-row" to={`/przepisy/${r.id}`}>
        <div className="t">{r.title}</div>
        {meta && <div className="m">{meta}</div>}
        {showMissing && m.missing.length > 0 && (
          <div className="need">
            Dokup: <b>{m.missing.map((x) => x.ri.name.toLowerCase()).join(', ')}</b>
            {m.cost > 0 && <span className="muted">, {zl(m.cost)}</span>}
          </div>
        )}
        <Coverage match={m} />
      </Link>
    </li>
  );
}

export function Recipes() {
  const { recipes, fridge, favorites, saveRecipe } = useData();
  const navigate = useNavigate();
  const ai = useAi();
  const [genBusy, setGenBusy] = useState(false);
  const [genError, setGenError] = useState<string | null>(null);
  const [moreBusy, setMoreBusy] = useState(false);
  const [moreMsg, setMoreMsg] = useState<{ text: string; err?: boolean } | null>(null);

  /** „Wyświetl więcej”: Gemini dopisuje 3 nowe przepisy do bazy (na stałe), pod obecne filtry. */
  const loadMore = async () => {
    setMoreBusy(true);
    setMoreMsg(null);
    try {
      const list = await ai({
        fridge: tab === 'buy' ? fridge.map((f) => ({ name: f.name, ing: f.ingredient_id ?? undefined, amount: f.amount, unit: f.unit })) : [],
        browse: tab !== 'buy',
        meal,
        tags,
        servings: settings.people,
        note: tab === 'buy' ? 'Każdy przepis ma wymagać dokupienia 1–3 produktów, resztę mamy w lodówce.' : undefined,
        exclude: recipes.map((r) => r.title).slice(0, 80),
      });
      for (const a of list) {
        const r = toRecipe(a, settings.people);
        await saveRecipe({
          ...r,
          id: '',
          meal_types: meal && !r.meal_types.includes(meal) ? [...r.meal_types, meal] : r.meal_types,
          tags: [...new Set([...r.tags, ...tags])],
        });
      }
      const n = list.length;
      const word = n === 1 ? 'nowy przepis' : n >= 2 && n <= 4 ? 'nowe przepisy' : 'nowych przepisów';
      setMoreMsg({ text: `Dodano ${n} ${word} od Gemini. Zostają w Waszej bazie.` });
    } catch (e) {
      setMoreMsg({ text: (e as Error).message, err: true });
    } finally {
      setMoreBusy(false);
    }
  };

  /** Brakujący przepis tworzy Gemini i od razu zapisuje go na stałe w bazie. */
  const generate = async (dish: string) => {
    setGenBusy(true);
    setGenError(null);
    try {
      const [a] = await ai({ fridge: [], servings: settings.people, dish });
      if (!a) throw new Error('Gemini nie zwrócił przepisu.');
      const id = await saveRecipe({ ...toRecipe(a, settings.people), id: '' });
      navigate(`/przepisy/${id}`);
    } catch (e) {
      setGenError((e as Error).message);
    } finally {
      setGenBusy(false);
    }
  };
  const [settings] = useSettings();
  const [params, setParams] = useSearchParams();
  const tab = (params.get('tab') as TabId) ?? (fridge.length ? 'ready' : 'all');
  const meal = params.get('meal') as MealType | null;
  const [tags, setTags] = useState<Tag[]>([]);
  const [q, setQ] = useState('');

  const set = (k: string, v: string | null) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v);
    else p.delete(k);
    setParams(p, { replace: true });
  };

  const filtered = useMemo(() => {
    const nq = normalize(q);
    return recipes.filter(
      (r) =>
        (!meal || r.meal_types.includes(meal)) &&
        tags.every((t) => r.tags.includes(t)) &&
        (!nq ||
          normalize(r.title).includes(nq) ||
          r.ingredients.some((i) => normalize(i.name).includes(nq))),
    );
  }, [recipes, meal, tags, q]);

  const { ready, buyFew } = useMemo(() => suggest(filtered, fridge, settings.people), [filtered, fridge, settings.people]);
  const all = useMemo(
    () => filtered.map((r) => matchRecipe(r, fridge, settings.people)).sort((a, b) => a.recipe.title.localeCompare(b.recipe.title, 'pl')),
    [filtered, fridge, settings.people],
  );
  const favs = all.filter((m) => favorites.has(m.recipe.id));

  const tabs: { id: TabId; label: string; count?: number }[] = [
    { id: 'ready', label: 'Mogę zrobić', count: ready.length },
    { id: 'buy', label: 'Dokup', count: buyFew.length },
    { id: 'fav', label: 'Ulubione', count: favs.length },
    { id: 'all', label: 'Wszystkie' },
  ];

  const list = tab === 'ready' ? ready : tab === 'buy' ? buyFew : tab === 'fav' ? favs : all;

  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between', flexWrap: 'wrap', columnGap: 8 }}>
        <h1>Przepisy</h1>
        <div className="row">
          <button className="btn ghost fav-link" onClick={() => set('tab', 'fav')} aria-label={`Ulubione: ${favorites.size}`}>
            <IconHeart filled /> {favorites.size}
          </button>
          <Link className="btn secondary" to="/przepisy/nowy" style={{ whiteSpace: 'nowrap', paddingInline: 14 }}>
            Dodaj przepis
          </Link>
        </div>
      </div>

      <div className="row" style={{ marginBottom: 12, gap: 8, flexWrap: 'wrap' }}>
        <Link className="btn" to="/przepisy/ai" style={{ flex: '3 1 auto', whiteSpace: 'nowrap' }}>
          Pomysły z lodówki
        </Link>
        <Link className="btn secondary" to="/przepisy/import" style={{ flex: '2 1 auto', whiteSpace: 'nowrap' }}>
          Importuj
        </Link>
      </div>

      <input className="field" type="search" placeholder="Szukaj przepisu lub składnika" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Szukaj przepisu" />

      <div className="chips" style={{ marginTop: 10 }}>
        <button className={'chip' + (!meal ? ' on' : '')} onClick={() => set('meal', null)}>
          Każdy posiłek
        </button>
        {MEAL_TYPES.map((m) => (
          <button key={m.id} className={'chip' + (meal === m.id ? ' on' : '')} onClick={() => set('meal', meal === m.id ? null : m.id)}>
            {m.label}
          </button>
        ))}
      </div>
      <div className="chips">
        {TAGS.map((t) => (
          <button
            key={t.id}
            className={'chip' + (tags.includes(t.id) ? ' on' : '')}
            onClick={() => setTags((ts) => (ts.includes(t.id) ? ts.filter((x) => x !== t.id) : [...ts, t.id]))}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div className="tabs" role="tablist">
        {tabs.map((t) => (
          <button key={t.id} role="tab" aria-selected={tab === t.id} className={'tab' + (tab === t.id ? ' on' : '')} onClick={() => set('tab', t.id)}>
            {t.label}
            {t.count != null && <span className="count">{t.count}</span>}
          </button>
        ))}
      </div>

      {q.trim().length >= 3 && all.length < 3 && (
        <div className="sheet">
          <div className="title">Nie ma „{q.trim()}”?</div>
          <p className="muted small">Gemini napisze przepis w Twoim formacie i zapisze go na stałe w Waszej bazie.</p>
          <button className="btn" disabled={genBusy} onClick={() => generate(q.trim())}>
            {genBusy ? 'Gemini pisze przepis…' : 'Stwórz przepis z Gemini'}
          </button>
          {genBusy && <p className="muted small">To zwykle trwa od kilkunastu sekund do minuty.</p>}
          {genError && <div className="notice err">{genError}</div>}
        </div>
      )}

      {list.length === 0 ? (
        <div className="empty">
          {tab === 'ready' && (
            <>
              <strong>Nic jeszcze nie pasuje w całości</strong>
              {fridge.length ? 'Zajrzyj do zakładki Dokup albo dodaj więcej produktów do lodówki.' : <>Dodaj produkty w zakładce <Link to="/">Lodówka</Link>.</>}
            </>
          )}
          {tab === 'buy' && (
            <>
              <strong>Brak propozycji</strong>
              Dodaj do lodówki kilka podstawowych produktów, a podpowiem, co dokupić.
            </>
          )}
          {tab === 'fav' && (
            <>
              <strong>Nie masz jeszcze ulubionych</strong>
              Otwórz przepis i dotknij serca albo polub danie w planie posiłków.
            </>
          )}
          {tab === 'all' && (
            <>
              <strong>Brak przepisów dla tych filtrów</strong>
              Zmień filtry albo dodaj własny przepis.
            </>
          )}
        </div>
      ) : (
        <ul className="list">
          {list.map((m) => (
            <RecipeRow key={m.recipe.id} m={m} showMissing={tab === 'buy' || tab === 'fav'} />
          ))}
        </ul>
      )}

      {(tab === 'all' || tab === 'buy') && (
        <div className="actions" style={{ flexDirection: 'column', alignItems: 'stretch' }}>
          <button className="btn secondary block" disabled={moreBusy} onClick={loadMore}>
            {moreBusy ? 'Gemini szuka przepisów…' : 'Wyświetl więcej przepisów'}
          </button>
          {moreBusy && <p className="muted small" style={{ margin: 0 }}>To zwykle trwa od kilkunastu sekund do minuty.</p>}
          {moreMsg && <div className={'notice' + (moreMsg.err ? ' err' : '')}>{moreMsg.text}</div>}
        </div>
      )}
    </>
  );
}
