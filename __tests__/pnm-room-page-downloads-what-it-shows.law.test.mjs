/**
 * LAW: a room page downloads code when it is about to show it (2027-01-01).
 * A signed-out player opening one room downloaded the messenger (invoices and all), the
 * diamond wallet and the map library before scrolling: each was "lazy", but each was mounted
 * at once, and mounting is what downloads. Measured at about 150 KB of 978 KB.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const read = (path) => fs.readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');

test('the messenger is downloaded only for somebody signed in', () => {
  const host = read('src/components/messenger/MessengerDockHost.jsx');
  assert.doesNotMatch(host, /^import .*dock\/MessengerDock['"]/m);
  assert.match(host, /dynamic\(\(\) => import\('\.\/dock\/MessengerDock'\)/);
  assert.match(host, /return signedIn \? <MessengerDock /);
  assert.match(host, /onAuthStateChange/, 'signing in without a reload still brings it');
});

test('the diamond wallet is downloaded when it is opened', () => {
  assert.match(read('src/components/ui/UniversalHeader.js'), /\{walletWasOpened\.current && <DiamondWalletModal/);
});

test('the map library waits until the map is near', () => {
  const page = read('pages/hub/venues/[id].js');
  assert.match(page, /!mapNear\) return undefined;/);
  assert.match(page, /\[mapLoadAttempt, mapNear\]/);
  assert.match(page, /className="map-section">\s*<h2 className="section-title" ref=\{mapMark\}>/);
});
