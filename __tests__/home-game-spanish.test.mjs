// Spanish for the Home Games player pages (2026-12-18).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { ES, PT, pickLocale, t } from '../src/lib/home-games/i18n.mjs';

test('the visitor choice wins, then the device, then the browser', () => {
  assert.equal(pickLocale({ query: 'es' }), 'es');
  assert.equal(pickLocale({ query: 'pt' }), 'pt');
  assert.equal(pickLocale({ query: 'fr', stored: 'es' }), 'es');
  assert.equal(pickLocale({ query: 'fr', stored: 'pt' }), 'pt');
  assert.equal(pickLocale({ languages: ['es-MX', 'en'] }), 'es');
  assert.equal(pickLocale({ languages: ['pt-BR', 'en'] }), 'pt');
  assert.equal(pickLocale({ languages: ['en-US'] }), 'en');
  assert.equal(pickLocale({}), 'en');
});

test('English is the key and an untranslated string falls back to it', () => {
  assert.equal(t('Join Group', 'es'), 'Unirse Al Grupo');
  assert.equal(t('Join Group', 'pt'), 'Entrar No Grupo');
  assert.equal(t('Join Group', 'en'), 'Join Group');
  assert.equal(t('Not In The Dictionary', 'es'), 'Not In The Dictionary');
  assert.equal(t('Not In The Dictionary', 'pt'), 'Not In The Dictionary');
});

test('every translation is filled and free of long dashes', () => {
  for (const [en, es] of Object.entries(ES)) {
    assert.ok(es && es.trim(), en);
    assert.doesNotMatch(es, /[\u2013\u2014]/, en);
  }
  for (const [en, pt] of Object.entries(PT)) {
    assert.ok(pt && pt.trim(), en);
    assert.doesNotMatch(pt, /[\u2013\u2014]/, en);
  }
});

test('every lineup, safety and join string wrapped for translation has Spanish and Portuguese entries', () => {
  for (const file of ['src/components/home-games/HomeGameLineup.jsx', 'src/components/home-games/GameNightSafety.jsx', 'pages/hub/home-games/[slug].js']) {
    const src = readFileSync(new URL('../' + file, import.meta.url), 'utf8');
    for (const m of src.matchAll(/\btr\('((?:[^'\\]|\\.)+)'\)/g)) {
      const text = m[1].replace(/\\'/g, "'");
      assert.ok(Object.hasOwn(ES, text), `${file}: "${text}" has no Spanish`);
      assert.ok(Object.hasOwn(PT, text), `${file}: "${text}" has no Portuguese`);
    }
  }
});
