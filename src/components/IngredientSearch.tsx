import { useState } from 'react';
import { findExact, searchIngredients } from '../data/ingredients';
import { CATEGORY_LABELS, type Ingredient } from '../lib/types';

interface Props {
  placeholder: string;
  /** Wybrany składnik ze słownika albo własna nazwa (gdy nie ma go w słowniku). */
  onPick: (pick: { ingredient?: Ingredient; name: string }) => void;
  autoFocus?: boolean;
}

export function IngredientSearch({ placeholder, onPick, autoFocus }: Props) {
  const [q, setQ] = useState('');
  const [hl, setHl] = useState(0);
  const results = searchIngredients(q, 7);
  const options = q.trim()
    ? [...results.map((r) => ({ ingredient: r, name: r.name })), ...(findExact(q) ? [] : [{ ingredient: undefined, name: q.trim() }])]
    : [];

  const pick = (i: number) => {
    const o = options[i];
    if (!o) return;
    onPick(o);
    setQ('');
    setHl(0);
  };

  return (
    <div className="search">
      <input
        className="field"
        type="search"
        enterKeyHint="done"
        placeholder={placeholder}
        value={q}
        autoFocus={autoFocus}
        onChange={(e) => {
          setQ(e.target.value);
          setHl(0);
        }}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown') setHl((h) => Math.min(h + 1, options.length - 1));
          else if (e.key === 'ArrowUp') setHl((h) => Math.max(h - 1, 0));
          else if (e.key === 'Enter') {
            // Bez tego Enter przechodzi do panelu ilości, który od razu się zatwierdza.
            e.preventDefault();
            pick(hl);
          }
          else if (e.key === 'Escape') setQ('');
        }}
        aria-label={placeholder}
      />
      {options.length > 0 && (
        <ul className="suggestions" role="listbox">
          {options.map((o, i) => (
            <li key={(o.ingredient?.id ?? 'custom') + o.name}>
              <button type="button" className={i === hl ? 'hl' : ''} onMouseDown={(e) => e.preventDefault()} onClick={() => pick(i)}>
                <span>{o.ingredient ? o.name : `Dodaj „${o.name}”`}</span>
                <span className="cat">{o.ingredient ? CATEGORY_LABELS[o.ingredient.category] : 'spoza listy'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
