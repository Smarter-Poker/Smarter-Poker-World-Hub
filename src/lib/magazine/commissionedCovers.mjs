/**
 * Commissioned covers: a finished, designed front page Dan picked for one issue
 * (2026-12-30: "This is our first one, so it should feel special").
 *
 * The daily refresh and the release both rebuild the whole issue, so a cover
 * saved only on the issue's row would be replaced by that night's news photo.
 * A cover listed here is put on after every rebuild instead, so the issue that
 * goes out always carries the one that was picked.
 *
 * The art is the whole page: logo, headline and cover lines are already in it.
 * Every place that shows a cover asks isCommissionedCoverUrl and draws nothing
 * over it. Two files sit in public/images/magazine/covers:
 *   <art>-web.jpg    1200 px wide, for screens, email and share links
 *   <art>-print.jpg  2588 x 3338 px, the page with its bleed at 300 dpi
 *
 * `lines` repeats the cover lines in the art, with the page each one names and
 * the kind of page it must be. The quality gate stops an issue whose cover
 * points at the wrong page.
 */
import { MAGAZINE_SITE_URL } from './magazineSchema.mjs';

const COVER_DIR = '/images/magazine/covers';
const COVER_PATH_RE = /^\/images\/magazine\/covers\/[a-z0-9-]+-(?:web|print)\.jpg$/;

/** Issue period to its picked cover. A period with no entry keeps the photo cover. */
export const COMMISSIONED_COVERS = Object.freeze({});

/** The site path of a commissioned cover file, or '' for any other picture. */
export function commissionedCoverPath(rawUrl) {
    const u = String(rawUrl || '').trim();
    const path = u.startsWith(`${MAGAZINE_SITE_URL}/`) ? u.slice(MAGAZINE_SITE_URL.length) : u;
    return COVER_PATH_RE.test(path) ? path : '';
}

export function isCommissionedCoverUrl(rawUrl) {
    return Boolean(commissionedCoverPath(rawUrl));
}

export function commissionedCoverFor(period, covers = COMMISSIONED_COVERS) {
    const key = String(period || '');
    return Object.hasOwn(covers, key) ? covers[key] : null;
}

export function commissionedCoverUrls(cover) {
    return {
        web: `${MAGAZINE_SITE_URL}${COVER_DIR}/${cover.art}-web.jpg`,
        print: `${MAGAZINE_SITE_URL}${COVER_DIR}/${cover.art}-print.jpg`,
    };
}

/** Puts the picked cover on a built issue. An issue with no picked cover comes back unchanged. Pure. */
export function applyCommissionedCover(manifest, covers = COMMISSIONED_COVERS) {
    const cover = commissionedCoverFor(manifest?.issuePeriod, covers);
    if (!cover || !Array.isArray(manifest?.pages)) return manifest;
    const { web, print } = commissionedCoverUrls(cover);
    const coverLines = cover.lines.map((l) => `${l.label}: ${l.line} (p. ${l.pageNumber})`);
    const pages = manifest.pages.map((p) =>
        p?.kind !== 'front_cover'
            ? p
            : {
                  ...p,
                  headline: cover.headline,
                  subheadline: cover.subheadline,
                  paragraphs: [cover.subheadline],
                  items: coverLines.map((line, i) => ({ number: i + 1, headline: line, title: line })),
                  imageUrl: web,
                  masterImageUrl: print,
                  imageRole: 'art',
                  imageRights: 'owned',
                  imageCaption: '',
                  imageCredit: '',
                  imageWidth: 0,
                  leadItemIndex: -1,
                  meta: {
                      ...(p.meta || {}),
                      coverLines,
                      coverImageStoragePath: '',
                      commissionedCover: { art: cover.art, alt: cover.alt, lines: cover.lines.map((l) => ({ ...l })) },
                  },
              }
    );
    return {
        ...manifest,
        coverHeadline: cover.headline,
        coverSubheadline: cover.subheadline,
        coverLines,
        coverImageUrl: web,
        meta: { ...(manifest.meta || {}), coverImageStoragePath: '' },
        pages,
    };
}

/** What is wrong with an issue's picked cover: not on the issue, or a cover line that names the wrong page. Pure. */
export function auditCommissionedCover(manifest, covers = COMMISSIONED_COVERS) {
    const cover = commissionedCoverFor(manifest?.issuePeriod, covers);
    if (!cover) return [];
    const pages = Array.isArray(manifest?.pages) ? manifest.pages : [];
    const { web, print } = commissionedCoverUrls(cover);
    const front = pages.find((p) => p?.kind === 'front_cover');
    const problems = [];
    if (front?.imageUrl !== web || front?.masterImageUrl !== print || manifest?.coverImageUrl !== web) {
        problems.push({ code: 'picked_cover_missing', message: 'The cover picked for this issue is not on it.' });
    }
    for (const l of cover.lines) {
        const page = pages.find((p) => Number(p?.pageNumber) === l.pageNumber);
        if (page?.kind !== l.kind) {
            problems.push({ code: 'cover_line_page', message: `The cover sends readers to page ${l.pageNumber} for "${l.label}", and that page is something else.` });
        }
    }
    return problems;
}
