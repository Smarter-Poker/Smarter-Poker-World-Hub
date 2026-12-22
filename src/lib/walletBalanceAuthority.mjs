/**
 * Authoritative Wallet Balance Coordination & Cross-Tab Sync Authority
 * Re-exported from `./headerStats.js` so `pages/_app.js` preserves its static
 * local module graph budget while non-entry routes, hooks, and law tests can
 * import directly from `src/lib/walletBalanceAuthority.mjs`.
 */
export {
    onWalletBalanceInvalidated,
    getWalletMutationEpoch,
    getLatestAuthoritativeBalance,
    recordWalletBalanceMutation,
    shouldAcceptWalletFetchResult,
    createWalletSyncEnvelope,
    readStoredAuthUserId,
    evaluateWalletSyncMessage,
    resetWalletBalanceAuthorityForTests,
} from './headerStats.js';
