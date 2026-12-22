/**
 * AMENITY AND STYLE FILTERS ARE MULTI-SELECT. A game must offer every amenity
 * the player picked, and any one of the styles they picked. Choices are kept as
 * one comma-separated string so saved searches (strings and booleans only) and
 * searches saved before this change, with one value, still work.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { matchesListingChoices, selectedKeys, toggleKey } from '../src/lib/home-games/amenityFilters.mjs';

test('every selected amenity is required', () => {
    const listed = ['parking', 'food', 'social'];
    assert.equal(matchesListingChoices(listed, { amenity: 'parking' }), true);
    assert.equal(matchesListingChoices(listed, { amenity: 'parking,food' }), true);
    assert.equal(matchesListingChoices(listed, { amenity: 'parking,dealer' }), false);
    assert.equal(matchesListingChoices(['pets_present'], { amenity: 'pets' }), false, 'keys match whole, not by prefix');
});

test('any one selected style is enough', () => {
    const listed = ['parking', 'social'];
    assert.equal(matchesListingChoices(listed, { style: 'casual,social' }), true);
    assert.equal(matchesListingChoices(listed, { style: 'casual,competitive' }), false);
    assert.equal(matchesListingChoices(listed, { amenity: 'parking', style: 'competitive,social' }), true);
    assert.equal(matchesListingChoices(listed, { amenity: 'parking,food', style: 'social' }), false);
});

test('no selection does not filter, and a game with no listing fails any selection', () => {
    assert.equal(matchesListingChoices(undefined, {}), true);
    assert.equal(matchesListingChoices(['food'], { amenity: '', style: '' }), true);
    assert.equal(matchesListingChoices(['food']), true);
    assert.equal(matchesListingChoices(null, { amenity: 'food' }), false);
    assert.equal(matchesListingChoices(undefined, { style: 'social' }), false);
});

test('toggling keeps a clean comma-separated string', () => {
    assert.equal(toggleKey('', 'food'), 'food');
    assert.equal(toggleKey(undefined, 'food'), 'food');
    assert.equal(toggleKey('food', 'parking'), 'food,parking');
    assert.equal(toggleKey('food,parking', 'food'), 'parking');
    assert.equal(toggleKey('parking', 'parking'), '');
    assert.deepEqual(selectedKeys(' food, ,food,parking '), ['food', 'parking']);
    assert.deepEqual(selectedKeys(['tvs', 'tvs']), ['tvs']);
    assert.equal(typeof toggleKey('food', 'parking'), 'string', 'saved searches only keep strings and booleans');
});

test('the directory filters with the predicate and offers pressed chips with a clear control', () => {
    const src = fs.readFileSync(new URL('../src/components/home-games/NightDirectory.jsx', import.meta.url), 'utf8');
    assert.match(src, /import \{ selectedKeys, toggleKey \} from '\.\.\/\.\.\/lib\/home-games\/amenityFilters\.mjs'/);
    // 2026-12-22: browseGames moved to savedSearchMatch.mjs, the one matcher the
    // directory and the saved search alerts share; the directory re-exports it.
    assert.match(src, /import \{ listingFields, browseGames, [^}]*\} from '\.\.\/\.\.\/lib\/home-games\/savedSearchMatch\.mjs'/);
    const matcher = fs.readFileSync(new URL('../src/lib/home-games/savedSearchMatch.mjs', import.meta.url), 'utf8');
    assert.match(matcher, /import \{ matchesListingChoices \} from '\.\/amenityFilters\.mjs'/);
    // Since 2026-12-17 the server's answer (serverIds) wins; the predicate is the fallback.
    assert.match(matcher, /\|\| \(prefs\.serverIds \? !prefs\.serverIds\.has\(String\(row\.id\)\) : !matchesListingChoices\(row\.amenities, prefs\)\)/);
    assert.doesNotMatch(src + matcher, /row\.amenities\?\.includes\(prefs\.(?:amenity|style)\)/, 'no single-value comparison is left');
    assert.match(src, /chips\('amenity', 'Amenities'/);
    assert.match(src, /chips\('style', 'Atmosphere And Games'/);
    assert.match(src, /role="group" aria-label=\{label\}/);
    assert.match(src, /aria-pressed=\{on\}/);
    assert.match(src, /toggleKey\(prev\[key\], value\)/);
    assert.match(src, /amenity: '', style: ''[\s\S]{0,80}Clear All Amenities And Styles/);
    assert.doesNotMatch(src, /\p{Extended_Pictographic}/u);
    // Every listing key must survive the comma-separated form.
    // The keys moved to the canonical listingOptions.mjs on 2026-12-17.
    const listing = fs.readFileSync(new URL('../src/lib/home-games/listingOptions.mjs', import.meta.url), 'utf8');
    const block = listing.slice(listing.indexOf('export const LISTING_AMENITIES'), listing.indexOf('export const LISTING_LABELS'));
    const keys = [...block.matchAll(/\b([a-z_]+): '/g)].map(m => m[1]);
    assert.ok(keys.length >= 19, 'listing keys were read');
    for (const key of keys) assert.match(key, /^[a-z_]+$/);
});
