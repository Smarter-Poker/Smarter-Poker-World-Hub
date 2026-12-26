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
    Viewport: 'viewport',
    Build: 'buildSha',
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

// One read per incident per page session, shared by every message that names
// it. A refusal or a missing function is the same answer for every incident,
// so it is asked once. A transient failure is not kept.
const handoffReads = new Map();
let settledRefusal = null;

export function readReliabilityIncidentOnce(client, incidentId) {
    if (!isReliabilityIncidentId(incidentId)) return Promise.resolve({ state: 'invalid_id', incident: null });
    if (settledRefusal) return Promise.resolve({ state: settledRefusal, incident: null });
    const key = incidentId.toLowerCase();
    if (!handoffReads.has(key)) {
        handoffReads.set(key, readReliabilityIncident(client, key).then((result) => {
            if (result.state === 'not_authorized' || result.state === 'function_missing') settledRefusal = result.state;
            if (result.state !== 'ready' && result.state !== 'not_found') handoffReads.delete(key);
            return result;
        }));
    }
    return handoffReads.get(key);
}

export function resetReliabilityIncidentReads() {
    handoffReads.clear();
    settledRefusal = null;
}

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
 * Maps a resolved readReliabilityIncidentOnce result into an Open, Claimed, or
 * Resolved status badge. Returns null while loading or when unauthorized so SSR
 * and non-owner readers render unchanged.
 */
export function reliabilityIncidentBadge(result) {
    if (!isObject(result) || result.state !== 'ready' || !isObject(result.incident)) return null;
    const status = String(result.incident.status || '').trim().toLowerCase();
    const resolution = String(result.incident.resolutionState || '').trim().toLowerCase();
    if (status === 'resolved' || status === 'closed' || resolution === 'resolved') {
        return { state: 'resolved', label: 'Resolved', resolvedAt: result.incident.lastResolvedAt || null };
    }
    if (['claimed', 'acknowledged', 'in_progress', 'mitigating'].includes(status)) {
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
    // Extract optional trailing diagnostic lines (Viewport / Build / Screenshot)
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
        } else {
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
        ? 'Smarter-Poker-Club-Arena (check Smarter-Poker-World-Hub if /hub/club-arena shell or API)'
        : 'Smarter-Poker-World-Hub';
    const out = [
        'SMARTER.POKER BUG REPORT AI HANDOFF',
        `Kind: ${parsed.kind}`,
        `Reference: ${parsed.reference || 'Unassigned'}`,
        `Subject: ${parsed.subject}`,
        `Priority: ${parsed.priority ? parsed.priority.toUpperCase() : 'MEDIUM'}`,
        `Owning Repository: ${owningRepo}`,
        `Page Route: ${parsed.page || 'Not Provided'}`,
    ];
    if (parsed.buildSha) out.push(`Client Build: ${parsed.buildSha}`);
    if (parsed.viewport) out.push(`Client Viewport: ${parsed.viewport}`);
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
 * Groups consecutive reliability_incident messages that share the exact same
 * incident_id into { latest, earlier, incidentId } so alert storms collapse
 * older duplicates cleanly behind the latest occurrence.
 */
export function groupOfficialAlertStorms(messages) {
    const list = Array.isArray(messages) ? messages : [];
    const groups = [];
    for (const msg of list) {
        if (!msg) continue;
        const controls = reliabilityIncidentControls(msg);
        const incidentId = controls?.incidentId || null;
        const prev = groups.length > 0 ? groups[groups.length - 1] : null;
        if (incidentId && prev && prev.incidentId === incidentId) {
            prev.earlier.push(prev.latest);
            prev.latest = msg;
        } else {
            groups.push({ latest: msg, earlier: [], incidentId });
        }
    }
    return groups;
}
