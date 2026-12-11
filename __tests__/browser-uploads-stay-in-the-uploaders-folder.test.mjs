/**
 * BROWSER UPLOADS STAY IN THE UPLOADER'S FOLDER, AND MESSENGER FILES STAY
 * PRIVATE (2026-12-10, security swarm W3-A).
 *
 * Club Arena migration 20261211030014 drops the bucket-wide storage upload
 * policy: every browser upload must now be filed under the uploader's own
 * folder (social-media: <folder>/<uid>/...). Two World Hub writers did not:
 *   - the Sandbox share image wrote social-media/sandbox/hand-<time>.png;
 *   - messenger attachments went to PUBLIC buckets: a dropped file to
 *     uploads/messenger/<uid>/ and a voice note through /api/social/upload-url
 *     to social-media/messenger/<uid>/, each stored as a public URL anyone
 *     holding the link could open for ever.
 * Both messenger paths now upload to the private messenger_media bucket under
 * the conversation (participant policy) and store the object path, which
 * readers sign (src/lib/messenger/privateMessengerMedia.mjs).
 * Each assertion FAILS on the code before the fix.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = process.env.H2_SOURCE_ROOT
  ? resolve(process.env.H2_SOURCE_ROOT)
  : resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

function body(source, start, end) {
  const i = source.indexOf(start);
  assert.ok(i >= 0, `missing: ${start}`);
  const j = end ? source.indexOf(end, i + start.length) : -1;
  return source.slice(i, j > i ? j : i + 3000);
}

test('the Sandbox share image is filed under sandbox/<uploader>/ (FAILS before the fix)', () => {
  const src = read('src/components/sandbox/SandboxComponents.jsx');
  const upload = body(src, 'const uploadCapture = async', 'const handleDownload');
  assert.match(upload, /const path = `sandbox\/\$\{userId\}\/hand-\$\{Date\.now\(\)\}\.png`;/);
  assert.doesNotMatch(upload, /`sandbox\/hand-/);
  assert.match(src, /uploadCapture\(capturedUrl \|\| await captureCanvas\(\), user\.id\)/);
});

test('a dropped messenger file goes to the private messenger_media bucket, never a public one (FAILS before the fix)', () => {
  const hook = read('src/hooks/useMessengerService.js');
  const upload = body(hook, 'const uploadMedia = useCallback(async', '}, [currentUser?.id]);');
  assert.match(upload, /messengerMediaObjectPath\(conversationId, file\.name\)/);
  assert.match(upload, /\.from\(MESSENGER_MEDIA_BUCKET\)/);
  assert.doesNotMatch(upload, /from\('uploads'\)|getPublicUrl/);
  const view = read('src/components/club-arena/ClubArenaMessenger.jsx');
  assert.match(view, /svc\.uploadMedia\(file, conversationId\)/);
});

test('a voice note goes to messenger_media and stores its path, not a public social-media URL (FAILS before the fix)', () => {
  const view = read('src/components/club-arena/ClubArenaMessenger.jsx');
  const voice = body(view, 'mediaRecorder.onstop = async', 'mediaRecorder.start();').replace(/^\s*\/\/.*$/gm, '');
  assert.match(voice, /messengerMediaObjectPath\(conversationId, `voice\.\$\{voiceMeta\.ext\}`\)/);
  assert.match(voice, /\.from\(MESSENGER_MEDIA_BUCKET\)/);
  assert.match(voice, /audioUrl: objectPath/);
  assert.doesNotMatch(voice, /upload-url|bucket: 'social-media'|publicUrl/);
});

test('transcribing a voice note signs the private path first', () => {
  const hook = read('src/hooks/useMessengerService.js');
  const transcribe = body(hook, 'const transcribeVoice = useCallback(async', 'return new Promise');
  assert.match(transcribe, /resolveMessengerMediaSrc\(getSupabase\(\), audioUrl\)/);
  assert.match(transcribe, /fetch\(src\)/);
});
