/**
 * LAW: real-device certification stays off until a real phone records one
 * no-spend game and one survey. Simulated rows never certify.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DEVICE_TEST_EMAIL,
  certificationFromEvidence,
  isDeviceTestAccount,
  normalizeEvidenceInput,
  publicDeviceTestKit,
  rowCertifies,
} from '../src/lib/offerwall/deviceTestKit.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

const game = {
  id: 'g1', kind: 'no_spend_game', outcome: 'completed', device_class: 'ios',
  spent: false, real_device: true, simulated: false,
};
const survey = {
  id: 's1', kind: 'survey', outcome: 'completed', device_class: 'android',
  spent: false, real_device: true, simulated: false,
};

test('only the marked designated account opens the kit', () => {
  assert.equal(isDeviceTestAccount({
    email: DEVICE_TEST_EMAIL,
    app_metadata: { micro_task_device_test_fixture: true, purpose: 'micro-task-real-device-kit' },
  }), true);
  assert.equal(isDeviceTestAccount({ email: DEVICE_TEST_EMAIL, app_metadata: {} }), false);
  assert.equal(isDeviceTestAccount({ email: 'owner@example.com', app_metadata: { micro_task_device_test_fixture: true, purpose: 'micro-task-real-device-kit' } }), false);
});

test('simulated or spent rows never certify', () => {
  assert.equal(rowCertifies({ ...game, simulated: true, real_device: false }, 'no_spend_game'), false);
  assert.equal(rowCertifies({ ...game, spent: true }, 'no_spend_game'), false);
  assert.equal(rowCertifies({ ...game, real_device: false }, 'no_spend_game'), false);
  assert.equal(certificationFromEvidence([game]).certified, false);
  assert.equal(certificationFromEvidence([game, survey]).certified, true);
  assert.equal(publicDeviceTestKit({ visible: true, evidence: [] }).certified, false);
  assert.match(publicDeviceTestKit({ visible: true, evidence: [] }).certifiedNote, /Not Certified/);
});

test('a no-spend game cannot be recorded as spent, and a desktop is not a phone', () => {
  assert.equal(normalizeEvidenceInput({ kind: 'no_spend_game', outcome: 'completed', deviceClass: 'ios', spent: true, realDevice: true }).ok, false);
  assert.equal(normalizeEvidenceInput({ kind: 'survey', outcome: 'completed', deviceClass: 'desktop', realDevice: true }).ok, false);
  assert.equal(normalizeEvidenceInput({ kind: 'survey', outcome: 'completed', deviceClass: 'ios', realDevice: true, simulated: true }).ok, false);
});

test('the kit is wired to feed, APIs, admin, privacy deletion, and the evidence table', () => {
  assert.match(read('pages/api/offerwall/feed.js'), /confirmDeviceTestAccount/);
  assert.match(read('pages/api/offerwall/device-test.js'), /confirmDeviceTestAccount/);
  assert.match(read('pages/api/admin/micro-task-device-test.js'), /certificationFromEvidence/);
  assert.match(read('src/components/diamond-store/UnifiedEarnFeed.jsx'), /DeviceTestKit/);
  assert.match(read('src/lib/account/earnPrivacyRows.mjs'), /micro_task_device_test_evidence/);
  assert.match(read('supabase/migrations/20261227173917_micro_task_device_test_evidence.sql'), /REVOKE ALL ON public\.micro_task_device_test_evidence FROM PUBLIC, anon, authenticated, service_role/);
  assert.match(read('supabase/history/installed-after-baseline.json'), /20261227173917_micro_task_device_test_evidence\.sql/);
  assert.doesNotMatch(read('src/lib/offerwall/deviceTestKit.mjs'), /certified: true/);
});
