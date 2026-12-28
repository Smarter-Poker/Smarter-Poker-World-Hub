import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import TestRenderer from 'react-test-renderer';

const file = new URL('../src/world/RecentWorldCards.jsx', import.meta.url);
const source = readFileSync(file, 'utf8');
const compiled = ts.transpileModule(source, {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
}).outputText;
const tonightCard = await import('../src/lib/home-games/tonightCard.mjs');
const module = { exports: {} };
const nodeRequire = createRequire(file);
const cssModule = new Proxy({}, { get: (_, key) => key === '__esModule' ? false : key });
const counts = await import('../src/lib/hub/navigationCounts.mjs');
const shortcuts = await import('../src/lib/hub/shortcuts.mjs');
const placeModule = { exports: {} };
vm.runInNewContext(ts.transpileModule(readFileSync(new URL('./HubPlaceCard.jsx', file), 'utf8'), {
    compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
}).outputText, {
    module: placeModule, exports: placeModule.exports,
    require: path => path.endsWith('.module.css') ? cssModule
        : path.endsWith('/navigationCounts.mjs') ? counts
        : path.endsWith('/shortcuts.mjs') ? shortcuts
        : path === 'next/link' ? 'a'
        : path === './components/FeatureIcon' ? 'i'
        : nodeRequire(path),
});
vm.runInNewContext(compiled, {
    module, exports: module.exports,
    // The card's wording lives in an ES module; hand it over already loaded so
    // this CommonJS sandbox does not depend on require() of an ES module.
    require: (path) => path.endsWith('.module.css') ? cssModule
        : path.endsWith('/tonightCard.mjs') ? tonightCard
        : path.endsWith('/cardImage.mjs') ? { cardImage: src => ({ src }) }
        : path === './HubPlaceCard' ? placeModule.exports
        : path === './HubGames' ? { HubGames: ({ strip }) => (strip ? React.createElement('section', { 'data-hub-games': strip.kind }) : null) } : nodeRequire(path),
});
const { RecentWorldCards } = module.exports;

test('the recent row displays four complete original cards in supplied order and opens the chosen world', () => {
    const cards = [
        ['personal-assistant', 'Personal Assistant'], ['news', 'Breaking News'],
        ['poker-near-me', 'Poker Near Me'], ['video-library', 'Video Library'],
    ].map(([id, label]) => ({ id, label, imageUrl: `/cards/${id}.webp?v=approved-v5-20261201` }));
    const selected = [];
    const renderer = TestRenderer.create(React.createElement(RecentWorldCards, {
        cards, heading: 'Start Here', onOrbSelect: (id) => selected.push(id),
    }));
    const buttons = renderer.root.findAllByType('button');
    assert.equal(buttons.length, 4);
    assert.equal(renderer.root.findByType('nav').props['aria-labelledby'], 'hub-recent-worlds-heading');
    assert.equal(renderer.root.findByType('h2').children.join(''), 'Start Here');
    for (const [index, button] of buttons.entries()) {
        const card = cards[index];
        assert.equal(button.props['data-world-id'], card.id);
        assert.equal(button.props['aria-label'], `Open ${card.label}`);
        const image = button.findByType('img');
        assert.equal(image.props.src, card.imageUrl);
        assert.equal(image.props.width / image.props.height, 2 / 3);
        button.props.onClick();
    }
    assert.deepEqual(selected, cards.map((card) => card.id));
    renderer.unmount();
});

test('the main carousel reserves the fixed recent row and keeps full artwork proportions', () => {
    const css = readFileSync(new URL('../src/world/WorldHubLayout.module.css', import.meta.url), 'utf8');
    // Header, search row, art, Explore, recents: each starts where the last ends.
    assert.match(css, /--hub-tools-top: calc\(var\(--sp-header-height[^;]*--hub-guest-banner-height/);
    assert.match(css, /--hub-stage-top: calc\(var\(--hub-tools-top\) \+ var\(--hub-tools-space\)\)/);
    assert.match(css, /--hub-stage-bottom: calc\(var\(--hub-recent-bottom\) \+ var\(--hub-recent-card-width\) \* 1\.5[^;]*--hub-explore-space/);
    assert.match(css, /\.carouselStage\s*\{[^}]*top: var\(--hub-stage-top\);[^}]*bottom: var\(--hub-stage-bottom\)/);
    assert.match(css, /\.recentRail\s*\{[^}]*position: fixed;[^}]*bottom: var\(--hub-recent-bottom\)/);
    assert.match(css, /\.recentCards\s*\{[^}]*display: flex/);
    assert.match(css, /\.recentImage\s*\{[^}]*aspect-ratio: 2 \/ 3;[^}]*object-fit: contain/);
    assert.match(css, /env\(safe-area-inset-bottom, 0px\)/);
    const hub = readFileSync(new URL('../src/world/WorldHub.tsx', import.meta.url), 'utf8');
    assert.match(hub, /useRecentWorldVisits\(recentWorldIds\)/);
    assert.match(hub, /<RecentWorldCards cards=\{recentCards\} onOrbSelect=\{handleOrbSelect\}/);
    assert.match(hub, /heading=\{recentHeading\}/);
    assert.doesNotMatch(hub, /recordCardVisit\(orbId\)/);
});

test('a committed night has a reserved home rail slot without replacing the four worlds', () => {
    const cards=[1,2,3,4].map(id=>({id,label:'World '+id,imageUrl:'/cards/'+id+'.webp'}));
    const slot=upcoming=>React.createElement(RecentWorldCards,{cards,upcoming});
    const renderer=TestRenderer.create(slot(null));
    assert.equal(renderer.root.findAllByType('a').length,0);
    renderer.update(slot({scheduled_date:'2027-01-02',start_time:'21:00:00',spot:{seat:5,table:1}}));
    assert.equal(renderer.root.findByType('a').props.href,'/hub/my-poker-nights');
    assert.match(renderer.root.findAllByType('span').map(s=>s.children.join('')).join(' '),/Table 1 · Seat 5/);
    assert.equal(renderer.root.findAllByType('button').length,4);
    renderer.update(slot({queue:'offered'}));
    assert.equal(renderer.root.findByType('strong').children.join(''),'Seat Offer');
    renderer.unmount();
});

test('a pinned page sits in the row beside the card art, and Edit shows only when it can open', () => {
    const cards=[{id:'page:x',label:'Club JAQK',href:'/hub/social-pages/x'},{id:'news',label:'News',imageUrl:'/cards/news.webp'}];
    let opened=0;
    const renderer=TestRenderer.create(React.createElement(RecentWorldCards,{cards,heading:'Shortcuts And Recent',onCustomize:()=>{opened++;}}));
    assert.equal(renderer.root.findByProps({'data-hub-place':'page:x'}).props.href,'/hub/social-pages/x');
    renderer.root.findByProps({'data-hub-customize':true}).props.onClick();
    assert.equal(opened,1);
    renderer.update(React.createElement(RecentWorldCards,{cards}));
    assert.equal(renderer.root.findAllByProps({'data-hub-customize':true}).length,0);
    renderer.unmount();
});

test('saved venues keep a single fitted title, their logo and the full destination name', () => {
    for (const [id, label, title, subtitle] of [
        [1868, 'Rivers Casino Des Plaines', 'Rivers Casino', 'Des Plaines'],
        [2803, 'Windy City Poker Championship', 'Windy City Poker', 'Championship'],
        [42, 'LongUnbrokenLocationName', 'LongUnbrokenLocationName', ''],
    ]) {
        const card = { id: 'room:' + id, kind: 'room', label, href: '/hub/venues/' + id, image: '/images/venues/plates/' + id + '.webp' };
        const renderer = TestRenderer.create(React.createElement(RecentWorldCards, { cards: [card] }));
        const link = renderer.root.findByType('a');
        assert.equal(link.props.href, card.href);
        assert.equal(link.props['aria-label'], 'Open ' + label);
        assert.equal(link.findByType('img').props.src, card.image);
        const lines = link.findAllByType('text');
        assert.deepEqual(lines.map(line => line.children.join('')), [title, subtitle].filter(Boolean));
        for (const line of lines) {
            assert.equal(line.props.lengthAdjust, 'spacingAndGlyphs');
            assert.ok(line.props.textLength <= 100);
        }
        renderer.unmount();
    }
});

test('activity occupies the caption slot and a gone shortcut opens Edit instead of a dead link', () => {
    const card = { id: 'room:1868', kind: 'room', label: 'Rivers Casino Des Plaines', href: '/hub/venues/1868', activity: { short: '3 Live', long: '3 Tables Live' } };
    let edits = 0;
    const row = gone => React.createElement(RecentWorldCards, { cards: [{ ...card, gone }], onCustomize: () => edits++ });
    const renderer = TestRenderer.create(row(false));
    const link = renderer.root.findByType('a');
    assert.equal(link.findAllByType('text').length, 1);
    assert.equal(link.findByProps({ className: 'activity' }).children.join(''), '3 Live');
    renderer.update(row(true));
    assert.equal(renderer.root.findAllByType('a').length, 0);
    renderer.root.findByProps({ 'data-hub-place': card.id }).props.onClick();
    assert.equal(edits, 1);
    renderer.unmount();
});
