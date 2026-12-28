import { useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { Link } from 'react-router-dom';
import { Coverage } from '../components/Coverage';
import { MacroLine } from '../components/MacroPanel';
import { IconCheck, IconHeart, IconX } from '../components/icons';
import { toRecipe } from '../lib/ai';
import { useAi } from '../lib/aiClient';
import {
  addDays,
  cookedFromPlan,
  dayLabel,
  fridgeAfter,
  isoDay,
  leftoverSlots,
  planSlots,
  rankCandidates,
  shoppingForPlan,
  slotKey,
  filtersForAi,
  PLAN_FILTERS,
  type Candidate,
  type PlanFilter,
  type Slot,
} from '../lib/planner';
import { learn } from '../lib/recommend';
import { recipeNutrition, sumMacros, type Macros } from '../lib/nutrition';
import { householdAvoid, householdPrefer } from '../lib/profile';
import { isSpice } from '../lib/spices';
import { MEAL_TYPES, type MealType, type PlanItem, type Recipe } from '../lib/types';
import { formatQuantity } from '../lib/units';
import { newId } from '../store/backend';
import { useData } from '../store/DataContext';
import { useSettings } from '../store/settings';

const KEY = 'spizarnia:planner';

interface PlannerState {
  mode: 'setup' | 'swipe' | 'plan';
  start: string;
  days: number;
  meals: MealType[];
  /** Filtry planera (dieta, tanie, mało składników…). */
  tags: PlanFilter[];
  people: number;
  /** Ile dni z rzędu jeść to samo danie (resztki). */
  batch: number;
  rejected: string[];
  skipped: string[];
  /** Propozycje Gemini, które jeszcze nie trafiły do bazy (zapisujemy dopiero wybrane). */
  aiPool: Recipe[];
  /** Inne przy każdym nowym planie, żeby kolejność propozycji też była inna. */
  seed?: string;
}

const load = (): PlannerState | null => {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return s ? { aiPool: [], rejected: [], skipped: [], ...s } : null;
  } catch {
    return null;
  }
};

/** Plan ułożony na drugim telefonie: odtwarzamy zakres dni i posiłków z samego planu. */
function fromPlan(plan: PlanItem[], people: number): PlannerState {
  const days = plan.map((p) => p.day).sort();
  const [y1, m1, d1] = days[0].split('-').map(Number);
  const [y2, m2, d2] = days[days.length - 1].split('-').map(Number);
  const span = Math.round((new Date(y2, m2 - 1, d2).getTime() - new Date(y1, m1 - 1, d1).getTime()) / 86_400_000) + 1;
  return {
    mode: 'plan',
    start: days[0],
    days: span,
    meals: [...new Set(plan.map((p) => p.meal))],
    tags: [],
    people,
    batch: 2,
    rejected: [],
    skipped: [],
    aiPool: [],
  };
}

const mealLabel = (m: MealType) => MEAL_TYPES.find((x) => x.id === m)?.label ?? m;
const zl = (n: number) => `ok. ${Math.round(n)} zł`;
const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
const porcje = (n: number) => `${n} ${n === 1 ? 'porcja' : n % 10 >= 2 && n % 10 <= 4 && (n % 100 < 12 || n % 100 > 14) ? 'porcje' : 'porcji'}`;
const dni = (n: number) => (n === 1 ? '1 dzień' : `${n} dni`);

/** Planer posiłków: ustawienia, propozycje do przyjęcia lub odrzucenia, gotowy plan z zakupami. */
export function Planner() {
  const data = useData();
  const [settings] = useSettings();
  const [st, setSt] = useState<PlannerState | null>(load);
  const update = (patch: Partial<PlannerState>) =>
    setSt((cur) => {
      const next = { ...(cur ?? fromPlan(data.plan, settings.people)), ...patch };
      localStorage.setItem(KEY, JSON.stringify(next));
      return next;
    });

  const view = st ?? (data.plan.length ? fromPlan(data.plan, settings.people) : null);
  const mode = view?.mode ?? 'setup';

  if (mode === 'setup' || !view)
    return (
      <Setup
        initial={st}
        people={settings.people}
        existing={data.plan}
        onStart={async (opts, replace) => {
          if (replace && data.plan.length) {
            // Plany sprzed wprowadzenia historii nie mają w niej wpisów: dopisujemy je, zanim znikną.
            const known = new Set(data.history.map((h) => h.id));
            const missing = data.plan.flatMap((p) => {
              const recipe = p.leftover_of || known.has(p.id) ? undefined : data.recipes.find((r) => r.id === p.recipe_id);
              return recipe ? [{ id: p.id, recipe, action: 'taken' as const, day: p.day }] : [];
            });
            await data.recordHistory(missing);
            await data.removePlanItems(data.plan.map((p) => p.id));
          }
          const next: PlannerState = { ...opts, mode: 'swipe', rejected: [], skipped: [], aiPool: st?.aiPool ?? [], seed: newId() };
          localStorage.setItem(KEY, JSON.stringify(next));
          setSt(next);
        }}
        onCancel={data.plan.length ? () => update({ mode: 'plan' }) : undefined}
      />
    );
  if (mode === 'swipe') return <Deck st={view} update={update} />;
  return <PlanView st={view} update={update} />;
}

type Opts = Pick<PlannerState, 'start' | 'days' | 'meals' | 'tags' | 'people' | 'batch'>;

function Setup({
  initial,
  people,
  existing,
  onStart,
  onCancel,
}: {
  initial: PlannerState | null;
  people: number;
  existing: PlanItem[];
  onStart(o: Opts, replace: boolean): void;
  onCancel?: () => void;
}) {
  const today = isoDay(new Date());
  const [o, setO] = useState<Opts>({
    start: today,
    days: initial?.days ?? 3,
    meals: initial?.meals ?? ['sniadanie', 'obiad', 'kolacja'],
    tags: initial?.tags ?? [],
    people: initial?.people ?? people,
    batch: initial?.batch ?? 2,
  });
  const set = (p: Partial<Opts>) => setO((c) => ({ ...c, ...p }));
  const dow = new Date().getDay();
  const monday = addDays(today, ((8 - dow) % 7) || 7);
  const starts = [
    { day: today, label: 'Dziś' },
    { day: addDays(today, 1), label: 'Jutro' },
    ...(monday !== addDays(today, 1) ? [{ day: monday, label: 'Od poniedziałku' }] : []),
  ];
  const count = o.days * o.meals.length;

  return (
    <>
      <h1>Plan posiłków</h1>
      <p className="muted">Wybierz dni i posiłki. Zaproponuję dania, a Ty bierzesz albo odrzucasz. Na koniec dostaniesz listę zakupów na cały plan.</p>

      <label className="lbl">Od kiedy</label>
      <div className="chips">
        {starts.map((s) => (
          <button key={s.day} className={'chip' + (o.start === s.day ? ' on' : '')} onClick={() => set({ start: s.day })}>
            {s.label}
          </button>
        ))}
      </div>

      <div className="row" style={{ justifyContent: 'space-between', marginTop: 8 }}>
        <label className="lbl" style={{ margin: 0 }}>Na ile dni</label>
        <div className="stepper">
          <button onClick={() => set({ days: Math.max(1, o.days - 1) })} aria-label="Mniej dni">−</button>
          <span>{dni(o.days)}</span>
          <button onClick={() => set({ days: Math.min(14, o.days + 1) })} aria-label="Więcej dni">+</button>
        </div>
      </div>
      <div className="row" style={{ justifyContent: 'space-between', marginTop: 10 }}>
        <label className="lbl" style={{ margin: 0 }}>Ile osób</label>
        <div className="stepper">
          <button onClick={() => set({ people: Math.max(1, o.people - 1) })} aria-label="Mniej osób">−</button>
          <span>{o.people} os.</span>
          <button onClick={() => set({ people: Math.min(20, o.people + 1) })} aria-label="Więcej osób">+</button>
        </div>
      </div>

      <label className="lbl">Posiłki</label>
      <div className="chips">
        {MEAL_TYPES.map((m) => (
          <button key={m.id} className={'chip' + (o.meals.includes(m.id) ? ' on' : '')} onClick={() => set({ meals: toggle(o.meals, m.id) })}>
            {m.label}
          </button>
        ))}
      </div>

      <label className="lbl">Dieta i budżet</label>
      <div className="chips">
        {PLAN_FILTERS.slice(0, 3).map((t) => (
          <button key={t.id} className={'chip' + (o.tags.includes(t.id) ? ' on' : '')} onClick={() => set({ tags: toggle(o.tags, t.id) })}>
            {t.label}
          </button>
        ))}
      </div>
      <div className="chips wrap">
        {PLAN_FILTERS.slice(3).map((t) => (
          <button key={t.id} className={'chip' + (o.tags.includes(t.id) ? ' on' : '')} onClick={() => set({ tags: toggle(o.tags, t.id) })}>
            {t.label}
          </button>
        ))}
      </div>

      <label className="lbl">Gotuj raz na</label>
      <div className="chips">
        {[1, 2, 3].map((n) => (
          <button key={n} className={'chip' + (o.batch === n ? ' on' : '')} onClick={() => set({ batch: n })}>
            {dni(n)}
          </button>
        ))}
      </div>
      <p className="muted small" style={{ marginTop: 0 }}>
        Np. pasta jajeczna na dwa śniadania z rzędu: gotujesz raz, kupujesz mniej i nic się nie marnuje. Przy każdym daniu możesz to zmienić.
      </p>

      {existing.length > 0 && <div className="notice">Masz już plan ({existing.filter((p) => !p.leftover_of).length} dań). Nowy plan go zastąpi.</div>}

      <div className="actions">
        <button className="btn block" disabled={!o.meals.length} onClick={() => onStart(o, existing.length > 0)}>
          {count ? `Proponuj dania (${count} posiłków)` : 'Wybierz posiłki'}
        </button>
        {onCancel && (
          <button className="btn ghost block" onClick={onCancel}>
            Wróć do obecnego planu
          </button>
        )}
      </div>
    </>
  );
}

/** Wspólne wyliczenia planu dla talii propozycji i widoku planu. */
function usePlanContext(st: PlannerState) {
  const { plan, recipes, fridge } = useData();
  const slots = useMemo(() => planSlots(st.start, st.days, st.meals), [st.start, st.days, st.meals]);
  const lastDay = addDays(st.start, st.days - 1);
  const today = isoDay(new Date());
  const cooked = useMemo(() => cookedFromPlan(plan, recipes, today), [plan, recipes, today]);
  const left = useMemo(() => fridgeAfter(fridge, cooked), [fridge, cooked]);
  const occupied = useMemo(() => new Set(plan.map((p) => slotKey(p))), [plan]);
  return { slots, lastDay, cooked, left, occupied };
}

function Deck({ st, update }: { st: PlannerState; update(p: Partial<PlannerState>): void }) {
  const data = useData();
  const { slots, lastDay, cooked, left, occupied } = usePlanContext(st);
  const pending = slots.filter((s) => !occupied.has(slotKey(s)) && !st.skipped.includes(slotKey(s)));
  const current = pending[0];

  useEffect(() => {
    if (!current) update({ mode: 'plan' });
  }, [current]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!current) return null;
  return (
    <SlotDeck
      key={slotKey(current)}
      st={st}
      update={update}
      slot={current}
      position={slots.length - pending.length + 1}
      total={slots.length}
      free={(s) => !occupied.has(slotKey(s)) && !st.skipped.includes(slotKey(s))}
      lastDay={lastDay}
      cookedRecipes={cooked.map((c) => c.recipe)}
      fridgeLeft={left}
      onDone={() => update({ mode: 'plan' })}
      used={new Set(data.plan.map((p) => p.recipe_id))}
    />
  );
}

function SlotDeck({
  st,
  update,
  slot,
  position,
  total,
  free,
  lastDay,
  cookedRecipes,
  fridgeLeft,
  onDone,
  used,
}: {
  st: PlannerState;
  update(p: Partial<PlannerState>): void;
  slot: Slot;
  position: number;
  total: number;
  free(s: Slot): boolean;
  lastDay: string;
  cookedRecipes: Recipe[];
  fridgeLeft: ReturnType<typeof fridgeAfter>;
  onDone(): void;
  used: Set<string>;
}) {
  const data = useData();
  const ai = useAi();
  const [batch, setBatch] = useState(st.batch);
  const avoid = useMemo(() => householdAvoid(data.profiles), [data.profiles]);
  const prefer = useMemo(() => householdPrefer(data.profiles), [data.profiles]);
  const [busy, setBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const aiTried = useRef(false);

  const extra = leftoverSlots(slot, batch, free, lastDay);
  const days = 1 + extra.length;
  const maxBatch = 1 + leftoverSlots(slot, 3, free, lastDay).length;
  const servings = st.people * days;

  const pool = useMemo(() => {
    const ids = new Set(data.recipes.map((r) => r.id));
    return [...data.recipes, ...st.aiPool.filter((r) => !ids.has(r.id))];
  }, [data.recipes, st.aiPool]);

  const learned = useMemo(() => learn(data.history, isoDay(new Date())), [data.history]);
  // Co drugie danie dobieramy uniwersalnie, bez patrzenia na gust: ok. połowa planu.
  const explore = data.plan.filter((p) => !p.leftover_of).length % 2 === 1;

  const candidates = useMemo(
    () =>
      rankCandidates(pool, {
        meal: slot.meal,
        tags: st.tags,
        fridge: fridgeLeft,
        favorites: data.favorites,
        servings,
        exclude: new Set([...st.rejected, ...used]),
        planned: cookedRecipes,
        seed: slotKey(slot) + (st.seed ?? ''),
        avoid,
        prefer,
        learned,
        explore,
      }),
    [pool, slot, st.tags, st.rejected, fridgeLeft, data.favorites, servings, used, cookedRecipes, avoid, prefer, learned, explore, st.seed],
  );
  // Karta zostaje na wierzchu, dopóki ktoś jej nie przesunie, nawet gdy dojdą nowe propozycje.
  const shown = useRef<string | null>(null);
  const top: Candidate | undefined = candidates.find((c) => c.recipe.id === shown.current) ?? candidates[0];
  shown.current = top?.recipe.id ?? null;
  const isAi = (r: Recipe) => st.aiPool.some((x) => x.id === r.id);

  const askGemini = async (background = false) => {
    setAiBusy(true);
    setAiError(null);
    try {
      const list = await ai({
        fridge: fridgeLeft.map((f) => ({ name: f.name, ing: f.ingredient_id ?? undefined, amount: f.amount, unit: f.unit })),
        meal: slot.meal,
        tags: filtersForAi(st.tags).tags,
        servings: st.people,
        note: `Propozycje do planu posiłków na kilka dni: proste domowe dania z łatwo dostępnych składników. Lodówka to podpowiedź, nie warunek.${filtersForAi(st.tags).note ? ` Wymagania: ${filtersForAi(st.tags).note}.` : ''}`,
        exclude: pool.filter((r) => r.meal_types.includes(slot.meal)).map((r) => r.title).slice(0, 60),
      });
      const fresh = list.map((a) => toRecipe(a, st.people)).map((r) => ({ ...r, meal_types: r.meal_types.includes(slot.meal) ? r.meal_types : [...r.meal_types, slot.meal], tags: [...new Set([...r.tags, ...filtersForAi(st.tags).tags])] }));
      // Kto sam poprosił o pomysły, od razu widzi pierwszy z nich.
      if (!background && fresh.length) shown.current = fresh[0].id;
      update({ aiPool: [...st.aiPool, ...fresh] });
    } catch (e) {
      if (!background) setAiError((e as Error).message);
    } finally {
      setAiBusy(false);
    }
  };

  // Gdy w bazie zabraknie dań na ten posiłek albo zostały same niedawne,
  // od razu prosimy Gemini (raz na posiłek).
  const stale = !candidates.some((c) => !learned.eatenWithin(c.recipe.id, 14));
  useEffect(() => {
    if (stale && !aiBusy && !aiTried.current) {
      aiTried.current = true;
      void askGemini(!!top);
    }
  }, [stale]); // eslint-disable-line react-hooks/exhaustive-deps

  /** Przepis z Gemini zapisujemy w bazie dopiero, gdy ktoś go wybierze. */
  const persist = async (r: Recipe): Promise<string> => {
    if (!isAi(r)) return r.id;
    const id = await data.saveRecipe({ ...r, id: '' });
    update({ aiPool: st.aiPool.filter((x) => x.id !== r.id) });
    return id;
  };

  const take = async (c: Candidate) => {
    setBusy(true);
    try {
      const recipeId = await persist(c.recipe);
      const mainId = newId();
      await data.addPlanItems([
        { id: mainId, day: slot.day, meal: slot.meal, recipe_id: recipeId, servings, leftover_of: null },
        ...extra.map((s) => ({ id: newId(), day: s.day, meal: s.meal, recipe_id: recipeId, servings: st.people, leftover_of: mainId })),
      ]);
      await data.recordHistory([{ id: mainId, recipe: { ...c.recipe, id: recipeId }, action: 'taken', day: slot.day }]);
    } finally {
      setBusy(false);
    }
  };
  const reject = (c: Candidate) => {
    update({ rejected: [...st.rejected, c.recipe.id] });
    void data.recordHistory([{ recipe: c.recipe, action: 'rejected' }]);
  };
  const like = async (c: Candidate) => {
    const id = await persist(c.recipe);
    await data.toggleFavorite(id);
  };

  return (
    <>
      <div className="row" style={{ justifyContent: 'space-between' }}>
        <span className="muted small">
          Posiłek {position} z {total}
        </span>
        <button className="btn ghost" onClick={onDone}>
          Pokaż plan
        </button>
      </div>
      <h1 style={{ marginBottom: 2 }}>{mealLabel(slot.meal)}</h1>
      <p className="muted" style={{ marginTop: 0 }}>
        {dayLabel(slot.day)}
        {extra.length > 0 && <> i {extra.map((s) => dayLabel(s.day).split(' ')[0].toLowerCase()).join(', ')} (resztki)</>}
      </p>

      {top ? (
        <SwipeCard key={top.recipe.id} c={top} ai={isAi(top.recipe)} servings={servings} days={days} busy={busy} onTake={() => take(top)} onReject={() => reject(top)} onLike={() => like(top)} />
      ) : (
        <div className="empty">
          <strong>{aiBusy ? 'Gemini szuka pomysłów…' : 'Brak kolejnych dań w bazie'}</strong>
          {aiBusy ? 'To zwykle trwa od kilkunastu sekund do minuty.' : 'Poproś Gemini o nowe propozycje albo pomiń ten posiłek.'}
        </div>
      )}

      {maxBatch > 1 && (
        <div className="row" style={{ justifyContent: 'space-between', marginTop: 14 }}>
          <span>Gotuj raz na</span>
          <div className="chips" style={{ margin: 0, padding: 0 }}>
            {[1, 2, 3].filter((n) => n <= maxBatch).map((n) => (
              <button key={n} className={'chip' + (batch === n ? ' on' : '')} onClick={() => setBatch(n)}>
                {dni(n)}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="actions">
        <button className="btn secondary" disabled={aiBusy} onClick={() => askGemini()}>
          {aiBusy ? 'Gemini myśli…' : 'Pomysły od Gemini'}
        </button>
        <button className="btn ghost" onClick={() => update({ skipped: [...st.skipped, slotKey(slot)] })}>
          Pomiń ten posiłek
        </button>
      </div>
      {aiError && <div className="notice err">{aiError}</div>}
    </>
  );
}

function SwipeCard({
  c,
  ai,
  servings,
  days,
  busy,
  onTake,
  onReject,
  onLike,
}: {
  c: Candidate;
  ai: boolean;
  servings: number;
  days: number;
  busy: boolean;
  onTake(): void;
  onReject(): void;
  onLike(): void;
}) {
  const data = useData();
  const [dx, setDx] = useState(0);
  const start = useRef<number | null>(null);
  const r = c.recipe;
  const fav = data.favorites.has(r.id);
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
    if (dx > 90 && !busy) onTake();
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
      <div className="m muted">
        {[r.time_min ? `${r.time_min} min` : null, ai ? 'nowy pomysł od Gemini' : c.favorite ? 'ulubione' : null, days > 1 ? `${porcje(servings)} na ${dni(days)}` : porcje(servings)]
          .filter(Boolean)
          .join(', ')}
      </div>
      <div style={{ margin: '4px 0 6px' }}>
        <MacroLine m={recipeNutrition(r).perServing} /> <span className="muted small">na porcję</span>
      </div>
      <Coverage match={c} />
      <div className="need" style={{ marginTop: 8 }}>
        {c.missing.length ? (
          <>
            Dokup: <b>{c.missing.map((x) => x.ri.name.toLowerCase()).join(', ')}</b>
            {c.cost > 0 && <span className="muted">, {zl(c.cost)}</span>}
          </>
        ) : (
          'Masz wszystko w lodówce'
        )}
      </div>
      {c.shared > 0 && <div className="muted small">Dzieli {c.shared} {c.shared === 1 ? 'składnik' : 'składniki'} z innymi daniami w planie</div>}
      <p className="swipe-ings">{required.map((i) => i.name).join(', ')}</p>
      {!ai && (
        <Link className="small" to={`/przepisy/${r.id}`}>
          Zobacz przepis
        </Link>
      )}
      <div className="swipe-actions">
        <button className="round reject" onClick={onReject} aria-label="Odrzuć">
          <IconX />
        </button>
        <button className={'round like' + (fav ? ' on' : '')} onClick={onLike} aria-label={fav ? 'Usuń z ulubionych' : 'Dodaj do ulubionych'} aria-pressed={fav}>
          <IconHeart filled={fav} />
        </button>
        <button className="round take" onClick={onTake} disabled={busy} aria-label="Biorę do planu">
          <IconCheck />
        </button>
      </div>
      <div className="swipe-legend muted small">
        <span>Odrzuć</span>
        <span>Ulubione</span>
        <span>Biorę</span>
      </div>
    </div>
  );
}

function PlanView({ st, update }: { st: PlannerState; update(p: Partial<PlannerState>): void }) {
  const data = useData();
  const { slots, cooked, occupied } = usePlanContext(st);
  const [added, setAdded] = useState<number | null>(null);
  const byId = useMemo(() => new Map(data.recipes.map((r) => [r.id, r])), [data.recipes]);
  const portion = useMemo(() => {
    const cache = new Map<string, Macros>();
    return (id: string): Macros | null => {
      const r = byId.get(id);
      if (!r) return null;
      if (!cache.has(id)) cache.set(id, recipeNutrition(r).perServing);
      return cache.get(id)!;
    };
  }, [byId]);

  // Plan mógł ułożyć ktoś inny na innym telefonie: pokazujemy też jego dni.
  const days = useMemo(() => {
    const set = new Set([...slots.map((s) => s.day), ...data.plan.map((p) => p.day)]);
    return [...set].sort();
  }, [slots, data.plan]);
  const emptySlots = slots.filter((s) => !occupied.has(slotKey(s)));

  const shopping = useMemo(() => shoppingForPlan(cooked, data.fridge, data.shopping), [cooked, data.fridge, data.shopping]);
  const total = shopping.reduce((s, x) => s + x.cost, 0);
  const meals = data.plan.length;
  const cookCount = data.plan.filter((p) => !p.leftover_of).length;

  const removeItem = (p: PlanItem) => {
    const ids = [p.id, ...data.plan.filter((x) => x.leftover_of === p.id).map((x) => x.id)];
    void data.removePlanItems(ids);
    void data.removeHistory([p.id]);
  };

  return (
    <>
      <h1>Plan posiłków</h1>
      {days.length > 0 && (
        <p className="muted" style={{ marginTop: 0 }}>
          {dni(days.length)}, od {dayLabel(days[0]).split(' ')[1]}, {st.people} os.
        </p>
      )}
      {data.planLocalOnly && (
        <div className="notice">
          Plan zapisuje się na razie tylko na tym telefonie. Żeby widzieć go na obu, trzeba raz uruchomić plik supabase/plan-posilkow.sql w Supabase.
        </div>
      )}

      {data.historyLocalOnly && !data.planLocalOnly && (
        <div className="notice">
          Podpowiedzi uczą się na razie osobno na każdym telefonie. Żeby uczyły się wspólnie, trzeba raz uruchomić plik supabase/historia-dan.sql w Supabase.
        </div>
      )}

      {cookCount > 0 && cookCount < meals && (
        <p>
          Gotujesz <b>{cookCount}</b> {cookCount === 1 ? 'raz' : 'razy'} na <b>{meals}</b> posiłków.
        </p>
      )}

      {cooked.length > 0 && (
        <div className="sheet">
          <div className="title">Zakupy na plan</div>
          {shopping.length ? (
            <>
              <ul className="list">
                {shopping.map((s) => (
                  <li key={s.ingredient_id ?? s.name} className="item" style={{ minHeight: 40 }}>
                    <span className="name">{s.name}</span>
                    <span className="qty">{formatQuantity(s.amount, s.unit)}</span>
                  </li>
                ))}
              </ul>
              <p className="muted small">Lodówka już odjęta. Razem {zl(total)}.</p>
              <button
                className="btn block"
                onClick={async () => {
                  await data.addToShopping(shopping.map(({ cost: _c, ...s }) => s));
                  setAdded(shopping.length);
                }}
              >
                Dodaj {shopping.length} do listy zakupów
              </button>
            </>
          ) : (
            <p className="muted" style={{ margin: 0 }}>
              {added ? `Dodano ${added} produktów do listy zakupów. ` : ''}
              Wszystko jest w lodówce albo na liście zakupów.
            </p>
          )}
        </div>
      )}

      {days.map((day) => {
        const items = data.plan.filter((p) => p.day === day);
        const daySlots = slots.filter((s) => s.day === day && !occupied.has(slotKey(s)));
        const rows = [...items.map((p) => ({ meal: p.meal, p })), ...daySlots.map((s) => ({ meal: s.meal, p: null as PlanItem | null }))].sort(
          (a, b) => MEAL_TYPES.findIndex((m) => m.id === a.meal) - MEAL_TYPES.findIndex((m) => m.id === b.meal),
        );
        const dayMacros = sumMacros(items.map((p) => portion(p.recipe_id)).filter((m): m is Macros => !!m));
        return (
          <section key={day}>
            <h3 className="day-head">
              {dayLabel(day)}
              {items.length > 0 && (
                <span>
                  {Math.round(dayMacros.kcal)} kcal, {Math.round(dayMacros.protein)} g białka na osobę
                </span>
              )}
            </h3>
            <ul className="list">
              {rows.map(({ meal, p }) => {
                const r = p ? byId.get(p.recipe_id) : undefined;
                const src = p?.leftover_of ? data.plan.find((x) => x.id === p.leftover_of) : undefined;
                return (
                  <li key={p?.id ?? meal} className="item plan-item">
                    <span className="plan-meal">{mealLabel(meal)}</span>
                    <span className="name">
                      {p && r ? (
                        <Link to={`/przepisy/${r.id}`} className="plan-link">
                          {r.title}
                        </Link>
                      ) : p ? (
                        <span className="muted">Usunięty przepis</span>
                      ) : (
                        <span className="muted">{st.skipped.includes(`${day}:${meal}`) ? 'Pominięte' : 'Do wybrania'}</span>
                      )}
                      {p && (
                        <span className="meta">
                          {src ? `Resztki z: ${dayLabel(src.day).split(' ')[0].toLowerCase()}` : porcje(p.servings)}
                          {!src && p.servings > st.people && ', zostanie na kolejne dni'}
                          {portion(p.recipe_id) && `, ${Math.round(portion(p.recipe_id)!.kcal)} kcal/porcja`}
                        </span>
                      )}
                    </span>
                    {p && (
                      <button className="icon-btn" aria-label={`Usuń ${r?.title ?? 'danie'} z planu`} onClick={() => removeItem(p)}>
                        <IconX />
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}

      {!data.plan.length && !emptySlots.length && <div className="empty">Plan jest pusty.</div>}

      <div className="actions">
        {emptySlots.length > 0 && (
          <button className="btn" onClick={() => update({ mode: 'swipe', skipped: [] })}>
            Dobierz dania ({emptySlots.length})
          </button>
        )}
        <button className="btn secondary" onClick={() => update({ mode: 'setup' })}>
          Nowy plan
        </button>
      </div>
    </>
  );
}
