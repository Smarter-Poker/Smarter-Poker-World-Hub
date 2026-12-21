import { isOwnerId } from './ownerOperationalClassifier.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const checked = result => { if (result.error) throw result.error; return result.data || []; };
const validIso = value => typeof value === 'string' && value.length > 0 && Number.isFinite(Date.parse(value)) ? value : null;
const validUuid = value => typeof value === 'string' && UUID.test(value) ? value : null;

// Every source declared by `public.fn_ca_owner_page_kind(p_source, p_alertname, p_severity)`.
// Pinned 1-to-1 against `__tests__/fixtures/fn-ca-owner-page-kind.snapshot.sql` and
// `OPERATIONAL_ALERT_SOURCE_RESOLVERS` by `__tests__/operational-alert-resolution-and-copy.law.test.mjs`.
export const OWNER_PAGE_ALERT_SOURCES = Object.freeze([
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
]);

// Bounded interval for revalidating currently displayed `open` / `unknown` owner alerts
// through `/api/notifications/feed?ids=` so `Open` flips live to `(Resolved)` without reload.
export const ACTIVE_OPERATIONAL_ALERT_REFRESH_MS = 15_000;
const MAX_JOIN_REFRESH_BATCH = 30;

export function unresolvedOwnerOperationalAlertIds(rows, userId) {
    if (!isOwnerId(userId) || !Array.isArray(rows)) return [];
    const ids = [];
    for (const row of rows) {
        if (!row?.id || row.user_id !== userId) continue;
        if (row.type !== 'system' || row.data?.source !== 'owner-real-alert') continue;
        if (!Number.isSafeInteger(row.data.inbox_id) || row.data.inbox_id <= 0) continue;
        const status = row.operationalResolution?.status;
        if (status !== 'resolved') {
            ids.push(row.id);
            if (ids.length >= MAX_JOIN_REFRESH_BATCH) break;
        }
    }
    return ids;
}

function isEventClosed(event) {
    return event?.status === 'resolved' ||
        event?.investigation_status === 'verified_fixed' ||
        event?.investigation_status === 'historical';
}

function eventResolvedAt(event) {
    return validIso(event?.payload?.resolved_at) ||
        validIso(event?.payload?.original_event?.resolved_at) ||
        validIso(event?.payload?.original_event?.ends_at) ||
        validIso(event?.investigation?.source_resolution?.resolved_at) ||
        validIso(event?.investigation?.resolved_at) ||
        validIso(event?.investigation?.verified_at) ||
        validIso(event?.last_received_at);
}

function financialAlertIdFromEvent(event) {
    return validUuid(event?.payload?.original_event?.id) ||
        validUuid(String(event?.event_key || '').split(':')[0]);
}

function resolveInPlaceStatefulEvent(event) {
    if (isEventClosed(event)) {
        const resolvedAt = eventResolvedAt(event);
        return resolvedAt ? { status: 'resolved', resolvedAt } : { status: 'unknown' };
    }
    return event.status === 'firing' ? { status: 'open' } : { status: 'unknown' };
}

async function resolveOwnerOperationalNotificationEvent(event, { supabase, userId }) {
    const original = event.payload?.original_notification;
    if (original?.user_id !== userId) return { status: 'unknown' };
    const incidentId = original?.data?.incident_id;
    if (UUID.test(incidentId || '')) {
        const incident = checked(await supabase.from('ca_drift_incidents')
            .select('id,status,resolved_at').eq('id', incidentId).limit(1))[0];
        return incident?.status === 'resolved' && incident.resolved_at
            ? { status: 'resolved', resolvedAt: incident.resolved_at }
            : { status: incident ? 'open' : 'unknown' };
    }
    return resolveInPlaceStatefulEvent(event);
}

function resolveFinancialAlertEvent(event, { financialById, financialFailed }) {
    if (financialFailed) return { status: 'unknown' };
    const faId = financialAlertIdFromEvent(event);
    const fa = faId ? financialById.get(faId.toLowerCase()) : undefined;
    if (fa) {
        if (fa.resolved === true) {
            const resolvedAt = validIso(fa.resolved_at) || eventResolvedAt(event);
            return resolvedAt ? { status: 'resolved', resolvedAt } : { status: 'unknown' };
        }
        return { status: 'open' };
    }
    if (isEventClosed(event)) {
        const resolvedAt = eventResolvedAt(event);
        return resolvedAt ? { status: 'resolved', resolvedAt } : { status: 'unknown' };
    }
    return { status: 'unknown' };
}

async function resolveAlertmanagerEvent(event, { supabase }) {
    const alert = event.payload?.alert;
    if (typeof alert?.fingerprint !== 'string' ||
        typeof alert.startsAt !== 'string' ||
        !Number.isFinite(Date.parse(alert.startsAt))) {
        return { status: 'unknown' };
    }
    // Fingerprint alone identifies a series, not this particular outage.
    // Match its start as well so a later recovery cannot close an older episode.
    // Text equality on both keys selects exactly what jsonb containment did, and
    // is answered by operational_alert_events_alertmanager_recovery_idx
    // (club-arena 20261021224043): 0.1 ms instead of a 185 ms payload scan.
    const recovery = checked(await supabase.from('operational_alert_events')
        .select('id,payload').eq('source', 'alertmanager').eq('status', 'resolved')
        .eq('alertname', event.alertname)
        .eq('payload->alert->>fingerprint', alert.fingerprint)
        .eq('payload->alert->>startsAt', alert.startsAt)
        .limit(1))[0];
    const endsAt = recovery?.payload?.alert?.endsAt;
    return endsAt && Date.parse(endsAt) >= Date.parse(alert.startsAt)
        ? { status: 'resolved', resolvedAt: endsAt }
        : { status: 'unknown' };
}

async function resolveEngineAlertsEvent(event, { supabase }) {
    if (isEventClosed(event)) {
        const resolvedAt = eventResolvedAt(event);
        return resolvedAt ? { status: 'resolved', resolvedAt } : { status: 'unknown' };
    }
    const episodeId = validUuid(event.payload?.original_event?.labels?.engine_alert_episode_id);
    if (episodeId) {
        const startsAt = validIso(event.payload?.original_event?.starts_at);
        const recovery = checked(await supabase.from('operational_alert_events')
            .select('id,payload,last_received_at')
            .eq('source', 'engine-alerts-backfill')
            .eq('status', 'resolved')
            .eq('alertname', event.alertname)
            .eq('payload->original_event->labels->>engine_alert_episode_id', episodeId)
            .limit(1))[0];
        const endsAt = validIso(recovery?.payload?.original_event?.ends_at) || validIso(recovery?.last_received_at);
        if (endsAt && (!startsAt || Date.parse(endsAt) >= Date.parse(startsAt))) {
            return { status: 'resolved', resolvedAt: endsAt };
        }
    }
    return event.status === 'firing' ? { status: 'open' } : { status: 'unknown' };
}

// Explicit fail-closed dispatch table: every `fn_ca_owner_page_kind` source MUST be
// registered here. Update aliases (`*-updates`) share their parent backfill resolver.
const OPERATIONAL_ALERT_SOURCE_RESOLVERS = Object.freeze({
    'ca-stall-watch': resolveInPlaceStatefulEvent,
    'alertmanager': resolveAlertmanagerEvent,
    'engine-alerts-backfill': resolveEngineAlertsEvent,
    'engine-alerts-updates': resolveEngineAlertsEvent,
    'owner-operational-notifications': resolveOwnerOperationalNotificationEvent,
    'engine-cutover-watch': resolveInPlaceStatefulEvent,
    'daily-window': resolveInPlaceStatefulEvent,
    'migration-install-watch': resolveInPlaceStatefulEvent,
    'cutover-readiness-watch': resolveInPlaceStatefulEvent,
    'financial-alerts-backfill': resolveFinancialAlertEvent,
    'financial-alerts-updates': resolveFinancialAlertEvent,
    'hetzner-network-watch': resolveInPlaceStatefulEvent,
});

export const HANDLED_OPERATIONAL_ALERT_SOURCES = Object.freeze(
    OWNER_PAGE_ALERT_SOURCES.filter(src => typeof OPERATIONAL_ALERT_SOURCE_RESOLVERS[src] === 'function')
);

const IN_BATCH_SIZE = 100;

// Read current authority for retained owner alert originals, never rewrite their
// historical message or confuse a read receipt with an incident resolution.
export async function enrichOperationalResolution(supabase, rows, userId) {
    if (!isOwnerId(userId)) return rows;
    const originals = rows.filter(row => row.user_id === userId && row.type === 'system' &&
        row.data?.source === 'owner-real-alert' && Number.isSafeInteger(row.data.inbox_id) && row.data.inbox_id > 0);
    if (!originals.length) return rows;
    const ids = [...new Set(originals.map(row => row.data.inbox_id))];
    const events = [];
    try {
        for (let start = 0; start < ids.length; start += IN_BATCH_SIZE) {
            const batch = ids.slice(start, start + IN_BATCH_SIZE);
            events.push(...checked(await supabase.from('operational_alert_events')
                .select('id,source,status,event_key,alertname,payload,last_received_at,investigation_status,investigation')
                .in('id', batch).limit(batch.length)));
        }
    } catch (error) {
        console.warn('[Notifications] Operational Status Lookup Unavailable', error?.code || 'read_failed');
        return rows.map(row => originals.includes(row) ? { ...row, operationalResolution: { status: 'unknown' } } : row);
    }

    const matchedEvents = events.filter(event => originals.some(row => row.data.inbox_id === event.id &&
        row.data.alert === event.alertname));

    // Batch authoritative `public.financial_alerts` reads (e.g. `fn_ca_hand_gap_watch` /
    // `Unintended Delay Between Hands`) in 100-id chunks so URL length stays bounded.
    const financialEvents = matchedEvents.filter(e =>
        e.source === 'financial-alerts-backfill' || e.source === 'financial-alerts-updates');
    const financialIds = [...new Set(financialEvents.map(financialAlertIdFromEvent).filter(Boolean))];
    let financialById = new Map();
    let financialFailed = false;
    if (financialIds.length > 0) {
        try {
            const faRows = [];
            for (let start = 0; start < financialIds.length; start += IN_BATCH_SIZE) {
                const batch = financialIds.slice(start, start + IN_BATCH_SIZE);
                faRows.push(...checked(await supabase.from('financial_alerts')
                    .select('id,resolved,resolved_at').in('id', batch).limit(batch.length)));
            }
            financialById = new Map(faRows.map(fa => [String(fa.id).toLowerCase(), fa]));
        } catch (error) {
            financialFailed = true;
            console.warn('[Notifications] Operational Status Lookup Unavailable', error?.code || 'read_failed');
        }
    }

    const resolverContext = { supabase, userId, financialById, financialFailed };
    const statusById = new Map();
    await Promise.all(matchedEvents.map(async event => {
        try {
            const resolver = Object.hasOwn(OPERATIONAL_ALERT_SOURCE_RESOLVERS, event.source)
                ? OPERATIONAL_ALERT_SOURCE_RESOLVERS[event.source]
                : null;
            if (!resolver) {
                statusById.set(event.id, { status: 'unknown' });
                return;
            }
            const resolved = await resolver(event, resolverContext);
            statusById.set(event.id, resolved || { status: 'unknown' });
        } catch (error) {
            console.warn('[Notifications] Operational Status Lookup Unavailable', error?.code || 'read_failed');
            statusById.set(event.id, { status: 'unknown' });
        }
    }));
    return rows.map(row => {
        if (!originals.includes(row)) return row;
        const operationalResolution = statusById.get(row.data.inbox_id) || { status: 'unknown' };
        if (operationalResolution.status !== 'resolved') return { ...row, operationalResolution };
        // Shared feed consumers already display actor_name/title verbatim. Mark
        // the current display, keeping stored original text and messages intact.
        const resolvedTitle = value => typeof value === 'string' && value
            ? value.replace(/ \(Resolved\)$/, '') + ' (Resolved)' : value;
        return { ...row, title: resolvedTitle(row.title), actor_name: resolvedTitle(row.actor_name), operationalResolution };
    });
}
