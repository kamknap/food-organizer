import { useState } from 'react';
import type { Macros, RecipeNutrition } from '../lib/nutrition';

const r = (n: number) => Math.round(n);

/** Pasek: kcal oraz białko, tłuszcz, węglowodany. */
export function MacroLine({ m }: { m: Macros }) {
  return (
    <span className="macro-line">
      <b>{r(m.kcal)} kcal</b> <span>B {r(m.protein)} g</span> <span>T {r(m.fat)} g</span> <span>W {r(m.carbs)} g</span>
    </span>
  );
}

/** Wartości odżywcze przepisu z przełącznikiem: na porcję albo za całość. */
export function MacroPanel({ n, servings }: { n: RecipeNutrition; servings: number }) {
  const [whole, setWhole] = useState(false);
  const m = whole ? n.total : n.perServing;
  return (
    <section className="macros" aria-label="Wartości odżywcze">
      <div className="macro-switch" role="tablist">
        <button role="tab" aria-selected={!whole} className={whole ? '' : 'on'} onClick={() => setWhole(false)}>
          Porcja
        </button>
        <button role="tab" aria-selected={whole} className={whole ? 'on' : ''} onClick={() => setWhole(true)}>
          Całość ({servings} {servings === 1 ? 'porcja' : servings < 5 ? 'porcje' : 'porcji'})
        </button>
      </div>
      <div className="macro-grid">
        <div className="kcal">
          <strong>{r(m.kcal)}</strong>
          <span>kcal</span>
        </div>
        <div>
          <strong>{r(m.protein)} g</strong>
          <span>białko</span>
        </div>
        <div>
          <strong>{r(m.fat)} g</strong>
          <span>tłuszcz</span>
        </div>
        <div>
          <strong>{r(m.carbs)} g</strong>
          <span>węglowodany</span>
        </div>
      </div>
      <p className="meta">
        Wartości orientacyjne.
        {n.unknown.length > 0 && <> Bez: {n.unknown.join(', ')}.</>}
      </p>
    </section>
  );
}
