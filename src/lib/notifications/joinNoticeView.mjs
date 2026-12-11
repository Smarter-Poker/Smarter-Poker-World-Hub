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
