/**
 * MESSENGER ATTACHMENTS ARE SIGNED, NOT PUBLIC (2026-12-08, security review F5.10).
 *
 * Club Arena migration 20261208203935 makes the messenger_media bucket
 * private and lets only a participant of the conversation (the object's
 * first folder) upload or read. ClubArenaMessenger.jsx used to store
 * getPublicUrl() links, which work for anyone holding them, for ever. It now
 * stores the object path and renders through createSignedUrl with a short
 * TTL, asked with the reader's own session. Messages stored before the change
 * carry a full public URL; the path is recovered from it and signed too.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MESSENGER_MEDIA_BUCKET,
  MESSENGER_MEDIA_SIGNED_URL_TTL_SECONDS,
  clearMessengerMediaSignedUrls,
  externalMediaUrl,
  messengerMediaObjectPath,
  messengerMediaPathFrom,
  resolveMessengerMediaSrc,
  signMessengerMediaPath,
} from '../src/lib/messenger/privateMessengerMedia.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONVERSATION = '0f8fad5b-d9cb-469f-a165-70867728950e';
const OBJECT = `${CONVERSATION}/1765200000000-ab12cd3.jpg`;
const LEGACY_PUBLIC = `https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/messenger_media/${OBJECT}`;
const SIGNED = `https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/sign/messenger_media/${OBJECT}?token=t`;

function storage({ fail = false, throws = false } = {}) {
  const calls = [];
  return {
    calls,
    storage: {
      from(bucket) {
        return {
          async createSignedUrl(objectPath, ttl) {
            calls.push({ bucket, objectPath, ttl });
            if (throws) throw new Error('network');
            if (fail) return { data: null, error: { message: 'Object not found' } };
            return { data: { signedUrl: `${SIGNED}&n=${calls.length}` }, error: null };
          },
          getPublicUrl() { throw new Error('a private bucket has no public URL'); },
        };
      },
    },
  };
}

test('an upload is filed under its conversation with a safe extension', () => {
  assert.equal(
    messengerMediaObjectPath(CONVERSATION.toUpperCase(), 'Photo.JPG', { now: 1765200000000, random: () => 0.5 }),
    `${CONVERSATION}/1765200000000-i.jpg`,
  );
  assert.match(messengerMediaObjectPath(CONVERSATION, 'evil.p/h..p<>') || '', new RegExp(`^${CONVERSATION}/\\d+-[a-z0-9]+\\.[a-z0-9]{1,8}$`));
  assert.match(messengerMediaObjectPath(CONVERSATION, 'noext') || '', /\.bin$/);
  assert.equal(messengerMediaObjectPath('not-a-conversation', 'a.jpg'), null, 'the participant policy needs a conversation id folder');
  assert.equal(messengerMediaObjectPath('', 'a.jpg'), null);
});

test('the stored path is recovered from a new path, a bucket path and an older public URL', () => {
  assert.equal(messengerMediaPathFrom(OBJECT), OBJECT);
  assert.equal(messengerMediaPathFrom(`messenger_media/${OBJECT}`), OBJECT);
  assert.equal(messengerMediaPathFrom(LEGACY_PUBLIC), OBJECT);
  assert.equal(messengerMediaPathFrom({ url: LEGACY_PUBLIC }), OBJECT, 'an image object with a url');
  assert.equal(messengerMediaPathFrom({ path: OBJECT }), OBJECT);
  assert.equal(messengerMediaPathFrom(`${LEGACY_PUBLIC}?download=1`), OBJECT);
  assert.equal(messengerMediaPathFrom(SIGNED), OBJECT);
  assert.equal(messengerMediaPathFrom(`https://x.supabase.co/storage/v1/object/public/uploads/${OBJECT}`), null, 'another bucket is not this one');
  assert.equal(messengerMediaPathFrom('https://media.giphy.com/media/x/giphy.gif'), null);
  assert.equal(messengerMediaPathFrom(`${CONVERSATION}/../other/x.jpg`), null);
  assert.equal(messengerMediaPathFrom(null), null);
});

test('external images (GIF, map) still show as they are; nothing else does', () => {
  assert.equal(externalMediaUrl('https://media.giphy.com/media/x/giphy.gif'), 'https://media.giphy.com/media/x/giphy.gif');
  assert.equal(externalMediaUrl({ url: 'https://maps.example/static.png' }), 'https://maps.example/static.png');
  assert.equal(externalMediaUrl('blob:https://smarter.poker/abc'), 'blob:https://smarter.poker/abc');
  assert.equal(externalMediaUrl('javascript:alert(1)'), null);
  assert.equal(externalMediaUrl(LEGACY_PUBLIC), null, 'a messenger attachment is never shown by its stored URL');
  assert.equal(externalMediaUrl('https://x.supabase.co/storage/v1/object/public/messenger_media/bad/../x.jpg'), null);
});

test('legitimate: a participant gets a short-lived signed URL for the stored path, reused while fresh', async () => {
  clearMessengerMediaSignedUrls();
  const client = storage();
  let clock = 1_000_000;
  const now = () => clock;
  const first = await signMessengerMediaPath(client, OBJECT, { now });
  assert.equal(first, `${SIGNED}&n=1`);
  assert.deepEqual(client.calls[0], { bucket: MESSENGER_MEDIA_BUCKET, objectPath: OBJECT, ttl: MESSENGER_MEDIA_SIGNED_URL_TTL_SECONDS });
  assert.ok(MESSENGER_MEDIA_SIGNED_URL_TTL_SECONDS <= 600, 'the link is short-lived');
  assert.equal(await signMessengerMediaPath(client, OBJECT, { now }), first, 'reused while fresh');
  clock += (MESSENGER_MEDIA_SIGNED_URL_TTL_SECONDS - 30) * 1000;
  assert.equal(await signMessengerMediaPath(client, OBJECT, { now }), `${SIGNED}&n=2`, 'renewed before it expires');
});

test('legitimate: an older message holding a public URL is signed by its path', async () => {
  clearMessengerMediaSignedUrls();
  const client = storage();
  const src = await resolveMessengerMediaSrc(client, { url: LEGACY_PUBLIC });
  assert.equal(client.calls[0].objectPath, OBJECT);
  assert.notEqual(src, LEGACY_PUBLIC);
  assert.match(src, /\/object\/sign\//);
});

test('restricted: a reader storage refuses (not a participant) gets no URL, never the stored public link', async () => {
  clearMessengerMediaSignedUrls();
  assert.equal(await resolveMessengerMediaSrc(storage({ fail: true }), LEGACY_PUBLIC), null);
  assert.equal(await resolveMessengerMediaSrc(storage({ throws: true }), OBJECT), null);
  assert.equal(await resolveMessengerMediaSrc(null, OBJECT), null, 'no client, no URL');
  const client = storage();
  assert.equal(await signMessengerMediaPath(client, 'https://media.giphy.com/x.gif'), null);
  assert.equal(client.calls.length, 0, 'only messenger_media paths are signed');
});

test('ClubArenaMessenger stores the object path and renders attachments through the signer', () => {
  const source = fs.readFileSync(path.join(ROOT, 'src/components/club-arena/ClubArenaMessenger.jsx'), 'utf8');
  assert.doesNotMatch(source, /getPublicUrl/, 'a private bucket has no public URL to store');
  assert.doesNotMatch(source, /from\(['"]messenger_media['"]\)/, 'the bucket name comes from the one module');
  assert.match(source, /messengerMediaObjectPath\(conversationId, uploadFile\.name\)/);
  assert.match(source, /\.from\(MESSENGER_MEDIA_BUCKET\)\s*\.upload\(objectPath, uploadFile, \{ cacheControl: '31536000', upsert: false \}\)/);
  assert.match(source, /\{ image: objectPath,/);
  assert.match(source, /\{ video: objectPath,/);
  assert.match(source, /\{ fileUrl: objectPath,/);
  // 2026-12-11 (lane X3): the same signer, plus the participant-only route for
  // pre-change social-media/messages URLs.
  assert.match(source, /resolveMessageAttachmentSrc\(key, \{ storageClient: supabase, fetchLegacy: fetchLegacyMessageAttachment \}\)/);
  assert.match(source, /<MessengerMediaImage\s+value=\{message\.image\}/);
  assert.match(source, /<MessengerMediaImage value=\{lightboxImage\}/);
  assert.doesNotMatch(source, /src=\{message\.image\.url\}|src=\{lightboxImage\.url\}/, 'no attachment is shown by its stored URL');
  assert.match(source, /Attachment Unavailable/);
});
