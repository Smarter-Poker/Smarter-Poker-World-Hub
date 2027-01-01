/**
 * LAW: every action in the room page's phone bar is drawn as a button, on one
 * row. "Log Session" is a Next Link: a scoped style never reaches it, and it
 * showed as bare text beside four buttons. Found on an iPhone browser, December 31, 2026.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8');

test('the bar styles reach a Link and keep one row', () => {
  const bar = read('src/components/poker-near-me/VenueMobileActionBar.jsx');
  assert.match(bar, /<Link [^>]*className="venue-mobile-sticky-btn"/);
  assert.match(bar, /<style jsx global>/);
  assert.match(bar, /grid-auto-flow: column/);
  assert.doesNotMatch(bar, /flex-wrap/);
  assert.match(bar, /font-size: clamp\(11px, 3\.3vw, 13px\) !important/, 'the label fits its button');
});

test('the bar takes the footer place when the footer is hidden, and only Explore is the filled nav button', () => {
  assert.match(read('pages/hub/venues/[id].js'), /data-footer-hidden="true"\][\s\S]{0,160}\.venue-mobile-sticky-bar \{\s*bottom: 0;/);
  const css = read('src/styles/worlds/poker-near-me-smarterdesign.css');
  assert.match(css, /nav\.pnm-explore > button\[aria-label="Explore Poker"\] \{/);
  assert.doesNotMatch(css, /nav\.pnm-explore > button \{/);
});
