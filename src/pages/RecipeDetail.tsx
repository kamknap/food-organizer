import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AmountSheet } from '../components/AmountSheet';
import { RecipeChat } from '../components/RecipeChat';
import { IngredientGroups } from '../components/IngredientList';
import { MacroPanel } from '../components/MacroPanel';
import { IconBack, IconCart, IconFridge, IconHeart } from '../components/icons';
import { getIngredient } from '../data/ingredients';
import { requestSpices } from '../lib/aiClient';
import { boughtAmount, consumeFromFridge, isRequired, matchRecipe, type Consumption } from '../lib/matching';
import type { RecipeIngredient } from '../lib/types';
import { MEAL_TYPES, TAGS } from '../lib/types';
import { ovenModeMissing } from '../lib/oven';
import { recipeNutrition } from '../lib/nutrition';
import { amountText, isSpice, mergeSpices, needsSpices } from '../lib/spices';
import { formatQuantity } from '../lib/units';
import { itemName, useData } from '../store/DataContext';
import { useSettings } from '../store/settings';

export function RecipeDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const data = useData();
  const [settings] = useSettings();
  const recipe = data.recipes.find((r) => r.id === id);
  const [servings, setServings] = useState(settings.people);
  const [flash, setFlash] = useState<string | null>(null);
  const [plan, setPlan] = useState<Consumption | null>(null);
  const [usedUp, setUsedUp] = useState<Set<string>>(new Set());
  const [adding, setAdding] = useState<{ ri: RecipeIngredient; to: 'fridge' | 'list' } | null>(null);

  const [seasoning, setSeasoning] = useState(false);

  useEffect(() => {
    if (!flash) return;
    const t = setTimeout(() => setFlash(null), 3000);
    return () => clearTimeout(t);
  }, [flash]);

  if (!recipe)
    return (
      <div className="empty">
        <strong>Nie ma takiego przepisu</strong>
        <Link to="/przepisy">Wróć do przepisów</Link>
      </div>
    );

  const scale = servings / recipe.servings;
  const match = matchRecipe(recipe, data.fridge, servings);
  const missingSet = new Set(match.missing.map((m) => m.ri));
  const haveSet = new Set(match.have);
  const fav = data.favorites.has(recipe.id);

  const ingName = (ri: RecipeIngredient) => getIngredient(ri.ing)?.name ?? ri.name;
  const inFridge = (ri: RecipeIngredient) => data.fridge.some((f) => (ri.ing ? f.ingredient_id === ri.ing : f.name.toLowerCase() === ri.name.toLowerCase()));
  const onList = (ri: RecipeIngredient) =>
    data.shopping.some((s) => !s.checked && (ri.ing ? s.ingredient_id === ri.ing : s.name.toLowerCase() === ri.name.toLowerCase()));
  /** Ilość z przepisu (dla brakującego: tyle, ile brakuje). */
  const needed = (ri: RecipeIngredient) => {
    const miss = match.missing.find((m) => m.ri === ri);
    if (miss) return { amount: miss.amount ?? null, unit: miss.amount != null ? (miss.unit ?? null) : null };
    return ri.amount != null && ri.unit ? { amount: ri.amount * scale, unit: ri.unit } : { amount: null, unit: null };
  };
  /** Podpowiedź ilości w panelu: zwykle całe opakowanie. */
  const suggested = (ri: RecipeIngredient) => boughtAmount({ ingredient_id: ri.ing ?? null, ...needed(ri) });
  const toList = async (ri: RecipeIngredient) => {
    if (onList(ri)) return setFlash(`${ingName(ri)} już jest na liście zakupów.`);
    await data.addToShopping([{ ingredient_id: ri.ing ?? null, name: ingName(ri), ...needed(ri) }]);
    setFlash(`Dodano do listy zakupów: ${ingName(ri)}`);
  };
  const labels = [
    ...recipe.meal_types.map((m) => MEAL_TYPES.find((x) => x.id === m)?.label),
    ...recipe.tags.map((t) => TAGS.find((x) => x.id === t)?.label),
  ].filter(Boolean);

  const addMissing = async () => {
    await data.addToShopping(
      match.missing.map((m) => ({
        ingredient_id: m.ingredientId ?? null,
        name: getIngredient(m.ingredientId)?.name ?? m.ri.name,
        amount: m.amount ?? null,
        unit: m.amount != null ? (m.unit ?? null) : null,
      })),
    );
    setFlash(`Dodano do listy zakupów: ${match.missing.length}`);
  };

  const addSpices = async () => {
    setSeasoning(true);
    try {
      const next = mergeSpices(recipe, await requestSpices(recipe));
      if (next === recipe) return setFlash('Gemini nie znalazł przypraw do tego dania.');
      await data.saveRecipe(next);
      setFlash('Dodano przyprawy do przepisu.');
    } catch (e) {
      setFlash((e as Error).message);
    } finally {
      setSeasoning(false);
    }
  };

  const startCooked = () => {
    setPlan(consumeFromFridge(recipe, data.fridge, servings));
    setUsedUp(new Set());
  };

  const applyCooked = async () => {
    if (!plan) return;
    for (const u of plan.update) await data.updateFridge(u.id, { amount: u.amount });
    const remove = [...plan.remove, ...usedUp];
    if (remove.length) await data.removeFromFridge(remove);
    setPlan(null);
    setFlash('Lodówka zaktualizowana');
  };

  const byId = new Map(data.fridge.map((f) => [f.id, f]));

  return (
    <>
      <button className="btn ghost" style={{ marginLeft: -10 }} onClick={() => nav(-1)}>
        <IconBack /> Wróć
      </button>
      <div className="recipe-head">
        <h1>{recipe.title}</h1>
        <button
          className={'icon-btn' + (fav ? ' on' : '')}
          aria-pressed={fav}
          aria-label={fav ? 'Usuń z ulubionych' : 'Dodaj do ulubionych'}
          onClick={() => data.toggleFavorite(recipe.id)}
        >
          <IconHeart filled={fav} />
        </button>
      </div>
      <div className="recipe-meta">
        <div className="stepper" aria-label="Liczba osób">
          <button onClick={() => setServings((s) => Math.max(1, s - 1))} aria-label="Mniej osób">
            −
          </button>
          <span>
            {servings} {servings === 1 ? 'osoba' : servings < 5 ? 'osoby' : 'osób'}
          </span>
          <button onClick={() => setServings((s) => Math.min(20, s + 1))} aria-label="Więcej osób">
            +
          </button>
        </div>
        {recipe.time_min && <span>{recipe.time_min} min</span>}
        {labels.length > 0 && <span>{labels.join(', ')}</span>}
      </div>
      <MacroPanel n={recipeNutrition(recipe, servings)} servings={servings} />

      <IngredientGroups
        items={recipe.ingredients}
        row={(ri, i) => {
          const status = haveSet.has(ri) || (isSpice(ri) && inFridge(ri)) ? 'have' : missingSet.has(ri) ? 'miss' : '';
          return (
            <li key={i}>
              <span className={'dot ' + status} title={status === 'have' ? 'Masz' : status === 'miss' ? 'Brakuje' : undefined} />
              <span className="nm">
                {ri.name}
                {ri.optional && !isSpice(ri) && <span className="opt"> (opcjonalnie)</span>}
                {!isRequired(ri) && !ri.optional && !isSpice(ri) && getIngredient(ri.ing)?.staple && <span className="opt"> (z zapasów)</span>}
              </span>
              <span className="q">{amountText(ri, scale)}</span>
              <span className="ing-actions">
                <button
                  className={'mini' + (inFridge(ri) ? ' on' : '')}
                  aria-label={`Dodaj do lodówki: ${ingName(ri)}`}
                  title="Dodaj do lodówki"
                  onClick={() => setAdding(adding?.ri === ri && adding.to === 'fridge' ? null : { ri, to: 'fridge' })}
                >
                  <IconFridge />
                </button>
                <button
                  className={'mini' + (onList(ri) ? ' on' : '')}
                  aria-label={`Dodaj do listy zakupów: ${ingName(ri)}`}
                  title="Dodaj do listy zakupów"
                  onClick={() => (onList(ri) ? toList(ri) : setAdding(adding?.ri === ri && adding.to === 'list' ? null : { ri, to: 'list' }))}
                >
                  <IconCart />
                </button>
              </span>
              {adding?.ri === ri && adding.to === 'list' && (
                <div className="ing-sheet">
                  <AmountSheet
                    title={`${ingName(ri)} na listę zakupów`}
                    initialAmount={needed(ri).amount != null ? Math.round(needed(ri).amount! * 100) / 100 : null}
                    initialUnit={needed(ri).unit ?? getIngredient(ri.ing)?.unit}
                    confirmLabel="Dodaj do listy"
                    onCancel={() => setAdding(null)}
                    onConfirm={async ({ amount, unit }) => {
                      await data.addToShopping([{ ingredient_id: ri.ing ?? null, name: ingName(ri), amount, unit }]);
                      setAdding(null);
                      setFlash(`Dodano do listy zakupów: ${ingName(ri)}`);
                    }}
                  />
                </div>
              )}
              {adding?.ri === ri && adding.to === 'fridge' && (
                <div className="ing-sheet">
                  <AmountSheet
                    title={`${ingName(ri)} do lodówki`}
                    initialAmount={suggested(ri).amount}
                    initialUnit={suggested(ri).unit ?? getIngredient(ri.ing)?.unit}
                    withExpiry
                    confirmLabel="Dodaj do lodówki"
                    onCancel={() => setAdding(null)}
                    onConfirm={async (v) => {
                      await data.addToFridge([{ ingredient_id: ri.ing ?? null, name: ingName(ri), ...v }]);
                      setAdding(null);
                      setFlash(`${ingName(ri)} w lodówce${v.amount != null ? `: ${formatQuantity(v.amount, v.unit)}` : ''}.`);
                    }}
                  />
                </div>
              )}
            </li>
          );
        }}
      />
      {needsSpices(recipe) && (
        <button className="btn ghost" style={{ marginLeft: -10 }} disabled={seasoning} onClick={addSpices}>
          {seasoning ? 'Dobieram przyprawy, to trwa do minuty…' : 'Dobierz przyprawy (Gemini)'}
        </button>
      )}

      {flash && <div className="notice toast" role="status">{flash}</div>}

      <div className="actions">
        {match.missing.length > 0 && (
          <button className="btn" onClick={addMissing}>
            Dodaj brakujące do zakupów ({match.missing.length})
          </button>
        )}
        <button className="btn secondary" onClick={startCooked}>
          Ugotowane, odejmij z lodówki
        </button>
      </div>

      {plan && (
        <div className="sheet">
          <div className="title">Co zabrać z lodówki</div>
          {plan.update.length + plan.remove.length + plan.unknown.length === 0 ? (
            <p className="muted">Żaden składnik tego przepisu nie jest w lodówce.</p>
          ) : (
            <ul className="list">
              {plan.update.map((u) => {
                const f = byId.get(u.id)!;
                return (
                  <li key={u.id} className="item">
                    <span className="name">{itemName(f)}</span>
                    <span className="qty">
                      {formatQuantity(f.amount, f.unit)} → {formatQuantity(u.amount, f.unit)}
                    </span>
                  </li>
                );
              })}
              {plan.remove.map((id) => (
                <li key={id} className="item">
                  <span className="name">{itemName(byId.get(id)!)}</span>
                  <span className="qty">zużyte w całości</span>
                </li>
              ))}
              {plan.unknown.map((id) => {
                const f = byId.get(id)!;
                const on = usedUp.has(id);
                return (
                  <li key={id} className="item">
                    <span className="name">
                      {itemName(f)}
                      <span className="meta">Nie umiem policzyć ilości. Zaznacz, jeśli się skończyło.</span>
                    </span>
                    <label className="check small">
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={() => {
                          const n = new Set(usedUp);
                          if (on) n.delete(id);
                          else n.add(id);
                          setUsedUp(n);
                        }}
                      />
                      skończyło się
                    </label>
                  </li>
                );
              })}
            </ul>
          )}
          <div className="actions">
            <button
              className="btn"
              onClick={() => {
                void data.recordHistory([{ recipe, action: 'cooked' }]);
                void applyCooked();
              }}
            >
              Zapisz zmiany
            </button>
            <button className="btn ghost" onClick={() => setPlan(null)}>
              Anuluj
            </button>
          </div>
        </div>
      )}

      <h2>Przygotowanie</h2>
      <ol className="steps">
        {recipe.steps.map((s, i) => (
          <li key={i}>
            <span>{s}</span>
          </li>
        ))}
      </ol>
      {ovenModeMissing(recipe.steps) && (
        <p className="muted small">Przepis nie podaje trybu piekarnika. Zwykle chodzi o góra-dół; na termoobiegu ustaw ok. 20°C mniej.</p>
      )}

      {recipe.custom && (
        <div className="actions">
          <Link className="btn secondary" to={`/przepisy/${recipe.id}/edytuj`}>
            Edytuj przepis
          </Link>
          <button
            className="btn danger"
            onClick={async () => {
              if (!window.confirm('Usunąć ten przepis?')) return;
              await data.deleteRecipe(recipe.id);
              nav('/przepisy', { replace: true });
            }}
          >
            Usuń przepis
          </button>
        </div>
      )}

      <RecipeChat key={recipe.id} recipe={recipe} servings={servings} missing={match.missing[0] && ingName(match.missing[0].ri)} />
    </>
  );
}
