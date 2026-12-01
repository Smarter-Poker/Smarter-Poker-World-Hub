/**
 * Carrier error codes in plain words, shared by the daily digest and the
 * verification-code screen (2026-11-07). This module imports nothing on
 * purpose: /hub/verify-phone reads it in the browser, and it used to live in
 * src/lib/dailyDigest/assemble.mjs, whose delivery helpers import Node's
 * crypto, which put crypto-browserify and stream-browserify in that page.
 * Pinned by __tests__/client-bundles-never-import-node-crypto.law.test.mjs.
 */
export const SMS_ERROR_LABELS = {
    30003: 'phone unreachable',
    30005: 'number unknown or blocked by the carrier',
    30006: 'landline or unreachable carrier',
    30007: 'filtered by the carrier as spam',
    30008: 'unknown carrier error',
    21610: 'player texted STOP',
};
