// AN EMAIL IS MATCHED EXACTLY (CLAUDE.md 10.86). `_`, `%` and `*` are legal in an
// address and mean "anything" to a database search for one.
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { exactEmailPattern } from '../src/lib/security/exactEmailPattern.mjs';

const root = fileURLToPath(new URL('..', import.meta.url));

// What the database does with the pattern: PostgREST reads `*` as `%`, then ILIKE.
function finds(pattern, stored) {
    let regex = '';
    const like = pattern.replaceAll('*', '%');
    for (let i = 0; i < like.length; i += 1) {
        const c = like[i];
        if (c === '\\') { i += 1; regex += like[i].replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'); }
        else if (c === '%') regex += '.*';
        else if (c === '_') regex += '.';
        else regex += c.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&');
    }
    return new RegExp(`^${regex}$`, 'i').test(stored);
}

test('an address finds itself in any case, and nobody else', () => {
    const others = ['johnadoe@example.com', 'someone@example.com', 'a@b.co', 'victim@example.com'];
    for (const email of ['john_doe@example.com', 'plain@example.com', 'a%b@example.com', 'back\\slash@example.com']) {
        assert.ok(finds(exactEmailPattern(` ${email} `), email.toUpperCase()), email);
    }
    for (const email of ['john_doe@example.com', '%@example.com', '*@example.com', 'vict*m@example.com', 'vict_m@example.com', '*', '%']) {
        for (const other of others) assert.equal(finds(exactEmailPattern(email), other), false, `${email} found ${other}`);
    }
    // The stand-in above does show the fault when nothing is escaped.
    assert.ok(finds('john_doe@example.com', 'johnadoe@example.com'));
    assert.ok(finds('*@example.com', 'someone@example.com'));
    assert.equal(exactEmailPattern(null), '');
});

test('every lookup by email uses it', () => {
    // Staff searches that look for part of an address on purpose.
    const partial = new Set(['pages/api/admin/check-notification-actors.js', 'pages/api/news/operations.js']);
    const bad = [];
    let seen = 0;
    const walk = (dir) => {
        for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
            const path = `${dir}/${entry.name}`;
            if (entry.isDirectory()) { if (entry.name !== 'node_modules') walk(path); continue; }
            if (!/\.(?:m?js|jsx|tsx?)$/.test(entry.name) || partial.has(path)) continue;
            for (const [call] of readFileSync(join(root, path), 'utf8').matchAll(/\.ilike\(\s*['"`]\w*email\w*['"`]\s*,[^\n]*/gi)) {
                seen += 1;
                if (!/,\s*exactEmailPattern\(/.test(call)) bad.push(`${path}: ${call.trim()}`);
            }
        }
    };
    for (const dir of ['pages', 'src', 'lib']) walk(dir);
    assert.ok(seen >= 18, `the scan sees the known lookups, found ${seen}`);
    assert.deepEqual(bad, [], 'use exactEmailPattern() from src/lib/security/exactEmailPattern.mjs');
});
