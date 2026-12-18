import { IconCheck, IconX } from '../components/icons';
import { IngredientSearch } from '../components/IngredientSearch';
import { getIngredient } from '../data/ingredients';
import { estimateCost } from '../lib/matching';
import type { ShoppingItem } from '../lib/types';
import { formatQuantity } from '../lib/units';
import { itemName, useData } from '../store/DataContext';

const cost = (it: ShoppingItem) => estimateCost(it.ingredient_id ?? undefined, it.amount ?? undefined, it.unit ?? undefined);

export function Shopping() {
  const { shopping, addToShopping, updateShopping, removeFromShopping, addToFridge, backend } = useData();
  const todo = shopping.filter((s) => !s.checked);
  const done = shopping.filter((s) => s.checked);
  const total = todo.reduce((s, it) => s + cost(it), 0);

  const moveToFridge = async () => {
    await addToFridge(
      done.map((d) => ({
        ingredient_id: d.ingredient_id,
        name: d.name,
        // Kupujemy całe opakowania: bez podanej ilości zakładamy jedno opakowanie.
        amount: d.amount ?? getIngredient(d.ingredient_id)?.pack ?? null,
        unit: d.amount != null ? d.unit : (getIngredient(d.ingredient_id)?.unit ?? null),
      })),
    );
    await removeFromShopping(done.map((d) => d.id));
  };

  const row = (it: ShoppingItem) => (
    <li key={it.id} className={it.checked ? 'done' : ''}>
      <div className="item">
        <button
          className={'checkbox' + (it.checked ? ' on' : '')}
          aria-label={it.checked ? `Odznacz ${itemName(it)}` : `Kupione: ${itemName(it)}`}
          aria-pressed={it.checked}
          onClick={() => updateShopping(it.id, { checked: !it.checked })}
        >
          {it.checked && <IconCheck />}
        </button>
        <span className="name">
          {itemName(it)}
          {backend.kind === 'supabase' && it.added_by && <span className="meta">{it.added_by}</span>}
        </span>
        <span className="qty">{formatQuantity(it.amount, it.unit)}</span>
        <button className="icon-btn" aria-label={`Usuń ${itemName(it)}`} onClick={() => removeFromShopping([it.id])}>
          <IconX />
        </button>
      </div>
    </li>
  );

  return (
    <>
      <h1>Zakupy</h1>
      <IngredientSearch
        placeholder="Dopisz do listy"
        onPick={({ ingredient, name }) => addToShopping([{ ingredient_id: ingredient?.id ?? null, name, amount: null, unit: null }])}
      />

      {shopping.length === 0 && (
        <div className="empty">
          <strong>Lista jest pusta</strong>
          Dopisz coś powyżej albo dodaj brakujące składniki z przepisu.
        </div>
      )}

      {todo.length > 0 && (
        <>
          <h3>Do kupienia{total > 0 && `, szacunkowo ${Math.round(total)} zł`}</h3>
          <ul className="list">{todo.map(row)}</ul>
        </>
      )}

      {done.length > 0 && (
        <>
          <h3>Kupione</h3>
          <ul className="list">{done.map(row)}</ul>
          <div className="actions">
            <button className="btn" onClick={moveToFridge}>
              Przenieś kupione do lodówki
            </button>
            <button className="btn ghost" onClick={() => removeFromShopping(done.map((d) => d.id))}>
              Usuń kupione
            </button>
          </div>
        </>
      )}
    </>
  );
}
