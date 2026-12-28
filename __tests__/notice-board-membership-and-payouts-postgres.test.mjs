/**
 * LAW: WHO IS ON THE CLUB NOTICE BOARD, AND WHO SEES ITS PAYOUTS (Dan, 2026-12-28).
 *
 * "EVERY SINGLE SUPER AGENT, NEEDS TO BE ADDED TO THIS CHAT AS A MEMBER
 * AUTOMATICALLY AS SOON AS THEY ARE PROMOTED ... REGULAR AGENTS AS WELL", and of
 * the payouts, "A REGULAR MEMBER SHOULD NEVER BE ABLE TO SEE THIS".
 *
 *   player                          nothing: no board, notice, payout, count or name
 *   sub agent, agent, super agent   the notices, from the moment of the promotion
 *   owner, co-owner, admin          the notices, the payouts and the staff tools
 *
 * Runs the bodies production held (their md5 is checked by the migration) and
 * 20261228193952 on a real PostgreSQL.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import { join } from 'node:path';
import test, { after, before, describe } from 'node:test';
import { postgresEnv, scratchRoot } from './helpers/postgres-scratch.mjs';

const { Client } = createRequire(import.meta.url)('pg');
const bin = [process.env.PHASE6_POSTGRES_BIN, '/opt/homebrew/opt/postgresql@17/bin', '/usr/lib/postgresql/17/bin']
    .filter(Boolean).find(path => existsSync(join(path, 'initdb')));
const MIGRATION = 'supabase/migrations/20261228193952_notice_board_payouts_are_for_club_management.sql';

let directory, db, started = false;
const run = (cmd, args) => execFileSync(join(bin, cmd), args, { stdio: 'pipe', env: postgresEnv({ ...process.env }) });

const club = randomUUID();
const [owner, admin, coOwner, superAgent, agent, subAgent, player, stranger] = Array.from({ length: 8 }, () => randomUUID());
const MANAGERS = { owner, admin, coOwner };
const AGENTS = { superAgent, agent, subAgent };
const notice = randomUUID(), typedPayout = randomUUID(), requestPayout = randomUUID(), cashout = randomUUID();

const q = (sql, values) => db.query(sql, values);
const board = async (actor, action, payload = {}) =>
    (await q('SELECT fn_club_notice_board($1,$2,$3,$4) AS r', [actor, club, action, payload])).rows[0].r;
const unread = async actor => (await q('SELECT fn_club_notice_unread_counts($1,$2) AS r', [actor, [club]])).rows[0].r[club];
const enrolled = async user => (await q(`SELECT 1 FROM club_messenger_staff_notice_groups g
    JOIN social_conversation_participants p USING (conversation_id) WHERE g.club_id=$1 AND p.user_id=$2`, [club, user])).rowCount === 1;
const role = async (user, name) => {
    await q('BEGIN');
    await q('UPDATE club_members SET role=$3 WHERE club_id=$1 AND user_id=$2', [club, user, name]);
    if (/agent/.test(name)) {
        await q(`INSERT INTO agents(club_id,user_id,role,status) VALUES($1,$2,$3,'active')
            ON CONFLICT (club_id,user_id) DO UPDATE SET role=EXCLUDED.role, status='active'`, [club, user, name]);
    } else await q("UPDATE agents SET status='suspended' WHERE club_id=$1 AND user_id=$2", [club, user]);
    await q('COMMIT');
};
/** What the browser itself can read, as the signed in account (realtime uses the same policies). */
const asUser = async (user, sql, values) => {
    await q('BEGIN');
    try {
        await q('SET LOCAL ROLE authenticated');
        await q("SELECT set_config('request.jwt.claim.sub',$1,true)", [user]);
        return (await q(sql, values)).rows;
    } finally { await q('ROLLBACK'); }
};
const ids = rows => rows.map(row => row?.id ?? row).sort();

// One suite, so the server's hooks belong to this file alone in the shared run.
describe('club Notice Board members and payouts', () => {
    before(async () => {
        assert.ok(bin, 'PostgreSQL 17 required; no skipped qualification');
        directory = mkdtempSync(join(scratchRoot(), 'nb-members-'));
        const reserve = net.createServer();
        await new Promise(resolve => reserve.listen(0, '127.0.0.1', resolve));
        const { port } = reserve.address();
        await new Promise(resolve => reserve.close(resolve));
        run('initdb', ['-D', join(directory, 'data'), '-A', 'trust', '-U', 'postgres', '--no-locale', '--encoding=UTF8']);
        run('pg_ctl', ['-D', join(directory, 'data'), '-l', join(directory, 'log'), '-w', '-o',
            `-p ${port} -c listen_addresses=127.0.0.1 -c unix_socket_directories=''`, 'start']);
        started = true;
        db = new Client({ host: '127.0.0.1', port, user: 'postgres', database: 'postgres' });
        await db.connect();
        await q(readFileSync('__tests__/sql/notice-board/installed-20261228.sql', 'utf8'));
        const everyone = { ...MANAGERS, ...AGENTS, player, stranger };
        for (const [name, id] of Object.entries(everyone)) await q('INSERT INTO profiles(id,username) VALUES($1,$2)', [id, name]);
        await q("INSERT INTO clubs VALUES($1,'Test Club',$2)", [club, owner]);
        for (const [id, name] of [[owner, 'owner'], [admin, 'admin'], [coOwner, 'co_owner'], [superAgent, 'player'], [agent, 'player'], [subAgent, 'player'], [player, 'player']]) {
            await q('INSERT INTO club_members(club_id,user_id,role) VALUES($1,$2,$3)', [club, id, name]);
        }
        await q(readFileSync(MIGRATION, 'utf8'));
    });
    after(async () => {
        if (db) await db.end();
        if (started) run('pg_ctl', ['-D', join(directory, 'data'), '-m', 'immediate', 'stop']);
        if (directory) rmSync(directory, { recursive: true, force: true });
    });

    test('a promotion to any agent role joins the board at once, and a demotion leaves it at once', async () => {
        for (const [id, name] of [[superAgent, 'super_agent'], [agent, 'agent'], [subAgent, 'sub_agent']]) {
            assert.equal(await enrolled(id), false);
            await assert.rejects(() => board(id, 'read'), { code: '42501' });
            await role(id, name);
            assert.equal(await enrolled(id), true, `${name} is a member as soon as the promotion commits`);
            const page = await board(id, 'read');
            assert.equal(page.viewerRole, name);
            assert.equal(page.canManage, false, `${name} joins as a member, not as staff`);
            await role(id, 'player');
            assert.equal(await enrolled(id), false);
            await assert.rejects(() => board(id, 'read'), { code: '42501' });
            assert.deepEqual(await asUser(id, 'SELECT id FROM club_notice_board'), []);
            await role(id, name);
            assert.equal(await enrolled(id), true);
        }
        assert.equal((await board(owner, 'read')).memberCount, 6);
    });

    test('suspending, removing or deleting an agent closes the board, whichever row changed', async () => {
        const id = superAgent;
        for (const [close, open] of [
            ["UPDATE agents SET status='suspended' WHERE user_id=$1", "UPDATE agents SET status='active' WHERE user_id=$1"],
            ['UPDATE club_members SET is_active=false WHERE user_id=$1', 'UPDATE club_members SET is_active=true WHERE user_id=$1'],
            ["UPDATE club_members SET membership_lifecycle_status='departed' WHERE user_id=$1", "UPDATE club_members SET membership_lifecycle_status='active' WHERE user_id=$1"],
            ["UPDATE profiles SET status='deleted' WHERE id=$1", "UPDATE profiles SET status='active' WHERE id=$1"],
        ]) {
            await q(close, [id]);
            assert.equal(await enrolled(id), false, close);
            await assert.rejects(() => board(id, 'read'), { code: '42501' });
            await q(open, [id]);
            assert.equal(await enrolled(id), true, open);
        }
    });

    test('agents see notices and never a payout, by any door', async () => {
        await board(owner, 'create', { id: notice, content: 'Club Meeting', status: 'notice' });
        await board(admin, 'create', { id: typedPayout, content: 'Pay Secretname', status: 'pending_payout', mention_all: true });
        await q("INSERT INTO cashout_requests(id,club_id,player_id,agent_id,amount,status) VALUES($1,$2,$3,$4,50,'pending')", [cashout, club, player, agent]);
        // As fn_cashout_escalate_v2 writes it: the agent is the author.
        await q("INSERT INTO club_notice_board(id,club_id,author_id,content,status,is_pinned,cashout_id) VALUES($1,$2,$3,'Cashout Request Secretname','pending_payout',true,$4)", [requestPayout, club, agent, cashout]);
        const payouts = [typedPayout, requestPayout];
        const replies = [];
        for (const id of payouts) {
            const replyId = randomUUID(); replies.push(replyId);
            await board(admin, 'create_reply', { id, reply_id: replyId, content: 'Secretname Is Paid' });
            await board(admin, 'toggle_reaction', { id, reaction: 'ack' });
        }

        for (const [name, id] of Object.entries(MANAGERS)) {
            const page = await board(id, 'read');
            assert.deepEqual(ids(page.rows), ids([notice, ...payouts]), name);
            assert.deepEqual(ids(page.pinned), ids(payouts), name);
            assert.equal((await board(id, 'search', { query: 'Secretname' })).entries.length, 2);
            assert.equal((await asUser(id, 'SELECT id FROM club_notice_board')).length, 3);
            assert.equal((await asUser(id, 'SELECT id FROM club_notice_board_replies')).length, 2);
        }
        for (const [name, id] of Object.entries(AGENTS)) {
            const page = await board(id, 'read');
            assert.deepEqual(ids(page.rows), [notice], `${name}: newest page`);
            assert.deepEqual(page.pinned, [], `${name}: pinned`);
            assert.equal(page.unreadCount, 1);
            assert.equal(await unread(id), 1, `${name}: the badge counts no payout`);
            assert.deepEqual([page.overduePayouts, page.scheduledNotices, page.alertSettings], [[], [], null]);
            assert.ok(page.members.every(member => member.sla === null), `${name}: no Agent SLA`);
            const older = await board(id, 'read', { before: '2099-01-01T00:00:00Z', beforeId: randomUUID() });
            assert.deepEqual(ids(older.rows), [notice], `${name}: older pages`);
            assert.deepEqual((await board(id, 'search', { query: 'Secretname' })).entries, [], `${name}: search`);
            for (const hidden of payouts) {
                for (const [action, payload] of [['entry', {}], ['list_replies', {}], ['create_reply', { content: 'x' }],
                    ['vote_poll', { option_id: 'opt_0' }], ['toggle_reaction', { reaction: 'ack' }]]) {
                    await assert.rejects(() => board(id, action, { id: hidden, ...payload }), { code: 'P0002' }, `${name}: ${action}`);
                }
            }
            await assert.rejects(() => board(id, 'delete_reply', { reply_id: replies[0] }), { code: 'P0002' });
            for (const tool of ['payout_audit', 'update_alert_settings', 'create', 'add_note', 'pin']) {
                await assert.rejects(() => board(id, tool, { id: randomUUID() }), { code: '42501' }, `${name}: ${tool}`);
            }
            assert.deepEqual(ids(await asUser(id, 'SELECT id FROM club_notice_board')), [notice], `${name}: direct read`);
            assert.deepEqual(await asUser(id, 'SELECT id FROM club_notice_board_replies'), []);
            assert.deepEqual(await asUser(id, 'SELECT * FROM club_notice_board_reactions WHERE notice_id = ANY($1)', [payouts]), []);
            assert.equal((await board(id, 'toggle_reaction', { id: notice, reaction: 'ack' })).my_reactions[0], 'ack');
        }
        // The agent wrote one of these payouts, and "mention all" ran on the other.
        const told = (await q("SELECT DISTINCT user_id FROM notifications WHERE type LIKE 'notice_board%'")).rows.map(row => row.user_id);
        assert.deepEqual(told.filter(id => !Object.values(MANAGERS).includes(id)), [], 'no agent is notified about a payout');
        assert.ok(told.length > 0);

        // Decided requests keep their link, so they stay hidden.
        await q("UPDATE club_notice_board SET status='notice', is_pinned=false WHERE id=$1", [requestPayout]);
        assert.deepEqual(ids((await board(superAgent, 'read')).rows), [notice]);
        // Counts on a payout name management only: its author and the owner, not the agents who read the board.
        for (const id of [owner, ...Object.values(AGENTS)]) await board(id, 'mark_read');
        assert.equal((await board(owner, 'entry', { id: typedPayout })).seen_count, 2);
    });

    test('a held notice that becomes a payout keeps no agent mention', async () => {
        const id = randomUUID();
        await board(owner, 'create', { id, content: 'Later', status: 'notice', mention_all: true,
            scheduled_for: new Date(Date.now() + 3_600_000).toISOString() });
        await board(owner, 'update', { id, version: 1, status: 'pending_payout' });
        const { mentions } = (await q('SELECT mentions FROM club_notice_board WHERE id=$1', [id])).rows[0];
        assert.deepEqual(ids(mentions), ids([admin, coOwner]));
    });

    test('management can edit, pin, mark paid and delete a notice, and note a payout', async () => {
        const id = randomUUID();
        await board(owner, 'create', { id, content: 'Draft', status: 'notice' });
        assert.equal((await board(admin, 'update', { id, version: 1, content: 'Final' })).content, 'Final');
        assert.equal((await board(admin, 'pin', { id, version: 2, is_pinned: true })).is_pinned, true);
        assert.equal((await board(owner, 'update', { id, version: 3, status: 'paid' })).status, 'paid');
        assert.equal((await board(owner, 'delete', { id, version: 4 })).is_deleted, true);
        const { version } = await board(owner, 'entry', { id: requestPayout });
        const noted = await board(owner, 'add_note', { id: requestPayout, version, note: 'Called', op_id: randomUUID() });
        assert.equal(noted.manager_notes[0].note, 'Called');
        assert.deepEqual((await q('SELECT DISTINCT actor_id FROM club_notice_board_audit WHERE notice_id=$1 AND action=$2', [id, 'delete'])).rows, [{ actor_id: owner }]);
    });

    test('a player and an outsider reach nothing at all', async () => {
        const [{ actions }] = (await q(`SELECT array_agg(DISTINCT m[1]) actions FROM pg_proc,
            regexp_matches(prosrc, 'p_action = ''([a-z_]+)''', 'g') m WHERE proname='fn_club_notice_board'`)).rows;
        assert.ok(actions.length >= 18, 'every action the board has is tried');
        for (const id of [player, stranger]) {
            for (const action of ['update', ...actions]) {
                await assert.rejects(() => board(id, action, { id: notice, query: 'Club' }), { code: '42501' }, action);
            }
            assert.equal(await unread(id), undefined);
            for (const table of ['club_notice_board', 'club_notice_board_replies', 'club_notice_board_reactions',
                'club_notice_board_reads', 'club_notice_board_poll_votes']) {
                assert.deepEqual(await asUser(id, `SELECT * FROM ${table}`), [], table);
            }
            await assert.rejects(() => asUser(id, 'SELECT fn_club_notice_board($1,$2,$3,$4)', [owner, club, 'read', {}]), { code: '42501' });
            await assert.rejects(() => q(`INSERT INTO social_conversation_participants(conversation_id,user_id)
                SELECT conversation_id,$1 FROM club_messenger_staff_notice_groups`, [id]), { code: '42501' });
        }
    });

    test('a payout request opens only for the people it belongs to', async () => {
        const card = async user => (await asUser(user, 'SELECT fn_cashout_request_card($1) AS c', [cashout]))[0].c;
        for (const id of [player, agent, owner, admin, coOwner]) assert.equal((await card(id)).cashout_id, cashout);
        for (const id of [superAgent, subAgent, stranger]) assert.equal(await card(id), null);
        await q('UPDATE club_members SET agent_id=$1 WHERE user_id=$2', [agent, player]);
        await q('UPDATE club_members SET agent_id=$1 WHERE user_id=$2', [superAgent, agent]);
        assert.equal((await card(superAgent)).cashout_id, cashout, 'an agent above the player');
        assert.equal(await card(subAgent), null);
    });
});
