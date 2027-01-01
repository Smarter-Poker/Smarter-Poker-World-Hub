/**
 * SEND CHIPS AND CLAIM BACK IN A CHAT, IN EVERY CLUB (2027-01-01).
 *
 * The buttons were KINGS CLUB's alone because the page held that club's id. The server now names the
 * clubs (fn_messenger_chip_clubs, Club Arena 20270101163320) and every move goes through the cashier's
 * own doors, which Club Arena proves on production's bodies in messengerChipsInEveryClub.pg.test.ts.
 * This presses the real buttons over a stand-in database.
 */
import nodeTest from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import * as dockState from '../src/components/messenger/dock/dockState.mjs';
import * as clubsModule from '../src/components/messenger/dock/messengerChipClubs.mjs';
import * as transfer from '../src/components/messenger/dock/messengerChipTransfer.mjs';
import * as duplicate from '../src/components/messenger/dock/messengerChipDuplicate.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const TestRenderer = require('react-test-renderer');
const ts = require('typescript');
const { act } = TestRenderer;

const DOCK = '../src/components/messenger/dock/';
const source = name => readFileSync(new URL(DOCK + name, import.meta.url), 'utf8');
const MessengerChips = (() => {
    const code = ts.transpileModule(source('MessengerChips.jsx'), {
        fileName: 'MessengerChips.jsx',
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const local = {
        './dockState.mjs': dockState,
        './messengerChipClubs.mjs': clubsModule,
        './messengerChipTransfer.mjs': transfer,
        './messengerChipDuplicate.mjs': duplicate,
        'react-dom': { createPortal: node => node },
    };
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', code)(name => local[name] ?? require(name), mod, mod.exports);
    return mod.exports.default;
})();

const id = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const [VIEWER, PEER, ALONE] = [1, 2, 21].map(id);
const KINGS = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
const kings = { club_id: KINGS, code: 25450, slug: 'kings-club', name: 'KINGS CLUB', role: 'owner' };
const alone = { club_id: ALONE, code: 76382, slug: 'alone', name: 'Alone', role: 'owner' };

const storage = () => {
    const map = new Map();
    return { getItem: k => map.get(k) ?? null, setItem: (k, v) => map.set(k, String(v)), removeItem: k => map.delete(k) };
};
let world, view;
const setUp = () => {
    world = { clubs: [kings], sends: [], recent: [], peer: { player_wallet: 40, agent_wallet: null, promo_wallet: null },
        bank: 500, writes: [], reply: null, access: true };
    globalThis.window = { localStorage: storage(), sessionStorage: storage(), location: { pathname: '/hub/messenger' },
        addEventListener() {}, removeEventListener() {}, setInterval, clearInterval };
    globalThis.document = { body: {} };
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    Object.defineProperty(navigator, 'locks', { configurable: true, value: { request: async (_k, _o, fn) => fn() } });
    view = null;
};
/** One test, one browser: what it puts on the process it takes off again. */
const test = (name, run) => nodeTest(name, async () => {
    const names = ['window', 'document', 'IS_REACT_ACT_ENVIRONMENT'];
    const held = names.map(key => Object.getOwnPropertyDescriptor(globalThis, key));
    const locks = Object.getOwnPropertyDescriptor(navigator, 'locks');
    setUp();
    try {
        await run();
    } finally {
        close();
        names.forEach((key, i) => (held[i] ? Object.defineProperty(globalThis, key, held[i]) : delete globalThis[key]));
        if (locks) Object.defineProperty(navigator, 'locks', locks); else delete navigator.locks;
    }
});

const answers = {
    fn_messenger_chip_clubs: () => (world.clubs ? { data: world.clubs } : { error: { message: 'offline' } }),
    fn_can_use_club_bank: () => ({ data: world.access }),
    fn_club_money_panel: args => ({ data: { authorized: true, club_id: args.p_club_id, club_treasury: world.bank, club_promo_wallet: 9 } }),
    fn_cashier_recipient_wallet_balances: () => ({ data: [
        { user_id: VIEWER, agent_wallet: 25, player_wallet: 15, promo_wallet: 30 }, { user_id: PEER, ...world.peer }] }),
    fn_agent_wallet_reversible: () => ({ data: world.sends }),
    fn_duplicate_movement_guard_lookup: () => (world.recent ? { data: world.recent } : { error: { message: 'offline' } }),
};
const db = {
    auth: { getSession: async () => ({ data: { session: { user: { id: VIEWER }, access_token: 't' } } }) },
    rpc: (name, args) => ({ setHeader: () => ({ abortSignal: async () => {
        if (answers[name]) return answers[name](args);
        world.writes.push({ name, ...args });
        if (world.reply) return world.reply(args);
        const claim = name === 'fn_club_wallet_claim_back';
        return { data: { success: true, op_id: args.p_op_id, transaction_id: id(9), amount: args.p_amount,
            destination: args.p_destination, source: args.p_source ?? 'player_wallet', credit_repaid: 0,
            returned_amount: args.p_amount, bank_after: 1, agent_wallet_after: 1, player_wallet_after: 1,
            recipient_balance_after: 1, ...(claim ? { holder_balance_after: 1, destination_balance_after: 1 } : {}) } };
    } }) }),
};

// The retry key is a real digest, made off this thread, so time has to pass.
const settle = () => act(async () => { for (let i = 0; i < 8; i++) await new Promise(done => setTimeout(done, 4)); });
const close = () => { if (view) act(() => view.unmount()); view = null; };
const open = async (props = {}) => {
    close();
    const conversation = { id: 'chat', pokerAlias: 'Ace', otherUser: { id: PEER }, ...props.conversation };
    act(() => {
        view = TestRenderer.create(
            React.createElement(MessengerChips, { db, viewer: VIEWER, clubId: props.clubId, onClub: club => { world.recordClub = club; }, conversation }),
            { createNodeMock: () => ({ open: false, showModal() { this.open = true; }, close() { this.open = false; } }) });
    });
    await settle();
};
const words = node => (typeof node === 'string' ? node : (node?.children ?? []).map(words).join(''));
const text = () => [view.toJSON()].flat().filter(Boolean).map(words).join(' ');
const button = label => view.root.findAll(n => n.type === 'button' && words(n).includes(label))[0];
const press = async label => { await act(async () => { button(label).props.onClick(); }); await settle(); };
const field = label => view.root.findAll(n => n.type === 'label' && words(n).startsWith(label))[0]
    ?.findAll(n => n.type === 'select' || n.type === 'input')[0];
const set = (node, value) => act(() => node.props.onChange({ target: { value } }));
const chooser = () => view.root.findAll(n => n.type === 'select' && n.props['aria-label'] === 'Club For These Chips')[0];

test('one club is used and named, and the form opens ready to send', async () => {
    world.clubs = [alone];
    await open();
    assert.match(text(), /Alone · Player/);
    assert.equal(chooser(), undefined);
    await press('Send Chips');
    assert.equal(field('Send From').props.value, 'club_bank');
    assert.equal(field('Recipient Wallet').props.value, 'player_wallet');
    set(field('Amount'), '10');
    await press('Confirm Transfer');
    assert.match(text(), /10 Chips Confirmed · Alone · Player Wallet/);
    assert.equal(world.writes.length, 1);
    assert.partialDeepStrictEqual(world.writes[0], { name: 'fn_club_bank_send', p_club_id: ALONE, p_to_user_id: PEER,
        p_amount: 10, p_destination: 'player_wallet', p_reason: 'Club Messenger' });
});

test('several clubs ask which, unless the chat or the page already says', async () => {
    world.clubs = [alone, kings];
    await open();
    assert.equal(chooser().props.value, '');
    assert.equal(button('Send Chips'), undefined);
    assert.equal(world.recordClub, null);
    set(chooser(), ALONE);
    await settle();
    assert.match(text(), /Alone · Player/);
    // The name in the header opens the record in the same club, and not once the chat is gone.
    assert.deepEqual(world.recordClub, { viewerId: VIEWER, playerId: PEER, clubId: ALONE });
    close();
    assert.equal(world.recordClub, null);
    await open({ clubId: KINGS });
    assert.equal(chooser().props.value, KINGS);
    await open({ clubId: KINGS, conversation: { clubId: ALONE } });
    assert.equal(chooser().props.value, ALONE);
    window.location.pathname = '/hub/club-arena/clubs/76382/members';
    await open();
    assert.equal(chooser().props.value, ALONE);
});

test('no club shows nothing, and an unreadable answer says so', async () => {
    world.clubs = [];
    await open();
    assert.equal(view.toJSON(), null);
    world.clubs = null;
    await open();
    assert.match(text(), /Chip Transfers Could Not Be Checked/);
    world.clubs = [kings];
    await press('Retry');
    assert.ok(button('Send Chips'));
});

test('never offers chips in a group, an invoice thread, an official thread or a chat with oneself', async () => {
    for (const conversation of [{ is_group: true }, { isAccounting: true }, { isJarvis: true },
        { otherUser: { id: VIEWER } }, { otherUser: { id: PEER, is_club_identity: true } },
        { otherUser: { id: dockState.SMARTER_POKER_OFFICIAL_ID } }]) {
        await open({ conversation });
        assert.equal(view.toJSON(), null, JSON.stringify(conversation));
    }
});

test('each form opens on the wallet that holds the chips', async () => {
    world.bank = 0;
    world.peer = { player_wallet: 0, agent_wallet: 70, promo_wallet: 900 };
    await open();
    await press('Send Chips');
    assert.equal(field('Send From').props.value, 'agent_wallet');
    await press('Close');
    await press('Claim Back');
    assert.equal(field('Claim From').props.value, 'agent_wallet');
    assert.equal(field('Claim Into').props.value, 'club_bank');
    set(field('Claim From'), 'promo_wallet');
    assert.equal(field('Claim Into').props.value, 'club_promo_wallet');
    set(field('Claim From'), 'agent_wallet');
    set(field('Amount'), '70');
    await press('Confirm Claim Back');
    assert.partialDeepStrictEqual(world.writes, [{ name: 'fn_club_wallet_claim_back', p_club_id: KINGS,
        p_source: 'agent_wallet', p_destination: 'club_bank', p_amount: 70, p_reason: 'Kings Club Messenger' }]);
});

test('an agent sends from his own wallets and takes back only his own recent send', async () => {
    world.clubs = [{ ...alone, role: 'agent' }];
    await open();
    await press('Send Chips');
    assert.deepEqual(field('Send From').findAllByType('option').map(o => o.props.value),
        ['agent_wallet', 'promo_wallet', 'player_wallet']);
    await press('Close');
    await press('Claim Back');
    assert.match(text(), /No Chips To Take Back/);
    await press('Close');
    const mine = (n, remaining, to = PEER) => ({ transaction_id: id(n), to_user_id: to, remaining, destination: 'player_wallet' });
    world.sends = [mine(31, 7), mine(32, 3), mine(33, 30, VIEWER)];
    await press('Claim Back');
    assert.deepEqual(field('Your Send').findAllByType('option').map(words), ['7 · Player Wallet', '3 · Player Wallet']);
    set(field('Amount'), '7.01');
    assert.equal(button('Confirm Claim Back').props.disabled, true);
    set(field('Amount'), '3');
    await press('Confirm Claim Back');
    assert.partialDeepStrictEqual(world.writes[0], { p_transaction_id: id(31), p_destination: 'agent_wallet', p_amount: 3 });
});

test('two sends of one amount are taken back as two requests', async () => {
    world.reply = () => ({ error: { message: 'Failed to fetch' } });
    world.clubs = [{ ...alone, role: 'agent' }];
    const send = n => ({ transaction_id: id(n), to_user_id: PEER, remaining: 5, destination: 'player_wallet' });
    for (const n of [31, 32]) {
        world.sends = [send(n)];
        await open();
        await press('Claim Back');
        set(field('Amount'), '5');
        await press('Confirm Claim Back');
        assert.match(text(), /Transfer Not Confirmed/);
    }
    assert.notEqual(world.writes[0].p_op_id, world.writes[1].p_op_id);
});

test('the same chips within three minutes are asked about before they move, whoever moved them', async () => {
    const moved = { club_id: KINGS, target_user_id: PEER, amount: 10, seconds_ago: 70, destination_wallet: 'player_wallet' };
    world.recent = [{ ...moved, is_self_actor: false, actor_name: 'Dealer Dee' }];
    await open();
    await press('Send Chips');
    set(field('Amount'), '10');
    await press('Confirm Transfer');
    assert.match(text(), /Send 10 Chips Again To @Ace \(Bal 40\) \(Player Wallet\)\? Dealer Dee Just Sent Them Chips 1 Min Ago/);
    assert.equal(button('Send Anyway').props.disabled, true, 'locked for three seconds');
    assert.equal(world.writes.length, 0);
    await press('Cancel');
    set(field('Amount'), '11');
    await press('Confirm Transfer');
    assert.equal(world.writes.length, 1, 'another amount is another transfer');
});

test('the guard still answers from this tab when the server cannot', async () => {
    world.recent = null;
    await open();
    for (const expected of [1, 1]) {
        await press('Send Chips');
        set(field('Amount'), '10');
        await press('Confirm Transfer');
        assert.equal(world.writes.length, expected);
        if (button('Done')) await press('Done');
    }
    assert.match(text(), /You Just Sent Them Chips \d+ Sec Ago To Player Wallet/);
});

test('a refusal says why, and the server closing a send frees the same amount for later', async () => {
    const refuse = (reply, pattern) => async () => {
        world.reply = reply;
        await open();
        await press('Send Chips');
        set(field('Amount'), '10');
        await press('Confirm Transfer');
        assert.match(text(), /Transfer Declined\./);
        assert.match(text(), pattern);
        assert.equal(button('Retry Same Transfer'), undefined);
    };
    const raised = (code, message) => () => ({ error: { code, message } });
    await refuse(raised('55000', 'CLUB_RETIRED: this club is read-only'), /This Club Is Closed/)();
    await refuse(raised('55006', 'PLATFORM_FROZEN: x'), /Short Maintenance Break/)();
    await refuse(raised('55006', 'SETTLEMENT_FROZEN: x'), /Closing Its Books/)();
    await refuse(raised('42501', 'MEMBERSHIP_DEPARTED: x'), /Has Left This Club/)();
    const same = world.writes.map(w => w.p_op_id);
    assert.equal(new Set(same).size, 1, 'nothing was decided, so it is one request');
    const closed = args => ({ data: { success: false, error: 'Insufficient Club Bank Balance', op_id: args.p_op_id,
        refused: true, closed_without_send: true } });
    await refuse(closed, /Insufficient Club Bank Balance\. Close And Reopen/)();
    world.reply = null;
    await open();
    await press('Send Chips');
    set(field('Amount'), '10');
    await press('Confirm Transfer');
    assert.match(text(), /10 Chips Confirmed/);
    assert.notEqual(world.writes.at(-1).p_op_id, same[0]);
});

test('the chat holds no club of its own, except the older note on a KINGS CLUB retry', () => {
    for (const name of ['MessengerChips.jsx', 'messengerChipClubs.mjs', 'messengerChipDuplicate.mjs'])
        assert.doesNotMatch(source(name), /kings|[0-9a-f]{8}-[0-9a-f]{4}-/i, name);
    assert.equal(source('messengerChipTransfer.mjs').match(/KINGS_CLUB\b/g).length, 2);
    assert.match(source('messengerChipTransfer.mjs'), /clubId === KINGS_CLUB \? 'Kings Club Messenger' : 'Club Messenger'/);
});
