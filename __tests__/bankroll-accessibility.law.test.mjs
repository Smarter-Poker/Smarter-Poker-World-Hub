// Bankroll Manager screen-reader accessibility contract (2026-11-28):
// dialogs announce themselves with role="dialog" + aria-modal + aria-labelledby
// and dismiss on Escape; forms link labels with htmlFor/id; menus expose
// role="menu"/role="menuitem"; no nested interactive controls inside banners;
// loading and error regions use status/alert/aria-busy; no bare emoji in pickers.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('RuleViolationsPopup is a labelled dialog with Escape dismissal and alert region', () => {
  const src = read('src/components/bankroll/sections/RuleViolationsPopup.jsx');
  assert.match(src, /role="dialog"/);
  assert.match(src, /aria-modal="true"/);
  assert.match(src, /aria-labelledby="bankroll-rule-violations-title"/);
  assert.match(src, /id="bankroll-rule-violations-title"/);
  assert.match(src, /e\.key === 'Escape'/);
  assert.match(src, /role="alert"/);
});

test('LocationMapPicker is a labelled dialog with accessible controls and no bare emoji', () => {
  const src = read('src/components/bankroll/LocationMapPicker.jsx');
  assert.match(src, /role="dialog"/);
  assert.match(src, /aria-modal="true"/);
  assert.match(src, /aria-labelledby="bankroll-location-picker-title"/);
  assert.match(src, /aria-label="Close Location Picker"/);
  assert.match(src, /aria-label="Search Address Or Place"/);
  assert.match(src, /role="status" aria-live="polite"/);
  assert.match(src, /e\.key === 'Escape'/);
  assert.doesNotMatch(src, /[\u{1F300}-\u{1FAFF}]/u, 'no bare emoji in LocationMapPicker');
});

test('StakingTracker modal is a labelled dialog with htmlFor-linked inputs', () => {
  const src = read('src/components/bankroll/StakingTracker.jsx');
  assert.match(src, /role="dialog"/);
  assert.match(src, /aria-modal="true"/);
  assert.match(src, /aria-labelledby="staking-deal-modal-title"/);
  assert.match(src, /id="staking-deal-modal-title"/);
  for (const field of ['staking-backer-name', 'staking-backer-email', 'staking-backer-phone', 'staking-player-split', 'staking-backer-split', 'staking-markup', 'staking-starting-makeup', 'staking-start-date', 'staking-notes']) {
    assert.match(src, new RegExp(`htmlFor="${field}"`), `missing label htmlFor=${field}`);
    assert.match(src, new RegExp(`id="${field}"`), `missing input id=${field}`);
  }
});

test('LedgerTimeline exposes action group semantics, Escape close, native button roles, and loading status', () => {
  const src = read('src/components/bankroll/LedgerTimeline.jsx');
  assert.match(src, /role="group"/);
  assert.match(src, /aria-label="Entry Actions"/);
  assert.doesNotMatch(src, /role="menuitem"/, 'preserve native button role for disclosure popover actions');
  assert.match(src, /e\.key === 'Escape'/);
  assert.match(src, /role="status" aria-busy="true" aria-label="Loading Recent Activity"/);
});

test('DashboardSection avoids nested interactive banners and exposes landmarks and modal label', () => {
  const src = read('src/components/bankroll/sections/DashboardSection.jsx');
  assert.match(src, /aria-label=\{`Active Trip: \$\{activeTrip\.name\}`\}/);
  assert.match(src, /aria-label=\{`Active Series: \$\{activeSeries\.name\}`\}/);
  assert.match(src, /role="region" aria-label="Bankroll Summary"/);
  assert.match(src, /role="group" aria-label="Dashboard Filters"/);
  assert.match(src, /aria-labelledby="bankroll-all-entries-title"/);
  assert.match(src, /id="bankroll-all-entries-title"/);
  assert.match(src, /role="status" aria-live="polite" style=\{styles\.receiptsWaiting\} data-testid="scans-held-on-device"/);
});

test('LocationAnalytics and StakingStatementView announce loading and error states', () => {
  const loc = read('src/components/bankroll/LocationAnalytics.jsx');
  assert.match(loc, /aria-busy=\{Boolean\(isLoading\)\}/);
  assert.match(loc, /<p role="status" className=\{styles\.empty\}>Loading Venue Results/);
  const stmt = read('src/components/bankroll/StakingStatementView.jsx');
  assert.match(stmt, /<div role="alert" style=\{styles\.empty\} data-testid="statement-error">/);
  assert.match(stmt, /<div role="status" style=\{styles\.empty\} data-testid="statement-empty">/);
});
