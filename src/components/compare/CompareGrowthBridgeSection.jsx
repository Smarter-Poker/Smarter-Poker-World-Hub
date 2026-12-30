import React from 'react';
import Link from 'next/link';
import GrowthContextualSeoBridge from '../growth/GrowthContextualSeoBridge';

const VERTICAL_ROLE_MAP = Object.freeze({
  poker_clubs: 'club_manager',
  bar_leagues: 'bar_league_director',
  creators: 'creator_partner',
  online_players: 'online_player',
  charities: 'charity_organizer',
  home_games: 'host',
});

const VERTICAL_BRIDGE_META = {
  charities: {
    eyebrow: 'Nonprofit Charity Poker Gala & Table Sponsorship Suite',
    heading: 'Plan A 3.5-Hour Charity Poker Fundraiser With Table Sponsorships & 50-State Guides',
    subcopy:
      'Model Net Fundraising Proceeds, Choose Cash Split Or Donated Prize-In-Kind Format, And Publish A Free Donor Seat & Table-Sponsor RSVP Page.',
    links: (utmMedium, campaign) => [
      {
        href: `/start/charity-poker?utm_source=world_hub_internal&utm_medium=${utmMedium}&utm_campaign=${campaign}`,
        label: 'Plan A Charity Poker Fundraiser',
        primary: true,
      },
      {
        href: `/charity?utm_source=world_hub_internal&utm_medium=${utmMedium}&utm_campaign=${campaign}`,
        label: 'Browse Public Charity Poker Directory',
        primary: false,
      },
    ],
  },
  poker_clubs: {
    eyebrow: 'Poker Room & Card Club Operator Suite',
    heading: 'Check Live Local Player Demand & Test-Drive Club Commander On Any iPad Or Smart TV',
    subcopy:
      'Claim Your Listed Poker Room Profile At Zero Cost, View Local Reverse-Demand Waitlist Signals, And Launch Floor Waitlists Plus 4K Tournament Clocks Without Proprietary Kiosks.',
    bridgeSlug: 'blind-structure-calculator',
    links: (utmMedium, campaign) => [
      {
        href: `/start/poker-club?utm_source=world_hub_internal&utm_medium=${utmMedium}&utm_campaign=${campaign}`,
        label: 'Check Local Room Demand & Claim Listing',
        primary: true,
      },
      {
        href: `/club-commander/demo?utm_source=world_hub_internal&utm_medium=${utmMedium}&utm_campaign=${campaign}`,
        label: 'Launch Interactive Club Commander Demo',
        primary: false,
      },
    ],
  },
  home_games: {
    eyebrow: 'No-Cost Home Game Host & TV Blind Clock Kit',
    heading: 'Run Your Next Home Poker Night With A Live Smart-TV Blind Clock & Printable QR Table-Tents',
    subcopy:
      'Calculate Exact Starting Chip Stacks, Project Live Blinds And Antes On Any Living-Room TV, And Seat Guests Via Zero-Download Mobile QR Check-In.',
    bridgeSlug: 'home-game-director',
    links: (utmMedium, campaign) => [
      {
        href: `/start/home-game?utm_source=world_hub_internal&utm_medium=${utmMedium}&utm_campaign=${campaign}`,
        label: 'Launch Free Home Game TV Clock & QR Kit',
        primary: true,
      },
      {
        href: `/start/bar-league?utm_source=world_hub_internal&utm_medium=${utmMedium}&utm_campaign=${campaign}`,
        label: 'Run A Recurring Points League',
        primary: false,
      },
    ],
  },
  bar_leagues: {
    eyebrow: 'Zero-Fee Bar, Pub & Neighborhood Poker League Suite',
    heading: 'Replace Monthly Group Fees With A Free TV Blind Clock, QR Check-In & Season Leaderboard',
    subcopy:
      'Track Weekly Points Automatically, Display Co-Branded Venue Sponsor Banners On Bar TVs, And Publish Embeddable Season Standings With Zero Organizer Subscription Fees.',
    bridgeSlug: 'home-game-director',
    links: (utmMedium, campaign) => [
      {
        href: `/start/bar-league?utm_source=world_hub_internal&utm_medium=${utmMedium}&utm_campaign=${campaign}`,
        label: 'Launch Free Bar & Pub League Suite',
        primary: true,
      },
      {
        href: `/leagues?utm_source=world_hub_internal&utm_medium=${utmMedium}&utm_campaign=${campaign}`,
        label: 'Browse Public Poker Leagues Directory',
        primary: false,
      },
    ],
  },
  online_players: {
    eyebrow: 'Private Online Club & Rainout Backup Table Kit (18+ Play Credits)',
    heading: 'Host Private Online Club Tables With Friends + Unlock Built-In Hand Replay & TV Clocks',
    subcopy:
      'Spin Up Zero-Download Browser Tables Using Play Credits With No Cash Value (18+) And Keep A Synchronized Live TV Blind Clock Ready For In-Person Poker Nights.',
    bridgeSlug: 'hand-converter',
    links: (utmMedium, campaign) => [
      {
        href: `/start/play-online?utm_source=world_hub_internal&utm_medium=${utmMedium}&utm_campaign=${campaign}`,
        label: 'Launch Private Online Club Table Kit',
        primary: true,
      },
      {
        href: `/start/home-game?utm_source=world_hub_internal&utm_medium=${utmMedium}&utm_campaign=${campaign}`,
        label: 'Get Live Home Game TV Clock & QR Kit',
        primary: false,
      },
    ],
  },
  creators: {
    eyebrow: 'Poker Dealer Ambassador, Streamer & Creator Kit',
    heading: 'Share Free Home Game TV Clocks With Your Players & Track Referred Club Launches',
    subcopy:
      'Dealers, Table Hosts, And Content Creators Get A Personal Referral QR Link, Transparent OBS Stream Overlays, And Instant Home Game TV Clock Kits For Private Nights.',
    bridgeSlug: 'home-game-kit',
    links: (utmMedium, campaign) => [
      {
        href: `/start/creator?utm_source=world_hub_internal&utm_medium=${utmMedium}&utm_campaign=${campaign}`,
        label: 'Unlock Dealer & Creator Ambassador Kit',
        primary: true,
      },
      {
        href: `/start/home-game?utm_source=world_hub_internal&utm_medium=${utmMedium}&utm_campaign=${campaign}`,
        label: 'Launch Free Home Game TV Clock & QR Kit',
        primary: false,
      },
    ],
  },
};

export default function CompareGrowthBridgeSection({
  vertical = 'home_games',
  slug = 'compare',
  title = 'Smarter.Poker Organizer Kit',
  utmMedium = 'compare_bridge',
}) {
  const meta = VERTICAL_BRIDGE_META[vertical] || VERTICAL_BRIDGE_META.home_games;
  const cleanCampaign =
    String(slug || 'compare')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '_')
      .slice(0, 64) || 'compare';
  const cleanMedium = String(utmMedium || 'compare_bridge').trim().toLowerCase() || 'compare_bridge';
  const resolvedRoleType = VERTICAL_ROLE_MAP[vertical] || 'host';
  const actualCompareSlug = String(slug || 'compare').trim().toLowerCase() || 'compare';
  const links = meta.links(cleanMedium, cleanCampaign);

  return (
    <div
      data-testid={`compare-growth-bridge-${vertical}`}
      data-vertical={vertical}
      style={{
        display: 'grid',
        gap: '16px',
        margin: '24px 0',
        minWidth: 0,
        maxWidth: '100%',
      }}
    >
      <section
        aria-label={meta.eyebrow}
        style={{
          background: '#081121',
          border: '1px solid rgba(56, 189, 248, 0.38)',
          borderRadius: 0,
          padding: '20px',
          display: 'grid',
          gap: '12px',
          color: '#f8fafc',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            fontSize: '12px',
            fontWeight: 800,
            letterSpacing: '0.06em',
            color: '#38bdf8',
          }}
        >
          {meta.eyebrow}
        </div>
        <h2 style={{ margin: 0, fontSize: '20px', fontWeight: 800, lineHeight: 1.3, color: '#f8fafc' }}>
          {meta.heading}
        </h2>
        <p style={{ margin: 0, fontSize: '14px', lineHeight: 1.6, color: '#cbd5e1' }}>
          {meta.subcopy}
        </p>
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
          {links.map((lnk) => (
            <Link
              key={lnk.href}
              href={lnk.href}
              prefetch={false}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '44px',
                padding: '0 16px',
                background: lnk.primary ? '#1d4ed8' : '#0a1a2b',
                border: lnk.primary ? '1px solid #38bdf8' : '1px solid rgba(56, 189, 248, 0.45)',
                borderRadius: 0,
                color: lnk.primary ? '#f8fafc' : '#38bdf8',
                fontSize: '13.5px',
                fontWeight: 800,
                textDecoration: 'none',
              }}
            >
              {lnk.label}
            </Link>
          ))}
        </div>
      </section>

      <GrowthContextualSeoBridge
        kind="tool"
        slug={actualCompareSlug}
        title={title}
        vertical={vertical}
        roleType={resolvedRoleType}
        utmSource="world_hub_internal"
        utmMedium={cleanMedium}
        utmCampaign={cleanCampaign}
      />
    </div>
  );
}
