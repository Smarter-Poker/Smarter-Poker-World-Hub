// LAW: THE VERIFY STEPS AND THEIR CONFIRMATIONS ARE FULL-SCREEN ART, AND NEVER GREEN (Dan, 2026-12-31):
// "this needs to be a dynamic image and not this flat basic and boring confirmation. we don't use green anywhere either!"
import test from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');
const scene = read('src/components/gates/VerifyRewardScene.jsx');
const css = read('src/components/gates/VerifyRewardScene.module.css');
const page = read('pages/hub/verify-phone.js');
const consolePage = read('src/components/gates/VerificationConsole.jsx');

test('every step and confirmation is drawn on its own artwork', () => {
    assert.equal(page.match(/<VerifyRewardScene/g).length, 2);
    assert.match(consolePage, /stage === 'done' && !alreadyVerified\) return <main className="smarterdesign">\s+<VerifyRewardScene/);
    const art = [...scene.matchAll(/src: '(\/images\/[^']+)'/g)].map((m) => m[1]);
    assert.equal(art.length, 4);
    for (const src of art) assert.ok(existsSync(new URL(`../public${src}`, import.meta.url)), src);
});

test('the art moves, and holds still for a player who asks for less motion', () => {
    for (const name of ['push', 'breathe', 'glint', 'rise']) assert.match(css, new RegExp(`@keyframes ${name}`));
    assert.match(css, /prefers-reduced-motion: reduce\) \{ \.art, \.light, \.glint, \.sparks i, \.primary::after \{ animation: none/);
});

test('no green', () => {
    const isGreen = (r, g, b) => g > 70 && g > r * 1.25 && g > b * 1.12;
    for (const [name, text] of Object.entries({ page, css, consolePage, scene, gate: read('src/components/gates/SocialProfileCompletionGate.jsx'), consoleCss: read('src/components/gates/VerificationConsole.module.css') })) {
        for (const [hex, h] of text.matchAll(/#([0-9a-f]{6}|[0-9a-f]{3})\b/gi)) {
            const v = h.length === 3 ? [...h].map((c) => c + c).join('') : h;
            assert.ok(!isGreen(...[0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16))), `${name}: ${hex}`);
        }
        for (const [rgb, r, g, b] of text.matchAll(/rgba?\((\d+), ?(\d+), ?(\d+)/g)) assert.ok(!isGreen(+r, +g, +b), `${name}: ${rgb}`);
    }
});
