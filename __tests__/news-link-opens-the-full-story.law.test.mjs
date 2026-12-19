// Dan, 2026-12-18: when someone clicks a news link, the article should "be up and viewable"
// without clicking "Read Full Story". Everything that made that true is pinned here.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { hasOriginalRecap, readableSourceUrl, storyShareUrl, RECAP_MIN_CHARS } from '../src/lib/news/storyLinks.mjs';
import { parseFirstTouch } from '../src/lib/acquisition/firstTouch.mjs';
import { redditOfferApplies } from '../src/lib/growth/redditWelcome.mjs';

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8');
const page = read('pages/hub/article.js');
const news = read('pages/hub/news.js');
const reader = read('src/components/social/ArticleReaderModal.jsx');
const between = (src, from, to) => {
    const start = src.indexOf(from);
    assert.ok(start > 0, `missing: ${from}`);
    return src.slice(start, src.indexOf(to, start) + to.length);
};

test('an external story opens in the reader as soon as it loads', () => {
    const effect = between(page, 'const externalSourceUrl = readableSourceUrl(article);', '[article?.id, externalSourceUrl, opensInReader, router.query.view]);');
    assert.match(effect, /if \(!article\?\.id \|\| !opensInReader\) return;/);
    assert.match(effect, /router\.query\.view === 'summary'\) return;/, "the reader's About button can reach this page");
    assert.match(effect, /setReaderOpen\(true\)/);
    assert.match(effect, /if \(!isPage\) \{\s*setReaderOpen\(false\)/, 'a story that cannot be served falls back to the summary');
    assert.match(effect, /trackSeoFunnelEvent\('news_reader_failed'/, 'and the failure is recorded');
});

test('a view is counted for every arrival, not only a client-side fetch', () => {
    const posts = page.match(/fetch\('\/api\/news\/articles', \{\s*method: 'POST'/g) || [];
    assert.equal(posts.length, 1, 'exactly one place records the view');
    const effect = between(page, 'const countedViewRef', '}, [article?.id]);');
    assert.match(effect, /fetch\('\/api\/news\/articles'/);
    assert.doesNotMatch(between(page, 'const fetchArticle = useCallback', '[id, slug, fetchRelated]);'), /method: 'POST'/);
});

test('a publisher US visitors cannot read is never offered to them', () => {
    for (const source_url of [
        'https://www.pokerstarsblog.com/poker/learn/news/x/', 'https://pokerstars.com/a',
        'https://smarter.poker/hub/article?id=1', 'javascript:alert(1)', '#', '', null,
    ]) assert.equal(readableSourceUrl({ source_url }), '', String(source_url));
    const ok = 'https://www.pokernews.com/news/a.htm';
    assert.equal(readableSourceUrl({ source_url: ok }), ok);
    assert.equal(readableSourceUrl({ source_url: 'https://notpokerstars.com/a' }), 'https://notpokerstars.com/a');
    assert.doesNotMatch(between(news, 'const VALID_SOURCES', '];'), /PokerStars/);
});

test('only a full recap written by Smarter.Poker replaces the publisher page', () => {
    const body = 'x'.repeat(RECAP_MIN_CHARS);
    assert.equal(hasOriginalRecap({ author_name: 'Smarter.Poker', content: body }), true);
    assert.equal(hasOriginalRecap({ author_name: 'Smarter.Poker', content: 'A short blurb.' }), false);
    assert.equal(hasOriginalRecap({ author_name: null, content: body }), false);
});

test('shared links say where they were shared', () => {
    const url = new URL(storyShareUrl('abc', 'facebook'));
    assert.equal(url.searchParams.get('id'), 'abc');
    assert.equal(url.searchParams.get('utm_source'), 'facebook');
    assert.doesNotMatch(between(page, 'const handleShare', '};\n'), /window\.location\.href/);
    for (const source of ['x', 'facebook', 'copy_link']) assert.ok(news.includes(`storyShareUrl(article.id, '${source}')`), source);
});

test('an untagged link from a social app is still attributed', () => {
    const from = (referrer, search = '') => parseFirstTouch(search, '/hub/article', 0, referrer);
    const cases = {
        'https://l.facebook.com/': 'facebook', 'https://t.co/abc': 'x', 'https://www.linkedin.com/': 'linkedin',
        'https://lnkd.in/x': 'linkedin', 'https://l.instagram.com/': 'instagram', 'android-app://com.linkedin.android/': 'linkedin',
        'https://www.reddit.com/': 'reddit_organic', 'android-app://com.reddit.frontpage/': 'reddit_organic',
    };
    for (const [referrer, source] of Object.entries(cases)) {
        assert.equal(from(referrer)?.utm_source, source, referrer);
        assert.equal(from(referrer).utm_medium, 'social');
    }
    assert.equal(from('', '?fbclid=IwAR123').utm_source, 'facebook', 'the app hid the referrer');
    assert.equal(from('https://t.co/a', '?utm_source=weekly_wire').utm_source, 'weekly_wire', 'a tag always wins');
    assert.equal(from('https://notfacebook.com/'), null);
    assert.equal(from('https://x.ai/').utm_source, 'grok', 'x.ai is not x.com');
});

test('an untagged Reddit visit never triggers the tagged-campaign chip grant', () => {
    const touch = parseFirstTouch('', '/hub/article', 0, 'https://www.reddit.com/r/poker');
    assert.equal(redditOfferApplies({ firstTouch: touch }), false);
    assert.equal(redditOfferApplies({ firstTouch: { utm_source: 'reddit' } }), true);
});

test('the reader closes on Back, credits the publisher, and keeps the way to sign up', () => {
    assert.match(reader, /useModalHistory\(true, onClose\)/);
    assert.match(reader, /key=\{url\}\s+title=\{`Article content/, 'Back must not rewind the frame');
    assert.match(reader, /Source: \{isYouTube/);
    assert.match(reader, /Sign Up Free \+ 500 Diamonds/);
    for (const [name, src] of [['article', page], ['news', news]]) {
        const use = between(src, '<ArticleReaderModal', '/>');
        for (const prop of ['onShare', 'onSave', 'onNext', 'signupHref']) assert.ok(use.includes(prop), `${name}: ${prop}`);
    }
});

test('the story date is the same on the server and in the browser', () => {
    assert.match(between(page, 'function formatDate(', '\n}'), /timeZone: 'America\/Chicago'/);
});
