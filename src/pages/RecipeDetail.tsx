import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { IconBack, IconHeart } from '../components/icons';
import { getIngredient } from '../data/ingredients';
import { consumeFromFridge, isRequired, matchRecipe } from '../lib/matching';
import { MEAL_TYPES, TAGS } from '../lib/types';
import { formatQuantity } from '../lib/units';
import { useData } from '../store/DataContext';
import { useSettings } from '../store/settings';

export function RecipeDetail() {
  const { id } = useParams();
  const nav = useNavigate();
  const data = useData();
  const [settings] = useSettings();
  const recipe = data.recipes.find((r) => r.id === id);
  const [servings, setServings] = useState(settings.people);
  const [flash, setFlash] = useState<string | null>(null);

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

  const cooked = async () => {
    const { update, remove } = consumeFromFridge(recipe, data.fridge, servings);
    for (const u of update) await data.updateFridge(u.id, { amount: u.amount });
    if (remove.length) await data.removeFromFridge(remove);
    setFlash('Odjęto zużyte składniki z lodówki');
  };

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

      <ul className="ingredients">
        {recipe.ingredients.map((ri, i) => {
          const status = haveSet.has(ri) ? 'have' : missingSet.has(ri) ? 'miss' : '';
          const amount = ri.amount != null ? formatQuantity(ri.amount * scale, ri.unit) : ri.text ?? '';
          return (
            <li key={i}>
              <span className={'dot ' + status} title={status === 'have' ? 'Masz' : status === 'miss' ? 'Brakuje' : undefined} />
              <span className="nm">
                {ri.name}
                {ri.optional && <span className="opt"> (opcjonalnie)</span>}
                {!isRequired(ri) && !ri.optional && getIngredient(ri.ing)?.staple && <span className="opt"> (z zapasów)</span>}
              </span>
              <span className="q">{amount}</span>
            </li>
          );
        })}
      </ul>

      {flash && <div className="notice">{flash}</div>}

      <div className="actions">
        {match.missing.length > 0 && (
          <button className="btn" onClick={addMissing}>
            Dodaj brakujące do zakupów ({match.missing.length})
          </button>
        )}
        <button className="btn secondary" onClick={cooked}>
          Ugotowane, odejmij z lodówki
        </button>
      </div>

      <h2>Przygotowanie</h2>
      <ol className="steps">
        {recipe.steps.map((s, i) => (
          <li key={i}>
            <span>{s}</span>
          </li>
        ))}
      </ol>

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
    </>
  );
}
