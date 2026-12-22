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
import JoinFollowUp from './JoinFollowUp';
import toast from '../../stores/toastStore';
import { joinNoticeStatus, joinDecisionToast, memberActions } from '../../lib/notifications/joinNoticeView.mjs';

const pill = (primary) => ({
    padding: '9px 14px', maxWidth: '100%', textAlign: 'center', borderRadius: 20, border: 'none', minWidth: 90, minHeight: 40, boxSizing: 'border-box',
    background: primary ? '#145DC2' : '#E4E6EB', color: primary ? 'white' : '#050505',
    fontWeight: 600, fontSize: 14, cursor: 'pointer',
});
const TONE = { pending: '#1965CD', success: '#2F855A', muted: '#65676B' };

export default function JoinNoticeActions({ notice, playerName, onState, textColor, notificationId, viewerId }) {
    const busyRef = useRef(false);
    const [busy, setBusy] = useState(null);
    const [ticketResolved, setTicketResolved] = useState(null);
    const status = joinNoticeStatus(notice);
    const reviewable = notice.requested && notice.state === 'pending' && notice.canReview;
    const member = notice.state === 'active' && !notice.stale;
    const ticket = member && notice.ticket;
    const milestones = member && notice.onboarding;
    const actions = member && memberActions(notice);
    const assignedElsewhere = notice.followUp?.status === 'handling' && notice.followUp.assigneeId !== viewerId;
    const staffClosed = notice.followUp?.status === 'closed';
    const step = value => value === true ? 'Complete' : value === false ? 'Pending' : 'Unknown';
    const name = playerName || 'This Player';
    const club = notice.clubName || 'This Club';
    const stop = (e) => e.stopPropagation();

    const handleTicketAction = async (e, action) => {
        e.stopPropagation();
        if (busyRef.current || !ticket?.id) return;
        const offerType = ticket.offerType === 'ticket35' ? 'ticket35' : 'chips25';
        const ask = action === 'approve_and_payout'
            ? `Issue ${offerType === 'ticket35' ? '35 Free Ticket' : '25 Promo Chips'} To ${name}?`
            : `Mark ${name} As Already Paid Without Sending Chips?`;
        if (typeof window !== 'undefined' && !window.confirm(ask)) return;
        busyRef.current = true;
        setBusy(action);
        try {
            const token = await getAccessToken();
            if (!token) throw new Error('Sign In To Manage Promo Offers');
            const res = await fetch('/api/admin/host-ticket-action', {
                method: 'POST', cache: 'no-store',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify({ id: ticket.id, action, offerType }),
            });
            const json = await res.json().catch(() => null);
            if (!res.ok || json?.ok !== true) throw new Error(json?.error || 'Could Not Update Promo Status');
            setTicketResolved(action === 'approve_and_payout' ? 'Issued' : 'Marked Paid');
            toast.success(action === 'approve_and_payout' ? 'Promo Offer Issued' : 'Marked Already Paid');
        } catch (error) {
            toast.error(error?.message || 'Could Not Update Promo Status');
        } finally {
            busyRef.current = false;
            setBusy(null);
        }
    };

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
            {notice.stale && notice.state === 'active' && <div role="status">This Join Is No Longer Actionable</div>}
            {member && notice.playerNumber && <div style={{fontSize:13, userSelect:'text'}}>
                Player ID · {notice.playerNumber}{' '}
                <button type="button" style={{ ...pill(false), fontSize:13 }} onClick={async () => {
                    try {
                        await navigator.clipboard.writeText(String(notice.playerNumber));
                        toast.success('Player ID Copied');
                    } catch {
                        toast.error('Copy Unavailable. Select The Player ID Instead.');
                    }
                }}>Copy Player ID</button>
            </div>}
            {member && notice.recipientRole && <details style={{ fontSize:13 }}>
                <summary style={{ cursor:'pointer', padding:'6px 0' }}>Why You Received This</summary>
                {({admin:'Club Administrator',inviter:'Your Invite',agent:'Assigned Agent',super_agent:'Super Agent'})[notice.recipientRole]}
                {notice.confirmedAt && <div>Confirmed · {new Date(notice.confirmedAt).toLocaleString()}</div>}
            </details>}
            {member && notice.detailsUnavailable && <div role="status">Join Details Unavailable</div>}
            {member && notice.followUp && actions.length > 0 && (
                <div style={{fontSize:13,fontWeight:600,lineHeight:1.5,overflowWrap:'anywhere'}}>
                    {actions.join(' · ')}
                </div>
            )}
            {member && (ticket || notice.welcomed || notice.bonusStatus || notice.benefitsUnavailable || milestones) && (
                <div role="status" style={{ fontSize: 13, lineHeight: 1.5, overflowWrap: 'anywhere' }}>
                    {ticket && <div>{ticket.label} · <strong>{ticket.status}</strong></div>}
                    {notice.bonusStatus && <div>Invite Bonus · <strong>{notice.bonusStatus}</strong></div>}
                    {notice.referrerName && <div>Referred By · {notice.referrerName}</div>}
                    {ticket?.unused && <div>Unused Tournament Ticket</div>}
                    {notice.acquisition && <div>Joined Via · {notice.acquisition}</div>}
                    {ticket?.source && <div>Source · {ticket.sourceName || ticket.source}</div>}
                    {ticket?.campaign && <div>Campaign · {ticket.campaign}</div>}
                    {milestones && <div>Assigned Agent · {notice.agentName || 'Unassigned'}</div>}
                    {milestones && (
                        <details>
                            <summary style={{cursor:'pointer',fontWeight:600}}>
                                {notice.needsOnboarding ? 'Onboarding Help Needed' : 'Player Milestones'}
                            </summary>
                            {notice.returning !== null && notice.returning !== undefined &&
                                <div>{notice.returning ? 'Returning Member' : 'First Recorded Join'}</div>}
                            {notice.history?.map(entry => <div key={entry.confirmed_at}>
                                Joined {new Date(entry.confirmed_at).toLocaleDateString()} · Left {new Date(entry.closed_at).toLocaleDateString()}
                                {entry.referrer && ' · Referred By ' + entry.referrer}
                            </div>)}
                            <div>Account Setup · {step(notice.setupComplete)}</div>
                            <div>Phone Verification · {step(notice.phoneVerified)}</div>
                            <div>First Login · {step(milestones.firstLogin)}</div>
                            <div>First Game · {step(milestones.firstGame)} (First Club Hand)</div>
                            <div>First Tournament · {step(milestones.firstTournament)}</div>
                        </details>
                    )}
                    {notice.benefitsUnavailable && <div>Some Reward Details Are Unavailable</div>}
                    {notice.welcomed && <strong>Already Welcomed{notice.welcomedBy && ' By ' + notice.welcomedBy}
                        {notice.welcomedAt && ' · ' + new Date(notice.welcomedAt).toLocaleString()}</strong>}
                </div>
            )}
            {member && notice.followUp && viewerId && notificationId &&
                <JoinFollowUp key={viewerId + ':' + notificationId} summary={notice.followUp}
                    notificationId={notificationId} viewerId={viewerId} actions={actions} />}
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
                {member && notice.welcomed && notice.welcomeConversation && (
                    <a style={{...pill(false),textDecoration:'none'}} href={notice.welcomeConversation} onClick={stop}>
                        View Welcome In Messenger
                    </a>
                )}
                {member && notice.canWelcome && notice.welcomeLink && !notice.welcomed && (
                    <a style={{ ...pill(!reviewable), textDecoration: 'none', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                        href={notice.welcomeLink} onClick={event => {
                            stop(event);
                            if ((assignedElsewhere || staffClosed) && !window.confirm(
                                (staffClosed ? 'Staff Closed This Follow-Up.' : 'Another Staff Member Is Handling This Player.')
                                + ' Open A Welcome Draft Anyway?'
                            )) event.preventDefault();
                        }}>
                        Send Welcome Message
                    </a>
                )}
                {ticket?.id && !ticketResolved && (ticket.status === 'Pending' || ticket.status === 'Review Needed') && (
                    <>
                        <button type="button" style={pill(false)} disabled={!!busy} onClick={(e) => handleTicketAction(e, 'approve_and_payout')}>
                            {busy === 'approve_and_payout' ? 'Issuing...' : (ticket.offerType === 'ticket35' ? 'Issue 35 Ticket' : 'Issue 25 Chips')}
                        </button>
                        <button type="button" style={pill(false)} disabled={!!busy} onClick={(e) => handleTicketAction(e, 'mark_issued')}>
                            {busy === 'mark_issued' ? 'Saving...' : 'Mark Already Paid'}
                        </button>
                    </>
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
