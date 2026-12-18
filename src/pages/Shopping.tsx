import { useState } from 'react';
import { AmountSheet } from '../components/AmountSheet';
import { IconCheck, IconX } from '../components/icons';
import { IngredientSearch } from '../components/IngredientSearch';
import { boughtAmount } from '../lib/matching';
import { getIngredient } from '../data/ingredients';
import type { Ingredient, ShoppingItem } from '../lib/types';
import { formatQuantity } from '../lib/units';
import { itemName, useData } from '../store/DataContext';

export function Shopping() {
  const { shopping, addToShopping, updateShopping, removeFromShopping, addToFridge, backend } = useData();
  const [adding, setAdding] = useState<{ ingredient?: Ingredient; name: string } | null>(null);
  const [editing, setEditing] = useState<string | null>(null);
  const todo = shopping.filter((s) => !s.checked);
  const done = shopping.filter((s) => s.checked);

  const moveToFridge = async () => {
    await addToFridge(
      done.map((d) => ({
        ingredient_id: d.ingredient_id,
        name: d.name,
        ...boughtAmount(d),
      })),
    );
    await removeFromShopping(done.map((d) => d.id));
  };

  const row = (it: ShoppingItem) =>
    editing === it.id ? (
      <li key={it.id}>
        <AmountSheet
          title={itemName(it)}
          initialAmount={it.amount}
          initialUnit={it.unit ?? getIngredient(it.ingredient_id)?.unit}
          confirmLabel="Zapisz"
          onCancel={() => setEditing(null)}
          onConfirm={async ({ amount, unit }) => {
            await updateShopping(it.id, { amount, unit });
            setEditing(null);
          }}
        />
      </li>
    ) : (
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
        <button
          className="name"
          style={{ background: 'none', border: 0, textAlign: 'left', padding: 0, cursor: 'pointer', color: 'inherit' }}
          onClick={() => setEditing(it.id)}
          aria-label={`Zmień ilość: ${itemName(it)}`}
        >
          {itemName(it)}
          {backend.kind === 'supabase' && it.added_by && <span className="meta">{it.added_by}</span>}
        </button>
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
        onPick={setAdding}
      />
      {adding && (
        <AmountSheet
          title={adding.name}
          initialUnit={adding.ingredient?.unit}
          confirmLabel="Dodaj do listy"
          onCancel={() => setAdding(null)}
          onConfirm={async ({ amount, unit }) => {
            await addToShopping([{ ingredient_id: adding.ingredient?.id ?? null, name: adding.name, amount, unit }]);
            setAdding(null);
          }}
        />
      )}

      {shopping.length === 0 && (
        <div className="empty">
          <strong>Lista jest pusta</strong>
          Dopisz coś powyżej albo dodaj brakujące składniki z przepisu.
        </div>
      )}

      {todo.length > 0 && (
        <>
          <h3>Do kupienia</h3>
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
