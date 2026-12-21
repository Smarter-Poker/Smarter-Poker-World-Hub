import { isOwnerId } from './ownerOperationalClassifier.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const checked = result => { if (result.error) throw result.error; return result.data || []; };
const validIso = value => typeof value === 'string' && value.length > 0 && Number.isFinite(Date.parse(value)) ? value : null;
const validUuid = value => typeof value === 'string' && UUID.test(value) ? value : null;

// Every source declared by `public.fn_ca_owner_page_kind(p_source, p_alertname, p_severity)`.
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

// In-database `pg_cron` watch sources that maintain `operational_alert_events.status`
// in-place (`firing` while open, `resolved` + `payload.resolved_at` once cleared).
const IN_PLACE_STATEFUL_SOURCES = new Set([
    'ca-stall-watch',
    'engine-cutover-watch',
    'daily-window',
    'migration-install-watch',
    'cutover-readiness-watch',
    'hetzner-network-watch',
]);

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

    const statusById = new Map();
    await Promise.all(matchedEvents.map(async event => {
        try {
            const original = event.payload?.original_notification;
            const incidentId = original?.data?.incident_id;
            if (event.source === 'owner-operational-notifications' && original?.user_id === userId) {
                if (UUID.test(incidentId || '')) {
                    const incident = checked(await supabase.from('ca_drift_incidents')
                        .select('id,status,resolved_at').eq('id', incidentId).limit(1))[0];
                    statusById.set(event.id, incident?.status === 'resolved' && incident.resolved_at
                        ? { status: 'resolved', resolvedAt: incident.resolved_at } : { status: incident ? 'open' : 'unknown' });
                    return;
                }
                if (isEventClosed(event)) {
                    const resolvedAt = eventResolvedAt(event);
                    statusById.set(event.id, resolvedAt ? { status: 'resolved', resolvedAt } : { status: 'unknown' });
                    return;
                }
                statusById.set(event.id, event.status === 'firing' ? { status: 'open' } : { status: 'unknown' });
                return;
            }

            if (event.source === 'financial-alerts-backfill' || event.source === 'financial-alerts-updates') {
                if (financialFailed) {
                    statusById.set(event.id, { status: 'unknown' });
                    return;
                }
                const faId = financialAlertIdFromEvent(event);
                const fa = faId ? financialById.get(faId.toLowerCase()) : undefined;
                if (fa) {
                    if (fa.resolved === true) {
                        const resolvedAt = validIso(fa.resolved_at) || eventResolvedAt(event);
                        statusById.set(event.id, resolvedAt ? { status: 'resolved', resolvedAt } : { status: 'unknown' });
                    } else {
                        statusById.set(event.id, { status: 'open' });
                    }
                    return;
                }
                if (isEventClosed(event)) {
                    const resolvedAt = eventResolvedAt(event);
                    statusById.set(event.id, resolvedAt ? { status: 'resolved', resolvedAt } : { status: 'unknown' });
                    return;
                }
                statusById.set(event.id, { status: 'unknown' });
                return;
            }

            const alert = event.payload?.alert;
            if (event.source === 'alertmanager' && typeof alert?.fingerprint === 'string' &&
                typeof alert.startsAt === 'string' && Number.isFinite(Date.parse(alert.startsAt))) {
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
                statusById.set(event.id, endsAt && Date.parse(endsAt) >= Date.parse(alert.startsAt)
                    ? { status: 'resolved', resolvedAt: endsAt } : { status: 'unknown' });
                return;
            }

            if (event.source === 'engine-alerts-backfill' || event.source === 'engine-alerts-updates') {
                if (isEventClosed(event)) {
                    const resolvedAt = eventResolvedAt(event);
                    statusById.set(event.id, resolvedAt ? { status: 'resolved', resolvedAt } : { status: 'unknown' });
                    return;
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
                        statusById.set(event.id, { status: 'resolved', resolvedAt: endsAt });
                        return;
                    }
                }
                statusById.set(event.id, event.status === 'firing' ? { status: 'open' } : { status: 'unknown' });
                return;
            }

            if (IN_PLACE_STATEFUL_SOURCES.has(event.source)) {
                if (isEventClosed(event)) {
                    const resolvedAt = eventResolvedAt(event);
                    statusById.set(event.id, resolvedAt ? { status: 'resolved', resolvedAt } : { status: 'unknown' });
                    return;
                }
                statusById.set(event.id, event.status === 'firing' ? { status: 'open' } : { status: 'unknown' });
                return;
            }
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
