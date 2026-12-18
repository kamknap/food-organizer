import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { IconBack } from '../components/icons';
import { getIngredient } from '../data/ingredients';
import { analyzeProfile } from '../lib/aiClient';
import { QUESTIONS, avoidFromAnswers, interviewText, type Answers } from '../lib/profile';
import { useData } from '../store/DataContext';

/** Wywiad jedzeniowy: pytanie po pytaniu, na końcu analiza Gemini. */
export function Interview() {
  const nav = useNavigate();
  const data = useData();
  const mine = data.profiles.find((p) => p.author === data.userName);
  const [answers, setAnswers] = useState<Answers>(mine?.answers ?? {});
  const [step, setStep] = useState(0);
  const [phase, setPhase] = useState<'questions' | 'busy' | 'done'>('questions');
  const [error, setError] = useState<string | null>(null);

  const q = QUESTIONS[step];
  const a = answers[q?.id];
  const set = (v: string | string[]) => setAnswers((cur) => ({ ...cur, [q.id]: v }));
  const next = () => (step < QUESTIONS.length - 1 ? setStep(step + 1) : finish());

  const finish = async () => {
    setPhase('busy');
    setError(null);
    const base = { author: data.userName, answers, avoid: [] as string[], prefer: [] as string[] };
    // Odpowiedzi zapisujemy od razu: planer korzysta z nich nawet bez analizy.
    await data.saveProfile({ ...base, summary: mine?.summary ?? '', avoid: mine?.avoid ?? [], prefer: mine?.prefer ?? [] });
    try {
      const r = await analyzeProfile({ author: data.userName, interview: interviewText(answers) });
      await data.saveProfile({ ...base, summary: r.summary, avoid: r.avoid, prefer: r.prefer });
    } catch (e) {
      setError((e as Error).message);
    }
    setPhase('done');
  };

  if (phase !== 'questions') {
    const p = data.profiles.find((x) => x.author === data.userName);
    const avoid = [...new Set([...avoidFromAnswers(answers), ...(p?.avoid ?? [])])].map((id) => getIngredient(id)?.name).filter(Boolean);
    return (
      <>
        <h1>Twój profil smaku</h1>
        {phase === 'busy' ? (
          <div className="empty">
            <strong>Gemini analizuje odpowiedzi…</strong>
            To zwykle trwa od kilkunastu sekund do minuty.
          </div>
        ) : (
          <>
            {error && <div className="notice err">Odpowiedzi są zapisane, ale analiza się nie udała: {error}</div>}
            {p?.summary && <p className="profile-summary">{p.summary}</p>}
            {avoid.length > 0 && (
              <p className="muted small">
                Planer nie zaproponuje dań z: {avoid.slice(0, 12).join(', ').toLowerCase()}
                {avoid.length > 12 ? ` i ${avoid.length - 12} innych` : ''}.
              </p>
            )}
            <p className="muted small">Propozycje Gemini będą w około połowie dopasowane do Waszych gustów, a reszta bardziej uniwersalna.</p>
            <div className="actions">
              {error && (
                <button className="btn" onClick={finish}>
                  Spróbuj ponownie
                </button>
              )}
              <button className={error ? 'btn secondary' : 'btn'} onClick={() => nav('/ustawienia')}>
                Gotowe
              </button>
            </div>
          </>
        )}
      </>
    );
  }

  const answered = Array.isArray(a) ? a.length > 0 : !!a?.trim();
  return (
    <>
      <button className="btn ghost" style={{ marginLeft: -10 }} onClick={() => (step ? setStep(step - 1) : nav(-1))}>
        <IconBack /> {step ? 'Poprzednie' : 'Wróć'}
      </button>
      <div className="progress" aria-label={`Pytanie ${step + 1} z ${QUESTIONS.length}`}>
        <i style={{ width: `${((step + 1) / QUESTIONS.length) * 100}%` }} />
      </div>
      <p className="muted small">
        Pytanie {step + 1} z {QUESTIONS.length}
      </p>
      <h1 className="question">{q.q}</h1>
      {q.hint && <p className="muted">{q.hint}</p>}

      {q.kind === 'yesno' && (
        <div className="answer-grid two">
          {['Tak', 'Nie'].map((o) => (
            <button
              key={o}
              className={'answer' + (a === o ? ' on' : '')}
              onClick={() => {
                set(o);
                setTimeout(next, 150);
              }}
            >
              {o}
            </button>
          ))}
        </div>
      )}
      {q.kind === 'single' && (
        <div className="answer-grid">
          {q.options!.map((o) => (
            <button
              key={o}
              className={'answer' + (a === o ? ' on' : '')}
              onClick={() => {
                set(o);
                setTimeout(next, 150);
              }}
            >
              {o}
            </button>
          ))}
        </div>
      )}
      {q.kind === 'multi' && (
        <div className="answer-grid two multi">
          {q.options!.map((o) => {
            const list = Array.isArray(a) ? a : [];
            const on = list.includes(o);
            return (
              <button key={o} className={'answer' + (on ? ' on' : '')} aria-pressed={on} onClick={() => set(on ? list.filter((x) => x !== o) : [...list, o])}>
                {o}
              </button>
            );
          })}
        </div>
      )}
      {q.kind === 'open' && (
        <textarea className="field" value={typeof a === 'string' ? a : ''} onChange={(e) => set(e.target.value)} aria-label={q.q} />
      )}

      <div className="actions">
        {(q.kind === 'multi' || q.kind === 'open' || answered) && (
          <button className="btn" onClick={next}>
            {step === QUESTIONS.length - 1 ? 'Zakończ i przeanalizuj' : 'Dalej'}
          </button>
        )}
        {!answered && q.kind !== 'multi' && q.kind !== 'open' && (
          <button className="btn ghost" onClick={next}>
            Pomiń
          </button>
        )}
      </div>
    </>
  );
}
