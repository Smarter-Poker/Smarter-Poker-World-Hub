// Owner inbox for the Messenger "Report A Bug" widget and Smarter.Poker Official triage actions.
//
// Every bug report is delivered once, in the database, to one configured
// recipient (public.bug_report_routing) as a Messenger message with a receipt
// in public.bug_report_deliveries. This module reads and triages that inbox for
// the configured recipient and for nobody else.
//
// Access rule: the recipient is whoever the routing row names. It is resolved
// here, on the server, with the service identity, and compared with the
// caller's verified JWT subject. No account id lives in the client, and a
// caller that is not the recipient receives no report data at all.
//
// Read state is per report: a report is unread until public.social_message_reads
// holds a row for its message and the recipient. Opening one report writes
// that one row, so older unopened reports stay unread, and the state lives in
// the database, so it survives a refresh. Reading the report conversation in
// Messenger writes the same rows through its own route.
//
// "Not the recipient" and "could not tell" are different answers. owner:false
// is returned only after the routing row was read successfully and names
// someone else. Every failed read, a missing table included, is an error.

import { selectInBatches } from './inBatches.mjs';

const MAX_REPORTS = 100;
const HEADER_FIELDS = {
    'Subject': 'subject',
    'Reference': 'reference',
    'Reporter': 'reporter',
    'Priority': 'priority',
    'Page': 'page',
    'Reported': 'reportedLabel',
};
const FOOTER_FIELDS = {
    'Open Ticket Queue': 'queueUrl',
    'Record': null,
    'Reporter Profile': 'profileUrl',
};
const DIAGNOSTIC_FIELDS = {
    'Route': 'page',
    'Viewport': 'viewport',
    'Build': 'buildSha',
    'Breadcrumbs': 'breadcrumbs',
    'Screenshot': 'screenshotUrl',
};

export class BugReportInboxError extends Error {
    constructor(step, cause, status = 503) {
        super(`Bug Report Inbox Unavailable (${step}${cause?.code ? `, ${cause.code}` : ''})`);
        this.name = 'BugReportInboxError';
        this.step = step;
        this.status = status;
        this.code = cause?.code || null;
    }
}

function splitField(line) {
    const at = line.indexOf(': ');
    if (at <= 0) return null;
    return [line.slice(0, at), line.slice(at + 2).trim()];
}

function isResolvedStatusValue(statusValue) {
    const normalized = typeof statusValue === 'string' ? statusValue.trim().toLowerCase() : '';
    return normalized === 'resolved' || normalized === 'closed';
}

// The routed message is plain text written by fn_route_bug_report_to_owner:
// a kind line, labelled header lines, a blank line, the reporter's words,
// optional diagnostic lines, a blank line and labelled footer lines. Anything
// unrecognised stays in the description so nothing the reporter wrote is ever dropped.
export function parseBugReportContent(content) {
    const text = String(content || '').replace(/\r\n/g, '\n');
    const lines = text.split('\n');
    const parsed = {
        kind: 'Bug Report', subject: '', reference: '', reporter: '', priority: '',
        page: '', reportedLabel: '', description: '', queueUrl: '', profileUrl: '',
        viewport: '', buildSha: '', breadcrumbs: '', screenshotUrl: '',
    };
    let index = 0;
    const first = (lines[0] || '').trim();
    if (first && !splitField(first)) {
        parsed.kind = first.replace(/\s*\[[^\]]*\]\s*$/, '') || 'Bug Report';
        index = 1;
    }
    for (; index < lines.length; index++) {
        const field = splitField(lines[index]);
        if (!field || !(field[0] in HEADER_FIELDS)) break;
        parsed[HEADER_FIELDS[field[0]]] = field[1];
    }
    let end = lines.length;
    while (end > index) {
        const line = lines[end - 1];
        if (!line.trim()) { end--; continue; }
        const field = splitField(line);
        if (!field || !(field[0] in FOOTER_FIELDS)) break;
        const key = FOOTER_FIELDS[field[0]];
        if (key && /^https:\/\/smarter\.poker\//.test(field[1])) parsed[key] = field[1];
        end--;
    }
    while (end > index) {
        const line = lines[end - 1];
        if (!line.trim()) { end--; continue; }
        const field = splitField(line);
        if (!field || !(field[0] in DIAGNOSTIC_FIELDS)) break;
        const diagKey = DIAGNOSTIC_FIELDS[field[0]];
        if (diagKey === 'screenshotUrl') {
            if (/^(?:https:\/\/|messenger_media\/)/i.test(field[1])) parsed.screenshotUrl = field[1];
            else break;
        } else if (!parsed[diagKey]) {
            parsed[diagKey] = field[1];
        }
        end--;
    }
    parsed.description = lines.slice(index, end).join('\n').trim();
    if (!parsed.subject) parsed.subject = 'No Subject';
    if (parsed.priority === 'Not Provided') parsed.priority = '';
    if (parsed.page === 'Not Provided') parsed.page = '';
    return parsed;
}

// Resolves whether the caller is the configured recipient. Throws when that
// cannot be established; never answers "not the recipient" on a failed read.
async function readRouting(db, userId) {
    const { data, error } = await db
        .from('bug_report_routing')
        .select('recipient_user_id, sender_user_id, conversation_id')
        .eq('id', true)
        .maybeSingle();
    if (error) throw new BugReportInboxError('routing', error);
    if (!data?.recipient_user_id) throw new BugReportInboxError('routing-not-configured');
    return data.recipient_user_id === userId ? data : null;
}

async function readDeliveries(db, userId) {
    const { data, error } = await db
        .from('bug_report_deliveries')
        .select('id, source_table, source_id, reference, conversation_id, message_id, delivered_at')
        .eq('status', 'delivered')
        .eq('recipient_user_id', userId)
        .order('delivered_at', { ascending: false })
        .limit(MAX_REPORTS);
    if (error) throw new BugReportInboxError('deliveries', error);
    return (data || []).filter(row => row.message_id && row.conversation_id);
}

async function readMessageIdsRead(db, userId, messageIds) {
    const { data, error } = await selectInBatches(messageIds, batch => db.from('social_message_reads')
        .select('message_id')
        .eq('user_id', userId)
        .in('message_id', batch));
    if (error) throw new BugReportInboxError('read-state', error);
    return new Set(data.map(row => row.message_id));
}

async function readSourceRowMap(db, targets) {
    const liveTicketIds = [];
    const feedbackIds = [];
    for (const target of targets) {
        if (!target?.sourceTable || !target?.sourceId || !UUID.test(String(target.sourceId))) continue;
        if (target.sourceTable === 'live_help_tickets') liveTicketIds.push(target.sourceId);
        else if (target.sourceTable === 'user_feedback') feedbackIds.push(target.sourceId);
    }
    const byKey = new Map();
    const [ticketsOutcome, feedbackOutcome] = await Promise.all([
        liveTicketIds.length > 0
            ? selectInBatches([...new Set(liveTicketIds)], batch => db.from('live_help_tickets')
                .select('id, status, user_id')
                .in('id', batch)).catch(() => ({ data: [], error: null }))
            : Promise.resolve({ data: [], error: null }),
        feedbackIds.length > 0
            ? selectInBatches([...new Set(feedbackIds)], batch => db.from('user_feedback')
                .select('id, status, user_id, screenshot_url')
                .in('id', batch)).catch(() => ({ data: [], error: null }))
            : Promise.resolve({ data: [], error: null }),
    ]);
    for (const row of ticketsOutcome.data || []) {
        if (row?.id) byKey.set(`live_help_tickets:${String(row.id).toLowerCase()}`, row);
    }
    for (const row of feedbackOutcome.data || []) {
        if (row?.id) byKey.set(`user_feedback:${String(row.id).toLowerCase()}`, row);
    }
    return byKey;
}

/**
 * @returns {{ owner: false } | { owner: true, conversationId: string|null,
 *   unreadCount: number, reports: object[] }}
 */
export async function getBugReportInbox(db, userId) {
    const routing = await readRouting(db, userId);
    if (!routing) return { owner: false };

    const rows = await readDeliveries(db, userId);
    if (!rows.length) {
        return { owner: true, conversationId: routing.conversation_id || null, unreadCount: 0, reports: [] };
    }

    const messageIds = rows.map(row => row.message_id);
    const [messagesResult, readIds, sourceRows] = await Promise.all([
        selectInBatches(messageIds, batch => db.from('social_messages')
            .select('id, conversation_id, content, created_at, is_deleted, media_metadata')
            .in('id', batch)),
        readMessageIdsRead(db, userId, messageIds),
        readSourceRowMap(db, rows.map(row => ({ sourceTable: row.source_table, sourceId: row.source_id }))),
    ]);
    if (messagesResult.error) throw new BugReportInboxError('messages', messagesResult.error);
    const messages = new Map(messagesResult.data.map(message => [message.id, message]));

    const reports = [];
    for (const row of rows) {
        const message = messages.get(row.message_id);
        if (!message || message.is_deleted || message.conversation_id !== row.conversation_id) continue;
        const parsed = parseBugReportContent(message.content);
        const meta = message.media_metadata && typeof message.media_metadata === 'object' ? message.media_metadata : {};
        const sourceKey = row.source_table && row.source_id
            ? `${row.source_table}:${String(row.source_id).toLowerCase()}`
            : '';
        const sourceRow = sourceKey ? sourceRows.get(sourceKey) : null;
        const resolved = meta.resolved === true || isResolvedStatusValue(sourceRow?.status);
        const reporterCandidate = meta.reporter_user_id || sourceRow?.user_id || null;
        const reporterUserId = typeof reporterCandidate === 'string' && UUID.test(reporterCandidate)
            ? reporterCandidate.toLowerCase()
            : null;
        const screenshotCandidate = meta.screenshot_url || parsed.screenshotUrl || sourceRow?.screenshot_url || '';
        const screenshotUrl = typeof screenshotCandidate === 'string' && /^(?:https:\/\/|messenger_media\/)/i.test(screenshotCandidate)
            ? screenshotCandidate
            : '';
        reports.push({
            id: row.id,
            messageId: message.id,
            conversationId: row.conversation_id,
            source: row.source_table === 'user_feedback' ? 'Club Arena' : 'Smarter.Poker',
            sourceTable: row.source_table || '',
            sourceId: row.source_id || '',
            sourceStatus: typeof sourceRow?.status === 'string' ? sourceRow.status : (resolved ? 'resolved' : 'open'),
            reference: row.reference || parsed.reference,
            kind: parsed.kind,
            subject: parsed.subject,
            reporter: parsed.reporter,
            reporterUserId,
            priority: parsed.priority,
            page: parsed.page,
            description: parsed.description,
            viewport: typeof meta.viewport === 'string' && meta.viewport ? meta.viewport : parsed.viewport,
            buildSha: typeof meta.build_sha === 'string' && meta.build_sha ? meta.build_sha : parsed.buildSha,
            breadcrumbs: typeof meta.breadcrumbs === 'string' && meta.breadcrumbs ? meta.breadcrumbs : parsed.breadcrumbs,
            screenshotUrl,
            queueUrl: parsed.queueUrl,
            profileUrl: parsed.profileUrl,
            rawContent: message.content,
            reportedAt: message.created_at,
            unread: !readIds.has(message.id),
            resolved,
        });
    }
    reports.sort((a, b) => String(b.reportedAt).localeCompare(String(a.reportedAt)));
    return {
        owner: true,
        conversationId: routing.conversation_id || reports[0]?.conversationId || null,
        unreadCount: reports.filter(report => report.unread).length,
        reports,
    };
}

/**
 * Batch-reads authoritative ticket statuses from live_help_tickets and
 * user_feedback so tickets resolved in /admin synchronize back to Messenger
 * and floating docks without manual double-entry.
 */
export async function getBugTicketStatuses(db, userId, rawTargets = []) {
    const routing = await readRouting(db, userId);
    if (!routing) return { owner: false };
    const validTargets = [];
    for (const item of Array.isArray(rawTargets) ? rawTargets.slice(0, MAX_REPORTS) : []) {
        if (!item || typeof item !== 'object') continue;
        if (!ALLOWED_BUG_SOURCES.has(item.sourceTable) || typeof item.sourceId !== 'string' || !UUID.test(item.sourceId)) continue;
        validTargets.push({ sourceTable: item.sourceTable, sourceId: item.sourceId.toLowerCase() });
    }
    const sourceRows = await readSourceRowMap(db, validTargets);
    const statuses = {};
    for (const target of validTargets) {
        const key = `${target.sourceTable}:${target.sourceId}`;
        const row = sourceRows.get(key);
        if (!row) continue;
        statuses[key] = {
            status: typeof row.status === 'string' ? row.status : 'open',
            resolved: isResolvedStatusValue(row.status),
        };
    }
    return { owner: true, statuses };
}

/**
 * Marks one report (reportId) or every delivered report (reportId null) read
 * for the recipient. Only the recipient's own delivered reports can be marked.
 * @returns {{ owner: false } | { owner: true, marked: number }}
 */
export async function markBugReportsRead(db, userId, reportId = null) {
    const routing = await readRouting(db, userId);
    if (!routing) return { owner: false };
    let rows = await readDeliveries(db, userId);
    if (reportId !== null) {
        rows = rows.filter(row => row.id === reportId);
        if (!rows.length) throw new BugReportInboxError('report-not-found', null, 404);
    }
    if (!rows.length) return { owner: true, marked: 0 };
    const readAt = new Date().toISOString();
    const { error } = await db.from('social_message_reads').upsert(
        rows.map(row => ({ message_id: row.message_id, user_id: userId, read_at: readAt })),
        { onConflict: 'message_id,user_id', ignoreDuplicates: true },
    );
    if (error) throw new BugReportInboxError('mark-read', error);
    return { owner: true, marked: rows.length };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ALLOWED_BUG_SOURCES = new Set(['live_help_tickets', 'user_feedback']);
const ALLOWED_INCIDENT_TRIAGE_STATES = new Set(['claimed', 'resolved']);

/**
 * Marks a delivered bug report resolved in its authoritative source table
 * (live_help_tickets or user_feedback), stamps resolved state on its routed
 * Messenger message metadata, marks the message read for the owner, and
 * optionally sends a resolution confirmation notice to the reporter.
 */
export async function resolveBugReport(db, userId, {
    reportId = null,
    sourceTable = null,
    sourceId = null,
    notifyReporter = false,
} = {}) {
    const routing = await readRouting(db, userId);
    if (!routing) return { owner: false };
    const rows = await readDeliveries(db, userId);
    const target = rows.find((row) => {
        if (reportId && row.id === reportId) return true;
        if (sourceTable && sourceId && row.source_table === sourceTable && String(row.source_id || '').toLowerCase() === sourceId.toLowerCase()) {
            return true;
        }
        return false;
    });
    if (!target) throw new BugReportInboxError('report-not-found', null, 404);
    const resolvedTable = target.source_table;
    const resolvedSourceId = target.source_id || sourceId;
    if (!ALLOWED_BUG_SOURCES.has(resolvedTable) || !resolvedSourceId || !UUID.test(String(resolvedSourceId))) {
        throw new BugReportInboxError('invalid-source', null, 400);
    }
    const now = new Date().toISOString();
    const patch = resolvedTable === 'live_help_tickets'
        ? { status: 'resolved', updated_at: now, resolved_at: now }
        : { status: 'resolved' };
    const { error: sourceErr } = await db
        .from(resolvedTable)
        .update(patch)
        .eq('id', resolvedSourceId);
    if (sourceErr) throw new BugReportInboxError('resolve-source', sourceErr);

    const { data: msgRow, error: msgReadErr } = await db
        .from('social_messages')
        .select('id, media_metadata')
        .eq('id', target.message_id)
        .maybeSingle();
    if (msgReadErr) throw new BugReportInboxError('resolve-message-read', msgReadErr);
    const existingMeta = msgRow?.media_metadata && typeof msgRow.media_metadata === 'object' ? msgRow.media_metadata : {};
    const nextMeta = {
        ...existingMeta,
        resolved: true,
        resolved_at: now,
    };
    const { error: msgUpdateErr } = await db
        .from('social_messages')
        .update({ media_metadata: nextMeta })
        .eq('id', target.message_id);
    if (msgUpdateErr) throw new BugReportInboxError('resolve-message-write', msgUpdateErr);

    const { error: readErr } = await db.from('social_message_reads').upsert(
        [{ message_id: target.message_id, user_id: userId, read_at: now }],
        { onConflict: 'message_id,user_id', ignoreDuplicates: true },
    );
    if (readErr) throw new BugReportInboxError('mark-read', readErr);

    let notifiedReporter = false;
    if (notifyReporter === true) {
        try {
            let reporterId = typeof existingMeta.reporter_user_id === 'string' && UUID.test(existingMeta.reporter_user_id)
                ? existingMeta.reporter_user_id.toLowerCase()
                : null;
            if (!reporterId) {
                const { data: sourceRecord } = await db
                    .from(resolvedTable)
                    .select('id, user_id')
                    .eq('id', resolvedSourceId)
                    .maybeSingle();
                if (typeof sourceRecord?.user_id === 'string' && UUID.test(sourceRecord.user_id)) {
                    reporterId = sourceRecord.user_id.toLowerCase();
                }
            }
            if (reporterId && reporterId !== userId.toLowerCase()) {
                const notificationsTable = db.from('notifications');
                if (typeof notificationsTable?.insert === 'function') {
                    const refLabel = target.reference ? ` (${target.reference})` : '';
                    const { error: notifyErr } = await notificationsTable.insert({
                        user_id: reporterId,
                        type: 'system',
                        title: 'Your Bug Report Was Resolved',
                        message: `Thank You For Reporting${refLabel}. Our Team Deployed A Fix.`,
                        link: '/hub/messenger',
                        data: {
                            source: 'bug_report_resolved',
                            reference: target.reference || null,
                            source_table: resolvedTable,
                            source_id: resolvedSourceId,
                        },
                        read: false,
                    });
                    if (!notifyErr) notifiedReporter = true;
                }
            }
        } catch {
            // Reporter notification is best-effort and must never fail ticket resolution.
        }
    }

    return {
        owner: true,
        resolved: {
            id: target.id,
            sourceTable: resolvedTable,
            sourceId: resolvedSourceId,
            messageId: target.message_id,
            status: 'resolved',
            notifiedReporter,
        },
    };
}

/**
 * Stamps owner triage state ('claimed' | 'resolved') on Reliability Controller
 * alert messages in the owner's configured routing conversation and marks them
 * read in social_message_reads.
 */
export async function triageReliabilityIncident(db, userId, {
    incidentId = null,
    triageState = null,
    messageId = null,
} = {}) {
    const routing = await readRouting(db, userId);
    if (!routing) return { owner: false };
    if (typeof incidentId !== 'string' || !UUID.test(incidentId) || !ALLOWED_INCIDENT_TRIAGE_STATES.has(triageState)) {
        throw new BugReportInboxError('invalid-incident-triage', null, 400);
    }
    const normalizedIncidentId = incidentId.toLowerCase();
    const normalizedMessageId = typeof messageId === 'string' && UUID.test(messageId) ? messageId.toLowerCase() : null;
    if (!routing.conversation_id) {
        return {
            owner: true,
            triaged: { incidentId: normalizedIncidentId, triageState, updatedMessageIds: [] },
        };
    }

    const { data: convoMessages, error: readErr } = await db
        .from('social_messages')
        .select('id, conversation_id, sender_id, is_deleted, media_metadata')
        .eq('conversation_id', routing.conversation_id)
        .order('created_at', { ascending: false })
        .limit(200);
    if (readErr) throw new BugReportInboxError('triage-incident-read', readErr);

    const matching = (convoMessages || []).filter((row) => {
        if (!row || row.is_deleted) return false;
        if (routing.sender_user_id && row.sender_id && row.sender_id !== routing.sender_user_id) return false;
        const meta = row.media_metadata && typeof row.media_metadata === 'object' ? row.media_metadata : null;
        if (meta && meta.kind === 'reliability_incident' && String(meta.incident_id || '').toLowerCase() === normalizedIncidentId) {
            return true;
        }
        return Boolean(normalizedMessageId && String(row.id || '').toLowerCase() === normalizedMessageId && meta?.kind === 'reliability_incident');
    });

    const now = new Date().toISOString();
    const updatedMessageIds = [];
    for (const row of matching) {
        const currentMeta = row.media_metadata && typeof row.media_metadata === 'object' ? row.media_metadata : {};
        const nextMeta = {
            ...currentMeta,
            owner_triage_status: triageState,
            owner_triaged_at: now,
            ...(triageState === 'resolved'
                ? { resolved: true, resolved_at: now }
                : { resolved: false }),
        };
        const { error: writeErr } = await db
            .from('social_messages')
            .update({ media_metadata: nextMeta })
            .eq('id', row.id);
        if (writeErr) throw new BugReportInboxError('triage-incident-write', writeErr);
        updatedMessageIds.push(row.id);
    }

    if (updatedMessageIds.length > 0) {
        const { error: markErr } = await db.from('social_message_reads').upsert(
            updatedMessageIds.map((id) => ({ message_id: id, user_id: userId, read_at: now })),
            { onConflict: 'message_id,user_id', ignoreDuplicates: true },
        );
        if (markErr) throw new BugReportInboxError('mark-read', markErr);
    }

    return {
        owner: true,
        triaged: {
            incidentId: normalizedIncidentId,
            triageState,
            triagedAt: now,
            updatedMessageIds,
        },
    };
}

// The route, with its collaborators injected so the focused test drives the
// real handler: identity comes only from the verified token, never from the
// query string or body. The body may name an action and a report, nothing else.
export function createBugReportInboxHandler({ getDb, getUser, rateLimit, report }) {
    return async function handler(req, res) {
        try {
            if (req.method !== 'POST') {
                return res.status(405).json({ success: false, error: 'Method Not Allowed' });
            }
            if (rateLimit && !rateLimit(req, res)) return undefined;
            const db = getDb();
            const { user } = await getUser(req, db);
            if (!user?.id) return res.status(401).json({ success: false, error: 'Auth Required' });
            res.setHeader?.('Cache-Control', 'private, no-store');
            const action = req.body?.action || 'list';
            if (action === 'ticket_statuses') {
                const outcome = await getBugTicketStatuses(db, user.id, req.body?.targets);
                if (!outcome.owner) return res.status(200).json({ success: true, owner: false });
                return res.status(200).json({ success: true, ...outcome });
            }
            let resolvedReceipt = null;
            let triagedReceipt = null;
            if (action === 'read' || action === 'read_all') {
                const reportId = action === 'read' ? req.body?.reportId : null;
                if (action === 'read' && (typeof reportId !== 'string' || !UUID.test(reportId))) {
                    return res.status(400).json({ success: false, error: 'A Report Is Required' });
                }
                const marked = await markBugReportsRead(db, user.id, reportId);
                if (!marked.owner) return res.status(403).json({ success: false, error: 'Not Available' });
            } else if (action === 'resolve') {
                const reportId = typeof req.body?.reportId === 'string' && UUID.test(req.body.reportId) ? req.body.reportId : null;
                const sourceTable = typeof req.body?.sourceTable === 'string' && ALLOWED_BUG_SOURCES.has(req.body.sourceTable) ? req.body.sourceTable : null;
                const sourceId = typeof req.body?.sourceId === 'string' && UUID.test(req.body.sourceId) ? req.body.sourceId : null;
                const notifyReporter = req.body?.notifyReporter === true;
                if (!reportId && !(sourceTable && sourceId)) {
                    return res.status(400).json({ success: false, error: 'A Valid Report Target Is Required' });
                }
                const outcome = await resolveBugReport(db, user.id, { reportId, sourceTable, sourceId, notifyReporter });
                if (!outcome.owner) return res.status(403).json({ success: false, error: 'Not Available' });
                resolvedReceipt = outcome.resolved;
            } else if (action === 'triage_incident') {
                const incidentId = typeof req.body?.incidentId === 'string' && UUID.test(req.body.incidentId) ? req.body.incidentId : null;
                const triageState = typeof req.body?.triageState === 'string' && ALLOWED_INCIDENT_TRIAGE_STATES.has(req.body.triageState)
                    ? req.body.triageState
                    : null;
                const messageId = typeof req.body?.messageId === 'string' && UUID.test(req.body.messageId) ? req.body.messageId : null;
                if (!incidentId || !triageState) {
                    return res.status(400).json({ success: false, error: 'A Valid Incident And Triage State Are Required' });
                }
                const outcome = await triageReliabilityIncident(db, user.id, { incidentId, triageState, messageId });
                if (!outcome.owner) return res.status(403).json({ success: false, error: 'Not Available' });
                triagedReceipt = outcome.triaged;
            } else if (action !== 'list') {
                return res.status(400).json({ success: false, error: 'Unknown Action' });
            }
            const inbox = await getBugReportInbox(db, user.id);
            if (!inbox.owner) return res.status(200).json({ success: true, owner: false });
            return res.status(200).json({
                success: true,
                ...(resolvedReceipt ? { resolved: resolvedReceipt } : {}),
                ...(triagedReceipt ? { triaged: triagedReceipt } : {}),
                ...inbox,
            });
        } catch (error) {
            if (error?.status === 404) {
                return res.status(404).json({ success: false, error: 'Report Not Found' });
            }
            if (error?.status === 400) {
                return res.status(400).json({ success: false, error: 'Invalid Request' });
            }
            // A broken inbox is an incident, never a quiet "not the recipient".
            try { report?.(error, req); } catch (_reportError) { /* reporting never masks the response */ }
            console.warn('[bug-reports] Inbox request failed:', error?.message || error);
            if (res.headersSent) return undefined;
            return res.status(error?.status === 503 ? 503 : 500)
                .json({ success: false, error: 'Bug Inbox Unavailable' });
        }
    };
}
