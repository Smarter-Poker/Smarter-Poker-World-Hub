/**
 * __tests__/commander-member-detail-panel-hardening.test.mjs
 *
 * Forensic hardening regression test for vendored MemberDetailPanel.jsx:
 *   - All relative imports resolve on disk (prevents broken upstream imports)
 *   - POST /api/commander/staff/verify-pin sends `purpose: 'override'`
 *   - PUT /api/commander/members/:id forwards `x-staff-override` header and `override_staff_session`
 *   - Enforces `CASHIER_VIEW_ROLES` for desk edits and `MANAGER_ROLES` for restricted changes
 *   - HTTP >= 500 and HTTP 429 preserve entered PIN digits with House Title Case messages
 *   - Accurate modal heading ('Manager PIN Required' vs 'Verify Staff PIN')
 */

import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PANEL_PATH = path.join(ROOT, 'vendor/commander-shared/src/components/commander/members/MemberDetailPanel.jsx');
const GATE_PATH = path.join(ROOT, 'vendor/commander-shared/src/lib/gates/premiumFeatureGate.js');
const panelSrc = fs.readFileSync(PANEL_PATH, 'utf8');

function resolveLocalImport(fromFile, specifier) {
  const base = path.resolve(path.dirname(fromFile), specifier);
  for (const ext of ['', '.js', '.jsx', '.ts', '.tsx', '.mjs', '/index.js', '/index.jsx', '/index.ts', '/index.tsx']) {
    if (fs.existsSync(base + ext) && fs.statSync(base + ext).isFile()) {
      return base + ext;
    }
  }
  return null;
}

function loadMemberPanelHelpers() {
  const startIdx = panelSrc.indexOf('const RESTRICTED_MEMBER_STATUSES =');
  const endIdx = panelSrc.indexOf('const US_STATES =');
  assert.ok(startIdx > -1 && endIdx > startIdx, 'MemberDetailPanel helper block boundaries must exist');
  const helperBlock = panelSrc.slice(startIdx, endIdx);
  const factory = new Function(`
    ${helperBlock}
    return {
      RESTRICTED_MEMBER_STATUSES,
      CASHIER_VIEW_ROLES,
      MANAGER_ROLES,
      MANAGER_ONLY_BALANCE_FIELDS,
      PIN_SERVER_ERROR_MESSAGE,
      PIN_RATE_LIMIT_FALLBACK,
      requiresManagerPinForEdit,
      classifyMemberPinResponse,
    };
  `);
  return factory();
}

test('vendored MemberDetailPanel and premiumFeatureGate have zero broken relative imports', () => {
  for (const file of [PANEL_PATH, GATE_PATH]) {
    const src = fs.readFileSync(file, 'utf8');
    const relImports = [...src.matchAll(/from\s+['"](\.\.?\/[^'"]+)['"]/g)].map((m) => m[1]);
    assert.ok(relImports.length > 0, `expected relative imports in ${path.relative(ROOT, file)}`);
    for (const spec of relImports) {
      assert.ok(
        resolveLocalImport(file, spec),
        `broken relative import ${spec} in ${path.relative(ROOT, file)}`
      );
    }
  }
});

test('MemberDetailPanel sends purpose: override, forwards x-staff-override and override_staff_session, and shows accurate heading', () => {
  assert.match(panelSrc, /purpose:\s*'override'/);
  assert.match(panelSrc, /override_staff_session\s*[:=]\s*pinData\.staff\?\.sig \? pinData\.staff : undefined/);
  assert.match(panelSrc, /putHeaders\['x-staff-override'\] = JSON\.stringify\(pinData\.staff\)/);
  assert.match(panelSrc, /CASHIER_VIEW_ROLES = \['owner', 'manager', 'admin', 'gm', 'dualrate', 'floor', 'cashier'\]/);
  assert.match(panelSrc, /MANAGER_ROLES = \['owner', 'manager', 'admin'\]/);
  assert.match(panelSrc, /managerPinRequired \? 'Manager PIN Required' : 'Verify Staff PIN'/);
});

test('MemberDetailPanel PIN response classifier and manager-role escalation behave accurately', () => {
  const {
    CASHIER_VIEW_ROLES,
    MANAGER_ROLES,
    PIN_SERVER_ERROR_MESSAGE,
    requiresManagerPinForEdit,
    classifyMemberPinResponse,
  } = loadMemberPanelHelpers();

  assert.deepEqual(MANAGER_ROLES, ['owner', 'manager', 'admin']);
  assert.deepEqual(CASHIER_VIEW_ROLES, ['owner', 'manager', 'admin', 'gm', 'dualrate', 'floor', 'cashier']);

  // 5xx responses preserve PIN digits and show House Title Case error
  for (const status of [500, 502, 503, 504]) {
    const out = classifyMemberPinResponse(status, { success: false, error: 'Database Down' });
    assert.equal(out.ok, false);
    assert.equal(out.kind, 'server_error');
    assert.equal(out.preservePin, true);
    assert.equal(out.error, PIN_SERVER_ERROR_MESSAGE);
    assert.equal(out.error, 'Server Error Checking PIN. Try Again.');
  }

  // 429 surfaces rate-limit message and preserves digits
  const rlMsg = classifyMemberPinResponse(429, {
    success: false,
    error: { code: 'RATE_LIMITED', message: 'Too Many PIN Attempts - Wait 15 Minutes' },
  });
  assert.equal(rlMsg.ok, false);
  assert.equal(rlMsg.kind, 'rate_limited');
  assert.equal(rlMsg.preservePin, true);
  assert.equal(rlMsg.error, 'Too Many PIN Attempts - Wait 15 Minutes');

  const rlFallback = classifyMemberPinResponse(429, null);
  assert.equal(rlFallback.ok, false);
  assert.equal(rlFallback.preservePin, true);
  assert.equal(rlFallback.error, 'Too Many Attempts. Try Again Shortly.');

  // Invalid PIN clears digits
  const invalid = classifyMemberPinResponse(200, { success: true, data: { valid: false, staff: null } });
  assert.equal(invalid.ok, false);
  assert.equal(invalid.kind, 'invalid_pin');
  assert.equal(invalid.preservePin, false);
  assert.equal(invalid.error, 'Invalid PIN');

  // Valid override PIN succeeds
  const valid = classifyMemberPinResponse(200, {
    success: true,
    data: { valid: true, staff: { id: 's1', role: 'cashier', sig: 'sig123', override: true } },
  });
  assert.equal(valid.ok, true);
  assert.equal(valid.kind, 'valid');
  assert.equal(valid.pinData.staff.role, 'cashier');

  // Manager-only mutation rules
  const member = {
    id: 'm1',
    first_name: 'Alex',
    last_name: 'River',
    phone: '555-0100',
    membership_tier: 'daily',
    membership_status: 'active',
  };
  const baseForm = {
    first_name: 'Alex',
    last_name: 'River',
    phone: '555-0100',
    membership_tier: 'daily',
    membership_status: 'active',
  };

  assert.equal(requiresManagerPinForEdit(member, { ...baseForm, phone: '555-0199' }), false);
  assert.equal(requiresManagerPinForEdit(member, { ...baseForm, membership_tier: 'monthly' }), true);
  assert.equal(requiresManagerPinForEdit(member, { ...baseForm, membership_status: 'banned' }), true);
  assert.equal(requiresManagerPinForEdit(member, { ...baseForm, membership_status: 'suspended' }), true);
  assert.equal(requiresManagerPinForEdit(member, { ...baseForm, membership_status: 'self_excluded' }), true);
  assert.equal(
    requiresManagerPinForEdit({ ...member, membership_status: 'banned' }, { ...baseForm, membership_status: 'active' }),
    true
  );
  assert.equal(requiresManagerPinForEdit(member, { ...baseForm, comp_balance: 50 }), true);
});

test('vendored MemberDetailPanel, CommanderLayout, and auth enforce strict 4-digit PINs, touch keypad, and cross-tab auth sync', () => {
  const layoutPath = path.join(ROOT, 'vendor/commander-shared/src/components/commander/shared/CommanderLayout.jsx');
  const authPath = path.join(ROOT, 'vendor/commander-shared/src/lib/commander/auth.js');
  const layoutSrc = fs.readFileSync(layoutPath, 'utf8');
  const authSrc = fs.readFileSync(authPath, 'utf8');

  // Relative imports resolve cleanly for CommanderLayout and auth too
  for (const file of [layoutPath, authPath]) {
    const src = fs.readFileSync(file, 'utf8');
    const relImports = [...src.matchAll(/from\s+['"](\.\.?\/[^'"]+)['"]/g)].map((m) => m[1]);
    for (const spec of relImports) {
      assert.ok(resolveLocalImport(file, spec), `broken relative import ${spec} in ${path.relative(ROOT, file)}`);
    }
  }

  // Strictly 4-digit PIN + touch keypad + 4 dots in MemberDetailPanel
  assert.match(panelSrc, /PIN_DIGITS_REGEX\s*=\s*\/\^\\d\{4\}\$\//);
  assert.match(panelSrc, /maxLength=\{?4\}?/);
  assert.match(panelSrc, /member-detail-pin-keypad/);
  assert.match(panelSrc, /member-detail-pin-dots/);
  assert.doesNotMatch(panelSrc, /[\u2013\u2014]/);

  // Strictly 4-digit PIN + cross-tab auth sync in CommanderLayout
  assert.match(layoutSrc, /PIN_DIGITS_REGEX\s*=\s*\/\^\\d\{4\}\$\//);
  assert.match(layoutSrc, /commander_auth_sync/);
  assert.match(layoutSrc, /commander_auth_sync_event/);
  assert.match(layoutSrc, /override_ended/);
  assert.match(layoutSrc, /maxLength=\{?4\}?/);

  // Strictly 4-digit PIN guard in vendored auth.js verifyPin
  assert.match(authSrc, /\/\^\\d\{4\}\$\//);
});
