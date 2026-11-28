// Venue page length (2026-11-28). At 393px a venue with little data was about
// 8,000px tall. Nothing is hidden from the HTML: the long blurb folds behind
// Read More, the FAQ is an accordion whose answers stay in the server HTML,
// Quick Facts is a compact two-column grid, and facts printed twice (hero,
// header, quick facts, an amenities matrix) are printed once.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const page = readFileSync(new URL('../pages/hub/venues/[id].js', import.meta.url), 'utf8');
const faqStart = page.indexOf('<section className="info-section venue-paa-section"');
const faq = page.slice(faqStart, page.indexOf('</section>', faqStart));

test('the FAQ is an accordion of real buttons, all closed on arrival, one open at a time', () => {
  assert.ok(faqStart > 0);
  assert.doesNotMatch(faq, /<details|<summary/, 'no native details: the toggle must report aria-expanded');
  assert.match(faq, /<button\s+type="button"\s+id=\{buttonId\}\s+className="venue-faq__toggle"\s+aria-expanded=\{open\}\s+aria-controls=\{panelId\}/);
  assert.match(page, /const \[openFaqIndex, setOpenFaqIndex\] = useState\(null\);/, 'all closed by default');
  assert.match(faq, /var open = openFaqIndex === qIdx;/);
  assert.match(faq, /setOpenFaqIndex\(open \? null : qIdx\)/, 'one index: opening one closes the other');
  assert.match(faq, /role="region" aria-labelledby=\{buttonId\} hidden=\{!open\}/, 'answers render into the HTML, hidden, never omitted');
  assert.match(faq, /\{item\.answer\}/);
  assert.match(page, /\.venue-faq__toggle \{[^}]*min-height: 44px;/);
  assert.doesNotMatch(page, /\.venue-faq__toggle:hover/);
  // The JSON-LD still comes from the same builder the accordion renders.
  assert.match(page, /buildVenuePaaQuestions\(venue\)\.map/);
  assert.match(page, /const faqNode = buildVenueFaqJsonLd\(venue, canonical\);/);
});

test('Quick Facts is one compact two-column grid with each fact once', () => {
  assert.match(page, /<dl className="info-grid venue-facts">/);
  assert.match(page, /body\.world-poker-near-me \.info-grid\.venue-facts \{[^}]*grid-template-columns: repeat\(2, minmax\(0, 1fr\)\) !important;/);
  for (const label of ['Address', 'Phone', 'Website', 'Hours', 'Poker Tables', 'Tournaments', 'External Listing']) {
    assert.equal(page.split(`<dt className="info-label">${label}</dt>`).length - 1, 1, `${label} appears once`);
  }
  assert.doesNotMatch(page, /<dt className="info-label">(Venue Type|Active Schedules)<\/dt>/, 'the deck already reads Room Type and Schedules');
  assert.doesNotMatch(page, /className="info-card"|className="info-icon"/, 'no framed card inside the framed section');
  assert.doesNotMatch(page, /venue-amenities-table/);
  assert.doesNotMatch(page, /Yes - Tournaments Available|Daily Or Weekly Tournament Schedule/);
});

test('the hero, header and facts no longer repeat each other', () => {
  assert.doesNotMatch(page, /\{ label: 'Player Rating', value:/, 'the header PlayerRatingDisplay is the one rating');
  assert.doesNotMatch(page, /className="venue-location"/, 'city and state are the deck Location readout');
  assert.doesNotMatch(page, /'action-btn save-btn'/, 'Save lives once, in the deck actions');
  assert.match(page, /\{isSaved \? 'Saved' : 'Save Venue'\}/);
  assert.match(page, /kind="venue"\s+collapseDescription/);
});
