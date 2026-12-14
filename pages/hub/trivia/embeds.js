/**
 * Self-Serve Streamer & Poker Site Embed Builder: /hub/trivia/embeds
 *
 * Lets poker bloggers, coaches, and OBS streamers configure and copy:
 *  - Tab 1: Interactive Poker Quiz Widget (/embed/trivia-quiz/<slug>) across all 32 topics
 *  - Tab 2: OBS Live Tournament Overlay (/embed/trivia-live/latest|matinee|nightly) with
 *           aspect, theme, ?compact=1, and ?hidePool=1 toggles
 *  - Live <iframe> preview, copyable HTML snippet, and /api/trivia/oembed discovery URL.
 *
 * Topics are serialized in getServerSideProps so zero quiz question bank data bloats the client bundle.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import SEOHead from '../../../src/components/seo/SEOHead';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import { setPublicSeoHtmlCache } from '../../../src/lib/seo/edgeCacheHeaders.mjs';
import { listPublicQuizTopics } from '../../../src/lib/trivia/publicQuizTopics.mjs';

const SITE_ORIGIN = 'https://smarter.poker';

const QUIZ_SIZE_PRESETS = [
    { id: 'responsive', label: 'Responsive (100% X 580px)', width: '100%', height: 580 },
    { id: 'article', label: 'Article Card (640 X 580px)', width: '640', height: 580 },
    { id: 'sidebar', label: 'Compact Sidebar (380 X 640px)', width: '380', height: 640 },
];

const OBS_SLOTS = [
    { id: 'latest', label: 'Latest Active Tournament (Auto-Switch)' },
    { id: 'matinee', label: '1:00 PM CT Matinee Slot' },
    { id: 'nightly', label: '8:00 PM CT Nightly Slot' },
];

const OBS_SIZE_PRESETS = [
    { id: 'hd720', label: 'OBS 720p (1280 X 720)', width: '1280', height: 720, aspect: '16:9', compact: false },
    { id: 'hd1080', label: 'OBS 1080p (1920 X 1080)', width: '1920', height: 1080, aspect: '16:9', compact: false },
    { id: 'shorts', label: 'Vertical Shorts (1080 X 1920)', width: '1080', height: 1920, aspect: '9:16', compact: false },
    { id: 'lower_third', label: 'Compact Lower-Third (960 X 160)', width: '960', height: 160, aspect: '16:9', compact: true },
];

export async function getServerSideProps({ res }) {
    setPublicSeoHtmlCache(res, { sMaxAge: 3600, staleWhileRevalidate: 86400 });
    const topics = listPublicQuizTopics().map((entry) => ({
        slug: entry.slug,
        title: entry.title,
        heading: entry.heading,
        eyebrow: entry.eyebrow,
        educationalLevel: entry.educationalLevel || 'Intermediate',
        questionCount: Array.isArray(entry.questions) ? entry.questions.length : 5,
    }));
    return {
        props: {
            topics,
        },
    };
}

export default function TriviaEmbedBuilderPage({ topics = [] }) {
    const [activeTab, setActiveTab] = useState('quiz');
    const [selectedSlug, setSelectedSlug] = useState(() => topics[0]?.slug || 'pot-odds-and-equity');
    const [quizWidth, setQuizWidth] = useState('100%');
    const [quizHeight, setQuizHeight] = useState(580);

    const [obsSlot, setObsSlot] = useState('latest');
    const [obsAspect, setObsAspect] = useState('16:9');
    const [obsTheme, setObsTheme] = useState('transparent');
    const [obsCompact, setObsCompact] = useState(false);
    const [obsHidePool, setObsHidePool] = useState(false);
    const [obsWidth, setObsWidth] = useState('1280');
    const [obsHeight, setObsHeight] = useState(720);

    const [copyNotice, setCopyNotice] = useState('');
    const copyTimerRef = useRef(null);

    useEffect(() => () => {
        if (copyTimerRef.current) {
            window.clearTimeout(copyTimerRef.current);
            copyTimerRef.current = null;
        }
    }, []);

    const selectedTopic = useMemo(
        () => topics.find((t) => t.slug === selectedSlug) || topics[0] || null,
        [selectedSlug, topics],
    );

    const relativeEmbedUrl = useMemo(() => {
        if (activeTab === 'quiz') {
            const slug = selectedTopic?.slug || 'pot-odds-and-equity';
            return `/embed/trivia-quiz/${slug}`;
        }
        const params = new URLSearchParams();
        params.set('aspect', obsAspect);
        params.set('theme', obsTheme);
        if (obsCompact) params.set('compact', '1');
        if (obsHidePool) params.set('hidePool', '1');
        return `/embed/trivia-live/${obsSlot}?${params.toString()}`;
    }, [activeTab, obsAspect, obsCompact, obsHidePool, obsSlot, obsTheme, selectedTopic]);

    const fullEmbedUrl = `${SITE_ORIGIN}${relativeEmbedUrl}`;
    const oembedUrl = `${SITE_ORIGIN}/api/trivia/oembed?url=${encodeURIComponent(fullEmbedUrl)}`;
    const activeWidth = activeTab === 'quiz' ? quizWidth : obsWidth;
    const activeHeight = activeTab === 'quiz' ? quizHeight : obsHeight;
    const iframeTitle = activeTab === 'quiz'
        ? `${selectedTopic?.heading || 'Poker Strategy Quiz'} - Smarter.Poker`
        : `Smarter.Poker Live Trivia Overlay (${obsSlot})`;

    const iframeSnippet = useMemo(
        () => `<iframe src="${fullEmbedUrl}" title="${iframeTitle}" width="${activeWidth}" height="${activeHeight}" style="border:0;border-radius:12px;overflow:hidden;max-width:100%;" loading="lazy" allowtransparency="true"></iframe>`,
        [activeHeight, activeWidth, fullEmbedUrl, iframeTitle],
    );

    const previewHeight = useMemo(() => {
        if (activeTab === 'quiz') return Math.min(Math.max(Number(quizHeight) || 560, 320), 680);
        if (obsCompact) return 200;
        if (obsAspect === '9:16') return 540;
        return 380;
    }, [activeTab, obsAspect, obsCompact, quizHeight]);

    const copyToClipboard = useCallback(async (text, label) => {
        try {
            if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                await navigator.clipboard.writeText(text);
                setCopyNotice(`Copied ${label} To Clipboard.`);
            } else {
                setCopyNotice(`${label} Ready To Copy Manually.`);
            }
        } catch {
            setCopyNotice(`${label} Ready To Copy Manually.`);
        }
        if (copyTimerRef.current) window.clearTimeout(copyTimerRef.current);
        copyTimerRef.current = window.setTimeout(() => {
            copyTimerRef.current = null;
            setCopyNotice('');
        }, 3500);
    }, []);

    const jsonLd = {
        '@context': 'https://schema.org',
        '@graph': [
            {
                '@type': 'WebApplication',
                name: 'Smarter.Poker Trivia Embed And OBS Overlay Builder',
                url: `${SITE_ORIGIN}/hub/trivia/embeds`,
                applicationCategory: 'GameApplication',
                operatingSystem: 'All',
                isAccessibleForFree: true,
                description: `Free Self-Serve Embed Builder For ${topics.length} Interactive Poker Strategy Quizzes And Transparent OBS Live Trivia Tournament Overlays With oEmbed Support.`,
            },
            {
                '@type': 'BreadcrumbList',
                itemListElement: [
                    { '@type': 'ListItem', position: 1, name: 'Hub', item: `${SITE_ORIGIN}/hub` },
                    { '@type': 'ListItem', position: 2, name: 'Poker Trivia', item: `${SITE_ORIGIN}/hub/trivia` },
                    { '@type': 'ListItem', position: 3, name: 'Free Poker Quizzes', item: `${SITE_ORIGIN}/hub/trivia/quiz` },
                    { '@type': 'ListItem', position: 4, name: 'Embeds & OBS Overlays', item: `${SITE_ORIGIN}/hub/trivia/embeds` },
                ],
            },
        ],
    };

    return (
        <>
            <SEOHead
                title="Poker Quiz Embeds & OBS Overlays"
                description={`Embed Any Of ${topics.length} Free Interactive Poker Strategy Quizzes On Your Website Or Add A Live Transparent OBS Trivia Tournament Overlay With One-Click HTML And oEmbed Links.`}
                canonical="/hub/trivia/embeds"
                ogImage="/api/og/tool-card?tool=trivia&badge=EMBED+BUILDER&title=Poker+Quiz+Embeds+%26+OBS+Overlays&subtitle=32+Free+Quizzes+%7C+OBS+Live+Scoreboard+%7C+oEmbed+API"
                jsonLd={jsonLd}
            />
            <UniversalHeader pageDepth={2} />
            <main
                className="smarterdesign"
                data-trivia-embed-builder="true"
                style={{
                    minHeight: '100vh',
                    background: '#040d18',
                    color: '#f2f7ff',
                    padding: '24px 16px 96px',
                    fontFamily: 'system-ui, -apple-system, sans-serif',
                }}
            >
                <div style={{ maxWidth: 1020, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 20 }}>
                    <nav aria-label="Breadcrumb" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, fontSize: 13, color: '#bdd0e2' }}>
                        <Link href="/hub" style={{ color: '#86daff', textDecoration: 'none' }}>Hub</Link>
                        <span>/</span>
                        <Link href="/hub/trivia" style={{ color: '#86daff', textDecoration: 'none' }}>Poker Trivia</Link>
                        <span>/</span>
                        <Link href="/hub/trivia/quiz" style={{ color: '#86daff', textDecoration: 'none' }}>Free Poker Quizzes</Link>
                        <span>/</span>
                        <span style={{ color: '#f2f7ff' }}>Embeds &amp; OBS Overlays</span>
                    </nav>

                    <header
                        className="sd-panel"
                        style={{
                            padding: 20,
                            borderRadius: 12,
                            background: '#0a1829',
                            border: '1px solid #445e77',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 12,
                        }}
                    >
                        <div style={{ fontSize: 12, fontWeight: 700, color: '#86daff' }}>
                            Self-Serve Streamer &amp; Publisher Studio
                        </div>
                        <h1 style={{ margin: 0, fontSize: 28, lineHeight: 1.2, color: '#f2f7ff' }}>
                            Embed Poker Quizzes &amp; OBS Live Overlays
                        </h1>
                        <p style={{ margin: 0, fontSize: 15, lineHeight: 1.5, color: '#bdd0e2' }}>
                            {`Drop Any Of Our ${topics.length} Verified Interactive Poker Quizzes Into Your Blog, Coaching Site, Or Substack, Or Add A Live Transparent OBS Browser Source For 1 PM Matinee And 8 PM Nightly Trivia Tournaments.`}
                        </p>

                        <div role="tablist" aria-label="Embed Widget Modes" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, paddingTop: 4 }}>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === 'quiz'}
                                data-embed-tab="quiz"
                                onClick={() => setActiveTab('quiz')}
                                style={{
                                    minHeight: 44,
                                    padding: '10px 18px',
                                    borderRadius: 8,
                                    fontSize: 13.5,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    border: activeTab === 'quiz' ? '1px solid #86daff' : '1px solid #445e77',
                                    background: activeTab === 'quiz' ? '#0c4ea9' : '#040d18',
                                    color: '#f2f7ff',
                                }}
                            >
                                Interactive Poker Quiz Widget
                            </button>
                            <button
                                type="button"
                                role="tab"
                                aria-selected={activeTab === 'obs'}
                                data-embed-tab="obs"
                                onClick={() => setActiveTab('obs')}
                                style={{
                                    minHeight: 44,
                                    padding: '10px 18px',
                                    borderRadius: 8,
                                    fontSize: 13.5,
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    border: activeTab === 'obs' ? '1px solid #4ade80' : '1px solid #445e77',
                                    background: activeTab === 'obs' ? 'rgba(22, 101, 52, 0.7)' : '#040d18',
                                    color: '#f2f7ff',
                                }}
                            >
                                OBS Live Tournament Overlay
                            </button>
                        </div>
                    </header>

                    {/* Configuration Controls */}
                    <section
                        className="sd-panel"
                        aria-label="Embed Configuration"
                        style={{
                            padding: 20,
                            borderRadius: 12,
                            background: '#0a1829',
                            border: '1px solid #445e77',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 16,
                        }}
                    >
                        {activeTab === 'quiz' ? (
                            <>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: 12 }}>
                                    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 700, color: '#bdd0e2' }}>
                                        {`Select Poker Quiz Topic (${topics.length} Verified Topics)`}
                                        <select
                                            aria-label="Select Poker Quiz Topic"
                                            data-embed-topic-select="true"
                                            value={selectedSlug}
                                            onChange={(e) => setSelectedSlug(e.target.value)}
                                            style={{
                                                minHeight: 44,
                                                padding: '8px 12px',
                                                borderRadius: 8,
                                                border: '1px solid #445e77',
                                                background: '#040d18',
                                                color: '#f2f7ff',
                                                fontSize: 13.5,
                                            }}
                                        >
                                            {topics.map((topic) => (
                                                <option key={topic.slug} value={topic.slug}>
                                                    {`${topic.heading} (${topic.educationalLevel})`}
                                                </option>
                                            ))}
                                        </select>
                                    </label>

                                    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 700, color: '#bdd0e2' }}>
                                        Width (Pixels Or Percent)
                                        <input
                                            type="text"
                                            value={quizWidth}
                                            onChange={(e) => setQuizWidth(e.target.value)}
                                            aria-label="Quiz Iframe Width"
                                            style={{
                                                minHeight: 44,
                                                padding: '8px 12px',
                                                borderRadius: 8,
                                                border: '1px solid #445e77',
                                                background: '#040d18',
                                                color: '#f2f7ff',
                                                fontSize: 13.5,
                                            }}
                                        />
                                    </label>

                                    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 700, color: '#bdd0e2' }}>
                                        Height (Pixels)
                                        <input
                                            type="number"
                                            min={360}
                                            max={1200}
                                            value={quizHeight}
                                            onChange={(e) => setQuizHeight(Math.max(360, Number.parseInt(e.target.value || '580', 10) || 580))}
                                            aria-label="Quiz Iframe Height"
                                            style={{
                                                minHeight: 44,
                                                padding: '8px 12px',
                                                borderRadius: 8,
                                                border: '1px solid #445e77',
                                                background: '#040d18',
                                                color: '#f2f7ff',
                                                fontSize: 13.5,
                                            }}
                                        />
                                    </label>
                                </div>

                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                                    <span style={{ fontSize: 12.5, fontWeight: 700, color: '#86daff' }}>Size Presets:</span>
                                    {QUIZ_SIZE_PRESETS.map((preset) => (
                                        <button
                                            key={preset.id}
                                            type="button"
                                            data-size-preset={preset.id}
                                            onClick={() => {
                                                setQuizWidth(preset.width);
                                                setQuizHeight(preset.height);
                                            }}
                                            style={{
                                                minHeight: 44,
                                                padding: '6px 12px',
                                                borderRadius: 8,
                                                border: '1px solid #445e77',
                                                background: '#040d18',
                                                color: '#f2f7ff',
                                                fontSize: 12.5,
                                                fontWeight: 600,
                                                cursor: 'pointer',
                                            }}
                                        >
                                            {preset.label}
                                        </button>
                                    ))}
                                </div>
                            </>
                        ) : (
                            <>
                                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 12 }}>
                                    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 700, color: '#bdd0e2' }}>
                                        Tournament Feed Slot
                                        <select
                                            aria-label="Tournament Feed Slot"
                                            data-obs-slot-select="true"
                                            value={obsSlot}
                                            onChange={(e) => setObsSlot(e.target.value)}
                                            style={{
                                                minHeight: 44,
                                                padding: '8px 12px',
                                                borderRadius: 8,
                                                border: '1px solid #445e77',
                                                background: '#040d18',
                                                color: '#f2f7ff',
                                                fontSize: 13.5,
                                            }}
                                        >
                                            {OBS_SLOTS.map((slot) => (
                                                <option key={slot.id} value={slot.id}>{slot.label}</option>
                                            ))}
                                        </select>
                                    </label>

                                    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 700, color: '#bdd0e2' }}>
                                        Aspect Ratio
                                        <select
                                            aria-label="Overlay Aspect Ratio"
                                            value={obsAspect}
                                            onChange={(e) => setObsAspect(e.target.value)}
                                            style={{
                                                minHeight: 44,
                                                padding: '8px 12px',
                                                borderRadius: 8,
                                                border: '1px solid #445e77',
                                                background: '#040d18',
                                                color: '#f2f7ff',
                                                fontSize: 13.5,
                                            }}
                                        >
                                            <option value="16:9">16:9 Landscape Stream</option>
                                            <option value="9:16">9:16 Vertical Shorts / Reels</option>
                                        </select>
                                    </label>

                                    <label style={{ display: 'flex', flexDirection: 'column', gap: 6, fontSize: 12.5, fontWeight: 700, color: '#bdd0e2' }}>
                                        Background Theme
                                        <select
                                            aria-label="Overlay Theme"
                                            value={obsTheme}
                                            onChange={(e) => setObsTheme(e.target.value)}
                                            style={{
                                                minHeight: 44,
                                                padding: '8px 12px',
                                                borderRadius: 8,
                                                border: '1px solid #445e77',
                                                background: '#040d18',
                                                color: '#f2f7ff',
                                                fontSize: 13.5,
                                            }}
                                        >
                                            <option value="transparent">Transparent (OBS Browser Source)</option>
                                            <option value="dark">Dark SmarterDesign Backdrop</option>
                                        </select>
                                    </label>
                                </div>

                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
                                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44, fontSize: 13.5, fontWeight: 700, color: '#f2f7ff', cursor: 'pointer' }}>
                                        <input
                                            type="checkbox"
                                            data-toggle-compact="true"
                                            checked={obsCompact}
                                            onChange={(e) => setObsCompact(e.target.checked)}
                                        />
                                        {'Compact Lower-Third Mode (?compact=1)'}
                                    </label>
                                    <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, minHeight: 44, fontSize: 13.5, fontWeight: 700, color: '#f2f7ff', cursor: 'pointer' }}>
                                        <input
                                            type="checkbox"
                                            data-toggle-hide-pool="true"
                                            checked={obsHidePool}
                                            onChange={(e) => setObsHidePool(e.target.checked)}
                                        />
                                        {'Hide Prize Pool (?hidePool=1)'}
                                    </label>
                                </div>

                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
                                    <span style={{ fontSize: 12.5, fontWeight: 700, color: '#4ade80' }}>OBS Presets:</span>
                                    {OBS_SIZE_PRESETS.map((preset) => (
                                        <button
                                            key={preset.id}
                                            type="button"
                                            data-obs-preset={preset.id}
                                            onClick={() => {
                                                setObsWidth(preset.width);
                                                setObsHeight(preset.height);
                                                setObsAspect(preset.aspect);
                                                setObsCompact(preset.compact);
                                            }}
                                            style={{
                                                minHeight: 44,
                                                padding: '6px 12px',
                                                borderRadius: 8,
                                                border: '1px solid #445e77',
                                                background: '#040d18',
                                                color: '#f2f7ff',
                                                fontSize: 12.5,
                                                fontWeight: 600,
                                                cursor: 'pointer',
                                            }}
                                        >
                                            {preset.label}
                                        </button>
                                    ))}
                                </div>
                            </>
                        )}
                    </section>

                    {/* Copyable Snippets */}
                    <section
                        className="sd-panel"
                        aria-label="Embed Snippets And OEmbed Link"
                        style={{
                            padding: 20,
                            borderRadius: 12,
                            background: '#0a1829',
                            border: '1px solid #445e77',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 14,
                        }}
                    >
                        {copyNotice ? (
                            <div role="status" aria-live="polite" style={{ fontSize: 13, fontWeight: 700, color: '#4ade80' }}>
                                {copyNotice}
                            </div>
                        ) : null}

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                                <strong style={{ fontSize: 13.5, color: '#86daff' }}>Copyable HTML Iframe Snippet</strong>
                                <button
                                    type="button"
                                    className="sd-button sd-primary"
                                    data-copy-iframe-btn="true"
                                    onClick={() => void copyToClipboard(iframeSnippet, 'HTML Iframe Snippet')}
                                    style={{
                                        minHeight: 44,
                                        padding: '8px 16px',
                                        borderRadius: 8,
                                        border: '1px solid #86daff',
                                        background: '#0c4ea9',
                                        color: '#f2f7ff',
                                        fontWeight: 700,
                                        fontSize: 13,
                                        cursor: 'pointer',
                                    }}
                                >
                                    Copy Iframe HTML
                                </button>
                            </div>
                            <textarea
                                readOnly
                                rows={3}
                                aria-label="Iframe HTML Snippet"
                                data-embed-html-snippet="true"
                                value={iframeSnippet}
                                style={{
                                    width: '100%',
                                    boxSizing: 'border-box',
                                    padding: '10px 12px',
                                    borderRadius: 8,
                                    border: '1px solid #445e77',
                                    background: '#040d18',
                                    color: '#cfe4f5',
                                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                                    fontSize: 12.5,
                                    resize: 'vertical',
                                }}
                            />
                        </div>

                        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                                <strong style={{ fontSize: 13.5, color: '#4ade80' }}>{'oEmbed API Endpoint (WordPress, Ghost, Notion, Substack)'}</strong>
                                <div style={{ display: 'inline-flex', gap: 8, flexWrap: 'wrap' }}>
                                    <button
                                        type="button"
                                        className="sd-button"
                                        data-copy-oembed-btn="true"
                                        onClick={() => void copyToClipboard(oembedUrl, 'oEmbed URL')}
                                        style={{
                                            minHeight: 44,
                                            padding: '8px 14px',
                                            borderRadius: 8,
                                            border: '1px solid #4ade80',
                                            background: '#040d18',
                                            color: '#4ade80',
                                            fontWeight: 700,
                                            fontSize: 13,
                                            cursor: 'pointer',
                                        }}
                                    >
                                        {'Copy oEmbed Link'}
                                    </button>
                                    <button
                                        type="button"
                                        className="sd-button"
                                        data-copy-direct-url-btn="true"
                                        onClick={() => void copyToClipboard(fullEmbedUrl, 'Direct Embed URL')}
                                        style={{
                                            minHeight: 44,
                                            padding: '8px 14px',
                                            borderRadius: 8,
                                            border: '1px solid #445e77',
                                            background: '#040d18',
                                            color: '#bdd0e2',
                                            fontWeight: 700,
                                            fontSize: 13,
                                            cursor: 'pointer',
                                        }}
                                    >
                                        Copy Direct URL
                                    </button>
                                </div>
                            </div>
                            <input
                                type="text"
                                readOnly
                                aria-label="OEmbed API URL"
                                data-embed-oembed-url="true"
                                value={oembedUrl}
                                style={{
                                    width: '100%',
                                    boxSizing: 'border-box',
                                    minHeight: 44,
                                    padding: '8px 12px',
                                    borderRadius: 8,
                                    border: '1px solid #445e77',
                                    background: '#040d18',
                                    color: '#cfe4f5',
                                    fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
                                    fontSize: 12.5,
                                }}
                            />
                        </div>
                    </section>

                    {/* Live Preview */}
                    <section
                        className="sd-panel"
                        aria-label="Live Embed Preview"
                        style={{
                            padding: 20,
                            borderRadius: 12,
                            background: '#0a1829',
                            border: '1px solid #445e77',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 12,
                        }}
                    >
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
                            <h2 style={{ margin: 0, fontSize: 18, color: '#f2f7ff' }}>Live Preview</h2>
                            <a
                                href={relativeEmbedUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{ color: '#86daff', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}
                            >
                                Open Embed In New Tab
                            </a>
                        </div>
                        <div
                            style={{
                                width: '100%',
                                borderRadius: 12,
                                border: '1px solid #445e77',
                                background: '#040d18',
                                padding: 8,
                                boxSizing: 'border-box',
                            }}
                        >
                            <iframe
                                key={relativeEmbedUrl}
                                src={relativeEmbedUrl}
                                title={iframeTitle}
                                data-embed-live-preview="true"
                                style={{
                                    width: '100%',
                                    height: `${previewHeight}px`,
                                    border: 0,
                                    borderRadius: 8,
                                    display: 'block',
                                }}
                            />
                        </div>
                    </section>
                </div>
            </main>
        </>
    );
}
