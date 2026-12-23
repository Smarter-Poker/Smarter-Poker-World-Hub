/**
 * Route audit WH-D2 (2026-12-10). /api/og/series-card and /api/og/venue-card
 * took `?logo=<any https URL>` from an anonymous caller, fetched it from our
 * servers (redirects followed, up to 2 MB) and drew the result into a
 * first-party card. /api/og/club-invite did the same with a club's stored
 * logo address. The three copies of that fetch are now one helper that
 * accepts only the platform's image hosts (the list the Content-Security-
 * Policy and the page components already use) and re-checks a redirect.
 * These cases run the real helper against the real host list, with the
 * network replaced.
 * Run: node --experimental-vm-modules --test __tests__/og-cards-fetch-only-platform-image-hosts.test.mjs
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRouteContext, loadModule } from './helpers/api-route-vm.mjs';

const REPO = fileURLToPath(new URL('../', import.meta.url));
// API_ROUTE_VM_ROOT points at another copy of the tree, to show the cases failing before the fix.
const SOURCE_ROOT = process.env.API_ROUTE_VM_ROOT ? resolve(process.env.API_ROUTE_VM_ROOT) + '/' : REPO;
const imageHosts = createRequire(REPO)('./src/lib/security/imageHosts.js');
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function network(routes) {
    const requested = [];
    const fetchImpl = async (url, options = {}) => {
        requested.push({ url: String(url), redirect: options.redirect });
        const route = routes[String(url)];
        if (!route) throw new Error(`unexpected fetch of ${url}`);
        if (route.location) {
            if (options.redirect === 'error') throw new TypeError('redirect refused');
            return { status: 302, ok: false, headers: { get: name => (name === 'location' ? route.location : null) } };
        }
        const bytes = route.bytes || PNG;
        return {
            status: route.status || 200,
            ok: (route.status || 200) < 300,
            headers: { get: name => (name === 'content-type' ? (route.type || 'image/png') : null) },
            arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength),
        };
    };
    return { requested, fetchImpl };
}

async function helper() {
    const context = createRouteContext({ Uint8Array, String, btoa, RegExp });
    const module = await loadModule('src/lib/og/embeddableLogo.js', { imageHosts }, context);
    return module.namespace;
}

const MIRROR = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/42.png';

test('restricted: a logo address on a host the platform does not serve is never fetched', async () => {
    const { embeddableLogo } = await helper();
    for (const url of [
        'https://attacker.example/logo.png',
        'https://169.254.169.254/latest/meta-data/',
        'https://localhost/admin.png',
        'https://10.0.0.5/logo.png',
        'https://[::1]/logo.png',
        'https://smarter.poker.attacker.example/logo.png',
        'https://user:pass@kuklfnapbkmacvwxktbh.supabase.co/x.png',
        'https://kuklfnapbkmacvwxktbh.supabase.co:8443/x.png',
        'http://kuklfnapbkmacvwxktbh.supabase.co/x.png',
        'file:///etc/passwd',
        'not a url',
        '',
        null,
    ]) {
        const { requested, fetchImpl } = network({});
        assert.equal(await embeddableLogo(url, { fetchImpl }), null, String(url));
        assert.equal(requested.length, 0, `no request leaves the server for ${url}`);
    }
});

test('restricted: a redirect from an allowed host to another host is not followed', async () => {
    const { embeddableLogo } = await helper();
    const { requested, fetchImpl } = network({
        [MIRROR]: { location: 'https://attacker.example/logo.png' },
        'https://attacker.example/logo.png': {},
    });
    assert.equal(await embeddableLogo(MIRROR, { fetchImpl }), null);
    assert.deepEqual(requested.map(entry => entry.url), [MIRROR], 'the second host is never contacted');
    assert.equal(requested[0].redirect, 'manual', 'the platform does not follow redirects on its own');
});

test('restricted: a second redirect is refused', async () => {
    const { embeddableLogo } = await helper();
    const second = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/b.png';
    const { fetchImpl } = network({ [MIRROR]: { location: second }, [second]: { location: MIRROR } });
    assert.equal(await embeddableLogo(MIRROR, { fetchImpl }), null);
});

test('restricted: an answer that is not a picture, or is too large, is not drawn', async () => {
    const { embeddableLogo, LOGO_MAX_BYTES } = await helper();
    for (const route of [{ type: 'text/html' }, { type: 'image/svg+xml' }, { status: 404 }, { bytes: new Uint8Array(LOGO_MAX_BYTES + 1) }, { bytes: new Uint8Array(0) }]) {
        const { fetchImpl } = network({ [MIRROR]: route });
        assert.equal(await embeddableLogo(MIRROR, { fetchImpl }), null);
    }
});

test('legitimate: a logo on the platform mirror is fetched and embedded', async () => {
    const { embeddableLogo } = await helper();
    const { requested, fetchImpl } = network({ [MIRROR]: {} });
    const data = await embeddableLogo(MIRROR, { fetchImpl });
    assert.equal(data, `data:image/png;base64,${Buffer.from(PNG).toString('base64')}`);
    assert.equal(requested.length, 1);
});

test('legitimate: one redirect that stays on an allowed host is followed', async () => {
    const { embeddableLogo } = await helper();
    const moved = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/moved.png';
    const { fetchImpl } = network({ [MIRROR]: { location: moved }, [moved]: { type: 'image/webp' } });
    assert.match(await embeddableLogo(MIRROR, { fetchImpl }), /^data:image\/webp;base64,/);
});

test('legitimate: a club logo stored as a site address, at its real size, is drawn (2026-12-23)', async () => {
    const { embeddableLogo } = await helper();
    const LOGO = '/hub/club-arena/images/kings-club-logo.png';
    const { requested, fetchImpl } = network({ [`https://smarter.poker${LOGO}`]: { bytes: new Uint8Array(2_606_997).fill(1) } });
    assert.match(await embeddableLogo(LOGO, { fetchImpl, origin: 'https://smarter.poker', maxBytes: 5_000_000 }), /^data:image\/png;base64,/);
    assert.deepEqual(requested.map(entry => entry.url), [`https://smarter.poker${LOGO}`]);
    // A card whose address comes from the query gives no origin, and "//host" is another host.
    assert.equal(await embeddableLogo(LOGO, { fetchImpl }), null);
    assert.equal(await embeddableLogo('//attacker.example/x.png', { fetchImpl, origin: 'https://smarter.poker' }), null);
    assert.equal(requested.length, 1);
    const card = readFileSync(`${SOURCE_ROOT}pages/api/og/club-invite.js`, 'utf8');
    assert.match(card, /const SITE = 'https:\/\/smarter\.poker';/);
    for (const other of ['series-card', 'venue-card']) {
        assert.doesNotMatch(readFileSync(`${SOURCE_ROOT}pages/api/og/${other}.js`, 'utf8'), /origin:/, other);
    }
});

test('legitimate: a card can keep its own narrower type list', async () => {
    const { embeddableLogo } = await helper();
    const { fetchImpl } = network({ [MIRROR]: { type: 'image/webp' } });
    assert.equal(await embeddableLogo(MIRROR, { fetchImpl, types: /^image\/(png|jpe?g|gif)\b/i }), null);
});

test('the three cards fetch through the helper and carry no copy of their own', () => {
    for (const file of ['series-card.js', 'venue-card.js', 'club-invite.js']) {
        const source = readFileSync(`${SOURCE_ROOT}pages/api/og/${file}`, 'utf8');
        assert.match(source, /import \{ embeddableLogo \} from '\.\.\/\.\.\/\.\.\/src\/lib\/og\/embeddableLogo'/, file);
        assert.doesNotMatch(source, /async function embeddableLogo/, `${file} has no fetch of its own`);
        assert.doesNotMatch(source, /\bfetch\(url\b/, `${file} does not fetch a caller-supplied address itself`);
    }
});
