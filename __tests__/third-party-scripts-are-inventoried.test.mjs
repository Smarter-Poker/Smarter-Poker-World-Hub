/* Every outside script and stylesheet host the CSP allows is listed, with its
   reason, in docs/security/THIRD-PARTY-SCRIPTS.md, and no source file injects
   a script from a host the CSP does not allow. Front door lane, 2026-12-11.
   Fails on main: the inventory did not exist, and script-src still allowed
   maps.googleapis.com, unpkg.com and all of cdn.jsdelivr.net.  */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import frameHosts from '../src/lib/security/frameHosts.js';

const { FRAME_SOURCES } = frameHosts;

const ROOT = process.cwd();
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const CONFIG = read('next.config.js');
const DOC = read('docs/security/THIRD-PARTY-SCRIPTS.md');

function directive(name) {
    const m = CONFIG.match(new RegExp(`"${name} ([^"]+)"`));
    assert.ok(m, `${name} is written in next.config.js`);
    return m[1].split(/\s+/).filter((t) => /^(https|wss):\/\//.test(t));
}

test('every outside host in script-src and style-src is in the inventory', () => {
    for (const source of [...directive('script-src'), ...directive('style-src')]) {
        assert.ok(DOC.includes(source.replace(/\/$/, '')), `${source} is allowed by the CSP but missing from docs/security/THIRD-PARTY-SCRIPTS.md`);
    }
});

test('the hosts removed on 2026-12-11 stay out of script-src, style-src and connect-src', () => {
    const scripts = directive('script-src');
    assert.ok(!scripts.includes('https://maps.googleapis.com'), 'Google Maps JS has no loader');
    assert.ok(!scripts.some((s) => s.startsWith('https://unpkg.com')), 'unpkg is not a script host');
    assert.ok(!scripts.includes('https://cdn.jsdelivr.net'), 'jsDelivr is narrowed to pinned jsQR 1.4.0 files only');
    assert.ok(scripts.includes('https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.js'));
    assert.ok(scripts.includes('https://cdn.jsdelivr.net/npm/jsqr@1.4.0/dist/jsQR.min.js'));
    const styles = directive('style-src');
    assert.ok(!styles.some((s) => /unpkg\.com|cdn\.jsdelivr\.net/.test(s)));
    assert.ok(!directive('connect-src').includes('https://maps.googleapis.com'));
});

function walk(dir, out = []) {
    for (const entry of fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true })) {
        const rel = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(rel, out);
        else if (/\.(js|jsx|mjs|ts|tsx|css)$/.test(entry.name)) out.push(rel);
    }
    return out;
}

test('no source file loads a script or stylesheet from a host the CSP does not allow', () => {
    const allowed = [...directive('script-src'), ...directive('style-src')];
    const loader = /(?:script\.src|\.src\s*=|link\.href|href\s*=|@import url\()\s*['"`(]*\s*(https:\/\/[^'"`)\s$]+)/g;
    const offenders = [];
    for (const file of [...walk('pages'), ...walk('src')]) {
        if (file.includes('__tests__')) continue;
        const src = read(file);
        for (const m of src.matchAll(loader)) {
            const url = m[1];
            if (!/\.(js|css)(\?|$)|iframe_api|gsi\/client|fonts\.googleapis\.com\/css/.test(url)) continue;
            if (/^https:\/\/smarter\.poker\//.test(url)) continue; // our own origin (embed snippets)
            if (!allowed.some((a) => url === a || url.startsWith(a.endsWith('/') ? a : `${a}/`))) offenders.push(`${file}: ${url}`);
        }
    }
    assert.deepEqual(offenders, []);
});

test('the self-hosted replacements stay self-hosted', () => {
    assert.doesNotMatch(read('src/components/bankroll/LocationMapPicker.jsx'), /unpkg\.com/);
    assert.match(read('src/components/bankroll/LocationMapPicker.jsx'), /\/vendor\/leaflet\/leaflet\.css/);
    assert.doesNotMatch(read('pages/hub/settings.js'), /fonts\.googleapis\.com/);
    for (const gone of ['src/components/maps/GoogleMapPicker.js', 'src/lib/stripeClient.js', 'src/components/poker-series/PokerSeriesCard.css']) {
        assert.equal(fs.existsSync(path.join(ROOT, gone)), false, `${gone} had no importer and stays removed`);
    }
    for (const file of ['public/vendor/leaflet/leaflet.css', 'public/vendor/leaflet/images/marker-icon.png', 'public/vendor/leaflet/images/marker-shadow.png', 'public/vendor/leaflet/images/marker-icon-2x.png']) {
        assert.ok(fs.existsSync(path.join(ROOT, file)), `${file} is vendored`);
    }
});

/* CspViolationSpike, 2026-12-21: script-src allowed Google's One Tap client but
   connect-src did not allow the calls it makes, so the script loaded and the
   sign-in prompt could not work. A vendor client is allowed whole or not at
   all: https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid#content_security_policy */
test('Google One Tap is allowed in every directive its client needs, scoped to /gsi/', () => {
    assert.match(read('src/components/seo/SmarterGoogleOneTap.jsx'), /https:\/\/accounts\.google\.com\/gsi\/client/);
    const google = (name) => directive(name).filter((t) => t.startsWith('https://accounts.google.com'));
    assert.deepEqual(google('script-src'), ['https://accounts.google.com']);
    assert.deepEqual(google('connect-src'), ['https://accounts.google.com/gsi/']);
    // frame-src has its own list, which the Micro Tasks launch reads too.
    assert.deepEqual(FRAME_SOURCES.filter((t) => t.startsWith('https://accounts.google.com')), ['https://accounts.google.com/gsi/']);
    assert.deepEqual(google('style-src'), ['https://accounts.google.com/gsi/style']);
});
