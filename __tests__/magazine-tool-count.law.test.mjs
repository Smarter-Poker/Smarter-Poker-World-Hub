/**
 * MAGAZINE TOOL COUNT LAW (2026-12-25)
 *
 * Root cause: the magazine typed its free tool count into its copy by hand,
 * so the December draft said 42 while the site had 52. The count now lives
 * in one constant, and this law ties that constant to the tools page itself.
 *
 *   TC1: MAGAZINE_FREE_TOOL_COUNT equals the tools listed on /tools.
 *   TC2: no magazine source types a tool count by hand.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAGAZINE_FREE_TOOL_COUNT } from '../src/lib/magazine/magazineSchema.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('TC1: the magazine tool count is the tools page count', () => {
    const page = fs.readFileSync(path.join(root, 'pages/tools/index.js'), 'utf8');
    const start = page.indexOf('const INTERACTIVE_TOOLS = [');
    const end = page.indexOf('\n];', start);
    assert.ok(start >= 0 && end > start, 'the tools list is found');
    const listed = (page.slice(start, end).match(/^\s+href:\s*'\/tools\//gm) || []).length;
    assert.equal(MAGAZINE_FREE_TOOL_COUNT, listed, `the magazine says ${MAGAZINE_FREE_TOOL_COUNT} tools, /tools lists ${listed}`);
});

test('TC2: no magazine source types a tool count by hand', () => {
    const dirs = ['src/lib/magazine', 'src/components/magazine'];
    const handTyped = /\b\d{2,3}\s+Free\s+(?:Pro\s+)?(?:Poker\s+)?(?:Tools|Utilities|Calculators)\b/i;
    for (const dir of dirs) {
        const abs = path.join(root, dir);
        for (const f of fs.readdirSync(abs).filter((n) => /\.(mjs|js|jsx)$/.test(n))) {
            const src = fs.readFileSync(path.join(abs, f), 'utf8');
            assert.doesNotMatch(src, handTyped, `${dir}/${f} types a tool count; use MAGAZINE_FREE_TOOL_COUNT`);
        }
    }
});
