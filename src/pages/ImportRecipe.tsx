import { useRef, useState, type ClipboardEvent } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { MacroPanel } from '../components/MacroPanel';
import { IconBack, IconX } from '../components/icons';
import { toRecipe } from '../lib/ai';
import { importRecipe } from '../lib/aiClient';
import { shrinkImage } from '../lib/images';
import { recipeNutrition } from '../lib/nutrition';
import type { Recipe } from '../lib/types';
import { formatQuantity } from '../lib/units';
import { useData } from '../store/DataContext';

const MAX_IMAGES = 4;
type Shot = { mime: string; data: string; preview: string };

/** Tekst z udostępnienia (Android: „Udostępnij” z TikToka, Instagrama lub przeglądarki). */
function sharedText(params: URLSearchParams): string {
  return [params.get('url'), params.get('text'), params.get('title')]
    .filter((x): x is string => !!x?.trim())
    .filter((x, i, a) => a.findIndex((y) => y.includes(x)) === i)
    .join('\n');
}

/** Import przepisu z linku (strona, TikTok, Instagram, YouTube), tekstu albo zrzutów ekranu. */
export function ImportRecipe() {
  const nav = useNavigate();
  const [params] = useSearchParams();
  const { saveRecipe } = useData();
  const [text, setText] = useState(() => sharedText(params));
  const [shots, setShots] = useState<Shot[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [recipe, setRecipe] = useState<Recipe | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const addFiles = async (files: File[]) => {
    const images = files.filter((f) => f.type.startsWith('image/')).slice(0, MAX_IMAGES - shots.length);
    if (!images.length) return;
    setError(null);
    try {
      const done = await Promise.all(images.map((f) => shrinkImage(f)));
      setShots((s) => [...s, ...done].slice(0, MAX_IMAGES));
    } catch {
      setError('Nie udało się wczytać zdjęcia. Spróbuj zrzutu w formacie JPG lub PNG.');
    }
  };

  const onPaste = (e: ClipboardEvent) => {
    const files = [...e.clipboardData.files];
    if (files.some((f) => f.type.startsWith('image/'))) {
      e.preventDefault();
      void addFiles(files);
    }
  };

  const run = async () => {
    setBusy(true);
    setError(null);
    try {
      const r = await importRecipe({
        text: text.trim() || undefined,
        images: shots.length ? shots.map(({ mime, data }) => ({ mime, data })) : undefined,
      });
      setRecipe({ ...toRecipe(r.recipe, r.servings), source: 'user' });
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const ready = text.trim().length > 0 || shots.length > 0;

  if (recipe) {
    return (
      <>
        <button className="btn ghost" style={{ marginLeft: -10 }} onClick={() => setRecipe(null)}>
          <IconBack /> Wróć do importu
        </button>
        <h1>{recipe.title}</h1>
        <p className="muted" style={{ marginTop: 0 }}>
          {[recipe.servings && `${recipe.servings} ${recipe.servings === 1 ? 'porcja' : recipe.servings < 5 ? 'porcje' : 'porcji'}`, recipe.time_min && `${recipe.time_min} min`]
            .filter(Boolean)
            .join(', ')}
        </p>
        <MacroPanel n={recipeNutrition(recipe)} servings={recipe.servings} />
        <ul className="ingredients">
          {recipe.ingredients.map((ri, i) => (
            <li key={i}>
              <span className="dot" />
              <span className="nm">
                {ri.name}
                {ri.optional && <span className="opt"> (opcjonalnie)</span>}
              </span>
              <span className="q">{ri.amount != null ? formatQuantity(ri.amount, ri.unit) : ri.text ?? ''}</span>
            </li>
          ))}
        </ul>
        <h2>Przygotowanie</h2>
        <ol className="steps">
          {recipe.steps.map((s, i) => (
            <li key={i}>
              <span>{s}</span>
            </li>
          ))}
        </ol>
        <div className="actions">
          <button
            className="btn"
            onClick={async () => {
              const id = await saveRecipe({ ...recipe, id: '' });
              nav(`/przepisy/${id}`, { replace: true });
            }}
          >
            Zapisz w moich przepisach
          </button>
          <button className="btn ghost" onClick={() => setRecipe(null)}>
            Odrzuć
          </button>
        </div>
        <p className="muted small">Po zapisaniu możesz go poprawić przyciskiem „Edytuj” w przepisie.</p>
      </>
    );
  }

  return (
    <>
      <button className="btn ghost" style={{ marginLeft: -10 }} onClick={() => nav(-1)}>
        <IconBack /> Wróć
      </button>
      <h1>Import przepisu</h1>
      <p className="muted">
        Wklej link do przepisu (strona, TikTok, Instagram, YouTube) albo jego tekst, albo dodaj zrzuty ekranu. Gemini ułoży z tego krótki przepis.
      </p>

      <textarea
        className="field"
        value={text}
        onChange={(e) => setText(e.target.value)}
        onPaste={onPaste}
        placeholder={'https://www.tiktok.com/@…\nalbo tekst przepisu'}
        aria-label="Link albo tekst przepisu"
      />

      <div className="shots">
        {shots.map((s, i) => (
          <div key={i} className="shot">
            <img src={s.preview} alt={`Zrzut ekranu ${i + 1}`} />
            <button className="icon-btn" aria-label={`Usuń zrzut ${i + 1}`} onClick={() => setShots(shots.filter((_, j) => j !== i))}>
              <IconX />
            </button>
          </div>
        ))}
        {shots.length < MAX_IMAGES && (
          <button className="btn secondary" onClick={() => fileRef.current?.click()}>
            {shots.length ? 'Dodaj kolejny zrzut' : 'Dodaj zrzut ekranu'}
          </button>
        )}
        <input
          ref={fileRef}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            void addFiles([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
      </div>
      {shots.length > 0 && <p className="muted small">Ze zrzutami tekst w polu wyżej trafia do Gemini jako dopisek, np. „na 4 osoby”.</p>}

      <div className="actions">
        <button className="btn block" onClick={run} disabled={busy || !ready}>
          {busy ? 'Czytam przepis…' : 'Importuj przepis'}
        </button>
      </div>
      {busy && <p className="muted small">To zwykle trwa od kilkunastu sekund do minuty.</p>}
      {error && <div className="notice err">{error}</div>}
      <p className="muted small">
        Na TikToku i Instagramie przepis bywa tylko w filmie, a nie w opisie. Wtedy najlepiej zrobić zrzut ekranu z listą składników.
      </p>
    </>
  );
}
