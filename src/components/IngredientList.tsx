import type { ReactNode } from 'react';
import { amountText, splitSpices } from '../lib/spices';
import type { RecipeIngredient } from '../lib/types';

/** Lista składników z przyprawami w osobnej, opcjonalnej grupie. */
export function IngredientGroups({ items, row }: { items: RecipeIngredient[]; row(ri: RecipeIngredient, key: number): ReactNode }) {
  const { main, spices } = splitSpices(items);
  return (
    <>
      <ul className="ingredients">{main.map(row)}</ul>
      {spices.length > 0 && (
        <>
          <h3 className="spices-head">
            Przyprawy <span className="opt">(opcjonalnie)</span>
          </h3>
          <ul className="ingredients">{spices.map(row)}</ul>
        </>
      )}
    </>
  );
}

/** Podgląd składników bez przycisków (propozycje Gemini, import). */
export function IngredientList({ items, status }: { items: RecipeIngredient[]; status?(ri: RecipeIngredient): string }) {
  return (
    <IngredientGroups
      items={items}
      row={(ri, i) => (
        <li key={i}>
          <span className={'dot ' + (status?.(ri) ?? '')} />
          <span className="nm">
            {ri.name}
            {ri.optional && !splitSpices([ri]).spices.length && <span className="opt"> (opcjonalnie)</span>}
          </span>
          <span className="q">{amountText(ri)}</span>
        </li>
      )}
    />
  );
}
