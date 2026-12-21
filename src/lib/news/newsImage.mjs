/* The picture behind /api/news/image: which addresses it may fetch, and the
 * small, re-encoded copy it returns.
 *
 * WHY THIS EXISTS (2026-12-18). News pictures used to ride on /api/proxy, the
 * in-app ARTICLE READER. That route allows one reader 30 requests a minute and
 * answers a dead page with friendly HTML and HTTP 200. Both are right for an
 * article and wrong for a feed: scrolling /hub/news asks for far more than 30
 * pictures, so the rest were refused, and a dead picture came back as a web
 * page. When the reader's host list was tightened on 2026-12-12 it also began
 * refusing hosts that stored news rows point at (pexels.com,
 * pokerstarslearn.com, gg-global-cdn.com) and nothing compared the two.
 *
 * A picture is therefore its own thing here: a real image or a real error,
 * judged against the hosts AND the rows we actually publish. */
import sharp from 'sharp';
import {
    assertFetchableUrl,
    fetchGuarded,
    isAllowedProxyHost,
    isHostInAllowlist,
} from '../security/fetchableUrl.js';
import { NEWS_IMAGE_WIDTHS } from '../security/imageHosts.js';

/** Picture hosts beyond the article reader's own list. */
export const NEWS_IMAGE_EXTRA_HOSTS = Object.freeze([
    'pexels.com',           // the news scraper's stock placeholders
    'pokerstarslearn.com',  // PokerStars Blog
    'gg-global-cdn.com',    // WSOP
]);

const MAX_BYTES = 25 * 1024 * 1024; // publishers do post 12 MB originals; readers get a small WebP
const MAX_PIXELS = 60_000_000;
const TIMEOUT_MS = 9_000;
const BROWSER_UA = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const RASTER_FORMATS = new Set(['jpeg', 'png', 'webp', 'gif', 'heif', 'avif']);

export class NewsImageError extends Error {
    constructor(code, status) {
        super(code);
        this.code = code;
        this.status = status;
    }
}

/** The address as a URL, or null when it is not an http(s) one. */
export function parseNewsImageUrl(raw) {
    if (typeof raw !== 'string' || !raw || raw.length > 2048) return null;
    try {
        const url = new URL(raw);
        return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
    } catch {
        return null;
    }
}

/** The nearest allowed width, so the cache holds a few sizes and not thousands. */
export function pickNewsImageWidth(raw) {
    const wanted = Number(Array.isArray(raw) ? raw[0] : raw);
    if (!Number.isFinite(wanted) || wanted <= 0) return 640;
    return NEWS_IMAGE_WIDTHS.find((w) => w >= wanted) || NEWS_IMAGE_WIDTHS[NEWS_IMAGE_WIDTHS.length - 1];
}

export function isKnownNewsImageHost(hostname) {
    return isAllowedProxyHost(hostname) || isHostInAllowlist(hostname, NEWS_IMAGE_EXTRA_HOSTS, {});
}

async function readCapped(response) {
    if (Number(response.headers.get('content-length')) > MAX_BYTES) {
        await response.body?.cancel?.().catch(() => {});
        throw new NewsImageError('TOO_LARGE', 404);
    }
    const chunks = [];
    let total = 0;
    for await (const chunk of response.body || []) {
        total += chunk.length;
        if (total > MAX_BYTES) throw new NewsImageError('TOO_LARGE', 404);
        chunks.push(Buffer.from(chunk));
    }
    return Buffer.concat(chunks, total);
}

/**
 * Fetch one picture and return it as a small WebP. Throws NewsImageError:
 * 403 for an address we do not serve, 404 for a picture that is gone or is not
 * a picture, 502 for a publisher that refused or did not answer.
 *
 * `isPublishedPicture(url)` covers a publisher moving to a CDN nobody listed:
 * an address stored on a published story is served whatever its host. Private
 * addresses are refused either way, on every redirect hop, and the bytes are
 * re-encoded, so nothing but pixels ever leaves here.
 */
export async function loadNewsImage(url, width, {
    isPublishedPicture = async () => false,
    assertFetchable = assertFetchableUrl,
    fetchImage = fetchGuarded,
} = {}) {
    if (!isKnownNewsImageHost(url.hostname) && !(await isPublishedPicture(url))) {
        throw new NewsImageError('BLOCKED_HOST', 403);
    }
    if (!(await assertFetchable(url))) throw new NewsImageError('BLOCKED_HOST', 403);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    let bytes;
    try {
        const ask = (userAgent) => fetchImage(url.toString(), {
            signal: controller.signal,
            headers: {
                'User-Agent': userAgent,
                Accept: 'image/avif,image/webp,image/*,*/*;q=0.8',
                Referer: `${url.origin}/`,
            },
        });
        let response = await ask(BROWSER_UA);
        if (response.status === 403 || response.status === 406) {
            // Upswing refuses anything that looks like a browser and serves an
            // honest image client; CardPlayer is the other way round.
            await response.body?.cancel?.().catch(() => {});
            response = await ask('SmarterPokerImageProxy/1.0');
        }
        if (!response.ok) {
            await response.body?.cancel?.().catch(() => {});
            const gone = response.status === 404 || response.status === 410;
            throw new NewsImageError(gone ? 'GONE' : 'UPSTREAM', gone ? 404 : 502);
        }
        bytes = await readCapped(response);
    } catch (err) {
        if (err instanceof NewsImageError) throw err;
        throw new NewsImageError('UPSTREAM', 502);
    } finally {
        clearTimeout(timer);
    }

    try {
        const image = sharp(bytes, { limitInputPixels: MAX_PIXELS });
        const { format } = await image.metadata();
        if (!RASTER_FORMATS.has(format)) throw new NewsImageError('NOT_AN_IMAGE', 404);
        return await image
            .rotate()
            .resize({ width, withoutEnlargement: true })
            .webp({ quality: 78 })
            .toBuffer();
    } catch {
        throw new NewsImageError('NOT_AN_IMAGE', 404);
    }
}
