/**
 * LAW: WHO A CLUB NOTICE BOARD POST NOTIFIES (Dan, 2026-12-28).
 *
 * "agents should not get push notifications for this message board, unless they
 * post to it ... only the posters or agents tagged get a notification", and
 * "admin's get 100% of notifications".
 *
 *   admin                      every notice, poll, payout, scheduled notice and reply
 *   agent, owner, co-owner     a post they wrote, replied to or are tagged on
 *   player                     nothing
 *   anyone                     never for their own action
 *
 * Runs the bodies production held (their md5 is checked by the migrations) and
 * 20261228210500 + 20261228210600 on a real PostgreSQL.
 */
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import net from 'node:net';
import { join } from 'node:path';
import test, { after, before, beforeEach, describe } from 'node:test';
import { postgresEnv, scratchRoot } from './helpers/postgres-scratch.mjs';

const { Client } = createRequire(import.meta.url)('pg');
const bin = [process.env.PHASE6_POSTGRES_BIN, '/opt/homebrew/opt/postgresql@17/bin', '/usr/lib/postgresql/17/bin']
    .filter(Boolean).find(path => existsSync(join(path, 'initdb')));
const FILES = [
    '__tests__/sql/notice-board/installed-20261228.sql',
    'supabase/migrations/20261228193952_notice_board_payouts_are_for_club_management.sql',
    '__tests__/sql/notice-board/installed-20261228-alerts.sql',
    'supabase/migrations/20261228210500_notice_board_alerts_follow_the_post.sql',
    'supabase/migrations/20261228210600_notice_board_admins_hear_every_post.sql',
];

let directory, db, started = false;
const run = (cmd, args) => execFileSync(join(bin, cmd), args, { stdio: 'pipe', env: postgresEnv({ ...process.env }) });

const club = randomUUID();
const NAMES = ['owner', 'coOwner', 'adminA', 'adminB', 'superAgent', 'agentA', 'agentB', 'player'];
const who = Object.fromEntries(NAMES.map(name => [name, randomUUID()]));
const ROLES = { owner: 'owner', coOwner: 'co_owner', adminA: 'admin', adminB: 'admin', superAgent: 'super_agent', agentA: 'agent', agentB: 'agent', player: 'player' };
const nameOf = Object.fromEntries(Object.entries(who).map(([name, id]) => [id, name]));

const q = (sql, values) => db.query(sql, values);
const board = async (actor, action, payload = {}) =>
    (await q('SELECT fn_club_notice_board($1,$2,$3,$4) AS r', [who[actor], club, action, payload])).rows[0].r;
const post = async (actor, extra = {}) => {
    const id = randomUUID();
    await board(actor, 'create', { id, content: 'Office Closed Friday', status: 'notice', ...extra });
    return id;
};
const reply = (actor, id) => board(actor, 'create_reply', { id, reply_id: randomUUID(), content: 'Understood' });
/** Who was notified since the last call, by name, one entry per notification. */
const told = async () => {
    const { rows } = await q('DELETE FROM notifications RETURNING user_id');
    return rows.map(row => nameOf[row.user_id]).sort();
};

describe('club Notice Board alerts', () => {
    before(async () => {
        assert.ok(bin, 'PostgreSQL 17 required; no skipped qualification');
        directory = mkdtempSync(join(scratchRoot(), 'nb-alerts-'));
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
        for (const file of FILES) await q(readFileSync(file, 'utf8'));
        for (const [name, id] of Object.entries(who)) await q('INSERT INTO profiles(id,username) VALUES($1,$2)', [id, name]);
        await q("INSERT INTO clubs VALUES($1,'Test Club',$2)", [club, who.owner]);
        for (const [name, id] of Object.entries(who)) {
            await q('BEGIN');
            await q('INSERT INTO club_members(club_id,user_id,role) VALUES($1,$2,$3)', [club, id, ROLES[name]]);
            if (/agent/.test(ROLES[name])) await q("INSERT INTO agents(club_id,user_id,role,status) VALUES($1,$2,$3,'active')", [club, id, ROLES[name]]);
            await q('COMMIT');
        }
    });
    beforeEach(async () => { await q('DELETE FROM notifications'); await q('DELETE FROM push_outbox'); });
    after(async () => {
        if (db) await db.end();
        if (started) run('pg_ctl', ['-D', join(directory, 'data'), '-m', 'immediate', 'stop']);
        if (directory) rmSync(directory, { recursive: true, force: true });
    });

    test('a new notice, poll or payout is news for admins and nobody else, and everyone can still read it', async () => {
        const id = await post('owner');
        assert.deepEqual(await told(), ['adminA', 'adminB']);
        for (const name of ['superAgent', 'agentA', 'agentB', 'coOwner']) {
            assert.ok((await board(name, 'read')).rows.some(row => row.id === id), `${name} reads it without being notified`);
        }
        await post('owner', { poll: { question: 'Saturday Or Sunday?', options: ['Saturday', 'Sunday'] } });
        const { rows } = await q('SELECT DISTINCT title, action_url LIKE \'%folder=notice-board&noticeId=%\' AS opens FROM notifications');
        assert.deepEqual(rows, [{ title: 'New Poll · Test Club', opens: true }]);
        assert.deepEqual(await told(), ['adminA', 'adminB']);
        await post('coOwner', { status: 'pending_payout' });
        assert.deepEqual(await told(), ['adminA', 'adminB']);
        // The payout routes write the row themselves, without the board function.
        await q("INSERT INTO club_notice_board(id,club_id,author_id,content,status,is_pinned,cashout_id) VALUES($1,$2,$3,'Cashout Request','pending_payout',true,$4)",
            [randomUUID(), club, who.agentA, randomUUID()]);
        assert.deepEqual(await told(), ['adminA', 'adminB']);
    });

    test('nobody hears about their own action', async () => {
        const id = await post('adminA');
        assert.deepEqual(await told(), ['adminB']);
        await reply('adminA', id);
        assert.deepEqual(await told(), ['adminB']);
    });

    test('a tag reaches the person tagged, once, and no other agent', async () => {
        await post('owner', { mention_user_ids: [who.agentA, who.adminA, who.player] });
        assert.deepEqual(await told(), ['adminA', 'adminB', 'agentA']);
        await post('owner', { mention_all: true });
        assert.deepEqual(await told(), ['adminA', 'adminB', 'agentA', 'agentB', 'coOwner', 'superAgent']);
        for (const name of ['superAgent', 'agentA', 'player']) {
            await assert.rejects(() => post(name, { mention_all: true }), { code: '42501' }, `${name} cannot tag everyone`);
        }
    });

    test('a reply reaches the poster, those who replied before, and admins', async () => {
        const id = await post('coOwner');
        await told();
        await reply('agentA', id);
        assert.deepEqual(await told(), ['adminA', 'adminB', 'coOwner']);
        await reply('agentB', id);
        assert.deepEqual(await told(), ['adminA', 'adminB', 'agentA', 'coOwner']);
        await reply('adminA', id);
        assert.deepEqual(await told(), ['adminB', 'agentA', 'agentB', 'coOwner']);
    });

    test('a scheduled notice tells admins and the people tagged when it goes out, not before', async () => {
        const soon = new Date(Date.now() + 3_600_000).toISOString();
        const id = await post('owner', { scheduled_for: soon, mention_user_ids: [who.agentA] });
        assert.deepEqual(await told(), []);
        await board('adminA', 'publish_now', { id });
        assert.deepEqual(await told(), ['adminB', 'agentA'], 'the admin who published it is not told');
        await board('owner', 'publish_now', { id });
        assert.deepEqual(await told(), [], 'once');
        // The five minute job marks it sent the same way.
        const due = await post('owner', { scheduled_for: soon });
        await q('UPDATE club_notice_board SET mentions_dispatched_at=now() WHERE id=$1', [due]);
        assert.deepEqual(await told(), ['adminA', 'adminB']);
        // Published by hand after it fell due, before the job ran: the tag is kept.
        const late = await post('owner', { scheduled_for: soon, mention_user_ids: [who.agentB] });
        await q("UPDATE club_notice_board SET scheduled_for=now()-interval '1 minute' WHERE id=$1", [late]);
        await board('owner', 'publish_now', { id: late });
        assert.deepEqual(await told(), ['adminA', 'adminB', 'agentB']);
    });

    test('a Confirm Campaign reminder reaches only the people the post is about, and admins', async () => {
        const id = await post('owner', { require_confirmation: true, mention_user_ids: [who.agentA, who.superAgent] });
        await reply('agentB', id);
        await board('superAgent', 'toggle_reaction', { id, reaction: 'ack' });
        await told();
        assert.equal((await board('owner', 'remind_unconfirmed', { id })).reminded, 4);
        assert.deepEqual(await told(), ['adminA', 'adminB', 'agentA', 'agentB']);
        const untagged = await post('adminA', { require_confirmation: true });
        await told();
        assert.equal((await board('adminA', 'remind_unconfirmed', { id: untagged })).reminded, 1);
        assert.deepEqual(await told(), ['adminB']);
    });

    test('votes, reactions, edits, pins and deletes notify nobody', async () => {
        const id = await post('owner', { poll: { question: 'Saturday Or Sunday?', options: ['Saturday', 'Sunday'] } });
        await told();
        const entry = await board('agentA', 'entry', { id });
        await board('agentA', 'vote_poll', { id, option_id: entry.poll.options[0].id });
        await board('agentA', 'toggle_reaction', { id, reaction: 'thumbs_up' });
        await board('owner', 'pin', { id, version: entry.version, is_pinned: true });
        await board('owner', 'update', { id, version: entry.version + 1, content: 'Office Open Friday' });
        await board('owner', 'delete', { id, version: entry.version + 2 });
        assert.deepEqual(await told(), []);
    });

    test('no sender can go round the rule', async () => {
        const id = await post('owner', { mention_user_ids: [who.agentA] });
        const payout = await post('owner', { status: 'pending_payout' });
        await told();
        const force = async (name, notice, type = 'notice_board_mention') => q(
            "INSERT INTO notifications(user_id,actor_id,type,title,message,data,read) VALUES($1,$2,$3,'t','m',$4,false)",
            [who[name], who.owner, type, notice ? { notice_id: notice } : {}]);
        for (const type of ['notice_board_mention', 'notice_board_reply']) {
            for (const name of ['agentB', 'superAgent', 'coOwner', 'player']) await force(name, id, type);
            await force('owner', id, type);
        }
        await force('agentA', payout);
        await force('agentA', null);
        assert.deepEqual(await told(), []);
        await force('agentA', id);
        await force('adminA', id);
        await force('agentB', id, 'cashout_prebreach_warning');
        assert.deepEqual(await told(), ['adminA', 'agentA', 'agentB'], 'tagged, admin, and an alert that is not about the board');
    });

    test('a message in the board conversation is read by all and alerts admins only', async () => {
        const { conversation_id: conversation } = (await q('SELECT conversation_id FROM club_messenger_staff_notice_groups WHERE club_id=$1', [club])).rows[0];
        const send = conversationId => q('SELECT fn_send_message_once($1,$2,$3,$4,$5,$6,$7)', [conversationId, who.owner, randomUUID(), 'Hello', 'text', {}, 'Hello']);
        await send(conversation);
        assert.deepEqual(await told(), ['adminA', 'adminB']);
        const pushed = (await q('DELETE FROM push_outbox RETURNING recipient_user_id')).rows.map(row => nameOf[row.recipient_user_id]).sort();
        assert.deepEqual(pushed, ['adminA', 'adminB']);
        const other = (await q("INSERT INTO social_conversations(is_group,is_request,group_name) VALUES(true,false,'Friends') RETURNING id")).rows[0].id;
        for (const name of ['owner', 'agentA', 'player']) await q('INSERT INTO social_conversation_participants(conversation_id,user_id) VALUES($1,$2)', [other, who[name]]);
        await send(other);
        assert.deepEqual(await told(), ['agentA', 'player'], 'every other group chat is unchanged');
    });

    test('an admin alert that fails never undoes the post', async () => {
        await q('ALTER TABLE notifications ADD CONSTRAINT broken CHECK (false) NOT VALID');
        try { assert.ok((await board('owner', 'entry', { id: await post('owner') })).id); }
        finally { await q('ALTER TABLE notifications DROP CONSTRAINT broken'); }
    });

    test('a demoted admin stops hearing', async () => {
        await q("UPDATE club_members SET role='player' WHERE club_id=$1 AND user_id=$2", [club, who.adminB]);
        await post('owner');
        assert.deepEqual(await told(), ['adminA']);
        await q("UPDATE club_members SET role='admin' WHERE club_id=$1 AND user_id=$2", [club, who.adminB]);
    });
});
