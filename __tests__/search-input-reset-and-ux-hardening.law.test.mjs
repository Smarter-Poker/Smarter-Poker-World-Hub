import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { createRequire } from 'node:module';

import {
  PERSISTED_SEARCH_TEXT_KEYS,
  sanitizePersistedFilterObject,
  parseSanitizedPersistedFilters,
  isSearchInputElement,
  clearControlledSearchInput,
  resetAllSearchInputsInDocument,
  handleSearchInputEscape,
  installGlobalSearchInputHardening,
} from '../src/lib/searchInputHardening.mjs';

const require = createRequire(import.meta.url);
const parser = require('@babel/parser');
const ROOT = process.cwd();

function readRel(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function walkCodeFiles(dir, out = []) {
  const abs = path.join(ROOT, dir);
  if (!fs.existsSync(abs)) return out;
  for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
    if (ent.name === 'node_modules' || ent.name.startsWith('.')) continue;
    const rel = path.join(dir, ent.name);
    if (ent.isDirectory()) walkCodeFiles(rel, out);
    else if (/\.(js|jsx|ts|tsx)$/.test(ent.name)) out.push(rel);
  }
  return out;
}

function getAttr(openingEl, name) {
  return openingEl.attributes.find(
    (a) => a.type === 'JSXAttribute' && a.name?.name === name
  );
}

function getStaticString(attr, src) {
  if (!attr || !attr.value) return '';
  if (attr.value.type === 'StringLiteral') return attr.value.value;
  if (attr.value.type === 'JSXExpressionContainer') {
    const expr = attr.value.expression;
    if (expr.type === 'StringLiteral') return expr.value;
    return src.slice(expr.start, expr.end);
  }
  return '';
}

function isSearchOpeningEl(openingEl, src) {
  if (openingEl.name.type !== 'JSXIdentifier' || openingEl.name.name !== 'input') return false;
  const typeVal = getStaticString(getAttr(openingEl, 'type'), src).toLowerCase();
  if (['checkbox', 'radio', 'file', 'hidden', 'number', 'date', 'time', 'datetime-local', 'range', 'color', 'password', 'email', 'tel'].includes(typeVal)) {
    return false;
  }
  if (typeVal === 'search') return true;
  const roleVal = getStaticString(getAttr(openingEl, 'role'), src).toLowerCase();
  const placeholder = getStaticString(getAttr(openingEl, 'placeholder'), src);
  const ariaLabel = getStaticString(getAttr(openingEl, 'aria-label'), src);
  const idVal = getStaticString(getAttr(openingEl, 'id'), src);
  const nameVal = getStaticString(getAttr(openingEl, 'name'), src);
  const classVal = getStaticString(getAttr(openingEl, 'className'), src);
  const valExpr = getAttr(openingEl, 'value')?.value?.type === 'JSXExpressionContainer'
    ? src.slice(getAttr(openingEl, 'value').value.expression.start, getAttr(openingEl, 'value').value.expression.end)
    : '';
  if (/\bsearch\b/i.test(placeholder) || /\bfilter\b/i.test(placeholder)) return true;
  if (/\bsearch\b/i.test(ariaLabel) || /\bfilter\b/i.test(ariaLabel)) return true;
  if (/search/i.test(idVal) || /search/i.test(nameVal) || /search/i.test(classVal)) return true;
  if (/^(search|searchQuery|searchTerm|searchText|filterQuery|filterText)$/i.test(valExpr.trim())) return true;
  if (roleVal === 'searchbox') return true;
  return false;
}

function visitAst(node, fn) {
  if (!node || typeof node !== 'object') return;
  fn(node);
  for (const key of Object.keys(node)) {
    if (key === 'loc' || key === 'comments' || key === 'tokens') continue;
    const child = node[key];
    if (Array.isArray(child)) {
      for (const item of child) visitAst(item, fn);
    } else if (child && typeof child === 'object' && typeof child.type === 'string') {
      visitAst(child, fn);
    }
  }
}

test('sanitizePersistedFilterObject purges free-text search fields while preserving non-text filter preferences', () => {
  const dirty = {
    radius: 50,
    venueType: 'casino',
    gameType: 'nlh',
    stakes: '2/5',
    selectedState: 'NV',
    sort: 'distance',
    hasTournaments: true,
    search: 'Bellagio 2/5',
    searchQuery: 'Aria',
    query: 'WSOP',
    q: 'Venetian',
    filterText: 'PLO',
    nested: {
      category: 'gto',
      searchTerm: 'river bluff',
      clubShopSearch: 'hoodie',
    },
    tags: ['live', 'deepstack'],
  };

  const clean = sanitizePersistedFilterObject(dirty);
  assert.equal(clean.search, '');
  assert.equal(clean.searchQuery, '');
  assert.equal(clean.query, '');
  assert.equal(clean.q, '');
  assert.equal(clean.filterText, '');
  assert.equal(clean.nested.searchTerm, '');
  assert.equal(clean.nested.clubShopSearch, '');

  // Legitimate non-text preferences are preserved untouched
  assert.equal(clean.radius, 50);
  assert.equal(clean.venueType, 'casino');
  assert.equal(clean.gameType, 'nlh');
  assert.equal(clean.stakes, '2/5');
  assert.equal(clean.selectedState, 'NV');
  assert.equal(clean.sort, 'distance');
  assert.equal(clean.hasTournaments, true);
  assert.equal(clean.nested.category, 'gto');
  assert.deepEqual(clean.tags, ['live', 'deepstack']);

  for (const key of PERSISTED_SEARCH_TEXT_KEYS) {
    const res = sanitizePersistedFilterObject({ [key]: 'typed text', keepMe: 42 });
    assert.equal(res[key], '', `key ${key} must be normalized to empty string`);
    assert.equal(res.keepMe, 42);
  }

  const parsed = parseSanitizedPersistedFilters(
    JSON.stringify({ radius: 100, search: 'stale text', searchQuery: 'stale 2', gameType: 'plo' }),
    { radius: 50 }
  );
  assert.deepEqual(parsed, { radius: 100, search: '', searchQuery: '', gameType: 'plo' });
  assert.deepEqual(parseSanitizedPersistedFilters('{bad json', { radius: 25 }), { radius: 25 });
});

test('global bfcache pageshow reset and Escape-to-clear work on search inputs without disturbing other inputs', () => {
  const dispatched = [];
  function makeMockInput(attrs, initialValue) {
    return {
      tagName: 'INPUT',
      type: attrs.type || 'text',
      value: initialValue,
      getAttribute(name) {
        return attrs[name] ?? null;
      },
      dispatchEvent(ev) {
        dispatched.push({ target: this, type: ev.type });
        return true;
      },
    };
  }

  const searchBox = makeMockInput({ type: 'search', placeholder: 'Search Venues...' }, 'Bellagio');
  const filterBox = makeMockInput({ type: 'text', 'aria-label': 'Filter Players' }, 'Daniel');
  const emailBox = makeMockInput({ type: 'email', placeholder: 'you@example.com' }, 'player@smarter.poker');
  const passwordBox = makeMockInput({ type: 'password', placeholder: 'Search not really' }, 'secret123');

  assert.equal(isSearchInputElement(searchBox), true);
  assert.equal(isSearchInputElement(filterBox), true);
  assert.equal(isSearchInputElement(emailBox), false);
  assert.equal(isSearchInputElement(passwordBox), false);

  const listeners = new Map();
  const mockDoc = {
    querySelectorAll() {
      return [searchBox, filterBox, emailBox, passwordBox];
    },
    addEventListener(type, fn) {
      listeners.set(`doc:${type}`, fn);
    },
    removeEventListener(type) {
      listeners.delete(`doc:${type}`);
    },
  };
  const mockWin = {
    addEventListener(type, fn) {
      listeners.set(`win:${type}`, fn);
    },
    removeEventListener(type) {
      listeners.delete(`win:${type}`);
    },
  };

  const cleanup = installGlobalSearchInputHardening(mockDoc, mockWin);

  // Non-persisted pageshow does NOT wipe active render
  listeners.get('win:pageshow')({ persisted: false });
  assert.equal(searchBox.value, 'Bellagio');

  // Persisted bfcache pageshow clears all search inputs while keeping email/password intact
  listeners.get('win:pageshow')({ persisted: true });
  assert.equal(searchBox.value, '');
  assert.equal(filterBox.value, '');
  assert.equal(emailBox.value, 'player@smarter.poker');
  assert.equal(passwordBox.value, 'secret123');
  assert.ok(dispatched.some((d) => d.target === searchBox && d.type === 'input'));

  // Escape key clears non-empty search input and stops propagation (preventing modal dismissal on 1st Escape)
  searchBox.value = 'Wynn';
  let prevented = false;
  let stopped = false;
  const handled = handleSearchInputEscape({
    key: 'Escape',
    defaultPrevented: false,
    target: searchBox,
    preventDefault() { prevented = true; },
    stopPropagation() { stopped = true; },
  });
  assert.equal(handled, true);
  assert.equal(searchBox.value, '');
  assert.equal(prevented, true);
  assert.equal(stopped, true);

  // Second Escape on now-empty search input is NOT swallowed so parent modal can close
  prevented = false;
  stopped = false;
  const secondPress = handleSearchInputEscape({
    key: 'Escape',
    defaultPrevented: false,
    target: searchBox,
    preventDefault() { prevented = true; },
    stopPropagation() { stopped = true; },
  });
  assert.equal(secondPress, false);
  assert.equal(prevented, false);
  assert.equal(stopped, false);

  assert.equal(clearControlledSearchInput(emailBox), false);
  assert.equal(resetAllSearchInputsInDocument(null), 0);

  cleanup();
  assert.equal(listeners.size, 0);
});

test('persistence authorities strip free-text search queries while preserving recent-search chip lists', () => {
  const checks = [
    ['src/lib/appSettingsSync.js', /sanitizePersistedFilterObject/],
    ['src/hooks/usePersistedFilters.js', /sanitizePersistedFilterObject/],
    ['src/hooks/usePersistedState.js', /sanitizePersistedFilterObject/],
    ['src/stores/newsStore.js', /merge:\s*\(persistedState,\s*currentState\)\s*=>[\s\S]*?searchQuery:\s*''/],
    ['src/stores/radarStore.js', /sanitizePersistedFilterObject/],
    ['pages/hub/commander/hand-history/index.js', /usePersistedFilters\('commander-hand-history',\s*\{\s*filter:\s*'all'\s*\}\)/],
    ['pages/hub/poker-near-me/[pnmTab].js', /parseSanitizedPersistedFilters/],
    ['pages/hub/poker-near-me/[pnmTab].js', /sanitizePersistedFilterObject/],
    ['pages/hub/poker-near-me/lobby.js', /parseSanitizedPersistedFilters/],
    ['pages/hub/poker-near-me/lobby.js', /sanitizePersistedFilterObject/],
  ];
  for (const [rel, pattern] of checks) {
    assert.match(readRel(rel), pattern, `${rel} must sanitize persisted filter state`);
  }

  // Recent-search chip history keys remain intact for explicit click-only selection
  assert.match(readRel('pages/hub/poker-near-me/[pnmTab].js'), /sp-search-history/);
  assert.match(readRel('src/components/poker-near-me/GlobalSearchOverlay.jsx'), /pnm_recent_searches/);
});

test('modals reset search on close (!isOpen) and multi-tab pages reset search on sub-tab switch', () => {
  const modalAndTabContracts = [
    ['src/components/poker-near-me/GlobalSearchOverlay.jsx', /if \(!isOpen\)\s*\{[\s\S]{0,260}setLocalQuery\(''\)/],
    ['src/world/components/GlobalSearch.tsx', /if \(!isOpen\)\s*\{\s*setQuery\(''\)/],
    ['src/components/ui/HamburgerMenu.jsx', /if \(isOpen\)\s*setEverOpened\(true\);\s*else\s*setQuery\(''\)/],
    ['src/components/ui/InviteFriendsModal.jsx', /if \(!isOpen\)\s*\{\s*setQ\(''\)/],
    ['src/components/store/DiamondWalletModal.jsx', /if \(!isOpen\)\s*\{[\s\S]{0,600}setSearchQuery\(''\)/],
    ['src/components/social/GoLiveModal.jsx', /if \(!isOpen\)\s*\{\s*setSearch\(''\)/],
    ['src/components/social/GoLiveModal.jsx', /if \(!isOpen\)\s*\{\s*setGuestSearch\(''\)/],
    ['src/components/social/LiveViewerList.jsx', /if \(!isOpen\)\s*\{\s*setSearch\(''\)/],
    ['src/components/poker-near-me/ReportGameModal.jsx', /if \(!isOpen\)\s*\{[\s\S]{0,120}setVenueSearch\(''\)/],
    ['src/components/training/academy/LingoEncyclopediaModal.jsx', /if \(!isOpen\)\s*\{\s*setQuery\(''\)/],
    ['pages/hub/poker-near-me/lobby.js', /closeGlobalSearchOverlay/],
    ['pages/hub/poker-near-me/[pnmTab].js', /event\?\.persisted[\s\S]{0,160}setSearchQuery\(''\)/],
    ['pages/hub/friends.js', /setSearchQuery\(''\);[\s\S]{0,140}\[activeTab\]/],
    ['pages/hub/diamond-store.js', /setClubShopSearch\(''\);[\s\S]{0,80}\[activeTab,\s*clubShopSubTab\]/],
    ['pages/hub/social-media/index.js', /if \(!showGlobalSearch\)\s*\{\s*setGlobalSearchQuery\(''\)/],
    ['pages/hub/messenger.js', /if \(!showMessageSearch\)\s*setMessageSearchQuery\(''\)/],
    ['src/components/store/MerchStore.jsx', /setSearchQuery\(''\)/],
    ['src/components/trivia/TriviaLobby.jsx', /setSearchQuery\(''\)/],
  ];
  for (const [rel, pattern] of modalAndTabContracts) {
    assert.match(readRel(rel), pattern, `${rel} must reset search input on modal close or sub-tab switch`);
  }
});

test('AST law: every search <input> across pages/ and src/ enforces autoComplete="off", spellCheck={false}, Escape-to-clear, and mobile font-size >= 16px', () => {
  const files = ['pages', 'src'].flatMap((dir) => walkCodeFiles(dir));
  let searchInputCount = 0;
  const violations = [];

  for (const rel of files) {
    const src = readRel(rel);
    if (!src.includes('<input')) continue;
    const ast = parser.parse(src, {
      sourceType: 'module',
      plugins: ['jsx', 'typescript'],
    });

    const styleObjectsByName = new Map();
    visitAst(ast, (node) => {
      if (node.type === 'ObjectProperty' && node.value?.type === 'ObjectExpression') {
        const k = node.key.name || node.key.value;
        if (k) styleObjectsByName.set(k, node.value);
      } else if (
        node.type === 'VariableDeclarator' &&
        node.id.type === 'Identifier' &&
        node.init?.type === 'ObjectExpression'
      ) {
        styleObjectsByName.set(node.id.name, node.init);
      }
    });

    visitAst(ast, (node) => {
      if (node.type !== 'JSXOpeningElement') return;
      if (!isSearchOpeningEl(node, src)) return;
      searchInputCount++;
      const loc = `${rel}:${node.loc.start.line}`;

      const autoAttr = getAttr(node, 'autoComplete');
      if (!autoAttr || getStaticString(autoAttr, src) !== 'off') {
        violations.push(`${loc} missing autoComplete="off"`);
      }

      const spellAttr = getAttr(node, 'spellCheck');
      if (
        !spellAttr ||
        spellAttr.value?.type !== 'JSXExpressionContainer' ||
        spellAttr.value.expression.type !== 'BooleanLiteral' ||
        spellAttr.value.expression.value !== false
      ) {
        violations.push(`${loc} missing spellCheck={false}`);
      }

      const keyAttr = getAttr(node, 'onKeyDown');
      if (!keyAttr) {
        violations.push(`${loc} missing onKeyDown Escape-to-clear handler`);
      }

      const classAttr = getAttr(node, 'className');
      if (classAttr && /\btext-(?:xs|sm)\b/.test(src.slice(classAttr.start, classAttr.end))) {
        violations.push(`${loc} uses small Tailwind text-xs/text-sm class on search input`);
      }

      const styleAttr = getAttr(node, 'style');
      if (styleAttr?.value?.type === 'JSXExpressionContainer') {
        const sExpr = styleAttr.value.expression;
        let obj = null;
        if (sExpr.type === 'ObjectExpression') obj = sExpr;
        else if (sExpr.type === 'MemberExpression' && sExpr.property.type === 'Identifier') {
          obj = styleObjectsByName.get(sExpr.property.name) || null;
        } else if (sExpr.type === 'Identifier') {
          obj = styleObjectsByName.get(sExpr.name) || null;
        }
        if (obj) {
          for (const prop of obj.properties) {
            if (prop.type === 'ObjectProperty' && (prop.key.name === 'fontSize' || prop.key.value === 'fontSize')) {
              const vCode = src.slice(prop.value.start, prop.value.end);
              const m = vCode.match(/^['"]?(\d+(?:\.\d+)?)(px|rem)?['"]?$/);
              if (m) {
                const n = Number(m[1]);
                const unit = m[2] || 'px';
                if ((unit === 'px' && n < 16) || (unit === 'rem' && n < 1)) {
                  violations.push(`${loc} sets fontSize ${vCode} (< 16px triggers iOS Safari auto-zoom)`);
                }
              }
            }
          }
        }
      }
    });
  }

  assert.ok(searchInputCount >= 135, `expected >= 135 search inputs scanned, found ${searchInputCount}`);
  assert.deepEqual(violations, []);

  // Verify global mobile CSS rule & _app.js installation
  assert.match(readRel('src/index.css'), /@media\s*\(max-width:\s*768px\)[\s\S]*font-size:\s*max\(16px,\s*1rem\)\s*!important/);
  assert.match(readRel('pages/_app.js'), /import\('\.\.\/src\/lib\/searchInputHardening\.mjs'\)/);
});
