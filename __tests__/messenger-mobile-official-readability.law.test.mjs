// Mobile Messenger readability & Smarter.Poker Official conversation law.
//
// Dan (2026-12-25):
// "WHEN IM ON MOBILE AND GET A MESSAGE FROM SMARTER POKER OFFICAL, I CAN NEVER
// READ IT, HALF THE SCREEN IS TAKEN BY THE TOP BECASUE OF THE STACKED FONT,
// (SMARTEROFFICIAL DON'T NEED THE SEND CHIPS CLAIM BACK) ITS JUST TAKING UP
// ROOM, AND I NEED TO BE ABLE TO ACTUALLY READ AND SCROLL AND SEE THE MESSAGE"
//
// Pinned root causes:
// 1. Mobile chat header ([data-messenger-chat-header]) and floating dock header
//    never use mid-word wrapping (whiteSpace: 'normal' + overflowWrap: 'anywhere')
//    on account names or @aliases, which stacked "Smarter.Poker Official" and
//    "@smarterpoker" into 11 vertical lines beside 40px action buttons.
// 2. Official Smarter.Poker platform accounts (Smarter.Poker Official & Support)
//    never receive Kings Club cashier controls (Send Chips / Claim Back),
//    Kings Club member admin links, call buttons, or club relationship tags.
// 3. Multi-line messages preserve line breaks in .messenger-page, tall messages
//    open aligned to their top rather than skipping straight to the bottom 3
//    lines, continuity-bar collapses when empty or already opened at firstUnread,
//    and mobile touch scrolling is isolated (overscrollBehaviorY: 'contain',
//    touchAction: 'pan-y') without ResizeObserver snap-back during touch drag.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
    OFFICIAL_MESSENGER_IDS,
    dockAccount,
    dockProfilePath,
    isOfficialMessengerAccount,
} from '../src/components/messenger/dock/dockState.mjs';
import { messengerAccounts } from '../src/lib/server/messengerAccounts.mjs';
import { SUPPORT_ID } from '../src/lib/messenger/arenaRewards.mjs';
import { ALERT_SENDER_ID } from '../src/lib/ops/ownerMessenger.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const KINGS_CLUB_ID = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
const VIEWER_ID = '47965354-0e56-43ef-931c-ddaab82af765';
const PLAYER_ID = '00000000-0000-4000-8000-000000000099';

function compileComponent(rel, resolveModule) {
    const code = ts.transpileModule(read(rel), {
        fileName: rel.endsWith('.jsx') ? rel : `${rel}.jsx`,
        compilerOptions: {
            jsx: ts.JsxEmit.ReactJSX,
            module: ts.ModuleKind.CommonJS,
            esModuleInterop: true,
            target: ts.ScriptTarget.ES2022,
        },
    }).outputText;
    const mod = { exports: {} };
    new Function('require', 'module', 'exports', code)(
        (specifier) => (resolveModule && resolveModule(specifier)) || require(specifier),
        mod,
        mod.exports
    );
    return mod.exports;
}

test('isOfficialMessengerAccount identifies Smarter.Poker Official and Support, never ordinary players or groups', () => {
    assert.ok(OFFICIAL_MESSENGER_IDS.includes(ALERT_SENDER_ID));
    assert.ok(OFFICIAL_MESSENGER_IDS.includes(SUPPORT_ID));

    assert.equal(isOfficialMessengerAccount({
        id: 'conv-1',
        pokerAlias: 'smarterpoker',
        otherUser: { id: ALERT_SENDER_ID, username: 'smarterpoker', display_name: 'Smarter.Poker Official' },
    }), true);
    assert.equal(isOfficialMessengerAccount({
        id: 'conv-2',
        otherUser: { id: SUPPORT_ID, username: 'support', display_name: 'Smarter.Poker Support' },
    }), true);
    assert.equal(isOfficialMessengerAccount({
        id: 'conv-3',
        pokerAlias: '@SmarterPokerOfficial',
        otherUser: { id: '00000000-0000-4000-8000-000000000077', username: 'SmarterPokerOfficial' },
    }), true);

    // Ordinary human/horse players, group chats, accounting threads and club pages are NOT official platform accounts.
    assert.equal(isOfficialMessengerAccount({
        id: 'conv-player',
        pokerAlias: 'RiverShark',
        otherUser: { id: PLAYER_ID, username: 'RiverShark', display_name: 'River Shark' },
    }), false);
    assert.equal(isOfficialMessengerAccount({
        id: 'conv-group',
        is_group: true,
        otherUser: { id: ALERT_SENDER_ID, username: 'smarterpoker' },
    }), false);
    assert.equal(isOfficialMessengerAccount({
        id: 'conv-acct',
        isAccounting: true,
        otherUser: { id: ALERT_SENDER_ID, username: 'smarterpoker' },
    }), false);
    assert.equal(isOfficialMessengerAccount({
        id: 'conv-club',
        otherUser: { id: ALERT_SENDER_ID, username: 'smarterpoker', is_club_identity: true },
    }), false);
});

test('Smarter.Poker Official and Support never receive Kings Club Send Chips or Claim Back controls', async () => {
    const officialConv = {
        id: '00000000-0000-4000-8000-000000000001',
        otherUser: { id: ALERT_SENDER_ID, display_name: 'Smarter.Poker Official', username: 'smarterpoker' },
    };
    const supportConv = {
        id: '00000000-0000-4000-8000-000000000002',
        otherUser: { id: SUPPORT_ID, display_name: 'Smarter.Poker Support', username: 'support' },
    };
    const playerConv = {
        id: '00000000-0000-4000-8000-000000000003',
        otherUser: { id: PLAYER_ID, display_name: 'River Shark', username: 'rivershark' },
    };

    const profilesData = [
        { id: ALERT_SENDER_ID, username: 'smarterpoker', full_name: 'Smarter.Poker Official' },
        { id: SUPPORT_ID, username: 'support', full_name: 'Smarter.Poker Support' },
        { id: PLAYER_ID, username: 'rivershark', full_name: 'River Shark' },
    ];
    const db = {
        from: () => ({ select: () => ({ in: () => ({ data: profilesData, error: null }) }) }),
    };
    const caller = { rpc: async () => ({ data: true, error: null }) };
    const workspace = {
        conversations: [officialConv, supportConv, playerConv],
        clubs: [{ id: KINGS_CLUB_ID, canManage: true }],
    };

    await messengerAccounts(db, caller, VIEWER_ID, workspace);

    // Server projection: official accounts never receive kingsManager, regular players still do.
    assert.equal(officialConv.kingsManager, undefined);
    assert.equal(supportConv.kingsManager, undefined);
    assert.deepEqual(playerConv.kingsManager, { viewerId: VIEWER_ID, playerId: PLAYER_ID });

    // Even if stale kingsManager metadata existed on an official thread, dockAccount and MessengerChips refuse it.
    const staleOfficial = {
        ...officialConv,
        kingsManager: { viewerId: VIEWER_ID, playerId: ALERT_SENDER_ID },
    };
    const officialAccount = dockAccount(staleOfficial, VIEWER_ID, 'Smarter.Poker Official');
    assert.equal(officialAccount.adminPath, undefined);
    assert.equal(dockProfilePath(staleOfficial), '/hub/user/smarterpoker');

    const playerAccount = dockAccount(playerConv, VIEWER_ID, 'River Shark');
    assert.equal(playerAccount.adminPath, `/hub/club-arena/clubs/kings-club/members/${PLAYER_ID}`);

    const dockStateMod = await import('../src/components/messenger/dock/dockState.mjs');
    const chipTransferMod = await import('../src/components/messenger/dock/messengerChipTransfer.mjs');
    const MessengerChips = compileComponent('src/components/messenger/dock/MessengerChips.jsx', (spec) => {
        if (spec === './dockState.mjs') return dockStateMod;
        if (spec === './messengerChipTransfer.mjs') return chipTransferMod;
        return null;
    }).default;

    const officialMarkup = renderToStaticMarkup(React.createElement(MessengerChips, {
        db: {},
        viewer: VIEWER_ID,
        conversation: staleOfficial,
        account: { ...officialAccount, adminPath: `/hub/club-arena/clubs/kings-club/members/${ALERT_SENDER_ID}` },
    }));
    assert.equal(officialMarkup, '', 'MessengerChips must render nothing for Smarter.Poker Official');

    const playerMarkup = renderToStaticMarkup(React.createElement(MessengerChips, {
        db: {},
        viewer: VIEWER_ID,
        conversation: playerConv,
        account: playerAccount,
    }));
    assert.match(playerMarkup, /Send Chips/);
    assert.match(playerMarkup, /Claim Back/);
});

test('mobile chat header never stacks names or aliases vertically and suppresses call/relationship clutter on official threads', () => {
    const page = read('pages/hub/messenger.js');
    const headerStart = page.indexOf('{/* Chat Header */}');
    const headerEnd = page.indexOf('{/* Message Search Bar */}', headerStart);
    assert.ok(headerStart > 0 && headerEnd > headerStart);
    const header = page.slice(headerStart, headerEnd);

    // Regression guard: never switch whiteSpace to 'normal' when account.alias exists in the chat header.
    assert.doesNotMatch(header, /whiteSpace:\s*account\.alias\s*\?\s*'normal'/);
    assert.match(header, /data-user-content title=\{accountLabel\} style=\{\{[^}]*whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'/);
    assert.match(header, /key="account-alias" data-user-content style=\{\{[^}]*whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis'/);

    // Official platform threads suppress Voice/Video call controls and club relationship tags.
    assert.match(header, /!isOfficialAccount && activeConversation\.relationshipTags\?\.length > 0/);
    assert.match(header, /!activeConversation\.is_group && !isOfficialAccount/);

    // Floating dock CSS and MessengerChat mirror the single-line header and official call guard.
    const dockCss = read('src/components/messenger/dock/MessengerDock.css');
    const dockStrongRule = dockCss.match(/\.dock-chat-header\[data-account\]\s+\.dock-chat-person\s+strong\s*\{([^}]*)\}/);
    assert.ok(dockStrongRule, 'dock-chat-header strong rule must exist');
    assert.match(dockStrongRule[1], /white-space:\s*nowrap/);
    assert.doesNotMatch(dockStrongRule[1], /white-space:\s*normal/);

    const dockChat = read('src/components/messenger/dock/MessengerChat.jsx');
    assert.match(dockChat, /const official = isOfficialMessengerAccount\(conversation\);/);
    assert.match(dockChat, /!official && !conversation\.is_group/);
    assert.match(dockChat, /!official && conversation\.relationshipTags\?\.length > 0/);
});

test('mobile message pane preserves multi-line breaks, collapses redundant unread jump bars, and protects touch scrolling', () => {
    const page = read('pages/hub/messenger.js');

    // Multi-line messages (tickets, bug reports, critical alerts) keep line breaks on /hub/messenger.
    assert.match(page, /\.messenger-page\s+\.sp-message-row\s+\[data-user-content\]\s*>\s*span\s*\{[\s\S]*?white-space:\s*pre-wrap/);
    // Wider mobile bubbles so phone screens do not waste 30%+ horizontal width.
    assert.match(page, /\.messenger-page\s+\.sp-message-row\s*>\s*div\[style\*="max-width"\]\s*\{\s*max-width:\s*82%\s*!important;/);

    // Continuity bar collapses when empty and does not render Jump To First Unread when already anchored at firstUnread.
    assert.match(page, /Boolean\(firstUnreadMessageId \|\| hasNewerMessages \|\| historyError\) && <div key="continuity-bar"/);
    assert.match(page, /result\.firstUnreadMessageId && result\.firstUnreadMessageId !== target/);

    // Scroll container isolates mobile touch scrolling and aligns tall messages to their top instead of jumping to the bottom 3 lines.
    assert.match(page, /WebkitOverflowScrolling:\s*'touch'/);
    assert.match(page, /overscrollBehaviorY:\s*'contain'/);
    assert.match(page, /touchAction:\s*'pan-y'/);
    assert.match(page, /lastRow\.getBoundingClientRect\(\)\.height > container\.clientHeight \* 0\.85/);
    assert.match(page, /!userTouchScrollingRef\.current/);
});
