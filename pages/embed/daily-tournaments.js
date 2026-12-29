/**
 * /embed/daily-tournaments
 * Zero-cookie embeddable live U.S. Daily Poker Tournaments widget for poker blogs,
 * Meetup home games, casino guides, and streamers.
 */
import React from 'react';
import Head from 'next/head';
import {
  findUsStateByParam,
  formatVenueTypeLabel,
} from '../../src/lib/seo/usDailyTournamentStates.mjs';
import { requireServiceRoleKey } from '../../src/lib/server/serviceRoleKey';
import { createClient } from '../../src/lib/supabaseServerClient';
import { applyListedRoomFilter, isListedRoom } from '../../src/lib/poker-near-me/listedRooms.mjs';
import { isServableDailyTournamentRow } from '../../src/lib/poker-near-me/dailyTournamentData.mjs';

function slugifyCity(city) {
  return String(city || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export async function getServerSideProps({ query, res }) {
  const stateMeta = findUsStateByParam(query?.state || 'NV') || findUsStateByParam('NV');
  const citySlug = query?.city ? slugifyCity(query.city) : '';
  const limit = Math.min(25, Math.max(3, Number(query?.limit) || 10));
  const rawMaxBuyIn = Number(query?.maxBuyIn);
  const maxBuyIn = Number.isFinite(rawMaxBuyIn) && rawMaxBuyIn > 0 ? Math.round(rawMaxBuyIn) : 0;

  res.setHeader('Cache-Control', 'public, s-maxage=1800, stale-while-revalidate=86400');

  const tournaments = [];
  let matchedCity = '';

  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('pages/embed/daily-tournaments');
    const supabase = createClient(url, key);

    const { data: venues } = await applyListedRoomFilter(
      supabase
        .from('poker_venues')
        .select('id, name, city, state, venue_type, is_active, is_suppressed, canonical_venue_id, source, data_quality')
        .ilike('state', stateMeta.code)
        .limit(500)
    );

    const venueMap = new Map();
    const venueIds = [];
    for (const v of venues || []) {
      if (!isListedRoom(v)) continue;
      const id = Number(v.id);
      if (!Number.isInteger(id) || id <= 0) continue;
      if (citySlug && slugifyCity(v.city) !== citySlug) continue;
      if (citySlug && !matchedCity && v.city) matchedCity = v.city;
      venueIds.push(id);
      venueMap.set(id, {
        name: v.name || 'Poker Room',
        city: v.city || '',
        venueType: formatVenueTypeLabel(v.venue_type),
      });
    }

    const todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(new Date());
    for (let i = 0; i < venueIds.length; i += 200) {
      const { data: rows } = await supabase
        .from('venue_daily_tournaments')
        .select('id, venue_id, tournament_name, day_of_week, start_time, buy_in, guaranteed, game_type, is_active, is_suppressed, data_quality, event_date, source_url, scrape_source, human_verified, flags, is_recurring, last_scraped, scrape_timestamp')
        .in('venue_id', venueIds.slice(i, i + 200))
        .eq('is_active', true)
        .limit(200);
      for (const r of rows || []) {
        if (!isServableDailyTournamentRow(r)) continue;
        if (maxBuyIn > 0 && (Number(r.buy_in) <= 0 || Number(r.buy_in) > maxBuyIn)) continue;
        if (r.event_date && String(r.event_date).slice(0, 10) < todayIso) continue;
        const v = venueMap.get(Number(r.venue_id));
        if (!v) continue;
        const buyInVal = r.buy_in === 0
          ? 'Freeroll'
          : (Number(r.buy_in) > 0 ? `$${Number(r.buy_in).toLocaleString('en-US')}` : 'See Room');
        tournaments.push({
          id: r.id,
          venue: v.name,
          city: v.city,
          venueType: v.venueType,
          name: r.tournament_name || `${r.game_type || 'NLH'} Daily`,
          day: r.event_date,
          time: r.start_time || 'TBD',
          buyIn: buyInVal,
          gtd: r.guaranteed ? `$${Number(r.guaranteed).toLocaleString('en-US')}` : '-',
          game: r.game_type || 'NLH',
        });
      }
    }
    tournaments.sort((a, b) => String(a.time || '').localeCompare(String(b.time || '')) || String(a.venue || '').localeCompare(String(b.venue || '')));
  } catch {
    // Graceful fallback
  }

  return {
    props: {
      stateName: stateMeta.name,
      stateCode: stateMeta.code,
      stateSlug: stateMeta.slug,
      cityName: matchedCity,
      citySlug,
      tournaments: tournaments.slice(0, limit),
    },
  };
}

export default function DailyTournamentsEmbedWidget({
  stateName,
  stateCode,
  stateSlug,
  cityName,
  citySlug,
  tournaments,
}) {
  const fullUrl = citySlug
    ? `https://smarter.poker/daily-tournaments/${stateSlug}/${citySlug}`
    : `https://smarter.poker/daily-tournaments/${stateSlug}`;
  const heading = cityName
    ? `${cityName}, ${stateCode} Daily Poker Tournaments`
    : `${stateName} Daily Poker Tournaments`;

  return (
    <>
      <Head>
        <title>{`${heading} Widget | Smarter.Poker`}</title>
        <meta name="robots" content="noindex, follow" />
      </Head>
      <div
        style={{
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif',
          background: '#0a101d',
          color: '#f1f5f9',
          border: '1px solid #1e293b',
          padding: 16,
          minHeight: '100vh',
          boxSizing: 'border-box',
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 12,
            borderBottom: '1px solid #1e293b',
            paddingBottom: 10,
            marginBottom: 12,
          }}
        >
          <div>
            <div style={{ fontSize: 11, fontWeight: 700, color: '#38bdf8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>
              Live Schedule Feed
            </div>
            <h1 style={{ margin: '2px 0 0', fontSize: 17, fontWeight: 800, color: '#ffffff' }}>
              {heading}
            </h1>
          </div>
          <a
            href={fullUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              background: '#0ea5e9',
              color: '#082f49',
              fontWeight: 800,
              fontSize: 12,
              padding: '7px 12px',
              textDecoration: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            View Full Schedule
          </a>
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr style={{ borderBottom: '1px solid #1e293b', color: '#94a3b8', textAlign: 'left' }}>
                <th style={{ padding: '6px 8px' }}>Day</th>
                <th style={{ padding: '6px 8px' }}>Time</th>
                <th style={{ padding: '6px 8px' }}>Venue</th>
                <th style={{ padding: '6px 8px' }}>Buy-In</th>
                <th style={{ padding: '6px 8px' }}>GTD</th>
                <th style={{ padding: '6px 8px' }}>Game</th>
              </tr>
            </thead>
            <tbody>
              {tournaments.map((t) => (
                <tr key={t.id} style={{ borderBottom: '1px solid #172033' }}>
                  <td style={{ padding: '7px 8px', color: '#cbd5e1' }}>{t.day}</td>
                  <td style={{ padding: '7px 8px', color: '#e2e8f0', fontWeight: 600 }}>{t.time}</td>
                  <td style={{ padding: '7px 8px', color: '#ffffff', fontWeight: 600 }}>
                    {t.venue}
                    {t.city ? <span style={{ color: '#94a3b8', fontWeight: 400 }}>{` (${t.city})`}</span> : null}
                  </td>
                  <td style={{ padding: '7px 8px', color: '#38bdf8', fontWeight: 700 }}>{t.buyIn}</td>
                  <td style={{ padding: '7px 8px', color: '#34d399', fontWeight: 700 }}>{t.gtd}</td>
                  <td style={{ padding: '7px 8px', color: '#cbd5e1' }}>{t.game}</td>
                </tr>
              ))}
              {tournaments.length === 0 ? (
                <tr>
                  <td colSpan={6} style={{ padding: 14, color: '#94a3b8', textAlign: 'center' }}>
                    Live Daily Tournament Schedules Are Updated Continuously On Smarter.Poker.
                  </td>
                </tr>
              ) : null}
            </tbody>
          </table>
        </div>

        <div
          style={{
            marginTop: 12,
            paddingTop: 10,
            borderTop: '1px solid #1e293b',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            fontSize: 12,
            color: '#94a3b8',
          }}
        >
          <span>
            Powered By{' '}
            <a
              href={fullUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{ color: '#38bdf8', fontWeight: 700, textDecoration: 'underline' }}
            >
              Smarter.Poker Live Tournament Directory
            </a>
          </span>
          <a
            href="https://smarter.poker/tools/embeds"
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: '#cbd5e1', textDecoration: 'none' }}
          >
            Embed Free Widget
          </a>
        </div>
      </div>
    </>
  );
}
