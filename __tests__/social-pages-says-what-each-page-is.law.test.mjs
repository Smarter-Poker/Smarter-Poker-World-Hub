/**
 * LAW: THE SOCIAL PAGES DIRECTORY SAYS WHAT EACH PAGE IS (issue 1608, 2026-12-28).
 *
 * A home game's badge read "Home_game", clubs (most of the pages there are) had no
 * filter, an owner was asked to follow their own page, the Poker Rooms chip found
 * nothing, and a batch made shorter by hidden test clubs ended the list early.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { build } from 'esbuild';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { inCategory, pageTypeLabel, typeFilterFor, typeFiltersFor } from '../src/lib/social/pageTypes.mjs';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const page = read('pages/hub/social-pages/index.js');

/** The real card out of the real page file. */
async function card() {
    const start = page.indexOf('function PageCard(');
    const source = `import React from 'react'; import { pageTypeLabel } from './src/lib/social/pageTypes.mjs';
        const C = {}; const motion = { div: ({ initial, animate, ...rest }) => <div {...rest} /> }; const Link = (props) => <a {...props} />;
        export ${page.slice(start, page.indexOf('\n}\n', start) + 3)}`;
    const { outputFiles } = await build({
        stdin: { contents: source, loader: 'jsx', resolveDir: fileURLToPath(new URL('..', import.meta.url)) },
        bundle: true, write: false, format: 'cjs', platform: 'node', external: ['react'], logLevel: 'silent',
    });
    const module = { exports: {} };
    new Function('module', 'exports', 'require', outputFiles[0].text)(module, module.exports, createRequire(import.meta.url));
    return (row) => renderToStaticMarkup(createElement(module.exports.PageCard, { page: { id: 1, name: 'A Page', ...row }, onFollow() {}, onView() {} }));
}

test('a badge is words, never a database value', async () => {
    const draw = await card();
    const html = draw({ page_type: 'home_game' });
    assert.match(html, />Home Game</);
    assert.doesNotMatch(html, /home_game/i);
    assert.match(draw({ page_type: 'club' }), />Club</);
    assert.equal(pageTypeLabel('some_new_type'), 'Some New Type');
    assert.equal(pageTypeLabel(null), 'Page');
});

test('nobody is asked to follow their own page', async () => {
    const draw = await card();
    assert.match(draw({ page_type: 'club', viewer_is_owner: false }), />Follow</);
    const own = draw({ page_type: 'club', viewer_is_owner: true });
    assert.doesNotMatch(own, />Follow</);
    assert.match(own, />Your Page</);
    assert.match(page, /!followingIds\.has\(pg\.id\) && pg\.viewer_is_owner !== true/, 'nor suggested it');
});

test('every type that is stored can be filtered where it can appear', () => {
    const keys = (tab) => typeFiltersFor(tab).map(({ key }) => key);
    for (const tab of ['discover', 'following', 'managed']) {
        for (const type of ['all', 'club', 'venue', 'group', 'community', 'brand']) assert.ok(keys(tab).includes(type), `${tab} ${type}`);
    }
    assert.ok(keys('managed').includes('home_game'));
    assert.ok(!keys('discover').includes('home_game'), 'the public list never holds a home game');
    assert.equal(typeFilterFor('managed', 'home_game'), 'home_game');
    assert.equal(typeFilterFor('discover', 'home_game'), 'all', 'a remembered filter never empties a tab that does not offer it');
    assert.match(page, /typeFiltersFor\(tab\)\.map/);
    assert.match(page, /const typeFilter = typeFilterFor\(tab, filters\.typeFilter\);/);
});

test('the Poker Rooms chip finds poker rooms', () => {
    for (const row of [{ page_type: 'venue', category: 'poker_room' }, { page_type: 'venue', category: 'Poker Room' }, { page_type: 'venue', category: 'poker' }]) {
        assert.ok(inCategory(row, 'poker room'), JSON.stringify(row));
    }
    assert.ok(!inCategory({ page_type: 'club', category: 'poker' }, 'poker room'));
    assert.ok(!inCategory({ page_type: 'venue', category: null }, 'strategy'));
    assert.ok(inCategory({ category: null }, 'all'));
});

test('a batch made shorter by hidden test clubs does not end the list', () => {
    const route = read('pages/api/social/pages/index.js');
    assert.ok(route.indexOf('const next_offset =') < route.indexOf('enriched.filter((p) => !isSyntheticTestClub(p))'), 'counted before any row is hidden');
    assert.match(route, /total: count, next_offset \}/);
    assert.match(page, /setHasMore\(json\.next_offset != null\)/);
    assert.doesNotMatch(page, /batch\.length >= PAGE_SIZE/);
});
