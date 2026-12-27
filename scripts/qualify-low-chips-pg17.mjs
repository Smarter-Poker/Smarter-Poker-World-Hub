/**
 * Proves the low chips notice migrations on a throwaway PostgreSQL 17:
 * every stage, every exclusion, the caps, the one promotional message a day across
 * all senders, the results figures, the table a link opens, two claims at the same
 * instant, and that the store's own rules accept and close the alerts.
 * Usage: TMPDIR=<scratch> node scripts/qualify-low-chips-pg17.mjs
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import net from 'node:net';
import path from 'node:path';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
import { funnelHealthEvents, withLowChipsHealth } from '../src/lib/acquisition/funnelHealthAlerts.mjs';

const bin = [process.env.PG17_BIN, '/opt/homebrew/opt/postgresql@17/bin', '/usr/lib/postgresql/17/bin'].filter(Boolean).find((d) => fs.existsSync(path.join(d, 'initdb')));
assert.ok(bin, 'PostgreSQL 17 binaries required');
const work = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'lowchips-'));
// Ask the system for a free port, as every other PostgreSQL suite does. One guessed from the process number
// can already belong to a suite running beside this one, and then the server never starts.
const probe = net.createServer();
await new Promise((ready, reject) => { probe.once('error', reject); probe.listen(0, '127.0.0.1', ready); });
const port = String(probe.address().port);
await new Promise((closed) => probe.close(closed));
const args = ['-h', '127.0.0.1', '-p', port, '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-XqAt', '-c'];
// macOS refuses to start the server without a locale.
const env = { ...process.env, LC_ALL: 'C', PGOPTIONS: '-c client_min_messages=warning' };
const sql = (q) => execFileSync(path.join(bin, 'psql'), [...args, q], { encoding: 'utf8', env }).trim();
const sqlAsync = async (q) => (await promisify(execFile)(path.join(bin, 'psql'), [...args, q], { encoding: 'utf8', env })).stdout.trim();
const migrations = new URL('../supabase/migrations/', import.meta.url);
const migration = ['_low_chips_notice_tables.sql', '_low_chips_notice_functions.sql', '_low_chips_list_works_out_each_player_once.sql',
    '_promo_messages_one_a_day_table.sql', '_day_one_notice_and_one_promo_message_a_day.sql',
    '_a_news_text_never_takes_the_day_and_two_texts_a_month_is_cou.sql']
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
CREATE TABLE table_seats(user_id uuid, stack numeric, left_at timestamptz, table_id uuid);
CREATE TABLE cash_games(id uuid primary key, enabled boolean DEFAULT true, lightning_enabled boolean DEFAULT false, cluster_mode text DEFAULT 'must_move');
CREATE TABLE tables(id uuid primary key, club_id uuid, union_id uuid, tournament_id uuid, cluster_id uuid, status text DEFAULT 'waiting', lifecycle text DEFAULT 'live', role text DEFAULT 'main', game_variant text DEFAULT 'nlh', big_blind numeric, min_buy_in numeric, max_players int DEFAULT 9, is_deleted boolean, is_template boolean, is_private boolean, is_vip_only boolean, buy_in_authorization boolean, career_percent_min int, terminal_closed_at timestamptz, dealing_halted_at timestamptz);
CREATE FUNCTION fn_cash_game_open_seats(p uuid) RETURNS integer LANGUAGE sql STABLE AS 'SELECT t.max_players - (SELECT count(*) FROM public.table_seats s WHERE s.table_id = t.id AND s.left_at IS NULL)::int FROM public.tables t WHERE t.id = p';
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
CREATE TABLE smarter_private.promo_campaigns(id uuid, kind text, status text, match_percent numeric, max_bonus numeric, club_id uuid, union_id uuid, created_at timestamptz DEFAULT now(), min_deposit numeric DEFAULT 1);
CREATE TABLE ca_promo_play_through_grants(id uuid primary key default gen_random_uuid(), club_id uuid, user_id uuid, cycle_started_at timestamptz, granted_at timestamptz, closed_at timestamptz, remaining numeric, expires_at timestamptz);
CREATE SEQUENCE summary_calls;
CREATE TABLE summary(user_id uuid primary key, s jsonb);
CREATE FUNCTION fn_ca_promo_play_through_summary(p_club_id uuid, p_user_id uuid) RETURNS jsonb LANGUAGE plpgsql STABLE AS $$BEGIN PERFORM nextval('public.summary_calls'); RETURN (SELECT x.s FROM public.summary x WHERE x.user_id=p_user_id); END$$;
CREATE TABLE hostphone(phone text, is_on boolean);
CREATE FUNCTION smarter_private.promo_deposit_host(c uuid, m numeric, u uuid, k uuid, r text) RETURNS jsonb LANGUAGE sql STABLE AS $$SELECT jsonb_build_object('on',COALESCE((SELECT is_on FROM public.hostphone),false),'phone',(SELECT phone FROM public.hostphone))$$;
CREATE FUNCTION smarter_private.promo_campaign_verdict(c smarter_private.promo_campaigns, u uuid, k uuid) RETURNS jsonb LANGUAGE sql STABLE AS
 $$SELECT CASE WHEN EXISTS(SELECT 1 FROM public.chip_transactions t WHERE t.to_user_id=u) THEN '{"state":"hidden"}'::jsonb ELSE '{"state":"deposit","max_bonus":250}'::jsonb END$$;
CREATE FUNCTION smarter_private.promo_deposits(p_user uuid) RETURNS TABLE(id uuid, club_id uuid, amount numeric, returned numeric, created_at timestamptz, transaction_type text, reversible_until timestamptz) LANGUAGE sql STABLE AS
 $$SELECT gen_random_uuid(), NULL::uuid, t.amount, 0::numeric, t.created_at, t.transaction_type, NULL::timestamptz FROM public.chip_transactions t WHERE t.to_user_id = p_user AND t.transaction_type IN ('agent_wallet_send','club_bank_send') AND t.is_reversed IS NOT TRUE$$;
INSERT INTO clubs VALUES('${CLUB}','KINGS CLUB');
INSERT INTO smarter_private.promo_campaigns VALUES(gen_random_uuid(),'deposit_match','live',25,250,'${CLUB}');
CREATE FUNCTION player(u uuid, chips numeric, ago interval, role text DEFAULT 'player', horse boolean DEFAULT false, last_out text DEFAULT 'table_stack') RETURNS void LANGUAGE sql AS $$
 INSERT INTO profiles VALUES(u,'p','3125550100',true,horse,'777');
 INSERT INTO club_members VALUES('${CLUB}',u,role,chips,true,'active','active');
 INSERT INTO chip_ledger(club_id,from_entity_id,from_type,to_type,status,created_at) VALUES('${CLUB}',u,'player_wallet',last_out,'posted',now()-ago);$$;
CREATE FUNCTION newcomer(u uuid, promo numeric, chips numeric, ago interval, role text DEFAULT 'player', horse boolean DEFAULT false) RETURNS void LANGUAGE sql AS $$
 INSERT INTO profiles VALUES(u,'new','3125550100',true,horse,'778');
 INSERT INTO club_members VALUES('${CLUB}',u,role,chips,true,'active','active');
 INSERT INTO ca_promo_play_through_grants(club_id,user_id,cycle_started_at,granted_at,remaining,expires_at) VALUES('${CLUB}',u,now()-ago,now()-ago,promo,now()-ago+interval '30 days');$$;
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
    // FIRST_PLAY
    const first = (n) => JSON.parse(sql(`SELECT COALESCE((SELECT to_jsonb(c) FROM fn_first_play_candidates('${id(n)}') c),'null'::jsonb)`));
    const claimFirstSql = (n) => `SELECT fn_low_chips_claim(c.user_id,c.stage,c.bust_key) FROM fn_first_play_candidates('${id(n)}') c`;
    const newcomer = (n, promoChips, chips, ago, extra = '') => sql(`SELECT newcomer('${id(n)}',${promoChips},${chips},'${ago}'); ${extra}`);
    check('promo chips and never a buy-in: listed from 3 hours to 72 hours, with the exact chips and the end date', () => {
        newcomer(200, 25, 25, '4 hours'); newcomer(201, 25, 25, '2 hours'); newcomer(202, 25, 25, '71 hours'); newcomer(203, 10.62, 35.62, '5 hours'); newcomer(204, 25, 24.5, '5 hours');
        const r = first(200);
        assert.deepEqual([r.stage, r.chips, r.blocked, r.club_name, r.promo.locked, r.bonus_percent, r.host_kind], ['first_play', 25, null, 'KINGS CLUB', 25, null, null]);
        assert.ok(r.promo.expires_at);
        assert.equal(first(201), null, 'too soon');
        assert.equal(first(202).blocked, null);
        assert.equal(first(203).chips, 10.62, 'the promo chips, not the whole wallet');
        assert.equal(first(204).chips, 24.5, 'never more than the wallet holds');
    });
    check('not listed: under 5 chips, bought in once, seated, expired, closed, or a horse', () => {
        newcomer(210, 4.99, 100, '5 hours');
        newcomer(211, 25, 25, '5 hours', `INSERT INTO chip_ledger(club_id,from_entity_id,from_type,to_type,status,created_at) VALUES('${CLUB}','${id(211)}','player_wallet','prize_liability','posted',now()-interval '90 days')`);
        newcomer(212, 25, 25, '5 hours', `INSERT INTO table_seats VALUES('${id(212)}',0,null)`);
        newcomer(213, 25, 25, '5 hours', `UPDATE ca_promo_play_through_grants SET expires_at=now()-interval '1 minute' WHERE user_id='${id(213)}'`);
        newcomer(214, 25, 25, '5 hours', `UPDATE ca_promo_play_through_grants SET closed_at=now() WHERE user_id='${id(214)}'`);
        sql(`SELECT newcomer('${id(215)}',25,25,'5 hours','player',true)`);
        for (const n of [210, 211, 212, 213, 214, 215]) assert.equal(first(n), null, String(n));
    });
    check('the release day backlog is bounded: 30 days back, and it ends on January 8', () => {
        // The database clock cannot be moved, so the same list is asked as of fixed days.
        const body = sql("SELECT pg_get_functiondef('fn_first_play_candidates(uuid)'::regprocedure)");
        const asOf = (name, when) => sql(body.replace('fn_first_play_candidates', name).replaceAll('now()', `'${when}'::timestamptz`));
        asOf('list_on_the_last_day', '2027-01-08 17:00:00+00'); asOf('list_the_day_after', '2027-01-08 19:00:00+00');
        const grant = (n, at) => newcomer(n, 25, 25, '1 hour', `UPDATE ca_promo_play_through_grants SET granted_at='${at}',expires_at='2027-02-01' WHERE user_id='${id(n)}'`);
        grant(220, '2026-11-20'); grant(221, '2026-12-10'); grant(222, '2026-12-26');
        const listed = (name, n) => sql(`SELECT count(*) FROM ${name}('${id(n)}')`);
        assert.deepEqual([220, 221, 222].map((n) => listed('list_on_the_last_day', n)), ['0', '1', '0'], 'older than the backlog, in it, and after the release with its 72 hours gone');
        assert.equal(listed('list_the_day_after', 221), '0');
    });
    const firstBlocks = [
        [230, 'test_account', `INSERT INTO cert VALUES('${id(230)}')`],
        [231, 'self_excluded', `INSERT INTO responsible_gaming_limits(user_id,self_excluded_until) VALUES('${id(231)}',now()+interval '1 day')`],
        [232, 'self_excluded', `INSERT INTO responsible_gaming_limits(user_id,cooling_off_until) VALUES('${id(232)}',now()+interval '1 day')`],
        [233, 'own_limit', `INSERT INTO responsible_gaming_limits(user_id,daily_deposit_limit) VALUES('${id(233)}',100)`],
        [234, 'own_limit', `INSERT INTO responsible_gaming_limits(user_id,daily_loss_limit) VALUES('${id(234)}',100)`],
        [235, 'muted', `INSERT INTO notification_preferences VALUES('${id(235)}',true,true,true,null)`],
        [236, 'cashout_pending', `INSERT INTO cashout_requests VALUES('${id(236)}','pending')`],
        [237, 'not_a_player_here', `UPDATE club_members SET role='agent' WHERE user_id='${id(237)}'`],
        [238, 'holds_ticket', `INSERT INTO tournament_tickets VALUES('${id(238)}','issued')`],
    ];
    check('first play keeps every skip', () => {
        for (const [n, reason, extra] of firstBlocks) {
            newcomer(n, 25, 25, '5 hours', extra);
            assert.equal(first(n).blocked, reason);
            assert.deepEqual(JSON.parse(sql(claimFirstSql(n))), { ok: false, reason });
        }
        newcomer(239, 25, 25, '5 hours', `INSERT INTO notification_preferences VALUES('${id(239)}',false,false,true,'America/Denver')`);
        assert.deepEqual([first(239).marketing_off, first(239).sms_consent, first(239).timezone], [true, false, 'America/Denver']);
    });
    check('first play once ever, and it shares the caps', () => {
        assert.equal(JSON.parse(sql(claimFirstSql(200))).ok, true);
        assert.equal(JSON.parse(sql(claimFirstSql(200))).reason, 'capped');
        sql(`UPDATE low_chip_notices SET created_at=now()-interval '200 days' WHERE user_id='${id(200)}';
             INSERT INTO ca_promo_play_through_grants(club_id,user_id,cycle_started_at,granted_at,remaining,expires_at) VALUES('${CLUB}','${id(200)}',now(),now()-interval '4 hours',10,now()+interval '30 days')`);
        assert.equal(first(200).blocked, 'capped', 'new promo chips months later do not start it again');
        sql(`UPDATE low_chip_notices SET created_at=now() WHERE user_id='${id(200)}'`);
    });

    // ONE PROMOTIONAL MESSAGE A DAY, ACROSS EVERY SENDER
    const msgSql = (n, stage, key, channel, limited = true) => `SELECT fn_promo_message_claim('${id(n)}','${stage}','${key}','${channel}',${limited})`;
    const msg = (...a) => JSON.parse(sql(msgSql(...a)));
    const finish = (mid, channel, result) => sql(`SELECT fn_promo_message_finish('${mid}','${channel}','${result}')`);
    check('a second sender is held for 24 hours, whichever came first', () => {
        const a = msg(202, 'club_invite', 'invite:1', 'email');
        assert.equal(a.ok, true);
        finish(a.id, 'email', 'sent');
        assert.deepEqual(msg(202, 'lifecycle_unverified_48h', 'x:1', 'email'), { ok: false, reason: 'told_today' });
        assert.equal(first(202).blocked, 'told_today', 'a chip notice waits too');
        assert.equal(JSON.parse(sql(claimFirstSql(202))).reason, 'told_today');
        sql(`UPDATE low_chip_notices SET created_at=now()-interval '24 hours 1 minute' WHERE user_id='${id(202)}'`);
        assert.equal(first(202).blocked, null, 'other senders never use up the chip notice caps');
        assert.equal(JSON.parse(sql(claimFirstSql(202))).ok, true);
        assert.equal(msg(202, 'lifecycle_unverified_48h', 'x:1', 'email').reason, 'told_today', 'and a chip notice holds the others');
    });
    check('email, text and push of one message are one message, each sent once', () => {
        const a = msg(203, 'club_invite', 'invite:3', 'push');
        finish(a.id, 'push', 'sent');
        const b = msg(203, 'club_invite', 'invite:3', 'email');
        assert.equal(b.id, a.id);
        assert.equal(msg(203, 'club_invite', 'invite:3', 'email').reason, 'in_progress');
        finish(b.id, 'email', 'failed: bounced');
        assert.equal(msg(203, 'club_invite', 'invite:3', 'email').ok, true, 'a failed email may be tried again');
        assert.equal(msg(203, 'club_invite', 'invite:3', 'push').reason, 'already_sent');
        assert.equal(sql(`SELECT count(*) FROM low_chip_notices WHERE user_id='${id(203)}'`), '1');
    });
    check('a message that failed everywhere reached nobody and does not take the day', () => {
        const a = msg(204, 'club_invite', 'invite:4', 'email');
        assert.equal(first(204).blocked, 'told_today', 'while it is being sent it does');
        finish(a.id, 'email', 'failed: bounced');
        assert.equal(first(204).blocked, null);
    });
    check('an owner announcement is never held, and takes the day', () => {
        assert.equal(msg(200, 'announcement', 'announcement-x', 'email', false).ok, true, 'although a notice went out today');
        newcomer(240, 25, 25, '5 hours');
        finish(msg(240, 'announcement', 'announcement-x', 'email', false).id, 'email', 'sent');
        assert.equal(first(240).blocked, 'told_today');
    });
    check('a sender cannot use a chip notice stage, an unknown channel or no player', () => {
        for (const bad of [msgSql(1, 'out', 'k', 'email'), msgSql(1, 'x_y', 'k', 'fax'), "SELECT fn_promo_message_claim(NULL,'x_y','k','email')"]) assert.throws(() => sql(bad), /needs a player, a key/);
    });
    newcomer(250, 25, 25, '5 hours');
    const mixed = (await Promise.all(Array.from({ length: 20 }, (_, i) => sqlAsync(i % 2 ? claimFirstSql(250) : msgSql(250, 'lifecycle_vip_diamond_nudge', `k:${i}`, 'email'))))).filter(Boolean).map((r) => JSON.parse(r));
    check('twenty different senders at the same instant: one message', () => {
        assert.equal(mixed.filter((r) => r.ok).length, 1);
        assert.equal(sql(`SELECT count(*) FROM low_chip_notices WHERE user_id='${id(250)}'`), '1');
    });

    // TWO TEXTS A MONTH, WHOEVER SENDS THEM
    check('chips arriving is recorded and does not take the day', () => {
        newcomer(260, 25, 25, '5 hours');
        for (const [i, stage] of ['welcome_back_chips', 'ad_offer_paid', 'ad_offer_verify', 'ad_offer_expiring', 'ticket_ready'].entries()) {
            finish(msg(260, stage, `news:${i}`, 'push', false).id, 'push', 'sent');
            assert.equal(first(260).blocked, null, stage);
        }
        assert.equal(msg(260, 'club_invite', 'invite:260', 'email').ok, true, 'and a promotion may still go');
    });
    check('the third text in 30 days is refused, for news, promotions and announcements, and an email still goes', () => {
        newcomer(261, 25, 25, '5 hours');
        for (const k of ['a', 'b']) finish(msg(261, 'welcome_back_chips', k, 'sms', false).id, 'sms', 'sent');
        for (const stage of ['welcome_back_chips', 'announcement']) assert.deepEqual(msg(261, stage, 'c', 'sms', false), { ok: false, reason: 'text_cap' }, stage);
        assert.equal(msg(261, 'announcement', 'c', 'email', false).ok, true);
        assert.equal(msg(261, 'welcome_back_chips', 'a', 'sms', false).reason, 'already_sent', 'the same text is told apart from a third');
        sql(`UPDATE low_chip_notices SET created_at=now()-interval '31 days' WHERE user_id='${id(261)}'`);
        assert.equal(msg(261, 'welcome_back_chips', 'd', 'sms', false).ok, true, 'next month');
    });
    check('a chip notice is told whether its text may go', () => {
        newcomer(262, 25, 25, '5 hours'); newcomer(263, 25, 25, '5 hours');
        for (const k of ['a', 'b']) finish(msg(262, 'welcome_back_chips', k, 'sms', false).id, 'sms', 'sent');
        assert.deepEqual([JSON.parse(sql(claimFirstSql(262))).text_ok, JSON.parse(sql(claimFirstSql(263))).text_ok], [false, true]);
    });
    newcomer(264, 25, 25, '5 hours');
    const texts = (await Promise.all(Array.from({ length: 20 }, (_, i) => sqlAsync(msgSql(264, 'welcome_back_chips', `t:${i}`, 'sms', false))))).map((r) => JSON.parse(r));
    check('twenty texts at the same instant: two', () => {
        assert.equal(texts.filter((r) => r.ok).length, 2);
        assert.ok(texts.filter((r) => !r.ok).every((r) => r.reason === 'text_cap'));
    });

    // THE LINK
    const T = (n) => `70000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    const visit = (code, via = 'NULL') => JSON.parse(sql(`SELECT COALESCE(fn_low_chips_visit('${code}',${via}),'null'::jsonb)`));
    check('a first play link opens a table that is open now and takes the chips, or the lobby', () => {
        const code = sql(`SELECT code FROM low_chip_notices WHERE user_id='${id(202)}' AND stage='first_play'`);
        assert.deepEqual([visit(code).stage, visit(code).table_id, visit(code).club_id], ['first_play', null, CLUB], 'no table: the lobby');
        const table = (n, bb, min, extra = '') => sql(`INSERT INTO tables(id,club_id,big_blind,min_buy_in) VALUES('${T(n)}','${CLUB}',${bb},${min}); ${extra}`);
        const set = (n, what) => `UPDATE tables SET ${what} WHERE id='${T(n)}'`;
        table(1, 1, 5); table(2, 0.5, 25.01);
        table(3, 0.1, 5, set(3, "status='closed'")); table(4, 0.1, 5, set(4, "lifecycle='closed'")); table(5, 0.1, 5, set(5, 'is_private=true')); table(6, 0.1, 5, set(6, 'is_vip_only=true'));
        table(7, 0.1, 5, set(7, 'dealing_halted_at=now()')); table(8, 0.1, 5, set(8, 'is_deleted=true')); table(9, 0.1, 5, set(9, `tournament_id='${T(9)}'`)); table(10, 0.1, 5, set(10, 'max_players=0'));
        table(11, 0.1, 5, `INSERT INTO cash_games VALUES('${T(11)}',false); ${set(11, `cluster_id='${T(11)}'`)}`); table(12, 0.1, 5, `INSERT INTO cash_games VALUES('${T(12)}',true,true); ${set(12, `cluster_id='${T(12)}'`)}`);
        table(13, 0.1, 5, set(13, `club_id='${T(13)}'`));
        assert.equal(visit(code).table_id, null, 'closed, private, halted, deleted, full, off, too dear, or another club');
        table(20, 0.5, 25); assert.equal(visit(code).table_id, T(20), 'exactly affordable');
        table(21, 0.25, 12.5, set(21, "game_variant='plo4'")); table(22, 0.25, 12.5); assert.equal(visit(code).table_id, T(22), "nobody seated anywhere: the smallest Hold'em");
        sql(`INSERT INTO table_seats VALUES('${id(99)}',10,null,'${T(21)}')`); assert.equal(visit(code).table_id, T(21), 'a table with players first');
        sql(`UPDATE tables SET status='closed' WHERE id='${T(21)}'`); assert.equal(visit(code).table_id, T(22), 'closed since the message was sent');
        sql(`UPDATE tables SET club_id='${T(98)}',union_id='${T(99)}' WHERE id='${T(22)}'; DELETE FROM tables WHERE id='${T(20)}'`); assert.equal(visit(code).table_id, null);
        sql(`INSERT INTO union_clubs VALUES('${T(99)}','${CLUB}')`); assert.equal(visit(code).table_id, T(22), "its union's tables count");
        assert.equal(visit('000000000000'), null);
        const other = sql(`SELECT code FROM low_chip_notices WHERE stage='out' ORDER BY created_at DESC LIMIT 1`);
        assert.equal('table_id' in visit(other), false, 'other notices keep their own page');
    });
    check('an open is kept once a channel', () => {
        sql(`UPDATE low_chip_notices SET opened='{}',channels='{"email":"sent"}' WHERE user_id='${id(202)}'`);
        const code = sql(`SELECT code FROM low_chip_notices WHERE user_id='${id(202)}' AND stage='first_play'`);
        const opened = () => JSON.parse(sql(`SELECT opened FROM low_chip_notices WHERE code='${code}'`));
        visit(code, "'email'"); const at = opened().email; assert.ok(at);
        visit(code, "'email'"); assert.equal(opened().email, at, 'the first time');
        visit(code, "'push'"); visit(code, "'<script>'");
        assert.deepEqual(Object.keys(opened()).sort(), ['email', 'link', 'push']);
        sql(`UPDATE low_chip_notices SET channels='{"sms":"sent"}' WHERE code='${code}'`);
        visit(code); assert.ok(opened().sms, 'a text carries the bare link');
    });

    // RESULTS
    check('results count different players: told, opened, played and deposited within 7 days, by stage and channel', () => {
        sql(`TRUNCATE low_chip_notices; TRUNCATE chip_ledger; TRUNCATE chip_transactions;
            INSERT INTO low_chip_notices(user_id,club_id,stage,bust_key,channels,opened,created_at) SELECT v.u::uuid,'${CLUB}',v.s,gen_random_uuid(),v.c::jsonb,v.o::jsonb,now()-v.ago::interval FROM (VALUES
              ('${id(1)}','out','{"email":"sent","push":"sent"}','{"push":"x"}','20 days'),
              ('${id(1)}','out','{"email":"sent"}','{}','3 days'),
              ('${id(2)}','out','{"email":"sent","push":"failed: x"}','{"email":"x"}','20 days'),
              ('${id(3)}','out','{"email":"failed: x"}','{}','20 days'),
              ('${id(4)}','out','{"email":"sent"}','{}','200 days')) v(u,s,c,o,ago);
            INSERT INTO low_chip_notices(user_id,stage,bust_key,message_key,channels,created_at) VALUES('${id(5)}','club_invite',gen_random_uuid(),'k','{"email":"sent"}',now()-interval '10 days');
            INSERT INTO chip_ledger(from_entity_id,from_type,to_type,status,created_at) VALUES('${id(1)}','player_wallet','table_stack','posted',now()-interval '19 days'),('${id(1)}','player_wallet','table_stack','posted',now()-interval '2 days'),
              ('${id(2)}','player_wallet','table_stack','posted',now()-interval '12 days'),('${id(2)}','player_wallet','table_stack','posted',now()-interval '21 days'),('${id(5)}','player_wallet','prize_liability','posted',now()-interval '9 days');
            INSERT INTO chip_transactions(to_user_id,transaction_type,amount,created_at) VALUES('${id(2)}','agent_wallet_send',50,now()-interval '14 days'),('${id(1)}','agent_wallet_send',0.5,now()-interval '19 days'),('${id(5)}','promo_wallet_send',50,now()-interval '9 days')`);
        const got = JSON.parse(sql('SELECT jsonb_agg(to_jsonb(r)) FROM fn_promo_notice_results(90) r'));
        const line = (stage, channel) => { const r = got.find((x) => x.stage === stage && x.channel === channel); return r && [r.notices, r.players, r.opened, r.played, r.deposited, r.still_counting, r.opens_tracked]; };
        assert.deepEqual(line('out', 'any'), [3, 2, 2, 1, 1, 1, true]);
        assert.deepEqual(line('out', 'email'), [3, 2, 1, 1, 1, 1, true]);
        assert.deepEqual(line('out', 'push'), [1, 1, 1, 1, 0, 0, true]);
        assert.deepEqual(line('club_invite', 'email'), [1, 1, 0, 1, 0, 0, false]);
        assert.equal(got.length, 5);
    });

    // THE ALERT, AGAINST THE STORE'S OWN RULES
    sql(fs.readFileSync(new URL('./fixtures/operational-alert-store-pg17.sql', import.meta.url), 'utf8'));
    check('the alert store fixture is the production one', () => {
        assert.equal(sql("SELECT string_agg(proname||':'||md5(prosrc), ',' ORDER BY proname) FROM pg_proc WHERE proname LIKE 'fn_operational_alert%' OR proname = 'fn_record_operational_alert'"),
            'fn_operational_alert_resolved_twin_closes_firing:311d2842cc2ce2ae6c60c49263849917,fn_operational_alert_stamp_destination:2e26825d9078d534b33a7539a0c7fb9d,fn_record_operational_alert:eaf43fcc7f54eb14297653458bfefed3');
    });
    const q = (v) => `'${String(v).replace(/'/g, "''")}'`;
    const file = (events) => events.map((e) => sql(`SELECT fn_record_operational_alert(${q(e.source)},${q(e.event_key)},${q(e.alertname)},${q(e.status)},${q(e.severity)},${q(JSON.stringify(e.payload))}::jsonb)`));
    const openAlerts = () => JSON.parse(sql("SELECT COALESCE(jsonb_agg(jsonb_build_object('id',id,'payload',payload)),'[]') FROM operational_alert_events WHERE status='firing' AND investigation_status IN ('new','investigating')"));
    const healthy = { issues: [], unreadCodes: [], metrics: {} };
    const good = { emailed: 5, texted: 0, pushed: 5, failed: 0, failedStages: [], skipped: {} };
    check('each failure is accepted by the store as one open critical alert, and the next good run closes it', () => {
        const failures = [
            [{ ...good, error: "first play players unreadable: canceling statement due to 'timeout'" }, null, ['low_chips_notice_failed']],
            [{ ...good, failed: 3, failedStages: ['first_play'] }, null, ['low_chips_notice_failed']],
            [{ ...good, skipped: { receipt_not_saved: 1 } }, null, ['low_chips_notice_failed']],
            [good, { errors: ['club_invite email: permission denied'] }, ['promo_limit_failed']],
            [{ error: 'down' }, { errors: ['down'] }, ['low_chips_notice_failed', 'promo_limit_failed']],
        ];
        let at = Date.parse('2026-12-26T18:00:00Z');
        for (const [run, limit, codes] of failures) {
            at += 86_400_000;
            const ids = file(funnelHealthEvents(withLowChipsHealth(healthy, run, limit), openAlerts(), at));
            assert.ok(ids.length === codes.length && ids.every((i) => /^\d+$/.test(i)), 'the store answered with an id');
            assert.deepEqual(openAlerts().map((o) => o.payload.subject).sort(), codes);
            assert.equal(file(funnelHealthEvents(withLowChipsHealth(healthy, run, limit), openAlerts(), at)).length, 0, 'the next hour does not open a second');
            file(funnelHealthEvents(withLowChipsHealth(healthy, good, { errors: [] }), openAlerts(), at + 3_600_000));
            assert.deepEqual(openAlerts(), [], 'closed');
        }
    });
    check('players cannot read or call any of the new functions', () => {
        assert.equal(sql(`SELECT bool_or(has_function_privilege(r,f,'EXECUTE')) FROM unnest(ARRAY['anon','authenticated']) r, unnest(ARRAY['fn_first_play_candidates(uuid)','fn_promo_told_today(uuid,uuid)','fn_promo_texts_used_up(uuid,uuid)','fn_chip_notice_block(uuid,uuid,text,uuid)','fn_promo_message_claim(uuid,text,text,text,boolean,uuid)','fn_promo_message_finish(uuid,text,text)','fn_first_play_table(uuid,uuid)','fn_low_chips_visit(text,text)','fn_promo_notice_results(integer)']) f`), 'f');
        for (const f of ['fn_first_play_candidates(uuid)', 'fn_promo_message_claim(uuid,text,text,text,boolean,uuid)', 'fn_promo_message_finish(uuid,text,text)', 'fn_low_chips_visit(text,text)', 'fn_promo_notice_results(integer)']) assert.equal(sql(`SELECT has_function_privilege('service_role','${f}','EXECUTE')`), 't', f);
    });
    for (const c of checks) console.log(`PASS ${c}`);
    console.log(`${checks.length} checks passed`);
} finally {
    if (started) execFileSync(path.join(bin, 'pg_ctl'), ['-D', `${work}/d`, '-m', 'immediate', 'stop'], { stdio: 'pipe' });
    fs.rmSync(work, { recursive: true, force: true });
}
