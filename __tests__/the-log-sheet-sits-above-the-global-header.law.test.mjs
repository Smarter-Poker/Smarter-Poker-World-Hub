// The Log sheet (LogEntryModal) is an aria-modal dialog, so nothing outside it
// may paint over it. Its overlay sat at z-index 1000, under the fixed global
// header (10050). When the Log Session step grew (the Club Arena sessions
// panel, #3294), the centred sheet reached the top of a 720px-tall desktop
// window and its title and Close went under the header: e2e/029 "Tournament
// entry names its controls" could not click Close (header controls
// intercepted the pointer). It must clear the header and stay under the toast
// layer (100000) so a save error is still seen.
//
// #3338 found the same defect in three more Bankroll modals, and the receipt
// scanner (9000) and Recent Activity (9999) were still below the header after
// it. Every full-screen overlay in Bankroll and Toke now takes its level from
// ONE token, Z_INDEX.ABOVE_GLOBAL_HEADER in src/lib/zIndexAuthority.js, and the
// sweep below fails on any new one that writes its own number instead.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(join(root, rel), 'utf8');

const src = read('src/components/bankroll/LogEntryModal.jsx');
const header = read('src/components/ui/UniversalHeader.js');
const toasts = read('src/components/ui/ToastContainer.js');
const authority = read('src/lib/zIndexAuthority.js');

const headerZ = Number(header.match(/\.approved-global-header \{[^}]*z-index: (\d+);/)?.[1]);
const toastZ = Number(toasts.match(/zIndex: (\d+),/)?.[1]);
const tokenOf = (name) => Number(authority.match(new RegExp('^\\s*' + name + ': (\\d+),', 'm'))?.[1]);
const ABOVE = tokenOf('ABOVE_GLOBAL_HEADER');
const TOKEN_USE = /zIndex: Z_INDEX\.ABOVE_GLOBAL_HEADER\b/;

// Each full-screen overlay with its own Close (or Cancel) control, and the
// text that identifies its style object in the file.
const JS_OVERLAYS = [
  ['src/components/bankroll/LogEntryModal.jsx', /const styles = \{\s*overlay: \{/],
  ['src/components/bankroll/BankrollProjection.jsx', /overlay: \{/],
  ['src/components/bankroll/StartingBankrollModal.jsx', /overlay: \{/],
  ['src/components/bankroll/ManageVenuesModal.jsx', /overlay: \{/],
  ['src/components/bankroll/LocationMapPicker.jsx', /const styles = \{\s*overlay: \{/],
  ['src/components/bankroll/StakingTracker.jsx', /modalOverlay: \{/],
  ['src/components/bankroll/SessionHandReview.jsx', /modalOverlay: \{/],
  ['src/components/bankroll/SavedReceipts.jsx', /lightbox: \{/],
  ['src/components/bankroll/TokeTracker.jsx', /lightboxOverlay: \{/],
  // The receipt scanner sheet (ReceiptScannerSheet draws styles.scannerModal).
  ['src/components/bankroll/sections/bankrollPageStyles.js', /scannerModal: \{/],
  // Recent Activity (View All).
  ['src/components/bankroll/sections/DashboardSection.jsx', /\{showAllEntries && \(/],
  ['src/components/bankroll/sections/RuleViolationsPopup.jsx', /<motion\.div/],
  ['src/components/bankroll/sections/LogSignInPrompt.jsx', /<motion\.div/],
];

// CSS cannot import the token, so its literal must equal it.
const CSS_OVERLAYS = [
  // Toke shift overlays: End Down, Add Expense, Double Down (all portaled).
  ['src/components/bankroll/toke/ShiftConsole.module.css', '.overlay'],
  // Bankroll data tools sheets: export, tax packet, import.
  ['src/components/bankroll/BankrollDataTools.module.css', '.scrim'],
];

// Full-screen fixed layers that keep a number of their own, and why.
const OWN_LEVEL = new Map([
  // Camera scanner, portaled to body from INSIDE the scanner sheet, so it must
  // sit above that sheet; the house full-screen level (below the toasts).
  ['src/components/bankroll/DocumentScanner.jsx', (z) => z > ABOVE && z < toastZ],
  // Day-close celebration flash: pointer-events none, no controls, decoration.
  ['src/components/bankroll/TokeTracker.jsx', (z, body) => /pointerEvents: 'none'/.test(body)],
]);

test('the token clears the global header and stays under the toasts', () => {
  assert.ok(headerZ > 0 && toastZ > 0, 'header and toast layers found');
  assert.equal(tokenOf('GLOBAL_HEADER'), headerZ, 'Z_INDEX.GLOBAL_HEADER is the header the page paints');
  assert.ok(ABOVE > headerZ, `ABOVE_GLOBAL_HEADER ${ABOVE} must beat the ${headerZ} global header`);
  assert.ok(ABOVE < toastZ, `ABOVE_GLOBAL_HEADER ${ABOVE} must stay under the ${toastZ} toast layer`);
});

test('the Log sheet overlay paints above the global header and below the toasts', () => {
  const overlay = src.match(/const styles = \{\s*overlay: \{[\s\S]*?zIndex: ([^,\n]+),/);
  assert.ok(overlay, 'LogEntryModal declares its overlay zIndex');
  assert.equal(overlay[1], 'Z_INDEX.ABOVE_GLOBAL_HEADER');
});

test('every Bankroll and Toke overlay takes its level from Z_INDEX.ABOVE_GLOBAL_HEADER', () => {
  // The same defect, next to arrive: Bankroll Projection's overlay sat at 100
  // and e2e/029 "A bookmarked projection opens its popup" could not click its
  // Close either; then the scanner (9000) and Recent Activity (9999).
  for (const [file, anchor] of JS_OVERLAYS) {
    const text = read(file);
    assert.match(text, /import \{ Z_INDEX \} from '(\.\.\/)+lib\/zIndexAuthority';/, file + ' imports the token');
    const at = text.search(anchor);
    assert.ok(at >= 0, file + ' still draws the overlay this law names');
    const z = text.slice(at, at + 1400).match(/zIndex: ([^,\n]+),/)?.[1];
    assert.equal(z, 'Z_INDEX.ABOVE_GLOBAL_HEADER', file + ' overlay uses the token, not a number');
  }
  for (const [file, selector] of CSS_OVERLAYS) {
    const text = read(file);
    const rule = text.match(new RegExp('(^|\\n)\\' + selector + '\\s*\\{([^}]*)\\}'))?.[2] || '';
    assert.match(rule, /position:\s*fixed/, file + ' ' + selector + ' is the fixed overlay');
    assert.equal(Number(rule.match(/z-index:\s*(\d+)/)?.[1]), ABOVE, file + ' ' + selector + ' equals Z_INDEX.ABOVE_GLOBAL_HEADER');
  }
});

// Every file in the Bankroll and Toke areas, so a NEW overlay that writes its
// own number below the header fails here before it ships.
function walk(dir, out = []) {
  for (const name of readdirSync(join(root, dir))) {
    const rel = join(dir, name);
    if (statSync(join(root, rel)).isDirectory()) walk(rel, out);
    else if (/\.(jsx?|mjs|css)$/.test(name)) out.push(rel);
  }
  return out;
}

const AREA = [
  ...walk('src/components/bankroll'),
  ...walk('pages/hub/toke-tracker'),
  ...walk('pages/hub/bankroll-manager'),
  'pages/hub/bankroll-manager.js',
  'pages/hub/bankroll.js',
  ...readdirSync(join(root, 'src/styles/worlds')).filter((n) => /^(bankroll|toke)/.test(n)).map((n) => 'src/styles/worlds/' + n),
];

const FULL_SCREEN = /position:\s*['"]?fixed/;
const COVERS = /inset:\s*['"]?0\b|top:\s*0\b[\s\S]*bottom:\s*0\b|bottom:\s*0\b[\s\S]*top:\s*0\b/;

test('no full-screen Bankroll or Toke layer writes its own number', () => {
  assert.ok(AREA.length > 50, `the sweep reads the Bankroll and Toke areas (found ${AREA.length} files)`);
  const found = [];
  const problems = [];
  for (const file of AREA) {
    const text = read(file);
    // A layer is the flat style object or CSS rule around its z-index.
    for (const m of text.matchAll(/zIndex:\s*([^,}\n]+)|z-index:\s*([^;}\n]+)/g)) {
      const open = text.lastIndexOf('{', m.index);
      const close = text.indexOf('}', m.index);
      const body = text.slice(open, close);
      if (!FULL_SCREEN.test(body) || !COVERS.test(body)) continue;
      const value = (m[1] || m[2]).trim().replace(/\s*!important$/, '');
      found.push(relative(root, join(root, file)) + ' ' + value);
      if (value === 'Z_INDEX.ABOVE_GLOBAL_HEADER' || Number(value) === ABOVE) continue;
      const own = OWN_LEVEL.get(file);
      if (own && /^\d+$/.test(value) && own(Number(value), body)) continue;
      problems.push(`${file}: full-screen layer at ${value} (use Z_INDEX.ABOVE_GLOBAL_HEADER)`);
    }
  }
  assert.ok(found.length >= JS_OVERLAYS.length + CSS_OVERLAYS.length, 'the sweep finds the overlays this law names: ' + found.join(', '));
  assert.deepEqual(problems, []);
});
