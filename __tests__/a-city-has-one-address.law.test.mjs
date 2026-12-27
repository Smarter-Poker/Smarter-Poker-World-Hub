/**
 * A CITY HAS ONE ADDRESS (2026-12-26). The venue page and its markdown copy
 * each built the city link by hand, so St. Petersburg was linked as
 * /in/fl/st.-petersburg, an address that redirects, and Live SEO Contract
 * failed after every deployment for a day. Every link to a city page is built
 * by cityTitleToSlug, the function the city page checks its own address with.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { cityTitleToSlug } from '../src/lib/home-games/locationUtils.js';
import { renderVenueMarkdown } from '../src/lib/seo/markdownIngestion.mjs';

const read = (path) => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), 'utf8');

test('a city with punctuation keeps one address', () => {
  assert.equal(cityTitleToSlug('St. Petersburg'), 'st-petersburg');
  assert.equal(cityTitleToSlug("O'Fallon"), 'ofallon');
  assert.equal(cityTitleToSlug('Las Vegas'), 'las-vegas');
});

test('the venue page builds both of its city links with the shared function', () => {
  const page = read('pages/hub/venues/[id].js');
  assert.equal(page.match(/cityTitleToSlug\(venue\.city\)/g)?.length, 2);
  assert.doesNotMatch(page, /venue\.city\)[^;\n]*\.replace\(/);
});

test('the markdown copy of a venue links the address the city page answers', () => {
  for (const [city, state, path] of [
    ['St. Petersburg', 'FL', 'fl/st-petersburg'],
    ["O'Fallon", 'IL', 'il/ofallon'],
  ]) {
    const markdown = renderVenueMarkdown({ id: 1, name: 'A Room', city, state });
    assert.ok(markdown.includes(`/hub/poker-near-me/in/${path})`), `${city}: ${markdown.match(/City Directory.*/)?.[0]}`);
  }
});
