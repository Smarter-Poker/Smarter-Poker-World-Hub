/**
 * The post composer's text, saved shortly after the last keystroke and never
 * lost before then (2026-12-22).
 *
 * The save used to be a bare two-second timer. If the composer was redrawn, or
 * the page was left, inside those two seconds, the timer was thrown away and
 * the OLDER saved text came back in place of what the player had just typed.
 * And a post that finished inside them had its text saved again afterwards, so
 * the composer offered the same post a second time.
 *
 * flush() saves what is waiting now; cancel() forgets it, because it was posted.
 * Nothing is written unless the account that typed it is still signed in here:
 * sign-out puts drafts away per account (src/lib/accountState.mjs), and a late
 * save must not hand one player's words to the next.
 */
export const POST_DRAFT_KEY = 'sp-post-draft';
const AUTH_STORAGE_KEY = 'smarter-poker-auth';

export function createPostDraftSaver({ accountId, storage = () => globalThis.localStorage, delay = 2000 }) {
  let timer = null;
  let waiting = null;

  const save = () => {
    const value = waiting;
    cancel();
    if (value === null) return;
    try {
      const local = storage();
      const signedIn = JSON.parse(local.getItem(AUTH_STORAGE_KEY) || 'null')?.user?.id;
      if (!signedIn || signedIn !== accountId()) return;
      if (value.trim()) local.setItem(POST_DRAFT_KEY, value);
      else local.removeItem(POST_DRAFT_KEY);
    } catch (error) {
      console.warn('[postDraftSaver] The draft could not be saved:', error?.message);
    }
  };
  function cancel() {
    if (timer) clearTimeout(timer);
    timer = null;
    waiting = null;
  }
  return {
    schedule(value) {
      cancel();
      waiting = value;
      timer = setTimeout(save, delay);
    },
    flush: save,
    cancel,
  };
}
