import { authedFetch, getAccessToken } from '../authUtils';
import { broadcastSync } from '../broadcastSync';
import { isReliabilityIncidentId, publishReliabilityIncidentTriage } from './reliabilityIncident.mjs';

const INCIDENT_ORIGIN_STORAGE_KEY = 'sp:last-incident-origin';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_ORIGIN_AGE_MS = 6 * 60 * 60 * 1000;

export function rememberIncidentOrigin({ incidentId, conversationId, messageId }) {
    if (typeof window === 'undefined' || !isReliabilityIncidentId(incidentId)) return;
    if (typeof conversationId !== 'string' || !UUID.test(conversationId)) return;
    try {
        window.sessionStorage.setItem(INCIDENT_ORIGIN_STORAGE_KEY, JSON.stringify({
            incidentId: incidentId.toLowerCase(),
            conversationId: conversationId.toLowerCase(),
            messageId: typeof messageId === 'string' && UUID.test(messageId) ? messageId.toLowerCase() : null,
            at: Date.now(),
        }));
    } catch {
        // Private browsing sessionStorage restriction is non-fatal.
    }
}

export function readStoredIncidentOrigin(incidentId, query = null) {
    const queryConv = typeof query?.conversation === 'string' && UUID.test(query.conversation)
        ? query.conversation.toLowerCase()
        : null;
    const queryMsg = typeof query?.message === 'string' && UUID.test(query.message)
        ? query.message.toLowerCase()
        : null;
    if (queryConv) {
        return {
            conversationId: queryConv,
            messageId: queryMsg,
            href: `/hub/messenger?conversation=${encodeURIComponent(queryConv)}${queryMsg ? `&message=${encodeURIComponent(queryMsg)}` : ''}`,
        };
    }
    if (typeof window === 'undefined' || !isReliabilityIncidentId(incidentId)) return null;
    try {
        const raw = window.sessionStorage.getItem(INCIDENT_ORIGIN_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || parsed.incidentId !== incidentId.toLowerCase()) return null;
        if (!parsed.conversationId || !UUID.test(parsed.conversationId)) return null;
        if (typeof parsed.at === 'number' && Date.now() - parsed.at > MAX_ORIGIN_AGE_MS) return null;
        const msgPart = parsed.messageId && UUID.test(parsed.messageId)
            ? `&message=${encodeURIComponent(parsed.messageId)}`
            : '';
        return {
            conversationId: parsed.conversationId,
            messageId: parsed.messageId || null,
            href: `/hub/messenger?conversation=${encodeURIComponent(parsed.conversationId)}${msgPart}`,
        };
    } catch {
        return null;
    }
}

export async function submitOwnerIncidentTriage({ incidentId, triageState, messageId = null }) {
    if (!isReliabilityIncidentId(incidentId) || !['claimed', 'resolved'].includes(triageState)) {
        return { ok: false, error: 'Invalid Incident Triage Request' };
    }
    try {
        const token = typeof getAccessToken === 'function' ? getAccessToken() : null;
        const response = await authedFetch('/api/messenger/bug-reports', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
            body: JSON.stringify({
                action: 'triage_incident',
                incidentId,
                triageState,
                ...(typeof messageId === 'string' && UUID.test(messageId) ? { messageId } : {}),
            }),
        });
        const data = await response.json().catch(() => null);
        if (!response.ok || !data?.success || !data?.triaged) {
            return { ok: false, error: data?.error || 'Could Not Update Incident Status' };
        }
        publishReliabilityIncidentTriage(incidentId, triageState, data.triaged.triagedAt);
        try { broadcastSync('smarter_poker_unread_sync', 'refresh_unread'); } catch { /* non-fatal */ }
        if (typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent('sp:messenger-read-updated', {
                detail: { conversationId: data.conversationId || null, incidentId, triageState },
            }));
        }
        return { ok: true, triaged: data.triaged };
    } catch {
        return { ok: false, error: 'Could Not Update Incident Status' };
    }
}
