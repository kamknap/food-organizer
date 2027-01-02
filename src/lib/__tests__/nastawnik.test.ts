import { afterEach, describe, expect, it, vi } from 'vitest';
import worker from '../../../worker/index';
import { issuePass, NASTAWNIK_ORIGIN, validPass } from '../../../worker/nastawnik';

const env = { GEMINI_API_KEY: 'sekret', SUPABASE_URL: 'https://sb.test', SUPABASE_KEY: 'pk', ASSETS: { fetch: async () => new Response('app') } };
const advice = { reply: 'ok', remember: '', changes: [{ key: 'ev', value: '1', why: 'x' }] };
const call = (path: string, init: RequestInit = {}) => worker.fetch(new Request(`https://app.test${path}`, { method: 'POST', ...init }), env);
const ask = (pass: string, body: unknown, origin = NASTAWNIK_ORIGIN) =>
  call('/api/nastawnik', { headers: { authorization: `Bearer ${pass}`, origin }, body: JSON.stringify(body) });

afterEach(() => vi.unstubAllGlobals());
const mockNet = (loggedIn = true) => {
  const f = vi.fn(async (url: string | URL | Request, _init?: RequestInit) =>
    String(url).includes('/auth/v1/user')
      ? new Response('{}', { status: loggedIn ? 200 : 401 })
      : new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(advice) }] } }] })),
  );
  vi.stubGlobal('fetch', f);
  return f;
};

describe('Nastawnik', () => {
  it('przepustka: dobra, podrobiona, z innego sekretu i po terminie', async () => {
    const p = await issuePass('a');
    expect(await validPass(p, 'a')).toBe(true);
    expect(await validPass(p, 'b')).toBe(false);
    expect(await validPass(`9999999999.${p.split('.')[1]}`, 'a')).toBe(false);
    expect(await validPass(p, 'a', Date.now() + 181 * 86400_000)).toBe(false);
    expect(await validPass('', 'a')).toBe(false);
  });

  it('wydaje przepustkę tylko zalogowanym', async () => {
    mockNet(false);
    expect((await call('/api/nastawnik-przepustka', { headers: { authorization: 'Bearer x' } })).status).toBe(401);
    expect((await call('/api/nastawnik-przepustka')).status).toBe(401);
    mockNet(true);
    const r = await call('/api/nastawnik-przepustka', { headers: { authorization: 'Bearer x' } });
    expect(await validPass(((await r.json()) as { pass: string }).pass, 'sekret')).toBe(true);
  });

  it('odpowiada z przepustką i nie zdradza klucza', async () => {
    const net = mockNet();
    const r = await ask(await issuePass('sekret'), { system: 's', prompt: 'za ciemne', image: 'QUJD' });
    expect(r.status).toBe(200);
    expect(r.headers.get('access-control-allow-origin')).toBe(NASTAWNIK_ORIGIN);
    const text = await r.text();
    expect(JSON.parse(text)).toEqual(advice);
    expect(text).not.toContain('sekret');
    expect(JSON.parse(String(net.mock.calls[0][1]?.body)).contents[0].parts[0].inlineData.data).toBe('QUJD');
  });

  it('bez przepustki, z obcej domeny i ze złym zapytaniem nie woła Gemini', async () => {
    const net = mockNet();
    expect((await ask('zla', { system: 's', prompt: 'x' })).status).toBe(401);
    expect((await ask(await issuePass('sekret'), { prompt: '' })).status).toBe(400);
    expect((await ask(await issuePass('sekret'), { system: 's', prompt: 'x'.repeat(9000) })).status).toBe(400);
    expect(net).not.toHaveBeenCalled();
    expect((await ask(await issuePass('sekret'), { system: 's', prompt: 'x' }, 'https://evil.test')).headers.get('access-control-allow-origin')).toBeNull();
  });

  it('obsługuje preflight i zostawia stare trasy bez CORS', async () => {
    const r = await call('/api/nastawnik', { method: 'OPTIONS', headers: { origin: NASTAWNIK_ORIGIN } });
    expect(r.status).toBe(204);
    expect(r.headers.get('access-control-allow-headers')).toContain('authorization');
    mockNet(false);
    const old = await call('/api/chat', { headers: { origin: NASTAWNIK_ORIGIN, authorization: 'Bearer x' }, body: '{}' });
    expect(old.status).toBe(401);
    expect(old.headers.get('access-control-allow-origin')).toBeNull();
  });
});
