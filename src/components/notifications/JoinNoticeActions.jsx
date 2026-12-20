/**
 * Join notice actions in the World Hub notifications list (Dan, 2026-12-11).
 * Same contract as Club Arena's src/components/notifications/JoinNoticeActions.tsx:
 * Approve / Deny only while the request is pending and the viewer can review
 * (feed-read state), each asked first and decided by the existing
 * fn_review_join_request under the viewer's own session through
 * /api/club-arena/join-request-decision; otherwise the current state. A joined
 * member offers View Player and Send Welcome Message (a Messenger draft the
 * viewer sends themselves).
 */
import { useRef, useState } from 'react';
import { getAccessToken } from '../../lib/authUtils';
import toast from '../../stores/toastStore';
import { joinNoticeStatus, joinDecisionToast } from '../../lib/notifications/joinNoticeView.mjs';

const pill = (primary) => ({
    padding: '9px 14px', maxWidth: '100%', textAlign: 'center', borderRadius: 20, border: 'none', minWidth: 90, minHeight: 40, boxSizing: 'border-box',
    background: primary ? '#145DC2' : '#E4E6EB', color: primary ? 'white' : '#050505',
    fontWeight: 600, fontSize: 14, cursor: 'pointer',
});
const TONE = { pending: '#1965CD', success: '#2F855A', muted: '#65676B' };

export default function JoinNoticeActions({ notice, playerName, onState, textColor }) {
    const busyRef = useRef(false);
    const [busy, setBusy] = useState(null);
    const status = joinNoticeStatus(notice);
    const reviewable = notice.requested && notice.state === 'pending' && notice.canReview;
    const member = notice.state === 'active';
    const ticket = member && notice.ticket;
    const milestones = member && notice.onboarding;
    const step = value => value === true ? 'Complete' : value === false ? 'Pending' : 'Unknown';
    const name = playerName || 'This Player';
    const club = notice.clubName || 'This Club';
    const stop = (e) => e.stopPropagation();

    const decide = async (e, decision) => {
        e.stopPropagation();
        if (busyRef.current) return;
        const ask = decision === 'approve' ? `Admit ${name} To ${club}?` : `Deny ${name}'s Request To Join ${club}?`;
        if (typeof window !== 'undefined' && !window.confirm(ask)) return;
        busyRef.current = true;
        setBusy(decision);
        try {
            const token = await getAccessToken();
            if (!token) throw new Error('Sign In To Answer This Request');
            const res = await fetch('/api/club-arena/join-request-decision', {
                method: 'POST', cache: 'no-store',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ clubId: notice.clubId, playerId: notice.playerId, decision }),
            });
            const json = await res.json().catch(() => null);
            if (!res.ok || json?.success !== true) throw new Error(json?.error || 'The Decision Could Not Be Confirmed. Refresh Before Trying Again.');
            onState?.(json.state);
            const { kind, message } = joinDecisionToast(json.outcome);
            toast[kind](message);
        } catch (error) {
            toast.error(error?.message || 'The Decision Could Not Be Confirmed. Refresh Before Trying Again.');
        } finally {
            busyRef.current = false;
            setBusy(null);
        }
    };

    return (
        <div data-join-notice={notice.state} style={{ marginTop: 8, color: textColor }} onClick={stop} onKeyDown={stop}>
            {status && (
                <div role="status" style={{ fontSize: 12, fontWeight: 700, color: TONE[status.tone] || TONE.muted }}>{status.text}</div>
            )}
            {member && notice.playerNumber && <div style={{fontSize:13}}>Player ID · {notice.playerNumber}</div>}
            {member && notice.detailsUnavailable && <div role="status">Join Details Unavailable</div>}
            {member && (ticket || notice.welcomed || notice.bonusStatus || notice.benefitsUnavailable || milestones) && (
                <div role="status" style={{ fontSize: 13, lineHeight: 1.5, overflowWrap: 'anywhere' }}>
                    {ticket && <div>{ticket.label} · <strong>{ticket.status}</strong></div>}
                    {notice.bonusStatus && <div>Invite Bonus · <strong>{notice.bonusStatus}</strong></div>}
                    {notice.referrerName && <div>Referred By · {notice.referrerName}</div>}
                    {ticket?.source && <div>Source · {ticket.sourceName || ticket.source}</div>}
                    {ticket?.campaign && <div>Campaign · {ticket.campaign}</div>}
                    {milestones && <div>Assigned Agent · {notice.agentName || 'Unassigned'}</div>}
                    {milestones && (
                        <details>
                            <summary style={{cursor:'pointer',fontWeight:600}}>
                                {notice.needsOnboarding ? 'Onboarding Help Needed' : 'Player Milestones'}
                            </summary>
                            <div>First Login · {step(milestones.firstLogin)}</div>
                            <div>First Game · {step(milestones.firstGame)}</div>
                            <div>First Tournament · {step(milestones.firstTournament)}</div>
                        </details>
                    )}
                    {notice.benefitsUnavailable && <div>Some Reward Details Are Unavailable</div>}
                    {notice.welcomed && <strong>Already Welcomed</strong>}
                </div>
            )}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
                {reviewable && (
                    <>
                        <button type="button" style={pill(true)} disabled={!!busy} onClick={(e) => decide(e, 'approve')}>
                            {busy === 'approve' ? 'Approving...' : 'Approve'}
                        </button>
                        <button type="button" style={pill(false)} disabled={!!busy} onClick={(e) => decide(e, 'deny')}>
                            {busy === 'deny' ? 'Denying...' : 'Deny'}
                        </button>
                    </>
                )}
                {(member || (notice.requested && notice.state === 'pending')) && (
                    <a style={{ ...pill(false), textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                        href={`/hub/club-arena/clubs/${notice.clubId}/members/${notice.playerId}`} onClick={stop}>
                        View Player
                    </a>
                )}
                {member && (
                    <a style={{ ...pill(false), textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                        href={`/hub/club-arena/clubs/${notice.clubId}`} onClick={stop}>
                        View Club
                    </a>
                )}
                {member && notice.canWelcome && notice.welcomeLink && !notice.welcomed && (
                    <a style={{ ...pill(!reviewable), textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                        href={notice.welcomeLink} onClick={stop}>
                        Send Welcome Message
                    </a>
                )}
                {ticket?.url && (
                    <a style={{ ...pill(false), textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                        href={ticket.url} onClick={stop}>
                        Open Ticket Queue
                    </a>
                )}
            </div>
        </div>
    );
}
