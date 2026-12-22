import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import vm from 'node:vm';
import ts from 'typescript';
import React from 'react';
import { act, create } from 'react-test-renderer';
import { rememberHubCard, hubReturnCard, openingCardIndex } from '../src/world/hubReturnPosition.mjs';
import { getHubViewCards } from '../src/orbs/manifest/hubCardSections.js';

const media = getHubViewCards(['social-media', 'news', 'video-library', 'trivia', 'marketplace']
    .map(id => ({ id, label: id, imageUrl: '/cards/' + id + '.webp' })), 'media');

// Render the actual controls. Ignore CSS, texture loading and the draw loop,
// but use the real carousel state, mesh transforms and selection handlers.
function component(name, extension) {
    const url = new URL('../src/world/' + name + extension, import.meta.url);
    const require = createRequire(url);
    const module = { exports: {} };
    const source = ts.transpileModule(readFileSync(url, 'utf8'), {
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, esModuleInterop: true,
            target: ts.ScriptTarget.ES2022 },
    }).outputText;
    vm.runInNewContext(source, {
        module, exports: module.exports,
        require: id => {
            if (id.endsWith('.module.css') || id.endsWith('/manifest/registry')) return {};
            if (id === './HubCarouselControls') return { HubCarouselControls: () => null };
            if (id === './OrbCore') return { OrbCore: 'orb' };
            if (id === '@react-three/fiber') return {
                useFrame() {},
                useThree: () => ({ size: { width: 390, height: 450 }, viewport: { width: 1, height: 1 }, gl: {} }),
            };
            return require(id);
        },
    });
    return module.exports[name.split('/').at(-1)];
}

const spatial = component('carousel/CarouselEngine', '.tsx');
test('the visible arrows move the spatial carousel one card and stop working once it unmounts', () => {
    const stepRef = { current: null };
    let centred;
    let tree;
    act(() => { tree = create(React.createElement(spatial, { orbs: media, stepRef, onIndexChange: index => { centred = index; } })); });
    assert.equal(centred, 0);
    act(() => stepRef.current(1));
    assert.equal(centred, 1);
    act(() => stepRef.current(-1));
    act(() => stepRef.current(-1));
    assert.equal(((centred % media.length) + media.length) % media.length, media.length - 1);
    act(() => tree.unmount());
    assert.equal(stepRef.current, null);
});
const fallback = component('HubCardNavigation', '.jsx');

for (const renderer of [spatial, fallback]) {
    test(renderer.name + ' reopens Trivia in the centre after other cards moved and still activates it', t => {
        let tree;
        let centred;
        let opened;
        const onIndex = index => { centred = index; };
        const orbs = media.filter(card => card.id !== 'news');
        act(() => {
            tree = create(React.createElement(renderer, {
                orbs, returnCardId: 'trivia',
                onIndexChange: onIndex, onActiveIndexChange: onIndex, onOrbSelect: id => { opened = id; },
            }));
        });
        t.after(() => act(() => tree.unmount()));
        assert.equal(orbs[centred]?.id, 'trivia');
        if (renderer === spatial) {
            const group = tree.root.find(node => node.type === 'group' && node.props.onClick && node.props.position[0] === 0);
            assert.equal(group.findByType('orb').props.imageUrl, '/cards/trivia.webp');
            act(() => group.props.onClick({ stopPropagation() {} }));
        } else {
            act(() => tree.root.findByProps({ 'aria-current': 'true' }).props.onClick());
        }
        assert.equal(opened, 'trivia');
    });
}

function sectionBrowser(section = 'media') {
    return {
        location: { pathname: '/hub', search: '?section=' + section },
        history: {
            state: { __N: true, key: 'k', url: '/hub', as: '/hub?section=' + section, options: { shallow: true, scroll: false } },
            replaceState(state, title, url) {
                assert.equal(url, undefined, 'card selection must not alter the URL');
                this.state = state;
            },
        },
    };
}

test('Back restores only the selected history entry and preserves Next router metadata', () => {
    const browser = sectionBrowser();
    const first = browser.history.state;
    rememberHubCard('media', 'trivia', 'one', browser);
    const saved = browser.history.state;
    assert.notEqual(first, saved);
    assert.deepEqual({ ...saved, options: { ...saved.options, spHubReturn: undefined } },
        { ...first, options: { ...first.options, spHubReturn: undefined } });
    browser.history.state = { ...first, key: 'second' };
    assert.equal(hubReturnCard('media', 'one', browser), null);
    rememberHubCard('media', 'news', 'one', browser);
    assert.equal(hubReturnCard('media', 'one', browser), 'news');
    // Next rebuilds the top-level state on a pop and forwards the options.
    browser.history.state = { ...first, options: { ...saved.options, shallow: false } };
    assert.equal(hubReturnCard('media', 'one', browser), 'trivia');
    for (const [section, account] of [[null, 'one'], ['training', 'one'], ['media', 'two'], ['media', null]]) {
        assert.equal(hubReturnCard(section, account, browser), null);
    }
});

test('unavailable history, stale selection and modal entries never block navigation or leak a previous card', () => {
    const browser = sectionBrowser();
    const fresh = browser.history.state;
    rememberHubCard('training', 'poker-academy', null, browser);
    assert.equal(browser.history.state, fresh);
    browser.history.state = { spModal: true };
    rememberHubCard('media', 'trivia', null, browser);
    assert.deepEqual(browser.history.state, { spModal: true });
    for (const restricted of [null, { get history() { throw Error('blocked'); } },
        { location: browser.location, history: { state: fresh, replaceState() { throw Error('blocked'); } } }]) {
        rememberHubCard('media', 'trivia', null, restricted);
        assert.equal(hubReturnCard('media', null, restricted), null);
    }
});

test('hidden, removed or forged cards fall back to the first visible card and home always starts on Arena', () => {
    assert.equal(openingCardIndex(media.filter(card => card.id !== 'trivia'), 'trivia', false), 0);
    assert.equal(openingCardIndex(media, 'missing', false), 0);
    assert.equal(openingCardIndex([], 'trivia', false), 0);
    const home = getHubViewCards([{ id: 'club-arena' }], null);
    assert.equal(home[openingCardIndex(home, 'hub-media-portal', true, 2)].id, 'club-arena');
});
