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

const AUTH_ERRORS: [RegExp, string][] = [
  [/invalid login credentials/i, 'Zły e-mail albo hasło.'],
  [/already registered/i, 'To konto już istnieje. Zaloguj się.'],
  [/password should be at least/i, 'Hasło musi mieć co najmniej 6 znaków.'],
  [/rate limit/i, 'Za dużo prób w krótkim czasie. Spróbuj za kilka minut.'],
  [/email not confirmed/i, 'Konto czeka na potwierdzenie e-mailem.'],
];
const authError = (m: string) => AUTH_ERRORS.find(([re]) => re.test(m))?.[1] ?? m;

/** Logowanie e-mailem i hasłem: bez maili, działa też w aplikacji dodanej do ekranu iPhone'a. */
function Login() {
  const [mode, setMode] = useState<'in' | 'up'>('in');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [info, setInfo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const googleEnabled = import.meta.env.VITE_GOOGLE_LOGIN === 'true';

  const submit = async () => {
    setBusy(true);
    setError(null);
    setInfo(null);
    const auth = supabase!.auth;
    const { data, error } =
      mode === 'in'
        ? await auth.signInWithPassword({ email, password })
        : await auth.signUp({ email, password, options: { data: { full_name: name.trim() || undefined } } });
    setBusy(false);
    if (error) return setError(authError(error.message));
    if (mode === 'up' && !data.session) setInfo(`Wysłano e-mail z potwierdzeniem na ${email}. Kliknij link i wróć tu, żeby się zalogować.`);
  };

  return (
    <main className="app login">
      <h1>Spiżarnia</h1>
      <p className="muted">Wspólna lodówka, przepisy i lista zakupów. Zaloguj się, żeby dane były na wszystkich Waszych telefonach.</p>
      <div className="tabs" role="tablist">
        <button role="tab" aria-selected={mode === 'in'} className={'tab' + (mode === 'in' ? ' on' : '')} onClick={() => setMode('in')}>
          Mam konto
        </button>
        <button role="tab" aria-selected={mode === 'up'} className={'tab' + (mode === 'up' ? ' on' : '')} onClick={() => setMode('up')}>
          Nowe konto
        </button>
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        {mode === 'up' && (
          <>
            <label className="lbl" htmlFor="name">
              Imię (widoczne na liście zakupów)
            </label>
            <input id="name" className="field" autoComplete="given-name" value={name} onChange={(e) => setName(e.target.value)} />
          </>
        )}
        <label className="lbl" htmlFor="email">
          E-mail
        </label>
        <input id="email" className="field" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
        <label className="lbl" htmlFor="password">
          Hasło
        </label>
        <input
          id="password"
          className="field"
          type="password"
          minLength={6}
          required
          autoComplete={mode === 'in' ? 'current-password' : 'new-password'}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <div className="actions">
          <button className="btn block" type="submit" disabled={busy}>
            {mode === 'in' ? 'Zaloguj się' : 'Załóż konto'}
          </button>
        </div>
      </form>
      {googleEnabled && (
        <button
          className="btn secondary block"
          onClick={async () => {
            const { error } = await supabase!.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: window.location.origin } });
            if (error) setError(authError(error.message));
          }}
        >
          Zaloguj przez Google
        </button>
      )}
      {info && <div className="notice">{info}</div>}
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
