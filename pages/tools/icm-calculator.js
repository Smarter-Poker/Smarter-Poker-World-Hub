/**
 * Tournament ICM Calculator Dedicated Clean URL Lander -- /tools/icm-calculator
 * ==============================================================================
 * Dedicated, indexable root tool lander capturing "ICM calculator",
 * "tournament ICM equity calculator", and bubble factor decision queries.
 * Re-exports the complete ICMCalculatorPage application with canonical alignment.
 */

import React, { useState, useEffect, useMemo } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import ICMCalculatorPage from '../hub/training/icm-calculator';
import AiQuickAnswerBox from '../../src/components/seo/AiQuickAnswerBox';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import SmarterCalculatorSaveBar from '../../src/components/seo/SmarterCalculatorSaveBar';
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
import SmarterShareableResultCard from '../../src/components/seo/SmarterShareableResultCard';
import SmarterExitIntentOffer from '../../src/components/seo/SmarterExitIntentOffer';
import CitationBacklinkBox from '../../src/components/seo/CitationBacklinkBox';
import NextStepSessionChain from '../../src/components/seo/NextStepSessionChain';
import GrowthContextualSeoBridge from '../../src/components/growth/GrowthContextualSeoBridge';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';

export async function getServerSideProps({ req, res, query }) {
    const acceptHeader = String(req?.headers?.accept || '');
    const isMarkdownRequested =
        acceptHeader.includes('text/markdown') ||
        query?.format === 'md' ||
        req?.url?.includes('format=md');
    if (isMarkdownRequested) {
        const { renderIcmCalculatorMarkdown } = await import('../../src/lib/seo/markdownIngestion.mjs');
        const mdContent = renderIcmCalculatorMarkdown({
            stacks: query?.stacks || '',
            payouts: query?.payouts || query?.prizes || '',
            prizePool: query?.prizePool,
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

function parseIcmHandoffParams(paramsLike) {
    const getVal = (key) => {
        if (!paramsLike) return '';
        if (typeof paramsLike.get === 'function') return paramsLike.get(key) || '';
        const raw = paramsLike[key];
        return Array.isArray(raw) ? raw[0] || '' : String(raw ?? '');
    };
    const rawStacks = getVal('stacks');
    const parsedStacks = rawStacks
        ? rawStacks
              .split(',')
              .map((s) => Math.max(0, parseInt(s.trim(), 10) || 0))
              .filter((n) => n > 0)
              .slice(0, 9)
        : [];
    const players = parsedStacks.length >= 2 ? parsedStacks.length : 4;
    let prizePool = 1000;
    const rawPool = Number(getVal('prizePool'));
    const rawPayouts = getVal('payouts') || getVal('prizes');
    if (Number.isFinite(rawPool) && rawPool > 0) {
        prizePool = Math.round(rawPool);
    } else if (rawPayouts) {
        const sum = rawPayouts
            .split(',')
            .map((p) => Math.max(0, parseFloat(p.trim()) || 0))
            .reduce((acc, v) => acc + v, 0);
        if (sum > 105) prizePool = Math.round(sum);
    }
    const rawPko = getVal('pko').trim().toLowerCase();
    const pko = rawPko === '0' || rawPko === 'false' ? false : true;
    return { players, prizePool, pko };
}

export default function ICMCalculatorLander() {
    const router = useRouter();
    const [icmHandoff, setIcmHandoff] = useState({ players: 4, prizePool: 1000, pko: true });

    useEffect(() => {
        if (!router.isReady) return;
        setIcmHandoff(parseIcmHandoffParams(router.query));
    }, [router.isReady, router.query]);

    useEffect(() => {
        if (typeof window === 'undefined') return undefined;
        const syncFromUrl = () => {
            setIcmHandoff(parseIcmHandoffParams(new URLSearchParams(window.location.search || '')));
        };
        window.addEventListener('smarterpoker:urlchange', syncFromUrl);
        window.addEventListener('popstate', syncFromUrl);
        return () => {
            window.removeEventListener('smarterpoker:urlchange', syncFromUrl);
            window.removeEventListener('popstate', syncFromUrl);
        };
    }, []);

    const icmEstimatedBuyIn = Math.max(10, Math.round(icmHandoff.prizePool / Math.max(2, icmHandoff.players)));
    const icmHomeGameHref = useMemo(() => {
        const handoffTitle = icmHandoff.pko
            ? `${icmHandoff.players}-Player PKO Tournament Night`
            : `${icmHandoff.players}-Player ICM Tournament Night`;
        return `/start/home-game?players=${encodeURIComponent(String(icmHandoff.players))}&buyIn=${encodeURIComponent(String(icmEstimatedBuyIn))}&title=${encodeURIComponent(handoffTitle)}`;
    }, [icmHandoff.players, icmHandoff.pko, icmEstimatedBuyIn]);

    return (
        <>
            <div style={{ background: '#070b14', padding: '10px 20px 0' }}>
                <div style={{ maxWidth: 1020, margin: '0 auto' }}>
                    <SmarterScheduleAlertBar
                        variant="icm"
                        label="Tournament ICM Calculator"
                        redirectPath="/tools/icm-calculator"
                    />
                </div>
            </div>
            <ICMCalculatorPage />
            <section
                aria-label="Free Smarter.Poker Account Unlock"
                style={{ background: '#070b14', padding: '8px 20px 48px' }}
            >
                <div style={{ maxWidth: 1020, margin: '0 auto' }}>
                    <div className="smarterdesign">
                        <div className="sd-card">
                            <section className="sd-panel" aria-label="Live Home Game TV Clock And QR Handoff">
                                <h2 className="sd-section-title">
                                    Host This {icmHandoff.players}-Player Tournament Setup Live
                                </h2>
                                <p className="sd-ai-launcher-desc">
                                    Send Your {icmHandoff.players}-Seat Stack Setup And ${icmEstimatedBuyIn} Estimated Buy-In Straight Into A Full-Screen Smart TV Blind Clock And Printable 4-Up QR Table Tents.
                                </p>
                                <div className="sd-tool-actions">
                                    <Link href={icmHomeGameHref} className="sd-button sd-primary">
                                        Launch This Setup On A Live TV Clock &amp; Printable QR Tents
                                    </Link>
                                </div>
                            </section>
                        </div>
                    </div>
                    <AiQuickAnswerBox
                        label="Quick Answer: Free Tournament ICM Calculator (2027)"
                        summary="Smarter.Poker's Malmuth-Harville ICM Calculator Computes Exact Final-Table Dollar Equity, Bubble Factors, Risk Premiums, And Deal Chop Payouts Directly In Your Browser."
                        links={[
                            { href: '/tools/poker-odds-calculator', label: 'Poker Odds Calculator' },
                            { href: '/daily-tournaments', label: 'Daily Poker Tournaments' },
                            { href: '/poker-series/2027', label: '2027 Tournament Series' },
                        ]}
                    />
                    <SmarterCalculatorSaveBar
                        toolSlug="icm-calculator"
                        toolName="Tournament ICM Calculator"
                        eyebrow="Free ICM Spot Sync"
                        title="Save This Final-Table ICM Bubble Spot Free"
                        description="Store Final-Table Payout Structures, Compare Deal Chop Equity & Practice Live Bubble Drills."
                        ctaLabel="Save ICM Spot Free"
                        summaryText="Final-Table ICM Equity & Bubble Factor Spot"
                        redirectPath="/tools/icm-calculator"
                    />
                    <SmarterShareableResultCard
                        path="/tools/icm-calculator"
                        campaignSlug="icm-calculator"
                        title="Share This Final-Table ICM Spot With Your Study Group"
                        shareText="Check Out This Tournament ICM Bubble Spot On Smarter.Poker!"
                        ctaLabel="Save ICM Spots & Get 500 Free Diamonds"
                    />
                    <SmarterExitIntentOffer
                        context="tools-icm-calculator"
                        redirectPath="/tools/icm-calculator"
                        headline="Before You Go: Save Unlimited ICM Spots & Get 500 Free Diamonds"
                        subline="Sync Final-Table Bubble Calculations, 107 GTO Games & Play KINGS CLUB Free."
                    />
                    <NextStepSessionChain
                        heading="Continue Studying Tournament Strategy On Smarter.Poker"
                        steps={[
                            { href: '/tools/poker-odds-calculator', label: 'Multiway Poker Odds Calculator' },
                            { href: '/daily-tournaments', label: 'Daily Poker Tournaments' },
                            { href: '/tools/bankroll-calculator', label: 'Bankroll & Risk Of Ruin Calculator' },
                            { href: '/auth/signup?redirect=/tools/icm-calculator&src=session-chain', label: 'Free Account + 500 Diamonds' },
                        ]}
                    />
                    <SmarterAccountUnlockGate
                        variant="calculator-pro"
                        context="tools-icm-calculator"
                        redirectPath="/tools/icm-calculator"
                    />
                    <GrowthContextualSeoBridge
                        kind="tool"
                        slug="icm-calculator"
                        title="Tournament ICM Calculator"
                    />
                    <CitationBacklinkBox
                        title="Tournament ICM Calculator"
                        canonicalPath="/tools/icm-calculator"
                    />
                </div>
            </section>
        </>
    );
}
