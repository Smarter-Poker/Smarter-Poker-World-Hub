import React from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import NextStepSessionChain from '../../src/components/seo/NextStepSessionChain';
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
import SmarterScheduleEmbedBox from '../../src/components/seo/SmarterScheduleEmbedBox';
import SmarterGeoNearYouStrip from '../../src/components/seo/SmarterGeoNearYouStrip';
import SmarterExitIntentOffer from '../../src/components/seo/SmarterExitIntentOffer';
import SmarterPwaInstallPrompt from '../../src/components/seo/SmarterPwaInstallPrompt';
import AiQuickAnswerBox from '../../src/components/seo/AiQuickAnswerBox';
import { requireServiceRoleKey } from '../../src/lib/server/serviceRoleKey';
import { createClient } from '../../src/lib/supabaseServerClient';
import { setPublicSeoHtmlCache } from '../../src/lib/seo/edgeCacheHeaders.mjs';
import {
  US_STATE_REGISTRY,
  getActiveDailyTournamentStates,
  dailyTournamentsStatePath,
} from '../../src/lib/seo/usDailyTournamentStates.mjs';

const PAGE_PATH = '/daily-tournaments';
const PAGE_URL = `https://smarter.poker${PAGE_PATH}`;

const FAQS = [
  {
    q: 'How Many U.S. Daily And Nightly Poker Tournaments Does Smarter.Poker Track?',
    a: 'Smarter.Poker Tracks Thousands Of Active Daily And Nightly Poker Tournaments Across Hundreds Of U.S. Casinos, Card Rooms, And Poker Clubs Nationwide, Including Buy-Ins, Start Times, Guarantees, Game Types, Formats, And Venue Links.',
  },
  {
    q: 'Which States Have The Most Daily And Nightly Poker Tournaments?',
    a: 'Nevada (Las Vegas And Reno), California, Washington, Texas, Florida, Michigan, Oregon, Arizona, Pennsylvania, And Ohio Host The Highest Volume Of Weekly And Nightly Live Poker Tournaments In The United States.',
  },
  {
    q: 'Is Smarter.Poker Free To Browse Nightly Poker Schedules And Tournament Series?',
    a: 'Yes. Browsing Every U.S. Daily Tournament Schedule, Traveling Poker Tour, And 2027 Tournament Series Hub On Smarter.Poker Is 100% Free With Zero Paywalls.',
  },
];

export async function getServerSideProps({ req, res }) {
  setPublicSeoHtmlCache(res, { sMaxAge: 900, staleWhileRevalidate: 86400, req });

  const stateCountsMap = new Map();
  let totalTournaments = 0;
  let totalVenues = 0;

  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('pages/daily-tournaments/index');
    const supabase = createClient(url, key);

    const { data: activeVenues } = await supabase
      .from('poker_venues')
      .select('id, name, city, state')
      .eq('is_active', true)
      .not('state', 'is', null)
      .limit(2000);

    const stateByVenueId = new Map();
    const venueMetaById = new Map();
    for (const v of activeVenues || []) {
      const code = String(v.state || '').trim().toUpperCase();
      if (code.length === 2) {
        const idNum = Number(v.id);
        stateByVenueId.set(idNum, code);
        venueMetaById.set(idNum, {
          name: String(v.name || '').trim(),
          city: String(v.city || '').trim(),
          state: code,
        });
      }
    }

    const venueSet = new Set();
    const stateVenuesMap = new Map();
    const topGuaranteedPool = [];
    const PAGE_SIZE = 1000;
    for (let offset = 0; offset < 12000; offset += PAGE_SIZE) {
      const { data: rows, error } = await supabase
        .from('venue_daily_tournaments')
        .select('venue_id, tournament_name, buy_in, guaranteed, start_time, day_of_week')
        .eq('is_active', true)
        .or('is_suppressed.is.null,is_suppressed.eq.false')
        .range(offset, offset + PAGE_SIZE - 1);
      if (error || !rows || rows.length === 0) break;
      for (const r of rows) {
        const vid = Number(r.venue_id);
        const st = stateByVenueId.get(vid);
        if (!st) continue;
        totalTournaments += 1;
        venueSet.add(vid);
        stateCountsMap.set(st, (stateCountsMap.get(st) || 0) + 1);
        if (!stateVenuesMap.has(st)) stateVenuesMap.set(st, new Set());
        stateVenuesMap.get(st).add(vid);
        const gtd = Number(r.guaranteed || 0);
        if (gtd >= 5000 && topGuaranteedPool.length < 250) {
          const vmeta = venueMetaById.get(vid);
          if (vmeta?.name) {
            topGuaranteedPool.push({
              venueId: vid,
              venueName: vmeta.name,
              city: vmeta.city,
              state: vmeta.state,
              tournamentName: String(r.tournament_name || 'Guaranteed Tournament').trim().slice(0, 72),
              buyIn: Number(r.buy_in || 0),
              guaranteed: gtd,
              dayOfWeek: String(r.day_of_week || 'Daily').trim(),
              startTime: String(r.start_time || '').trim(),
            });
          }
        }
      }
      if (rows.length < PAGE_SIZE) break;
    }
    totalVenues = venueSet.size;
    const seenVenueTop = new Set();
    const topGuaranteed = topGuaranteedPool
      .sort((a, b) => b.guaranteed - a.guaranteed)
      .filter((item) => {
        if (seenVenueTop.has(item.venueId)) return false;
        seenVenueTop.add(item.venueId);
        return true;
      })
      .slice(0, 6);
    const updatedDate = new Date().toISOString().slice(0, 10);

    const byCode = new Map(US_STATE_REGISTRY.map((s) => [s.code, s]));
    const states = Array.from(stateCountsMap.entries())
      .map(([code, count]) => {
        const meta = byCode.get(code);
        if (!meta) return null;
        return {
          code: meta.code,
          slug: meta.slug,
          name: meta.name,
          tournaments: count,
          venues: stateVenuesMap.get(code)?.size || 0,
        };
      })
      .filter(Boolean)
      .sort((a, b) => b.tournaments - a.tournaments || a.name.localeCompare(b.name));

    return {
      props: {
        states,
        totalTournaments,
        totalVenues,
        totalStates: states.length,
        topGuaranteed,
        updatedDate,
      },
    };
  } catch {
    const fallbackStates = getActiveDailyTournamentStates().map((s) => ({
      code: s.code,
      slug: s.slug,
      name: s.name,
      tournaments: 0,
      venues: 0,
    }));
    return {
      props: {
        states: fallbackStates,
        totalTournaments: 0,
        totalVenues: 0,
        totalStates: fallbackStates.length,
        topGuaranteed: [],
        updatedDate: new Date().toISOString().slice(0, 10),
      },
    };
  }
}

export default function UsDailyTournamentsDirectory({
  states = [],
  totalTournaments = 0,
  totalVenues = 0,
  totalStates = 0,
  topGuaranteed = [],
  updatedDate = '',
}) {
  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'CollectionPage',
        '@id': `${PAGE_URL}#page`,
        url: PAGE_URL,
        name: 'U.S. Daily And Nightly Poker Tournaments By State',
        description:
          'Browse Every Listed Daily And Nightly Live Poker Tournament Across The United States By State With Buy-Ins, Start Times, Guarantees, And Venue Details.',
      },
      {
        '@type': 'ItemList',
        name: 'U.S. States With Active Daily And Nightly Poker Tournaments',
        numberOfItems: states.length,
        itemListElement: states.map((s, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          name: `${s.name} Daily & Nightly Poker Tournaments`,
          url: `https://smarter.poker${dailyTournamentsStatePath(s)}`,
        })),
      },
      {
        '@type': 'FAQPage',
        mainEntity: FAQS.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker/' },
          { '@type': 'ListItem', position: 2, name: 'Daily Tournaments By State', item: PAGE_URL },
        ],
      },
    ],
  };

  return (
    <div style={{ width: '100%', minHeight: '100dvh', background: '#071321', color: '#e2e8f0' }}>
      <SEOHead
        title="U.S. Daily & Nightly Poker Tournaments"
        description="Browse every active U.S. daily and nightly live poker tournament by state. Compare buy-ins, start times, guarantees, game types, and venue schedules."
        canonical={PAGE_PATH}
        ogImage="/api/og/tool-card?tool=venues&title=U.S.+Daily+%26+Nightly+Poker+Tournaments&subtitle=Every+Active+State+Schedule%2C+Buy-Ins+%26+Guarantees&badge=Live+U.S.+Directory"
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={1} />
      <main id="main-content" style={{ maxWidth: 1080, margin: '0 auto', padding: '28px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 16 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>{' / '}
          <span>U.S. Daily &amp; Nightly Poker Tournaments</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 24, marginBottom: 24 }}>
          <p style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#38bdf8', margin: '0 0 8px' }}>
            Complete National Live Schedule
          </p>
          <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: '0 0 12px', color: '#f8fafc' }}>
            U.S. Daily &amp; Nightly Poker Tournaments By State
          </h1>
          <p style={{ fontSize: 16, lineHeight: 1.6, color: '#cbd5e1', margin: '0 0 16px' }}>
            Explore Every Active Nightly And Daily Live Poker Tournament Across The United States With Start Times, Buy-Ins, Guarantees, Venue Types, And Direct Links To Room Schedules, Traveling Tours, And Major Series.
          </p>
          <AiQuickAnswerBox
            label="Quick Answer (2027) - Daily Poker Tournaments"
            summary="Smarter.Poker Tracks Live U.S. Daily And Nightly Poker Tournaments Across Active States With Start Times, Buy-Ins, Guarantees, And Filter Hubs For Tonight, Under $100, PLO, Guaranteed GTD, And Seniors 50+ Events."
            links={[
              { label: 'Tournaments Tonight', href: '/daily-tournaments/tonight' },
              { label: 'Under $100 Buy-Ins', href: '/daily-tournaments/under-100' },
              { label: 'Guaranteed GTD Events', href: '/daily-tournaments/guaranteed' },
            ]}
          />
          {totalTournaments > 0 ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
              <div style={{ background: '#071321', border: '1px solid rgba(56,189,248,0.35)', padding: '10px 16px' }}>
                <div style={{ fontSize: 22, fontWeight: 700, color: '#38bdf8' }}>{totalTournaments.toLocaleString()}</div>
                <div style={{ fontSize: 12, color: '#94a3b8' }}>Active Nightly &amp; Daily Schedules</div>
              </div>
              <div style={{ background: '#071321', border: '1px solid rgba(56,189,248,0.35)', padding: '10px 16px' }}>
                <div style={{ fontSize: 22, fontWeight: 700, color: '#38bdf8' }}>{totalVenues.toLocaleString()}</div>
                <div style={{ fontSize: 12, color: '#94a3b8' }}>Hosting Poker Rooms</div>
              </div>
              <div style={{ background: '#071321', border: '1px solid rgba(56,189,248,0.35)', padding: '10px 16px' }}>
                <div style={{ fontSize: 22, fontWeight: 700, color: '#38bdf8' }}>{totalStates}</div>
                <div style={{ fontSize: 12, color: '#94a3b8' }}>Active U.S. States</div>
              </div>
            </div>
          ) : null}
        </header>


        <SmarterPwaInstallPrompt label="Add Daily Poker Schedules To Home Screen" />

        <SmarterGeoNearYouStrip mode="daily-tournaments" />

        <SmarterExitIntentOffer
          context="daily-tournaments-hub"
          redirectPath="/daily-tournaments"
          headline="Before You Go: Save Nightly Tournament Alerts & Claim 500 Free Diamonds"
          subline="Track U.S. Daily Guarantees, Save Favorite Rooms & Join KINGS CLUB With Your Free Account."
        />

        <SmarterScheduleAlertBar
          variant="daily"
          label="US Daily Poker Tournaments"
          redirectPath="/daily-tournaments"
        />

        {Array.isArray(topGuaranteed) && topGuaranteed.length > 0 ? (
          <section
            aria-labelledby="top-guarantees-heading"
            data-testid="daily-tournaments-top-guarantees"
            style={{ background: '#0a1a2b', border: '1px solid rgba(56, 189, 248, 0.35)', padding: 20, marginBottom: 28 }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'baseline', gap: 8, marginBottom: 14 }}>
              <h2 id="top-guarantees-heading" style={{ fontSize: 20, color: '#f8fafc', margin: 0 }}>
                Top Active U.S. Guaranteed Nightly Poker Tournaments
              </h2>
              {updatedDate ? (
                <span style={{ fontSize: 12, color: '#38bdf8', fontWeight: 700 }}>
                  Live Schedule Verified {updatedDate}
                </span>
              ) : null}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(260px, 1fr))', gap: 12 }}>
              {topGuaranteed.map((t) => (
                <Link
                  key={`${t.venueId}-${t.guaranteed}`}
                  href={`/hub/venues/${t.venueId}`}
                  style={{
                    display: 'block',
                    background: '#06101f',
                    border: '1px solid rgba(148,184,224,0.22)',
                    padding: 14,
                    textDecoration: 'none',
                    color: '#f8fafc',
                  }}
                >
                  <div style={{ fontSize: 16, fontWeight: 800, color: '#5cc8fb', marginBottom: 4 }}>
                    ${t.guaranteed.toLocaleString()} Guaranteed
                  </div>
                  <div style={{ fontSize: 14, fontWeight: 700, color: '#f8fafc', marginBottom: 4 }}>
                    {t.venueName} ({t.city ? `${t.city}, ${t.state}` : t.state})
                  </div>
                  <div style={{ fontSize: 12.5, color: '#cbd5e1' }}>
                    {t.buyIn > 0 ? `$${t.buyIn} Buy-In · ` : ''}{t.dayOfWeek}{t.startTime ? ` · ${t.startTime}` : ''}
                  </div>
                </Link>
              ))}
            </div>
          </section>
        ) : null}

        <section aria-labelledby="states-directory" style={{ marginBottom: 28 }}>
          <h2 id="states-directory" style={{ fontSize: 22, color: '#f8fafc', marginBottom: 14 }}>
            Select A U.S. State To View All Nightly Poker Tournaments
          </h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', gap: 12 }}>
            {states.map((s) => (
              <Link
                key={s.code}
                href={dailyTournamentsStatePath(s)}
                style={{
                  display: 'block',
                  background: '#0a1a2b',
                  border: '1px solid rgba(148,184,224,0.24)',
                  padding: 16,
                  textDecoration: 'none',
                  color: '#f8fafc',
                }}
              >
                <div style={{ fontSize: 17, fontWeight: 700, color: '#38bdf8', marginBottom: 4 }}>
                  {s.name} ({s.code})
                </div>
                <div style={{ fontSize: 13, color: '#cbd5e1' }}>
                  {s.tournaments > 0
                    ? `${s.tournaments.toLocaleString()} Tournaments · ${s.venues} Venues`
                    : 'View Live Daily Schedule'}
                </div>
              </Link>
            ))}
          </div>
        </section>

        <section aria-labelledby="related-hubs" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="related-hubs" style={{ fontSize: 20, color: '#f8fafc', marginTop: 0 }}>
            Explore All U.S. Poker Tours, Series &amp; Live Schedules
          </h2>
          <ul style={{ margin: 0, paddingLeft: 20, lineHeight: 1.9 }}>
            <li><Link href="/daily-tournaments/tonight" style={{ color: '#38bdf8' }}>Live Poker Tournaments Tonight Across The U.S.</Link></li>
            <li><Link href="/daily-tournaments/under-100" style={{ color: '#38bdf8' }}>Live U.S. Daily Poker Tournaments Under $100</Link></li>
            <li><Link href="/daily-tournaments/plo" style={{ color: '#38bdf8' }}>Daily Pot-Limit Omaha (PLO) Poker Tournaments</Link></li>
            <li><Link href="/daily-tournaments/guaranteed" style={{ color: '#38bdf8' }}>Guaranteed Prize Pool Daily Poker Tournaments</Link></li>
            <li><Link href="/daily-tournaments/seniors" style={{ color: '#38bdf8' }}>Senior Poker Tournaments (50+ Events)</Link></li>
            <li><Link href="/hub/daily-tournaments" style={{ color: '#38bdf8' }}>Interactive Daily Tournament Finder (Filter By Buy-In, Day &amp; Guarantee)</Link></li>
            <li><Link href="/hub/poker-tours" style={{ color: '#38bdf8' }}>All U.S. Traveling Poker Tours (WSOP, WPT, WSOPC, MSPT, RGPS, PGT &amp; More)</Link></li>
            <li><Link href="/hub/poker-series" style={{ color: '#38bdf8' }}>Complete U.S. Poker Tournament Series Calendar</Link></li>
            <li><Link href="/poker-series/2027" style={{ color: '#38bdf8' }}>2027 Major Poker Tournament Series Schedule Hubs</Link></li>
            <li><Link href="/hub/tournaments/this-weekend" style={{ color: '#38bdf8' }}>Live Poker Tournaments This Weekend</Link></li>
            <li><Link href="/club-commander" style={{ color: '#5cc8fb' }}>Poker Room Operator? List Your Tournaments Free, Or Run Your Floor With Club Commander</Link></li>
          </ul>
        </section>

        <section aria-labelledby="daily-faq" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="daily-faq" style={{ fontSize: 22, color: '#f8fafc', marginTop: 0 }}>U.S. Daily Poker Tournaments FAQ</h2>
          {FAQS.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <SmarterScheduleEmbedBox
          title="Embed Live U.S. Daily Poker Tournament Schedules On Your Site"
          subtitle="Poker rooms, blogs, and local clubs can embed our free, always-updated national daily tournament directory with zero paywalls."
          embedPath="/daily-tournaments"
          linkText="U.S. Daily Poker Tournaments | Smarter.Poker"
        />

        <NextStepSessionChain
          heading="Continue Planning Your Next Poker Tournament"
          steps={[
            { href: '/daily-tournaments/tonight', label: 'Poker Tournaments Tonight' },
            { href: '/tools/icm-calculator', label: 'Tournament ICM Calculator' },
            { href: '/poker-rooms', label: 'Browse Live U.S. Poker Rooms' },
            { href: '/auth/signup?redirect=/daily-tournaments&src=session-chain', label: 'Free Account + 500 Diamonds' },
          ]}
        />

        <SmarterAccountUnlockGate variant="video-drill" context="daily-tournaments-index" redirectPath="/daily-tournaments" />
      </main>
    </div>
  );
}
