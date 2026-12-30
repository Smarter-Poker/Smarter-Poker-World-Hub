/**
 * Poker Odds Calculator Dedicated Clean URL Lander -- /tools/poker-odds-calculator
 * ==============================================================================
 * Dedicated, indexable root tool lander capturing "poker odds calculator",
 * "free poker equity calculator", and multiway game odds queries.
 * Re-exports the complete PokerToolsPage application with canonical alignment.
 */

import PokerToolsPage from '../hub/poker-tools';
import AiQuickAnswerBox from '../../src/components/seo/AiQuickAnswerBox';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterCalculatorSaveBar from '../../src/components/seo/SmarterCalculatorSaveBar';
import SmarterShareableResultCard from '../../src/components/seo/SmarterShareableResultCard';
import SmarterExitIntentOffer from '../../src/components/seo/SmarterExitIntentOffer';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import ProductVideo from '../../src/components/seo/ProductVideo';
import NextStepSessionChain from '../../src/components/seo/NextStepSessionChain';
import GrowthContextualSeoBridge from '../../src/components/growth/GrowthContextualSeoBridge';
import { useRouter } from 'next/router';
import { isEmbedQuery } from '../../src/lib/seo/embedMode.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';

export async function getServerSideProps({ req, res, query }) {
    const acceptHeader = String(req?.headers?.accept || '');
    const isMarkdownRequested =
        acceptHeader.includes('text/markdown') ||
        query?.format === 'md' ||
        req?.url?.includes('format=md');
    if (isMarkdownRequested) {
        const { renderPokerOddsCalculatorMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
        const mdContent = renderPokerOddsCalculatorMarkdown({
            // The calculator's own deep link is zero-based (h0, h1); hand1 / hand2 and
            // the older one-based h1 / h2 are still accepted.
            hand1: query?.hand1 || query?.h0 || (query?.h2 ? query?.h1 : '') || '',
            hand2: query?.hand2 || (query?.h0 ? query?.h1 : query?.h2) || '',
            board: query?.board || '',
            pot: query?.pot || '',
            call: query?.call || '',
        });
        res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
        res.setHeader('Vary', 'Accept');
        res.write(mdContent);
        res.end();
        return { props: {} };
    }
    setPublicSeoHtmlCache(res, { req });
    return { props: {} };
}

export default function PokerOddsCalculatorLander() {
    // Framed on another site, only the calculator and its credit line belong.
    const { query } = useRouter();
    if (isEmbedQuery(query?.embed)) return <PokerToolsPage />;
    return (
        <>
            <PokerToolsPage />
            <section
                aria-label="Free Smarter.Poker Account Unlock"
                style={{ background: '#070b14', padding: '8px 20px 48px' }}
            >
                <div style={{ maxWidth: 1020, margin: '0 auto' }}>
                    <AiQuickAnswerBox
                        label="Quick Answer: Free Multiway Poker Odds Calculator (2027)"
                        summary="Smarter.Poker's Browser Equity Engine Calculates Exact Hold'Em, PLO4, PLO5, PLO6, Stud, And Razz Matchup Probabilities With Dead Cards, Multiway Pots, And Instant Board Runouts."
                        links={[
                            { href: '/tools/icm-calculator', label: 'Tournament ICM Calculator' },
                            { href: '/tools/pot-odds-calculator', label: 'Pot Odds & MDF Calculator' },
                            { href: '/daily-spot', label: 'Daily GTO Poker Spot' },
                        ]}
                    />
                    <ProductVideo slug="plo5-plo6-odds-calculator" />
                    <SmarterCalculatorSaveBar
                        toolSlug="poker-odds-calculator"
                        toolName="Poker Odds Calculator"
                        eyebrow="Free Equity Cloud Sync"
                        title="Save This Equity Matchup To Your Free Cloud Account"
                        description="Keep Multiway Hold'Em, PLO4, PLO5 & PLO6 Equity Simulations Synced Across Phone & Desktop."
                        ctaLabel="Save Odds Spot Free"
                        summaryText="Multiway Hold'Em, PLO4 & PLO5 Equity Matchup"
                        redirectPath="/tools/poker-odds-calculator"
                    />
                    <SmarterShareableResultCard
                        path="/tools/poker-odds-calculator"
                        campaignSlug="poker-odds-calculator"
                        title="Share This Poker Equity Matchup With Your Study Group"
                        shareText="Run Free Hold'Em & PLO Poker Odds Matchups On Smarter.Poker!"
                        ctaLabel="Save Odds Spots & Get 500 Free Diamonds"
                    />
                    <SmarterExitIntentOffer
                        context="tools-poker-odds-calculator"
                        redirectPath="/tools/poker-odds-calculator"
                        headline="Before You Go: Save Your Poker Odds & Claim 500 Free Diamonds"
                        subline="Keep Hold'Em, PLO4, PLO5 & PLO6 Equity Spots Synced + Play KINGS CLUB Free."
                    />
                    <NextStepSessionChain
                        heading="Continue Studying Poker Math On Smarter.Poker"
                        steps={[
                            { href: '/tools/icm-calculator', label: 'Tournament ICM Calculator' },
                            { href: '/tools/pot-odds-calculator', label: 'Pot Odds & MDF Calculator' },
                            { href: '/daily-spot', label: 'Daily GTO Poker Spot' },
                            { href: '/auth/signup?redirect=/tools/poker-odds-calculator&src=session-chain', label: 'Free Account + 500 Diamonds' },
                        ]}
                    />
                    <SmarterAccountUnlockGate
                        variant="calculator-pro"
                        context="tools-poker-odds-calculator"
                        redirectPath="/tools/poker-odds-calculator"
                    />
                    <GrowthContextualSeoBridge
                        kind="tool"
                        slug="poker-odds-calculator"
                        title="Poker Odds Calculator"
                    />
                    <CitationBacklinkBox
                        title="Poker Odds Calculator"
                        canonicalPath="/tools/poker-odds-calculator"
                    />
                </div>
            </section>
        </>
    );
}
