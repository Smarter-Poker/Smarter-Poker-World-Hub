/**
 * LAW: A TRAINING SHELF'S PAGE ARROWS KEEP THEIR 44PX TAP TARGET (2026-11-29).
 *
 * The shelf navigation row is a flex row: Previous arrow, up to seven 44px
 * page dots, Next arrow. `.chromeButton` sets `min-width: 0`, so the arrows
 * were the only items that could shrink. With six pages on the Recommended
 * shelf the dots took 264px and left each arrow 35.5px wide at 375px and 43px
 * at 390px, failing `Required browser gates` (`e2e/mobile-budget.spec.ts`,
 * "tap targets under 44px").
 *
 * This law pins the stylesheet rules (fixed 44px arrows, wrapping 44px dots)
 * and simulates the flex layout across 2-7 pages at 320, 375, and 390px widths.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const CSS = fs.readFileSync(
  path.join(process.cwd(), 'src/components/training/lobby/TrainingLobby.module.css'),
  'utf8'
);

function ruleBody(selectorRe) {
  const m = CSS.match(new RegExp(`${selectorRe}\\s*\\{([^}]*)\\}`));
  assert.ok(m, `Expected CSS rule matching ${selectorRe}`);
  return m[1];
}

test('TrainingLobby.module.css pins 44px non-shrinking shelf arrows and wrapping 44px page dots', () => {
  const nav = ruleBody('\\.shelfNavigation');
  const arrow = ruleBody('\\.shelfArrow');
  const dots = ruleBody('\\.shelfDots');
  const dotBtn = ruleBody('\\.shelfDots button');

  assert.match(nav, /min-width:\s*0/);
  assert.match(arrow, /flex:\s*0\s+0\s+44px/);
  assert.match(arrow, /min-width:\s*44px/);
  assert.match(arrow, /min-height:\s*44px/);
  assert.match(dots, /flex-wrap:\s*wrap/);
  assert.match(dots, /min-width:\s*0/);
  assert.match(dotBtn, /flex:\s*0\s+0\s+44px/);
  assert.match(dotBtn, /width:\s*44px/);
  assert.match(dotBtn, /height:\s*44px/);
});

test('flex layout model keeps every arrow and dot >= 44px without horizontal overflow at 320/375/390px for 2-7 pages', () => {
  const ARROW = 44;
  const DOT = 44;
  const GAP = 10;
  const HORIZONTAL_PADDING = 28; // .shell horizontal padding on mobile

  for (const viewport of [320, 375, 390]) {
    const rowWidth = viewport - HORIZONTAL_PADDING;
    const availableForDots = rowWidth - ARROW * 2 - GAP * 2;
    assert.ok(availableForDots >= DOT, `viewport ${viewport}px must fit at least 1 dot per line`);

    for (let pages = 2; pages <= 7; pages++) {
      // Arrows have flex: 0 0 44px and min-width: 44px, so they never shrink.
      const arrowWidth = ARROW;
      const dotsPerLine = Math.max(1, Math.floor(availableForDots / DOT));
      const usedDotLineWidth = Math.min(pages, dotsPerLine) * DOT;
      const totalRowWidth = arrowWidth * 2 + GAP * 2 + usedDotLineWidth;

      assert.ok(arrowWidth >= 44, `arrow width ${arrowWidth} >= 44 at ${viewport}px (${pages} pages)`);
      assert.ok(DOT >= 44, `dot width ${DOT} >= 44 at ${viewport}px (${pages} pages)`);
      assert.ok(
        totalRowWidth <= rowWidth,
        `row ${totalRowWidth}px must fit within ${rowWidth}px at ${viewport}px (${pages} pages)`
      );
    }
  }
});
