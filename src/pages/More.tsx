import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSession } from '../Gate';
import { nastawnikPass } from '../lib/aiClient';
import { useData } from '../store/DataContext';
import { useSettings } from '../store/settings';
import { supabase } from '../store/supabase';

export function More() {
  const session = useSession();
  const { fridge, recipes, error, profiles, profilesLocalOnly, userName } = useData();
  const mine = profiles.find((p) => p.author === userName);
  const [settings, setSettings] = useSettings();
  const [password, setPassword] = useState('');
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [camMsg, setCamMsg] = useState<string | null>(null);
  const [household, setHousehold] = useState<{ invite_code: string; members: string[] } | null>(null);

  useEffect(() => {
    if (!supabase || !session.householdId) return;
    Promise.all([
      supabase.from('households').select('invite_code').eq('id', session.householdId).single(),
      supabase.from('household_members').select('display_name').eq('household_id', session.householdId),
    ]).then(([h, m]) => setHousehold({ invite_code: h.data?.invite_code ?? '', members: (m.data ?? []).map((x) => x.display_name) }));
  }, [session.householdId]);

  const exportData = () => {
    const blob = new Blob([JSON.stringify({ fridge, recipes: recipes.filter((r) => r.custom) }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `spizarnia-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  };

  const connectCamera = async () => {
    setCamMsg('Łączę…');
    try {
      // Przepustka idzie po znaku #, więc nie trafia do logów żadnego serwera.
      window.location.href = `https://kamknap.github.io/fuji/#przepustka=${await nastawnikPass()}`;
    } catch (e) {
      setCamMsg((e as Error).message);
    }
  };

  return (
    <>
      <h1>Ustawienia</h1>

      <h2>Na ile osób gotujesz</h2>
      <p className="muted small">Przepisy przeliczają się na tę liczbę osób.</p>
      <div className="stepper">
        <button onClick={() => setSettings({ people: Math.max(1, settings.people - 1) })} aria-label="Mniej osób">
          −
        </button>
        <span>{settings.people}</span>
        <button onClick={() => setSettings({ people: Math.min(20, settings.people + 1) })} aria-label="Więcej osób">
          +
        </button>
      </div>

      <h2>Wywiad jedzeniowy</h2>
      <p className="muted small">
        15 krótkich pytań o to, co lubicie i czego nie jecie. Gemini dobierze pod to około połowę propozycji, a planer pominie dania, których ktoś nie je.
      </p>
      {profiles.map((p) => (
        <div key={p.id} className="profile-card">
          <b>{p.author}</b>
          <p>{p.summary || 'Odpowiedzi zapisane, czekają na analizę Gemini.'}</p>
        </div>
      ))}
      <Link className={mine ? 'btn secondary' : 'btn'} to="/wywiad">
        {mine ? 'Popraw swoje odpowiedzi' : 'Zacznij wywiad'}
      </Link>
      {profilesLocalOnly && profiles.length > 0 && (
        <p className="muted small">Profil jest na razie tylko na tym telefonie. Żeby był wspólny, uruchom w Supabase plik supabase/wywiad.sql.</p>
      )}

      <h2>Gospodarstwo</h2>
      {session.mode === 'local' ? (
        <p className="muted">
          Tryb lokalny: dane są tylko na tym urządzeniu. Po podłączeniu bazy Supabase pojawi się logowanie i wspólna lodówka.
        </p>
      ) : (
        <>
          <p>
            Zalogowano jako <b>{session.userName}</b>.
            {household && household.members.length > 0 && <> Członkowie: {household.members.join(', ')}.</>}
          </p>
          {household?.invite_code && (
            <>
              <p className="muted small">Kod zaproszenia. Druga osoba wpisuje go po zalogowaniu.</p>
              <div className="code">{household.invite_code}</div>
            </>
          )}
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const { error } = await supabase!.auth.updateUser({ password });
              setPwMsg(error ? error.message : 'Hasło zapisane. Możesz logować się e-mailem i hasłem.');
              setPassword('');
            }}
          >
            <label className="lbl" htmlFor="newpw">
              Ustaw lub zmień hasło
            </label>
            <div className="row">
              <input id="newpw" className="field grow" type="password" minLength={6} autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} />
              <button className="btn secondary" type="submit" disabled={password.length < 6}>
                Zapisz
              </button>
            </div>
          </form>
          {pwMsg && <div className="notice">{pwMsg}</div>}
          <div className="actions">
            <button className="btn ghost" style={{ marginLeft: -10 }} onClick={session.signOut}>
              Wyloguj
            </button>
          </div>
        </>
      )}

      {session.mode === 'supabase' && (
        <>
          <h2>Nastawnik do aparatu</h2>
          <p className="muted small">Nastawnik może korzystać z tego samego Gemini co Spiżarnia. Oba zużywają wtedy jeden darmowy limit. Nie dostaje dostępu do Twojego konta ani danych.</p>
          <button className="btn secondary" onClick={connectCamera}>
            Połącz Nastawnik
          </button>
          {camMsg && <div className="notice">{camMsg}</div>}
        </>
      )}

      <h2>Kopia danych</h2>
      <p className="muted small">Plik z lodówką i Twoimi przepisami, np. do zapisania na Dysku Google.</p>
      <button className="btn secondary" onClick={exportData}>
        Pobierz kopię
      </button>

      {error && <div className="notice err">Błąd synchronizacji: {error}</div>}
    </>
  );
}
