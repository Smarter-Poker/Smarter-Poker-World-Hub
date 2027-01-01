// THE INVOICE AND MESSENGER SCREENS CARRY NO YELLOW (Dan, 2026-12-31: "change
// all yellow font to another color"; 2026-12-17: "we don't use yellow anywhere").
// WHY IT BROKE: INVOICE_TONES.warning and the dock pill were an amber typed by
// hand (#D98E04), and Messenger held a dozen more; no test read a colour here.
// Overdue and problems are red, waiting is blue. Files are found by folder and
// name, so a new one is covered the day it lands.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const list = (dir, keep) => readdirSync(new URL(dir, root), { recursive: true })
    .map(f => dir + String(f).replaceAll('\\', '/')).filter(f => /\.(jsx?|tsx?|mjs|css)$/.test(f) && keep(f));
const FILES = [...list('src/components/messenger/', () => true),
    ...list('src/lib/', f => /\/(invoice|statement|accounting)[^/]*$/i.test(f)),
    'src/components/club-arena/DynamicWallet.jsx'];

const code = s => s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1');
function isYellow([r, g, b]) {
    const max = Math.max(r, g, b);
    const d = max - Math.min(r, g, b);
    if (d === 0 || d / max <= 0.28 || max <= 128 || max === b) return false;
    const h = max === r ? 60 * ((g - b) / d) : 60 * ((b - r) / d + 2);
    return h >= 30 && h <= 70;
}
function yellows(source) {
    const found = [];
    for (const m of code(source).matchAll(/(?<!&)#([0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})\b|rgba?\(([^()]*)\)/gi)) {
        const hex = m[1] && (m[1].length < 6 ? m[1].replace(/./g, '$&$&') : m[1]);
        const rgb = hex ? [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16)) : (m[2].match(/[\d.]+/g) || []).slice(0, 3).map(Number);
        if (rgb.length === 3 && isYellow(rgb)) found.push(m[0]);
    }
    for (const m of code(source).matchAll(/(?:color|background|border)[^;:\n]*:\s*['"]?(yellow|gold|goldenrod|amber)\b/gi)) found.push(m[0]);
    return found;
}

test('the check catches the ambers that shipped and lets red and blue through', () => {
    for (const c of ['#D98E04', '#f59e0b', '#FFD700', 'rgba(217, 142, 4, 0.12)']) assert.equal(yellows(`color: ${c};`).length, 1, c);
    for (const c of ['#E41E3F', '#0084FF', '#0866ff', '#31A24C', '#8A8D91']) assert.equal(yellows(`color: ${c};`).length, 0, c);
});

test('no invoice, statement or Messenger file uses yellow', () => {
    assert.ok(FILES.length > 30, 'the screens were found');
    assert.deepEqual(FILES.flatMap(f => yellows(readFileSync(new URL(f, root), 'utf8')).map(c => `${f}: ${c}`)), []);
});

test('overdue is red and unpaid is blue', async () => {
    const { INVOICE_TONES, invoiceStatusDisplay } = await import('../src/lib/invoiceDisplay.mjs');
    assert.equal(INVOICE_TONES[invoiceStatusDisplay({ status: 'overdue' }).tone], '#FF8A93');
    assert.equal(INVOICE_TONES[invoiceStatusDisplay({ status: 'unpaid' }).tone], '#86DAFF');
});
