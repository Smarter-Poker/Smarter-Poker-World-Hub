import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as search from '../src/lib/messenger/peopleSearch.mjs';
import * as deposits from '../src/lib/messenger/depositThreads.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');
const read = file => readFileSync(new URL('../' + file, import.meta.url), 'utf8');

function component(name, dependencies = {}) {
    const code = ts.transpileModule(read('src/components/messenger/' + name), {
        fileName: name,
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS,
            esModuleInterop: true, target: ts.ScriptTarget.ES2022 },
    }).outputText;
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', code)(
        key => dependencies[key] || require(key), mod, mod.exports);
    return mod.exports;
}

const theme = component('MessengerTheme.js');
const { SearchBar } = component('SearchBar.js', {
    './MessengerTheme': theme, './Avatar': { Avatar: () => null },
    '../../lib/messenger/peopleSearch.mjs': search,
});
const { DepositCard, DepositFilter, DepositList } = component('DepositThreads.jsx', {
    '../../lib/messenger/depositThreads.mjs': deposits, 'next/link': 'a',
});

const id = n => '10000000-0000-4000-8000-00000000000' + n;
const row = {
    request_id: id(1), conversation_id: id(2), message_id: id(3), club_id: id(4),
    recipient_id: id(5), player_id: id(6), username: 'Example', player_number: '1234567', unread: true,
};
const direct = { id: id(2), otherUser: { id: id(6) } };
const msg = { id: id(3), conversation_id: id(2), sender_id: id(6) };
const inbox = { index: deposits.depositThreads([row], id(5)), filtered: false };

test('people search deduplicates, hides self and blocks, prioritizes exact then personal threads', () => {
    const rows = [{ id: id(1), display_name: 'example' }, { id: id(2), username: 'ExAm' },
        { id: id(5), username: 'Exam' }, { id: id(6), username: 'AnExample' },
        { id: id(7), username: 'Exam' }, { id: id(8), player_number: '1234567' }];
    assert.deepEqual(search.rankPeople([...rows, ...rows], [direct], ' @EXam ', id(5), [id(7)]).map(r => r.id),
        [id(2), id(6), id(1)]);
    assert.equal(search.rankPeople(rows, [], '#1234567', id(5))[0].display_name, 'Player #1234567');
    assert.deepEqual(search.matchedParts('ab. AB.', 'ab.'), ['', 'ab.', ' ', 'AB.', '']);
    assert.deepEqual(search.matchedParts('A+B', 'a+b'), ['', 'A+B', '']);
});

test('real search markup preserves safe, explicit names, handles, number, keyboard selection and highlights', () => {
    for (const dark of [false, true]) {
        const colors = theme.getTheme(dark);
        const html = renderToStaticMarkup(React.createElement(SearchBar, {
            value: 'exam', searchResults: [{ id: id(1), display_name: 'Exam<ple>', username: 'example', player_number: 1234567 }],
            theme: colors,
        }));
        assert.match(html, /<button type="button"/);
        assert.match(html, /Exam<\/mark>&lt;ple&gt;/);
        assert.match(html, /@<mark /);
        assert.match(html, /Player #1234567/);
        assert.equal(html.slice(html.indexOf('<button')).split('color:' + (dark ? '#FFFFFF' : '#000000')).length - 1, 6);
    }
});

test('a trusted card requires the signed-in recipient, exact direct thread, sender and unmodified message', () => {
    const { threadReceipt, depositThreads } = deposits;
    assert.equal(threadReceipt(inbox.index, direct, msg), row);
    assert.equal(threadReceipt(inbox.index, direct), row);
    for (const changes of [{ recipient_id: id(7) }, { player_id: id(5) }, { club_id: null }, { message_id: 'bad' }]) {
        assert.equal(depositThreads([{ ...row, ...changes }], id(5)).byThread.size, 0);
    }
    assert.equal(depositThreads([row], id(5), [id(6)]).byMessage.size, 0);
    for (const change of [{ is_group: true }, { isRequest: true }, { isAccounting: true },
        { otherUser: { id: id(6), is_club_identity: true } }, { otherUser: { id: id(9) } }]) {
        assert.equal(threadReceipt(inbox.index, { ...direct, ...change }, msg), null);
    }
    for (const change of [{ id: id(9) }, { sender_id: id(8) }, { conversation_id: id(7) },
        { is_deleted: true }, { is_unsent: true }, { is_edited: true }]) {
        assert.equal(threadReceipt(inbox.index, direct, { ...msg, ...change, media_metadata: {
            source: 'promo_deposit_request', request_id: id(1), club_id: id(4),
        } }), null);
    }
});

test('unread before pins, one entry per thread, match by number or handle', () => {
    const seen = { ...row, unread: false, username: 'Other', player_number: '989', conversation_id: id(8), message_id: id(9) };
    const index = deposits.depositThreads([seen, { ...row, unread: false, message_id: id(7) }, row], id(5));
    assert.deepEqual(deposits.filteredDeposits(index, [id(8)], '', false), [row, seen]);
    assert.deepEqual(deposits.filteredDeposits(index, [], '#989', true), []);
    assert.deepEqual(deposits.filteredDeposits(index, [], '@other', false), [seen]);
    assert.deepEqual(deposits.filteredDeposits(index, [], '12345', false), [row]);
});

test('actual filter, retry, unread, pin and request-only controls are wired, replies never auto-send', () => {
    const render = (view, props) => renderToStaticMarkup(React.createElement(view, { theme: theme.defaultTheme, inbox, ...props }));
    assert.match(render(DepositFilter), /1 Unread/);
    assert.equal(render(DepositFilter, { inbox: { index: deposits.depositThreads([], id(5)) } }), '');
    assert.match(render(DepositList, { pins: [id(2)] }), /Unpin/);
    assert.match(render(DepositList, { pins: [], inbox: { ...inbox, error: true } }), /Requests Unavailable/);
    assert.equal(render(DepositCard, { receipt: null }), '');
    const html = render(DepositCard, { receipt: row });
    assert.match(html, /href="\/hub\/user\/Example"/);
    assert.match(html, /Acknowledge/);
    assert.match(html, /Next Steps/);
    const source = read('pages/hub/messenger.js');
    const card = source.slice(source.indexOf('<DepositCard'), source.indexOf('<MessageBubble'));
    assert.match(card, /threadReceipt\(depositInbox.index, activeConversation, msg\)/);
    assert.match(card, /editingMessage \|\| draft.text \|\| draft.replyToId/);
    assert.match(card, /editContinuity\(activeConversation.id, 'draft', \{ text, replyToId: msg.id \}/);
    assert.doesNotMatch(card, /handleSendMessage/);
    assert.match(source, /people\?\.scope === workspaceKey && people.query === peopleQuery/);
    assert.match(source, /query: peopleQuery, people: true/);
    assert.match(read('pages/api/messenger/global-search.js'), /fields.push\('player_number'\)/);
    assert.equal(source.split("setSearchQuery('')").length - 1, 1, 'only a workspace change clears search automatically');
});
