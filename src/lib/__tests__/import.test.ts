import { describe, expect, it } from 'vitest';
import { findUrl, htmlToText, jsonLdRecipe, metaContent, platformOf, youtubeDescription } from '../../../worker/sources';

describe('import przepisu z linku', () => {
  it('rozpoznaje platformę', () => {
    expect(platformOf(new URL('https://vm.tiktok.com/ZMabc/'))).toBe('tiktok');
    expect(platformOf(new URL('https://www.instagram.com/reel/C1xyz/'))).toBe('instagram');
    expect(platformOf(new URL('https://youtu.be/abc'))).toBe('youtube');
    expect(platformOf(new URL('https://www.kwestiasmaku.com/przepis/x'))).toBe('strona');
  });

  it('wyciąga link z udostępnionego tekstu', () => {
    expect(findUrl('Zobacz ten film! https://vm.tiktok.com/ZMabc/ #fyp')).toBe('https://vm.tiktok.com/ZMabc/');
    expect(findUrl('(https://example.com/a).')).toBe('https://example.com/a');
    expect(findUrl('bez linku')).toBeNull();
  });

  it('czyta przepis schema.org z @graph', () => {
    const html = `<html><head><script type="application/ld+json">${JSON.stringify({
      '@context': 'https://schema.org',
      '@graph': [
        { '@type': 'WebPage', name: 'x' },
        {
          '@type': ['Recipe'],
          name: 'Placki z cukinii',
          recipeYield: ['4'],
          recipeIngredient: ['1 cukinia', '2 jajka', '4 łyżki mąki'],
          recipeInstructions: [
            { '@type': 'HowToSection', name: 'Ciasto', itemListElement: [{ '@type': 'HowToStep', text: 'Zetrzyj cukinię.' }] },
            { '@type': 'HowToStep', text: 'Smaż po 3 min.' },
          ],
        },
      ],
    })}</script></head></html>`;
    const t = jsonLdRecipe(html)!;
    expect(t).toContain('Tytuł: Placki z cukinii');
    expect(t).toContain('- 2 jajka');
    expect(t).toContain('Zetrzyj cukinię.');
    expect(t).toContain('Smaż po 3 min.');
    expect(jsonLdRecipe('<p>nic</p>')).toBeNull();
  });

  it('czyta meta, tekst strony i opis z YouTube', () => {
    const html = `<meta content="Pasta &amp; jajka: 4 jajka" property="og:description"><script>var a=1</script><p>Krok&nbsp;1</p><p>Krok 2</p>`;
    expect(metaContent(html, 'og:description')).toBe('Pasta & jajka: 4 jajka');
    expect(htmlToText(html)).toBe('Krok 1\nKrok 2');
    expect(youtubeDescription('{"shortDescription":"Składniki:\\n- 200 g makaronu \\"al dente\\""}')).toBe('Składniki:\n- 200 g makaronu "al dente"');
  });
});
