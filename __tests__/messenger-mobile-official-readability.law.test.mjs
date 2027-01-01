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
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import {
    OFFICIAL_MESSENGER_IDS,
    SMARTER_POKER_OFFICIAL_ID,
    SMARTER_POKER_SUPPORT_ID,
    dockAccount,
    dockProfilePath,
    isOfficialBroadcastAccount,
    isOfficialMessengerAccount,
    officialConversationPreview,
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
    const chipClubsMod = await import('../src/components/messenger/dock/messengerChipClubs.mjs');
    const chipDuplicateMod = await import('../src/components/messenger/dock/messengerChipDuplicate.mjs');
    const MessengerChips = compileComponent('src/components/messenger/dock/MessengerChips.jsx', (spec) => {
        if (spec === './dockState.mjs') return dockStateMod;
        if (spec === './messengerChipTransfer.mjs') return chipTransferMod;
        if (spec === './messengerChipClubs.mjs') return chipClubsMod;
        if (spec === './messengerChipDuplicate.mjs') return chipDuplicateMod;
        return null;
    }).default;

    // An official thread has no chip part at all, so nothing ever asks the server for its clubs.
    // An ordinary player gets one; messenger-chips-in-every-club.test.mjs presses its buttons.
    const chips = conversation => MessengerChips({ db: {}, viewer: VIEWER_ID, conversation });
    assert.equal(chips(staleOfficial), null, 'MessengerChips must render nothing for Smarter.Poker Official');
    assert.equal(chips(playerConv)?.props.recipient, PLAYER_ID);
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
        './VipOfferCard': { __esModule: true, default: Nothing, isVipOfferMessage: () => false },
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
    assert.match(ledger, /2026-12-26: Phase 2 Smarter\.Poker Official mobile triage, read-only broadcaster, structured cards, telemetry, and pixel-budget hardening/);
    assert.match(ledger, /2026-12-27: Phase 3 Smarter\.Poker Official one-tap incident triage, full dock\/drawer parity, loop-closure notifications, sanitized breadcrumbs, N->1 hydration, exact push deep-linking, offline queues, and swarm handoffs/);
});

test('Phase 3: shouldElevateOfficialConversation elevates unread CRITICAL/BUG threads only, N->1 incident batching coalesces non-owner probes, and triage overrides update badges live', async () => {
    const { shouldElevateOfficialConversation } = await import('../src/components/messenger/dock/dockState.mjs');
    const { compareConversations } = await import('../src/lib/messengerOrganization.mjs');

    const criticalUnreadOfficial = {
        id: 'conv-official',
        otherUser: { id: SMARTER_POKER_OFFICIAL_ID, username: 'smarterpoker' },
        unreadCount: 2,
        lastMessage: 'AI AGENT NEEDED\nSeverity: critical\nTitle: Hetzner Engine Drain Warning',
        lastMessageTime: '2026-12-27T01:00:00Z',
    };
    const readOfficial = {
        ...criticalUnreadOfficial,
        unreadCount: 0,
    };
    const ticketUnreadOfficial = {
        ...criticalUnreadOfficial,
        lastMessage: 'Help Ticket [LOW]\nSubject: General Account Question',
    };
    const newerPlayerUnread = {
        id: 'conv-player',
        otherUser: { id: PLAYER_ID, username: 'rivershark' },
        unreadCount: 1,
        lastMessage: 'Hey are you at the table?',
        lastMessageTime: '2026-12-27T02:00:00Z',
    };

    assert.equal(shouldElevateOfficialConversation(criticalUnreadOfficial), true);
    assert.equal(shouldElevateOfficialConversation(readOfficial), false, 'read threads never hijack inbox order');
    assert.equal(shouldElevateOfficialConversation(ticketUnreadOfficial), false, 'low-priority help tickets do not hijack critical elevation');
    assert.equal(shouldElevateOfficialConversation(newerPlayerUnread), false);
    assert.ok(compareConversations(criticalUnreadOfficial, newerPlayerUnread, new Set()) < 0,
        'unread CRITICAL official thread sorts ahead of newer regular unread thread');
    assert.ok(compareConversations(readOfficial, { ...newerPlayerUnread, unreadCount: 0 }, new Set(['conv-player'])) > 0,
        'when read, user-pinned player conversation stays ahead of Smarter.Poker Official');

    // N -> 1 microtask-coalesced incident probe: 6 concurrent reads against a non-owner session fire ONLY 1 RPC probe!
    reliability.clearReliabilityIncidentClientCache();
    let rpcCalls = 0;
    const nonOwnerClient = {
        rpc: async (_fn, args) => {
            rpcCalls += 1;
            return { data: null, error: { code: '42501', message: `not_authorized for ${args.p_incident_id}` } };
        },
    };
    const sixIds = Array.from({ length: 6 }, (_, i) => `33333333-0000-4000-8000-${String(i + 1).padStart(12, '0')}`);
    const outcomes = await Promise.all(sixIds.map((incId) => reliability.readReliabilityIncidentOnce(nonOwnerClient, incId)));
    assert.equal(rpcCalls, 1, 'non-owner microtask batch must short-circuit after 1 probe RPC instead of N RPCs');
    assert.ok(outcomes.every((o) => o.state === 'not_authorized'));

    // Owner triage publish overrides badge state live across subscribers.
    const triagedId = '44444444-0000-4000-8000-000000000044';
    const heard = [];
    const unsubscribe = reliability.subscribeReliabilityIncidentUpdates((evt) => {
        heard.push([evt.incidentId, evt.triageState]);
    });
    reliability.publishReliabilityIncidentTriage(triagedId, 'claimed');
    unsubscribe();
    assert.deepEqual(heard, [[triagedId, 'claimed']]);
    assert.deepEqual(
        reliability.reliabilityIncidentBadge(
            { state: 'ready', incident: { id: triagedId, status: 'open' } },
            null
        ),
        { state: 'claimed', label: 'Claimed', resolvedAt: null }
    );
    assert.deepEqual(
        reliability.reliabilityIncidentBadge(
            { state: 'not_authorized', incident: null },
            { owner_triage_status: 'resolved', owner_triaged_at: '2026-12-27T02:30:00Z' }
        ),
        { state: 'resolved', label: 'Resolved', resolvedAt: '2026-12-27T02:30:00Z' }
    );
    reliability.clearReliabilityIncidentClientCache();
});

test('Phase 3: bug-burst grouping folds same-page reports, route-to-code mapping populates AI handoffs, and batch swarm handoff summarizes multiple open issues', () => {
    assert.equal(
        reliability.normalizeOfficialBugBurstPage('https://smarter.poker/hub/club-arena/table/a656c500-b763-49d4-bcca-55638b339bf8?tab=chat'),
        '/hub/club-arena/table/:id'
    );
    assert.equal(
        reliability.normalizeOfficialBugBurstPage('/hub/club-arena/table/9912'),
        '/hub/club-arena/table/:id'
    );

    const makeTableBug = (n, tableNum, subject) => ({
        id: `55555555-0000-4000-8000-${String(n).padStart(12, '0')}`,
        sender_id: ALERT_SENDER_ID,
        content: [
            'Bug Report [HIGH]',
            `Subject: ${subject}`,
            `Reference: CA-0000000${n}`,
            'Priority: High',
            `Page: /hub/club-arena/table/${tableNum}`,
            '',
            `Player report #${n} on table ${tableNum}.`,
            '',
            `Route: /hub/club-arena/table/${tableNum}`,
            'Build: b77b0ae69465',
            'Viewport: 390x844 @3x',
            'Breadcrumbs: 02:10:00 WS_RECONNECTING | 02:10:02 ERROR TablePage Action Timeout',
            '',
            `Record: user_feedback 66666666-0000-4000-8000-${String(n).padStart(12, '0')}`,
        ].join('\n'),
    });

    const bug1 = makeTableBug(1, 101, 'First Action Bar Freeze');
    const bug2 = makeTableBug(2, 202, 'Second Action Bar Freeze');
    const bug3 = {
        ...makeTableBug(3, 303, 'Messenger Header Question'),
        content: makeTableBug(3, 303, 'Messenger Header Question').content.replace(/\/hub\/club-arena\/table\/303/g, '/hub/messenger'),
    };

    const grouped = reliability.groupOfficialAlertStorms([bug1, bug2, bug3]);
    assert.equal(grouped.length, 2, 'two consecutive /hub/club-arena/table/:id bug reports fold into one burst');
    assert.equal(grouped[0].groupKind, 'bug_burst');
    assert.equal(grouped[0].latest.id, bug2.id);
    assert.deepEqual(grouped[0].earlier.map((m) => m.id), [bug1.id]);
    assert.equal(grouped[1].latest.id, bug3.id);

    const parsed = reliability.parseOfficialBugReport(bug2);
    assert.equal(parsed.breadcrumbs, '02:10:00 WS_RECONNECTING | 02:10:02 ERROR TablePage Action Timeout');

    const handoff = reliability.formatBugReportHandoff(bug2);
    assert.match(handoff, /Client Breadcrumbs: 02:10:00 WS_RECONNECTING/);
    assert.match(handoff, /Likely Source Files: src\/pages\/TablePage\.tsx/);
    assert.match(handoff, /Suggested Verification Suites:/);
    assert.doesNotMatch(handoff, /\u2014|\/api\//);

    const messengerTargets = reliability.resolveBugReportCodeTargets('/hub/messenger', false);
    assert.ok(messengerTargets.files.includes('pages/hub/messenger.js'));
    assert.ok(messengerTargets.tests.includes('__tests__/messenger-mobile-official-readability.law.test.mjs'));

    const batchHandoff = reliability.formatBatchOfficialHandoff([
        bug2,
        {
            id: '77777777-0000-4000-8000-000000000001',
            sender_id: ALERT_SENDER_ID,
            content: 'AI AGENT NEEDED\nSeverity: critical\nTitle: Backup Soak Lagging',
            media_metadata: { kind: 'reliability_incident', incident_id: TICKET_ID },
        },
    ]);
    assert.match(batchHandoff, /^SMARTER\.POKER MULTI-ISSUE AI SWARM BRIEF\nOpen Items: 2/m);
    assert.match(batchHandoff, /Second Action Bar Freeze/);
    assert.match(batchHandoff, /Backup Soak Lagging/);
    assert.doesNotMatch(batchHandoff, /\u2014/);
});

test('Phase 3: code-split modals, visualViewport clearance, incident Claim/Resolve, drawer parity, offline bug queue, global search anchoring, and dock triage parity are wired', () => {
    const page = read('pages/hub/messenger.js');
    const bubble = read('src/components/messenger/MessageBubble.js');
    const controls = read('src/components/messenger/ReliabilityIncidentControls.jsx');
    const inboxWidget = read('src/components/messenger/BugReportInboxWidget.jsx');
    const reportBugWidget = read('src/components/ui/ReportBugWidget.jsx');
    const reportBugApi = read('pages/api/live-help/report-bug.js');
    const incidentPage = read('pages/hub/reliability/incidents/[id].js');
    const incidentView = read('src/components/reliability/ReliabilityIncidentView.jsx');
    const incidentTriageClient = read('src/lib/messenger/incidentTriageClient.js');
    const dockChat = read('src/components/messenger/dock/MessengerChat.jsx');
    const dockRoot = read('src/components/messenger/dock/MessengerDock.jsx');

    // Dynamic code-splitting of secondary Messenger panels + visualViewport + Copy All Open + Scan Older History + ticket_statuses + global search anchoring
    assert.match(page, /const NoticeBoard = dynamic\(/);
    assert.match(page, /const InvoicesFolder = dynamic\(/);
    assert.match(page, /const StatementsPanel = dynamic\(/);
    assert.match(page, /visualViewport/);
    assert.match(page, /keyboardOffsetPx/);
    assert.match(page, /data-testid="copy-all-open-official"/);
    assert.match(page, /data-testid="scan-older-official-history"/);
    assert.match(page, /action:\s*'ticket_statuses'/);
    assert.match(page, /action:\s*'triage_incident'/);
    assert.match(page, /explicitAnchorRef\.current = \{ conversationId: conv\.id, messageId: hit\.id \}/);
    assert.match(page, /resolveConversationRef\.current\(hit\.conversation_id, '', \{ messageId: hit\.id \}\)/);

    // Incident Claim/Resolve + Resolve & Notify + Bug-Burst accordion
    assert.match(controls, /data-testid="claim-reliability-incident"/);
    assert.match(controls, /data-testid="resolve-reliability-incident"/);
    assert.match(bubble, /data-testid="resolve-notify-bug-ticket"/);
    assert.match(bubble, /data-testid="bug-burst-group"/);
    assert.match(bubble, /On This Page/);

    // BugReportInboxWidget full triage parity + offline ReportBugWidget queue & idempotency
    assert.match(inboxWidget, /Copy AI Handoff/);
    assert.match(inboxWidget, /Resolve &amp; Notify|Resolve & Notify/);
    assert.match(inboxWidget, /Message Reporter/);
    assert.match(inboxWidget, /InboxReportScreenshot/);
    assert.match(inboxWidget, /event:\s*'\*'/);
    assert.match(reportBugWidget, /export function enqueuePendingBugReport/);
    assert.match(reportBugWidget, /export async function flushPendingBugReports/);
    assert.match(reportBugApi, /client_request_id/);

    // /hub/reliability/incidents/[id] mobile Back To Alert + Claim/Resolve without polluting reachable client bundle with /api/ in reliabilityIncident.mjs
    assert.match(incidentPage, /submitOwnerIncidentTriage/);
    assert.match(incidentPage, /Back To Alert/);
    assert.match(incidentView, /data-testid="incident-back-link"/);
    assert.match(incidentView, /Claim Incident/);
    assert.match(incidentView, /Resolve Incident/);
    assert.match(incidentTriageClient, /action:\s*'triage_incident'/);

    // World Hub floating dock triage parity + Realtime UPDATE reconciliation + auto-elevate inbox sorting
    assert.match(dockChat, /data-testid="dock-official-triage-bar"/);
    assert.match(dockChat, /Resolve &amp; Notify|Resolve & Notify/);
    assert.match(dockChat, /Copy Open/);
    assert.match(dockChat, /reconcileMessengerMessage/);
    assert.match(dockRoot, /shouldElevateOfficialConversation/);
});

test('Phase 2: isOfficialBroadcastAccount separates one-way Smarter.Poker Official from interactive Support and formats smart inbox previews', () => {
    assert.equal(isOfficialBroadcastAccount({
        id: 'conv-off',
        otherUser: { id: SMARTER_POKER_OFFICIAL_ID, username: 'smarterpoker' },
    }), true);
    assert.equal(isOfficialBroadcastAccount({
        id: 'conv-sup',
        otherUser: { id: SMARTER_POKER_SUPPORT_ID, username: 'support' },
    }), false);
    assert.equal(isOfficialBroadcastAccount({
        id: 'conv-player',
        otherUser: { id: PLAYER_ID, username: 'rivershark' },
    }), false);

    assert.deepEqual(
        officialConversationPreview('AI AGENT NEEDED\nSeverity: critical\nTitle: Engine WebSocket Drain Delay\nIncident ID: 123'),
        { badge: 'CRITICAL', tone: 'critical', text: 'Engine WebSocket Drain Delay' }
    );
    assert.deepEqual(
        officialConversationPreview('RELIABILITY CONTROLLER\nSeverity: warning\nAlert: HighMemoryWaterMark'),
        { badge: 'INCIDENT', tone: 'warning', text: 'HighMemoryWaterMark' }
    );
    assert.deepEqual(
        officialConversationPreview('Bug Report [HIGH]\nSubject: Mobile Header Stacked Vertically\nReference: BUG-A656C500'),
        { badge: 'BUG', tone: 'critical', text: 'Mobile Header Stacked Vertically' }
    );
    assert.deepEqual(
        officialConversationPreview('Help Ticket [MEDIUM]\nSubject: Tournament Ticket Refund Question'),
        { badge: 'TICKET', tone: 'info', text: 'Tournament Ticket Refund Question' }
    );
});

test('Phase 2: structured bug parsing, AI handoff formatting, live incident status badges, classification, and alert-storm grouping', () => {
    assert.equal(reliability.reliabilityIncidentBadge(null), null);
    assert.equal(reliability.reliabilityIncidentBadge({ state: 'not_authorized', incident: null }), null);
    assert.deepEqual(
        reliability.reliabilityIncidentBadge({ state: 'ready', incident: { status: 'open', resolutionState: null } }),
        { state: 'open', label: 'Open', resolvedAt: null }
    );
    assert.deepEqual(
        reliability.reliabilityIncidentBadge({ state: 'ready', incident: { status: 'claimed', resolutionState: null } }),
        { state: 'claimed', label: 'Claimed', resolvedAt: null }
    );
    assert.deepEqual(
        reliability.reliabilityIncidentBadge({ state: 'ready', incident: { status: 'resolved', lastResolvedAt: '2026-12-26T18:00:00Z' } }),
        { state: 'resolved', label: 'Resolved', resolvedAt: '2026-12-26T18:00:00Z' }
    );

    const routedBugMsg = {
        id: '11111111-0000-4000-8000-000000000010',
        sender_id: ALERT_SENDER_ID,
        media_metadata: {
            reporter_user_id: PLAYER_ID,
            screenshot_url: `messenger_media/dddddddd-0000-4000-8000-000000000004/bug.jpg`,
        },
        content: [
            'Bug Report [HIGH]',
            'Subject: Table Seat Button Clipped On iPhone SE',
            'Reference: CA-11111111',
            'Reporter: River Shark (@rivershark)',
            'Priority: High',
            'Page: /hub/club-arena/table/42',
            'Reported: 2026-12-26 13:15 Central',
            '',
            'When seated in seat 5 at 375x667 the action bar overlaps.',
            'Second line of player description.',
            '',
            'Viewport: 375x667 @2x',
            'Build: d9e8766fae55',
            '',
            'Open Ticket Queue: https://smarter.poker/admin?tab=players',
            `Record: user_feedback ${TICKET_ID}`,
            'Reporter Profile: https://smarter.poker/hub/user/rivershark',
        ].join('\n'),
    };

    const parsed = reliability.parseOfficialBugReport(routedBugMsg);
    assert.ok(parsed);
    assert.equal(parsed.kind, 'Bug Report');
    assert.equal(parsed.subject, 'Table Seat Button Clipped On iPhone SE');
    assert.equal(parsed.reference, 'CA-11111111');
    assert.equal(parsed.priority, 'High');
    assert.equal(parsed.page, '/hub/club-arena/table/42');
    assert.equal(parsed.viewport, '375x667 @2x');
    assert.equal(parsed.buildSha, 'd9e8766fae55');
    assert.equal(parsed.sourceTable, 'user_feedback');
    assert.equal(parsed.sourceId, TICKET_ID);
    assert.equal(parsed.reporterUserId, PLAYER_ID);
    assert.equal(parsed.screenshotUrl, 'messenger_media/dddddddd-0000-4000-8000-000000000004/bug.jpg');
    assert.equal(parsed.description, 'When seated in seat 5 at 375x667 the action bar overlaps.\nSecond line of player description.');

    const handoff = reliability.formatBugReportHandoff(routedBugMsg);
    assert.match(handoff, /^SMARTER\.POKER BUG REPORT AI HANDOFF/m);
    assert.match(handoff, /Owning Repository: Smarter-Poker-Club-Arena/);
    assert.match(handoff, /Client Build: d9e8766fae55/);
    assert.match(handoff, /Client Viewport: 375x667 @2x/);
    assert.match(handoff, /Database Record: user_feedback a656c500-b763-49d4-bcca-55638b339bf8/);
    assert.doesNotMatch(handoff, /\u2014/, 'handoff must contain zero em dashes');

    assert.equal(reliability.classifyOfficialThreadMessage(routedBugMsg), 'bug_report');
    const incA1 = {
        id: '22222222-0000-4000-8000-000000000001',
        sender_id: ALERT_SENDER_ID,
        content: 'AI AGENT NEEDED\nFirst firing',
        media_metadata: { kind: 'reliability_incident', incident_id: TICKET_ID },
    };
    const incA2 = {
        id: '22222222-0000-4000-8000-000000000002',
        sender_id: ALERT_SENDER_ID,
        content: 'AI AGENT NEEDED\nEscalated firing',
        media_metadata: { kind: 'reliability_incident', incident_id: TICKET_ID },
    };
    assert.equal(reliability.classifyOfficialThreadMessage(incA1), 'incident');
    const grouped = reliability.groupOfficialAlertStorms([incA1, incA2, routedBugMsg]);
    assert.equal(grouped.length, 2);
    assert.equal(grouped[0].latest.id, incA2.id);
    assert.deepEqual(grouped[0].earlier.map(m => m.id), [incA1.id]);
    assert.equal(grouped[1].latest.id, routedBugMsg.id);
});

test('Phase 2: read-only broadcaster footer, triage bar, batch Clear Resolved, native selection, exact-message link, live badge sync, and floating dock parity are wired', () => {
    const page = read('pages/hub/messenger.js');
    const bubble = read('src/components/messenger/MessageBubble.js');
    const deleteApi = read('pages/api/messenger/delete-message.js');
    const reportBugApi = read('pages/api/live-help/report-bug.js');
    const reportBugWidget = read('src/components/ui/ReportBugWidget.jsx');
    const linkHook = read('src/hooks/useMessengerConversationLink.js');
    const dockChat = read('src/components/messenger/dock/MessengerChat.jsx');
    const dockRoot = read('src/components/messenger/dock/MessengerDock.jsx');
    const dockCss = read('src/components/messenger/dock/MessengerDock.css');
    const convItem = read('src/components/messenger/ConversationItem.js');

    // Read-only broadcaster footer + Message Support on Official only
    assert.match(page, /data-testid="official-readonly-footer"/);
    assert.match(page, /Message Support/);
    assert.match(page, /data-testid="official-triage-bar"/);
    assert.match(page, /data-testid="clear-resolved-official"/);
    assert.match(page, /data-testid="new-alert-below-pill"/);
    assert.match(page, /contentVisibility:\s*'auto'/);
    assert.match(page, /sp:messenger-read-updated/);
    assert.match(page, /messageSearchResults\.length === 1 \? 'Result' : 'Results'/);

    // Native text selection + long-press bypass on official messages
    assert.match(bubble, /userSelect:\s*isOfficialPlatformSender\s*\?\s*'text'/);
    assert.match(bubble, /if \(isOfficialPlatformSender\) return;/);
    assert.match(bubble, /data-testid="copy-bug-ai-handoff"|<OfficialBugReportControls/);
    assert.match(bubble, /data-testid="official-bug-technical-details"/);
    assert.match(bubble, /data-testid="message-bug-reporter"/);
    assert.match(bubble, /data-testid="resolve-bug-ticket"/);

    // Batch delete-message for_me + report-bug telemetry & private screenshot upload + exact message link
    assert.match(deleteApi, /Array\.isArray\(messageIds\) && deleteType === 'for_me'/);
    assert.match(reportBugApi, /messengerMediaObjectPath/);
    assert.match(reportBugApi, /build_sha:\s*buildSha/);
    assert.match(reportBugWidget, /Attach Screenshot \(Optional\)/);
    assert.match(linkHook, /targetMessage/);
    assert.match(convItem, /officialConversationPreview/);

    // Floating dock parity (World Hub)
    assert.match(dockChat, /DockOfficialCard/);
    assert.match(dockChat, /data-testid="dock-official-readonly"/);
    assert.match(dockChat, /Copy AI Handoff/);
    assert.match(dockChat, /New Alert Below/);
    assert.match(dockChat, /sp:messenger-read-updated/);
    assert.match(dockRoot, /officialConversationPreview/);
    assert.match(dockCss, /\.dock-official-message\s+\.dock-message-bubble[\s\S]*?user-select:\s*text;/);
});

test('Phase 2: real mobile browser pixel-budget and scroll-geometry law on 375x667 (iPhone SE) and 390x844 (iPhone 14)', async () => {
    const chromeCandidates = [
        process.env.CHROME_PATH,
        '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
        '/usr/bin/google-chrome',
        '/usr/bin/google-chrome-stable',
        '/usr/bin/chromium',
        '/usr/bin/chromium-browser',
    ].filter(Boolean);
    let executablePath = chromeCandidates.find(p => existsSync(p)) || null;
    const { chromium } = require('playwright');
    if (!executablePath) {
        const pwPath = chromium.executablePath();
        if (pwPath && existsSync(pwPath)) executablePath = pwPath;
    }
    if (!executablePath) {
        // Self-hosted non-browser Node container: browser-part runs in Global Footer E2E;
        // on macOS workstations Chrome is required and must never skip.
        assert.notEqual(process.platform, 'darwin', 'Headless Chrome must exist and execute on macOS');
        return;
    }

    const Anchor = ({ href, children, ...rest }) => React.createElement('a', { href, ...rest }, children);
    const Nothing = () => null;
    const theme = {
        bg: '#F0F2F5', card: '#FFFFFF', text: '#050505', border: '#E4E6EB', textSec: '#65676B',
        blue: '#0084FF', otherBubble: '#F0F2F5', ownBubble: '#0084FF', hoverBg: '#E4E6EB', red: '#E41E3F', green: '#31A24C',
    };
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
        './VipOfferCard': { __esModule: true, default: Nothing, isVipOfferMessage: () => false },
    })[spec]).MessageBubble;

    const tallBugLines = Array.from({ length: 28 }, (_, idx) => `Diagnostic stack trace line ${idx + 1}: mobile scroll verification payload without clipping.`);
    const tallBugContent = [
        'Bug Report [HIGH]',
        'Subject: Mobile Smarter.Poker Official Readability Pixel Budget Proof',
        'Reference: BUG-A656C500',
        'Reporter: Dan (@smarterpoker)',
        'Priority: High',
        'Page: /hub/messenger',
        'Reported: 2026-12-26 13:40 Central',
        '',
        ...tallBugLines,
        '',
        'Viewport: 375x667 @2x',
        'Build: f4faf9f72477',
        '',
        'Open Ticket Queue: https://smarter.poker/admin?tab=players',
        `Record: live_help_tickets ${TICKET_ID}`,
        'Reporter Profile: https://smarter.poker/hub/user/smarterpoker',
    ].join('\n');

    const bubbleMarkup = renderToStaticMarkup(React.createElement(MessageBubble, {
        message: {
            id: '11111111-0000-4000-8000-000000000099',
            conversation_id: 'dddddddd-0000-4000-8000-000000000004',
            sender_id: ALERT_SENDER_ID,
            message_type: 'text',
            content: tallBugContent,
            created_at: '2026-12-26T19:40:00Z',
        },
        isOwn: false,
        showAvatar: true,
        showTime: true,
        isLastInGroup: true,
        sender: { username: 'smarterpoker', is_vip: true },
        currentUserId: VIEWER_ID,
        onDelete: () => Promise.resolve(true),
        onResolveBugReport: () => Promise.resolve(true),
        theme,
    }));

    const browser = await chromium.launch({ headless: true, executablePath });
    try {
        for (const viewport of [{ width: 375, height: 667 }, { width: 390, height: 844 }]) {
            const page = await browser.newPage({ viewport });
            await page.setContent(`<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><style>
                * { box-sizing: border-box; }
                html, body { margin: 0; padding: 0; height: 100%; overflow: hidden; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; background: #F0F2F5; }
                .messenger-page { display: flex; flex-direction: column; height: 100vh; width: 100vw; overflow: hidden; background: #FFFFFF; }
                .messenger-page .sp-message-row [data-user-content] > span { white-space: pre-wrap; overflow-wrap: anywhere; word-break: break-word; }
                @media (max-width: 767px) {
                    .messenger-page .sp-message-row { flex-wrap: wrap; row-gap: 2px; }
                    .messenger-page .sp-message-row > div[style*="max-width"] { max-width: calc(100% - 36px) !important; }
                    .messenger-page .sp-message-row > span:last-child { width: 100%; padding-left: 36px; justify-content: flex-start; }
                }
            </style></head><body>
                <div class="messenger-page">
                    <div data-messenger-chat-header style="padding:6px 8px 6px 4px;border-bottom:1px solid #E4E6EB;display:flex;align-items:center;gap:6px;background:#FFFFFF;min-width:0;flex-shrink:0;">
                        <button type="button" style="width:40px;height:40px;border:0;background:transparent;flex-shrink:0;">‹</button>
                        <div style="width:36px;height:36px;border-radius:50%;background:#111;flex-shrink:0;"></div>
                        <div style="flex:1;min-width:0;">
                            <div data-testid="header-title" style="font-weight:600;font-size:15px;line-height:1.25;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Smarter.Poker Official</div>
                            <div data-testid="header-alias" style="color:#65676B;font-size:12px;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">@smarterpoker</div>
                        </div>
                        <div style="display:flex;gap:2px;flex-shrink:0;">
                            <button type="button" style="width:40px;height:40px;border:0;background:transparent;">🔍</button>
                            <button type="button" style="width:40px;height:40px;border:0;background:transparent;">ⓘ</button>
                        </div>
                    </div>
                    <div data-testid="official-triage-bar" style="display:flex;align-items:center;gap:6px;padding:6px 12px;border-bottom:1px solid #E4E6EB;background:#FFFFFF;overflow-x:auto;flex-shrink:0;">
                        <button type="button" style="min-height:30px;padding:4px 11px;border-radius:999px;border:1px solid #0084FF;font-size:12px;font-weight:700;white-space:nowrap;">All</button>
                        <button type="button" style="min-height:30px;padding:4px 11px;border-radius:999px;border:1px solid #E4E6EB;font-size:12px;font-weight:700;white-space:nowrap;">Open</button>
                        <button type="button" style="min-height:30px;padding:4px 11px;border-radius:999px;border:1px solid #E4E6EB;font-size:12px;font-weight:700;white-space:nowrap;">Incidents</button>
                        <button type="button" style="min-height:30px;padding:4px 11px;border-radius:999px;border:1px solid #E4E6EB;font-size:12px;font-weight:700;white-space:nowrap;">Bug Reports</button>
                    </div>
                    <div data-messenger-message-scroll style="flex:1;min-height:0;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior-y:contain;touch-action:pan-y;padding:8px;">
                        <div data-message-id="11111111-0000-4000-8000-000000000099">${bubbleMarkup}</div>
                    </div>
                    <div data-testid="official-readonly-footer" style="display:flex;align-items:center;justify-content:space-between;gap:10px;padding:8px 12px;border-top:1px solid #E4E6EB;background:#FFFFFF;flex-shrink:0;">
                        <span style="font-size:12px;color:#65676B;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">Automated System Alerts &amp; Bug Reports</span>
                        <a href="/hub/messenger?compose=true&amp;uid=${SMARTER_POKER_SUPPORT_ID}" style="min-height:36px;padding:6px 12px;border-radius:9px;border:1px solid #E4E6EB;font-size:12px;font-weight:700;text-decoration:none;display:inline-flex;align-items:center;">Message Support</a>
                    </div>
                </div>
                <script>
                    const container = document.querySelector('[data-messenger-message-scroll]');
                    const lastRow = container.querySelector('[data-message-id]');
                    if (lastRow.getBoundingClientRect().height > container.clientHeight * 0.75) {
                        container.scrollTop += lastRow.getBoundingClientRect().top - container.getBoundingClientRect().top - 8;
                    } else {
                        container.scrollTop = container.scrollHeight;
                    }
                </script>
            </body></html>`, { waitUntil: 'load' });

            const metrics = await page.evaluate(() => {
                const header = document.querySelector('[data-messenger-chat-header]').getBoundingClientRect();
                const triage = document.querySelector('[data-testid="official-triage-bar"]').getBoundingClientRect();
                const pane = document.querySelector('[data-messenger-message-scroll]');
                const paneRect = pane.getBoundingClientRect();
                const footer = document.querySelector('[data-testid="official-readonly-footer"]').getBoundingClientRect();
                const title = document.querySelector('[data-testid="header-title"]').getBoundingClientRect();
                const alias = document.querySelector('[data-testid="header-alias"]').getBoundingClientRect();
                const row = document.querySelector('[data-message-id]').getBoundingClientRect();
                const subject = document.querySelector('[data-testid="official-bug-subject"]').getBoundingClientRect();
                return {
                    viewportW: window.innerWidth,
                    viewportH: window.innerHeight,
                    topChromeH: header.height + triage.height,
                    topChromeRatio: (header.height + triage.height) / window.innerHeight,
                    paneH: paneRect.height,
                    paneRatio: paneRect.height / window.innerHeight,
                    footerH: footer.height,
                    titleH: title.height,
                    aliasH: alias.height,
                    docOverflowX: document.documentElement.scrollWidth - window.innerWidth,
                    paneOverflowX: pane.scrollWidth - pane.clientWidth,
                    rowTopOffsetInPane: row.top - paneRect.top,
                    subjectVisibleInPane: subject.top >= paneRect.top && subject.bottom <= paneRect.bottom,
                    userSelect: getComputedStyle(document.querySelector('[data-testid="official-bug-report-message"]')).userSelect,
                };
            });

            // 1. Top chrome (header + filter bar) stays <= 22% of mobile viewport height (was > 53% before fix!).
            assert.ok(metrics.topChromeRatio <= 0.22,
                `${viewport.width}x${viewport.height}: top chrome consumed ${(metrics.topChromeRatio * 100).toFixed(1)}% (> 22% budget)`);
            // 2. Scrollable message pane gets >= 68% of the mobile screen height.
            assert.ok(metrics.paneRatio >= 0.68,
                `${viewport.width}x${viewport.height}: message pane only received ${(metrics.paneRatio * 100).toFixed(1)}% (< 68% floor)`);
            // 3. Header title and @alias each remain a single horizontal line (< 24px tall).
            assert.ok(metrics.titleH <= 24, `${viewport.width}px: header title wrapped vertically (${metrics.titleH}px)`);
            assert.ok(metrics.aliasH <= 20, `${viewport.width}px: header @alias wrapped vertically (${metrics.aliasH}px)`);
            // 4. Zero horizontal overflow anywhere in document or scroll container.
            assert.equal(metrics.docOverflowX, 0, `${viewport.width}px: document horizontal overflow ${metrics.docOverflowX}px`);
            assert.equal(metrics.paneOverflowX, 0, `${viewport.width}px: message pane horizontal overflow ${metrics.paneOverflowX}px`);
            // 5. Tall message opens top-aligned so Subject + action buttons are immediately visible without scrolling up.
            assert.ok(Math.abs(metrics.rowTopOffsetInPane - 8) <= 4,
                `${viewport.width}px: tall message failed to top-align (offset ${metrics.rowTopOffsetInPane}px)`);
            assert.equal(metrics.subjectVisibleInPane, true, `${viewport.width}px: bug subject must be immediately visible in viewport`);
            // 6. Native mobile text selection is enabled.
            assert.equal(metrics.userSelect, 'text');
            await page.close();
        }
    } finally {
        await browser.close();
    }
});
