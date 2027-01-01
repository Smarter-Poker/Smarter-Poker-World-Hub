import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import { getAccessToken } from '../../../lib/authUtils';
import { renderQrSvgString } from '../../../lib/growth/qrSvg.mjs';

const SIGNUP_PORTAL_CODES = new Set(['JOIN', 'APPLY', 'PARTNERS']);

function deriveFallbackDealerCode(seed) {
  const clean = String(seed || '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
  const pad = 'KP7M2X';
  return `DEALER-${(clean + pad).slice(0, 6)}`;
}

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

  const rawUpperCode = String(partnerCode || 'PARTNER').trim().toUpperCase();
  const isJoinLanding = SIGNUP_PORTAL_CODES.has(rawUpperCode);
  const [generatorOpen, setGeneratorOpen] = useState(isJoinLanding);
  const [tdName, setTdName] = useState('');
  const [tdCity, setTdCity] = useState(partnerCity || '');
  const [tdState, setTdState] = useState(partnerState || '');
  const [tdContact, setTdContact] = useState('');
  const [mintBusy, setMintBusy] = useState(false);
  const [mintError, setMintError] = useState('');
  const [mintedCode, setMintedCode] = useState('');
  const [copiedRefKey, setCopiedRefKey] = useState('');

  const cleanCode = mintedCode || (isJoinLanding ? 'DEALER-PARTNER' : rawUpperCode);
  const cleanName = mintedCode && tdName.trim()
    ? tdName.trim()
    : isJoinLanding
      ? 'Certified Tournament Director & Dealer Network'
      : String(partnerName || 'Certified Event Partner').trim();
  const locationLabel = [mintedCode ? tdCity : partnerCity, mintedCode ? tdState : partnerState]
    .filter(Boolean)
    .join(', ');
  const portalUrl = `https://smarter.poker/partner/${encodeURIComponent(cleanCode)}`;

  const handleMintDealerPartnerCode = async (e) => {
    e.preventDefault();
    if (mintBusy) return;
    if (!tdName.trim()) {
      setMintError('Enter Your Name Or Dealer Brand To Mint Your Partner Code.');
      return;
    }
    setMintBusy(true);
    setMintError('');
    try {
      let token = '';
      try {
        token = (typeof getAccessToken === 'function' && getAccessToken()) || '';
      } catch {
        token = '';
      }
      const headers = {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      };
      const res = await fetch('/api/growth/dealer-ambassador', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          action: 'mint_card',
          kind: 'dealer',
          displayName: tdName.trim(),
          homeCity: tdCity.trim() || undefined,
          homeState: tdState.trim().toUpperCase().slice(0, 2) || undefined,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body?.card?.dealer_code) {
        setMintedCode(String(body.card.dealer_code).toUpperCase());
        return;
      }

      // If guest is not signed in (401), optionally capture contact via /api/growth/capture and issue deterministic preview code
      if (res.status === 401) {
        const rawContact = tdContact.trim();
        if (!rawContact) {
          setMintError('Enter Your Email Or Mobile Number (Or Sign In) To Mint Your Instant DEALER Code.');
          return;
        }
        const isEm = rawContact.includes('@');
        const capRes = await fetch('/api/growth/capture', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            step: 1,
            vertical: 'creators',
            roleType: 'dealer_ambassador',
            displayName: tdName.trim(),
            organizationName: tdName.trim(),
            city: tdCity.trim() || undefined,
            state: tdState.trim().toUpperCase().slice(0, 2) || undefined,
            email: isEm ? rawContact : '',
            phone: !isEm ? rawContact : '',
            smsOptIn: !isEm,
            onlineOptIn: true,
            elapsedMs: 1800,
            landingPath: '/partner/join',
          }),
        });
        const capBody = await capRes.json().catch(() => ({}));
        if (!capRes.ok || capBody?.ok === false) {
          setMintError(capBody?.error || 'Could Not Mint Partner Code. Check Email Or Phone.');
          return;
        }
        const codeCandidate =
          (capBody.creatorCode && String(capBody.creatorCode).startsWith('DEALER-')
            ? capBody.creatorCode
            : null) || deriveFallbackDealerCode(capBody.tableCode || tdName.trim());
        setMintedCode(codeCandidate);
        return;
      }

      setMintError(body?.error || 'Unable To Mint Partner Code Right Now.');
    } catch {
      setMintError('Network Error Minting Dealer & TD Partner Code.');
    } finally {
      setMintBusy(false);
    }
  };

  const handleCopyTrackedHref = async (key, urlText) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(urlText);
      }
      setCopiedRefKey(key);
      if (typeof window !== 'undefined') {
        window.setTimeout(() => setCopiedRefKey((prev) => (prev === key ? '' : prev)), 2400);
      }
    } catch {
      /* ignore */
    }
  };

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
              data-testid="become-a-partner-toggle-btn"
              onClick={() => setGeneratorOpen((prev) => !prev)}
              style={{
                minHeight: '44px',
                padding: '0 16px',
                borderRadius: '10px',
                border: '1px solid rgba(16, 185, 129, 0.5)',
                background: generatorOpen ? '#10b981' : '#081526',
                color: generatorOpen ? '#060d1a' : '#34d399',
                fontWeight: 900,
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              {generatorOpen ? 'Hide Partner Generator' : 'Become A Partner'}
            </button>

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

        {/* TD, FLOOR MANAGER & TRAVELING DEALER PARTNER GENERATOR */}
        {generatorOpen ? (
          <section
            aria-label="Tournament Director, Floor Manager And Traveling Dealer Partner Generator"
            data-testid="partner-code-generator-panel"
            style={{
              background: '#081526',
              border: '2px solid #10b981',
              borderRadius: '18px',
              padding: '24px',
              display: 'grid',
              gap: '16px',
            }}
          >
            <div>
              <div style={{ fontSize: '12px', fontWeight: 900, color: '#34d399', textTransform: 'uppercase' }}>
                Instant Partner Code &amp; Referral Link Minting
              </div>
              <h2 style={{ margin: '4px 0 6px', fontSize: '22px', fontWeight: 900, color: '#f8fafc' }}>
                Tournament Director, Floor Manager &amp; Traveling Dealer Partner Generator
              </h2>
              <p style={{ margin: 0, fontSize: '14px', color: '#cbd5e1', lineHeight: 1.55 }}>
                Mint Your Official DEALER-XXXXXX Partner Code And Get Instant Partner-Branded Referral Links For Poker Clubs, Charity Galas, And Live Club Commander Demos.
              </p>
            </div>

            <form
              data-testid="partner-code-mint-form"
              onSubmit={handleMintDealerPartnerCode}
              style={{ display: 'grid', gap: '10px' }}
            >
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))',
                  gap: '10px',
                }}
              >
                <input
                  type="text"
                  required
                  value={tdName}
                  onChange={(e) => setTdName(e.target.value)}
                  placeholder="Your Name Or TD / Dealer Brand"
                  aria-label="Your Name Or TD And Dealer Brand"
                  style={{ minHeight: '46px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.32)', background: '#050d1a', color: '#f8fafc', padding: '0 12px', fontSize: '15px' }}
                />
                <input
                  type="text"
                  value={tdCity}
                  onChange={(e) => setTdCity(e.target.value)}
                  placeholder="Home City"
                  aria-label="Partner Home City"
                  style={{ minHeight: '46px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.32)', background: '#050d1a', color: '#f8fafc', padding: '0 12px', fontSize: '15px' }}
                />
                <input
                  type="text"
                  maxLength={2}
                  value={tdState}
                  onChange={(e) => setTdState(e.target.value.toUpperCase())}
                  placeholder="State (TX)"
                  aria-label="Partner Home State"
                  style={{ minHeight: '46px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.32)', background: '#050d1a', color: '#f8fafc', padding: '0 12px', fontSize: '15px' }}
                />
                <input
                  type="text"
                  value={tdContact}
                  onChange={(e) => setTdContact(e.target.value)}
                  placeholder="Email Or Mobile (If Not Signed In)"
                  aria-label="Partner Email Or Mobile Phone"
                  style={{ minHeight: '46px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.32)', background: '#050d1a', color: '#f8fafc', padding: '0 12px', fontSize: '15px' }}
                />
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px', alignItems: 'center' }}>
                <button
                  type="submit"
                  disabled={mintBusy}
                  data-testid="mint-dealer-partner-code-btn"
                  style={{
                    minHeight: '46px',
                    padding: '0 20px',
                    borderRadius: '10px',
                    border: 'none',
                    background: '#10b981',
                    color: '#060d1a',
                    fontWeight: 900,
                    fontSize: '14px',
                    cursor: mintBusy ? 'wait' : 'pointer',
                  }}
                >
                  {mintBusy ? 'Minting DEALER Code...' : 'Mint My Instant DEALER Partner Code'}
                </button>
              </div>

              {mintError ? (
                <div role="alert" style={{ fontSize: '13px', fontWeight: 800, color: '#fca5a5' }}>
                  {mintError}
                </div>
              ) : null}
            </form>

            {(mintedCode || cleanCode.startsWith('DEALER-')) ? (
              <div
                data-testid="minted-partner-links-box"
                style={{
                  background: '#050d1a',
                  border: '1px solid rgba(56, 189, 248, 0.42)',
                  borderRadius: '14px',
                  padding: '16px',
                  display: 'grid',
                  gap: '10px',
                }}
              >
                <div style={{ fontSize: '14px', fontWeight: 900, color: '#34d399' }}>
                  {`Active Partner Code: ${mintedCode || cleanCode}`}
                </div>
                {[
                  {
                    key: 'poker_club',
                    label: 'Poker Club & Card Room Referral Link',
                    path: `/start/poker-club?ref=${encodeURIComponent(mintedCode || cleanCode)}&dealer=${encodeURIComponent(mintedCode || cleanCode)}`,
                  },
                  {
                    key: 'charity_poker',
                    label: 'Charity Poker Gala Referral Link',
                    path: `/start/charity-poker?ref=${encodeURIComponent(mintedCode || cleanCode)}&dealer=${encodeURIComponent(mintedCode || cleanCode)}`,
                  },
                  {
                    key: 'commander_demo',
                    label: 'Club Commander Live Demo Referral Link',
                    path: `/club-commander/demo?ref=${encodeURIComponent(mintedCode || cleanCode)}&dealer=${encodeURIComponent(mintedCode || cleanCode)}`,
                  },
                ].map((item) => {
                  const fullUrl = `https://smarter.poker${item.path}`;
                  return (
                    <div
                      key={item.key}
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        background: '#081526',
                        border: '1px solid rgba(148, 184, 224, 0.24)',
                      }}
                    >
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '12px', fontWeight: 800, color: '#94a3b8' }}>{item.label}</div>
                        <code style={{ fontSize: '13px', fontWeight: 800, color: '#38bdf8', wordBreak: 'break-all' }}>
                          {item.path}
                        </code>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleCopyTrackedHref(item.key, fullUrl)}
                        style={{
                          minHeight: '40px',
                          padding: '0 14px',
                          borderRadius: '8px',
                          border: '1px solid #38bdf8',
                          background: copiedRefKey === item.key ? '#10b981' : '#1d4ed8',
                          color: copiedRefKey === item.key ? '#060d1a' : '#f8fafc',
                          fontWeight: 800,
                          fontSize: '12.5px',
                          cursor: 'pointer',
                        }}
                      >
                        {copiedRefKey === item.key ? 'Copied Link!' : 'Copy Tracked Link'}
                      </button>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </section>
        ) : null}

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
