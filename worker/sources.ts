/**
 * Pobieranie treści przepisu spod linku: strony z przepisami (schema.org Recipe),
 * TikTok i YouTube (opis filmu), Instagram (podpis posta). Wynik to zwykły tekst,
 * z którego Gemini układa przepis.
 */

const UA =
  'Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36';
const MAX_TEXT = 15_000;

export interface Source {
  /** Skąd pochodzi tekst, do komunikatów. */
  kind: 'strona' | 'tiktok' | 'instagram' | 'youtube';
  text: string;
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

/** Tekst strony bez skryptów, stylów i znaczników. */
export function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<(script|style|noscript|svg|nav|footer|header)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>|<\/(p|li|h\d|div|tr)>/gi, '\n')
      .replace(/<[^>]+>/g, ' '),
  )
    .replace(/[ \t\f\v\r]+/g, ' ')
    .replace(/\s*\n\s*/g, '\n')
    .replace(/\n{2,}/g, '\n')
    .trim();
}

/** Zawartość <meta property|name="…" content="…">. */
export function metaContent(html: string, key: string): string | null {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    const name = /\b(?:property|name)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    if (name?.toLowerCase() !== key.toLowerCase()) continue;
    const content = /\bcontent\s*=\s*"([^"]*)"|\bcontent\s*=\s*'([^']*)'/i.exec(tag);
    if (content) return decodeEntities(content[1] ?? content[2] ?? '');
  }
  return null;
}

type Json = Record<string, unknown>;

const asText = (v: unknown): string => {
  if (typeof v === 'string') return decodeEntities(v.replace(/<[^>]+>/g, ' ')).trim();
  if (Array.isArray(v)) return v.map(asText).filter(Boolean).join('\n');
  if (v && typeof v === 'object') {
    const o = v as Json;
    // HowToSection z listą kroków albo pojedynczy HowToStep.
    if (o.itemListElement) return [asText(o.name), asText(o.itemListElement)].filter(Boolean).join('\n');
    return asText(o.text ?? o.name ?? '');
  }
  return v == null ? '' : String(v);
};

function findRecipe(node: unknown): Json | null {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const n of node) {
      const r = findRecipe(n);
      if (r) return r;
    }
    return null;
  }
  const o = node as Json;
  const type = o['@type'];
  if (type === 'Recipe' || (Array.isArray(type) && type.includes('Recipe'))) return o;
  return findRecipe(o['@graph']) ?? findRecipe(o.mainEntity);
}

/** Przepis zapisany na stronie jako schema.org Recipe (JSON-LD), jako tekst. */
export function jsonLdRecipe(html: string): string | null {
  const blocks = html.matchAll(/<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi);
  for (const [, raw] of blocks) {
    let data: unknown;
    try {
      data = JSON.parse(raw.trim());
    } catch {
      continue;
    }
    const r = findRecipe(data);
    if (!r) continue;
    const ingredients = Array.isArray(r.recipeIngredient) ? r.recipeIngredient.map(asText) : [];
    return [
      `Tytuł: ${asText(r.name)}`,
      r.recipeYield ? `Porcje: ${asText(r.recipeYield)}` : '',
      r.totalTime ? `Czas: ${asText(r.totalTime)}` : '',
      `Składniki:\n${ingredients.map((i) => `- ${i}`).join('\n')}`,
      `Przygotowanie:\n${asText(r.recipeInstructions)}`,
    ]
      .filter(Boolean)
      .join('\n');
  }
  return null;
}

/** Opis filmu z YouTube (pełny, z danych odtwarzacza). */
export function youtubeDescription(html: string): string | null {
  const m = /"shortDescription":"((?:[^"\\]|\\.)*)"/.exec(html);
  if (!m) return null;
  try {
    return JSON.parse(`"${m[1]}"`) as string;
  } catch {
    return null;
  }
}

export type Platform = Source['kind'];

export function platformOf(url: URL): Platform {
  const h = url.hostname.replace(/^www\.|^m\.|^vm\.|^vt\./, '');
  if (h.endsWith('tiktok.com')) return 'tiktok';
  if (h.endsWith('instagram.com')) return 'instagram';
  if (h === 'youtu.be' || h.endsWith('youtube.com')) return 'youtube';
  return 'strona';
}

/** Pierwszy link http(s) w tekście (np. z udostępnienia „Zobacz ten film… https://vm.tiktok.com/…”). */
export function findUrl(text: string): string | null {
  return /https?:\/\/[^\s<>"']+/i.exec(text)?.[0].replace(/[),.;!?]+$/, '') ?? null;
}

async function get(url: string): Promise<Response> {
  return fetch(url, {
    headers: { 'user-agent': UA, 'accept-language': 'pl-PL,pl;q=0.9,en;q=0.8', accept: 'text/html,application/json;q=0.9,*/*;q=0.8' },
    redirect: 'follow',
    signal: AbortSignal.timeout(15_000),
  });
}

const clip = (s: string) => s.slice(0, MAX_TEXT);

async function tiktok(url: string): Promise<string | null> {
  const r = await get(`https://www.tiktok.com/oembed?url=${encodeURIComponent(url)}`).catch(() => null);
  if (r?.ok) {
    const o = (await r.json().catch(() => ({}))) as { title?: string; author_name?: string };
    if (o.title) return `Opis filmu TikTok (${o.author_name ?? 'autor nieznany'}):\n${o.title}`;
  }
  const page = await get(url).catch(() => null);
  if (!page?.ok) return null;
  const html = await page.text();
  return metaContent(html, 'og:description') ?? metaContent(html, 'description');
}

async function instagram(url: URL): Promise<string | null> {
  const id = /\/(p|reel|reels|tv)\/([\w-]+)/.exec(url.pathname);
  const parts: string[] = [];
  const page = await get(url.toString()).catch(() => null);
  if (page?.ok) {
    const html = await page.text();
    const d = metaContent(html, 'og:description') ?? metaContent(html, 'description');
    if (d) parts.push(d);
  }
  if (id) {
    // Osadzenie posta z podpisem zwykle działa bez logowania.
    const embed = await get(`https://www.instagram.com/${id[1] === 'p' ? 'p' : 'reel'}/${id[2]}/embed/captioned/`).catch(() => null);
    if (embed?.ok) {
      const html = await embed.text();
      const caption = /<div class="Caption"[^>]*>([\s\S]*?)<\/div>\s*<\/div>/i.exec(html)?.[1];
      const t = caption ? htmlToText(caption.replace(/<div class="CaptionComments"[\s\S]*$/i, '')) : null;
      if (t) parts.push(t);
    }
  }
  const text = parts.sort((a, b) => b.length - a.length)[0];
  return text ? `Podpis posta z Instagrama:\n${text}` : null;
}

async function youtube(url: string): Promise<string | null> {
  const page = await get(url).catch(() => null);
  if (!page?.ok) return null;
  const html = await page.text();
  const title = metaContent(html, 'og:title') ?? '';
  const desc = youtubeDescription(html) ?? metaContent(html, 'og:description') ?? '';
  return desc || title ? `Film YouTube: ${title}\nOpis:\n${desc}` : null;
}

async function website(url: string): Promise<string | null> {
  const page = await get(url).catch(() => null);
  if (!page?.ok) return null;
  const type = page.headers.get('content-type') ?? '';
  if (!type.includes('html')) return null;
  const html = await page.text();
  const ld = jsonLdRecipe(html);
  if (ld) return ld;
  const title = metaContent(html, 'og:title') ?? /<title>([^<]*)<\/title>/i.exec(html)?.[1] ?? '';
  const main = /<(article|main)\b[\s\S]*?<\/\1>/i.exec(html)?.[0] ?? html;
  const text = htmlToText(main);
  return text ? `Strona: ${decodeEntities(title)}\n${text}` : null;
}

/** Pobiera tekst spod linku. null: nie udało się nic odczytać. */
export async function fetchSource(raw: string): Promise<Source | null> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return null;
  const kind = platformOf(url);
  const text =
    kind === 'tiktok'
      ? await tiktok(url.toString())
      : kind === 'instagram'
        ? await instagram(url)
        : kind === 'youtube'
          ? await youtube(url.toString())
          : await website(url.toString());
  return text?.trim() ? { kind, text: clip(text.trim()) } : null;
}
