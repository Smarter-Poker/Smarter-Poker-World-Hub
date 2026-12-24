/**
 * Proves 20261224203247_low_chips_notice.sql on a throwaway PostgreSQL 17:
 * both stages, every exclusion, the caps, and two claims at the same instant.
 * Usage: TMPDIR=<scratch> node scripts/qualify-low-chips-pg17.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';

const bin = [process.env.PG17_BIN, '/opt/homebrew/opt/postgresql@17/bin', '/usr/lib/postgresql/17/bin'].filter(Boolean).find((d) => fs.existsSync(path.join(d, 'initdb')));
assert.ok(bin, 'PostgreSQL 17 binaries required');
const work = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'lowchips-'));
const port = String(55000 + (process.pid % 5000));
const args = ['-h', '127.0.0.1', '-p', port, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-XqAt', '-c'];
// macOS refuses to start the server without a locale.
const env = { ...process.env, LC_ALL: 'C', PGOPTIONS: '-c client_min_messages=warning' };
const sql = (q) => execFileSync(path.join(bin, 'psql'), [...args, q], { encoding: 'utf8', env }).trim();
const sqlAsync = async (q) => (await promisify(execFile)(path.join(bin, 'psql'), [...args, q], { encoding: 'utf8', env })).stdout.trim();
const migration = fs.readFileSync(new URL('../supabase/migrations/20261224203247_low_chips_notice.sql', import.meta.url), 'utf8');

const CLUB = 'c0000000-0000-4000-8000-000000000001';
const id = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const FIXTURE = `
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA smarter_private;
CREATE TABLE clubs(id uuid primary key, name text);
CREATE TABLE profiles(id uuid primary key, username text, phone text, phone_verified boolean, is_horse boolean);
CREATE TABLE club_members(club_id uuid, user_id uuid, role text, chip_balance numeric, is_active boolean, status text, membership_lifecycle_status text);
CREATE TABLE table_seats(user_id uuid, stack numeric, left_at timestamptz);
CREATE TABLE chip_ledger(id uuid primary key default gen_random_uuid(), club_id uuid, from_entity_id uuid, from_type text, to_type text, status text, created_at timestamptz);
CREATE TABLE chip_transactions(to_user_id uuid, from_user_id uuid, transaction_type text, amount numeric, metadata jsonb, is_reversed boolean, clawed_back boolean, created_at timestamptz);
CREATE TABLE tournaments(id uuid primary key, status text);
CREATE TABLE tournament_players(tournament_id uuid, user_id uuid, status text, eliminated_at timestamptz);
CREATE TABLE cashout_requests(player_id uuid, status text);
CREATE TABLE tournament_tickets(holder_id uuid, status text);
CREATE TABLE responsible_gaming_limits(user_id uuid, daily_deposit_limit numeric, weekly_deposit_limit numeric, monthly_deposit_limit numeric, daily_loss_limit numeric, self_excluded_until timestamptz, cooling_off_until timestamptz);
CREATE TABLE notification_preferences(user_id uuid, mute_all boolean, marketing_enabled boolean, sms_enabled boolean, quiet_hours_tz text);
CREATE TABLE player_profile_survey(user_id uuid, sms_opt_in boolean);
CREATE TABLE cert(user_id uuid);
CREATE FUNCTION fn_ca_is_cert_account(uuid) RETURNS boolean LANGUAGE sql STABLE AS 'SELECT EXISTS(SELECT 1 FROM public.cert WHERE user_id=$1)';
CREATE FUNCTION fn_ca_is_fixture_account(uuid) RETURNS boolean LANGUAGE sql STABLE AS 'SELECT false';
CREATE FUNCTION smarter_private.weekly_rakeback_email_destination(u uuid, c uuid, k text) RETURNS text LANGUAGE sql STABLE AS $$SELECT u::text || '@mail.com'$$;
CREATE TABLE smarter_private.promo_campaigns(id uuid, kind text, status text, match_percent numeric);
CREATE FUNCTION smarter_private.promo_campaign_verdict(c smarter_private.promo_campaigns, u uuid, k uuid) RETURNS jsonb LANGUAGE sql STABLE AS
 $$SELECT CASE WHEN EXISTS(SELECT 1 FROM public.chip_transactions t WHERE t.to_user_id=u) THEN '{"state":"hidden"}'::jsonb ELSE '{"state":"deposit","max_bonus":250}'::jsonb END$$;
INSERT INTO clubs VALUES('${CLUB}','KINGS CLUB');
INSERT INTO smarter_private.promo_campaigns VALUES(gen_random_uuid(),'deposit_match','live',25);
CREATE FUNCTION player(u uuid, chips numeric, ago interval, role text DEFAULT 'player', horse boolean DEFAULT false, last_out text DEFAULT 'table_stack') RETURNS void LANGUAGE sql AS $$
 INSERT INTO profiles VALUES(u,'p','3125550100',true,horse);
 INSERT INTO club_members VALUES('${CLUB}',u,role,chips,true,'active','active');
 INSERT INTO chip_ledger(club_id,from_entity_id,from_type,to_type,status,created_at) VALUES('${CLUB}',u,'player_wallet',last_out,'posted',now()-ago);$$;
`;

const checks = [];
const check = (name, fn) => { fn(); checks.push(name); };
const one = (n) => JSON.parse(sql(`SELECT COALESCE((SELECT to_jsonb(c) FROM fn_low_chips_candidates('${id(n)}') c),'null'::jsonb)`));
const claimSql = (n) => `SELECT fn_low_chips_claim(c.user_id,c.stage,c.bust_key) FROM fn_low_chips_candidates('${id(n)}') c`;
const claim = (n) => JSON.parse(sql(claimSql(n)));

let started = false;
try {
    execFileSync(path.join(bin, 'initdb'), ['-D', `${work}/d`, '-A', 'trust', '-U', 'postgres'], { stdio: 'pipe', env });
    execFileSync(path.join(bin, 'pg_ctl'), ['-D', `${work}/d`, '-l', `${work}/log`, '-o', `-h 127.0.0.1 -k '' -p ${port}`, '-w', 'start'], { stdio: 'ignore', env });
    started = true;
    sql(FIXTURE);
    sql(migration);

    // stage, by player number
    sql(`SELECT player('${id(1)}',0,'2 hours'); SELECT player('${id(2)}',4.99,'25 hours'); SELECT player('${id(3)}',5,'25 hours');
         SELECT player('${id(4)}',19,'25 hours'); SELECT player('${id(5)}',20,'25 hours');
         INSERT INTO chip_transactions SELECT u,'${id(99)}','agent_wallet_send',200,'{}',false,false,now()-interval '3 days' FROM unnest(ARRAY['${id(4)}','${id(5)}']::uuid[]) u;`);
    check('nothing anywhere is OUT, with the bonus when never deposited', () => {
        const r = one(1);
        assert.deepEqual([r.stage, r.blocked, r.bonus_percent, r.bonus_max, r.club_name], ['out', null, 25, 250, 'KINGS CLUB']);
    });
    check('4.99 is LOW and 5 is not', () => { assert.equal(one(2).stage, 'low'); assert.equal(one(3), null); });
    check('under 10 percent of the last deposit is LOW, exactly 10 is not, and a depositor is not offered a first deposit', () => {
        const r = one(4);
        assert.deepEqual([r.stage, r.blocked, r.bonus_percent], ['low', null, null]);
        assert.equal(one(5), null);
    });

    // exclusions: each is an OUT player with one thing true
    const blocks = [
        [10, 'test_account', `INSERT INTO cert VALUES('${id(10)}')`],
        [11, 'self_excluded', `INSERT INTO responsible_gaming_limits(user_id,self_excluded_until) VALUES('${id(11)}',now()+interval '1 day')`],
        [12, 'self_excluded', `INSERT INTO responsible_gaming_limits(user_id,cooling_off_until) VALUES('${id(12)}',now()+interval '1 day')`],
        [13, 'own_limit', `INSERT INTO responsible_gaming_limits(user_id,weekly_deposit_limit) VALUES('${id(13)}',100)`],
        [14, 'own_limit', `INSERT INTO responsible_gaming_limits(user_id,daily_loss_limit) VALUES('${id(14)}',100)`],
        [15, 'marketing_off', `INSERT INTO notification_preferences VALUES('${id(15)}',false,false,true,null)`],
        [16, 'marketing_off', `INSERT INTO notification_preferences VALUES('${id(16)}',true,true,true,null)`],
        [17, 'in_tournament', `INSERT INTO tournaments VALUES('${id(17)}','RUNNING'); INSERT INTO tournament_players VALUES('${id(17)}','${id(17)}','playing',null)`],
        [18, 'cashout_pending', `INSERT INTO cashout_requests VALUES('${id(18)}','pending')`],
        [19, 'holds_ticket', `INSERT INTO tournament_tickets VALUES('${id(19)}','issued')`],
        [20, 'not_a_player_here', `UPDATE club_members SET role='agent' WHERE user_id='${id(20)}'`],
        [21, 'still_playing', `INSERT INTO table_seats VALUES('${id(21)}',0,now()-interval '10 minutes')`],
    ];
    for (const [n, reason, extra] of blocks) {
        sql(`SELECT player('${id(n)}',0,'2 hours'); ${extra}`);
        check(`${reason}: ${extra.slice(12, 60)}`, () => {
            assert.equal(one(n).blocked, reason);
            assert.deepEqual(claim(n), { ok: false, reason });
        });
    }
    sql(`SELECT player('${id(30)}',0,'2 hours','player',true); SELECT player('${id(31)}',0,'2 hours','player',false,'club_treasury');
         SELECT player('${id(32)}',0,'8 days'); SELECT player('${id(33)}',0,'2 hours'); INSERT INTO table_seats VALUES('${id(33)}',40,null);
         SELECT player('${id(34)}',3,'2 hours');`);
    check('a horse, a player who cashed out, a bust over a week old and a seated stack are not listed', () => {
        for (const n of [30, 31, 32, 33]) assert.equal(one(n), null, String(n));
    });
    check('LOW waits a day after play', () => assert.equal(one(34).blocked, 'still_playing'));
    check('texts need the survey opt-in and an unmuted phone', () => {
        assert.equal(one(1).sms_consent, false);
        sql(`INSERT INTO player_profile_survey VALUES('${id(1)}',true); INSERT INTO notification_preferences VALUES('${id(1)}',false,true,false,'America/Denver')`);
        const r = one(1);
        assert.deepEqual([r.sms_consent, r.sms_enabled, r.timezone], [true, false, 'America/Denver']);
        sql(`UPDATE profiles SET phone_verified=false WHERE id='${id(1)}'`);
        assert.equal(one(1).phone, null);
    });

    // twenty claims at once: one wins
    const racing = (await Promise.all(Array.from({ length: 20 }, () => sqlAsync(claimSql(1))))).map((r) => JSON.parse(r));
    check('twenty claims at the same instant give one notice', () => {
        assert.equal(racing.filter((r) => r.ok).length, 1);
        assert.equal(sql(`SELECT count(*) FROM low_chip_notices WHERE user_id='${id(1)}'`), '1');
    });
    const replay = (days) => sql(`UPDATE low_chip_notices SET created_at=created_at-interval '${days} days' WHERE user_id='${id(1)}';
        INSERT INTO chip_ledger(club_id,from_entity_id,from_type,to_type,status,created_at) VALUES('${CLUB}','${id(1)}','player_wallet','table_stack','posted',now()-interval '90 minutes')`);
    check('the same bust never sends again, even after the week', () => {
        sql(`UPDATE low_chip_notices SET created_at=now()-interval '40 days' WHERE user_id='${id(1)}'`);
        assert.equal(claim(1).reason, 'capped');
        sql(`UPDATE low_chip_notices SET created_at=now() WHERE user_id='${id(1)}'`);
    });
    check('a new bust inside 7 days is capped, after 7 days it sends, and a third in 30 days is capped', () => {
        replay(3); assert.equal(claim(1).reason, 'capped');
        replay(5); assert.equal(claim(1).ok, true);
        replay(8); assert.equal(claim(1).reason, 'capped');
        replay(20); assert.equal(claim(1).ok, true);
    });
    check('chips that arrive after the list was read stop the claim', () => {
        const r = one(2);
        sql(`UPDATE club_members SET chip_balance=500 WHERE user_id='${id(2)}'`);
        assert.deepEqual(JSON.parse(sql(`SELECT fn_low_chips_claim('${id(2)}','low','${r.bust_key}')`)), { ok: false, reason: 'changed' });
    });
    check('players cannot read or call any of it', () => {
        assert.equal(sql(`SELECT bool_or(has_function_privilege(r,f,'EXECUTE')) OR bool_or(has_table_privilege(r,'low_chip_notices','SELECT'))
            FROM unnest(ARRAY['anon','authenticated']) r, unnest(ARRAY['fn_low_chips_candidates(uuid)','fn_low_chips_claim(uuid,text,uuid)','fn_low_chips_finish(uuid,jsonb)']) f`), 'f');
    });
    for (const c of checks) console.log(`PASS ${c}`);
    console.log(`${checks.length} checks passed`);
} finally {
    if (started) execFileSync(path.join(bin, 'pg_ctl'), ['-D', `${work}/d`, '-m', 'immediate', 'stop'], { stdio: 'pipe' });
    fs.rmSync(work, { recursive: true, force: true });
}
