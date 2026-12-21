import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FIRST_SESSION, nextSetupSession, WIZARD_STEPS, RESULT_STEP, serverDraftFields, chooseDraft, readSetup, writeSetup } from '../src/lib/home-games/createDraft.mjs';

const source = readFileSync(new URL('../pages/hub/commander/home-games/create.js', import.meta.url), 'utf8');
const owner = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const own = 'https://x.supabase.co/storage/v1/object/public/media/social-pages/' + owner + '/logo.png';

test('six named steps, then the result screen', () => {
  assert.deepEqual([...WIZARD_STEPS], ['Name', 'Describe', 'Schedule', 'Privacy', 'Invite', 'Ready']);
  assert.equal(RESULT_STEP, 7);
  for (let step = 1; step <= 6; step++) assert.match(source, new RegExp('\\{step === ' + step + ' && '));
  assert.match(source, /\{step === RESULT_STEP && createdGroup && \(/);
  assert.doesNotMatch(source, /setStep\(4\);\s*\n\s*return;/, 'an unknown creation outcome goes to the result screen, not Privacy');
});

test('a local draft resumes on any of the six steps', () => {
  const store = new Map();
  const local = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v), removeItem: k => store.delete(k) };
  for (const step of [1, 6]) {
    store.clear();
    const raw = writeSetup(local, owner, null, { step, operation: 'operation-0000001', pending: false, fields: { name: 'G' } });
    assert.equal(readSetup(owner, raw).step, step);
  }
  const bad = JSON.stringify({ owner, step: 7, operation: 'operation-0000001', pending: false, savedAt: Date.now(), fields: {} });
  assert.equal(readSetup(owner, bad), null);
});

test('the server draft keeps the description, city and own media, never a street address or foreign media', () => {
  const fields = serverDraftFields({ name: 'G', description: 'Friendly Game', city: 'Chicago', state: 'IL', address: '1 Private Rd',
    zip_code: '60601', approximate_lat: 41.9, profile_photo_url: own, cover_photo_url: 'https://evil.example/x.png' }, owner);
  assert.equal(fields.description, 'Friendly Game');
  assert.equal(fields.city, 'Chicago');
  assert.equal(fields.profile_photo_url, own);
  assert.equal(fields.cover_photo_url, undefined);
  assert.doesNotMatch(JSON.stringify(fields), /Private Rd|60601|approximate/);
  assert.equal(serverDraftFields({ profile_photo_url: own }, 'someone-else').profile_photo_url, undefined);
});

test('the server draft wins only when newer, and never over a pending local creation', () => {
  const server = { step: 3, fields: { name: 'Server' }, saved_at: '2026-12-17T12:00:00Z' };
  const older = { step: 2, fields: { name: 'Local' }, savedAt: Date.parse('2026-12-17T11:00:00Z'), pending: false };
  const newer = { ...older, savedAt: Date.parse('2026-12-17T13:00:00Z') };
  assert.equal(chooseDraft(older, server, owner).source, 'server');
  assert.equal(chooseDraft(older, server, owner).draft.fields.name, 'Server');
  assert.ok(Array.isArray(chooseDraft(null, server, owner).draft.fields.tables), 'server fields are normalised');
  assert.equal(chooseDraft(newer, server, owner).source, 'local');
  assert.equal(chooseDraft({ ...older, pending: true }, server, owner).source, 'local');
  assert.equal(chooseDraft(null, { ...server, step: 9 }, owner), null);
  assert.equal(chooseDraft(null, null), null);
});

test('Ready shows the player preview and the Host Terms, and terms are recorded before the create request', () => {
  const ready = source.slice(source.indexOf('{step === 6 && ('), source.indexOf('{/* An unidentified acknowledgement'));
  assert.match(ready, /\{playerPreview\}/);
  assert.match(ready, /HOST_TERMS\.map\(/);
  assert.match(ready, /HOST_TERMS_AGREEMENT/);
  assert.match(ready, /disabled=\{submitting \|\| uploadingLogo \|\| !formData\.profile_photo_url \|\| !termsAgreed\}/);
  assert.match(ready, />\s*Launch\s*</);
  const submit = source.slice(source.indexOf('async function handleSubmit'));
  const accept = submit.indexOf("await acceptHomeGameTerms(sb, 'host')");
  const post = submit.indexOf("fetch('/api/commander/home-games/groups'");
  assert.ok(accept > 0 && post > accept, 'hg_accept_terms runs before the create request');
  assert.match(submit, /trustCode === 'HOST_TERMS_REQUIRED'\) \{ setTermsAgreed\(false\); setStep\(6\); \}/);
  assert.match(submit, /trustCode === 'LISTING_TEXT_NOT_ALLOWED'\) setStep\(2\)/);
  assert.match(source, /import \{ HOST_TERMS, HOST_TERMS_TITLE, HOST_TERMS_AGREEMENT, acceptHomeGameTerms \} from '\.\.\/\.\.\/\.\.\/\.\.\/src\/lib\/home-games\/terms\.mjs';/);
});

test('the server draft is saved, loaded and cleared through the owner-only RPCs', () => {
  assert.match(source, /supabase\.rpc\('hg_setup_draft_load'\)/);
  assert.match(source, /supabase\.rpc\('hg_setup_draft_save',\s*\{p_draft:\{step,fields:serverDraftFields\(formData,owner\)\}\}\)/);
  const clears = source.match(/clearServerDraft\(\);/g) || [];
  assert.ok(clears.length >= 2, 'cleared after creation and on discard');
  assert.match(source, /storeSetup\('clear'\);\n\s*clearServerDraft\(\);/);
});

test('privacy lives on its own step and the description moved to Describe', () => {
  const privacy = source.slice(source.indexOf('{step === 4 && ('), source.indexOf('{step === 5 && ('));
  assert.match(privacy, /Who Can Join\?/);
  const describe = source.slice(source.indexOf('{step === 2 && ('), source.indexOf('{step === 3 && ('));
  assert.match(describe, /updateField\('description'/);
  assert.match(describe, /Group Logo/);
  const name = source.slice(source.indexOf('{step === 1 && !saved && ('), source.indexOf('{step === 2 && ('));
  assert.doesNotMatch(name, /description|Who Can Join/);
});

test('the form starts over only when a signed-in account leaves, never when the host becomes known', () => {
  const known = nextSetupSession(FIRST_SESSION, 'a');
  assert.deepEqual(known, { owner: 'a', form: FIRST_SESSION.form }, 'signing in keeps the form');
  assert.equal(nextSetupSession(known, 'a'), known);
  assert.equal(nextSetupSession(FIRST_SESSION, undefined), FIRST_SESSION);
  const out = nextSetupSession(known, null);
  assert.notEqual(out.form, known.form, 'signing out starts over');
  assert.notEqual(nextSetupSession(known, 'b').form, known.form, 'another account starts over');
  assert.equal(nextSetupSession(out, 'b').form, out.form);
  assert.match(source, /<SetupWizard key=\{form\} owner=\{owner\}\/>/);
  assert.doesNotMatch(source, /key=\{owner/);
});
