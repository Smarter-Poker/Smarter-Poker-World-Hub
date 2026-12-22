import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';
import ts from 'typescript';
import { hasHubGraphics } from '../src/world/hubGraphics.js';
import { orderWorldHubCards } from '../src/orbs/manifest/hubCardOrder.js';

const require = createRequire(import.meta.url);
const React = require('react');
const { act, create } = require('react-test-renderer');
const file = new URL('../src/world/HubCardNavigation.jsx', import.meta.url);
function loadComponent(url) {
    const source = ts.transpileModule(readFileSync(url, 'utf8'), {
        compilerOptions: { jsx: ts.JsxEmit.React, module: ts.ModuleKind.CommonJS, esModuleInterop: true },
    }).outputText;
    const module = { exports: {} };
    vm.runInNewContext(source, {
        // Classic JSX, so a component file that needs no React import still renders.
        React, module,
        exports: module.exports,
        require: name => name.endsWith('.module.css')
            ? { __esModule: true, default: new Proxy({}, { get: (_, property) => property }) }
            : name === './HubCarouselControls' ? loadComponent(new URL(name + '.jsx', url))
                : createRequire(url)(name),
    });
    return module.exports;
}
const { HubCardNavigation } = loadComponent(file);
const entryCards = orderWorldHubCards([
    ['news', 'Breaking News'], ['training', 'Training Games'], ['club-arena', 'Poker Arena'],
    ['social-media', 'Social Media'], ['bankroll-manager', 'Bankroll Manager'],
    ['video-library', 'Video Library'], ['poker-tools', 'Odds Calculator'],
].map(([id, label]) => ({ id, label, imageUrl: `/cards/${id}.webp` })));

function mount(t, orbs = entryCards) {
    const selected = [];
    const focused = [];
    let tree;
    act(() => {
        tree = create(React.createElement(HubCardNavigation, { orbs, onOrbSelect: id => selected.push(id) }), {
            createNodeMock: element => ({ focus: () => focused.push(element.props['data-hub-card']) }),
        });
    });
    t.after(() => act(() => tree.unmount()));
    return { tree, selected, focused };
}

const cardButtons = tree => tree.root.findAll(node => node.type === 'button' && node.props['data-hub-card']);
const currentCard = tree => cardButtons(tree).find(node => node.props['aria-current'] === 'true');
const pressKey = (tree, key) => act(() => tree.root.findByType('nav').props.onKeyDown({ key, preventDefault() {} }));

test('unavailable or refused graphics chooses navigation without throwing', () => {
    for (const getContext of [() => null, () => { throw new Error('GPU unavailable'); }]) {
        assert.equal(hasHubGraphics(() => ({ getContext })), false);
    }
});

test('supported graphics releases the probe and admits the existing carousel', () => {
    for (const supported of ['webgl2', 'webgl']) {
        let released = 0;
        assert.equal(hasHubGraphics(() => ({ getContext: name => name === supported ? {
            getExtension: () => ({ loseContext() { released++; } }),
        } : null })), true);
        assert.equal(released, 1);
    }
});

test('navigation renders only supplied cards and retains the real action with one card', t => {
    const { tree, selected } = mount(t, [{ id: 'club-arena', label: 'Poker Arena', imageUrl: '/cards/poker-arena.webp' }]);
    assert.equal(cardButtons(tree).length, 1);
    const card = currentCard(tree);
    assert.equal(card.props['aria-label'], 'Poker Arena');
    act(() => card.props.onClick());
    assert.deepEqual(selected, ['club-arena']);
    assert.equal(tree.root.findByProps({ 'aria-label': 'Next world' }).props.disabled, true);
    const hub = readFileSync(new URL('../src/world/WorldHub.tsx', import.meta.url), 'utf8');
    assert.match(hub, /graphicsAvailable \? <Canvas/);
    const fallbacks = [...hub.matchAll(/<HubCardNavigation\b([^>]+?)\/>/g)];
    assert.equal(fallbacks.length, 2, 'both refused WebGL and a failed canvas keep navigation');
    for (const [, props] of fallbacks) {
        assert.match(props, /orbs=\{viewOrbs\}/, 'fallback renders the currently selected section');
        assert.match(props, /onOrbSelect=\{handleOrbSelect\}/);
    }
});

test('the fallback opens with the same five overlapping positions and preserves full artwork', t => {
    const { tree } = mount(t);
    const visible = cardButtons(tree).filter(node => !node.props.hidden).sort((a, b) => a.props['data-hub-offset'] - b.props['data-hub-offset']);
    assert.deepEqual(visible.map(node => node.props['data-hub-card']),
        ['poker-tools', 'training', 'club-arena', 'social-media', 'bankroll-manager']);
    assert.equal(currentCard(tree).props['data-hub-card'], 'club-arena');
    assert.equal(cardButtons(tree).filter(node => node.props.tabIndex === 0).length, 1);
    for (const card of visible) {
        assert.ok(card.props.className.split(/\s+/).includes('sp-no-press'), 'press feedback must preserve the positioned carousel card hitbox');
        const artwork = card.findByType('img');
        assert.equal(artwork.props.width / artwork.props.height, 2 / 3);
        assert.equal(artwork.props.src, entryCards.find(orb => orb.id === card.props['data-hub-card']).imageUrl);
    }
});

test('keyboard and arrow controls wrap, keep focus on the active card, and activate the selected world', t => {
    const { tree, selected, focused } = mount(t);
    pressKey(tree, 'ArrowRight');
    assert.equal(currentCard(tree).props['data-hub-card'], 'social-media');
    assert.equal(focused.at(-1), 'social-media');
    assert.deepEqual(selected, []);
    act(() => currentCard(tree).props.onClick());
    assert.deepEqual(selected, ['social-media']);
    pressKey(tree, 'Home');
    act(() => tree.root.findByProps({ 'aria-label': 'Previous world' }).props.onClick());
    assert.equal(currentCard(tree).props['data-hub-card'], 'training');
    act(() => tree.root.findByProps({ 'aria-label': 'Next world' }).props.onClick());
    assert.equal(currentCard(tree).props['data-hub-card'], 'club-arena');
    const side = cardButtons(tree).find(node => node.props['data-hub-card'] === 'bankroll-manager');
    act(() => side.props.onClick());
    assert.deepEqual(selected, ['social-media', 'bankroll-manager'], 'one side-card tap opens the exact destination once');
});

test('touch swipes rotate without opening a world, and a canceled swipe leaves the next tap usable', t => {
    const { tree, selected } = mount(t);
    const stage = () => tree.root.findByProps({ 'data-hub-card-stage': true });
    const event = (x, y = 100) => ({
        pointerId: 1, pointerType: 'touch', isPrimary: true, button: 0,
        clientX: x, clientY: y, cancelable: true, preventDefault() {},
        currentTarget: { setPointerCapture() {}, hasPointerCapture: () => true, releasePointerCapture() {} },
    });
    act(() => {
        stage().props.onPointerDown(event(220));
        stage().props.onPointerMove(event(150));
        stage().props.onPointerUp(event(150));
    });
    assert.equal(currentCard(tree).props['data-hub-card'], 'social-media');
    let releaseClickStopped = false;
    tree.root.findByType('nav').props.onClickCapture({ preventDefault() {}, stopPropagation() { releaseClickStopped = true; } });
    assert.equal(releaseClickStopped, true);
    assert.deepEqual(selected, []);
    act(() => {
        stage().props.onPointerDown(event(220));
        stage().props.onPointerMove(event(150));
        stage().props.onPointerCancel();
        stage().props.onPointerUp(event(150));
    });
    assert.equal(currentCard(tree).props['data-hub-card'], 'social-media');
    act(() => {
        stage().props.onPointerDown(event(160));
        stage().props.onPointerUp(event(160));
        currentCard(tree).props.onClick();
    });
    assert.deepEqual(selected, ['social-media']);
    // Some touch browsers omit the synthesized release click. A new pointer
    // interaction on an arrow still starts clean, rather than being swallowed.
    act(() => {
        stage().props.onPointerDown(event(220));
        stage().props.onPointerMove(event(150));
        stage().props.onPointerUp(event(150));
    });
    assert.equal(currentCard(tree).props['data-hub-card'], 'bankroll-manager');
    let nextClickStopped = false;
    const nav = tree.root.findByType('nav');
    nav.props.onPointerDownCapture();
    nav.props.onClickCapture({ preventDefault() {}, stopPropagation() { nextClickStopped = true; } });
    assert.equal(nextClickStopped, false);
    act(() => tree.root.findByProps({ 'aria-label': 'Next world' }).props.onClick());
    assert.equal(currentCard(tree).props['data-hub-card'], 'news');
    assert.deepEqual(selected, ['social-media']);
});

test('removing the active card and mounting again recover safely to Arena', t => {
    const { tree, selected } = mount(t);
    pressKey(tree, 'ArrowRight');
    act(() => tree.update(React.createElement(HubCardNavigation, {
        orbs: entryCards.filter(orb => orb.id !== 'social-media'),
        onOrbSelect: id => selected.push(id),
    })));
    assert.equal(currentCard(tree).props['data-hub-card'], 'club-arena');
    act(() => tree.update(React.createElement(HubCardNavigation, { orbs: [], onOrbSelect() {} })));
    assert.equal(tree.toJSON(), null);
    act(() => tree.update(React.createElement(HubCardNavigation, { orbs: entryCards, onOrbSelect() {} })));
    assert.equal(currentCard(tree).props['data-hub-card'], 'club-arena');
});
