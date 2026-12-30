import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';

const ROOT = resolve(import.meta.dirname, '..');

test('both Meta lead intake routes auto-register newly seen ads with source=auto_inferred and no duplicate upserts', () => {
  const webhookSrc = readFileSync(resolve(ROOT, 'pages/api/webhooks/meta-leads.js'), 'utf8');
  const prefillSrc = readFileSync(resolve(ROOT, 'pages/api/internal/lead-prefill-link.js'), 'utf8');

  // Webhook must have exactly ONE club_invite_ad_offer_map upsert, with source: 'auto_inferred' & ignoreDuplicates: true.
  const webhookUpserts = webhookSrc.match(/from\(\s*['"]club_invite_ad_offer_map['"]\s*\)\s*\.upsert\(/g) || [];
  assert.equal(webhookUpserts.length, 1, 'meta-leads.js must not contain duplicate club_invite_ad_offer_map upserts');
  assert.match(webhookSrc, /source:\s*['"]auto_inferred['"]/);
  assert.match(webhookSrc, /ignoreDuplicates:\s*true/);

  // Mac Lead Watcher prefill intake must also auto-register newly seen ad IDs via autoRegisterObservedMetaAd.
  assert.match(prefillSrc, /autoRegisterObservedMetaAd\s*\(/);
});
