import React from 'react';
import Link from 'next/link';
import AiQuickAnswerBox from '../seo/AiQuickAnswerBox';
import SmarterConversionCta from '../seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../seo/SmarterAccountUnlockGate';
import AiPromptLauncher from '../seo/AiPromptLauncher';
import CitationBacklinkBox from '../seo/CitationBacklinkBox';
import SmarterExitIntentOffer from '../seo/SmarterExitIntentOffer';

const COMMANDER_MESH_LINKS = [
  { href: '/club-commander', label: 'Club Commander Overview' },
  { href: '/club-commander/demo', label: 'Interactive Demo' },
  { href: '/club-commander/compare', label: 'Vs. Bravo & PokerAtlas' },
  { href: '/club-commander/best-poker-room-management-software', label: 'Best Room Software (2027)' },
  { href: '/club-commander/2027-cardroom-benchmark', label: '2027 Cardroom Benchmark' },
  { href: '/club-commander/startup-cost-calculator', label: 'Startup Cost Calculator' },
  { href: '/club-commander/poker-room-roi-calculator', label: 'Room Software ROI Calculator' },
  { href: '/club-commander/room-audit', label: 'Room Discoverability Audit' },
  { href: '/club-commander/blind-structures', label: 'Blind Structures' },
  { href: '/club-commander/payout-structures', label: 'Payout Structures' },
  { href: '/club-commander/hardware-guide', label: 'Hardware & Smart TV Guide' },
  { href: '/club-commander/templates', label: 'Operator Templates' },
  { href: '/club-commander/qr-posters', label: 'Waitlist QR Posters' },
  { href: '/club-commander/badges', label: 'Room Trust Badges' },
  { href: '/club-commander/home-game-and-league-software', label: 'Home Game & League Software' },
  { href: '/club-commander/home-game-partners', label: 'Home Game Partner Badges' },
  { href: '/club-commander/home-game-templates', label: 'Home Game Host Templates' },
  { href: '/club-commander/bar-poker-league-software', label: 'Bar Poker League Software' },
  { href: '/club-commander/charity-poker-tournament-software', label: 'Charity Tournament Software' },
  { href: '/club-commander/home-game-qr-poster', label: 'Home Game QR Poster' },
  { href: '/club-commander/migrate-home-game-to-club-commander', label: 'Migrate Home Game' },
  { href: '/club-commander/vs-blind-valet', label: 'Vs. Blind Valet' },
  { href: '/club-commander/vs-pokernow', label: 'Vs. PokerNow' },
  { href: '/club-commander/vs-blinds-are-up', label: 'Vs. Blinds Are Up' },
  { href: '/club-commander/vs-pokerrrr-2', label: 'Vs. Pokerrrr 2' },
  { href: '/club-commander/vs-pokerbros', label: 'Vs. PokerBROS' },
  { href: '/club-commander/vs-clubgg', label: 'Vs. ClubGG' },
  { href: '/club-commander/corporate-and-office-poker-nights', label: 'Corporate & Office Poker Nights' },
  { href: '/club-commander/vs-pppoker', label: 'Vs. PPPoker' },
  { href: '/club-commander/college-and-fraternity-poker-nights', label: 'College & Campus Poker' },
  { href: '/club-commander/bachelor-party-and-private-event-poker', label: 'Bachelor Party & Private Events' },
  { href: '/club-commander/api-docs', label: 'API & Embed Docs' },
  { href: '/club-commander/international', label: 'International Markets' },
];

/**
 * Shared #SMARTERDESIGN SEO / AEO / GEO / B2B CRO Footer Kit for Club Commander pages.
 * Renders quotable AI Quick Answer, B2B Claim Venue / Demo CTA, Live Venue Intel
 * Account Gate, AI Prompt Launcher, Citation Backlink Box, and respectful 1x/7-day
 * B2B Exit-Intent Offer across the entire Club Commander fleet.
 */
export default function ClubCommanderSeoFooterKit({
  canonicalPath = '/club-commander',
  title = 'Club Commander Poker Room Management Software',
  summary = 'Club Commander By Smarter.Poker Is Cloud-Based Poker Room Management Software With Mobile Waitlists, Smart TV Tournament Clocks, Hourly Comps, High-Hand Jackpots, And Embeddable Room Widgets Starting At $199 A Month After A $1 First Month, And Free For Home Games.',
  slug = 'club-commander',
  quickAnswerLabel = 'Quick Answer: Club Commander Cardroom Software (2027)',
  links = [
    { href: '/club-commander', label: 'Club Commander Overview' },
    { href: '/club-commander/demo', label: 'Interactive Club Commander Demo' },
    { href: '/club-commander/best-poker-room-management-software', label: 'Compare Cardroom Software' },
    { href: '/hub/poker-near-me/claim-venue', label: 'Claim Your Poker Room' },
  ],
}) {
  const cleanPath = String(canonicalPath || '/club-commander').startsWith('/')
    ? canonicalPath
    : `/${canonicalPath}`;
  const canonicalUrl = `https://smarter.poker${cleanPath}`;
  const cleanSlug = String(slug || 'club-commander')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'club-commander';
  const contextKey = `club-commander-${cleanSlug}`;

  return (
    <div data-testid="club-commander-seo-footer-kit" style={{ marginTop: 28 }}>
      <AiQuickAnswerBox
        label={quickAnswerLabel}
        summary={summary}
        links={links}
      />

      <div style={{ marginTop: 20 }}>
        <SmarterConversionCta
          compact
          eyebrow="Club Commander B2B Cardroom Suite"
          title="Upgrade Your Poker Room Waitlists, Tournament Clocks & Comps"
          description="Claim Your Venue Listing Or Explore The Interactive Club Commander Demo. Cloud-Based Cardroom Operations From $199 A Month After A $1 First Month, Free For Home Games, With Zero Proprietary Servers."
          primaryLabel="Claim Your Poker Room"
          primaryHref="/hub/poker-near-me/claim-venue"
          secondaryLabel="Try Interactive Demo"
          secondaryHref="/club-commander/demo"
        />
      </div>

      <div style={{ marginTop: 20 }}>
        <SmarterAccountUnlockGate
          variant="live-venue-intel"
          context={contextKey}
          redirectPath={cleanPath}
        />
      </div>

      <nav
        aria-label="Explore All Club Commander Operator Tools"
        data-testid="club-commander-internal-mesh"
        style={{
          marginTop: 20,
          background: '#0a1a2b',
          border: '1px solid rgba(148,184,224,0.24)',
          padding: 18,
        }}
      >
        <div style={{ fontSize: 11.5, fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10 }}>
          Explore All Club Commander B2B Tools &amp; Guides
        </div>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          {COMMANDER_MESH_LINKS.filter((item) => item.href !== cleanPath).map((item) => (
            <Link
              key={item.href}
              href={item.href}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 38,
                padding: '6px 12px',
                background: '#06101f',
                border: '1px solid rgba(56, 189, 248, 0.3)',
                color: '#cbd5e1',
                fontSize: 12.5,
                fontWeight: 700,
                textDecoration: 'none',
              }}
            >
              {item.label}
            </Link>
          ))}
        </div>
      </nav>

      <div style={{ marginTop: 20 }}>
        <AiPromptLauncher
          title={title}
          canonicalUrl={canonicalUrl}
          markdownUrl={`${canonicalUrl}?format=md`}
        />
      </div>

      <div style={{ marginTop: 20 }}>
        <CitationBacklinkBox
          title={title}
          canonicalUrl={canonicalUrl}
          badgeType="research"
          badgeLabel="Club Commander B2B"
          badgeValue="Smarter.Poker Cardroom Suite"
          summary={summary}
          publishedYear="2026"
          slug={contextKey}
        />
      </div>

      <SmarterExitIntentOffer
        context={contextKey}
        redirectPath="/hub/poker-near-me/claim-venue"
        headline="Before You Go: Claim Your Poker Room On Club Commander"
        subline="Create Your Smarter.Poker Operator Account To Manage Live Waitlists, Smart TV Tournament Clocks, And Room Embeds."
      />
    </div>
  );
}
