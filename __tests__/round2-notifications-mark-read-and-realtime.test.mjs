import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { persistMarkAllNotificationsRead } from '../src/lib/notificationReads.mjs';
import { listMutedNotificationTargets } from '../src/lib/notificationTypeMute.mjs';

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('persistMarkAllNotificationsRead marks both social and poker/page inboxes read', async () => {
    const calls = [];
    const fakeFetch = async (url, init) => {
        calls.push({ url, method:init.method, body:init.body && JSON.parse(init.body), auth:init.headers.Authorization });
        return { ok:true, status:200, json:async()=>({revision:init.method==='GET'?2:3,conflict:false}) };
    };
    assert.equal(await persistMarkAllNotificationsRead('tok-123', fakeFetch), true);
    assert.deepEqual(calls,[
        {url:'/api/notifications/center',method:'GET',body:undefined,auth:'Bearer tok-123'},
        {url:'/api/notifications/center',method:'POST',body:{command:'mark',revision:2},auth:'Bearer tok-123'},
    ]);
    // The real transaction and rollback of both inboxes run under PG17.
    await assert.rejects(persistMarkAllNotificationsRead('tok-123', async (url,init)=>init.method==='GET'
        ? fakeFetch(url,init) : {ok:false,status:409,json:async()=>({revision:3,conflict:true})}),/Inbox Changed/);
});

test('UniversalHeader updates liveNotificationCount on EventType.NOTIFICATIONS_READ and getHeaderStats', () => {
    const src = read('src/components/ui/UniversalHeader.js');
    assert.match(src, /eventBus\.on\(EventType\.NOTIFICATIONS_READ,[\s\S]*?allRead === true[\s\S]*?setLiveNotificationCount\(0\)/);
    assert.match(src, /eventBus\.on\(EventType\.NOTIFICATIONS_READ,[\s\S]*?setLiveNotificationCount\(\(prev\)/);
    assert.doesNotMatch(src, /setLiveNotificationCount\(result\.notificationCount\)/, 'a late profile response must never overwrite newer reads');
    const provider = read('src/hooks/useUnreadCount.jsx');
    assert.match(provider, /requestId !== refreshSequence\.current\) return;[\s\S]*?setNotificationCount\(result\.notificationCount\)/);
});

test('the real header fetch wrapper cannot resurrect a read badge after invalidation', async () => {
    const header = read('src/components/ui/UniversalHeader.js');
    const wrapper = header.slice(header.indexOf('const HEADER_SINGLEFLIGHT_PATHS'), header.indexOf('\ninstallHeaderFetchSingleflight();'));
    const source = read('src/lib/headerStats.js').replace('export default getHeaderStats;', '').replaceAll('export function ', 'function ').replaceAll('export const ', 'const ');
    const storage = { getItem: () => JSON.stringify({user:{id:'member'}}) };
    const pending = [];
    const win = { location:{origin:'https://fixture.invalid'}, fetch: () => new Promise(resolve => pending.push(n => resolve(Response.json({success:true,notificationCount:n})))) };
    const stats = new Function('window','localStorage', wrapper + '\ninstallHeaderFetchSingleflight(); const fetch = window.fetch;\n' + source + '\nreturn { getHeaderStats, invalidateHeaderStats };')(win, storage);
    const get = (force = false) => stats.getHeaderStats({userId:'member',force});
    const before = get();
    assert.equal(get(), before);
    pending[0](1);
    assert.equal((await before).notificationCount,1);
    stats.invalidateHeaderStats();
    const after = get(true);
    assert.equal(pending.length, 2, 'the no-store read must reach the server after a mutation');
    pending[1](0);
    assert.equal((await after).notificationCount,0);
    stats.invalidateHeaderStats();
    const delayed = get();
    stats.invalidateHeaderStats();
    const final = get(true);
    assert.equal(pending.length,4);
    pending[3](0);
    await final;
    pending[2](1);
    await delayed;
    assert.equal((await get()).notificationCount,0);

});

test('HubNotificationsFeed mark-all button calls markAllAsRead and clears liveNotificationCount', () => {
    const src = read('src/components/notifications/HubNotificationsFeed.jsx');
    assert.match(src, /await center\.mutate\('mark'\)/);
    assert.match(read('src/components/notifications/JoinHistoryControls.jsx'),/await persistMarkAllNotificationsRead\(token,fetch,revision.current\)/);
    assert.match(src, /const markAllAsRead = async/);
    assert.match(src, /setLiveNotificationCount\(0\)/);
    assert.match(src, /Math\.max\(unreadCount, liveNotificationCount \|\| 0\) > 0/);
});

test('All World Hub public.notifications Realtime listeners authenticate via realtime.setAuth', () => {
    const supabaseSrc = read('src/lib/supabase.ts');
    assert.match(supabaseSrc, /onAuthStateChange[\s\S]*?realtime\?\.setAuth/);

    const callSrc = read('src/components/calls/CallProvider.jsx');
    assert.match(callSrc, /supabase\.realtime\.setAuth\(token\)/);

    const socialSrc = read('pages/hub/social-media/index.js');
    assert.match(socialSrc, /supabase\.realtime\.setAuth\(token\)/);
    assert.match(socialSrc, /event:\s*'UPDATE'[\s\S]*?table:\s*'notifications'/);
});

test('No World Hub messaging path bypasses fn_send_message_once or /api/messenger/send-message', () => {
    const hostSrc = read('pages/api/home-games/message-host.js');
    assert.match(hostSrc, /rpc\('fn_send_message_once'/);
    assert.match(hostSrc, /deliverCommittedMessagePushes/);
    assert.doesNotMatch(hostSrc, /rpc\('fn_send_message'/);

    const socialSvc = read('src/services/SocialService.js');
    assert.match(socialSvc, /fetch\('\/api\/messenger\/send-message'/);
    assert.doesNotMatch(socialSvc, /\.from\('social_messages'\)\s*\.insert\(/);
});

test('listMutedNotificationTargets maps muted preference keys to ordered metadata', () => {
    assert.deepEqual(listMutedNotificationTargets(new Set()), []);
    assert.deepEqual(listMutedNotificationTargets(null), []);

    const items = listMutedNotificationTargets(new Set(['comment', 'like', 'unknown_key']));
    assert.equal(items.length, 2);
    assert.deepEqual(items.map((item) => item.key), ['like', 'comment']);
    assert.equal(items[0].label, 'Post Likes');
    assert.equal(items[1].label, 'Comments');
});

// 2026-12-17 (Dan): a turned-off type is not received, so it is never painted
// "Muted". The per-row Muted pill is gone; the manager is "Turned Off".
// Full law: turned-off-notification-types-never-show.law.test.mjs.
test('HubNotificationsFeed exposes the Turned Off Notifications manager and paints no per-row Muted pill', () => {
    const src = read('src/components/notifications/HubNotificationsFeed.jsx');
    assert.match(src, /listTurnedOffNotificationTargets/);
    assert.match(src, /data-testid="notif-turned-off-manager-trigger"/);
    assert.match(src, /data-testid="notif-turned-off-manager-sheet"/);
    assert.doesNotMatch(src, /notif-row-muted-pill/);
    assert.match(src, /Turned Off Notifications/);
    assert.match(src, /Turn On/);
});

test('Club Arena NotificationBell in World Hub syncs allRead: true and offers per-type mute', () => {
    const src = read('src/components/club-arena/NotificationBell.js');
    assert.match(src, /action:\s*'mark_all_read'/);
    assert.match(src, /allRead:\s*true/);
    assert.match(src, /resolveNotificationMuteTarget/);
    assert.match(src, /setNotificationTypeEnabled/);
    assert.match(src, /Don't Receive \$\{muteTarget\.label\} Notifications/);
    assert.match(src, /Turn On \$\{muteTarget\.label\} Notifications/);
});

test('Social Media notification drawer supports long-press and options per-type mute with Undo', () => {
    const src = read('pages/hub/social-media/index.js');
    assert.match(src, /resolveNotificationMuteTarget/);
    assert.match(src, /setNotificationTypeEnabled/);
    assert.match(src, /onTouchStart/);
    assert.match(src, /onContextMenu/);
    assert.match(src, /Don't Receive \$\{muteTarget\.label\} Notifications/);
    assert.match(src, /Turn On \$\{muteTarget\.label\} Notifications/);
});

test('24h hardening: useUnreadCount syncNotificationCount accepts functional updaters and is memoized', () => {
    const src = read('src/hooks/useUnreadCount.jsx');
    assert.match(src, /const syncNotificationCount = useCallback\(\(nextOrUpdater\) =>/);
    assert.match(src, /typeof nextOrUpdater === 'function'/);
});

test('24h hardening: push-dispatch checks Supabase errors on push_subscriptions and push_outbox writes', () => {
    const src = read('pages/api/cron/push-dispatch.js');
    assert.match(src, /const \{ data: subs, error: subsErr \} = await supabase/);
    assert.match(src, /if \(subsErr\)/);
    assert.match(src, /const \{ error: carrierErr \} = await supabase\.from\('push_outbox'\)/);
    assert.match(src, /const \{ error: sentErr \} = await supabase\.from\('push_outbox'\)/);
});

test('24h hardening: pageOverlayStore awaits persistMarkAllNotificationsRead before emitting notifCleared', () => {
    const src = read('src/stores/pageOverlayStore.js');
    assert.match(src, /persistMarkAllNotificationsRead/);
    const persistIdx = src.indexOf('await persistMarkAllNotificationsRead');
    const clearIdx = src.indexOf('set({ notifCleared:');
    assert.ok(persistIdx > -1 && clearIdx > persistIdx, 'notifCleared must fire after persistMarkAllNotificationsRead');
});

test('24h hardening: push-types fails closed on GET error with no-store and mark-read rejects invalid IDs', () => {
    const pushTypes = read('pages/api/notifications/push-types.js');
    assert.match(pushTypes, /Cache-Control', 'private, no-store'/);
    assert.match(pushTypes, /error: loadErr/);
    assert.match(pushTypes, /status\(503\)/);

    const markRead = read('pages/api/notifications/mark-read.js');
    assert.match(markRead, /if \(safeIds\.length === 0\)\s*\{\s*return res\.status\(400\)/);
});

test('24h hardening: all 15 audited production notification types map to canonical push preference keys', async () => {
    const { eventToTypeKey } = await import('../src/lib/push/push-prefs.js');
    const expected = [
        ['rakeback_received', 'cashier'],
        ['settlement', 'cashier'],
        ['financial_attestation', 'cashier'],
        ['accounting_invoice_detail', 'cashier'],
        ['financial_digest', 'cashier'],
        ['club_monthly_pnl', 'cashier'],
        ['financial_incident', 'cashier'],
        ['weekly_payout_report', 'cashier'],
        ['union_statements_issued', 'cashier'],
        ['weekly_horse_promo_report', 'cashier'],
        ['weekly_settlement_summary', 'cashier'],
        ['club_invite_signup', 'club_announcement'],
        ['club_invite_verified', 'club_announcement'],
        ['weekly_wire_published', 'system'],
        ['monthly_magazine_published', 'system'],
    ];
    for (const [raw, canonical] of expected) {
        assert.equal(eventToTypeKey(raw), canonical, `Expected ${raw} -> ${canonical}`);
    }
});

test('24h hardening: cross-surface smarter_poker_notif_prefs_sync and UniversalHeader mark_all_read broadcast', () => {
    assert.match(read('src/components/notifications/HubNotificationsFeed.jsx'), /smarter_poker_notif_prefs_sync/);
    assert.match(read('src/components/club-arena/NotificationBell.js'), /smarter_poker_notif_prefs_sync/);
    assert.match(read('pages/hub/social-media/index.js'), /smarter_poker_notif_prefs_sync/);
    assert.match(read('src/components/ui/UniversalHeader.js'), /action === 'mark_all_read'/);
});

test('TODO upgrades: poker notifications mark_all paginates past 100 rows with no-store, undo auto-dismisses, and bell/drawer expose Turned Off manager', () => {
    const pokerNotifs = read('pages/api/poker/notifications.js');
    assert.match(pokerNotifs, /MAX_BATCHES = 10/);
    assert.match(pokerNotifs, /Cache-Control', 'private, no-store'/);

    const feed = read('src/components/notifications/HubNotificationsFeed.jsx');
    assert.match(feed, /setTimeout\(\(\) => setUndoMute\(null\), 8000\)/);

    const bell = read('src/components/club-arena/NotificationBell.js');
    assert.match(bell, /setTimeout\(\(\) => setMuteNotice\(null\), 8000\)/);
    assert.match(bell, /data-testid="bell-turned-off-manager-trigger"/);
    assert.match(bell, /data-testid="bell-turned-off-manager-panel"/);

    const social = read('pages/hub/social-media/index.js');
    assert.match(social, /setTimeout\(\(\) => setNotifUndoMute\(null\), 8000\)/);
    assert.match(social, /data-testid="social-turned-off-manager-trigger"/);
    assert.match(social, /data-testid="social-turned-off-manager-panel"/);
    assert.match(social, /if \(cancelled\) return;[\s\S]*?setNotifications/);
});


test('root-cause hardening: delete and mark-read refuse silent 0-row outcomes and HubNotificationsFeed surfaces delete refusals', () => {
    const deleteApi = read('pages/api/notifications/delete.js');
    assert.match(deleteApi, /Cache-Control['"],\s*['"]private, no-store['"]/);
    assert.match(deleteApi, /if \(deletedCount === 0\)[\s\S]*?status\(404\)[\s\S]*?success:\s*false/);

    const markReadApi = read('pages/api/notifications/mark-read.js');
    assert.match(markReadApi, /batchRows[\s\S]*?\.select\('id'\)/);
    assert.match(markReadApi, /singleRows[\s\S]*?\.select\('id'\)/);
    assert.match(markReadApi, /allRows[\s\S]*?\.select\('id'\)/);
    assert.match(markReadApi, /if \(updatedCount === 0\)[\s\S]*?status\(404\)[\s\S]*?success:\s*false/);

    const feed = read('src/components/notifications/HubNotificationsFeed.jsx');
    assert.match(feed, /data\?\.success !== true \|\| data\.deleted !== 1/, 'dismissal requires exactly one acknowledged row');
    assert.match(feed, /toast\.error\('Notification Could Not Be Dismissed\. Please Try Again\.'\)/);
});


test('root-cause hardening: all notification readers share callerSupabase RLS boundary with writers and mark-all verifies 0 remaining unread', () => {
    for (const file of [
        'pages/api/notifications/feed.js',
        'pages/api/notifications/list.js',
        'pages/api/user/get-header-stats.js',
    ]) {
        const src = read(file);
        assert.match(src, /import\s+\{\s*callerSupabase\s*\}\s+from\s+['"][^'"]+server\/callerSupabase['"]/, `${file} must import callerSupabase`);
        assert.match(src, /callerSupabase\(req\)\s*\.from\('personal_notifications'\)/, `${file} must read personal_notifications through callerSupabase(req)`);
    }

    const markRead = read('pages/api/notifications/mark-read.js');
    assert.match(markRead, /from\('personal_notifications'\)[\s\S]*?remainingUnread/);
    assert.match(markRead, /if \(\(remainingUnread \|\| 0\) > 0\)[\s\S]*?status\(500\)[\s\S]*?success:\s*false/);

    const bell = read('src/components/club-arena/NotificationBell.js');
    assert.match(bell, /setMuteError\('Could Not Mark Notifications Read\. Please Try Again\.'\)/);
    assert.match(bell, /const markItemRead = async/);
    assert.match(bell, /persistNotificationReads\(\[notif\.id\], token\)/);

    const social = read('pages/hub/social-media/index.js');
    assert.match(social, /receipt\?\.success !== true/);
    assert.match(social, /markReadFiredRef\.current = false;[\s\S]*?toast\.error\('Could Not Mark Notifications Read\. Please Try Again\.'\)/);
});


test('mega-hardening: push-dispatch prevents digest resurrection, enforces per-batch daily cap, and clears claimed_at', () => {
    const dispatch = read('pages/api/cron/push-dispatch.js');
    const absorbedIdx = dispatch.indexOf('if (absorbed.has(row.id)) continue;');
    const budgetIdx = dispatch.indexOf('if (Date.now() - startedAt > TIME_BUDGET_MS)');
    assert.ok(absorbedIdx > -1 && budgetIdx > -1 && absorbedIdx < budgetIdx, 'absorbed check must precede TIME_BUDGET_MS requeue');
    assert.match(dispatch, /\.eq\('status', 'processing'\)/, 'timeout requeue must scope to processing rows only');
    assert.match(dispatch, /capCounts\.set\(row\.recipient_user_id,\s*\(capCounts\.get\(row\.recipient_user_id\) \|\| 0\) \+ 1\)/, 'batch eligibility pre-pass must increment capCounts per eligible non-urgent row');
    assert.match(dispatch, /claimed_at:\s*null/, 'retry requeues must clear claimed_at');

    const gate = read('src/lib/push/push-gate.js');
    assert.match(gate, /typeof query\.range === 'function'[\s\S]*?page \* pageSize/, 'countSentTodayBatch must paginate beyond PostgREST 1,000-row limit');
});


test('mega-hardening: push-prefs daily_challenge legacy gating and live API/SQL aliases + ledger_only client visibility', async () => {
    const { isVisibleNotification } = await import('../src/lib/notificationVisibility.mjs');
    const { LEGACY_PREF_COLUMN, LEGACY_PREF_COLUMNS, legacyPrefAllowed, eventToTypeKey } = await import('../src/lib/push/push-prefs.js');

    assert.equal(LEGACY_PREF_COLUMN.daily_challenge, 'daily_mission_reminders');
    assert.ok(LEGACY_PREF_COLUMNS.includes('daily_challenges'));
    assert.equal(legacyPrefAllowed({ daily_mission_reminders: true, daily_challenges: false }, 'daily_challenge'), false);
    for (const [ev, expected] of [
        ['page_like', 'like'],
        ['post_like', 'like'],
        ['page_comment', 'comment'],
        ['post_comment', 'comment'],
        ['reply', 'comment'],
        ['page_mention', 'mention'],
        ['tag', 'mention'],
        ['follow_request', 'new_follow'],
        ['club_member_left', 'club_announcement'],
        ['club_security', 'system'],
        ['ticket_cancelled', 'bonus'],
        ['diamond_spin_owner_credit', 'cashier'],
    ]) {
        assert.equal(eventToTypeKey(ev), expected, `${ev} must map to ${expected}`);
    }

    assert.equal(isVisibleNotification({ type: 'cashier', data: { _push: 'ledger_only' } }, 'user-1'), false);
    assert.equal(isVisibleNotification({ type: 'diamond_spin_settlement', data: { _push: 'ledger_only' } }, 'user-1'), true);
});


test('mega-hardening: API validation, atomicity, cache safety, and zero double-push', () => {
    const feed = read('pages/api/notifications/feed.js');
    assert.match(feed, /if \(n\.type === 'home_group_friend_joined' && n\.data\?\.group_id\)/, 'must not overwrite home_group_announcement messages');
    assert.doesNotMatch(feed, /const _feedCache = new Map/, 'must not keep cross-lambda stale _feedCache');
    assert.match(feed, /res\.setHeader\('Cache-Control', 'private, no-store'\)/);

    const list = read('pages/api/notifications/list.js');
    assert.match(list, /'share', 'tag', 'hand_reaction'/);
    // The null-safe in-list is built by visibleTypeOrFilter (2026-12-17).
    assert.match(list, /withTurnedOffFilters\([\s\S]*?FEED_VISIBLE_TYPE_OR_FILTER, turnedOffKeys, blockedTypes\)/);
    assert.match(read('src/lib/notifications/turnedOff.mjs'), /type\.is\.null,type\.not\.in\.\(/, 'blocked filter must keep type IS NULL rows');
    assert.match(list, /read: n\.read === true \|\| n\.is_read === true/);
    assert.match(list, /Cache-Control', 'private, no-store'/);

    const markRead = read('pages/api/notifications/mark-read.js');
    assert.match(markRead, /if \(typeof notificationId !== 'string' \|\| !uuidRe\.test\(notificationId\)\)[\s\S]*?status\(400\)/);
    assert.match(markRead, /\.or\(FEED_VISIBLE_TYPE_OR_FILTER\)[\s\S]*?\.or\('read\.eq\.false,read\.is\.null,is_read\.eq\.false,is_read\.is\.null'\)/);

    const deleteApi = read('pages/api/notifications/delete.js');
    assert.match(deleteApi, /applyRateLimit\(req, res, \{ \.\.\.LIMITS\.write, signedInUncapped: true \}\)/);
    assert.match(deleteApi, /Array\.isArray\(ids\) \? ids/);

    const markSeen = read('pages/api/notifications/mark-seen.js');
    assert.match(markSeen, /Cache-Control', 'private, no-store'/);
    assert.match(markSeen, /\.select\('id'\)/);
    assert.match(markSeen, /status\(404\)/);

    const follow = read('pages/api/notifications/follow.js');
    assert.match(follow, /applyRateLimit\(req, res, LIMITS\.write\)/);
    assert.match(follow, /from\('social_follows'\)/);
    assert.match(follow, /encodeURIComponent/);

    const liveNotify = read('pages/api/notifications/live-notify.js');
    assert.match(liveNotify, /failedChunks > 0[\s\S]*?status\(503\)/);

    const pushTypes = read('pages/api/notifications/push-types.js');
    const validateIdx = pushTypes.indexOf('quiet_hours_start');
    const rpcIdx = pushTypes.indexOf("rpc('set_push_type_pref'");
    assert.ok(validateIdx > -1 && rpcIdx > -1 && validateIdx < rpcIdx, 'push-types must validate fields before mutating via RPC');
    assert.match(pushTypes, /LEGACY_PREF_COLUMN\[k\]/, 'push-types must sync legacy column when re-enabling');

    const poker = read('pages/api/poker/notifications.js');
    assert.match(poker, /\.upsert\(inserts, \{ onConflict: 'notification_id,user_id', ignoreDuplicates: true \}\)/);
    assert.match(poker, /if \(!notification_id \|\| typeof notification_id !== 'string' \|\| !uuidRe\.test\(notification_id\)\)[\s\S]*?status\(400\)/);

    const unreadCount = read('pages/api/notifications/unread-count.js');
    assert.match(unreadCount, /from\('page_notifications'\)/, 'unread-count must include followed page notifications');

    const clubNotify = read('src/lib/club-arena/notify.js');
    assert.match(clubNotify, /_push: 'inline'/, 'notifyClubMembers must suppress DB push_outbox mirror duplicate');

    const leaveClub = read('pages/api/club-arena/leave-club.js');
    assert.match(leaveClub, /if \(member\.agent_id && member\.agent_id !== club\.owner_id\)[\s\S]*?agentNotifErr/);
    assert.match(leaveClub, /externalUserIds: pushRecipients/);

    const notifyLib = read('src/lib/notify.js');
    assert.match(notifyLib, /\/hub\/messenger\?conversation=\$\{encodeURIComponent\(conversationId\)\}/);

    const messengerSvc = read('src/hooks/useMessengerService.js');
    assert.doesNotMatch(messengerSvc, /fetch\('\/api\/notifications\/send'/);

    const headerStats = read('src/lib/headerStats.js');
    assert.match(headerStats, /cacheOwner === requestedFor && result && result\.success !== false && !result\.error/);
});


test('mega-hardening: UI badge sync, Escape isolation, Social Media visibility, and Settings upsert', () => {
    const header = read('src/components/ui/UniversalHeader.js');
    assert.match(header, /const safeNotificationCount = isMounted \? liveNotificationCount : 0;/);
    assert.doesNotMatch(header, /getItem\('sp-notif-count'\)/, 'a cached number must never override a real zero after reload');
    assert.match(header, /event\?\.payload\?\.liveCountApplied === true/);
    assert.match(header, /msg\.tabId === BROADCAST_TAB_ID/);

    const overlayStore = read('src/stores/pageOverlayStore.js');
    assert.match(overlayStore, /invalidateHeaderStats\(\)/);
    assert.match(overlayStore, /localStorage\.removeItem\('sp-notif-cache'\)/);
    assert.match(overlayStore, /tabId: BROADCAST_TAB_ID/);

    const fullOverlay = read('src/components/ui/FullScreenPageOverlay.js');
    assert.match(fullOverlay, /if \(e\.defaultPrevented\) return;/);

    const feedUi = read('src/components/notifications/HubNotificationsFeed.jsx');
    assert.match(feedUi, /window\.addEventListener\('keydown', onKeyDown, true\)/);
    assert.match(feedUi, /e\.stopImmediatePropagation\(\)/);
    assert.doesNotMatch(feedUi, /deleteTimersRef/, 'an old timer cannot race a newer authoritative response');
    assert.match(feedUi, /if \(deleteRefused\) throw[\s\S]*?action: 'delete'[\s\S]*?persisted: true/, 'peer removal must follow a persisted dismissal');
    assert.doesNotMatch(feedUi, /swipedId|confirmDeleteId/);

    const social = read('pages/hub/social-media/index.js');
    assert.match(social, /import \{ isVisibleNotification \} from/);
    assert.match(social, /event: 'DELETE',[\s\S]*?table: 'notifications'/);
    assert.match(social, /localStorage\.removeItem\('sp-notif-cache'\)/);

    const settings = read('pages/hub/settings.js');
    assert.match(settings, /from\('user_notification_preferences'\)[\s\S]*?\.upsert\(\{ user_id: user\.id, \[key\]: value \}, \{ onConflict: 'user_id' \}\)/);

    const toggle = read('src/components/notifications/PushNotificationToggle.jsx');
    assert.match(toggle, /setPrefs\(\(prev\) => \{[\s\S]*?reverted\[key\] = priorVal/);

    const commanderNotif = read('pages/hub/commander/notifications/index.js');
    assert.match(commanderNotif, /supabase\.realtime\.setAuth\(token\)/);
    assert.match(commanderNotif, /filter: `player_id=eq\.\$\{user\.id\}`/);

    const supabaseClient = read('src/lib/supabase.ts');
    assert.match(supabaseClient, /event === 'SIGNED_OUT' \|\| !session\?\.access_token/);
    assert.match(supabaseClient, /_supabase\.realtime\.setAuth\(null\)/);
});
