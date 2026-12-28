import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (path) => readFileSync(join(ROOT, path), 'utf8');

const hamburger = read('src/components/ui/HamburgerMenu.jsx');
const pnmMenu = read('src/styles/worlds/poker-near-me-console-menu.css');
const geeves = read('src/components/ui/GeevesMenuWidget.jsx');
const reportBug = read('src/components/ui/ReportBugWidget.jsx');
const hubPageShell = read('src/components/ui/HubPageShell.jsx');
const universalHeader = read('src/components/ui/UniversalHeader.js');
const commandDock = read('src/components/ui/WorldCommandDock.jsx');
const triviaLobby = read('pages/hub/trivia/index.js');
const documentSource = read('pages/_document.js');
const hamburgerRegistry = read('src/config/hamburgerMenus.js');
const footerRegistry = JSON.parse(read('src/config/world-footer-navigation.json'));
const mobileBudget = JSON.parse(read('scripts/ci/mobile-budget.json'));

test('mobile budgets cover exactly the eleven non-Social World roots, Social Pages and the Equity Calculator', () => {
  const expectedRoots = [
    '/hub/bankroll-manager',
    '/hub/marketplace',
    '/hub/news',
    '/hub/personal-assistant',
    '/hub/poker-near-me',
    '/hub/poker-tools',
    '/hub/preflop-charts',
    '/hub/toke-tracker',
    '/hub/training',
    '/hub/trivia',
    '/hub/video-library',
  ];
  // Social Pages is where My Clubs lands; its row was measured under that name until 2026-12-28.
  // The other is not a World root either: it loads the Horse Brain engine on demand, and this row
  // keeps it from shipping the engine before first paint again.
  const extraRoutes = ['/hub/social-pages', '/hub/training/equity-calculator'];

  assert.deepEqual(Object.keys(mobileBudget.routes).sort(), [...expectedRoots, ...extraRoutes].sort());
  assert.equal(mobileBudget.routes['/hub/social-media'], undefined);
});

test('drawer-only widgets remain client-only dynamic imports', () => {
  for (const component of ['InviteFriendsModal', 'GeevesMenuWidget', 'ReportBugWidget']) {
    assert.match(
      hamburger,
      new RegExp(`const ${component} = dynamic\\(\\(\\) => import\\('\\./${component}'\\), \\{ ssr: false \\}\\);`),
    );
    assert.doesNotMatch(hamburger, new RegExp(`^import ${component} from`, 'm'));
  }
});

test('swipe-to-close excludes interactive controls and always clears cancelled gestures', () => {
  for (const selector of [
    '[data-hscroll]',
    'a',
    'button',
    'input',
    'textarea',
    'select',
    '[role="button"]',
    '[contenteditable="true"]',
  ]) {
    assert.ok(hamburger.includes(selector), `missing swipe exclusion: ${selector}`);
  }
  assert.match(hamburger, /const handleTouchCancel = \(\) => \{\s*touchStartRef\.current = null;\s*\};/);
  assert.match(hamburger, /onTouchCancel=\{handleTouchCancel\}/);
});

test('open drawer isolates obscured branches and restores their prior accessibility state', () => {
  assert.match(hamburger, /const changes = new Map\(\)/);
  assert.match(hamburger, /const isolateBranches = \(\) =>/);
  assert.match(hamburger, /new MutationObserver\(isolateBranches\)/);
  assert.match(hamburger, /branchObserver\.observe\(document\.body, \{ childList: true, subtree: true \}\)/);
  assert.match(hamburger, /branchObserver\.disconnect\(\)/);
  assert.match(hamburger, /sibling\.setAttribute\('inert', ''\)/);
  assert.match(hamburger, /sibling\.setAttribute\('aria-hidden', 'true'\)/);
  assert.match(hamburger, /inert: sibling\.hasAttribute\('inert'\)/);
  assert.match(hamburger, /ariaHidden: sibling\.getAttribute\('aria-hidden'\)/);
  assert.match(hamburger, /if \(!inert\) element\.removeAttribute\('inert'\)/);
  assert.match(hamburger, /if \(ariaHidden === null\) element\.removeAttribute\('aria-hidden'\)/);
  assert.match(hamburger, /else element\.setAttribute\('aria-hidden', ariaHidden\)/);
  assert.match(hamburger, /sibling\.matches\?\.\('\[data-world-command-child-overlay="true"\]'\)/);
  assert.match(hamburger, /sibling\.matches\?\.\('\[data-world-command-child-dialog="true"\]'\)/);
  assert.match(hamburger, /e\.target\?\.closest\?\.\('\[data-world-command-child-dialog="true"\]'\)/);
  assert.match(hamburger, /aria-hidden=\{childDialogOpen \? 'true' : undefined\}/);
  assert.match(hamburger, /inert=\{childDialogOpen \? '' : undefined\}/);
  assert.match(hamburger, /<ReportBugWidget onOpenChange=\{setChildDialogOpen\} \/>/);
});

test('adaptive mobile drawer keeps search, safe areas, and descriptions readable', () => {
  // Dan, 2026-11-05: the World Command rail must scroll away, never follow
  // the menu down. Neither the rail nor the search box may be sticky.
  assert.match(hamburger, /\.sp-command-utility-rail \{\s*position: relative;/);
  assert.doesNotMatch(hamburger, /position:\s*['"]?sticky/);
  // A world's own stylesheet must not pin it back (Poker Near Me's painted
  // console did until 2026-11-07): no rule for the rail or search in any
  // world stylesheet may make it sticky or fixed.
  const worldsDir = join(ROOT, 'src/styles/worlds');
  for (const file of readdirSync(worldsDir).filter((f) => f.endsWith('.css'))) {
    const css = readFileSync(join(worldsDir, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    for (const [, selector, body] of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
      if (!/\.sp-command-(utility-rail|search)\s*(,|$)/.test(selector.trim())) continue;
      assert.doesNotMatch(body, /position:\s*(sticky|fixed)/, `${file}: ${selector.trim().slice(-80)} pins the command rail`);
    }
  }
  assert.match(hamburger, /className="sp-command-search" style=\{\{[^}]*position: 'relative'/);
  assert.match(hamburger, /padding-right: env\(safe-area-inset-right, 0px\)/);
  assert.match(hamburger, /padding-bottom: calc\(24px \+ env\(safe-area-inset-bottom, 0px\)\) !important/);
  assert.match(hamburger, /padding-left: env\(safe-area-inset-left, 0px\)/);
  assert.match(
    hamburger,
    /\.sp-menu-description,\s*\.sp-drawer\[data-responsive-composition='adaptive'\] \.sp-grid-description \{\s*font-size: 12px !important;/,
  );
});

test('Poker Near Me narrow command descriptions retain the mobile readability floor', () => {
  const narrowRules = pnmMenu.slice(pnmMenu.indexOf('/* Narrow phones:'));
  for (const width of [389, 374]) {
    const block = narrowRules.match(new RegExp(`@container pnm-command-drawer \\(max-width: ${width}px\\)[\\s\\S]*?\\n\\}`));
    assert.ok(block, `missing narrow composition ${width}`);
    assert.match(block[0], /font-size: 12px !important;/);
    assert.doesNotMatch(block[0], /font-size: 11px/);
  }
  const compactStart = narrowRules.indexOf('@container pnm-command-drawer (max-width: 359px)');
  const compact = narrowRules.slice(compactStart, narrowRules.indexOf('@media', compactStart));
  assert.ok(compactStart >= 0, 'missing compact 359px composition');
  assert.match(compact, /--pnm-icon-size: 26px/);
  const compactTitle = compact.match(/\.sp-grid-tile > span:last-child > span:first-child \{[^}]*\}/);
  assert.ok(compactTitle, 'missing compact primary-title rule');
  assert.match(compactTitle[0], /font-size: 12px !important;/);
  assert.match(compactTitle[0], /white-space: normal;/);
  assert.doesNotMatch(compactTitle[0], /white-space: nowrap/);
});

test('Poker Near Me painted command drawer restores one continuous inward edge after its frame reset', () => {
  const resetIndex = pnmMenu.indexOf(".sp-drawer[data-pnm-console='painted-command-drawer-v1'] {");
  const leftIndex = pnmMenu.indexOf("[data-pnm-console='painted-command-drawer-v1'][data-direction='left']");
  const rightIndex = pnmMenu.indexOf("[data-pnm-console='painted-command-drawer-v1'][data-direction='right']");
  assert.ok(resetIndex >= 0 && leftIndex > resetIndex && rightIndex > resetIndex);
  assert.match(pnmMenu.slice(leftIndex, rightIndex), /border-right: 1px solid rgba\(170, 184, 196, 0\.38\) !important;/);
  assert.match(pnmMenu.slice(rightIndex), /border-left: 1px solid rgba\(170, 184, 196, 0\.38\) !important;/);
});

test('Geeves exposes its disclosure state and mobile-sized controls with reduced-motion scrolling', () => {
  assert.match(geeves, /const panelId = useId\(\)/);
  assert.match(geeves, /aria-expanded=\{isExpanded\}/);
  assert.match(geeves, /aria-controls=\{panelId\}/);
  assert.match(geeves, /id=\{panelId\}/);
  assert.match(geeves, /aria-hidden=\{!isExpanded\}/);
  assert.match(geeves, /hidden=\{!isExpanded\}/);
  assert.match(geeves, /matchMedia\?\.\('\(prefers-reduced-motion: reduce\)'\)\.matches/);
  assert.match(geeves, /scrollIntoView\(\{ behavior: reduceMotion \? 'auto' : 'smooth' \}\)/);
  assert.ok((geeves.match(/minHeight: 44/g) || []).length >= 2);
  assert.match(geeves, /fontSize: 16/);
  assert.match(geeves, /aria-label="Send Message To Geeves"/);
});

test('Report Bug is a portalled, focus-contained mobile dialog', () => {
  assert.match(reportBug, /import \{ createPortal \} from 'react-dom'/);
  assert.match(reportBug, /open && portalReady && createPortal\(/);
  assert.match(reportBug, /\), document\.body\)\}/);
  assert.match(reportBug, /role="dialog"/);
  assert.match(reportBug, /aria-modal="true"/);
  assert.match(reportBug, /data-world-command-child-dialog="true"/);
  assert.match(reportBug, /data-world-command-child-overlay="true"/);
  assert.match(reportBug, /onOpenChange\?\.\(open\)/);
  assert.match(reportBug, /if \(event\.key === 'Escape'\)[\s\S]*?handleClose\(\)/);
  assert.match(reportBug, /dialogRef\.current\.querySelectorAll\(FOCUSABLE\)/);
  assert.match(reportBug, /const previousFocus = document\.activeElement/);
  assert.match(reportBug, /const target = triggerRef\.current\?\.isConnected \? triggerRef\.current : previousFocus/);
  assert.match(reportBug, /closeRef\.current\?\.focus\(\)/);
  assert.ok((reportBug.match(/minHeight: 44/g) || []).length >= 6);
  assert.ok((reportBug.match(/fontSize: 16/g) || []).length >= 2);
  assert.match(reportBug, /padding: 'max\(16px, env\(safe-area-inset-top, 0px\)\)[^']*safe-area-inset-bottom/);
  assert.match(reportBug, /@media \(prefers-reduced-motion: reduce\)[\s\S]*?animation: none !important;[\s\S]*?transition: none !important;/);
});

test('HubPageShell clips horizontal overflow without creating a sticky-breaking vertical container', () => {
  assert.match(hubPageShell, /overflowX: 'clip'/);
  assert.match(hubPageShell, /overflowY: 'visible'/);
  assert.ok((hubPageShell.match(/overflow-x: hidden; overflow-x: clip;/g) || []).length >= 2);
});

test('Poker Near Me Events uses the canonical series route in both registries', () => {
  assert.match(
    hamburgerRegistry,
    /createMenuItem\.navigation\('Events', '\/hub\/poker-near-me\/series'\)/,
  );
  assert.doesNotMatch(hamburgerRegistry, /\/hub\/poker-near-me\/events/);

  const serializedFooterRegistry = JSON.stringify(footerRegistry);
  assert.match(serializedFooterRegistry, /"href":"\/hub\/poker-near-me\/series","label":"Events"/);
  assert.doesNotMatch(serializedFooterRegistry, /\/hub\/poker-near-me\/events/);
});

test('fallback-to-approved ownership handoff preserves an in-flight menu tap', () => {
  assert.match(universalHeader, /sp:open-approved-world-menu/);
  assert.match(universalHeader, /if \(onMenuClick && !ownsCanonicalMenu\) onMenuClick\(\)/);
  assert.match(commandDock, /const isOpenRef = useRef\(false\)/);
  assert.match(commandDock, /if \(isOpenRef\.current\)[\s\S]*?sp:open-approved-world-menu/);
  assert.match(
    commandDock,
    /if \(isOpenRef\.current && approvedTriggers\.length > 0\)[\s\S]*?setHasHeaderTrigger\(true\)/,
  );
  assert.match(commandDock, /window\.setInterval\(transferIfApprovedOwnerExists, 50\)/);
  assert.match(commandDock, /trigger\.getAttribute\('aria-expanded'\) === 'true' \|\| isTriggerUsable\(trigger\)/);
  assert.match(commandDock, /data-menu-symbol="hamburger"/);
});

test('Trivia keeps its approved header expansion state controlled by the page-owned drawer', () => {
  assert.match(
    triviaLobby,
    /<UniversalHeader[\s\S]*?commandMenuOpen=\{menuOpen\}[\s\S]*?onCommandMenuOpenChange=\{setMenuOpen\}[\s\S]*?onMenuClick=\{\(\) => setMenuOpen\(true\)\}/,
  );
});

test('font hydration visibility failsafe covers the nested World page wrapper', () => {
  assert.match(
    documentSource,
    /#__next > div > div:not\(\[class\]\)\[style\*="visibility:hidden"\]/,
  );
  assert.match(
    documentSource,
    /#__next > div > div:not\(\[class\]\)\[style\*="visibility: hidden"\]/,
  );
});
