/**
 * Proves the low chips notice migrations on a throwaway PostgreSQL 17:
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
const migrations = new URL('../supabase/migrations/', import.meta.url);
const migration = ['_low_chips_notice_tables.sql', '_low_chips_notice_functions.sql', '_low_chips_list_works_out_each_player_once.sql']
    .map((name) => fs.readFileSync(new URL(fs.readdirSync(migrations).find((f) => f.endsWith(name)), migrations), 'utf8')).join('\n');

const CLUB = 'c0000000-0000-4000-8000-000000000001';
const id = (n) => `10000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

const FIXTURE = `
CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE SCHEMA smarter_private;
CREATE TABLE clubs(id uuid primary key, name text);
CREATE TABLE profiles(id uuid primary key, username text, phone text, phone_verified boolean, is_horse boolean, player_number text);
CREATE TABLE email_preferences(user_id uuid, unsubscribed_at timestamptz);
CREATE TABLE notifications(user_id uuid, type text, created_at timestamptz);
CREATE TABLE union_clubs(union_id uuid, club_id uuid);
CREATE TABLE club_members(club_id uuid, user_id uuid, role text, chip_balance numeric, is_active boolean, status text, membership_lifecycle_status text, agent_id uuid);
CREATE TABLE table_seats(user_id uuid, stack numeric, left_at timestamptz);
CREATE TABLE chip_ledger(id uuid primary key default gen_random_uuid(), club_id uuid, from_entity_id uuid, from_type text, to_type text, status text, created_at timestamptz);
CREATE TABLE chip_transactions(to_user_id uuid, from_user_id uuid, transaction_type text, amount numeric, metadata jsonb, is_reversed boolean, clawed_back boolean, created_at timestamptz);
CREATE TABLE tournaments(id uuid primary key, status text);
CREATE TABLE tournament_players(tournament_id uuid, user_id uuid, status text, eliminated_at timestamptz);
CREATE TABLE cashout_requests(player_id uuid, status text);
CREATE TABLE tournament_tickets(holder_id uuid, status text);
CREATE TABLE responsible_gaming_limits(user_id uuid, daily_deposit_limit numeric, weekly_deposit_limit numeric, monthly_deposit_limit numeric, daily_loss_limit numeric, self_excluded_until timestamptz, cooling_off_until timestamptz);
CREATE TABLE notification_preferences(user_id uuid, mute_all boolean, marketing_enabled boolean, sms_enabled boolean, quiet_hours_tz text);
CREATE TABLE cert(user_id uuid);
CREATE FUNCTION fn_ca_is_cert_account(uuid) RETURNS boolean LANGUAGE sql STABLE AS 'SELECT EXISTS(SELECT 1 FROM public.cert WHERE user_id=$1)';
CREATE FUNCTION fn_ca_is_fixture_account(uuid) RETURNS boolean LANGUAGE sql STABLE AS 'SELECT false';
CREATE FUNCTION smarter_private.weekly_rakeback_email_destination(u uuid, c uuid, k text) RETURNS text LANGUAGE sql STABLE AS $$SELECT u::text || '@mail.com'$$;
CREATE TABLE smarter_private.promo_campaigns(id uuid, kind text, status text, match_percent numeric, max_bonus numeric, club_id uuid, union_id uuid, created_at timestamptz DEFAULT now());
CREATE TABLE ca_promo_play_through_grants(id uuid primary key default gen_random_uuid(), club_id uuid, user_id uuid, cycle_started_at timestamptz, granted_at timestamptz, closed_at timestamptz);
CREATE SEQUENCE summary_calls;
CREATE TABLE summary(user_id uuid primary key, s jsonb);
CREATE FUNCTION fn_ca_promo_play_through_summary(p_club_id uuid, p_user_id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE AS $$BEGIN PERFORM nextval('public.summary_calls'); RETURN (SELECT x.s FROM public.summary x WHERE x.user_id=p_user_id); END$$;
CREATE TABLE hostphone(phone text, is_on boolean);
CREATE FUNCTION smarter_private.promo_deposit_host(c uuid, m numeric, u uuid, k uuid, r text) RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT jsonb_build_object('on',COALESCE((SELECT is_on FROM public.hostphone),false),'phone',(SELECT phone FROM public.hostphone))$$;
CREATE FUNCTION smarter_private.promo_campaign_verdict(c smarter_private.promo_campaigns, u uuid, k uuid) RETURNS jsonb LANGUAGE sql STABLE AS
 $$SELECT CASE WHEN EXISTS(SELECT 1 FROM public.chip_transactions t WHERE t.to_user_id=u) THEN '{"state":"hidden"}'::jsonb ELSE '{"state":"deposit","max_bonus":250}'::jsonb END$$;
INSERT INTO clubs VALUES('${CLUB}','KINGS CLUB');
INSERT INTO smarter_private.promo_campaigns VALUES(gen_random_uuid(),'deposit_match','live',25,250,'${CLUB}');
CREATE FUNCTION player(u uuid, chips numeric, ago interval, role text DEFAULT 'player', horse boolean DEFAULT false, last_out text DEFAULT 'table_stack') RETURNS void LANGUAGE sql AS $$
 INSERT INTO profiles VALUES(u,'p','3125550100',true,horse,'777');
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
        [16, 'muted', `INSERT INTO notification_preferences VALUES('${id(16)}',true,true,true,null)`],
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
    const choose = (on, v = 'low-chips-v1') => JSON.parse(sql(`SELECT fn_set_player_text_choice('${id(1)}','low_chips',${on},'${v}')`));
    check('a text needs the player to have said yes, for the number they have now', () => {
        assert.equal(one(1).sms_consent, false);
        const yes = choose(true);
        assert.deepEqual([yes.opted_in, yes.wording_version, yes.phone_ending], [true, 'low-chips-v1', '0100']);
        assert.ok(yes.chosen_at);
        assert.equal(one(1).sms_consent, true);
        sql(`UPDATE profiles SET phone='3125550199' WHERE id='${id(1)}'`);
        assert.equal(one(1).sms_consent, false, 'a new number needs a new yes');
        sql(`UPDATE profiles SET phone='3125550100' WHERE id='${id(1)}'`);
        assert.equal(choose(false).opted_in, false);
        assert.equal(one(1).sms_consent, false);
        assert.equal(sql(`SELECT string_agg(opted_in::text||':'||wording_version, ',' ORDER BY id) FROM player_text_choices`), 'true:low-chips-v1,false:low-chips-v1', 'both choices stay on record');
        sql(`UPDATE profiles SET phone_verified=false WHERE id='${id(1)}'`);
        assert.deepEqual(choose(true), { error: 'verify_phone' });
        assert.equal(one(1).phone, null);
        sql(`UPDATE profiles SET phone_verified=true WHERE id='${id(1)}'`);
    });
    check('marketing off or unsubscribed is flagged for email and push', () => {
        sql(`SELECT player('${id(40)}',0,'2 hours'); SELECT player('${id(41)}',0,'2 hours');
             INSERT INTO notification_preferences VALUES('${id(40)}',false,false,true,'America/Denver'); INSERT INTO email_preferences VALUES('${id(41)}',now())`);
        assert.deepEqual([one(40).marketing_off, one(40).timezone, one(41).marketing_off, one(1).marketing_off], [true, 'America/Denver', true, false]);
        sql(`INSERT INTO notifications VALUES('${id(41)}','kings_club_reload_ready',now()-interval '1 day')`);
        assert.deepEqual([one(41).reload_pushed, one(40).reload_pushed], [true, false]);
    });
    check('the host is named only when they published a number and switched it on, agent before club', () => {
        assert.equal(one(1).host_kind, null);
        sql(`INSERT INTO hostphone VALUES('+13125550111',false)`);
        assert.equal(one(1).host_kind, null);
        sql(`UPDATE hostphone SET is_on=true`);
        assert.equal(one(1).host_kind, 'club');
        sql(`SELECT player('${id(98)}',500,'25 hours','agent'); UPDATE club_members SET agent_id='${id(98)}' WHERE user_id='${id(1)}'`);
        assert.equal(one(1).host_kind, 'agent');
    });

    const NEW = { locked: 25, expired_locked: 0, next_unlock_fees: 25, next_unlock_chips: 6.25, fee_target: 100, fee_progress: 0, open_grants: 1, next_expiry_at: '2099-01-03T00:00:00Z' };
    const promo = (n, chips, ago, s = NEW) => sql(`SELECT player('${id(n)}',${chips},'${ago}'); INSERT INTO summary VALUES('${id(n)}','${JSON.stringify(s)}');
        INSERT INTO ca_promo_play_through_grants(club_id,user_id,cycle_started_at,granted_at) VALUES('${CLUB}','${id(n)}','2026-12-01','2026-12-01')`);
    check('a promo unplayed for 7 days is listed with the wallet figures', () => {
        promo(50, 25, '8 days');
        const r = one(50);
        assert.deepEqual([r.stage, r.blocked, r.bonus_percent, r.host_kind], ['promo', null, null, null]);
        assert.deepEqual(r.promo, { locked: 25, next_fees: 25, next_chips: 6.25, fee_target: 100, fee_progress: 0, open_grants: 1, expires_at: '2099-01-03T00:00:00Z' });
    });
    check('the costly promo summary is worked out once a player, however many figures are read', () => {
        // Nine times each took the live list past its 8 seconds and the first send reached nobody.
        sql('ALTER SEQUENCE summary_calls RESTART');
        one(50);
        assert.equal(sql("SELECT nextval('summary_calls') - 1"), '1');
    });
    check('no reminder: played this week, out, low, expired, closed, or a summary without the new fields', () => {
        promo(51, 25, '6 days'); assert.equal(one(51), null);
        promo(52, 0, '8 days'); assert.equal(one(52), null);
        promo(53, 4, '8 days'); assert.equal(one(53), null);
        promo(54, 25, '8 days', { ...NEW, next_expiry_at: '2020-01-01T00:00:00Z' }); assert.equal(one(54), null);
        promo(55, 25, '8 days', { ...NEW, expired_locked: 25 }); assert.equal(one(55), null);
        const { next_unlock_fees: _f, ...oldShape } = NEW;
        promo(56, 25, '8 days', oldShape); assert.equal(one(56), null);
        promo(57, 25, '8 days'); sql(`UPDATE ca_promo_play_through_grants SET closed_at=now() WHERE user_id='${id(57)}'`); assert.equal(one(57), null);
        promo(58, 25, '8 days'); sql(`INSERT INTO table_seats VALUES('${id(58)}',10,null)`); assert.equal(one(58), null);
        promo(59, 25, '6 days'); sql(`UPDATE club_members SET chip_balance=4 WHERE user_id='${id(59)}'`); assert.equal(one(59).stage, 'low', 'the low notice wins');
    });
    check('the reminder keeps every skip', () => {
        promo(60, 25, '8 days'); sql(`INSERT INTO responsible_gaming_limits(user_id,daily_loss_limit) VALUES('${id(60)}',100)`);
        assert.equal(one(60).blocked, 'own_limit');
        promo(61, 25, '8 days'); sql(`INSERT INTO notification_preferences VALUES('${id(61)}',true,true,true,null)`);
        assert.equal(one(61).blocked, 'muted');
    });
    check('one reminder per promo spell, and the caps are shared with out and low', () => {
        assert.equal(claim(50).ok, true);
        assert.equal(claim(50).reason, 'capped');
        sql(`UPDATE low_chip_notices SET created_at=now()-interval '40 days' WHERE user_id='${id(50)}'`);
        assert.equal(claim(50).reason, 'capped', 'the same spell, months later');
        sql(`UPDATE ca_promo_play_through_grants SET closed_at=now() WHERE user_id='${id(50)}';
             INSERT INTO ca_promo_play_through_grants(club_id,user_id,cycle_started_at,granted_at) VALUES('${CLUB}','${id(50)}','2026-12-20','2026-12-20')`);
        assert.equal(one(50).blocked, null, 'a new spell');
        sql(`UPDATE club_members SET chip_balance=0 WHERE user_id='${id(50)}'; UPDATE chip_ledger SET created_at=now()-interval '2 hours' WHERE from_entity_id='${id(50)}'`);
        assert.equal(claim(50).ok, true, 'now out of chips');
        sql(`UPDATE club_members SET chip_balance=25 WHERE user_id='${id(50)}'; UPDATE chip_ledger SET created_at=now()-interval '8 days' WHERE from_entity_id='${id(50)}'`);
        assert.deepEqual(claim(50), { ok: false, reason: 'capped' }, 'an out notice this week holds the reminder');
    });

    // twenty claims at once: one wins
    const racing = (await Promise.all(Array.from({ length: 20 }, () => sqlAsync(claimSql(1))))).map((r) => JSON.parse(r));
    check('twenty claims at the same instant give one notice', () => {
        assert.equal(racing.filter((r) => r.ok).length, 1);
        assert.equal(sql(`SELECT count(*) FROM low_chip_notices WHERE user_id='${id(1)}'`), '1');
    });
    check('the short code opens that notice for 30 days, and nothing else', () => {
        const code = racing.find((r) => r.ok).code;
        assert.match(code, /^[0-9a-f]{12}$/);
        const open = () => JSON.parse(sql(`SELECT COALESCE(fn_low_chips_open('${code}'),'null'::jsonb)`));
        assert.deepEqual(open(), { club_id: CLUB, club_name: 'KINGS CLUB', stage: 'out', player_number: '777', bonus_percent: 25, host: { phone: '+13125550111', kind: 'agent' } });
        sql('UPDATE hostphone SET is_on=false');
        assert.equal(open().host, null, 'a host who switched it off is not given out');
        sql(`UPDATE low_chip_notices SET created_at=now()-interval '31 days'`);
        assert.equal(open(), null);
        sql(`UPDATE low_chip_notices SET created_at=now()`);
        assert.equal(sql(`SELECT fn_low_chips_open('000000000000') IS NULL`), 't');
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
        assert.equal(sql(`SELECT bool_or(has_function_privilege(r,f,'EXECUTE')) OR bool_or(has_table_privilege(r,'low_chip_notices','SELECT')) OR bool_or(has_table_privilege(r,'player_text_choices','SELECT'))
            FROM unnest(ARRAY['anon','authenticated']) r, unnest(ARRAY['fn_low_chips_candidates(uuid)','fn_low_chips_claim(uuid,text,uuid)','fn_low_chips_finish(uuid,jsonb)','fn_low_chips_host(uuid,uuid)','fn_low_chips_open(text)','fn_player_text_choice(uuid,text)','fn_set_player_text_choice(uuid,text,boolean,text)']) f`), 'f');
    });
    for (const c of checks) console.log(`PASS ${c}`);
    console.log(`${checks.length} checks passed`);
} finally {
    if (started) execFileSync(path.join(bin, 'pg_ctl'), ['-D', `${work}/d`, '-m', 'immediate', 'stop'], { stdio: 'pipe' });
    fs.rmSync(work, { recursive: true, force: true });
}
