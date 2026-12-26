/**
 * ═══════════════════════════════════════════════════════════════════════════════
 *  SEOHead - Reusable SEO Meta Tag Component
 * ═══════════════════════════════════════════════════════════════════════════════
 * Renders <title>, <meta description>, Open Graph, Twitter Card, canonical URL,
 * and optional JSON-LD structured data for any page on smarter.poker.
 *
 * Usage:
 *   <SEOHead
 *     title="Poker Near Me"
 *     description="Find Live Poker Rooms Near You..."
 *     canonical="/hub/poker-near-me/lobby"
 *     jsonLd={{ "@type": "WebApplication", ... }}
 *   />
 */

import Head from 'next/head';

const SITE_NAME = 'Smarter.Poker';
const SITE_URL = 'https://smarter.poker';
// 1200x630 hero crop (2026-09-17); og-default.png is a 1200x2151 poster that
// every social card cropped to a random band.
const DEFAULT_OG_IMAGE = 'https://smarter.poker/images/og-card.jpg';
const TWITTER_HANDLE = '@SmarterPoker';

/**
 * One schema.org document for one page. An array of nodes becomes a @graph;
 * a single node is the document itself. Exported so a test can pin it.
 */
export function toJsonLdDocument(jsonLd) {
    if (Array.isArray(jsonLd)) {
        return { '@context': 'https://schema.org', '@graph': jsonLd };
    }
    return { '@context': 'https://schema.org', ...jsonLd };
}

/**
 * Serialize JSON-LD safely for embedding inside an HTML <script> element.
 * Escapes `<`, `>`, `&`, U+2028, and U+2029 as unicode escapes so user-authored
 * strings containing `</script>` or `<!--` can never break out of `<head>`.
 */
export function serializeJsonLd(jsonLd) {
    return JSON.stringify(toJsonLdDocument(jsonLd))
        .replace(/</g, '\\u003c')
        .replace(/>/g, '\\u003e')
        .replace(/&/g, '\\u0026')
        .replace(/\u2028/g, '\\u2028')
        .replace(/\u2029/g, '\\u2029');
}

/**
 * Normalize a canonical path or URL to a clean, query-free, hash-free,
 * zero-trailing-slash (except root '/') https://smarter.poker URL.
 * Watch pages on /hub/reels?id=<id> and /hub/lives?id=<id> retain their
 * canonical ?id=<id> parameter so each watch page self-canonicalizes
 * rather than collapsing onto the feed browse page.
 */
export function normalizeCanonicalUrl(canonicalTarget) {
    if (!canonicalTarget || typeof canonicalTarget !== 'string') return undefined;
    const trimmed = canonicalTarget.trim();
    if (!trimmed || /\[[^\]]+\]/.test(trimmed)) return undefined;
    const rawUrl = trimmed.startsWith('http')
        ? trimmed
        : `${SITE_URL}${trimmed.startsWith('/') ? '' : '/'}${trimmed}`;
    const withoutHash = rawUrl.split('#')[0];
    const withoutHashOrQuery = rawUrl.split('#')[0].split('?')[0];
    if (withoutHashOrQuery === `${SITE_URL}/` || withoutHashOrQuery === SITE_URL) {
        return `${SITE_URL}/`;
    }
    const baseCanonical = withoutHashOrQuery.replace(/\/+$/, '');
    if (
        (baseCanonical === `${SITE_URL}/hub/reels` || baseCanonical === `${SITE_URL}/hub/lives` || baseCanonical === `${SITE_URL}/hub/article`) &&
        withoutHash.includes('?')
    ) {
        const queryString = withoutHash.slice(withoutHash.indexOf('?') + 1);
        const params = new URLSearchParams(queryString);
        const watchId = params.get('id')?.trim();
        if (watchId && /^[A-Za-z0-9_-]{1,128}$/.test(watchId)) {
            return `${baseCanonical}?id=${encodeURIComponent(watchId)}`;
        }
    }
    return baseCanonical;
}

export default function SEOHead({
    title,
    description,
    canonical,
    path,
    ogImage,
    ogType = 'website',
    noindex = false,
    jsonLd,
    twitterCard = 'summary_large_image',
    children,
}) {
    // A title that already names the site is not suffixed again: the home
    // page said "Smarter.Poker - The Future Of The Game | Smarter.Poker" (AEO
    // phase 1, 2026-09-17). The title is the most-quoted string a page has.
    const fullTitle = !title
        ? `${SITE_NAME} - The Future Of The Game`
        : title.includes(SITE_NAME)
            ? title
            : `${title} | ${SITE_NAME}`;
    const canonicalTarget = canonical || path;
    const fullCanonical = normalizeCanonicalUrl(canonicalTarget);
    const ogImageUrl = ogImage || DEFAULT_OG_IMAGE;

    return (
        <Head>
            {/* Primary Meta Tags */}
            <title>{fullTitle}</title>
            {description && <meta name="description" content={description} />}
            {fullCanonical && <link key="canonical" rel="canonical" href={fullCanonical} />}
            {fullCanonical && !noindex && (
                <>
                    <link key="hreflang-en-us" rel="alternate" hrefLang="en-US" href={fullCanonical} />
                    <link key="hreflang-x-default" rel="alternate" hrefLang="x-default" href={fullCanonical} />
                    <link key="rss-feed" rel="alternate" type="application/rss+xml" title="Smarter.Poker Strategy &amp; Tools RSS Feed" href={`${SITE_URL}/feed.xml`} />
                </>
            )}

            {/* Robots */}
            {noindex ? (
                <meta name="robots" content="noindex, nofollow" />
            ) : (
                <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1" />
            )}

            {/* Open Graph / SmarterPoker */}
            <meta key="og-type" property="og:type" content={ogType} />
            <meta key="og-site-name" property="og:site_name" content={SITE_NAME} />
            <meta key="og-title" property="og:title" content={title || SITE_NAME} />
            {description && <meta key="og-description" property="og:description" content={description} />}
            {fullCanonical && <meta key="og-url" property="og:url" content={fullCanonical} />}
            <meta key="og-image" property="og:image" content={ogImageUrl} />
            <meta key="og-image-width" property="og:image:width" content="1200" />
            <meta key="og-image-height" property="og:image:height" content="630" />
            <meta key="og-locale" property="og:locale" content="en_US" />

            {/* Twitter Card */}
            <meta key="twitter-card" name="twitter:card" content={twitterCard} />
            <meta key="twitter-site" name="twitter:site" content={TWITTER_HANDLE} />
            <meta key="twitter-title" name="twitter:title" content={title || SITE_NAME} />
            {description && <meta key="twitter-description" name="twitter:description" content={description} />}
            <meta key="twitter-image" name="twitter:image" content={ogImageUrl} />

            {/* JSON-LD Structured Data.
                DISCOVERABILITY 2026-09-16: an ARRAY of schemas was spread into
                an object, so the homepage shipped {"0":{...},"1":{...},"2":{...}}
                for months - not schema.org, and Google ignored it. An array is
                now emitted as a @graph, which is the schema.org form for
                several nodes on one page. A single object is unchanged. */}
            {jsonLd && (
                <script
                    type="application/ld+json"
                    dangerouslySetInnerHTML={{ __html: serializeJsonLd(jsonLd) }}
                />
            )}

            {/* Additional head elements passed as children */}
            {children}
        </Head>
    );
}

/**
 * Pre-built JSON-LD schemas for common page types
 */
export const schemas = {
    organization: {
        '@type': 'Organization',
        '@id': 'https://smarter.poker/#organization',
        name: 'Smarter.Poker',
        alternateName: 'Smarter Poker',
        // The legal entity named in /terms and /privacy. An AI engine that
        // resolves "Smarter Poker" to a company needs this, or it lands on
        // the unrelated Austrian consultancy that shares the trading name.
        legalName: 'Smarter Software Inc.',
        url: 'https://smarter.poker',
        logo: 'https://smarter.poker/smarter-poker-logo.png',
        // Only profiles that exist today. Add each new one (LinkedIn,
        // Crunchbase, Wikidata, YouTube) the day it goes live, not before.
        sameAs: [
            'https://github.com/Smarter-Poker',
            'https://twitter.com/SmarterPoker',
            'https://x.com/SmarterPoker',
        ],
        contactPoint: {
            '@type': 'ContactPoint',
            contactType: 'customer support',
            email: 'support@smarter.poker',
        },
        publishingPrinciples: 'https://smarter.poker/editorial-standards',
        verificationFactCheckingPolicy: 'https://smarter.poker/verification-methodology',
        correctionsPolicy: 'https://smarter.poker/editorial-standards#corrections',
        description: 'The Ultimate Poker Platform for GTO Training, Live Venue Discovery, Bankroll Tracking, and Community.',
        knowsAbout: [
            'Texas Hold\'em',
            'Omaha Hold\'em',
            'Game Theory Optimal Poker Strategy',
            'Independent Chip Model (ICM)',
            'Poker Equity and Odds Computation',
            'Cardroom Management Systems & Poker Tournament Clocks',
            'Poker Dealer Toke Tracking and Casino Shift Scheduling',
            'Form W-2G Gambling Taxes and Bankroll Accounting',
            'Artificial Intelligence in Poker Strategy',
            'WebRTC Real-Time Video Calling and Hand History Analysis',
        ],
    },

    website: {
        '@type': 'WebSite',
        // A @graph is only a graph if its nodes point at each other. Without
        // @id these three were three unrelated statements that happened to
        // share a page, and an engine had to guess that the site, the company
        // and the app were one thing (AEO phase 2, 2026-09-17).
        '@id': 'https://smarter.poker/#website',
        name: 'Smarter.Poker',
        url: 'https://smarter.poker',
        publisher: { '@id': 'https://smarter.poker/#organization' },
        inLanguage: 'en-US',
        potentialAction: {
            '@type': 'SearchAction',
            target: {
                '@type': 'EntryPoint',
                urlTemplate: 'https://smarter.poker/hub/poker-near-me/lobby?q={search_term_string}',
            },
            'query-input': 'required name=search_term_string',
        },
    },

    softwareApp: {
        '@type': 'SoftwareApplication',
        '@id': 'https://smarter.poker/#app',
        name: 'Smarter.Poker',
        url: 'https://smarter.poker',
        applicationCategory: 'GameApplication',
        applicationSubCategory: 'Poker',
        operatingSystem: 'Web, iOS, Android',
        isAccessibleForFree: true,
        inLanguage: 'en',
        // The same sentence the landing page and the hub summaries use. An AI
        // engine repeats the definition it meets most often, so the three must
        // not drift; src/components/landing/LandingProductSummary.js is the
        // copy of record.
        description:
            'Smarter.Poker Is A Free Online Poker Platform: GTO Training, Private Poker Clubs In Poker Arena, Club Commander Room Management, Live Venue Discovery, Home Games And A Bankroll Manager. Free To Play, No Real-Money Gambling.',
        publisher: { '@id': 'https://smarter.poker/#organization' },
        offers: {
            '@type': 'Offer',
            price: '0',
            priceCurrency: 'USD',
        },
    },

    pokerTraining: (title, description) => ({
        '@type': 'Course',
        name: title,
        description: description,
        provider: {
            '@type': 'Organization',
            name: 'Smarter.Poker',
            url: 'https://smarter.poker',
        },
        isAccessibleForFree: true,
    }),

    localBusiness: (venue) => ({
        '@type': 'LocalBusiness',
        name: venue.name,
        description: venue.description,
        address: venue.address,
        geo: venue.geo,
        url: `https://smarter.poker/hub/venues/${venue.id}`,
    }),

    event: (eventData) => ({
        '@type': 'Event',
        name: eventData.name,
        startDate: eventData.startDate,
        endDate: eventData.endDate,
        location: eventData.location,
        description: eventData.description,
        organizer: {
            '@type': 'Organization',
            name: 'Smarter.Poker',
        },
    }),
};
