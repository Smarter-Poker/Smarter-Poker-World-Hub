/**
 * LAW: the profile seed and heal functions never grant VIP, and no VIP promo
 * code is live (database half of "VIP is only ever bought").
 *
 * Dan, 2026-12-17 22:46 CT: "$1 VIP ONLY COVERS EVERYTHING". Until migration
 * 20261218045322, initialize_player_profile and heal_auth_integrity created
 * profiles with a free 30-day VIP, and the active, unlimited
 * WELCOME_BACK_3WK_202611 code granted 30 days of VIP to anyone who typed it.
 * The app half is __tests__/vip-is-only-ever-bought.law.test.mjs.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');

test('law: migration 20261218045322 removes the free 30-day VIP from profile creation and retires VIP promo codes', () => {
    const dir = 'supabase/migrations';
    const file = fs.readdirSync(path.join(ROOT, dir)).find((f) => f.startsWith('20261218045322_'));
    assert.ok(file, 'the migration that removed free VIP from initialize_player_profile / heal_auth_integrity must exist');
    const sql = read(`${dir}/${file}`);
    const body = (fn) => {
        const start = sql.indexOf(`CREATE OR REPLACE FUNCTION public.${fn}(`);
        assert.ok(start > 0, `${fn} must be replaced`);
        return sql.slice(start, sql.indexOf('$function$;', start));
    };
    for (const fn of ['initialize_player_profile', 'heal_auth_integrity']) {
        const b = body(fn);
        assert.doesNotMatch(b, /INTERVAL\s*'30 days'/i, `${fn} must not date a free VIP term`);
        assert.doesNotMatch(b, /is_vip\s*=/i, `${fn} must not set is_vip on an existing profile`);
        assert.doesNotMatch(b, /vip_expires_at\s*=/i, `${fn} must not set vip_expires_at on an existing profile`);
    }
    assert.match(sql, /post-apply failed: % active promo codes still grant VIP/);
    assert.match(sql, /post-apply failed: a profile''s VIP changed inside this migration/);
});

test('law: the database refuses an active VIP promo code, with the same reward types the app refuses', async () => {
    const dir = 'supabase/migrations';
    const file = fs.readdirSync(path.join(ROOT, dir)).find((f) => f.startsWith('20261218045322_'));
    const sql = read(`${dir}/${file}`);
    const m = sql.match(/ADD CONSTRAINT promo_codes_never_an_active_vip_reward\s+CHECK \(NOT \(is_active AND reward_type IN \(([^)]*)\)\)\)/);
    assert.ok(m, 'promo_codes must carry CHECK promo_codes_never_an_active_vip_reward');
    const dbTypes = [...m[1].matchAll(/'([^']+)'/g)].map((x) => x[1]).sort();
    const { VIP_PROMO_REWARD_TYPES } = await import('../src/lib/promo/promoRedemption.js');
    assert.deepEqual(dbTypes, [...VIP_PROMO_REWARD_TYPES].sort(),
        'the database constraint and VIP_PROMO_REWARD_TYPES must list the same VIP reward types; change both together');
});
