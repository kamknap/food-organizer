/**
 * Dostęp do Gemini dla Nastawnika (https://kamknap.github.io/fuji/), asystenta aparatu.
 * Zalogowany użytkownik Spiżarni wydaje przepustkę, która działa tylko tutaj:
 * nie daje dostępu do konta ani do danych Spiżarni. Klucz Gemini zostaje na serwerze.
 */
export const NASTAWNIK_ORIGIN = 'https://kamknap.github.io';
const DAYS = 180;
const MAX_BODY = 3_000_000;

const bytes = (s: string) => new TextEncoder().encode(s);
const b64 = (buf: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

/** Podpis wyprowadzony z sekretu Workera, więc nie trzeba dodawać nowego. Zmiana klucza Gemini unieważnia przepustki. */
async function hmacKey(secret: string, usage: 'sign' | 'verify') {
  const digest = await crypto.subtle.digest('SHA-256', bytes(`nastawnik-przepustka-v1:${secret}`));
  return crypto.subtle.importKey('raw', digest, { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);
}

/** Przepustka: `<ważna do, w sekundach>.<podpis>`. */
export async function issuePass(secret: string, now = Date.now()): Promise<string> {
  const exp = String(Math.floor(now / 1000) + DAYS * 86400);
  return `${exp}.${b64(await crypto.subtle.sign('HMAC', await hmacKey(secret, 'sign'), bytes(exp)))}`;
}

export async function validPass(pass: string, secret: string, now = Date.now()): Promise<boolean> {
  const m = /^(\d{10})\.([\w-]{43})$/.exec(pass);
  if (!m || Number(m[1]) * 1000 < now) return false;
  const sig = Uint8Array.from(atob(m[2].replace(/-/g, '+').replace(/_/g, '/') + '='), (c) => c.charCodeAt(0));
  return crypto.subtle.verify('HMAC', await hmacKey(secret, 'verify'), sig, bytes(m[1]));
}

export const corsHeaders = (req: Request): Record<string, string> =>
  req.headers.get('origin') === NASTAWNIK_ORIGIN
    ? {
        'access-control-allow-origin': NASTAWNIK_ORIGIN,
        'access-control-allow-headers': 'authorization, content-type',
        'access-control-allow-methods': 'POST',
        'access-control-max-age': '86400',
        vary: 'origin',
      }
    : { vary: 'origin' };

export interface NastawnikQuery {
  system: string;
  prompt: string;
  /** JPEG w base64, bez przedrostka data: */
  image?: string;
}

/** Sprawdza zapytanie. Zwraca null, gdy jest za duże albo niepełne. */
export async function readQuery(req: Request): Promise<NastawnikQuery | null> {
  if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY) return null;
  const raw = await req.text();
  if (raw.length > MAX_BODY) return null;
  let q: Partial<NastawnikQuery> | null;
  try {
    q = JSON.parse(raw) as Partial<NastawnikQuery> | null;
  } catch {
    return null;
  }
  if (typeof q?.system !== 'string' || typeof q.prompt !== 'string' || !q.prompt.trim()) return null;
  if (q.system.length > 12_000 || q.prompt.length > 8_000) return null;
  if (q.image !== undefined && (typeof q.image !== 'string' || !/^[A-Za-z0-9+/]+=*$/.test(q.image))) return null;
  return { system: q.system, prompt: q.prompt, image: q.image };
}

/** Kształt odpowiedzi jest stały, więc przepustka nie nadaje się do niczego poza radami do aparatu. */
export const ADVICE_SCHEMA = {
  type: 'object',
  properties: {
    reply: { type: 'string' },
    remember: { type: 'string' },
    changes: {
      type: 'array',
      items: {
        type: 'object',
        properties: { key: { type: 'string' }, value: { type: 'string' }, why: { type: 'string' } },
        required: ['key', 'value', 'why'],
      },
    },
  },
  required: ['reply', 'changes', 'remember'],
};
