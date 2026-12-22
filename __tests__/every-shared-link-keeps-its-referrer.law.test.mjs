/**
 * LAW: EVERY SHARED LINK KEEPS ITS REFERRER (2026-12-22).
 *
 * Agents reported players who signed up from their link and landed under the
 * club owner. The placement was right; the referrer never reached it:
 *   1. /t/<id>?i=<code> (a shared tournament) kept no cookie, though /g and /l
 *      did. An agent's two tournament invites credited nobody.
 *   2. Signup and login read a return path's code only for /invite/<club>, so
 *      /hub/club-arena/tournaments/<id>?i=<code> was saved on the new account
 *      (Mighty0521) and ignored.
 *   3. Login bound only ?invite=, so "Sign In", then Google, lost the rest.
 *
 * Run: node --test __tests__/every-shared-link-keeps-its-referrer.law.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { linkedSignupReferral } from '../src/lib/signupReferralEntry.mjs';
import * as club from '../src/lib/clubInvite.js';
import { sanitizeShareParams, normalizeGameId } from '../src/lib/sharedGameLink.js';

const read = p => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const CODE = '4D83858';
const ID = '0c77d793-d785-4dc6-8f25-8ad79c69509e';
const CLUB = { code: CODE, kind: 'club' };

test('every form of a shared Club Arena link names its sender as a return path', () => {
    const paths = [
        `/hub/club-arena/tournaments/${ID}?i=${CODE}`, // Mighty0521's own signup record
        `/hub/club-arena/tournaments/${ID}?i=${CODE}&invite=a1b2c3d4e5f60718293a4b5c6d7e8f90`,
        `/hub/club-arena/table/${ID}?i=${CODE}&cluster=${ID}`,
        `/hub/club-arena/lightning/${ID}?i=${CODE.toLowerCase()}`,
        `/hub/club-arena/i/${CODE}?next=%2Ftable%2F${ID}`,
        `/hub/club-arena/invite/kings-club?ref=1033598&i=${CODE}`,
        `/hub/club-arena/?i=${CODE}`,
    ];
    for (const path of paths) {
        for (const key of ['redirect', 'next']) assert.deepEqual(linkedSignupReferral({ [key]: path }), CLUB, path);
    }
    const invite = '/hub/club-arena/invite';
    assert.deepEqual(linkedSignupReferral({ redirect: `${invite}/kings?ref=1033598` }), { code: '1033598', kind: 'player' });
    assert.deepEqual(linkedSignupReferral({ redirect: `${invite}?ref=1033598` }), { code: '1033598', kind: 'player' });
    assert.deepEqual(linkedSignupReferral({ redirect: `${invite}/kings?ref=KingFish` }), { code: 'KINGFISH', kind: 'player' });
    assert.deepEqual(linkedSignupReferral({ redirect: `${invite}?ref=sp-7452fd` }), { code: 'SP-7452FD', kind: 'crew' });
});

test('a campaign tag, a seat-hold token or another site is never read as a referrer', () => {
    for (const path of [
        '/hub/trivia/daily?ref=1033598',
        '/hub/club-arena/tournaments/x?ref=1033598',
        `/hub/club-arena/table/${ID}?invite=${CODE}`,
        `/hub/club-arena-other/table/${ID}?i=${CODE}`,
        `//evil.example/hub/club-arena/table/${ID}?i=${CODE}`,
        `https://evil.example/hub/club-arena/table/${ID}?i=${CODE}`,
        `/hub/club-arena/table/${ID}?i=NOTACODE`,
    ]) assert.equal(linkedSignupReferral({ redirect: path }), null, path);
});

/** The page's real getServerSideProps, with its reads replaced. */
function serverSide(file, scope) {
    const source = read(file);
    const start = source.indexOf('export async function getServerSideProps');
    const body = source.slice(start, source.indexOf('\n}\n', start) + 2)
        .replace('export async function', 'async function').replaceAll('await import(', 'await load(');
    return new Function(...Object.keys(scope), `${body}; return getServerSideProps;`)(...Object.values(scope));
}
function response() {
    const headers = {};
    return { headers, setHeader: (k, v) => { headers[k] = v; }, getHeader: k => headers[k] };
}
const LANDINGS = { t: 'pages/t/[id].js', g: 'pages/g/[id].js', l: 'pages/l/[id].js' };
async function open(kind, { agent = 'Mozilla/5.0 (Linux; Android 10; K) Chrome/159.0', cookie = '', i = CODE } = {}) {
    const missing = async () => ({ status: 'missing' });
    const page = serverSide(LANDINGS[kind], {
        ...club, sanitizeShareParams, normalizeGameId, normalizeTournamentId: normalizeGameId,
        readSharedTournament: missing, readSharedTable: missing, readSharedLightning: missing,
    });
    const res = response();
    await page({ params: { id: ID }, query: i ? { i } : {}, req: { headers: { 'user-agent': agent, cookie } }, res });
    return res.headers;
}

test('a shared tournament, table and Lightning link each keep the sender for signup', async () => {
    for (const kind of Object.keys(LANDINGS)) {
        const headers = await open(kind);
        const kept = club.parseInviteCookieValue(club.readCookie(headers['Set-Cookie'], club.CLUB_INVITE_COOKIE));
        assert.equal(kept?.code, CODE, `/${kind} keeps the sender`);
        assert.equal(headers['Cache-Control'], 'private, no-store', `/${kind} is not cached for the next visitor`);

        const first = `${club.CLUB_INVITE_COOKIE}=${club.inviteCookieValue('ZG9YGMZ', Date.now() - 1000)}`;
        assert.equal((await open(kind, { cookie: first }))['Set-Cookie'], undefined, `/${kind}: first link wins`);
        assert.equal((await open(kind, { agent: 'WhatsApp/2.24' }))['Set-Cookie'], undefined, `/${kind}: a crawler is nobody`);
        assert.equal((await open(kind, { i: null }))['Set-Cookie'], undefined);
        assert.match(read(LANDINGS[kind]), /if \(inviteCode\) rememberInvite\(inviteCode\);/);
    }
});

test('login and signup bind the sender on the server before the page is drawn', async () => {
    for (const file of ['pages/auth/login.js', 'pages/auth/signup.js']) {
        const run = async (query, existing = null) => {
            const bound = [];
            const binding = {
                readOrPromoteSignupReferral: async () => existing,
                bindSignupReferral: async (_req, _res, code, kind) => { bound.push({ code, kind }); return { code, kind }; },
            };
            const page = serverSide(file, {
                linkedSignupReferral,
                load: async name => { if (name.includes('signupReferralBinding')) return binding; throw new Error('not under test'); },
                hasPrefillParams: () => false, takePrefillCookie: () => null, extractServerGeo: () => null,
                inferKingsClubAdOfferFromCampaign: () => null, searchWithoutPrefill: () => '', writePrefillCookie: () => {},
            });
            const { props } = await page({ req: { headers: {} }, res: response(), query });
            return { bound, props };
        };
        const shared = await run({ redirect: `/hub/club-arena/tournaments/${ID}?i=${CODE}` });
        assert.deepEqual(shared.bound, [CLUB], file);
        assert.equal(shared.props.initialClubReferral?.code, CODE, `${file} shows and submits the sender`);
        assert.deepEqual((await run({ ref: '1033598' })).bound.map(x => x.code), ['1033598'], file);
        assert.deepEqual((await run({ invite: CODE })).bound, [CLUB], file);
        assert.deepEqual((await run({ redirect: `/hub/club-arena/table/${ID}?i=${CODE}` }, { kind: 'club', code: 'ZG9YGMZ' })).bound, [], `${file}: first link wins`);
        assert.deepEqual((await run({})).bound, [], file);
    }
});

test('a new kind of shared link cannot ship without keeping its sender', () => {
    const walk = dir => readdirSync(new URL(`../${dir}`, import.meta.url)).flatMap(name => {
        const path = `${dir}/${name}`;
        return statSync(new URL(`../${path}`, import.meta.url)).isDirectory() ? walk(path) : /\.jsx?$/.test(name) ? [path] : [];
    });
    const landings = walk('pages').filter(path => !path.startsWith('pages/api/') && read(path).includes('sanitizeShareParams('));
    assert.ok(landings.length >= 3, 'the scan finds the known landings');
    for (const path of landings) assert.match(read(path), /keepSharedInvite\(req, res, /, `${path} reads a sender's code and must keep it`);
});
