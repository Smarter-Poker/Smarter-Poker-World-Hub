/**
 * The operator console's single-operation ceilings for issuing currency.
 *
 * These are the route's pre-flight sanity ceilings. The issuance policy in the
 * database (ca_mint_policy: a per-operation cap and a rolling 24 hour cap) is
 * what fn_ca_mint enforces and it has the last word there.
 *
 * Both doors that issue chips to a club treasury read this one object:
 * /api/horses/mint (fn_ca_mint) and /api/horses/floor-admin fund_club
 * (fn_ca_fund_club). Before 2026-12-10 only the first had a ceiling.
 */
export const MINT_SINGLE_OPERATION_CAPS = Object.freeze({ chips: 1000000000, diamonds: 10000000 });
