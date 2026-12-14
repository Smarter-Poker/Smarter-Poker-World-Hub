/**
 * Pure JSON Feed 1.1 & RSS 2.0 builders for Smarter.Poker's public Trivia Quiz
 * syndication endpoints (`/api/trivia/quiz-feed.json` and `/api/trivia/quiz-feed.xml`).
 */
import { listPublicQuizTopics } from './publicQuizTopics.mjs';

const SITE_ORIGIN = 'https://smarter.poker';

export function escapeFeedXml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

export function buildQuizFeedJson(topics = listPublicQuizTopics(), { nowMs = Date.now() } = {}) {
    const list = Array.isArray(topics) ? topics : [];
    const safeNowMs = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
    const dayIndex = Math.abs(Math.floor(safeNowMs / 86_400_000)) % Math.max(1, list.length);
    const featured = list[dayIndex] || list[0] || null;

    const items = list.map((topic) => {
        const canonicalUrl = `${SITE_ORIGIN}/hub/trivia/quiz/${topic.slug}`;
        return {
            id: canonicalUrl,
            slug: topic.slug,
            title: topic.title,
            heading: topic.heading,
            eyebrow: topic.eyebrow,
            description: topic.description,
            summary: topic.description,
            content_text: topic.description,
            educationalLevel: topic.educationalLevel || 'Intermediate',
            questionCount: Array.isArray(topic.questions) ? topic.questions.length : 5,
            url: canonicalUrl,
            markdownUrl: `${canonicalUrl}?format=md`,
            embedUrl: `${SITE_ORIGIN}/embed/trivia-quiz/${topic.slug}`,
            trainingUrl: `${SITE_ORIGIN}${topic.relatedTrainingHref || '/hub/training'}`,
        };
    });

    return {
        version: 'https://jsonfeed.org/version/1.1',
        title: 'Smarter.Poker Free Interactive Poker Quizzes',
        home_page_url: `${SITE_ORIGIN}/hub/trivia/quiz`,
        feed_url: `${SITE_ORIGIN}/api/trivia/quiz-feed.json`,
        rss_url: `${SITE_ORIGIN}/api/trivia/quiz-feed.xml`,
        totalTopics: items.length,
        featuredToday: featured ? {
            slug: featured.slug,
            title: featured.title,
            url: `${SITE_ORIGIN}/hub/trivia/quiz/${featured.slug}`,
            embedUrl: `${SITE_ORIGIN}/embed/trivia-quiz/${featured.slug}`,
        } : null,
        items,
    };
}

export function buildQuizFeedRssXml(topics = listPublicQuizTopics(), { nowMs = Date.now() } = {}) {
    const list = Array.isArray(topics) ? topics : [];
    const safeNowMs = Number.isFinite(Number(nowMs)) ? Number(nowMs) : Date.now();
    const lastBuildDate = new Date(safeNowMs).toUTCString();
    const itemsXml = list.map((topic, idx) => {
        const link = `${SITE_ORIGIN}/hub/trivia/quiz/${topic.slug}`;
        const embedLink = `${SITE_ORIGIN}/embed/trivia-quiz/${topic.slug}`;
        const count = Array.isArray(topic.questions) ? topic.questions.length : 5;
        const rawTopicDate = topic?.publishedAt ? Date.parse(topic.publishedAt) : NaN;
        const pubDate = Number.isFinite(rawTopicDate)
            ? new Date(rawTopicDate).toUTCString()
            : new Date(safeNowMs - (idx * 3_600_000)).toUTCString();
        return [
            '    <item>',
            `      <title>${escapeFeedXml(topic.heading)}</title>`,
            `      <link>${escapeFeedXml(link)}</link>`,
            `      <guid isPermaLink="true">${escapeFeedXml(link)}</guid>`,
            `      <pubDate>${escapeFeedXml(pubDate)}</pubDate>`,
            `      <category>${escapeFeedXml(topic.educationalLevel || 'Intermediate')}</category>`,
            `      <description>${escapeFeedXml(`${topic.description} (${count} interactive questions. Embed: ${embedLink})`)}</description>`,
            '    </item>',
        ].join('\n');
    }).join('\n');

    return [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
        '  <channel>',
        '    <title>Smarter.Poker Free Interactive Poker Quizzes</title>',
        `    <link>${SITE_ORIGIN}/hub/trivia/quiz</link>`,
        `    <atom:link href="${SITE_ORIGIN}/api/trivia/quiz-feed.xml" rel="self" type="application/rss+xml" />`,
        '    <description>Verified 5-question poker strategy, GTO, ICM, cash game, and rules quizzes from Smarter.Poker Trivia Arena.</description>',
        '    <language>en-us</language>',
        `    <lastBuildDate>${escapeFeedXml(lastBuildDate)}</lastBuildDate>`,
        itemsXml,
        '  </channel>',
        '</rss>',
        '',
    ].join('\n');
}
