import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Coverage } from '../components/Coverage';
import { normalize } from '../data/ingredients';
import { matchRecipe, suggest, type RecipeMatch } from '../lib/matching';
import { MEAL_TYPES, TAGS, type MealType, type Tag } from '../lib/types';
import { useData } from '../store/DataContext';
import { useSettings } from '../store/settings';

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
  const { recipes, fridge, favorites } = useData();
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
    { id: 'all', label: 'Wszystkie' },
    { id: 'fav', label: 'Ulubione', count: favs.length },
  ];

  const list = tab === 'ready' ? ready : tab === 'buy' ? buyFew : tab === 'fav' ? favs : all;

  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <h1>Przepisy</h1>
        <Link className="btn secondary" to="/przepisy/nowy">
          Dodaj przepis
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
              Otwórz przepis i dotknij serca, żeby go tu zapisać.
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
    </>
  );
}
