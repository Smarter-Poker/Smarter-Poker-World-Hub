import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { searchBarScrollDecision } from '../src/lib/videoLibrarySearchBarScroll.mjs';

/*
 * OWNER UPDATE (Video Library, 2026-10-11) — supersedes the painted-console
 * pins that used to live in this file.
 *
 * Dan: "THIS NEEDS TO LOOK MORE LIKE YOUTUBE, AND IT CURRENTLY LOOKS LIKE SHIT
 * AND IS A HOT MESS ... REMOVE THE UN NECESSARY FRAMES AND OPTIMIZE THIS WHOLE
 * PAGE FOR MOBILE, INSPIRED BY YOUTUBE LAYOUT AND FUNCTIONALITY."
 *
 * The spade-console artwork no longer wraps the library, the rail, or any
 * dialog on this page. These tests pin the YouTube layout so the frames and
 * the old scan rows cannot quietly return.
 */

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const PAGE = read('../pages/hub/video-library.js');
const RAIL = read('../src/components/video-library/VideoLibraryCommandRail.jsx');
const CSS = read('../src/styles/worlds/video-library.css');
const SEARCH = read('../src/components/video-library/BrowseSearch.jsx');
const CARDS = read('../src/lib/videoLibraryCards.js');

test('no decorative console frame wraps the page, the rail or any dialog', () => {
  assert.doesNotMatch(PAGE, /VideoLibraryConsole|ConsoleCopy|ConsolePlateButton/);
  assert.doesNotMatch(RAIL, /VideoLibraryConsole|ConsoleDataRow/);
  assert.doesNotMatch(CSS, /spade-console|vl-command-console|vl-library-console/);
  assert.doesNotMatch(PAGE, /metal-frame|video-card-metal|sp-icon-btn|YouTubeErrorOverlay/);
});

test('the browse page is search, one chip row, round channels, then the feed', () => {
  assert.match(PAGE, /<BrowseSearch[\s\S]*inputRef=\{searchInputRef\}/);
  assert.match(SEARCH, /aria-label="Search The Poker Video Library"/);
  assert.match(CSS, /@media \(min-width: 1100px\)[\s\S]*\.vl-topbar > \.vl-chip-rail[\s\S]*grid-column: 1/);
  assert.match(PAGE, /<VideoLibraryCommandRail[\s\S]*className={`vl-source-pills/);
  assert.match(RAIL, /<nav className="vl-chip-rail"/);
  assert.match(RAIL, /data-filter-group="type"[\s\S]*data-filter-group="sort"[\s\S]*data-filter-group="library"/);
  // The chip row is the one sideways scroller and keeps its scrollbar visible.
  assert.match(CSS, /\.vl-type-toggle-row \{[\s\S]*flex-wrap: nowrap[\s\S]*overflow-x: auto[\s\S]*scrollbar-width: thin/);
  assert.match(CSS, /\.vl-filter-button \{[\s\S]*min-height: 44px/);
  assert.match(CSS, /\.vl-source-logo-media \{[\s\S]*border-radius: 50%/);
});

test('feed cards are YouTube cards: full-width 16:9 media, avatar, title, one meta line, menu', () => {
  assert.match(PAGE, /<VideoThumbnail video=\{video\} priority=\{index === 0\} \/>/);
  assert.match(PAGE, /className={`vl-video-card/);
  assert.match(PAGE, /<ChannelAvatar video=\{video\} channel=\{channel\} \/>/);
  assert.match(PAGE, /className="vl-card-meta">\{getVideoMetaLine\(video\)\}/);
  assert.match(PAGE, /className="vl-card-menu-button"[\s\S]{0,300}setCardMenuVideo\(video\)/);
  assert.match(CSS, /\.vl-video-grid \{[\s\S]*grid-template-columns: minmax\(0, 1fr\)/);
  assert.match(CSS, /\.vl-video-thumb[\s\S]*aspect-ratio: 16 \/ 9/);
  assert.match(CSS, /\.vl-card-info \{[\s\S]*grid-template-columns: 44px minmax\(0, 1fr\) 44px/);
  assert.match(CSS, /\.vl-card-info \{[\s\S]*pointer-events: none/);
  assert.match(CSS, /\.vl-card-menu-button \{[\s\S]*pointer-events: auto/);
  assert.match(CSS, /\.vl-media-failed::after \{[\s\S]*Preview unavailable/);
  // Columns grow with the screen, phone first.
  assert.match(CSS, /@media \(min-width: 600px\)[\s\S]*repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(CSS, /@media \(min-width: 1000px\)[\s\S]*repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(CSS, /@media \(min-width: 1400px\)[\s\S]*repeat\(4, minmax\(0, 1fr\)\)/);
});

test('a creator line never shows a raw database id', () => {
  // Phase 2 (2026-10-12): the card copy moved to a module the watch pages share.
  assert.match(CARDS, /const UUID_LIKE = /);
  assert.match(CARDS, /export function getVideoChannel\(video\)/);
  assert.match(CARDS, /find\(value => value && !UUID_LIKE\.test\(value\)\)/);
  assert.match(PAGE, /from '\.\.\/\.\.\/src\/lib\/videoLibraryCards'/);
  assert.doesNotMatch(PAGE, /\{video\.source\.replace\('_', ' '\)\}/);
  assert.doesNotMatch(PAGE, /\{selectedVideo\.source\.replace\('_', ' '\)\}/);
});

test('the watch page pins the player above the details, Up Next beside it on desktop', () => {
  assert.match(PAGE, /className="vl-watch-player"/);
  assert.match(CSS, /\.vl-watch-player \{[\s\S]*position: sticky/);
  assert.match(CSS, /\.vl-player-stage \{[\s\S]*aspect-ratio: 16 \/ 9/);
  assert.match(CSS, /\.vl-watch \{[\s\S]*grid-template-columns: minmax\(0, 1fr\) 400px/);
  // Actions wrap to a second line instead of sliding sideways.
  assert.match(CSS, /\.vl-hud \{[\s\S]*flex-wrap: wrap/);
});

test('loading, empty, sync-error, playback-error, playlist, and training states remain wired', () => {
  assert.match(PAGE, /className="vl-video-skeleton"/);
  assert.match(PAGE, /className="vl-empty-state"/);
  assert.match(PAGE, /className="vl-sync-panel is-error"/);
  assert.match(PAGE, /className="vl-youtube-error" role="alert"/);
  assert.match(PAGE, /aria-labelledby="vl-playlist-title"/);
  assert.match(PAGE, /aria-labelledby="vl-tts-title"/);
  assert.match(PAGE, /onClick=\{handleCloseVideo\}>Close Viewer<\/button>/);
  assert.match(PAGE, /Open On YouTube/);
});

test('account-scoped mutations invalidate stale completions and stale local filters', () => {
  assert.match(PAGE, /ownerScopeRef\.current\.activate\(userId\)/);
  assert.match(PAGE, /pendingVideoActionsRef\.current\.clear\(\)/);
  assert.match(PAGE, /watchStartTimeRef\.current = null/);
  assert.match(PAGE, /libraryStateOwnerId === \(userId \|\| null\)/);
  assert.ok((PAGE.match(/ownerScopeRef\.current\.commit\(ownerToken/g) || []).length >= 8);
  assert.ok((PAGE.match(/ownerScopeRef\.current\.isCurrent\(ownerToken\)/g) || []).length >= 18);
  for (const mutation of [
    'updateVideoLibraryPreferences',
    'addVideoFavorite',
    'addToWatchLater',
    'removeFromWatchHistory',
    'getRecentlyWatched',
    'addVideoToPlaylist',
  ]) {
    assert.match(PAGE, new RegExp(`ownerToken[\\s\\S]{0,2600}${mutation}`), `${mutation} must capture an owner token before dispatch`);
  }
  assert.match(PAGE, /Old localStorage values from retired filters fail closed/);
  assert.match(PAGE, /\['ALL', 'cash', 'tournament', 'slots', 'sports'\]\.includes\(filters\.selectedType\)/);
  assert.doesNotMatch(PAGE, /catch\s*\([^)]*\)\s*=>\s*\{\s*\}/);
});

test('the 375px budget holds: no text under 12px and every control is a 44px target', () => {
  // Global Footer E2E measures this on the live build (e2e/mobile-budget.spec.ts).
  for (const size of CSS.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)) {
    assert.ok(Number(size[1]) >= 12, `font-size ${size[1]}px is under the 12px floor`);
  }
  assert.match(CSS, /\.vl-card-menu-button \{[\s\S]*width: 44px;[\s\S]*height: 44px/);
});

test('no emoji or decorative glyphs ship in the page source', () => {
  assert.doesNotMatch(`${PAGE}\n${RAIL}`, /[▶★☆◆◇●○◀▲▼☰✕×🔊🎤⏸⏯]/u);
  assert.doesNotMatch(PAGE, /<svg\b/i);
});

test('browse index omits removed filter and study-streak frames and renders oversized HD channel logos', async () => {
  const { existsSync, readdirSync } = await import('node:fs');
  const { VIDEO_LIBRARY_SOURCES } = await import('../src/data/videoLibraryCompatibility.js');
  const PAGES_CSS = read('../src/styles/worlds/video-library-pages.css');
  const LIVE_NOW = read('../src/components/video-library/LiveNow.jsx');
  const STUDY_STATUS = read('../src/components/video-library/StudyStatus.jsx');
  const OWNER_PAGE = read('../pages/hub/video-library/owner.js');
  assert.doesNotMatch(PAGE, /vl-browse-filters|data-tutorial="filters"/);
  assert.doesNotMatch(PAGE, /<StudyStatus/);
  assert.match(PAGE, /<LiveNow\b/);
  assert.match(CSS, /\.vl-source-logo-media \{[^}]*width:\s*104px;[^}]*height:\s*104px;[^}]*padding:\s*0;/);
  assert.match(CSS, /\.vl-source-logo-media \{[^}]*width:\s*clamp\(86px,\s*24\.5vw,\s*100px\)/);
  assert.doesNotMatch(CSS, /\.vl-source-button\.is-active \{[^}]*(#0c2340|#0c2031|--vl-chrome-active)/);
  assert.doesNotMatch(CSS, /\.vl-browse-filters\b|\.vl-browse-filter-fields\b|\.vl-live-heading\s+button\b/, 'dead filter and live-refresh CSS selectors must stay removed');
  assert.doesNotMatch(PAGES_CSS, /\.vl-browse-filters\b|\.vl-browse-filter-fields\b|\.vl-live-heading\s+button\b/, 'dead live-refresh CSS selectors must stay removed from subpage CSS');
  assert.doesNotMatch(LIVE_NOW, /Refresh Live Status/);
  assert.match(LIVE_NOW, /\.json\(\)\.catch\(\(\)\s*=>\s*null\)/, 'LiveNow must handle non-JSON upstream errors cleanly');
  assert.match(LIVE_NOW, /Number\.isFinite\(Date\.parse\(visible\.checkedAt\)\)/, 'LiveNow must guard checkedAt against Invalid Date');
  assert.match(STUDY_STATUS, /\.json\(\)\.catch\(\(\)\s*=>\s*null\)/, 'StudyStatus must handle non-JSON upstream errors cleanly');
  assert.match(OWNER_PAGE, /\.json\(\)\.catch\(\(\)\s*=>\s*null\)/, 'Owner panel must handle non-JSON upstream errors cleanly');
  assert.match(OWNER_PAGE, /Number\.isFinite\(Date\.parse\(current\.snapshot\.generatedAt\)\)/, 'Owner panel must guard generatedAt against Invalid Date');
  const referencedFiles = new Set();
  for (const source of VIDEO_LIBRARY_SOURCES) {
    if (!source.logo) continue;
    assert.match(source.logo, /^\/images\/video-sources\/[a-z0-9_]+\.(webp|svg)$/, `${source.id} logo must be HD webp or svg`);
    const fileUrl = new URL(`../public${source.logo}`, import.meta.url);
    assert.ok(existsSync(fileUrl), `missing logo asset for ${source.id}: ${source.logo}`);
    referencedFiles.add(source.logo.replace(/^\/images\/video-sources\//, ''));
  }
  const onDiskFiles = readdirSync(new URL('../public/images/video-sources', import.meta.url)).sort();
  assert.deepEqual(onDiskFiles, [...referencedFiles].sort(), 'public/images/video-sources must contain only canonical referenced HD logos (zero orphaned or backup assets)');
});

test('the search bar never fights scroll anchoring (2026-12-11)', () => {
  // A browser with scroll anchoring answers the bar's 38px collapse by moving
  // scrollY 38px. The old rule read that as the player scrolling up, showed
  // the bar, the browser moved scrollY back down, and it flickered forever:
  // mobile WebKit could never click a channel avatar ("element is not stable").
  const BAR = 38;
  const play = (rule) => {
    let scroll = 960, shown = true, toggles = 0, prev = scroll, prevSize = BAR;
    // The player scrolls down 20px once, then lets go.
    scroll += 20;
    for (let event = 0; event < 20; event += 1) {
      const size = shown ? BAR : 0;
      const decision = rule({ current: scroll, previous: prev, size, previousSize: prevSize });
      prev = scroll; prevSize = size;
      const next = decision === 'show' ? true : decision === 'hide' ? false : shown;
      if (next === shown) break;
      toggles += 1; shown = next;
      scroll += shown ? BAR : -BAR; // the browser keeps the content still
    }
    return { toggles, shown };
  };
  const oldRule = ({ current, previous }) => (current < 80 || current < previous - 3 ? 'show' : current > previous + 3 ? 'hide' : null);
  assert.equal(play(oldRule).toggles, 20, 'the old rule never settles');
  assert.deepEqual(play(searchBarScrollDecision), { toggles: 1, shown: false }, 'one real scroll hides it once and it stays hidden');

  // The player's own scrolling still drives it, with or without anchoring.
  assert.equal(searchBarScrollDecision({ current: 500, previous: 480, size: 38, previousSize: 38 }), 'hide');
  assert.equal(searchBarScrollDecision({ current: 480, previous: 500, size: 0, previousSize: 0 }), 'show');
  assert.equal(searchBarScrollDecision({ current: 40, previous: 60, size: 0, previousSize: 0 }), 'show');
  assert.equal(searchBarScrollDecision({ current: 500, previous: 480, size: 38, previousSize: 38, focused: true }), 'show');
  // No anchoring: the collapse moves nothing, and the next real scroll keeps its direction.
  assert.equal(searchBarScrollDecision({ current: 510, previous: 500, size: 0, previousSize: 38 }), 'hide');
  assert.match(SEARCH, /searchBarScrollDecision\(\{ current, previous, size, previousSize: previousFootprint, focused \}\)/);
});
