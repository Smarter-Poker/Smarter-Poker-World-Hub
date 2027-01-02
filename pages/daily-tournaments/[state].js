import React, { useMemo, useState } from 'react';
import Link from 'next/link';
import SEOHead from '../../src/components/seo/SEOHead';
import UniversalHeader from '../../src/components/ui/UniversalHeader';
import SmarterAccountUnlockGate from '../../src/components/seo/SmarterAccountUnlockGate';
import AiQuickAnswerBox from '../../src/components/seo/AiQuickAnswerBox';
import SmarterConversionCta from '../../src/components/seo/SmarterConversionCta';
import SmarterExitIntentOffer from '../../src/components/seo/SmarterExitIntentOffer';
import SmarterScheduleAlertBar from '../../src/components/seo/SmarterScheduleAlertBar';
import SmarterScheduleEmbedBox from '../../src/components/seo/SmarterScheduleEmbedBox';
import { requireServiceRoleKey } from '../../src/lib/server/serviceRoleKey';
import { createClient } from '../../src/lib/supabaseServerClient';
import {
  findUsStateByParam,
  formatVenueTypeLabel,
  getActiveDailyTournamentStates,
  dailyTournamentsStatePath,
} from '../../src/lib/seo/usDailyTournamentStates.mjs';

export async function getServerSideProps({ params, res }) {
  const stateMeta = findUsStateByParam(params?.state);
  if (!stateMeta) {
    return { notFound: true };
  }

  // Canonicalize 2-letter code URLs (e.g. /daily-tournaments/nv -> /daily-tournaments/nevada)
  if (String(params?.state || '').toLowerCase() !== stateMeta.slug) {
    return {
      redirect: {
        destination: `/daily-tournaments/${stateMeta.slug}`,
        permanent: true,
      },
    };
  }

  res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=86400');

  const venuesById = new Map();
  const tournaments = [];

  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('pages/daily-tournaments/[state]');
    const supabase = createClient(url, key);

    const { data: venueRows } = await supabase
      .from('poker_venues')
      .select('id, name, city, state, venue_type')
      .eq('is_active', true)
      .ilike('state', stateMeta.code)
      .limit(1000);

    const venueIds = [];
    for (const v of venueRows || []) {
      const id = Number(v.id);
      if (!Number.isInteger(id) || id <= 0) continue;
      venueIds.push(id);
      venuesById.set(id, {
        id,
        name: v.name || 'Poker Room',
        city: v.city || '',
        state: stateMeta.code,
        venueType: formatVenueTypeLabel(v.venue_type),
      });
    }

    if (venueIds.length > 0) {
      const PAGE_SIZE = 1000;
      const VENUE_CHUNK = 200;
      for (let vStart = 0; vStart < venueIds.length; vStart += VENUE_CHUNK) {
        const chunkVenueIds = venueIds.slice(vStart, vStart + VENUE_CHUNK);
        for (let offset = 0; offset < 4000; offset += PAGE_SIZE) {
          const { data: rows, error } = await supabase
            .from('venue_daily_tournaments')
            .select(
              'id, venue_id, venue_name, day_of_week, event_date, start_time, buy_in, game_type, format, guaranteed, tournament_name, starting_stack, blind_levels, level_duration_minutes, late_registration, rebuy_addon, structure_sheet_url, source_url',
            )
            .eq('is_active', true)
            .or('is_suppressed.is.null,is_suppressed.eq.false')
            .in('venue_id', chunkVenueIds.slice(0, VENUE_CHUNK))
            .order('buy_in', { ascending: true })
            .order('id', { ascending: true })
            .range(offset, offset + PAGE_SIZE - 1);
          if (error || !rows || rows.length === 0) break;
          for (const r of rows) {
            const vInfo = venuesById.get(Number(r.venue_id));
            tournaments.push({
              id: r.id,
              venueId: Number(r.venue_id),
              venueName: vInfo?.name || r.venue_name || 'Poker Room',
              city: vInfo?.city || '',
              venueType: vInfo?.venueType || 'Poker Room',
              dayOfWeek: r.day_of_week || r.event_date || 'Daily',
              eventDate: r.event_date || null,
              startTime: r.start_time || 'TBD',
              buyIn: typeof r.buy_in === 'number' ? r.buy_in : null,
              gameType: r.game_type || 'NLH',
              format: r.format || null,
              guaranteed: typeof r.guaranteed === 'number' && r.guaranteed > 0 ? r.guaranteed : null,
              tournamentName: r.tournament_name || `${r.game_type || 'NLH'} Daily Tournament`,
              startingStack: r.starting_stack || null,
              blindLevels: r.blind_levels || (r.level_duration_minutes ? `${r.level_duration_minutes}m` : null),
              lateRegistration: r.late_registration || null,
              rebuyAddon: r.rebuy_addon || null,
              sourceUrl: r.structure_sheet_url || r.source_url || null,
            });
          }
          if (rows.length < PAGE_SIZE) break;
        }
      }
    }
  } catch {
    // Graceful empty fallback if DB temporarily unreachable
  }

  // Group tournaments by venue and collapse identical recurring calendar dates
  // into clean distinct schedule slots so players see every morning/evening event.
  const venueGroupsMap = new Map();
  for (const t of tournaments) {
    if (!venueGroupsMap.has(t.venueId)) {
      venueGroupsMap.set(t.venueId, {
        venueId: t.venueId,
        venueName: t.venueName,
        city: t.city,
        venueType: t.venueType,
        slotMap: new Map(),
        events: [],
      });
    }
    const group = venueGroupsMap.get(t.venueId);
    const slotKey = `${String(t.dayOfWeek || '').toLowerCase()}|${String(t.startTime || '').toLowerCase()}|${t.buyIn ?? ''}|${String(t.tournamentName || '').toLowerCase()}`;
    const existing = group.slotMap.get(slotKey);
    if (existing) {
      existing.occurrences += 1;
      if (!existing.guaranteed && t.guaranteed) existing.guaranteed = t.guaranteed;
      if (!existing.startingStack && t.startingStack) existing.startingStack = t.startingStack;
      if (!existing.blindLevels && t.blindLevels) existing.blindLevels = t.blindLevels;
      if (!existing.lateRegistration && t.lateRegistration) existing.lateRegistration = t.lateRegistration;
      if (!existing.sourceUrl && t.sourceUrl) existing.sourceUrl = t.sourceUrl;
    } else if (group.events.length < 40) {
      const slot = { ...t, occurrences: 1 };
      group.slotMap.set(slotKey, slot);
      group.events.push(slot);
    }
  }

  const venueGroups = Array.from(venueGroupsMap.values())
    .map(({ slotMap: _slotMap, ...rest }) => rest)
    .sort((a, b) => b.events.length - a.events.length || a.venueName.localeCompare(b.venueName));

  const buyIns = tournaments.map((t) => t.buyIn).filter((b) => typeof b === 'number' && b > 0);
  const minBuyIn = buyIns.length ? Math.min(...buyIns) : null;
  const maxBuyIn = buyIns.length ? Math.max(...buyIns) : null;
  const gtdCount = tournaments.filter((t) => t.guaranteed && t.guaranteed > 0).length;

  const neighborStates = getActiveDailyTournamentStates()
    .filter((s) => s.code !== stateMeta.code)
    .slice(0, 10);

  return {
    props: {
      stateMeta,
      totalTournaments: tournaments.length,
      totalVenues: venueGroups.length,
      minBuyIn,
      maxBuyIn,
      gtdCount,
      venueGroups,
      neighborStates,
    },
  };
}

export default function StateDailyTournamentsPage({
  stateMeta,
  totalTournaments = 0,
  totalVenues = 0,
  minBuyIn = null,
  maxBuyIn = null,
  gtdCount = 0,
  venueGroups = [],
  neighborStates = [],
}) {
  const pagePath = `/daily-tournaments/${stateMeta.slug}`;
  const pageUrl = `https://smarter.poker${pagePath}`;
  const buyInRangeText = minBuyIn && maxBuyIn ? `$${minBuyIn.toLocaleString()} To $${maxBuyIn.toLocaleString()}` : 'All Stakes';

  const [dayFilter, setDayFilter] = useState('All');
  const [buyInFilter, setBuyInFilter] = useState('all');
  const [gameFilter, setGameFilter] = useState('All');

  const topCities = useMemo(() => {
    const map = new Map();
    for (const vg of venueGroups) {
      const c = String(vg.city || '').trim();
      if (!c) continue;
      const slug = c.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
      if (!slug) continue;
      if (!map.has(slug)) map.set(slug, { slug, name: c, count: 0 });
      map.get(slug).count += (vg.events || []).length;
    }
    return [...map.values()].sort((a, b) => b.count - a.count).slice(0, 12);
  }, [venueGroups]);

  const filteredVenueGroups = useMemo(() => {
    if (dayFilter === 'All' && buyInFilter === 'all' && gameFilter === 'All') return venueGroups;
    return venueGroups
      .map((vg) => {
        const events = (vg.events || []).filter((ev) => {
          if (dayFilter !== 'All') {
            const d = String(ev.dayOfWeek || '').toLowerCase();
            if (dayFilter === 'Daily') {
              if (!d.includes('daily') && !d.includes('every')) return false;
            } else if (!d.includes(dayFilter.toLowerCase()) && !d.includes('daily')) {
              return false;
            }
          }
          const bi = Number(ev.buyIn) || 0;
          if (buyInFilter === 'under100' && (bi <= 0 || bi >= 100)) return false;
          if (buyInFilter === '100to300' && (bi < 100 || bi > 300)) return false;
          if (buyInFilter === 'over300' && bi <= 300) return false;
          if (gameFilter !== 'All') {
            const g = String(ev.gameType || '').toUpperCase();
            if (gameFilter === 'NLH' && !g.includes('NLH') && !g.includes('HOLD')) return false;
            if (gameFilter === 'PLO' && !g.includes('PLO') && !g.includes('OMAHA')) return false;
            if (gameFilter === 'Mixed' && (g.includes('NLH') || g.includes('PLO'))) return false;
          }
          return true;
        });
        return { ...vg, events };
      })
      .filter((vg) => vg.events.length > 0);
  }, [venueGroups, dayFilter, buyInFilter, gameFilter]);

  const icsUrl = `/api/calendar/daily-tournaments.ics?state=${stateMeta.code}`;
  const mdUrl = `${pagePath}.md`;
  const chatGptPromptUrl = `https://chatgpt.com/?q=${encodeURIComponent(`Summarize tonight's best daily poker tournaments in ${stateMeta.name} from ${pageUrl}`)}`;

  const faqs = [
    {
      q: `How Many Daily And Nightly Poker Tournaments Are Listed In ${stateMeta.name}?`,
      a: totalTournaments > 0
        ? `Smarter.Poker Currently Lists ${totalTournaments.toLocaleString()} Active Daily And Nightly Poker Tournaments Across ${totalVenues} Poker Rooms In ${stateMeta.name}, With Buy-Ins Ranging From ${buyInRangeText}.`
        : `Smarter.Poker Tracks Live Daily And Nightly Poker Schedules Across ${stateMeta.name} Card Rooms And Casinos With Direct Links To Each Venue Page.`,
    },
    {
      q: `Where Can I Find Guaranteed Prize Pool Poker Tournaments In ${stateMeta.name}?`,
      a: gtdCount > 0
        ? `There Are ${gtdCount.toLocaleString()} Guaranteed Prize Pool Daily And Weekly Tournaments Listed In ${stateMeta.name}. You Can Filter By Guarantee, Buy-In, And Day Of Week In Our Interactive Daily Tournament Finder.`
        : `Use The Smarter.Poker Interactive Daily Tournament Finder To Filter ${stateMeta.name} Schedules By Guarantee, Buy-In, Game Type, And Start Time.`,
    },
    ...(minBuyIn
      ? [
          {
            q: `What Is The Lowest Buy-In Daily Poker Tournament In ${stateMeta.name}?`,
            a: `Verified Daily Poker Tournaments In ${stateMeta.name} Start From $${minBuyIn.toLocaleString()} Across ${totalVenues} Active Poker Rooms.`,
          },
        ]
      : []),
  ];

  const topEvents = venueGroups
    .flatMap((vg) => vg.events.slice(0, 2))
    .slice(0, 15);

  const jsonLd = {
    '@context': 'https://schema.org',
    '@graph': [
      {
        '@type': 'ItemList',
        name: `${stateMeta.name} Daily And Nightly Poker Tournaments`,
        numberOfItems: totalTournaments,
        itemListElement: topEvents.map((ev, idx) => ({
          '@type': 'ListItem',
          position: idx + 1,
          item: {
            '@type': 'SportsEvent',
            name: `${ev.venueName} - ${ev.tournamentName}`,
            sport: 'Poker',
            url: `https://smarter.poker/hub/venues/${ev.venueId}`,
            location: {
              '@type': 'Place',
              name: ev.venueName,
              address: {
                '@type': 'PostalAddress',
                addressLocality: ev.city || stateMeta.name,
                addressRegion: stateMeta.code,
                addressCountry: 'US',
              },
            },
            ...(ev.buyIn != null
              ? {
                  offers: {
                    '@type': 'Offer',
                    price: String(ev.buyIn),
                    priceCurrency: 'USD',
                    url: `https://smarter.poker/hub/venues/${ev.venueId}`,
                  },
                }
              : {}),
          },
        })),
      },
      {
        '@type': 'FAQPage',
        mainEntity: faqs.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      },
      {
        '@type': 'BreadcrumbList',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Smarter.Poker', item: 'https://smarter.poker/' },
          { '@type': 'ListItem', position: 2, name: 'Daily Tournaments', item: 'https://smarter.poker/daily-tournaments' },
          { '@type': 'ListItem', position: 3, name: `${stateMeta.name} Daily Tournaments`, item: pageUrl },
        ],
      },
    ],
  };

  return (
    <div style={{ width: '100%', minHeight: '100dvh', background: '#071321', color: '#e2e8f0' }}>
      <SEOHead
        title={(() => {
          if (totalTournaments > 0 && minBuyIn) {
            const full = `${stateMeta.name} Daily Poker Tournaments: ${totalTournaments.toLocaleString()} From $${minBuyIn.toLocaleString()}`;
            if (full.length <= 54) return full;
            const compact = `${stateMeta.name} Daily Poker Tournaments (${totalTournaments.toLocaleString()})`;
            if (compact.length <= 54) return compact;
          }
          return `${stateMeta.name} Daily Poker Tournaments`;
        })()}
        description={
          totalTournaments > 0 && minBuyIn
            ? `${totalTournaments.toLocaleString()} Live ${stateMeta.name} (${stateMeta.code}) Daily Poker Tournaments Starting From $${minBuyIn.toLocaleString()} Across ${totalVenues || 'All'} Rooms With Buy-Ins, Guarantees, And Start Times.`
            : `Live ${stateMeta.name} (${stateMeta.code}) Daily And Nightly Poker Tournament Schedules Across ${totalVenues || 'All'} Rooms. Compare Buy-Ins, Start Times, Guarantees, And Venue Details.`
        }
        canonical={pagePath}
        ogImage={`/api/og/tool-card?tool=venues&title=${encodeURIComponent(`${stateMeta.name} Daily Poker Tournaments`)}&subtitle=${encodeURIComponent(`${totalTournaments.toLocaleString()} Schedules Across ${totalVenues} Rooms`)}&badge=${encodeURIComponent(`${stateMeta.code} Live Schedule`)}`}
        jsonLd={jsonLd}
      />
      <UniversalHeader pageDepth={2} />
      <main id="main-content" style={{ maxWidth: 1080, margin: '0 auto', padding: '28px 18px 64px' }}>
        <nav aria-label="Breadcrumb" style={{ fontSize: 13, color: '#94a3b8', marginBottom: 16 }}>
          <Link href="/" style={{ color: '#38bdf8' }}>Smarter.Poker</Link>{' / '}
          <Link href="/daily-tournaments" style={{ color: '#38bdf8' }}>Daily Tournaments</Link>{' / '}
          <span>{stateMeta.name}</span>
        </nav>

        <header style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.28)', padding: 24, marginBottom: 24 }}>
          <p style={{ fontSize: 12, letterSpacing: '0.08em', textTransform: 'uppercase', color: '#38bdf8', margin: '0 0 8px' }}>
            {stateMeta.name} ({stateMeta.code}) Live Nightly Schedule
          </p>
          <h1 style={{ fontSize: 32, lineHeight: 1.2, margin: '0 0 12px', color: '#f8fafc' }}>
            {stateMeta.name} Daily &amp; Nightly Poker Tournaments
          </h1>
          <p style={{ fontSize: 16, lineHeight: 1.6, color: '#cbd5e1', margin: '0 0 16px' }}>
            Complete List Of Active Daily And Nightly Live Poker Tournaments In {stateMeta.name}, Including Buy-Ins ({buyInRangeText}), Start Times, Guarantees, Game Types, Formats, And Direct Links To Every Hosting Poker Room.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 12 }}>
            <div style={{ background: '#071321', border: '1px solid rgba(56,189,248,0.35)', padding: '10px 16px' }}>
              <div style={{ fontSize: 22, fontWeight: 700, color: '#38bdf8' }}>{totalTournaments.toLocaleString()}</div>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>Active Tournaments</div>
            </div>
            <div style={{ background: '#071321', border: '1px solid rgba(56,189,248,0.35)', padding: '10px 16px' }}>
              <div style={{ fontSize: 22, fontWeight: 700, color: '#38bdf8' }}>{totalVenues.toLocaleString()}</div>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>Poker Rooms</div>
            </div>
            <div style={{ background: '#071321', border: '1px solid rgba(56,189,248,0.35)', padding: '10px 16px' }}>
              <div style={{ fontSize: 22, fontWeight: 700, color: '#38bdf8' }}>{gtdCount.toLocaleString()}</div>
              <div style={{ fontSize: 12, color: '#94a3b8' }}>Guaranteed Prize Pools</div>
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10, marginTop: 16 }}>
            <a
              href={icsUrl}
              style={{ background: '#0ea5e9', color: '#082f49', fontWeight: 800, fontSize: 13, padding: '8px 14px', textDecoration: 'none' }}
            >
              Add To Calendar (.Ics)
            </a>
            <a
              href={mdUrl}
              style={{ background: '#071321', color: '#38bdf8', border: '1px solid rgba(56,189,248,0.4)', fontWeight: 700, fontSize: 13, padding: '8px 14px', textDecoration: 'none' }}
            >
              Markdown Mirror (.Md)
            </a>
            <a
              href={chatGptPromptUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{ background: '#071321', color: '#e2e8f0', border: '1px solid rgba(148,184,224,0.35)', fontWeight: 700, fontSize: 13, padding: '8px 14px', textDecoration: 'none' }}
            >
              Summarize In ChatGPT
            </a>
            <Link
              href={`/embed/daily-tournaments?state=${stateMeta.code}`}
              style={{ background: '#071321', color: '#5cc8fb', border: '1px solid rgba(92,200,251,0.4)', fontWeight: 700, fontSize: 13, padding: '8px 14px', textDecoration: 'none' }}
            >
              Embed Live Widget
            </Link>
          </div>
          {topCities.length > 0 ? (
            <div style={{ marginTop: 16, display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
              <span style={{ fontSize: 12, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>
                Top Cities:
              </span>
              {topCities.map((c) => (
                <Link
                  key={c.slug}
                  href={`/daily-tournaments/${stateMeta.slug}/${c.slug}`}
                  style={{
                    background: '#071321',
                    border: '1px solid rgba(148,184,224,0.3)',
                    color: '#38bdf8',
                    padding: '5px 10px',
                    fontSize: 12,
                    fontWeight: 700,
                    textDecoration: 'none',
                  }}
                >
                  {c.name}
                </Link>
              ))}
            </div>
          ) : null}
        </header>

        <SmarterScheduleAlertBar
          variant="daily"
          label={stateMeta.name}
          redirectPath={pagePath}
        />

        <section
          aria-label="Filter State Daily Tournaments"
          style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 14, marginBottom: 20 }}
        >
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
            {['All', 'Daily', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'].map((d) => (
              <button
                key={d}
                type="button"
                onClick={() => setDayFilter(d)}
                style={{
                  padding: '6px 10px',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: dayFilter === d ? '#38bdf8' : '#071321',
                  color: dayFilter === d ? '#082f49' : '#e2e8f0',
                  border: '1px solid rgba(148,184,224,0.3)',
                }}
              >
                {d}
              </button>
            ))}
            {[
              { id: 'all', label: 'All Buy-Ins' },
              { id: 'under100', label: 'Under $100' },
              { id: '100to300', label: '$100 To $300' },
              { id: 'over300', label: '$300+' },
            ].map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => setBuyInFilter(b.id)}
                style={{
                  padding: '6px 10px',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: buyInFilter === b.id ? '#5cc8fb' : '#071321',
                  color: buyInFilter === b.id ? '#082f49' : '#e2e8f0',
                  border: '1px solid rgba(148,184,224,0.3)',
                }}
              >
                {b.label}
              </button>
            ))}
            {['All', 'NLH', 'PLO', 'Mixed'].map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => setGameFilter(g)}
                style={{
                  padding: '6px 10px',
                  fontSize: 12,
                  fontWeight: 700,
                  cursor: 'pointer',
                  background: gameFilter === g ? '#86daff' : '#071321',
                  color: gameFilter === g ? '#071321' : '#e2e8f0',
                  border: '1px solid rgba(148,184,224,0.3)',
                }}
              >
                {g}
              </button>
            ))}
          </div>
        </section>

        <section aria-labelledby="venue-schedules" style={{ marginBottom: 28 }}>
          <h2 id="venue-schedules" style={{ fontSize: 22, color: '#f8fafc', marginBottom: 14 }}>
            {stateMeta.name} Poker Rooms Hosting Nightly Tournaments
          </h2>
          {filteredVenueGroups.length === 0 ? (
            <div style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20 }}>
              <p style={{ margin: 0, color: '#cbd5e1' }}>
                No Active Daily Tournaments Are Currently Scheduled In {stateMeta.name}. Explore Nearby States Or Browse The Full National Interactive Daily Tournament Finder.
              </p>
            </div>
          ) : (
            <div style={{ display: 'grid', gap: 16 }}>
              {filteredVenueGroups.map((vg) => (
                <article
                  key={vg.venueId}
                  style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 18 }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                    <h3 style={{ margin: 0, fontSize: 19, color: '#f8fafc' }}>
                      <Link href={`/hub/venues/${vg.venueId}`} style={{ color: '#38bdf8', textDecoration: 'none' }}>
                        {vg.venueName}
                      </Link>
                    </h3>
                    <span style={{ fontSize: 13, color: '#94a3b8' }}>
                      {[vg.city, stateMeta.code].filter(Boolean).join(', ')} · {vg.venueType} · {vg.events.length} Listed
                    </span>
                  </div>
                  <div style={{ overflowX: 'auto' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid rgba(148,184,224,0.22)', textAlign: 'left', color: '#94a3b8' }}>
                          <th style={{ padding: '6px 8px' }}>Day</th>
                          <th style={{ padding: '6px 8px' }}>Time</th>
                          <th style={{ padding: '6px 8px' }}>Tournament</th>
                          <th style={{ padding: '6px 8px' }}>Buy-In</th>
                          <th style={{ padding: '6px 8px' }}>Game</th>
                          <th style={{ padding: '6px 8px' }}>Guarantee</th>
                          <th style={{ padding: '6px 8px' }}>Details</th>
                        </tr>
                      </thead>
                      <tbody>
                        {vg.events.map((ev) => {
                          const detailParts = [
                            ev.format,
                            ev.startingStack ? `${Number(ev.startingStack).toLocaleString()} Chips` : null,
                            ev.blindLevels ? `${ev.blindLevels} Levels` : null,
                            ev.lateRegistration ? `Late Reg: ${ev.lateRegistration}` : null,
                            ev.rebuyAddon ? ev.rebuyAddon : null,
                          ].filter(Boolean);
                          return (
                            <tr key={ev.id} style={{ borderBottom: '1px solid rgba(148,184,224,0.12)' }}>
                              <td style={{ padding: '6px 8px', whiteSpace: 'nowrap', color: '#e2e8f0' }}>{ev.dayOfWeek}</td>
                              <td style={{ padding: '6px 8px', whiteSpace: 'nowrap', color: '#38bdf8' }}>{ev.startTime}</td>
                              <td style={{ padding: '6px 8px', color: '#f8fafc' }}>{ev.tournamentName}</td>
                              <td style={{ padding: '6px 8px', whiteSpace: 'nowrap', fontWeight: 700, color: '#f8fafc' }}>
                                {ev.buyIn != null ? `$${ev.buyIn.toLocaleString()}` : 'TBD'}
                              </td>
                              <td style={{ padding: '6px 8px', whiteSpace: 'nowrap', color: '#cbd5e1' }}>{ev.gameType}</td>
                              <td style={{ padding: '6px 8px', whiteSpace: 'nowrap', color: '#38bdf8' }}>
                                {ev.guaranteed ? `$${ev.guaranteed.toLocaleString()} GTD` : 'N/A'}
                              </td>
                              <td style={{ padding: '6px 8px', color: '#94a3b8' }}>
                                {detailParts.length > 0 ? detailParts.join(' · ') : 'Standard Structure'}
                                {ev.sourceUrl ? (
                                  <>
                                    {' · '}
                                    <a
                                      href={ev.sourceUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      style={{ color: '#38bdf8', textDecoration: 'underline' }}
                                    >
                                      Schedule
                                    </a>
                                  </>
                                ) : null}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="state-faq" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 id="state-faq" style={{ fontSize: 22, color: '#f8fafc', marginTop: 0 }}>{stateMeta.name} Poker Tournaments FAQ</h2>
          {faqs.map((f) => (
            <div key={f.q} style={{ marginBottom: 14 }}>
              <h3 style={{ fontSize: 16, color: '#f8fafc', margin: '0 0 4px' }}>{f.q}</h3>
              <p style={{ fontSize: 14, lineHeight: 1.55, color: '#cbd5e1', margin: 0 }}>{f.a}</p>
            </div>
          ))}
        </section>

        <section aria-label="Popular Tournament Filters" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 style={{ fontSize: 19, color: '#f8fafc', marginTop: 0 }}>Browse National Daily Tournament Filters</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <Link href="/daily-tournaments/tonight" style={{ background: '#071321', border: '1px solid rgba(56,189,248,0.35)', padding: '6px 12px', color: '#38bdf8', textDecoration: 'none', fontSize: 13 }}>Tournaments Tonight</Link>
            <Link href="/daily-tournaments/under-100" style={{ background: '#071321', border: '1px solid rgba(56,189,248,0.35)', padding: '6px 12px', color: '#38bdf8', textDecoration: 'none', fontSize: 13 }}>Under $100 Buy-Ins</Link>
            <Link href="/daily-tournaments/plo" style={{ background: '#071321', border: '1px solid rgba(56,189,248,0.35)', padding: '6px 12px', color: '#38bdf8', textDecoration: 'none', fontSize: 13 }}>Daily PLO Events</Link>
            <Link href="/daily-tournaments/guaranteed" style={{ background: '#071321', border: '1px solid rgba(56,189,248,0.35)', padding: '6px 12px', color: '#38bdf8', textDecoration: 'none', fontSize: 13 }}>Guaranteed Prize Pools</Link>
            <Link href="/daily-tournaments/seniors" style={{ background: '#071321', border: '1px solid rgba(56,189,248,0.35)', padding: '6px 12px', color: '#38bdf8', textDecoration: 'none', fontSize: 13 }}>Senior Events (50+)</Link>
            <Link href="/club-commander" style={{ background: '#071321', border: '1px solid rgba(92,200,251,0.4)', padding: '6px 12px', color: '#5cc8fb', textDecoration: 'none', fontSize: 13 }}>Run Your Room With Club Commander</Link>
          </div>
        </section>

        <section aria-label="Other States" style={{ background: '#0a1a2b', border: '1px solid rgba(148,184,224,0.24)', padding: 20, marginBottom: 24 }}>
          <h2 style={{ fontSize: 19, color: '#f8fafc', marginTop: 0 }}>More U.S. Daily Poker Tournament States</h2>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            {neighborStates.map((ns) => (
              <Link
                key={ns.code}
                href={dailyTournamentsStatePath(ns)}
                style={{
                  background: '#071321',
                  border: '1px solid rgba(148,184,224,0.28)',
                  padding: '6px 12px',
                  color: '#38bdf8',
                  textDecoration: 'none',
                  fontSize: 13,
                }}
              >
                {ns.name} ({ns.code})
              </Link>
            ))}
          </div>
        </section>

        <SmarterScheduleEmbedBox
          embedUrl={`https://smarter.poker/embed/daily-tournaments?state=${stateMeta.code}`}
          label={`Embed Live ${stateMeta.name} Daily Poker Tournaments On Your Site`}
        />

        <AiQuickAnswerBox
          label={`Quick Answer (2027) - ${stateMeta.name} Daily Poker Tournaments`}
          summary={`Browse Live ${stateMeta.name} Daily And Nightly Poker Tournament Schedules, Buy-Ins, Start Times, And Guaranteed Prize Pools Updated Daily On Smarter.Poker.`}
          links={[
            { label: `${stateMeta.name} Poker Rooms`, href: `/poker-rooms/states/${stateMeta.slug}` },
            { label: 'Tournaments Tonight', href: '/daily-tournaments/tonight' },
            { label: '2027 Poker Series Schedules', href: '/poker-series/2027' },
          ]}
        />

        <SmarterConversionCta
          eyebrow={`${stateMeta.name} Live Poker Companion`}
          title={`Save ${stateMeta.name} Nightly Tournaments & Join KINGS CLUB Free`}
          description={`Create A Free Smarter.Poker Account To Track ${stateMeta.name} Guarantees, Save Favorite Rooms, And Claim 500 Free Diamonds.`}
          primaryLabel="Create Free Account"
          primaryHref={`/auth/signup?redirect=${encodeURIComponent(pagePath)}&src=daily-tournaments-${encodeURIComponent(stateMeta.slug)}`}
          secondaryLabel="Browse All U.S. States"
          secondaryHref="/daily-tournaments"
          highlights={[`${stateMeta.name} Daily Schedules`, '500 Free Diamonds', 'KINGS CLUB Access']}
        />

        <SmarterExitIntentOffer
          context={`daily-tournaments-${stateMeta.slug}`}
          redirectPath={pagePath}
          headline={`Before You Go: Save ${stateMeta.name} Tournament Alerts & 500 Free Diamonds`}
          subline={`Create Your Free Account To Track ${stateMeta.name} Nightly Buy-Ins, Guarantees & Join KINGS CLUB.`}
        />

        <section
          aria-label={`Local Poker Home Games In ${stateMeta.name}`}
          data-testid="state-daily-home-games-crosslink"
          style={{
            marginTop: 22,
            marginBottom: 20,
            padding: '16px 18px',
            background: '#0a1628',
            border: '1px solid rgba(56,189,248,0.28)',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
          }}
        >
          <div>
            <div style={{ fontSize: 11, fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.08em' }}>
              Local Home Games &amp; Leagues In {stateMeta.name}
            </div>
            <div style={{ fontSize: 14, fontWeight: 700, color: '#f8fafc', marginTop: 2 }}>
              Looking For A Friendly {stateMeta.name} Home Game Or Hosting A Weekly Poker League?
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
            <Link
              href={`/hub/home-games/in/${stateMeta.code.toLowerCase()}`}
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 40, padding: '0 14px', background: '#0284c7', color: '#fff', fontSize: 13, fontWeight: 800, textDecoration: 'none' }}
            >
              Browse {stateMeta.name} Home Games →
            </Link>
            <Link
              href="/club-commander/home-game-and-league-software"
              style={{ display: 'inline-flex', alignItems: 'center', minHeight: 40, padding: '0 14px', background: '#06101f', border: '1px solid rgba(56,189,248,0.4)', color: '#cbd5e1', fontSize: 13, fontWeight: 700, textDecoration: 'none' }}
            >
              Club Commander Home Game Software
            </Link>
          </div>
        </section>

        <SmarterAccountUnlockGate
          variant="live-venue-intel"
          context={`daily-tournaments-${stateMeta.slug}`}
          title={`Save ${stateMeta.name} Rooms & Tonight's Guarantee Alerts Free`}
          redirectPath={pagePath}
        />
      </main>
    </div>
  );
}
