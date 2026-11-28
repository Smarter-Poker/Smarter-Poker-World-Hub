// ----------------------------------------------------------------------------
// THE MINI-PLAYER IS NEVER A SCROLL ANCHOR (law, 2026-11-28)
//
// On the Video Library watch page, Mini-Player moves the player stage out of
// the page flow (position: fixed). WebKit kept the playing iframe as its scroll
// anchor and "corrected" for the move on every frame, so the page ran to the
// bottom in 458px jumps (measured 355 -> 813 -> 1271 -> 1729 -> 1864) and a tap
// on Close Player during the run was lost: the video kept playing and its watch
// time was not saved. e2e/028 on mobile-webkit failed about one run in seven
// on that lost tap. overflow-anchor: none takes the player out of anchor
// selection; content under it still anchors normally.
// ----------------------------------------------------------------------------
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const css = readFileSync(fileURLToPath(new URL('../src/styles/worlds/video-library.css', import.meta.url)), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '');

test('the watch page player opts out of scroll anchoring', () => {
    const rules = [...css.matchAll(/(^|})\s*([^{}]+)\{([^{}]*)\}/g)]
        .filter(match => match[2].split(',').some(selector => selector.trim() === '.vl-watch-page-player'));
    assert.ok(rules.length > 0, 'the .vl-watch-page-player rule exists');
    assert.ok(rules.some(match => /(^|;)\s*overflow-anchor\s*:\s*none\s*(;|$)/.test(match[3].trim())), '.vl-watch-page-player sets overflow-anchor: none');
});

test('the mini-player still leaves the page flow, which is why it must not anchor', () => {
    assert.match(css, /\.vl-watch-page-player\.is-mini-player\s*\{[^}]*position:\s*fixed/);
});
