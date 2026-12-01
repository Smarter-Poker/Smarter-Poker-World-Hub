// World stylesheets load with the pages that use them, not from _app
// (__tests__/site-wide-payload-budget.test.mjs). First, so they keep the
// cascade position they had at the end of the global sheet.
import '../../../../src/styles/worlds/video-library.css';
import '../../../../src/styles/worlds/video-library-pages.css';
import { useState } from 'react';
import Link from 'next/link';
import dynamic from 'next/dynamic';
import SEOHead from '../../../../src/components/video-library/VideoLibrarySEOHead';
import HubPageShell from '../../../../src/components/ui/HubPageShell';
import VideoLibraryWorkspaceHeader from '../../../../src/components/video-library/VideoLibraryWorkspaceHeader';
import { VIDEO_LIBRARY_HELP_STEPS } from '../../../../src/lib/videoLibraryHelpSteps.mjs';
import SmarterAccountUnlockGate from '../../../../src/components/seo/SmarterAccountUnlockGate';
import { getMenuConfig } from '../../../../src/config/hamburgerMenus';
import { buildVideoLibraryBreadcrumbs } from '../../../../src/lib/videoLibraryBreadcrumbs.mjs';

const UniversalHeader = dynamic(() => import('../../../../src/components/ui/UniversalHeader'), { ssr: false });
const HamburgerMenu = dynamic(() => import('../../../../src/components/ui/HamburgerMenu'), { ssr: false });

export async function getServerSideProps({ res }) {
    try {
        const { loadVideoLibraryChannels } = await import('../../../../src/lib/server/videoLibraryChannels');
        const payload = await loadVideoLibraryChannels({ limit: 50 });
        res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=1800');
        return {
            props: {
                channels: Array.isArray(payload?.channels) ? payload.channels : [],
            },
        };
    } catch (error) {
        console.warn('[video-channels-directory] catalog unavailable:', error?.message || error);
        res.setHeader('Cache-Control', 'public, s-maxage=60');
        return {
            props: {
                channels: [],
            },
        };
    }
}

// Help steps live in the shared Video Library help standard (src/lib/videoLibraryHelpSteps.mjs).
const CHANNELS_HELP_STEPS = VIDEO_LIBRARY_HELP_STEPS.channels;

export default function VideoLibraryChannelsDirectory({ channels = [] }) {
    const [menuOpen, setMenuOpen] = useState(false);
    const config = getMenuConfig('video-library', null, {}, {});
    const menuItems = (config.menuItems || []).filter(item => item.type !== 'toggle' && !(item.type === 'section' && item.label === 'Settings'));
    const header = <div className="vl-header-area"><div className="vl-global-header"><UniversalHeader pageDepth={2} onMenuClick={() => setMenuOpen(true)} /><HamburgerMenu isOpen={menuOpen} onClose={() => setMenuOpen(false)} direction="left" theme="dark" user={null} showProfile={false} menuItems={menuItems} bottomLinks={config.bottomLinks} /></div></div>;
    const breadcrumbs = buildVideoLibraryBreadcrumbs([
        ['World Hub', '/hub'],
        ['Video Library', '/hub/video-library'],
        ['Poker Channels', '/hub/video-library/channels'],
    ]);
    const indexableChannels = channels.filter(ch => !ch?.topic || ch.topic === 'poker');
    const itemList = {
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        name: 'Verified Poker Channels In The Smarter.Poker Video Library',
        numberOfItems: indexableChannels.length,
        itemListElement: indexableChannels.map((ch, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: ch.name,
            url: `https://smarter.poker${ch.path}`,
        })),
    };

    return (
        <>
            <SEOHead
                title="Poker Video Channels & Streams"
                description="Browse Verified Poker Video Channels, Live Streamers, And Tournament Broadcast Archives In The Smarter.Poker Video Library With Curated Watch Pages."
                canonical="https://smarter.poker/hub/video-library/channels"
                jsonLd={[breadcrumbs, itemList]}
            />
            <div className="video-library-page">
                <HubPageShell className="video-library" maxWidth={1760} header={header}>
                    <article className="vl-player-directory vl-console-page">
                        <nav className="vl-breadcrumbs" aria-label="Breadcrumb">
                            <Link href="/hub">World Hub</Link>
                            <span aria-hidden="true">/</span>
                            <Link href="/hub/video-library">Video Library</Link>
                            <span aria-hidden="true">/</span>
                            <span aria-current="page">Poker Channels</span>
                        </nav>
                        <VideoLibraryWorkspaceHeader title="Poker Video Channels" eyebrow="Video Library" emblem="channel" helpId="channels" helpSteps={CHANNELS_HELP_STEPS} />
                        <section className="vl-console-frame" data-tutorial="channel-directory" aria-label="Poker Channels Directory">
                            {channels.length > 0 ? (
                                <nav className="vl-channel-directory-links" aria-label="Poker Channels">
                                    {channels.map(ch => {
                                        const initials = (ch.name || ch.id || '').split(' ').map(w => w[0]).join('').slice(0, 2).toUpperCase();
                                        const isPokerChannel = !ch?.topic || ch.topic === 'poker';
                                        return (
                                            <Link key={ch.id} className="vl-channel-directory-card" href={ch.path} rel={isPokerChannel ? undefined : 'nofollow'} prefetch={isPokerChannel ? undefined : false}>
                                                <span className="vl-channel-directory-logo" aria-hidden="true">
                                                    {ch.logo ? (
                                                        <img src={ch.logo} alt="" width={96} height={96} loading="lazy" decoding="async" />
                                                    ) : (
                                                        <span>{initials}</span>
                                                    )}
                                                </span>
                                                <span className="vl-channel-directory-name">{ch.name}</span>
                                            </Link>
                                        );
                                    })}
                                </nav>
                            ) : (
                                <p className="vl-console-copy">Browse All Verified Channels Directly From The <Link href="/hub/video-library">Poker Video Library</Link>.</p>
                            )}
                        </section>
                        <div style={{ marginTop: 24 }}>
                            <SmarterAccountUnlockGate
                                variant="video-drill"
                                context="video-library-channels-index"
                                redirectPath="/hub/video-library/channels"
                            />
                        </div>
                    </article>
                </HubPageShell>
            </div>
        </>
    );
}
