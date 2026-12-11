/**
 * reenable.mjs -- when a device that was enrolled has stopped receiving
 * notifications, decide what the app does on its next open (2026-12-11).
 *
 * The server retires a subscription the moment the push service says it is
 * dead (404/410) or when it keeps accepting pushes that no device ever
 * displays (no_receipt_<n>_sends, receipt-gap.mjs). Both are SYSTEM
 * retirements (subscription-repair.mjs): this account did opt in on this
 * device and nobody turned it off.
 *
 *   permission granted -> PushSubscriptionSync repairs silently (enablePush
 *                         repairOnly); nothing is shown unless that repair
 *                         fails for a reason other than "not enrolled here".
 *   permission default -> iOS forgot the permission (a reinstalled Home
 *                         Screen app, a cleared site): ask with the
 *                         'device_stopped' moment, one tap to turn back on.
 *   permission denied  -> the person or the OS blocked it on purpose; never
 *                         nag (decideNudge also refuses 'blocked').
 *
 * Pure: no IO. `stopped` is the caller's read of this device's newest row.
 * @returns {'repair'|'ask'|null}
 */
export function reenableAction({ supported, signedIn, optedOut, permission, stopped, repairResult } = {}) {
    if (!supported || !signedIn || optedOut) return null;
    if (permission === 'denied') return null;
    if (permission === 'granted') {
        if (!repairResult) return 'repair';
        if (repairResult.ok) return null;
        if (repairResult.code === 'repair_not_enrolled' || repairResult.code === 'not_granted') return null;
        return stopped === true ? 'ask' : null;
    }
    return stopped === true ? 'ask' : null;
}

export default { reenableAction };
