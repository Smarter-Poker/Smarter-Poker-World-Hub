/* ═══════════════════════════════════════════════════════════════════════════
   Guides Markdown: the small, safe subset the Smarter.Poker guides use.

   The guides are written in plain Markdown in the Smarter-Poker/Smarter-Poker
   repository and copied into src/content/field-guides by scripts/sync-guides-content.mjs.
   They use headings, paragraphs, bulleted and numbered lists, tables, one
   blockquote form, **bold**, *italic*, `code` and links. Nothing else.

   This parser turns that subset into plain JSON blocks that the page renders
   as React elements. It never produces HTML strings and never passes raw HTML
   through, so a stray angle bracket in an article is shown as text, not run.

   Links are resolved here, once: a link to another guide (`../tools/x.md#y`)
   becomes its /guides route, a link to https://smarter.poker/... becomes a
   site-relative path, and anything else stays an external URL. A link to a
   guide that does not exist is reported by resolveGuideHref returning null;
   the law test fails on it, so it cannot ship.
   ═══════════════════════════════════════════════════════════════════════════ */

import mergedPages from '../seo/mergedPages.js';

export const GUIDES_BASE = '/guides';
const SITE_ORIGIN = 'https://smarter.poker';

/** Convert a guides-repo file path (relative to guides/) to its route. */
export function guideFileToRoute(file) {
  const clean = String(file).replace(/^\.\//, '').replace(/\\/g, '/');
  if (!clean.endsWith('.md')) return null;
  const parts = clean.slice(0, -3).split('/');
  if (parts[parts.length - 1] === 'README') parts.pop();
  return parts.length ? `${GUIDES_BASE}/${parts.join('/')}` : GUIDES_BASE;
}

/** Convert a route back to the guides-repo file path. */
export function guideRouteToFile(route, knownFiles) {
  const rest = String(route).replace(/^\/guides\/?/, '').replace(/\/$/, '');
  const candidates = rest ? [`${rest}.md`, `${rest}/README.md`] : ['README.md'];
  return candidates.find((c) => knownFiles.has(c)) || null;
}

function posixJoin(dir, rel) {
  const out = dir ? dir.split('/') : [];
  for (const seg of rel.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') out.pop();
    else out.push(seg);
  }
  return out.join('/');
}

/**
 * Resolve a link found in `fromFile` (a guides-repo path).
 * Returns { href, kind } with kind 'guide' | 'site' | 'external', or null when
 * the link points at a guide file that does not exist.
 */
export function resolveGuideHref(target, fromFile, knownFiles) {
  const raw = String(target || '').trim();
  if (!raw) return null;
  if (raw.startsWith('#')) return { href: raw, kind: 'guide' };
  if (/^mailto:/i.test(raw)) return { href: raw, kind: 'external' };
  if (/^https?:\/\//i.test(raw)) {
    if (raw === SITE_ORIGIN || raw.startsWith(`${SITE_ORIGIN}/`) || raw.startsWith(`${SITE_ORIGIN}?`) || raw.startsWith(`${SITE_ORIGIN}#`)) {
      const path = raw.slice(SITE_ORIGIN.length) || '/';
      // The guides are synced from another repository, so a link in them can
      // name a page that has since been merged into another.
      return { href: mergedPages.liveAddress(path.startsWith('/') ? path : `/${path}`), kind: 'site' };
    }
    return { href: raw, kind: 'external' };
  }
  const hashAt = raw.indexOf('#');
  const pathPart = hashAt === -1 ? raw : raw.slice(0, hashAt);
  const hash = hashAt === -1 ? '' : raw.slice(hashAt);
  const dir = fromFile.includes('/') ? fromFile.slice(0, fromFile.lastIndexOf('/')) : '';
  const file = posixJoin(dir, pathPart);
  if (!knownFiles.has(file)) return null;
  return { href: `${guideFileToRoute(file)}${hash}`, kind: 'guide' };
}

/** Heading anchor, matching GitHub's rule as the guides' own links expect. */
export function headingSlug(text) {
  return String(text)
    .toLowerCase()
    .replace(/\u2019/g, '')
    .replace(/[^a-z0-9 \-]/g, '')
    .trim()
    .replace(/ /g, '-');
}

/* ── Inline ─────────────────────────────────────────────────────────────── */

// The pattern source, not a shared /g regex: parseInline recurses into link
// and bold text, and a shared regex's lastIndex would be reset by the inner
// call and loop the outer one forever.
const INLINE_SOURCE = '\\[([^\\]]+)\\]\\(([^)\\s]+)\\)|\\*\\*([^*]+)\\*\\*|`([^`]+)`|\\*([^*\\s][^*]*?)\\*';

export function parseInline(text, ctx) {
  const out = [];
  let last = 0;
  let m;
  const INLINE = new RegExp(INLINE_SOURCE, 'g');
  while ((m = INLINE.exec(text))) {
    if (m.index > last) out.push({ t: 'text', v: text.slice(last, m.index) });
    if (m[1] !== undefined) {
      const resolved = ctx ? resolveGuideHref(m[2], ctx.file, ctx.knownFiles) : { href: m[2], kind: 'external' };
      if (!resolved) {
        if (ctx && ctx.broken) ctx.broken.push(m[2]);
        out.push({ t: 'text', v: m[1] });
      } else {
        out.push({ t: 'link', href: resolved.href, kind: resolved.kind, c: parseInline(m[1], null) });
      }
    } else if (m[3] !== undefined) out.push({ t: 'strong', c: parseInline(m[3], ctx) });
    else if (m[4] !== undefined) out.push({ t: 'code', v: m[4] });
    else if (m[5] !== undefined) out.push({ t: 'em', c: parseInline(m[5], ctx) });
    last = INLINE.lastIndex;
  }
  if (last < text.length) out.push({ t: 'text', v: text.slice(last) });
  return out;
}

export function inlineText(nodes) {
  return (nodes || []).map((n) => (n.v !== undefined ? n.v : inlineText(n.c))).join('');
}

/* ── Blocks ─────────────────────────────────────────────────────────────── */

const isTableRow = (l) => /^\s*\|.*\|\s*$/.test(l);
const isDivider = (l) => /^\s*\|(\s*:?-{2,}:?\s*\|)+\s*$/.test(l);
const splitRow = (l) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());

export function parseGuideMarkdown(source, ctx) {
  const lines = String(source).replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  const seenSlugs = new Map();
  let i = 0;
  const inline = (s) => parseInline(s, ctx);

  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i += 1; continue; }

    const h = /^(#{1,6})\s+(.+?)\s*#*\s*$/.exec(line);
    if (h) {
      const base = headingSlug(h[2]);
      const n = seenSlugs.get(base) || 0;
      seenSlugs.set(base, n + 1);
      blocks.push({ t: 'h', level: h[1].length, id: n ? `${base}-${n}` : base, c: inline(h[2]) });
      i += 1;
      continue;
    }

    if (isTableRow(line) && i + 1 < lines.length && isDivider(lines[i + 1])) {
      const head = splitRow(line).map(inline);
      i += 2;
      const rows = [];
      while (i < lines.length && isTableRow(lines[i])) { rows.push(splitRow(lines[i]).map(inline)); i += 1; }
      blocks.push({ t: 'table', head, rows });
      continue;
    }

    if (/^\s*[-*+]\s+/.test(line) || /^\s*\d+\.\s+/.test(line)) {
      const ordered = /^\s*\d+\.\s+/.test(line);
      const re = ordered ? /^\s*\d+\.\s+(.*)$/ : /^\s*[-*+]\s+(.*)$/;
      const start = ordered ? parseInt(line, 10) || 1 : 1;
      const items = [];
      while (i < lines.length && re.test(lines[i])) {
        let text = re.exec(lines[i])[1];
        i += 1;
        while (i < lines.length && lines[i].trim() && /^\s{2,}\S/.test(lines[i]) && !re.test(lines[i])) {
          text += ` ${lines[i].trim()}`;
          i += 1;
        }
        items.push(inline(text));
      }
      blocks.push({ t: ordered ? 'ol' : 'ul', start, items });
      continue;
    }

    if (/^\s*>\s?/.test(line)) {
      const parts = [];
      while (i < lines.length && /^\s*>\s?/.test(lines[i])) { parts.push(lines[i].replace(/^\s*>\s?/, '')); i += 1; }
      blocks.push({ t: 'quote', c: inline(parts.join(' ').trim()) });
      continue;
    }

    const para = [];
    while (
      i < lines.length && lines[i].trim() &&
      !/^#{1,6}\s/.test(lines[i]) && !/^\s*[-*+]\s+/.test(lines[i]) && !/^\s*\d+\.\s+/.test(lines[i]) &&
      !/^\s*>\s?/.test(lines[i]) && !(isTableRow(lines[i]) && i + 1 < lines.length && isDivider(lines[i + 1]))
    ) { para.push(lines[i].trim()); i += 1; }
    // A line no rule above claimed (a bare "## ", say) is still text: take it,
    // so the parser always advances and can never loop on one line.
    if (!para.length) { para.push(lines[i].trim()); i += 1; }
    blocks.push({ t: 'p', c: inline(para.join(' ')) });
  }
  return blocks;
}
