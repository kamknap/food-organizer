import { Component, type ReactNode } from 'react';

/** Czyści pamięć podręczną aplikacji (service worker i cache) i wczytuje ją od nowa. */
export async function hardReload() {
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations()) ?? [];
    await Promise.all(regs.map((r) => r.unregister()));
    const keys = (await caches?.keys()) ?? [];
    await Promise.all(keys.map((k) => caches.delete(k)));
  } finally {
    location.reload();
  }
}

/** Zamiast białego ekranu pokazuje błąd i przycisk odświeżenia. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };

  static getDerivedStateFromError(error: Error) {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error(error);
  }

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;
    return (
      <main className="page" style={{ padding: 20 }}>
        <h1>Coś poszło nie tak</h1>
        <p className="muted">Spróbuj odświeżyć aplikację. Jeśli błąd wraca, wyślij zrzut tego ekranu.</p>
        <pre style={{ whiteSpace: 'pre-wrap', fontSize: 12, background: '#fff', padding: 10, borderRadius: 8 }}>
          {error.message}
          {'\n'}
          {location.pathname}
        </pre>
        <div className="actions">
          <button className="btn" onClick={() => void hardReload()}>
            Odśwież aplikację
          </button>
          <button className="btn ghost" onClick={() => (location.href = '/')}>
            Wróć na start
          </button>
        </div>
      </main>
    );
  }
}
