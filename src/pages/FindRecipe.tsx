import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Coverage } from '../components/Coverage';
import { MacroLine } from '../components/MacroPanel';
import { IconBack, IconCheck, IconX } from '../components/icons';
import { toRecipe } from '../lib/ai';
import { useAi } from '../lib/aiClient';
import { matchRecipe, type RecipeMatch } from '../lib/matching';
import { recipeNutrition } from '../lib/nutrition';
import { filtersForAi, isoDay, matchesFilter, PLAN_FILTERS, usesAny, type PlanFilter } from '../lib/planner';
import { hash, learn } from '../lib/recommend';
import { householdAvoid, householdPrefer } from '../lib/profile';
import { isSpice } from '../lib/spices';
import { MEAL_TYPES, type MealType, type Recipe } from '../lib/types';
import { useData } from '../store/DataContext';
import { useSettings } from '../store/settings';

const KEY = 'spizarnia:znajdz';

interface FindState {
  seed: string;
  /** Odrzucone przepisy (id) i tytuły odrzuconych pomysłów Gemini. */
  rejected: string[];
  rejectedTitles: string[];
  /** Pomysły Gemini: zapisujemy je w bazie dopiero po polubieniu. */
  aiPool: Recipe[];
}

const fresh = (): FindState => ({ seed: Math.random().toString(36).slice(2), rejected: [], rejectedTitles: [], aiPool: [] });
const load = (): FindState => {
  try {
    return { ...fresh(), ...JSON.parse(sessionStorage.getItem(KEY) ?? '{}') };
  } catch {
    return fresh();
  }
};

const zl = (n: number) => `ok. ${Math.round(n)} zł`;

/**
 * „Znajdź przepis”: karty jak w planerze, ale jedno polubienie od razu otwiera
 * przepis. Gdy w bazie zabraknie dań, Gemini podsuwa nowe (zapisywane dopiero po polubieniu).
 */
export function FindRecipe() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const data = useData();
  const [settings] = useSettings();
  const ai = useAi();
  const buyMode = params.get('tryb') === 'dokup';
  const [meal, setMeal] = useState<MealType | null>((params.get('meal') as MealType | null) ?? null);
  const [filters, setFilters] = useState<PlanFilter[]>(
    (params.get('filtry') ?? '').split(',').filter((f): f is PlanFilter => PLAN_FILTERS.some((p) => p.id === f)),
  );
  const [st, setSt] = useState<FindState>(load);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [opening, setOpening] = useState(false);
  const aiTried = useRef('');

  const update = (p: Partial<FindState>) =>
    setSt((s) => {
      const next = { ...s, ...p };
      sessionStorage.setItem(KEY, JSON.stringify(next));
      return next;
    });

  const avoid = useMemo(() => householdAvoid(data.profiles), [data.profiles]);
  const prefer = useMemo(() => householdPrefer(data.profiles), [data.profiles]);
  const learned = useMemo(() => learn(data.history, isoDay(new Date())), [data.history]);
  // Co druga karta bez patrzenia na gust, żeby odkrywać nowe dania.
  const explore = st.rejected.length % 2 === 1;
  const isAi = (r: Recipe) => st.aiPool.some((x) => x.id === r.id);

  const candidates = useMemo(() => {
    const ids = new Set(data.recipes.map((r) => r.id));
    const pool = [...data.recipes, ...st.aiPool.filter((r) => !ids.has(r.id))];
    const rejected = new Set(st.rejected);
    return pool
      .filter(
        (r) =>
          !rejected.has(r.id) &&
          (!meal || r.meal_types.includes(meal)) &&
          filters.every((f) => (f === 'z-lodowki' ? true : matchesFilter(r, f))) &&
          !usesAny(r, avoid),
      )
      .map((r) => {
        const m = matchRecipe(r, data.fridge, settings.people);
        const total = m.have.length + m.missing.length;
        const liked = r.ingredients.filter((i) => i.ing && prefer.has(i.ing)).length;
        const score =
          (total ? (m.have.length / total) * 3 : 0) +
          (explore ? 0 : (data.favorites.has(r.id) ? 1 : 0) + Math.min(liked, 3) * 0.3 + learned.taste(r) * 2.5) +
          learned.recency(r.id) +
          (isAi(r) ? 0.5 : 0) +
          // Spora losowość: za każdym wejściem inna kolejność, żeby odkrywać nowe dania.
          hash(r.id + st.seed) * 2.5;
        return { m, score };
      })
      .filter(({ m }) => {
        const total = m.have.length + m.missing.length;
        if (filters.includes('z-lodowki') && !isAi(m.recipe) && m.have.length < Math.max(1, total * 0.6)) return false;
        if (buyMode && !isAi(m.recipe) && (m.missing.length < 1 || m.missing.length > 3)) return false;
        return true;
      })
      .sort((a, b) => b.score - a.score)
      .map((x) => x.m);
  }, [data.recipes, data.fridge, data.favorites, st, meal, filters, avoid, prefer, settings.people, buyMode, learned, explore]); // eslint-disable-line react-hooks/exhaustive-deps

  // Karta nie zmienia się pod palcem, gdy dojdą nowe pomysły Gemini.
  const shown = useRef<string | null>(null);
  const top: RecipeMatch | undefined = candidates.find((c) => c.recipe.id === shown.current) ?? candidates[0];
  shown.current = top?.recipe.id ?? null;

  const askGemini = async () => {
    setAiBusy(true);
    setAiError(null);
    try {
      const { tags, note } = filtersForAi(filters);
      const list = await ai({
        fridge: data.fridge.map((f) => ({ name: f.name, ing: f.ingredient_id ?? undefined, amount: f.amount, unit: f.unit })),
        browse: !buyMode,
        meal,
        tags,
        servings: settings.people,
        note: [buyMode ? 'Każdy przepis ma wymagać dokupienia 1–3 produktów, resztę mamy w lodówce.' : '', note ? `Wymagania: ${note}.` : '']
          .filter(Boolean)
          .join(' ') || undefined,
        exclude: [...st.rejectedTitles, ...st.aiPool.map((r) => r.title), ...data.recipes.map((r) => r.title)].slice(0, 80),
      });
      const add = list
        .map((a) => toRecipe(a, settings.people))
        .map((r) => ({ ...r, meal_types: meal && !r.meal_types.includes(meal) ? [...r.meal_types, meal] : r.meal_types, tags: [...new Set([...r.tags, ...tags])] }));
      if (!add.length) throw new Error('Gemini nie znalazł nic nowego. Spróbuj z innymi filtrami.');
      shown.current = add[0].id;
      update({ aiPool: [...st.aiPool, ...add] });
    } catch (e) {
      setAiError((e as Error).message);
    } finally {
      setAiBusy(false);
    }
  };

  // Gdy skończą się dania z bazy, od razu prosimy Gemini (raz na zestaw filtrów, potem przyciskiem).
  const filterKey = `${meal}|${filters.join(',')}|${st.rejected.length}|${st.aiPool.length}`;
  useEffect(() => {
    if (!top && !aiBusy && aiTried.current !== filterKey) {
      aiTried.current = filterKey;
      void askGemini();
    }
  }, [top, filterKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const reject = (r: Recipe) => {
    void data.recordHistory([{ recipe: r, action: 'rejected' }]);
    update({
      rejected: [...st.rejected, r.id],
      rejectedTitles: isAi(r) ? [...st.rejectedTitles, r.title] : st.rejectedTitles,
      aiPool: st.aiPool.filter((x) => x.id !== r.id),
    });
  };

  const like = async (r: Recipe) => {
    setOpening(true);
    try {
      let id = r.id;
      if (isAi(r)) {
        id = await data.saveRecipe({ ...r, id: '' });
        update({ aiPool: st.aiPool.filter((x) => x.id !== r.id) });
      }
      await data.recordHistory([{ recipe: { ...r, id }, action: 'taken' }]);
      nav(`/przepisy/${id}`);
    } finally {
      setOpening(false);
    }
  };

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  return (
    <>
      <button className="btn ghost" style={{ marginLeft: -10 }} onClick={() => nav(-1)}>
        <IconBack /> Wróć
      </button>
      <h1>Znajdź przepis</h1>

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
        {PLAN_FILTERS.map((f) => (
          <button key={f.id} className={'chip' + (filters.includes(f.id) ? ' on' : '')} onClick={() => setFilters(toggle(filters, f.id))}>
            {f.label}
          </button>
        ))}
      </div>

      {top ? (
        <FindCard key={top.recipe.id} m={top} ai={isAi(top.recipe)} busy={opening} onLike={() => like(top.recipe)} onReject={() => reject(top.recipe)} />
      ) : (
        <div className="empty">
          <strong>{aiBusy ? 'Gemini szuka nowych przepisów…' : 'Brak kolejnych dań'}</strong>
          {aiBusy ? 'To zwykle trwa od kilkunastu sekund do minuty.' : 'Poproś Gemini o nowe pomysły albo zmień filtry.'}
        </div>
      )}

      <div className="actions">
        <button className="btn secondary" disabled={aiBusy} onClick={askGemini}>
          {aiBusy ? 'Gemini myśli…' : 'Nowe pomysły od Gemini'}
        </button>
        {st.rejected.length > 0 && (
          <button className="btn ghost" onClick={() => {
              shown.current = null;
              update({ rejected: [], rejectedTitles: [], seed: fresh().seed });
            }}>
            Zacznij od nowa
          </button>
        )}
      </div>
      {aiError && <div className="notice err">{aiError}</div>}
    </>
  );
}

function FindCard({ m, ai, busy, onLike, onReject }: { m: RecipeMatch; ai: boolean; busy: boolean; onLike(): void; onReject(): void }) {
  const [dx, setDx] = useState(0);
  const start = useRef<number | null>(null);
  const r = m.recipe;
  const required = r.ingredients.filter((i) => !i.optional && !isSpice(i));

  const down = (e: ReactPointerEvent) => {
    if ((e.target as HTMLElement).closest('button, a')) return;
    start.current = e.clientX;
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const move = (e: ReactPointerEvent) => start.current != null && setDx(e.clientX - start.current);
  const up = () => {
    if (start.current == null) return;
    start.current = null;
    if (dx > 90 && !busy) onLike();
    else if (dx < -90) onReject();
    setDx(0);
  };

  const hint = dx > 30 ? 'take' : dx < -30 ? 'reject' : '';
  return (
    <div
      className={'swipe-card ' + hint}
      style={{ transform: dx ? `translateX(${dx}px) rotate(${dx / 25}deg)` : undefined }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={() => {
        start.current = null;
        setDx(0);
      }}
    >
      <div className="swipe-title">{r.title}</div>
      <div className="m muted">{[r.time_min ? `${r.time_min} min` : null, ai ? 'nowy pomysł od Gemini' : null].filter(Boolean).join(', ')}</div>
      <div style={{ margin: '4px 0 6px' }}>
        <MacroLine m={recipeNutrition(r).perServing} /> <span className="muted small">na porcję</span>
      </div>
      <Coverage match={m} />
      <div className="need" style={{ marginTop: 8 }}>
        {m.missing.length ? (
          <>
            Dokup: <b>{m.missing.map((x) => x.ri.name.toLowerCase()).join(', ')}</b>
            {m.cost > 0 && <span className="muted">, {zl(m.cost)}</span>}
          </>
        ) : (
          'Masz wszystko w lodówce'
        )}
      </div>
      <p className="swipe-ings">{required.map((i) => i.name).join(', ')}</p>
      <div className="swipe-actions">
        <button className="round reject" onClick={onReject} aria-label="Pomiń">
          <IconX />
        </button>
        <button className="round take" onClick={onLike} disabled={busy} aria-label="Gotuję to, otwórz przepis">
          <IconCheck />
        </button>
      </div>
      <div className="swipe-legend muted small" style={{ justifyContent: 'space-around' }}>
        <span>Pomiń</span>
        <span>Gotuję</span>
      </div>
    </div>
  );
}
