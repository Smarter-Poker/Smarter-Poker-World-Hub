import React from 'react';
import Head from 'next/head';
import dynamic from 'next/dynamic';
import { createClient } from '../../src/lib/supabaseServerClient';
import { calculateHomeGamePlan } from '../../src/lib/growth/pokerLeadEngine.mjs';

const CODE_RE = /^[A-Z0-9-]{4,20}$/i;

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
    preferredGame: 'NLH', checkedInPlayers: 0, seatsTaken: 0, waitlistCount: 0, maxSeats: 9,
    blindLevels: defaultPlan.blindLevels,
  };

  const supabaseUrl = String(process.env.NEXT_PUBLIC_SUPABASE_URL || '').trim();
  const hasServerKey = Boolean(process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY);

  if (!supabaseUrl || !hasServerKey || !CODE_RE.test(rawCode)) {
    return { props: { initialTable: fallbackTable, initialClock: null, initialCode, initialRsvpQuery, initialRsvpToken } };
  }

  try {
    const adm = createClient(supabaseUrl);
    const [
      { data: charity, error: charErr },
      { data: hostLead, error: hostErr },
      { data: liveClock, error: clockErr },
      { count: confirmedCount, error: confErr },
      { count: waitlistCount, error: waitErr },
    ] = await Promise.all([
      adm
        .from('growth_charity_events')
        .select(
          'slug, table_code, organization_name, event_title, city, state, cobrand_vendor_name, blind_structure, rsvp_player_count, expected_players, prize_mode, sponsor_slots'
        )
        .eq('table_code', initialCode)
        .eq('is_public', true)
        .maybeSingle(),
      // Privacy law: NEVER select city, state, email, or phone_e164 from growth_captured_leads on a public route.
      adm
        .from('growth_captured_leads')
        .select(
          'table_code, vertical, display_name, organization_name, preferred_game, max_seats, recurrence_rule, recurrence_weekday, tool_config'
        )
        .eq('table_code', initialCode)
        .maybeSingle(),
      adm
        .from('growth_live_clocks')
        .select('*')
        .eq('table_code', initialCode)
        .maybeSingle(),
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

    const safeClock = !clockErr && liveClock ? liveClock : null;
    const publicClock = sanitizeSsrClock(safeClock);

    const safeConfirmed = confErr ? 0 : Number(confirmedCount || 0);
    const safeWaitlist = waitErr ? 0 : Number(waitlistCount || 0);
    const inboundSmsNumber = String(process.env.TWILIO_PHONE_NUMBER || '').trim();

    if (!charErr && charity) {
      const maxSeats = publicClock?.max_seats || (!hostErr && hostLead?.max_seats) || charity.expected_players || 60;
      const seatsTaken = Math.max(Number(charity.rsvp_player_count || 0), safeConfirmed);
      return {
        props: {
          initialCode, initialRsvpQuery, initialRsvpToken, initialClock: publicClock,
          initialTable: {
            tableCode: charity.table_code, title: charity.event_title, hostName: charity.organization_name,
            cobrandVendorName: charity.cobrand_vendor_name || null, city: charity.city || null, state: charity.state || null,
            vertical: 'charities', charitySlug: charity.slug, prizeMode: charity.prize_mode || 'cash_split',
            sponsorSlots: Array.isArray(charity.sponsor_slots) ? charity.sponsor_slots : [],
            checkedInPlayers: seatsTaken, seatsTaken, waitlistCount: safeWaitlist, maxSeats, inboundSmsNumber,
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

    if (!hostErr && hostLead) {
      const cfg = hostLead.tool_config || {};
      const maxSeats = publicClock?.max_seats || hostLead.max_seats || 9;
      return {
        props: {
          initialCode, initialRsvpQuery, initialRsvpToken, initialClock: publicClock,
          initialTable: {
            tableCode: hostLead.table_code,
            title: publicClock?.event_title || hostLead.organization_name || (hostLead.display_name ? `${hostLead.display_name} Poker Table` : 'Verified Live Poker Table'),
            hostName: hostLead.display_name || hostLead.organization_name || 'Verified Host',
            cobrandVendorName: publicClock?.cobrand_vendor_name || cfg.cobrandVendorName || null,
            city: null, state: null, vertical: hostLead.vertical || 'home_games', preferredGame: hostLead.preferred_game || 'NLH',
            checkedInPlayers: safeConfirmed, seatsTaken: safeConfirmed, waitlistCount: safeWaitlist, maxSeats, inboundSmsNumber,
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
    return {
      props: {
        initialCode, initialRsvpQuery, initialRsvpToken, initialClock: publicClock,
        initialTable: {
          ...fallbackTable,
          title: publicClock?.event_title || fallbackTable.title,
          cobrandVendorName: publicClock?.cobrand_vendor_name || null,
          checkedInPlayers: safeConfirmed, seatsTaken: safeConfirmed, waitlistCount: safeWaitlist, maxSeats: fallbackMax, inboundSmsNumber,
          blindLevels:
            Array.isArray(publicClock?.blind_structure) && publicClock.blind_structure.length > 0
              ? publicClock.blind_structure
              : defaultPlan.blindLevels,
        },
      },
    };
  } catch {
    return { props: { initialTable: fallbackTable, initialClock: null, initialCode, initialRsvpQuery, initialRsvpToken } };
  }
}

export default function TableScanCheckInPage(props) {
  const { initialTable = null, initialCode = 'HG-LIVE01' } = props;
  const maxSeats = Math.max(2, Number(initialTable?.maxSeats || 9));
  const checkedInCount = Math.max(0, Number(initialTable?.seatsTaken ?? initialTable?.checkedInPlayers ?? 0));
  const seatsLeftCount = Math.max(0, maxSeats - checkedInCount);
  const titleBase = initialTable?.title || 'Live Poker Night';

  const ogTitle = `${titleBase} - ${
    seatsLeftCount > 0 ? `${seatsLeftCount} Of ${maxSeats} Seats Left` : 'Waitlist Open'
  } | Smarter.Poker`;
  const ogDescription = `${checkedInCount} Of ${maxSeats} Seats Claimed (${seatsLeftCount} Of ${maxSeats} Seats Left). Claim Your Seat, View Table & Seat Assignment, And Open Live Pocket Blind Clock.`;
  const ogImageUrl = `https://smarter.poker/api/og/table-invite?code=${encodeURIComponent(
    initialCode
  )}&title=${encodeURIComponent(titleBase)}&taken=${checkedInCount}&max=${maxSeats}`;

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
