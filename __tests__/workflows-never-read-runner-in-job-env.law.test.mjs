// 2026-12-18: the live news check put `${{ runner.temp }}` in a job's env. GitHub has no `runner`
// context there, so it rejected the file and the check never ran, with no failing check to see.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const dir = new URL('../.github/workflows/', import.meta.url);

/** Expressions using `runner` in a workflow-level or job-level env block. */
export function badEnvLines(yaml) {
    const bad = [];
    let envIndent = null;
    for (const line of yaml.split('\n')) {
        if (!line.trim() || line.trim().startsWith('#')) continue;
        const indent = line.search(/\S/);
        if (envIndent !== null && indent <= envIndent) envIndent = null;
        if (envIndent !== null && /\$\{\{[^}]*\brunner\./.test(line)) bad.push(line.trim());
        if (/^( {0}| {4})env:\s*$/.test(line)) envIndent = indent;
    }
    return bad;
}

test('the scan finds the mistake and allows a step env', () => {
    assert.equal(badEnvLines('jobs:\n  a:\n    env:\n      R: ${{ runner.temp }}/x\n    steps:\n').length, 1);
    assert.equal(badEnvLines('jobs:\n  a:\n    steps:\n      - run: x\n        env:\n          R: ${{ runner.temp }}/x\n').length, 0);
});

test('no workflow reads runner where GitHub does not provide it', () => {
    const bad = readdirSync(dir).filter((f) => /\.ya?ml$/.test(f))
        .flatMap((f) => badEnvLines(readFileSync(new URL(f, dir), 'utf8')).map((l) => `${f}: ${l}`));
    assert.deepEqual(bad, []);
});
