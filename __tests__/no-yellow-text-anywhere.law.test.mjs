// NO YELLOW TEXT ANYWHERE (Dan, 2026-12-31: "change all yellow font to another
// color"; 2026-12-17: "we don't use yellow anywhere on smarter.poker").
// WHY IT BROKE: every page typed its own gold or amber by hand, in about 190
// files, and docs/SMARTERDESIGN.md forbade it without anything reading colours.
// WHAT HOLDS IT: this reads every source file in src, pages, lib and styles and
// fails on a text colour in the yellow band, whether typed as hex, rgb, a name
// or a Tailwind class, read from a palette entry or custom property, drawn on
// SVG or canvas, or clipped out of a gradient. Use red for a problem, ice blue
// for waiting or emphasis, green for a gain, white or silver for plain values.
import test from 'node:test';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { readFileSync, readdirSync } from 'node:fs';
import { code, findYellowText, yellowLiterals, yellowText } from './helpers/yellow-text.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));

// Real artwork only. Each entry says what is drawn.
const ARTWORK = {
    'src/components/poker/ThrowableEmojis.jsx': 'the thrown stickers: lettering and sparks inside drawn pictures',
};

test('the scan catches every way yellow text has shipped', () => {
    for (const source of [
        "const s = { color: '#FFD700' };",
        "const s = { color: late ? '#E41E3F' : '#f59e0b' };",
        "const s = {\n  color: late\n    ? '#E41E3F'\n    : '#fbbf24',\n};",
        "const s = { color: 'rgba(255, 215, 0, 0.7)' };",
        "const s = { color: 'gold' };",
        "const C = { gold: '#d4a853' };\nconst s = { color: C.gold };",
        "const GOLD = '#FFD700';\nconst s = { color: GOLD };",
        "const oddsColor = good ? '#22c55e' : '#eab308';\nconst s = { color: oddsColor };",
        "const tone = () => {\n  return '#F59E0B';\n};",
        '<Stat label="Avg Pot" color="#FFD700" />',
        '<p className="text-sm text-amber-400">Late</p>',
        '<p className="text-[#F59E0B]">Late</p>',
        '<text x="1" fill="#FFD700">Pot</text>',
        '.a { color: #ffd76a; }',
        '.a { --x-gold: #ffd76a; color: var(--x-gold); }',
        '.a { background: linear-gradient(#ffd700, #ffaa00); -webkit-background-clip: text; }',
    ]) assert.ok(yellowText(source).length > 0, source);
});

test('the scan lets the approved colours, comments and artwork through', () => {
    for (const source of [
        "const s = { color: '#86daff' };", "const s = { color: '#ff8a93' };", "const s = { color: '#4dc660' };",
        "const s = { color: '#f4f8ff' };", "const s = { color: '#0866ff' };", "// color: '#FFD700'",
        "/* color: #FFD700 */", "const chip = { background: '#FFD700' };", "const name = { color: 'Orange / Yellow' };",
    ]) assert.deepEqual(yellowText(source), [], source);
});

test('no text on the site is yellow, gold or amber', () => {
    const found = findYellowText(ROOT, ['src', 'pages', 'lib', 'styles']);
    assert.deepEqual(found.filter((h) => !ARTWORK[h.file]).map((h) => `${h.file}:${h.line} ${h.what}`), []);
    for (const file of Object.keys(ARTWORK)) assert.ok(found.some((h) => h.file === file), `${file} no longer needs its exemption; remove it`);
});

test('no config names a yellow: the menu and the footer write their text in a world\'s accent', () => {
    const dir = new URL('../src/config/', import.meta.url);
    const files = readdirSync(dir, { recursive: true }).map(String).filter((f) => /\.(json|jsx?|tsx?|mjs)$/.test(f));
    assert.ok(files.includes('world-footer-navigation.json'), 'the footer config was found');
    assert.deepEqual(files.flatMap((f) => yellowLiterals(code(readFileSync(new URL(f.replaceAll('\\', '/'), dir), 'utf8'))).map((c) => `${f} ${c}`)), []);
});
