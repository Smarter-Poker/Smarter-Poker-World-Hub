/**
 * WHICH RESERVATION TESTS THE DATABASE OWES (2026-12-27).
 *
 * test_merch_reservation() takes the item for its two size tests from what is on sale. When the last
 * apparel item went off sale it returned five results instead of seven, and every full change was
 * refused with nothing wrong in it. With no size on sale none can be oversold, so those two, and
 * only those two, may be absent. What is on sale has to be read; no answer means all seven.
 */
export const ALWAYS = [
    'purchase_decrements_stock',
    'oversell_refused',
    'partial_failure_takes_nothing',
    'dry_run_takes_no_stock',
    'release_restores_stock',
];
export const WITH_SIZES_ON_SALE = ['variant_required_for_apparel', 'variant_purchase_decrements_variant'];

/** Names that are owed and did not come back. `sizedOnSale` is the list of items, or anything else when unread. */
export function missingTests(tests, sizedOnSale) {
    const none = Array.isArray(sizedOnSale) && sizedOnSale.length === 0;
    const owed = none ? ALWAYS : [...ALWAYS, ...WITH_SIZES_ON_SALE];
    const came = new Set(Array.isArray(tests) ? tests.map((t) => t.test_name) : []);
    return owed.filter((name) => !came.has(name));
}
