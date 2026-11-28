import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

/**
 * Regression guard for /hub/news (Dan, 2026-11-28):
 *   1. All frames on /hub/news (and /hub/news/sources + embedded banners) use
 *      crisp Retina-sharp vector CSS metallic rims (padding-box / border-box,
 *      border-image: none), never stretched raster chrome-*.webp border-images,
 *      and card images clip cleanly flush inside the rim (border-radius: 0).
 *   2. Zero floating/overlapping quick-action boxes (.box-actions,
 *      .readlater-overlay-btn) over article/hero images; Bookmark / Read Later
 *      / Share remain available in "More Stories" (.list-actions).
 */
const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (rel) => readFileSync(join(ROOT, rel), 'utf8');

const NEWS_PAGE = read('pages/hub/news.js');
const NEWS_BOX = read('src/components/news/NewsBox.js');
const LIVE_WIRE_STYLES = read('src/components/news/LiveWireStyles.js');
const NSD_STYLES = read('src/components/news/NewsSmarterDesignStyles.js');
const CAPTURE_CSS = read('src/components/news/NewsletterCaptureBar.module.css');
const MAGAZINE_BANNER = read('src/components/magazine/MagazineNewsstandBanner.js');
const SOURCES_PAGE = read('pages/hub/news/sources.js');

test('Defect #1: zero stretched raster chrome-*.webp border-image frames in /hub/news styles', () => {
  for (const [name, src] of [
    ['NewsSmarterDesignStyles.js', NSD_STYLES],
    ['NewsletterCaptureBar.module.css', CAPTURE_CSS],
    ['MagazineNewsstandBanner.js', MAGAZINE_BANNER],
    ['pages/hub/news/sources.js', SOURCES_PAGE],
  ]) {
    assert.doesNotMatch(
      src,
      /border-image\s*:\s*[^;]*chrome-(?:readout|row|stat|active(?:-v2)?)\.webp/i,
      `${name} must not use stretched raster chrome-*.webp border-image`,
    );
    assert.doesNotMatch(
      src,
      /url\(['"]?\/images\/smarterdesign\/chrome-(?:readout|row|stat|active(?:-v2)?)\.webp['"]?\)/i,
      `${name} must not reference raster chrome-*.webp frames`,
    );
  }
});

test('Defect #1: NewsSmarterDesignStyles uses crisp dual-layer padding-box/border-box rims and oklab guard', () => {
  assert.match(NSD_STYLES, /--nsd-in-oklab:\s*;/);
  assert.match(
    NSD_STYLES,
    /@supports\s*\(background:\s*linear-gradient\(in oklab,\s*white,\s*black\)\)\s*\{\s*\.news-hub\.live-wire\.smarterdesign\s*\{\s*--nsd-in-oklab:\s*in oklab;/,
  );
  assert.match(NSD_STYLES, /--nsd-steel-rim:/);
  assert.match(NSD_STYLES, /--nsd-steel-rim-soft:/);
  assert.match(NSD_STYLES, /--nsd-cobalt-rim:/);
  assert.match(NSD_STYLES, /border-image:\s*none !important;/);
  assert.match(NSD_STYLES, /background-clip:\s*padding-box,\s*border-box !important;/);

  // Image header clips artwork cleanly inside rim and keeps "?" 3px clear inside 2px rim.
  assert.match(NSD_STYLES, /\.news-hub\.smarterdesign \.news-image-header\s*\{[\s\S]*?overflow:\s*hidden !important;/);
  assert.match(
    NSD_STYLES,
    /\.news-hub\.smarterdesign \.news-image-header \.sd-header-help\s*\{\s*--sd-help-border:\s*2px;\s*--sd-help-rim:\s*2px;\s*\}/,
  );

  // Breaking ticker clips badge flush inside frame; cards clip images flush with 0px inner radius.
  assert.match(NSD_STYLES, /\.news-hub\.smarterdesign \.breaking-ticker\s*\{[\s\S]*?overflow:\s*hidden !important;/);
  assert.match(NSD_STYLES, /\.news-hub\.smarterdesign \.news-box\s*\{[\s\S]*?overflow:\s*hidden !important;/);
  assert.match(
    NSD_STYLES,
    /\.news-hub\.smarterdesign \.news-box \.box-image,\s*\.news-hub\.smarterdesign \.news-box \.box-image img\s*\{\s*border-radius:\s*0 !important;\s*\}/,
  );
  // Stale mobile 12px top radius leak on .box-image / .box-image img in pages/hub/news.js stays gone.
  assert.doesNotMatch(NEWS_PAGE, /\.box-image(?:\s+img)?\s*\{[^}]*border-radius:\s*12px 12px 0 0/i);

  // No residual border-image on nested SEO frames, SEO CTAs, or help dialog inside /hub/news (Webpack & Turbopack).
  assert.match(NSD_STYLES, /dialog\[class\*="BankrollHelp"\]\[class\*="dialog"\]/);
  assert.match(NSD_STYLES, /\[class\*="SmarterSeoKit"\]\[class\*="frame"\]/);
  assert.match(NSD_STYLES, /\[class\*="SmarterSeoKit"\]\[class\*="ctaPrimary"\]/);
  assert.match(NSD_STYLES, /\[class\*="SmarterSeoKit"\]\[class\*="ctaSecondary"\]/);
});

test('Defect #2: zero floating/overlapping action boxes over article/hero images while .list-actions stays intact', () => {
  assert.doesNotMatch(NEWS_BOX, /className="box-actions"/);
  assert.doesNotMatch(NEWS_BOX, /\.box-actions\b/);
  assert.doesNotMatch(NEWS_PAGE, /readlater-overlay-btn/);
  assert.doesNotMatch(LIVE_WIRE_STYLES, /readlater-overlay-btn|\.box-actions\b/);
  assert.doesNotMatch(NSD_STYLES, /readlater-overlay-btn|\.box-actions\b/);
  assert.doesNotMatch(NEWS_PAGE, /<NewsBox[\s\S]{0,400}\b(?:isBookmarked|onBookmark|onShare)=/);

  // Inline More Stories actions remain available and accessible.
  assert.match(NEWS_PAGE, /className="list-actions"/);
  assert.match(NEWS_PAGE, /aria-label=\{bookmarks\.includes\(article\.id\) \? 'Remove bookmark' : 'Bookmark article'\}/);
  assert.match(NEWS_PAGE, /aria-label=\{isSavedForLater\(article\.id\) \? 'Remove from Read Later' : 'Add to Read Later'\}/);
  assert.match(NEWS_PAGE, /aria-label="Share article"/);
});
