/**
 * A TRAINING SHELF'S PAGE ARROWS KEEP THEIR 44PX TAP TARGET (2026-11-29).
 *
 * The shelf navigation row is a flex row: Previous arrow, up to seven 44px
 * page dots, Next arrow. `.chromeButton` sets `min-width: 0`, so the arrows
 * were the only items that could shrink. With six pages on the Recommended
 * shelf the dots took 264px and left each arrow 35.5px wide at 375px and 43px
 * at 390px (measured on main bf3e567a). The required "Required browser gates"
 * check (e2e/mobile-budget.spec.ts) counts every button under 44px, so it
 * failed whenever the shelf had measured its full list before the probe ran
 * and passed when it had not - a required check that depended on timing
 * (failed on PR #3411, passed on PR #3410 at the same main).
 *
 * The cure is in the stylesheet, so this test reads the stylesheet:
 *   - the arrows are `flex: 0 0 44px` with `min-width: 44px`, so no sibling can
 *     squeeze them;
 *   - the dots container wraps (`flex-wrap: wrap`, `min-width: 0`) and each dot
 *     is `flex: 0 0 44px`, so extra pages go to a second row instead of
 *     shrinking a target or scrolling the row sideways.
 * It then lays the row out with the same rules (a flex line-breaking model)
 * for every page count the component draws dots for (2-7) at 320, 375 and
 * 390px and requires every control to stay 44px and inside the row.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const CSS = fs.readFileSync(
  path.join(process.cwd(), 'src/components/training/lobby/TrainingLobby.module.css'),
  'utf8',
);
const JSX = fs.readFileSync(
  path.join(process.cwd(), 'src/components/training/lobby/TrainingGameShelf.jsx'),
  'utf8',
);

/** Declarations of the LAST plain rule whose selector list is exactly `selector`. */
function rule(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const re = new RegExp(`(?:^|\\n|,)\\s*${escaped}\\s*\\{([^}]*)\\}`, 'g');
  let last = null;
  for (let m = re.exec(CSS); m; m = re.exec(CSS)) last = m[1];
  assert.ok(last !== null, `${selector} has a rule in TrainingLobby.module.css`);
  return Object.fromEntries(
    last.split(';').map((d) => d.trim()).filter(Boolean).map((d) => {
      const i = d.indexOf(':');
      return [d.slice(0, i).trim(), d.slice(i + 1).trim()];
    }),
  );
}

test('the shelf arrows cannot be shrunk below 44px by their siblings', () => {
  const arrow = rule('.shelfArrow');
  assert.equal(arrow.flex, '0 0 44px', '.shelfArrow is flex: 0 0 44px');
  assert.equal(arrow['min-width'], '44px', '.shelfArrow keeps min-width: 44px over .chromeButton min-width: 0');
  assert.equal(arrow['min-height'], '44px');
});

test('extra page dots wrap instead of squeezing a target', () => {
  const dots = rule('.shelfDots');
  assert.equal(dots['flex-wrap'], 'wrap', '.shelfDots wraps');
  assert.equal(dots['min-width'], '0', '.shelfDots may give width back to the arrows');
  const dot = rule('.shelfDots button');
  assert.equal(dot.flex, '0 0 44px', 'each page dot is flex: 0 0 44px');
  assert.equal(dot.width, '44px');
  assert.equal(dot.height, '44px');
});

test('the component still draws dots for at most seven pages', () => {
  assert.match(JSX, /position\.count <= 7 \?/, 'dots are drawn for 2-7 pages; more show "n / m"');
  assert.match(JSX, /styles\.shelfArrow/);
  assert.match(JSX, /styles\.shelfDots/);
});

// Flex layout model for the shelf navigation row: [arrow][dots][arrow] with
// a 10px gap, inside a row whose width is the viewport minus the 20px of page
// gutter the lobby shell leaves at phone widths (measured: 355px at 375px).
function layOut({ rowWidth, pages, arrowShrinks, dotsWrap }) {
  const gap = 10;
  const arrow = 44;
  const dot = 44;
  const dotsNatural = pages * dot;
  const available = rowWidth - 2 * gap;
  if (dotsNatural + 2 * arrow <= available) {
    return { arrow, dotRows: 1, overflow: 0 };
  }
  if (arrowShrinks && !dotsWrap) {
    // Old rules: dots (min-width auto = content) keep their width, the
    // arrows (min-width 0) absorb the shortfall.
    const each = Math.max(0, (available - dotsNatural) / 2);
    return { arrow: each, dotRows: 1, overflow: Math.max(0, dotsNatural - available) };
  }
  // New rules: arrows fixed, dots container shrinks to what is left and wraps.
  const dotsWidth = available - 2 * arrow;
  const perRow = Math.max(1, Math.floor(dotsWidth / dot));
  return { arrow, dotRows: Math.ceil(pages / perRow), overflow: Math.max(0, dot - dotsWidth) };
}

test('every page count from 2 to 7 keeps 44px arrows at 320, 375 and 390px', () => {
  for (const viewport of [320, 375, 390]) {
    for (let pages = 2; pages <= 7; pages += 1) {
      const r = layOut({ rowWidth: viewport - 20, pages, arrowShrinks: false, dotsWrap: true });
      assert.equal(r.arrow, 44, `${pages} pages at ${viewport}px: arrows stay 44px`);
      assert.equal(r.overflow, 0, `${pages} pages at ${viewport}px: the row does not overflow`);
    }
  }
});

test('the model reproduces the defect under the old rules', () => {
  // Six pages at 375px left each arrow 35.5px wide on main bf3e567a.
  const old = layOut({ rowWidth: 355, pages: 6, arrowShrinks: true, dotsWrap: false });
  assert.equal(old.arrow, 35.5);
});
