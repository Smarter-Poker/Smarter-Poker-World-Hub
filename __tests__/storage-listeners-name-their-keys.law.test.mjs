/**
 * LAW: NO PAGE ASKS THE SERVER AGAIN ON EVERY `storage` EVENT
 * (STORAGE-LISTENERS-NAME-THEIR-KEYS-1, 2026-12-22)
 *
 * Production, 2026-12-21: 594 refusals of /api/club-arena/my-pending-chip-offer
 * (120 reads a minute), recorded from /hub/user/..., /hub/magazine/...,
 * /hub/messenger and /hub/social-media. The chip-offer banner on every page
 * re-read the offer on every `storage` event. A browser sends that event to
 * every other open document of the site whenever ANY localStorage key changes,
 * and a table or the messenger saves its own state several times a second.
 *
 * The banner was fixed that day (CHIP-OFFER-READ-IS-PACED-1) and the rule was
 * written into the ledger (rule 11). Nothing checked the rule, and the series
 * page still had the same shape: every `storage` event re-asked
 * /api/poker/series through SWR's mutate(). This law reads every `storage`
 * listener in src/ and pages/ and fails on one that can reach a request
 * without first looking at which key changed.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

import { ALLOWLIST, BLIND_SPOTS, listenerProblems, scan, storageListeners } from '../scripts/ci/storage-listener-scan.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => fs.readFileSync(ROOT + rel, 'utf8');

// The banner's effect as it was on the morning of 2026-12-21 (before #4450).
const THE_INCIDENT = `
  useEffect(() => {
    let cancelled = false;
    const checkOffer = () => {
      const token = readAccessToken();
      if (!token) return;
      fetch('/api/club-arena/my-pending-chip-offer', { credentials: 'include', headers: { Authorization: \`Bearer \${token}\` } })
        .then((r) => (r.ok ? r.json() : null))
        .then((json) => { if (!cancelled) setOffer(json); });
    };
    checkOffer();
    window.addEventListener('storage', checkOffer);
    return () => { cancelled = true; window.removeEventListener('storage', checkOffer); };
  }, []);
`;

test('the scan catches the listener that caused the 594 refusals', () => {
    assert.deepEqual(listenerProblems(THE_INCIDENT), ['asks the server on every storage event (line 12, checkOffer)']);
});

test('the same listener passes once it looks at the key, in each of the three accepted ways', () => {
    const keyed = THE_INCIDENT.replace('const checkOffer = () => {', "const checkOffer = (event) => {\n      if (event && event.key && event.key !== 'smarter-poker-auth') return;");
    assert.deepEqual(listenerProblems(keyed), []);
    const helper = THE_INCIDENT.replace('const checkOffer = () => {', 'const checkOffer = (event) => {\n      if (!isSignInStorageEvent(event)) return;');
    assert.deepEqual(listenerProblems(helper), []);
    const destructured = THE_INCIDENT.replace('const checkOffer = () => {', "const checkOffer = ({ key }) => {\n      if (key !== 'smarter-poker-auth') return;");
    assert.deepEqual(listenerProblems(destructured), []);
});

test('a request reached through other functions of the file is still caught', () => {
    const indirect = `
      const load = useCallback(async () => {
        const rows = await supabase.from('club_offers').select('*');
        setRows(rows.data);
      }, []);
      function refresh() { setBusy(true); load(); }
      useEffect(() => {
        const sync = () => refresh();
        window.addEventListener("storage", sync);
        return () => window.removeEventListener("storage", sync);
      }, []);
    `;
    assert.equal(listenerProblems(indirect).length, 1);
    // SWR's mutate() re-asks the route: the shape the series page had.
    const swr = `
      useEffect(() => {
        const updateFollowState = () => { setIsFollowing(readFollowed()); if (swrKey) mutate(); };
        window.addEventListener('storage', updateFollowState);
      }, []);
    `;
    assert.equal(listenerProblems(swr).length, 1);
    // An inline handler is read too.
    assert.equal(listenerProblems("window.addEventListener('storage', () => { fetch('/api/x'); });").length, 1);
    assert.equal(listenerProblems("window.addEventListener('storage', (e) => { if (e.key === 'x') fetch('/api/x'); });").length, 0);
});

test('a listener that only reads the browser is left alone, and Array.from is not a request', () => {
    const local = `
      const sync = () => { setPrefs(JSON.parse(localStorage.getItem('prefs') || '{}')); setList(Array.from(new Set(ids))); };
      window.addEventListener('storage', sync);
    `;
    assert.deepEqual(listenerProblems(local), []);
    assert.equal(storageListeners(local).length, 1);
});

test('a handler the scan cannot read is reported, never passed silently', () => {
    assert.deepEqual(listenerProblems("window.addEventListener('storage', handlers.sync);"), ['handler could not be read (line 1, inline)']);
    assert.deepEqual(listenerProblems("import { onStorage } from './x';\nwindow.addEventListener('storage', onStorage);"), ['handler could not be read (line 2, onStorage)']);
});

test('no storage listener in src/ or pages/ asks the server without naming its keys', () => {
    const { offenders, stale, listeners } = scan(ROOT);
    assert.deepEqual(offenders, [], `rule 11 of docs/rate-limits/ROOT-CAUSE-AND-HARDENING-LEDGER.md: look at event.key before asking the server.\n${offenders.join('\n')}`);
    assert.deepEqual(stale, [], 'an allowlist entry whose file no longer matches is deleted in the same change');
    // The scan really read the tree: there were 84 listeners on 2026-12-22.
    assert.ok(listeners >= 40, `only ${listeners} storage listeners were found; the scan is not reading the pages`);
    for (const [rel, why] of Object.entries(ALLOWLIST)) assert.ok(String(why).length >= 20, `${rel} needs a reason`);
    assert.ok(BLIND_SPOTS.length >= 1);
});

test('the two listeners this law was written for look at the key', () => {
    const series = read('pages/hub/series/[id].js');
    assert.match(series, /event\.key === null \|\| event\.key === 'followed-series'/);
    assert.doesNotMatch(series, /addEventListener\('storage', updateFollowState\)/);
    const banner = read('src/components/seo/KingsClubOfferBanner.jsx');
    assert.match(banner, /isSignInStorageEvent/);
    assert.deepEqual(listenerProblems(series), []);
    assert.deepEqual(listenerProblems(banner), []);
});

test('the ledger names this law beside rule 11', () => {
    const ledger = read('docs/rate-limits/ROOT-CAUSE-AND-HARDENING-LEDGER.md');
    assert.match(ledger, /STORAGE-LISTENERS-NAME-THEIR-KEYS-1/);
    assert.match(ledger, /storage-listener-scan\.mjs/);
});
