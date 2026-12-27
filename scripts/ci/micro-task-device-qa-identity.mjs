#!/usr/bin/env node
/**
 * Isolated Micro Tasks real-device test account.
 * Address: micro-tasks-device@probe.smarter.poker
 * No password. Never the owner, brand, or an admin. Never funds Diamonds.
 */
import assert from 'node:assert/strict';
import { PROBE_ALLOWED_ACCOUNTS, isDedicatedProbeAccount } from '../../src/lib/probeIdentity.js';
import {
  DEVICE_TEST_ALIAS,
  DEVICE_TEST_EMAIL,
  DEVICE_TEST_PURPOSE,
} from '../../src/lib/offerwall/deviceTestKit.mjs';

const ADMIN_ROLES = ['admin', 'god', 'owner', 'super_admin', 'superadmin'];

export function assertDeviceTestUser(user) {
  const email = String(user?.email || '').trim().toLowerCase();
  assert.equal(email, DEVICE_TEST_EMAIL);
  assert.ok(isDedicatedProbeAccount(email) && !PROBE_ALLOWED_ACCOUNTS.includes(email));
  assert.equal(user?.app_metadata?.micro_task_device_test_fixture, true);
  assert.equal(user.app_metadata.purpose, DEVICE_TEST_PURPOSE);
  assert.ok(!ADMIN_ROLES.includes(String(user.app_metadata?.role || '').toLowerCase()));
  return user.id;
}

export async function findDeviceTestUser(admin, { maxPages = 50, perPage = 1000 } = {}) {
  for (let page = 1; page <= maxPages; page += 1) {
    const result = await admin.auth.admin.listUsers({ page, perPage });
    if (result.error) throw new Error('Device test fixture Auth inventory is unavailable');
    const users = result.data?.users;
    assert.ok(Array.isArray(users));
    const matches = users.filter((user) => user.email?.toLowerCase() === DEVICE_TEST_EMAIL);
    assert.ok(matches.length <= 1, 'Device test fixture identity is ambiguous');
    if (matches.length) {
      assertDeviceTestUser(matches[0]);
      return matches[0];
    }
    if (users.length < perPage) return null;
  }
  throw new Error('Bounded Auth inventory did not reach its terminal page');
}

export async function setupDeviceTestPlayer({ admin }) {
  let user = await findDeviceTestUser(admin);
  let created = false;
  if (!user) {
    const result = await admin.auth.admin.createUser({
      email: DEVICE_TEST_EMAIL,
      email_confirm: true,
      app_metadata: { micro_task_device_test_fixture: true, purpose: DEVICE_TEST_PURPOSE },
      user_metadata: { poker_alias: DEVICE_TEST_ALIAS, username: DEVICE_TEST_ALIAS, full_name: 'Micro Tasks Device QA' },
    });
    if (result.error) throw new Error('Device test fixture creation was not acknowledged');
    user = result.data?.user;
    created = true;
  }
  const confirmed = await admin.auth.admin.getUserById(user.id);
  if (confirmed.error) throw new Error('Device test fixture readback failed');
  const userId = assertDeviceTestUser(confirmed.data?.user);
  return { userId, email: DEVICE_TEST_EMAIL, created };
}
