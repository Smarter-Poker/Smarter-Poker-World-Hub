// Mobile Messenger readability & Smarter.Poker Official conversation law.
//
// Dan (2026-12-25):
// "WHEN IM ON MOBILE AND GET A MESSAGE FROM SMARTER POKER OFFICAL, I CAN NEVER
// READ IT, HALF THE SCREEN IS TAKEN BY THE TOP BECASUE OF THE STACKED FONT,
// (SMARTEROFFICIAL DON'T NEED THE SEND CHIPS CLAIM BACK) ITS JUST TAKING UP
// ROOM, AND I NEED TO BE ABLE TO ACTUALLY READ AND SCROLL AND SEE THE MESSAGE
// AND AI CAN'T. (SEE ATTACHED IMAGE) AND FULLY FIX THESE ISSUES."
//
// Pinned root causes & permanent guards:
// 1. Mobile chat header ([data-messenger-chat-header]) and floating dock header
//    never use mid-word wrapping (whiteSpace: 'normal' + overflowWrap: 'anywhere')
//    on account names or @aliases, which stacked "Smarter.Poker Official" and
//    "@smarterpoker" into 11 vertical lines beside 40px action buttons.
// 2. Official Smarter.Poker platform accounts (Smarter.Poker Official & Support)
//    never receive Kings Club cashier controls (Send Chips / Claim Back),
//    Kings Club member admin links, call buttons, or club relationship tags
//    from server projections (messengerAccounts, enrichMessengerClubRelationships)
//    or client surfaces (dockAccount, MessengerChips, messenger.js, MessengerChat).
// 3. Multi-line messages preserve line breaks in .messenger-page, mobile message
//    rows wrap timestamps beneath calc(100% - 36px) bubbles without horizontal
//    overflow, tall messages (> 75% viewport) open aligned to their top rather
//    than skipping to the bottom 3 lines, continuity-bar collapses when empty
//    or already opened at firstUnread, async LinkPreviewCard is suppressed on
//    platform sender alerts/reports, and mobile touch/wheel scrolling is
//    isolated without ResizeObserver snap-back.
// 4. Database-routed Bug Reports from the verified platform sender render
//    one-tap Copy Report / Open Queue / Delete controls and reject any spoofed
//    sender or non-report text.
// 5. This law file must stay wired into Build Safety Gate and package.json
//    prebuild so test-file existence is backed by required CI execution.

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
import { enrichMessengerClubRelationships } from '../src/lib/messengerClubRelationships.mjs';
import { SUPPORT_ID } from '../src/lib/messenger/arenaRewards.mjs';
import { ALERT_SENDER_ID } from '../src/lib/ops/ownerMessenger.mjs';
import * as reliability from '../src/lib/messenger/reliabilityIncident.mjs';
import * as accounting from '../src/lib/accountingMessage.mjs';
import * as messageMedia from '../src/lib/messenger/messageMedia.mjs';
import * as liveInvite from '../src/lib/messenger/liveInvite.mjs';
import * as callReceipt from '../src/lib/messenger/callReceipt.mjs';
import * as unionEco from '../src/lib/unionEco.mjs';
import * as invoiceDisplay from '../src/lib/invoiceDisplay.mjs';
import * as messengerReactions from '../src/lib/messengerReactions.mjs';

const require = createRequire(import.meta.url);
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');
const ts = require('typescript');

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');
const KINGS_CLUB_ID = 'a41434bb-8d0c-400a-8f0d-e8b3d65afed4';
const VIEWER_ID = '47965354-0e56-43ef-931c-ddaab82af765';
const PLAYER_ID = '00000000-0000-4000-8000-000000000099';
const TICKET_ID = 'a656c500-b763-49d4-bcca-55638b339bf8';

function compileComponent(rel, resolveModule) {
    const code = ts.transpileModule(read(rel), {
        fileName: rel.endsWith('.jsx') || rel.endsWith('.js') ? rel : `${rel}.jsx`,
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

test('Smarter.Poker Official and Support never receive Kings Club Send Chips, Claim Back, or club relationship tags', async () => {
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

    // Server club relationship enrichment skips official platform accounts completely.
    const queriedPeers = [];
    const enriched = await enrichMessengerClubRelationships({
        rpc: async (_fn, args) => {
            queriedPeers.push(...args.p_peers);
            return {
                data: args.p_peers.map((peerId) => ({
                    peer_user_id: peerId,
                    club_id: KINGS_CLUB_ID,
                    club_name: 'Kings Club',
                    role: 'owner',
                    is_upline: false,
                    label: 'Owner Of Kings Club',
                })),
                error: null,
            };
        },
    }, VIEWER_ID, [officialConv, supportConv, playerConv]);
    assert.deepEqual(queriedPeers, [PLAYER_ID], 'RPC must never query club relationship tags for official platform accounts');
    assert.deepEqual(enriched[0].relationshipTags, []);
    assert.deepEqual(enriched[1].relationshipTags, []);
    assert.equal(enriched[2].relationshipTags.length, 1);

    // Defense-in-depth: even if stale kingsManager metadata existed on an official thread, dockAccount and MessengerChips refuse it.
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

test('routed Bug Reports from Smarter.Poker Official render one-tap Copy Report and Open Queue controls and refuse spoofed senders', () => {
    const routedContent = [
        'Bug Report [HIGH]',
        'Subject: Mobile Messenger Stacked Font',
        'Reference: BUG-A656C500',
        'Reporter: Dan (@smarterpoker)',
        'Priority: High',
        'Page: /hub/messenger',
        '',
        'Half the screen is taken by the top stacked header.',
        '',
        'Open Ticket Queue: https://smarter.poker/admin?tab=players',
        `Record: live_help_tickets ${TICKET_ID}`,
        'Reporter Profile: https://smarter.poker/hub/user/smarterpoker',
    ].join('\n');

    assert.deepEqual(reliability.officialBugReportControls({
        id: '11111111-0000-4000-8000-000000000001',
        sender_id: ALERT_SENDER_ID,
        content: routedContent,
    }), { queueHref: '/admin?tab=players' });

    // Spoofed sender, deleted message, reliability_incident message, or ordinary text must return null.
    assert.equal(reliability.officialBugReportControls({
        id: '11111111-0000-4000-8000-000000000002',
        sender_id: PLAYER_ID,
        content: routedContent,
    }), null);
    assert.equal(reliability.officialBugReportControls({
        id: '11111111-0000-4000-8000-000000000003',
        sender_id: ALERT_SENDER_ID,
        is_deleted: true,
        content: routedContent,
    }), null);
    assert.equal(reliability.officialBugReportControls({
        id: '11111111-0000-4000-8000-000000000004',
        sender_id: ALERT_SENDER_ID,
        content: 'AI AGENT NEEDED\nPlain alert text without a routed ticket record.',
    }), null);
    assert.equal(reliability.officialBugReportControls({
        id: '11111111-0000-4000-8000-000000000005',
        sender_id: ALERT_SENDER_ID,
        content: routedContent,
        media_metadata: { kind: 'reliability_incident', incident_id: TICKET_ID },
    }), null);

    // Render real MessageBubble with OfficialBugReportControls.
    const Anchor = ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children);
    const Nothing = () => null;
    const theme = { card: '#fff', text: '#111', border: '#ccc', textSec: '#555', blue: '#07f', otherBubble: '#eee', ownBubble: '#07f', hoverBg: '#ddd', red: '#c00' };
    const clipboardMod = compileComponent('src/lib/clipboard.js');
    const copyBtnMod = compileComponent('src/components/reliability/CopyAgentHandoffButton.jsx', (spec) =>
        spec === '../../lib/clipboard' ? clipboardMod : null
    );
    const shared = (spec) => ({
        'next/link': { __esModule: true, default: Anchor },
        '../../lib/supabase': { supabase: { rpc: async () => ({ data: null, error: null }) } },
        '../../lib/messenger/reliabilityIncident.mjs': reliability,
        '../reliability/CopyAgentHandoffButton': copyBtnMod,
        './CopyAgentHandoffButton': copyBtnMod,
    })[spec];
    const controlsMod = compileComponent('src/components/messenger/ReliabilityIncidentControls.jsx', shared);
    const MessageBubble = compileComponent('src/components/messenger/MessageBubble.js', (spec) => shared(spec) || ({
        './ReliabilityIncidentControls': controlsMod,
        './MediaViewer': { __esModule: true, default: Nothing, ATTACHMENT_ATTRIBUTE: 'data-attachment' },
        './MessengerTheme': { defaultTheme: theme },
        './Avatar': { Avatar: Nothing },
        './InvoicePaymentStatus': { __esModule: true, default: Nothing },
        './AccountingInvoiceCard': { __esModule: true, default: Nothing },
        './AgentStatementCard': { __esModule: true, default: Nothing },
        './CashoutRequestActions': { __esModule: true, default: Nothing, formatChips: String },
        '../../lib/authUtils': { getAccessToken: () => null, authedFetch: async () => ({}) },
        '../../lib/accountingMessage.mjs': accounting,
        '../../lib/messenger/messageMedia.mjs': messageMedia,
        '../../lib/messenger/useMessageAttachmentSrc': { useMessageAttachmentSrc: (u) => ({ src: u || null, status: u ? 'ready' : 'unavailable' }) },
        '../../lib/messenger/liveInvite.mjs': liveInvite,
        '../../lib/messenger/callReceipt.mjs': callReceipt,
        '../../lib/unionEco.mjs': unionEco,
        '../../lib/invoiceDisplay.mjs': invoiceDisplay,
        '../../lib/messengerReactions.mjs': messengerReactions,
        './InvoiceReminderCard': { __esModule: true, default: Nothing },
    })[spec]).MessageBubble;

    const html = renderToStaticMarkup(React.createElement(MessageBubble, {
        message: {
            id: '11111111-0000-4000-8000-000000000001',
            conversation_id: 'dddddddd-0000-4000-8000-000000000004',
            sender_id: ALERT_SENDER_ID,
            message_type: 'text',
            content: routedContent,
            created_at: '2026-12-25T22:30:00Z',
        },
        isOwn: false,
        showAvatar: true,
        isLastInGroup: true,
        sender: { username: 'smarterpoker', is_vip: true },
        currentUserId: VIEWER_ID,
        onDelete: () => Promise.resolve(true),
        theme,
    }));

    assert.match(html, /data-testid="official-bug-report-controls"/);
    assert.match(html, /data-testid="open-bug-queue"[^>]*>Open Queue<\/a>/);
    assert.match(html, /data-testid="copy-bug-report"[^>]*>Copy Report<\/button>/);
    assert.match(html, /data-testid="official-bug-report-text"/);
    assert.match(html, /data-testid="delete-reliability-message"/);

    // Spoofed message with identical text from an ordinary user gets zero controls.
    const spoofedHtml = renderToStaticMarkup(React.createElement(MessageBubble, {
        message: {
            id: '11111111-0000-4000-8000-000000000002',
            conversation_id: 'dddddddd-0000-4000-8000-000000000004',
            sender_id: PLAYER_ID,
            message_type: 'text',
            content: routedContent,
            created_at: '2026-12-25T22:30:00Z',
        },
        isOwn: false,
        showAvatar: true,
        isLastInGroup: true,
        sender: { username: 'rivershark' },
        currentUserId: VIEWER_ID,
        onDelete: () => Promise.resolve(true),
        theme,
    }));
    assert.doesNotMatch(spoofedHtml, /official-bug-report-controls|copy-bug-report|open-bug-queue|delete-reliability-message/);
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
    assert.match(dockCss, /\.dock-chat-messages\s*\{[\s\S]*?-webkit-overflow-scrolling:\s*touch;[\s\S]*?touch-action:\s*pan-y;/);

    const dockChat = read('src/components/messenger/dock/MessengerChat.jsx');
    assert.match(dockChat, /const official = isOfficialMessengerAccount\(conversation\);/);
    assert.match(dockChat, /!official && !conversation\.is_group/);
    assert.match(dockChat, /!official && conversation\.relationshipTags\?\.length > 0/);
    assert.match(dockChat, /lastRow\.getBoundingClientRect\(\)\.height > scroll\.current\.clientHeight \* 0\.75/);
});

test('mobile message pane preserves multi-line breaks, prevents horizontal bubble overflow, collapses redundant unread jump bars, and protects scrolling', () => {
    const page = read('pages/hub/messenger.js');

    // Multi-line messages (tickets, bug reports, critical alerts) keep line breaks on /hub/messenger.
    assert.match(page, /\.messenger-page\s+\.sp-message-row\s+\[data-user-content\]\s*>\s*span\s*\{[\s\S]*?white-space:\s*pre-wrap/);
    // Mobile message rows wrap timestamps beneath calc(100% - 36px) bubbles so 375px screens get full width without horizontal overflow.
    assert.match(page, /\.messenger-page\s+\.sp-message-row\s*\{[\s\S]*?flex-wrap:\s*wrap;/);
    assert.match(page, /\.messenger-page\s+\.sp-message-row\s*>\s*div\[style\*="max-width"\]\s*\{\s*max-width:\s*calc\(100%\s*-\s*36px\)\s*!important;/);

    // Continuity bar collapses when empty and does not render Jump To First Unread when already anchored at firstUnread.
    assert.match(page, /Boolean\(firstUnreadMessageId \|\| hasNewerMessages \|\| historyError\) && <div key="continuity-bar"/);
    assert.match(page, /result\.firstUnreadMessageId && result\.firstUnreadMessageId !== target/);

    // Scroll container isolates mobile touch/wheel scrolling and aligns tall messages to their top.
    assert.match(page, /WebkitOverflowScrolling:\s*'touch'/);
    assert.match(page, /overscrollBehaviorY:\s*'contain'/);
    assert.match(page, /touchAction:\s*'pan-y'/);
    assert.match(page, /lastRow\.getBoundingClientRect\(\)\.height > container\.clientHeight \* 0\.75/);
    assert.match(page, /!userTouchScrollingRef\.current/);
    assert.match(page, /display:\s*isMobile && isOfficialAccount \? 'none' : undefined/);

    // Platform sender messages suppress async LinkPreviewCard jumps.
    const bubbleSource = read('src/components/messenger/MessageBubble.js');
    assert.match(bubbleSource, /isOfficialPlatformMessage \|\| rewardCard \|\| message\.is_deleted/);
});

test('required CI gates execute this law test and the root-cause ledger records the fix', () => {
    const workflow = read('.github/workflows/build-safety-gate.yml');
    const pkg = read('package.json');
    const ledger = read('docs/messenger/ROOT-CAUSE-AND-HARDENING-LEDGER.md');

    assert.match(workflow, /__tests__\/messenger-mobile-official-readability\.law\.test\.mjs/);
    assert.match(pkg, /"prebuild":[^\n]*__tests__\/messenger-mobile-official-readability\.law\.test\.mjs/);
    assert.match(ledger, /2026-12-25: Mobile Smarter\.Poker Official readability, stacked header, cashier bar, and scroll\/copy hardening/);
});
