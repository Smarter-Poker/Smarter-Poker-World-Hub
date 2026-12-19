/**
 * One place that decides how a news story opens and how it is shared.
 * Used by /hub/article, /hub/news and the in-app reader.
 */

// Publishers whose pages cannot be read from the United States. pokerstarsblog.com
// answers US visitors with a redirect to www.fanduel.com (checked 2026-12-18), so
// neither the reader nor an "Open Original" link can show the story.
const US_UNREADABLE_HOSTS = ['pokerstarsblog.com', 'pokerstars.com'];

/** A recap shorter than this is a blurb, not a story worth landing on. */
export const RECAP_MIN_CHARS = 600;

function hostOf(url) {
    try {
        return new URL(url).hostname.toLowerCase();
    } catch {
        return '';
    }
}

/** The publisher's URL when a visitor can actually read it there, otherwise ''. */
export function readableSourceUrl(story) {
    const url = typeof story?.source_url === 'string' ? story.source_url.trim() : '';
    if (!/^https?:\/\//i.test(url)) return '';
    const host = hostOf(url);
    const isHost = (domain) => host === domain || host.endsWith(`.${domain}`);
    if (!host || isHost('smarter.poker') || US_UNREADABLE_HOSTS.some(isHost)) return '';
    return url;
}

/** True when the story body is our own written recap (workers news-scraper). */
export function hasOriginalRecap(story) {
    return story?.author_name === 'Smarter.Poker' && String(story?.content || '').trim().length >= RECAP_MIN_CHARS;
}

/** A story link tagged with where it is being shared, so a sign-up can be traced to it. */
export function storyShareUrl(storyId, source = 'share') {
    const params = new URLSearchParams({
        id: String(storyId),
        utm_source: source,
        utm_medium: 'social',
        utm_campaign: 'news_share',
    });
    return `https://smarter.poker/hub/article?${params}`;
}
