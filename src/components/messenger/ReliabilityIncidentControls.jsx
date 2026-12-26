import React, { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { supabase } from '../../lib/supabase';
import CopyAgentHandoffButton, { ShareHandoffButton } from '../reliability/CopyAgentHandoffButton';
import { readReliabilityIncidentOnce, reliabilityHandoffText, formatChicagoTime } from '../../lib/messenger/reliabilityIncident.mjs';

// Open Incident and Copy Agent Handoff above a Reliability Controller body.
// MessageBubble mounts this only for the platform sender with the
// reliability_incident kind; see reliabilityIncidentControls.
export default function ReliabilityIncidentControls({ incidentId, href, content, onIncidentLoaded, theme: C }) {
    // The authorized handoff is read ahead of the tap so the copy itself is
    // synchronous. Until it arrives, or if it is refused, the message text is
    // the handoff.
    const read = useRef(null);
    const onLoadedRef = useRef(onIncidentLoaded);
    onLoadedRef.current = onIncidentLoaded;
    useEffect(() => {
        let current = true;
        read.current = null;
        if (incidentId) {
            readReliabilityIncidentOnce(supabase, incidentId).then((result) => {
                if (!current) return;
                read.current = result;
                onLoadedRef.current?.(result);
            });
        }
        return () => { current = false; };
    }, [incidentId]);

    const control = {
        flex: '1 1 140px', minHeight: 44, boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center',
        justifyContent: 'center', padding: '8px 12px', borderRadius: 10, border: `1px solid ${C.border}`,
        background: C.card, color: C.blue, fontSize: 14, fontWeight: 700, lineHeight: 1.2, textAlign: 'center',
        textDecoration: 'none', cursor: 'pointer', fontFamily: 'inherit',
    };
    return <div data-testid="reliability-incident-controls" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10, maxWidth: '100%' }}>
        {href && <Link href={href} data-testid="open-incident" onClick={(event) => event.stopPropagation()} style={control}>
            Open Incident
        </Link>}
        <CopyAgentHandoffButton getText={() => reliabilityHandoffText(read.current, content)} style={control}
            statusStyle={{ fontSize: 12, fontWeight: 600 }} />
        <ShareHandoffButton getText={() => reliabilityHandoffText(read.current, content)}
            title="Smarter.Poker Incident Handoff" testId="share-incident-handoff"
            style={{ ...control, flex: '0 1 auto', minWidth: 88 }} />
    </div>;
}

// One-tap Copy Report, Copy AI Handoff, Share, and optional Open Queue above a
// database-routed Bug Report from Smarter.Poker Official, so mobile readers can
// copy or dispatch the report inside a single touch gesture.
export function OfficialBugReportControls({ queueHref, content, getHandoffText, extraActions = null, theme: C }) {
    const control = {
        flex: '1 1 128px', minHeight: 44, boxSizing: 'border-box', display: 'inline-flex', alignItems: 'center',
        justifyContent: 'center', padding: '8px 12px', borderRadius: 10, border: `1px solid ${C.border}`,
        background: C.card, color: C.blue, fontSize: 14, fontWeight: 700, lineHeight: 1.2, textAlign: 'center',
        textDecoration: 'none', cursor: 'pointer', fontFamily: 'inherit',
    };
    const readHandoff = typeof getHandoffText === 'function'
        ? getHandoffText
        : () => (typeof content === 'string' ? content : '');
    return <div data-testid="official-bug-report-controls" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10, maxWidth: '100%' }}>
        {queueHref && <Link href={queueHref} data-testid="open-bug-queue" onClick={(event) => event.stopPropagation()} style={control}>
            Open Queue
        </Link>}
        <CopyAgentHandoffButton getText={() => (typeof content === 'string' ? content : '')}
            label="Copy Report" copiedLabel="Report Copied" testId="copy-bug-report"
            style={control} statusStyle={{ fontSize: 12, fontWeight: 600 }} />
        {typeof getHandoffText === 'function' && (
            <CopyAgentHandoffButton getText={readHandoff}
                label="Copy AI Handoff" copiedLabel="AI Handoff Copied" testId="copy-bug-ai-handoff"
                style={control} statusStyle={{ fontSize: 12, fontWeight: 600 }} />
        )}
        <ShareHandoffButton getText={readHandoff}
            title="Smarter.Poker Bug Report Handoff" testId="share-bug-report"
            style={{ ...control, flex: '0 1 auto', minWidth: 88 }} />
        {extraActions}
    </div>;
}

const BADGE_PALETTE = {
    resolved: { bg: 'rgba(16,185,129,0.16)', border: 'rgba(16,185,129,0.45)', color: '#10b981' },
    claimed: { bg: 'rgba(245,158,11,0.16)', border: 'rgba(245,158,11,0.45)', color: '#f59e0b' },
    open: { bg: 'rgba(239,68,68,0.16)', border: 'rgba(239,68,68,0.45)', color: '#ef4444' },
};

// Keep the heading and time above the incident actions and body.
export function ReliabilityMessageHeader({ label, sentAt, statusBadge = null, occurrenceCount = 1, theme: C }) {
    const palette = statusBadge ? (BADGE_PALETTE[statusBadge.state] || BADGE_PALETTE.open) : null;
    return <div data-testid="reliability-incident-header" style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 8, marginBottom: 6, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 auto', minWidth: 0 }}>
            <span data-testid="reliability-incident-label" style={{ fontWeight: 800, letterSpacing: 0.2 }}>{label}</span>
            <span data-testid="reliability-incident-sent-at" style={{ display: 'block', fontSize: 12, fontWeight: 600, opacity: 0.75, marginTop: 2 }}>
                Sent {formatChicagoTime(sentAt)}
            </span>
        </div>
        {(statusBadge || occurrenceCount > 1) && (
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
                {occurrenceCount > 1 && (
                    <span data-testid="official-occurrence-pill" style={{
                        padding: '3px 8px', borderRadius: 999, fontSize: 11, fontWeight: 700,
                        border: `1px solid ${C.border}`, background: C.card, color: C.textSec,
                    }}>{`x${occurrenceCount}`}</span>
                )}
                {statusBadge && palette && (
                    <span data-testid="official-live-status-pill" data-status-state={statusBadge.state} style={{
                        padding: '3px 9px', borderRadius: 999, fontSize: 11, fontWeight: 800, letterSpacing: 0.3,
                        textTransform: 'uppercase', background: palette.bg, border: `1px solid ${palette.border}`, color: palette.color,
                    }}>{statusBadge.label}</span>
                )}
            </div>
        )}
    </div>;
}

// Delete remains acknowledged and account-only, below the full message.
export function ReliabilityMessageDelete({ onDelete, theme: C }) {
    const [deleting, setDeleting] = useState(false);
    const mounted = useRef(true);
    useEffect(() => () => { mounted.current = false; }, []);
    const remove = async (event) => {
        event.stopPropagation();
        if (deleting || !onDelete) return;
        setDeleting(true);
        try { await onDelete(); } finally { if (mounted.current) setDeleting(false); }
    };
    return <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: 10 }}>
        {onDelete && <button type="button" data-testid="delete-reliability-message" aria-label="Delete Message" title="Delete Message"
            disabled={deleting} onClick={remove}
            style={{ flex: '0 0 auto', minWidth: 44, minHeight: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                gap: 4, padding: '0 10px', borderRadius: 10, border: `1px solid ${C.border}`, background: C.card, color: C.red || C.text,
                fontSize: 13, fontWeight: 700, cursor: deleting ? 'default' : 'pointer', opacity: deleting ? 0.6 : 1, fontFamily: 'inherit' }}>
            <span aria-hidden="true" style={{ fontSize: 18, lineHeight: 1 }}>×</span>{deleting ? 'Deleting' : 'Delete'}
        </button>}
    </div>;
}
