/**
 * LAW: A HOOK THAT SAYS #!/bin/sh USES ONLY sh (2026-12-26).
 *
 * #4862 added `${NAME// /}` to .husky/pre-push. On a Mac /bin/sh is bash and it runs;
 * on Linux /bin/sh is dash and it stops with "Bad substitution", after every check has
 * passed, so nobody on Linux could push a branch at all. `sh -n` does not see it: dash
 * only fails when it reaches the line.
 */
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const dir = fileURLToPath(new URL('../.husky/', import.meta.url));
const BASH_ONLY = [
    [/\$\{[A-Za-z_]\w*(?:\/|\^|,|:\d|@)/, '${name/a/b}, ${name^}, ${name:0}'],
    [/(?:^|[\s;&|])\[\[\s/, '[[ ]]'],
    [/<<</, '<<<'],
    [/[<>]\(/, 'process substitution'],
    [/^\s*(?:declare|local -\w|function\s+\w+)\b/, 'declare, function'],
    [/\b\w+=\(/, 'arrays'],
];
const bashIn = (src) => src.split('\n').flatMap((line, i) => (/^\s*#/.test(line) ? [] : BASH_ONLY.filter(([re]) => re.test(line)).map(([, what]) => `${i + 1}: ${what}`)));

test('every sh hook is free of bash-only syntax', () => {
    const hooks = readdirSync(dir, { withFileTypes: true }).filter((e) => e.isFile() && !e.name.startsWith('.')).map((e) => e.name);
    assert.ok(hooks.length >= 2, `found only ${hooks.join(', ')}`);
    assert.ok(hooks.includes('pre-push') && hooks.includes('pre-commit'), hooks.join(', '));
    const bad = [];
    for (const name of hooks) {
        const src = readFileSync(path.join(dir, name), 'utf8');
        if (/^#!.*\bbash\b/.test(src)) continue;
        bad.push(...bashIn(src).map((x) => `.husky/${name}:${x}`));
    }
    assert.deepEqual(bad, []);
});

test('the check sees the line that stopped every push', () => {
    assert.equal(bashIn('if [ -n "${SENSITIVE_PATHS// /}" ]; then').length, 1);
    assert.deepEqual(bashIn('X="${A% }"; Y="${B:-c}"; [ -n "$X" ]'), []);
});
