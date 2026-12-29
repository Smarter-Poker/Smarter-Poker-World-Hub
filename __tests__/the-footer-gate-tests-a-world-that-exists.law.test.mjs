/**
 * THE FOOTER GATE TESTS A WORLD THAT EXISTS.
 *
 * On 2026-09-08 PR #1586 retired /hub/my-clubs to a 307 into Social Pages
 * Managed. The world stayed in the registry; only the page went. But
 * e2e/fixtures/world-menu-cases.ts kept a SECOND, hand-written map of world
 * id to path, and that map still said /hub/my-clubs.
 *
 * So the Global Footer E2E navigated to a redirect, landed in the Social
 * Media world, and waited ten seconds for a `my-clubs` drawer. Twice per run.
 * Every run.
 *
 *   152 failures in the last 200 runs of that workflow.
 *   Zero successes in the 16 hours after the redirect landed.
 *
 * It is not a required check, so it blocked nothing. That IS the damage: a
 * real footer regression in that window was indistinguishable from the noise,
 * and by the time anyone looked, "Global Footer E2E is always red" had become
 * something everybody knew and nobody acted on.
 *
 * The retirement commit was careful. It checked the two node suites that pin
 * route counts, and said so in its own message: "no test needs touching in
 * the same commit". The Playwright fixture was the one it could not see from
 * there. That is the gap this law closes: the path is now derived from the
 * registry the product already maintains, and the one world that genuinely
 * cannot be covered is written down with the facts that make it true.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createHttpServer } from 'node:http';
import { request as httpsRequest } from 'node:https';
import { VIDEO_LIBRARY_PLAYERS } from '../src/lib/videoLibraryPlayers.mjs';
import { createLoopbackHttpsOrigin } from '../scripts/ci/loopback-https.mjs';

import {
    canonicalPath, exclusions, pageFileFor, readRegistry,
    reachableWorlds, staleExclusions, surveyWorlds,
} from '../scripts/ci/world-menu-coverage.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

test('every world the suite visits has a page file behind it', () => {
    const missing = reachableWorlds()
        .filter((w) => pageFileFor(w.path) === null)
        .map((w) => `${w.id} -> ${w.path}`);
    assert.deepEqual(missing, [], 'a world whose route has no page cannot render a drawer');
});

test('the path comes from the registry, not from a second list', () => {
    // The bug in one line: two lists, one of them stale. There is now one.
    for (const world of readRegistry().worlds) {
        const surveyed = surveyWorlds().find((w) => w.id === world.id);
        assert.equal(surveyed.path, canonicalPath(world), `${world.id} must use its own routePrefixes[0]`);
    }
    const fixture = read('e2e/fixtures/world-menu-cases.ts');
    assert.ok(!fixture.includes('PATH_BY_WORLD'), 'the hand-written path map must not come back');
});

test('the reason my-clubs is skipped is still true', () => {
    // If either of these stops being the case, the world may be coverable
    // again - and this failing is how somebody finds out.
    assert.deepEqual(staleExclusions(), [],
        'a skipped world is only skipped while its evidence holds');
    assert.deepEqual(Object.keys(exclusions()), ['my-clubs']);
});

test('my-clubs really is a redirect, and its own route really is gated', () => {
    // Stated separately from the evidence list so that a wrong evidence
    // string cannot make both this and the check above vacuously pass.
    assert.ok(!existsSync(new URL('../pages/hub/my-clubs.js', import.meta.url)), 'one line in next.config.js is the redirect');
    assert.match(read('next.config.js'), /\{ source: '\/hub\/my-clubs', destination: '\/hub\/social-pages\?tab=managed', permanent: false \}/);
    // Nothing of ours sends a player through the retired address (issue 1587).
    for (const file of ['src/config/world-footer-navigation.json', 'src/config/hamburgerMenus.js', 'src/config/bottom-nav-routes.json', 'pages/hub/home-games/[slug]/dashboard.js']) {
        assert.ok(!read(file).includes('/hub/my-clubs'), `${file} links to the retired address`);
    }
    // Two menu rows called My Clubs opened two different places.
    assert.equal(read('src/config/hamburgerMenus.js').match(/navigation\('My Clubs'/g).length, 1);

    const world = readRegistry().worlds.find((w) => w.id === 'my-clubs');
    assert.equal(canonicalPath(world), '/hub/my-venues', 'the world itself points at my-venues');
    assert.match(read('pages/hub/my-venues.js'), /router\.push\('\/login\?redirect=\/hub\/my-venues'\)/);
});

test('the shared Arena retirement preserves the remaining world coverage', () => {
    const worlds = readRegistry().worlds;
    assert.equal(worlds.length, 13);
    assert.equal(reachableWorlds().length, 12);
    assert.ok(worlds.some((world) => world.id === 'my-clubs'));
    assert.ok(!worlds.some((world) => world.id === 'diamond-arena'));
    assert.deepEqual(
        worlds.filter((world) => !reachableWorlds().some((entry) => entry.id === world.id)).map((world) => world.id),
        ['my-clubs'],
    );
});

test('the specs say what went wrong instead of timing out', () => {
    // Sixteen hours of "Timeout 10000ms exceeded while waiting on the
    // predicate" said nothing about a redirect. Both specs now check where
    // they landed, first.
    for (const spec of ['e2e/022-world-menu-visual.spec.ts', 'e2e/023-world-menu-webkit.spec.ts']) {
        const src = read(spec);
        assert.match(src, /expectStillInWorld\(page, world\)/, `${spec} must check where it landed`);
        const goto = src.indexOf('page.goto(world.path');
        const check = src.indexOf('expectStillInWorld(page, world)');
        assert.ok(goto !== -1 && check > goto, `${spec} must check AFTER navigating`);
    }
});

test('a skipped world is left out of the cases the specs iterate', () => {
    const ids = reachableWorlds().map((w) => w.id);
    for (const skipped of Object.keys(exclusions())) {
        assert.ok(!ids.includes(skipped), `${skipped} is skipped and must not be iterated`);
    }
});

test('a stale snapshot does not outlive the world it pictured', () => {
    // The drawer marks the current route, so a snapshot taken at one path is
    // not reusable at another. A skipped world's references must go with it,
    // or the next person restoring coverage compares against a lie.
    for (const skipped of Object.keys(exclusions())) {
        for (const shot of ['desktop', 'mobile']) {
            const rel = `e2e/022-world-menu-visual.spec.ts-snapshots/${skipped}-${shot}.png`;
            assert.ok(!existsSync(join(ROOT, rel)), `${rel} pictures a world the suite no longer visits`);
        }
    }
});

// ---------------------------------------------------------------------------
// 2026-09-19. The same failure, twice more, found by running the gate by hand
// after the Marketplace restoration rather than by anything watching it.
//
// One: Phase 2 gave five Marketplace stores their own in-flow commerce footer
// and excluded them from the global matrix in pages/_app.js and in the matrix
// generator. The Playwright spec kept its own third copy of that set and was
// not updated, so it walked 194 routes against a document that states 191 and
// demanded a global footer on four routes that deliberately no longer have one.
//
// Two: the Poker Arena lobby assertion read
// `getByRole('navigation', { name: 'Poker Arena' })`. Playwright matches that
// name as a case-insensitive SUBSTRING unless told otherwise, so when the lobby
// gained an in-content "Poker Arena Resources" links list the gate reported a
// footer on a page that renders none.
//
// Neither could block anything: Global Footer E2E is still not a required
// check. Both are pinned here instead, in the file `prebuild` runs, because a
// check that nobody can see is not a check.

const FOOTER_SPEC = 'e2e/global-footer-visual.spec.ts';
const MATRIX_GENERATOR = 'scripts/generate-world-footer-route-matrix.mjs';
const APP = 'pages/_app.js';

// The one route excluded from the matrix that the runtime does not suppress:
// it answers on the server with a redirect, so there is no footer to remove.
const REDIRECT_ONLY_ROUTE = '/hub/marketplace';

const routeSet = (rel, identifier) => {
    const source = read(rel);
    const opening = new RegExp(`${identifier}\\s*=\\s*new Set\\(\\[`).exec(source);
    assert.ok(opening, `${rel} no longer declares ${identifier} as a Set literal`);
    const start = opening.index + opening[0].length;
    const end = source.indexOf('\n]', start);
    assert.ok(end > start, `${rel} declares ${identifier} without a closing bracket`);
    return source.slice(start, end)
        .split(',')
        .map((entry) => entry.replace(/\/\/.*$/gm, '').trim())
        .filter(Boolean)
        .map((entry) => {
            const quoted = /^['"](.+)['"]$/.exec(entry);
            assert.ok(quoted, `${rel} lists a non-literal route in ${identifier}: ${entry}`);
            return quoted[1];
        })
        .sort();
};

test('the walk and the document it is measured against exclude the same routes', () => {
    // The spec asserts its walked length equals the total printed in
    // docs/world-hub-footer-route-matrix.md. That total is produced by the
    // generator. If the two exclusion sets disagree the walk cannot match the
    // document, and the failure reads as a route-count drift rather than as
    // the stale copy it is.
    assert.deepEqual(
        routeSet(FOOTER_SPEC, 'PAGE_OWNED_FOOTER_ROUTES'),
        routeSet(MATRIX_GENERATOR, 'pageOwnedFooterRoutes'),
        `${FOOTER_SPEC} and ${MATRIX_GENERATOR} must exclude exactly the same routes`,
    );
});

test('the runtime suppresses the global footer on every excluded route that renders', () => {
    const excluded = routeSet(MATRIX_GENERATOR, 'pageOwnedFooterRoutes');
    assert.deepEqual(
        routeSet(APP, 'MARKETPLACE_PAGE_OWNED_FOOTER_ROUTES'),
        excluded.filter((route) => route !== REDIRECT_ONLY_ROUTE),
        `${APP} must suppress the footer on every excluded route but ${REDIRECT_ONLY_ROUTE}`,
    );
    assert.ok(excluded.includes(REDIRECT_ONLY_ROUTE), `${REDIRECT_ONLY_ROUTE} must stay excluded`);

    // Stated separately so a wrong exclusion cannot make the asymmetry above
    // vacuously correct: that route is excluded because it renders nothing.
    const stub = read('pages/hub/marketplace.js');
    assert.match(stub, /export async function getServerSideProps/);
    assert.match(stub, /redirect:\s*\{/);
    assert.match(stub, /destination:\s*`\/hub\/diamond-store\$\{query\}`/);
    assert.match(stub, /return null;/);
});

test('every route the walk excludes is still a page', () => {
    for (const route of routeSet(MATRIX_GENERATOR, 'pageOwnedFooterRoutes')) {
        const base = join(ROOT, 'pages', route.replace(/^\//, ''));
        const found = ['.js', '.jsx', '.ts', '.tsx']
            .flatMap((ext) => [`${base}${ext}`, join(base, `index${ext}`)])
            .some((candidate) => existsSync(candidate));
        assert.ok(found, `${route} is excluded from the footer matrix but no longer exists`);
    }
});

test('the walk probes each world where its global footer actually lives', () => {
    const spec = read(FOOTER_SPEC);
    const opening = /const WORLD_ROUTES = \[/.exec(spec);
    assert.ok(opening, `${FOOTER_SPEC} no longer declares WORLD_ROUTES`);
    const block = spec.slice(opening.index + opening[0].length, spec.indexOf('\n];', opening.index));
    const excluded = routeSet(FOOTER_SPEC, 'PAGE_OWNED_FOOTER_ROUTES');
    const probes = [...block.matchAll(/(?:route|childRoute):\s*'([^']+)'/g)].map((m) => m[1]);
    assert.ok(probes.length >= 2, 'WORLD_ROUTES must still probe routes');
    for (const probe of probes) {
        assert.ok(
            !excluded.includes(probe),
            `${probe} owns its own footer, so it cannot be used to assert the global one`,
        );
    }
});

test('data-dependent city tournament routes use the qualifying live sample', () => {
    const spec = read(FOOTER_SPEC);
    assert.match(spec, /import\s*\{\s*tournamentIntentInventory\s*\}\s*from\s*['"]\.\.\/src\/lib\/poker-near-me\/intentPages\.mjs['"]/);
    assert.match(spec, /import\s*\{\s*weekendWindowDates\s*\}\s*from\s*['"]\.\.\/src\/lib\/poker-near-me\/intentPagesServer\.mjs['"]/);
    assert.match(spec, /const CITY_WEEKEND_SOURCE_ROUTE\s*=\s*['"]\/hub\/poker-near-me\/in\/\[state\]\/\[city\]\/this-weekend['"]/);
    assert.match(spec, /async function cityWeekendFooterSample\s*\(/);
    assert.match(spec, /'\/hub\/training\/academy\/\[phaseId\]\/\[courseId\]': '\/hub\/training\/academy\/phase-1\/course-1-1\?tab=lab'/);
    assert.match(spec, /'\/hub\/trivia\/quiz\/\[topic\]': '\/hub\/trivia\/quiz\/icm-bubble-basics'/);
    assert.match(spec, /tournamentIntentInventory\s*\(/);
    assert.match(spec, /CITY_WEEKEND_SOURCE_ROUTE\s*&&\s*cityWeekendSample\.path/);
    assert.match(spec, /const STATE_INTENT_SOURCE_ROUTE\s*=\s*['"]\/hub\/poker-near-me\/in\/\[state\]\/tournaments\/\[intent\]['"]/);
    assert.match(spec, /async function stateTournamentFooterSample\s*\(/);
    assert.match(spec, /STATE_INTENT_SOURCE_ROUTE\s*&&\s*stateTournamentSample\.path/);
    assert.match(spec, /without qualifying tournaments/);
    assert.match(spec, /expose unavailable schedule data as 503/);
});

test('a footer is identified by its exact name, never by a substring of one', () => {
    // `getByRole(role, { name })` is a case-insensitive substring match by
    // default. Every footer nav in this gate is looked up by an exact name so
    // that ordinary page content carrying a world's name in its own label
    // cannot be counted as, or mistaken for, that world's footer.
    const spec = read(FOOTER_SPEC);
    const lookups = [...spec.matchAll(/getByRole\(\s*'navigation'\s*,\s*\{([^}]*)\}/g)];
    assert.ok(lookups.length > 0, `${FOOTER_SPEC} no longer looks a footer up by role`);
    for (const lookup of lookups) {
        assert.match(
            lookup[1],
            /exact:\s*true/,
            `a navigation lookup in ${FOOTER_SPEC} matches a substring: {${lookup[1].trim()}}`,
        );
    }

    // The lobby must be provably footerless, not merely unnamed: the arena's
    // dock is the thing that must be absent, and it carries its own controls.
    const lobby = spec.slice(spec.indexOf("await visit(page, '/hub/club-arena');"));
    assert.match(
        lobby.slice(0, 900),
        /await expect\(page\.locator\('\[data-footer-control\]'\)\)\.toHaveCount\(0\);/,
        'the lobby must assert the arena dock is absent, not just that a name is',
    );
});

test('the specs never import a module Playwright cannot transpile', () => {
    // Playwright compiles .ts specs to CommonJS. An `.mjs` that uses
    // `import.meta` throws "Cannot use 'import.meta' outside a module" at
    // load time, and Playwright reports that as "No tests found" - a suite
    // that passes by running nothing, which is exactly the failure this file
    // exists to prevent. Caught by running it; pinned so nobody has to.
    const fixture = read('e2e/fixtures/world-menu-cases.ts');
    const imports = [...fixture.matchAll(/from\s+'([^']+)'/g)].map((m) => m[1]);
    assert.deepEqual(imports.filter((i) => i.endsWith('.mjs')), [],
        'the specs and the node law share JSON, they do not import each other');
    assert.ok(imports.includes('./world-menu-signed-out-exclusions.json'),
        'the skip list must be the same file the law reads');
});

test('the footer gate waits for product facts instead of WebKit lifecycle accidents', () => {
    const spec = read(FOOTER_SPEC);
    const app = read('pages/_app.js');
    assert.match(
        spec,
        /page\.goto\(route, \{ waitUntil: 'commit', timeout: 15_000 \}\)/,
        'route navigation must stop waiting once the production document commits',
    );
    assert.doesNotMatch(
        app,
        /worldHubHydrated/,
        'production code must not carry a test-only hydration marker',
    );
    assert.doesNotMatch(
        spec,
        /visitHydrated|worldHubHydrated/,
        'WebKit readiness must not depend on an unrelated global effect',
    );
    assert.match(
        spec,
        /const visitReady = async[\s\S]*?attempt < 2[\s\S]*?timeout: 7_500/,
        'product-owned readiness must retry within a bounded per-test budget',
    );
    assert.match(
        spec,
        /visitReady\(page, '\/hub\/diamond-store'[\s\S]*?data-world-copy-policy[\s\S]*?marketplace/,
        'the marketplace test must wait for its own client-owned copy-policy effect',
    );
    assert.match(
        spec,
        /page\.goto\(definition!\.artwork\.src[\s\S]*?waitUntil: 'load'[\s\S]*?approved artwork was not served[\s\S]*?toBe\(200\)/,
        'the artwork matrix must prove and warm the exact asset in the browser before rendering it',
    );
    assert.match(
        spec,
        /for \(let attempt = 0; attempt < 3; attempt \+= 1\)/,
        'navigation recovery must remain bounded to three attempts',
    );
    assert.match(
        spec,
        /page\.goto\('about:blank', \{ waitUntil: 'commit', timeout: 5_000 \}\)/,
        'a failed navigation attempt must discard the stranded document before retrying',
    );
    assert.match(
        spec,
        /TimeoutError\|Navigation timeout/,
        'a bounded WebKit navigation timeout must receive the same limited retry as document replacement',
    );
    assert.doesNotMatch(
        spec,
        /image\.decode\(\)/,
        'WebKit image readiness must be polled from complete and intrinsic size, not decode()',
    );
    assert.match(
        spec,
        /navBox!\.height - expectedArenaDockHeight\(320\)/,
        'the 320px check must measure the fixed control shell against its own shared height token',
    );
    assert.match(
        spec,
        /visitReady\(page, '\/hub\/training'[\s\S]*?data-footer-scroll-armed[\s\S]*?value: 'true'/,
        'hydration-owned scroll behavior must receive its explicit bounded readiness wait',
    );
});


test('the local PWA browser build never impersonates HTTPS Vercel hosting', () => {
    const workflow = read('.github/workflows/global-footer-e2e.yml');
    const config = read('next.config.js');
    assert.match(workflow, /PWA_ENABLED: '1'/);
    assert.doesNotMatch(workflow, /^\s+VERCEL: /m);
    assert.match(config, /disable: !\(process.env.VERCEL \|\| process.env.PWA_ENABLED === '1'\)/);
    assert.match(config, /process.env.VERCEL \? \['upgrade-insecure-requests'\]/);
});

test('the Arena probe uses TLS while retaining its upstream security and footer assertions', () => {
    const spec = read(FOOTER_SPEC);
    assert.match(spec, /import \{ localHttpsTest \} from '\.\/fixtures\/loopbackHttps'/);
    assert.match(spec, /localHttpsTest\('Poker Arena lobby stays footerless and its probe route stays complete'/);
    assert.match(spec, /probeResponse\?\.headers\(\)\['content-security-policy'\]\)\.toContain\('upgrade-insecure-requests'\)/);
    assert.match(spec, /expect\(clubNav\)\.toHaveCount\(1\)/);
    assert.match(spec, /expect\(clubNav\.locator\('\[data-footer-control\]'\)\)\.toHaveCount\(6\)/);
    const fixture = read('e2e/fixtures/loopbackHttps.ts');
    assert.match(fixture, /generatedOrigins\.has\(baseURL \?\? ''\) \? true : ignoreHTTPSErrors/);
    assert.match(fixture, /await bridge\.close\(\)/);
    assert.doesNotMatch(fixture, /bypassCSP/);
});

test('the loopback TLS origin preserves response headers, status, body and request routing', async (t) => {
    const policy = "default-src 'self'; script-src 'self'; upgrade-insecure-requests";
    const seen = [];
    const upstream = createHttpServer(async (request, response) => {
        const chunks = [];
        for await (const chunk of request) chunks.push(chunk);
        seen.push({ path: request.url, method: request.method, body: Buffer.concat(chunks).toString() });
        response.writeHead(207, {
            'content-security-policy': policy,
            'cache-control': 'no-store',
            'set-cookie': ['first=1; Secure', 'second=2; Secure'],
        });
        response.end('original upstream bytes');
    });
    await new Promise((resolve) => upstream.listen(0, '127.0.0.1', resolve));
    t.after(() => new Promise((resolve) => {
        upstream.close(resolve);
        upstream.closeAllConnections();
    }));
    const bridge = await createLoopbackHttpsOrigin(`http://127.0.0.1:${upstream.address().port}`);
    t.after(() => bridge.close());
    const request = (options = {}) => new Promise((resolve, reject) => {
        const req = httpsRequest(`${bridge.origin}/hub/club-arena/dev/footer?probe=1`, {
            method: 'POST', ...options,
        }, async (response) => {
            const chunks = [];
            for await (const chunk of response) chunks.push(chunk);
            resolve({ status: response.statusCode, headers: response.headers, body: Buffer.concat(chunks).toString() });
        });
        req.on('error', reject);
        req.end('request bytes');
    });
    // The generated certificate is private to this origin; it is not globally trusted.
    await assert.rejects(request(), /self-signed certificate/);
    const response = await request({ ca: bridge.certificate });
    assert.equal(response.status, 207);
    assert.equal(response.headers['content-security-policy'], policy);
    assert.equal(response.headers['cache-control'], 'no-store');
    assert.deepEqual(response.headers['set-cookie'], ['first=1; Secure', 'second=2; Secure']);
    assert.equal(response.body, 'original upstream bytes');
    assert.deepEqual(seen, [{ path: '/hub/club-arena/dev/footer?probe=1', method: 'POST', body: 'request bytes' }]);
});

test('the test TLS origin cannot proxy a public host, credentials or a base path', async () => {
    for (const target of [
        'https://smarter.poker', 'http://smarter.poker', 'http://127.0.0.1.example.com',
        'http://user:password@localhost:3000', 'http://localhost:3000/hub',
    ]) {
        await assert.rejects(createLoopbackHttpsOrigin(target), /loopback HTTP origin/);
    }
});


test('the watch footer uses a verified catalog ID instead of unresolved dynamic parameters', () => {
    const spec = read('e2e/global-footer-visual.spec.ts');
    assert.match(spec, /VIDEO_WATCH_SOURCE_ROUTE = '\/hub\/video-library\/watch\/\[videoId\]\/\[\[\.\.\.slug\]\]'/);
    assert.match(spec, /request\.get\('\/api\/video-library\/catalog\?limit=1'\)/);
    assert.match(spec, /sourceRoute === VIDEO_WATCH_SOURCE_ROUTE \? watchRoute : reachableRoute/);
    assert.match(spec, /expect\(response\.status\(\)\)\.toBe\(200\)/);
});

test('the channel footer samples canonical registry data instead of a nonexistent channel', () => {
    const spec = read('e2e/global-footer-visual.spec.ts');
    assert.match(spec, /VIDEO_CHANNEL_SOURCE_ROUTE = '\/hub\/video-library\/channels\/\[channelId\]'/);
    assert.match(spec, /request\.get\('\/api\/video-library\/channels'\)/);
    assert.match(spec, /sourceRoute === VIDEO_CHANNEL_SOURCE_ROUTE \? channelRoute : sampledRoute/);
    assert.match(spec, /channelFooterSample\(request\)/);
});

test('the player footer executes a catalog-confirmed canonical sampler instead of the generic sample route', async () => {
    const spec = read(FOOTER_SPEC);
    assert.match(spec, /VIDEO_PLAYER_SOURCE_ROUTE = '\/hub\/video-library\/players\/\[playerId\]'/);
    assert.match(spec, /sourceRoute === VIDEO_PLAYER_SOURCE_ROUTE \? playerRoute : channelSampledRoute/);
    assert.match(spec, /const playerRoute = await playerFooterSample\(request\)/);
    assert.match(spec, /import \{ VIDEO_LIBRARY_PLAYERS \} from '\.\.\/src\/lib\/videoLibraryPlayers.mjs'/);
    const start = spec.indexOf('async function playerFooterSample(');
    const end = spec.indexOf('\n}', start) + 2;
    assert.ok(start >= 0 && end > start);
    const executable = spec.slice(start, end).replace('request: APIRequestContext', 'request').replace(': Promise<string>', '');
    const expect = value => ({ toBe(expected) { assert.equal(value, expected); }, toMatch(pattern) { assert.match(value, pattern); } });
    const sample = new Function('expect', 'VIDEO_LIBRARY_PLAYERS', `${executable}; return playerFooterSample;`)(expect, VIDEO_LIBRARY_PLAYERS);
    const calls = [], player = VIDEO_LIBRARY_PLAYERS[0];
    const request = payload => ({ async get(url) { calls.push(url); return { ok: () => true, json: async () => payload }; } });
    assert.equal(await sample(request({ success: true, player, data: [] })), player.path);
    const handler = read('pages/api/video-library/catalog.js');
    const parameter = /const playerRequested = firstQueryValue\(req\.query\.([A-Za-z]+)\)/.exec(handler)?.[1];
    assert.ok(parameter, 'The sampler must use the query parameter consumed by the actual catalog owner');
    assert.deepEqual(calls, [`/api/video-library/catalog?${parameter}=${encodeURIComponent(player.id)}&limit=1`]);
    await assert.rejects(sample(request({ success: true, player: { ...player, id: 'sample' }, data: [] })), /sample/);
    await assert.rejects(sample(request({ success: true, player: { ...player, path: '/hub/video-library/players/sample' }, data: [] })), /sample/);
});

/* A minimum height taller than the content freezes the document height, so the
   footer cannot tell the browser keeping its place from the reader scrolling up.
   CI's short catalog turned that into a failure that looked random (2026-12-26). */
test('the footer gate makes a page tall with real content, not a minimum height alone', () => {
    const spec = read('e2e/global-footer-visual.spec.ts');
    const helper = /async function makePageTall[\s\S]*?\n\}\n/.exec(spec)?.[0];
    assert.ok(helper, 'makePageTall is missing');
    assert.match(helper, /cssText = 'height:400vh;/);
    assert.match(helper, /document\.body\.appendChild\(spacer\)/);
    assert.doesNotMatch(spec.replace(helper, ''), /style\.minHeight\s*=/, 'every tall page must go through makePageTall');
    assert.equal(spec.match(/await makePageTall\(page\)/g)?.length, 2);
});

test('the merchandise sample tracks an approved detail page across product retirements', () => {
    const suite = read('e2e/global-footer-visual.spec.ts');
    assert.match(suite, /productId: signatureMerch\[0\]\.key/);
    assert.match(suite, /must be an approved detail page`\)\.toBe\(200\)/);
    assert.match(read('pages/hub/merch-store/[productId].js'), /paths: signatureMerch\.map/);
});
