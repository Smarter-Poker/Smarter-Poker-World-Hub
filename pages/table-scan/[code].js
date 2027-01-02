import React from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import { createClient } from '../../src/lib/supabaseServerClient';
import { calculateHomeGamePlan } from '../../src/lib/growth/pokerLeadEngine.mjs';
import { isHeadlineListingCode, onlyShownCharityListings } from '../../src/lib/growth/publicCharityListings.mjs';

const CODE_RE = /^[A-Z0-9-]{4,24}$/i;
const PUBLIC_CLOCK_COLUMNS =
  'table_code, vertical, event_title, cobrand_vendor_name, current_level, remaining_seconds, is_paused, level_started_at, players_remaining, total_entrants, max_seats, blind_structure, payout_structure, podium_winners, club_arena_rescue_url, online_warmup_club_url, rescue_announced_at, last_recap_at, game_mode, bomb_pot_interval_minutes, bomb_pot_remaining_seconds, cash_stakes_label, rebuy_count, bounty_amount_dollars, seat_assignments, cash_ledger, sponsor_banners, circuit_code, is_public_league, league_city, league_state, qualifying_spots, championship_date, qr_scans_count, updated_at';

const TableScanClient = dynamic(
  () => import('../../src/components/growth/clients/TableScanClient'),
  {
    ssr: false,
    loading: () => (
      <main style={{ minHeight: '100vh', background: '#070b14', color: '#f8fafc', padding: '32px 16px' }}>
        <div style={{ maxWidth: '640px', margin: '0 auto' }}>
          <h1 style={{ fontSize: '24px', fontWeight: 900, margin: 0 }}>
            Live Tournament Clock And Seat Check-In
          </h1>
        </div>
      </main>
    ),
  }
);

function sanitizeSsrClock(rawClock) {
  if (!rawClock || typeof rawClock !== 'object') return null;
  const copy = { ...rawClock };
  delete copy.host_lead_id;
  delete copy.host_pin_hash;
  delete copy.assistant_pin_hash;
  const cleanPayouts = [];
  let embeddedMeta = null;
  if (Array.isArray(copy.payout_structure)) {
    for (const item of copy.payout_structure) {
      if (item && typeof item === 'object' && item.__clockMeta === true) embeddedMeta = item;
      else if (item && typeof item === 'object') cleanPayouts.push(item);
    }
  }
  copy.payout_structure = cleanPayouts;
  const srcMeta = (copy.metadata && typeof copy.metadata === 'object' ? copy.metadata : embeddedMeta) || null;
  if (srcMeta) {
    const safeMeta = { ...srcMeta };
    delete safeMeta.__clockMeta;
    delete safeMeta.host_pin_hash;
    delete safeMeta.assistant_pin_hash;
    copy.metadata = safeMeta;
  }
  const rescueUrl = copy.club_arena_rescue_url ?? copy.clubArenaRescueUrl ?? null;
  const onlineWarmupUrl = copy.online_warmup_club_url ?? copy.onlineWarmupClubUrl ?? null;
  const rescueAnnouncedAt = copy.rescue_announced_at ?? copy.rescueAnnouncedAt ?? null;
  const cashStakesLabel =
    copy.cash_stakes_label ??
    copy.cashStakesLabel ??
    copy.metadata?.cash_stakes_label ??
    copy.metadata?.cashStakesLabel ??
    null;
  const bountiesCount = Number(
    copy.bounties_count ??
      copy.bountiesCount ??
      copy.metadata?.bounty_claims_approved ??
      copy.metadata?.bounties_count ??
      0
  );
  copy.club_arena_rescue_url = rescueUrl;
  copy.clubArenaRescueUrl = rescueUrl;
  copy.online_warmup_club_url = onlineWarmupUrl;
  copy.onlineWarmupClubUrl = onlineWarmupUrl;
  copy.rescue_announced_at = rescueAnnouncedAt;
  copy.rescueAnnouncedAt = rescueAnnouncedAt;
  copy.cash_stakes_label = cashStakesLabel;
  copy.cashStakesLabel = cashStakesLabel;
  copy.bounties_count = Number.isFinite(bountiesCount) && bountiesCount >= 0 ? bountiesCount : 0;
  copy.bountiesCount = copy.bounties_count;
  return copy;
}

export async function getServerSideProps({ params, query }) {
  const rawCode = String(params?.code || '').trim().toUpperCase();
  const initialCode = CODE_RE.test(rawCode) ? rawCode : 'HG-LIVE01';
  const initialRsvpQuery = typeof query?.rsvp === 'string' ? query.rsvp.trim().toUpperCase() : '';
  const initialRsvpToken = typeof query?.rt === 'string' ? query.rt.trim() : '';
  const defaultPlan = calculateHomeGamePlan({ players: 9, buyIn: 40 });

  const fallbackTable = {
    tableCode: initialCode,
    title: 'Live Tournament Clock And Seat Check-In',
    hostName: 'Smarter.Poker Live Table',
    cobrandVendorName: null, city: null, state: null,
    vertical: initialCode.startsWith('CH-') ? 'charities' : initialCode.startsWith('BL-') ? 'bar_leagues' : initialCode.startsWith('PC-') ? 'poker_clubs' : 'home_games',
    preferredGame: 'NLH', checkedInPlayers: 0, seatsTaken: 0, confirmedCount: 0, seatsRemaining: 9, waitlistCount: 0, maxSeats: 9,
    blindLevels: defaultPlan.blindLevels,
    club_arena_rescue_url: null,
    clubArenaRescueUrl: null,
    online_warmup_club_url: null,
    onlineWarmupClubUrl: null,
    rescue_announced_at: null,
    rescueAnnouncedAt: null,
    cash_stakes_label: null,
    cashStakesLabel: null,
  };

  const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const hasServerKey = Boolean(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);

  if (!supabaseUrl || !hasServerKey || !CODE_RE.test(rawCode)) {
    return { props: { initialTable: fallbackTable, initialClock: null, initialCode, initialRsvpQuery, initialRsvpToken, seatsRemaining: 9, confirmedCount: 0, maxSeats: 9 } };
  }

  try {
    const adm = createClient(supabaseUrl);
    if (await isHeadlineListingCode(adm, rawCode)) return { notFound: true };
    const [
      { data: charityRows, error: charErr },
      { data: hostLeadRows, error: hostErr },
      { data: liveClockRows, error: clockErr },
      { count: confirmedCount, error: confErr },
      { count: waitlistCount, error: waitErr },
    ] = await Promise.all([
      onlyShownCharityListings(
        adm
          .from('growth_charity_events')
          .select(
            'slug, table_code, organization_name, event_title, city, state, cobrand_vendor_name, blind_structure, rsvp_player_count, expected_players, prize_mode, sponsor_slots'
          )
          .eq('table_code', initialCode)
      ).limit(1),
      // Privacy law: NEVER select city, state, email, or phone_e164 from growth_captured_leads on a public route.
      adm
        .from('growth_captured_leads')
        .select(
          'table_code, vertical, display_name, organization_name, preferred_game, max_seats, recurrence_rule, recurrence_weekday, tool_config'
        )
        .eq('table_code', initialCode)
        .limit(1),
      adm
        .from('growth_live_clocks')
        .select(PUBLIC_CLOCK_COLUMNS)
        .eq('table_code', initialCode)
        .limit(1),
      adm
        .from('growth_captured_leads')
        .select('id', { count: 'exact', head: true })
        .eq('parent_table_code', initialCode)
        .eq('seat_status', 'confirmed'),
      adm
        .from('growth_captured_leads')
        .select('id', { count: 'exact', head: true })
        .eq('parent_table_code', initialCode)
        .eq('seat_status', 'waitlist'),
    ]);

    const charity = !charErr && Array.isArray(charityRows) ? charityRows[0] : null;
    const hostLead = !hostErr && Array.isArray(hostLeadRows) ? hostLeadRows[0] : null;
    const liveClock = !clockErr && Array.isArray(liveClockRows) ? liveClockRows[0] : null;
    const safeClock = liveClock || null;
    const publicClock = sanitizeSsrClock(safeClock);
    const resolvedSsrWarmupUrl =
      publicClock?.online_warmup_club_url ??
      publicClock?.onlineWarmupClubUrl ??
      hostLead?.tool_config?.onlineWarmupClubUrl ??
      hostLead?.tool_config?.online_warmup_club_url ??
      null;
    const clockTableFields = {
      club_arena_rescue_url: publicClock?.club_arena_rescue_url ?? null,
      clubArenaRescueUrl: publicClock?.clubArenaRescueUrl ?? null,
      online_warmup_club_url: resolvedSsrWarmupUrl,
      onlineWarmupClubUrl: resolvedSsrWarmupUrl,
      rescue_announced_at: publicClock?.rescue_announced_at ?? null,
      rescueAnnouncedAt: publicClock?.rescueAnnouncedAt ?? null,
      cash_stakes_label: publicClock?.cash_stakes_label ?? null,
      cashStakesLabel: publicClock?.cashStakesLabel ?? null,
    };

    const safeConfirmed = confErr ? 0 : Number(confirmedCount || 0);
    const safeWaitlist = waitErr ? 0 : Number(waitlistCount || 0);
    const inboundSmsNumber = String(process.env.TWILIO_PHONE_NUMBER || '').trim();

    if (charity) {
      const maxSeats = publicClock?.max_seats || hostLead?.max_seats || charity.expected_players || 60;
      const seatsTaken = Math.max(Number(charity.rsvp_player_count || 0), safeConfirmed);
      const seatsRemaining = Math.max(0, maxSeats - seatsTaken);
      return {
        props: {
          initialCode, initialRsvpQuery, initialRsvpToken, initialClock: publicClock, seatsRemaining, confirmedCount: seatsTaken, maxSeats,
          initialTable: {
            tableCode: charity.table_code, title: charity.event_title, hostName: charity.organization_name,
            cobrandVendorName: charity.cobrand_vendor_name || null, city: charity.city || null, state: charity.state || null,
            vertical: 'charities', charitySlug: charity.slug, prizeMode: charity.prize_mode || 'cash_split',
            sponsorSlots: Array.isArray(charity.sponsor_slots) ? charity.sponsor_slots : [],
            checkedInPlayers: seatsTaken, seatsTaken, confirmedCount: seatsTaken, seatsRemaining, waitlistCount: safeWaitlist, maxSeats, inboundSmsNumber,
            ...clockTableFields,
            blindLevels:
              Array.isArray(publicClock?.blind_structure) && publicClock.blind_structure.length > 0
                ? publicClock.blind_structure
                : Array.isArray(charity.blind_structure) && charity.blind_structure.length > 0
                  ? charity.blind_structure
                  : calculateHomeGamePlan({ players: 54, buyIn: 100 }).blindLevels,
          },
        },
      };
    }

    if (hostLead) {
      const cfg = hostLead.tool_config || {};
      const maxSeats = publicClock?.max_seats || hostLead.max_seats || 9;
      const seatsRemaining = Math.max(0, maxSeats - safeConfirmed);
      return {
        props: {
          initialCode, initialRsvpQuery, initialRsvpToken, initialClock: publicClock, seatsRemaining, confirmedCount: safeConfirmed, maxSeats,
          initialTable: {
            tableCode: hostLead.table_code,
            title: publicClock?.event_title || hostLead.organization_name || (hostLead.display_name ? `${hostLead.display_name} Poker Table` : 'Verified Live Poker Table'),
            hostName: hostLead.display_name || hostLead.organization_name || 'Verified Host',
            cobrandVendorName: publicClock?.cobrand_vendor_name || cfg.cobrandVendorName || null,
            city: null, state: null, vertical: hostLead.vertical || 'home_games', preferredGame: hostLead.preferred_game || 'NLH',
            checkedInPlayers: safeConfirmed, seatsTaken: safeConfirmed, confirmedCount: safeConfirmed, seatsRemaining, waitlistCount: safeWaitlist, maxSeats, inboundSmsNumber,
            ...clockTableFields,
            blindLevels:
              Array.isArray(publicClock?.blind_structure) && publicClock.blind_structure.length > 0
                ? publicClock.blind_structure
                : Array.isArray(cfg.blindLevels) && cfg.blindLevels.length > 0
                  ? cfg.blindLevels
                  : defaultPlan.blindLevels,
          },
        },
      };
    }

    const fallbackMax = publicClock?.max_seats || 9;
    const seatsRemaining = Math.max(0, fallbackMax - safeConfirmed);
    return {
      props: {
        initialCode, initialRsvpQuery, initialRsvpToken, initialClock: publicClock, seatsRemaining, confirmedCount: safeConfirmed, maxSeats: fallbackMax,
        initialTable: {
          ...fallbackTable,
          title: publicClock?.event_title || fallbackTable.title,
          cobrandVendorName: publicClock?.cobrand_vendor_name || null,
          checkedInPlayers: safeConfirmed, seatsTaken: safeConfirmed, confirmedCount: safeConfirmed, seatsRemaining, waitlistCount: safeWaitlist, maxSeats: fallbackMax, inboundSmsNumber,
          ...clockTableFields,
          blindLevels:
            Array.isArray(publicClock?.blind_structure) && publicClock.blind_structure.length > 0
              ? publicClock.blind_structure
              : defaultPlan.blindLevels,
        },
      },
    };
  } catch {
    return { props: { initialTable: fallbackTable, initialClock: null, initialCode, initialRsvpQuery, initialRsvpToken, seatsRemaining: 9, confirmedCount: 0, maxSeats: 9 } };
  }
}

export default function TableScanCheckInPage(props) {
  const { initialTable = null, initialCode = 'HG-LIVE01' } = props;
  const maxSeats = Math.max(2, Number(initialTable?.maxSeats ?? props.maxSeats ?? 9));
  const confirmedCount = Math.max(0, Number(initialTable?.confirmedCount ?? initialTable?.seatsTaken ?? initialTable?.checkedInPlayers ?? props.confirmedCount ?? 0));
  const seatsRemaining = Math.max(0, Number.isFinite(Number(initialTable?.seatsRemaining)) ? Number(initialTable.seatsRemaining) : maxSeats - confirmedCount);
  const titleBase = initialTable?.title || 'Live Poker Night';
  const seatStatusUnfurl = seatsRemaining > 0
    ? `${seatsRemaining} Of ${maxSeats} Seats Open Tonight - Claim Your Seat`
    : `Table Full (${confirmedCount}/${maxSeats}) - Join Live Waitlist`;

  const ogTitle = `${titleBase} · ${seatStatusUnfurl} | Smarter.Poker`;
  const ogDescription = seatsRemaining > 0
    ? `${seatStatusUnfurl} (${confirmedCount} Of ${maxSeats} Confirmed). Claim Your Seat, View Table & Seat Assignment, And Open Live Pocket Blind Clock.`
    : `${seatStatusUnfurl}. All ${maxSeats} Seats Claimed - Join Automatic Waitlist Promotion And Open Live Pocket Blind Clock.`;
  const ogImageUrl = `https://smarter.poker/api/og/table-invite?code=${encodeURIComponent(
    initialCode
  )}&title=${encodeURIComponent(titleBase)}&taken=${confirmedCount}&max=${maxSeats}`;

  return (
    <>
      <Head>
        <title>Table Check-In And Live Clock | Smarter.Poker</title>
        <meta name="description" content={ogDescription} />
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <meta property="og:title" content={ogTitle} />
        <meta property="og:description" content={ogDescription} />
        <meta property="og:image" content={ogImageUrl} />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content={ogTitle} />
        <meta name="twitter:description" content={ogDescription} />
        <meta name="twitter:image" content={ogImageUrl} />
      </Head>
      <TableScanClient {...props} />
    </>
  );
}
