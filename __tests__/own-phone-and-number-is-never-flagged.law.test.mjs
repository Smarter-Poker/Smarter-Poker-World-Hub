/**
 * LAW (Dan, 2027-01-01): a player with their own phone and verified number is never
 * refused because somebody else used the same computer. Reads the NEWEST definition of
 * each door, so a rewrite that drops the rule fails here.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const DIR = join(process.cwd(), 'supabase/migrations');
const files = readdirSync(DIR).filter((f) => f.endsWith('.sql')).sort();
assert.ok(files.length > 100, 'the migrations folder was read');

function newest(name) {
    let body = null;
    for (const f of files) {
        const sql = readFileSync(join(DIR, f), 'utf8');
        const at = sql.search(new RegExp(`CREATE\\s+(OR\\s+REPLACE\\s+)?FUNCTION\\s+public\\.${name}\\s*\\(`, 'i'));
        if (at < 0) continue;
        const quote = /AS\s+(\$\w*\$)/i.exec(sql.slice(at));
        if (!quote) continue;
        const start = at + quote.index + quote[0].length;
        body = { f, text: sql.slice(start, sql.indexOf(quote[1], start)) };
    }
    return body;
}

test('the signup offer never refuses a player with their own phone and number for a shared device', () => {
    const { text, f } = newest('fn_claim_kings_club_ad_offer');
    const rule = text.indexOf('fn_ca_has_own_phone_and_number(p_user_id)');
    assert.ok(rule > 0, `${f} lost the own-phone rule`);
    assert.ok(rule < text.indexOf('IF v_dup_device THEN'), 'the rule runs before the refusal');
    assert.match(text, /duplicate_identity/, 'a duplicate phone or email is still refused');
});

test('free trivia entry counts only devices nobody else uses against such a player', () => {
    const { text, f } = newest('trivia_free_entry_identity_v1');
    assert.match(text, /fn_ca_evidence_devices\(p_user_id\)/, `${f} lost the own-phone rule`);
    assert.match(text, /phone_hash/, 'one free entry per phone number still holds');
});
