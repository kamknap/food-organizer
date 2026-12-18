import type { Session } from '@supabase/supabase-js';
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { localBackend } from './store/local';
import { supabase, supabaseBackend } from './store/supabase';
import { DataProvider } from './store/DataContext';

interface SessionInfo {
  mode: 'local' | 'supabase';
  householdId: string | null;
  userName: string;
  signOut(): Promise<void>;
}

const SessionCtx = createContext<SessionInfo>({ mode: 'local', householdId: null, userName: 'Ja', signOut: async () => {} });
export const useSession = () => useContext(SessionCtx);

const displayName = (s: Session) =>
  (s.user.user_metadata?.full_name as string | undefined)?.split(' ')[0] ?? s.user.email?.split('@')[0] ?? 'Ja';

/** Tryb lokalny bez konfiguracji; z Supabase: logowanie → gospodarstwo → dane. */
export function Gate({ children }: { children: ReactNode }) {
  if (!supabase)
    return (
      <SessionCtx.Provider value={{ mode: 'local', householdId: null, userName: 'Ja', signOut: async () => {} }}>
        <DataProvider backend={localBackend} userName="Ja">
          {children}
        </DataProvider>
      </SessionCtx.Provider>
    );
  return <SupabaseGate>{children}</SupabaseGate>;
}

function SupabaseGate({ children }: { children: ReactNode }) {
  const sb = supabase!;
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [householdId, setHouseholdId] = useState<string | null | undefined>(undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, [sb]);

  useEffect(() => {
    if (!session) return setHouseholdId(session === null ? null : undefined);
    setLoadError(null);
    sb.from('household_members')
      .select('household_id')
      .eq('user_id', session.user.id)
      .order('created_at', { ascending: true })
      .limit(1)
      .then(({ data, error }) => {
        // Błąd (np. brak uprawnień) to nie to samo co brak gospodarstwa: nie proponujemy wtedy zakładania nowego.
        if (error) setLoadError(error.message);
        else setHouseholdId(data?.[0]?.household_id ?? null);
      });
  }, [sb, session, retry]);

  const backend = useMemo(() => (householdId ? supabaseBackend(sb, householdId) : null), [sb, householdId]);

  if (loadError)
    return (
      <main className="app login">
        <h1>Brak połączenia z bazą</h1>
        <div className="notice err">{loadError}</div>
        <div className="actions">
          <button className="btn" onClick={() => setRetry((r) => r + 1)}>
            Spróbuj ponownie
          </button>
          <button className="btn ghost" onClick={() => sb.auth.signOut()}>
            Wyloguj
          </button>
        </div>
      </main>
    );
  if (session === undefined || (session && householdId === undefined)) return <div className="app muted">Ładowanie…</div>;
  if (!session) return <Login />;
  const name = displayName(session);
  if (!householdId || !backend) return <HouseholdSetup name={name} onReady={setHouseholdId} />;

  return (
    <SessionCtx.Provider value={{ mode: 'supabase', householdId, userName: name, signOut: async () => void (await sb.auth.signOut()) }}>
      <DataProvider backend={backend} userName={name}>
        {children}
      </DataProvider>
    </SessionCtx.Provider>
  );
}

function Login() {
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const redirectTo = window.location.origin;

  return (
    <main className="app login">
      <h1>Spiżarnia</h1>
      <p className="muted">Wspólna lodówka, przepisy i lista zakupów. Zaloguj się, żeby dane były na wszystkich Waszych telefonach.</p>
      <div className="actions">
        <button
          className="btn block"
          onClick={async () => {
            const { error } = await supabase!.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } });
            if (error) setError(error.message);
          }}
        >
          Zaloguj przez Google
        </button>
      </div>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          const { error } = await supabase!.auth.signInWithOtp({ email, options: { emailRedirectTo: redirectTo } });
          if (error) setError(error.message);
          else setSent(true);
        }}
      >
        <label className="lbl" htmlFor="email">
          Albo dostań link na e-mail
        </label>
        <div className="row">
          <input id="email" className="field grow" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <button className="btn secondary" type="submit">
            Wyślij link
          </button>
        </div>
      </form>
      {sent && <div className="notice">Wysłano link na {email}. Otwórz go na tym urządzeniu.</div>}
      {error && <div className="notice err">{error}</div>}
    </main>
  );
}

function HouseholdSetup({ name, onReady }: { name: string; onReady: (id: string) => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const run = async (fn: 'create_household' | 'join_household', args: Record<string, string>) => {
    const { data, error } = await supabase!.rpc(fn, { ...args, p_display_name: name });
    if (error) setError(error.message);
    else onReady(data as string);
  };

  return (
    <main className="app login">
      <h1>Cześć, {name}</h1>
      <p className="muted">Lodówka i lista zakupów należą do gospodarstwa. Załóż nowe albo dołącz do istniejącego kodem.</p>
      <div className="actions">
        <button className="btn block" onClick={() => run('create_household', { p_name: 'Dom' })}>
          Załóż gospodarstwo
        </button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          run('join_household', { p_code: code });
        }}
      >
        <label className="lbl" htmlFor="code">
          Masz kod zaproszenia?
        </label>
        <div className="row">
          <input id="code" className="field grow" autoCapitalize="characters" value={code} onChange={(e) => setCode(e.target.value)} />
          <button className="btn secondary" type="submit" disabled={!code.trim()}>
            Dołącz
          </button>
        </div>
      </form>
      {error && <div className="notice err">{error}</div>}
    </main>
  );
}
