/**
 * THE POST COMPOSER KEEPS WHAT WAS TYPED (2026-12-22).
 *
 * WebKit's share test typed into the composer and read the older draft back:
 * the composer was redrawn inside the two seconds before a save, the save was
 * thrown away and the previous text was restored over the player's words.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { createPostDraftSaver, POST_DRAFT_KEY } from '../src/lib/social/postDraftSaver.mjs';

const ME = 'me';
function browser(signedIn = ME) {
  const data = new Map([[POST_DRAFT_KEY, 'older text']]);
  const local = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => void data.set(k, v),
    removeItem: (k) => void data.delete(k),
  };
  const signIn = (id) => data.set('smarter-poker-auth', JSON.stringify(id ? { user: { id } } : null));
  signIn(signedIn);
  return { local, signIn, draft: () => local.getItem(POST_DRAFT_KEY) };
}
const saverFor = (b) => createPostDraftSaver({ accountId: () => ME, storage: () => b.local });

test('a composer replaced mid-save finds the new words, not the older ones', () => {
  const b = browser();
  const saver = saverFor(b);
  saver.schedule('what I just ty');
  saver.schedule('what I just typed');
  assert.equal(b.draft(), 'older text');
  saver.flush();
  assert.equal(b.draft(), 'what I just typed');
});

test('typing still saves by itself, once, two seconds after the last key', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const b = browser();
  const saver = saverFor(b);
  saver.schedule('one');
  t.mock.timers.tick(1500);
  saver.schedule('two');
  t.mock.timers.tick(1999);
  assert.equal(b.draft(), 'older text');
  t.mock.timers.tick(1);
  assert.equal(b.draft(), 'two');
});

test('a post that finished quickly never comes back as a draft', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const b = browser();
  const saver = saverFor(b);
  saver.schedule('already posted');
  saver.flush(); // handlePost, on submit
  b.local.removeItem(POST_DRAFT_KEY); // handlePost, once it exists
  t.mock.timers.tick(10_000);
  saver.flush(); // unmount
  assert.equal(b.draft(), null);
});

test('clearing the box clears the draft', () => {
  const b = browser();
  const saver = saverFor(b);
  saver.schedule('   ');
  saver.flush();
  assert.equal(b.draft(), null);
});

test('a late save never reaches the next account on the device, or a signed-out one', () => {
  for (const next of ['someone else', null]) {
    const b = browser();
    const saver = saverFor(b);
    saver.schedule('private words');
    b.signIn(next);
    saver.flush();
    assert.equal(b.draft(), 'older text');
  }
});

test('the composer saves through it at every point where it could lose words', () => {
  const src = fs.readFileSync(new URL('../src/components/social/SharedPostCreator.jsx', import.meta.url), 'utf8');
  // The only other writers put back a post that failed.
  assert.doesNotMatch(src, /draftTimeout/);
  const change = src.slice(src.indexOf('const handleContentChange'));
  assert.ok(change.indexOf('postDraft.schedule(value)') < change.indexOf('urlRegex'));
  const unmount = src.slice(src.indexOf('// Cleanup pending timeouts + blob URLs on unmount'));
  assert.ok(unmount.slice(0, 600).includes('postDraft.flush();'));
  const post = src.slice(src.indexOf('const handlePost = async'));
  assert.ok(post.slice(0, 500).includes('postDraft.flush();'));
  assert.match(src, /addEventListener\('pagehide', save\)/);
});
