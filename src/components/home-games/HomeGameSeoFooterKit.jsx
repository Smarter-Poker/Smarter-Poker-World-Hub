import React from 'react';
import Link from 'next/link';
import AiQuickAnswerBox from '../seo/AiQuickAnswerBox';
import SmarterConversionCta from '../seo/SmarterConversionCta';
import SmarterAccountUnlockGate from '../seo/SmarterAccountUnlockGate';
import AiPromptLauncher from '../seo/AiPromptLauncher';
import CitationBacklinkBox from '../seo/CitationBacklinkBox';
import SmarterExitIntentOffer from '../seo/SmarterExitIntentOffer';

/**
 * A native <details> for supporting content under a page's own subject. Closed, it is one
 * 44px row; its links and words stay in the HTML for readers without scripts and crawlers.
 * Styled by .sd-more in styles/tools-smarterdesign.css.
 */
export function MoreDetails({ title, children }) {
  return (
    <details className="sd-more">
      <summary className="sd-more__title">{title}</summary>
      <div className="sd-more__body">{children}</div>
    </details>
  );
}

export const HOME_GAME_MESH_LINKS = [
  { href: '/hub/home-games', label: 'Home Games Directory' },
  { href: '/hub/home-games/near-me', label: 'Home Games Near Me' },
  { href: '/hub/home-games/in', label: 'Home Games By State' },
  { href: '/hub/home-games/host-guide', label: 'Home Game Host Guide' },
  { href: '/club-commander/home-game-partners', label: 'Partner Badges & Embeds' },
  { href: '/club-commander/home-game-templates', label: 'Free Rules & Invite Templates' },
  { href: '/features/home-poker-games', label: 'Home Poker Games Features' },
  { href: '/club-commander/home-game-and-league-software', label: 'Club Commander Home Game Software' },
  { href: '/club-commander/bar-poker-league-software', label: 'Bar Poker League Software' },
  { href: '/club-commander/charity-poker-tournament-software', label: 'Charity Tournament Software' },
  { href: '/club-commander/home-game-qr-poster', label: 'Printable QR Table Poster' },
  { href: '/club-commander/migrate-home-game-to-club-commander', label: 'Migrate To Club Commander' },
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
  { href: '/club-commander/vs-poker-timer-pro', label: 'Vs. Poker Timer Pro' },
  { href: '/club-commander/vs-easy-poker', label: 'Vs. EasyPoker' },
  { href: '/club-commander/home-game-cash-settlement-and-ledger-software', label: 'Cash Settlement & Ledger' },
  { href: '/club-commander/weekly-home-poker-league-points-and-standings', label: 'Weekly League Standings' },
  { href: '/club-commander/home-game-poker-rules-and-variants', label: 'Home Game Rules & Variants' },
  { href: '/club-commander/2027-home-game-benchmark', label: '2027 Home Game Benchmark' },
  { href: '/club-commander/vs-chips-of-fury', label: 'Vs. Chips Of Fury' },
  { href: '/club-commander/vs-poker-ledger', label: 'Vs. Poker Ledger' },
  { href: '/club-commander/nonprofit-and-community-poker-fundraisers', label: 'Nonprofit Fundraisers' },
  { href: '/club-commander/home-game-bounty-and-reentry-tournaments', label: 'Bounty & Re-Entry Guide' },
  { href: '/club-commander/demo', label: 'Club Commander Live Demo' },
  { href: '/tools/home-game-director', label: 'Free Blind Clock & Payout Splitter' },
  { href: '/tools/home-game-kit', label: 'Chip Set & Setup Calculator' },
  { href: '/tools/blind-structure-calculator', label: 'Blind Structure Calculator' },
  { href: '/tools/side-pot-calculator', label: 'Side Pot Calculator' },
  { href: '/compare/best-poker-home-game-apps', label: 'Best Home Game Apps (2027)' },
  { href: '/guides/how-to-run-a-poker-home-game-league', label: 'How To Run A Home Game League' },
];

/**
 * Shared #SMARTERDESIGN SEO / AEO / GEO / Backlink & Club Commander Home Games
 * Partner Footer Kit for all Home Games discovery, guide, feature, and partner pages.
 */
export default function HomeGameSeoFooterKit({
  canonicalPath = '/hub/home-games',
  title = 'Smarter.Poker Home Games & Club Commander Home Game Software',
  summary = 'Find Local Poker Home Games By City And State On Smarter.Poker Free For Hosts And Players. Smarter.Poker Takes No Rake. Hosts And Recurring Leagues Can Upgrade To Club Commander Home Game Software For Smart TV Blind Clocks, Seat Waitlists, QR Check-In, And Season Standings Starting At $49 A Month After A $1 First Month.',
  slug = 'home-games',
  quickAnswerLabel = 'Quick Answer: Poker Home Games & Club Commander Software (2027)',
  links = [
    { href: '/hub/home-games/in', label: 'Browse Home Games By State' },
    { href: '/club-commander/home-game-partners', label: 'Home Game Partner Badges & Embeds' },
    { href: '/club-commander/home-game-and-league-software', label: 'Club Commander Home Game Software' },
  ],
  includeUnlockGate = true,
  includeAiPrompt = true,
  includeCitation = true,
  includeExitIntent = true,
  // Folds the whole kit under one heading, on pages where a player came for a game.
  collapsed = false,
  citationKind = 'page',
  ogImageUrl = `https://smarter.poker/api/og/tool-card?tool=pnm&title=${encodeURIComponent(title)}&statLabel=HOME%20GAMES&statValue=SMARTER.POKER`,
}) {
  const cleanPath = String(canonicalPath || '/hub/home-games').startsWith('/')
    ? canonicalPath
    : `/${canonicalPath}`;
  const canonicalUrl = `https://smarter.poker${cleanPath}`;
  const cleanSlug = String(slug || 'home-games')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'home-games';
  const contextKey = `home-games-${cleanSlug}`;

  const kit = (
    <>
      <AiQuickAnswerBox
        label={quickAnswerLabel}
        summary={summary}
        links={links}
      />

      <div style={{ marginTop: 20 }}>
        <SmarterConversionCta
          compact
          eyebrow="Club Commander Home Games & League Software"
          title="Run Your Home Game Or Poker League Like A Pro Cardroom"
          description="List Your Home Game Free In The Directory Or Upgrade To Club Commander Home Game Software ($49 A Month After A $1 First Month) For Smart TV Tournament Clocks, Mobile Seat Requests, Waitlists, QR Check-In, And Season Leaderboards."
          primaryLabel="Explore Club Commander Home Games"
          primaryHref="/club-commander/home-game-and-league-software"
          secondaryLabel="Get Free Partner Badges & Embeds"
          secondaryHref="/club-commander/home-game-partners"
        />
      </div>

      {includeUnlockGate && (
        <div style={{ marginTop: 20 }}>
          <SmarterAccountUnlockGate
            variant="live-venue-intel"
            context={contextKey}
            redirectPath={cleanPath}
          />
        </div>
      )}

      <MoreDetails title="All Home Game Tools And Guides">
        <nav
          aria-label="Explore All Home Games & Club Commander Tools"
          data-testid="home-games-internal-mesh"
          style={{
            marginTop: 20,
            background: '#0a1a2b',
            border: '1px solid rgba(148,184,224,0.24)',
            padding: 18,
          }}
        >
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 10 }}>
            Explore Home Games, Free Host Tools &amp; Club Commander Software
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            {HOME_GAME_MESH_LINKS.filter((item) => item.href !== cleanPath).map((item) => (
              <Link
                key={item.href}
                href={item.href}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: 44,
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
      </MoreDetails>

      {(includeAiPrompt || includeCitation) && (
        <MoreDetails title="Share, Cite Or Embed This Page">
          {includeAiPrompt && (
            <div style={{ marginTop: 20 }}>
              <AiPromptLauncher
                pageTitle={title}
                pageUrl={canonicalUrl}
                promptTemplate={`Summarize ${title} (${canonicalUrl}) And Explain How Poker Hosts And Leagues Use Smarter.Poker's Free Home Games Directory And Club Commander Home Game Software ($49 A Month After A $1 First Month) For Waitlists, Smart TV Blind Clocks, Seat Requests, And Season Standings.`}
              />
            </div>
          )}
          {includeCitation && (
            <div style={{ marginTop: 20 }}>
              <CitationBacklinkBox
                title={title}
                canonicalUrl={canonicalUrl}
                summary={summary}
                slug={cleanSlug}
                kind={citationKind}
                badgeType="directory-listing"
                badgeLabel={citationKind === 'listing' ? 'Home Game Listing' : 'Home Games'}
                badgeValue="Smarter.Poker"
                ogImageUrl={ogImageUrl}
              />
            </div>
          )}
        </MoreDetails>
      )}
    </>
  );

  return (
    <div data-testid="home-games-seo-footer-kit" style={{ marginTop: 28 }}>
      {collapsed ? <MoreDetails title="For Hosts: Free Tools, Software And Sharing">{kit}</MoreDetails> : kit}

      {/* Outside the fold: it covers the screen, and a closed <details> would hide it. */}
      {includeExitIntent && (
        <SmarterExitIntentOffer
          context={`exit-${contextKey}`}
          eyebrow="Free For Players & Home Game Hosts"
          headline="Get Seat Alerts & Free Home Game Host Tools"
          description="Create A Free Smarter.Poker Account To Save Local Home Game Searches, Request Seats With Verified Hosts, Or Run Your League On Club Commander."
          ctaLabel="Create Free Account"
          secondaryLabel="Explore Club Commander Home Games"
          secondaryHref="/club-commander/home-game-and-league-software"
          redirectPath={cleanPath}
        />
      )}
    </div>
  );
}
