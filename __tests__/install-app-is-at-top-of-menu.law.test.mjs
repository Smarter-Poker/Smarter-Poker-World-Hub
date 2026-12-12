/**
 * INSTALL APP IS AT THE TOP OF THE WORLD HUB HAMBURGER MENU, UNDER THE SEARCH BAR.
 *
 * Dan, 2026-12-12, verbatim: "PLace the 'install app' at the top of the menu
 * under the search bar."
 *
 * The drawer renders INSTALL_APP_MENU_ROW directly at the top of its non-search
 * body (immediately below .sp-command-search), ahead of Notifications, Academy
 * settings, shortcuts, profile, favourites, recents, and every config item.
 * Duplicate /hub/install rows are stripped from menu configs and recents so
 * Install App appears in exactly one place.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import {
  INSTALL_APP_HREF,
  isInstallAppHref,
  sanitizeFallbackMenuConfig,
  sanitizeProvidedMenuConfig,
} from '../src/config/fallbackMenuSafety.mjs';

const drawerSrc = readFileSync(new URL('../src/components/ui/HamburgerMenu.jsx', import.meta.url), 'utf8');
const menusSrc = readFileSync(new URL('../src/config/hamburgerMenus.js', import.meta.url), 'utf8');

const afterSearching = drawerSrc.slice(drawerSrc.indexOf('{searching ? ('));
const branch = afterSearching.search(/\n\s*\) : \(\n\s*<>/);
const nonSearchBody = branch > 0 ? afterSearching.slice(branch) : '';

test('INSTALL_APP_MENU_ROW is defined, labelled Install App, and targets an existing /hub/install page', () => {
  const def = drawerSrc.slice(drawerSrc.indexOf('export const INSTALL_APP_MENU_ROW'));
  assert.match(def, /label: 'Install App',/);
  assert.match(def, /href: '\/hub\/install',/);
  assert.equal(INSTALL_APP_HREF, '/hub/install');
  assert.ok(existsSync(new URL('../pages/hub/install.js', import.meta.url)),
    'the /hub/install destination page exists');
});

test('Install App renders directly under the search bar, ahead of Notifications and every other drawer block', () => {
  const searchAt = drawerSrc.indexOf('className="sp-command-search"');
  const searchingAt = drawerSrc.indexOf('{searching ? (');
  assert.ok(searchAt > 0 && searchingAt > searchAt, 'the search bar precedes the drawer body');
  assert.ok(nonSearchBody, 'the non-search drawer body was found');

  const installAt = nonSearchBody.indexOf('renderNavigation(INSTALL_APP_MENU_ROW');
  assert.ok(installAt > 0, 'the drawer renders INSTALL_APP_MENU_ROW');

  for (const later of [
    'renderNavigation(NOTIFICATIONS_MENU_ROW',
    'shortcutItems.length > 0',
    'Favourites',
    'Recently visited',
    '{/* Menu Items */}',
  ]) {
    const at = nonSearchBody.indexOf(later);
    assert.ok(at > installAt, `Install App renders before ${later}`);
  }

  const before = nonSearchBody.slice(0, installAt);
  assert.doesNotMatch(before, /renderMenuItem|renderNavigation\((?!INSTALL_APP_MENU_ROW\b)/,
    'nothing renders a menu row ahead of Install App');
  assert.doesNotMatch(before, /&&\s*\(\s*$/,
    'Install App is unconditional so no world, config, or user state can hide it');
});

test('Install App remains searchable and active-route highlighted', () => {
  const searchBlock = drawerSrc.slice(
    drawerSrc.indexOf('const searchResults = useMemo'),
    drawerSrc.indexOf('const favItems = useMemo'),
  );
  assert.match(searchBlock, /INSTALL_APP_MENU_ROW/,
    'typing "install" in the drawer search bar finds Install App');
  const activeBlock = drawerSrc.slice(
    drawerSrc.indexOf('const activeMenuHref = useMemo'),
    drawerSrc.indexOf('const groupHasActiveRoute'),
  );
  assert.match(activeBlock, /INSTALL_APP_MENU_ROW/,
    'visiting /hub/install highlights the top Install App row');
});

test('no menu config duplicates /hub/install and fallback safety strips any legacy install rows', () => {
  assert.doesNotMatch(menusSrc, /createMenuItem\.navigation\([^)]*'\/hub\/install'/,
    'hamburgerMenus.js must not duplicate Install App at the bottom of menu configs');

  assert.equal(isInstallAppHref('/hub/install'), true);
  assert.equal(isInstallAppHref('/hub/install/'), true);
  assert.equal(isInstallAppHref('/hub/install?source=menu#top'), true);
  assert.equal(isInstallAppHref('/hub/install-guide'), false);

  const sample = {
    menuItems: [
      { type: 'section', label: 'Install' },
      { type: 'navigation', label: 'Install App', href: '/hub/install' },
      { type: 'divider' },
      { type: 'grid', items: [{ label: 'Install App', href: '/hub/install' }, { label: 'News', href: '/hub/news' }] },
      { type: 'divider' },
      { type: 'navigation', label: 'Install App', href: '/hub/install?from=old' },
    ],
    bottomLinks: [
      { label: 'Install App', href: '/hub/install' },
      { label: 'Help', href: '/hub/help' },
    ],
  };

  for (const sanitize of [sanitizeFallbackMenuConfig, sanitizeProvidedMenuConfig]) {
    const out = sanitize(sample);
    const allHrefs = [
      ...out.menuItems.flatMap((i) => (i.type === 'grid' ? i.items : [i])),
      ...out.bottomLinks,
    ].map((i) => i?.href).filter(Boolean);
    assert.ok(allHrefs.every((href) => !isInstallAppHref(href)), 'all /hub/install duplicates are stripped');
    assert.ok(!out.menuItems.some((i) => i.type === 'section' && i.label === 'Install'), 'empty section is dropped');
    assert.ok(out.menuItems.at(-1)?.type !== 'divider', 'no trailing divider is left behind');
  }
});
