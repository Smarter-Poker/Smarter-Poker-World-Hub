/**
 * GSC VIDEO INDEXING, VIDEOS STRUCTURED DATA & PAGE INDEXING FORTRESS (2026-12-01)
 *
 * Permanent regression locks for all 5 Google Search Console Nov 29-30, 2026 alerts:
 *   1. Video indexing ("Video isn't on a watch page" on /hub/lives):
 *      livesItemListSchema emits WebPage items only, never VideoObject nodes on browse feeds.
 *   2. Videos structured data ("Missing field 'url' (in 'author')" on watch pages):
 *      - matchesVideoChannelKey resolves *_SHORTS legacy keys (e.g. MARIANO_SHORTS -> MARIANO).
 *      - buildVideoObject NEVER emits an author node without a verified canonical url.
 *   3. Page indexing ("Indexed, though blocked by robots.txt" + 497 blocked auth URLs):
 *      - All SEO conversion /auth/signup & /auth/login links carry rel="nofollow".
 *      - /auth/login and /auth/signup emit noindex, nofollow meta tags.
 *      - next.config.js emits X-Robots-Tag: noindex, nofollow for /auth/:path*.
 *   4. Page indexing ("Not found (404)" & sports/slots noindex crawl leakage):
 *      - Non-indexable watch pages omit VideoObject/SeekToAction JSON-LD.
 *      - Non-poker channel pages emit noindex and mark non-indexable watch links rel="nofollow".
 *      - Literal /poker-rooms/states/[state] permanently redirects to /poker-rooms/states.
 *      - MCP server description does not emit literal /poker-rooms/states/[state].
 *      - Legacy renamed /research/* slugs permanently redirect in next.config.js and outreach-generator uses canonical slugs.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { livesItemListSchema, toLivesListing } from '../src/lib/seo/publicFeedListing.mjs';
import { buildVideoObject, normaliseVideoRow } from '../src/lib/videoLibraryWatch.mjs';
import { matchesVideoChannelKey, canonicalVideoChannelId } from '../src/lib/videoLibraryChannels.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

test('1. /hub/lives ItemList schema links WebPage stream URLs without VideoObject nodes', () => {
  const now = Date.parse('2026-12-01T12:00:00Z');
  const listing = toLivesListing(
    {
      live: [
        {
          id: 'live-1',
          title: 'High Stakes Cash Stream',
          category: 'cash',
          thumbnail_url: 'https://smarter.poker/thumb.jpg',
          status: 'live',
          started_at: '2026-12-01T11:30:00Z',
          is_draft: false,
        },
      ],
      recorded: [
        {
          id: 'rec-1',
          title: 'Final Table Replay',
          category: 'tournament',
          thumbnail_url: 'https://smarter.poker/thumb2.jpg',
          status: 'ended',
          is_posted: true,
          is_draft: false,
          video_url: 'https://smarter.poker/video.mp4',
          started_at: '2026-11-30T20:00:00Z',
          created_at: '2026-11-30T20:00:00Z',
        },
      ],
      upcoming: [],
    },
    { now }
  );

  const schema = livesItemListSchema(listing);
  assert.ok(schema);
  assert.equal(schema['@type'], 'ItemList');
  assert.equal(schema.itemListElement.length, 2);
  for (const el of schema.itemListElement) {
    assert.equal(el.item['@type'], 'WebPage');
    assert.match(el.item.url, /^https:\/\/smarter\.poker\/hub\/lives\?id=/);
  }
  assert.doesNotMatch(JSON.stringify(schema), /VideoObject|BroadcastEvent|thumbnailUrl|uploadDate/);
});

test('2. Video channel matcher resolves *_SHORTS aliases and buildVideoObject never emits author without url', () => {
  const marianoChannel = {
    id: '4392a6b9-f59c-4ddd-adb0-17dd683c996d',
    name: 'Mariano',
    aliases: ['4392a6b9-f59c-4ddd-adb0-17dd683c996d', 'UCY4DrFDwxH7VaDHCsXzDE_w', 'MARIANO'],
  };
  assert.equal(matchesVideoChannelKey(marianoChannel, 'MARIANO_SHORTS'), true);
  assert.equal(matchesVideoChannelKey(marianoChannel, 'mariano_shorts'), true);
  assert.equal(matchesVideoChannelKey(marianoChannel, 'MARIANO'), true);
  assert.equal(
    canonicalVideoChannelId({ source: 'MARIANO_SHORTS' }, [marianoChannel]),
    marianoChannel.id
  );

  const row = normaliseVideoRow({
    youtube_video_id: 'b_tMBDtswPU',
    source_id: 'MARIANO_SHORTS',
    source_name: 'Mariano',
    type: 'cash',
    title: 'Bluffing Against Andrew Neeme',
    duration: '0:59',
    published_at: '2026-10-20T12:00:00Z',
    views_count: 12000,
    availability_status: 'verified',
    embeddable: true,
  });

  // With verified canonical channelHref -> author carries both name and url
  const withChannel = buildVideoObject(row, {
    channelName: 'Mariano',
    channelHref: `/hub/video-library/channels/${marianoChannel.id}`,
    description: 'Watch Bluffing Against Andrew Neeme.',
  });
  assert.deepEqual(withChannel.author, {
    '@type': 'Organization',
    name: 'Mariano',
    url: `https://smarter.poker/hub/video-library/channels/${marianoChannel.id}`,
  });

  // Without verified canonical channelHref -> author is omitted (never emitted missing url)
  const withoutChannel = buildVideoObject(row, {
    channelName: 'Mariano',
    channelHref: null,
    description: 'Watch Bluffing Against Andrew Neeme.',
  });
  assert.equal(withoutChannel.author, undefined);
  assert.equal(withoutChannel.publisher['@type'], 'Organization');
  assert.equal(withoutChannel.publisher.url, 'https://smarter.poker');
});

test('3. Non-indexable watch pages omit VideoObject/SeekToAction JSON-LD and non-poker channel pages emit noindex', () => {
  const watchSrc = read('pages/hub/video-library/watch/[videoId]/[[...slug]].js');
  assert.match(watchSrc, /const indexable = isIndexableWatchVideo\(video\);/);
  assert.match(watchSrc, /jsonLd:\s*indexable\s*\?/);

  const channelSrc = read('pages/hub/video-library/channels/[channelId].js');
  assert.match(channelSrc, /const isPokerChannel = channel\.topic === 'poker';/);
  assert.match(channelSrc, /noindex=\{!isPokerChannel\}/);
  assert.match(channelSrc, /jsonLd=\{isPokerChannel \? buildChannelJsonLd\(channel, indexableVideos\) : \[\]\}/);
  assert.match(channelSrc, /isIndexableWatchVideo\(video\) \? undefined : 'nofollow'/);
});

test('4. Auth routes emit noindex meta & X-Robots-Tag header, and all SEO conversion auth links carry rel="nofollow"', () => {
  const loginSrc = read('pages/auth/login.js');
  assert.match(loginSrc, /<meta name="robots" content="noindex, nofollow" \/>/);

  const signupSrc = read('pages/auth/signup.js');
  assert.match(signupSrc, /<SEOHead[\s\S]{0,400}noindex[\s\S]{0,120}\/>/);

  const nextCfg = read('next.config.js');
  assert.match(nextCfg, /source:\s*'\/auth\/:path\*'[\s\S]{0,200}key:\s*'X-Robots-Tag'[\s\S]{0,80}value:\s*'noindex, nofollow'/);

  for (const file of [
    'src/components/seo/GuestConversionBar.jsx',
    'src/components/seo/SmarterConversionCta.jsx',
    'src/components/seo/SmarterAccountUnlockGate.jsx',
    'src/components/seo/SmarterQuickSignupSheet.jsx',
    'pages/learn/hands/[hand].js',
  ]) {
    const src = read(file);
    assert.match(src, /rel=(?:"nofollow"|\{[^}]*'nofollow'[^}]*\})/, `${file} must mark /auth/ links rel="nofollow"`);
  }
});

test('5. Literal /poker-rooms/states/[state] and legacy /research/* 404 slugs permanently redirect to canonical routes', () => {
  const stateSrc = read('pages/poker-rooms/states/[state].js');
  assert.match(stateSrc, /rawState === '\[state\]'/);
  assert.match(stateSrc, /destination:\s*STATES_BASE_PATH/);

  const mcpSrc = read('src/lib/mcp/mcpServer.mjs');
  assert.equal(mcpSrc.includes('/poker-rooms/states/[state]'), false);

  const nextCfg = read('next.config.js');
  for (const [oldSlug, newSlug] of [
    ['live-poker-room-waitlist-and-table-turnover-study', 'cardroom-waitlist-turnover-and-table-utilization-benchmark'],
    ['short-handed-6-max-and-3-bet-mdf-benchmark', 'gto-vs-population-preflop-and-postflop-leak-study'],
    ['mtt-icm-bubble-factor-and-final-table-risk-premium-study', 'tournament-icm-bubble-factor-and-risk-premium-study'],
    ['pko-and-mystery-bounty-chip-equivalence-study', 'mystery-bounty-vs-pko-ev-and-bounty-power-factor-study'],
  ]) {
    assert.ok(nextCfg.includes(`/research/${oldSlug}`), `next.config.js missing redirect for ${oldSlug}`);
    assert.ok(nextCfg.includes(`/research/${newSlug}`), `next.config.js missing canonical target ${newSlug}`);
  }

  const outreachSrc = read('pages/api/seo/outreach-generator.js');
  assert.equal(outreachSrc.includes('mtt-icm-bubble-factor-and-final-table-risk-premium-study'), false);
  assert.equal(outreachSrc.includes('pko-and-mystery-bounty-chip-equivalence-study'), false);
});
