import { isOwnerId } from './ownerOperationalClassifier.mjs';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NIL_UUID = '00000000-0000-0000-0000-000000000000';
const checked = result => { if (result.error) throw result.error; return result.data || []; };
// Reject Go zero-time (`0001-01-01T00:00:00Z`, negative epoch) so unclosed Alertmanager
// `endsAt` placeholders are never mistaken for real resolution timestamps.
const validIso = value => {
    if (typeof value !== 'string' || value.length === 0) return null;
    const parsed = Date.parse(value);
    return Number.isFinite(parsed) && parsed > 0 ? value : null;
};
const validUuid = value =>
    typeof value === 'string' && UUID.test(value) && value.toLowerCase() !== NIL_UUID ? value : null;
const sameUserId = (a, b) =>
    typeof a === 'string' && typeof b === 'string' && a.toLowerCase() === b.toLowerCase();
const parsePositiveSafeInt = value => {
    if (typeof value === 'number') {
        return Number.isSafeInteger(value) && value > 0 ? value : null;
    }
    if (typeof value === 'string' && /^[1-9]\d{0,15}$/.test(value.trim())) {
        const parsed = Number(value.trim());
        return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
    }
    return null;
};

function isTrackableOwnerAttentionRow(row) {
    if (row?.type !== 'system' || row?.data?.source !== 'owner-attention') return false;
    if (row.data?.route === 'digest' || row.data?.alert_store === 'digest') return false;
    if (row.data?.alert_store === 'financial_alerts') {
        return validUuid(row.data.alert_key) !== null;
    }
    if (row.data?.alert_store === 'operational_alert_events') {
        return parsePositiveSafeInt(row.data.alert_key) !== null;
    }
    return false;
}

function applyAtOrAfterFilter(query, iso) {
    if (!iso) return query;
    const expr = `last_received_at.gte.${iso},received_at.gte.${iso}`;
    if (typeof query.or === 'function') return query.or(expr);
    return query.gte('received_at', iso);
}

function rowSourceMatchesEventSource(row, event) {
    const rawExpected =
        typeof row?.data?.alert_source === 'string' && row.data.alert_source.trim()
            ? row.data.alert_source.trim()
            : typeof row?.data?.event_source === 'string' && row.data.event_source.trim()
              ? row.data.event_source.trim()
              : null;
    if (!rawExpected) return true;
    const eventSource = typeof event?.source === 'string' ? event.source.trim() : '';
    if (!eventSource) return false;
    if (rawExpected === eventSource) return true;
    return (
        rawExpected.replace(/-(?:backfill|updates)$/, '') ===
        eventSource.replace(/-(?:backfill|updates)$/, '')
    );
}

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
    'openclaw',
    'meta-oauth-canary',
]);

// Bounded interval for revalidating currently displayed `open` / transient `unknown` owner alerts
// through `/api/notifications/feed?ids=` so `Open` flips live to `(Resolved)` without reload.
export const ACTIVE_OPERATIONAL_ALERT_REFRESH_MS = 15_000;
export const MAX_UNKNOWN_ALERT_POLL_ATTEMPTS = 4;
const UNKNOWN_ALERT_MAX_RETRY_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_JOIN_REFRESH_BATCH = 30;

export function unresolvedOwnerOperationalAlertIds(rows, userId, { nowMs = Date.now() } = {}) {
    if (!isOwnerId(userId) || !Array.isArray(rows)) return [];
    const ids = [];
    for (const row of rows) {
        if (!row?.id || !sameUserId(row.user_id, userId)) continue;
        const isRealAlert =
            row.type === 'system' &&
            row.data?.source === 'owner-real-alert' &&
            Number.isSafeInteger(row.data.inbox_id) &&
            row.data.inbox_id > 0;
        const isAttentionAlert = isTrackableOwnerAttentionRow(row);
        if (!isRealAlert && !isAttentionAlert) continue;
        const status = row.operationalResolution?.status;
        if (status === 'resolved') continue;
        if (status === 'unknown') {
            if ((row._unknownPollCount || 0) >= MAX_UNKNOWN_ALERT_POLL_ATTEMPTS) continue;
            const createdMs = typeof row.created_at === 'string' ? Date.parse(row.created_at) : NaN;
            if (Number.isFinite(createdMs) && nowMs - createdMs > UNKNOWN_ALERT_MAX_RETRY_AGE_MS) continue;
        }
        ids.push(row.id);
        if (ids.length >= MAX_JOIN_REFRESH_BATCH) break;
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
        validIso(event?.payload?.alert?.endsAt) ||
        validIso(event?.payload?.original_event?.resolved_at) ||
        validIso(event?.payload?.original_event?.ends_at) ||
        validIso(event?.investigation?.source_resolution?.resolved_at) ||
        validIso(event?.investigation?.resolved_at) ||
        validIso(event?.investigation?.verified_at) ||
        validIso(event?.investigation_touched_at) ||
        validIso(event?.last_received_at) ||
        validIso(event?.received_at);
}

function financialAlertIdFromEvent(event) {
    return validUuid(event?.payload?.original_event?.id) ||
        validUuid(String(event?.event_key || '').split(':')[0]);
}

function driftIncidentIdFromEvent(event, userId) {
    const original = event?.payload?.original_notification;
    if (!sameUserId(original?.user_id, userId)) return null;
    return validUuid(original?.data?.incident_id);
}

function engineAlertSourceIdFromEvent(event) {
    const refId = event?.payload?.evidence_reference?.source_id;
    if (Number.isSafeInteger(refId) && refId > 0) return refId;
    if (typeof refId === 'string') {
        const trimmed = refId.trim();
        if (/^[1-9]\d{0,14}$/.test(trimmed)) return Number(trimmed);
        if (/^[1-9]\d{15,18}$/.test(trimmed)) return trimmed;
        const asUuid = validUuid(trimmed);
        if (asUuid) return asUuid;
    }
    const keyPrefix = String(event?.event_key || '').split(':')[0].trim();
    const keyUuid = validUuid(keyPrefix);
    if (keyUuid) return keyUuid;
    if (/^[1-9]\d{0,14}$/.test(keyPrefix) && String(event?.event_key || '').includes(':')) {
        return Number(keyPrefix);
    }
    return null;
}

function resolveInPlaceStatefulEvent(event) {
    if (isEventClosed(event)) {
        const resolvedAt = eventResolvedAt(event);
        return resolvedAt ? { status: 'resolved', resolvedAt } : { status: 'unknown' };
    }
    return event.status === 'firing' ? { status: 'open' } : { status: 'unknown' };
}

async function resolveOwnerOperationalNotificationEvent(
    event,
    { supabase, userId, driftById, driftFailed, guaranteeRecoveryCache }
) {
    const original = event.payload?.original_notification;
    if (!sameUserId(original?.user_id, userId)) return { status: 'unknown' };
    const incidentId = validUuid(original?.data?.incident_id);
    if (incidentId) {
        if (driftFailed) return { status: 'unknown' };
        const incident = driftById.get(incidentId.toLowerCase());
        if (incident) {
            // `aged_out_unverified` closes the incident row while deliberately leaving the
            // owner alert open unless `operational_alert_events` itself is verified/closed.
            if (incident.status === 'resolved' && incident.closure_basis !== 'aged_out_unverified') {
                const resolvedAt = validIso(incident.resolved_at) || eventResolvedAt(event);
                return resolvedAt ? { status: 'resolved', resolvedAt } : { status: 'unknown' };
            }
            if (incident.status !== 'resolved') {
                return { status: 'open' };
            }
            if (isEventClosed(event)) {
                const resolvedAt = eventResolvedAt(event);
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
    if (isEventClosed(event)) {
        const resolvedAt = eventResolvedAt(event);
        return resolvedAt ? { status: 'resolved', resolvedAt } : { status: 'unknown' };
    }
    if (String(event.alertname || '').startsWith('guarantee_bank_short:')) {
        const entityKey = validUuid(original?.data?.bank_entity_id)
            ? 'bank_entity_id'
            : (validUuid(original?.data?.union_id) ? 'union_id' : 'club_id');
        const bankEntityId = validUuid(
            original?.data?.bank_entity_id ||
            original?.data?.union_id ||
            original?.data?.club_id
        );
        if (bankEntityId) {
            const normalizedBankId = bankEntityId.toLowerCase();
            const eventReceivedAt = validIso(event.received_at);
            const cacheKey = `${entityKey}\0${normalizedBankId}\0${eventReceivedAt || ''}`;
            let recoveryPromise = guaranteeRecoveryCache.get(cacheKey);
            if (!recoveryPromise) {
                const lookupByField = (field) => {
                    let query = supabase.from('operational_alert_events')
                        .select('id,payload,received_at,last_received_at')
                        .eq('source', 'owner-operational-notifications')
                        .ilike('alertname', 'guarantee_bank_recovered:%')
                        .ilike(`payload->original_notification->data->>${field}`, normalizedBankId);
                    query = applyAtOrAfterFilter(query, eventReceivedAt);
                    return Promise.resolve(
                        query
                            .order('last_received_at', { ascending: false, nullsFirst: false })
                            .order('id', { ascending: false })
                            .limit(1)
                    ).then(res => checked(res)[0]);
                };
                recoveryPromise = lookupByField(entityKey).then(row =>
                    row || (entityKey !== 'bank_entity_id' ? lookupByField('bank_entity_id') : undefined)
                );
                guaranteeRecoveryCache.set(cacheKey, recoveryPromise);
            }
            const recovery = await recoveryPromise;
            if (recovery) {
                const resolvedAt = validIso(recovery.last_received_at) || validIso(recovery.received_at);
                if (resolvedAt && (!eventReceivedAt || Date.parse(resolvedAt) >= Date.parse(eventReceivedAt))) {
                    return { status: 'resolved', resolvedAt };
                }
            }
        }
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

async function resolveAlertmanagerEvent(event, { supabase, alertmanagerCache }) {
    const alert = event.payload?.alert;
    const startsAt = validIso(alert?.startsAt);
    if (isEventClosed(event)) {
        const directEndsAt = validIso(alert?.endsAt);
        const resolvedAt = (directEndsAt && (!startsAt || Date.parse(directEndsAt) >= Date.parse(startsAt) - 1000)
            ? directEndsAt
            : null) || eventResolvedAt(event);
        return resolvedAt ? { status: 'resolved', resolvedAt } : { status: 'unknown' };
    }
    const fingerprint = typeof alert?.fingerprint === 'string' ? alert.fingerprint.trim() : '';
    if (!fingerprint) {
        return event.status === 'firing' ? { status: 'open' } : { status: 'unknown' };
    }
    // Alertmanager's `fingerprint` is the deterministic FNV-64a hash of the full
    // label set (`alertname` + all labels). When Prometheus restarts or flaps across
    // a missed webhook, the recovery notice for that exact `(alertname, fingerprint)`
    // carries a newer `payload.alert.startsAt` (`r_starts >= f_starts`). Match on
    // `(source, status, alertname, fingerprint)` with `last_received_at / received_at >= event.received_at`
    // and reject only recoveries from an older episode (`recStartsAt < startsAt - 1000`).
    const eventReceivedAt = validIso(event.received_at);
    const cacheKey = `${event.alertname}\0${fingerprint}\0${eventReceivedAt || startsAt || ''}`;
    let recoveryPromise = alertmanagerCache.get(cacheKey);
    if (!recoveryPromise) {
        let query = supabase.from('operational_alert_events')
            .select('id,payload,last_received_at,received_at')
            .eq('source', 'alertmanager')
            .eq('status', 'resolved')
            .eq('alertname', event.alertname)
            .eq('payload->alert->>fingerprint', fingerprint);
        query = applyAtOrAfterFilter(query, eventReceivedAt);
        recoveryPromise = Promise.resolve(
            query
                .order('last_received_at', { ascending: false, nullsFirst: false })
                .order('id', { ascending: false })
                .limit(1)
        ).then(res => checked(res)[0]);
        alertmanagerCache.set(cacheKey, recoveryPromise);
    }
    const recovery = await recoveryPromise;
    if (recovery) {
        if (startsAt) {
            const startsMs = Date.parse(startsAt);
            const recStartsAt = validIso(recovery?.payload?.alert?.startsAt);
            if (!recStartsAt || Date.parse(recStartsAt) >= startsMs - 1000) {
                const endsAt = validIso(recovery?.payload?.alert?.endsAt);
                const fallbackAt = validIso(recovery?.last_received_at) || validIso(recovery?.received_at);
                const resolvedAt = (endsAt && Date.parse(endsAt) >= startsMs - 1000)
                    ? endsAt
                    : (fallbackAt && Date.parse(fallbackAt) >= startsMs - 1000 ? fallbackAt : null);
                if (resolvedAt) return { status: 'resolved', resolvedAt };
            }
        } else {
            const minMs = eventReceivedAt ? Date.parse(eventReceivedAt) - 1000 : 0;
            const endsAt = validIso(recovery?.payload?.alert?.endsAt);
            const fallbackAt = validIso(recovery?.last_received_at) || validIso(recovery?.received_at);
            const resolvedAt = (endsAt && Date.parse(endsAt) >= minMs)
                ? endsAt
                : (fallbackAt && Date.parse(fallbackAt) >= minMs ? fallbackAt : null);
            if (resolvedAt) return { status: 'resolved', resolvedAt };
        }
    }
    return event.status === 'firing' ? { status: 'open' } : { status: 'unknown' };
}

async function resolveEngineAlertsEvent(
    event,
    { supabase, engineEpisodeCache, engineAlertCache, engineFingerprintCache }
) {
    if (isEventClosed(event)) {
        const resolvedAt = eventResolvedAt(event);
        return resolvedAt ? { status: 'resolved', resolvedAt } : { status: 'unknown' };
    }
    const rawEvent = event.payload?.original_event ?? event.payload;
    let episodeId = validUuid(rawEvent?.labels?.engine_alert_episode_id);
    let startsAt = validIso(rawEvent?.starts_at);
    let fingerprint = typeof rawEvent?.fingerprint === 'string' ? rawEvent.fingerprint.trim() : '';
    if (!episodeId) {
        const sourceId = engineAlertSourceIdFromEvent(event);
        if (sourceId !== null) {
            const cacheId = String(sourceId).toLowerCase();
            let alertPromise = engineAlertCache.get(cacheId);
            if (!alertPromise) {
                alertPromise = Promise.resolve(
                    supabase.from('engine_alerts')
                        .select('id,status,starts_at,ends_at,labels,fingerprint')
                        .eq('id', sourceId)
                        .limit(1)
                ).then(res => checked(res)[0]);
                engineAlertCache.set(cacheId, alertPromise);
            }
            const engineAlert = await alertPromise;
            if (engineAlert) {
                startsAt = startsAt || validIso(engineAlert.starts_at);
                if (!fingerprint && typeof engineAlert.fingerprint === 'string') {
                    fingerprint = engineAlert.fingerprint.trim();
                }
                if (engineAlert.status === 'resolved') {
                    const directEnd = validIso(engineAlert.ends_at);
                    if (directEnd && (!startsAt || Date.parse(directEnd) >= Date.parse(startsAt) - 1000)) {
                        return { status: 'resolved', resolvedAt: directEnd };
                    }
                }
                episodeId = validUuid(engineAlert.labels?.engine_alert_episode_id);
            }
        }
    }
    if (episodeId) {
        const normalizedEpisode = episodeId.toLowerCase();
        const cacheKey = `${event.alertname}\0${normalizedEpisode}`;
        let recoveryPromise = engineEpisodeCache.get(cacheKey);
        if (!recoveryPromise) {
            const lookupEpisode = (jsonPath) => Promise.resolve(
                supabase.from('operational_alert_events')
                    .select('id,payload,last_received_at,received_at')
                    // in-list: static 2-element source pair
                    .in('source', ['engine-alerts-backfill', 'engine-alerts-updates'])
                    .eq('status', 'resolved')
                    .eq('alertname', event.alertname)
                    .ilike(jsonPath, normalizedEpisode)
                    .order('last_received_at', { ascending: false, nullsFirst: false })
                    .order('id', { ascending: false })
                    .limit(1)
            ).then(res => checked(res)[0]);
            recoveryPromise = lookupEpisode('payload->original_event->labels->>engine_alert_episode_id')
                .then(row => row || lookupEpisode('payload->labels->>engine_alert_episode_id'));
            engineEpisodeCache.set(cacheKey, recoveryPromise);
        }
        const recovery = await recoveryPromise;
        const recRaw = recovery?.payload?.original_event ?? recovery?.payload;
        const endsAt = validIso(recRaw?.ends_at) ||
            validIso(recRaw?.resolved_at) ||
            validIso(recovery?.last_received_at) ||
            validIso(recovery?.received_at);
        if (endsAt && (!startsAt || Date.parse(endsAt) >= Date.parse(startsAt) - 1000)) {
            return { status: 'resolved', resolvedAt: endsAt };
        }
    }
    if (event.status === 'firing' && fingerprint) {
        const eventReceivedAt = validIso(event.received_at);
        const cacheKey = `${event.alertname}\0fp:${fingerprint}\0${eventReceivedAt || startsAt || ''}`;
        let fpPromise = engineFingerprintCache?.get(cacheKey);
        if (!fpPromise) {
            const lookupFingerprint = (jsonPath) => {
                let query = supabase.from('operational_alert_events')
                    .select('id,payload,last_received_at,received_at')
                    // in-list: static 2-element source pair
                    .in('source', ['engine-alerts-backfill', 'engine-alerts-updates'])
                    .eq('status', 'resolved')
                    .eq('alertname', event.alertname)
                    .eq(jsonPath, fingerprint);
                query = applyAtOrAfterFilter(query, eventReceivedAt);
                return Promise.resolve(
                    query
                        .order('last_received_at', { ascending: false, nullsFirst: false })
                        .order('id', { ascending: false })
                        .limit(1)
                ).then(res => checked(res)[0]);
            };
            fpPromise = lookupFingerprint('payload->original_event->>fingerprint')
                .then(row => row || lookupFingerprint('payload->>fingerprint'));
            engineFingerprintCache?.set(cacheKey, fpPromise);
        }
        const fpRecovery = await fpPromise;
        if (fpRecovery) {
            const recRaw = fpRecovery?.payload?.original_event ?? fpRecovery?.payload;
            const recStartsAt = validIso(recRaw?.starts_at);
            const startsMs = startsAt ? Date.parse(startsAt) : (eventReceivedAt ? Date.parse(eventReceivedAt) : 0);
            if (!startsMs || !recStartsAt || Date.parse(recStartsAt) >= startsMs - 1000) {
                const endsAt = validIso(recRaw?.ends_at) ||
                    validIso(recRaw?.resolved_at) ||
                    validIso(fpRecovery?.last_received_at) ||
                    validIso(fpRecovery?.received_at);
                if (endsAt && (!startsMs || Date.parse(endsAt) >= startsMs - 1000)) {
                    return { status: 'resolved', resolvedAt: endsAt };
                }
            }
        }
    }
    return event.status === 'firing' ? { status: 'open' } : { status: 'unknown' };
}

// Explicit fail-closed dispatch table: every `fn_ca_owner_page_kind` source MUST be
// registered here. Update aliases (`*-updates`) and owner-attention webhook/ad-offer
// sources share their parent stateful resolver.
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
    'openclaw': resolveInPlaceStatefulEvent,
    'meta-oauth-canary': resolveInPlaceStatefulEvent,
    'worldhub.stripe-webhook': resolveInPlaceStatefulEvent,
    'worldhub.revenuecat-webhook': resolveInPlaceStatefulEvent,
    'kings-club-ad-offers': resolveInPlaceStatefulEvent,
});

export const HANDLED_OPERATIONAL_ALERT_SOURCES = Object.freeze(
    OWNER_PAGE_ALERT_SOURCES.filter(src => typeof OPERATIONAL_ALERT_SOURCE_RESOLVERS[src] === 'function')
);

const IN_BATCH_SIZE = 100;
const OWNER_ATTENTION_OPEN_TAIL_RE = /\bIt is still open and waiting for your review\.?\s*$/i;

function rewriteResolvedOwnerAttentionMessage(message) {
    if (typeof message !== 'string' || !message) return message;
    return message.replace(OWNER_ATTENTION_OPEN_TAIL_RE, 'Resolved.');
}

// Read current authority for retained owner alert originals and owner-attention notices,
// never confusing a read receipt with an incident resolution.
export async function enrichOperationalResolution(supabase, rows, userId) {
    if (!isOwnerId(userId)) return rows;

    const realAlertRows = [];
    const ownerAttentionFinancialRows = [];
    const ownerAttentionEventRows = [];
    const ownerAttentionDigestRows = new Set();
    const ownerAttentionMalformedRows = new Set();

    for (const row of rows) {
        if (!row || !sameUserId(row.user_id, userId) || row.type !== 'system') continue;
        if (row.data?.source === 'owner-real-alert') {
            if (Number.isSafeInteger(row.data.inbox_id) && row.data.inbox_id > 0) {
                realAlertRows.push(row);
            }
        } else if (row.data?.source === 'owner-attention') {
            if (row.data?.route === 'digest' || row.data?.alert_store === 'digest') {
                ownerAttentionDigestRows.add(row);
            } else if (row.data?.alert_store === 'financial_alerts' && validUuid(row.data.alert_key)) {
                ownerAttentionFinancialRows.push(row);
            } else if (row.data?.alert_store === 'operational_alert_events' && parsePositiveSafeInt(row.data.alert_key) !== null) {
                ownerAttentionEventRows.push(row);
            } else {
                ownerAttentionMalformedRows.add(row);
            }
        }
    }

    if (
        !realAlertRows.length &&
        !ownerAttentionFinancialRows.length &&
        !ownerAttentionEventRows.length &&
        !ownerAttentionMalformedRows.size
    ) {
        return rows;
    }

    const inboxIds = [
        ...new Set([
            ...realAlertRows.map(row => row.data.inbox_id),
            ...ownerAttentionEventRows.map(row => parsePositiveSafeInt(row.data.alert_key)),
        ].filter(Boolean)),
    ];

    const events = [];
    let inboxFailed = false;
    if (inboxIds.length > 0) {
        try {
            for (let start = 0; start < inboxIds.length; start += IN_BATCH_SIZE) {
                const batch = inboxIds.slice(start, start + IN_BATCH_SIZE);
                events.push(...checked(await supabase.from('operational_alert_events')
                    .select('id,source,status,event_key,alertname,payload,received_at,last_received_at,investigation_status,investigation,investigation_touched_at')
                    // in-list: bounded by IN_BATCH_SIZE (100)
                    .in('id', batch).limit(batch.length)));
            }
        } catch (error) {
            inboxFailed = true;
            console.warn('[Notifications] Operational Status Lookup Unavailable', error?.code || 'read_failed');
        }
    }

    // `event.id` is the primary key of `operational_alert_events`, and `fn_record_operational_alert`
    // can update `alertname` on `firing -> resolved` upserts. Match by primary key + optional source family.
    const matchedEvents = events.filter(event =>
        realAlertRows.some(row => row.data.inbox_id === event.id && rowSourceMatchesEventSource(row, event)) ||
        ownerAttentionEventRows.some(row => parsePositiveSafeInt(row.data.alert_key) === event.id && rowSourceMatchesEventSource(row, event))
    );

    // Batch authoritative `public.financial_alerts` reads (e.g. `fn_ca_hand_gap_watch` /
    // `Unintended Delay Between Hands` and `owner-attention` money alerts) in 100-id chunks.
    const financialEvents = matchedEvents.filter(e =>
        e.source === 'financial-alerts-backfill' || e.source === 'financial-alerts-updates');
    const financialIds = [
        ...new Set([
            ...financialEvents.map(financialAlertIdFromEvent),
            ...ownerAttentionFinancialRows.map(row => validUuid(row.data.alert_key)),
        ].filter(Boolean)),
    ];
    let financialById = new Map();
    let financialFailed = false;
    if (financialIds.length > 0) {
        try {
            const faRows = [];
            for (let start = 0; start < financialIds.length; start += IN_BATCH_SIZE) {
                const batch = financialIds.slice(start, start + IN_BATCH_SIZE);
                faRows.push(...checked(await supabase.from('financial_alerts')
                    // in-list: bounded by IN_BATCH_SIZE (100)
                    .select('id,resolved,resolved_at').in('id', batch).limit(batch.length)));
            }
            financialById = new Map(faRows.map(fa => [String(fa.id).toLowerCase(), fa]));
        } catch (error) {
            financialFailed = true;
            console.warn('[Notifications] Operational Status Lookup Unavailable', error?.code || 'read_failed');
        }
    }

    // Batch authoritative `public.ca_drift_incidents` reads in 100-id chunks (eliminates N+1).
    const driftEvents = matchedEvents.filter(e => e.source === 'owner-operational-notifications');
    const driftIds = [...new Set(driftEvents.map(e => driftIncidentIdFromEvent(e, userId)).filter(Boolean))];
    let driftById = new Map();
    let driftFailed = false;
    if (driftIds.length > 0) {
        try {
            const driftRows = [];
            for (let start = 0; start < driftIds.length; start += IN_BATCH_SIZE) {
                const batch = driftIds.slice(start, start + IN_BATCH_SIZE);
                driftRows.push(...checked(await supabase.from('ca_drift_incidents')
                    // in-list: bounded by IN_BATCH_SIZE (100)
                    .select('id,status,resolved_at,closure_basis').in('id', batch).limit(batch.length)));
            }
            driftById = new Map(driftRows.map(inc => [String(inc.id).toLowerCase(), inc]));
        } catch (error) {
            driftFailed = true;
            console.warn('[Notifications] Operational Status Lookup Unavailable', error?.code || 'read_failed');
        }
    }

    const resolverContext = {
        supabase,
        userId,
        financialById,
        financialFailed,
        driftById,
        driftFailed,
        alertmanagerCache: new Map(),
        engineEpisodeCache: new Map(),
        engineAlertCache: new Map(),
        engineFingerprintCache: new Map(),
        guaranteeRecoveryCache: new Map(),
    };
    const eventById = new Map(matchedEvents.map(e => [e.id, e]));
    const statusById = new Map();
    const fallbackStatusById = new Map();
    await Promise.all(matchedEvents.map(async event => {
        try {
            const resolver = Object.hasOwn(OPERATIONAL_ALERT_SOURCE_RESOLVERS, event.source)
                ? OPERATIONAL_ALERT_SOURCE_RESOLVERS[event.source]
                : null;
            if (!resolver) {
                statusById.set(event.id, { status: 'unknown' });
                fallbackStatusById.set(event.id, resolveInPlaceStatefulEvent(event));
                return;
            }
            const resolved = await resolver(event, resolverContext);
            const normalized = resolved || { status: 'unknown' };
            statusById.set(event.id, normalized);
            fallbackStatusById.set(event.id, normalized);
        } catch (error) {
            console.warn('[Notifications] Operational Status Lookup Unavailable', error?.code || 'read_failed');
            statusById.set(event.id, { status: 'unknown' });
            fallbackStatusById.set(event.id, { status: 'unknown' });
        }
    }));

    const resolvedTitle = value => typeof value === 'string' && value
        ? value.replace(/ \(Resolved\)$/, '') + ' (Resolved)' : value;

    const realAlertSet = new Set(realAlertRows);
    const attentionFinancialSet = new Set(ownerAttentionFinancialRows);
    const attentionEventSet = new Set(ownerAttentionEventRows);

    return rows.map(row => {
        if (ownerAttentionDigestRows.has(row)) {
            return row;
        }
        if (ownerAttentionMalformedRows.has(row)) {
            return { ...row, operationalResolution: { status: 'unknown' } };
        }
        if (realAlertSet.has(row)) {
            if (inboxFailed) return { ...row, operationalResolution: { status: 'unknown' } };
            const ev = eventById.get(row.data.inbox_id);
            const operationalResolution = (ev && rowSourceMatchesEventSource(row, ev))
                ? (statusById.get(row.data.inbox_id) || { status: 'unknown' })
                : { status: 'unknown' };
            if (operationalResolution.status !== 'resolved') return { ...row, operationalResolution };
            return { ...row, title: resolvedTitle(row.title), actor_name: resolvedTitle(row.actor_name), operationalResolution };
        }
        if (attentionFinancialSet.has(row)) {
            const key = validUuid(row.data.alert_key)?.toLowerCase();
            if (financialFailed || !key) return { ...row, operationalResolution: { status: 'unknown' } };
            const fa = financialById.get(key);
            if (!fa) return { ...row, operationalResolution: { status: 'unknown' } };
            const resolvedAt = validIso(fa.resolved_at);
            const operationalResolution = fa.resolved === true
                ? (resolvedAt ? { status: 'resolved', resolvedAt } : { status: 'resolved' })
                : { status: 'open' };
            if (operationalResolution.status !== 'resolved') return { ...row, operationalResolution };
            return {
                ...row,
                title: resolvedTitle(row.title),
                actor_name: resolvedTitle(row.actor_name),
                message: rewriteResolvedOwnerAttentionMessage(row.message),
                operationalResolution,
            };
        }
        if (attentionEventSet.has(row)) {
            if (inboxFailed) return { ...row, operationalResolution: { status: 'unknown' } };
            const inboxId = parsePositiveSafeInt(row.data.alert_key);
            const ev = inboxId !== null ? eventById.get(inboxId) : undefined;
            const operationalResolution = (ev && rowSourceMatchesEventSource(row, ev))
                ? (fallbackStatusById.get(inboxId) || { status: 'unknown' })
                : { status: 'unknown' };
            if (operationalResolution.status !== 'resolved') return { ...row, operationalResolution };
            return {
                ...row,
                title: resolvedTitle(row.title),
                actor_name: resolvedTitle(row.actor_name),
                message: rewriteResolvedOwnerAttentionMessage(row.message),
                operationalResolution,
            };
        }
        return row;
    });
}
