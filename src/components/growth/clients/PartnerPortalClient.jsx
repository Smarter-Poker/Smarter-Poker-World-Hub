import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { renderQrSvgString } from '../../../lib/growth/qrSvg.mjs';

const COBRAND_VERTICALS = [
  {
    key: 'charity',
    badge: '501(c)(3) Nonprofits & Galas',
    title: 'Charity Poker Fundraiser & Table-Sponsor Kit',
    desc: 'Provision A 3.5-Hour Projector Blind Clock, Public Donor RSVP & Table-Sponsor Page, And Co-Branded Printed Table Tents.',
    basePath: '/start/charity-poker',
    cta: 'Launch Co-Branded Charity Gala Kit',
    accent: '#10b981',
  },
  {
    key: 'college_corporate',
    badge: 'Corporate & University Events',
    title: 'Corporate Team Night & Campus Tournament Suite',
    desc: 'Run Structured 2.5-Hour Turbo Clocks, Multi-Table Balanced Seat Assignments, And Semester Or Quarterly Leaderboards.',
    basePath: '/start/campus-league',
    aliasPath: '/start/college-corporate',
    cta: 'Launch Corporate & Campus Event Kit',
    accent: '#38bdf8',
  },
  {
    key: 'bar_league',
    badge: 'Pubs, Breweries & Venues',
    title: 'Weeknight Bar & Tavern Poker League Suite',
    desc: 'Project 4K Smart-TV Blind Clocks, Door QR Check-Ins, And Automatic Top-10 Season Championship Standings.',
    basePath: '/start/bar-league',
    cta: 'Launch Co-Branded Bar League Kit',
    accent: '#38bdf8',
  },
  {
    key: 'home_game',
    badge: 'Private Hosts & VIP Clients',
    title: 'Private Home Game & VIP Client Night Clock',
    desc: 'Calculate Exact Chip Set Breakdowns, Run Offline-Ready TV & Mobile Pocket Clocks, And Manage SMS Waitlists.',
    basePath: '/start/home-game',
    cta: 'Launch Private Home Game Clock',
    accent: '#10b981',
  },
];

export default function PartnerPortalClient({
  partnerCode = 'PARTNER',
  partnerName = 'Certified Event Partner',
  partnerKind = 'vendor',
  partnerCity = '',
  partnerState = '',
}) {
  const [copiedLink, setCopiedLink] = useState(false);

  const cleanCode = String(partnerCode || 'PARTNER').trim().toUpperCase();
  const cleanName = String(partnerName || 'Certified Event Partner').trim();
  const locationLabel = [partnerCity, partnerState].filter(Boolean).join(', ');
  const portalUrl = `https://smarter.poker/partner/${encodeURIComponent(cleanCode)}`;

  const qrSvg = useMemo(() => {
    try {
      return renderQrSvgString(portalUrl, {
        margin: 3,
        pixelSize: 152,
        darkColor: '#060d1a',
        lightColor: '#ffffff',
      });
    } catch {
      return '';
    }
  }, [portalUrl]);

  const buildPartnerLaunchHref = (basePath) => {
    const sp = new URLSearchParams({
      partner: cleanCode,
      cobrand: cleanName,
      ref: cleanCode,
    });
    if (cleanCode.startsWith('DEALER-')) sp.set('dealer', cleanCode);
    if (cleanCode.startsWith('CREATOR-')) sp.set('creator', cleanCode);
    if (partnerCity) sp.set('city', partnerCity);
    if (partnerState) sp.set('state', partnerState);
    return `${basePath}?${sp.toString()}`;
  };

  const handleCopyPortalUrl = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(portalUrl);
      }
      setCopiedLink(true);
      if (typeof window !== 'undefined') {
        window.setTimeout(() => setCopiedLink(false), 2400);
      }
    } catch {
      /* ignore */
    }
  };

  const roleBadgeLabel =
    partnerKind === 'dealer'
      ? 'Certified Poker Dealer Ambassador'
      : partnerKind === 'creator'
        ? 'Official Poker Creator Partner'
        : 'Official Casino Event & Equipment Partner';

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#060d1a',
        color: '#f8fafc',
        fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
        padding: '24px 16px 72px',
        boxSizing: 'border-box',
      }}
    >
      <div style={{ maxWidth: '1100px', margin: '0 auto', display: 'grid', gap: '24px' }}>
        <header
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            paddingBottom: '16px',
            borderBottom: '1px solid rgba(148, 184, 224, 0.22)',
          }}
        >
          <Link
            href="/start/hub"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              minHeight: '44px',
              color: '#38bdf8',
              textDecoration: 'none',
              fontWeight: 800,
              fontSize: '14px',
            }}
          >
            {'<- All Smarter.Poker Organizer Suites'}
          </Link>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
            <span
              style={{
                padding: '6px 12px',
                borderRadius: '999px',
                background: 'rgba(16, 185, 129, 0.16)',
                border: '1px solid rgba(16, 185, 129, 0.45)',
                color: '#34d399',
                fontSize: '12px',
                fontWeight: 900,
              }}
            >
              {`PARTNER CODE: ${cleanCode}`}
            </span>

            <button
              type="button"
              onClick={() => void handleCopyPortalUrl()}
              style={{
                minHeight: '44px',
                padding: '0 16px',
                borderRadius: '10px',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                background: copiedLink ? '#10b981' : '#1d4ed8',
                color: copiedLink ? '#060d1a' : '#f8fafc',
                fontWeight: 900,
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              {copiedLink ? 'Partner Portal Link Copied!' : 'Copy Co-Branded Portal Link'}
            </button>
          </div>
        </header>

        {/* CO-BRANDED HERO BANNER */}
        <section
          data-testid="partner-portal-hero"
          style={{
            background: '#081526',
            border: '1.5px solid rgba(56, 189, 248, 0.42)',
            borderRadius: '18px',
            padding: '26px 24px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '22px',
          }}
        >
          <div style={{ flex: '1 1 480px', minWidth: 0 }}>
            <div
              style={{
                display: 'inline-block',
                padding: '4px 12px',
                borderRadius: '999px',
                background: 'rgba(56, 189, 248, 0.14)',
                border: '1px solid rgba(56, 189, 248, 0.36)',
                color: '#38bdf8',
                fontSize: '12px',
                fontWeight: 900,
                textTransform: 'uppercase',
                marginBottom: '10px',
              }}
            >
              {`${roleBadgeLabel}${locationLabel ? ` · ${locationLabel}` : ''}`}
            </div>

            <h1
              style={{
                margin: '0 0 10px',
                fontSize: 'clamp(26px, 4vw, 38px)',
                fontWeight: 900,
                color: '#f8fafc',
                lineHeight: 1.18,
              }}
            >
              {`Live Tournament Clocks & Gala Kits Powered By ${cleanName} x Smarter.Poker`}
            </h1>

            <p style={{ margin: 0, fontSize: '15px', lineHeight: 1.6, color: '#cbd5e1', maxWidth: '760px' }}>
              Every Event Launched Below Automatically Pre-Loads Partner-Branded Smart-TV Signage, Printable Table-Tent QR Check-In Cards, And Mobile Pocket Blind Clocks Presenting Your Organization Alongside Your Official Event Partner.
            </p>
          </div>

          {qrSvg ? (
            <div
              style={{
                background: '#050d1a',
                border: '1px solid rgba(16, 185, 129, 0.4)',
                borderRadius: '16px',
                padding: '14px',
                textAlign: 'center',
                flexShrink: 0,
              }}
            >
              <div
                style={{ background: '#ffffff', padding: '8px', borderRadius: '10px', lineHeight: 0 }}
                dangerouslySetInnerHTML={{ __html: qrSvg }}
              />
              <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#34d399', marginTop: '8px' }}>
                Scan Client Onboarding Hub
              </div>
            </div>
          ) : null}
        </section>

        {/* 4 CO-BRANDED VERTICAL LAUNCH CARDS */}
        <section aria-label="Partner-Branded Event Launch Suites">
          <h2 style={{ margin: '0 0 14px', fontSize: '21px', fontWeight: 900, color: '#f8fafc' }}>
            Select Your Event Type To Launch Partner-Branded Tools At Zero Software Cost
          </h2>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 250px), 1fr))',
              gap: '16px',
            }}
          >
            {COBRAND_VERTICALS.map((card) => {
              const targetHref = buildPartnerLaunchHref(card.basePath);
              return (
                <article
                  key={card.key}
                  data-testid={`partner-launch-card-${card.key}`}
                  style={{
                    background: '#081526',
                    border: '1px solid rgba(148, 184, 224, 0.28)',
                    borderRadius: '16px',
                    padding: '20px',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '16px',
                  }}
                >
                  <div>
                    <span
                      style={{
                        display: 'inline-block',
                        padding: '4px 10px',
                        borderRadius: '999px',
                        background: 'rgba(16, 185, 129, 0.14)',
                        color: card.accent,
                        fontSize: '11.5px',
                        fontWeight: 800,
                        marginBottom: '10px',
                      }}
                    >
                      {card.badge}
                    </span>
                    <h3 style={{ margin: '0 0 8px', fontSize: '18.5px', fontWeight: 900, color: '#f8fafc' }}>
                      {card.title}
                    </h3>
                    <p style={{ margin: 0, fontSize: '13.5px', lineHeight: 1.55, color: '#cbd5e1' }}>
                      {card.desc}
                    </p>
                  </div>

                  <div style={{ display: 'grid', gap: '8px' }}>
                    <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#94a3b8' }}>
                      {`Pre-Branded: Powered By ${cleanName} x Smarter.Poker`}
                    </div>
                    <Link
                      href={targetHref}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minHeight: '46px',
                        padding: '0 14px',
                        borderRadius: '11px',
                        background: card.accent === '#10b981' ? '#10b981' : '#1d4ed8',
                        color: card.accent === '#10b981' ? '#060d1a' : '#f8fafc',
                        fontWeight: 900,
                        fontSize: '13.5px',
                        textDecoration: 'none',
                        textAlign: 'center',
                      }}
                    >
                      {card.cta}
                    </Link>
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* VENDOR / DEALER PARTNER SIGNUP CTA */}
        <footer
          style={{
            background: '#0c192e',
            border: '1px solid rgba(56, 189, 248, 0.35)',
            borderRadius: '16px',
            padding: '20px 22px',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '14px',
          }}
        >
          <div>
            <div style={{ fontSize: '15.5px', fontWeight: 900, color: '#f8fafc' }}>
              Are You A Casino Party Rental Company, Tournament Dealer, Or Poker Streamer?
            </div>
            <div style={{ fontSize: '13px', color: '#cbd5e1', marginTop: '3px' }}>
              Mint Your Own Partner-Branded Portal And Print Branded Table-Tent QR Cards In 60 Seconds.
            </div>
          </div>

          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px' }}>
            <Link
              href="/start/casino-vendor"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '44px',
                padding: '0 16px',
                borderRadius: '10px',
                background: '#1d4ed8',
                color: '#f8fafc',
                fontWeight: 800,
                fontSize: '13px',
                textDecoration: 'none',
              }}
            >
              Vendor Fleet Kit
            </Link>
            <Link
              href="/start/creator"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '44px',
                padding: '0 16px',
                borderRadius: '10px',
                border: '1px solid rgba(16, 185, 129, 0.45)',
                background: '#081121',
                color: '#34d399',
                fontWeight: 800,
                fontSize: '13px',
                textDecoration: 'none',
              }}
            >
              Creator Partner Kit
            </Link>
          </div>
        </footer>
      </div>
    </div>
  );
}
