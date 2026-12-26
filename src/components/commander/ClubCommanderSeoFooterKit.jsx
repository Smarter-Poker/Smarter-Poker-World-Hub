import React from 'react';
import AiQuickAnswerBox from '../seo/AiQuickAnswerBox';
import SmarterConversionCta from '../seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../seo/SmarterAccountUnlockGate';
import AiPromptLauncher from '../seo/AiPromptLauncher';
import CitationBacklinkBox from '../seo/CitationBacklinkBox';
import SmarterExitIntentOffer from '../seo/SmarterExitIntentOffer';

/**
 * Shared #SMARTERDESIGN SEO / AEO / GEO / B2B CRO Footer Kit for Club Commander pages.
 * Renders quotable AI Quick Answer, B2B Claim Venue / Demo CTA, Live Venue Intel
 * Account Gate, AI Prompt Launcher, Citation Backlink Box, and respectful 1x/7-day
 * B2B Exit-Intent Offer across the entire Club Commander fleet.
 */
export default function ClubCommanderSeoFooterKit({
  canonicalPath = '/club-commander',
  title = 'Club Commander Poker Room Management Software',
  summary = 'Club Commander By Smarter.Poker Is Cloud-Based Poker Room Management Software With Mobile Waitlists, Smart TV Tournament Clocks, Hourly Comps, High-Hand Jackpots, And Embeddable Room Widgets Starting At $49 A Month After A $1 First Month.',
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
          description="Claim Your Venue Listing Or Explore The Interactive Club Commander Demo. Cloud-Based Cardroom Operations From $49 A Month After A $1 First Month With Zero Proprietary Servers."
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
