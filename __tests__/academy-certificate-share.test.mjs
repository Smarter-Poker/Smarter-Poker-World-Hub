/**
 * Shareable Course 1 certificate (2026-12-11).
 *
 * Pins: the share token is opaque, unforgeable and needs the server secret;
 * the printed name is only what the graduate chose (cleaned) or none; the
 * public view never carries the certificate code, the profile name or the
 * account; the API makes a link only for the caller's own verified
 * certificate; the page is server-rendered, noindex and names its Open Graph
 * image; the image's share mode trusts no URL parameter; and the card's
 * Share button opens the name chooser and falls back to the verify link.
 */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import {
  SHARE_NAME_MAX, SHARE_PATH_PREFIX, SHARE_TOKEN_RE, certificateSharePath, cleanShareName, createCertificateShareHandler,
  loadSharedCertificate, openCertificateShare, publicShareView, sealCertificateShare,
} from '../src/lib/academy/certificateShare.server.mjs';
import { buildShareLinkPayload, fetchSharedCertificateView } from '../src/lib/academy/certificateStats.mjs';

const read = (p) => fs.readFileSync(p, 'utf8');
const SECRET = 'test-secret-for-certificate-shares';
const CODE = 'SP-Z2H-2026-ABC123';
const CERT = {
  code: CODE, recipientName: 'Profile Name', graduatedAt: '2026-12-07T00:00:00Z', capstoneScorePct: 92,
  perfectExamCount: 1, coursesPassedCount: 20, academyDiamondsEarned: 145, badgesEarned: ['x'], goalTrack: 'live_cash',
};

test('the token round-trips, hides the code, and cannot be forged, guessed or read with another secret', () => {
  const token = sealCertificateShare({ code: CODE.toLowerCase(), name: '  Dan   The Man  ' }, SECRET);
  assert.match(token, SHARE_TOKEN_RE);
  assert.doesNotMatch(token, /ABC123|SP-Z2H/i);
  assert.doesNotMatch(Buffer.from(token, 'base64url').toString('latin1'), /ABC123|Dan/, 'the payload is encrypted, not encoded');
  assert.deepEqual(openCertificateShare(token, SECRET), { code: CODE, name: 'Dan The Man' });
  assert.notEqual(sealCertificateShare({ code: CODE, name: 'x' }, SECRET), sealCertificateShare({ code: CODE, name: 'x' }, SECRET), 'a fresh nonce every time');
  assert.equal(openCertificateShare(token, 'another-secret'), null);
  const raw = Buffer.from(token, 'base64url');
  raw[14] ^= 1;
  assert.equal(openCertificateShare(raw.toString('base64url'), SECRET), null, 'a tampered token is refused');
  assert.equal(openCertificateShare('A'.repeat(60), SECRET), null);
  assert.equal(openCertificateShare(token, ''), null, 'no secret, no share');
  assert.equal(sealCertificateShare({ code: 'not-a-code', name: 'x' }, SECRET), null);
  assert.equal(certificateSharePath(token), `${SHARE_PATH_PREFIX}${token}`);
});

test('the printed name is only what the graduate typed, cleaned, or nothing', () => {
  assert.equal(cleanShareName('<script>alert(1)</script> Ana'), 'scriptalert1script Ana');
  assert.equal(cleanShareName("O'Brien-Smith Jr."), "O'Brien-Smith Jr.");
  assert.equal(cleanShareName('José Ñúñez'), 'José Ñúñez');
  assert.equal(cleanShareName('x'.repeat(80)).length, 40);
  assert.equal(cleanShareName('   '), '');
  assert.equal(cleanShareName(null), '');
});

test('the public view carries the chosen name, the date and the public counts, nothing else', () => {
  const view = publicShareView({ name: 'Ana', certificate: CERT });
  assert.deepEqual(Object.keys(view).sort(), ['academyDiamondsEarned', 'capstoneScorePct', 'coursesPassedCount', 'displayName', 'graduatedAt', 'perfectExamCount']);
  assert.equal(view.displayName, 'Ana');
  assert.equal(publicShareView({ name: '', certificate: CERT }).displayName, null, 'no name chosen, no name shown');
  assert.doesNotMatch(JSON.stringify(view), /Profile Name|ABC123|live_cash|user_id/);
  assert.deepEqual(buildShareLinkPayload('https://x/y', view), { title: 'Poker Academy Graduate', text: 'Ana graduated from the free Smarter.Poker Zero-To-Hero Poker Academy.', url: 'https://x/y' });
  assert.equal(buildShareLinkPayload('u', { displayName: null }).text, 'I graduated from the free Smarter.Poker Zero-To-Hero Poker Academy.');
});

function makeRes() {
  return {
    statusCode: 0, headers: {}, body: undefined,
    setHeader(k, v) { this.headers[k] = v; },
    status(code) { this.statusCode = code; return this; },
    json(body) { this.body = body; return this; },
  };
}

function fakeDb(enrollments) {
  const calls = [];
  return {
    calls,
    from(table) {
      const q = { eqs: {} };
      const api = {
        select() { return api; },
        eq(c, v) { q.eqs[c] = v; return api; },
        not() { return api; },
        async maybeSingle() {
          calls.push({ table, eqs: q.eqs });
          const row = enrollments.find((e) => Object.entries(q.eqs).every(([c, v]) => e[c] === v) && e.graduated_at);
          return { data: row || null, error: null };
        },
      };
      return api;
    },
  };
}

const enrollment = { user_id: 'grad-1', graduated_at: CERT.graduatedAt, certificate_code: CODE, goal_track: 'live_cash' };
const loadDetails = async () => CERT;

test('POST makes a link for the caller\'s own certificate only, by JWT; GET returns the public view', async () => {
  const db = fakeDb([enrollment]);
  const deps = (over = {}) => ({
    supabase: db, loadDetails, secret: SECRET, rateLimitFn: () => true, origin: 'https://smarter.poker',
    getUser: async () => ({ user: { id: 'grad-1' } }), ...over,
  });
  const post = makeRes();
  await createCertificateShareHandler(deps())({ method: 'POST', headers: { authorization: 'Bearer t' }, body: { displayName: 'Ana', userId: 'someone' }, query: { userId: 'someone' } }, post);
  assert.equal(post.statusCode, 200);
  assert.match(post.body.url, /^https:\/\/smarter\.poker\/hub\/training\/academy\/certificate\/[A-Za-z0-9_-]+$/);
  assert.equal(post.body.view.displayName, 'Ana');
  assert.deepEqual(db.calls[0].eqs, { user_id: 'grad-1' }, 'identity comes from the token');
  assert.doesNotMatch(JSON.stringify(post.body), /ABC123|Profile Name/);

  const token = post.body.path.slice(SHARE_PATH_PREFIX.length);
  const get = makeRes();
  await createCertificateShareHandler(deps())({ method: 'GET', headers: {}, query: { token } }, get);
  assert.equal(get.statusCode, 200);
  assert.equal(get.body.view.displayName, 'Ana');
  assert.equal(get.body.view.capstoneScorePct, 92);

  const learner = makeRes();
  await createCertificateShareHandler(deps({ getUser: async () => ({ user: { id: 'not-graduated' } }) }))({ method: 'POST', headers: { authorization: 'Bearer t' }, body: {} }, learner);
  assert.equal(learner.statusCode, 404);
  const anon = makeRes();
  await createCertificateShareHandler(deps())({ method: 'POST', headers: {}, body: {} }, anon);
  assert.equal(anon.statusCode, 401);
  const bad = makeRes();
  await createCertificateShareHandler(deps())({ method: 'GET', headers: {}, query: { token: 'short' } }, bad);
  assert.equal(bad.statusCode, 400);
  const forged = makeRes();
  await createCertificateShareHandler(deps())({ method: 'GET', headers: {}, query: { token: 'A'.repeat(64) } }, forged);
  assert.equal(forged.statusCode, 404);
  const put = makeRes();
  await createCertificateShareHandler(deps())({ method: 'PUT', headers: {}, query: {} }, put);
  assert.equal(put.statusCode, 405);
});

test('a certificate that is no longer verified stops rendering', async () => {
  const token = sealCertificateShare({ code: CODE, name: 'Ana' }, SECRET);
  assert.ok(await loadSharedCertificate(fakeDb([enrollment]), token, { loadDetails, secret: SECRET }));
  assert.equal(await loadSharedCertificate(fakeDb([{ ...enrollment, graduated_at: null }]), token, { loadDetails, secret: SECRET }), null);
});

test('the Open Graph image reads the share view from the API and trusts no URL parameter', async () => {
  const token = sealCertificateShare({ code: CODE, name: 'Ana' }, SECRET);
  let asked = '';
  const view = await fetchSharedCertificateView('https://smarter.poker/', token, {
    fetchFn: async (url) => { asked = url; return { ok: true, json: async () => ({ success: true, view: { displayName: 'Ana', graduatedAt: CERT.graduatedAt, capstoneScorePct: 92, coursesPassedCount: 20, perfectExamCount: 1, academyDiamondsEarned: 145, code: CODE } }) }; },
  });
  assert.equal(asked, `https://smarter.poker/api/training/academy/certificate-share?token=${token}`);
  assert.deepEqual(Object.keys(view).sort(), ['academyDiamondsEarned', 'capstoneScorePct', 'coursesPassedCount', 'displayName', 'graduatedAt', 'perfectExamCount']);
  assert.equal(await fetchSharedCertificateView('https://smarter.poker', token, { fetchFn: async () => ({ ok: false }) }), null);
  const og = read('pages/api/og/academy-certificate.js');
  assert.match(og, /fetchSharedCertificateView\(url\.origin, shareToken, \{ fetchFn: globalThis\.fetch \}\)/);
  assert.match(og, /const code = shared \? '' : sanitizeCertificateCode/, 'a share image never prints a code');
  assert.match(og, /'Cache-Control': shareToken && !shared\n\s+\? 'public, max-age=60, s-maxage=60'/, 'an unread share image is not cached for a day');
  assert.match(og, /const graduateName = shared\n\s+\? cleanText\(verified\.recipientName, 40, 'Academy Graduate'\)/, 'nor a name from the URL');
});

test('the longest allowed name in any script still makes a link that opens', () => {
  for (const name of ['\u738b'.repeat(SHARE_NAME_MAX), '\u00e9'.repeat(SHARE_NAME_MAX), 'W'.repeat(SHARE_NAME_MAX), '\u{20000}'.repeat(SHARE_NAME_MAX + 5)]) {
    const token = sealCertificateShare({ code: CODE, name }, SECRET);
    assert.match(token, SHARE_TOKEN_RE, `a ${[...cleanShareName(name)].length} character name fits the link`);
    assert.deepEqual(openCertificateShare(token, SECRET), { code: CODE, name: cleanShareName(name) });
    assert.ok([...cleanShareName(name)].length <= SHARE_NAME_MAX);
    assert.doesNotMatch(cleanShareName(name), /[\uD800-\uDBFF](?![\uDC00-\uDFFF])/, 'no half character');
  }
});

test('the share page is server-rendered, noindex, and names its image', () => {
  const page = read('pages/hub/training/academy/certificate/[token].js');
  assert.match(page, /export async function getServerSideProps/);
  assert.match(page, /loadSharedCertificate\(supabase, token, \{ loadDetails: loadCertificateDetails \}\)/);
  assert.match(page, /ogImage=\{view && token \? `\/api\/og\/academy-certificate\?share=\$\{encodeURIComponent\(token\)\}` : undefined\}/);
  assert.match(page, /canonical=\{view && token \? `\/hub\/training\/academy\/certificate\/\$\{token\}` : '\/hub\/training\/academy'\}/, 'a link that does not open never echoes its path into the page');
  assert.match(page, /\n\s+noindex\n/);
  assert.match(page, /'X-Robots-Tag', 'noindex, nofollow'/);
  // A link that does not open keeps the Academy shell and the Training footer
  // (Next's bare 404 page has neither) and still answers 404, or 503 when the
  // record could not be read. The footer contract in
  // e2e/global-footer-visual.spec.ts visits this route with a sample token.
  assert.match(page, /if \(!SHARE_TOKEN_RE\.test\(token\)\) return unavailable\(res, 'missing'\);/);
  assert.match(page, /if \(!view\) return unavailable\(res, 'missing'\);/);
  assert.match(page, /res\.statusCode = state === 'missing' \? 404 : 503;/);
  assert.doesNotMatch(page, /notFound: true/);
  assert.doesNotMatch(page, /certificate_code|recipientName|\.code\b/, 'the page never sees the code or profile name');
  const css = read('src/components/training/academy/AcademyCertificateShare.module.css');
  for (const r of css.matchAll(/border-radius:\s*(\d+)px/g)) assert.ok(Number(r[1]) <= 8, r[0]);
  for (const f of css.matchAll(/font-size:\s*(\d+)px/g)) assert.ok(Number(f[1]) >= 12, f[0]);
  assert.doesNotMatch(css, /999px/);
});

test('the certificate card asks which name to show, shares the link, and falls back to the verify link', () => {
  const card = read('src/components/training/academy/GraduationCertificateCard.jsx');
  assert.match(card, /onClick=\{\(\) => setShareOpen\(\(open\) => !open\)\}/);
  assert.match(card, /authedFetch\('\/api\/training\/academy\/certificate-share', \{\n\s+method: 'POST',\n\s+body: JSON\.stringify\(\{ displayName: hideName \? '' : shareName \}\),/);
  // The verify page prints the profile name and the code, so it is the
  // fallback only for a graduate who kept their profile name.
  assert.match(card, /const keptProfileName = !hideName && shareName\.trim\(\) === String\(certificate\.recipientName \|\| ''\)\.trim\(\);/);
  assert.match(card, /\(await createShareLinkPayload\(\)\) \|\| \(keptProfileName \? buildCertificateSharePayload\(certificate, origin\) : null\)/);
  assert.match(card, /Your Share Link Could Not Be Made\. Please Try Again In A Moment\./);
  assert.match(card, /shareOrCopy\(payload\)/, 'Web Share API first, copy-link fallback');
  assert.match(card, /Do Not Show A Name/);
  assert.match(card, /maxLength=\{40\}/);
  const route = read('pages/api/training/academy/certificate-share.js');
  assert.match(route, /getUser: getServerUserWithFallback,/);
  assert.match(route, /writeLimit: LIMITS\.write,/);
});
