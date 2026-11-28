// Dan, 2026-11-28: "the bankroll manager should be even with the chips icon
// and the 'Add+' button at the end of it". The Bankroll Manager mast opts into
// BankrollImageHeader's actionsInline row: title and actions on one line, the
// actions at its end, level with the seal. Measured in a real render: one row
// from 375px to 1440px; narrower, Add + wraps below the title, never over it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), 'utf8');

test('the Bankroll Manager mast puts its actions on the title row', () => {
  const page = read('pages/hub/bankroll-manager.js');
  assert.match(page, /<BankrollImageHeader className=\{layout\.mast\} title=\{sectionTitle\} actionsInline/);
  const header = read('src/components/bankroll/BankrollImageHeader.jsx');
  assert.match(header, /actionsInline = false/, 'opt-in: every other page keeps its layout');
  assert.match(header, /className=\{styles\.titleRow\} data-header-title-row=""[\s\S]{0,200}\{children\}/);
  assert.match(header, /\{!actionsInline && children\}/);
});

test('the row ends with the actions, wraps instead of overlapping, and clears the help corner on phones', () => {
  const css = read('src/components/bankroll/BankrollImageHeader.module.css');
  assert.match(css, /\.titleRow \{[^}]*display: flex;[^}]*flex-wrap: wrap;[^}]*align-items: center;/);
  assert.match(css, /\.titleRow > :not\(\.title\) \{[^}]*margin: 0 0 0 auto;/, 'the actions sit at the end');
  assert.match(css, /\.titleRow > \.title \{[^}]*flex: 0 0 auto;/, 'the title never shrinks under the button');
  assert.match(css, /\.header\.header\.actionsInline \{\s*min-height: 130px;[^}]*padding-top: 46px;/, 'phones: top padding keeps the row clear of the 44px help target even when wrapped');
  assert.match(css, /\.actionsInline \.copy \{\s*padding-right: 0;/);
  assert.match(css, /\.header\.actionsInline \.titleRow > \.title \{[^}]*!important;/, 'outranks global mobile h1 1.75rem !important rule');
  assert.match(css, /\.header \.titleRow :is\(a, button\) \{\s*min-width: 0;[^}]*padding-inline: 12px !important;/, 'outranks mobile .bankroll-log-btn padding !important rule');
});
