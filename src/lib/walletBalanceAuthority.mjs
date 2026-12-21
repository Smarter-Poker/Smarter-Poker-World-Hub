/**
 * Authoritative Wallet Balance Coordination & Cross-Tab Sync Authority
 *
 * Guarantees two financial/UI invariants across tabs, frames, and concurrent HTTP fetches:
 *   1. Strict `userId` account isolation on cross-tab BroadcastChannel messages:
 *      a balance broadcast from User A can NEVER mutate or trigger cross-account
 *      state bleed into a tab owned by User B (or a signed-out tab).
 *   2. Monotonic per-user mutation epoch ("read-your-own-writes"):
 *      every authoritative wallet mutation (spend, earn, Realtime row update, or
 *      validated cross-tab balance commit) advances the user's monotonic `mutationEpoch`
 *      and invalidates cached header-stats payloads so an older pre-mutation HTTP fetch
 *      resolving late can NEVER overwrite a newer post-mutation balance.
 */

const userEpochs = new Map();
const invalidationListeners = new Set();

function normalizeUserId(userId) {
    return typeof userId === 'string' && userId.trim() ? userId.trim() : null;
}

function getOrCreateEntry(uid) {
    let entry = userEpochs.get(uid);
    if (!entry) {
        entry = { epoch: 0, balance: null, updatedAt: 0 };
        userEpochs.set(uid, entry);
    }
    return entry;
}

export function onWalletBalanceInvalidated(listener) {
    if (typeof listener !== 'function') return () => {};
    invalidationListeners.add(listener);
    return () => {
        invalidationListeners.delete(listener);
    };
}

function notifyInvalidation(userId) {
    for (const fn of invalidationListeners) {
        try {
            fn(userId);
        } catch {
            /* listener isolation */
        }
    }
}

export function getWalletMutationEpoch(userId) {
    const uid = normalizeUserId(userId);
    if (!uid) return 0;
    return userEpochs.get(uid)?.epoch ?? 0;
}

export function getLatestAuthoritativeBalance(userId) {
    const uid = normalizeUserId(userId);
    if (!uid) return null;
    return userEpochs.get(uid)?.balance ?? null;
}

/**
 * Advances the monotonic mutation epoch for `userId` and records an optional
 * authoritative balance. Invalidates shared header caches so any subsequent
 * read hits fresh state rather than coalescing onto a pre-mutation request.
 */
export function recordWalletBalanceMutation(userId, nextBalance = null, { externalEpoch = null, now = Date.now() } = {}) {
    const uid = normalizeUserId(userId);
    if (!uid) return { epoch: 0, balance: null };
    const entry = getOrCreateEntry(uid);
    const parsedEpoch = Number(externalEpoch);
    if (Number.isSafeInteger(parsedEpoch) && parsedEpoch > entry.epoch) {
        entry.epoch = parsedEpoch;
    } else {
        entry.epoch += 1;
    }
    if (nextBalance !== null && nextBalance !== undefined) {
        const numeric = Number(nextBalance);
        if (Number.isFinite(numeric) && numeric >= 0) {
            entry.balance = numeric;
        }
    }
    entry.updatedAt = Number.isFinite(now) ? now : Date.now();
    notifyInvalidation(uid);
    return { epoch: entry.epoch, balance: entry.balance };
}

/**
 * Fencing guard for async balance HTTP fetches ("read-your-own-writes"):
 * returns `true` ONLY when:
 *   1. The active hook/component identity still matches `fetchUserId`,
 *   2. No wallet mutation occurred for `fetchUserId` since `startEpoch` was captured
 *      before the network call started, AND
 *   3. No newer fetch sequence has already applied.
 */
export function shouldAcceptWalletFetchResult({
    currentUserId,
    fetchUserId,
    startEpoch,
    fetchSeq = 0,
    latestAppliedSeq = 0,
} = {}) {
    const activeUid = normalizeUserId(currentUserId);
    const reqUid = normalizeUserId(fetchUserId);
    if (!activeUid || !reqUid || activeUid !== reqUid) return false;
    if (getWalletMutationEpoch(reqUid) !== startEpoch) return false;
    if (fetchSeq < latestAppliedSeq) return false;
    return true;
}

/**
 * Builds a structured cross-tab BroadcastChannel envelope carrying strict
 * `userId` ownership, monotonic `epoch`, optional authoritative `balance`, and `tabId`.
 */
export function createWalletSyncEnvelope({
    userId,
    balance = null,
    action = 'refresh',
    tabId = null,
    now = Date.now(),
} = {}) {
    const uid = normalizeUserId(userId);
    const hasBalance = balance !== null && balance !== undefined && Number.isFinite(Number(balance)) && Number(balance) >= 0;
    const normalizedBalance = hasBalance ? Number(balance) : null;
    const { epoch } = uid
        ? recordWalletBalanceMutation(uid, normalizedBalance, { now })
        : { epoch: 0 };
    return {
        type: 'wallet_balance_sync',
        action,
        userId: uid,
        balance: normalizedBalance,
        epoch,
        ts: Number.isFinite(now) ? now : Date.now(),
        tabId: tabId || null,
    };
}

/**
 * Reads the currently authenticated user ID from `smarter-poker-auth` in storage
 * without acquiring any Web Lock.
 */
export function readStoredAuthUserId(storage) {
    const store =
        storage !== undefined
            ? storage
            : typeof window !== 'undefined'
              ? (() => {
                    try {
                        return window.localStorage;
                    } catch {
                        return null;
                    }
                })()
              : null;
    if (!store || typeof store.getItem !== 'function') return null;
    try {
        const raw = store.getItem('smarter-poker-auth');
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        return normalizeUserId(parsed?.user?.id);
    } catch {
        return null;
    }
}

/**
 * Evaluates an incoming `BroadcastChannel` wallet sync payload with strict
 * `userId` account isolation, same-tab echo suppression, and monotonic epoch advancement.
 */
export function evaluateWalletSyncMessage(
    msg,
    {
        activeUserId,
        currentTabId = null,
        authUserIdReader = readStoredAuthUserId,
    } = {}
) {
    const uid = normalizeUserId(activeUserId);
    if (!uid) {
        return { accept: false, reason: 'no_active_user' };
    }

    if (msg && typeof msg === 'object' && !Array.isArray(msg)) {
        if (msg.tabId && currentTabId && msg.tabId === currentTabId) {
            return { accept: false, reason: 'same_tab' };
        }
        const msgUid = normalizeUserId(msg.userId);
        if (!msgUid || msgUid !== uid) {
            return { accept: false, reason: 'account_mismatch' };
        }
        const storedUid = typeof authUserIdReader === 'function' ? normalizeUserId(authUserIdReader()) : uid;
        if (storedUid && storedUid !== uid) {
            return { accept: false, reason: 'stored_account_mismatch' };
        }

        const currentEpoch = getWalletMutationEpoch(uid);
        const incomingEpoch = Number(msg.epoch);
        const hasValidIncomingEpoch = Number.isSafeInteger(incomingEpoch) && incomingEpoch > 0;
        const hasDirectBalance =
            msg.balance !== null &&
            msg.balance !== undefined &&
            Number.isFinite(Number(msg.balance)) &&
            Number(msg.balance) >= 0;

        if (hasDirectBalance) {
            // Reject an older direct balance broadcast from a lower epoch in the same session.
            if (hasValidIncomingEpoch && currentEpoch > 0 && incomingEpoch < currentEpoch) {
                return { accept: false, reason: 'stale_epoch' };
            }
            const next = recordWalletBalanceMutation(uid, Number(msg.balance), {
                externalEpoch: hasValidIncomingEpoch ? Math.max(incomingEpoch, currentEpoch + 1) : null,
            });
            return {
                accept: true,
                mode: 'direct',
                balance: Number(msg.balance),
                epoch: next.epoch,
            };
        }

        const next = recordWalletBalanceMutation(uid, null, {
            externalEpoch: hasValidIncomingEpoch ? Math.max(incomingEpoch, currentEpoch + 1) : null,
        });
        return {
            accept: true,
            mode: 'refresh',
            balance: null,
            epoch: next.epoch,
        };
    }

    if (msg === 'refresh' || msg === 'refresh_vip') {
        const storedUid = typeof authUserIdReader === 'function' ? normalizeUserId(authUserIdReader()) : uid;
        if (storedUid && storedUid !== uid) {
            return { accept: false, reason: 'stored_account_mismatch' };
        }
        const next = recordWalletBalanceMutation(uid, null);
        return {
            accept: true,
            mode: 'refresh',
            balance: null,
            epoch: next.epoch,
        };
    }

    return { accept: false, reason: 'unrecognized_message' };
}

export function resetWalletBalanceAuthorityForTests() {
    userEpochs.clear();
}
