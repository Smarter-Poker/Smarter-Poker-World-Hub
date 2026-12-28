/**
 * Owner, 2026-10-21: horse hand-recap text posts are removed permanently. The
 * publisher writes nothing and the table refuses such a post from any path. A later
 * migration that redefines either must keep that (2026-12-28; this replaces the
 * suite that went on qualifying the removed publisher).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

const DIR = new URL('../supabase/migrations/', import.meta.url);
const newest = (name) => {
    const define = new RegExp(`CREATE (?:OR REPLACE )?FUNCTION (?:public\\.)?${name}\\b[\\s\\S]*?AS (\\$\\w*\\$)([\\s\\S]*?)\\1`, 'i');
    const bodies = readdirSync(DIR).filter((file) => file.endsWith('.sql')).sort()
        .map((file) => readFileSync(new URL(file, DIR), 'utf8').match(define)?.[2]).filter(Boolean);
    assert.ok(bodies.length, `${name} is defined`);
    return bodies.at(-1);
};

test('the publisher writes nothing', () => {
    const body = newest('publish_horse_grounded_hand');
    assert.doesNotMatch(body, /\b(?:insert|update|delete|perform)\b/i);
    assert.match(body, /SELECT NULL::uuid, false, 'source_used'/);
});

test('the table refuses a horse hand-recap post', () => {
    const body = newest('fn_block_horse_hand_recap_posts');
    assert.match(body, /horse_grounded_hand_v1[\s\S]*RETURN NULL/);
    const dropped = readdirSync(DIR).filter((file) => file.endsWith('.sql') && file > '20261022004840' && /DROP TRIGGER[^;]*trg_block_horse_hand_recap_posts/i.test(readFileSync(new URL(file, DIR), 'utf8')));
    assert.deepEqual(dropped, []);
});
