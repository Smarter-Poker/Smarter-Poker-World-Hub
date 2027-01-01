/**
 * LAW: an outside link opens the page it names (2027-01-01).
 * Found on a real iPhone: the map credit opened {"error":"BLOCKED_HOST"}. So did every room's own
 * website and the Uber button. One side limited the viewer to news sites; the other side kept
 * sending it every link. Both now read one list.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { opensInViewer, PROXY_ALLOWED_HOSTS } from '../src/lib/security/proxyHosts.js';
import { PROXY_ALLOWED_HOSTS as SERVER_LIST, isAllowedProxyHost } from '../src/lib/security/fetchableUrl.js';

const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the browser and the proxy agree on every address', () => {
  assert.equal(SERVER_LIST, PROXY_ALLOWED_HOSTS, 'one list');
  for (const url of ['https://www.pokernews.com/a', 'https://aria.mgmresorts.com/', 'https://m.uber.com/ul/', 'https://goto.arcgisonline.com/maps',
    'https://pokernews.com.evil.example/', 'https://93.184.216.34/', '//www.wsop.com/x']) {
    assert.equal(opensInViewer(url), isAllowedProxyHost(new URL(url, 'https://smarter.poker').hostname), url);
  }
  for (const bad of ['tel:+13125550100', 'https://', null]) assert.equal(opensInViewer(bad, 'about:blank'), false);
});

test('a link the viewer cannot show is left to the browser, in a page of its own', () => {
  const context = read('src/components/ui/ExternalLinkContext.jsx');
  const left = context.indexOf("link.target = '_blank'");
  assert.ok(left > 0 && left < context.indexOf('e.preventDefault()'), 'decided before the click is taken');
  assert.match(context, /window\.open\(externalUrl, '_blank', 'noopener,noreferrer'\)/);
  assert.doesNotMatch(read('src/lib/security/proxyHosts.js'), /from 'node:/, 'it runs in the browser');
});

test('a tap on the map credit is a tap on the map', () => {
  assert.doesNotMatch(read('src/lib/poker-near-me/mapRuntime.js').match(/attribution: .+/)[0], /href/);
});

test('nothing shows through the strip beside the home indicator under a full screen page', () => {
  assert.match(read('src/components/ui/FullScreenPageOverlay.js'), /\.fsp-iframe-wrap \{[^}]*background: #000;[^}]*safe-area-inset-bottom/);
});
