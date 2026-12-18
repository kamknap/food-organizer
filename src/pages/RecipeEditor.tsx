import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { IconBack, IconX } from '../components/icons';
import { guessIngredient } from '../data/ingredients';
import { parseRecipeText } from '../lib/parse';
import { MEAL_TYPES, TAGS, UNITS, type MealType, type Recipe, type RecipeIngredient, type Tag, type Unit } from '../lib/types';
import { useData } from '../store/DataContext';

interface Row {
  name: string;
  amount: string;
  unit: Unit | '';
  optional: boolean;
  ing?: string;
  alt?: string[];
  text?: string;
}

const toRow = (ri: RecipeIngredient): Row => ({
  name: ri.name,
  amount: ri.amount != null ? String(ri.amount) : ri.text ?? '',
  unit: ri.unit ?? '',
  optional: !!ri.optional,
  ing: ri.ing,
  alt: ri.alt,
});

const emptyRow = (): Row => ({ name: '', amount: '', unit: '', optional: false });

export function RecipeEditor() {
  const { id } = useParams();
  const nav = useNavigate();
  const { recipes, saveRecipe } = useData();
  const existing = id ? recipes.find((r) => r.id === id && r.custom) : undefined;

  const [paste, setPaste] = useState('');
  const [title, setTitle] = useState(existing?.title ?? '');
  const [meals, setMeals] = useState<MealType[]>(existing?.meal_types ?? []);
  const [tags, setTags] = useState<Tag[]>(existing?.tags ?? []);
  const [servings, setServings] = useState(String(existing?.servings ?? 2));
  const [time, setTime] = useState(existing?.time_min ? String(existing.time_min) : '');
  const [rows, setRows] = useState<Row[]>(existing ? existing.ingredients.map(toRow) : [emptyRow()]);
  const [steps, setSteps] = useState(existing?.steps.join('\n') ?? '');
  const [error, setError] = useState<string | null>(null);

  const applyPaste = () => {
    const p = parseRecipeText(paste);
    if (p.title) setTitle(p.title);
    if (p.ingredients.length) setRows(p.ingredients.map(toRow));
    if (p.steps.length) setSteps(p.steps.join('\n'));
    setPaste('');
  };

  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const save = async () => {
    const ingredients: RecipeIngredient[] = rows
      .filter((r) => r.name.trim())
      .map((r) => {
        const n = Number(r.amount.replace(',', '.'));
        const numeric = r.amount.trim() !== '' && Number.isFinite(n);
        const ing = r.ing ?? guessIngredient(r.name)?.id;
        return {
          ...(ing ? { ing } : {}),
          name: r.name.trim(),
          ...(numeric ? { amount: n, unit: (r.unit || 'szt') as Unit } : {}),
          ...(!numeric && r.amount.trim() ? { text: r.amount.trim() } : {}),
          ...(r.optional ? { optional: true } : {}),
          ...(r.alt?.length ? { alt: r.alt } : {}),
        };
      });
    const stepList = steps
      .split('\n')
      .map((s) => s.replace(/^\d+[.)]\s*/, '').trim())
      .filter(Boolean);
    if (!title.trim()) return setError('Podaj nazwę przepisu.');
    if (!ingredients.length) return setError('Dodaj przynajmniej jeden składnik.');
    if (!stepList.length) return setError('Dodaj przynajmniej jeden krok.');
    const recipe: Recipe = {
      id: existing?.id ?? '',
      title: title.trim(),
      meal_types: meals,
      tags,
      servings: Math.max(1, Number(servings) || 2),
      time_min: Number(time) || undefined,
      ingredients,
      steps: stepList,
      source: existing?.source ?? 'user',
    };
    const newId = await saveRecipe(recipe);
    nav(`/przepisy/${newId}`, { replace: true });
  };

  return (
    <>
      <button className="btn ghost" style={{ marginLeft: -10 }} onClick={() => nav(-1)}>
        <IconBack /> Wróć
      </button>
      <h1>{existing ? 'Edytuj przepis' : 'Nowy przepis'}</h1>

      {!existing && (
        <div className="sheet">
          <div className="title">Wklej z notatek</div>
          <p className="muted small">Tytuł w pierwszej linii, składniki z punktorami, kroki ponumerowane. Resztę uzupełnię za Ciebie.</p>
          <textarea className="field" value={paste} onChange={(e) => setPaste(e.target.value)} placeholder={'Camembert w cieście\n• Camembert 250g\n• Ciasto francuskie\n1. Piekarnik 190 termoobieg.'} />
          <div className="actions">
            <button className="btn secondary" disabled={!paste.trim()} onClick={applyPaste}>
              Wypełnij formularz
            </button>
          </div>
        </div>
      )}

      <label className="lbl" htmlFor="title">
        Nazwa
      </label>
      <input id="title" className="field" value={title} onChange={(e) => setTitle(e.target.value)} />

      <label className="lbl">Posiłek</label>
      <div className="chips">
        {MEAL_TYPES.map((m) => (
          <button key={m.id} type="button" className={'chip' + (meals.includes(m.id) ? ' on' : '')} onClick={() => setMeals(toggle(meals, m.id))}>
            {m.label}
          </button>
        ))}
      </div>
      <div className="chips">
        {TAGS.map((t) => (
          <button key={t.id} type="button" className={'chip' + (tags.includes(t.id) ? ' on' : '')} onClick={() => setTags(toggle(tags, t.id))}>
            {t.label}
          </button>
        ))}
      </div>

      <div className="row">
        <div className="grow">
          <label className="lbl" htmlFor="servings">
            Liczba porcji
          </label>
          <input id="servings" className="field" inputMode="numeric" value={servings} onChange={(e) => setServings(e.target.value)} />
        </div>
        <div className="grow">
          <label className="lbl" htmlFor="time">
            Czas (min)
          </label>
          <input id="time" className="field" inputMode="numeric" value={time} onChange={(e) => setTime(e.target.value)} />
        </div>
      </div>

      <h2>Składniki</h2>
      {rows.map((r, i) => (
        <div key={i}>
          <div className="editor-ing">
            <input
              className="field"
              placeholder="Składnik"
              value={r.name}
              onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, name: e.target.value, ing: undefined } : x)))}
              aria-label="Składnik"
            />
            <input
              className="field"
              placeholder="Ilość"
              value={r.amount}
              onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))}
              aria-label="Ilość"
            />
            <select
              className="field"
              value={r.unit}
              onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, unit: e.target.value as Unit } : x)))}
              aria-label="Jednostka"
            >
              <option value="">–</option>
              {UNITS.map((u) => (
                <option key={u} value={u}>
                  {u}
                </option>
              ))}
            </select>
            <button className="icon-btn" aria-label="Usuń składnik" onClick={() => setRows(rows.filter((_, j) => j !== i))}>
              <IconX />
            </button>
          </div>
        </div>
      ))}
      <button className="btn ghost" style={{ marginLeft: -10 }} onClick={() => setRows([...rows, emptyRow()])}>
        Dodaj składnik
      </button>

      <h2>Kroki</h2>
      <p className="muted small">Jeden krok w linii.</p>
      <textarea className="field" style={{ minHeight: 180 }} value={steps} onChange={(e) => setSteps(e.target.value)} />

      {error && <div className="notice err">{error}</div>}
      <div className="actions">
        <button className="btn block" onClick={save}>
          Zapisz przepis
        </button>
      </div>
    </>
  );
}
