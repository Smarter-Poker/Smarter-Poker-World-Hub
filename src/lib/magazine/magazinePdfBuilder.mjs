/**
 * Server-Side Commercial 48-Page PDF Builder for Smarter.Poker Magazine
 *
 * Builds an exact `8.375in x 10.875in` multi-page Vanguard edition PDF (`%PDF-1.x`)
 * using `jspdf` and pure-vector ISO/IEC 18004 QR matrices from `qrcode/lib/core/qrcode.js`.
 *
 * Security & Print Guarantees:
 *   - Strict SSRF allowlist on cover and page photo embedding: ONLY fetches `https:`
 *     objects inside `*.supabase.co/storage/v1/object/public/magazine-assets/` with a
 *     3-second timeout, manual redirect rejection, and JPEG signature validation.
 *   - Photos keep their own aspect ratio (cropped to fill, never stretched), each
 *     prints once, and body copy shrinks to fit or ends on a whole sentence.
 *   - Zero yellow/purple hexes (Vanguard `#05070a`, `#0b1520`, `#102131`, `#4fc1b3`, `#60a5fa`, `#ffffff`).
 *   - Zero em/en dashes and zero `$` currency symbols on Club Arena / Kings Club chip prizes.
 *   - Pure vector QR codes drawn module-by-module via `doc.rect(...)` on every page.
 */
import fs from 'node:fs';
import path from 'node:path';
import QRCodeCore from 'qrcode/lib/core/qrcode.js';
import {
    magazineIssueLabel,
    MAGAZINE_MASTHEAD,
    MAGAZINE_POSTAL_ADDRESS,
    MAGAZINE_SITE_URL,
    MAGAZINE_STORAGE_BUCKET,
    MAGAZINE_TAGLINE,
    MAGAZINE_TRIM,
    formatChipsOnly,
    formatPeriodLabel,
    magazinePlayerStoriesForPage,
    magazineReaderHandForPage,
    normalizeIssueManifest,
    stripMagazineDashes,
    MAGAZINE_FREE_TOOL_COUNT,
    isCommissionedCoverUrl,
} from './magazineSchema.mjs';
import { padPagesToSignature } from './magazineImposition.mjs';
import { MAGAZINE_ITEM_QR_IN, isMagazineFeatureLinkKind, magazineFeatureItemQrUrl } from './magazineFeatureLinks.mjs';

const PAGE_W = MAGAZINE_TRIM.widthIn; // 8.375 in
const PAGE_H = MAGAZINE_TRIM.heightIn; // 10.875 in
const MARGIN_X = 0.48;
const CONTENT_W = PAGE_W - MARGIN_X * 2; // 7.415 in

const MAX_EMBED_IMAGE_BYTES = 8 * 1024 * 1024;
const IMAGE_FETCH_TIMEOUT_MS = 3000;

const createIsoQrCode =
    typeof QRCodeCore?.create === 'function'
        ? (text, opts) => QRCodeCore.create(text, opts)
        : (text, opts) => QRCodeCore.default.create(text, opts);

const RGB = Object.freeze({
    obsidian: [5, 7, 10], // #05070a
    navyDark: [11, 21, 32], // #0b1520
    navyCard: [16, 33, 49], // #102131
    navyBorder: [27, 44, 61], // #1b2c3d
    teal: [79, 193, 179], // #4fc1b3
    tealInk: [13, 148, 136], // #0d9488
    blue: [96, 165, 250], // #60a5fa
    blueInk: [37, 99, 235], // #2563eb
    slateInk: [15, 23, 42], // #0f172a
    slateBody: [51, 65, 85], // #334155
    slateMuted: [159, 179, 200], // #9fb3c8
    paperCard: [248, 250, 252], // #f8fafc
    paperSubtle: [241, 245, 249], // #f1f5f9
    paperBorder: [203, 213, 225], // #cbd5e1
    white: [255, 255, 255], // #ffffff
});

/**
 * Converts text into clean WinAnsi/ASCII-safe PDF copy with zero em/en dashes.
 */
export function toPdfSafeText(value, fallback = '') {
    const stripped = stripMagazineDashes(value ?? '')
        .replace(/[\u2022\u00b7]/g, ' | ')
        .replace(/\u2192/g, '->')
        .replace(/\u2190/g, '<-')
        .replace(/\u00d7/g, 'x')
        .replace(/[^\x20-\x7e\xa0-\xff]/g, ' ')
        .replace(/\s{2,}/g, ' ')
        .trim();
    return stripped || fallback;
}

function formatSafePdfChips(item) {
    if (typeof item === 'number') return formatChipsOnly(item);
    if (item && typeof item === 'object') {
        const rawNum =
            item.prizePoolChips ??
            item.prizeChips ??
            item.prize_chips ??
            item.prize_pool ??
            item.prizePool ??
            item.chips ??
            item.guaranteed_prize ??
            item.amount;
        if (Number.isFinite(Number(rawNum)) && Number(rawNum) > 0) {
            return formatChipsOnly(Number(rawNum));
        }
        const rawLabel = toPdfSafeText(
            String(item.prizePoolLabel || item.prizeLabel || item.prize || item.value || '').replace(/\$/g, '')
        );
        if (rawLabel) {
            return /chips/i.test(rawLabel) ? rawLabel : `${rawLabel} Chips`;
        }
        return '0 Chips';
    }
    const parsed = Number(String(item || '').replace(/[^0-9.]/g, ''));
    return Number.isFinite(parsed) && parsed > 0 ? formatChipsOnly(parsed) : '0 Chips';
}

function buildDefaultUrl(pathname = '/hub/magazine') {
    try {
        return new URL(pathname, MAGAZINE_SITE_URL).href;
    } catch {
        return MAGAZINE_SITE_URL;
    }
}

function formatShortPdfPath(rawUrl) {
    const clean = String(rawUrl || MAGAZINE_SITE_URL).trim();
    try {
        const parsed = clean.startsWith('http') ? new URL(clean) : new URL(clean, MAGAZINE_SITE_URL);
        const params = new URLSearchParams(parsed.search);
        params.delete('utm_source');
        params.delete('utm_medium');
        params.delete('utm_campaign');
        params.delete('utm_content');
        const rest = params.toString();
        const full = `smarter.poker${parsed.pathname === '/' ? '' : parsed.pathname}${rest ? `?${rest}` : ''}`;
        return full.length > 48 ? `${full.slice(0, 45)}...` : full;
    } catch {
        return 'smarter.poker';
    }
}

/**
 * Strictly allowlists `https://*.supabase.co/storage/v1/object/public/magazine-assets/*`
 * for server-side PDF image embedding so arbitrary third-party or internal hosts are never fetched.
 */
export function isAllowedMagazineAssetImageUrl(rawUrl) {
    const clean = String(rawUrl || '').trim();
    if (!clean) return false;
    try {
        const parsed = new URL(clean);
        if (parsed.protocol !== 'https:') return false;
        const host = parsed.hostname.toLowerCase();
        if (!host.endsWith('.supabase.co') || host === 'supabase.co') return false;
        const requiredPrefix = `/storage/v1/object/public/${MAGAZINE_STORAGE_BUCKET}/`;
        if (!parsed.pathname.startsWith(requiredPrefix)) return false;
        if (parsed.pathname.includes('..')) return false;
        return true;
    } catch {
        return false;
    }
}

const SPOTLIGHT_SCREENSHOT_PATH = /^\/images\/magazine\/spotlight\/[a-z0-9-]+\.(?:webp|jpg)$/;

/**
 * The Feature Spotlight screenshots are site art committed under
 * public/images/magazine/spotlight, each with a JPEG twin for print. Only
 * that folder on the magazine's own site origin is ever fetched.
 */
export function isAllowedSpotlightScreenshotUrl(rawUrl) {
    const clean = String(rawUrl || '').trim();
    if (!clean) return false;
    try {
        const parsed = new URL(clean);
        const site = new URL(MAGAZINE_SITE_URL);
        if (parsed.protocol !== 'https:') return false;
        if (parsed.hostname.toLowerCase() !== site.hostname.toLowerCase()) return false;
        if (parsed.search || parsed.hash || parsed.pathname.includes('..')) return false;
        return /^\/images\/magazine\/spotlight\/[a-z0-9-]+\.jpg$/.test(parsed.pathname);
    } catch {
        return false;
    }
}

/** A commissioned cover committed under public/images/magazine/covers, on the magazine's own site only. */
export function isAllowedCommissionedCoverUrl(rawUrl) {
    const clean = String(rawUrl || '').trim();
    return clean.startsWith(`${MAGAZINE_SITE_URL}/`) && isCommissionedCoverUrl(clean);
}

/** The print (JPEG) URL of a Feature Spotlight page's screenshot, or ''. */
export function pdfSpotlightScreenshotUrl(page) {
    if (!page || String(page.kind || '') !== 'feature_spotlight') return '';
    const path = String(page.imageUrl || '').trim();
    if (!SPOTLIGHT_SCREENSHOT_PATH.test(path)) return '';
    const url = buildDefaultUrl(path.replace(/\.webp$/, '.jpg'));
    return isAllowedSpotlightScreenshotUrl(url) ? url : '';
}

/**
 * Reads the pixel size from a JPEG's start-of-frame marker, so a photo is placed
 * at its own shape and never stretched. Returns null when no frame header is found.
 */
export function jpegPixelSize(buf) {
    if (!buf || buf.length < 4 || buf[0] !== 0xff || buf[1] !== 0xd8) return null;
    let i = 2;
    while (i + 9 < buf.length) {
        if (buf[i] !== 0xff) {
            i += 1;
            continue;
        }
        const marker = buf[i + 1];
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
            i += 2;
            continue;
        }
        const len = (buf[i + 2] << 8) + buf[i + 3];
        const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
        if (isSof) {
            const height = (buf[i + 5] << 8) + buf[i + 6];
            const width = (buf[i + 7] << 8) + buf[i + 8];
            return width > 0 && height > 0 ? { width, height } : null;
        }
        if (len < 2) return null;
        i += 2 + len;
    }
    return null;
}

async function fetchAllowlistedJpeg(rawUrl, fetchImpl = fetch) {
    const dataUri = await fetchAllowlistedJpegDataUri(rawUrl, fetchImpl);
    if (!dataUri) return null;
    const buf = Buffer.from(dataUri.slice(dataUri.indexOf(',') + 1), 'base64');
    const size = jpegPixelSize(buf);
    if (!size) return null;
    return { dataUri, sourceUrl: String(rawUrl), ...size };
}

/**
 * The page photo the PDF prints: a real photograph (imageRole "photo") from the
 * magazine's own storage, never a generated plate or site art. The cover's photo
 * comes from its own path.
 */
export function pdfPagePhotoUrl(page) {
    if (!page || String(page.imageRole || '') !== 'photo') return '';
    const url = String(page.imageUrl || page.masterImageUrl || '').trim();
    return isAllowedMagazineAssetImageUrl(url) ? url : '';
}

/**
 * Fetches every printable page photo once, a few at a time.
 * Returns a Map of url to { dataUri, width, height }.
 */
export async function fetchMagazinePagePhotos(pages, fetchImpl = fetch, concurrency = 6) {
    const list = Array.isArray(pages) ? pages : [];
    const urls = [
        ...new Set([...list.map(pdfPagePhotoUrl), ...list.map(pdfSpotlightScreenshotUrl)].filter(Boolean)),
    ];
    const out = new Map();
    let next = 0;
    const worker = async () => {
        while (next < urls.length) {
            const url = urls[next];
            next += 1;
            const img = await fetchAllowlistedJpeg(url, fetchImpl);
            if (img) out.set(url, img);
        }
    };
    await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, urls.length)) }, worker));
    return out;
}

/**
 * Draws a photo filling the box at its own aspect ratio, cropping the overflow
 * (object-fit: cover), so nothing in the PDF is ever stretched.
 */
/**
 * Press edition (`press: true`): every page sits on a larger sheet with
 * PRESS_BLEED_IN of bleed and a slug for crop marks around the trim. A fill or
 * photo that touches a trim edge is pushed out to the bleed edge on that side,
 * so nothing white shows if the guillotine drifts.
 */
export const PRESS_BLEED_IN = MAGAZINE_TRIM.bleedIn; // 0.125 in
export const PRESS_SLUG_IN = 0.25;
export const PRESS_OFFSET_IN = PRESS_BLEED_IN + PRESS_SLUG_IN; // trim origin on the sheet

const EDGE_EPS = 0.002;

export function extendBoxToBleed(x, y, w, h, bleed = PRESS_BLEED_IN) {
    let nx = x;
    let ny = y;
    let nw = w;
    let nh = h;
    if (x <= EDGE_EPS) {
        nx = x - bleed;
        nw += bleed;
    }
    if (y <= EDGE_EPS) {
        ny = y - bleed;
        nh += bleed;
    }
    if (x + w >= PAGE_W - EDGE_EPS) nw += bleed;
    if (y + h >= PAGE_H - EDGE_EPS) nh += bleed;
    return [nx, ny, nw, nh];
}

/**
 * Press photo rules (Dan, 2026-12-22). A photo goes to the printer only when
 * we may print it (its rights are 'owned' or 'licensed') and it is sharp at
 * PRESS_MIN_DPI in the box it fills. Anything else is replaced by our own
 * vector house art, which is sharp at any size, and the page prints no outlet
 * credit or caption for a photo it no longer shows. Every decision is kept in
 * the press preflight report.
 */
export const PRESS_MIN_DPI = 300;
const PRESS_CLEARED_RIGHTS = new Set(['owned', 'licensed']);
export const PRESS_HOUSE_ART = Object.freeze({ houseArt: true, reason: 'rights', width: 0, height: 0 });

export function pressPhotoCleared(page) {
    return PRESS_CLEARED_RIGHTS.has(String(page?.imageRights || ''));
}

/** Dots per inch a photo prints at when it covers a w x h inch box. Pure. */
export function effectivePhotoDpi(img, w, h) {
    const iw = Number(img?.width || 0);
    const ih = Number(img?.height || 0);
    if (!(iw > 0 && ih > 0 && w > 0 && h > 0)) return 0;
    const drawW = Math.max(w, h * (iw / ih));
    return iw / drawW;
}

/** RGB 0-255 to CMYK 0-1, for the press edition's vector colour. Pure. */
export function rgbToCmyk(r, g, b) {
    const rr = Math.min(255, Math.max(0, Number(r) || 0)) / 255;
    const gg = Math.min(255, Math.max(0, Number(g) || 0)) / 255;
    const bb = Math.min(255, Math.max(0, Number(b) || 0)) / 255;
    const k = 1 - Math.max(rr, gg, bb);
    if (k >= 1) return [0, 0, 0, 1];
    const round = (v) => Math.round(v * 1000) / 1000;
    return [round((1 - rr - k) / (1 - k)), round((1 - gg - k) / (1 - k)), round((1 - bb - k) / (1 - k)), round(k)];
}

/**
 * PRESS FONTS ARE EMBEDDED (2026-12-22). jsPDF's standard fonts (helvetica,
 * times, courier) are never embedded in the file, and commercial printers
 * reject or flag a PDF whose fonts are not embedded. The press edition draws
 * every word in the Liberation fonts (SIL OFL 1.1, fonts/press/OFL.txt), which
 * are metric-compatible with Helvetica, Times and Courier, so no line moves;
 * jsPDF embeds the glyphs it used as a TrueType subset (/FontFile2).
 *
 * Only the family/style pairs the builder draws with are shipped. A pair that
 * is not listed, or a file that cannot be read, stops the press build: the
 * press file is never sent out with an unembedded font. The reader PDF keeps
 * jsPDF's standard fonts and is untouched.
 *
 * THE PATHS ARE LITERALS ON PURPOSE: the build tracer (@vercel/nft) reads a
 * path handed to a file read; a known prefix with an unknown rest becomes a
 * wildcard on the prefix (see CLIP_FONT_SOURCE in render-hand-clips.js), so
 * each file is named in full. next.config.js also traces fonts/press into the
 * magazine-pdf route.
 */
export const PRESS_FONTS_DIR = 'fonts/press';
export const PRESS_FONT_FILES = Object.freeze({
    'helvetica:normal': Object.freeze({ file: 'LiberationSans-Regular.ttf', path: path.join(process.cwd(), 'fonts', 'press', 'LiberationSans-Regular.ttf') }),
    'helvetica:bold': Object.freeze({ file: 'LiberationSans-Bold.ttf', path: path.join(process.cwd(), 'fonts', 'press', 'LiberationSans-Bold.ttf') }),
    'helvetica:italic': Object.freeze({ file: 'LiberationSans-Italic.ttf', path: path.join(process.cwd(), 'fonts', 'press', 'LiberationSans-Italic.ttf') }),
    'times:normal': Object.freeze({ file: 'LiberationSerif-Regular.ttf', path: path.join(process.cwd(), 'fonts', 'press', 'LiberationSerif-Regular.ttf') }),
    'times:bold': Object.freeze({ file: 'LiberationSerif-Bold.ttf', path: path.join(process.cwd(), 'fonts', 'press', 'LiberationSerif-Bold.ttf') }),
    'times:bolditalic': Object.freeze({ file: 'LiberationSerif-BoldItalic.ttf', path: path.join(process.cwd(), 'fonts', 'press', 'LiberationSerif-BoldItalic.ttf') }),
    'courier:normal': Object.freeze({ file: 'LiberationMono-Regular.ttf', path: path.join(process.cwd(), 'fonts', 'press', 'LiberationMono-Regular.ttf') }),
});

/** The embedded press font for a jsPDF family and style, or null. Pure. */
export function pressFontFor(family, style = 'normal') {
    const f = String(family || '').toLowerCase();
    const s = String(style || 'normal').toLowerCase().replace(/[\s-]/g, '') || 'normal';
    const key = `${f}:${s === 'regular' ? 'normal' : s === 'italicbold' ? 'bolditalic' : s}`;
    return PRESS_FONT_FILES[key] || null;
}

let pressFontCache = null;

/**
 * Reads every press font once per process and keeps it as base64. Throws
 * (code PRESS_FONTS_MISSING, err.pressReport.fontsEmbedded false) when any
 * file cannot be read, so the press file is never built without them.
 */
export function loadPressFontsBase64({ readFile = fs.readFileSync, cache = true } = {}) {
    if (cache && pressFontCache) return pressFontCache;
    const out = {};
    const missing = [];
    for (const { file, path: p } of Object.values(PRESS_FONT_FILES)) {
        try {
            const bytes = readFile(p);
            if (!bytes || bytes.length < 1024) throw new Error('empty file');
            out[file] = Buffer.from(bytes).toString('base64');
        } catch (err) {
            missing.push(`${file} (${err && err.message ? err.message : err})`);
        }
    }
    if (missing.length) {
        const err = new Error(
            `Press fonts missing from ${PRESS_FONTS_DIR}: ${missing.join(', ')}. The press PDF is not built with unembedded fonts.`
        );
        err.code = 'PRESS_FONTS_MISSING';
        err.pressReport = { fontsEmbedded: false, missingFonts: missing };
        throw err;
    }
    if (cache) pressFontCache = out;
    return out;
}

/**
 * Registers the press fonts with a jsPDF document and routes every setFont
 * to them (the same way press mode wraps the colour setters). An unlisted
 * family or style throws instead of drawing an unembedded font.
 */
export function installPressFonts(doc, fontsBase64) {
    for (const { file } of Object.values(PRESS_FONT_FILES)) {
        doc.addFileToVFS(file, fontsBase64[file]);
        // Each file is its own family under its PostScript name, so the PDF
        // names it /LiberationSans-Bold and so on.
        doc.addFont(file, file.replace(/\.ttf$/, ''), 'normal', 'Identity-H');
    }
    const rawSetFont = doc.setFont.bind(doc);
    doc.setFont = (family, style, weight) => {
        const bold = weight === 'bold' || Number(weight) >= 600;
        const font = pressFontFor(family, bold ? (/italic/i.test(String(style || '')) ? 'bolditalic' : 'bold') : style);
        if (!font) {
            const err = new Error(`Press font not embedded for setFont('${family}', '${style || 'normal'}'): add it to PRESS_FONT_FILES and ${PRESS_FONTS_DIR}.`);
            err.code = 'PRESS_FONTS_MISSING';
            err.pressReport = { fontsEmbedded: false, missingFonts: [`${family}:${style || 'normal'}`] };
            throw err;
        }
        return rawSetFont(font.file.replace(/\.ttf$/, ''), 'normal');
    };
    // jsPDF starts on helvetica; anything drawn before the first setFont is embedded too.
    doc.setFont('helvetica', 'normal');
}

/**
 * True when a built PDF embeds TrueType font programs and names no
 * unembedded standard font. Pure (reads the bytes only).
 */
export function pdfFontsAllEmbedded(buf) {
    const s = Buffer.isBuffer(buf) ? buf.toString('latin1') : String(buf || '');
    return /\/FontFile2 \d+ 0 R/.test(s) && !/\/Subtype \/Type1\b/.test(s) && !/\/BaseFont \/(Helvetica|Times|Courier|Symbol|ZapfDingbats)\b/.test(s);
}

/** Our own art in place of a photo: navy field, fine ice rules and the wordmark. All vector. */
function drawPressHouseArt(doc, x, y, w, h) {
    doc.saveGraphicsState();
    doc.setFillColor(9, 24, 40);
    doc.rect(x, y, w, h, 'F');
    doc.rect(x, y, w, h, null);
    doc.clip();
    doc.discardPath();
    doc.setDrawColor(40, 92, 140);
    doc.setLineWidth(0.012);
    for (let i = -h; i < w; i += 0.22) doc.line(x + i, y + h, x + i + h, y);
    doc.setDrawColor(116, 223, 255);
    doc.setLineWidth(0.02);
    doc.line(x, y + h * 0.5, x + w, y + h * 0.5);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(Math.max(14, Math.min(54, w * 6.2)));
    doc.setTextColor(134, 218, 255);
    doc.text('SMARTER.POKER', x + w / 2, y + h * 0.5 - 0.12, { align: 'center' });
    doc.restoreGraphicsState();
}

function notePressPhoto(doc, entry) {
    if (Array.isArray(doc.__pressReport)) doc.__pressReport.push({ page: (doc.__pressPage ?? -1) + 1, ...entry });
}

function drawPhotoCover(doc, img, x, y, w, h) {
    if (doc.__smarterPress) [x, y, w, h] = extendBoxToBleed(x, y, w, h);
    if (doc.__smarterPress) {
        const dpi = img?.houseArt ? 0 : effectivePhotoDpi(img, w, h);
        if (img?.houseArt || dpi < PRESS_MIN_DPI) {
            notePressPhoto(doc, { decision: 'house_art', reason: img?.houseArt ? img.reason || 'rights' : 'resolution', dpi: Math.round(dpi) });
            drawPressHouseArt(doc, x, y, w, h);
            return 'art';
        }
        notePressPhoto(doc, { decision: 'photo', dpi: Math.round(dpi) });
    }
    const imgAspect = img.width / img.height;
    const boxAspect = w / h;
    let drawW = w;
    let drawH = h;
    if (imgAspect > boxAspect) {
        drawW = h * imgAspect;
    } else {
        drawH = w / imgAspect;
    }
    const dx = x - (drawW - w) / 2;
    const dy = y - (drawH - h) / 2;
    doc.saveGraphicsState();
    doc.rect(x, y, w, h, null);
    doc.clip();
    doc.discardPath();
    doc.addImage(img.dataUri, 'JPEG', dx, dy, drawW, drawH, undefined, 'MEDIUM');
    doc.restoreGraphicsState();
    return 'photo';
}

async function fetchAllowlistedJpegDataUri(rawUrl, fetchImpl = fetch) {
    const allowed =
        isAllowedMagazineAssetImageUrl(rawUrl) || isAllowedSpotlightScreenshotUrl(rawUrl) || isAllowedCommissionedCoverUrl(rawUrl);
    if (!allowed || typeof fetchImpl !== 'function') {
        return null;
    }
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), IMAGE_FETCH_TIMEOUT_MS);
    try {
        const response = await fetchImpl(rawUrl, {
            method: 'GET',
            redirect: 'error',
            signal: controller.signal,
        });
        if (!response || !response.ok) return null;
        const contentType = String(response.headers?.get?.('content-type') || '').toLowerCase();
        if (contentType && !contentType.includes('image/jpeg') && !contentType.includes('image/jpg')) {
            return null;
        }
        const ab = await response.arrayBuffer();
        if (!ab || ab.byteLength < 16 || ab.byteLength > MAX_EMBED_IMAGE_BYTES) return null;
        const buf = Buffer.from(ab);
        // Verify genuine JPEG SOI marker (FF D8 FF)
        if (buf[0] !== 0xff || buf[1] !== 0xd8 || buf[2] !== 0xff) {
            return null;
        }
        return `data:image/jpeg;base64,${buf.toString('base64')}`;
    } catch {
        return null;
    } finally {
        clearTimeout(timer);
    }
}

function setFill(doc, rgb) {
    doc.setFillColor(rgb[0], rgb[1], rgb[2]);
}

function setStroke(doc, rgb) {
    doc.setDrawColor(rgb[0], rgb[1], rgb[2]);
}

function setTextRgb(doc, rgb) {
    doc.setTextColor(rgb[0], rgb[1], rgb[2]);
}

function drawWrappedLines(doc, text, x, y, maxWidth, lineHeightIn, maxLines = 6) {
    const clean = toPdfSafeText(text);
    if (!clean) return y;
    const rawLines = doc.splitTextToSize(clean, maxWidth);
    const lines = Array.isArray(rawLines) ? rawLines.slice(0, maxLines) : [String(rawLines)];
    for (let i = 0; i < lines.length; i += 1) {
        doc.text(String(lines[i]), x, y + i * lineHeightIn);
    }
    return y + lines.length * lineHeightIn;
}

/**
 * One genuine ISO/IEC 18004 QR code as vector squares on a white tile of
 * `size` inches (quiet zone included). Shared by the page QR badge and the
 * per-entry QR codes on the New On Smarter.Poker pages.
 */
function drawVectorQrSquare(doc, url, x, y, size) {
    setFill(doc, RGB.white);
    doc.rect(x, y, size, size, 'F');

    const qr = createIsoQrCode(url, { errorCorrectionLevel: 'M' });
    const modCount = qr.modules.size;
    const quiet = 3;
    const totalMods = modCount + quiet * 2;
    const cell = size / totalMods;

    setFill(doc, RGB.obsidian);
    for (let r = 0; r < modCount; r += 1) {
        for (let c = 0; c < modCount; c += 1) {
            if (qr.modules.get(r, c)) {
                doc.rect(x + (c + quiet) * cell, y + (r + quiet) * cell, cell * 1.02, cell * 1.02, 'F');
            }
        }
    }
}

/**
 * Draws a genuine ISO/IEC 18004 Reed-Solomon QR code directly as vector rectangles in jsPDF.
 */
function drawVectorQrBadge(
    doc,
    {
        qrUrl,
        ctaLabel = 'Scan At The Table',
        x = MARGIN_X,
        y = PAGE_H - 1.38,
        width = CONTENT_W,
        height = 0.82,
        darkSurface = false,
    } = {}
) {
    const cleanUrl = String(qrUrl || buildDefaultUrl('/hub/magazine')).trim() || buildDefaultUrl('/hub/magazine');
    setFill(doc, darkSurface ? RGB.navyDark : RGB.paperCard);
    setStroke(doc, darkSurface ? RGB.teal : RGB.slateInk);
    doc.setLineWidth(0.01);
    doc.roundedRect(x, y, width, height, 0.06, 0.06, 'FD');

    const qrBoxSize = Math.min(height - 0.14, 0.68);
    const qrX = x + 0.08;
    const qrY = y + (height - qrBoxSize) / 2;

    drawVectorQrSquare(doc, cleanUrl, qrX, qrY, qrBoxSize);

    const textX = qrX + qrBoxSize + 0.14;
    const textMaxW = Math.max(1.5, width - (textX - x) - 0.12);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    setTextRgb(doc, darkSurface ? RGB.teal : RGB.blueInk);
    doc.text('SCAN AT THE TABLE', textX, y + 0.23);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    setTextRgb(doc, darkSurface ? RGB.white : RGB.obsidian);
    drawWrappedLines(doc, toPdfSafeText(ctaLabel, 'Open Interactive Feature On Smarter.Poker'), textX, y + 0.42, textMaxW, 0.15, 2);

    doc.setFont('courier', 'normal');
    doc.setFontSize(7.5);
    setTextRgb(doc, darkSurface ? RGB.slateMuted : RGB.slateBody);
    doc.text(formatShortPdfPath(cleanUrl), textX, y + height - 0.11);
}

function drawInteriorChrome(doc, page, issueMeta, darkPage = false) {
    const pageNum = Number(page?.pageNumber || 1);
    const isEven = pageNum % 2 === 0;
    const dept = toPdfSafeText(page?.department, MAGAZINE_MASTHEAD).toUpperCase();
    const running = toPdfSafeText(page?.runningHeader, issueMeta?.periodLabel || MAGAZINE_MASTHEAD).toUpperCase();
    const periodLabel = toPdfSafeText(issueMeta?.periodLabel || formatPeriodLabel(issueMeta?.issuePeriod), 'Monthly Edition');

    setFill(doc, darkPage ? RGB.obsidian : RGB.white);
    doc.rect(0, 0, PAGE_W, PAGE_H, 'F');

    // Running Header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    setTextRgb(doc, darkPage ? RGB.teal : RGB.blueInk);
    doc.text(isEven ? MAGAZINE_MASTHEAD.toUpperCase() : dept, MARGIN_X, 0.46);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    setTextRgb(doc, darkPage ? RGB.slateMuted : RGB.slateBody);
    doc.text(isEven ? dept : running, PAGE_W - MARGIN_X, 0.46, { align: 'right' });

    setStroke(doc, darkPage ? RGB.navyBorder : RGB.slateInk);
    doc.setLineWidth(0.015);
    doc.line(MARGIN_X, 0.54, PAGE_W - MARGIN_X, 0.54);

    // Running Folio Footer
    setStroke(doc, darkPage ? RGB.navyBorder : RGB.paperBorder);
    doc.setLineWidth(0.008);
    doc.line(MARGIN_X, PAGE_H - 0.46, PAGE_W - MARGIN_X, PAGE_H - 0.46);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    setTextRgb(doc, darkPage ? RGB.slateMuted : RGB.slateBody);
    const leftFolio = isEven
        ? `Page ${pageNum} | ${MAGAZINE_MASTHEAD}`
        : `${periodLabel} | Vol. ${issueMeta?.volumeNumber || 1} ${magazineIssueLabel(issueMeta, 'No. ')}`;
    const rightFolio = isEven
        ? `${periodLabel} | Smarter.Poker`
        : `Page ${pageNum} | ${MAGAZINE_MASTHEAD}`;

    doc.text(leftFolio, MARGIN_X, PAGE_H - 0.3);
    doc.text(rightFolio, PAGE_W - MARGIN_X, PAGE_H - 0.3, { align: 'right' });
}

function renderFrontCoverPdfPage(doc, page, issueMeta, coverPhoto) {
    setFill(doc, RGB.obsidian);
    doc.rect(0, 0, PAGE_W, PAGE_H, 'F');

    // A commissioned cover is the whole page, with its own logo and lines: nothing is drawn over it.
    if (coverPhoto && !coverPhoto.houseArt && isCommissionedCoverUrl(coverPhoto.sourceUrl)) {
        if (drawPhotoCover(doc, coverPhoto, 0, 0, PAGE_W, PAGE_H) === 'photo') return;
    }

    if (coverPhoto) {
        try {
            drawPhotoCover(doc, coverPhoto, 0, 1.85, PAGE_W, 5.25);
        } catch {
            // Graceful vector fallback below if image decode fails
            setFill(doc, RGB.navyDark);
            doc.rect(0, 1.85, PAGE_W, 5.25, 'F');
        }
    } else {
        setFill(doc, RGB.navyDark);
        doc.rect(0.36, 1.95, PAGE_W - 0.72, 5.0, 'F');
        setStroke(doc, RGB.navyBorder);
        doc.setLineWidth(0.015);
        doc.rect(0.36, 1.95, PAGE_W - 0.72, 5.0, 'S');
    }

    // Top masthead banner
    setFill(doc, RGB.obsidian);
    doc.rect(0, 0, PAGE_W, 1.88, 'F');
    setStroke(doc, RGB.teal);
    doc.setLineWidth(0.025);
    doc.line(MARGIN_X, 0.56, PAGE_W - MARGIN_X, 0.56);

    const vol = issueMeta?.volumeNumber || 1;
    const iss = magazineIssueLabel(issueMeta).toUpperCase();
    const periodLabel = toPdfSafeText(issueMeta?.periodLabel || formatPeriodLabel(issueMeta?.issuePeriod));

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    setTextRgb(doc, RGB.teal);
    doc.text(`VOLUME ${vol} | ${iss} | ${periodLabel.toUpperCase()}`, MARGIN_X, 0.44);

    setTextRgb(doc, RGB.blue);
    doc.text('SMARTER.POKER PRINT & DIGITAL', PAGE_W - MARGIN_X, 0.44, { align: 'right' });

    doc.setFont('times', 'bold');
    doc.setFontSize(34);
    setTextRgb(doc, RGB.white);
    doc.text('SMARTER.POKER', MARGIN_X, 1.12);

    setFill(doc, RGB.teal);
    doc.roundedRect(MARGIN_X, 1.24, 1.65, 0.28, 0.04, 0.04, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    setTextRgb(doc, RGB.obsidian);
    doc.text('MAGAZINE', MARGIN_X + 0.825, 1.43, { align: 'center' });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8.5);
    setTextRgb(doc, RGB.slateMuted);
    doc.text(toPdfSafeText(MAGAZINE_TAGLINE), MARGIN_X + 1.8, 1.43);

    // Cover callouts
    const rawLines =
        Array.isArray(page?.meta?.coverLines) && page.meta.coverLines.length > 0
            ? page.meta.coverLines
            : Array.isArray(issueMeta?.coverLines) && issueMeta.coverLines.length > 0
              ? issueMeta.coverLines
              : [
                    'Champions Board: The Month\'s Title Winners',
                    'NLH, ICM & PLO5 Solver Strategy Columns',
                    'Kings Club 25450: The Month\'s Biggest Prize Pools',
                ];

    let calloutY = 2.35;
    rawLines.slice(0, 3).forEach((line, idx) => {
        setFill(doc, RGB.obsidian);
        setStroke(doc, idx === 0 ? RGB.teal : RGB.blue);
        doc.setLineWidth(0.015);
        doc.roundedRect(MARGIN_X, calloutY, 4.85, 0.62, 0.05, 0.05, 'FD');

        setFill(doc, idx === 0 ? RGB.teal : RGB.blue);
        doc.rect(MARGIN_X, calloutY, 0.07, 0.62, 'F');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.2);
        setTextRgb(doc, idx === 0 ? RGB.teal : RGB.blue);
        const kicker = idx === 0 ? 'INSIDE THIS ISSUE' : idx === 1 ? 'THE STRATEGY LAB' : 'CLUB ARENA SPOTLIGHT';
        doc.text(kicker, MARGIN_X + 0.16, calloutY + 0.21);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9.8);
        setTextRgb(doc, RGB.white);
        drawWrappedLines(doc, line, MARGIN_X + 0.16, calloutY + 0.42, 4.55, 0.15, 2);
        calloutY += 0.76;
    });

    // Cover headline & QR dock
    setFill(doc, RGB.obsidian);
    doc.rect(0, 6.95, PAGE_W, PAGE_H - 6.95, 'F');
    setStroke(doc, RGB.navyBorder);
    doc.setLineWidth(0.012);
    doc.line(MARGIN_X, 7.05, PAGE_W - MARGIN_X, 7.05);

    setFill(doc, RGB.blue);
    doc.roundedRect(MARGIN_X, 7.22, 1.35, 0.24, 0.04, 0.04, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    setTextRgb(doc, RGB.obsidian);
    doc.text('COVER STORY', MARGIN_X + 0.675, 7.38, { align: 'center' });

    const coverHeadline = toPdfSafeText(
        page?.headline || issueMeta?.coverHeadline,
        'Inside The Month In Poker'
    );
    const coverSub = toPdfSafeText(
        issueMeta?.coverSubheadline || page?.subheadline,
        'Major Champions, GTO Solver Labs, POY Standings & Coast-To-Coast Live Series'
    );

    doc.setFont('times', 'bold');
    doc.setFontSize(20);
    setTextRgb(doc, RGB.white);
    const afterHeadY = drawWrappedLines(doc, coverHeadline, MARGIN_X, 7.78, CONTENT_W, 0.3, 3);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    setTextRgb(doc, RGB.slateMuted);
    drawWrappedLines(doc, coverSub, MARGIN_X, afterHeadY + 0.12, CONTENT_W, 0.18, 3);

    const slugUrl = new URL('/hub/magazine', MAGAZINE_SITE_URL);
    const qrTarget = page?.qrUrl || `${slugUrl.href}/${encodeURIComponent(issueMeta?.slug || 'latest')}`;
    drawVectorQrBadge(doc, {
        qrUrl: qrTarget,
        ctaLabel: page?.ctaLabel || 'Read Digital Edition Online At Smarter.Poker',
        x: MARGIN_X,
        y: PAGE_H - 1.32,
        width: CONTENT_W,
        height: 0.84,
        darkSurface: true,
    });
}

/** The sponsor of a sold page (sponsorPlacements.mjs) as printable text, or ''. */
export function pdfSponsorName(page) {
    const s = page?.meta?.sponsor;
    return s && typeof s === 'object' ? toPdfSafeText(s.name) : '';
}

/**
 * A sold back cover: the sponsor's headline, copy and art, labelled as an
 * advertisement, with its QR going to our tracked redirect. None of our own
 * back-cover pillars print on it.
 */
function renderSponsoredBackCoverPdfPage(doc, page, photo = null) {
    const sponsorName = pdfSponsorName(page);
    setFill(doc, RGB.obsidian);
    doc.rect(0, 0, PAGE_W, PAGE_H, 'F');

    setStroke(doc, RGB.teal);
    doc.setLineWidth(0.02);
    doc.roundedRect(0.36, 0.36, PAGE_W - 0.72, PAGE_H - 0.72, 0.1, 0.1, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    setTextRgb(doc, RGB.teal);
    doc.text(`ADVERTISEMENT | SPONSORED BY ${sponsorName.toUpperCase()}`, MARGIN_X + 0.12, 0.92);

    doc.setFont('times', 'bold');
    doc.setFontSize(22);
    setTextRgb(doc, RGB.white);
    let y = drawWrappedLines(doc, toPdfSafeText(page?.headline, sponsorName), MARGIN_X + 0.12, 1.34, CONTENT_W - 0.24, 0.32, 3);

    if (photo) {
        try {
            drawPhotoCover(doc, photo, MARGIN_X + 0.12, y + 0.2, CONTENT_W - 0.24, 4.4);
            y += 4.6;
        } catch {
            // Art that will not decode leaves the sponsor's words on their own.
        }
    }

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(11);
    setTextRgb(doc, RGB.slateMuted);
    for (const para of Array.isArray(page?.paragraphs) ? page.paragraphs : []) {
        y = drawWrappedLines(doc, toPdfSafeText(para), MARGIN_X + 0.12, y + 0.3, CONTENT_W - 0.24, 0.2, 6);
    }

    drawVectorQrBadge(doc, {
        qrUrl: page?.qrUrl,
        ctaLabel: page?.ctaLabel || 'Learn More',
        x: MARGIN_X + 0.12,
        y: PAGE_H - 1.75,
        width: CONTENT_W - 0.24,
        height: 0.86,
        darkSurface: true,
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    setTextRgb(doc, RGB.slateMuted);
    doc.text(`${MAGAZINE_MASTHEAD} | ${toPdfSafeText(MAGAZINE_POSTAL_ADDRESS)}`, PAGE_W / 2, PAGE_H - 0.56, { align: 'center' });
}

function renderBackCoverPdfPage(doc, page, issueMeta) {
    setFill(doc, RGB.obsidian);
    doc.rect(0, 0, PAGE_W, PAGE_H, 'F');

    setStroke(doc, RGB.teal);
    doc.setLineWidth(0.02);
    doc.roundedRect(0.36, 0.36, PAGE_W - 0.72, PAGE_H - 0.72, 0.1, 0.1, 'S');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    setTextRgb(doc, RGB.teal);
    doc.text('THE COMPLETE MODERN POKER ECOSYSTEM', MARGIN_X + 0.12, 0.92);

    doc.setFont('times', 'bold');
    doc.setFontSize(22);
    setTextRgb(doc, RGB.white);
    const headEnd = drawWrappedLines(
        doc,
        toPdfSafeText(page?.headline, 'Every Tool, Live Room & Solver Tree In One Hub'),
        MARGIN_X + 0.12,
        1.34,
        CONTENT_W - 0.24,
        0.32,
        3
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10.2);
    setTextRgb(doc, RGB.slateMuted);
    drawWrappedLines(
        doc,
        toPdfSafeText(
            page?.subheadline,
            'Visit Smarter.Poker On Any Phone, Tablet, Or Desktop To Study GTO Spots, Find Live Games Near You, And Compete Free In Kings Club 25450.'
        ),
        MARGIN_X + 0.12,
        headEnd + 0.14,
        CONTENT_W - 0.24,
        0.18,
        4
    );

    const pillars = [
        { badge: `${MAGAZINE_FREE_TOOL_COUNT} FREE TOOLS`, title: 'Pro Equity, ICM & Push-Fold Calculators', desc: 'Instant Browser Math For Tournaments And Cash Games.' },
        { badge: 'POKER NEAR ME', title: 'Live Cardroom Games & 60-Day Series Radar', desc: 'Verified Tables, Daily Guarantees, And Major Stops.' },
        { badge: 'GTO HAND LAB', title: 'Interactive NLH, ICM & PLO5 Solver Trees', desc: 'Drill Real Championship Spots With EV Diagnostics.' },
        { badge: 'CLUB ID 25450', title: 'Nightly Kings Club Action & Leaderboards', desc: 'Compete In Spins, Heads-Up, And Championship Majors.' },
    ];

    const colW = (CONTENT_W - 0.42) / 2;
    pillars.forEach((box, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const bx = MARGIN_X + 0.12 + col * (colW + 0.18);
        const by = 3.65 + row * 1.65;

        setFill(doc, RGB.navyCard);
        setStroke(doc, RGB.navyBorder);
        doc.setLineWidth(0.012);
        doc.roundedRect(bx, by, colW, 1.45, 0.07, 0.07, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8);
        setTextRgb(doc, idx % 2 === 0 ? RGB.teal : RGB.blue);
        doc.text(box.badge, bx + 0.14, by + 0.28);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(11);
        setTextRgb(doc, RGB.white);
        const tEnd = drawWrappedLines(doc, box.title, bx + 0.14, by + 0.54, colW - 0.28, 0.18, 2);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.8);
        setTextRgb(doc, RGB.slateMuted);
        drawWrappedLines(doc, box.desc, bx + 0.14, tEnd + 0.1, colW - 0.28, 0.15, 3);
    });

    drawVectorQrBadge(doc, {
        qrUrl: page?.qrUrl || buildDefaultUrl('/hub'),
        ctaLabel: page?.ctaLabel || 'Explore Smarter.Poker World Hub',
        x: MARGIN_X + 0.12,
        y: PAGE_H - 1.75,
        width: CONTENT_W - 0.24,
        height: 0.86,
        darkSurface: true,
    });

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    setTextRgb(doc, RGB.slateMuted);
    doc.text(
        `${MAGAZINE_MASTHEAD} | ${toPdfSafeText(MAGAZINE_POSTAL_ADDRESS)}`,
        PAGE_W / 2,
        PAGE_H - 0.56,
        { align: 'center' }
    );
}

function renderTocPdfPage(doc, page, issueMeta) {
    drawInteriorChrome(doc, page, issueMeta, false);
    const isLeft = page?.kind === 'toc_left';

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    setTextRgb(doc, RGB.tealInk);
    doc.text(isLeft ? 'TABLE OF CONTENTS | PART I' : 'TABLE OF CONTENTS | PART II', MARGIN_X, 0.82);

    doc.setFont('times', 'bold');
    doc.setFontSize(18);
    setTextRgb(doc, RGB.obsidian);
    doc.text(
        toPdfSafeText(page?.headline, isLeft ? 'Inside This Month In Smarter.Poker' : 'Departments & The Strategy Lab'),
        MARGIN_X,
        1.12
    );

    const allToc = Array.isArray(issueMeta?.toc) ? issueMeta.toc : [];
    const pageItems =
        Array.isArray(page?.items) && page.items.length > 0
            ? page.items
            : isLeft
              ? allToc.slice(0, Math.ceil(allToc.length / 2))
              : allToc.slice(Math.ceil(allToc.length / 2));

    let y = 1.48;
    for (const entry of pageItems.slice(0, 11)) {
        if (y > PAGE_H - 1.85) break;
        setFill(doc, RGB.paperCard);
        setStroke(doc, RGB.paperBorder);
        doc.setLineWidth(0.008);
        doc.roundedRect(MARGIN_X, y, CONTENT_W, 0.58, 0.04, 0.04, 'FD');

        const pNum = Number(entry?.pageNumber || 1);
        const endNum = Number(entry?.endPageNumber || 0);
        const pageBadge = endNum > pNum ? `P.${pNum}-${endNum}` : `P.${pNum}`;

        setFill(doc, RGB.obsidian);
        doc.roundedRect(MARGIN_X + 0.08, y + 0.11, 0.74, 0.36, 0.04, 0.04, 'F');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        setTextRgb(doc, RGB.teal);
        doc.text(pageBadge, MARGIN_X + 0.45, y + 0.33, { align: 'center' });

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        setTextRgb(doc, RGB.obsidian);
        doc.text(
            toPdfSafeText(entry?.title || entry?.headline, 'Monthly Feature').slice(0, 78),
            MARGIN_X + 0.94,
            y + 0.25
        );

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.2);
        setTextRgb(doc, RGB.slateBody);
        doc.text(
            toPdfSafeText(entry?.subtitle || entry?.subheadline || entry?.groupLabel, '').slice(0, 96),
            MARGIN_X + 0.94,
            y + 0.44
        );
        y += 0.66;
    }

    drawVectorQrBadge(doc, {
        qrUrl: page?.qrUrl || buildDefaultUrl('/hub/magazine'),
        ctaLabel: page?.ctaLabel || 'Jump Directly To Any Story Online',
    });
}

function renderStandingsPdfPage(doc, page, issueMeta) {
    drawInteriorChrome(doc, page, issueMeta, false);
    const isKingsClub = page?.kind === 'kings_club_champions';

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    setTextRgb(doc, RGB.tealInk);
    doc.text(
        isKingsClub
            ? 'CLUB ARENA | KINGS CLUB ID 25450 RESULTS'
            : toPdfSafeText(page?.kicker, 'Player Of The Year').toUpperCase(),
        MARGIN_X,
        0.82
    );

    doc.setFont('times', 'bold');
    doc.setFontSize(17);
    setTextRgb(doc, RGB.obsidian);
    const hEnd = drawWrappedLines(
        doc,
        toPdfSafeText(page?.headline, isKingsClub ? 'Kings Club 25450 Results' : 'Player Of The Year Standings'),
        MARGIN_X,
        1.1,
        CONTENT_W,
        0.25,
        2
    );

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    setTextRgb(doc, RGB.slateBody);
    const subEnd = drawWrappedLines(doc, toPdfSafeText(page?.subheadline), MARGIN_X, hEnd + 0.04, CONTENT_W, 0.15, 2);

    const rows = Array.isArray(page?.standings) ? page.standings.slice(0, 13) : [];
    let y = subEnd + 0.14;

    // Table header
    setFill(doc, RGB.obsidian);
    doc.rect(MARGIN_X, y, CONTENT_W, 0.3, 'F');
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    setTextRgb(doc, RGB.teal);
    doc.text('RANK', MARGIN_X + 0.1, y + 0.2);
    // A page's own labels win, so a money list or champions board is never
    // printed as points (MAG LAW 26).
    const labels = page?.standingsLabels && typeof page.standingsLabels === 'object' ? page.standingsLabels : {};
    doc.text(isKingsClub ? 'CHAMPIONSHIP EVENT' : toPdfSafeText(labels.player, 'Contender').toUpperCase(), MARGIN_X + 0.72, y + 0.2);
    doc.text(isKingsClub ? 'FORMAT & FIELD' : labels.player ? '' : 'TOUR / CIRCUIT', MARGIN_X + 3.85, y + 0.2);
    doc.text(isKingsClub ? 'PRIZE POOL (CHIPS)' : toPdfSafeText(labels.value, 'POY Points').toUpperCase(), PAGE_W - MARGIN_X - 0.1, y + 0.2, { align: 'right' });
    y += 0.32;

    rows.forEach((row, idx) => {
        if (y > PAGE_H - 1.78) return;
        setFill(doc, idx % 2 === 0 ? RGB.paperCard : RGB.white);
        setStroke(doc, RGB.paperBorder);
        doc.setLineWidth(0.006);
        doc.rect(MARGIN_X, y, CONTENT_W, 0.44, 'FD');

        const rank = Number(row?.rank || idx + 1);
        const primaryName = isKingsClub
            ? toPdfSafeText(String(row?.name || row?.headline || 'Kings Club Event').replace(/\$/g, ''))
            : toPdfSafeText(row?.playerName || row?.name || `Contender #${rank}`);
        const detail = isKingsClub
            ? toPdfSafeText(String(row?.eventDetail || row?.gameType || 'NLH').replace(/\$/g, ''))
            : toPdfSafeText(row?.detail || row?.tour || '');
        const metric = isKingsClub
            ? formatSafePdfChips(row)
            : Number.isFinite(Number(row?.points)) && String(row?.points ?? '').trim() !== ''
              ? `${Number(row.points).toLocaleString('en-US')} Pts`
              : toPdfSafeText(row?.points || '');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.8);
        setTextRgb(doc, RGB.blueInk);
        doc.text(`#${rank}`, MARGIN_X + 0.1, y + 0.27);

        setTextRgb(doc, RGB.obsidian);
        doc.text(primaryName.slice(0, 42), MARGIN_X + 0.72, y + 0.27);

        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8);
        setTextRgb(doc, RGB.slateBody);
        doc.text(detail.slice(0, 38), MARGIN_X + 3.85, y + 0.27);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.8);
        setTextRgb(doc, RGB.tealInk);
        doc.text(metric, PAGE_W - MARGIN_X - 0.1, y + 0.27, { align: 'right' });

        y += 0.44;
    });

    // Player stories print only from the manifest's own granted stories, whole
    // or not at all (a story is never cut off).
    for (const story of magazinePlayerStoriesForPage(page, issueMeta?.playerStories)) {
        y = drawPlayerStoryPdfBox(doc, story, y + 0.14);
    }

    drawVectorQrBadge(doc, {
        qrUrl: page?.qrUrl || buildDefaultUrl(isKingsClub ? '/hub/club-arena/?join=25450' : '/hub/news'),
        ctaLabel: page?.ctaLabel || (isKingsClub ? 'Take A Seat In Kings Club 25450' : 'View Live POY Leaderboard'),
    });
}

/**
 * A player story box: the label, the headline and the exact sentences the
 * player agreed to. Drawn only when the whole box fits above the page QR
 * badge; returns the next y (unchanged when nothing was drawn).
 */
function drawPlayerStoryPdfBox(doc, story, y) {
    const innerW = CONTENT_W - 0.32;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.4);
    const headLines = doc.splitTextToSize(toPdfSafeText(story?.headline), innerW);
    doc.setFont('times', 'normal');
    doc.setFontSize(9.4);
    const body = (Array.isArray(story?.body) ? story.body : []).map((p) => toPdfSafeText(p)).filter(Boolean);
    const bodyLines = body.map((p) => doc.splitTextToSize(p, innerW));
    const headCount = Array.isArray(headLines) ? headLines.length : 1;
    const bodyCount = bodyLines.reduce((n, l) => n + (Array.isArray(l) ? l.length : 1), 0);
    if (!body.length || headCount > 3) return y;
    const h = 0.34 + headCount * 0.17 + 0.06 + bodyCount * 0.155 + 0.12;
    if (y + h > PAGE_H - 1.46) return y;

    setFill(doc, RGB.paperSubtle);
    setStroke(doc, RGB.tealInk);
    doc.setLineWidth(0.012);
    doc.roundedRect(MARGIN_X, y, CONTENT_W, h, 0.05, 0.05, 'FD');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    setTextRgb(doc, RGB.tealInk);
    doc.text(toPdfSafeText(story?.label, 'Player Story').toUpperCase(), MARGIN_X + 0.16, y + 0.24);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.4);
    setTextRgb(doc, RGB.obsidian);
    let ty = y + 0.43;
    for (const line of Array.isArray(headLines) ? headLines : [headLines]) {
        doc.text(String(line), MARGIN_X + 0.16, ty);
        ty += 0.17;
    }
    doc.setFont('times', 'normal');
    doc.setFontSize(9.4);
    setTextRgb(doc, RGB.slateBody);
    ty += 0.04;
    for (const lines of bodyLines) {
        for (const line of Array.isArray(lines) ? lines : [lines]) {
            doc.text(String(line), MARGIN_X + 0.16, ty);
            ty += 0.155;
        }
    }
    return y + h;
}

function renderStrategyColumnPdfPage(doc, page, issueMeta) {
    drawInteriorChrome(doc, page, issueMeta, false);
    const spot = page?.spot && typeof page.spot === 'object' ? page.spot : {};
    const spreadHalf = String(page?.meta?.spreadHalf || 'setup');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    setTextRgb(doc, RGB.tealInk);
    doc.text(
        `THE STRATEGY LAB | ${spreadHalf === 'verdict' ? 'SOLVER VERDICT & EV BREAKDOWN' : 'TABLE SETUP & DECISION TREE'}`,
        MARGIN_X,
        0.82
    );

    doc.setFont('times', 'bold');
    doc.setFontSize(17);
    setTextRgb(doc, RGB.obsidian);
    const hEnd = drawWrappedLines(
        doc,
        toPdfSafeText(page?.headline || spot?.title, 'GTO Solver Spot Analysis'),
        MARGIN_X,
        1.1,
        CONTENT_W,
        0.25,
        2
    );

    // Spot summary box
    setFill(doc, RGB.navyDark);
    setStroke(doc, RGB.teal);
    doc.setLineWidth(0.012);
    doc.roundedRect(MARGIN_X, hEnd + 0.08, CONTENT_W, 1.55, 0.06, 0.06, 'FD');

    const heroCards = Array.isArray(spot.heroCards) && spot.heroCards.length ? spot.heroCards.join(' ') : 'Ah Kd';
    const boardCards = Array.isArray(spot.boardCards) && spot.boardCards.length ? spot.boardCards.join(' ') : 'Ks 9h 4d 2c';

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    setTextRgb(doc, RGB.teal);
    doc.text(`HERO HAND: ${toPdfSafeText(heroCards)}    |    BOARD: ${toPdfSafeText(boardCards)}`, MARGIN_X + 0.14, hEnd + 0.34);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.2);
    setTextRgb(doc, RGB.white);
    drawWrappedLines(
        doc,
        toPdfSafeText(spot.situation || page?.subheadline, 'Analyze stack-to-pot geometry and range advantage before committing chips.'),
        MARGIN_X + 0.14,
        hEnd + 0.58,
        CONTENT_W - 0.28,
        0.16,
        3
    );

    if (spreadHalf === 'verdict') {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        setTextRgb(doc, RGB.blue);
        doc.text(
            `${toPdfSafeText(spot.verdictLabel, 'Solver Line').toUpperCase()} (${toPdfSafeText(spot.correctKey, 'A')}): ${toPdfSafeText(spot.solverFrequency, `Option ${toPdfSafeText(spot.correctKey, 'A')}`)}`,
            MARGIN_X + 0.14,
            hEnd + 1.24
        );
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(8.5);
        setTextRgb(doc, RGB.slateMuted);
        drawWrappedLines(doc, toPdfSafeText(spot.writeup?.analysis?.[0] || spot.evSummary), MARGIN_X + 0.14, hEnd + 1.44, CONTENT_W - 0.28, 0.14, 1);
    } else if (Array.isArray(spot.options) && spot.options.length > 0) {
        const optLine = spot.options
            .slice(0, 3)
            .map((o) => `[${toPdfSafeText(o.key)}] ${toPdfSafeText(o.label)}`)
            .join('   ');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.5);
        setTextRgb(doc, RGB.blue);
        drawWrappedLines(doc, optLine, MARGIN_X + 0.14, hEnd + 1.28, CONTENT_W - 0.28, 0.15, 2);
    }

    let y = hEnd + 1.85;
    const paragraphs = Array.isArray(page?.paragraphs) ? page.paragraphs : [];
    doc.setFont('times', 'normal');
    doc.setFontSize(10.5);
    setTextRgb(doc, RGB.slateInk);
    for (const para of paragraphs.slice(0, 5)) {
        if (y > PAGE_H - 1.85) break;
        y = drawWrappedLines(doc, para, MARGIN_X, y, CONTENT_W, 0.19, 6) + 0.14;
    }

    drawVectorQrBadge(doc, {
        qrUrl: page?.qrUrl || spot?.handLabUrl || buildDefaultUrl('/hub/training/hand-lab'),
        ctaLabel: page?.ctaLabel || 'Drill This Solver Tree In GTO Hand Lab',
    });
}

function renderQuizPdfPage(doc, page, issueMeta) {
    drawInteriorChrome(doc, page, issueMeta, false);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    setTextRgb(doc, RGB.tealInk);
    doc.text('THE TEST | MONTHLY POKER IQ CHALLENGE', MARGIN_X, 0.82);

    doc.setFont('times', 'bold');
    doc.setFontSize(17);
    setTextRgb(doc, RGB.obsidian);
    doc.text(toPdfSafeText(page?.headline, 'Test Your Championship Poker IQ'), MARGIN_X, 1.1);

    const questions = Array.isArray(page?.items) ? page.items.slice(0, 2) : [];
    let y = 1.42;
    const answerSummaries = [];

    questions.forEach((q, idx) => {
        const qNum = q?.number || idx + 1;
        setFill(doc, RGB.paperCard);
        setStroke(doc, RGB.paperBorder);
        doc.setLineWidth(0.01);
        doc.roundedRect(MARGIN_X, y, CONTENT_W, 3.15, 0.06, 0.06, 'FD');

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        setTextRgb(doc, RGB.blueInk);
        doc.text(`QUESTION #${qNum}`, MARGIN_X + 0.14, y + 0.28);

        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10.2);
        setTextRgb(doc, RGB.obsidian);
        let qY = drawWrappedLines(
            doc,
            toPdfSafeText(q?.question || q?.headline, 'Select the highest-EV play in this tournament spot.'),
            MARGIN_X + 0.14,
            y + 0.52,
            CONTENT_W - 0.28,
            0.18,
            4
        );

        qY += 0.1;
        const opts = Array.isArray(q?.options) ? q.options.slice(0, 4) : [];
        opts.forEach((opt, oIdx) => {
            const key = toPdfSafeText(opt?.key || String.fromCharCode(65 + oIdx));
            const label = toPdfSafeText(typeof opt === 'string' ? opt : opt?.label || '');
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(9.2);
            setTextRgb(doc, RGB.slateInk);
            qY = drawWrappedLines(doc, `${key}) ${label}`, MARGIN_X + 0.22, qY, CONTENT_W - 0.44, 0.17, 2) + 0.06;
        });

        answerSummaries.push(
            `Q${qNum}: ${toPdfSafeText(q?.correctKey || 'A')} (${toPdfSafeText(q?.explanation || '').slice(0, 90)})`
        );
        y += 3.35;
    });

    if (answerSummaries.length > 0 && y < PAGE_H - 1.65) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(7.8);
        setTextRgb(doc, RGB.slateBody);
        doc.text(`ANSWER KEY: ${answerSummaries.join('  |  ').slice(0, 128)}`, MARGIN_X, PAGE_H - 1.52);
    }

    drawVectorQrBadge(doc, {
        qrUrl: page?.qrUrl || buildDefaultUrl('/hub/trivia'),
        ctaLabel: page?.ctaLabel || 'Play Daily Poker Trivia & Win Free Diamonds',
    });
}

/**
 * Feature Spotlight. The intro page sets the app screenshot in a phone frame
 * beside what the feature does and its facts; the how-to page is the four
 * numbered steps (the shared list renderer prints those).
 */
function renderFeatureSpotlightIntroPdfPage(doc, page, issueMeta, screenshot = null) {
    drawInteriorChrome(doc, page, issueMeta, false);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    setTextRgb(doc, RGB.tealInk);
    doc.text(toPdfSafeText(page?.kicker, 'Feature Spotlight').toUpperCase(), MARGIN_X, 0.82);

    doc.setFont('times', 'bold');
    doc.setFontSize(18);
    setTextRgb(doc, RGB.obsidian);
    let y = drawWrappedLines(doc, toPdfSafeText(page?.headline, MAGAZINE_MASTHEAD), MARGIN_X, 1.12, CONTENT_W, 0.26, 3);

    if (page?.subheadline) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.8);
        setTextRgb(doc, RGB.slateBody);
        y = drawWrappedLines(doc, page.subheadline, MARGIN_X, y + 0.06, CONTENT_W, 0.17, 3);
    }
    y += 0.24;

    const phoneW = 2.45;
    let copyX = MARGIN_X;
    let copyW = CONTENT_W;
    if (screenshot && screenshot.width > 0 && screenshot.height > 0) {
        const pad = 0.07;
        const imgW = phoneW - pad * 2;
        const imgH = Math.min(imgW * (screenshot.height / screenshot.width), 4.6);
        setFill(doc, RGB.navyDark);
        doc.roundedRect(MARGIN_X, y, phoneW, imgH + pad * 2, 0.2, 0.2, 'F');
        try {
            drawPhotoCover(doc, screenshot, MARGIN_X + pad, y + pad, imgW, imgH);
        } catch {
            // A screenshot that will not decode leaves an empty frame, never a broken page.
        }
        const caption = toPdfSafeText(page?.imageCaption);
        if (caption) {
            doc.setFont('helvetica', 'italic');
            doc.setFontSize(7.2);
            setTextRgb(doc, RGB.slateBody);
            drawWrappedLines(doc, caption, MARGIN_X, y + imgH + pad * 2 + 0.16, phoneW, 0.12, 3);
        }
        copyX = MARGIN_X + phoneW + 0.3;
        copyW = CONTENT_W - phoneW - 0.3;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    setTextRgb(doc, RGB.blueInk);
    doc.text('WHAT IT DOES', copyX, y + 0.1);
    let cy = y + 0.32;
    doc.setFont('times', 'normal');
    doc.setFontSize(10.6);
    setTextRgb(doc, RGB.slateInk);
    const paragraphs = Array.isArray(page?.paragraphs) ? page.paragraphs : [];
    for (const para of paragraphs.slice(0, 3)) {
        cy = drawWrappedLines(doc, para, copyX, cy, copyW, 0.19, 9) + 0.14;
    }

    const stats = Array.isArray(page?.stats) ? page.stats.slice(0, 3) : [];
    if (stats.length) {
        cy += 0.06;
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        setTextRgb(doc, RGB.blueInk);
        doc.text('AT A GLANCE', copyX, cy);
        cy += 0.12;
        for (const stat of stats) {
            setFill(doc, RGB.paperCard);
            setStroke(doc, RGB.paperBorder);
            doc.setLineWidth(0.008);
            doc.roundedRect(copyX, cy, copyW, 0.62, 0.05, 0.05, 'FD');
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(15);
            setTextRgb(doc, RGB.tealInk);
            doc.text(toPdfSafeText(stat?.value), copyX + 0.14, cy + 0.32);
            doc.setFont('helvetica', 'normal');
            doc.setFontSize(8.2);
            setTextRgb(doc, RGB.slateBody);
            drawWrappedLines(doc, toPdfSafeText(stat?.label), copyX + 0.14, cy + 0.5, copyW - 0.28, 0.12, 1);
            cy += 0.72;
        }
    }

    drawVectorQrBadge(doc, {
        qrUrl: page?.qrUrl || buildDefaultUrl(String(page?.ctaUrl || '/hub')),
        ctaLabel: page?.ctaLabel || 'Open It On Smarter.Poker',
    });
}

/**
 * Hand Of The Month. A hypothetical spot (setup, the action street by street,
 * the question and its options) on the left page, and its answer (verdict,
 * reasoning, key numbers) on the right. Print has no reveal, so the spot page
 * points at the answer page instead.
 */
function renderHandOfTheMonthPdfPage(doc, page, issueMeta) {
    drawInteriorChrome(doc, page, issueMeta, false);
    const hand = page?.meta?.hand && typeof page.meta.hand === 'object' ? page.meta.hand : {};
    const isAnswer = String(page?.meta?.spreadHalf || '') === 'answer';
    const label = toPdfSafeText(page?.kicker, 'Hypothetical Hand').toUpperCase();

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    setTextRgb(doc, RGB.tealInk);
    doc.text(`${label} | ${isAnswer ? 'THE ANSWER' : 'WHAT WOULD YOU DO?'}`, MARGIN_X, 0.82);

    doc.setFont('times', 'bold');
    doc.setFontSize(17);
    setTextRgb(doc, RGB.obsidian);
    let y = drawWrappedLines(doc, toPdfSafeText(page?.headline, 'Hand Of The Month'), MARGIN_X, 1.1, CONTENT_W, 0.25, 2);

    doc.setFont('helvetica', 'italic');
    doc.setFontSize(8.6);
    setTextRgb(doc, RGB.slateBody);
    y = drawWrappedLines(doc, toPdfSafeText(page?.subheadline), MARGIN_X, y + 0.06, CONTENT_W, 0.15, 2) + 0.1;

    if (!isAnswer) {
        const heroCards = Array.isArray(hand.heroCards) ? hand.heroCards.join(' ') : '';
        setFill(doc, RGB.navyDark);
        setStroke(doc, RGB.teal);
        doc.setLineWidth(0.012);
        doc.roundedRect(MARGIN_X, y, CONTENT_W, 0.42, 0.06, 0.06, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(9);
        setTextRgb(doc, RGB.teal);
        const facts = [
            heroCards ? `HERO: ${toPdfSafeText(heroCards)}` : '',
            hand.heroSeat ? `SEAT: ${toPdfSafeText(hand.heroSeat)}` : '',
            hand.effectiveStackBb ? `STACKS: ${toPdfSafeText(String(hand.effectiveStackBb))} BB` : '',
        ].filter(Boolean);
        doc.text(facts.join('    |    '), MARGIN_X + 0.14, y + 0.27);
        y += 0.6;

        doc.setFont('times', 'normal');
        doc.setFontSize(10.4);
        setTextRgb(doc, RGB.slateInk);
        y = drawWrappedLines(doc, toPdfSafeText(hand.setup || page?.paragraphs?.[0]), MARGIN_X, y, CONTENT_W, 0.18, 4) + 0.12;

        const streets = Array.isArray(hand.streets) ? hand.streets : [];
        for (const street of streets.slice(0, 4)) {
            if (y > PAGE_H - 3.2) break;
            const board = Array.isArray(street?.board) && street.board.length ? ` ${street.board.join(' ')}` : '';
            const pot = street?.potBb ? ` (pot ${street.potBb} BB)` : '';
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(8.6);
            setTextRgb(doc, RGB.tealInk);
            doc.text(toPdfSafeText(`${String(street?.street || '').toUpperCase()}${board}${pot}`), MARGIN_X, y);
            doc.setFont('times', 'normal');
            doc.setFontSize(10);
            setTextRgb(doc, RGB.slateInk);
            y = drawWrappedLines(doc, toPdfSafeText(street?.action), MARGIN_X, y + 0.17, CONTENT_W, 0.17, 3) + 0.1;
        }

        setFill(doc, RGB.paperCard);
        setStroke(doc, RGB.paperBorder);
        doc.setLineWidth(0.01);
        const boxTop = y + 0.04;
        doc.roundedRect(MARGIN_X, boxTop, CONTENT_W, 1.5, 0.06, 0.06, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        setTextRgb(doc, RGB.obsidian);
        let qY = drawWrappedLines(doc, toPdfSafeText(hand.question, 'What is your play?'), MARGIN_X + 0.14, boxTop + 0.28, CONTENT_W - 0.28, 0.17, 2) + 0.06;
        const opts = Array.isArray(hand.options) ? hand.options.slice(0, 4) : [];
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.2);
        setTextRgb(doc, RGB.slateInk);
        for (const opt of opts) {
            qY = drawWrappedLines(doc, `${toPdfSafeText(opt?.key)}) ${toPdfSafeText(opt?.label)}`, MARGIN_X + 0.22, qY, CONTENT_W - 0.44, 0.16, 1) + 0.04;
        }
        const answerPage = Number(page?.pageNumber) > 0 ? Number(page.pageNumber) + 1 : null;
        if (answerPage) {
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(8.2);
            setTextRgb(doc, RGB.blueInk);
            doc.text(`Decide, then turn to page ${answerPage} for the answer.`, MARGIN_X + 0.14, boxTop + 1.38);
        }
    } else {
        setFill(doc, RGB.navyDark);
        setStroke(doc, RGB.teal);
        doc.setLineWidth(0.012);
        doc.roundedRect(MARGIN_X, y, CONTENT_W, 0.78, 0.06, 0.06, 'FD');
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10.4);
        setTextRgb(doc, RGB.white);
        drawWrappedLines(doc, toPdfSafeText(hand.verdict), MARGIN_X + 0.14, y + 0.3, CONTENT_W - 0.28, 0.18, 3);
        y += 0.98;

        const reasoning = Array.isArray(hand.reasoning) && hand.reasoning.length ? hand.reasoning : page?.paragraphs || [];
        doc.setFont('times', 'normal');
        setTextRgb(doc, RGB.slateInk);
        const fitted = drawBodyParagraphsToFit(doc, reasoning, y, 0.75);
        y = fitted.y;

        const numbers = Array.isArray(hand.keyNumbers) ? hand.keyNumbers.slice(0, 3) : [];
        if (numbers.length && y < BODY_BOTTOM_LIMIT) {
            const colW = CONTENT_W / numbers.length;
            numbers.forEach((n, i) => {
                const x = MARGIN_X + i * colW;
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(15);
                setTextRgb(doc, RGB.blueInk);
                doc.text(toPdfSafeText(n?.value), x, y + 0.26);
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(7.6);
                setTextRgb(doc, RGB.slateBody);
                drawWrappedLines(doc, toPdfSafeText(n?.label), x, y + 0.44, colW - 0.1, 0.12, 2);
            });
        }
    }

    drawVectorQrBadge(doc, {
        qrUrl: page?.qrUrl || buildDefaultUrl('/hub/training'),
        ctaLabel: page?.ctaLabel || 'Train Spots Like This In Smarter.Poker Training',
    });
}

const BODY_FONT_STEPS = [10.8, 10.2, 9.6, 9.0, 8.6];
const BODY_BOTTOM_LIMIT = PAGE_H - 2.15;

/** Cuts text back to its last whole sentence that fits in maxLines, or '' if none does. */
export function lastWholeSentencesThatFit(doc, text, maxWidth, maxLines) {
    const sentences = String(text || '').match(/[\s\S]*?[.!?]+["')\]]*(?=\s|$)\s*/g) || [];
    let kept = '';
    for (const sentence of sentences) {
        const candidate = `${kept}${sentence}`.trim();
        if (doc.splitTextToSize(candidate, maxWidth).length > maxLines) break;
        kept = `${candidate} `;
    }
    return kept.trim();
}

/**
 * Lays the body paragraphs into the space left on the page. It steps the type
 * size down until every paragraph fits; at the smallest size it ends on the
 * last whole sentence that fits, never mid-sentence. Returns the new y and
 * whether every paragraph was printed whole.
 */
function drawBodyParagraphsToFit(doc, paragraphs, y, reserveIn = 0) {
    const clean = paragraphs.map((para) => toPdfSafeText(para)).filter(Boolean);
    const room = BODY_BOTTOM_LIMIT - y;
    const measure = (size) => {
        doc.setFontSize(size);
        const lh = size * 0.0185;
        let total = 0;
        for (const para of clean) total += doc.splitTextToSize(para, CONTENT_W).length * lh + 0.18;
        return { lh, total };
    };
    let chosen = null;
    for (const reserve of [reserveIn, 0]) {
        for (const size of BODY_FONT_STEPS) {
            const { lh, total } = measure(size);
            if (total <= room - reserve) {
                chosen = { size, lh };
                break;
            }
        }
        if (chosen) break;
    }
    const size = chosen ? chosen.size : BODY_FONT_STEPS[BODY_FONT_STEPS.length - 1];
    doc.setFontSize(size);
    const lh = size * 0.0185;
    let complete = true;
    for (const para of clean) {
        const lines = doc.splitTextToSize(para, CONTENT_W);
        const linesLeft = Math.floor((BODY_BOTTOM_LIMIT - (y + 0.06)) / lh);
        if (lines.length <= linesLeft) {
            y = drawWrappedLines(doc, para, MARGIN_X, y + 0.06, CONTENT_W, lh, lines.length) + 0.12;
            continue;
        }
        complete = false;
        const partial = linesLeft > 0 ? lastWholeSentencesThatFit(doc, para, CONTENT_W, linesLeft) : '';
        if (partial) {
            y = drawWrappedLines(doc, partial, MARGIN_X, y + 0.06, CONTENT_W, lh, linesLeft) + 0.12;
        }
        break;
    }
    return { y, complete };
}

/** A photo band with its caption and credit under it. Returns the y below it. */
function drawPagePhotoBand(doc, page, photo, y, heightIn, darkPage) {
    const drawn = drawPhotoCover(doc, photo, MARGIN_X, y, CONTENT_W, heightIn);
    let below = y + heightIn;
    // House art in place of a photo carries no caption or outlet credit.
    if (drawn === 'art') return below + 0.08;
    const caption = toPdfSafeText(page?.imageCaption);
    const credit = toPdfSafeText(page?.imageCredit);
    const line = [caption, credit ? `Photo: ${credit}` : ''].filter(Boolean).join(' ');
    if (line) {
        doc.setFont('helvetica', 'italic');
        doc.setFontSize(7.4);
        setTextRgb(doc, darkPage ? RGB.slateMuted : RGB.slateBody);
        below = drawWrappedLines(doc, line, MARGIN_X, below + 0.16, CONTENT_W, 0.13, 2);
    }
    return below + 0.08;
}

function renderItemsOrFeaturePdfPage(doc, page, issueMeta, photo = null) {
    const kind = String(page?.kind || '');
    const isDarkSpread =
        kind === 'house_promo_spread' ||
        kind === 'capture_the_moment_left' ||
        kind === 'capture_the_moment_right';

    drawInteriorChrome(doc, page, issueMeta, isDarkSpread);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    setTextRgb(doc, isDarkSpread ? RGB.teal : RGB.tealInk);
    const sponsorName = pdfSponsorName(page);
    const sectionLabel = sponsorName
        ? 'Advertisement'
        : (kind === 'feature_spotlight' || kind === 'new_on_smarter_poker') && page?.kicker
          ? page.kicker
          : (kind === 'cover_feature' || kind === 'secondary_feature') && page?.kicker
            ? `${page?.department || 'Features'} • ${page.kicker}`
            : page?.department;
    doc.text(toPdfSafeText(sectionLabel, MAGAZINE_MASTHEAD).toUpperCase(), MARGIN_X, 0.82);

    doc.setFont('times', 'bold');
    doc.setFontSize(18);
    setTextRgb(doc, isDarkSpread ? RGB.white : RGB.obsidian);
    let y = drawWrappedLines(
        doc,
        toPdfSafeText(page?.headline, MAGAZINE_MASTHEAD),
        MARGIN_X,
        1.12,
        CONTENT_W,
        0.26,
        3
    );

    if (page?.subheadline) {
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.8);
        setTextRgb(doc, isDarkSpread ? RGB.slateMuted : RGB.slateBody);
        y = drawWrappedLines(doc, page.subheadline, MARGIN_X, y + 0.06, CONTENT_W, 0.17, 3);
    }

    if (sponsorName) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        setTextRgb(doc, isDarkSpread ? RGB.blue : RGB.blueInk);
        doc.text(`SPONSORED BY ${sponsorName.toUpperCase()}`, MARGIN_X, y + 0.14);
        y += 0.24;
    } else if (page?.byline) {
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(8.2);
        setTextRgb(doc, isDarkSpread ? RGB.blue : RGB.blueInk);
        doc.text(`BY ${toPdfSafeText(page.byline).toUpperCase()}`, MARGIN_X, y + 0.14);
        y += 0.24;
    } else {
        y += 0.14;
    }

    const items = Array.isArray(page?.items) ? page.items : [];
    const paragraphs = Array.isArray(page?.paragraphs) ? page.paragraphs : [];
    const stats = Array.isArray(page?.stats) ? page.stats : [];

    if (photo) {
        const isMoment = kind === 'capture_the_moment_left' || kind === 'capture_the_moment_right';
        const isList = items.length > 0 && paragraphs.length === 0;
        const bandH = isMoment ? 5.2 : isList ? 2.1 : 2.7;
        try {
            y = drawPagePhotoBand(doc, page, photo, y + 0.04, bandH, isDarkSpread);
        } catch {
            // A photo that will not decode leaves the text page as it was.
        }
    }

    if (items.length > 0 && paragraphs.length === 0) {
        const featureLinks = isMagazineFeatureLinkKind(kind);
        for (const item of items.slice(0, 6)) {
            if (y > PAGE_H - 1.95) break;
            setFill(doc, isDarkSpread ? RGB.navyCard : RGB.paperCard);
            setStroke(doc, isDarkSpread ? RGB.navyBorder : RGB.paperBorder);
            doc.setLineWidth(0.008);
            doc.roundedRect(MARGIN_X, y, CONTENT_W, 1.02, 0.05, 0.05, 'FD');

            // A New On Smarter.Poker entry prints its own QR code (0.62 in, never
            // under 0.6 in) at the right of its card, with its short address under
            // the text. Only a player page on smarter.poker gets one.
            const itemQr = featureLinks ? magazineFeatureItemQrUrl(item) : '';
            const textW = itemQr ? CONTENT_W - 0.24 - MAGAZINE_ITEM_QR_IN - 0.14 : CONTENT_W - 0.24;
            if (itemQr) {
                drawVectorQrSquare(doc, itemQr, MARGIN_X + CONTENT_W - 0.12 - MAGAZINE_ITEM_QR_IN, y + 0.2, MAGAZINE_ITEM_QR_IN);
            }

            const badge = toPdfSafeText(
                item?.category || item?.badge || item?.dates || [item?.city, item?.state].filter(Boolean).join(', ')
            );
            if (badge) {
                doc.setFont('helvetica', 'bold');
                doc.setFontSize(7.5);
                setTextRgb(doc, isDarkSpread ? RGB.teal : RGB.blueInk);
                doc.text(badge.toUpperCase().slice(0, 68), MARGIN_X + 0.12, y + 0.22);
            }

            doc.setFont('helvetica', 'bold');
            doc.setFontSize(10.4);
            setTextRgb(doc, isDarkSpread ? RGB.white : RGB.obsidian);
            const itemTitle = toPdfSafeText(
                item?.headline || item?.title || item?.venueName || item?.name,
                'Smarter.Poker Highlight'
            );
            const tEnd = drawWrappedLines(doc, itemTitle, MARGIN_X + 0.12, y + 0.43, textW, 0.17, 2);

            const bodyCopy = toPdfSafeText(
                item?.summary || item?.description || item?.subheadline || item?.prizePoolLabel || ''
            );
            if (bodyCopy) {
                doc.setFont('helvetica', 'normal');
                doc.setFontSize(8.6);
                setTextRgb(doc, isDarkSpread ? RGB.slateMuted : RGB.slateBody);
                // With an address line under it, a two-line title leaves room for one line of copy.
                const bodyLines = itemQr && tEnd > y + 0.62 ? 1 : 2;
                drawWrappedLines(doc, bodyCopy, MARGIN_X + 0.12, tEnd + 0.04, textW, 0.14, bodyLines);
            }
            if (itemQr) {
                doc.setFont('courier', 'normal');
                doc.setFontSize(7.2);
                setTextRgb(doc, isDarkSpread ? RGB.teal : RGB.tealInk);
                doc.text(formatShortPdfPath(itemQr), MARGIN_X + 0.12, y + 0.94);
            }
            y += 1.12;
        }
    } else {
        doc.setFont('times', 'normal');
        setTextRgb(doc, isDarkSpread ? RGB.white : RGB.slateInk);
        // The Reader Hand Of The Month (p. 33 only, picked by an admin with the
        // player's permission) takes the pull quote's place, whole or not at all.
        const readerHand = magazineReaderHandForPage(page, issueMeta?.readerHand);
        const reserve = (readerHand ? 1.95 : page?.pullQuote ? 0.96 : 0) + (stats.length > 0 ? 0.7 : 0);
        const body = drawBodyParagraphsToFit(doc, paragraphs, y, reserve);
        y = body.y;

        if (readerHand) y = drawPlayerStoryPdfBox(doc, readerHand, y + 0.08);

        if (!readerHand && page?.pullQuote && body.complete && y < PAGE_H - 2.35) {
            setFill(doc, isDarkSpread ? RGB.navyCard : RGB.paperSubtle);
            setStroke(doc, isDarkSpread ? RGB.teal : RGB.blueInk);
            doc.setLineWidth(0.014);
            doc.roundedRect(MARGIN_X, y + 0.06, CONTENT_W, 0.78, 0.05, 0.05, 'FD');

            doc.setFont('times', 'bolditalic');
            doc.setFontSize(10.5);
            setTextRgb(doc, isDarkSpread ? RGB.teal : RGB.obsidian);
            drawWrappedLines(doc, `"${toPdfSafeText(page.pullQuote)}"`, MARGIN_X + 0.16, y + 0.34, CONTENT_W - 0.32, 0.18, 3);
            y += 0.96;
        }

        if (stats.length > 0 && body.complete && y < PAGE_H - 2.2) {
            const boxW = (CONTENT_W - 0.24) / 3;
            stats.slice(0, 3).forEach((st, idx) => {
                const bx = MARGIN_X + idx * (boxW + 0.12);
                setFill(doc, isDarkSpread ? RGB.navyCard : RGB.paperCard);
                setStroke(doc, isDarkSpread ? RGB.navyBorder : RGB.paperBorder);
                doc.setLineWidth(0.008);
                doc.roundedRect(bx, y + 0.06, boxW, 0.62, 0.04, 0.04, 'FD');

                doc.setFont('helvetica', 'bold');
                doc.setFontSize(11);
                setTextRgb(doc, isDarkSpread ? RGB.teal : RGB.tealInk);
                doc.text(toPdfSafeText(String(st?.value ?? '').replace(/\$/g, ''), '100%'), bx + 0.1, y + 0.33);

                doc.setFont('helvetica', 'normal');
                doc.setFontSize(7.8);
                setTextRgb(doc, isDarkSpread ? RGB.slateMuted : RGB.slateBody);
                doc.text(toPdfSafeText(st?.label, 'Metric').slice(0, 28), bx + 0.1, y + 0.54);
            });
        }
    }

    drawVectorQrBadge(doc, {
        qrUrl: page?.qrUrl || page?.ctaUrl || buildDefaultUrl('/hub/magazine'),
        ctaLabel: page?.ctaLabel || 'Scan To Open Interactive Feature On Smarter.Poker',
        darkSurface: isDarkSpread,
    });
}

function buildSynthesizedPagesWhenEmpty(normalized) {
    const count = Math.max(4, normalized.pageCount || 48);
    const out = [];
    for (let i = 1; i <= count; i += 1) {
        if (i === 1) {
            out.push({
                pageNumber: 1,
                kind: 'front_cover',
                headline: normalized.coverHeadline,
                subheadline: normalized.coverSubheadline,
                qrUrl: buildDefaultUrl('/hub/magazine'),
            });
        } else if (i === count) {
            out.push({
                pageNumber: count,
                kind: 'back_cover',
                headline: 'Every Tool, Live Room & Solver Tree In One Hub',
                subheadline: MAGAZINE_TAGLINE,
                qrUrl: buildDefaultUrl('/hub'),
            });
        } else {
            out.push({
                pageNumber: i,
                kind: 'cover_feature',
                department: MAGAZINE_MASTHEAD,
                runningHeader: normalized.periodLabel,
                headline: `${normalized.title} - Page ${i}`,
                subheadline: normalized.coverSubheadline,
                paragraphs: [
                    normalized.editorNote ||
                        'Smarter.Poker Magazine delivers monthly GTO strategy, Top 25 POY standings, Kings Club 25450 champions, and verified live cardroom schedules.',
                ],
                qrUrl: buildDefaultUrl('/hub/magazine'),
            });
        }
    }
    return out;
}

/**
 * Opens a press page: moves the drawing origin to the trim corner and records
 * the PDF TrimBox and BleedBox printers read (in points, from the bottom left).
 */
function beginPressPage(doc, sheetH) {
    const k = 72;
    const info = typeof doc.getCurrentPageInfo === 'function' ? doc.getCurrentPageInfo() : null;
    const ctx = info?.pageContext;
    if (ctx) {
        const o = PRESS_OFFSET_IN * k;
        const b = (PRESS_OFFSET_IN - PRESS_BLEED_IN) * k;
        ctx.trimBox = { bottomLeftX: o, bottomLeftY: o, topRightX: o + PAGE_W * k, topRightY: o + PAGE_H * k };
        ctx.bleedBox = {
            bottomLeftX: b,
            bottomLeftY: b,
            topRightX: b + (PAGE_W + 2 * PRESS_BLEED_IN) * k,
            topRightY: b + (PAGE_H + 2 * PRESS_BLEED_IN) * k,
        };
    }
    void sheetH;
    doc.saveGraphicsState();
    // jsPDF draws from the top of the larger sheet, so the trim sits PRESS_OFFSET_IN
    // right and PRESS_OFFSET_IN down: x + o, and y - o in PDF (bottom-up) space.
    doc.setCurrentTransformationMatrix(new doc.Matrix(1, 0, 0, 1, PRESS_OFFSET_IN * k, -PRESS_OFFSET_IN * k));
}

/**
 * Closes a press page: back to sheet space, then crop marks at the four trim
 * corners (registration black, outside the bleed) and a slug line naming the
 * issue and page for the printer.
 */
function endPressPage(doc, { pageIndex, pageCount, normalized }) {
    doc.restoreGraphicsState();
    const o = PRESS_OFFSET_IN;
    const gap = PRESS_BLEED_IN + 0.03;
    const len = PRESS_SLUG_IN - 0.05;
    doc.setDrawColor(1, 1, 1, 1); // registration: 100% of every ink
    doc.setLineWidth(0.25 / 72);
    const corners = [
        [o, o, -1, -1],
        [o + PAGE_W, o, 1, -1],
        [o, o + PAGE_H, -1, 1],
        [o + PAGE_W, o + PAGE_H, 1, 1],
    ];
    for (const [cx, cy, sx, sy] of corners) {
        doc.line(cx + sx * gap, cy, cx + sx * (gap + len), cy);
        doc.line(cx, cy + sy * gap, cx, cy + sy * (gap + len));
    }
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(5.5);
    doc.setTextColor(0, 0, 0, 1);
    const label = toPdfSafeText(
        `${MAGAZINE_MASTHEAD} ${formatPeriodLabel(normalized?.issuePeriod)} ${magazineIssueLabel(normalized, 'Issue ')} . Page ${pageIndex + 1} Of ${pageCount} . Trim ${PAGE_W} x ${PAGE_H} in . Bleed ${PRESS_BLEED_IN} in`,
        MAGAZINE_MASTHEAD
    );
    doc.text(label, o + 0.6, o + PAGE_H + PRESS_BLEED_IN + 0.12);
}

/**
 * Generates a commercial `8.375in x 10.875in` multi-page PDF Buffer (`%PDF-1.x`)
 * for a compiled `magazine_issues` manifest.
 */
export async function buildMagazineIssuePdfBuffer(
    manifest = {},
    { embedImages = true, fetchImpl = fetch, press = false } = {}
) {
    const normalized = normalizeIssueManifest(manifest);
    const rawPages =
        Array.isArray(normalized.pages) && normalized.pages.length > 0
            ? normalized.pages
            : buildSynthesizedPagesWhenEmpty(normalized);
    const pages =
        rawPages.length >= 4 && rawPages.length % 4 === 0
            ? rawPages
            : padPagesToSignature(rawPages);

    let coverPhoto = null;
    let pagePhotos = new Map();
    if (embedImages) {
        const coverCandidates = [pages[0]?.masterImageUrl, pages[0]?.imageUrl, normalized.coverImageUrl].filter(Boolean);
        const [photos, ...coverTries] = await Promise.all([
            fetchMagazinePagePhotos(pages.slice(1), fetchImpl),
            ...coverCandidates.map((url) => fetchAllowlistedJpeg(url, fetchImpl)),
        ]);
        pagePhotos = photos;
        coverPhoto = coverTries.find(Boolean) || null;
    }
    // A photo prints once in the issue, on the first page that carries it.
    const printedPhotoUrls = new Set(
        [pages[0]?.masterImageUrl, pages[0]?.imageUrl, normalized.coverImageUrl].filter(Boolean)
    );

    // The press fonts are read before anything is drawn: a missing file stops
    // the press build here, loudly (PRESS_FONTS_MISSING).
    const pressFonts = press ? loadPressFontsBase64() : null;
    const { jsPDF } = await import('jspdf');
    const sheetW = press ? PAGE_W + 2 * PRESS_OFFSET_IN : PAGE_W;
    const sheetH = press ? PAGE_H + 2 * PRESS_OFFSET_IN : PAGE_H;
    const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'in',
        format: [sheetW, sheetH],
        compress: true,
        // Press only: jsPDF otherwise writes all 14 standard (unembedded) font
        // dictionaries into every file, used or not.
        ...(press ? { putOnlyUsedFonts: true } : {}),
    });
    if (press) {
        doc.__smarterPress = true;
        doc.__pressReport = [];
        installPressFonts(doc, pressFonts);
        // Vector colour goes to the printer as CMYK. (Photos stay RGB JPEG; the
        // preflight report says so.)
        for (const fn of ['setFillColor', 'setDrawColor', 'setTextColor']) {
            const raw = doc[fn].bind(doc);
            doc[fn] = (...a) => (a.length === 3 && a.every((n) => typeof n === 'number') ? raw(...rgbToCmyk(...a)) : raw(...a));
        }
        // Fills that touch a trim edge run out to the bleed edge.
        const rawRect = doc.rect.bind(doc);
        doc.rect = (x, y, w, h, style) => {
            if (typeof style === 'string' && /F/i.test(style)) {
                const [nx, ny, nw, nh] = extendBoxToBleed(x, y, w, h);
                return rawRect(nx, ny, nw, nh, style);
            }
            return rawRect(x, y, w, h, style);
        };
    }

    doc.setProperties({
        title: toPdfSafeText(normalized.title, MAGAZINE_MASTHEAD),
        subject: toPdfSafeText(normalized.coverHeadline, MAGAZINE_TAGLINE),
        author: MAGAZINE_MASTHEAD,
        creator: MAGAZINE_MASTHEAD,
    });

    pages.forEach((page, idx) => {
        if (idx > 0) {
            doc.addPage([sheetW, sheetH], 'portrait');
        }
        if (press) {
            beginPressPage(doc, sheetH);
            doc.__pressPage = idx;
        }
        const kind = String(page?.kind || 'cover_feature');
        if (kind === 'front_cover' || idx === 0) {
            // The press cover is a cleared, sharp photo or our own art, never an empty box.
            const pressCover = coverPhoto && pressPhotoCleared(page) ? coverPhoto : PRESS_HOUSE_ART;
            renderFrontCoverPdfPage(doc, page, normalized, press ? pressCover : coverPhoto);
        } else if (kind === 'back_cover' && pdfSponsorName(page)) {
            const photoUrl = pdfPagePhotoUrl(page);
            const photo = photoUrl ? pagePhotos.get(photoUrl) || null : null;
            renderSponsoredBackCoverPdfPage(doc, page, press && photo && !pressPhotoCleared(page) ? PRESS_HOUSE_ART : photo);
        } else if (kind === 'back_cover') {
            renderBackCoverPdfPage(doc, page, normalized);
        } else if (kind === 'toc_left' || kind === 'toc_right') {
            renderTocPdfPage(doc, page, normalized);
        } else if (kind === 'poy_standings' || kind === 'kings_club_champions') {
            renderStandingsPdfPage(doc, page, normalized);
        } else if (kind === 'strategy_nlh' || kind === 'strategy_icm' || kind === 'strategy_plo') {
            renderStrategyColumnPdfPage(doc, page, normalized);
        } else if (kind === 'the_test_quiz') {
            renderQuizPdfPage(doc, page, normalized);
        } else if (kind === 'hand_of_the_month') {
            renderHandOfTheMonthPdfPage(doc, page, normalized);
        } else if (kind === 'feature_spotlight' && pdfSpotlightScreenshotUrl(page) && page?.meta?.spreadHalf !== 'howto') {
            renderFeatureSpotlightIntroPdfPage(doc, page, normalized, pagePhotos.get(pdfSpotlightScreenshotUrl(page)) || null);
        } else {
            const photoUrl = pdfPagePhotoUrl(page);
            const photo = photoUrl && !printedPhotoUrls.has(photoUrl) ? pagePhotos.get(photoUrl) || null : null;
            if (photo) printedPhotoUrls.add(photoUrl);
            renderItemsOrFeaturePdfPage(doc, page, normalized, press && photo && !pressPhotoCleared(page) ? PRESS_HOUSE_ART : photo);
        }
        if (press) endPressPage(doc, { pageIndex: idx, pageCount: pages.length, normalized });
    });

    const arrayBuffer = doc.output('arraybuffer');
    const out = Buffer.from(arrayBuffer);
    if (press) {
        const fontsEmbedded = pdfFontsAllEmbedded(out);
        const report = summarizePressReport(doc.__pressReport || [], { fontsEmbedded });
        if (!fontsEmbedded) {
            const err = new Error('Press PDF names a font that is not embedded; the press file is not sent out.');
            err.code = 'PRESS_FONTS_MISSING';
            err.pressReport = report;
            throw err;
        }
        out.pressReport = report;
    }
    return out;
}

/** The press preflight: what printed as a photo, what became house art and why. Pure. */
export function summarizePressReport(entries = [], { fontsEmbedded = false } = {}) {
    const list = Array.isArray(entries) ? entries : [];
    const count = (fn) => list.filter(fn).length;
    return {
        photos: count((e) => e.decision === 'photo'),
        houseArt: count((e) => e.decision === 'house_art'),
        heldForRights: count((e) => e.decision === 'house_art' && e.reason === 'rights'),
        heldForResolution: count((e) => e.decision === 'house_art' && e.reason === 'resolution'),
        minDpi: PRESS_MIN_DPI,
        vectorColor: 'cmyk',
        photoColor: 'rgb',
        fontsEmbedded: fontsEmbedded === true,
        pages: list,
    };
}
