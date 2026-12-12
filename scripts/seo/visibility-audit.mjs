#!/usr/bin/env node
/**
 * Read-Only Live Search & AI-Search Visibility Audit
 *
 * Usage:
 *   node scripts/seo/visibility-audit.mjs --origin https://smarter.poker
 *   node scripts/seo/visibility-audit.mjs --origin https://smarter.poker --json
 *
 * Verifies:
 *   1. All 7 major search & AI-search user agents (Googlebot, Bingbot,
 *      OAI-SearchBot, PerplexityBot, Claude-SearchBot, Applebot, DuckDuckBot)
 *      receive HTTP 200 (never 403, 429, or accidental noindex on HTML pages)
 *      across core HTML, Markdown mirror, llms.txt, sitemap_index.xml, and OG card routes.
 *   2. Zero broken internal links on Wave 18/19 flagship hubs.
 */
import { pathToFileURL } from 'node:url';

export const SEARCH_AND_AI_USER_AGENTS = Object.freeze([
  {
    name: 'Googlebot',
    userAgent: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
  },
  {
    name: 'Bingbot',
    userAgent: 'Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)',
  },
  {
    name: 'OAI-SearchBot',
    userAgent: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko); compatible; OAI-SearchBot/1.0; +https://openai.com/searchbot',
  },
  {
    name: 'PerplexityBot',
    userAgent: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; PerplexityBot/1.0; +https://perplexity.ai/perplexitybot)',
  },
  {
    name: 'Claude-SearchBot',
    userAgent: 'Mozilla/5.0 AppleWebKit/537.36 (KHTML, like Gecko; compatible; Claude-SearchBot/1.0; +https://www.anthropic.com/claudebot)',
  },
  {
    name: 'Applebot',
    userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15 (Applebot/0.1; +http://www.apple.com/go/applebot)',
  },
  {
    name: 'DuckDuckBot',
    userAgent: 'DuckDuckBot/1.1; (+http://duckduckgo.com/duckduckbot.html)',
  },
  {
    name: 'DuckAssistBot',
    userAgent: 'DuckAssistBot/1.0 (+https://duckduckgo.com/duckassistbot)',
  },
  {
    name: 'meta-webindexer',
    userAgent: 'meta-webindexer/1.1 (+https://developers.facebook.com/docs/sharing/webmasters/crawler)',
  },
]);

export const VISIBILITY_TARGET_PATHS = Object.freeze([
  { path: '/', kind: 'html' },
  { path: '/compare/best-free-gto-wizard-alternatives', kind: 'html' },
  { path: '/hub/training/spot-lab', kind: 'html' },
  { path: '/compare/best-free-gto-wizard-alternatives.md', kind: 'markdown' },
  { path: '/llms.txt', kind: 'text' },
  { path: '/sitemap_index.xml', kind: 'xml' },
  { path: '/api/og/tool-card', kind: 'image' },
]);

export const WAVE_FLAGSHIP_LINK_AUDIT_HUBS = Object.freeze([
  '/compare/best-free-gto-wizard-alternatives',
  '/compare/best-free-plo-trainers-and-calculators',
  '/compare/best-free-pko-bounty-calculators',
  '/compare/best-free-poker-preflop-charts-and-range-trainers',
  '/compare/best-free-online-poker-clubs-with-friends',
  '/compare/best-free-poker-odds-calculators',
  '/compare/best-free-poker-icm-calculators',
  '/compare/best-live-poker-room-finders',
  '/compare/best-free-poker-courses',
  '/compare/finder',
  '/hub/training/spot-lab',
  '/hub/training/drills/bluff-catcher',
  '/tools/plo-matchups/aakk-ds-vs-jt98-ds',
  '/tools/push-fold/10bb-btn-push-fold',
  '/es/herramientas-poker',
  '/pt/ferramentas-poker',
]);

const SKIP_ASSET_EXT = /\.(?:png|jpe?g|webp|avif|gif|svg|ico|css|js|mjs|woff2?|ttf|eot|mp4|webm|mp3|pdf|json|xml)$/i;

export function hasAccidentalNoindex(kind, bodyText, xRobotsTag) {
  // Raw .md mirrors intentionally carry X-Robots-Tag: noindex, follow so Google
  // Web Search indexes the canonical HTML URL while AI crawlers ingest 200 Markdown.
  if (kind !== 'html') return false;
  if (/\bnoindex\b/i.test(String(xRobotsTag || ''))) return true;
  const html = String(bodyText || '');
  if (/<meta[^>]+name=["']robots["'][^>]+content=["'][^"']*noindex/i.test(html)) return true;
  if (/<meta[^>]+content=["'][^"']*noindex[^"']*["'][^>]+name=["']robots["']/i.test(html)) return true;
  return false;
}

const MALFORMED_MD_TYPO_RE = /(?:https?:\/\/|\/\/|\/|^)smarter\.poker\.md(?:[/?#]|$)/i;

export function extractMalformedMarkdownLinks(html) {
  const found = new Set();
  const text = String(html || '');
  const tagMatches = text.matchAll(/<(?:a|link)\b[^>]*\bhref\s*=\s*(?:"([^"]+)"|'([^']+)')/gi);
  for (const m of tagMatches) {
    const raw = String(m[1] || m[2] || '').trim();
    if (MALFORMED_MD_TYPO_RE.test(raw)) {
      found.add(raw);
    }
  }
  return Array.from(found);
}

export function extractMarkdownAlternateLinks(html, origin = 'https://smarter.poker') {
  const baseOrigin = String(origin || 'https://smarter.poker').replace(/\/+$/, '');
  const found = new Set();
  const text = String(html || '');
  const linkTags = text.matchAll(/<link\b[^>]*>/gi);
  for (const m of linkTags) {
    const tag = m[0];
    if (!/\brel\s*=\s*(?:"alternate"|'alternate')/i.test(tag)) continue;
    if (!/\btype\s*=\s*(?:"text\/markdown"|'text\/markdown')/i.test(tag)) continue;
    const hrefMatch = tag.match(/\bhref\s*=\s*(?:"([^"]+)"|'([^']+)')/i);
    const raw = String(hrefMatch?.[1] || hrefMatch?.[2] || '').trim();
    if (!raw || MALFORMED_MD_TYPO_RE.test(raw)) continue;
    let pathname = null;
    if (raw.startsWith('/') && !raw.startsWith('//')) {
      pathname = raw.split('#')[0].split('?')[0];
    } else if (raw.startsWith(`${baseOrigin}/`) || raw === baseOrigin) {
      pathname = raw.slice(baseOrigin.length).split('#')[0].split('?')[0] || '/';
    }
    if (pathname) found.add(pathname);
  }
  return Array.from(found);
}

export function extractInternalLinks(html, origin = 'https://smarter.poker') {
  const baseOrigin = String(origin || 'https://smarter.poker').replace(/\/+$/, '');
  const found = new Set();
  const text = String(html || '');
  const matches = text.matchAll(/<a\b[^>]*\bhref\s*=\s*(?:"([^"]+)"|'([^']+)')/gi);
  for (const m of matches) {
    const raw = String(m[1] || m[2] || '').trim();
    if (!raw || raw.startsWith('#') || raw.startsWith('mailto:') || raw.startsWith('tel:') || raw.startsWith('javascript:')) {
      continue;
    }
    if (MALFORMED_MD_TYPO_RE.test(raw)) {
      continue;
    }
    let pathname = null;
    if (raw.startsWith('/') && !raw.startsWith('//')) {
      pathname = raw.split('#')[0].split('?')[0];
    } else if (raw.startsWith(`${baseOrigin}/`) || raw === baseOrigin) {
      pathname = raw.slice(baseOrigin.length).split('#')[0].split('?')[0] || '/';
    } else {
      continue;
    }
    if (!pathname || pathname.startsWith('/_next/') || pathname.startsWith('/api/')) continue;
    if (SKIP_ASSET_EXT.test(pathname)) continue;
    found.add(pathname);
  }
  for (const mdPath of extractMarkdownAlternateLinks(text, baseOrigin)) {
    found.add(mdPath);
  }
  return Array.from(found);
}

async function fetchWithTimeout(fetchImpl, url, options = {}, timeoutMs = 10000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetchImpl(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function mapWithConcurrency(items, concurrency, worker) {
  const results = new Array(items.length);
  let cursor = 0;
  const workers = Array.from({ length: Math.min(concurrency, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor;
      cursor += 1;
      results[idx] = await worker(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return results;
}

export async function runVisibilityAudit({
  origin = 'https://smarter.poker',
  fetchImpl = globalThis.fetch,
  timeoutMs = 10000,
  concurrency = 8,
  userAgents = SEARCH_AND_AI_USER_AGENTS,
  targets = VISIBILITY_TARGET_PATHS,
  linkAuditHubs = WAVE_FLAGSHIP_LINK_AUDIT_HUBS,
} = {}) {
  const base = String(origin || 'https://smarter.poker').replace(/\/+$/, '');

  // 1. Matrix check: every search/AI user agent x every target path
  const matrixTasks = [];
  for (const bot of userAgents) {
    for (const target of targets) {
      matrixTasks.push({ bot, target });
    }
  }

  const botChecks = await mapWithConcurrency(matrixTasks, concurrency, async ({ bot, target }) => {
    const url = `${base}${target.path}`;
    try {
      const res = await fetchWithTimeout(
        fetchImpl,
        url,
        {
          method: 'GET',
          headers: { 'User-Agent': bot.userAgent },
        },
        timeoutMs
      );
      const xRobots = res.headers?.get?.('x-robots-tag') || '';
      const bodyText = target.kind === 'html' && res.status === 200 ? await res.text() : '';
      const noindex = hasAccidentalNoindex(target.kind, bodyText, xRobots);
      const blocked = res.status === 403 || res.status === 429;
      const ok = res.status === 200 && !blocked && !noindex;
      return {
        bot: bot.name,
        path: target.path,
        kind: target.kind,
        status: res.status,
        blocked,
        noindex,
        ok,
      };
    } catch (err) {
      return {
        bot: bot.name,
        path: target.path,
        kind: target.kind,
        status: 0,
        blocked: false,
        noindex: false,
        ok: false,
        error: err?.name === 'AbortError' ? 'timeout' : 'fetch_failed',
      };
    }
  });

  // 2. Crawl Wave 18/19 flagship hubs and verify zero broken internal links
  const hubFetches = await mapWithConcurrency(linkAuditHubs, concurrency, async (hubPath) => {
    const url = `${base}${hubPath}`;
    try {
      const res = await fetchWithTimeout(
        fetchImpl,
        url,
        {
          method: 'GET',
          headers: { 'User-Agent': userAgents[0]?.userAgent || 'Googlebot' },
        },
        timeoutMs
      );
      const html = res.status === 200 ? await res.text() : '';
      const links = res.status === 200 ? extractInternalLinks(html, base) : [];
      const malformedLinks = res.status === 200 ? extractMalformedMarkdownLinks(html) : [];
      return { hubPath, status: res.status, ok: res.status === 200 && malformedLinks.length === 0, links, malformedLinks };
    } catch {
      return { hubPath, status: 0, ok: false, links: [], malformedLinks: [] };
    }
  });

  const linkToSources = new Map();
  const malformedFindings = [];
  for (const hub of hubFetches) {
    for (const badHref of hub.malformedLinks || []) {
      malformedFindings.push({
        path: badHref,
        status: 0,
        ok: false,
        reason: 'malformed_smarter_poker_md_typo',
        foundOn: [hub.hubPath],
      });
    }
    for (const link of hub.links) {
      if (!linkToSources.has(link)) linkToSources.set(link, []);
      linkToSources.get(link).push(hub.hubPath);
    }
  }

  const MAX_REDIRECT_HOPS = 5;
  const uniqueLinks = Array.from(linkToSources.keys());
  const linkChecks = await mapWithConcurrency(uniqueLinks, concurrency, async (linkPath) => {
    const initialUrl = `${base}${linkPath}`;
    try {
      let currentUrl = initialUrl;
      let res = null;
      let redirectHops = 0;
      let firstStatus = 0;

      while (redirectHops <= MAX_REDIRECT_HOPS) {
        res = await fetchWithTimeout(
          fetchImpl,
          currentUrl,
          {
            method: 'HEAD',
            redirect: 'manual',
            headers: { 'User-Agent': userAgents[0]?.userAgent || 'Googlebot' },
          },
          timeoutMs
        );
        if (res.status === 405 || res.status === 501) {
          res = await fetchWithTimeout(
            fetchImpl,
            currentUrl,
            {
              method: 'GET',
              redirect: 'manual',
              headers: { 'User-Agent': userAgents[0]?.userAgent || 'Googlebot' },
            },
            timeoutMs
          );
        }
        if (firstStatus === 0) firstStatus = res.status;

        if (res.status >= 300 && res.status < 400) {
          const location = res.headers?.get?.('location') || '';
          if (!location) break;
          const resolved = new URL(location, currentUrl).toString();
          currentUrl = resolved;
          redirectHops += 1;
          continue;
        }
        break;
      }

      const finalStatus = res ? res.status : 0;
      const finalPath = (() => {
        try {
          return new URL(currentUrl).pathname;
        } catch {
          return '';
        }
      })();
      const redirectedToLogin = /^\/auth\/(?:login|signin)\b/i.test(finalPath);
      const ok = finalStatus === 200 && !redirectedToLogin;
      return {
        path: linkPath,
        status: finalStatus,
        initialStatus: firstStatus,
        finalUrl: currentUrl,
        redirectHops,
        redirectedToLogin,
        ok,
        foundOn: linkToSources.get(linkPath) || [],
      };
    } catch {
      return {
        path: linkPath,
        status: 0,
        initialStatus: 0,
        finalUrl: initialUrl,
        redirectHops: 0,
        redirectedToLogin: false,
        ok: false,
        foundOn: linkToSources.get(linkPath) || [],
      };
    }
  });

  const failedBots = botChecks.filter((c) => !c.ok);
  const failedHubs = hubFetches.filter((h) => !h.ok);
  const brokenLinks = [...malformedFindings, ...linkChecks.filter((l) => !l.ok)];

  return {
    ok: failedBots.length === 0 && failedHubs.length === 0 && brokenLinks.length === 0,
    origin: base,
    summary: {
      botChecksPassed: botChecks.length - failedBots.length,
      botChecksTotal: botChecks.length,
      hubsPassed: hubFetches.length - failedHubs.length,
      hubsTotal: hubFetches.length,
      internalLinksChecked: linkChecks.length,
      malformedMarkdownLinks: malformedFindings.length,
      brokenInternalLinks: brokenLinks.length,
    },
    failedBots,
    failedHubs,
    malformedFindings,
    brokenLinks,
    botChecks,
    hubFetches,
    linkChecks,
  };
}

const isCli =
  typeof process !== 'undefined' &&
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isCli) {
  const args = process.argv.slice(2);
  const originIdx = args.indexOf('--origin');
  const origin = originIdx >= 0 && args[originIdx + 1] ? args[originIdx + 1] : 'https://smarter.poker';
  const asJson = args.includes('--json');

  runVisibilityAudit({ origin })
    .then((report) => {
      if (asJson) {
        console.log(JSON.stringify(report, null, 2));
      } else {
        console.log(
          `VISIBILITY AUDIT (${report.origin}): bots=${report.summary.botChecksPassed}/${report.summary.botChecksTotal} hubs=${report.summary.hubsPassed}/${report.summary.hubsTotal} linksChecked=${report.summary.internalLinksChecked} brokenLinks=${report.summary.brokenInternalLinks}`
        );
        for (const f of report.failedBots) {
          console.log(`FAIL BOT | ${f.bot} | ${f.path} | status=${f.status} blocked=${f.blocked} noindex=${f.noindex}`);
        }
        for (const h of report.failedHubs) {
          console.log(`FAIL HUB | ${h.hubPath} | status=${h.status}`);
        }
        for (const l of report.brokenLinks) {
          console.log(`BROKEN LINK | ${l.path} | status=${l.status} | foundOn=${l.foundOn.join(',')}`);
        }
      }
      if (!report.ok) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
