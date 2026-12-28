// REDUCED MOTION IS KNOWN ON THE FIRST RENDER (2026-12-27).
//
// Five copies of one hook answered "no" first and corrected themselves a render later. A window that
// opened started its full animation and dropped it half way, for exactly the people who asked for none.
// That start and stop crashed the WebKit of the browser checks: 12 times in 680 openings of Hand Replay,
// never in 240 with no animation.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import React from 'react';
import TestRenderer, { act } from 'react-test-renderer';
import { renderToString } from 'react-dom/server';
import { usePrefersReducedMotion } from '../src/hooks/usePrefersReducedMotion.js';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

function withPreference(matches, use) {
    const listeners = new Set();
    const media = { matches, addEventListener: (_, f) => listeners.add(f), removeEventListener: (_, f) => listeners.delete(f) };
    const before = globalThis.window;
    globalThis.window = { ...(before ?? {}), matchMedia: () => media };
    try {
        return use({ listeners, change: (to) => act(() => { media.matches = to; for (const f of listeners) f(); }) });
    } finally {
        if (before === undefined) delete globalThis.window;
        else globalThis.window = before;
    }
}

test('the first answer is the right one, and a change of mind is followed', () => {
    withPreference(true, ({ change, listeners }) => {
        const answers = [];
        const Probe = () => { answers.push(usePrefersReducedMotion()); return null; };
        let tree;
        act(() => { tree = TestRenderer.create(React.createElement(Probe)); });
        assert.deepEqual([...new Set(answers)], [true], 'never "no" first');
        change(false);
        assert.equal(answers.at(-1), false);
        act(() => tree.unmount());
        assert.equal(listeners.size, 0);
    });
});

test('the server, which cannot know, still renders', () => {
    const Probe = () => String(usePrefersReducedMotion());
    assert.equal(renderToString(React.createElement(Probe)), 'false');
});

test('there is one copy, and nothing learns it a render late', () => {
    const { status, stdout: late } = spawnSync('git', ['grep', '-lE', 'set[A-Za-z]*Motion[A-Za-z]*\\((Boolean\\(|!!)?[A-Za-z]+\\.matches', '--', 'src', 'pages'], { encoding: 'utf8' });
    assert.equal(status, 1, 'git grep found nothing, and did run');
    assert.equal(late, '', 'use src/hooks/usePrefersReducedMotion.js');
});

test('a window of the Personal Assistant starts no animation when none is wanted', () => {
    for (const file of ['paKit.jsx', 'HandReplay.jsx', 'SandboxComponents.jsx']) {
        const source = readFileSync(new URL(`../src/components/sandbox/${file}`, import.meta.url), 'utf8');
        for (const [initial] of source.matchAll(/initial=\{.*/g)) assert.match(initial, /^initial=\{reduce \? false :/, `${file}: ${initial.slice(0, 80)}`);
    }
});
