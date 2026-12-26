/**
 * A FORM KEEPS WHAT YOU TYPED (2026-12-26). `setForm({ ...form, title })` copies
 * the form as it was last drawn. When two fields change before the next draw
 * (autofill, a fast tab, WebKit under load) the second copy has no memory of the
 * first: a host's game was scheduled without the name they had typed. An update
 * that builds on the old value asks React for it: `setForm(old => ({ ...old, title }))`.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const FORMS = [
    'src/components/home-games',
    'src/components/poker-near-me',
    'pages/hub/home-games',
    'pages/hub/commander/home-games',
];

/** Every `setX({ ...x` where `const [x, setX] = useState(`. */
export function staleCopies(source) {
    const found = [];
    for (const [, value, setter] of source.matchAll(/\[\s*(\w+)\s*,\s*(set\w+|nameTemplate)\s*\]\s*=\s*useState\b/g)) {
        for (const hit of source.matchAll(new RegExp(`\\b${setter}\\(\\s*\\{\\s*\\.\\.\\.${value}\\b[^\\n]{0,40}`, 'g'))) found.push(hit[0]);
    }
    return found;
}

test('the finder knows the fault and the fix', () => {
    const state = 'const [form, setForm] = useState({});\n';
    assert.equal(staleCopies(`${state}setForm({ ...form, title: 1 })`).length, 1);
    assert.equal(staleCopies(`${state}setForm(old => ({ ...old, title: 1 }))`).length, 0);
});

test('no Home Games or venue form copies the form it last drew', () => {
    const files = execFileSync('git', ['ls-files', '--', ...FORMS], { cwd: ROOT, encoding: 'utf8' })
        .split('\n').filter((file) => /\.jsx?$/.test(file));
    assert.ok(files.length > 50, 'the forms were found');
    const stale = files.flatMap((file) => staleCopies(readFileSync(`${ROOT}/${file}`, 'utf8')).map((hit) => `${file}: ${hit}`));
    assert.deepEqual(stale, []);
});
