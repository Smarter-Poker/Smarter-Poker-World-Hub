// Reliability Controller messages in Messenger.
//
// The controller sends ordinary public.social_messages rows from the platform
// identity with media_metadata.kind = 'reliability_incident'. Any signed-in
// account can put arbitrary media_metadata on its OWN message (send-message
// forwards the object and the insert policy only binds sender_id to the
// caller), so metadata alone proves nothing. The sender id cannot be chosen by
// a client: the route forces it to the verified session subject and the insert
// policy requires sender_id = auth.uid(). The controls therefore require both.
//
// The incident itself is read only through fn_reliability_incident_for_owner
// with the caller's own session. That function decides who may read; nothing
// here holds a recipient id or a service credential.

export const RELIABILITY_PLATFORM_SENDER_ID = '2d1cd6c3-5700-4af9-a271-d4863fdab20d';
// These two alerts are plain text. Only a persisted, incoming platform
// message may expose the account-only hide action in either Messenger view.
export function receivedCriticalAlert(message, own) {
    return !own && !message?.is_deleted && typeof message?.id === 'string' && UUID.test(message.id)
        && typeof message.sender_id === 'string' && message.sender_id.toLowerCase() === RELIABILITY_PLATFORM_SENDER_ID
        && ['critical_page', 'chip_dump_review'].includes(message.media_metadata?.kind)
        && !officialBugReportControls(message);
}

// A successful batch request can still have zero successful writes.
export function confirmedAlertHides(requested, result) {
    const confirmed = new Set(Array.isArray(result?.hiddenIds) ? result.hiddenIds : []);
    const hidden = new Set(requested.filter(id => confirmed.has(id)));
    if (!hidden.size) throw new Error('Could Not Delete Alerts');
    return hidden;
}

export const RELIABILITY_INCIDENT_KIND = 'reliability_incident';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ROUTED_BUG_RECORD_LINE = /\nRecord:\s+(?:live_help_tickets|user_feedback)\s+[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/i;
const ROUTED_BUG_RECORD_CAPTURE = /(?:^|\n)Record:\s+(live_help_tickets|user_feedback)\s+([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\b/i;
const ROUTED_BUG_QUEUE_LINE = /\nOpen Ticket Queue:\s+https:\/\/smarter\.poker(\/admin[^\s<]*)/;
const BUG_HEADER_FIELDS = {
    Subject: 'subject',
    Reference: 'reference',
    Reporter: 'reporter',
    Priority: 'priority',
    Page: 'page',
    Reported: 'reportedLabel',
};
const BUG_FOOTER_FIELDS = {
    'Open Ticket Queue': 'queueUrl',
    Record: 'recordLine',
    'Reporter Profile': 'profileUrl',
};
const BUG_DIAGNOSTIC_FIELDS = {
    Route: 'page',
    Viewport: 'viewport',
    Build: 'buildSha',
    Breadcrumbs: 'breadcrumbs',
    Screenshot: 'screenshotUrl',
};
const isObject = (value) => !!value && typeof value === 'object' && !Array.isArray(value);

export function isReliabilityIncidentId(value) {
    return typeof value === 'string' && UUID.test(value);
}

export function reliabilityIncidentHref(incidentId) {
    return isReliabilityIncidentId(incidentId) ? `/hub/reliability/incidents/${incidentId.toLowerCase()}` : null;
}

/**
 * The controls a message is entitled to, or null. Content text is never
 * consulted: a message that only says "AI AGENT NEEDED" gets nothing.
 */
export function reliabilityIncidentControls(message) {
    if (!isObject(message) || message.is_deleted) return null;
    const meta = message.media_metadata;
    if (!isObject(meta) || meta.kind !== RELIABILITY_INCIDENT_KIND) return null;
    if (typeof message.sender_id !== 'string' ||
        message.sender_id.toLowerCase() !== RELIABILITY_PLATFORM_SENDER_ID) return null;
    const incidentId = isReliabilityIncidentId(meta.incident_id) ? meta.incident_id.toLowerCase() : null;
    return { incidentId, href: reliabilityIncidentHref(incidentId) };
}

/**
 * Controls for a routed owner bug report delivered by fn_route_bug_report_to_owner
 * from the verified platform sender identity. Requires both the server-enforced
 * sender_id and the database-routed Record footer line so ordinary messages or
 * other senders can never trigger it.
 */
export function officialBugReportControls(message) {
    if (!isObject(message) || message.is_deleted) return null;
    if (typeof message.sender_id !== 'string' ||
        message.sender_id.toLowerCase() !== RELIABILITY_PLATFORM_SENDER_ID) return null;
    if (reliabilityIncidentControls(message)) return null;
    const content = typeof message.content === 'string' ? message.content
        : (typeof message.text === 'string' ? message.text : '');
    if (!ROUTED_BUG_RECORD_LINE.test(content)) return null;
    const queueMatch = content.match(ROUTED_BUG_QUEUE_LINE);
    return { queueHref: queueMatch ? queueMatch[1] : null };
}

const text = (value) => (typeof value === 'string' && value.trim() ? value : null);
const count = (value) => (typeof value === 'number' && Number.isFinite(value) ? value : null);

// The object fn_reliability_incident_for_owner returns, key for key. Only the
// fields its contract marks nullable are allowed to be absent.
export function normalizeReliabilityIncident(data) {
    if (!isObject(data) || !isReliabilityIncidentId(data.incident_id)) return null;
    return {
        id: data.incident_id,
        title: text(data.title),
        incidentClass: text(data.incident_class),
        alertName: text(data.alertname),
        source: text(data.source),
        environment: text(data.environment),
        severity: text(data.severity),
        status: text(data.status),
        resolutionState: text(data.resolution_state),
        closureBasis: text(data.closure_basis),
        escalationState: text(data.escalation_state),
        escalationReason: text(data.escalation_reason),
        occurrenceCount: count(data.occurrence_count),
        recurrenceCount: count(data.recurrence_count),
        scope: isObject(data.scope) ? data.scope : {},
        labels: isObject(data.labels) ? data.labels : {},
        firstObservedAt: text(data.first_observed_at),
        latestObservedAt: text(data.last_observed_at),
        lastFiringAt: text(data.last_firing_at),
        lastResolvedAt: text(data.last_resolved_at),
        engineRelease: text(data.engine_release),
        relatedIncidentId: isReliabilityIncidentId(data.related_incident_id) ? data.related_incident_id : null,
        events: (Array.isArray(data.events) ? data.events : []).filter(isObject).slice(0, 20).map((event) => ({
            kind: text(event.kind),
            fromStatus: text(event.from_status),
            toStatus: text(event.to_status),
            at: text(event.at),
            reason: text(event.reason),
        })),
        handoff: text(data.handoff),
    };
}

/**
 * One authorized read. Every outcome is a named state so the page never has
 * to guess from a missing field:
 *   ready            the caller may read this incident
 *   not_authorized   SQLSTATE 42501: the function answered "Not Authorized",
 *                    or the role has no EXECUTE on it
 *   function_missing the function is not installed (PGRST202 / 42883)
 *   not_found        an authorized caller and no such incident (SQL NULL)
 *   invalid_id       the id is not a uuid (22P02 if it ever reaches the cast)
 *   error            anything else, including a network failure
 */
export async function readReliabilityIncident(client, incidentId) {
    if (!isReliabilityIncidentId(incidentId)) return { state: 'invalid_id', incident: null };
    let data = null;
    let error = null;
    try {
        ({ data, error } = await client.rpc('fn_reliability_incident_for_owner', { p_incident_id: incidentId }));
    } catch (thrown) {
        error = thrown || { message: 'request failed' };
    }
    if (error) {
        const code = String(error.code || '');
        if (code === 'PGRST202' || code === '42883') return { state: 'function_missing', incident: null };
        if (code === '42501') return { state: 'not_authorized', incident: null };
        if (code === '22P02') return { state: 'invalid_id', incident: null };
        return { state: 'error', incident: null };
    }
    if (data === null || data === undefined) return { state: 'not_found', incident: null };
    const incident = normalizeReliabilityIncident(data);
    return incident ? { state: 'ready', incident } : { state: 'error', incident: null };
}

// Microtask-coalesced session cache + live triage overlay.
// Mounting N incident cards in one frame queues them into a single microtask
// wave: non-owner sessions run ONE probe RPC and short-circuit the remaining
// N-1 cards immediately (`N -> 1`), while owner sessions share one cached read
// per incidentId with bounded concurrency (max 4 in flight) and live listener
// fan-out when an incident is claimed or resolved.
const handoffReads = new Map();
const triageOverrides = new Map();
const incidentListeners = new Set();
let settledRefusal = null;
let batchQueue = [];
let batchScheduled = false;
let activeBatchWorkers = 0;
const MAX_CONCURRENT_INCIDENT_RPCS = 4;

function drainIncidentBatch() {
    batchScheduled = false;
    while (activeBatchWorkers < MAX_CONCURRENT_INCIDENT_RPCS && batchQueue.length > 0) {
        const item = batchQueue.shift();
        if (settledRefusal) {
            handoffReads.delete(item.key);
            item.resolve({ state: settledRefusal, incident: null });
            continue;
        }
        // Probe the very first unknown caller authorization before fanning out
        // remaining queued cards so unauthorized sessions perform 1 RPC total.
        const shouldGateUntilFirstSettles = activeBatchWorkers === 0 && handoffReads.size > 1 && batchQueue.length > 0 && !item.probed;
        activeBatchWorkers += 1;
        readReliabilityIncident(item.client, item.key).then((result) => {
            activeBatchWorkers = Math.max(0, activeBatchWorkers - 1);
            if (result.state === 'not_authorized' || result.state === 'function_missing') {
                settledRefusal = result.state;
                while (batchQueue.length > 0) {
                    const waiter = batchQueue.shift();
                    handoffReads.delete(waiter.key);
                    waiter.resolve({ state: settledRefusal, incident: null });
                }
            }
            if (result.state !== 'ready' && result.state !== 'not_found') {
                handoffReads.delete(item.key);
            }
            item.resolve(applyTriageOverlay(item.key, result));
            if (batchQueue.length > 0) drainIncidentBatch();
        });
        if (shouldGateUntilFirstSettles) break;
    }
}

function applyTriageOverlay(key, result) {
    const override = triageOverrides.get(key);
    if (!override || !isObject(result) || result.state !== 'ready' || !isObject(result.incident)) {
        return result;
    }
    return {
        ...result,
        incident: {
            ...result.incident,
            status: override.triageState,
            resolutionState: override.triageState === 'resolved' ? 'resolved' : result.incident.resolutionState,
            lastResolvedAt: override.triageState === 'resolved'
                ? (override.triagedAt || result.incident.lastResolvedAt)
                : result.incident.lastResolvedAt,
        },
    };
}

export function readReliabilityIncidentOnce(client, incidentId) {
    if (!isReliabilityIncidentId(incidentId)) return Promise.resolve({ state: 'invalid_id', incident: null });
    if (settledRefusal) return Promise.resolve({ state: settledRefusal, incident: null });
    const key = incidentId.toLowerCase();
    if (!handoffReads.has(key)) {
        const promise = new Promise((resolve) => {
            batchQueue.push({ client, key, resolve, probed: handoffReads.size > 0 && activeBatchWorkers > 0 });
            if (!batchScheduled) {
                batchScheduled = true;
                queueMicrotask(drainIncidentBatch);
            }
        });
        handoffReads.set(key, promise);
    }
    return handoffReads.get(key).then((res) => applyTriageOverlay(key, res));
}

export async function readReliabilityIncidentsBatch(client, incidentIds) {
    const unique = [...new Set((Array.isArray(incidentIds) ? incidentIds : [])
        .filter(isReliabilityIncidentId)
        .map((id) => id.toLowerCase()))];
    const entries = await Promise.all(unique.map(async (id) => [id, await readReliabilityIncidentOnce(client, id)]));
    return Object.fromEntries(entries);
}

export function subscribeReliabilityIncidentUpdates(listener) {
    if (typeof listener !== 'function') return () => {};
    incidentListeners.add(listener);
    return () => { incidentListeners.delete(listener); };
}

export function publishReliabilityIncidentTriage(incidentId, triageState, triagedAt = null) {
    if (!isReliabilityIncidentId(incidentId)) return;
    if (triageState !== 'claimed' && triageState !== 'resolved' && triageState !== 'open') return;
    const key = incidentId.toLowerCase();
    const stamp = triagedAt || new Date().toISOString();
    triageOverrides.set(key, { triageState, triagedAt: stamp });
    for (const listener of incidentListeners) {
        try { listener({ incidentId: key, triageState, triagedAt: stamp }); } catch { /* isolated listener */ }
    }
}

export function getReliabilityIncidentTriageOverride(incidentId) {
    if (!isReliabilityIncidentId(incidentId)) return null;
    return triageOverrides.get(incidentId.toLowerCase()) || null;
}

export function resetReliabilityIncidentReads() {
    handoffReads.clear();
    triageOverrides.clear();
    batchQueue = [];
    batchScheduled = false;
    activeBatchWorkers = 0;
    settledRefusal = null;
}

export const clearReliabilityIncidentClientCache = resetReliabilityIncidentReads;

/** The handoff from the authorized read when there is one, else the message. */
export function reliabilityHandoffText(result, messageContent) {
    const fromIncident = result?.state === 'ready' ? text(result.incident?.handoff) : null;
    return fromIncident || (typeof messageContent === 'string' ? messageContent : '');
}

const CHICAGO = { timeZone: 'America/Chicago', year: 'numeric', month: 'short', day: 'numeric',
    hour: 'numeric', minute: '2-digit', second: '2-digit', timeZoneName: 'short' };

export function formatChicagoTime(value) {
    if (!value) return 'Not Recorded';
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return 'Not Recorded';
    return new Intl.DateTimeFormat('en-US', CHICAGO).format(date);
}

// scope and labels are flat objects of string values.
export function reliabilityScopeEntries(scope) {
    if (!isObject(scope)) return [];
    return Object.keys(scope).sort().map((key) => [key, String(scope[key])]);
}

/**
 * A controller message split for display: its first line is the heading
 * ("AI AGENT NEEDED", "RELIABILITY CONTROLLER VALIDATION") shown beside the
 * time it was sent, and the rest is the body. The stored text is unchanged
 * and is still what Copy Agent Handoff falls back to.
 */
export function reliabilityMessageParts(content) {
    const value = typeof content === 'string' ? content : '';
    const lines = value.replace(/^\s*\n/, '').split('\n');
    const label = (lines[0] || '').trim().slice(0, 80) || 'AI AGENT NEEDED';
    const body = lines.slice(1).join('\n').replace(/^\n+/, '');
    return { label, body };
}

/**
 * Maps a resolved readReliabilityIncidentOnce result (plus optional owner
 * triage metadata stamped on social_messages.media_metadata) into an Open,
 * Claimed, or Resolved status badge. Returns null while loading or when
 * unauthorized unless verified platform message metadata already carries an
 * owner triage state.
 */
export function reliabilityIncidentBadge(result, messageMeta = null) {
    const meta = isObject(messageMeta) ? messageMeta : null;
    const metaTriage = typeof meta?.owner_triage_status === 'string'
        ? meta.owner_triage_status.trim().toLowerCase()
        : (meta?.resolved === true ? 'resolved' : '');
    const candidateIncidentId = isReliabilityIncidentId(meta?.incident_id)
        ? meta.incident_id
        : (isReliabilityIncidentId(result?.incident?.id) ? result.incident.id : null);
    const override = candidateIncidentId
        ? triageOverrides.get(candidateIncidentId.toLowerCase())
        : null;
    const effectiveTriage = override?.triageState || metaTriage;

    const hasReadyIncident = isObject(result) && result.state === 'ready' && isObject(result.incident);
    if (!hasReadyIncident) {
        if (effectiveTriage === 'resolved') {
            return { state: 'resolved', label: 'Resolved', resolvedAt: override?.triagedAt || meta?.owner_triaged_at || meta?.resolved_at || null };
        }
        if (effectiveTriage === 'claimed') {
            return { state: 'claimed', label: 'Claimed', resolvedAt: null };
        }
        return null;
    }

    const status = String(result.incident.status || '').trim().toLowerCase();
    const resolution = String(result.incident.resolutionState || '').trim().toLowerCase();
    if (effectiveTriage === 'resolved' || status === 'resolved' || status === 'closed' || resolution === 'resolved') {
        return {
            state: 'resolved',
            label: 'Resolved',
            resolvedAt: result.incident.lastResolvedAt || override?.triagedAt || meta?.owner_triaged_at || meta?.resolved_at || null,
        };
    }
    if (effectiveTriage === 'claimed' || ['claimed', 'acknowledged', 'in_progress', 'mitigating'].includes(status)) {
        return { state: 'claimed', label: 'Claimed', resolvedAt: null };
    }
    return { state: 'open', label: 'Open', resolvedAt: null };
}

function splitBugLine(line) {
    const at = line.indexOf(': ');
    if (at <= 0) return null;
    return [line.slice(0, at).trim(), line.slice(at + 2).trim()];
}

/**
 * Parses a verified Smarter.Poker Official routed bug report into structured
 * header, player description, diagnostics, and action links. Returns null for
 * any unverified sender or non-bug-report message.
 */
export function parseOfficialBugReport(message) {
    const controls = officialBugReportControls(message);
    if (!controls) return null;
    const raw = typeof message.content === 'string' ? message.content
        : (typeof message.text === 'string' ? message.text : '');
    const normalized = raw.replace(/\r\n/g, '\n');
    const lines = normalized.split('\n');
    const meta = isObject(message.media_metadata) ? message.media_metadata : {};
    const parsed = {
        kind: 'Bug Report',
        subject: '',
        reference: text(meta.reference) || '',
        reporter: '',
        priority: text(meta.priority) || '',
        page: '',
        reportedLabel: '',
        description: '',
        queueUrl: '',
        queueHref: controls.queueHref || null,
        profileUrl: '',
        recordLine: '',
        sourceTable: text(meta.source_table) || '',
        sourceId: isReliabilityIncidentId(meta.source_id) ? meta.source_id.toLowerCase() : '',
        reporterUserId: isReliabilityIncidentId(meta.reporter_user_id) ? meta.reporter_user_id.toLowerCase() : null,
        viewport: text(meta.viewport) || '',
        buildSha: text(meta.build_sha) || '',
        breadcrumbs: text(meta.breadcrumbs) || '',
        screenshotUrl: text(meta.screenshot_url) || '',
        resolved: meta.resolved === true,
    };

    let index = 0;
    const first = (lines[0] || '').trim();
    if (first && !splitBugLine(first)) {
        const bracket = first.match(/\[([^\]]+)\]\s*$/);
        if (bracket && !parsed.priority) parsed.priority = bracket[1].trim();
        parsed.kind = first.replace(/\s*\[[^\]]*\]\s*$/, '').trim() || 'Bug Report';
        index = 1;
    }
    for (; index < lines.length; index += 1) {
        const pair = splitBugLine(lines[index]);
        if (!pair || !(pair[0] in BUG_HEADER_FIELDS)) break;
        parsed[BUG_HEADER_FIELDS[pair[0]]] = pair[1];
    }
    let end = lines.length;
    while (end > index) {
        const line = lines[end - 1];
        if (!line.trim()) { end -= 1; continue; }
        const pair = splitBugLine(line);
        if (!pair || !(pair[0] in BUG_FOOTER_FIELDS)) break;
        const key = BUG_FOOTER_FIELDS[pair[0]];
        if (key === 'recordLine') {
            parsed.recordLine = pair[1];
        } else if (key && /^https:\/\/smarter\.poker\//.test(pair[1])) {
            parsed[key] = pair[1];
        }
        end -= 1;
    }
    // Extract optional trailing diagnostic lines (Route / Viewport / Build / Breadcrumbs / Screenshot)
    // appended at the bottom of the description block without losing user prose.
    while (end > index) {
        const line = lines[end - 1];
        if (!line.trim()) { end -= 1; continue; }
        const pair = splitBugLine(line);
        if (!pair || !(pair[0] in BUG_DIAGNOSTIC_FIELDS)) break;
        const diagKey = BUG_DIAGNOSTIC_FIELDS[pair[0]];
        if (diagKey === 'screenshotUrl') {
            if (/^(?:https:\/\/|messenger_media\/[0-9a-f-]{36}\/)/i.test(pair[1])) parsed.screenshotUrl = pair[1];
            else break;
        } else if (!parsed[diagKey]) {
            parsed[diagKey] = pair[1];
        }
        end -= 1;
    }
    const recordMatch = normalized.match(ROUTED_BUG_RECORD_CAPTURE);
    if (recordMatch) {
        if (!parsed.sourceTable) parsed.sourceTable = recordMatch[1].toLowerCase();
        if (!parsed.sourceId) parsed.sourceId = recordMatch[2].toLowerCase();
    }
    if (!/^(?:https:\/\/|messenger_media\/[0-9a-f-]{36}\/)/i.test(parsed.screenshotUrl || '')) {
        parsed.screenshotUrl = '';
    }
    parsed.description = lines.slice(index, end).join('\n').trim();
    if (!parsed.subject) parsed.subject = 'No Subject';
    if (parsed.priority === 'Not Provided') parsed.priority = '';
    if (parsed.page === 'Not Provided') parsed.page = '';
    return parsed;
}

export function normalizeOfficialBugBurstPage(rawPage) {
    if (typeof rawPage !== 'string') return '';
    const trimmed = rawPage.trim();
    if (!trimmed || trimmed === 'Not Provided' || trimmed === 'unknown') return '';
    const withoutOrigin = trimmed.replace(/^https?:\/\/(?:www\.)?smarter\.poker(?=\/)/i, '');
    const pathOnly = withoutOrigin.split(/[?#]/)[0].trim().replace(/\/+$/, '');
    if (!pathOnly) return '/';
    const prefixed = pathOnly.startsWith('/') ? pathOnly.toLowerCase() : `/${pathOnly.toLowerCase()}`;
    return prefixed.replace(
        /\/(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|\d+)(?=\/|$)/gi,
        '/:id'
    );
}

/**
 * Maps a reported route path to likely owning repository source files and
 * automated test suites so AI coding agents can jump straight to the owner.
 */
export function resolveBugReportCodeTargets(rawPage, isClubArena = false) {
    const route = normalizeOfficialBugBurstPage(rawPage);
    if (isClubArena || route.startsWith('/hub/club-arena')) {
        const sub = route.replace(/^\/hub\/club-arena/, '') || '/';
        if (sub.startsWith('/table')) {
            return {
                files: ['src/pages/TablePage.tsx', 'src/components/table/'],
                tests: ['tests/unit/messengerDock.test.ts'],
            };
        }
        if (sub.startsWith('/tournaments')) {
            return {
                files: ['src/pages/TournamentDetailsPage.tsx', 'src/services/TournamentService.ts'],
                tests: ['tests/unit/'],
            };
        }
        if (/^\/(?:cashier|wallet)|\/(?:cashier|financials|agent-dashboard|settlement)/.test(sub)) {
            return {
                files: ['src/pages/CashierPage.tsx', 'src/services/WalletService.ts'],
                tests: ['tests/unit/messengerChips.test.tsx'],
            };
        }
        if (sub.startsWith('/messages') || sub.includes('messenger')) {
            return {
                files: ['src/components/messenger/dock/MessengerChat.jsx', 'src/components/messenger/dock/MessengerDock.jsx'],
                tests: ['tests/unit/messengerDock.test.ts'],
            };
        }
        return {
            files: ['src/App.tsx', 'src/components/support/FeedbackForm.tsx'],
            tests: ['tests/unit/supportTrustWorkspace.test.tsx', 'tests/unit/messengerDock.test.ts'],
        };
    }

    if (route.startsWith('/hub/messenger')) {
        return {
            files: ['pages/hub/messenger.js', 'src/components/messenger/MessageBubble.js', 'src/lib/bugReportInbox.mjs'],
            tests: ['__tests__/messenger-mobile-official-readability.law.test.mjs', '__tests__/messenger-bug-report-owner-inbox.test.mjs'],
        };
    }
    if (route.startsWith('/hub/reliability/incidents')) {
        return {
            files: ['pages/hub/reliability/incidents/[id].js', 'src/components/reliability/ReliabilityIncidentView.jsx'],
            tests: ['__tests__/messenger-reliability-incident-controls.test.mjs'],
        };
    }
    if (route.startsWith('/hub/poker-near-me') || route.startsWith('/hub/venues')) {
        return {
            files: ['pages/hub/poker-near-me/index.js', 'src/components/poker-near-me/'],
            tests: ['__tests__/wh-phase5-notifications-and-routing.law.test.mjs'],
        };
    }
    if (route.startsWith('/hub/training') || route.startsWith('/hub/academy')) {
        return {
            files: ['pages/hub/training/index.js', 'src/components/training/'],
            tests: ['__tests__/academy-bundle-budget.test.mjs'],
        };
    }
    if (route.startsWith('/hub/notifications')) {
        return {
            files: ['src/components/notifications/HubNotificationsFeed.jsx', 'src/lib/notificationRoute.js'],
            tests: ['__tests__/wh-phase5-notifications-and-routing.law.test.mjs'],
        };
    }
    if (route.startsWith('/hub/social-media') || route.startsWith('/hub/reels') || route.startsWith('/hub/lives')) {
        return {
            files: ['pages/hub/social-media/index.js', 'src/components/social/'],
            tests: ['__tests__/wh-phase5-notifications-and-routing.law.test.mjs'],
        };
    }
    if (route.startsWith('/hub/diamond-store')) {
        return {
            files: ['pages/hub/diamond-store.js', 'src/components/store/'],
            tests: ['__tests__/messenger-mobile-official-readability.law.test.mjs'],
        };
    }
    if (route.startsWith('/admin')) {
        return {
            files: ['pages/admin.js', 'src/lib/bugReportInbox.mjs'],
            tests: ['__tests__/messenger-bug-report-owner-inbox.test.mjs'],
        };
    }
    return {
        files: ['src/components/ui/ReportBugWidget.jsx', 'src/lib/bugReportInbox.mjs'],
        tests: ['__tests__/messenger-bug-report-owner-inbox.test.mjs'],
    };
}

/**
 * Formats a paste-ready autonomous AI engineering brief from a verified routed
 * Smarter.Poker Official bug report. Contains zero em dashes.
 */
export function formatBugReportHandoff(message) {
    const parsed = parseOfficialBugReport(message);
    if (!parsed) {
        return typeof message?.content === 'string' ? message.content : '';
    }
    const isClubArena = parsed.sourceTable === 'user_feedback'
        || /^CA-/i.test(parsed.reference || '')
        || /club[- ]arena/i.test(parsed.page || '');
    const owningRepo = isClubArena
        ? 'Smarter-Poker-Club-Arena (check Smarter-Poker-World-Hub if /hub/club-arena shell)'
        : 'Smarter-Poker-World-Hub';
    const targets = resolveBugReportCodeTargets(parsed.page, isClubArena);
    const out = [
        'SMARTER.POKER BUG REPORT AI HANDOFF',
        `Kind: ${parsed.kind}`,
        `Reference: ${parsed.reference || 'Unassigned'}`,
        `Subject: ${parsed.subject}`,
        `Priority: ${parsed.priority ? parsed.priority.toUpperCase() : 'MEDIUM'}`,
        `Owning Repository: ${owningRepo}`,
        `Page Route: ${parsed.page || 'Not Provided'}`,
    ];
    if (targets.files.length > 0) out.push(`Likely Source Files: ${targets.files.join(', ')}`);
    if (targets.tests.length > 0) out.push(`Suggested Verification Suites: ${targets.tests.join(', ')}`);
    if (parsed.buildSha) out.push(`Client Build: ${parsed.buildSha}`);
    if (parsed.viewport) out.push(`Client Viewport: ${parsed.viewport}`);
    if (parsed.breadcrumbs) out.push(`Client Breadcrumbs: ${parsed.breadcrumbs}`);
    if (parsed.reporter) out.push(`Reporter: ${parsed.reporter}`);
    if (parsed.reporterUserId) out.push(`Reporter User ID: ${parsed.reporterUserId}`);
    if (parsed.reportedLabel) out.push(`Reported At: ${parsed.reportedLabel}`);
    if (parsed.sourceTable && parsed.sourceId) out.push(`Database Record: ${parsed.sourceTable} ${parsed.sourceId}`);
    if (parsed.screenshotUrl) out.push(`Screenshot URL: ${parsed.screenshotUrl}`);
    if (parsed.profileUrl) out.push(`Reporter Profile: ${parsed.profileUrl}`);
    out.push(
        '',
        'Player Report:',
        parsed.description || 'No Description Provided',
        '',
        'Required Action:',
        '1. Trace the root cause at the authoritative producer, storage, and consumer.',
        '2. Implement a 100% hard-coded source fix with regression tests in required CI.',
        '3. Deploy and verify live in production before marking resolved.',
    );
    return out.join('\n');
}

/**
 * Compiles multiple open official incidents and bug reports into a single
 * deduplicated multi-issue swarm brief for parallel agent execution.
 * Contains zero em dashes.
 */
export function formatBatchOfficialHandoff(messages, incidentResultsById = {}) {
    const list = Array.isArray(messages) ? messages.filter(Boolean) : [];
    if (list.length === 0) return '';
    const seenKeys = new Set();
    const sections = [];

    for (const msg of list) {
        const inc = reliabilityIncidentControls(msg);
        if (inc) {
            const dedupeKey = inc.incidentId ? `incident:${inc.incidentId}` : `msg:${msg.id}`;
            if (seenKeys.has(dedupeKey)) continue;
            seenKeys.add(dedupeKey);
            const result = inc.incidentId && isObject(incidentResultsById) ? incidentResultsById[inc.incidentId] : null;
            const parts = reliabilityMessageParts(msg.content || msg.text || '');
            const title = result?.incident?.title || result?.incident?.alertName || parts.label;
            const severity = (result?.incident?.severity || 'critical').toUpperCase();
            const handoffBody = reliabilityHandoffText(result, msg.content || msg.text || '');
            sections.push([
                `### Issue ${sections.length + 1}: [INCIDENT / ${severity}] ${title}`,
                ...(inc.incidentId ? [`Incident ID: ${inc.incidentId}`] : []),
                handoffBody.trim(),
            ].join('\n'));
            continue;
        }
        const bug = parseOfficialBugReport(msg);
        if (bug) {
            const dedupeKey = bug.sourceTable && bug.sourceId
                ? `bug:${bug.sourceTable}:${bug.sourceId}`
                : `msg:${msg.id}`;
            if (seenKeys.has(dedupeKey)) continue;
            seenKeys.add(dedupeKey);
            const isClubArena = bug.sourceTable === 'user_feedback'
                || /^CA-/i.test(bug.reference || '')
                || /club[- ]arena/i.test(bug.page || '');
            const targets = resolveBugReportCodeTargets(bug.page, isClubArena);
            sections.push([
                `### Issue ${sections.length + 1}: [${bug.kind.toUpperCase()} / ${(bug.priority || 'MEDIUM').toUpperCase()}] ${bug.subject}`,
                `Reference: ${bug.reference || 'Unassigned'}`,
                `Owning Repository: ${isClubArena ? 'Smarter-Poker-Club-Arena' : 'Smarter-Poker-World-Hub'}`,
                `Page Route: ${bug.page || 'Not Provided'}`,
                ...(targets.files.length ? [`Likely Source Files: ${targets.files.join(', ')}`] : []),
                ...(targets.tests.length ? [`Suggested Verification Suites: ${targets.tests.join(', ')}`] : []),
                ...(bug.sourceTable && bug.sourceId ? [`Database Record: ${bug.sourceTable} ${bug.sourceId}`] : []),
                ...(bug.buildSha ? [`Client Build: ${bug.buildSha}`] : []),
                ...(bug.viewport ? [`Client Viewport: ${bug.viewport}`] : []),
                ...(bug.breadcrumbs ? [`Client Breadcrumbs: ${bug.breadcrumbs}`] : []),
                `Player Report: ${bug.description || 'No Description Provided'}`,
            ].join('\n'));
            continue;
        }
        const raw = typeof msg.content === 'string' ? msg.content.trim() : '';
        if (raw) {
            const dedupeKey = `raw:${msg.id || sections.length}`;
            if (seenKeys.has(dedupeKey)) continue;
            seenKeys.add(dedupeKey);
            sections.push([
                `### Issue ${sections.length + 1}: [SYSTEM ALERT]`,
                raw,
            ].join('\n'));
        }
    }

    if (sections.length === 0) return '';
    return [
        'SMARTER.POKER MULTI-ISSUE AI SWARM BRIEF',
        `Open Items: ${sections.length}`,
        '',
        sections.join('\n\n'),
        '',
        'Execution Requirements:',
        '1. Partition independent World Hub and Club Arena fixes cleanly without overlapping file edits.',
        '2. Hard-code permanent root-cause fixes with required CI regression tests (no hot fixes or runtime band-aids).',
        '3. Push, pass all required checks, complete protected squash merges, and verify live in production.',
    ].join('\n');
}

/**
 * Classifies a message inside the Smarter.Poker Official thread for quick
 * mobile filtering: 'incident' | 'bug_report' | 'help_ticket' | 'system'.
 */
export function classifyOfficialThreadMessage(message) {
    if (!isObject(message)) return 'system';
    if (reliabilityIncidentControls(message)) return 'incident';
    const content = typeof message.content === 'string' ? message.content
        : (typeof message.text === 'string' ? message.text : '');
    if (/^(?:AI AGENT NEEDED|CRITICAL ALERT|RELIABILITY CONTROLLER)\b/i.test(content.trim())) {
        return 'incident';
    }
    const bug = parseOfficialBugReport(message);
    if (bug) {
        return /^bug report$/i.test(bug.kind) || /^BUG-/i.test(bug.reference) ? 'bug_report' : 'help_ticket';
    }
    return 'system';
}

/**
 * Groups consecutive reliability_incident messages sharing the same incident_id
 * AND consecutive routed bug reports sharing the same normalized page route so
 * both alert storms and bug bursts collapse cleanly behind the newest entry.
 */
export function groupOfficialAlertStorms(messages) {
    const list = Array.isArray(messages) ? messages : [];
    const groups = [];
    for (const msg of list) {
        if (!msg) continue;
        const controls = reliabilityIncidentControls(msg);
        const incidentId = controls?.incidentId || null;
        const parsedBug = !controls ? parseOfficialBugReport(msg) : null;
        const bugBurstPage = parsedBug ? normalizeOfficialBugBurstPage(parsedBug.page) : '';
        const prev = groups.length > 0 ? groups[groups.length - 1] : null;
        if (incidentId && prev && prev.incidentId === incidentId) {
            prev.earlier.push(prev.latest);
            prev.latest = msg;
        } else if (!incidentId && bugBurstPage && prev && !prev.incidentId && prev.bugBurstPage === bugBurstPage) {
            prev.earlier.push(prev.latest);
            prev.latest = msg;
        } else {
            groups.push({
                latest: msg,
                earlier: [],
                incidentId,
                bugBurstPage: bugBurstPage || null,
                groupKind: incidentId ? 'incident' : (bugBurstPage ? 'bug_burst' : 'single'),
            });
        }
    }
    return groups;
}
