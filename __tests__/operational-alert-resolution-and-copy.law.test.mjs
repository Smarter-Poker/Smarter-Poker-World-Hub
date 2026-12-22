/**
 * OPERATIONAL ALERT RESOLUTION & NOTIFICATION COPY HARDENING LAW (2026-12-21)
 *
 * Regression & class-hardening gate for the World Hub notification feed defects
 * observed in production (`public.notifications` id `8872bb9d-7986-4151-a8e8-614843ea790a`,
 * `inbox_id = 461201`, `Unintended Delay Between Hands`):
 *
 *   1. WH-RC1 (`Status Unavailable` on 8 of 10 `fn_ca_owner_page_kind` sources):
 *      `enrichOperationalResolution` handled only `owner-operational-notifications`
 *      (with a `ca_drift_incidents` UUID) and `alertmanager` recovery twins, leaving
 *      `financial-alerts-backfill` (`fn_ca_hand_gap_watch` / `Unintended Delay Between Hands`),
 *      `migration-install-watch`, `ca-stall-watch`, `engine-alerts-backfill`,
 *      `engine-cutover-watch`, `cutover-readiness-watch`, `daily-window`,
 *      `hetzner-network-watch`, and non-incident `owner-operational-notifications`
 *      (`guarantee_bank_short:*`) returning `{ status: 'unknown' }` ("Status Unavailable")
 *      both while actively open AND after resolving.
 *
 *   2. WH-RC2 (Raw `snake_case` telemetry identifiers & digit/plural title-case mangling):
 *      `pages/api/notifications/feed.js`, `src/lib/notificationMessageText.mjs`,
 *      `pages/api/notifications/list.js`, and `HubNotificationsFeed.jsx` Realtime `INSERT`
 *      rendered raw database enum tokens (`All_In_Showdown`, `Showdown_Checked_River`,
 *      `Showdown_River_Chips`, `Fn_Ca_Hand_Gap_Watch`) and capitalised digit-bearing
 *      identifiers (`(p95` -> `(P95`, `(a224b68ae)` -> `(A224b68ae)`) and plural
 *      suffixes (`subscription(s)` -> `Subscription(S)`).
 *
 * Run:
 *   node --experimental-vm-modules --test __tests__/operational-alert-resolution-and-copy.law.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
    ACTIVE_OPERATIONAL_ALERT_REFRESH_MS,
    enrichOperationalResolution,
    HANDLED_OPERATIONAL_ALERT_SOURCES,
    MAX_UNKNOWN_ALERT_POLL_ATTEMPTS,
    OWNER_PAGE_ALERT_SOURCES,
    unresolvedOwnerOperationalAlertIds,
} from '../src/lib/notifications/operationalResolution.mjs';
import { createJoinRefresh } from '../src/lib/notifications/feedSync.mjs';
import {
    enforceNotificationTitleCase,
    formatNotificationDisplayText,
} from '../src/lib/notifications/operationalCopy.mjs';
import { OWNER_OPERATIONAL_ID } from '../src/lib/notifications/ownerOperationalClassifier.mjs';
import { notificationMessageText } from '../src/lib/notificationMessageText.mjs';
import { resolveNotificationRoute } from '../src/lib/notificationRoute.js';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const FEED_SRC = readFileSync(join(ROOT, 'pages/api/notifications/feed.js'), 'utf8');
const LIST_SRC = readFileSync(join(ROOT, 'pages/api/notifications/list.js'), 'utf8');
const HUB_FEED_SRC = readFileSync(join(ROOT, 'src/components/notifications/HubNotificationsFeed.jsx'), 'utf8');
const BELL_SRC = readFileSync(join(ROOT, 'src/components/club-arena/NotificationBell.js'), 'utf8');

const uuid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

// Every source declared by `public.fn_ca_owner_page_kind(p_source, p_alertname, p_severity)`.
const REQUIRED_OWNER_PAGE_SOURCES = [
    'ca-stall-watch',
    'alertmanager',
    'engine-alerts-backfill',
    'owner-operational-notifications',
    'engine-cutover-watch',
    'daily-window',
    'migration-install-watch',
    'cutover-readiness-watch',
    'financial-alerts-backfill',
    'hetzner-network-watch',
];

function makeResolutionDb(tables, { failed = null } = {}) {
    const calls = [];
    return {
        calls,
        db: {
            from(table) {
                const call = { table, filters: [], limit: null };
                calls.push(call);
                const q = {
                    select() { return q; },
                    eq(key, value) {
                        const path = key.split(/->>?/);
                        call.filters.push((row) => {
                            const cell = path.reduce((v, k) => v?.[k], row);
                            return (key.includes('->>') ? String(cell) : cell) === value;
                        });
                        return q;
                    },
                    in(key, values) {
                        call.filters.push((row) => values.includes(row[key]));
                        return q;
                    },
                    limit(value) { call.limit = value; return q; },
                    then(onFulfilled, onRejected) {
                        if (failed === table) {
                            return Promise.resolve({ data: null, error: new Error(`Refused ${table}`) }).then(onFulfilled, onRejected);
                        }
                        const rows = (tables[table] || [])
                            .filter((row) => call.filters.every((fn) => fn(row)))
                            .slice(0, call.limit ?? undefined);
                        return Promise.resolve({ data: rows, error: null }).then(onFulfilled, onRejected);
                    },
                };
                return q;
            },
        },
    };
}

test('WH-RC1a: active and resolved Unintended Delay Between Hands (financial-alerts-backfill) resolve from financial_alerts authority instead of Status Unavailable', async () => {
    const openAlertId = 'ac6b9e88-5a5c-4991-adc0-1adc57fc7cc9';
    const resolvedAlertId = 'cc4b698a-6677-4169-be8a-2ba21aa55aae';
    const resolvedIso = '2026-12-20T03:36:01.858761+00:00';

    const { db, calls } = makeResolutionDb({
        operational_alert_events: [
            {
                id: 461201,
                source: 'financial-alerts-backfill',
                alertname: 'fn_ca_hand_gap_watch',
                status: 'firing',
                event_key: openAlertId,
                payload: { original_event: { id: openAlertId, resolved: false, resolved_at: null } },
                last_received_at: '2026-12-21T02:46:03.140097+00:00',
            },
            {
                id: 459910,
                source: 'financial-alerts-backfill',
                alertname: 'fn_ca_hand_gap_watch',
                status: 'resolved',
                event_key: resolvedAlertId,
                payload: {
                    resolved_at: resolvedIso,
                    original_event: { id: resolvedAlertId, resolved: false, resolved_at: null },
                },
                last_received_at: '2026-12-20T02:46:03.602195+00:00',
            },
        ],
        financial_alerts: [
            { id: openAlertId, resolved: false, resolved_at: null },
            { id: resolvedAlertId, resolved: true, resolved_at: resolvedIso },
        ],
    });

    const rows = [
        {
            id: '8872bb9d-7986-4151-a8e8-614843ea790a',
            user_id: OWNER_OPERATIONAL_ID,
            type: 'system',
            title: 'Unintended Delay Between Hands',
            actor_name: 'Unintended Delay Between Hands',
            message: 'Tournament All-In Showdown Hands Have Been Delayed For 15 Minutes.',
            read: false,
            data: { kind: 'hand_delay', alert: 'fn_ca_hand_gap_watch', source: 'owner-real-alert', inbox_id: 461201 },
        },
        {
            id: '046968b9-8e37-4891-9e1e-5dce094f3bdd',
            user_id: OWNER_OPERATIONAL_ID,
            type: 'system',
            title: 'Unintended Delay Between Hands',
            actor_name: 'Unintended Delay Between Hands',
            message: 'Tournament All-In Showdown Hands Have Been Delayed For 15 Minutes.',
            read: true,
            data: { kind: 'hand_delay', alert: 'fn_ca_hand_gap_watch', source: 'owner-real-alert', inbox_id: 459910 },
        },
    ];

    const result = await enrichOperationalResolution(db, rows, OWNER_OPERATIONAL_ID);
    assert.deepEqual(result[0].operationalResolution, { status: 'open' });
    assert.equal(result[0].title, 'Unintended Delay Between Hands');
    assert.deepEqual(result[1].operationalResolution, { status: 'resolved', resolvedAt: resolvedIso });
    assert.equal(result[1].title, 'Unintended Delay Between Hands (Resolved)');
    assert.equal(result[1].actor_name, 'Unintended Delay Between Hands (Resolved)');
    assert.ok(calls.every((c) => c.limit > 0 && c.limit <= rows.length), 'every query must remain strictly bounded by page size');

    // Refused financial_alerts read fails closed to 'unknown' (never fabricates 'open' or 'resolved').
    const refused = makeResolutionDb({
        operational_alert_events: [
            {
                id: 461201,
                source: 'financial-alerts-backfill',
                alertname: 'fn_ca_hand_gap_watch',
                status: 'firing',
                event_key: openAlertId,
                payload: { original_event: { id: openAlertId, resolved: false } },
            },
        ],
        financial_alerts: [],
    }, { failed: 'financial_alerts' });
    const refusedRows = await enrichOperationalResolution(refused.db, [rows[0]], OWNER_OPERATIONAL_ID);
    assert.equal(refusedRows[0].operationalResolution.status, 'unknown');
});

test('WH-RC1b: all 10 fn_ca_owner_page_kind operational alert sources resolve cleanly when closed and report open while firing', async () => {
    const incidentId = uuid(77);
    const episodeId = '95215e90-c2e1-4e89-9b08-72a638f8acb3';
    const faId = uuid(88);
    const alert = { fingerprint: 'fp-1', startsAt: '2026-12-20T01:00:00.000Z' };
    const tResolved = '2026-12-20T02:00:00.000Z';

    const inboxEvents = [
        { id: 101, source: 'ca-stall-watch', alertname: 'TableStoppedDealing', status: 'resolved', payload: { resolved_at: tResolved } },
        { id: 102, source: 'alertmanager', alertname: 'EngineDown', status: 'firing', payload: { alert } },
        { id: 1029, source: 'alertmanager', alertname: 'EngineDown', status: 'resolved', payload: { alert: { ...alert, endsAt: tResolved } } },
        {
            id: 103,
            source: 'engine-alerts-backfill',
            alertname: 'ClubArenaEngineKillStorm',
            status: 'firing',
            payload: {
                original_event: {
                    starts_at: '2026-12-20T01:00:00.000Z',
                    labels: { engine_alert_episode_id: episodeId },
                },
            },
        },
        {
            id: 1039,
            source: 'engine-alerts-backfill',
            alertname: 'ClubArenaEngineKillStorm',
            status: 'resolved',
            payload: {
                original_event: {
                    ends_at: tResolved,
                    labels: { engine_alert_episode_id: episodeId },
                },
            },
        },
        {
            id: 104,
            source: 'owner-operational-notifications',
            alertname: 'financial_incident:Chip Drift',
            status: 'resolved',
            payload: { original_notification: { user_id: OWNER_OPERATIONAL_ID, data: { incident_id: incidentId } } },
        },
        {
            id: 1041,
            source: 'owner-operational-notifications',
            alertname: 'guarantee_bank_short:More Chips Needed',
            status: 'firing',
            investigation_status: 'historical',
            investigation: { verified_at: tResolved },
            payload: { original_notification: { user_id: OWNER_OPERATIONAL_ID, data: { club_id: uuid(5) } } },
        },
        { id: 105, source: 'engine-cutover-watch', alertname: 'EngineCutoverMissed', status: 'resolved', payload: { resolved_at: tResolved } },
        { id: 106, source: 'daily-window', alertname: 'DailyWindowLobbyCloseKeepsFailing', status: 'firing', payload: {} },
        { id: 107, source: 'migration-install-watch', alertname: 'MergedMigrationNotInstalled', status: 'resolved', payload: { resolved_at: tResolved } },
        { id: 108, source: 'cutover-readiness-watch', alertname: 'CutoverReadinessAtRisk', status: 'resolved', payload: { resolved_at: tResolved } },
        { id: 109, source: 'financial-alerts-backfill', alertname: 'fn_ca_hand_gap_watch', status: 'resolved', event_key: faId, payload: { resolved_at: tResolved, original_event: { id: faId } } },
        { id: 110, source: 'hetzner-network-watch', alertname: 'EngineUnreachableFromOutside', status: 'firing', payload: {} },
    ];

    const coveredSources = new Set(inboxEvents.map((e) => e.source));
    for (const requiredSource of REQUIRED_OWNER_PAGE_SOURCES) {
        assert.ok(coveredSources.has(requiredSource), `missing test coverage for ${requiredSource}`);
    }

    const pageRows = [
        [101, 'TableStoppedDealing'],
        [102, 'EngineDown'],
        [103, 'ClubArenaEngineKillStorm'],
        [104, 'financial_incident:Chip Drift'],
        [1041, 'guarantee_bank_short:More Chips Needed'],
        [105, 'EngineCutoverMissed'],
        [106, 'DailyWindowLobbyCloseKeepsFailing'],
        [107, 'MergedMigrationNotInstalled'],
        [108, 'CutoverReadinessAtRisk'],
        [109, 'fn_ca_hand_gap_watch'],
        [110, 'EngineUnreachableFromOutside'],
    ].map(([inboxId, alertName], idx) => ({
        id: uuid(200 + idx),
        user_id: OWNER_OPERATIONAL_ID,
        type: 'system',
        title: `Alert ${inboxId}`,
        actor_name: `Alert ${inboxId}`,
        message: 'Test operational message',
        read: false,
        data: { source: 'owner-real-alert', inbox_id: inboxId, alert: alertName },
    }));

    const { db } = makeResolutionDb({
        operational_alert_events: inboxEvents,
        ca_drift_incidents: [{ id: incidentId, status: 'resolved', resolved_at: tResolved }],
        financial_alerts: [{ id: faId, resolved: true, resolved_at: tResolved }],
    });

    const enriched = await enrichOperationalResolution(db, pageRows, OWNER_OPERATIONAL_ID);
    const statuses = Object.fromEntries(enriched.map((r) => [r.data.inbox_id, r.operationalResolution.status]));
    assert.deepEqual(statuses, {
        101: 'resolved',
        102: 'resolved',
        103: 'resolved',
        104: 'resolved',
        1041: 'resolved',
        105: 'resolved',
        106: 'open',
        107: 'resolved',
        108: 'resolved',
        109: 'resolved',
        110: 'open',
    });
});

test('WH-RC2: operational snake_case tokens humanise cleanly and identifiers/acronyms/magnitudes/filenames are never mangled across feed, client, and bell', () => {
    const start = FEED_SRC.indexOf('function enforceTitleCase');
    const end = FEED_SRC.indexOf('// ── Server-side in-memory TTL cache', start);
    assert.ok(start > -1 && end > start, 'enforceTitleCase block must remain bounded in feed.js');
    const enforceTitleCase = new Function(
        `${FEED_SRC.slice(start, end)}; return enforceTitleCase;`
    )();

    assert.match(
        FEED_SRC,
        /import\s*\{\s*formatNotificationDisplayText\s*\}\s*from\s*'\.\.\/\.\.\/\.\.\/src\/lib\/notifications\/operationalCopy\.mjs'/,
        'feed.js must import formatNotificationDisplayText directly from operationalCopy.mjs (no inline fork)'
    );
    assert.deepEqual([...OWNER_PAGE_ALERT_SOURCES].sort(), [...REQUIRED_OWNER_PAGE_SOURCES].sort());

    // Exact parity between feed.js enforceTitleCase and shared operationalCopy.mjs enforceNotificationTitleCase:
    for (const sample of [
        'production serves main exactly (a224b68ae).',
        'merged at dec 21 06:50 central (abcdefab).',
        'top slow phase: Load Next Hand Inputs [table aabbccdd] [tournament eeffbeef]',
        'top tournament: Nightly $35K GTD ($100K Guarantee, 5X Stack).',
        '20261221125000_balancer_board_rpc_cron_stagger_and_gap_watch.sql merged at dec 21 06:50 central (abcdefab)',
        'open accounts.hetzner.com. host ca-static.smarter.poker.',
        'inspect https://smarter.poker/hub/club-arena/table/abcdef12-3456-7890-abcd-ef1234567890?raw_key=keep_me',
        '3 zombie subscription(s) across 1 user(s) cannot receive push',
        '(recommended) check your VIP status in 6-max',
    ]) {
        assert.equal(enforceTitleCase(sample), enforceNotificationTitleCase(sample), `title-case drift on: ${sample}`);
    }

    // Backticks, key=value pairs, and curly quotes humanise snake_case while URL query strings stay untouched:
    assert.equal(
        formatNotificationDisplayText(
            'Slowest `load_next_hand_inputs` phase=operator_floor_boundary “all_in_showdown” at https://smarter.poker/api/test?shape=all_in_showdown',
            'system',
            { source: 'owner-real-alert' }
        ),
        'Slowest `Load Next Hand Inputs` phase=Operator Floor Boundary “All-In Showdown” at https://smarter.poker/api/test?shape=all_in_showdown'
    );

    // Phase 3 typography & identifier preservation laws:
    assert.equal(
        enforceTitleCase('top slow phase: Load Next Hand Inputs [table aabbccdd] [tournament eeffbeef]'),
        'Top Slow Phase: Load Next Hand Inputs [Table aabbccdd] [Tournament eeffbeef]'
    );
    assert.equal(
        enforceTitleCase('merged at dec 21 06:50 central (abcdefab).'),
        'Merged At Dec 21 06:50 Central (abcdefab).'
    );
    assert.equal(
        enforceTitleCase('top tournament: Nightly $35K GTD ($100M series, 5X stack).'),
        'Top Tournament: Nightly $35K GTD ($100M Series, 5X Stack).'
    );
    assert.equal(
        enforceTitleCase('20261221125000_balancer_board_rpc_cron_stagger_and_gap_watch.sql still not installed on accounts.hetzner.com.'),
        '20261221125000_balancer_board_rpc_cron_stagger_and_gap_watch.sql Still Not Installed On accounts.hetzner.com.'
    );
    assert.equal(
        enforceTitleCase('open https://smarter.poker/hub/club-arena/table/abcdef12-3456-7890-abcd-ef1234567890 now'),
        'Open https://smarter.poker/hub/club-arena/table/abcdef12-3456-7890-abcd-ef1234567890 Now'
    );

    // Exact production screenshot body (`public.notifications` id 8872bb9d-7986-4151-a8e8-614843ea790a):
    const rawScreenshotMessage =
        'tournament all_in_showdown hands have been delayed for 15 minutes (p95 +1330 ms over the 250 ms budget). Over budget in 15 min: 170 hands; 48% after a bust, 9% after a tournament seat move, 3% both. Latest 5 min p95 +1128 ms after a bust, +989 ms after neither. 5 more of this kind since the last alert.';

    const clientFormatted = notificationMessageText({
        type: 'system',
        data: { source: 'owner-real-alert', alert: 'fn_ca_hand_gap_watch' },
        message: enforceTitleCase(rawScreenshotMessage),
    });

    assert.ok(!clientFormatted.includes('All_In_Showdown'), `snake_case leaked: ${clientFormatted}`);
    assert.ok(!clientFormatted.includes('all_in_showdown'), `raw snake_case leaked: ${clientFormatted}`);
    assert.ok(clientFormatted.includes('Tournament All-In Showdown Hands'), `expected All-In Showdown: ${clientFormatted}`);
    assert.ok(clientFormatted.includes('(p95 +1330 Ms Over The 250 Ms Budget)'), `p95 digit token mangled: ${clientFormatted}`);
    assert.ok(clientFormatted.includes('Latest 5 Min p95 +1128 Ms'), `inline p95 digit token mangled: ${clientFormatted}`);

    // Digit-containing identifiers (git SHAs, versions) and `(s)` plural suffixes survive enforceTitleCase:
    assert.equal(
        enforceTitleCase('production serves main exactly (a224b68ae).'),
        'Production Serves Main Exactly (a224b68ae).'
    );
    assert.equal(
        enforceTitleCase('3 zombie subscription(s) across 1 user(s) cannot receive push'),
        '3 Zombie Subscription(s) Across 1 User(s) Cannot Receive Push'
    );
    assert.equal(
        enforceTitleCase('(recommended) check your VIP status in 6-max'),
        '(Recommended) Check Your VIP Status In 6-Max'
    );

    // Sibling shape tokens and non-operational player aliases:
    assert.equal(
        notificationMessageText({
            type: 'system',
            data: { source: 'owner-real-alert' },
            message: 'Tournament showdown_checked_river And showdown_river_chips And cash_bust Alert fn_ca_hand_gap_watch',
        }),
        'Tournament Showdown Checked River And Showdown River Chips And Cash Bust Alert Hand Gap Watch'
    );
    assert.equal(
        notificationMessageText({
            type: 'member_joined',
            message: 'A_100% Joined North Club.',
            data: {},
        }),
        'A_100% Joined North Club.',
        'player handles with underscores must never be rewritten'
    );

    // Sibling surfaces wired: list.js enriches operational resolution + routes + copy, and NotificationBell + HubNotificationsFeed format operational copy.
    assert.match(LIST_SRC, /enrichOperationalResolution/, 'pages/api/notifications/list.js must enrich operational resolution');
    assert.match(LIST_SRC, /resolveNotificationRoute/, 'pages/api/notifications/list.js must resolve notification routes');
    assert.match(LIST_SRC, /formatNotificationDisplayText/, 'pages/api/notifications/list.js must format operational display text');
    assert.match(BELL_SRC, /formatNotificationDisplayText/, 'NotificationBell.js must format operational display text');
    assert.match(HUB_FEED_SRC, /formatNotificationDisplayText/, 'HubNotificationsFeed.jsx Realtime INSERT must format operational display text');
});

test('WH-P3 (Phase 3): firing alertmanager alerts report open, Go zero-time in-place closures resolve, engine-alerts-updates match, aged_out_unverified stays open, and unknown polling backs off', async () => {
    const tStarts = '2026-12-18T10:58:52.313Z';
    const tTouched = '2026-12-18T16:25:02.717087+00:00';
    const tResolved = '2026-12-21T04:00:00.000Z';
    const episodeId = 'a1b2c3d4-e5f6-4789-8012-34567890abcd';
    const agedIncidentId = uuid(301);

    const { db } = makeResolutionDb({
        operational_alert_events: [
            // 1) Actively firing alertmanager alert (no recovery twin yet) -> MUST be 'open', never 'unknown'.
            {
                id: 501,
                source: 'alertmanager',
                alertname: 'EngineDown',
                status: 'firing',
                payload: { alert: { fingerprint: 'fp-firing', startsAt: tStarts, endsAt: '0001-01-01T00:00:00Z' } },
            },
            // 2) Live row 458413 shape: in-place twin-closed alertmanager row whose stored alert.endsAt is Go zero-time.
            {
                id: 458413,
                source: 'alertmanager',
                alertname: 'EngineRestartedOutsideTheBreak',
                status: 'resolved',
                payload: { alert: { fingerprint: '741ea22331b3fad6', startsAt: tStarts, endsAt: '0001-01-01T00:00:00Z' } },
                received_at: '2026-12-18T16:18:19.028494+00:00',
                last_received_at: '2026-12-18T16:18:19.028495+00:00',
                investigation_status: 'informational',
                investigation_touched_at: tTouched,
            },
            // 3) engine-alerts-backfill resolved via an `engine-alerts-updates` twin row.
            {
                id: 503,
                source: 'engine-alerts-backfill',
                alertname: 'ClubArenaEngineKillStorm',
                status: 'firing',
                payload: { original_event: { starts_at: tStarts, labels: { engine_alert_episode_id: episodeId } } },
            },
            {
                id: 5039,
                source: 'engine-alerts-updates',
                alertname: 'ClubArenaEngineKillStorm',
                status: 'resolved',
                payload: { original_event: { resolved_at: tResolved, labels: { engine_alert_episode_id: episodeId } } },
            },
            // 4) ca_drift_incidents closed with `aged_out_unverified` while inbox row stays firing -> MUST remain 'open'.
            {
                id: 504,
                source: 'owner-operational-notifications',
                alertname: 'financial_incident:Unverified Drift',
                status: 'firing',
                payload: { original_notification: { user_id: OWNER_OPERATIONAL_ID, data: { incident_id: agedIncidentId } } },
            },
        ],
        ca_drift_incidents: [
            { id: agedIncidentId, status: 'resolved', closure_basis: 'aged_out_unverified', resolved_at: tResolved },
        ],
    });

    const rows = [
        [501, 'EngineDown'],
        [458413, 'EngineRestartedOutsideTheBreak'],
        [503, 'ClubArenaEngineKillStorm'],
        [504, 'financial_incident:Unverified Drift'],
    ].map(([inboxId, alert], idx) => ({
        id: uuid(700 + idx),
        user_id: OWNER_OPERATIONAL_ID,
        type: 'system',
        title: `Row ${inboxId}`,
        actor_name: `Row ${inboxId}`,
        message: 'Body',
        read: false,
        data: { source: 'owner-real-alert', inbox_id: inboxId, alert },
    }));

    const out = await enrichOperationalResolution(db, rows, OWNER_OPERATIONAL_ID);
    assert.deepEqual(out[0].operationalResolution, { status: 'open' });
    assert.deepEqual(out[1].operationalResolution, { status: 'resolved', resolvedAt: tTouched });
    assert.equal(out[1].title, 'Row 458413 (Resolved)');
    assert.deepEqual(out[2].operationalResolution, { status: 'resolved', resolvedAt: tResolved });
    assert.deepEqual(out[3].operationalResolution, { status: 'open' });

    // Bounded `unknown` polling backoff:
    const nowMs = Date.parse('2026-12-22T00:00:00.000Z');
    const pollCandidates = [
        {
            id: uuid(801),
            user_id: OWNER_OPERATIONAL_ID,
            type: 'system',
            created_at: '2026-12-21T23:50:00.000Z',
            data: { source: 'owner-real-alert', inbox_id: 801 },
            operationalResolution: { status: 'unknown' },
            _unknownPollCount: MAX_UNKNOWN_ALERT_POLL_ATTEMPTS - 1,
        },
        {
            id: uuid(802),
            user_id: OWNER_OPERATIONAL_ID,
            type: 'system',
            created_at: '2026-12-21T23:50:00.000Z',
            data: { source: 'owner-real-alert', inbox_id: 802 },
            operationalResolution: { status: 'unknown' },
            _unknownPollCount: MAX_UNKNOWN_ALERT_POLL_ATTEMPTS,
        },
        {
            id: uuid(803),
            user_id: OWNER_OPERATIONAL_ID,
            type: 'system',
            created_at: '2026-12-19T00:00:00.000Z',
            data: { source: 'owner-real-alert', inbox_id: 803 },
            operationalResolution: { status: 'unknown' },
        },
        {
            id: uuid(804),
            user_id: OWNER_OPERATIONAL_ID,
            type: 'system',
            created_at: '2026-12-19T00:00:00.000Z',
            data: { source: 'owner-real-alert', inbox_id: 804 },
            operationalResolution: { status: 'open' },
        },
    ];
    assert.deepEqual(
        unresolvedOwnerOperationalAlertIds(pollCandidates, OWNER_OPERATIONAL_ID, { nowMs }),
        [uuid(801), uuid(804)],
        'unknown rows past max attempts or >24h old stop polling while open rows keep polling'
    );
});

test('WH-RC3 (Item 12): fail-closed fn_ca_owner_page_kind SQL snapshot parity with OWNER_PAGE_ALERT_SOURCES and explicit resolvers', async () => {
    const sqlSnapshot = readFileSync(join(ROOT, '__tests__/fixtures/fn-ca-owner-page-kind.snapshot.sql'), 'utf8');
    const sqlSources = [...new Set([...sqlSnapshot.matchAll(/p_source\s*=\s*'([^']+)'/g)].map(m => m[1]))].sort();
    assert.ok(sqlSources.length >= 10, `expected >= 10 sources in SQL snapshot, found ${sqlSources.length}`);
    assert.deepEqual(
        [...OWNER_PAGE_ALERT_SOURCES].sort(),
        sqlSources,
        'OWNER_PAGE_ALERT_SOURCES drifted from public.fn_ca_owner_page_kind SQL snapshot'
    );
    assert.deepEqual(
        [...HANDLED_OPERATIONAL_ALERT_SOURCES].sort(),
        sqlSources,
        'Every fn_ca_owner_page_kind p_source must have an explicit resolver in OPERATIONAL_ALERT_SOURCE_RESOLVERS'
    );

    // Fail-closed: an unregistered future source never fabricates 'open' or 'resolved'.
    const { db } = makeResolutionDb({
        operational_alert_events: [
            { id: 999, source: 'unregistered-future-watch', alertname: 'FutureAlert', status: 'firing', payload: {} },
        ],
    });
    const rows = [{
        id: uuid(999),
        user_id: OWNER_OPERATIONAL_ID,
        type: 'system',
        title: 'Future Alert',
        actor_name: 'Future Alert',
        message: 'Future body',
        read: false,
        data: { source: 'owner-real-alert', inbox_id: 999, alert: 'FutureAlert' },
    }];
    const enriched = await enrichOperationalResolution(db, rows, OWNER_OPERATIONAL_ID);
    assert.deepEqual(enriched[0].operationalResolution, { status: 'unknown' });
});

test('WH-RC4 (Item 10): open owner operational alerts transition live from Open to (Resolved) via targeted ?ids= refresh and stop polling once resolved', async () => {
    assert.equal(ACTIVE_OPERATIONAL_ALERT_REFRESH_MS, 15_000);
    assert.match(HUB_FEED_SRC, /refreshOpenOperationalAlerts/, 'HubNotificationsFeed.jsx must revalidate open operational alerts');
    assert.match(HUB_FEED_SRC, /ACTIVE_OPERATIONAL_ALERT_REFRESH_MS/, 'HubNotificationsFeed.jsx must use bounded operational refresh interval');
    assert.match(HUB_FEED_SRC, /window\.addEventListener\('focus',\s*refreshOpenOperationalAlerts\)/, 'HubNotificationsFeed.jsx must revalidate on window focus');

    const alertNotifId = '8872bb9d-7986-4151-a8e8-614843ea790a';
    const resolvedNotifId = '046968b9-8e37-4891-9e1e-5dce094f3bdd';
    const socialNotifId = uuid(55);

    const feedRows = [
        {
            id: alertNotifId,
            user_id: OWNER_OPERATIONAL_ID,
            type: 'system',
            title: 'Unintended Delay Between Hands',
            actor_name: 'Unintended Delay Between Hands',
            message: 'Tournament All-In Showdown Hands Have Been Delayed For 15 Minutes.',
            read: true,
            is_read: true,
            data: { kind: 'hand_delay', alert: 'fn_ca_hand_gap_watch', source: 'owner-real-alert', inbox_id: 461201 },
            operationalResolution: { status: 'open' },
        },
        {
            id: resolvedNotifId,
            user_id: OWNER_OPERATIONAL_ID,
            type: 'system',
            title: 'Unintended Delay Between Hands (Resolved)',
            actor_name: 'Unintended Delay Between Hands (Resolved)',
            message: 'Earlier resolved alert.',
            read: true,
            is_read: true,
            data: { kind: 'hand_delay', alert: 'fn_ca_hand_gap_watch', source: 'owner-real-alert', inbox_id: 459910 },
            operationalResolution: { status: 'resolved', resolvedAt: '2026-12-20T03:36:01.858761+00:00' },
        },
        {
            id: socialNotifId,
            user_id: OWNER_OPERATIONAL_ID,
            type: 'member_joined',
            title: 'Jose446',
            actor_name: 'Jose446',
            message: 'Joined KINGS CLUB From Your Invite.',
            read: false,
            data: { club_id: uuid(7) },
        },
    ];

    // Non-owner accounts never select operational alerts for polling.
    assert.deepEqual(unresolvedOwnerOperationalAlertIds(feedRows, uuid(1234)), []);
    // Owner account selects ONLY the unresolved owner-real-alert row (`alertNotifId`).
    assert.deepEqual(unresolvedOwnerOperationalAlertIds(feedRows, OWNER_OPERATIONAL_ID), [alertNotifId]);

    // Simulate the actual HubNotificationsFeed refreshOpenOperationalAlerts -> createJoinRefresh -> reconcile loop.
    const notificationsRef = { current: feedRows.map(r => ({ ...r })) };
    const requestedIdBatches = [];
    const resolvedIso = '2026-12-21T03:05:00.000Z';

    const joinRefresh = createJoinRefresh({
        batchMs: 1,
        overflow: () => {},
        async request(ids) {
            requestedIdBatches.push([...ids]);
            return {
                success: true,
                notifications: ids.map(id => ({
                    ...notificationsRef.current.find(r => r.id === id),
                    title: 'Unintended Delay Between Hands (Resolved)',
                    actor_name: 'Unintended Delay Between Hands (Resolved)',
                    operationalResolution: { status: 'resolved', resolvedAt: resolvedIso },
                })),
            };
        },
        apply(id, row) {
            notificationsRef.current = notificationsRef.current.map(n =>
                n.id === id ? { ...n, ...row, read: n.read || row.read, is_read: n.is_read || row.is_read } : n
            );
        },
        failed() {
            assert.fail('joinRefresh should not fail');
        },
    });

    const startIdx = HUB_FEED_SRC.indexOf('const refreshOpenOperationalAlerts =');
    const endIdx = HUB_FEED_SRC.indexOf('const unsubscribe = subscribeToNotifications', startIdx);
    assert.ok(startIdx > -1 && endIdx > startIdx, 'refreshOpenOperationalAlerts definition must be present in HubNotificationsFeed.jsx');
    const refreshOpenOperationalAlerts = new Function(
        'current',
        'hidden',
        'unresolvedOwnerOperationalAlertIds',
        'notificationsRef',
        'accountId',
        'queueJoin',
        `${HUB_FEED_SRC.slice(startIdx, endIdx)}\nreturn refreshOpenOperationalAlerts;`
    )(
        () => true,
        () => false,
        unresolvedOwnerOperationalAlertIds,
        notificationsRef,
        OWNER_OPERATIONAL_ID,
        (id) => { joinRefresh.queue(id); }
    );

    refreshOpenOperationalAlerts();
    await new Promise(r => setTimeout(r, 20));

    assert.deepEqual(requestedIdBatches, [[alertNotifId]], 'must request only the single open operational alert ID');
    const updatedAlert = notificationsRef.current.find(n => n.id === alertNotifId);
    assert.equal(updatedAlert.title, 'Unintended Delay Between Hands (Resolved)');
    assert.equal(updatedAlert.actor_name, 'Unintended Delay Between Hands (Resolved)');
    assert.deepEqual(updatedAlert.operationalResolution, { status: 'resolved', resolvedAt: resolvedIso });
    assert.equal(updatedAlert.read, true, 'read receipt must remain intact across live resolution update');

    // Once resolved, subsequent ticks queue 0 network requests.
    refreshOpenOperationalAlerts();
    await new Promise(r => setTimeout(r, 20));
    assert.equal(requestedIdBatches.length, 1, 'must stop requesting once all displayed alerts are resolved');
    joinRefresh.close();
});

test('WH-RC5 (Item 9/10): attributed owner-real-alert rows refine generic /hub/club-arena link to offending tournament or table', () => {
    const tournamentId = '11111111-2222-4333-8444-555555555555';
    const tableId = '66666666-7777-4888-8999-aaaaaaaaaaaa';

    assert.equal(
        resolveNotificationRoute({
            type: 'system',
            action_url: '/hub/club-arena',
            data: { source: 'owner-real-alert', kind: 'hand_delay', tournament_id: tournamentId, table_id: tableId },
        }),
        `/hub/club-arena/tournaments/${tournamentId}`
    );
    assert.equal(
        resolveNotificationRoute({
            type: 'system',
            link: '/hub/club-arena',
            data: { source: 'owner-real-alert', kind: 'hand_delay', table_id: tableId },
        }),
        `/hub/club-arena/table/${tableId}`
    );
    assert.equal(
        resolveNotificationRoute({
            type: 'system',
            action_url: '/hub/club-arena/financial-incidents',
            data: { source: 'owner-real-alert', kind: 'money', table_id: tableId },
        }),
        '/hub/club-arena/financial-incidents',
        'explicit financial-incidents link must never be overridden'
    );
});
