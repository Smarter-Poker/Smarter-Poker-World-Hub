/**
 * Spanish pages and their English originals name each other (2026-12-23).
 *
 * What could break: a search engine ignores hreflang unless both pages carry
 * it. The odds calculator and the toke tracker had no Spanish version; adding
 * one by hand on each side is how one side gets forgotten. The pairs live in
 * src/lib/seo/spanishPairs.mjs and both sides read it.
 *
 * Also held here: real Spanish spelling (accents and opening question marks,
 * which the four older /es pages lack), and a clear note that the tools
 * themselves are in English.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const pairs = () => import('../src/lib/seo/spanishPairs.mjs');
const EN_SOURCE = {
  '/tools/poker-odds-calculator': ['pages/hub/poker-tools.js', /hreflangAlternates=\{hreflangPair\(router\.pathname\)\}/],
  '/features/poker-dealer-toke-tracker': ['src/components/features/FeatureLanderLayout.js', /hreflangAlternates=\{hreflangPair\(canonical\)\}/],
};

test('both pages of a pair print the same three alternates, and other pages none', async () => {
  const { SPANISH_PAIRS, hreflangPair } = await pairs();
  for (const { en, es } of SPANISH_PAIRS) {
    assert.deepEqual(hreflangPair(en), hreflangPair(es));
    assert.deepEqual(hreflangPair(en).map((a) => a.hrefLang), ['en', 'es', 'x-default']);
    const [file, pattern] = EN_SOURCE[en];
    assert.match(read(file), pattern, `${en} prints its pair`);
    const page = read(`pages${es}.js`);
    assert.match(page, /alternates=\{hreflangPair\(PATH\)\}/);
    assert.ok(page.includes(`const PATH = '${es}'`) && page.includes(`english="${en}"`));
  }
  assert.equal(hreflangPair('/hub/poker-tools'), undefined);
});

test('the pages are in both sitemaps and linked from the Spanish hub', async () => {
  const { SPANISH_PAIRS } = await pairs();
  assert.match(read('src/lib/seo/sitemapBuilders.mjs'), /SPANISH_PAIRS\.map/);
  for (const { es } of SPANISH_PAIRS) {
    assert.ok(read('pages/sitemap.xml.js').includes(`'${es}'`), es);
    assert.ok(read('pages/es/herramientas-poker.js').includes(`'${es}'`), es);
  }
});

test('the Spanish is spelled as Spanish and says the tools are in English', async () => {
  const { SPANISH_PAIRS } = await pairs();
  for (const { es } of SPANISH_PAIRS) {
    const page = read(`pages${es}.js`);
    for (const [, question] of page.matchAll(/q: '([^']+)'/g)) assert.match(question, /^¿.+\?$/, question);
    assert.doesNotMatch(page, /\b(?:Espanol|Calculos?|Mas|Tambien|Pagina|Telefono|Aplicacion|Poker En|Asi)\b/);
    assert.match(page, /Está En Inglés/);
    assert.match(page, /Not yet read by a native speaker/);
  }
});

test('the Title Case check reads an accented word as one word', async () => {
  // It split "Póker" into "P" and "ker" and failed the page for a small k.
  const { titleCaseText } = await import('../scripts/ci/check-title-case.mjs');
  assert.equal(titleCaseText('Herramientas De Póker'), 'Herramientas De Póker');
  assert.equal(titleCaseText('única página'), 'Única Página');
});
