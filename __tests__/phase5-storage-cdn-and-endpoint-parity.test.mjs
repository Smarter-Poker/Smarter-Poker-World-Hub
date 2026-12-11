/**
 * Phase 5 Stream 2: World Hub Off-Supabase Endpoint & Cloudflare R2 Storage Parity
 *
 * Verifies:
 *  - src/lib/storageUrl.js preserves byte-identical Supabase public URLs when
 *    NEXT_PUBLIC_STORAGE_CDN_URL is unset, and rewrites cleanly to R2/CDN when set.
 *  - src/lib/security/imageHosts.js keeps IMAGE_SOURCES identical when unset,
 *    and appends the configured CDN origin (and allows it in safeImageUrl) when set.
 *  - next.config.js, pages/_document.js, pages/api/og/venue-card.js, and
 *    src/components/memory/MemoryGameClient.tsx are wired through src/lib/storageUrl.js.
 *
 * Zero node_modules dependencies so CHECK 8 runs this suite without npm ci.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

const storageUrl = require('../src/lib/storageUrl.js');

test('storageUrl: default origin and unset CDN preserve byte-identical Supabase URLs', () => {
  assert.equal(storageUrl.DEFAULT_SUPABASE_ORIGIN, 'https://kuklfnapbkmacvwxktbh.supabase.co');

  const emptyEnv = {};
  assert.equal(storageUrl.getSupabaseOrigin(emptyEnv), 'https://kuklfnapbkmacvwxktbh.supabase.co');
  assert.equal(storageUrl.getStorageCdnBaseUrl(emptyEnv), '');
  assert.equal(storageUrl.getStorageCdnHostname(emptyEnv), null);
  assert.equal(storageUrl.getStorageCdnOrigin(emptyEnv), '');

  assert.equal(
    storageUrl.buildPublicStorageUrl('venue-logos', '3109.png', emptyEnv),
    'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/3109.png'
  );
  assert.equal(
    storageUrl.buildPublicStorageUrl('/gto-panels/', '/panels/gto_btn_raise_100bb.png', emptyEnv),
    'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/gto-panels/panels/gto_btn_raise_100bb.png'
  );
  assert.equal(
    storageUrl.buildPublicStorageUrl('ad-creatives', ':path*', emptyEnv),
    'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/ad-creatives/:path*'
  );

  const original = 'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/avatars/u1.png';
  assert.equal(storageUrl.rewriteStorageUrl(original, emptyEnv), original);
});

test('storageUrl: getSupabaseOrigin respects NEXT_PUBLIC_SUPABASE_URL and SUPABASE_URL', () => {
  assert.equal(
    storageUrl.getSupabaseOrigin({ NEXT_PUBLIC_SUPABASE_URL: '  https://db.smarter.poker///  ' }),
    'https://db.smarter.poker'
  );
  assert.equal(
    storageUrl.getSupabaseOrigin({ SUPABASE_URL: 'https://internal.smarter.poker/' }),
    'https://internal.smarter.poker'
  );
  assert.equal(
    storageUrl.getSupabaseOrigin({
      NEXT_PUBLIC_SUPABASE_URL: 'https://public.smarter.poker',
      SUPABASE_URL: 'https://internal.smarter.poker',
    }),
    'https://public.smarter.poker'
  );
  assert.equal(
    storageUrl.buildPublicStorageUrl('venue-logos', '42.png', {
      NEXT_PUBLIC_SUPABASE_URL: 'https://custom-sb.example.com/',
    }),
    'https://custom-sb.example.com/storage/v1/object/public/venue-logos/42.png'
  );
});

test('storageUrl: configured NEXT_PUBLIC_STORAGE_CDN_URL rewrites public storage URLs to R2/CDN', () => {
  const cdnEnv = { NEXT_PUBLIC_STORAGE_CDN_URL: '  https://cdn.r2.smarter.poker/public/// ' };
  assert.equal(storageUrl.getStorageCdnBaseUrl(cdnEnv), 'https://cdn.r2.smarter.poker/public');
  assert.equal(storageUrl.getStorageCdnHostname(cdnEnv), 'cdn.r2.smarter.poker');
  assert.equal(storageUrl.getStorageCdnOrigin(cdnEnv), 'https://cdn.r2.smarter.poker');

  assert.equal(
    storageUrl.buildPublicStorageUrl('venue-logos', '3109.png', cdnEnv),
    'https://cdn.r2.smarter.poker/public/venue-logos/3109.png'
  );
  assert.equal(
    storageUrl.buildPublicStorageUrl('gto-panels', 'panels/gto_utg_raise_100bb.png', cdnEnv),
    'https://cdn.r2.smarter.poker/public/gto-panels/panels/gto_utg_raise_100bb.png'
  );
  assert.equal(
    storageUrl.rewriteStorageUrl(
      'https://kuklfnapbkmacvwxktbh.supabase.co/storage/v1/object/public/venue-logos/3109.png',
      cdnEnv
    ),
    'https://cdn.r2.smarter.poker/public/venue-logos/3109.png'
  );

  // Non-storage URLs and empty/invalid inputs stay untouched
  assert.equal(storageUrl.rewriteStorageUrl('/images/diamond.webp', cdnEnv), '/images/diamond.webp');
  assert.equal(storageUrl.rewriteStorageUrl('https://smarter.poker/logo.png', cdnEnv), 'https://smarter.poker/logo.png');
  assert.equal(storageUrl.rewriteStorageUrl('', cdnEnv), '');
  assert.equal(storageUrl.rewriteStorageUrl(null, cdnEnv), null);

  // Invalid CDN URLs yield null hostname / empty origin
  assert.equal(storageUrl.getStorageCdnHostname({ NEXT_PUBLIC_STORAGE_CDN_URL: 'not-a-url' }), null);
  assert.equal(storageUrl.getStorageCdnHostname({ NEXT_PUBLIC_STORAGE_CDN_URL: 'ftp://cdn.example.com' }), null);
  assert.equal(storageUrl.getStorageCdnOrigin({ NEXT_PUBLIC_STORAGE_CDN_URL: 'not-a-url' }), '');
});

test('imageHosts.js: unchanged when CDN unset, includes CDN origin when NEXT_PUBLIC_STORAGE_CDN_URL is set', () => {
  const imageHostsPath = require.resolve('../src/lib/security/imageHosts.js');
  const prev = process.env.NEXT_PUBLIC_STORAGE_CDN_URL;

  try {
    delete process.env.NEXT_PUBLIC_STORAGE_CDN_URL;
    delete require.cache[imageHostsPath];
    const unsetMod = require(imageHostsPath);
    assert.equal(
      unsetMod.IMAGE_SOURCES.includes('https://r2-parity-test.example.com'),
      false,
      'unset CDN must not add extra image host'
    );
    assert.equal(
      unsetMod.safeImageUrl('https://r2-parity-test.example.com/venue-logos/1.png'),
      null
    );

    process.env.NEXT_PUBLIC_STORAGE_CDN_URL = 'https://r2-parity-test.example.com/bucket-prefix/';
    delete require.cache[imageHostsPath];
    const setMod = require(imageHostsPath);
    assert.equal(
      setMod.IMAGE_SOURCES.includes('https://r2-parity-test.example.com'),
      true,
      'configured CDN origin must be appended to IMAGE_SOURCES'
    );
    assert.match(setMod.imgSrcDirective(), /https:\/\/r2-parity-test\.example\.com/);
    assert.equal(
      setMod.safeImageUrl('https://r2-parity-test.example.com/bucket-prefix/venue-logos/1.png'),
      'https://r2-parity-test.example.com/bucket-prefix/venue-logos/1.png'
    );
    assert.equal(setMod.IMAGE_SOURCES.length, unsetMod.IMAGE_SOURCES.length + 1);
  } finally {
    if (prev === undefined) delete process.env.NEXT_PUBLIC_STORAGE_CDN_URL;
    else process.env.NEXT_PUBLIC_STORAGE_CDN_URL = prev;
    delete require.cache[imageHostsPath];
  }
});

test('next.config.js: wires storageUrl into remotePatterns, media-src CSP, and /ad-creatives rewrite', () => {
  const cfg = read('next.config.js');
  assert.match(cfg, /require\('\.\/src\/lib\/storageUrl'\)/);
  assert.match(cfg, /getStorageCdnHostname\(\)/);
  assert.match(cfg, /getStorageCdnOrigin\(\)/);
  assert.match(cfg, /media-src 'self' blob: data: https:\/\/\*\.supabase\.co \$\{cdnOrigin\}/);
  assert.match(cfg, /buildPublicStorageUrl\('ad-creatives', ':path\*'\)/);
  // Preserve default media-src string verbatim when unset
  assert.match(cfg, /"media-src 'self' blob: data: https:\/\/\*\.supabase\.co"/);
});

test('pages/_document.js: derives Supabase preconnect/dns-prefetch and conditional CDN preconnect from storageUrl', () => {
  const doc = read('pages/_document.js');
  assert.match(doc, /import\s+\{\s*getSupabaseOrigin,\s*getStorageCdnBaseUrl\s*\}\s+from\s+'\.\.\/src\/lib\/storageUrl'/);
  assert.match(doc, /const\s+supabaseOrigin\s*=\s*getSupabaseOrigin\(\)/);
  assert.match(doc, /const\s+storageCdnBaseUrl\s*=\s*getStorageCdnBaseUrl\(\)/);
  assert.match(doc, /<link\s+rel="preconnect"\s+href=\{supabaseOrigin\}/);
  assert.match(doc, /<link\s+rel="dns-prefetch"\s+href=\{supabaseOrigin\}/);
  assert.match(doc, /<link\s+rel="preconnect"\s+href=\{storageCdnBaseUrl\}/);
  assert.doesNotMatch(doc, /href="https:\/\/kuklfnapbkmacvwxktbh\.supabase\.co"/);
});

test('pages/api/og/venue-card.js and MemoryGameClient.tsx use buildPublicStorageUrl instead of hardcoded Supabase host', () => {
  const venueCard = read('pages/api/og/venue-card.js');
  assert.match(venueCard, /import\s+\{\s*buildPublicStorageUrl\s*\}\s+from\s+'\.\.\/\.\.\/\.\.\/src\/lib\/storageUrl'/);
  assert.match(venueCard, /buildPublicStorageUrl\('venue-logos',\s*`\$\{id\}\.png`\)/);
  assert.doesNotMatch(venueCard, /kuklfnapbkmacvwxktbh\.supabase\.co/);

  const memoryClient = read('src/components/memory/MemoryGameClient.tsx');
  assert.match(memoryClient, /import\s+\{\s*buildPublicStorageUrl\s*\}\s+from\s+'\.\.\/\.\.\/lib\/storageUrl'/);
  assert.match(memoryClient, /buildPublicStorageUrl\('gto-panels',\s*`panels\/gto_\$\{position\}_\$\{action\}_100bb\.png`\)/);
  assert.doesNotMatch(memoryClient, /kuklfnapbkmacvwxktbh\.supabase\.co/);
});
