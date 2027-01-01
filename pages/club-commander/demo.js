import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import CommanderDemoForm from '../../src/components/commander/CommanderDemoForm';
import CommanderRoomQuotes from '../../src/components/commander/CommanderRoomQuotes';
import ClubCommanderLiveDemoClient from '../../src/components/growth/clients/ClubCommanderLiveDemoClient';
import ClubCommanderSeoFooterKit from '../../src/components/commander/ClubCommanderSeoFooterKit';
import NextStepSessionChain from '../../src/components/seo/NextStepSessionChain';
import { COMMANDER_PLANS } from '../../src/lib/commanderPlans.mjs';
import { estimateMetroActivePlayerDemand } from '../../src/lib/growth/structureSheetImporter.mjs';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';

const PAGE_URL = 'https://smarter.poker/club-commander/demo';
const PAGE_TITLE = 'Club Commander Live Interactive Demo';
const PAGE_DESC =
  'Launch Club JAQK, Our 24/7 Live Running 22-Table Sample Card Room. Inspect Active Cash Waitlists, Ticking Tournament Clocks, Dealer Tablets, And Cashier Ledgers.';

const INITIAL_WAITLIST = [
  { id: 1, player: 'M. Rivera', game: '$1/$3 NLH', status: 'Waiting' },
  { id: 2, player: 'D. Kowalski', game: '$1/$3 NLH', status: 'Waiting' },
  { id: 3, player: 'A. Patel', game: '$2/$5 NLH', status: 'Called' },
  { id: 4, player: 'S. Brooks', game: '$2/$5 PLO', status: 'Waiting' },
];

const BLIND_LEVELS = [
  { level: 1, blinds: '100 / 200', ante: '200 BB Ante', minutes: 20 },
  { level: 2, blinds: '200 / 400', ante: '400 BB Ante', minutes: 20 },
  { level: 3, blinds: '300 / 600', ante: '600 BB Ante', minutes: 20 },
  { level: 4, blinds: '500 / 1,000', ante: '1,000 BB Ante', minutes: 20 },
];

// An example of what per-table software can cost, used only to show the arithmetic.
const EXAMPLE_LEGACY_BILL = { perTable: 85, base: 250 };

function cleanPreviewParam(raw, maxLen = 100) {
  if (typeof raw !== 'string') return '';
  return raw
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function slugifyPreviewToken(raw) {
  return String(raw || '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 100);
}

function humanizeSlugName(slug) {
  const clean = slugifyPreviewToken(slug);
  if (!clean) return '';
  const acronyms = new Set(['nlh', 'plo', 'tx', 'ca', 'fl', 'nv', 'ny', 'pa', 'nj', 'il', 'az', 'co', 'wa', 'oh', 'mi', 'vip', 'tv']);
  return clean
    .split('-')
    .filter(Boolean)
    .map((word) => (acronyms.has(word) ? word.toUpperCase() : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ');
}

export function normalizePreviewLang(rawLang) {
  const clean = String(rawLang || '').trim().toLowerCase();
  if (clean === 'es' || clean.startsWith('es-')) return 'es';
  if (clean === 'pt' || clean.startsWith('pt-')) return 'pt';
  return 'en';
}

export function buildPersonalizedPreviewModel(venueRow = null, query = {}) {
  const rawPreview = cleanPreviewParam(query?.preview, 100);
  const rawOrg = cleanPreviewParam(query?.org, 100);
  const rawCity = cleanPreviewParam(query?.city, 80);
  const rawState = cleanPreviewParam(query?.state, 16).toUpperCase();
  const rawOutreach = cleanPreviewParam(query?.outreach, 80);
  const previewLang = normalizePreviewLang(query?.lang);
  const rawVenueId = cleanPreviewParam(
    String(query?.venue_id || query?.venueId || ''),
    32
  );
  const rawTablesNum = Number(query?.tables);

  if (!venueRow && !rawPreview && !rawOrg) {
    return null;
  }

  const venueName =
    cleanPreviewParam(venueRow?.name, 120) ||
    rawOrg ||
    humanizeSlugName(rawPreview) ||
    'Your Poker Room';
  const city = cleanPreviewParam(venueRow?.city, 80) || rawCity || '';
  const candidateState = cleanPreviewParam(venueRow?.state, 16).toUpperCase() || rawState;
  const state = /^[A-Z]{2}$/.test(candidateState) ? candidateState : '';
  const resolvedTables =
    Number.isFinite(Number(venueRow?.poker_tables)) && Number(venueRow?.poker_tables) > 0
      ? Math.max(1, Math.min(200, Math.round(Number(venueRow.poker_tables))))
      : Number.isFinite(rawTablesNum) && rawTablesNum > 0
        ? Math.max(1, Math.min(200, Math.round(rawTablesNum)))
        : 12;

  const venueId =
    venueRow?.id !== undefined && venueRow?.id !== null
      ? Number(venueRow.id) || String(venueRow.id)
      : /^\d+$/.test(rawVenueId)
        ? Number(rawVenueId)
        : /^\d+$/.test(rawPreview)
          ? Number(rawPreview)
          : null;
  const slug =
    cleanPreviewParam(venueRow?.slug, 100) ||
    (!/^\d+$/.test(rawPreview) ? slugifyPreviewToken(rawPreview) : slugifyPreviewToken(venueName));
  const outreachToken = /^ao_[0-9a-f]{16,64}$/i.test(rawOutreach) ? rawOutreach : '';

  const defaultGames = ['1/2 NLH', '2/5 NLH', '1/2/5 PLO'];
  // Plain arithmetic on an example bill ($85 a table and $250 a month) against the
  // Club plan. It is not this room's bill, and the page says so.
  const exampleMonthlyBill = resolvedTables * EXAMPLE_LEGACY_BILL.perTable + EXAMPLE_LEGACY_BILL.base;
  const clubPlanMonthly = COMMANDER_PLANS.club.cents / 100;
  const annualSoftwareSavings = Math.max(0, (exampleMonthlyBill - clubPlanMonthly) * 12);
  const localDemand =
    typeof estimateMetroActivePlayerDemand === 'function'
      ? estimateMetroActivePlayerDemand({
          city,
          state,
          tableCount: resolvedTables,
        })
      : null;

  return {
    venueId,
    slug: slug || null,
    name: venueName,
    city: city || null,
    state: state || null,
    lang: previewLang,
    pokerTables: resolvedTables,
    tablesKnown: Number(venueRow?.poker_tables) > 0 || rawTablesNum > 0,
    games: defaultGames,
    exampleBill: { ...EXAMPLE_LEGACY_BILL, monthly: exampleMonthlyBill, clubPlanMonthly },
    annualSoftwareSavings,
    totalEstimatedAnnualValue: annualSoftwareSavings,
    localDemand,
    outreachToken: outreachToken || null,
  };
}

export async function resolvePreviewVenue(adm, query = {}) {
  const rawPreview = cleanPreviewParam(query?.preview, 100);
  const rawOrg = cleanPreviewParam(query?.org, 100);
  const rawVenueId = cleanPreviewParam(String(query?.venue_id || query?.venueId || ''), 32);

  if (!rawPreview && !rawOrg && !rawVenueId) {
    return null;
  }

  let matchedVenue = null;
  if (adm && typeof adm.from === 'function') {
    const numericId = /^\d+$/.test(rawPreview)
      ? Number(rawPreview)
      : /^\d+$/.test(rawVenueId)
        ? Number(rawVenueId)
        : null;

    if (numericId && numericId > 0) {
      try {
        const { data: byId, error: idErr } = await adm
          .from('poker_venues')
          .select('id, name, slug, city, state, poker_tables, stakes_cash, games_offered, venue_type, is_claimed, commander_enabled')
          .eq('id', numericId)
          .maybeSingle();
        if (!idErr && byId) {
          matchedVenue = byId;
        }
      } catch {
        matchedVenue = null;
      }
    }

    if (!matchedVenue && rawPreview && !/^\d+$/.test(rawPreview)) {
      const cleanSlug = slugifyPreviewToken(rawPreview);
      if (cleanSlug) {
        try {
          const { data: slugRows, error: slugErr } = await adm
            .from('poker_venues')
            .select('id, name, slug, city, state, poker_tables, stakes_cash, games_offered, venue_type, is_claimed, commander_enabled')
            .eq('is_active', true)
            .eq('slug', cleanSlug)
            .limit(1);
          if (!slugErr && Array.isArray(slugRows) && slugRows[0]) {
            matchedVenue = slugRows[0];
          }
        } catch {
          matchedVenue = null;
        }

        if (!matchedVenue) {
          const safeNameSearch = cleanSlug.replace(/-+/g, ' ').replace(/[%_,()'"\\]/g, ' ').trim().slice(0, 60);
          if (safeNameSearch.length >= 3) {
            try {
              const { data: nameRows, error: nameErr } = await adm
                .from('poker_venues')
                .select('id, name, slug, city, state, poker_tables, stakes_cash, games_offered, venue_type, is_claimed, commander_enabled')
                .eq('is_active', true)
                .ilike('name', `%${safeNameSearch}%`)
                .limit(8);
              if (!nameErr && Array.isArray(nameRows) && nameRows.length > 0) {
                matchedVenue =
                  nameRows.find((r) => slugifyPreviewToken(r?.name) === cleanSlug) || nameRows[0];
              }
            } catch {
              matchedVenue = null;
            }
          }
        }
      }
    }
  }

  return buildPersonalizedPreviewModel(matchedVenue, query);
}

export async function getServerSideProps({ req, res, query }) {
  const wantsMd =
    query?.format === 'md' ||
    String(req?.headers?.accept || '').toLowerCase().includes('text/markdown');
  const rawOutreachQuery = cleanPreviewParam(query?.outreach, 80);
  const validOutreachToken = /^ao_[0-9a-f]{16,64}$/i.test(rawOutreachQuery)
    ? rawOutreachQuery
    : '';
  let cookieOutreachToken = '';
  if (!validOutreachToken) {
    const rawCookieHeader = String(req?.headers?.cookie || req?.headers?.Cookie || '');
    for (const part of rawCookieHeader.split(';')) {
      const eq = part.indexOf('=');
      if (eq < 0) continue;
      if (part.slice(0, eq).trim() !== 'sp_jaqk_outreach') continue;
      try {
        const decoded = decodeURIComponent(part.slice(eq + 1).trim());
        if (/^ao_[0-9a-f]{16,64}$/i.test(decoded)) {
          cookieOutreachToken = decoded;
          break;
        }
      } catch {
        /* ignore malformed cookie */
      }
    }
  }
  const effectiveOutreachToken = validOutreachToken || cookieOutreachToken || '';

  // The sample room's own numbers, or none: a failed read shows no numbers at all.
  let telemetry = null;
  let previewVenue = buildPersonalizedPreviewModel(null, query);
  const previewLang = normalizePreviewLang(query?.lang);

  const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const hasKey = Boolean(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);
  if (supabaseUrl && hasKey) {
    try {
      const { createClient } = await import('../../src/lib/supabaseServerClient.js');
      const adm = createClient(supabaseUrl);
      const [gamesRes, tournRes, waitRes, tablesRes, resolvedPreview] = await Promise.all([
        adm.from('commander_games').select('id, game_type, stakes, status').eq('venue_id', 1996).eq('status', 'running').limit(40),
        adm.from('commander_tournaments').select('id, name, status').eq('venue_id', 1996).in('status', ['running', 'registration']).limit(10),
        adm.from('commander_waitlist').select('id, status').eq('venue_id', 1996).in('status', ['waiting', 'called']).limit(120),
        adm.from('commander_tables').select('id', { count: 'exact', head: true }).eq('venue_id', 1996),
        resolvePreviewVenue(adm, query),
      ]);
      if (resolvedPreview) {
        previewVenue = resolvedPreview;
      }
      const answers = [gamesRes, tournRes, waitRes, tablesRes];
      if (answers.every((r) => !r.error) && Number(tablesRes.count) > 0) {
        const games = gamesRes.data || [];
        const tourn = tournRes.data?.[0] || null;
        const stakeCounts = new Map();
        games.forEach((g) => {
          const lbl = [g.stakes, g.game_type].filter(Boolean).join(' ').trim();
          if (lbl) stakeCounts.set(lbl, (stakeCounts.get(lbl) || 0) + 1);
        });
        telemetry = {
          runningCashGames: games.length,
          activeTournaments: (tournRes.data || []).length,
          tournamentLevelLabel: tourn?.name ? `${String(tourn.name).slice(0, 28)} (${tourn.status === 'running' ? 'Running' : 'Reg Open'})` : 'None Right Now',
          activeWaitlistPlayers: (waitRes.data || []).length,
          floorTablesCount: Number(tablesRes.count),
          cashGameStakes: [...stakeCounts.entries()].map(([k, cnt]) => `${k} (${cnt} ${cnt === 1 ? 'Table' : 'Tables'})`),
        };
      }
    } catch {
      /* the page still opens, without numbers */
    }
  }

  if (wantsMd && res) {
    const md = [
      '# Club JAQK - 24/7 Live Running Club Commander Sample Room',
      '',
      `Canonical URL: ${PAGE_URL}`,
      '',
      PAGE_DESC,
      '',
      ...(telemetry ? [
        `- **Running Cash Games**: ${telemetry.runningCashGames}`,
        `- **Live Tournament Status**: ${telemetry.tournamentLevelLabel}`,
        `- **Active Waitlist Players**: ${telemetry.activeWaitlistPlayers}`,
        `- **Floor Tables**: ${telemetry.floorTablesCount}`,
      ] : []),
      `- **Ask For A Demo**: ${PAGE_URL}#ask-for-a-demo`,
      '- **1-Click Live Sample Dashboard**: https://smarter.poker/commander/demo',
      '- **Sample Login**: demo@clubjaqk.com / ClubJAQK247! / Manager PIN 1234',
    ].join('\n');
    res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
    res.setHeader('Vary', 'Accept');
    res.setHeader('X-Robots-Tag', 'noindex, follow');
    res.setHeader('Link', `<${PAGE_URL}>; rel="canonical"`);
    res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=86400');
    res.statusCode = 200;
    res.end(md);
    return { props: {} };
  }

  if (res) {
    if (validOutreachToken) {
      const cookieVal = `sp_jaqk_outreach=${encodeURIComponent(validOutreachToken)}; Path=/; Max-Age=604800; SameSite=Lax; Domain=.smarter.poker; Secure`;
      const existingCookies = typeof res.getHeader === 'function' ? res.getHeader('Set-Cookie') : null;
      if (Array.isArray(existingCookies)) {
        res.setHeader('Set-Cookie', [...existingCookies, cookieVal]);
      } else if (typeof existingCookies === 'string' && existingCookies) {
        res.setHeader('Set-Cookie', [existingCookies, cookieVal]);
      } else {
        res.setHeader('Set-Cookie', cookieVal);
      }
    }
    if (previewVenue || validOutreachToken) {
      res.setHeader('Cache-Control', 'private, no-store');
    } else {
      setPublicSeoHtmlCache(res, { req });
    }
    res.setHeader('Vary', 'Accept');
  }
  return {
    props: {
      initialTelemetry: telemetry,
      previewVenue: previewVenue || null,
      initialLang: previewLang,
      initialOutreachToken: effectiveOutreachToken || null,
    },
  };
}

export default function ClubCommanderDemoPage({
  initialTelemetry = null,
  previewVenue = null,
  initialLang = 'en',
  initialOutreachToken = null,
}) {
  const [waitlist, setWaitlist] = useState(INITIAL_WAITLIST);
  const [selectedStake, setSelectedStake] = useState('All Stakes');
  const [levelIdx, setLevelIdx] = useState(0);
  const [secondsLeft, setSecondsLeft] = useState(1185);
  const [clockRunning, setClockRunning] = useState(false);
  const [tvMode, setTvMode] = useState(false);

  useEffect(() => {
    if (!clockRunning) return undefined;
    const id = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      setSecondsLeft((prev) => (prev > 0 ? prev - 1 : 1200));
    }, 1000);
    return () => clearInterval(id);
  }, [clockRunning]);

  const currentLevel = BLIND_LEVELS[levelIdx];
  const mins = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
  const secs = String(secondsLeft % 60).padStart(2, '0');

  const visibleWaitlist =
    selectedStake === 'All Stakes'
      ? waitlist
      : waitlist.filter((row) => row.game === selectedStake);

  const handleAddSamplePlayer = () => {
    const nextNum = waitlist.length + 1;
    setWaitlist((prev) => [
      ...prev,
      {
        id: Date.now(),
        player: `Walk-In Player ${nextNum}`,
        game: selectedStake === 'All Stakes' ? '$1/$3 NLH' : selectedStake,
        status: 'Waiting',
      },
    ]);
  };

  const handleSeatPlayer = (id) => {
    setWaitlist((prev) => prev.filter((row) => row.id !== id));
  };

  const handleNextLevel = () => {
    setLevelIdx((prev) => (prev + 1) % BLIND_LEVELS.length);
    setSecondsLeft(1200);
  };

  const jsonLd = [
    {
      '@context': 'https://schema.org',
      '@type': 'SoftwareApplication',
      name: 'Club Commander Interactive Poker Room Demo',
      applicationCategory: 'BusinessApplication',
      operatingSystem: 'Web, iOS, Android, Smart TV',
      url: PAGE_URL,
      description: PAGE_DESC,
      offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker/' },
        { '@type': 'ListItem', position: 2, name: 'Club Commander', item: 'https://smarter.poker/club-commander' },
        { '@type': 'ListItem', position: 3, name: 'Live Interactive Demo', item: PAGE_URL },
      ],
    },
  ];

  return (
    <div style={{ minHeight: '100vh', background: '#040b16', color: '#e2e8f0' }}>
      <SEOHead
        title={PAGE_TITLE}
        description={PAGE_DESC}
        canonical="/club-commander/demo"
        markdownUrl={`${PAGE_URL}.md`}
        ogImage="https://smarter.poker/api/og/club-commander?title=Club%20JAQK%2024%2F7%20Live%20Sample%20Room&category=1-Click%20Operator%20Sandbox"
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 1120, margin: '0 auto', padding: '24px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 14 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>
          {' / '}
          <Link href="/club-commander" style={{ color: '#38bdf8' }}>Club Commander</Link>
          {' / '}
          <span>Club JAQK 24/7 Live Sample Floor</span>
        </nav>

        <ClubCommanderLiveDemoClient
          initialTelemetry={initialTelemetry}
          previewVenue={previewVenue}
          initialLang={initialLang}
          initialOutreachToken={initialOutreachToken || ''}
        >
          <CommanderDemoForm preview={previewVenue} />
          <CommanderRoomQuotes />
        </ClubCommanderLiveDemoClient>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, padding: 24, marginBottom: 24 }}>
          <div style={{ fontSize: 11.5, fontWeight: 800, color: '#00d4ff', textTransform: 'uppercase', letterSpacing: '0.08em', marginBottom: 6 }}>
            Instant In-Page Floor Widget Sandbox
          </div>
          <h2 style={{ fontSize: 24, fontWeight: 900, color: '#f8fafc', margin: '0 0 10px' }}>
            Test Club Commander Waitlists &amp; Tournament Clocks Live
          </h2>
          <p style={{ fontSize: 15, lineHeight: 1.6, color: '#cbd5e1', margin: '0 0 18px', maxWidth: 840 }}>
            {PAGE_DESC}
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button
              type="button"
              onClick={() => setTvMode((prev) => !prev)}
              style={{
                minHeight: 44,
                padding: '10px 18px',
                background: tvMode ? '#34d399' : '#06101f',
                color: tvMode ? '#04101d' : '#38bdf8',
                border: '1px solid rgba(56, 189, 248, 0.5)',
                borderRadius: 0,
                fontWeight: 800,
                fontSize: 14,
                cursor: 'pointer',
              }}
            >
              {tvMode ? 'Smart TV Floor Mode: Active' : 'Preview Smart TV Display Mode'}
            </button>
            <Link
              href="/hub/poker-near-me/claim-venue"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#00d4ff',
                color: '#04101d',
                fontWeight: 800,
                fontSize: 14,
                textDecoration: 'none',
                borderRadius: 0,
              }}
            >
              Claim Your Poker Room Free
            </Link>
            <a
              href="https://commander.smarter.poker/commander/demo"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: 44,
                padding: '10px 18px',
                background: '#06101f',
                color: '#f8fafc',
                border: '1px solid rgba(148,184,224,0.35)',
                fontWeight: 700,
                fontSize: 14,
                textDecoration: 'none',
                borderRadius: 0,
              }}
            >
              Open Full Club JAQK 24/7 Console
            </a>
          </div>
        </header>

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 320px), 1fr))',
            gap: 20,
            marginBottom: 28,
          }}
        >
          <section
            aria-labelledby="demo-waitlist-heading"
            style={{
              background: tvMode ? '#020812' : '#0a1a2b',
              border: tvMode ? '2px solid #00d4ff' : '1px solid rgba(148,184,224,0.28)',
              borderRadius: 0,
              padding: 20,
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
              <h2 id="demo-waitlist-heading" style={{ fontSize: 19, color: '#f8fafc', margin: 0 }}>
                Live Cash Waitlist Board ({visibleWaitlist.length})
              </h2>
              <button
                type="button"
                onClick={handleAddSamplePlayer}
                style={{
                  minHeight: 44,
                  padding: '8px 14px',
                  background: '#00d4ff',
                  color: '#04101d',
                  border: 'none',
                  borderRadius: 0,
                  fontWeight: 800,
                  fontSize: 13,
                  cursor: 'pointer',
                }}
              >
                + Add Walk-In Player
              </button>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}>
              {['All Stakes', '$1/$3 NLH', '$2/$5 NLH', '$2/$5 PLO'].map((stake) => (
                <button
                  key={stake}
                  type="button"
                  onClick={() => setSelectedStake(stake)}
                  style={{
                    minHeight: 40,
                    padding: '6px 12px',
                    background: selectedStake === stake ? '#0d2e4d' : '#06101f',
                    color: selectedStake === stake ? '#00d4ff' : '#cbd5e1',
                    border: '1px solid rgba(148,184,224,0.3)',
                    borderRadius: 0,
                    fontWeight: 700,
                    fontSize: 12.5,
                    cursor: 'pointer',
                  }}
                >
                  {stake}
                </button>
              ))}
            </div>

            <div style={{ display: 'grid', gap: 8 }}>
              {visibleWaitlist.map((row) => (
                <div
                  key={row.id}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    background: '#06101f',
                    border: '1px solid rgba(148,184,224,0.2)',
                    padding: '10px 12px',
                    borderRadius: 0,
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 800, color: '#f8fafc', fontSize: tvMode ? 17 : 14.5 }}>{row.player}</div>
                    <div style={{ fontSize: 12.5, color: '#38bdf8' }}>{row.game} - {row.status}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleSeatPlayer(row.id)}
                    style={{
                      minHeight: 40,
                      padding: '6px 12px',
                      background: '#0a2b22',
                      color: '#34d399',
                      border: '1px solid rgba(52, 211, 153, 0.45)',
                      borderRadius: 0,
                      fontWeight: 800,
                      fontSize: 12.5,
                      cursor: 'pointer',
                    }}
                  >
                    Seat Player
                  </button>
                </div>
              ))}
            </div>
          </section>

          <section
            aria-labelledby="demo-clock-heading"
            style={{
              background: tvMode ? '#020812' : '#0a1a2b',
              border: tvMode ? '2px solid #34d399' : '1px solid rgba(148,184,224,0.28)',
              borderRadius: 0,
              padding: 20,
            }}
          >
            <h2 id="demo-clock-heading" style={{ fontSize: 19, color: '#f8fafc', margin: '0 0 12px' }}>
              Synced Tournament Director Clock
            </h2>
            <div style={{ background: '#06101f', border: '1px solid rgba(56, 189, 248, 0.35)', padding: 20, textAlign: 'center', marginBottom: 14 }}>
              <div style={{ fontSize: 12.5, fontWeight: 800, color: '#34d399', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
                Level {currentLevel.level} - Nightly Deepstack
              </div>
              <div style={{ fontSize: tvMode ? 60 : 48, fontWeight: 900, color: '#00d4ff', fontVariantNumeric: 'tabular-nums', margin: '8px 0' }}>
                {mins}:{secs}
              </div>
              <div style={{ fontSize: 20, fontWeight: 800, color: '#f8fafc' }}>
                Blinds: {currentLevel.blinds}
              </div>
              <div style={{ fontSize: 14, color: '#94a3b8', marginTop: 4 }}>
                {currentLevel.ante}
              </div>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
              <button
                type="button"
                onClick={() => setClockRunning((prev) => !prev)}
                style={{
                  flex: 1,
                  minHeight: 44,
                  background: clockRunning ? '#f87171' : '#34d399',
                  color: '#04101d',
                  border: 'none',
                  borderRadius: 0,
                  fontWeight: 900,
                  fontSize: 14,
                  cursor: 'pointer',
                }}
              >
                {clockRunning ? 'Pause Clock' : 'Start Clock'}
              </button>
              <button
                type="button"
                onClick={handleNextLevel}
                style={{
                  flex: 1,
                  minHeight: 44,
                  background: '#06101f',
                  color: '#38bdf8',
                  border: '1px solid rgba(56, 189, 248, 0.5)',
                  borderRadius: 0,
                  fontWeight: 800,
                  fontSize: 14,
                  cursor: 'pointer',
                }}
              >
                Advance Blind Level
              </button>
            </div>
          </section>
        </div>

        <NextStepSessionChain
          heading="Ready To Launch Club Commander In Your Room?"
          steps={[
            { href: 'https://commander.smarter.poker/commander/demo', label: 'Launch Club JAQK Live Console' },
            { href: '/club-commander/vs-bravo-poker-live', label: 'Compare Vs. Bravo Poker Live' },
            { href: '/club-commander/home-game-and-league-software', label: 'Home Game & League Software' },
            { href: '/hub/poker-near-me/claim-venue', label: 'Claim Your Poker Room Free' },
          ]}
        />
        <ClubCommanderSeoFooterKit
          canonicalPath="/club-commander/demo"
          title="Club Commander Interactive Cardroom Demo"
          summary="Explore Club JAQK, The 24/7 Live Running Club Commander Sample Poker Room: Test Mobile Waitlists, Floor Tablet Table Management, Smart TV Tournament Clocks, And Cashier Ledgers."
          slug="demo"
        />
      </main>
    </div>
  );
}
