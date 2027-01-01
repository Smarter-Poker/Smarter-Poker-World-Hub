// LAW: EVERY PROMOTIONAL MESSAGE PASSES ONE GATE (2026-12-25).
// Half the welcome-back texts went out at night, three senders never read the
// unsubscribe list, and texts went to players who had never said yes, because
// each sender carried its own idea of the rules, or none. The rules now live in
// promoLimit.mjs + sendRules.mjs. This names every file that can send a text or
// an email and says why it may, so a new one cannot appear without an answer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { createPromoLimit } from '../src/lib/promoCampaigns/promoLimit.mjs';
import { inSendHours, latestSendTime } from '../src/lib/promoCampaigns/sendRules.mjs';
import { completeMarketingEmail } from '../src/lib/email/marketingFooter.mjs';
import { dueStep, runOrganicWelcomeDrip } from '../src/lib/seo/organicWelcomeDripRunner.mjs';
import { runWelcomeBack } from '../src/lib/welcomeBack/run.mjs';
import { resolvePromoAudience } from '../src/lib/promoCampaigns/dispatch.mjs';
import { createRouteContext, loadModule, response } from './helpers/api-route-vm.mjs';
import { runKingsClubAdOfferSweep } from '../src/lib/acquisition/kingsClubAdOfferPayout.mjs';

const ROOT = new URL('../', import.meta.url);
const read = (file) => readFileSync(new URL(file, ROOT), 'utf8');
const A = '11111111-1111-4111-8111-111111111111';
const NOON = new Date('2026-12-26T18:00:00Z');
const NIGHT = new Date('2026-12-26T08:17:00Z');
const MORNING = new Date('2026-12-26T15:17:00Z');

const SENDERS = {
    gate: ['src/lib/promoCampaigns/promoLimit.mjs'],
    transport: ['src/lib/dailyDigest/delivery.mjs', 'src/lib/email/transactionalEmail.mjs', 'pages/api/webhooks/twilio-status.js'],
    // Promotions. Each is handed its transports by a file in `opensTheGate`.
    promo: ['src/lib/welcomeBack/run.mjs', 'src/lib/tournamentRelaunch/notice.mjs', 'src/lib/playerAnnouncements/notice.mjs', 'src/lib/seo/organicWelcomeDripRunner.mjs',
        'src/lib/acquisition/kingsClubInviteOffers.mjs', 'src/lib/acquisition/step2Recovery.mjs', 'src/lib/referrals/verificationEmail.mjs', 'src/lib/promoCampaigns/lifecycleEngine.mjs', 'src/lib/promoCampaigns/vipSignupNudge.mjs', 'src/lib/promoCampaigns/chipsWaitingEmail.mjs'],
    opensTheGate: ['pages/api/messenger/dispatch-scheduled.js', 'pages/api/cron/signup-welcome-back.js', 'pages/api/news/lifecycle.js', 'pages/api/admin/host-ticket-action.js', 'src/lib/acquisition/kingsClubAdOfferPayout.mjs'],
    // Same rules, its own claim under the same lock.
    ownClaim: ['src/lib/promoCampaigns/lowChipsNotice.mjs', 'src/lib/promoCampaigns/dispatch.mjs', 'src/lib/offerwall/comebackNudges.mjs'],
    // Follow-ups a person asked for by sending us a form; they have no account yet.
    leads: ['pages/api/internal/lead-prefill-link.js', 'pages/api/webhooks/meta-leads.js', 'src/lib/growth/growthReceiptDelivery.server.mjs', 'src/lib/growth/growthEventLifecycle.server.mjs'],
    // Subscriptions with their own list and their own unsubscribe.
    newsletters: ['pages/api/news/digest.js', 'pages/api/news/magazine.js', 'pages/api/news/magazine-rooms.js', 'pages/api/news/magazine-room-invites.js', 'pages/api/news/subscribe.js',
        'pages/api/retention/weekly-hand-breakdown.js', 'src/lib/retention/weeklyHandBreakdown.mjs',
        'pages/api/retention/weekly-games-digest.js', 'pages/api/retention/weekly-games-subscribe.js',
        'src/lib/retention/weeklyGamesDigest.mjs'],
    // Codes, receipts, security, support, and what the player's own action started.
    transactional: ['src/lib/mfaSmsCode.js', 'src/lib/phoneVerification.mjs', 'src/lib/email/sendEmailVerification.mjs', 'src/lib/security/recordSignInDevice.mjs', 'pages/api/auth/delete-account.js',
        'pages/api/auth/password-changed-notice.js', 'pages/api/store/webhooks/stripe.js', 'src/lib/store/vipLifecycleNotices.mjs', 'src/lib/push/sms-backup.mjs', 'src/config/smsBackupNotices.mjs',
        'src/lib/emailService.js', 'src/lib/emailTemplates.js', 'pages/api/email/send-welcome.js', 'pages/api/internal/commander-email.js', 'pages/api/internal/commander-sms.js'],
    // Mail to ourselves, probes that send nothing, and the webhook that only reads a received reply.
    staff: ['pages/api/webhooks/resend.js', 'pages/api/admin/sms-diagnostics.js', 'pages/api/cron/critical-pager.js', 'pages/api/cron/daily-digest.js',
        'pages/api/live-help/report-bug.js',
        'src/lib/meta/capiReceipts.mjs', 'src/lib/ops/textChannel.mjs', 'src/lib/rateLimitRefusalAlert.mjs', 'src/lib/security/credentialWatch.mjs',
        'src/lib/offerwall/runWeeklyOwnerSummary.mjs', 'src/lib/growth/replyProbe.mjs', 'src/lib/growth/outreachLetters.server.mjs'],
};
const CAN_SEND = /api\.resend\.com\/emails|api\.twilio\.com|\bsendSms(?:Fn)?\b|\bsendBulkEmail\b|\bsendTransactionalEmail\b|\.(?:emails|batch)\.send\(|\bsendEmail(?:Fn)?\(|\bnew Resend\(|messages\.create\(/;

function files(dir) {
    return readdirSync(new URL(dir, ROOT), { withFileTypes: true, recursive: true })
        .filter((f) => f.isFile() && /\.(m?js|jsx|tsx?)$/.test(f.name))
        .map((f) => `${(f.parentPath || f.path).replace(new URL('.', ROOT).pathname, '').replace(/\/$/, '')}/${f.name}`);
}

test('every file that can send a text or an email is named here, with its reason', () => {
    const named = Object.values(SENDERS).flat();
    assert.equal(new Set(named).size, named.length, 'each file has one reason');
    const found = [...files('src/'), ...files('pages/')].filter((f) => CAN_SEND.test(read(f))).sort();
    assert.ok(found.length > 40, `only ${found.length} files were read`);
    assert.deepEqual(found.filter((f) => !named.includes(f)), [], 'A new sender. If it promotes anything, send it through createPromoLimit and list it under promo; if not, list it with its reason.');
    assert.deepEqual(named.filter((f) => !found.includes(f)), [], 'named here, and no longer sends');
});

// A row in `notifications` rings the phone too (fn_mirror_notification_to_push_outbox).
const BELLS = {
    // Promotions: the row is written inside the gate's push().
    promo: ['src/lib/hub/joinClubReminder.mjs', 'src/lib/acquisition/kingsClubInviteOffers.mjs', 'pages/api/cron/social-page-completion-nudge.js'],
    // Same rules, its own claim under the same lock (claimBroadcastDay).
    ownClaim: ['src/lib/promoCampaigns/dispatch.mjs'],
    // The two bell writers every event uses, and events somebody caused or asked to hear about.
    events: ['src/lib/notify.js', 'src/lib/club-arena/notify.js', 'src/lib/store/vipLifecycleNotices.mjs',
        'pages/api/admin/venue-contributions.js', 'pages/api/social/share-to-feed.js', 'pages/api/public/home-games/[slug]/follow.js', 'pages/api/public/home-games/[slug]/events/[eventId]/request-seat.js',
        'pages/api/notifications/follow.js', 'pages/api/live/schedule.js', 'pages/api/notifications/live-notify.js', 'pages/api/cron/live-reminders.js', 'pages/api/internal/commander-evaluate-game-alerts.js',
        // The day a poker night meets, to the player who pressed Save And Remind Me on it.
        'src/lib/home-games/foundGames.mjs'],
    // Subscriptions: bell only, or a release push with its own once-an-issue claim.
    newsletters: ['pages/api/news/digest.js', 'pages/api/news/magazine.js'],
    staff: ['src/lib/magazine/releasePreflight.mjs'],
};
const WRITES_A_BELL = /\.from\(\s*['"`]notifications['"`]\s*\)\s*\.(?:insert|upsert)\(|\bfn_raise_notification\b/;

test('every file that writes a bell row itself is named here, and a promotional one is inside the gate', () => {
    const named = Object.values(BELLS).flat();
    const found = [...files('src/'), ...files('pages/')].filter((f) => WRITES_A_BELL.test(read(f))).sort();
    assert.deepEqual(found, [...named].sort(), 'A bell row also rings the phone. If it promotes anything, write it inside promoLimit.push and list it under promo; if not, list it with its reason.');
    for (const file of BELLS.promo) {
        const source = read(file);
        const at = source.search(WRITES_A_BELL);
        assert.match(source.slice(Math.max(0, at - 900), at), /\bpush\(`[a-z0-9-]+:\$\{/, `${file} writes its row outside push()`);
    }
});

/** The real page nudge route, with the real gate at a chosen time. */
async function pageNudge(at, tables = {}) {
    const written = [];
    const stamped = [];
    const choices = player(tables);
    const page = { id: '22222222-2222-4222-8222-222222222222', name: 'My Room', owner_id: A, avatar_url: null, cover_url: null, description: null, metadata: {} };
    const db = {
        rpc: choices.rpc,
        from: (table) => {
            if (table === 'notifications') return { insert: async (r) => { written.push(r); return { error: null }; } };
            if (table !== 'social_pages') return choices.from(table);
            const q = { update: () => ({ eq: async (_c, id) => { stamped.push(id); return { error: null }; } }) };
            for (const f of ['select', 'not', 'or', 'order', 'limit']) q[f] = () => q;
            q.then = (done) => done({ data: [page], error: null });
            return q;
        },
    };
    const route = await loadModule('pages/api/cron/social-page-completion-nudge.js', {
        supabaseServerClient: { createClient: () => db }, apiErrorHandler: { reportApiError() {} }, cronHealth: { withCronHealth: (_n, h) => h },
        operationalAlerts: { authorizedAlert: () => true }, promoLimit: { createPromoLimit: (sb, o) => createPromoLimit(sb, { ...o, now: () => at }) },
    }, createRouteContext());
    const res = response();
    await route.namespace.default({ method: 'GET', headers: {}, query: {} }, res);
    return { written: written.length, stamped: stamped.length, body: res.body };
}

test('the finish your page nudge keeps the hours and the player\'s choices, and is scheduled in the day', async () => {
    const day = await pageNudge(NOON);
    assert.deepEqual([day.written, day.stamped, day.body.nudged], [1, 1, 1]);
    const night = await pageNudge(NIGHT);
    assert.deepEqual([night.written, night.stamped, night.body.held], [0, 0, 1], 'not told, so not stamped');
    const off = await pageNudge(NOON, { notification_preferences: [{ marketing_enabled: false }] });
    assert.deepEqual([off.written, off.stamped, off.body.blocked], [0, 0, 1]);
    const [, hour, minute] = /'\/api\/cron\/social-page-completion-nudge',\s*dict\(day='\*\/3', hour=(\d+), minute=(\d+)\)/.exec(read('scripts/openclaw-cron-dispatcher.py'));
    assert.match(read('pages/api/cron/social-page-completion-nudge.js'), /\.order\('metadata->>nudge_sent_at', \{ ascending: true, nullsFirst: true \}\)/, 'the longest waiting page first');
    for (const month of ['01', '07']) assert.equal(inSendHours(null, new Date(`2027-${month}-10T${hour.padStart(2, '0')}:${minute.padStart(2, '0')}:00Z`)), true, `month ${month}`);
});

test('a broadcast leaves out muted and limited players, and stops when a choice cannot be read', async () => {
    const db = (tables, broken) => ({
        rpc: async () => ({ data: [], error: null }),
        from: (table) => {
            const q = {};
            for (const f of ['select', 'eq', 'in', 'or', 'order', 'range', 'limit', 'gte']) q[f] = () => q;
            q.then = (done) => done(table === broken ? { data: null, error: new Error(`${table} timeout`) } : { data: tables[table] || [], error: null });
            return q;
        },
    });
    const profiles = [{ id: A, email: 'one.player@gmail.com', username: 'one' }];
    const emails = async (tables, broken) => (await resolvePromoAudience(db({ profiles, ...tables }, broken), { scope: 'all', nowMs: NOON.getTime() })).emails;
    assert.deepEqual(await emails({}), ['one.player@gmail.com']);
    assert.deepEqual(await emails({ notification_preferences: [{ user_id: A, mute_all: true }] }), []);
    assert.deepEqual(await emails({ responsible_gaming_limits: [{ user_id: A, self_excluded_until: '2027-06-01T00:00:00Z' }] }), []);
    for (const broken of ['notification_preferences', 'email_preferences', 'responsible_gaming_limits']) await assert.rejects(emails({}, broken), new RegExp(broken), broken);
});

test('a promotion never reaches for a real transport itself', () => {
    for (const file of SENDERS.promo) {
        const source = read(file);
        if (file.endsWith('lifecycleEngine.mjs')) continue; // its default is for the admin test send; both callers are checked below
        assert.doesNotMatch(source, /dailyDigest\/delivery|transactionalEmail|api\.resend\.com|api\.twilio\.com/, file);
    }
    for (const file of SENDERS.opensTheGate) assert.match(read(file), /createPromoLimit\(/, file);
    // Whoever runs a promotion is a file that opens the gate.
    const runners = /\b(runWelcomeBack|runRelaunchNotice|runPlayerAnnouncements|runOrganicWelcomeDrip|runKingsClubInviteOffers|runStep2AbandonmentRecovery|runKingsClubAdOfferSweep|runLifecycleRetention|runVipSignupNudges|runVipSignupSweep)\(sb/;
    for (const file of files('pages/').filter((f) => runners.test(read(f)))) assert.ok(SENDERS.opensTheGate.includes(file), file);
    const host = read('pages/api/admin/host-ticket-action.js');
    assert.doesNotMatch(host.replace(/createPromoLimit\([^\n]+/, ''), /await sendSms\(|await sendTransactionalEmail\(/, 'the ticket reminder uses the gate');
    assert.match(read('src/lib/promoCampaigns/dispatch.mjs'), /if \(!inSendHours\(null, now\)\)[\s\S]+claimBroadcastDay\([\s\S]+claimBroadcastDay\(/, 'the broadcast keeps the hours and claims both channels');
    const immediateOrCronGrowthSenders = new Set([
        'src/lib/growth/growthReceiptDelivery.server.mjs',
        'src/lib/growth/growthEventLifecycle.server.mjs',
    ]);
    for (const file of SENDERS.leads) {
        const source = read(file);
        const scheduled = (source.match(/scheduledAt:/g) || []).length;
        assert.equal((source.match(/scheduledAt: latestSendTime\(/g) || []).length, scheduled, file);
        if (!immediateOrCronGrowthSenders.has(file)) assert.equal(scheduled, 2, file);
    }
    assert.match(read('src/lib/growth/growthReceiptDelivery.server.mjs'), /guardSmsSend\(/, 'growth SMS receipts pass guardSmsSend');
    assert.match(read('src/lib/growth/growthReceiptDelivery.server.mjs'), /List-Unsubscribe/, 'growth email receipts carry 1-click List-Unsubscribe');
    assert.match(read('src/lib/growth/growthEventLifecycle.server.mjs'), /if \(!dryRun && !inSendHours\(null, refDate\)\)/, 'growth lifecycle cron holds during quiet hours');
    assert.match(read('src/lib/growth/growthEventLifecycle.server.mjs'), /guardSmsSend\(/, 'growth roll-call SMS passes guardSmsSend');
    assert.match(read('src/lib/growth/growthEventLifecycle.server.mjs'), /List-Unsubscribe/, 'growth roll-call & recap emails carry 1-click List-Unsubscribe');
});

test('codes, receipts and security mail know nothing of the gate, so it can never hold one', () => {
    for (const file of [...SENDERS.transactional, ...SENDERS.transport]) assert.doesNotMatch(read(file), /promoLimit|sendRules/, file);
});

/** The player's choices as the tables hold them, and the one-a-day claim always free. */
function player(tables = {}, { choice = { opted_in: true, chosen_at: '2026-12-24T18:00:00Z', phone_verified: true }, broken = null } = {}) {
    const claims = [];
    return {
        claims,
        rpc: async (name, a) => {
            if (name === 'fn_player_text_choice') return { data: choice, error: null };
            if (name === 'fn_promo_message_claim') claims.push(a.p_channel);
            return { data: { ok: true, id: 'c' }, error: null };
        },
        from: (table) => {
            const q = {};
            for (const f of ['select', 'eq', 'in', 'gte', 'limit', 'order']) q[f] = () => q;
            q.then = (done) => done(table === broken ? { data: null, error: { message: 'timeout' } } : { data: tables[table] || [], error: null });
            return q;
        },
    };
}
function gate(sb, at = NOON) {
    const sent = [];
    const limit = createPromoLimit(sb, {
        now: () => at,
        sendEmail: async (m) => { sent.push(m); return { ok: true, id: 'm' }; },
        sendSms: async (body, o) => { sent.push({ body, ...o }); return { ok: true, id: 't' }; },
        notify: async (_c, n) => { sent.push(n); return { ok: true }; },
    });
    const send = (key) => ({
        email: () => limit.sendEmail({ to: ['a@gmail.com'], subject: 's', html: '<p>Hi</p>', text: 'Hi', idempotencyKey: key }),
        sms: () => limit.sendSms('Your chips are here', { to: '+13122340100', messageKey: key }),
        push: () => limit.push(key, A, async () => { sent.push(key); return { ok: true }; }),
    });
    return { sent, limit, send };
}

test('held at night on every channel, and sent at 9 in the morning', async () => {
    for (const key of [`welcome-back-${A}`, `step2-recovery:${A}`, `kc-offer-verify-nudge:${A}`, `announcement-new-year-${A}`]) {
        const night = gate(player(), NIGHT);
        const day = gate(player(), MORNING);
        for (const channel of ['email', 'sms', 'push']) {
            assert.equal((await night.send(key)[channel]()).held, true, `${key} ${channel}`);
            assert.equal((await day.send(key)[channel]()).ok, true, `${key} ${channel}`);
        }
        assert.deepEqual([night.sent.length, day.sent.length, night.limit.summary.errors], [0, 3, []]);
    }
    for (const [utc, open] of [['14:59', false], ['15:00', true], ['01:59', true], ['02:00', false]]) assert.equal(inSendHours(null, new Date(`2026-12-26T${utc}:00Z`)), open, utc);
    assert.equal(latestSendTime(Date.parse('2026-12-26T18:00:00Z')).toISOString(), '2026-12-26T18:00:00.000Z');
    assert.equal(latestSendTime(Date.parse('2026-12-26T09:00:00Z')).toISOString(), '2026-12-26T01:45:00.000Z', 'a scheduled one moves to the evening before');
});

test('a player who said stop, or never said yes, is not sent to, and it is final', async () => {
    const prefs = (over) => ({ notification_preferences: [{ mute_all: false, marketing_enabled: null, email_enabled: true, sms_enabled: false, updated_at: '2026-12-01T00:00:00Z', ...over }] });
    const no = { opted_in: false, chosen_at: null, phone_verified: true };
    const cases = [
        ['email', { email_preferences: [{ unsubscribed_at: '2026-12-20T00:00:00Z' }] }, {}, 'unsubscribed'],
        ['email', { newsletter_subscribers: [{ email: 'a@gmail.com', is_active: false }] }, {}, 'unsubscribed'],
        ['email', { newsletter_subscribers: [{ email: 'a@gmail.com', is_active: true, source: 'pref:wire_only' }] }, {}, 'unsubscribed'],
        ['email', prefs({ marketing_enabled: false }), {}, 'marketing off'],
        ['push', prefs({ marketing_enabled: false }), {}, 'marketing off'],
        ['email', prefs({ email_enabled: false }), {}, 'email turned off'],
        ['push', prefs({ mute_all: true }), {}, 'muted'],
        ['sms', prefs({ mute_all: true }), {}, 'muted'],
        // Responsible gaming, the rule the chip notices already keep (fn_chip_notice_block).
        ...['email', 'sms', 'push'].map((channel) => [channel, { responsible_gaming_limits: [{ self_excluded_until: '2027-06-01T00:00:00Z' }] }, {}, 'self-excluded or has a play limit']),
        ['push', { responsible_gaming_limits: [{ cooling_off_until: '2026-12-28T00:00:00Z' }] }, {}, 'self-excluded or has a play limit'],
        ['email', { responsible_gaming_limits: [{ weekly_deposit_limit: 100 }] }, {}, 'self-excluded or has a play limit'],
        ['email', { responsible_gaming_limits: [{ self_excluded_until: '2026-12-01T00:00:00Z', weekly_deposit_limit: null }] }, {}, null],
        ['sms', { newsletter_subscribers: [{ email: 'sms:+13122340100', is_active: false, source: 'sms_opt_out' }] }, {}, 'replied STOP'],
        ['sms', {}, { choice: no }, 'no permission for promotional texts'],
        ['sms', prefs({ updated_at: '2026-12-25T00:00:00Z' }), {}, 'texts turned off'],
        ['sms', { low_chip_notices: [{ id: 1 }, { id: 2 }] }, {}, 'two texts this month already'],
        // Allowed: the column is created false for everyone, and a later yes beats it.
        ['sms', prefs(), {}, null],
        ['sms', { player_profile_survey: [{ sms_opt_in: true, consent_at: '2026-12-23T00:00:00Z' }] }, { choice: no }, null],
        // The survey said yes, then settings said no.
        ['sms', { player_profile_survey: [{ sms_opt_in: true, consent_at: '2026-12-23T00:00:00Z' }] }, { choice: { ...no, chosen_at: '2026-12-24T00:00:00Z' } }, 'no permission for promotional texts'],
    ];
    for (const [channel, tables, options, why] of cases) {
        const w = gate(player(tables, options));
        const answer = await w.send(`welcome-back-${A}`)[channel]();
        if (why === null) assert.equal(answer.ok, true, `${channel} should be sent`);
        else assert.deepEqual(answer, { ok: false, blocked: true, error: `not sent: ${why}` });
        assert.equal(w.sent.length, why === null ? 1 : 0, why);
    }
});

test('a choice that cannot be read holds the message and opens the alert, even for an announcement', async () => {
    for (const broken of ['notification_preferences', 'email_preferences', 'newsletter_subscribers', 'responsible_gaming_limits']) {
        const w = gate(player({}, { broken }));
        assert.equal((await w.send(`announcement-new-year-${A}`).email()).held, true, broken);
        assert.deepEqual([w.sent.length, w.limit.summary.errors.length], [0, 1]);
        assert.doesNotMatch(w.limit.summary.errors.join(), new RegExp(A));
    }
});

test('a receipt or something asked for goes at night, to anyone, with nothing read', async () => {
    const w = gate({ rpc: () => assert.fail('asked'), from: () => assert.fail('asked') }, NIGHT);
    for (const key of [`kc-ad-offer-paid:${A}:chips25`, `referral-verification:${A}`]) assert.equal((await w.send(key).email()).ok, true, key);
    assert.equal(w.sent[0].html, '<p>Hi</p>', 'and unchanged');
});

test('the gate adds the address, this player\'s own unsubscribe and STOP when a sender forgot them', async () => {
    const env = { CRON_SECRET: 'test-only-secret' };
    const bare = completeMarketingEmail({ html: '<html><body><p>Hi</p></body></html>', text: 'Hi' }, A, env);
    for (const body of [bare.html, bare.text]) {
        assert.match(body, /9624 Cicero Ave/);
        assert.match(body, /\/api\/retention\/unsubscribe\?t=/);
    }
    assert.match(bare.html, /<\/p><\/body><\/html>$/, 'inside the body');
    assert.match(bare.headers['List-Unsubscribe'], /unsubscribe\?t=/);
    assert.equal(bare.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
    assert.deepEqual(completeMarketingEmail(bare, A, env), bare, 'once is enough');
    const w = gate(player());
    await w.send(`kings-club-invite-25:${A}`).sms();
    assert.equal(w.sent[0].body, 'Your chips are here Reply STOP to opt out.');
});

test('a held welcome is written down as nothing, a refused one as final', async () => {
    const run = async (answer) => {
        const marks = [];
        const empty = () => { const q = {}; for (const f of ['select', 'eq', 'gte', 'or', 'order', 'in', 'limit', 'maybeSingle']) q[f] = () => q; q.then = (done) => done({ data: [], error: null }); return q; };
        const sb = { from: empty, rpc: async (name, a) => {
            if (name === 'fn_sp_signup_welcome_back_run') return { data: { awarded: [{ user_id: A, username: 'g', club: 'KINGS CLUB', email: 'a@gmail.com', phone: '3122340100', amount: 25 }], awarded_count: 1 }, error: null };
            marks.push([a.p_channel, a.p_ok, a.p_detail]);
            return { data: null, error: null };
        } };
        const out = await runWelcomeBack(sb, { sendEmail: async () => answer, sendSms: async () => answer });
        return { out, marks };
    };
    const held = await run({ ok: false, held: true, error: 'held: night' });
    assert.deepEqual([held.marks, held.out.held, held.out.emails_failed, held.out.texts_failed], [[], 2, 0, 0]);
    const refused = await run({ ok: false, blocked: true, error: 'not sent: unsubscribed' });
    assert.deepEqual([refused.marks, refused.out.blocked, refused.out.emails_failed], [[['email', false, 'not sent: unsubscribed'], ['sms', false, 'not sent: unsubscribed']], 2, 0]);
    assert.equal((read('src/lib/welcomeBack/run.mjs').match(/&& !refusedByPlayer\(/g) || []).length, 4, 'and a refusal is never retried');
});

test('each new player gets the step due now, never one that has passed', () => {
    const step = (stamp, verified, minMs, maxMs) => ({ stamp, verified, minMs, maxMs });
    const steps = [step('d1', false, 20, 96), step('d3', false, 68, 168), step('d7', true, 144, 336), step('d21', true, 480, 576)];
    const due = (ageMs, verified, meta = {}) => dueStep(steps, { ageMs, verified, meta })?.stamp || null;
    assert.deepEqual([due(10, false), due(30, false), due(70, false), due(200, false)], [null, 'd1', 'd3', null]);
    assert.equal(due(70, false, { d3: 'x' }), null, 'Day 1 was missed and is not sent after Day 3');
    assert.deepEqual([due(70, true), due(150, true), due(400, true), due(500, true)], [null, 'd7', null, 'd21']);
});

test('the drip pages past the newest accounts, asks the profile who is verified, and never sends a burst', async () => {
    const now = NOON.getTime();
    const ago = (h) => new Date(now - h * 3_600_000).toISOString();
    const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
    const users = [
        ...Array.from({ length: 1000 }, (_, i) => ({ id: id(i), email: `fresh${i}@gmail.com`, created_at: ago(1 + i / 100), user_metadata: {} })),
        ...Array.from({ length: 80 }, (_, i) => ({ id: id(2000 + i), email: `week${i}@gmail.com`, created_at: ago(170 + i / 100), user_metadata: { unlock_key: 'calc-save-odds', organic_welcome_sent_at: ago(150) } })),
    ];
    const pages = [];
    const asked = [];
    const sb = {
        auth: { admin: {
            listUsers: async ({ page, perPage }) => { pages.push(page); return { data: { users: users.slice((page - 1) * perPage, page * perPage) }, error: null }; },
            updateUserById: async (uid, { user_metadata }) => { users.find((u) => u.id === uid).user_metadata = user_metadata; return { error: null }; },
        } },
        from: () => ({ select: () => ({ in: async (_c, ids) => { asked.push(...ids); return { data: ids.map((i) => ({ id: i, phone_verified: true })), error: null }; } }) }),
    };
    const keys = [];
    const sendEmail = async (m) => { keys.push(m.idempotencyKey.replace(/-0000.*/, '')); return { ok: true }; };
    const first = await runOrganicWelcomeDrip(sb, { sendEmail, now, maxDay7Sends: 1000 });
    assert.deepEqual(pages, [1, 2], 'a second page was read');
    assert.equal(asked.length, 80);
    assert.equal(first.day7Sent, 50, 'fifty in one run');
    assert.deepEqual([...new Set(keys)], ['organic-habit-day7'], 'verified on the profile, so Day 7 and not "verify your phone"');
    assert.equal((await runOrganicWelcomeDrip(sb, { sendEmail, now, maxDay7Sends: 1000 })).day7Sent, 30);
    const blind = { ...sb, from: () => ({ select: () => ({ in: async () => ({ data: null, error: { message: 'down' } }) }) }) };
    const out = await runOrganicWelcomeDrip(blind, { sendEmail: () => assert.fail('sent blind'), now });
    assert.equal(out.errors.length, 1);
});

test('the reload push finds a player behind the newest 25, and stamps only who was told', async () => {
    const uid = (n) => `player-${n}`;
    const offers = Array.from({ length: 60 }, (_, i) => ({ user_id: uid(i) }));
    const stamped = [];
    const table = (name) => {
        const filters = {};
        const q = { update: (patch) => { q.patch = patch; return q; } };
        for (const f of ['select', 'lte', 'gte', 'gt', 'lt', 'order', 'not', 'limit', 'neq', 'or', 'maybeSingle', 'single', 'insert', 'upsert', 'contains', 'ilike', 'range']) q[f] = () => q;
        q.eq = (c, v) => { filters[c] = v; return q; };
        q.is = (c) => { filters[`null:${c}`] = true; return q; };
        q.in = (c, v) => { filters[c] = v; return q; };
        q.then = (done) => {
            if (q.patch) { if (filters['null:expiry_warn_2d_sent_at']) stamped.push(filters.user_id); return done({ data: [], error: null }); }
            if (name === 'club_invite_promo_offers') return done({ data: filters.offer_type === 'chips25' && filters['null:expiry_warn_2d_sent_at'] ? offers : [], error: null });
            const ids = filters.user_id || filters.id || [];
            if (name === 'club_members' && Array.isArray(ids)) return done({ data: ids.map((user_id) => ({ user_id, chip_balance: ['player-50', 'player-55', 'player-58'].includes(user_id) ? 1 : 40 })), error: null });
            if (name === 'profiles' && Array.isArray(ids)) return done({ data: ids.map((i) => ({ id: i, total_hands_played: 30 })), error: null });
            if (name === 'table_seats') return done({ data: [{ user_id: 'player-58' }], error: null });
            return done({ data: [], error: null });
        };
        return q;
    };
    const told = [];
    const notify = async (_c, n) => { told.push(n.userId); return { ok: n.userId !== 'player-55' }; };
    const out = await runKingsClubAdOfferSweep({ from: table, rpc: async () => ({ data: null, error: null }) }, { notify, sendCapi: null, sendEmail: null });
    assert.deepEqual(told, ['player-50', 'player-55'], 'player 58 has chips on a table');
    assert.deepEqual([out.lowChipReloadNudgesSent, stamped], [1, ['player-50']]);
});

test('START brings texts back and nothing else', () => {
    const source = read('pages/api/webhooks/twilio-inbound.js');
    assert.doesNotMatch(source, /mute_all/);
    assert.match(source, /sms_enabled: !optingOut/);
});

test('signup and help read the one copy of the promo rules, and nobody says promo chips expire', () => {
    assert.match(read('pages/auth/signup.js'), /const promoPlayThroughTerms = PROMO_CHIP_RULES;/);
    const answer = read('src/lib/geevesKB/clubsAndFinancials.js');
    assert.match(answer, /\$\{PROMO_CHIP_RULES\}/);
    assert.match(answer, /There Is No Part Release/);
    assert.match(read('src/lib/geevesKB/clubArenaAdmin.js'), /four times the promo in fees, then twice the winnings, and cashouts open 14 days after signup/);
    const faq = read('pages/hub/diamond-store.js');
    assert.doesNotMatch(faq, /Promo Chips Credited On Every Paid Monthly And Yearly Renewal Stay/);
    // This test required "Expire After 30 Days" until 2026-12-27, a day after that rule had ended.
    assert.match(faq, /a: VIP_RENEWAL_BONUS_ANSWER,/);
    assert.match(read('src/lib/promo/promoChipRules.mjs'), /Play A Hand Or Event Within 7 Days And They Do Not Expire/);
});
