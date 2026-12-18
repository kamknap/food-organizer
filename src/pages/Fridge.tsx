import { useState } from 'react';
import { AmountSheet } from '../components/AmountSheet';
import { IconX } from '../components/icons';
import { IngredientSearch } from '../components/IngredientSearch';
import { getIngredient } from '../data/ingredients';
import { CATEGORY_LABELS, type FridgeItem, type Ingredient, type IngredientCategory } from '../lib/types';
import { formatQuantity } from '../lib/units';
import { itemName, useData } from '../store/DataContext';

const daysLeft = (date: string) => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((new Date(date + 'T00:00:00').getTime() - today.getTime()) / 86_400_000);
};

function expiryLabel(date: string): { text: string; warn: boolean } {
  const d = daysLeft(date);
  if (d < 0) return { text: 'Po terminie', warn: true };
  if (d === 0) return { text: 'Ważne do dziś', warn: true };
  if (d === 1) return { text: 'Ważne do jutra', warn: true };
  if (d <= 2) return { text: `Ważne jeszcze ${d} dni`, warn: true };
  return { text: `Ważne do ${new Date(date + 'T00:00:00').toLocaleDateString('pl-PL', { day: 'numeric', month: 'short' })}`, warn: false };
}

export function Fridge() {
  const { fridge, addToFridge, updateFridge, removeFromFridge, loading } = useData();
  const [adding, setAdding] = useState<{ ingredient?: Ingredient; name: string } | null>(null);
  const [editing, setEditing] = useState<FridgeItem | null>(null);

  const groups = new Map<IngredientCategory, FridgeItem[]>();
  for (const it of [...fridge].sort((a, b) => itemName(a).localeCompare(itemName(b), 'pl'))) {
    const cat = getIngredient(it.ingredient_id)?.category ?? 'inne';
    groups.set(cat, [...(groups.get(cat) ?? []), it]);
  }
  const order = Object.keys(CATEGORY_LABELS) as IngredientCategory[];
  const expiring = fridge.filter((f) => f.expires_on && daysLeft(f.expires_on) <= 2);

  return (
    <>
      <h1>Wirtualna lodówka</h1>
      <IngredientSearch placeholder="Co masz w domu? Np. jajka, ryż" onPick={setAdding} />

      {adding && (
        <AmountSheet
          title={adding.name}
          initialUnit={adding.ingredient?.unit}
          withExpiry
          confirmLabel="Dodaj do lodówki"
          onCancel={() => setAdding(null)}
          onConfirm={async (v) => {
            await addToFridge([{ ingredient_id: adding.ingredient?.id ?? null, name: adding.name, ...v }]);
            setAdding(null);
          }}
        />
      )}

      {expiring.length > 0 && (
        <div className="notice">
          Zużyj najpierw: {expiring.map((e) => itemName(e)).join(', ')}.
        </div>
      )}

      {!loading && fridge.length === 0 && !adding && (
        <div className="empty">
          <strong>Lodówka jest pusta</strong>
          Wpisz powyżej, co masz w domu. Na tej podstawie podpowiem przepisy.
        </div>
      )}

      {order
        .filter((c) => groups.has(c))
        .map((cat) => (
          <section key={cat}>
            <h3>{CATEGORY_LABELS[cat]}</h3>
            <ul className="list">
              {groups.get(cat)!.map((it) =>
                editing?.id === it.id ? (
                  <li key={it.id}>
                    <AmountSheet
                      title={itemName(it)}
                      initialAmount={it.amount}
                      initialUnit={it.unit ?? getIngredient(it.ingredient_id)?.unit}
                      initialExpiry={it.expires_on}
                      withExpiry
                      confirmLabel="Zapisz"
                      onCancel={() => setEditing(null)}
                      onConfirm={async (v) => {
                        await updateFridge(it.id, v);
                        setEditing(null);
                      }}
                    />
                  </li>
                ) : (
                  <li key={it.id}>
                    <div className="item">
                      <button
                        className="name"
                        style={{ background: 'none', border: 0, textAlign: 'left', padding: 0, cursor: 'pointer' }}
                        onClick={() => setEditing(it)}
                      >
                        {itemName(it)}
                        {it.expires_on && (
                          <span className={'meta' + (expiryLabel(it.expires_on).warn ? ' warn' : '')}>
                            {expiryLabel(it.expires_on).text}
                          </span>
                        )}
                      </button>
                      <span className="qty">{formatQuantity(it.amount, it.unit)}</span>
                      <button className="icon-btn" aria-label={`Usuń ${itemName(it)}`} onClick={() => removeFromFridge([it.id])}>
                        <IconX />
                      </button>
                    </div>
                  </li>
                ),
              )}
            </ul>
          </section>
        ))}
    </>
  );
}
