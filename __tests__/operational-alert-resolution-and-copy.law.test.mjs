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
    isOperationalTelemetryNotification,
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
    'openclaw',
    'meta-oauth-canary',
];

function makeResolutionDb(tables, { failed = null } = {}) {
    const calls = [];
    return {
        calls,
        db: {
            from(table) {
                const call = { table, filters: [], limit: null, orders: [] };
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
                    ilike(key, value) {
                        const path = key.split(/->>?/);
                        const pattern = new RegExp(
                            '^' +
                            String(value)
                                .toLowerCase()
                                .replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
                                .replace(/%/g, '.*') +
                            '$'
                        );
                        call.filters.push((row) => {
                            const cell = path.reduce((v, k) => v?.[k], row);
                            return cell != null && pattern.test(String(cell).toLowerCase());
                        });
                        return q;
                    },
                    gte(key, value) {
                        const tVal = Date.parse(value);
                        call.filters.push((row) => {
                            const cell = row[key];
                            if (cell == null) return false;
                            const tCell = Date.parse(cell);
                            if (Number.isFinite(tCell) && Number.isFinite(tVal)) return tCell >= tVal;
                            return String(cell) >= String(value);
                        });
                        return q;
                    },
                    in(key, values) {
                        call.filters.push((row) => values.includes(row[key]));
                        return q;
                    },
                    or(expr) {
                        const clauses = String(expr).split(',').map((c) => c.trim()).filter(Boolean);
                        const matchClause = (row, clause) => {
                            let m;
                            if ((m = clause.match(/^([\w>-]+)\.gte\.(.+)$/))) {
                                const [, k, val] = m;
                                const path = k.split(/->>?/);
                                const cell = path.reduce((v, seg) => v?.[seg], row);
                                if (cell == null) return false;
                                const tCell = Date.parse(cell);
                                const tVal = Date.parse(val);
                                if (Number.isFinite(tCell) && Number.isFinite(tVal)) return tCell >= tVal;
                                return String(cell) >= String(val);
                            }
                            if ((m = clause.match(/^([\w>-]+)\.eq\.(.+)$/))) {
                                const [, k, val] = m;
                                const path = k.split(/->>?/);
                                const cell = path.reduce((v, seg) => v?.[seg], row);
                                return cell != null && (k.includes('->>') ? String(cell) : cell) === val;
                            }
                            throw new Error(`Unsupported .or() clause in makeResolutionDb: ${clause}`);
                        };
                        call.filters.push((row) => clauses.some((c) => matchClause(row, c)));
                        return q;
                    },
                    order(key, { ascending = true, nullsFirst = false } = {}) {
                        call.orders.push({ key, ascending, nullsFirst });
                        return q;
                    },
                    limit(value) { call.limit = value; return q; },
                    then(onFulfilled, onRejected) {
                        if (failed === table) {
                            return Promise.resolve({ data: null, error: new Error(`Refused ${table}`) }).then(onFulfilled, onRejected);
                        }
                        let rows = (tables[table] || []).filter((row) => call.filters.every((fn) => fn(row)));
                        if (call.orders.length > 0) {
                            rows = [...rows].sort((a, b) => {
                                for (const { key, ascending, nullsFirst } of call.orders) {
                                    const av = a[key];
                                    const bv = b[key];
                                    if (av == null && bv == null) continue;
                                    if (av == null) return nullsFirst ? -1 : 1;
                                    if (bv == null) return nullsFirst ? 1 : -1;
                                    if (av === bv) continue;
                                    return (av > bv ? 1 : -1) * (ascending ? 1 : -1);
                                }
                                return 0;
                            });
                        }
                        rows = rows.slice(0, call.limit ?? undefined);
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

test('WH-RC1b: all 12 fn_ca_owner_page_kind operational alert sources resolve cleanly when closed and report open while firing', async () => {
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
        { id: 111, source: 'openclaw', alertname: 'OpenClawOperationalAlert:/api/cron/table-socket-probe', status: 'resolved', payload: { resolved_at: tResolved } },
        { id: 112, source: 'openclaw', alertname: 'OpenClawOperationalAlert:/api/internal/login-bridge-probe', status: 'firing', payload: {} },
        { id: 113, source: 'meta-oauth-canary', alertname: 'MetaOAuthCanaryFailed:sign-in', status: 'firing', payload: {} },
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
        [111, 'OpenClawOperationalAlert:/api/cron/table-socket-probe'],
        [112, 'OpenClawOperationalAlert:/api/internal/login-bridge-probe'],
        [113, 'MetaOAuthCanaryFailed:sign-in'],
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
        111: 'resolved',
        112: 'open',
        113: 'open',
    });
});

test('WH-RC2: operational snake_case tokens humanise cleanly and identifiers/acronyms/magnitudes/filenames are never mangled across feed, client, and bell', () => {
    const start = FEED_SRC.indexOf('function enforceTitleCase');
    const end = FEED_SRC.indexOf('// ── Server-side in-memory TTL cache', start);
    assert.ok(start > -1 && end > start, 'enforceTitleCase block must remain bounded in feed.js');
    const enforceTitleCase = new Function(
        'enforceNotificationTitleCase',
        `${FEED_SRC.slice(start, end)}; return enforceTitleCase;`
    )(enforceNotificationTitleCase);

    assert.match(
        FEED_SRC,
        /import\s*\{\s*enforceNotificationTitleCase,\s*formatNotificationDisplayText,?\s*\}\s*from\s*'\.\.\/\.\.\/\.\.\/src\/lib\/notifications\/operationalCopy\.mjs'/,
        'feed.js must import enforceNotificationTitleCase and formatNotificationDisplayText directly from operationalCopy.mjs (no inline fork)'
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
    assert.ok(clientFormatted.includes('(p95 +1330 ms Over The 250 ms Budget)'), `p95/ms token mangled: ${clientFormatted}`);
    assert.ok(clientFormatted.includes('Latest 5 Min p95 +1128 ms'), `inline p95/ms token mangled: ${clientFormatted}`);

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

test('WH-P4-4a: Alertmanager Prometheus-restart recovery rows (183 live stranded rows shape) resolve by (alertname, fingerprint) without exact startsAt equality, while blocking older episodes', async () => {
    const fingerprint = 'b8c930647ee61630';
    const fStarts = '2026-12-17T19:06:49.182Z';
    const rStarts = '2026-12-18T16:23:49.182Z';
    const fReceived = '2026-12-17T19:06:50.000Z';
    const rReceived = '2026-12-18T16:25:00.000Z';

    const { db } = makeResolutionDb({
        operational_alert_events: [
            // Exact live production shape: Prometheus restarted between firing and resolved,
            // advancing `payload.alert.startsAt` (`r_starts > f_starts`) on the identical FNV-64a `fingerprint`
            // with Go zero-time `endsAt = '0001-01-01T00:00:00Z'`.
            {
                id: 458100,
                source: 'alertmanager',
                alertname: 'ClubArenaHighHandGap',
                status: 'firing',
                received_at: fReceived,
                payload: {
                    alert: {
                        fingerprint,
                        startsAt: fStarts,
                        endsAt: '0001-01-01T00:00:00Z',
                    },
                },
            },
            {
                id: 458900,
                source: 'alertmanager',
                alertname: 'ClubArenaHighHandGap',
                status: 'resolved',
                received_at: rReceived,
                last_received_at: rReceived,
                payload: {
                    alert: {
                        fingerprint,
                        startsAt: rStarts,
                        endsAt: '0001-01-01T00:00:00Z',
                    },
                },
            },
            // Newer firing episode on a second fingerprint whose delayed resolved row belongs to an OLDER episode:
            // must NOT close the newer firing episode (`recStartsAt < startsAt - 1000`).
            {
                id: 459500,
                source: 'alertmanager',
                alertname: 'ClubArenaHighHandGap',
                status: 'firing',
                received_at: '2026-12-19T10:00:01.000Z',
                payload: {
                    alert: {
                        fingerprint: 'aaaa1111bbbb2222',
                        startsAt: '2026-12-19T10:00:00.000Z',
                        endsAt: '0001-01-01T00:00:00Z',
                    },
                },
            },
            {
                id: 459501,
                source: 'alertmanager',
                alertname: 'ClubArenaHighHandGap',
                status: 'resolved',
                received_at: '2026-12-19T10:00:05.000Z',
                last_received_at: '2026-12-19T10:00:05.000Z',
                payload: {
                    alert: {
                        fingerprint: 'aaaa1111bbbb2222',
                        startsAt: '2026-12-18T16:23:49.182Z',
                        endsAt: '0001-01-01T00:00:00Z',
                    },
                },
            },
            // Sub-second cross-host NTP skew (`recovery.last_received_at` 300ms before `startsAt` with Go zero-time `endsAt`)
            {
                id: 459600,
                source: 'alertmanager',
                alertname: 'EngineScrapeLatency',
                status: 'firing',
                received_at: '2026-12-20T05:00:00.050Z',
                payload: {
                    alert: {
                        fingerprint: 'cccc3333dddd4444',
                        startsAt: '2026-12-20T05:00:00.500Z',
                        endsAt: '0001-01-01T00:00:00Z',
                    },
                },
            },
            {
                id: 459601,
                source: 'alertmanager',
                alertname: 'EngineScrapeLatency',
                status: 'resolved',
                received_at: '2026-12-20T05:00:00.100Z',
                last_received_at: '2026-12-20T05:00:00.200Z',
                payload: {
                    alert: {
                        fingerprint: 'cccc3333dddd4444',
                        startsAt: '2026-12-20T05:00:00.500Z',
                        endsAt: '0001-01-01T00:00:00Z',
                    },
                },
            },
            // Whitespace-only fingerprint while actively firing stays 'open' (WH-P5-6), never false 'unknown'
            {
                id: 459700,
                source: 'alertmanager',
                alertname: 'MalformedAlert',
                status: 'firing',
                received_at: '2026-12-20T06:00:00.000Z',
                payload: { alert: { fingerprint: '   ', startsAt: '2026-12-20T06:00:00.000Z' } },
            },
            // Non-firing non-resolved status with missing fingerprint fails closed to 'unknown'
            {
                id: 459701,
                source: 'alertmanager',
                alertname: 'MalformedSuppressedAlert',
                status: 'suppressed',
                received_at: '2026-12-20T06:05:00.000Z',
                payload: { alert: { fingerprint: '   ' } },
            },
        ],
    });

    const rows = [
        [458100, 'ClubArenaHighHandGap'],
        [459500, 'ClubArenaHighHandGap'],
        [459600, 'EngineScrapeLatency'],
        [459700, 'MalformedAlert'],
        [459701, 'MalformedSuppressedAlert'],
    ].map(([inboxId, alert], i) => ({
        id: uuid(1100 + i),
        user_id: OWNER_OPERATIONAL_ID,
        type: 'system',
        title: `Alert ${inboxId}`,
        actor_name: `Alert ${inboxId}`,
        message: 'Body',
        read: false,
        data: { source: 'owner-real-alert', inbox_id: inboxId, alert },
    }));

    const out = await enrichOperationalResolution(db, rows, OWNER_OPERATIONAL_ID);
    assert.deepEqual(out[0].operationalResolution, { status: 'resolved', resolvedAt: rReceived });
    assert.equal(out[0].title, 'Alert 458100 (Resolved)');
    assert.deepEqual(out[1].operationalResolution, { status: 'open' });
    assert.deepEqual(out[2].operationalResolution, { status: 'resolved', resolvedAt: '2026-12-20T05:00:00.200Z' });
    assert.deepEqual(out[3].operationalResolution, { status: 'open' });
    assert.deepEqual(out[4].operationalResolution, { status: 'unknown' });
});

test('WH-P4-4b: engine-alerts nil-UUID rejection, >256KB stripped-original_event fallback, active ca_drift_incidents precedence, guarantee_bank_recovered matching, and case-insensitive user_id', async () => {
    const nilUuid = '00000000-0000-0000-0000-000000000000';
    const upperEpisode = 'A1B2C3D4-E5F6-4789-8012-34567890ABCD';
    const strippedUuid = 'd4e5f6a7-b8c9-4012-8345-6789abcdef01';
    const openIncidentId = uuid(1201);
    const tResolved = '2026-12-21T08:30:00.000Z';

    const { db } = makeResolutionDb({
        operational_alert_events: [
            // 1) Nil UUID episode id must never match unrelated nil-UUID resolved rows
            {
                id: 601,
                source: 'engine-alerts-backfill',
                alertname: 'EngineAlertNil',
                status: 'firing',
                payload: { original_event: { starts_at: '2026-12-21T01:00:00Z', labels: { engine_alert_episode_id: nilUuid } } },
            },
            {
                id: 6019,
                source: 'engine-alerts-updates',
                alertname: 'EngineAlertNil',
                status: 'resolved',
                payload: { original_event: { ends_at: tResolved, labels: { engine_alert_episode_id: nilUuid } } },
            },
            // 2) Top-level payload.labels (no original_event wrapper) + case-insensitive episodeId match
            {
                id: 602,
                source: 'engine-alerts-backfill',
                alertname: 'EngineAlertTopLevel',
                status: 'firing',
                payload: { starts_at: '2026-12-21T01:00:00Z', labels: { engine_alert_episode_id: upperEpisode } },
            },
            {
                id: 6029,
                source: 'engine-alerts-updates',
                alertname: 'EngineAlertTopLevel',
                status: 'resolved',
                payload: { ends_at: tResolved, labels: { engine_alert_episode_id: upperEpisode.toLowerCase() } },
            },
            // 3) >256KB stripped original_event falls back to public.engine_alerts by evidence_reference.source_id
            {
                id: 603,
                source: 'engine-alerts-backfill',
                alertname: 'EngineAlertStrippedById',
                status: 'firing',
                payload: { evidence_reference: { source_table: 'engine_alerts', source_id: 4242 } },
            },
            // 4) >256KB stripped original_event falls back to public.engine_alerts by event_key UUID prefix
            {
                id: 604,
                source: 'engine-alerts-backfill',
                alertname: 'EngineAlertStrippedByEventKey',
                status: 'firing',
                event_key: `${strippedUuid}:firing`,
                payload: {},
            },
            // 5) ca_drift_incidents row still investigating ('open') MUST return 'open' even if inbox row was marked resolved/historical
            {
                id: 605,
                source: 'owner-operational-notifications',
                alertname: 'financial_incident:Active Drift',
                status: 'resolved',
                investigation_status: 'historical',
                investigation: { verified_at: tResolved },
                payload: {
                    original_notification: {
                        user_id: OWNER_OPERATIONAL_ID.toUpperCase(),
                        data: { incident_id: openIncidentId },
                    },
                },
            },
            // 6) guarantee_bank_short resolved via matching guarantee_bank_recovered (same bank_entity_id / club_id, received_at >= firing)
            {
                id: 606,
                source: 'owner-operational-notifications',
                alertname: 'guarantee_bank_short:Nightly $35K GTD',
                status: 'firing',
                received_at: '2026-12-21T07:00:00.000Z',
                payload: { original_notification: { user_id: OWNER_OPERATIONAL_ID, data: { bank_entity_id: uuid(99), club_id: uuid(99) } } },
            },
            {
                id: 6069,
                source: 'owner-operational-notifications',
                alertname: 'guarantee_bank_recovered:Nightly $35K GTD',
                status: 'firing',
                received_at: tResolved,
                last_received_at: tResolved,
                payload: { original_notification: { user_id: OWNER_OPERATIONAL_ID, data: { bank_entity_id: uuid(99), club_id: uuid(99) } } },
            },
        ],
        engine_alerts: [
            { id: 4242, status: 'resolved', starts_at: '2026-12-21T01:00:00Z', ends_at: tResolved, labels: {} },
            { id: strippedUuid, status: 'resolved', starts_at: '2026-12-21T01:00:00Z', ends_at: tResolved, labels: {} },
        ],
        ca_drift_incidents: [
            { id: openIncidentId, status: 'investigating', resolved_at: null },
        ],
    });

    const rows = [
        [601, 'EngineAlertNil'],
        [602, 'EngineAlertTopLevel'],
        [603, 'EngineAlertStrippedById'],
        [604, 'EngineAlertStrippedByEventKey'],
        [605, 'financial_incident:Active Drift'],
        [606, 'guarantee_bank_short:Nightly $35K GTD'],
    ].map(([inboxId, alert], i) => ({
        id: uuid(1300 + i),
        user_id: OWNER_OPERATIONAL_ID.toUpperCase(),
        type: 'system',
        title: `Row ${inboxId}`,
        actor_name: `Row ${inboxId}`,
        message: 'Body',
        read: false,
        data: { source: 'owner-real-alert', inbox_id: inboxId, alert },
    }));

    const out = await enrichOperationalResolution(db, rows, OWNER_OPERATIONAL_ID.toUpperCase());
    assert.deepEqual(out[0].operationalResolution, { status: 'open' });
    assert.deepEqual(out[1].operationalResolution, { status: 'resolved', resolvedAt: tResolved });
    assert.deepEqual(out[2].operationalResolution, { status: 'resolved', resolvedAt: tResolved });
    assert.deepEqual(out[3].operationalResolution, { status: 'resolved', resolvedAt: tResolved });
    assert.deepEqual(out[4].operationalResolution, { status: 'open' });
    assert.deepEqual(out[5].operationalResolution, { status: 'resolved', resolvedAt: tResolved });
});

test('WH-P4-2: all Club Arena notification types route to verified /hub/club-arena/* paths (never /club/<uuid> or /hub/home-games), live/home_game routes resolve, and dynamic segments are encoded', () => {
    const clubId = '11111111-2222-4333-8444-555555555555';
    const tournamentId = '22222222-3333-4444-8555-666666666666';
    const tableId = '33333333-4444-4555-8666-777777777777';
    const unionId = '44444444-5555-4666-8777-888888888888';

    const caCases = [
        [{ type: 'tournament_created', data: { tournament_id: tournamentId, club_id: clubId } }, `/hub/club-arena/tournaments/${tournamentId}`],
        [{ type: 'tournament_blinding_off', data: { tournament_id: tournamentId } }, `/hub/club-arena/tournaments/${tournamentId}`],
        [{ type: 'tournament_resumed', data: { tournament_id: tournamentId } }, `/hub/club-arena/tournaments/${tournamentId}`],
        [{ type: 'table_opened', data: { table_id: tableId, club_id: clubId } }, `/hub/club-arena/table/${tableId}`],
        [{ type: 'table_opened', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}`],
        [{ type: 'join_request', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}/applicants`],
        [{ type: 'club_invite_joined', data: { club_id: clubId, membership_status: 'pending' } }, `/hub/club-arena/clubs/${clubId}/applicants`],
        [{ type: 'club_invite_joined', data: { club_id: clubId, membership_status: 'active' } }, `/hub/club-arena/clubs/${clubId}/members`],
        [{ type: 'member_approved', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}`],
        [{ type: 'member_removed', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}/members`],
        [{ type: 'club_member_left', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}/members`],
        [{ type: 'member_joined', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}/members`],
        [{ type: 'member_joined', data: { club_id: clubId, membership_status: 'pending' } }, `/hub/club-arena/clubs/${clubId}/applicants`],
        [{ type: 'cashout_requested', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}/financials`],
        [{ type: 'cashout_cancelled', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}/financials`],
        [{ type: 'cashout_request_escrow', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}/financials`],
        [{ type: 'cashout_expired_refund', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}/financials`],
        [{ type: 'chip_distribution', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}/cashier`],
        [{ type: 'clawback', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}/cashier`],
        [{ type: 'chips_minted', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}/financials`],
        [{ type: 'agent_credit', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}/agent-dashboard`],
        [{ type: 'credit_request', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}/agent-dashboard`],
        [{ type: 'credit_approved', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}/agent-dashboard`],
        [{ type: 'credit_denied', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}/agent-dashboard`],
        [{ type: 'credit_cancelled', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}/agent-dashboard`],
        [{ type: 'settlement_complete', data: { union_id: unionId, club_id: clubId } }, `/hub/club-arena/unions/${unionId}/settlement`],
        [{ type: 'settlement_dispute_filed', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}/disputes`],
        [{ type: 'dispute_resolved', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}/disputes`],
        [{ type: 'promo_received', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}/promotions`],
        [{ type: 'promo_distributed', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}/promotions`],
        [{ type: 'weekly_rakeback_credit', data: { club_id: clubId } }, '/hub/club-arena/rakeback'],
        [{ type: 'rakeback_claimed', data: { club_id: clubId } }, '/hub/club-arena/rakeback'],
        [{ type: 'bbj_won', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}/jackpot`],
        [{ type: 'fraud_alert', data: { club_id: clubId } }, `/hub/club-arena/clubs/${clubId}/anti-cheat`],
        // Section 8 source === 'club_arena' fallback
        [{ type: 'custom_club_event', data: { source: 'club_arena', club_id: clubId } }, `/hub/club-arena/clubs/${clubId}`],
    ];

    for (const [notif, expected] of caCases) {
        const actual = resolveNotificationRoute(notif);
        assert.equal(actual, expected, `wrong route for ${notif.type}: got ${actual}, expected ${expected}`);
        assert.ok(!actual.startsWith('/club/'), `${notif.type} fell through to brick-and-mortar /club/`);
    }

    // Non-Club-Arena social/venue notifications and Home Games remain distinct:
    assert.equal(resolveNotificationRoute({ type: 'venue_post', data: { club_id: 'bellagio' } }), '/club/bellagio');
    assert.equal(resolveNotificationRoute({ type: 'member_joined', data: { group_id: 'grp-1', home_group_slug: 'austin-friday' } }), '/hub/home-games/austin-friday');
    assert.equal(resolveNotificationRoute({ type: 'home_game_rsvp', data: { group_id: 'grp-1' } }), '/hub/venues/grp-1');
    assert.equal(resolveNotificationRoute({ type: 'live_started', data: { stream_id: 'str-9' } }), '/hub/social-media?stream=str-9');
    assert.equal(resolveNotificationRoute({ type: 'live_started', data: {} }), '/hub/lives');

    // Dynamic segment encoding (`seg(...)`) prevents path/query injection:
    assert.equal(
        resolveNotificationRoute({ type: 'cashout_requested', data: { club_id: 'a/b?c=1' } }),
        '/hub/club-arena/clubs/a%2Fb%3Fc%3D1/financials'
    );

    // feed.js and HubNotificationsFeed.jsx disambiguate Club Arena member_joined (club_id & !group_id) from Home Games
    assert.match(FEED_SRC, /n\.type === 'member_joined'\)\s*&&\s*\(n\.data\?\.club_id\s*\|\|\s*n\.data\?\.clubId\)\s*&&\s*!n\.data\?\.group_id/);
    assert.match(HUB_FEED_SRC, /t === 'member_joined' && \(homeGroupId \|\| \(!d\.club_id && !d\.clubId\)\)/);
});

test('WH-P4-5 & WH-P4-6: operationalCopy edge cases (key=value RHS, emails, schema.fn(args), inline plurals) and feed/list/social-media/bell/await contracts', () => {
    // 1. key=value right-hand UUIDs, paths, and hex survive intact while snake_case values humanise:
    assert.equal(
        formatNotificationDisplayText(
            'incident_id=8872bb9d-7986-4151-a8e8-614843ea790a route=/hub/club-arena/table/abcdefab sha=deadbeefcafe phase=all_in_showdown',
            'system',
            { source: 'owner-real-alert' }
        ),
        'incident_id=8872bb9d-7986-4151-a8e8-614843ea790a route=/hub/club-arena/table/abcdefab sha=deadbeefcafe phase=All-In Showdown'
    );

    // 2. Email addresses preserve underscores and lowercase local/domain parts across both formatters:
    const withEmail = formatNotificationDisplayText(
        'alert sent to ops_team@smarter.poker and dan_admin@accounts.hetzner.com during fn_ca_hand_gap_watch',
        'system',
        { source: 'owner-real-alert' }
    );
    assert.ok(withEmail.includes('ops_team@smarter.poker'), `email mangled: ${withEmail}`);
    assert.ok(withEmail.includes('dan_admin@accounts.hetzner.com'), `email mangled: ${withEmail}`);
    const titleCasedEmail = enforceNotificationTitleCase(withEmail);
    assert.ok(titleCasedEmail.includes('ops_team@smarter.poker'), `title-case mangled email: ${titleCasedEmail}`);
    assert.ok(titleCasedEmail.includes('dan_admin@accounts.hetzner.com'), `title-case mangled email: ${titleCasedEmail}`);

    // 3. Schema-qualified SQL identifiers and fn_name(args) spacing humanise with zero raw underscores:
    const formattedSql = formatNotificationDisplayText(
        'check smarter_private.reconcile_club_balances(p_club_id) failed',
        'system',
        { source: 'owner-real-alert' }
    );
    assert.ok(!formattedSql.includes('_'), `raw underscore survived in SQL identifier: ${formattedSql}`);
    assert.match(formattedSql, /Reconcile Club Balances \(P Club Id\)/);

    // 4. Inline parenthetical plural carve-out keeps (s)/(es)/(ies) lowercase while non-plural parentheticals capitalise:
    assert.equal(
        enforceNotificationTitleCase('2 match(es) and 3 entry(ies) across 1 user(s) flagged alert(critical)'),
        '2 Match(es) And 3 Entry(ies) Across 1 User(s) Flagged Alert(Critical)'
    );

    // 5. feed.js & list.js contracts:
    assert.match(FEED_SRC, /UUID_RE\.test\(id\)/, 'feed.js must filter actorIds with UUID_RE');
    assert.match(
        FEED_SRC,
        /title:\s*typeof n\.title === 'string'\s*\?\s*enforceTitleCase\(formatOperationalFeedText\(n\.title,\s*n\.type,\s*n\.data\)\)/,
        'feed.js must apply enforceTitleCase to formatted row.title'
    );
    assert.match(LIST_SRC, /actor_name:\s*actorName/, 'list.js must populate actor_name for feed parity');
    assert.match(LIST_SRC, /home_group_friend_joined[\s\S]{0,260}Your friend is now in \$\{realGroupName\} - check it out/, 'list.js must rewrite home_group_friend_joined raw group slugs');

    // 6. HubNotificationsFeed.jsx silent 15s poll error isolation:
    assert.match(HUB_FEED_SRC, /silentAlertPolls/, 'HubNotificationsFeed.jsx must isolate silent operational poll failures from join-refresh loadError banner');

    // 7. social-media/index.js parity & zero getSession():
    const socialSrc = readFileSync(join(ROOT, 'pages/hub/social-media/index.js'), 'utf8');
    assert.doesNotMatch(socialSrc, /\bsupabase\.auth\.getSession\s*\(/, 'pages/hub/social-media/index.js must not call supabase.auth.getSession()');
    assert.match(socialSrc, /\/api\/notifications\/feed\?limit=50/, 'social-media must hydrate via /api/notifications/feed');
    assert.match(socialSrc, /locallyReadIdsRef/, 'social-media must preserve optimistic read state across feed hydration');
    assert.match(socialSrc, /unresolvedOwnerOperationalAlertIds/, 'social-media must revalidate open operational alerts while drawer is open');
    assert.match(socialSrc, /['"]\/hub\/lives['"]/, 'social-media must fall back to /hub/lives for live* notifications without stream_id');

    // 8. NotificationBell.js long-press click suppression, account-switch guard, userId-scoped sync, and safeDestination:
    assert.match(BELL_SRC, /suppressNextClickRef/);
    assert.match(BELL_SRC, /requestSeqRef/);
    assert.match(BELL_SRC, /smarter_poker_notif_sync/);
    assert.match(BELL_SRC, /safeDestination/);

    // 9. Awaited serverless notification dispatches:
    const mintChipsSrc = readFileSync(join(ROOT, 'pages/api/club-arena/mint-chips.js'), 'utf8');
    const velocitySrc = readFileSync(join(ROOT, 'src/lib/club-arena/velocityCheck.js'), 'utf8');
    assert.match(mintChipsSrc, /await\s+notifyClubAdmins\(/);
    assert.match(velocitySrc, /await\s+notifyUser\(/);
});

test('WH-P5-4, WH-P5-5, WH-P5-6, WH-P5-7: owner-attention resolution + message rewrite, engine-alerts fingerprint twin, repeat-episode last_received_at, missing startsAt, and changed alertname PK match', async () => {
    const finOpenId = uuid(5101);
    const finResolvedId = uuid(5102);
    const finResolvedAt = '2026-12-22T20:15:00.000Z';
    const stripeResolvedAt = '2026-12-22T21:00:00.000Z';
    const repeatGuaranteeResolvedAt = '2026-12-22T22:30:00.000Z';
    const engineFpResolvedAt = '2026-12-22T23:10:00.000Z';
    const amNoStartsResolvedAt = '2026-12-22T23:45:00.000Z';

    const { db } = makeResolutionDb({
        financial_alerts: [
            { id: finOpenId, resolved: false, resolved_at: null },
            { id: finResolvedId, resolved: true, resolved_at: finResolvedAt },
        ],
        operational_alert_events: [
            // owner-attention -> operational_alert_events stateful webhook source ('worldhub.stripe-webhook')
            {
                id: 9101,
                source: 'worldhub.stripe-webhook',
                alertname: 'StripeCheckoutFulfillmentFailed',
                status: 'resolved',
                received_at: '2026-12-22T19:00:00.000Z',
                last_received_at: stripeResolvedAt,
                payload: { resolved_at: stripeResolvedAt },
            },
            {
                id: 9102,
                source: 'worldhub.revenuecat-webhook',
                alertname: 'RevenueCatEntitlementDelay',
                status: 'firing',
                received_at: '2026-12-22T19:05:00.000Z',
                last_received_at: '2026-12-22T19:05:00.000Z',
                payload: {},
            },
            {
                id: 9103,
                source: 'kings-club-ad-offers',
                alertname: 'KingsClubOfferGrantLag',
                status: 'resolved',
                received_at: '2026-12-22T19:10:00.000Z',
                last_received_at: '2026-12-22T19:20:00.000Z',
                payload: {},
            },
            // WH-P5-5: repeat-episode recovery twin where original `received_at` is OLDER than firing event,
            // while `last_received_at` was updated on `ON CONFLICT (source, event_key) DO UPDATE`!
            {
                id: 9201,
                source: 'owner-operational-notifications',
                alertname: `guarantee_bank_short:${uuid(9200)}`,
                status: 'firing',
                event_key: `guarantee_bank_short:${uuid(9200)}:ep2`,
                received_at: '2026-12-22T22:00:00.000Z',
                last_received_at: '2026-12-22T22:00:00.000Z',
                payload: {
                    original_notification: {
                        user_id: OWNER_OPERATIONAL_ID,
                        data: { club_id: uuid(9200) },
                    },
                },
            },
            {
                id: 9202,
                source: 'owner-operational-notifications',
                alertname: `guarantee_bank_recovered:${uuid(9200)}`,
                status: 'resolved',
                event_key: `guarantee_bank_recovered:${uuid(9200)}`,
                received_at: '2026-12-15T10:00:00.000Z', // old first episode!
                last_received_at: repeatGuaranteeResolvedAt, // updated on second episode recovery!
                payload: {
                    original_notification: {
                        user_id: OWNER_OPERATIONAL_ID,
                        data: { club_id: uuid(9200) },
                    },
                },
            },
            // WH-P5-4b: legacy/fingerprint-keyed engine-alerts firing row resolved via fingerprint twin
            {
                id: 9301,
                source: 'engine-alerts-backfill',
                alertname: 'ClubArenaEngineKillStorm',
                status: 'firing',
                received_at: '2026-12-22T23:00:00.000Z',
                last_received_at: '2026-12-22T23:00:00.000Z',
                payload: { original_event: { fingerprint: 'fp-kill-storm-01' } },
            },
            {
                id: 9302,
                source: 'engine-alerts-updates',
                alertname: 'ClubArenaEngineKillStorm',
                status: 'resolved',
                received_at: '2026-12-20T01:00:00.000Z',
                last_received_at: engineFpResolvedAt,
                payload: { original_event: { fingerprint: 'fp-kill-storm-01', ends_at: engineFpResolvedAt } },
            },
            // WH-P5-6: Alertmanager firing row with fingerprint but NO startsAt (resolved via twin & open when no twin)
            {
                id: 9401,
                source: 'alertmanager',
                alertname: 'MissingStartsAtResolved',
                status: 'firing',
                received_at: '2026-12-22T23:30:00.000Z',
                payload: { alert: { fingerprint: 'fp-no-starts-1' } },
            },
            {
                id: 9402,
                source: 'alertmanager',
                alertname: 'MissingStartsAtResolved',
                status: 'resolved',
                received_at: '2026-12-18T00:00:00.000Z',
                last_received_at: amNoStartsResolvedAt,
                payload: { alert: { fingerprint: 'fp-no-starts-1', endsAt: amNoStartsResolvedAt } },
            },
            {
                id: 9403,
                source: 'alertmanager',
                alertname: 'MissingStartsAtStillOpen',
                status: 'firing',
                received_at: '2026-12-22T23:35:00.000Z',
                payload: { alert: { fingerprint: 'fp-no-starts-open' } },
            },
            // WH-P5-7: PK-matched row whose `alertname` changed on `firing -> resolved` upsert
            {
                id: 9501,
                source: 'hetzner-network-watch',
                alertname: 'HetznerNetworkRecovered',
                status: 'resolved',
                received_at: '2026-12-22T18:00:00.000Z',
                last_received_at: '2026-12-22T18:30:00.000Z',
                payload: { resolved_at: '2026-12-22T18:30:00.000Z' },
            },
        ],
    });

    const inputRows = [
        // 0: owner-attention financial_alerts open
        {
            id: uuid(6001),
            user_id: OWNER_OPERATIONAL_ID,
            type: 'system',
            title: 'Paying Player Left Unpaid',
            message: 'Checkout $49.99 Was Not Credited. It Is Still Open And Waiting For Your Review.',
            data: { source: 'owner-attention', alert_store: 'financial_alerts', alert_key: finOpenId },
        },
        // 1: owner-attention financial_alerts resolved -> rewrites trailing open claim to "Resolved."
        {
            id: uuid(6002),
            user_id: OWNER_OPERATIONAL_ID,
            type: 'system',
            title: 'Paying Player Left Unpaid',
            message: 'Checkout $49.99 Was Not Credited. It is still open and waiting for your review.',
            data: { source: 'owner-attention', alert_store: 'financial_alerts', alert_key: finResolvedId },
        },
        // 2: owner-attention operational_alert_events (worldhub.stripe-webhook) resolved
        {
            id: uuid(6003),
            user_id: OWNER_OPERATIONAL_ID,
            type: 'system',
            title: 'Stripe Webhook Failure',
            message: 'Fulfillment Delayed. It Is Still Open And Waiting For Your Review.',
            data: { source: 'owner-attention', alert_store: 'operational_alert_events', alert_key: '9101' },
        },
        // 3: owner-attention operational_alert_events (worldhub.revenuecat-webhook) open
        {
            id: uuid(6004),
            user_id: OWNER_OPERATIONAL_ID,
            type: 'system',
            title: 'RevenueCat Entitlement Delay',
            message: 'Entitlement Still Pending.',
            data: { source: 'owner-attention', alert_store: 'operational_alert_events', alert_key: 9102 },
        },
        // 4: owner-attention digest route -> leaves operationalResolution unset (never "Status Unavailable")
        {
            id: uuid(6005),
            user_id: OWNER_OPERATIONAL_ID,
            type: 'system',
            title: '3 Paying Players Need Attention',
            message: 'Digest Summary.',
            data: { source: 'owner-attention', route: 'digest' },
        },
        // 5: WH-P5-5 repeat-episode guarantee_bank_short resolved via updated last_received_at
        {
            id: uuid(6006),
            user_id: OWNER_OPERATIONAL_ID,
            type: 'system',
            title: 'Guarantee Bank Short',
            message: 'Club Guarantee Bank Short.',
            data: { source: 'owner-real-alert', inbox_id: 9201, alert: `guarantee_bank_short:${uuid(9200)}` },
        },
        // 6: WH-P5-4b engine-alerts fingerprint twin resolved
        {
            id: uuid(6007),
            user_id: OWNER_OPERATIONAL_ID,
            type: 'system',
            title: 'Club Arena Engine Kill Storm',
            message: 'Kill Storm Detected.',
            data: { source: 'owner-real-alert', inbox_id: 9301, alert: 'ClubArenaEngineKillStorm' },
        },
        // 7: WH-P5-6 Alertmanager missing startsAt resolved via fingerprint + timestamp
        {
            id: uuid(6008),
            user_id: OWNER_OPERATIONAL_ID,
            type: 'system',
            title: 'Missing StartsAt Resolved',
            message: 'Firing.',
            data: { source: 'owner-real-alert', inbox_id: 9401, alert: 'MissingStartsAtResolved' },
        },
        // 8: WH-P5-6 Alertmanager missing startsAt with no twin stays 'open'
        {
            id: uuid(6009),
            user_id: OWNER_OPERATIONAL_ID,
            type: 'system',
            title: 'Missing StartsAt Still Open',
            message: 'Firing.',
            data: { source: 'owner-real-alert', inbox_id: 9403, alert: 'MissingStartsAtStillOpen' },
        },
        // 9: WH-P5-7 PK-matched operational_alert_events row whose alertname changed during resolution
        {
            id: uuid(6010),
            user_id: OWNER_OPERATIONAL_ID,
            type: 'system',
            title: 'Hetzner Storage High',
            message: 'Disk 92%.',
            data: {
                source: 'owner-real-alert',
                inbox_id: 9501,
                inbox_source: 'hetzner-network-watch',
                alert: 'HetznerNetworkPacketLoss', // original firing alertname differed from resolved 'HetznerNetworkRecovered'
            },
        },
    ];

    const enriched = await enrichOperationalResolution(db, inputRows, OWNER_OPERATIONAL_ID);

    assert.deepEqual(enriched[0].operationalResolution, { status: 'open' });
    assert.ok(enriched[0].message.includes('Waiting For Your Review.'));

    assert.deepEqual(enriched[1].operationalResolution, { status: 'resolved', resolvedAt: finResolvedAt });
    assert.equal(enriched[1].title, 'Paying Player Left Unpaid (Resolved)');
    assert.equal(enriched[1].message, 'Checkout $49.99 Was Not Credited. Resolved.');

    assert.deepEqual(enriched[2].operationalResolution, { status: 'resolved', resolvedAt: stripeResolvedAt });
    assert.equal(enriched[2].title, 'Stripe Webhook Failure (Resolved)');
    assert.equal(enriched[2].message, 'Fulfillment Delayed. Resolved.');

    assert.deepEqual(enriched[3].operationalResolution, { status: 'open' });
    assert.equal(enriched[4].operationalResolution, undefined, 'digest rows must omit single-row operationalResolution');

    assert.deepEqual(enriched[5].operationalResolution, { status: 'resolved', resolvedAt: repeatGuaranteeResolvedAt });
    assert.deepEqual(enriched[6].operationalResolution, { status: 'resolved', resolvedAt: engineFpResolvedAt });
    assert.deepEqual(enriched[7].operationalResolution, { status: 'resolved', resolvedAt: amNoStartsResolvedAt });
    assert.deepEqual(enriched[8].operationalResolution, { status: 'open' });
    assert.deepEqual(enriched[9].operationalResolution, { status: 'resolved', resolvedAt: '2026-12-22T18:30:00.000Z' });
    assert.equal(enriched[9].title, 'Hetzner Storage High (Resolved)');
});

test('WH-P5-9: operationalCopy preserves compound alphanumeric casing, lowercase metric units, slash telemetry, and non-SQL dot prefixes', () => {
    assert.equal(
        isOperationalTelemetryNotification('system', { source: 'owner-attention' }),
        true,
        'owner-attention must be recognized as operational telemetry copy'
    );

    // 1. Compound alphanumeric tokens and uppercase hex/acronyms survive Title Case unmangled:
    assert.equal(
        enforceNotificationTitleCase('PLO5-max table on iOS18 with NLH/PLO6-max id=8872BB9D code=ABC123DEF'),
        'PLO5-Max Table On iOS18 With NLH/PLO6-Max Id=8872BB9D Code=ABC123DEF'
    );

    // 2. Space-separated lowercase metric units stay lowercase after numbers while standalone words still Title-Case:
    assert.equal(
        enforceNotificationTitleCase('p95 +420 ms over 250 ms budget (128 mb ram, 500 kbps at 60 hz)'),
        'p95 +420 ms Over 250 ms Budget (128 mb Ram, 500 kbps At 60 hz)'
    );
    assert.equal(
        enforceNotificationTitleCase('ms smith won the main event'),
        'Ms Smith Won The Main Event'
    );

    // 3. Slash-joined snake_case telemetry humanizes cleanly without touching URLs or /paths:
    assert.equal(
        enforceNotificationTitleCase(
            formatNotificationDisplayText(
                'shape cash_bust/all_in_showdown at /hub/club-arena/hand_history or https://smarter.poker/api/hand_gap',
                'system',
                { source: 'owner-real-alert' }
            )
        ),
        'Shape Cash Bust/All-In Showdown At /hub/club-arena/hand_history Or https://smarter.poker/api/hand_gap'
    );

    // 4. Non-SQL dot prefixes keep the class/domain prefix instead of stripping it like a Postgres schema:
    const nonSqlDot = formatNotificationDisplayText(
        'Tournament.final_table_count_unavailable and auth.uid_missing',
        'system',
        { source: 'owner-real-alert' }
    );
    assert.ok(nonSqlDot.includes('Tournament: Final Table Count Unavailable'), `non-SQL prefix stripped: ${nonSqlDot}`);
    assert.ok(nonSqlDot.includes('Uid Missing') && !nonSqlDot.includes('Auth'), `SQL auth schema not stripped: ${nonSqlDot}`);
});
