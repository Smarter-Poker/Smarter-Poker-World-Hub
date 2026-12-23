import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FIRST_TOUCH_COOKIE,
  FIRST_LANDING_COOKIE,
  recordFirstTouch,
  firstTouchMetadata,
} from '../src/lib/acquisition/firstTouch.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function read(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function makeBrowserWindow(search, pathname, referrer = '') {
  const store = new Map();
  const cookies = new Map();
  return {
    store,
    location: { search, pathname, protocol: 'https:' },
    document: {
      referrer,
      get cookie() {
        return [...cookies.entries()].map(([k, v]) => `${k}=${v}`).join('; ');
      },
      set cookie(str) {
        const pair = String(str || '').split(';')[0];
        const eq = pair.indexOf('=');
        if (eq > 0) {
          cookies.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
        }
      },
    },
    localStorage: {
      getItem: (k) => (store.has(k) ? store.get(k) : null),
      setItem: (k, v) => store.set(k, String(v)),
      removeItem: (k) => store.delete(k),
    },
  };
}

test('Phase 69B Law 1: firstTouch mirrors attribution to 30-day first-party cookies and recovers when localStorage is cleared', () => {
  const w = makeBrowserWindow('', '/poker-rooms/states/nevada', 'https://www.google.com/search?q=las+vegas+poker+rooms');
  const t0 = Date.parse('2026-12-23T10:00:00Z');
  recordFirstTouch(w, t0);

  assert.ok(w.document.cookie.includes(`${FIRST_TOUCH_COOKIE}=`), 'sp_ft_v1 cookie must be written');
  assert.ok(w.document.cookie.includes(`${FIRST_LANDING_COOKIE}=`), 'sp_fl_v1 cookie must be written');

  // Simulate Safari ITP / new-tab localStorage loss
  w.store.clear();
  w.location = { search: '', pathname: '/auth/signup', protocol: 'https:' };
  w.document.referrer = '';

  const recovered = firstTouchMetadata(w, t0 + 5000);
  assert.equal(recovered.acquisition_utm_source, 'google');
  assert.equal(recovered.acquisition_utm_medium, 'organic');
  assert.equal(recovered.acquisition_landing_path, '/poker-rooms/states/nevada');
});

test('Phase 69B Law 2: public/start/lib/firstTouch.mjs stays byte-identical to src/lib/acquisition/firstTouch.mjs', () => {
  assert.equal(
    read('public/start/lib/firstTouch.mjs'),
    read('src/lib/acquisition/firstTouch.mjs'),
  );
});

test('Phase 69B Law 3: pages/auth/signup.js renders contextual organic unlock header for ?unlock= / ?src= arrivals', () => {
  const src = read('pages/auth/signup.js');
  assert.match(src, /data-testid="signup-organic-unlock-context"/);
  assert.match(src, /Join KINGS CLUB Free & Unlock 500 Free Diamonds/);
  assert.match(src, /Save Favorite Poker Rooms & Live Schedules Free/);
  assert.match(src, /!clubReferral && !redditOffer && !socialStep && formStep === 1/);
});

test('Phase 69B Law 4: SmarterShareableResultCard builds UTM share links, triggers quick signup, and is wired into /daily-spot', () => {
  const card = read('src/components/seo/SmarterShareableResultCard.jsx');
  assert.match(card, /utm_source=share&utm_medium=result_card&utm_campaign=/);
  assert.match(card, /data-testid="share-result-copy-btn"/);
  assert.match(card, /sp:open-quick-signup/);
  assert.equal(card.includes('—'), false, 'SmarterShareableResultCard must contain zero em-dashes');
  assert.equal(card.includes('–'), false, 'SmarterShareableResultCard must contain zero en-dashes');

  const spot = read('pages/daily-spot.js');
  assert.match(spot, /import SmarterShareableResultCard from/);
  assert.match(spot, /<SmarterShareableResultCard\b/);
});
