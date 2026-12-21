/** Shared wording for a join notice's state and a decision's answer. */
export function joinNoticeStatus(n) {
    if (!n) return null;
    if (n.state === 'unknown') return { text: 'Status Unavailable', tone: 'muted' };
    if (n.requested) {
        if (n.state === 'pending') return n.canReview
            ? { text: 'Waiting For Your Review', tone: 'pending' }
            : { text: 'Waiting For A Club Admin', tone: 'pending' };
        if (n.state === 'active') return { text: 'Approved', tone: 'success' };
        return { text: 'Request Closed', tone: 'muted' };
    }
    if (n.state === 'active') return null;
    return { text: 'No Longer A Member', tone: 'muted' };
}

const TOASTS = {
    approved: ['success', 'Player Approved'],
    declined: ['success', 'Request Declined'],
    already_approved: ['info', 'Already Approved'],
    already_declined: ['info', 'Already Declined'],
    no_longer_pending: ['info', 'This Request Is No Longer Pending'],
    still_pending: ['info', 'Still Pending. Refresh And Try Again.'],
};
export function joinDecisionToast(outcome) {
    const [kind, message] = TOASTS[outcome] || ['info', 'Request Updated'];
    return { kind, message };
}

// One derived list for both the live card and the inbox filter. An untouched
// staff editor defaults to "open", so only an actual edit creates staff work.
// Closing follow-up cannot settle a ticket or change a pending bonus.
export function memberActions(notice) {
    if (!notice || notice.stale) return [];
    if (notice.requested) return notice.state === 'pending' && notice.canReview ? ['Review Application'] : [];
    if (notice.state !== 'active') return [];
    const actions = [];
    if (['Pending', 'Review Needed'].includes(notice.ticket?.status)) actions.push('Review Offer');
    if (notice.bonusStatus === 'Pending') actions.push('Check Pending Bonus');
    const staff = notice.followUp;
    if (staff?.status !== 'closed') {
        if (notice.canWelcome && !notice.welcomed) actions.push('Welcome Player');
        if (notice.needsOnboarding) actions.push('Help With Onboarding');
        if (notice.ticket?.unused) actions.push('Check Unused Ticket');
        if (staff?.revision > 0) actions.push(staff.status === 'handling' ? 'Finish Follow-Up' : 'Assign Follow-Up');
    }
    return actions;
}

export const hasUnresolvedActions = notice => memberActions(notice).length > 0;
