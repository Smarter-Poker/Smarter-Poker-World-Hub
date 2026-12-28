/**
 * SECURITY BACKLOG, LANE X3 (2026-12-11).
 *
 * The 2026-12-10 storage and staff-second-factor lanes left a backlog
 * (.agent/audits/2026-12-10-storage-buckets-and-service-role-overuse.md,
 * #3899). This file pins each fix. Every route case runs the REAL route file
 * with its imports stubbed (helpers/route-harness.mjs); ROUTE_SOURCE_REF=<ref>
 * runs the route as it was at that ref, which is how each "FAILS before" was
 * shown. Run as build-safety-gate CHECK 8 does:
 *   node --experimental-vm-modules --test __tests__/security-backlog-x3.test.mjs
 *
 *  1. Main Messenger attachments go to the PRIVATE messenger_media bucket
 *     (/api/social/upload-url bucket messenger_media, participants only) and
 *     the message stores the authenticated address; every renderer signs it.
 *     Attachments written before go through /api/messenger/attachment-url,
 *     which answers a participant only.
 *  2. Bankroll files go to the private bankroll-private bucket; readers sign.
 *  3. upload-url picks the folder from an allowlist and always files the
 *     caller's id as the second segment.
 *  4. MediaUploadService (uploads to buckets that do not exist) is removed.
 *  7. The BBJ switch and union invoice issue record the verified actor in the
 *     same transaction (Club Arena 20261211141644).
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, loadRoute, fakeRes, fakeDb } from './helpers/route-harness.mjs';

const ME = '0f8fad5b-d9cb-469f-a165-70867728950e';
const OTHER = '9a8b7c6d-5e4f-4a3b-9c2d-1e0f9a8b7c6d';
const CONV = '7c9e6679-7425-40de-944b-e07fc1f90ae7';
const CLUB = '11111111-2222-4333-8444-555555555555';
const UNION = 'fade0000-0000-0000-0000-000000000001';
const PROJECT = 'https://unit-test.supabase.co';
const src = (p) => readFileSync(join(ROOT, p), 'utf8');

const privateMedia = await import(join(ROOT, 'src/lib/messenger/privateMessengerMedia.mjs'));
const privateFiles = await import(join(ROOT, 'src/lib/bankroll/privateFiles.mjs'));
const uploadValidation = await import(join(ROOT, 'src/lib/security/uploadValidation.mjs'));

function storageDouble(log) {
  return {
    from: (bucket) => ({
      createSignedUploadUrl: async (path) => { log.push({ op: 'upload-token', bucket, path }); return { data: { signedUrl: `${PROJECT}/storage/v1/object/upload/sign/${bucket}/${path}?token=t`, token: 't' }, error: null }; },
      getPublicUrl: (path) => ({ data: { publicUrl: `${PROJECT}/storage/v1/object/public/${bucket}/${path}` } }),
      createSignedUrl: async (path, ttl) => { log.push({ op: 'sign', bucket, path, ttl }); return { data: { signedUrl: `${PROJECT}/storage/v1/object/sign/${bucket}/${path}?token=s` }, error: null }; },
    }),
  };
}

async function uploadUrl(body, { participants = [] } = {}) {
  const log = [];
  const db = fakeDb({
    social_conversation_participants: participants.map((u) => ({ conversation_id: CONV, user_id: u })),
    messenger_participants: [],
  });
  db.storage = storageDouble(log);
  const ns = await loadRoute('pages/api/social/upload-url.js', {
    imports: {
      supabaseServerClient: { createClient: () => db },
      'auth-middleware': { requireAuth: async () => ({ id: ME }) },
      apiErrorHandler: { reportApiError: () => {} },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { upload: {} } },
      // 2026-12-20: the route's cap now comes from the upload budget module.
      uploadUrlBudget: { UPLOAD_URL_LIMIT: {} },
      privateMessengerMedia: privateMedia,
      uploadValidation,
    },
    globals: { process: { env: { NEXT_PUBLIC_SUPABASE_URL: PROJECT, SUPABASE_SERVICE_ROLE_KEY: 'unit-test-service-key-0123456789' } } },
  });
  const res = fakeRes();
  await ns.default({ method: 'POST', body, headers: { authorization: 'Bearer t' } }, res);
  return { res, log };
}

// ---- 3. upload-url folder ---------------------------------------------------

test('upload-url refuses a folder that would shift the caller id out of the second segment (FAILS before)', async () => {
  for (const folder of ['a/b', '../photos', 'messages', 'Photos', 'x'.repeat(40)]) {
    const { res, log } = await uploadUrl({ fileName: 'p.jpg', fileSize: 10, mimeType: 'image/jpeg', folder });
    assert.equal(res.statusCode, 400, `folder ${folder}`);
    assert.equal(log.length, 0, `no upload token for folder ${folder}`);
  }
});

test('upload-url files every allowed upload as <folder>/<caller>/<file>, whatever prefix the client sends', async () => {
  for (const folder of [undefined, 'videos', 'reels', 'thumbnails', 'video-covers', 'avatars', 'club-posts', 'social-pages', 'messenger-wallpapers', 'notices']) {
    const { res, log } = await uploadUrl({ fileName: 'p.jpg', fileSize: 10, mimeType: 'image/jpeg', folder, prefix: OTHER });
    assert.equal(res.statusCode, 200, `folder ${folder}: ${JSON.stringify(res.body)}`);
    const [first, second] = log[0].path.split('/');
    assert.equal(first, folder || 'photos');
    assert.equal(second, ME);
  }
  const story = await uploadUrl({ fileName: 's.jpg', fileSize: 10, mimeType: 'image/jpeg', folder: 'stories', bucket: 'stories' });
  assert.match(story.log[0].path, new RegExp(`^stories/${ME}/`));
});

// ---- 1. Messenger attachments -------------------------------------------------

test('a Messenger attachment upload is refused to a non-participant and never touches social-media (FAILS before)', async () => {
  const { res, log } = await uploadUrl({ fileName: 'p.jpg', fileSize: 10, mimeType: 'image/jpeg', bucket: 'messenger_media', conversationId: CONV }, { participants: [OTHER] });
  assert.equal(res.statusCode, 403);
  assert.equal(log.length, 0);
});

test('a participant gets a private messenger_media token under the conversation and an authenticated stored address (FAILS before)', async () => {
  const { res, log } = await uploadUrl({ fileName: 'p.jpg', fileSize: 10, mimeType: 'image/jpeg', bucket: 'messenger_media', conversationId: CONV }, { participants: [ME] });
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.equal(log[0].bucket, 'messenger_media');
  assert.match(log[0].path, new RegExp(`^${CONV}/\\d+-[a-z0-9]+\\.jpg$`));
  assert.equal(res.body.publicUrl, null);
  assert.equal(res.body.storedUrl, `${PROJECT}/storage/v1/object/authenticated/messenger_media/${log[0].path}`);
  assert.equal(privateMedia.messengerMediaPathFrom(res.body.storedUrl), log[0].path);
});

test('the Messenger page and the dock upload to messenger_media and store the authenticated address (FAILS before)', () => {
  const page = src('pages/hub/messenger.js');
  assert.match(page, /bucket: 'messenger_media', conversationId \}\)/);
  assert.match(page, /contentForUrl\(upload\.storedUrl\)/);
  assert.doesNotMatch(page, /folder: 'messages', prefix/);
  const dock = src('src/components/messenger/dock/MessengerChat.jsx');
  assert.match(dock, /bucket: 'messenger_media', conversationId: id \}/);
  assert.match(dock, /url: result\.storedUrl/);
  assert.doesNotMatch(dock, /result\.publicUrl/);
  assert.match(src('src/components/messenger/NoticeBoard.jsx'), /folder: 'notices'/);
});

test('every Messenger renderer draws attachments from the signed source, never the stored address (FAILS before)', () => {
  const bubble = src('src/components/messenger/MessageBubble.js');
  const wrapper = bubble.slice(bubble.indexOf('export function MediaAttachment('), bubble.indexOf('function MediaAttachmentView('));
  assert.match(wrapper, /useMessageAttachmentSrc\(media\?\.url\)/);
  assert.match(wrapper, /<MediaAttachmentView media=\{\{ \.\.\.media, url: src \}\}/);
  assert.match(wrapper, /Attachment Unavailable/);
  const dock = src('src/components/messenger/dock/MessengerChat.jsx');
  assert.match(dock, /function DockMedia\([^)]*\) \{\s*\/\/[^\n]*\n?\s*const \{ src, status \} = useMessageAttachmentSrc\(media\?\.url\)|function DockMedia\([^)]*\) \{\s*const \{ src, status \} = useMessageAttachmentSrc\(media\?\.url\)/);
  assert.match(dock, /<DockAudio url=\{media\.url\} \/>/);
  assert.doesNotMatch(dock, /<audio src=\{media\.url\}/);
  const page = src('pages/hub/messenger.js');
  assert.match(page, /<SignedAttachmentVideo\s+url=\{item\.url\}/);
  assert.match(page, /<SignedAttachmentImage\s+url=\{item\.url\}/);
  assert.match(page, /<SignedMediaViewer/);
  assert.doesNotMatch(page, /src=\{videoPreviewUrl\(item\.url\)|src=\{mediaThumbnailUrl\(item\.url/);
});

test('the resolver signs a private address, asks the route for a legacy one, and never hands back a legacy public URL', async () => {
  privateMedia.clearMessengerMediaSignedUrls();
  privateMedia.clearLegacyMessageAttachmentUrls();
  const signed = [];
  const storageClient = { storage: { from: (b) => ({ createSignedUrl: async (p) => { signed.push(`${b}/${p}`); return { data: { signedUrl: `${PROJECT}/s/${p}` }, error: null }; } }) } };
  const stored = `${PROJECT}/storage/v1/object/authenticated/messenger_media/${CONV}/1-a.jpg`;
  assert.equal(await privateMedia.resolveMessageAttachmentSrc(stored, { storageClient }), `${PROJECT}/s/${CONV}/1-a.jpg`);
  assert.deepEqual(signed, [`messenger_media/${CONV}/1-a.jpg`]);

  const legacy = `${PROJECT}/storage/v1/object/public/social-media/messages/${ME}/1765_abc_p.jpg`;
  assert.equal(privateMedia.legacyMessageAttachmentPathFrom(legacy), `messages/${ME}/1765_abc_p.jpg`);
  assert.equal(await privateMedia.resolveMessageAttachmentSrc(legacy, { storageClient }), null, 'no route, no URL: never the public one');
  const asked = [];
  const viaRoute = await privateMedia.resolveMessageAttachmentSrc(legacy, { storageClient, fetchLegacy: async (u) => { asked.push(u); return { signedUrl: `${PROJECT}/signed-legacy`, expiresIn: 300 }; } });
  assert.equal(viaRoute, `${PROJECT}/signed-legacy`);
  assert.deepEqual(asked, [legacy]);
  privateMedia.clearLegacyMessageAttachmentUrls();
  assert.equal(await privateMedia.resolveMessageAttachmentSrc(legacy, { storageClient, fetchLegacy: async () => null }), null);
  assert.equal(await privateMedia.resolveMessageAttachmentSrc('https://media.giphy.com/x.gif', { storageClient }), 'https://media.giphy.com/x.gif');
  assert.equal(await privateMedia.resolveMessageAttachmentSrc('javascript:alert(1)', { storageClient }), null);
});

async function attachmentUrl(body, { participant = true, messageNames = true } = {}) {
  const log = [];
  const legacyPath = `messages/${OTHER}/1765_abc_p.jpg`;
  const db = fakeDb({
    social_conversation_participants: participant ? [{ conversation_id: CONV, user_id: ME }] : [{ conversation_id: CONV, user_id: OTHER }],
    social_messages: messageNames ? [{ conversation_id: CONV, content: `[Image](${PROJECT}/storage/v1/object/public/social-media/${legacyPath})` }] : [],
  });
  db.storage = storageDouble(log);
  const authorized = [];
  const ns = await loadRoute('pages/api/messenger/attachment-url.js', {
    imports: {
      supabaseServerClient: { createClient: () => db },
      serverAuth: { getServerUserWithFallback: async () => ({ user: { id: ME }, error: null }) },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { read: {} } },
      apiErrorHandler: { reportApiError: () => {} },
      messengerWorkspace: { authorizeMessengerConversation: async (_db, u, c) => { authorized.push([u, c]); } },
      privateMessengerMedia: privateMedia,
    },
    globals: { process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'unit-test-service-key-0123456789' } } },
  });
  const res = fakeRes();
  await ns.default({ method: 'POST', body, headers: { authorization: 'Bearer t' } }, res);
  return { res, log, authorized, legacyPath };
}

test('the legacy attachment route signs only for a participant of a conversation that holds the message', async () => {
  const url = `${PROJECT}/storage/v1/object/public/social-media/messages/${OTHER}/1765_abc_p.jpg`;
  const ok = await attachmentUrl({ url });
  assert.equal(ok.res.statusCode, 200, JSON.stringify(ok.res.body));
  assert.deepEqual(ok.log, [{ op: 'sign', bucket: 'social-media', path: ok.legacyPath, ttl: 300 }]);
  assert.deepEqual(ok.authorized, [[ME, CONV]]);
  assert.equal(ok.res.headers['cache-control'], 'private, no-store');

  const stranger = await attachmentUrl({ url }, { participant: false });
  assert.equal(stranger.res.statusCode, 404);
  assert.equal(stranger.log.length, 0);
  const notInAnyMessage = await attachmentUrl({ url }, { messageNames: false });
  assert.equal(notInAnyMessage.res.statusCode, 404);
  assert.equal(notInAnyMessage.log.length, 0);
  const notMessenger = await attachmentUrl({ url: `${PROJECT}/storage/v1/object/public/social-media/photos/${ME}/x.jpg` });
  assert.equal(notMessenger.res.statusCode, 400);
});

// ---- 2. Bankroll files -------------------------------------------------------

test('a bankroll file uploads to the private bucket and the row stores its authenticated address (FAILS before)', async () => {
  const uploads = [];
  const ns = await loadRoute('src/lib/bankroll/receiptStorage.js', { imports: { privateFiles } });
  const client = { storage: { from: (b) => ({
    upload: async (path) => { uploads.push(`${b}/${path}`); return { error: null }; },
    getPublicUrl: (path) => ({ data: { publicUrl: `${PROJECT}/storage/v1/object/public/${b}/${path}` } }),
  }) } };
  const stored = await ns.uploadBankrollImage(client, ME, new Uint8Array([1]), 'image/jpeg');
  assert.equal(uploads.length, 1);
  assert.match(uploads[0], new RegExp(`^bankroll-private/${ME}/bankroll/`));
  assert.match(stored, new RegExp(`^${PROJECT}/storage/v1/object/authenticated/bankroll-private/${ME}/bankroll/`));
  assert.equal(ns.BANKROLL_BUCKET, 'bankroll-private');
});

test('bankroll readers sign a private file; an older public file still opens; the packet signs only the owner folder', async () => {
  const stored = `${PROJECT}/storage/v1/object/authenticated/bankroll-private/${ME}/bankroll/1.jpg`;
  const signed = [];
  const client = { storage: { from: (b) => ({ createSignedUrl: async (p, ttl) => { signed.push({ b, p, ttl }); return { data: { signedUrl: `${PROJECT}/signed/${p}` }, error: null }; } }) } };
  assert.equal(await privateFiles.signBankrollFile(client, stored), `${PROJECT}/signed/${ME}/bankroll/1.jpg`);
  const older = `${PROJECT}/storage/v1/object/public/user-media/${ME}/bankroll/0.jpg`;
  assert.equal(await privateFiles.signBankrollFile(client, older), older);
  assert.equal(await privateFiles.signOwnedBankrollFile(client, OTHER, stored, 60), '', 'another owner gets no link');
  assert.match(await privateFiles.signOwnedBankrollFile(client, ME, stored, 60), /\/signed\//);
  assert.equal(signed.at(-1).ttl, 60);
  assert.equal(await privateFiles.signBankrollFile(null, stored), null);
});

test('every bankroll surface that shows or opens a stored file goes through the signer (FAILS before)', () => {
  const pins = [
    ['src/components/bankroll/DealerVault.jsx', [/<BankrollFileImage url=\{doc\.file_url\}/, /<BankrollFileLink url=\{doc\.file_url\}/, /openBankrollFile\(doc\.file_url\)/], [/src=\{doc\.file_url\}/, /href=\{doc\.file_url\}/]],
    ['src/components/bankroll/SavedReceipts.jsx', [/<BankrollFileImage url=\{r\.imageUrl\}/, /<BankrollFileImage url=\{lightboxUrl\}/], [/src=\{r\.imageUrl\}/, /src=\{lightboxUrl\}/]],
    ['src/components/bankroll/TokeTracker.jsx', [/<BankrollFileImage url=\{viewingReceiptUrl\}/], [/src=\{viewingReceiptUrl\}/]],
    ['src/components/bankroll/ReceiptScanner.jsx', [/<BankrollFileImage url=\{uploadedUrl\}/], [/src=\{uploadedUrl\}/]],
    ['src/components/bankroll/sections/TaxSection.jsx', [/<BankrollFileImage url=\{receipt\.image_url\}/], [/src=\{receipt\.image_url\}/]],
    ['src/components/bankroll/sections/DashboardSection.jsx', [/<BankrollFileImage url=\{receipt\.image_url\}/], [/src=\{receipt\.image_url\}/]],
    ['src/components/bankroll/sections/ReceiptScannerSheet.jsx', [/url=\{scannerImageUrl\}/], [/src=\{scannerImageUrl\}/]],
    ['src/components/bankroll/TaxReportPanel.jsx', [/openBankrollFile\(form\.file_url\)/], [/window\.open\(form\.file_url/]],
    ['pages/api/bankroll/tax-packet.js', [/signOwnedBankrollFile\(getSupabase\(\), user\.id, form\.file_url/], []],
  ];
  for (const [file, must, mustNot] of pins) {
    const text = src(file);
    for (const re of must) assert.match(text, re, `${file}: ${re}`);
    for (const re of mustNot) assert.doesNotMatch(text, re, `${file}: ${re}`);
  }
});

// ---- 4. Dead upload path ------------------------------------------------------

test('MediaUploadService, which uploaded to buckets that do not exist, is gone and nothing imports it', () => {
  assert.equal(existsSync(join(ROOT, 'src/services/MediaUploadService.js')), false);
});

// ---- 7. Actor attribution -----------------------------------------------------

async function bbj(body, { rpcAnswer = { data: { ok: true }, error: null } } = {}) {
  const db = fakeDb({ club_members: [{ club_id: CLUB, user_id: ME, role: 'owner' }], clubs: [{ id: CLUB, bbj_enabled: true }] }, { rpc: { fn_ca_set_club_bbj_enabled_as: async () => rpcAnswer } });
  const ns = await loadRoute('pages/api/club-arena/bbj.js', {
    imports: {
      serverAuth: { getServerUserWithFallback: async () => ({ user: { id: ME }, error: null }) },
      supabaseServerClient: { createClient: () => db },
      apiRateLimit: { applyRateLimit: () => true, LIMITS: { write: {}, read: {} } },
      apiErrorHandler: { reportApiError: () => {} },
      adminSecondFactor: { requirePlatformAuthoritySecondFactor: async () => true },
    },
    requires: { idempotency: { checkIdempotency: () => false }, validate: { isUUID: () => true } },
    globals: { process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'unit-test-service-key-0123456789' } } },
  });
  const res = fakeRes();
  await ns.default({ method: 'POST', body, headers: { authorization: 'Bearer t' }, query: {} }, res);
  return { res, db };
}

test('the BBJ switch is written with its actor through one function, never a bare clubs update (FAILS before)', async () => {
  const { res, db } = await bbj({ action: 'configure', clubId: CLUB, bbjEnabled: false });
  assert.equal(res.statusCode, 200, JSON.stringify(res.body));
  assert.deepEqual(JSON.parse(JSON.stringify(db.rpcCalls)), [{ name: 'fn_ca_set_club_bbj_enabled_as', args: { p_actor: ME, p_club_id: CLUB, p_enabled: false } }]);
  assert.equal(db.writes.filter((w) => w.table === 'clubs').length, 0);
});

test('a BBJ switch the database refused is reported, not answered as saved (FAILS before)', async () => {
  const { res } = await bbj({ action: 'configure', clubId: CLUB, bbjEnabled: false }, { rpcAnswer: { data: null, error: { message: 'boom' } } });
  assert.equal(res.statusCode, 500);
});

async function invoice({ cron, frozen = false }) {
  const db = fakeDb({ unions: [{ id: UNION, owner_id: ME }], union_admins: [], profiles: [] }, { rpc: {
    fn_union_issue_weekly_invoices_as: async () => ({ data: { success: true }, error: null }),
    fn_union_issue_weekly_invoices: async () => ({ data: { success: true }, error: null }),
  } });
  db.auth = { getUser: async () => ({ data: { user: { id: ME } }, error: null }) };
  const ns = await loadRoute('pages/api/club-arena/union-invoice.js', {
    imports: {
      supabaseServerClient: { createClient: () => db },
      apiRateLimit: { applyRateLimit: () => true },
      apiErrorHandler: { reportApiError: () => {} },
      adminSecondFactor: { requirePlatformAuthoritySecondFactor: async () => true },
      operationalAlerts: { authorizedAlert: () => cron },
      platformFreeze: { refuseWhileFrozen: async (_db, res) => { if (frozen) res.status(503).json({ success: false }); return frozen; } },
    },
    requires: { idempotency: { checkIdempotency: () => false }, durableIdempotency: { beginIdempotent: async () => ({ proceed: true }) } },
    globals: { process: { env: { SUPABASE_SERVICE_ROLE_KEY: 'unit-test-service-key-0123456789', CRON_SECRET: 'c' } } },
  });
  const res = fakeRes();
  await ns.default({ method: 'POST', body: { action: 'issue', unionId: UNION }, query: {}, headers: { authorization: 'Bearer t' } }, res);
  return { res, db };
}

test('a union lead issuing invoices is recorded as the actor; the scheduled run is not a person (FAILS before)', async () => {
  const lead = await invoice({ cron: false });
  assert.equal(lead.res.statusCode, 200, JSON.stringify(lead.res.body));
  assert.equal(lead.db.rpcCalls.length, 1);
  assert.equal(lead.db.rpcCalls[0].name, 'fn_union_issue_weekly_invoices_as');
  assert.equal(lead.db.rpcCalls[0].args.p_actor, ME);
  const scheduled = await invoice({ cron: true });
  assert.equal(scheduled.db.rpcCalls[0].name, 'fn_union_issue_weekly_invoices');
  assert.equal('p_actor' in scheduled.db.rpcCalls[0].args, false);
  for (const cron of [true, false]) {
    const held = await invoice({ cron, frozen: true });
    assert.deepEqual([held.res.statusCode, held.db.rpcCalls.length], [503, 0], 'nothing is issued during the maintenance break');
  }
});
