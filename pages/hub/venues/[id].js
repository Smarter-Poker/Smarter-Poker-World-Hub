/**
 * VENUE DETAIL PAGE - Venue profile
 * Displays full venue info, contact details, daily tournament schedules,
 * live games, check-ins, reviews, activity feed, and claim page
 * Fetches venue data from /api/poker/venues?id=X
 */

import { roomShareImage } from '../../../src/lib/poker-near-me/tournamentPage.mjs';
import { roomLogo } from '../../../src/lib/poker-near-me/roomLogo.mjs';
import { requireServiceRoleKey } from '../../../src/lib/server/serviceRoleKey';
import SEOHead from '../../../src/components/seo/SEOHead';
import SmarterAccountUnlockGate from '../../../src/components/seo/SmarterAccountUnlockGate';
import SmarterConversionCta from '../../../src/components/seo/SmarterConversionCta';
import SmarterScheduleAlertBar from '../../../src/components/seo/SmarterScheduleAlertBar';
import { openQuickSignup } from '../../../src/components/seo/SmarterQuickSignupSheet';
import { trackSeoFunnelEvent } from '../../../src/lib/seo/seoFunnelTelemetry';
import {
  DEFAULT_EVENT_IMAGE,
  deriveEventEndDate,
  deriveOfferValidFrom,
} from '../../../src/lib/seo/eventSchemaHelpers.mjs';
import { isHomeGroupVenue } from '../../../src/lib/poker-near-me/listedRooms.mjs';
import { isUnverifiedSelfRegistration, publicVenueShareUrl, redactPublicVenue } from '../../../src/lib/poker-near-me/publicVenuePrivacy.mjs';
import { toLeafletLatLng } from '../../../src/lib/poker-near-me/mapPoint.mjs';
import Head from 'next/head';
import Link from 'next/link';
import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import useSWR from 'swr';
import { detailSnapshot } from '../../../src/lib/poker-near-me/detailSnapshot.mjs';
import useHasMounted from '../../../src/hooks/useHasMounted';
import { useRouter } from 'next/router';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import { resolveAvatarDisplay, handleAvatarImageError } from '../../../src/lib/resolveAvatarDisplay';
import { TournamentReminderButton } from '../../../src/components/poker-near-me/TournamentValueBadges';
import PokerNearMeFamilyNav from '../../../src/components/poker-near-me/PokerNearMeFamilyNav';
import PnmImageHeader from '../../../src/components/poker-near-me/PnmImageHeader';
import { resolveVenueTimeZone } from '../../../src/components/poker-near-me/pnm-utils';
import DeepRouteSignalDeck, { DeepRouteNotice } from '../../../src/components/poker-near-me/DeepRouteSignalDeck';
import PokerNearMeRecentRail from '../../../src/components/poker-near-me/PokerNearMeRecentRail';
import { PokerNearMePanelShell, PokerNearMeConsoleIcon } from '../../../src/components/poker-near-me/PokerNearMeConsole';
import PokerIdentityMark from '../../../src/components/poker-near-me/PokerIdentityMark';
import { getVenueLogoUrl } from '../../../src/components/poker-near-me/pnm-utils';
import { venuePlateUrl, venuePlateTone } from '../../../src/components/poker-near-me/venuePlates';
import MapSurfaceFrame from '../../../src/components/poker-near-me/MapSurfaceFrame';
import {
  createPokerVenueIcon,
  buildPokerVenueLocationPopupHtml,
} from '../../../src/components/poker-near-me/mapPresentation';
import HamburgerMenu from '../../../src/components/ui/HamburgerMenu';
import { claimReward } from '../../../src/lib/claimReward';
import { getAuthUser, getAccessToken } from '../../../src/lib/authUtils';
import { captureInboundPnmReferral, countVenueView } from '../../../src/lib/poker-near-me/attribution';
import VenueContributions, { VenueScheduleEditor } from '../../../src/components/poker-near-me/VenueContributions';
import { supabase } from '../../../src/lib/supabase';
import PinToHubButton from '../../../src/components/hub/PinToHubButton';
import { roomPlace } from '../../../src/lib/hub/shortcuts.mjs';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { busEmit } from '../../../src/engine/EventBus';
import SkipToMainLink from '../../../src/components/poker-near-me/SkipToMainLink';
import VenueWarmupAndSessionCard from '../../../src/components/poker-near-me/VenueWarmupAndSessionCard';
import VenueFloorRulesSheet from '../../../src/components/poker-near-me/VenueFloorRulesSheet';
import VenueMembershipRewards from '../../../src/components/poker-near-me/VenueMembershipRewards';
import VenueActiveLeagues from '../../../src/components/poker-near-me/VenueActiveLeagues';
import FloorTruthMicroReport from '../../../src/components/poker-near-me/FloorTruthMicroReport';
import CasinoFloorModeToggle from '../../../src/components/poker-near-me/CasinoFloorModeToggle';
import useDistanceUnit from '../../../src/hooks/useDistanceUnit';
import { formatDistance } from '../../../src/lib/poker-near-me/constants.mjs';
import { detectActiveSeriesConflict } from '../../../src/lib/poker-near-me/scheduleIntelligence.mjs';
import { addVenueFavorite, removeVenueFavorite } from '../../../src/services/pokerNearMeFavorites';
import { formatGameType } from '../../../src/utils/pokerFormatters';
import { openNativeMaps as openNativeMapsUtil, buildVenueAddress, getMapProviderName } from '../../../src/utils/openNativeMaps';
import dynamic from 'next/dynamic';
import PreSessionWarmupCard from '../../../src/components/training/PreSessionWarmupCard';
import { createClient } from '@supabase/supabase-js';
import { useFeatureGate } from '../../../src/components/gates/FeatureGatePopup';
import { rememberPokerPlace, capturePokerNearMeEvent } from '../../../src/lib/poker-near-me/activity';
import {
  cashGameCountLabel,
  buildLiveCashGameIndex,
  findLiveCashGameEntry,
} from '../../../src/lib/poker-near-me/liveCashGameData';
import { normalizeVenueName } from '../../../src/lib/poker-near-me/venueMatching';
import { fetchPokerSeriesJson } from '../../../src/lib/poker-near-me/seriesClientCache.mjs';
import { cityTitleToSlug } from '../../../src/lib/home-games/locationUtils';
import { homeGameWeekSchedule, weekdayKeyInZone } from '../../../src/lib/poker-near-me/homeGameWeekSchedule.mjs';
import { isPublishableStreetAddress } from '../../../src/lib/poker-near-me/structuredData';
import { withVenueRoomAndEventFacts } from '../../../src/lib/poker-near-me/venuePageSchema.mjs';
import { venueTitle } from '../../../src/lib/seo/venueTitle';
import { safeImageUrl } from '../../../src/lib/security/imageHosts.js';
import { groupVenueDailyTournamentRows, qualifyVenueTournamentRows, readUsualWeeklyTournaments, readVenueTournamentRows } from '../../../src/lib/poker-near-me/dailyTournamentData.mjs';
import { scheduleSource } from '../../../src/lib/poker-near-me/scheduleSources.mjs';
import { describeVenueScheduleFreshness, venueScheduleFreshnessCopy, roomProof } from '../../../src/lib/poker-near-me/venueScheduleFreshness.mjs';
import { useNearBelow } from '../../../src/lib/poker-near-me/useNearBelow';
import { trackPnmAttribution } from '../../../src/lib/poker-near-me/attribution';
import { rememberHeading } from '../../../src/lib/poker-near-me/arrivalAsk.mjs';
import ReportTables from '../../../src/components/poker-near-me/ReportTables';
import NearestRooms, { ROOM_IS_SHUT } from '../../../src/components/poker-near-me/NearestRooms';
import { detectHolidayScheduleWarning } from '../../../src/lib/poker-near-me/scheduleIntelligence.mjs';
import UsualDay from '../../../src/components/poker-near-me/UsualDay';
import { ESTIMATE_BASIS_NOTE, USUAL_TABLES_NOTE } from '../../../src/lib/poker-near-me/usualTablesNote.mjs';
import { venueLiveGameSections } from '../../../src/lib/poker-near-me/venueLiveGameSections.mjs';
import { describeVenueVisitorRules, buildVenueNavigationLinks, gradeTournamentStructure, computeRoomPlaybook } from '../../../src/lib/poker-near-me/tournamentValue.mjs';
import { writePnmOfflineCache, readPnmOfflineCache, isBrowserOffline } from '../../../src/lib/poker-near-me/offlineCache';
import { getClockedOpenStatus } from '../../../src/lib/poker-near-me/openNow.mjs';
import { feedOnlyRows, roomScheduleGroups } from '../../../src/lib/poker-near-me/roomSchedule.mjs';
import { tournamentPagePath } from '../../../src/lib/poker-near-me/tournamentPage.mjs';
import { lastCheckedCopy, formatLastChecked, newestTimestamp, scheduleIsCurrent } from '../../../src/lib/poker-near-me/venueLastChecked.mjs';
import { operatorCalendar } from '../../../src/lib/poker-near-me/operatorCalendar.mjs';
import { reliableVenueHours } from '../../../src/lib/poker-near-me/venueHours.mjs';
import {
  buildVenueFactKernel,
  buildVenuePaaQuestions,
  buildVenueFaqJsonLd,
  buildVenueOfferSentence,
  venueSeoFacts,
  buildVenueSpeakableJsonLd,
} from '../../../src/lib/poker-near-me/venueAeo.mjs';
import { resolveVenueWikidataLinks } from '../../../src/lib/seo/wikidataRegistry.mjs';
import {
  createPokerMapSession,
  loadPokerMapRuntime,
  resetPokerMapRuntime,
} from '../../../src/lib/poker-near-me/mapRuntime';

const VenuePersonalStatsBadge = dynamic(
  () => import('../../../src/components/poker-near-me/VenuePersonalStatsBadge'),
  { ssr: false }
);

const VenueActivityTrendsChart = dynamic(
  () => import('../../../src/components/poker-near-me/VenueActivityTrendsChart'),
  { ssr: false }
);

const NextStartingEventBanner = dynamic(
  () => import('../../../src/components/poker-near-me/NextStartingEventBanner'),
  { ssr: false }
);

const LiveClubFreerollsBanner = dynamic(
  () => import('../../../src/components/poker-near-me/LiveClubFreerollsBanner'),
  { ssr: false }
);

const VenueTrustBreakdown = dynamic(
  () => import('../../../src/components/poker-near-me/VenueTrustBreakdown'),
  { ssr: false }
);

const VenueMobileActionBar = dynamic(
  () => import('../../../src/components/poker-near-me/VenueMobileActionBar'),
  { ssr: false }
);

import VenueOfflineBanner from '../../../src/components/poker-near-me/VenueOfflineBanner';

const VenueOwnerClaimCard = dynamic(
  () => import('../../../src/components/poker-near-me/VenueOwnerClaimCard'),
  { ssr: false }
);


const PrintScheduleButton = dynamic(
  () => import('../../../src/components/poker-near-me/PrintScheduleButton'),
  { ssr: false }
);

const VenueProvenanceDrawer = dynamic(
  () => import('../../../src/components/poker-near-me/VenueProvenanceDrawer'),
  { ssr: false }
);

const CalendarSubscribeMenu = dynamic(
  () => import('../../../src/components/poker-near-me/CalendarSubscribeMenu'),
  { ssr: false }
);

const BestTimeToGoWidget = dynamic(
  () => import('../../../src/components/poker-near-me/BestTimeToGoWidget'),
  { ssr: false }
);

const PeakHoursHeatmap = dynamic(
  () => import('../../../src/components/poker/PeakHoursHeatmap'),
  { ssr: false }
);

const VenuePhotos = dynamic(() => import('../../../src/components/poker-near-me/VenuePhotos'), { ssr: false });
const VenueReviews = dynamic(
  () => import('../../../src/components/poker/VenueReviews'),
  { ssr: false }
);

// Report A Problem and Player Notes load on demand: the sheet only when a
// player opens it, the notes after hydration. Neither is in the first load.
const RoomWeek = dynamic(() => import('../../../src/components/poker-near-me/RoomWeek'), { ssr: false });
const ConfirmRoom = dynamic(() => import('../../../src/components/poker-near-me/RoomWeek').then((m) => m.ConfirmRoom), { ssr: false });
const FoundIt = dynamic(() => import('../../../src/components/poker-near-me/FoundIt'), { ssr: false });
const WasThisRight = dynamic(() => import('../../../src/components/poker-near-me/WasThisRight'), { ssr: false });
const RoomConfirmed = dynamic(() => import('../../../src/components/poker-near-me/WasThisRight').then((m) => m.RoomConfirmed), { ssr: false });
const VenueReportProblem = dynamic(
  () => import('../../../src/components/poker-near-me/VenueReportProblem'),
  { ssr: false }
);

const VenuePlayerNotes = dynamic(
  () => import('../../../src/components/poker-near-me/VenuePlayerNotes'),
  { ssr: false }
);

const LiveClubFloorPanel = dynamic(
  () => import('../../../src/components/social/LiveClubFloorPanel'),
  { ssr: false }
);

const ClubWaitlistModal = dynamic(
  () => import('../../../src/components/social/ClubWaitlistModal'),
  { ssr: false }
);

const SITE_ORIGIN = 'https://smarter.poker';

// ── SEO helpers (shared by getServerSideProps output and the render) ────────

/** Normalize a possibly protocol-less URL ('venue.com') to an absolute one. */
function toAbsoluteUrl(value) {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (/^[\w-]+(\.[\w-]+)+/.test(trimmed)) return 'https://' + trimmed;
  return null;
}

/** Share images must be absolute; stored paths are sometimes site-relative. */
function toAbsoluteImageUrl(value) {
  if (!value || typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed.startsWith('/')) return SITE_ORIGIN + trimmed;
  return toAbsoluteUrl(trimmed);
}

function clampText(text, max) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  return clean.slice(0, max - 1).replace(/\s+\S*$/, '') + '...';
}

/**
 * Build title / description / canonical / share image from the venue record.
 * Everything here is derived from real columns — nothing hardcoded per venue.
 */
function buildVenueSeo(venue, routeId, scheduleCount) {
  const routeCanonical = SITE_ORIGIN + '/hub/venues/' + encodeURIComponent(String(routeId || ''));
  if (!venue || !venue.name) {
    return {
      title: 'Poker Venue Details',
      description: 'View detailed information about this poker venue including games, tournaments, and hours.',
      canonical: routeCanonical,
      image: null,
    };
  }

  // Prefer the numeric/uuid record id so slug URLs canonicalize to one page.
  const canonicalId = (venue.id || venue.id === 0) ? String(venue.id) : String(routeId || '');
  const canonical = SITE_ORIGIN + '/hub/venues/' + encodeURIComponent(canonicalId);
  const location = [venue.city, venue.state].filter(Boolean).join(', ');

  // AEO phase 3 (2026-09-18): this was one template clamped at 110
  // characters. 110 is roughly where a title tag stops being sensible
  // markup, not where a result cuts, which is nearer 60 once the
  // " | Smarter.Poker" suffix SEOHead appends is counted. 290 of the 478
  // venue pages in the sitemap were over that, the longest at 90, and what
  // got cut was the end of the string, which is where the city and the
  // state were. A venue page exists to answer "poker in <city>", so the
  // part naming the city was the part being thrown away.
  //
  // venueTitle steps down through candidates until one fits instead.
  // Across all 478 live venues that leaves none over budget and keeps the
  // city on 450 and the state on 476.
  const title = (venue.city || venue.state)
    ? venueTitle({ name: venue.name, city: venue.city, state: venue.state })
    : venue.name + (/poker/i.test(venue.name) ? ' - Venue Details' : ' - Poker Venue');

  let description = 'Poker at ' + venue.name + (location ? ' in ' + location : '') + '.';
  if (scheduleCount > 0) {
    description += ' ' + scheduleCount + ' weekly tournament' + (scheduleCount === 1 ? '' : 's') + ' listed.';
  }
  // poker_venues stores the operator blurb in `about` — there is no
  // `description` column. Home-group records synthesized by /api/poker/venues
  // do carry `description`, so both shapes are read here.
  const rawBlurb = venue.about || venue.description || venue.tagline;
  const venueBlurb = typeof rawBlurb === 'string' ? rawBlurb.replace(/\s+/g, ' ').trim() : '';
  if (venueBlurb) description += ' ' + venueBlurb;
  // SEO HONESTY (2026-11-28): this closed every description with "Live
  // games, tournament schedule, hours, directions and player reviews." for
  // a room with no schedule, no hours and no reviews. It now names only
  // what this record carries (venueSeoFacts); live game reports load in the
  // browser, so server copy never promises them.
  description += buildVenueOfferSentence(venue, scheduleCount);
  if (description.length < 125) {
    const streetAddr = typeof venue.address === 'string' ? venue.address.trim() : '';
    if (streetAddr && !description.toLowerCase().includes(streetAddr.toLowerCase()) && description.length + streetAddr.length + 13 <= 158) {
      description += ` Located At ${streetAddr}.`;
    }
    if (description.length < 125 && description.length + 34 <= 158) {
      description += ' Compare Nearby Poker Rooms Free.';
    }
    if (description.length < 125 && description.length + 28 <= 158) {
      description += ' Save Favorite Venues Free.';
    }
  }

  return {
    title,
    description: clampText(description, 300),
    canonical,
    // THE SHARE CARD POINTS AT OUR MIRROR, NOT A CASINO (2026-09-30).
    //
    // This read profile_photo_url first, which is third party for 185 of the
    // 194 venues that carry one, so every share of those venues sent the
    // reader's scraper to the casino's own server. The mirrored logo comes
    // first now and unmirrored values are dropped rather than published.
    image: toAbsoluteImageUrl(getVenueLogoUrl(venue))
      || toAbsoluteImageUrl(safeImageUrl(venue.cover_photo_url))
      || `https://smarter.poker/api/og/venue-card?id=${encodeURIComponent(venue.id || '')}&name=${encodeURIComponent(venue.name || 'Poker Room')}&city=${encodeURIComponent(venue.city || '')}&state=${encodeURIComponent(venue.state || '')}`,
    shareImage: roomShareImage(venue),
    geoRegion: venue.state ? `US-${String(venue.state).trim().toUpperCase()}` : null,
    geoPlacename: [venue.city, venue.state].filter(Boolean).join(', ') || null,
    geoPosition: (venue.latitude != null && venue.longitude != null && !isNaN(parseFloat(venue.latitude)) && !isNaN(parseFloat(venue.longitude)))
      ? `${parseFloat(venue.latitude)};${parseFloat(venue.longitude)}`
      : null,
  };
}

/**
 * Strictly authentic database-backed AggregateRating JSON-LD builder.
 * Returns null unless ratingValue is a finite number in [1, 5] AND reviewCount
 * is an integer >= 3. Never fabricates ratings when DB has fewer than 3 reviews.
 */
export function buildAuthenticVenueAggregateRating({ ratingValue, reviewCount } = {}) {
  if (
    !Number.isFinite(ratingValue) ||
    ratingValue < 1 ||
    ratingValue > 5 ||
    !Number.isInteger(reviewCount) ||
    reviewCount < 3
  ) {
    return null;
  }
  return {
    '@type': 'AggregateRating',
    ratingValue: Number(ratingValue.toFixed(2)),
    reviewCount,
    bestRating: 5,
    worstRating: 1,
  };
}

/**
 * schema.org node for the venue. Only fields present on the record are
 * emitted — no invented addresses, ratings or hours.
 */
export function buildVenueJsonLd(venue, canonical, image, ratingStats) {
  if (!venue || !venue.name) return null;

  const isCasino = venue.venue_type === 'casino';
  const isCardRoomOrClub = venue.venue_type === 'card_room' || venue.venue_type === 'poker_club';
  const venueNode = {
    '@type': isCasino ? 'Casino' : (isCardRoomOrClub ? 'SportsActivityLocation' : 'LocalBusiness'),
    '@id': `${canonical}#venue`,
    name: venue.name,
    url: canonical,
    currenciesAccepted: 'USD',
    priceRange: '$$',
  };

  const locationConflict = venue?.location_quality?.status === 'conflict';
  if (!locationConflict) {
    const address = {};
    if (isPublishableStreetAddress(venue.address)) address.streetAddress = String(venue.address);
    if (venue.city) address.addressLocality = String(venue.city);
    if (venue.state) address.addressRegion = String(venue.state);
    if (venue.zip || venue.zip_code) address.postalCode = String(venue.zip || venue.zip_code);
    if (Object.keys(address).length > 0) {
      venueNode.address = Object.assign({ '@type': 'PostalAddress' }, address);
    }
  }

  const lat = parseFloat(venue.latitude);
  const lng = parseFloat(venue.longitude);
  if (!locationConflict && venue.latitude != null && venue.longitude != null && !isNaN(lat) && !isNaN(lng)) {
    venueNode.geo = { '@type': 'GeoCoordinates', latitude: lat, longitude: lng };
  }

  if (venue.phone) venueNode.telephone = String(venue.phone);
  if (image) {
    venueNode.image = {
      '@type': 'ImageObject',
      '@id': `${canonical}#primaryimage`,
      url: image,
      contentUrl: image,
      caption: `${venue.name} Poker Venue`,
      license: 'https://smarter.poker/terms',
      acquireLicensePage: canonical,
      creditText: 'Smarter.Poker',
      copyrightNotice: 'Copyright Smarter Software Inc.',
      creator: {
        '@type': 'Organization',
        '@id': 'https://smarter.poker/#organization',
        name: 'Smarter.Poker',
      },
    };
  }

  // Same as buildVenueSeo: the poker_venues blurb lives in `about`.
  const rawBlurb = venue.about || venue.description || venue.tagline;
  const blurb = typeof rawBlurb === 'string' ? rawBlurb.replace(/\s+/g, ' ').trim() : '';
  if (blurb) venueNode.description = clampText(blurb, 500);

  const wikidataLinks = resolveVenueWikidataLinks(venue);
  const sameAs = [
    toAbsoluteUrl(venue.website),
    toAbsoluteUrl(venue.poker_atlas_url),
    ...wikidataLinks,
  ].filter(Boolean);
  if (sameAs.length > 0) venueNode.sameAs = sameAs;

  // Breadcrumbs: Home -> Hub -> Poker Near Me -> [State (if present)] -> [City (if present)] -> Venue
  const breadcrumbItems = [
    { name: 'Smarter.Poker', item: 'https://smarter.poker' },
    { name: 'Hub', item: 'https://smarter.poker/hub' },
    { name: 'Poker Near Me', item: 'https://smarter.poker/hub/poker-near-me/lobby' },
  ];

  if (venue.state) {
    const stateCode = String(venue.state).trim().toUpperCase();
    breadcrumbItems.push({
      name: stateCode,
      item: `https://smarter.poker/hub/poker-near-me/in/${encodeURIComponent(stateCode.toLowerCase())}`,
    });

    if (venue.city) {
      const citySlug = cityTitleToSlug(venue.city);
      breadcrumbItems.push({
        name: String(venue.city).trim(),
        item: `https://smarter.poker/hub/poker-near-me/in/${encodeURIComponent(stateCode.toLowerCase())}/${encodeURIComponent(citySlug)}`,
      });
    }
  }

  breadcrumbItems.push({
    name: venue.name,
    item: canonical,
  });

  const breadcrumbNode = {
    '@type': 'BreadcrumbList',
    '@id': `${canonical}#breadcrumb`,
    itemListElement: breadcrumbItems.map((crumb, idx) => ({
      '@type': 'ListItem',
      position: idx + 1,
      name: crumb.name,
      item: crumb.item,
    })),
  };

  const faqNode = buildVenueFaqJsonLd(venue, canonical);
  const speakableNode = buildVenueSpeakableJsonLd(canonical);

  // Extract upcoming tournaments for Google Event rich snippet / carousel
  const eventNodes = [];
  if (Array.isArray(venue.daily_tournaments)) {
    venue.daily_tournaments.forEach((dtGroup) => {
      const schedules = Array.isArray(dtGroup?.schedules) ? dtGroup.schedules : (dtGroup ? [dtGroup] : []);
      schedules.slice(0, 15).forEach((item) => {
        if (!item || !item.tournament_name) return;
        const buyInVal = Number(item.buy_in);
        let eventStart = undefined;
        const dateStr = item.event_date ? String(item.event_date).slice(0, 10) : null;
        if (!dateStr || dateStr === '1970-01-01' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return;
        const timeRaw = item.start_time ? String(item.start_time).trim() : '';
        const match = /^(\d{1,2}):([0-5]\d)(?::[0-5]\d)?\s*([AP]M)?$/i.exec(timeRaw);
        if (match) {
          let hour = parseInt(match[1], 10);
          const minute = match[2];
          const period = (match[3] || '').toUpperCase();
          if (period === 'PM' && hour !== 12) hour += 12;
          if (period === 'AM' && hour === 12) hour = 0;
          eventStart = `${dateStr}T${String(hour).padStart(2, '0')}:${minute}:00`;
        } else {
          eventStart = `${dateStr}T12:00:00`;
        }
        const buyInPhrase = !isNaN(buyInVal) && buyInVal > 0 ? ` ($${buyInVal.toLocaleString('en-US')} Buy-In)` : '';
        const venueImageUrl = (venueNode.image && typeof venueNode.image === 'object' ? venueNode.image.url : venueNode.image) || DEFAULT_EVENT_IMAGE;
        const venueCityState = [venue.city, venue.state].filter(Boolean).join(', ');
        eventNodes.push({
          '@type': 'SportsEvent',
          name: item.tournament_name,
          description: `${item.tournament_name}${buyInPhrase} Daily Poker Tournament At ${venue.name}${venueCityState ? ` In ${venueCityState}` : ''}.`,
          image: venueImageUrl,
          url: canonical,
          startDate: eventStart,
          endDate: deriveEventEndDate(eventStart),
          eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
          eventStatus: 'https://schema.org/EventScheduled',
          sport: 'Poker',
          organizer: {
            '@type': 'Organization',
            name: venue.name,
            url: canonical,
          },
          performer: {
            '@type': 'Organization',
            name: venue.name,
            url: canonical,
          },
          location: {
            '@type': isCasino ? 'Casino' : (isCardRoomOrClub ? 'SportsActivityLocation' : 'LocalBusiness'),
            name: venue.name,
            address: venueNode.address,
          },
          offers: !isNaN(buyInVal) && buyInVal > 0 ? {
            '@type': 'Offer',
            price: buyInVal,
            priceCurrency: 'USD',
            availability: 'https://schema.org/InStock',
            validFrom: deriveOfferValidFrom(eventStart),
            url: canonical,
          } : undefined,
        });
      });
    });
  }

  // Also emit live/upcoming Club Commander tournaments with concrete scheduled_start ISO timestamps
  if (Array.isArray(venue.commander_tournaments)) {
    venue.commander_tournaments.slice(0, 10).forEach((ct) => {
      if (!ct || !ct.name || !ct.scheduled_start) return;
      const startIso = String(ct.scheduled_start).trim();
      if (!Number.isFinite(Date.parse(startIso))) return;
      const buyInVal = Number(ct.buyin_amount || 0) + Number(ct.buyin_fee || 0);
      const registerUrl = ct.id
        ? `https://smarter.poker/hub/commander/tournament/${encodeURIComponent(String(ct.id))}/register`
        : canonical;
      eventNodes.push({
        '@type': 'SportsEvent',
        name: ct.name,
        startDate: startIso,
        url: registerUrl,
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        eventStatus: 'https://schema.org/EventScheduled',
        organizer: {
          '@type': 'Organization',
          name: venue.name,
          url: canonical,
        },
        performer: {
          '@type': 'Organization',
          name: venue.name,
          url: canonical,
        },
        location: {
          '@type': isCasino ? 'Casino' : (isCardRoomOrClub ? 'SportsActivityLocation' : 'LocalBusiness'),
          name: venue.name,
          address: venueNode.address,
        },
        offers: Number.isFinite(buyInVal) && buyInVal > 0 ? {
          '@type': 'Offer',
          price: buyInVal,
          priceCurrency: 'USD',
          availability: 'https://schema.org/InStock',
          validFrom: deriveOfferValidFrom(startIso),
          url: registerUrl,
        } : undefined,
      });
    });
  }

  if (eventNodes.length > 0) {
    venueNode.event = eventNodes;
  }

  const resolvedRatingValue =
    ratingStats && Number.isFinite(ratingStats.ratingValue)
      ? ratingStats.ratingValue
      : (Number.isFinite(venue?.avg_rating) ? venue.avg_rating : null);
  const resolvedReviewCount =
    ratingStats && Number.isInteger(ratingStats.reviewCount)
      ? ratingStats.reviewCount
      : (Number.isInteger(venue?.review_count) ? venue.review_count : null);
  const aggregateRatingNode = buildAuthenticVenueAggregateRating({
    ratingValue: resolvedRatingValue,
    reviewCount: resolvedReviewCount,
  });
  if (aggregateRatingNode) {
    venueNode.aggregateRating = aggregateRatingNode;
  }

  const graphNodes = [venueNode, breadcrumbNode];
  if (faqNode) graphNodes.push(faqNode);
  if (speakableNode) graphNodes.push(speakableNode);

  return {
    '@context': 'https://schema.org',
    '@graph': graphNodes,
  };
}

/** Count schedule rows across either daily_tournaments shape. */
function countSchedules(venue) {
  if (!venue || !Array.isArray(venue.daily_tournaments)) return 0;
  return venue.daily_tournaments.reduce(function (total, dt) {
    if (dt && Array.isArray(dt.schedules)) return total + dt.schedules.length;
    return total + (dt ? 1 : 0);
  }, 0);
}

// ── Server-side render ──────────────────────────────────────────────────────

/**
 * Flat venue_daily_tournaments rows -> the { source_url, schedules } shape the
 * page renders. Uses the same qualification and complete date/day/name identity
 * as /api/poker/venues so the server HTML matches what
 * SWR renders after it revalidates — otherwise the schedule visibly shrinks on
 * hydration and crawlers index rows the live page never shows.
 * Every field is normalized to null: getServerSideProps props must be JSON
 * serializable, and `undefined` would throw.
 */
function groupDailyTournamentRows(rows) {
  return groupVenueDailyTournamentRows(rows);
}

/**
 * Fallback resolution through the same endpoint the client uses. Covers the
 * cases the direct table read cannot: home-group UUIDs, slug URLs and venues
 * that only exist in the static JSON dataset. Returns notFound only when the
 * API positively says the venue does not exist — a transport failure leaves
 * the page on its pre-existing client-only path instead of 404ing.
 */
async function resolveVenueViaApi(req, id) {
  try {
    const proto = String(req.headers['x-forwarded-proto'] || 'http').split(',')[0].trim();
    const rawHost = req.headers['x-forwarded-host'] || req.headers.host;
    const host = rawHost ? String(rawHost).split(',')[0].trim() : '';
    if (!host) return { venue: null, notFound: false };

    const apiRes = await fetch(proto + '://' + host + '/api/poker/venues?id=' + encodeURIComponent(id));
    if (apiRes.status === 410) return { venue: null, notFound: false, gone: true };
    if (apiRes.status === 404) return { venue: null, notFound: true };
    if (!apiRes.ok) return { venue: null, notFound: false };

    const json = await apiRes.json();
    const dataArr = Array.isArray(json.data) ? json.data : (json.data ? [json.data] : []);
    const homeGroupsArr = Array.isArray(json.home_groups) ? json.home_groups : (json.home_groups ? [json.home_groups] : []);
    const all = [...dataArr, ...homeGroupsArr];
    const exact = all.find(function (v) { return String(v.id) === String(id); });
    // Single-venue responses return an object (not an array); slug lookups
    // legitimately resolve to a record whose id differs from the URL segment.
    const single = (!Array.isArray(json.data) && json.data) ? json.data : null;
    const found = exact || single || null;
    return { venue: found, notFound: !found && all.length === 0 };
  } catch (e) {
    console.warn('[venues/[id]] SSR API fallback failed:', e?.message || e);
    return { venue: null, notFound: false };
  }
}

// Columns of poker_venues that are safe to serialize into __NEXT_DATA__ on
// this public, indexable page. The row is fetched with select('*') (an
// explicit select would fail wholesale if one name drifted) and then narrowed
// to this list before it becomes a prop. Everything omitted is operator PII or
// internal state that the render never reads: email, primary_contact_id,
// claimed_by / claimed_at / is_claimed, staff_pin_required, waitlist_settings,
// tournament_settings, social_hub_page_id, registration_completed_at,
// onboarding_step, the scrape_* / schedule_scrape_* internals, home_group_id,
// commander_home_table_id and search_vector (a full tsvector that also bloated
// every venue page's HTML).
const PUBLIC_VENUE_FIELDS = [
  'id', 'name', 'venue_type', 'address', 'city', 'state', 'zip_code', 'zip', 'country',
  'latitude', 'longitude', 'lat', 'lng', 'phone', 'website',
  'hours', 'hours_weekday', 'hours_weekend',
  'poker_atlas_url', 'pokeratlas_url', 'has_tournaments',
  'trust_score', 'is_featured', 'is_claimed', 'commander_enabled', 'is_active',
  'profile_photo_url', 'cover_photo_url', 'logo_url',
  'about', 'tagline', 'slug', 'bravo_slug', 'pokeratlas_slug',
  'games_offered', 'stakes_cash', 'poker_tables',
  'follower_count', 'social_links', 'timezone',
  'last_scraped', 'last_scraped_at',
  // What "Open For Poker" is decided from (roomProof). Left out, a checked room
  // was drawn as not confirmed until the browser had asked again.
  'last_verified_at', 'website_health_status',
];

function pickPublicVenueFields(row) {
  const out = {};
  for (const field of PUBLIC_VENUE_FIELDS) {
    if (row[field] !== undefined) out[field] = row[field];
  }
  // source/data_quality decide whether an unverified self-registration's
  // street address and phone may be shown (publicVenuePrivacy.mjs).
  const redacted = redactPublicVenue({ ...out, source: row.source, data_quality: row.data_quality });
  // Kept as its own flag: once source is gone nothing downstream can tell, and
  // the page of an unverified self-registration was indexed until 2026-12-30.
  if (isUnverifiedSelfRegistration(row)) redacted.is_unlisted = true;
  delete redacted.source;
  delete redacted.data_quality;
  return redacted;
}

export async function getServerSideProps({ params, query, req, res }) {
  const rawId = Array.isArray(params?.id) ? params.id[0] : params?.id;
  const id = String(rawId || '').trim();
  if (!id) return { notFound: true };

  res.setHeader('Cache-Control', 'public, s-maxage=300, stale-while-revalidate=3600');

  const numericId = /^\d+$/.test(id) ? parseInt(id, 10) : null;
  let venue = null;
  // Only set when a lookup positively reports "no such venue" — never on an
  // outage, so a Supabase blip can't start serving 404s for real venues.
  let confirmedMissing = false;
  let confirmedGone = false;

  if (numericId && numericId >= 1) {
    try {
      const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
      const key = requireServiceRoleKey('page:hub/venues/[id]');
      const supabaseServer = createClient(url, key);

      const { data, error } = await supabaseServer
        .from('poker_venues')
        .select('*')
        .eq('id', numericId)
        .maybeSingle();
      if (error) throw new Error(error.message);

      if (data && data.is_suppressed && data.canonical_venue_id) {
        return {
          redirect: {
            destination: `/hub/venues/${encodeURIComponent(String(data.canonical_venue_id))}`,
            permanent: true,
          },
        };
      }
      if (isHomeGroupVenue(data)) {
        confirmedGone = true;
      } else if (data && data.is_suppressed) {
        confirmedGone = true;
      } else if (data) {
        // select('*') mirrors the API's own query — an explicit column list
        // would fail the whole read if any one name drifted.
        const { rows: tourRows, error: scheduleError, truncated } = await readVenueTournamentRows(supabaseServer, numericId);

        const grouped = groupDailyTournamentRows(tourRows);
        const overrides = {
          daily_tournaments: grouped,
          daily_tournaments_source: grouped.length > 0 ? (grouped[0].source_url || null) : null,
          schedule_unavailable: grouped.length === 0,
          schedule_read_error: Boolean(scheduleError || truncated),
        };
        // The API stamps last_scraped from the tournament rows when it has
        // live ones; match it so the badge doesn't change value on hydration.
        const qualifiedRows = qualifyVenueTournamentRows(tourRows);
        if (qualifiedRows.length > 0) {
          overrides.last_scraped = qualifiedRows[0].last_scraped ?? null;
        }
        // The badge and empty state read this, never the legacy last_scraped
        // column the collector stopped writing (venueScheduleFreshness.mjs).
        // Same derivation as /api/poker/venues so hydration does not change it.
        overrides.schedule_freshness = describeVenueScheduleFreshness(data, qualifiedRows);
        overrides.usual_tournaments = overrides.schedule_read_error ? []
          : await readUsualWeeklyTournaments(supabaseServer, data, qualifiedRows.length).catch(() => []);
        // Read authentic non-flagged venue_reviews aggregates for SSR JSON-LD.
        // Fails closed (null / 0) on any error so ratings are never fabricated.
        try {
          const { data: reviewRows } = await supabaseServer
            .from('venue_reviews')
            .select('rating')
            .eq('venue_id', String(numericId))
            .or('is_flagged.is.null,is_flagged.eq.false')
            .limit(1000);
          if (Array.isArray(reviewRows) && reviewRows.length > 0) {
            const validRatings = reviewRows
              .map((row) => Number(row?.rating))
              .filter((val) => Number.isFinite(val) && val >= 1 && val <= 5);
            if (validRatings.length > 0) {
              overrides.review_count = validRatings.length;
              overrides.avg_rating = Number(
                (validRatings.reduce((sum, val) => sum + val, 0) / validRatings.length).toFixed(2),
              );
            }
          }
        } catch (_) {
          /* non-blocking: omit AggregateRating if review lookup fails */
        }
        // Lightweight SSR read of upcoming Club Commander tournaments for Google Event JSON-LD.
        if (data.commander_enabled) {
          try {
            const { data: cmdTourneyRows } = await supabaseServer
              .from('commander_tournaments')
              .select('id, name, scheduled_start, buyin_amount, buyin_fee, status, settings')
              .eq('venue_id', numericId)
              .or('broadcast_to_smarter.is.null,broadcast_to_smarter.eq.true')
              .in('status', ['scheduled', 'registering', 'registration', 'running', 'paused', 'break', 'final_table'])
              .gte('scheduled_start', new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString())
              .order('scheduled_start', { ascending: true })
              .limit(10);
            const cleanCmdTourneys = (Array.isArray(cmdTourneyRows) ? cmdTourneyRows : [])
              .filter((r) => r?.settings?.test_batch == null && r?.settings?.is_test_data !== true)
              .map(({ settings: _s, ...pub }) => pub);
            if (cleanCmdTourneys.length > 0) {
              overrides.commander_tournaments = cleanCmdTourneys;
            }
          } catch (_) {
            /* non-blocking: omit Commander JSON-LD events if lookup fails */
          }
        }
        // Narrow before it becomes a prop — see PUBLIC_VENUE_FIELDS. This is
        // the point where is_suppressed (already consumed above) and the rest
        // of the private columns are dropped.
        venue = Object.assign({}, pickPublicVenueFields(data), overrides);
      }
    } catch (e) {
      console.warn('[venues/[id]] SSR venue fetch failed:', e?.message || e);
    }
  }

  // Slug / home-group UUID / JSON-only venues, plus any miss above.
  if (!venue && !confirmedMissing && !confirmedGone) {
    const viaApi = await resolveVenueViaApi(req, id);
    if (viaApi.venue) venue = viaApi.venue;
    else if (viaApi.gone) confirmedGone = true;
    else if (viaApi.notFound) confirmedMissing = true;
  }

  if (!venue && confirmedGone) {
    res.statusCode = 410;
    res.setHeader('Cache-Control', 'public, s-maxage=3600');
    return {
      props: {
        venueId: id,
        initialVenue: null,
        isGone: true,
      },
    };
  }

  if (!venue && confirmedMissing) return { notFound: true };

  if (venue) {
    const { assessVenueLocation } = await import('../../../src/lib/poker-near-me/venueIntegrityServer.js');
    venue = Object.assign({}, venue, { location_quality: assessVenueLocation(venue) });

    // LLM Raw Markdown Ingestion (Phase 3 of AEO)
    const acceptHeader = String(req?.headers?.accept || '');
    const isMarkdownRequested =
      acceptHeader.includes('text/markdown') ||
      query?.format === 'md' ||
      String(query?.id || '').endsWith('.md') ||
      req?.url?.includes('format=md');
    if (isMarkdownRequested) {
      const { renderVenueMarkdown } = await import('../../../src/lib/seo/markdownIngestion.mjs');
      const mdContent = renderVenueMarkdown(venue, {
        canonicalUrl: `https://smarter.poker/hub/venues/${encodeURIComponent(String(id))}`,
      });
      res.setHeader('Content-Type', 'text/markdown; charset=utf-8');
      res.setHeader('Vary', 'Accept');
      res.write(mdContent);
      res.end();
      return { props: {} };
    }
  }

  if (!venue) {
    // Degraded SSR fallback (transient DB/API outage): never cache at edge or allow soft-404 indexing.
    res?.setHeader?.('Cache-Control', 'private, no-store');
  } else if (venue.commander_enabled === true) {
    // Live Club Commander venues update floor, waitlist, promotions, and tournaments in real time.
    res?.setHeader?.('Cache-Control', 'private, no-cache, no-store, must-revalidate');
  }

  return {
    props: {
      venueId: venue?.id != null ? String(venue.id) : id,
      // null keeps the pre-change client-only path intact when SSR can't
      // resolve the venue (e.g. Supabase outage) rather than showing a 404.
      initialVenue: venue || null,
    },
  };
}

const VENUE_TYPE_LABELS = {
  casino: 'Casino',
  card_room: 'Card Room',
  poker_club: 'Poker Club',
  home_game: 'Home Game',
  charity: 'Charity',
};

/* ONE PLATE PER KIND OF ROOM (2026-09-30).

   No venue in the directory carries a cover photograph - 478 rows in the
   bundled snapshot, zero cover_photo_url - so every venue profile in the
   catalog drew the same hero: venue-signal-fallback-v1.webp, measured
   identical on /hub/venues/2802 (charity) and /hub/venues/1832 (casino).
   The plate now follows venue_type, using master art that already ships and
   the same mapping the directory cards took in
   poker-near-me-console-surfaces.css: a casino gets the floor-and-skyline
   plate, a poker club gets the club table bay, and the table bay stays the
   plate for every other kind of room. A real photograph still wins over all
   three. The nearby-rooms cards on this page carry no picture, so none of
   these can repeat against a card on the same screen. */
const VENUE_HERO_PLATES = {
  casino: '/images/pnm-phase-4/location-command-grid-v1.webp',
  poker_club: '/images/pnm-redesign/casino-command-map-v1.webp',
};


function formatScheduleOccurrenceDate(value) {
  if (typeof value !== 'string') return null;
  var match = /^(\d{4})-(\d{2})-(\d{2})(?:$|T)/.exec(value);
  if (!match) return null;
  var iso = match[1] + '-' + match[2] + '-' + match[3];
  if (iso === '1970-01-01') return null;
  var year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  var leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  var monthDays = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > monthDays[month - 1]) return null;
  var months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return { iso: iso, label: months[month - 1] + ' ' + day + ', ' + year };
}

const FIRST_SCHEDULE_ROWS = 10;

function scheduleGroupIsToday(day, schedules, today) {
  if (!today) return false;
  return schedules.some(function (schedule) {
    var date = formatScheduleOccurrenceDate(schedule.event_date);
    return date ? date.iso === today.iso : !schedule.event_date && day === today.day;
  });
}

function scheduleVenueToday(timezone, now) {
  if (!timezone) return null;
  var parts;
  try {
    parts = new Intl.DateTimeFormat('en-US', { timeZone: timezone, weekday: 'long', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(now);
  } catch {
    return null;
  }
  var part = function (type) { return parts.find(function (item) { return item.type === type; }).value; };
  return { iso: part('year') + '-' + part('month') + '-' + part('day'), day: part('weekday') };
}

function formatTime(timeStr) {
  if (!timeStr) return '';
  return timeStr.replace(/([AP])M$/i, ' $1M');
}

// Locales are pinned to 'en-US' (as the date formatting in this file already
// is): the tournament schedule is server-rendered now, and an unpinned
// toLocaleString formats with the server's default locale on the server and the
// visitor's in the browser, which is a hydration mismatch for non-US users.
function formatMoney(amount) {
  if (!amount && amount !== 0) return '-';
  if (typeof amount === 'string') {
    if (amount.startsWith('$')) return amount;
    const num = parseFloat(amount);
    if (isNaN(num)) return amount;
    return `$${num.toLocaleString('en-US')}`;
  }
  if (amount >= 1000000) return `$${(amount / 1000000).toFixed(1)}M`;
  if (amount >= 1000) return `$${(amount / 1000).toFixed(0)}K`;
  return `$${amount.toLocaleString('en-US')}`;
}

function timeAgo(dateStr) {
  if (!dateStr) return '';
  const now = new Date();
  const date = new Date(dateStr);
  const seconds = Math.floor((now - date) / 1000);
  if (seconds < 60) return 'just now';
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return minutes + 'm ago';
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours + 'h ago';
  const days = Math.floor(hours / 24);
  if (days < 30) return days + 'd ago';
  const months = Math.floor(days / 30);
  return months + 'mo ago';
}

function formatDateRange(startDate, endDate) {
  if (!startDate) return 'TBD';
  var start = new Date(startDate + 'T00:00:00Z');
  var end = endDate ? new Date(endDate + 'T00:00:00Z') : null;
  var startStr = start.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
  if (!end) return startStr;
  if (start.getUTCMonth() === end.getUTCMonth() && start.getUTCFullYear() === end.getUTCFullYear()) {
    return startStr + ' - ' + end.getUTCDate() + ', ' + end.getUTCFullYear();
  }
  var endStr = end.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  return startStr + ' - ' + endStr;
}

// Stars come from players only. 547 rooms shared one default 4.0 that looked like a rating.
function PlayerRatingDisplay({ avgRating, totalReviews }) {
  if (!(totalReviews > 0)) return <p className="prd-none">No Player Reviews Yet</p>;
  const displayRating = avgRating;
  const displayLabel = 'Player Rating';
  const ratingColor = displayRating >= 4 ? '#7dd3fc' : displayRating >= 3 ? '#38bdf8' : displayRating >= 2 ? '#cbd5e1' : '#ef4444';
  const stars = [1, 2, 3, 4, 5];
  return (
    <div className="player-rating-display">
      <div className="prd-stars">
        {stars.map(function(star) {
          return (
            <svg
              key={star}
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill={star <= Math.round(displayRating) ? ratingColor : 'rgba(255,255,255,0.12)'}
              stroke={star <= Math.round(displayRating) ? ratingColor : 'rgba(255,255,255,0.15)'}
              strokeWidth="1"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ filter: star <= Math.round(displayRating) ? 'drop-shadow(0 0 3px ' + ratingColor + '44)' : 'none' }}
            >
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
            </svg>
          );
        })}
      </div>
      <span className="prd-value" style={{ color: ratingColor }}>{displayRating ? displayRating.toFixed(1) : 'N/A'}</span>
      {totalReviews > 0 && (
        <a href="#reviews-section" className="prd-count" onClick={function(e) { e.preventDefault(); var el = document.getElementById('reviews-section'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); }}>
          ({totalReviews} {totalReviews === 1 ? 'Review' : 'Reviews'})
        </a>
      )}
      <style suppressHydrationWarning dangerouslySetInnerHTML={{ __html: `
        .player-rating-display {
          display: flex;
          align-items: center;
          gap: 6px;
        }
        .prd-stars {
          display: flex;
          gap: 2px;
        }
        .prd-value {
          font-size: 14px;
          font-weight: 700;
          margin-left: 2px;
        }
        .prd-count {
          font-size: 12px;
          color: rgba(255,255,255,0.4);
          text-decoration: none;
          cursor: pointer;
          transition: color 0.2s;
        }
        .prd-count:hover {
          color: rgba(255,255,255,0.7);
        }
      ` }} />
    </div>
  );
}

function VenueTypeBadge({ type }) {
  const label = VENUE_TYPE_LABELS[type] || type || 'Venue';
  const colorMap = {
    casino: { bg: 'rgba(255, 255, 255, 0.12)', border: 'rgba(148, 184, 224, 0.45)', text: '#ffffff' },
    card_room: { bg: 'rgba(56, 189, 248, 0.14)', border: 'rgba(56, 189, 248, 0.5)', text: '#38bdf8' },
    poker_club: { bg: 'rgba(56, 189, 248, 0.14)', border: 'rgba(56, 189, 248, 0.5)', text: '#7dd3fc' },
    home_game: { bg: 'rgba(148, 184, 224, 0.14)', border: 'rgba(148, 184, 224, 0.45)', text: '#e2e8f0' },
    charity: { bg: 'rgba(56, 189, 248, 0.14)', border: 'rgba(56, 189, 248, 0.5)', text: '#38bdf8' },
  };
  const colors = colorMap[type] || { bg: 'rgba(255,255,255,0.1)', border: '#6b7280', text: '#9ca3af' };

  return (
    <span className="venue-type-badge">
      {label}
      <style suppressHydrationWarning dangerouslySetInnerHTML={{ __html: `
        .venue-type-badge {
          display: inline-block;
          padding: 4px 14px;
          border-radius: 0;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.5px;
          background: ${colors.bg};
          border: 1px solid ${colors.border};
          color: ${colors.text};
        }
      ` }} />
    </span>
  );
}

function StarRating({ rating, size, interactive, onRate }) {
  const sz = size || 16;
  const stars = [1, 2, 3, 4, 5];
  return (
    <span style={{ display: 'inline-flex', gap: '2px', cursor: interactive ? 'pointer' : 'default' }}>
      {stars.map(function (star) {
        return (
          <svg
            key={star}
            width={sz}
            height={sz}
            viewBox="0 0 24 24"
            fill={star <= rating ? '#00D4FF' : 'none'}
            stroke={star <= rating ? '#00D4FF' : 'rgba(255,255,255,0.25)'}
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            onClick={function () { if (interactive && onRate) onRate(star); }}
            style={{ transition: 'all 0.15s' }}
          >
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
          </svg>
        );
      })}
    </span>
  );
}

// Each venue/source owns one replaceable snapshot. A route change hides the old
// data during render, before cleanup runs. A late response (even after JSON
// decoding) cannot resurrect a superseded snapshot or clear its loading state.
function useVenueSnapshot(id, source) {
  const [snapshot, setSnapshot] = useState(null);
  const current = useRef(null);
  const owner = useMemo(() => ({ id, source }), [id, source]);
  const refresh = useCallback(async () => {
    const request = current.current;
    if (!id || request?.owner !== owner) return;
    request.controller?.abort();
    const controller = new AbortController();
    request.controller = controller;
    const { signal } = controller;
    const key = encodeURIComponent(String(id));
    const url = source === 'floor' ? '/api/public/venue/' + key
      : source === 'waitlist' ? '/api/commander/waitlist/venue/' + key
      : '/api/poker/promotions?page_type=venue&page_id=' + key + '&limit=5';
    try {
      const response = await fetch(url, { signal, cache: 'no-store' });
      if (!response.ok) throw new Error('Venue read unavailable');
      const json = await response.json();
      if (signal.aborted) return;
      const data = json?.data;
      const matches = value => value == null || String(value) === String(id);
      const validRows = rows => Array.isArray(rows) && rows.every(row =>
        row && typeof row === 'object' && matches(row.venue_id) &&
        (source !== 'promotions' || matches(row.page_id)) &&
        (source !== 'waitlist' || row.players == null || (Array.isArray(row.players) &&
          row.players.every(player => player && (!player.player_name || typeof player.player_name === 'string')))));
      const rows = source === 'floor' ? data?.live_games
        : source === 'waitlist' ? data?.waitlists : json?.promotions;
      if (!json?.success || !validRows(rows) || !matches(data?.venue_id) || !matches(data?.venue?.id) ||
          (source === 'floor' && (data?.venue?.id == null || !matches(data.live_summary?.venue_id) ||
            ['waitlists', 'high_hands', 'active_tournaments', 'upcoming_tournaments', 'promotions']
              .some(field => data[field] != null && !validRows(data[field]))))) {
        throw new Error('Invalid venue response');
      }
      setSnapshot({ owner, value: source === 'floor' ? data : rows, partial: json.promotions_unavailable === true });
    } catch {
      if (!signal.aborted) setSnapshot({ owner, failed: true });
    }
  }, [id, source, owner]);

  useEffect(() => {
    if (!id) return;
    const request = { owner };
    current.current = request;
    if (source !== 'waitlist' || !document.hidden) refresh();
    return () => {
      current.current = null;
      request.controller?.abort();
    };
  }, [id, owner, refresh, source]);

  const result = snapshot?.owner === owner ? snapshot : null;
  return { value: result?.value, failed: Boolean(result?.failed), partial: Boolean(result?.partial), loading: Boolean(id && !result), refresh };
}

function venuePromotions(publicRows, floorRows, commanderEnabled) {
  // The public feed caches copies of regular Commander rows for five minutes.
  // The current floor is authoritative, even when the last promotion was removed.
  // High hands and jackpots have independent identities in the public feed.
  const normalizePromoKey = (rawId) => String(rawId || '').replace(/^(?:cmd_promo_|commander-promo-)/, '');
  const rows = [];
  const keys = new Set();
  const titles = new Set();
  for (const p of floorRows || []) {
    const key = normalizePromoKey(p.id);
    if (!key || keys.has(key)) continue;
    keys.add(key);
    const title = p.name || p.title || 'Room Promotion';
    titles.add(String(title).trim().toLowerCase());
    const body = p.description || p.content || title;
    rows.push({
      ...p,
      id: 'cmd_promo_' + key,
      title,
      content: body,
      promotion_type: p.promotion_type || p.promo_type || 'special',
      days_active: p.days_of_week || p.days_active || null,
      created_at: p.updated_at || p.created_at || null,
      source: 'club_commander',
    });
  }
  for (const p of publicRows || []) {
    const key = normalizePromoKey(p.id);
    if (commanderEnabled && (p.source === 'club_commander' || key !== String(p.id)) &&
        !/^(?:hh|jp)-/.test(key)) continue;
    if (!keys.has(key) && !titles.has(String(p.title || '').trim().toLowerCase())) rows.push(p);
  }
  return rows;
}

export default function VenueDetailPage({ venueId = null, initialVenue = null, isGone = false }) {
  const router = useRouter();
  const distanceUnit = useDistanceUnit();
  const { id: queryId, action, tab, ask } = router.query;
  // routeId may be a canonical slug (e.g. "bellagio-poker-room") or a numeric id.
  // Sub-APIs (live-games, checkins, reviews, schedules, daily-tournaments, notes)
  // require the resolved canonical venue.id, never the raw URL slug.
  const routeId = queryId || venueId;
  const bus = useTrainingBus();
  const { hasAccess: isVip, loading: vipLoading, unverified: vipUnread, guardAction, UpgradePopup } = useFeatureGate('poker_near_me');

  // Global Favorite Status (Poker Near Me)
  const [menuOpen, setMenuOpen] = useState(false);
  const [nightlyOnly, setNightlyOnly] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  // The FAQ accordion: at most one answer open, all closed on arrival.
  const [openFaqIndex, setOpenFaqIndex] = useState(null);
  const [isIframeMode, setIsIframeMode] = useState(false);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setIsIframeMode(window.self !== window.top);
    }
  }, []);

  // Fast-load follow state from localStorage (instant, before API round-trip)
  const [isFollowed, setIsFollowed] = useState(false);
  const [manualCopyUrl, setManualCopyUrl] = useState(null);
  const [copySuccess, setCopySuccess] = useState(false);
  const [friendState, setFriendState] = useState('none');
  const [friendBusy, setFriendBusy] = useState(false);
  const [friendNotice, setFriendNotice] = useState('');

  // Live Games state
  const [liveGames, setLiveGames] = useState([]);
  const [waitlistSelection, setWaitlistSelection] = useState(null);
  const [showReportGame, setShowReportGame] = useState(false);
  const [reportForm, setReportForm] = useState({
    game_type: 'NL Holdem',
    stakes: '',
    table_count: 1,
    wait_time: '',
    notes: '',
  });
  const [reportSubmitting, setReportSubmitting] = useState(false);
  const [reportError, setReportError] = useState('');

  // Check-In state
  const [checkins, setCheckins] = useState([]);
  const [checkinCount, setCheckinCount] = useState(0);
  const [hasCheckedIn, setHasCheckedIn] = useState(false);
  const [checkinMessage, setCheckinMessage] = useState('');
  const [checkinShare, setCheckinShare] = useState(false);
  const [checkinName, setCheckinName] = useState('');
  const [showCheckinForm, setShowCheckinForm] = useState(false);
  const [checkinSubmitting, setCheckinSubmitting] = useState(false);
  const [checkinConfirm, setCheckinConfirm] = useState(false);

  // Who's Here state
  const [whosHere, setWhosHere] = useState({ total: 0, people: [], friends: [] });

  // Enhancement suite state
  const [venueLeaderboard, setVenueLeaderboard] = useState([]);
  const [venueActivity, setVenueActivity] = useState({ days: [], maxCount: 1 });
  const [checkinError, setCheckinError] = useState('');

  // Reviews state
  const [reviews, setReviews] = useState([]);
  const [avgRating, setAvgRating] = useState(
    Number.isFinite(initialVenue?.avg_rating) ? initialVenue.avg_rating : 0,
  );
  const [totalReviews, setTotalReviews] = useState(
    Number.isInteger(initialVenue?.review_count) ? initialVenue.review_count : 0,
  );
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [reviewForm, setReviewForm] = useState({
    rating: 0,
    reviewer_name: '',
    review_text: '',
  });
  const [reviewSubmitting, setReviewSubmitting] = useState(false);

  // Activity Feed state
  const [activities, setActivities] = useState([]);
  const [showPostForm, setShowPostForm] = useState(false);
  const [postContent, setPostContent] = useState('');
  const [postSubmitting, setPostSubmitting] = useState(false);

  // ONE "NOT YET AVAILABLE" GROUP (2026-11-28). A venue with no reports,
  // check-ins, reviews or observed history printed a full framed panel per
  // empty section, and a new room's page ran past 6,000px on a phone. A
  // section with nothing to show now hands one compact line to a shared group
  // and keeps its real UI for when it has something. The three widgets that
  // fetch their own data report it here; the rest are read from page state.
  // `false` (or absent) means "has data or not known yet": only a section that
  // has finished loading and found nothing is ever listed as unavailable.
  const [quietWidgets, setQuietWidgets] = useState({});
  const [reviewOpenRequest, setReviewOpenRequest] = useState(0);
  const [mapMark, mapNear] = useNearBelow(false, '600px 0px');
  const [lowerMark, lowerNear] = useNearBelow(Boolean(action || tab || reviewOpenRequest));
  const markQuietWidget = useCallback(function (key, value) {
    setQuietWidgets(function (prev) {
      if (JSON.stringify(prev[key] || false) === JSON.stringify(value || false)) return prev;
      var next = Object.assign({}, prev);
      next[key] = value || false;
      return next;
    });
  }, []);
  const onBestTimeAvailability = useCallback(function (empty) { markQuietWidget('bestTime', empty); }, [markQuietWidget]);
  const onPopularTimesAvailability = useCallback(function (empty) { markQuietWidget('popularTimes', empty); }, [markQuietWidget]);
  const onReviewsAvailability = useCallback(function (state) { markQuietWidget('reviews', state); }, [markQuietWidget]);

  // Account-specific permissions, never another user's claim.
  const [claimStatus, setClaimStatus] = useState(null);
  const [venueContributionAccess, setVenueContributionAccess] = useState(null);
  const [pageViews, setPageViews] = useState(null);
  const canEditVenueGames = venueContributionAccess?.permissions?.can_edit_games === true;

  // Map state
  const mapContainerRef = useRef(null);
  const mapInstanceRef = useRef(null);
  const mapSessionRef = useRef(null);
  const [mapReady, setMapReady] = useState(false);
  const [mapError, setMapError] = useState('');
  const [tileStatus, setTileStatus] = useState('loading');
  const [mapLoadAttempt, setMapLoadAttempt] = useState(0);
  const handleVenueMapLayoutChange = useCallback(function () {
    mapInstanceRef.current?.invalidateSize?.({ pan: false });
  }, []);

  // Nearby venues state
  const [nearbyVenues, setNearbyVenues] = useState([]);

  // Related tours/series state
  const [relatedSeries, setRelatedSeries] = useState([]);
  const [venuePlateFailed, setVenuePlateFailed] = useState(false);

  // Bravo Live Tables state (scraped real-time data)
  const [bravoLiveTables, setBravoLiveTables] = useState(null);
  const [bravoLiveLoading, setBravoLiveLoading] = useState(false);

  // Game Schedule state (per-day cash game listings)
  const [gameSchedule, setGameSchedule] = useState(null);
  const [justCheckedIn, setJustCheckedIn] = useState(false);
  const [scheduleLoading, setScheduleLoading] = useState(false);
  const [scheduleReadError, setScheduleReadError] = useState('');
  const [showScheduleEditor, setShowScheduleEditor] = useState(false);


  // Tournament Schedule state (scraped tournament listings)
  const [tournamentSchedule, setTournamentSchedule] = useState([]);
  // A phone starts with the next ten and counts the rest; a computer and print show all.
  const [allSchedule, setAllSchedule] = useState(false);
  const [tournamentScheduleCheckedAt, setTournamentScheduleCheckedAt] = useState(null);
  // Report A Problem: null when closed, else { field, tournament }.
  const [reportTarget, setReportTarget] = useState(null);
  const [allGames, setAllGames] = useState(false);
  const closeVenueReport = useCallback(function () { setReportTarget(null); }, []);
  const [tournamentScheduleLoading, setTournamentScheduleLoading] = useState(false);

  // Get or create anonymous user ID for tracking
  function getAnonymousUserId() {
    try {
      var uid = localStorage.getItem('sp-anon-uid');
      if (!uid) {
        uid = 'anon-' + Math.random().toString(36).slice(2) + Date.now().toString(36);
        localStorage.setItem('sp-anon-uid', uid);
      }
      return uid;
    } catch (e) {
      return 'anon-fallback';
    }
  }

  // SWR — resolve canonical venue first (supports both numeric IDs and SEO slugs),
  // then fetch follow count and linked social page using the canonical numeric venue.id.
  const swrKey = (routeId && !isGone) ? `/api/poker/venues?id=${encodeURIComponent(String(routeId))}` : null;
  // Seed SWR with the server-rendered venue so the first paint is populated
  // (no empty shell for crawlers, no flash on navigation). SWR still
  // revalidates on mount, so follower count / social page fill in as before.
  const swrFallback = initialVenue
    ? { venue: initialVenue, followerCount: 0, socialPageSlug: null }
    : undefined;
  const hasMounted = useHasMounted();
  const detailResponse = useSWR(swrKey, async () => {
    const venueRes = await fetch('/api/poker/venues?id=' + encodeURIComponent(String(routeId))).catch(() => ({ ok: false }));
    if (!venueRes.ok) throw new Error(`Request failed (${venueRes.status})`);
    const vj = await venueRes.json();
    const vjDataArr = Array.isArray(vj.data) ? vj.data : (vj.data ? [vj.data] : []);
    const vjHomeGroupsArr = Array.isArray(vj.home_groups) ? vj.home_groups : (vj.home_groups ? [vj.home_groups] : []);
    const allVenues = [...vjDataArr, ...vjHomeGroupsArr];
    const venueData = allVenues.length > 0
      ? (allVenues.find(function (v) {
          return String(v.id) === String(routeId) || String(v.slug || '') === String(routeId);
        }) || allVenues[0])
      : null;
    const resolvedId = venueData?.id != null ? String(venueData.id) : (/^\d+$/.test(String(routeId || '')) ? String(routeId) : null);
    let fj = {};
    let sj = {};
    if (resolvedId) {
      const [followRes, socialRes] = await Promise.all([
        fetch('/api/poker/follow?page_type=venue&page_id=' + encodeURIComponent(resolvedId)).catch(() => ({ ok: false })),
        fetch('/api/social/pages?linked_venue_id=' + encodeURIComponent(resolvedId) + '&limit=1').catch(() => ({ ok: false })),
      ]);
      if (followRes.ok) { try { fj = await followRes.json(); } catch (_) { fj = {}; } }
      if (socialRes.ok) { try { sj = await socialRes.json(); } catch (_) { sj = {}; } }
    }
    return {
      venue: venueData,
      followerCount: fj.success ? (fj.follower_count || 0) : 0,
      socialPageSlug: sj.success && sj.data && sj.data.length > 0 && !sj.data[0].restricted ? (sj.data[0].slug || sj.data[0].id) : null
    };
  }, { fallbackData: swrFallback });
  const { data: swrData, isLoading: loading, error } = detailSnapshot(hasMounted, detailResponse, swrFallback);
  const liveVenue = swrData?.venue || null;
  const [offlineFallback, setOfflineFallback] = useState(null);
  useEffect(function () {
    if (!routeId || liveVenue || isGone) {
      if (offlineFallback) setOfflineFallback(null);
      return;
    }
    if (error || isBrowserOffline()) {
      const ssrVenueId = initialVenue?.id != null ? String(initialVenue.id) : null;
      const candidateKeys = [
        'venue:' + String(routeId),
        ...(ssrVenueId && ssrVenueId !== String(routeId) ? ['venue:' + ssrVenueId] : []),
      ];
      for (const k of candidateKeys) {
        const cached = readPnmOfflineCache(k, { allowExpiredWhenOffline: true, allowExpired: Boolean(error) });
        if (cached && cached.data) {
          setOfflineFallback(cached);
          break;
        }
      }
    }
  }, [routeId, initialVenue?.id, liveVenue, error, isGone]);
  const venue = liveVenue || offlineFallback?.data || null;
  const scheduleReference = scheduleSource(venue);
  const shareUrl = publicVenueShareUrl(venue);
  // Canonical database venue ID used by every sub-API and child widget on the page.
  // Never pass a raw URL slug ("bellagio-poker-room") into integer-keyed sub-APIs.
  const id = venue?.id != null
    ? String(venue.id)
    : (/^\d+$/.test(String(routeId || '')) ? String(routeId) : null);
  const isShowingOfflineCache = !liveVenue && Boolean(offlineFallback?.data);
  const [isNetworkOffline, setIsNetworkOffline] = useState(false);

  useEffect(() => {
    if (!venue?.id && !id) return;
    captureInboundPnmReferral({ surface: 'venue_detail', venueId: venue?.id || id });
  }, [venue?.id, id]);

  // Real openings of this page, told to whoever runs the room or could claim it.
  useEffect(() => {
    let here = true;
    setPageViews(null);
    if (venue?.id) countVenueView(venue.id).then((views) => { if (here) setPageViews(views); });
    return () => { here = false; };
  }, [venue?.id]);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const syncOnline = () => setIsNetworkOffline(window.navigator?.onLine === false);
    const onOffline = () => setIsNetworkOffline(true);
    const onOnline = () => setIsNetworkOffline(false);
    syncOnline();
    window.addEventListener('offline', onOffline);
    window.addEventListener('online', onOnline);
    return () => {
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('online', onOnline);
    };
  }, []);

  useEffect(() => {
    if (!id) return;
    const loadFavs = () => {
      try {
        const f = JSON.parse(localStorage.getItem('sp-favorites') || '{}');
        setIsSaved(!!f['venue-' + id]);
      } catch (e) { console.warn('[App] Handled exception:', e); }
    };
    loadFavs();
    const handleStorage = (e) => {
      if (e.key === 'sp-favorites') loadFavs();
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [id]);

  // Fast-load follow state from localStorage (instant, zero network round-trip)
  useEffect(function () {
    if (!id) return;
    try {
      var followed = JSON.parse(localStorage.getItem('followed-venues') || '[]');
      if (followed.includes(String(id))) setIsFollowed(true);
    } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
  }, [id]);

  // Load follow state from Supabase API — requires a real user UUID
  useEffect(function () {
    if (!id) return;
    var authUser = getAuthUser();
    var checkUid = authUser && authUser.id ? authUser.id : null;
    // Skip API call for unauthenticated users — localStorage already handles their state above
    if (!checkUid) return;
    fetch('/api/poker/follow?page_type=venue&page_id=' + encodeURIComponent(id) + '&check_user=' + encodeURIComponent(checkUid))
      .then(function (r) { return r.json(); })
      .then(function (d) { if (d.is_following !== undefined) setIsFollowed(d.is_following); })
      .catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
  }, [id]);
  // Null on the server and the first browser render (getClockedOpenStatus).
  const [openClock, setOpenClock] = useState(null);
  useEffect(function () {
    setOpenClock(new Date());
    const tick = setInterval(function () { setOpenClock(new Date()); }, 60000);
    return function () { clearInterval(tick); };
  }, []);
  const openStatus = useMemo(function () {
    return getClockedOpenStatus(venue, openClock);
  }, [venue, openClock]);
  const locationConflict = venue?.location_quality?.status === 'conflict';
  const trackedVenueRef = useRef(null);
  const [localFollowerCount, setFollowerCount] = useState(null);
  const followerCount = localFollowerCount !== null ? localFollowerCount : (swrData?.followerCount || 0);
  const socialPageSlug = swrData?.socialPageSlug || null;

  // Keep deep-route personalization private to this browser and report only a
  // route-family event. No coordinates, address, or user identity are stored.
  useEffect(function () {
    if (!venue || !id || trackedVenueRef.current === String(id)) return;
    trackedVenueRef.current = String(id);
    var href = '/hub/venues/' + encodeURIComponent(String(id));
    rememberPokerPlace({
      href: href,
      title: venue.name,
      subtitle: [venue.city, venue.state].filter(Boolean).join(', '),
      kind: 'venue',
    });
    const offlinePayload = {
      id: venue.id,
      slug: venue.slug || null,
      name: venue.name,
      city: venue.city,
      state: venue.state,
      address: venue.address,
      phone: venue.phone,
      website: venue.website || null,
      venue_type: venue.venue_type || null,
      timezone: venue.timezone || null,
      latitude: venue.latitude ?? null,
      longitude: venue.longitude ?? null,
      hours: venue.hours || null,
      hours_weekday: venue.hours_weekday,
      hours_weekend: venue.hours_weekend,
      poker_tables: venue.poker_tables ?? null,
      games_offered: venue.games_offered || [],
      stakes_cash: venue.stakes_cash || [],
      commander_enabled: venue.commander_enabled === true,
      commander_venue_id: venue.commander_venue_id || null,
      daily_tournaments: venue.daily_tournaments || [],
    };
    const cacheKeys = new Set([
      'venue:' + String(venue.id || id),
      ...(venue.slug ? ['venue:' + String(venue.slug)] : []),
      ...(routeId ? ['venue:' + String(routeId)] : []),
    ]);
    cacheKeys.forEach(function (cacheKey) {
      writePnmOfflineCache(cacheKey, offlinePayload);
    });
    capturePokerNearMeEvent('deep_route_viewed', {
      route_family: 'venue',
      venue_type: venue.venue_type || 'unknown',
    });
  }, [id, venue]);

  // Fetch live games
  var fetchLiveGames = async function () {
    try {
      var res = await fetch('/api/poker/live-games?venue_id=' + id);
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      var json = await res.json();
      if (json.success) {
        var games = json.games || json.data || [];
        setLiveGames(Array.isArray(games) ? games : []);
      }
    } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
  };

  useEffect(function () {
    if (!id) return;
    fetchLiveGames();
  }, [id]);

  // Fetch Bravo live table data (scraped real-time from Bravo Poker Live)
  useEffect(function () {
    if (!venue || !venue.name) return;
    var cancelled = false;
    var controller = new AbortController();
    setBravoLiveLoading(true);
    (async function loadVenueActivity() {
      try {
        // Prefer a source identity key, then use the shared deterministic core
        // matcher over a bounded name search. Never accept "the first" fuzzy
        // result: generic names can describe multiple independent rooms.
        var exactSlug = venue.bravo_slug
          || (venue.pokeratlas_slug ? 'pa-' + venue.pokeratlas_slug : null);
        var searchCore = normalizeVenueName(venue.name) || venue.name;
        var urls = [];
        if (exactSlug) {
          urls.push('/api/poker/live-tables?venue=' + encodeURIComponent(exactSlug));
        }
        urls.push('/api/poker/live-tables?search=' + encodeURIComponent(searchCore));

        var matched = null;
        for (var requestUrl of Array.from(new Set(urls))) {
          var response = await fetch(requestUrl, { signal: controller.signal });
          if (!response.ok) continue;
          var json = await response.json();
          matched = findLiveCashGameEntry(venue, buildLiveCashGameIndex(json));
          if (matched) break;
        }
        if (!cancelled) setBravoLiveTables(matched);
      } catch (error) {
        if (!cancelled && error?.name !== 'AbortError') setBravoLiveTables(null);
      } finally {
        if (!cancelled) setBravoLiveLoading(false);
      }
    })();
    return function () {
      cancelled = true;
      controller.abort();
    };
  }, [venue?.id, venue?.name, venue?.bravo_slug, venue?.pokeratlas_slug]);

  const onlineVenueId = isShowingOfflineCache || isNetworkOffline ? null : id;
  const commanderId = venue?.commander_enabled ? onlineVenueId : null;
  const floorRead = useVenueSnapshot(commanderId, 'floor');
  const promoRead = useVenueSnapshot(onlineVenueId, 'promotions');
  const waitlistRead = useVenueSnapshot(commanderId, 'waitlist');
  const fetchCommanderFloor = floorRead.refresh;
  const refreshWaitlist = waitlistRead.refresh;
  const waitlistData = waitlistRead.value || [];
  const commanderFloorLoading = floorRead.loading;
  const roomPromotionsUnavailable = floorRead.failed || floorRead.value?.promotions_unavailable === true;
  const publicPromotionsUnavailable = promoRead.failed || promoRead.partial;
  const floorUnavailable = !commanderId || floorRead.failed || (!floorRead.loading && !floorRead.value?.live_summary);
  useEffect(() => {
    if (floorUnavailable) setWaitlistSelection(null);
  }, [floorUnavailable]);
  const commanderFloor = useMemo(() => {
    const d = floorRead.value;
    if (!d) return null;
    return {
      games: d.live_games,
      waitlists: d.waitlists || [],
      summary: d.live_summary || null,
      high_hands: d.high_hands || [],
      active_tournaments: d.active_tournaments || [],
      upcoming_tournaments: d.upcoming_tournaments || [],
      promotions: d.promotions || [],
      club_logo_url: d.club_logo_url || d.venue?.logo_url || null,
      room_open: d.room_open === true,
      source: 'commander',
      venue_id: d.venue.id,
      checkins_24h: d.checkins_24h || 0,
    };
  }, [floorRead.value]);
  const promotions = useMemo(() => venuePromotions(promoRead.value, commanderFloor?.promotions, venue?.commander_enabled),
    [promoRead.value, commanderFloor, venue?.commander_enabled]);

  useEffect(() => {
    if (!id || !venue?.commander_enabled) return;
    if (isShowingOfflineCache || isNetworkOffline) return;
    const whenVisible = () => { if (!document.hidden) refreshWaitlist(); };
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      refreshWaitlist();
    }, 30000);
    document.addEventListener('visibilitychange', whenVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', whenVisible);
    };
  }, [id, venue?.commander_enabled, isShowingOfflineCache, isNetworkOffline, refreshWaitlist]);

  // Fetch check-ins
  var fetchCheckins = async function () {
    try {
      var res = await fetch('/api/poker/checkins?venue_id=' + id);
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      var json = await res.json();
      if (json.success) {
        var data = json.checkins || json.data || [];
        data = Array.isArray(data) ? data : [];
        setCheckins(data);
        setCheckinCount(json.count || data.length);
        var authUserForCheck = getAuthUser();
        var authUid = (authUserForCheck && authUserForCheck.id) ? authUserForCheck.id : null;
        var anonUid = getAnonymousUserId();
        var fourHoursAgo = new Date(Date.now() - 4 * 60 * 60 * 1000);
        var recent = data.find(function (c) {
          return (c.user_id === authUid || c.user_id === anonUid) && new Date(c.created_at) > fourHoursAgo;
        });
        if (recent) setHasCheckedIn(true);
      }
    } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
  };

  useEffect(function () {
    if (!id) return;
    fetchCheckins();
    // Fetch who's here
    var whUrl = '/api/poker/checkins/whos-here?venue_id=' + id;
    var authUser = getAuthUser();
    var headers = {};
    if (authUser) {
      try {
        var _primaryAuth = JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}');
        var _token = _primaryAuth?.access_token || null;
        if (!_token) {
          var sbKeys = Object.keys(localStorage || {}).filter(function(k) { return k.startsWith('sb-') && k.endsWith('-auth-token'); });
          if (sbKeys.length > 0) _token = JSON.parse(localStorage.getItem(sbKeys[0]) || '{}')?.access_token || null;
        }
        if (_token) headers['Authorization'] = 'Bearer ' + _token;
      } catch (_e) { console.warn('[App] Handled exception:', _e?.message || _e); }
    }
    // Who's Here needs a session: the route answers 401 without one. This
    // used to run for everybody, so every signed-out visit to a venue page
    // spent a round trip on a call that could only fail, and printed two
    // console errors doing it. Venue pages are the largest route family on
    // the site (478 of them) and most of their traffic is signed out.
    if (!authUser) { setWhosHere({ total: 0, people: [], friends: [] }); return; }
    fetch(whUrl, { headers: headers })
      .then(function(r) { return r.json(); })
      .then(function(j) { if (j.success) setWhosHere({ total: j.total || 0, people: j.people || [], friends: j.friends || [] }); })
      .catch(function() { /* silent */ });
  }, [id]);

  // Fetch venue enhancement data (leaderboard, activity)
  useEffect(function () {
    if (!id || !lowerNear) return;
    // Leaderboard
    fetch('/api/poker/checkins/leaderboard?venue_id=' + id + '&period=month')
      .then(function(r) { return r.json(); })
      .then(function(j) { if (j.success && j.leaders) setVenueLeaderboard(j.leaders); })
      .catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
    // 7-day activity
    fetch('/api/poker/checkins/activity?venue_id=' + id)
      .then(function(r) { return r.json(); })
      .then(function(j) { if (j.success) setVenueActivity({ days: j.days || [], maxCount: j.maxCount || 1 }); })
      .catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
  }, [id, lowerNear]);

  // Fetch reviews
  var fetchReviews = async function () {
    try {
      var res = await fetch('/api/poker/reviews?venue_id=' + id);
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      var json = await res.json();
      if (json.success) {
        var reviewData = json.reviews || json.data || [];
        reviewData = Array.isArray(reviewData) ? reviewData : [];
        setReviews(reviewData);
        setTotalReviews(json.total_reviews || json.total || reviewData.length);
        setAvgRating(json.avg_rating || (reviewData.length > 0
          ? reviewData.reduce(function (sum, r) { return sum + (r.rating || 0); }, 0) / reviewData.length
          : 0));
      }
    } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
  };

  useEffect(function () {
    if (!id) return;
    fetchReviews();
  }, [id]);

  // Fetch activity feed
  var fetchActivities = async function () {
    try {
      var res = await fetch('/api/poker/activity?page_type=venue&page_id=' + id + '&limit=10');
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      var json = await res.json();
      if (json.success) {
        var items = json.activities || json.data || [];
        setActivities(Array.isArray(items) ? items : []);
      }
    } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
  };

  useEffect(function () {
    if (!id || !lowerNear) return;
    fetchActivities();
  }, [id, lowerNear]);

  // The page draws the room it was sent, then reads it again. The second copy is
  // a new object for the same room: only a home game's own content is a reason to
  // read its schedules again.
  var scheduleOwner = venue?.venue_type === 'home_game' ? venue : Boolean(venue);

  var fetchGameSchedule = async function () {
    if (venue?.venue_type === 'home_game') {
      // Each table sits on the days the group actually plays (typical_day,
      // else its schedule summary). Filing them all under today's weekday
      // badged every table "Today" on every day of the week.
      setGameSchedule(homeGameWeekSchedule(venue));
      return;
    }
    
    setScheduleLoading(true);
    setScheduleReadError('');
    try {
      var res = await fetch('/api/poker/venue-schedules?venue_id=' + id + '&refresh=1', { cache: 'no-store' });
      var json = await res.json();
      if (!res.ok || json.success !== true) throw new Error(json.error || 'Schedule Could Not Be Read');
      if (json.total_entries > 0) {
        setGameSchedule(json.schedule);
      } else {
        setGameSchedule(null);
      }
    } catch (e) { setScheduleReadError(e?.message || 'Schedule Could Not Be Read'); }
    setScheduleLoading(false);
  };

  useEffect(function () {
    if (!id || !venue) return;
    fetchGameSchedule();
  }, [id, scheduleOwner]);

  // Fetch daily tournaments
  var fetchTournamentSchedule = async function () {
    if (venue?.venue_type === 'home_game') {
      if (venue.settings?.tournaments?.length > 0) {
        var tArr = venue.settings.tournaments.map((t, i) => ({
           id: 'hg-t-' + i,
           day_of_week: venue.typical_day || 'Upcoming',
           start_time: venue.typical_time || 'TBD',
           tournament_name: t.name || 'Tournament',
           buy_in: t.buy_in || 0,
           game_type: t.game_type || '',
           guaranteed: t.guaranteed || 0,
           starting_stack: t.starting_stack || null,
           blind_levels: t.blind_levels || null,
        }));
        setTournamentSchedule(tArr);
      } else {
        setTournamentSchedule([]);
      }
      return;
    }

    setTournamentScheduleLoading(true);
    try {
      var res = await fetch('/api/poker/daily-tournaments?venue_id=' + id + '&day=all&compact=1');
      if (res.ok) {
        var json = await res.json();
        if (json.success && json.tournaments && json.tournaments.length > 0) {
          setTournamentSchedule(json.tournaments);
          setTournamentScheduleCheckedAt(json.lastUpdated || null);
        } else {
          setTournamentSchedule([]);
        }
      }
    } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
    setTournamentScheduleLoading(false);
  };

  useEffect(function () {
    if (!id || !venue) return;
    fetchTournamentSchedule();
  }, [id, scheduleOwner]);

  var SCHEDULE_DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
  var SCHEDULE_DAY_LABELS = { monday: 'Monday', tuesday: 'Tuesday', wednesday: 'Wednesday', thursday: 'Thursday', friday: 'Friday', saturday: 'Saturday', sunday: 'Sunday' };
  // Today in the venue's own time zone, so a late-evening viewer two zones
  // away is not shown the next day's games as today's.
  var todayScheduleKey = weekdayKeyInZone(new Date(), resolveVenueTimeZone(venue));

  // Fetch nearby venues (once we have venue lat/lng)
  var nearbyPoint = venue && !locationConflict ? toLeafletLatLng(venue.latitude, venue.longitude) : null;
  var nearbyKey = nearbyPoint ? nearbyPoint.join(',') : '';
  useEffect(function () {
    if (!nearbyKey) return;
    var coords = nearbyKey.split(',');
    fetch('/api/poker/venues?lat=' + coords[0] + '&lng=' + coords[1] + '&radius=80&limit=6')
      .then(function (r) { return r.json(); })
      .then(function (json) {
        if (json.success) {
          var all = json.data || [];
          // Exclude current venue and take top 5
          var nearby = all.filter(function (v) { return String(v.id) !== String(id); }).slice(0, 5);
          setNearbyVenues(nearby);
        }
      })
      .catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
  }, [nearbyKey, id]);

  // Fetch related series: the running and upcoming series at THIS room.
  // The page used to ask /api/poker/series for its default list, which is
  // the 70 earliest-starting series of all time, and then kept the ones here
  // that had not finished. All 70 were long over, so the block never showed
  // anything. The API now scopes to the room (seriesBelongsToVenue, the
  // same name rule this page used) over the current-and-upcoming window,
  // anchored to the Central calendar day rather than the UTC one.
  useEffect(function () {
    if (!venue || !/^\d+$/.test(String(venue.id || ''))) return;
    var cancelled = false;
    fetchPokerSeriesJson('/api/poker/series?upcoming=true&limit=5&venue_id=' + encodeURIComponent(String(venue.id)))
      .then(function (json) {
        if (cancelled || !json || !json.success) return;
        var rows = Array.isArray(json.data) ? json.data : [];
        setRelatedSeries(rows.slice(0, 5));
      })
      .catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
    return function () { cancelled = true; };
  }, [venue]);

  // Handle ?action= and ?tab= query parameters from external navigation
  useEffect(function () {
    if ((!action && !tab) || loading) return;
    var sectionId = null;
    if (action === 'checkin') {
      sectionId = 'checkins-section';
      setShowCheckinForm(true);
    } else if (action === 'review') {
      sectionId = 'reviews-section';
      setShowReviewForm(true);
      setReviewOpenRequest(function (n) { return n + 1; });
      setQuietWidgets(function (prev) { return prev && prev.reviews ? { ...prev, reviews: null } : prev; });
    } else if (tab === 'tournaments') {
      sectionId = 'tournaments-section';
    }
    
    if (sectionId) {
      setTimeout(function () {
        var el = document.getElementById(sectionId);
        if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 300);
    }
  }, [action, tab, loading]);

  // Load the same pinned Leaflet runtime used by every other Poker Near Me
  // map. Waiting for an unrelated route to populate window.L left direct
  // venue-profile loads with an empty map forever.
  useEffect(function () {
    if (typeof window === 'undefined' || !mapNear) return undefined;
    var cancelled = false;
    setMapReady(false);
    setMapError('');
    loadPokerMapRuntime()
      .then(function () {
        if (!cancelled) setMapReady(true);
      })
      .catch(function (error) {
        console.warn('Venue map runtime failed to load:', error);
        if (!cancelled) setMapError('The map engine could not be loaded. Directions remain available.');
      });
    return function () { cancelled = true; };
  }, [mapLoadAttempt, mapNear]);

  // Initialize venue map once Leaflet is ready and venue loaded
  useEffect(function () {
    var coords = venue && !locationConflict ? toLeafletLatLng(venue.latitude, venue.longitude) : null;
    if (!mapReady || !coords) return;
    if (!mapContainerRef.current) return;
    if (mapInstanceRef.current) return;

    var L = window.L;
    var sessionActive = true;
    var session = createPokerMapSession({
      L: L,
      container: mapContainerRef.current,
      tileStyle: 'dark_all',
      attribution: false,
      onTileStatus: ({ status }) => { if (sessionActive) setTileStatus(status); },
      mapOptions: {
        center: coords,
        zoom: 15,
        scrollWheelZoom: false,
      },
    });
    var map = session.map;
    mapSessionRef.current = session;

    var venueMarker = L.marker(coords, {
      icon: createPokerVenueIcon(L, venue),
      keyboard: true,
      title: venue.name || 'Poker venue',
      alt: `${venue.name || 'Poker venue'} location marker`,
    }).addTo(map).bindPopup(buildPokerVenueLocationPopupHtml(venue), {
      className: 'pnm-popup',
      maxWidth: 300,
      closeButton: true,
    });
    var venueMarkerElement = venueMarker.getElement && venueMarker.getElement();
    if (venueMarkerElement) {
      venueMarkerElement.setAttribute(
        'aria-label',
        `${venue.name || 'Poker venue'} location. Press Enter to show map details.`
      );
    }
    mapInstanceRef.current = map;

    return function () {
      sessionActive = false;
      mapSessionRef.current?.destroy();
      mapSessionRef.current = null;
      mapInstanceRef.current = null;
    };
  }, [mapReady, venue, locationConflict]);
  // Realtime subscription — live updates
  useEffect(() => {
    if (!id) return;
    const _ch = supabase
      .channel(`venue-pub:${id}`)
      // NOTE: a binding on public.tables filtered by venue_id used to live
      // here. public.tables keys off club_id and has no venue_id column, so
      // Realtime rejected the filter at subscribe time and put the WHOLE
      // channel into CHANNEL_ERROR — taking the venue_checkins binding below
      // (Who's Here, leaderboard, activity, popular hours) down with it. Its
      // handler was a console warning and nothing else, so it is gone.
      .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'venue_checkins', filter: `venue_id=eq.${id}` }, () => {
        // Refresh check-in list, Who's Here, and enhancement data when someone new checks in
        fetchCheckins();
        // Same rule as the mount effect: a signed-out viewer watching this
        // page when somebody checks in would otherwise fire the authenticated
        // route and collect a 401 for it.
        var rtTok = typeof getAccessToken === 'function' ? getAccessToken() : null;
        if (rtTok) {
          if (getAuthUser()) {
            fetch('/api/poker/checkins/whos-here?venue_id=' + encodeURIComponent(id), {
              headers: { Authorization: 'Bearer ' + rtTok },
            })
              .then(function(r) { return r.ok ? r.json() : null; })
              .then(function(j) { if (j && j.success) setWhosHere({ total: j.total || 0, people: j.people || [], friends: j.friends || [] }); })
              .catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
          }
        }
        // Delayed refresh — let DB write settle
        setTimeout(function () {
          fetch('/api/poker/checkins/leaderboard?venue_id=' + id + '&period=month')
            .then(function(r) { return r.json(); })
            .then(function(j) { if (j.success && j.leaders) setVenueLeaderboard(j.leaders); })
            .catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
          fetch('/api/poker/checkins/activity?venue_id=' + id)
            .then(function(r) { return r.json(); })
            .then(function(j) { if (j.success) setVenueActivity({ days: j.days || [], maxCount: j.maxCount || 1 }); })
            .catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
        }, 500);
      })
      .subscribe();
    return () => { supabase.removeChannel(_ch); };
  }, [id]);

  // Handlers
  const handleSaveVenue = async () => {
    const venueId = String(id);
    const newState = !isSaved;
    setIsSaved(newState); // Optimistic UI

    try {
      // Sync to Native EventBus and localStorage
      const spFavoritesStr = localStorage.getItem('sp-favorites') || '{}';
      const spFavs = JSON.parse(spFavoritesStr);
      if (newState) {
        spFavs['venue-' + venueId] = Date.now();
        try { busEmit.venueSaved(venueId, venue?.name); } catch (e) { console.warn('[App] Handled exception:', e); }
      } else {
        delete spFavs['venue-' + venueId];
        try { busEmit.venueUnsaved(venueId); } catch (e) { console.warn('[App] Handled exception:', e); }
      }
      localStorage.setItem('sp-favorites', JSON.stringify(spFavs));
      // Cross-tab trigger native event (for the current tab, EventBus handles it, but just in case, emit a full StorageEvent)
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new StorageEvent('storage', {
          key: 'sp-favorites',
          newValue: JSON.stringify(spFavs)
        }));
      }

      // Sync to Supabase
      const authUser = getAuthUser();
      const uId = (authUser && authUser.id) ? authUser.id : getAnonymousUserId();
      if (newState) {
        trackPnmAttribution('room_saved', { surface: 'venue-page', venueId });
        await addVenueFavorite(uId, venueId, {
          name: venue?.name,
          address: venue?.address,
          city: venue?.city,
          state: venue?.state
        });
      } else {
        await removeVenueFavorite(uId, venueId);
      }
    } catch (err) {
      console.warn('Failed to save venue:', err);
      // Rollback optimistic UI
      setIsSaved(!newState);
      try {
        const spFavs = JSON.parse(localStorage.getItem('sp-favorites') || '{}');
        if (!newState) { spFavs['venue-' + venueId] = Date.now(); } else { delete spFavs['venue-' + venueId]; }
        localStorage.setItem('sp-favorites', JSON.stringify(spFavs));
      } catch (e) { console.warn('[App] Handled exception:', e); }
    }
  };

  var handleFollow = function () {
    var venueId = String(id);
    var newState = !isFollowed;
    setIsFollowed(newState);
    setFollowerCount(function (prev) { return newState ? prev + 1 : Math.max(0, prev - 1); });

    // Persist follow state to localStorage for instant load next visit
    try {
      var followed = JSON.parse(localStorage.getItem('followed-venues') || '[]');
      if (newState) {
        if (!followed.includes(venueId)) followed.push(venueId);
      } else {
        followed = followed.filter(function (v) { return v !== venueId; });
      }
      localStorage.setItem('followed-venues', JSON.stringify(followed));
    } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }

    // Require auth for server-side follow — anonymous users only get localStorage follows
    var fetchHeaders = { 'Content-Type': 'application/json' };
    var hasToken = false;
    try {
      var _pa = JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}');
      var _ft = _pa?.access_token || null;
      if (!_ft) {
        var sbKeys = Object.keys(localStorage || {}).filter(function (k) { return k.startsWith('sb-') && k.endsWith('-auth-token'); });
        if (sbKeys.length > 0) _ft = JSON.parse(localStorage.getItem(sbKeys[0]) || '{}')?.access_token || null;
      }
      if (_ft) { fetchHeaders['Authorization'] = 'Bearer ' + _ft; hasToken = true; }
    } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }

    if (!hasToken) {
      if (newState === true) {
        var venueName = (venue && venue.name) ? String(venue.name).trim() : 'This Poker Room';
        var venuePath = '/hub/venues/' + venueId;
        try {
          var venueFollowSpot = {
            id: ('venue-follow-' + venueId).slice(0, 80),
            kind: 'venue-follow',
            toolSlug: 'venue-follow',
            toolName: 'Followed Poker Room',
            label: venueName,
            summaryText: venueName.slice(0, 320),
            path: venuePath,
            url: venuePath,
            savedAt: new Date().toISOString(),
          };
          var rawSavedSpots = window.localStorage?.getItem('sp_saved_spots_v1');
          var parsedSavedSpots = rawSavedSpots ? JSON.parse(rawSavedSpots) : [];
          var existingSavedSpots = Array.isArray(parsedSavedSpots) ? parsedSavedSpots : [];
          var nextSavedSpots = [
            venueFollowSpot,
            ...existingSavedSpots.filter(function (item) { return item && item.id !== venueFollowSpot.id; }),
          ].slice(0, 25);
          window.localStorage?.setItem('sp_saved_spots_v1', JSON.stringify(nextSavedSpots));
        } catch (_) {
          /* ignore storage restrictions */
        }
        trackSeoFunnelEvent('seo_venue_follow_signup_click', {
          venueId: venueId,
          venueName: venueName,
        });
        try {
          window.dispatchEvent(
            new CustomEvent('sp:peak-utility-pwa', {
              detail: { unlockKey: 'venue-follow' },
            }),
          );
        } catch (_) {
          /* non-blocking */
        }
        openQuickSignup({
          unlockKey: 'venue-follow',
          eyebrow: 'Free Poker Room Alerts',
          title: 'Save Your Followed Room & Get Live Waitlist Alerts',
          subtitle: 'Create Your Free Smarter.Poker Account In 10 Seconds To Sync Followed Rooms, Live Schedules, And Claim 500 Free Diamonds On Phone Verify.',
          source: 'venue-follow-button',
          redirectPath: venuePath,
          benefits: [
            'Free Account, No Card Needed',
            'Sync Followed Poker Rooms & Live Tournament Schedules',
            '500 Free Diamonds On Phone Verify, Or $1 VIP With 500 Diamonds + 25 Chips',
          ],
        });
      }
      return;
    }

    var prevFollowed = isFollowed;
    var prevCount = followerCount;
    fetch('/api/poker/follow', {
      method: 'POST',
      headers: fetchHeaders,
      body: JSON.stringify({
        page_type: 'venue',
        page_id: venueId,
        action: newState ? 'follow' : 'unfollow',
      }),
    })
    .then(function (r) { return r.json(); })
    .then(function (data) {
      if (!data.success && data.error !== undefined) {
        // API rejected — rollback UI and localStorage
        setIsFollowed(prevFollowed);
        setFollowerCount(prevCount);
        try {
          var rl = JSON.parse(localStorage.getItem('followed-venues') || '[]');
          var rolled = prevFollowed ? (rl.includes(venueId) ? rl : [...rl, venueId]) : rl.filter(function (v) { return v !== venueId; });
          localStorage.setItem('followed-venues', JSON.stringify(rolled));
        } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
      }
    })
    .catch(function () {
      // Network error — rollback
      setIsFollowed(prevFollowed);
      setFollowerCount(prevCount);
    });
  };

  var handleShare = async function () {
    if (!shareUrl) return;
    if (typeof navigator.share === 'function') {
      try { await navigator.share({ title: venue?.name || 'Poker Room', url: shareUrl }); return; } catch (error) { if (error?.name === 'AbortError') return; }
    }
    try {
      await navigator.clipboard.writeText(shareUrl);
      setManualCopyUrl(null);
    } catch {
      setManualCopyUrl(shareUrl);
      return;
    }
    setCopySuccess(true);
    setTimeout(function () { setCopySuccess(false); }, 2000);
  };

  var handleStakeAlert = function () {
    var venueId = String(id);
    var venueName = (venue && venue.name) ? String(venue.name).trim() : 'This Poker Room';
    var venuePath = '/hub/venues/' + venueId;

    var hasToken = false;
    try {
      var _pa = JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}');
      var _ft = _pa?.access_token || null;
      if (!_ft) {
        var sbKeys = Object.keys(localStorage || {}).filter(function (k) { return k.startsWith('sb-') && k.endsWith('-auth-token'); });
        if (sbKeys.length > 0) _ft = JSON.parse(localStorage.getItem(sbKeys[0]) || '{}')?.access_token || null;
      }
      if (_ft) hasToken = true;
    } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }

    if (!hasToken) {
      try {
        var stakeAlertSpot = {
          id: ('stake-alert-' + venueId).slice(0, 80),
          kind: 'stake-alert',
          toolSlug: 'stake-alert',
          toolName: 'Live Stake Alert',
          label: venueName + ' Live Stakes',
          summaryText: (venueName + ' Live Stakes').slice(0, 320),
          path: venuePath,
          url: venuePath,
          savedAt: new Date().toISOString(),
        };
        var rawSavedSpots = window.localStorage?.getItem('sp_saved_spots_v1');
        var parsedSavedSpots = rawSavedSpots ? JSON.parse(rawSavedSpots) : [];
        var existingSavedSpots = Array.isArray(parsedSavedSpots) ? parsedSavedSpots : [];
        var nextSavedSpots = [
          stakeAlertSpot,
          ...existingSavedSpots.filter(function (item) { return item && item.id !== stakeAlertSpot.id; }),
        ].slice(0, 25);
        window.localStorage?.setItem('sp_saved_spots_v1', JSON.stringify(nextSavedSpots));
        if (typeof window.dispatchEvent === 'function') {
          window.dispatchEvent(new CustomEvent('sp:saved-spots-updated', { detail: { count: nextSavedSpots.length, id: stakeAlertSpot.id } }));
        }
      } catch (_) {
        /* ignore storage restrictions */
      }
      trackSeoFunnelEvent('seo_venue_follow_signup_click', {
        action: 'stake-alert',
        venueId: venueId,
      });
      try {
        window.dispatchEvent(
          new CustomEvent('sp:peak-utility-pwa', {
            detail: { unlockKey: 'venue-follow' },
          }),
        );
      } catch (_) {
        /* non-blocking */
      }
      openQuickSignup({
        unlockKey: 'venue-follow',
        eyebrow: 'Live Poker Room Alerts',
        title: 'Know When A Game Is On At ' + venueName,
        subtitle: 'Create Your Free Smarter.Poker Account In 10 Seconds To Hear When Players There Confirm A Game Is On, And Claim 500 Free Diamonds On Phone Verify.',
        source: 'venue-stake-alert-button',
        redirectPath: venuePath,
        benefits: [
          'Free Account, No Card Needed',
          'An Alert When Two Players In The Room Confirm A Game',
          '500 Free Diamonds On Phone Verify, Or $1 VIP With 500 Diamonds + 25 Chips',
        ],
      });
      return;
    }

    // Following the room is what gets a player told (gameOnAlerts.mjs), so the two never disagree.
    handleFollow();
  };

  useEffect(() => {
    const fetchFriendState = async () => {
      if (!venue || venue.venue_type !== 'home_game' || !venue.owner_id) return;
      try {
        const u = getAuthUser();
        const tk = localStorage.getItem('smarter-poker-auth');
        if (!u || !tk) return;
        // 2026-08-12: this called /api/social/friends, which has never
        // existed — the friend button on every venue page was permanently
        // dead (the response was discarded by the !res.ok guard, so it
        // failed silently). Repointed at the real /api/friends route, which
        // requires auth and now supports action=status.
        const auth = JSON.parse(tk);
        const res = await fetch(
          `/api/friends?action=status&targetUserId=${encodeURIComponent(venue.owner_id)}`,
          { headers: { Authorization: `Bearer ${auth.access_token}` } }
        );
        if (!res.ok) return;
        const data = await res.json();
        const status = data?.data?.status || 'none';
        const isF = status === 'friends';
        const isP = status === 'pending_outgoing' || status === 'pending_incoming';
        if (isF) setFriendState('friends');
        else if (isP) setFriendState('pending');
        else setFriendState('none');
      } catch (err) { console.warn('[App] Handled exception:', err?.message || err); }
    };
    fetchFriendState();
  }, [venue]);

  const handleAddFriend = async () => {
    if (!venue || !venue.owner_id) return;
    try {
      const u = getAuthUser();
      const authRaw = localStorage.getItem('smarter-poker-auth');
      if (!u || !authRaw) {
        setFriendNotice('Sign in to send a friend request to this host.');
        return;
      }
      setFriendNotice('');
      setFriendBusy(true);
      const auth = JSON.parse(authRaw);
      // 2026-08-12: was POSTing to the non-existent /api/social/friends with
      // {action, targetUserId}. The real route is /api/friends and its
      // contract is {friend_id} — sending the old body shape would have
      // 400'd even once the URL was corrected.
      const res = await fetch('/api/friends', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${auth.access_token}`
        },
        body: JSON.stringify({ friend_id: venue.owner_id })
      });
      if (res.ok) {
        setFriendState('pending');
        setFriendNotice('Friend request sent.');
      } else {
        setFriendNotice('The friend request could not be sent. You may already be connected.');
      }
    } catch (err) {
      console.warn('[App] Handled exception:', err?.message || err);
      setFriendNotice('The friend request could not be sent. Try again shortly.');
    }
    setFriendBusy(false);
  };

  var handleReportGame = async function (e) {
    e.preventDefault();
    if (!reportForm.stakes.trim()) return;
    var reportToken = getAccessToken();
    if (!reportToken) {
      setReportError('Sign In To Report A Live Game.');
      openQuickSignup({ source: 'venue_report_game' });
      return;
    }
    setReportSubmitting(true);
    setReportError('');
    try {
      var res = await fetch('/api/poker/live-games', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + reportToken,
        },
        body: JSON.stringify({
          venue_id: id,
          game_type: reportForm.game_type,
          stakes: reportForm.stakes,
          table_count: parseInt(reportForm.table_count) || 1,
          wait_time: reportForm.wait_time ? parseInt(reportForm.wait_time) : null,
          notes: reportForm.notes || null,
        }),
      });
      var json = null;
      try { json = await res.json(); } catch (_parseErr) { json = null; }
      if (res.status === 401) {
        setReportError('Please Sign In Again To Report A Live Game.');
        openQuickSignup({ source: 'venue_report_game' });
        return;
      }
      if (!res.ok) throw new Error((json && json.error) || `Request failed (${res.status})`);
      if (json && json.success) {
        setShowReportGame(false);
        setReportError('');
        setReportForm({ game_type: 'NL Holdem', stakes: '', table_count: 1, wait_time: '', notes: '' });
        trackPnmAttribution('tables_reported', { surface: 'venue-page', venueId: id });
        await fetchLiveGames();
      } else {
        setReportError(json?.error || 'That Game Could Not Be Reported. Please Try Again.');
      }
    } catch (err) {
      console.warn('[App] Handled exception:', err?.message || err);
      setReportError(err?.message || 'That Game Could Not Be Reported. Please Try Again.');
    }
    finally { setReportSubmitting(false); }
  };

  var handleCheckin = async function (e) {
    e.preventDefault();
    setCheckinSubmitting(true);
    setCheckinError('');
    // Optimistic UI — show checked-in immediately
    setHasCheckedIn(true);
    setCheckinConfirm(true);
    setShowCheckinForm(false);
    try {
      // Prefer authenticated user ID for streak/profile/friend matching
      var authUser = getAuthUser();
      var userId = (authUser && authUser.id) ? authUser.id : getAnonymousUserId();
      var displayName = checkinName.trim() || (authUser && (authUser.user_metadata?.display_name || authUser.user_metadata?.username || authUser.user_metadata?.poker_alias)) || 'Anonymous';

      // Build headers with JWT auth
      var fetchHeaders = { 'Content-Type': 'application/json' };
      try {
        var _ci_auth = JSON.parse(localStorage.getItem('smarter-poker-auth') || '{}');
        var _ci_tok = _ci_auth?.access_token || null;
        if (!_ci_tok) {
          var sbKeys = Object.keys(localStorage || {}).filter(function(k) { return k.startsWith('sb-') && k.endsWith('-auth-token'); });
          if (sbKeys.length > 0) _ci_tok = JSON.parse(localStorage.getItem(sbKeys[0]) || '{}')?.access_token || null;
        }
        if (_ci_tok) fetchHeaders['Authorization'] = 'Bearer ' + _ci_tok;
      } catch (_e) { console.warn('[App] Handled exception:', _e?.message || _e); }

      var res = await fetch('/api/poker/checkins', {
        method: 'POST',
        headers: fetchHeaders,
        body: JSON.stringify({
          venue_id: id,
          user_id: userId,
          user_name: displayName,
          message: checkinMessage.trim() || null,
          share_post: checkinShare,
        }),
      });

      // Register geofence visit for verified review eligibility.
      //
      // /api/venues/checkin rejects a coordinate-less body with 400
      // LOCATION_REQUIRED whenever the venue has lat/lng on file, so the row
      // that gates the verified-review reward was never written. Ask the
      // browser for a position first and pass it through; if it is denied or
      // the call fails, say so instead of swallowing it.
      var geoNote = '';
      try {
        var _ci_coords = await new Promise(function (resolve) {
          if (typeof navigator === 'undefined' || !navigator.geolocation) { resolve(null); return; }
          navigator.geolocation.getCurrentPosition(
            function (position) { resolve({ lat: position.coords.latitude, lng: position.coords.longitude }); },
            function () { resolve(null); },
            { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 }
          );
        });
        var geoBody = _ci_coords
          ? { venue_id: id, lat: _ci_coords.lat, lng: _ci_coords.lng }
          : { venue_id: id };
        var geoRes = await fetch('/api/venues/checkin', {
          method: 'POST',
          headers: fetchHeaders,
          body: JSON.stringify(geoBody),
        });
        if (!geoRes.ok) {
          var geoJson = null;
          try { geoJson = await geoRes.json(); } catch (_e3) { geoJson = null; }
          geoNote = (geoJson && geoJson.error) || ('Location visit could not be recorded (' + geoRes.status + ').');
        }
      } catch (_e) {
        console.warn('[App] Handled exception:', _e?.message || _e);
        geoNote = 'Location visit could not be recorded.';
      }

      if (!res.ok) {
        var errBody = null;
        try { errBody = await res.json(); } catch (_e2) { console.warn('[App] Handled exception:', _e2?.message || _e2); }
        throw new Error((errBody && errBody.error) || 'Check-in failed (' + res.status + ')');
      }
      var json = await res.json();
      if (json.success) {
        trackPnmAttribution('checkin_done', { surface: 'venue-page', venueId: id });
        setJustCheckedIn(true);
        setCheckinMessage('');
        setCheckinName('');
        // The public check-in landed; only the location-verified visit (which
        // unlocks verified reviews) may have failed. Say which.
        setCheckinError(geoNote ? ('Checked in. ' + geoNote + ' Verified review rewards require location access.') : '');
        await fetchCheckins();
        // Refresh Who's Here indicator (requires Bearer auth token)
        if (fetchHeaders['Authorization']) {
          fetch('/api/poker/checkins/whos-here?venue_id=' + encodeURIComponent(id), {
            headers: { Authorization: fetchHeaders['Authorization'] },
          })
            .then(function(r) { return r.ok ? r.json() : null; })
            .then(function(j) { if (j && j.success) setWhosHere({ total: j.total || 0, people: j.people || [], friends: j.friends || [] }); })
            .catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
        }
        try { busEmit.venueCheckinCreated(id, venue?.name || '', userId); } catch (_e) { console.warn('[App] Handled exception:', _e?.message || _e); }
        // Refresh enhancement data (leaderboard, activity) after check-in
        setTimeout(function () {
          fetch('/api/poker/checkins/leaderboard?venue_id=' + id + '&period=month')
            .then(function(r) { return r.json(); })
            .then(function(j) { if (j.success && j.leaders) setVenueLeaderboard(j.leaders); })
            .catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
          fetch('/api/poker/checkins/activity?venue_id=' + id)
            .then(function(r) { return r.json(); })
            .then(function(j) { if (j.success) setVenueActivity({ days: j.days || [], maxCount: j.maxCount || 1 }); })
            .catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
        }, 500);
        setTimeout(function () { setCheckinConfirm(false); }, 20000);
      } else {
        throw new Error(json.error || 'Check-in failed');
      }
    } catch (err) {
      console.warn('[App] Handled exception:', err?.message || err);
      // Roll back optimistic checked-in state so failed check-ins are never shown as succeeded
      setHasCheckedIn(false);
      setCheckinConfirm(false);
      setCheckinError(err?.message || 'Check-In Failed');
    } finally {
      setCheckinSubmitting(false);
    }
  };

  var handlePostActivity = async function (e) {
    e.preventDefault();
    if (!postContent.trim()) return;
    var postToken = getAccessToken();
    if (!postToken) {
      openQuickSignup({ source: 'venue_post_activity' });
      return;
    }
    setPostSubmitting(true);
    try {
      var res = await fetch('/api/poker/activity', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': 'Bearer ' + postToken,
        },
        body: JSON.stringify({
          page_type: 'venue',
          page_id: id,
          activity_type: 'update',
          content: postContent.trim(),
        }),
      });
      var json = null;
      try { json = await res.json(); } catch (_parseErr) { json = null; }
      if (!res.ok) throw new Error((json && json.error) || `Request failed (${res.status})`);
      if (json && json.success) {
        setShowPostForm(false);
        setPostContent('');
        await fetchActivities();
      }
    } catch (err) {
      console.warn('[App] Handled exception:', err?.message || err);
    }
    finally { setPostSubmitting(false); }
  };

  var openNativeMaps = function (mode) {
    if (!venue || locationConflict) return;
    if (mode === 'directions') {
      rememberHeading(venue);
      trackPnmAttribution('directions_click', { surface: 'venue-page', venueId: venue.id, target: 'maps' });
    }
    if (mode === 'directions' && venue.latitude && venue.longitude) {
      openNativeMapsUtil({ address: buildVenueAddress(venue), lat: parseFloat(venue.latitude), lng: parseFloat(venue.longitude), mode: 'directions' });
    } else {
      openNativeMapsUtil({ address: buildVenueAddress(venue), mode: 'search' });
    }
  };

  // Group daily tournament schedules by day
  var getGroupedSchedules = function () {
    if (!venue || !venue.daily_tournaments || !venue.daily_tournaments.length) return null;
    var allSchedules = [];
    venue.daily_tournaments.forEach(function (dt) {
      if (dt.schedules && dt.schedules.length) {
        dt.schedules.forEach(function (s) {
          allSchedules.push(Object.assign({}, s, { source_url: dt.source_url }));
        });
      }
    });
    if (!allSchedules.length) return null;
    return roomScheduleGroups(allSchedules, tournamentSchedule);
  };

  var groupedSchedules = venue ? getGroupedSchedules() : null;
  // Resolved after mount: the schedule is now server-rendered, and the server
  // clock can sit on a different calendar day than the visitor's, which would
  // make the "Today" badge a hydration mismatch. The badge simply appears once
  // the browser clock is known.
  const [scheduleToday, setScheduleToday] = useState(null);
  useEffect(function () {
    setScheduleToday(scheduleVenueToday(resolveVenueTimeZone(venue), new Date()));
  }, [venue?.timezone, venue?.state]);

  // Compute rating distribution
  var getRatingDistribution = function () {
    var dist = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    reviews.forEach(function (r) {
      var star = Math.round(r.rating || 0);
      if (star >= 1 && star <= 5) dist[star]++;
    });
    return dist;
  };
  var ratingDistribution = reviews.length > 0 ? getRatingDistribution() : null;

  var getWaitTimeColor = function (waitTime) {
    if (waitTime === null || waitTime === undefined) return '#94a3b8';
    if (waitTime <= 10) return '#7dd3fc';
    if (waitTime <= 30) return '#00D4FF';
    return '#ef4444';
  };

  var getActivityTypeStyle = function (type) {
    var styles = {
      update: { bg: 'rgba(59, 130, 246, 0.12)', border: 'rgba(59, 130, 246, 0.25)', color: '#60a5fa' },
      announcement: { bg: 'rgba(0, 212, 255, 0.12)', border: 'rgba(0, 212, 255, 0.25)', color: '#00D4FF' },
      promotion: { bg: 'rgba(56, 189, 248, 0.12)', border: 'rgba(56, 189, 248, 0.25)', color: '#7dd3fc' },
      result: { bg: 'rgba(56, 189, 248, 0.12)', border: 'rgba(56, 189, 248, 0.25)', color: '#86daff' },
    };
    return styles[type] || styles.update;
  };

  var pageTitle = venue ? venue.name + ' - Poker Venue' : 'Venue Detail';

  // Per-venue SEO, built from the record itself. Server-rendered because the
  // venue is seeded from getServerSideProps.
  // Home games stay noindex: their public SEO surface is /hub/home-games and
  // this route does not apply the privacy filters that page does.
  var isIndexable = !!shareUrl;
  var seo = buildVenueSeo(venue, id || routeId, countSchedules(venue));
  var venueFacts = venueSeoFacts(venue);
  var venueHours = reliableVenueHours(venue);
  const calendar = operatorCalendar(venue);
  var venueZone = resolveVenueTimeZone(venue);
  var openVenueReport = function (field, tournament) {
    setReportTarget({ field: field || 'other', tournament: tournament || null });
  };
  var venueJsonLd = isIndexable
    ? withVenueRoomAndEventFacts(buildVenueJsonLd(venue, seo.canonical, seo.image, {
        ratingValue: totalReviews > 0 ? avgRating : venue?.avg_rating,
        reviewCount: totalReviews > 0 ? totalReviews : venue?.review_count,
      }), venue)
    : null;

  // Which sections have nothing to show right now (see quietWidgets above).
  // A section that is open for input, carries an alert, or has any row of its
  // own is never quiet: its real UI renders where it always has.
  var liveGamesQuiet = liveGames.length === 0 && !showReportGame;
  var checkinsQuiet = checkins.length === 0 && !showCheckinForm && !hasCheckedIn && !checkinConfirm && !checkinError && whosHere.total === 0;
  var activityQuiet = activities.length === 0 && !showPostForm;
  var reviewsQuiet = Boolean(quietWidgets.reviews);
  var popularTimesQuiet = quietWidgets.popularTimes === true;
  var openQuietSection = function (sectionId) {
    setTimeout(function () {
      var el = document.getElementById(sectionId);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 300);
  };
  var [clientAuthUser, setClientAuthUser] = useState(null);
  // Read after the page opens: the server's day is not the room's.
  const [holidayNotice, setHolidayNotice] = useState(null);
  useEffect(function () {
    const today = detectHolidayScheduleWarning(new Date(), resolveVenueTimeZone(venue));
    setHolidayNotice(today ? 'It Is ' + today.holiday + '. Holiday Hours And Games May Differ, So Call The Room First.' : null);
  }, [venue]);
  useEffect(function () {
    setClientAuthUser(getAuthUser());
  }, []);
  var authUserForRole = clientAuthUser;
  var canPostOfficialUpdate = Boolean(
    authUserForRole && (
      authUserForRole.role === 'admin' ||
      authUserForRole.user_metadata?.role === 'admin' ||
      authUserForRole.app_metadata?.role === 'admin'
    )
  );
  var quietRows = [
    liveGamesQuiet && {
      key: 'liveGames', label: 'Live Games', note: 'No Live Game Reports Yet',
      action: { label: 'Report A Game', onClick: function () { setReportError(''); setShowReportGame(true); openQuietSection('live-games-section'); } },
    },
    checkinsQuiet && {
      key: 'checkins', anchor: 'checkins-section', label: 'Check-Ins', note: 'No Check-Ins Yet Today',
      action: { label: 'Check In', onClick: function () { setShowCheckinForm(true); openQuietSection('checkins-section'); } },
    },
    quietWidgets.bestTime === true && {
      key: 'bestTime', label: 'Best Time To Go', note: 'Not Enough Activity Data Yet',
    },
    popularTimesQuiet && {
      key: 'popularTimes', label: 'Popular Times', note: 'Not Enough Check-Ins Yet',
    },
    reviewsQuiet && {
      key: 'reviews', anchor: 'reviews-section', label: 'Player Reviews', note: 'No Reviews Yet',
      action: quietWidgets.reviews && quietWidgets.reviews.canWrite
        ? { label: 'Write A Review', onClick: function () { setReviewOpenRequest(function (n) { return n + 1; }); openQuietSection('reviews-section'); } }
        : null,
    },
    activityQuiet && {
      key: 'activity', label: 'Activity Feed', note: 'No Updates Yet',
      action: canPostOfficialUpdate
        ? { label: 'Post Update', onClick: function () { setShowPostForm(true); openQuietSection('activity-section'); } }
        : null,
    },
  ].filter(Boolean);

  return (
    <>
      {/* A SHARE CARD IS A PROP, NEVER A SIBLING META (2026-09-30).
          This page used to pass its own og: and twitter: tags as children.
          next/head deduplicates meta by `key`, and by name/httpEquiv/charSet/
          itemProp - NOT by `property`. SEOHead keys its tags `og-image`,
          `twitter-card` and so on; this page keyed the same tags `og:image`
          and `twitter:card`. Different keys never collide, so BOTH rendered,
          SEOHead's first because children are emitted after it. Every scraper
          reads the first one.
          Measured on production: all 478 venue pages served two og:image tags
          and the generic site card won every time, so every venue shared the
          same picture. Two twitter:card tags, and two different site names
          (`Smarter.Poker` and `Smarter Poker`) shipped the same way.
          Every tag this page was passing is already emitted by SEOHead from
          these same values, so they are gone and the two that differ are
          props. This is the convention seven other pages already follow, and
          the remedy home-games/[slug].js wrote down after the identical bug
          hit `noindex` in August: pass it as a prop, never as a sibling.
          twitterCard is `summary`, not `summary_large_image`: the mirrored
          art is a wordmark, measured between 154x173 and 371x136, and a wide
          short logo in a 1200x630 banner is mostly empty bars. A summary card
          prints it as a thumbnail beside the name, which is what a logo is
          for. */}
      <SEOHead
        title={(() => {
          const liveCount = Number((venue?.commander_enabled ? commanderFloor?.summary : venue?.live_summary)?.tables_running ?? 0);
          return liveCount > 0 ? `${seo.title} (${liveCount} Tables Live)` : seo.title;
        })()}
        description={(() => {
          const liveSum = venue?.commander_enabled ? commanderFloor?.summary : venue?.live_summary;
          if (!liveSum || !liveSum.tables_running) return seo.description;
          const stakesPreview = (liveSum.games_summary || []).slice(0, 3).map((g) => g.label).join(', ');
          const livePrefix = `Live Now: ${liveSum.tables_running} Tables${stakesPreview ? ` (${stakesPreview})` : ''}. `;
          return (livePrefix + seo.description).slice(0, 300);
        })()}
        canonical={seo.canonical}
        ogImage={seo.shareImage || seo.image || undefined}
        twitterCard={seo.shareImage ? 'summary_large_image' : 'summary'}
        noindex={!isIndexable || !venue}
        geoRegion={seo.geoRegion}
        geoPlacename={seo.geoPlacename}
        geoPosition={seo.geoPosition}
        markdownUrl={venue?.id ? `https://smarter.poker/hub/venues/${venue.id}.md` : undefined}
      />

      {venueJsonLd && (
        <Head>
          <script
            type="application/ld+json"
            // Venue fields are operator/scraper authored. Escape '<' to its
            // unicode form so an injected closing script tag cannot break out.
            dangerouslySetInnerHTML={{
              __html: JSON.stringify(venueJsonLd).replace(/</g, '\\u003c'),
            }}
          />
        </Head>
      )}

      {!isIframeMode && (
        <>
          <SkipToMainLink targetId="main-content" />
          <UniversalHeader
            pageDepth={2}
            onMenuClick={() => setMenuOpen(true)}
            onBackClick={() => {
              router.back();
            }}
          />
          <PokerNearMeFamilyNav />
          <div className="smarterdesign pnm-sd-top">
            <PnmImageHeader route="venues" title="Poker Room" heading="p" />
          </div>
        </>
      )}

      <HamburgerMenu
          isOpen={menuOpen}
          onClose={() => setMenuOpen(false)}
      />

      <main id="main-content" className="venue-page" data-pnm-realism="machined-v2" data-pnm-secondary-foundation="interaction-v1">
        {/* Waiting and failing are states a reader meets, so they are painted
            on the same chassis as the page itself rather than on a bare
            spinner and a red exclamation mark. The live region still
            announces the wait; the console carries the picture. */}
        {loading && !venue && (
          <div className="loading-state" role="status" aria-live="polite">
            <DeepRouteNotice
              eyebrow="Venue Intelligence"
              title="Loading Venue"
              titleId="venue-loading-title"
              pill="Working"
              pillInk="blue"
              crest="locator"
              body="Reading this room's profile, schedules and current player signals."
              links={[
                { href: '/hub/poker-near-me/venues', label: 'All Poker Venues' },
                { href: '/hub/poker-near-me/map', label: 'Live Map' },
              ]}
            />
          </div>
        )}

        {(error || isGone) && !loading && !venue && (
          <div className="error-state">
            {/* `error` is an Error instance — rendering the object itself
                throws. Also gated on !venue: with the server-rendered venue
                seeded into SWR, a failed background revalidation must not
                stack a "not found" banner on top of a populated page. */}
            <DeepRouteNotice
              eyebrow="Venue Intelligence"
              title="Venue Not Found"
              titleId="venue-error-title"
              pill={isGone ? 'Withdrawn' : 'Not Found'}
              pillInk="red"
              crest="locator"
              body={isGone ? 'This venue listing has been permanently withdrawn.' : 'This venue profile could not be opened.'}
              detail={error?.message || 'Explore live poker rooms and daily tournament schedules across the country.'}
              links={[
                { href: '/hub/poker-near-me/venues', label: 'All Poker Venues' },
                { href: '/hub/poker-near-me/in', label: 'Browse By State' },
                { href: '/hub/poker-near-me/map', label: 'Live Map' },
              ]}
            />
          </div>
        )}

        {venue && (
          <>
            {(isShowingOfflineCache || isNetworkOffline) && (
              <VenueOfflineBanner
                cachedAt={offlineFallback?.cachedAt}
                isExpired={Boolean(offlineFallback?.expired)}
                stateCode={venue?.state || null}
                onRetry={function () { if (typeof window !== 'undefined') window.location.reload(); }}
              />
            )}
            {venue.is_active === false && (
              <DeepRouteNotice
                eyebrow="Venue Listing Status"
                title="Confirm Before Visiting"
                titleId="venue-inactive-title"
                pill="Inactive Listing"
                crest="locator"
                body="This venue is not currently listed as active."
                detail="This does not confirm a permanent closure. Contact the venue to confirm its poker room and schedule before making travel plans."
                links={[{ href: '/hub/poker-near-me/venues', label: 'Browse Active Venues' }]}
              />
            )}

            <DeepRouteSignalDeck
              eyebrow="Venue Intelligence"
              title={venue.name}
              description={venue.about || venue.description || venue.tagline || ('Live poker details, schedules, player signals, and room information for ' + venue.name + '.')}
              /* A LOGO IS NOT A ROOM (2026-09-29). The hero is a full bleed
                 photographic stage that crops to fill. A profile photo is
                 the venue's wordmark, and the bundled directory holds 398
                 venues with ZERO cover photos and 191 profile photos, so the
                 hero was almost always a wordmark blown past the stage and
                 cropped: venue 1828 printed "LODGE CARD CLUB" at four times
                 its own size behind the breadcrumbs and the summary, with
                 the logo's own brown band showing through the copy. Only a
                 real photograph goes on the stage; without one the deck
                 falls back to the approved painted venue plate. */
              image={venue.cover_photo_url || null}
              plate={VENUE_HERO_PLATES[venue.venue_type] || null}
              imageAlt={venue.name + ' poker venue'}
              kind="venue"
              collapseDescription
              breadcrumbs={[
                { label: 'Hub', href: '/hub' },
                { label: 'Poker Near Me', href: '/hub/poker-near-me/lobby' },
                ...(venue.state ? [{
                  label: String(venue.state).trim().toUpperCase(),
                  href: `/hub/poker-near-me/in/${encodeURIComponent(String(venue.state).trim().toLowerCase())}`,
                }] : []),
                ...(venue.state && venue.city ? [{
                  label: String(venue.city).trim(),
                  href: `/hub/poker-near-me/in/${encodeURIComponent(String(venue.state).trim().toLowerCase())}/${encodeURIComponent(cityTitleToSlug(venue.city))}`,
                }] : []),
                { label: venue.name },
              ]}
              status={bravoLiveTables?.data_mode === 'live'
                ? ((bravoLiveTables?.games || []).some(function (game) { return (game.tables_running || 0) > 0; })
                  ? 'Running Now'
                  : 'No Live Tables Reported Right Now')
                : bravoLiveTables?.data_mode === 'mixed'
                  ? 'Live And Estimated Activity'
                  : bravoLiveTables?.data_mode === 'estimated'
                    ? cashGameCountLabel({ ...bravoLiveTables, tables_running: venueLiveGameSections(bravoLiveTables).tablesEstimated })
                    : bravoLiveTables?.data_mode === 'catalog'
                      ? 'Games Spread'
                      : 'Poker Room Profile'}
              statusTone={bravoLiveTables?.data_mode === 'live'
                ? 'live'
                : ['mixed', 'estimated'].includes(bravoLiveTables?.data_mode) ? 'modeled' : 'neutral'}
              freshness={bravoLiveTables?.last_updated
                ? { label: 'Updated', dateTime: bravoLiveTables.last_updated }
                : null}
              metrics={[
                { label: 'Location', value: [venue.city, venue.state].filter(Boolean).join(', ') || 'See venue details' },
                { label: 'Room Type', value: String(venue.venue_type || 'Poker room').replace(/_/g, ' ') },
                { label: 'Schedules', value: String(countSchedules(venue)) },
                /* ONE COPY OF EACH FACT (2026-11-28): the player rating is the
                   venue header's PlayerRatingDisplay (stars, count and trust
                   score), so the deck no longer repeats it as a bare number. */
              ]}
              actions={(
                <>
                  <button type="button" className={isSaved ? 'is-active' : ''} onClick={handleSaveVenue}>
                    {isSaved ? 'Saved' : 'Save Venue'}
                  </button>
                  {/^[1-9]\d*$/.test(String(venue.id)) && <PinToHubButton place={roomPlace(venue)} userId={clientAuthUser?.id} starColor="#86daff" />}
                  {!locationConflict && <button type="button" onClick={function () { openNativeMaps('directions'); }}>Get Directions</button>}
                </>
              )}
            />


            {locationConflict && (
              <section className="venue-location-integrity" role="status" aria-label="Venue Location Under Review">
                <span className="venue-location-integrity__signal" aria-hidden="true" />
                <div>
                  <strong>Location Signal Held For Review</strong>
                  <p>This Venue’s Coordinates Do Not Match Its Listed State. Map Placement And Directions Are Paused Until The Source Record Is Verified.</p>
                </div>
              </section>
            )}

            {/* ONE SET OF CRUMBS (2026-09-30). The painted deck above prints
                Hub / Poker Near Me / <venue> as real links, with the same
                aria-label, in the server HTML. A second copy below it was a
                plain 1px rounded rectangle 83px tall at 375 saying exactly
                the same three words, so the trail stays where it is painted
                and the rectangle goes. */}

            {/* Header Section */}
            <PokerNearMePanelShell as="header" className="venue-header" bodyClassName="venue-header__body">
              {/* The venue's logo plate leads the header at full size
                  (scripts/build_venue_logo_plates.py). Without one, the
                  compact identity mark below carries the mirrored logo. */}
              {venuePlateUrl(venue.id) && !venuePlateFailed && (
                <div className="venue-logo-plate" data-plate-tone={venuePlateTone(venue.id)}>
                  <img
                    src={venuePlateUrl(venue.id)}
                    alt={venue.name + ' Logo'}
                    width={640}
                    height={400}
                    fetchPriority="high"
                    decoding="async"
                    onError={function () { setVenuePlateFailed(true); }}
                  />
                </div>
              )}
              <div className="venue-header-top">
                <div className="venue-name-group" style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  {/* Venue Logo */}
                  {!(venuePlateUrl(venue.id) && !venuePlateFailed) && <PokerIdentityMark
                    /* getVenueLogoUrl prefers the mirrored venue-logos bucket copy.
                       Reading profile_photo_url first, as this did, hotlinked the
                       casino's own server even for venues we had already mirrored. */
                    src={roomLogo(getVenueLogoUrl(venue), 256)}
                    name={venue.name}
                    size={56}
                    className="venue-profile-identity"
                  />}
                  <div>
                  <h2 className="venue-name">{venue.name}</h2>
                  <div className="venue-meta">
                    <VenueTypeBadge type={venue.venue_type} />
                    {openStatus?.label && (
                      <span
                        data-testid="venue-open-status-badge"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          padding: '3px 9px',
                          borderRadius: '999px',
                          fontSize: '12px',
                          fontWeight: 700,
                          border: openStatus.state === 'closed' || openStatus.state === 'closing_soon'
                            ? '1px solid rgba(248, 113, 113, 0.45)'
                            : '1px solid rgba(56, 189, 248, 0.45)',
                          background: openStatus.state === 'closed' || openStatus.state === 'closing_soon'
                            ? 'rgba(127, 29, 29, 0.25)'
                            : 'rgba(20, 57, 83, 0.35)',
                          color: openStatus.state === 'closed' || openStatus.state === 'closing_soon'
                            ? '#fca5a5'
                            : '#bae6fd',
                        }}
                      >
                        {openStatus.label}
                      </span>
                    )}
                    {venue.is_featured && (
                      <span className="featured-badge">Featured</span>
                    )}
                    {(venue.is_claimed === true || venueContributionAccess?.is_claimed === true || claimStatus === 'approved') && (
                      <span className="verified-inline-badge">
                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#7dd3fc" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                          <polyline points="20 6 9 17 4 12" />
                        </svg>
                        Claimed By The Room
                      </span>
                    )}
                  </div>
                  </div>
                </div>
              </div>
              {/* City and state are the deck's Location readout and the
                  address is in Quick Facts; the header no longer repeats them. */}
              <div className="venue-trust">
                <span className="trust-text">Player Rating</span>
                <PlayerRatingDisplay avgRating={avgRating} totalReviews={totalReviews} />
              </div>

              {/* AEO Fact Kernel */}
              <div className="venue-aeo-kernel" style={{
                marginTop: '12px',
                padding: '12px 14px',
                background: 'rgba(0, 212, 255, 0.04)',
                border: '1px solid rgba(0, 212, 255, 0.15)',
                borderRadius: 0,
                fontSize: '13px',
                lineHeight: '1.5',
                color: '#cbd5e1'
              }}>
                <strong style={{ color: '#38bdf8', display: 'block', marginBottom: '4px', fontSize: '12px', letterSpacing: '0.5px' }}>
                  Quick Overview
                </strong>
                <p style={{ margin: 0 }}>{buildVenueFactKernel(venue)}</p>
              </div>

              <VenuePersonalStatsBadge venue={venue} />
              <VenueMembershipRewards venueId={venue.id} enabled={venue.commander_enabled === true || Boolean(venue.commander_venue_id)} />
              <VenueActiveLeagues venueId={venue.id} enabled={venue.commander_enabled === true || Boolean(venue.commander_venue_id)} />
              {(() => {
                const activeSeries = detectActiveSeriesConflict(venue.id, relatedSeries, new Date(), venueZone);
                if (!activeSeries) return null;
                return (
                  <div
                    role="status"
                    data-testid="active-series-conflict-banner"
                    style={{
                      margin: '10px 0 14px',
                      padding: '10px 14px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: 'rgba(15, 23, 42, 0.92)',
                      color: '#e0f2fe',
                      fontSize: '13px',
                      fontWeight: 600,
                    }}
                  >
                    {activeSeries.message}
                  </div>
                );
              })()}
              <VenueActivityTrendsChart venueId={venue.id} venueName={venue.name} />

              {/* Action Buttons */}
              <div className="action-buttons">
                {/* Save lives once, in the deck's actions above. */}
                {/* One button. Following a room is how a player is told a game is on; a home
                    game has no such alert, so there it is only Follow. */}
                {venue.venue_type === 'home_game' ? (
                  <button
                    className={'action-btn follow-btn' + (isFollowed ? ' followed' : '')}
                    onClick={handleFollow}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={isFollowed ? '#00D4FF' : 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                      <circle cx="8.5" cy="7" r="4" fill={isFollowed ? '#00D4FF' : 'none'} />
                      {!isFollowed && (
                        <>
                          <line x1="20" y1="8" x2="20" y2="14" />
                          <line x1="23" y1="11" x2="17" y2="11" />
                        </>
                      )}
                    </svg>
                    {isFollowed ? 'Following' : 'Follow'}
                    {followerCount > 0 && <span className="follow-count">{followerCount}</span>}
                  </button>
                ) : (
                  <button
                    type="button"
                    data-testid="venue-stake-alert-btn"
                    className={'action-btn stake-alert-btn' + (isFollowed ? ' active' : '')}
                    onClick={handleStakeAlert}
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke={isFollowed ? '#7dd3fc' : '#38bdf8'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
                      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
                    </svg>
                    {isFollowed ? 'Game Alerts On' : 'Tell Me When A Game Is On'}
                    {followerCount > 0 && <span className="follow-count">{followerCount}</span>}
                  </button>
                )}
                {venue.venue_type === 'home_game' && venue.owner_id && (clientAuthUser?.id !== venue.owner_id) && (
                  <>
                    <button
                      className="action-btn"
                      onClick={handleAddFriend}
                      disabled={friendBusy || friendState !== 'none'}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                        <circle cx="8.5" cy="7" r="4" />
                        <line x1="20" y1="8" x2="20" y2="14" />
                        <line x1="23" y1="11" x2="17" y2="11" />
                      </svg>
                      {friendBusy ? '...' : friendState === 'friends' ? 'Friends' : friendState === 'pending' ? 'Request Sent' : 'Add Friend'}
                    </button>
                    {/* /hub/messages is not a route (the messenger lives at
                        /hub/messenger and there is no rewrite for it), so this
                        used to land on the 404 page. Matches the working call
                        in pages/hub/home-games/[slug].js. */}
                    <button
                      className="action-btn"
                      onClick={() => router.push(`/hub/messenger?recipientId=${venue.owner_id}`)}
                    >
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
                      </svg>
                      Message Host
                    </button>
                  </>
                )}
                {shareUrl && <button className="action-btn share-btn" onClick={handleShare}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="18" cy="5" r="3" />
                    <circle cx="6" cy="12" r="3" />
                    <circle cx="18" cy="19" r="3" />
                    <line x1="8.59" y1="13.51" x2="15.42" y2="17.49" />
                    <line x1="15.41" y1="6.51" x2="8.59" y2="10.49" />
                  </svg>
                  {copySuccess ? 'Copied!' : 'Share'}
                </button>}
                {shareUrl && manualCopyUrl === shareUrl && (
                  <input aria-label="Copy Venue Link" readOnly value={shareUrl}
                    onFocus={(event) => event.target.select()} />
                )}
              </div>
              {(() => {
                const visitorRules = describeVenueVisitorRules(venue);
                if (!visitorRules) return null;
                return (
                  <p className="venue-visitor-rules" role="note" style={{ margin: '10px 0 0', fontSize: '12px', color: 'rgba(226, 232, 240, 0.78)' }}>
                    <strong>{visitorRules.badge}:</strong> {visitorRules.detail}
                  </p>
                );
              })()}
              <details className="pnm-about venue-more" data-testid="venue-more">
                <summary>More About This Room</summary>
                <VenuePersonalStatsBadge venue={venue} part="tools" />
                <div className="action-buttons">
                {socialPageSlug && (
                  <button className="action-btn social-page-btn" onClick={function () { router.push('/hub/social-pages/' + socialPageSlug); }}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                      <circle cx="9" cy="7" r="4" />
                      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                    </svg>
                    Social Page
                  </button>
                )}
                {/^\d+$/.test(String(venue?.id || '')) && venue?.venue_type !== 'home_game' && (
                  <CalendarSubscribeMenu
                    webcalHref={`webcal://smarter.poker/api/poker/calendar-feed?venue_id=${encodeURIComponent(String(venue.id))}`}
                    httpsHref={`https://smarter.poker/api/poker/calendar-feed?venue_id=${encodeURIComponent(String(venue.id))}`}
                    label="Subscribe Schedule (ICS)"
                    venueId={venue.id}
                    surface="venue_detail"
                    buttonClassName="action-btn"
                  />
                )}
                {!locationConflict && (() => {
                  const navLinks = buildVenueNavigationLinks(venue);
                  if (!navLinks) return null;
                  return (
                    <>
                      <a href={navLinks.waze} target="_blank" rel="noopener noreferrer" className="action-btn" style={{ textDecoration: 'none' }}>
                        Waze
                      </a>
                      {navLinks.uber && (
                        <a href={navLinks.uber} target="_blank" rel="noopener noreferrer" className="action-btn venue-more__ride" style={{ textDecoration: 'none' }}>
                          Uber
                        </a>
                      )}
                    </>
                  );
                })()}
                </div>
              <VenueTrustBreakdown venue={venue} promotions={promotions} totalReviews={totalReviews} avgRating={avgRating} />
              <VenueProvenanceDrawer
                venue={venue}
                scheduleFreshness={venue.schedule_freshness}
                liveUpdatedAt={bravoLiveTables?.last_updated || null}
              />
              <VenueWarmupAndSessionCard venue={venue} hasTournaments={tournamentSchedule.length > 0} />
              <VenueFloorRulesSheet venue={venue} />
              <FloorTruthMicroReport
                venueId={venue.id}
                onReportWithReason={(reason) => openVenueReport(reason || 'other', null)}
              />
              <div style={{ margin: '10px 0', display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                <CasinoFloorModeToggle />
                {clientAuthUser?.id && venue.commander_enabled && venue.is_active && !['home_group', 'home_game'].includes(venue.venue_type) && /^[1-9]\d{0,11}$/.test(String(venue.id)) && (
                  <Link href={`/room-live?venue=${encodeURIComponent(venue.id)}`}
                    className="inline-flex items-center min-h-11 px-4 rounded-lg border border-sky-400 text-sky-100 text-sm font-bold">
                    Room Camera
                  </Link>
                )}
                {venue?.id && (
                  <Link
                    href={`/hub/poker-near-me/compare?venues=${encodeURIComponent(venue.id)}`}
                    data-testid="venue-compare-room-link"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      minHeight: '44px',
                      padding: '0 14px',
                      borderRadius: '8px',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: 'rgba(15, 23, 42, 0.82)',
                      color: '#e0f2fe',
                      fontSize: '13px',
                      fontWeight: 700,
                      textDecoration: 'none',
                    }}
                  >
                    Compare This Room
                  </Link>
                )}
              </div>
              </details>
              {friendNotice && (
                <div className="venue-action-notice" role="status">
                  <span>{friendNotice}</span>
                  <button type="button" onClick={() => setFriendNotice('')} aria-label="Dismiss Friend Request Notice">Dismiss</button>
                </div>
              )}
            </PokerNearMePanelShell>

            {/* A closed room is not a dead end. */}
            {ROOM_IS_SHUT.test(venue.hours || '') && (
              <section className="pnm-closed-room" data-testid="closed-room">
                <strong>{/not confirmed/i.test(venue.hours) ? 'We Could Not Confirm Live Poker Here' : 'This Poker Room Is Closed Right Now'}</strong>
                <NearestRooms origin={{ lat: venue.latitude ?? venue.lat, lng: venue.longitude ?? venue.lng }} without={venue.id} title="Other Poker Rooms Nearby" />
              </section>
            )}

            {/* ============================================ */}
            {/* BRAVO LIVE GAMES BANNER (top of page)        */}
            {/* ============================================ */}
            {/* LIVE GAMES (2026-12-01). Each kind of evidence the live-tables
                API returns gets its own block, its own words and its own
                clock (venueLiveGameSections.mjs): observed counts are Running
                Now, modeled counts say Estimated, and PokerAtlas catalog rows
                are Games Spread with no table count. */}
            {bravoLiveTables && (function () {
              var live = venueLiveGameSections(bravoLiveTables);
              if (live.isEmpty) return null;
              var stamp = function (at) {
                var copy = lastCheckedCopy(at, { timeZone: venueZone });
                return copy ? <span className="bravo-live-updated" data-last-checked="true"><time dateTime={at}>{copy}</time></span> : null;
              };
              var blockRule = { borderTop: '1px solid rgba(255,255,255,0.06)', marginTop: 8, paddingTop: 8 };
              return (
              <section className="bravo-live-banner" aria-label="Live Games" data-venue-live-games="true">
                {(live.running.length > 0 || live.waitlist.length > 0) && (
                  <div data-live-block="running">
                    <div className="bravo-live-header">
                      <div className="bravo-live-title-row">
                        {live.running.length > 0 && <span className="bravo-live-pulse" />}
                        <h2 className="bravo-live-title">Running Now</h2>
                        <span className="bravo-live-count">{live.tablesRunning + ' ' + (live.tablesRunning === 1 ? 'Table' : 'Tables')}</span>
                      </div>
                      {stamp(live.observedCheckedAt)}
                    </div>
                    <div className="bravo-live-games-grid">
                      {live.running.map(function (g) {
                        return (
                          <div key={'run-' + g.game} className="bravo-live-game-card">
                            <div className="bravo-game-name">{g.game}</div>
                            <div className="bravo-game-stats">
                              <span className="bravo-game-tables">{g.tables + ' ' + (g.tables === 1 ? 'Table' : 'Tables')}</span>
                              {g.waiting > 0 && <span className="bravo-game-waiting">{g.waiting + ' Waiting'}</span>}
                            </div>
                          </div>
                        );
                      })}
                      {live.waitlist.map(function (g) {
                        return (
                          <div key={'wl-' + g.game} className="bravo-live-game-card">
                            <div className="bravo-game-name">{g.game}</div>
                            <div className="bravo-game-stats">
                              <span className="bravo-game-waiting">{g.waiting + ' Waiting, No Table Yet'}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <p className="bravo-live-source">Source: Bravo Poker Live</p>
                  </div>
                )}
                {live.hasEstimate && (
                  <div data-live-block="estimated" style={live.running.length > 0 || live.waitlist.length > 0 ? blockRule : undefined}>
                    <div className="bravo-live-header">
                      <div className="bravo-live-title-row">
                        <h2 className="bravo-live-title">Usual Tables Now</h2>
                        <span className="bravo-live-count">{live.tablesEstimated > 0 ? 'About ' + live.tablesEstimated + ' ' + (live.tablesEstimated === 1 ? 'Table' : 'Tables') : 'Usually None At This Hour'}</span>
                      </div>
                    </div>
                    <div className="bravo-live-games-grid">
                      {live.estimated.map(function (g) {
                        return (
                          <div key={'est-' + g.game} className="bravo-live-game-card">
                            <div className="bravo-game-name">{g.game}</div>
                            <div className="bravo-game-stats">
                              <span className="bravo-game-tables">{'About ' + g.tables + ' ' + (g.tables === 1 ? 'Table' : 'Tables')}</span>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                    <UsualDay hours={bravoLiveTables.usual_tables_by_hour} timeZone={venueZone} />
                    {ESTIMATE_BASIS_NOTE[bravoLiveTables.estimate_basis] && <p className="bravo-live-source" data-testid="estimate-basis"><strong>{ESTIMATE_BASIS_NOTE[bravoLiveTables.estimate_basis]}</strong></p>}
                    <p className="bravo-live-source">{USUAL_TABLES_NOTE}</p>
                    {liveGames.length > 0 && (
                      <p className="bravo-live-source" data-player-reports="true">
                        {'Players Here Report: ' + liveGames.slice(0, 3).map(function (g) { return g.stakes + ' ' + formatGameType(g.game_type) + ', ' + (g.table_count || 1) + (g.table_count > 1 ? ' Tables' : ' Table') + ' (' + timeAgo(g.created_at) + ')'; }).join(' \u00b7 ')}
                      </p>
                    )}
                    {holidayNotice && <p className="bravo-live-source" data-testid="holiday-hours">{holidayNotice}</p>}
                    <ReportTables venueId={id} room={venue} games={bravoLiveTables.games} onReported={fetchLiveGames} ask={justCheckedIn || ask === 'tables'}
                      onOther={function () { setReportError(''); setShowReportGame(true); openQuietSection('live-games-section'); }} />
                  </div>
                )}
                {live.spread.length > 0 && (
                  <div data-live-block="spread" style={live.running.length > 0 || live.waitlist.length > 0 || live.hasEstimate ? blockRule : undefined}>
                    <div className="bravo-live-header">
                      <div className="bravo-live-title-row">
                        <h2 className="bravo-live-title">Games Spread</h2>
                        <span className="bravo-live-count">{live.spread.length + ' ' + (live.spread.length === 1 ? 'Game' : 'Games')}</span>
                      </div>
                      {stamp(live.spreadCheckedAt)}
                    </div>
                    <div className="bravo-live-games-grid" data-all={allGames || live.spread.length <= 6}>
                      {live.spread.map(function (g) {
                        var detail = [g.buyin, g.runs].filter(Boolean).join(' · ');
                        return (
                          <div key={'spread-' + g.game} className="bravo-live-game-card">
                            <div className="bravo-game-name">{g.game}</div>
                            {detail && <div className="bravo-game-stats"><span>{detail}</span></div>}
                          </div>
                        );
                      })}
                    </div>
                    {!allGames && live.spread.length > 6 && <button type="button" className="section-action-btn venue-all-games" onClick={function () { setAllGames(true); }}>Show All {live.spread.length} Games</button>}
                    <p className="bravo-live-source">Source: PokerAtlas Listing. No Live Table Count.</p>
                  </div>
                )}
                <div className="bravo-live-footer">
                  <span className="bravo-live-source">{live.running.length > 0 ? 'Counts Refresh Through The Day' : 'Call The Room Before You Go'}</span>
                  <button
                    className="bravo-live-scroll-btn"
                    onClick={function () {
                      var el = document.querySelector('.live-games-section') || document.querySelector('[data-quiet-section="liveGames"]');
                      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
                    }}
                  >
                    View Full Details
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </button>
                </div>
              </section>
              );
            })()}

            {/* Loading state for Bravo data */}
            {bravoLiveLoading && (
              <div className="bravo-live-loading">
                <div className="bravo-loading-pulse" />
                <span>Checking For Live Games...</span>
              </div>
            )}

            {/* ============================================ */}
            {/* MAP & DIRECTIONS SECTION                     */}
            {/* ============================================ */}
            {Boolean(toLeafletLatLng(venue.latitude, venue.longitude)) && !locationConflict && (
              <section className="map-section">
                <h2 className="section-title" ref={mapMark}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#00D4FF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '8px', verticalAlign: 'middle' }}>
                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                    <circle cx="12" cy="10" r="3" />
                  </svg>
                  Location
                </h2>
                <MapSurfaceFrame
                  eyebrow="Venue Coordinates"
                  title={venue.name + ' location'}
                  detail={buildVenueAddress(venue) || 'Select full screen for detailed map navigation'}
                  onLayoutChange={handleVenueMapLayoutChange}
                >
                  <div className="venue-map-wrapper pnm-map-stage">
                    {(tileStatus === 'degraded' || tileStatus === 'unavailable') && (
                      <PokerNearMePanelShell as="aside" className="pnm-map-tile-warning" bodyClassName="pnm-map-status__copy" data-map-tile-warning="true" data-map-tile-status={tileStatus} role="status">
                        <p>Map Background Unavailable Or Incomplete. Venue Marker And Directions Remain Available.</p>
                        <button type="button" className="pnm-map-status__action" data-map-tile-retry="true" onClick={() => mapSessionRef.current?.retryTiles()}>Retry Map Background</button>
                        <a className="pnm-map-status__action" data-map-tile-list="true" href="/hub/poker-near-me/venues">Browse Venue List</a>
                      </PokerNearMePanelShell>
                    )}
                    <div
                      ref={mapContainerRef}
                      className="venue-map-container pnm-leaflet-map"
                      role="region"
                      aria-label={venue.name + ' interactive location map'}
                      aria-busy={!mapReady && !mapError}
                      tabIndex={0}
                      data-map-foundation="shared-v3"
                      data-map-ready={mapReady ? 'true' : 'false'}
                    />
                    {mapError && (
                      <div className="pnm-map-error-state" role="alert">
                        <p>{mapError}</p>
                        <button
                          type="button"
                          onClick={function () {
                            resetPokerMapRuntime();
                            setMapLoadAttempt(function (value) { return value + 1; });
                          }}
                        >Retry Map</button>
                      </div>
                    )}
                  </div>
                </MapSurfaceFrame>
                <div className="map-actions">
                  <button
                    onClick={function(e) { e.preventDefault(); e.stopPropagation(); openNativeMaps('directions'); }}
                    className="directions-btn"
                  >
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="3 11 22 2 13 21 11 13 3 11" />
                    </svg>
                    Get Directions
                  </button>
                  <button
                    onClick={function(e) { e.preventDefault(); e.stopPropagation(); openNativeMaps('search'); }}
                    className="viewmap-btn"
                  >
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M1 6v16l7-4 8 4 7-4V2l-7 4-8-4-7 4z" />
                      <line x1="8" y1="2" x2="8" y2="18" />
                      <line x1="16" y1="6" x2="16" y2="22" />
                    </svg>
                    View On Map
                  </button>
                  {venue.address && (
                    <span className="map-address-text">
                      {buildVenueAddress(venue)}
                    </span>
                  )}
                </div>
              </section>
            )}

            <SmarterScheduleAlertBar
              variant="venue"
              label={venue.name}
              redirectPath={`/hub/venues/${encodeURIComponent(String(venue.id || id || ''))}`}
            />

            <div
              data-testid="venue-claim-embed-cta"
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                justifyContent: 'space-between',
                alignItems: 'center',
                gap: 10,
                padding: '12px 16px',
                margin: '0 0 18px',
                background: 'rgba(10, 26, 43, 0.85)',
                border: '1px solid rgba(56, 189, 248, 0.28)',
                borderRadius: 0,
              }}
            >
              <span style={{ fontSize: 13.5, color: '#cbd5e1', fontWeight: 600 }}>
                Own Or Manage {venue.name}? Claim Or Update This Room, Then Embed A Free Widget On Your Site.
              </span>
              <Link
                href={`/hub/poker-near-me/claim-venue?venue_id=${encodeURIComponent(String(venue.id || ''))}`}
                style={{
                  fontSize: 13,
                  fontWeight: 800,
                  color: '#00d4ff',
                  textDecoration: 'underline',
                  whiteSpace: 'nowrap',
                }}
              >
                Claim Or Update This Room
              </Link>
              <Link
                href={`/tools/embeds?venue=${encodeURIComponent(String(venue.id || ''))}#poker-room-schedule-badge`}
                style={{
                  fontSize: 13,
                  fontWeight: 800,
                  color: '#00d4ff',
                  textDecoration: 'underline',
                  whiteSpace: 'nowrap',
                }}
              >
                Get Free Embed
              </Link>
            </div>

            {/* Contact & Info Section */}
            <section className="info-section" aria-label="Venue Quick Facts And Contact Information">
              <div className="section-header-row">
                <h2 className="section-title">Contact &amp; Quick Facts</h2>
                <button type="button" className="section-action-btn" data-venue-report-open="true" onClick={function () { openVenueReport('other', null); }}>
                  Report A Problem
                </button>
              </div>
              {/* COMPACT QUICK FACTS (2026-11-28). Seven framed cards with an
                  icon each, then a four-row "amenities matrix" that repeated
                  the same hours, phone and tournaments (and printed "Verified"
                  for any phone, "Standard Hours" when none were on file and
                  a daily or weekly schedule for a room with nothing
                  listed). Venue Type and Active Schedules repeated the deck's
                  Room Type and Schedules readouts. Every distinct fact is now
                  one label/value pair in a two-column grid, and the claims
                  follow venueSeoFacts. */}
              <dl className="info-grid venue-facts">
                <div className="venue-fact venue-fact--wide">
                  <dt className="info-label">Address</dt>
                  {venue.address && !locationConflict ? (
                    <dd className="info-value">
                      <button
                        type="button"
                        onClick={function(e) { e.preventDefault(); e.stopPropagation(); openNativeMaps('search'); }}
                        className="info-link venue-fact__link"
                      >
                        {buildVenueAddress(venue)}
                      </button>
                    </dd>
                  ) : (
                    <dd className={'info-value' + (venue.city && venue.state ? '' : ' muted')}>
                      {venue.city && venue.state ? venue.city + ', ' + venue.state : 'Not Available'}
                    </dd>
                  )}
                </div>
                <div className="venue-fact">
                  <dt className="info-label">Phone</dt>
                  {venue.phone ? (
                    <dd className="info-value">
                      <a href={'tel:' + String(venue.phone).replace(/[^0-9+]/g, '')} className="info-link venue-fact__link" onClick={() => trackPnmAttribution('call_click', { surface: 'venue-page', venueId: venue.id })}>{venue.phone}</a>
                    </dd>
                  ) : (
                    <dd className="info-value muted">Not Available</dd>
                  )}
                </div>
                <div className="venue-fact">
                  <dt className="info-label">Website</dt>
                  {/* Stored websites are often protocol-less ('bellagio.com').
                      A raw href resolves relative to this page and navigates
                      to /hub/venues/bellagio.com, a 404 — normalize first. */}
                  {toAbsoluteUrl(venue.website) ? (
                    <dd className="info-value">
                      <a href={toAbsoluteUrl(venue.website)} target="_blank" rel="noopener noreferrer" className="info-link venue-fact__link" onClick={() => trackPnmAttribution('website_click', { surface: 'venue-page', venueId: venue.id })}>
                        {String(venue.website).replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}
                      </a>
                    </dd>
                  ) : (
                    <dd className="info-value muted">Not Available</dd>
                  )}
                </div>
                <div className="venue-fact">
                  <dt className="info-label">Hours</dt>
                  {/* Stored hours only, and only those that are not a bulk
                      default or an impossible span (venueHours.mjs). */}
                  {venueHours ? (
                    <dd className="info-value" data-venue-hours="listed">
                      {venueHours.rows.map(function (row) {
                        return <span key={row.label} style={{ display: 'block' }}>{row.label + ': ' + row.value}</span>;
                      })}
                      {/* Hours, phone and stakes are checked together, so one date answers for all three. */}
                      {formatLastChecked(venue.last_verified_at, { timeZone: venueZone, withTime: false }) && (
                        <small data-testid="facts-checked" style={{ display: 'block', marginTop: 4, fontSize: 13, color: '#b9c8d7' }}>{'Hours, Phone And Stakes Checked ' + formatLastChecked(venue.last_verified_at, { timeZone: venueZone, withTime: false })}</small>
                      )}
                    </dd>
                  ) : (
                    <dd className="info-value muted" data-venue-hours="unknown">Not Listed</dd>
                  )}
                </div>
                <div className="venue-fact">
                  <dt className="info-label">Poker Tables</dt>
                  <dd className={'info-value' + (venueFacts.tables ? '' : ' muted')}>{venueFacts.tables ? venueFacts.tables.toLocaleString() : 'Not Listed'}</dd>
                </div>
                <div className="venue-fact">
                  <dt className="info-label">Tournaments</dt>
                  <dd className={'info-value' + (venueFacts.tournamentCount > 0 ? '' : ' muted')}>
                    {venueFacts.tournamentCount > 0
                      ? venueFacts.tournamentCount.toLocaleString() + ' Listed'
                      : venueFacts.reportsTournaments ? 'No Current Schedule' : 'None Listed'}
                  </dd>
                </div>
                <div className="venue-fact">
                  <dt className="info-label">Open For Poker</dt>
                  <dd className="info-value" data-room-proof={roomProof(venue).confirmed ? 'confirmed' : 'unconfirmed'}>{roomProof(venue).label}</dd>
                </div>
                <div className="venue-fact">
                  <dt className="info-label">External Listing</dt>
                  {calendar ? (
                    <dd className="info-value">
                      <a href={calendar.href} target="_blank" rel="noopener noreferrer" className="info-link venue-fact__link">
                        {calendar.label}
                      </a>
                    </dd>
                  ) : venue.poker_atlas_url ? (
                    <dd className="info-value">
                      <a href={venue.poker_atlas_url} target="_blank" rel="noopener noreferrer" className="info-link venue-fact__link">
                        View Details
                      </a>
                    </dd>
                  ) : (
                    <dd className="info-value muted">Not Listed</dd>
                  )}
                </div>
              </dl>
            </section>

            {/* ============================================ */}
            {/* LIVE CLUB COMMANDER ACTIVE TOURNAMENTS       */}
            {/* ============================================ */}
            {Array.isArray(commanderFloor?.active_tournaments) && commanderFloor.active_tournaments.length > 0 && (
              <section className="cash-game-schedule-section" data-testid="commander-active-tournaments">
                <div className="section-header-row">
                  <h2 className="section-title">Live Club Commander Tournaments Running Now</h2>
                </div>
                <div style={{ display: 'grid', gap: '10px', marginTop: '10px' }}>
                  {commanderFloor.active_tournaments.map((at, idx) => (
                    <div
                      key={`cmd-live-t-${at.id || idx}`}
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '10px',
                        padding: '12px 14px',
                        background: 'rgba(14, 165, 233, 0.08)',
                        border: '1px solid rgba(56, 189, 248, 0.35)',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '15px', fontWeight: 700, color: '#ffffff' }}>
                          {at.name || 'Club Commander Tournament'}
                        </div>
                        <div style={{ fontSize: '13px', color: '#cbd5e1', marginTop: '2px' }}>
                          {String(at.status || 'running').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())}
                          {Number(at.current_level) > 0 ? ` • Level ${at.current_level}` : ''}
                          {Number(at.current_entries) > 0 ? ` • ${at.current_entries} Entries` : ''}
                          {Number(at.players_remaining) > 0 ? ` • ${at.players_remaining} Remaining` : ''}
                          {Number(at.tables_remaining) > 0 ? ` • ${at.tables_remaining} Tables` : ''}
                          {Number(at.average_stack) > 0 ? ` • Avg ${Number(at.average_stack).toLocaleString()}` : ''}
                          {at.late_reg_open ? ' • Late Reg Open' : ''}
                        </div>
                      </div>
                      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: '10px', fontSize: '14px', fontWeight: 700, color: '#7dd3fc' }}>
                        <span>
                          {Number(at.buyin_amount) > 0 ? formatMoney(Number(at.buyin_amount) + Number(at.buyin_fee || 0)) : 'Live'}
                          {Number(at.guaranteed_pool) > 0 ? ` • ${formatMoney(at.guaranteed_pool)} GTD` : ''}
                        </span>
                        {at.id && (
                          <>
                            <a
                              href={`/hub/commander/tournament/${encodeURIComponent(String(at.id))}/register`}
                              data-testid="venue-commander-prereg-link"
                              style={{ padding: '6px 12px', minHeight: '44px', display: 'inline-flex', alignItems: 'center', borderRadius: '8px', background: '#0369a1', color: '#ffffff', fontSize: '13px', fontWeight: 700, textDecoration: 'none' }}
                            >
                              Pre-Register
                            </a>
                            <a
                              href={`/hub/commander/tournament/${encodeURIComponent(String(at.id))}/clock`}
                              data-testid="venue-commander-clock-link"
                              style={{ padding: '6px 12px', minHeight: '44px', display: 'inline-flex', alignItems: 'center', borderRadius: '8px', border: '1px solid rgba(56, 189, 248, 0.5)', color: '#e0f2fe', fontSize: '13px', fontWeight: 700, textDecoration: 'none' }}
                            >
                              Live Clock
                            </a>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* ============================================ */}
            {/* VERIFIED CLUB COMMANDER HIGH HANDS           */}
            {/* ============================================ */}
            {Array.isArray(commanderFloor?.high_hands) && commanderFloor.high_hands.length > 0 && (
              <section className="cash-game-schedule-section" data-testid="commander-high-hands">
                <div className="section-header-row">
                  <h2 className="section-title">Recent Verified High Hands</h2>
                </div>
                <div style={{ display: 'grid', gap: '8px', marginTop: '10px' }}>
                  {commanderFloor.high_hands.slice(0, 6).map((hh, idx) => (
                    <div
                      key={`cmd-hh-${hh.id || idx}`}
                      style={{
                        display: 'flex',
                        flexWrap: 'wrap',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '10px 14px',
                        background: 'rgba(14, 165, 233, 0.08)',
                        border: '1px solid rgba(56, 189, 248, 0.35)',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '14px', fontWeight: 700, color: '#ffffff' }}>
                          {hh.hand_description || hh.hand_rank || 'Verified High Hand'}
                        </div>
                        <div style={{ fontSize: '12px', color: '#cbd5e1', marginTop: '2px' }}>
                          {hh.cards ? `Cards: ${hh.cards}` : ''}
                          {hh.cards && hh.table_number ? ' • ' : ''}
                          {hh.table_number ? `Table ${hh.table_number}` : ''}
                        </div>
                      </div>
                      <div style={{ fontSize: '14px', fontWeight: 700, color: '#7dd3fc' }}>
                        {Number(hh.prize_amount) > 0 ? formatMoney(Number(hh.prize_amount)) : 'Verified'}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* ============================================ */}
            {/* UPCOMING TOURNAMENT SCHEDULE               */}
            {/* ============================================ */}
            {(() => {
              const safeZone = (() => {
                const candidate = venueZone || 'America/Chicago';
                try {
                  new Intl.DateTimeFormat('en-US', { timeZone: candidate }).format(new Date());
                  return candidate;
                } catch {
                  return 'America/Chicago';
                }
              })();
              const normStartTime = (raw) => String(raw || '').trim().toLowerCase().replace(/^0(\d)/, '$1').replace(/\s+/g, '');
              const cmdUpcoming = Array.isArray(commanderFloor?.upcoming_tournaments)
                ? commanderFloor.upcoming_tournaments.map((ct) => ({
                    id: `cmd_upcoming_${ct.id}`,
                    day_of_week: ct.scheduled_start ? new Date(ct.scheduled_start).toLocaleDateString('en-US', { weekday: 'long', timeZone: safeZone }) : 'Upcoming',
                    start_time: ct.scheduled_start ? new Date(ct.scheduled_start).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', timeZone: safeZone }) : 'TBD',
                    tournament_name: ct.name || 'Club Commander Tournament',
                    buy_in: ct.buyin_amount != null ? Number(ct.buyin_amount) + Number(ct.buyin_fee || 0) : null,
                    guaranteed: Number(ct.guaranteed_pool || 0) || null,
                    game_type: ct.variant || 'NLH',
                    starting_stack: Number(ct.starting_chips || 0) || null,
                    late_registration: ct.late_registration_levels ? `Lvl ${ct.late_registration_levels}` : null,
                    is_commander_tournament: true,
                  }))
                : [];
              const combinedUpcoming = [
                ...cmdUpcoming,
                ...feedOnlyRows(groupedSchedules, tournamentSchedule).filter((ts) => !cmdUpcoming.some((cu) =>
                  String(cu.day_of_week).toLowerCase() === String(ts.day_of_week || '').toLowerCase()
                  && normStartTime(cu.start_time) === normStartTime(ts.start_time)
                )),
              ];
              return combinedUpcoming.length > 0 && (
              <section className="cash-game-schedule-section">
                <div className="section-header-row">
                  <h2 className="section-title">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#00D4FF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '8px', verticalAlign: 'middle' }}>
                      <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5C7 4 7 7 7 7" />
                      <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5C17 4 17 7 17 7" />
                      <path d="M4 22h16" />
                      <path d="M10 22V2h4v20" />
                      <path d="M8 9h8" />
                    </svg>
                    Upcoming Tournaments
                  </h2>
                  {lastCheckedCopy(tournamentScheduleCheckedAt, { timeZone: venueZone }) && (
                    <span className="bravo-live-updated" data-last-checked="true"><time dateTime={tournamentScheduleCheckedAt}>{lastCheckedCopy(tournamentScheduleCheckedAt, { timeZone: venueZone })}</time></span>
                  )}
                  <RoomConfirmed venueId={id} timeZone={venueZone} />
                </div>
                <div className="tournament-schedule-table-wrap" style={{ marginTop: '12px', overflowX: 'auto' }}>
                  <table className="tournament-matrix-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', background: 'rgba(255,255,255,0.02)', borderRadius: 0, overflow: 'hidden' }}>
                    <caption className="sr-only">
                      Upcoming Poker Tournaments Schedule At {venue.name || 'This Venue'}
                    </caption>
                    <thead>
                      <tr style={{ background: 'rgba(255,255,255,0.06)', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
                        <th scope="col" style={{ padding: '10px 14px', textAlign: 'left', fontWeight: '700', color: '#00D4FF' }}>Day &amp; Time</th>
                        <th scope="col" style={{ padding: '10px 14px', textAlign: 'left', fontWeight: '700', color: '#00D4FF' }}>Tournament Name</th>
                        <th scope="col" style={{ padding: '10px 14px', textAlign: 'left', fontWeight: '700', color: '#00D4FF' }}>Buy-In</th>
                        <th scope="col" style={{ padding: '10px 14px', textAlign: 'left', fontWeight: '700', color: '#00D4FF' }}>Guarantee</th>
                        <th scope="col" style={{ padding: '10px 14px', textAlign: 'left', fontWeight: '700', color: '#00D4FF' }}>Game &amp; Structure</th>
                      </tr>
                    </thead>
                    <tbody>
                      {combinedUpcoming.map((t, idx) => (
                        <tr key={t.id || idx} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)' }}>
                          <th scope="row" style={{ padding: '10px 14px', textAlign: 'left', fontWeight: '600', color: '#00D4FF' }}>
                            {t.day_of_week} • {t.start_time}
                          </th>
                          <td style={{ padding: '10px 14px', color: '#ffffff', fontWeight: '600' }}>
                            {t.tournament_name || 'Poker Tournament'}
                            <button type="button" className="venue-row-report" onClick={function () { openVenueReport('time', [t.day_of_week, t.start_time, t.tournament_name].filter(Boolean).join(' ')); }}>
                              Report
                            </button>
                          </td>
                          <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: '700' }}>
                            {Number(t.buy_in) > 0 ? formatMoney(t.buy_in) : 'TBD'}
                          </td>
                          <td style={{ padding: '10px 14px', color: t.guaranteed ? '#7dd3fc' : '#94a3b8', fontWeight: t.guaranteed ? '700' : 'normal' }}>
                            {t.guaranteed ? `${formatMoney(t.guaranteed)} GTD` : '--'}
                          </td>
                          <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>
                            {[
                              t.game_type,
                              t.structure_speed,
                              Number(t.starting_stack) > 0 ? `Stack: ${Number(t.starting_stack).toLocaleString('en-US')}` : null,
                              Number(t.level_duration_minutes) > 0
                                ? `${t.level_duration_minutes}m Levels`
                                : (t.blind_levels ? `Levels: ${String(t.blind_levels).replace(/m$/i, '')}` : null),
                              t.late_registration ? `Late Reg: ${t.late_registration}` : null,
                              t.rebuy_addon ? t.rebuy_addon : null,
                              Number(t.entries_to_cover) > 0 ? `~${t.entries_to_cover} Entries To Cover` : null,
                            ].filter(Boolean).join(' • ') || '--'}
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', marginTop: '6px' }}>
                              <TournamentReminderButton key={t.id} tournament={t} timeZone={venueZone}
                                style={{ minHeight: '32px', padding: '4px 12px', borderRadius: '999px', border: '1px solid #38bdf8', background: 'transparent', fontSize: '12px', fontWeight: '700', color: '#7dd3fc', cursor: 'pointer', textDecoration: 'none' }} />
                              <a
                                href={`/hub/bankroll-manager?view=log-session&category=tournament${venue?.id ? `&venue_id=${encodeURIComponent(String(venue.id))}` : ''}&venue_name=${encodeURIComponent(venue?.name || '')}${Number(t.buy_in) > 0 ? `&buy_in=${encodeURIComponent(String(t.buy_in))}` : ''}${t.tournament_name ? `&description=${encodeURIComponent(t.tournament_name)}` : ''}`}
                                style={{ fontSize: '12px', fontWeight: '600', color: '#38bdf8', textDecoration: 'underline' }}
                              >
                                Log Entry
                              </a>
                              {t.structure_sheet_url && /^https?:\/\//i.test(String(t.structure_sheet_url).trim()) && (
                                <a
                                  href={String(t.structure_sheet_url).trim()}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{ fontSize: '12px', fontWeight: '600', color: '#7dd3fc', textDecoration: 'underline' }}
                                >
                                  Structure PDF
                                </a>
                              )}
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </section>
              );
            })()}

            {/* ============================================ */}
            {/* CASH GAME SCHEDULE SECTION                  */}
            {/* ============================================ */}
            {(scheduleIsCurrent(gameSchedule) || canEditVenueGames || scheduleReadError) && (
              <section className="cash-game-schedule-section">
                <div className="section-header-row">
                  <h2 className="section-title">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#00D4FF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '8px', verticalAlign: 'middle' }}>
                      <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
                      <line x1="16" y1="2" x2="16" y2="6" />
                      <line x1="8" y1="2" x2="8" y2="6" />
                      <line x1="3" y1="10" x2="21" y2="10" />
                    </svg>
                    Cash Game Schedule
                  </h2>
                  {(function () {
                    var updatedAt = gameSchedule ? newestTimestamp([].concat.apply([], Object.values(gameSchedule)).map(function (entry) { return entry && entry.updated_at; })) : null;
                    var when = formatLastChecked(updatedAt, { timeZone: venueZone });
                    return when ? <span className="bravo-live-updated" data-last-checked="true"><time dateTime={updatedAt}>{'Last Updated ' + when}</time></span> : null;
                  })()}
                  {canEditVenueGames && (
                    <button
                      className="section-action-btn"
                      onClick={function () { setShowScheduleEditor(!showScheduleEditor); }}
                    >
                      {showScheduleEditor ? 'Done Editing' : 'Manage Schedule'}
                    </button>
                  )}
                </div>

                {scheduleReadError && <div role="alert"><p>Schedule Refresh Unavailable: {scheduleReadError}</p><button className="section-action-btn" onClick={fetchGameSchedule} disabled={scheduleLoading}>Retry Schedule</button></div>}

                {/* Schedule Display (Read-Only) */}
                {gameSchedule && (canEditVenueGames || scheduleIsCurrent(gameSchedule)) && (
                  <div className="game-schedule-grid">
                    {SCHEDULE_DAYS.map(function (day) {
                      var entries = gameSchedule[day] || [];
                      if (entries.length === 0 && !showScheduleEditor) return null;
                      var isToday = day === todayScheduleKey;
                      return (
                        <div key={day} className={'game-schedule-day' + (isToday ? ' today' : '') + (entries.length === 0 ? ' empty' : '')}>
                          <div className="game-schedule-day-header">
                            <h3 className="game-schedule-day-name">{SCHEDULE_DAY_LABELS[day]}</h3>
                            {isToday && <span className="today-badge">Today</span>}
                            {entries.length > 0 && <span className="game-schedule-day-count">{entries.length} game{entries.length !== 1 ? 's' : ''}</span>}
                          </div>
                          {entries.length > 0 ? (
                            <div className="game-schedule-entries">
                              {entries.map(function (entry) {
                                return (
                                  <div key={entry.id} className="game-schedule-entry">
                                    <div className="game-schedule-entry-main">
                                      <span className="game-schedule-game-name">{entry.game_name}</span>
                                      {(entry.start_time || entry.end_time) && (
                                        <span className="game-schedule-time">
                                          {entry.start_time}{entry.start_time && entry.end_time ? ' - ' : ''}{entry.end_time}
                                        </span>
                                      )}
                                    </div>
                                    {entry.notes && <span className="game-schedule-notes">{entry.notes}</span>}

                                  </div>
                                );
                              })}
                            </div>
                          ) : (
                            <div className="game-schedule-no-games">No Games Scheduled</div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* No schedule yet — empty state */}
                {!gameSchedule && !showScheduleEditor && !scheduleReadError && (
                  <div className="game-schedule-empty">
                    <p>No Cash Game Schedule Has Been Set For This Venue Yet.</p>
                    {canEditVenueGames && (
                      <button className="section-action-btn" onClick={function () { setShowScheduleEditor(true); }}>
                        Add Your First Game
                      </button>
                    )}
                  </div>
                )}

                {showScheduleEditor && canEditVenueGames && (
                  <VenueScheduleEditor venueId={id} schedule={gameSchedule} onChanged={fetchGameSchedule} />
                )}
              </section>
            )}


            {/* ============================================ */}
            {/* BEST TIME TO GO WIDGET                      */}
            {/* ============================================ */}
            <div ref={lowerMark} aria-hidden="true" />
            {lowerNear && <BestTimeToGoWidget venueId={id} venueName={venue.name} onAvailabilityChange={onBestTimeAvailability} />}

            {/* Daily Tournaments Section */}
            {groupedSchedules && Object.keys(groupedSchedules || {}).length > 0 && (
              <PokerNearMePanelShell as="section" id="tournaments-section" className="tournaments-section venue-console-body">
                {(() => {
                  const flatVenueTourneys = Object.values(groupedSchedules || {}).flat();
                  const playbook = computeRoomPlaybook(flatVenueTourneys);
                  if (!playbook) return null;
                  return (
                    <div
                      data-testid="venue-room-playbook"
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(140px, 1fr))',
                        gap: '8px',
                        marginBottom: '12px',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        border: '1px solid rgba(56, 189, 248, 0.25)',
                        background: 'rgba(15, 23, 42, 0.72)',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '12px', color: '#94a3b8' }}>{playbook.dated ? 'Events Listed' : 'Weekly Events'}</div>
                        <div style={{ fontSize: '15px', fontWeight: 800, color: '#f8fafc' }}>{playbook.totalEvents}</div>
                      </div>
                      <div>
                        <div style={{ fontSize: '12px', color: '#94a3b8' }}>Nightly (5 PM+)</div>
                        <div style={{ fontSize: '15px', fontWeight: 800, color: '#38bdf8' }}>{playbook.nightlyCount}</div>
                      </div>
                      {playbook.highestGtd > 0 && (
                        <div>
                          <div style={{ fontSize: '12px', color: '#94a3b8' }}>{playbook.dated ? 'Top GTD' : 'Top Weekly GTD'}</div>
                          <div style={{ fontSize: '15px', fontWeight: 800, color: '#7dd3fc' }}>${playbook.highestGtd.toLocaleString()}</div>
                        </div>
                      )}
                      {playbook.bestValueDay && (
                        <div>
                          <div style={{ fontSize: '12px', color: '#94a3b8' }}>Top Value Day</div>
                          <div style={{ fontSize: '15px', fontWeight: 800, color: '#e0f2fe' }}>{playbook.bestValueDay}</div>
                        </div>
                      )}
                    </div>
                  );
                })()}
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '10px' }}>
                  <h2 className="section-title" style={{ margin: 0 }}>Daily Tournament Schedule</h2>
                  {lastCheckedCopy(tournamentScheduleCheckedAt, { timeZone: venueZone }) && (
                    <span className="bravo-live-updated" data-last-checked="true"><time dateTime={tournamentScheduleCheckedAt}>{lastCheckedCopy(tournamentScheduleCheckedAt, { timeZone: venueZone })}</time></span>
                  )}
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                    <button
                      type="button"
                      data-testid="venue-nightly-filter-btn"
                      aria-pressed={nightlyOnly ? 'true' : 'false'}
                      onClick={() => setNightlyOnly((prev) => !prev)}
                      style={{
                        minHeight: '44px',
                        padding: '0 12px',
                        borderRadius: '8px',
                        border: nightlyOnly ? '1px solid #38bdf8' : '1px solid rgba(148, 163, 184, 0.35)',
                        background: nightlyOnly ? '#0369a1' : 'rgba(15, 23, 42, 0.82)',
                        color: '#ffffff',
                        fontSize: '12px',
                        fontWeight: 700,
                        cursor: 'pointer',
                      }}
                    >
                      {nightlyOnly ? 'Nightly (5 PM+) Only' : 'Filter: Nightly (5 PM+)'}
                    </button>
                    <PrintScheduleButton label="Print Schedule" />
                  </div>
                </div>
                <NextStartingEventBanner
                  tournaments={tournamentSchedule.length > 0 ? tournamentSchedule : Object.values(groupedSchedules || {}).flat()}
                  timeZone={venueZone}
                  title="Next Starting Event At This Room"
                />
                <div className="schedule-table-matrix-wrap" style={{ overflowX: 'auto', marginTop: '12px' }}>
                  <table className="daily-tournaments-matrix-table" style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', background: 'rgba(255,255,255,0.02)', borderRadius: 0, overflow: 'hidden' }}>
                    <caption className="sr-only">
                      Daily Recurring Tournament Schedule At {venue.name || 'This Venue'}
                    </caption>
                    <thead>
                      <tr style={{ background: 'rgba(255,255,255,0.06)', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
                        <th scope="col" style={{ padding: '10px 14px', textAlign: 'left', fontWeight: '700', color: '#00D4FF' }}>Day</th>
                        <th scope="col" style={{ padding: '10px 14px', textAlign: 'left', fontWeight: '700', color: '#00D4FF' }}>Start Time</th>
                        <th scope="col" style={{ padding: '10px 14px', textAlign: 'left', fontWeight: '700', color: '#00D4FF' }}>Buy-In</th>
                        <th scope="col" style={{ padding: '10px 14px', textAlign: 'left', fontWeight: '700', color: '#00D4FF' }}>Game Type</th>
                        <th scope="col" style={{ padding: '10px 14px', textAlign: 'left', fontWeight: '700', color: '#00D4FF' }}>Format &amp; Guarantee</th>
                      </tr>
                    </thead>
                    <tbody>
                      {Object.entries(groupedSchedules || {}).map(function ([day, schedules], groupIndex, groups) {
                        var isToday = scheduleGroupIsToday(day, schedules, scheduleToday);
                        var before = groups.slice(0, groupIndex).reduce(function (sum, group) { return sum + group[1].length; }, 0);
                        var dayName = schedules[0]?.day_of_week || day;
                        if (nightlyOnly) {
                          schedules = schedules.filter(function (row) {
                            var st = String(row.start_time || '').toLowerCase();
                            var m = st.match(/(\d{1,2})(?::(\d{2}))?\s*(am|pm)/i);
                            if (!m) return false;
                            var h = parseInt(m[1], 10);
                            if (m[3] === 'pm' && h !== 12) h += 12;
                            if (m[3] === 'am' && h === 12) h = 0;
                            return h >= 17;
                          });
                        }
                        return schedules.map(function (s, idx) {
                          var scheduleDate = formatScheduleOccurrenceDate(s.event_date);
                          var structGrade = gradeTournamentStructure(s);
                          var ownPage = tournamentPagePath(s.id);
                          return (
                            <tr key={`${day}-${idx}`} className={(ownPage ? 'has-page' : '') + (!allSchedule && !nightlyOnly && before + idx >= FIRST_SCHEDULE_ROWS ? ' is-later' : '')} style={{ borderBottom: '1px solid rgba(255,255,255,0.04)', background: isToday ? 'rgba(0, 212, 255, 0.04)' : 'transparent' }}>
                              <th scope="row" style={{ padding: '10px 14px', textAlign: 'left', fontWeight: '700', color: isToday ? '#00D4FF' : '#f8fafc' }}>
                                {dayName}{isToday ? ' (Today)' : ''}
                                {scheduleDate && <div style={{ fontSize: '12px', fontWeight: 'normal', color: '#94a3b8' }}><time dateTime={scheduleDate.iso}>{scheduleDate.label}</time></div>}
                              </th>
                              <td style={{ padding: '10px 14px', color: '#ffffff', fontWeight: '600' }}>
                                {formatTime(s.start_time) || 'TBD'}
                              </td>
                              <td style={{ padding: '10px 14px', color: '#38bdf8', fontWeight: '700' }}>
                                {s.buy_in ? formatMoney(s.buy_in) : 'TBD'}
                              </td>
                              <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>
                                {ownPage && <Link className="venue-row-page" href={ownPage}>{s.tournament_name || 'Poker Tournament'}</Link>}
                                {s.game_type ? formatGameType(s.game_type) : 'Game Not Listed'}
                              </td>
                              <td style={{ padding: '10px 14px', color: '#cbd5e1' }}>
                                {[
                                  s.format,
                                  s.guaranteed ? `${formatMoney(s.guaranteed)} GTD` : null,
                                  Number(s.starting_stack) > 0 ? `${Number(s.starting_stack).toLocaleString('en-US')} Chips` : null,
                                  Number(s.level_duration_minutes) > 0 ? `${s.level_duration_minutes}m Levels` : null,
                                  s.late_registration ? `Late Reg: ${s.late_registration}` : null,
                                  s.rebuy_addon ? `Rebuy/Addon: ${s.rebuy_addon}` : null,
                                  structGrade ? structGrade.label : null,
                                  s.notes,
                                ].filter(Boolean).join(' • ') || (ownPage ? '' : '--')}
                                {ownPage && <TournamentReminderButton key={s.id} tournament={s} timeZone={venueZone} className="venue-row-remind" />}
                                <div className="venue-row-more" style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center', marginTop: '6px' }}>
                                  <a
                                    href={`/hub/bankroll-manager?view=log-session&category=tournament${venue?.id ? `&venue_id=${encodeURIComponent(String(venue.id))}` : ''}&venue_name=${encodeURIComponent(venue?.name || '')}${Number(s.buy_in) > 0 ? `&buy_in=${encodeURIComponent(String(s.buy_in))}` : ''}${(s.tournament_name || s.name) ? `&description=${encodeURIComponent(s.tournament_name || s.name)}` : ''}`}
                                    style={{ fontSize: '12px', fontWeight: '600', color: '#38bdf8', textDecoration: 'underline' }}
                                  >
                                    Log Entry
                                  </a>
                                  {s.structure_sheet_url && /^https?:\/\//i.test(String(s.structure_sheet_url).trim()) && (
                                    <a
                                      href={String(s.structure_sheet_url).trim()}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      style={{ fontSize: '12px', fontWeight: '600', color: '#7dd3fc', textDecoration: 'underline' }}
                                    >
                                      Structure PDF
                                    </a>
                                  )}
                                  <button type="button" className="venue-row-report" onClick={function () { openVenueReport('time', [dayName, formatTime(s.start_time), s.buy_in ? formatMoney(s.buy_in) : null, s.tournament_name || s.name].filter(Boolean).join(' ')); }}>
                                    Report
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        });
                      })}
                    </tbody>
                  </table>
                </div>
                {!allSchedule && !nightlyOnly && Object.values(groupedSchedules).flat().length > FIRST_SCHEDULE_ROWS && (
                  <button type="button" className="section-action-btn venue-schedule-more" onClick={() => setAllSchedule(true)}>
                    Show All {Object.values(groupedSchedules).flat().length} Tournaments
                  </button>
                )}
              </PokerNearMePanelShell>
            )}

            {/* Usual weekly games: only for a room with no confirmed date, and
                never styled or worded as one. */}
            {(!groupedSchedules || Object.keys(groupedSchedules || {}).length === 0)
              && Array.isArray(venue.usual_tournaments) && venue.usual_tournaments.length > 0 && (
              <PokerNearMePanelShell as="section" id="usual-tournaments" className="tournaments-section venue-console-body">
                <h2 className="section-title" style={{ margin: '0 0 8px' }}>Usual Weekly Tournaments</h2>
                <p style={{ margin: '0 0 12px', color: '#7dd3fc', fontSize: '14px', fontWeight: 600 }}>
                  No Date Is Confirmed Yet. Call To Confirm Before You Go.
                </p>
                <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '8px' }}>
                  {venue.usual_tournaments.map(function (row) {
                    return (
                      <li key={row.day + row.start_time} style={{ padding: '10px 12px', border: '1px dashed rgba(148, 163, 184, 0.5)', borderRadius: '8px' }}>
                        <strong style={{ display: 'block', color: '#e2e8f0' }}>{'Usually ' + row.day + 's, ' + row.start_time}</strong>
                        <span style={{ display: 'block', color: '#cbd5e1' }}>
                          {row.name}{row.buy_in > 0 && !row.name.includes('$') ? ' - ' + formatMoney(row.buy_in) : row.buy_in === 0 ? ' - Free Entry' : ''}
                        </span>
                        <span style={{ display: 'block', color: '#94a3b8', fontSize: '12px' }}>
                          {row.weeks_seen ? 'Listed ' + row.weeks_seen + ' Of The Last 5 Weeks' : "From The Room's Website, Checked " + new Date(row.checked + 'T12:00:00Z').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </PokerNearMePanelShell>
            )}

            {/* No tournaments fallback */}
            {(!groupedSchedules || Object.keys(groupedSchedules || {}).length === 0)
              && !(Array.isArray(commanderFloor?.active_tournaments) && commanderFloor.active_tournaments.length > 0)
              && !(Array.isArray(commanderFloor?.upcoming_tournaments) && commanderFloor.upcoming_tournaments.length > 0)
              && (venue.has_tournaments || scheduleReference) && (
              <PokerNearMePanelShell as="section" id="tournaments-section" className="tournaments-section venue-console-body">
                <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px', marginBottom: '10px' }}>
                  <h2 className="section-title" style={{ margin: 0 }}>{scheduleReference ? 'Tournament Information' : 'Daily Tournament Schedule'}</h2>
                </div>
                <div className="empty-tournaments">
                  <p>{venueScheduleFreshnessCopy(venue.schedule_freshness, { readError: Boolean(venue.schedule_read_error) }).emptyMessage}</p>
                  {scheduleReference ? (
                    <>
                      <p>Confirm The Date, Host Address And Entry Rules Before You Travel.</p>
                      <a className="pnm-console-cta pnm-console-cta--primary" href={scheduleReference.url}
                        target="_blank" rel="noopener noreferrer">{scheduleReference.label}</a>
                    </>
                  ) : venue.poker_atlas_url && (
                    <a href={venue.poker_atlas_url} target="_blank" rel="noopener noreferrer" className="pa-link">
                      Check Venue Website For Current Schedule
                    </a>
                  )}
                </div>
              </PokerNearMePanelShell>
            )}

            {/* Schedule Freshness Badge: cites the collector's last verified
                read and says plainly when it is older than
                SCHEDULE_STALE_AFTER_DAYS (venueScheduleFreshness.mjs). */}
            {(function () {
              var freshnessCopy = venueScheduleFreshnessCopy(venue.schedule_freshness, { timeZone: venueZone });
              if (!freshnessCopy.badge) return null;
              return (
                <div
                  className={'last-scraped-badge' + (freshnessCopy.isStale ? ' is-stale' : '')}
                  data-schedule-freshness={venue.schedule_freshness ? venue.schedule_freshness.status : 'unknown'}
                >
                  <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#86daff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '4px', verticalAlign: 'middle' }} aria-hidden="true">
                    <circle cx="12" cy="12" r="10" />
                    <polyline points="12 6 12 12 16 14" />
                  </svg>
                  {freshnessCopy.badge}
                </div>
              );
            })()}

            {/* Venue News & Updates Section */}
            {venue.venue_news && venue.venue_news.length > 0 && (
              <section className="venue-news-section">
                <h2 className="section-title">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#00D4FF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '8px', verticalAlign: 'middle' }}>
                    <path d="M4 22h16a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H8a2 2 0 0 0-2 2v16a2 2 0 0 1-2 2Zm0 0a2 2 0 0 1-2-2v-9c0-1.1.9-2 2-2h2" />
                    <path d="M18 14h-8" />
                    <path d="M15 18h-5" />
                    <path d="M10 6h8v4h-8V6Z" />
                  </svg>
                  News &amp; Updates
                  <span className="live-count-badge" style={{ background: 'rgba(0, 212, 255, 0.12)', color: '#00D4FF', borderColor: '#00D4FF40' }}>{venue.venue_news.length}</span>
                </h2>
                <div className="venue-news-grid">
                  {venue.venue_news.map(function (article, idx) {
                    return (
                      <div key={article.id || idx} className="venue-news-card">
                        {safeImageUrl(article.image_url) && (
                          /* The scraper stores a publisher's own image URL verbatim, so it
                             is guarded like any other remote picture. It is also quoted
                             rather than concatenated: a ')' in the URL used to end the
                             CSS token early and break the rule. */
                          <div
                            className="news-card-image"
                            style={{ backgroundImage: `url(${JSON.stringify(safeImageUrl(article.image_url)).slice(1, -1)})` }}
                          />
                        )}
                        <div className="news-card-content">
                          <h3 className="news-card-title">{article.title}</h3>
                          {article.content && (
                            <p className="news-card-excerpt">{article.content.length > 150 ? article.content.substring(0, 150) + '...' : article.content}</p>
                          )}
                          <div className="news-card-footer">
                            {article.published_at && (
                              <span className="news-card-date" suppressHydrationWarning>
                                {new Date(article.published_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
                              </span>
                            )}
                            {article.source_url && (
                              <a href={article.source_url} target="_blank" rel="noopener noreferrer" className="news-card-source">
                                Source
                              </a>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* ============================================ */}
            {/* WAITLIST BOARD SECTION (column layout)       */}
            {/* ============================================ */}
            {waitlistData.length > 0 && (
              <section className="waitlist-board-section">
                <h2 className="section-title">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#00D4FF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '8px', verticalAlign: 'middle' }}>
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                  </svg>
                  {venue && venue.name ? venue.name + ' Waiting List' : 'Club Commander Waiting List'}
                  <span className="live-count-badge" style={{ background: 'rgba(134, 218, 255, 0.12)', color: '#bfe6ff', borderColor: 'rgba(134, 218, 255, 0.35)' }}>Live</span>
                </h2>

                <div className="waitlist-board">
                  {waitlistData.map(function (wl, colIdx) {
                    var tabColors = ['#ffffff', '#7dd3fc', '#2196F3', '#13a4ec', '#2782b0', '#F44336', '#00BCD4'];
                    var tabColor = tabColors[colIdx % tabColors.length];
                    var gameLabel = (wl.stakes || '') + ' ' + formatGameType(wl.game_type);

                    return (
                      <div key={gameLabel + '-' + colIdx} className="waitlist-column">
                        <div className="waitlist-column-header" style={{ background: tabColor }}>
                          <span className="waitlist-column-title">{gameLabel.trim()}</span>
                        </div>
                        <div className="waitlist-column-body">
                          {(wl.players || []).slice(0, 15).map(function (player, idx) {
                            return (
                              <div key={player.id || idx}
                                className={'waitlist-player-row' + (player.status === 'called' ? ' called' : '')}>
                                <span className="waitlist-player-name">{(player.player_name || 'Player').toUpperCase()}</span>
                              </div>
                            );
                          })}
                          {(wl.players || []).length > 15 && (
                            <div className="waitlist-overflow">+{wl.players.length - 15} More</div>
                          )}
                        </div>
                        <div className="waitlist-column-footer">
                          Total Count: {wl.count || (wl.players || []).length}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="waitlist-join-link">
                  <a href={'/hub/commander/waitlist/' + id} className="waitlist-join-btn">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M16 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                      <circle cx="8.5" cy="7" r="4" />
                      <line x1="20" y1="8" x2="20" y2="14" />
                      <line x1="23" y1="11" x2="17" y2="11" />
                    </svg>
                    Join The Waitlist
                  </a>
                  <p className="waitlist-powered-by">Powered By Club Commander</p>
                </div>
              </section>
            )}

            {venue?.commander_enabled && waitlistData.length === 0 && (
              <section className="waitlist-board-section" data-testid="commander-open-waitlist-cta">
                <div className="waitlist-join-link" style={{ marginTop: 0 }}>
                  {waitlistRead.loading && <p role="status">Checking Waitlist…</p>}
                  {(waitlistRead.failed || !commanderId) && <p role="status">Waitlist Availability Unknown</p>}
                  <a href={'/hub/commander/waitlist/' + id} className="waitlist-join-btn">
                    Join Live Waitlist
                  </a>
                  <p className="waitlist-powered-by">Live Seats Powered By Club Commander</p>
                </div>
              </section>
            )}

            {/* ============================================ */}
            {/* LIVE GAMES SECTION                           */}
            {/* ============================================ */}
            {quietRows.length > 0 && (
              <section className="venue-quiet-group" aria-labelledby="venue-quiet-title" data-venue-quiet-group="true">
                <h2 id="venue-quiet-title" className="venue-quiet-group__title">Not Yet Available</h2>
                <ul className="venue-quiet-group__list">
                  {quietRows.map(function (row) {
                    return (
                      <li key={row.key} id={row.anchor || undefined} className="venue-quiet-row" data-quiet-section={row.key}>
                        <span className="venue-quiet-row__copy">
                          <span className="venue-quiet-row__label">{row.label}</span>
                          <span className="venue-quiet-row__note">{row.note}</span>
                        </span>
                        {row.action ? (
                          <button type="button" className="venue-quiet-row__action" onClick={row.action.onClick}>{row.action.label}</button>
                        ) : null}
                      </li>
                    );
                  })}
                </ul>
              </section>
            )}

            {!liveGamesQuiet && (
            <PokerNearMePanelShell as="section" className="live-games-section venue-console-body" id="live-games-section">
              <div className="section-header-row">
                <h2 className="section-title">
                  <PokerNearMeConsoleIcon name="live-games" />
                  Live Games
                  {liveGames.length > 0 && (
                    <span className="live-count-badge">{liveGames.length} Active</span>
                  )}
                </h2>
                <button
                  className="section-action-btn"
                  onClick={function () { setReportError(''); setShowReportGame(!showReportGame); }}
                >
                  {showReportGame ? 'Cancel' : 'Report a Game'}
                </button>
              </div>

              {/* Report Game Form */}
              {showReportGame && (
                <form className="inline-form" onSubmit={handleReportGame}>
                  <div className="form-row">
                    <div className="form-group">
                      <label className="form-label">Game Type</label>
                      <select
                        className="form-select"
                        value={reportForm.game_type}
                        onChange={function (e) { setReportForm(Object.assign({}, reportForm, { game_type: e.target.value })); }}
                      >
                        <option value="NL Holdem">NL Hold&apos;Em</option>
                        <option value="PLO">PLO</option>
                        <option value="PLO8">PLO8</option>
                        <option value="Mixed">Mixed</option>
                        <option value="Stud">Stud</option>
                        <option value="Other">Other</option>
                      </select>
                    </div>
                    <div className="form-group">
                      <label className="form-label">Stakes *</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="Example: 1/2, 2/5"
                        value={reportForm.stakes}
                        onChange={function (e) { setReportForm(Object.assign({}, reportForm, { stakes: e.target.value })); }}
                        required
                      />
                    </div>
                  </div>
                  <div className="form-row">
                    <div className="form-group">
                      <label className="form-label">Tables</label>
                      <input
                        type="number"
                        className="form-input"
                        min="1"
                        max="99"
                        value={reportForm.table_count}
                        onChange={function (e) { setReportForm(Object.assign({}, reportForm, { table_count: e.target.value })); }}
                      />
                    </div>
                    <div className="form-group">
                      <label className="form-label">Wait (Mins)</label>
                      <input
                        type="number"
                        className="form-input"
                        min="0"
                        placeholder="Optional"
                        value={reportForm.wait_time}
                        onChange={function (e) { setReportForm(Object.assign({}, reportForm, { wait_time: e.target.value })); }}
                      />
                    </div>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Notes</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="Optional Notes..."
                      value={reportForm.notes}
                      onChange={function (e) { setReportForm(Object.assign({}, reportForm, { notes: e.target.value })); }}
                    />
                  </div>
                  {reportError && (
                    <div role="alert" style={{
                      background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.4)',
                      borderRadius: 0, padding: '10px 14px', marginBottom: 12,
                      color: '#ef4444', fontSize: 13, fontWeight: 600,
                    }}>
                      {reportError}
                    </div>
                  )}
                  <button type="submit" className="form-submit-btn" disabled={reportSubmitting || !reportForm.stakes.trim()}>
                    {reportSubmitting ? 'Submitting...' : 'Submit Report'}
                  </button>
                </form>
              )}

              {/* Live Games List */}
              {liveGames.length > 0 ? (
                <div className="live-games-grid">
                  {liveGames.map(function (game, idx) {
                    return (
                      <div key={game.id || idx} className="live-game-card">
                        <div className="live-game-header">
                          <span className="live-game-type">{formatGameType(game.game_type)}</span>
                          <span className="live-game-stakes">{game.stakes}</span>
                        </div>
                        <div className="live-game-details">
                          {game.table_count && (
                            <span className="live-game-detail">
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
                              </svg>
                              {game.table_count} {game.table_count === 1 ? 'table' : 'tables'}
                            </span>
                          )}
                          {(game.wait_time !== null && game.wait_time !== undefined) && (
                            <span className="live-game-detail" style={{ color: getWaitTimeColor(game.wait_time) }}>
                              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                                <circle cx="12" cy="12" r="10" />
                                <polyline points="12 6 12 12 16 14" />
                              </svg>
                              {game.wait_time} Mins
                            </span>
                          )}
                        </div>
                        {game.notes && (
                          <p className="live-game-notes">{game.notes}</p>
                        )}
                        {game.created_at && (
                          <span className="live-game-time">Reported {timeAgo(game.created_at)}</span>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="empty-section-card">
                  <PokerNearMeConsoleIcon name="live-games" />
                  <p>No Live Game Reports. Be The First To Report What&apos;S Running!</p>
                </div>
              )}
            </PokerNearMePanelShell>
            )}

            {/* ============================================ */}
            {/* CHECK-INS SECTION                            */}
            {/* ============================================ */}
            {!checkinsQuiet && (
            <section id="checkins-section" className="checkins-section">
              <div className="section-header-row">
                <h2 className="section-title">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#00D4FF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '8px', verticalAlign: 'middle' }}>
                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0 1 18 0z" />
                    <circle cx="12" cy="10" r="3" />
                  </svg>
                  Check-Ins
                  {checkinCount > 0 && (
                    <span className="checkin-count-text">{checkinCount} {checkinCount === 1 ? 'person' : 'people'} Checked In Today</span>
                  )}
                </h2>
                {!hasCheckedIn ? (
                  <button
                    className="section-action-btn checkin-btn"
                    onClick={function () { setShowCheckinForm(!showCheckinForm); }}
                  >
                    {showCheckinForm ? 'Cancel' : 'Check In'}
                  </button>
                ) : (
                  <span className="checked-in-badge">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#7dd3fc" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                    Checked In
                  </span>
                )}
              </div>

              {/* Who's Here Indicator */}
              {whosHere.total > 0 && (
                <div style={{
                  display: 'flex', alignItems: 'center', gap: 10, padding: '10px 14px',
                  background: 'rgba(0,212,255,0.06)', border: '1px solid rgba(0,212,255,0.15)',
                  borderRadius: 0, marginBottom: 12
                }}>
                  <div style={{ display: 'flex' }}>
                    {whosHere.people.slice(0, 4).map(function(p, i) {
                      return (
                        <div key={p.user_id || i} style={{
                          width: 30, height: 30, borderRadius: '50%',
                          background: p.avatar_url ? 'transparent' : 'rgba(0,212,255,0.2)',
                          border: whosHere.friends.some(function(f) { return f.user_id === p.user_id; }) ? '2px solid #7dd3fc' : '2px solid rgba(255,255,255,0.2)',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          marginLeft: i > 0 ? -8 : 0, overflow: 'hidden', fontSize: 12, fontWeight: 700,
                          color: '#00D4FF', zIndex: 4 - i, position: 'relative'
                        }}>
                          <img
                            src={resolveAvatarDisplay(p.avatar_url, p.full_name || p.user_name)}
                            alt=""
                            loading="lazy"
                            onError={handleAvatarImageError}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                          />
                        </div>
                      );
                    })}
                    {whosHere.total > 4 && (
                      <div style={{
                        width: 30, height: 30, borderRadius: '50%', background: 'rgba(0,212,255,0.15)',
                        border: '2px solid rgba(255,255,255,0.15)', display: 'flex', alignItems: 'center',
                        justifyContent: 'center', marginLeft: -8, fontSize: 12, fontWeight: 700, color: '#00D4FF'
                      }}>+{whosHere.total - 4}</div>
                    )}
                  </div>
                  <div style={{ flex: 1, fontSize: 13, color: '#c8d6e5' }}>
                    <strong style={{ color: '#00D4FF' }}>{whosHere.total}</strong> {whosHere.total === 1 ? 'person' : 'people'} Here Now
                    {whosHere.friends.length > 0 && (
                      <span style={{ color: '#7dd3fc', fontWeight: 600 }}>
                        {' '}· {whosHere.friends.length} {whosHere.friends.length === 1 ? 'friend' : 'friends'}
                      </span>
                    )}
                  </div>
                </div>
              )}

              {checkinConfirm && <WasThisRight venueId={id} onWrong={function () { setReportTarget({ field: 'other', tournament: null }); }} />}

              {/* Check-in Confirmation */}
              {checkinConfirm && (
                <div className="checkin-confirm-banner" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10, justifyContent: 'space-between' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#7dd3fc" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                    Checked In! Only Your Friends Can See It Is You.
                  </div>
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                    <button
                      type="button"
                      data-review-after-checkin
                      onClick={function () { setReviewOpenRequest(function (n) { return n + 1; }); openQuietSection('reviews-section'); }}
                      style={{
                        background: 'rgba(0,212,255,0.15)', border: '1px solid rgba(0,212,255,0.3)',
                        borderRadius: 0, padding: '6px 10px', color: '#00D4FF',
                        fontSize: 12, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap'
                      }}
                    >
                      Rate This Room
                    </button>
                    <button
                      type="button"
                      onClick={function () { openQuietSection('photos-section'); }}
                      style={{
                        background: 'rgba(0,212,255,0.15)', border: '1px solid rgba(0,212,255,0.3)',
                        borderRadius: 0, padding: '6px 10px', color: '#00D4FF',
                        fontSize: 12, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap'
                      }}
                    >
                      Add A Photo
                    </button>
                    <Link
                      href={`/hub/bankroll-manager?view=log-session&category=cash${venue?.id ? `&venue_id=${encodeURIComponent(String(venue.id))}` : ''}&venue_name=${encodeURIComponent(venue?.name || '')}`}
                      style={{
                        background: 'rgba(56,189,248,0.18)', border: '1px solid rgba(56,189,248,0.4)',
                        borderRadius: 0, padding: '6px 10px', color: '#7dd3fc',
                        fontSize: 12, fontWeight: 700, textDecoration: 'none', whiteSpace: 'nowrap'
                      }}
                    >
                      Log Session
                    </Link>
                    <button
                      type="button"
                      onClick={function() { router.push('/hub/social-media?checkin_venue=' + encodeURIComponent(venue?.name || '') + '&checkin_id=' + id); }}
                      style={{
                        background: 'rgba(0,212,255,0.15)', border: '1px solid rgba(0,212,255,0.3)',
                        borderRadius: 0, padding: '6px 10px', color: '#00D4FF',
                        fontSize: 12, fontWeight: 700, cursor: 'pointer', whiteSpace: 'nowrap'
                      }}
                    >
                      Share To Feed
                    </button>
                  </div>
                </div>
              )}

              {/* Check-in Form */}
              {showCheckinForm && !hasCheckedIn && (
                <form className="inline-form" onSubmit={handleCheckin}>
                  <div className="form-row">
                    <div className="form-group" style={{ flex: 1 }}>
                      <label className="form-label">Your Name</label>
                      <input
                        type="text"
                        className="form-input"
                        placeholder="Display Name..."
                        value={checkinName}
                        onChange={function (e) { setCheckinName(e.target.value); }}
                      />
                    </div>
                  </div>
                  <div className="form-group">
                    <label className="form-label">Message (Optional)</label>
                    <input
                      type="text"
                      className="form-input"
                      placeholder="What Are You Playing? Looking For A Game?"
                      value={checkinMessage}
                      onChange={function (e) { setCheckinMessage(e.target.value); }}
                    />
                  </div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 10, minHeight: 44, fontSize: 14 }}>
                    <input type="checkbox" checked={checkinShare} onChange={function (e) { setCheckinShare(e.target.checked); }} />
                    Also Post This To My Feed
                  </label>
                  <button type="submit" className="form-submit-btn" disabled={checkinSubmitting}>
                    {checkinSubmitting ? 'Checking in...' : 'Check In'}
                  </button>
                </form>
              )}

              {/* Check-in List */}
              {checkins.length > 0 ? (
                <div className="checkins-list">
                  {checkins.map(function (ci, idx) {
                    return (
                      <div key={ci.id || idx} className="checkin-item">
                        <div className="checkin-avatar" style={{ overflow: 'hidden', background: '#1a1a2e' }}>
                          <img
                            src={resolveAvatarDisplay(ci.avatar_url, ci.user_name)}
                            alt=""
                            loading="lazy"
                            onError={handleAvatarImageError}
                            style={{ width: '100%', height: '100%', objectFit: 'cover', borderRadius: '50%' }}
                          />
                        </div>
                        <div className="checkin-info">
                          <span className="checkin-name">{ci.user_name || 'Anonymous'}</span>
                          {ci.message && <span className="checkin-msg">{ci.message}</span>}
                        </div>
                        <span className="checkin-time">{timeAgo(ci.created_at)}</span>
                      </div>
                    );
                  })}
                </div>
              ) : !showCheckinForm && (
                <div className="empty-section-card">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
                    <circle cx="9" cy="7" r="4" />
                    <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
                    <path d="M16 3.13a4 4 0 0 1 0 7.75" />
                  </svg>
                  <p>No Check-Ins Yet Today. Be The First To Check In!</p>
                </div>
              )}

              {/* Check-In Error Toast */}
              {checkinError && (
                <div style={{
                  background: 'rgba(239,68,68,0.15)', border: '1px solid rgba(239,68,68,0.4)',
                  borderRadius: 0, padding: '10px 14px', marginTop: 12,
                  color: '#ef4444', fontSize: 13, fontWeight: 600,
                  display: 'flex', alignItems: 'center', gap: 8
                }}>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#ef4444" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>
                  {checkinError}
                </div>
              )}
            </section>
            )}

            {/* ============================================ */}
            {/* VENUE LEADERBOARD                           */}
            {/* ============================================ */}
            {venueLeaderboard.length > 0 && (
              <section style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 0, border: '1px solid rgba(255,255,255,0.08)', padding: 16, marginBottom: 16 }}>
                <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 700, color: '#fff', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#38bdf8" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9H4.5a2.5 2.5 0 0 1 0-5H6"/><path d="M18 9h1.5a2.5 2.5 0 0 0 0-5H18"/><path d="M4 22h16"/><path d="M10 14.66V17c0 .55-.47.98-.97 1.21C7.85 18.75 7 20 7 22"/><path d="M14 14.66V17c0 .55.47.98.97 1.21C16.15 18.75 17 20 17 22"/><path d="M18 2H6v7a6 6 0 0 0 12 0V2Z"/></svg>
                  Top Check-In Players
                </h3>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {venueLeaderboard.map(function (leader, idx) {
                    var medal = idx === 0 ? '#ffffff' : idx === 1 ? '#C0C0C0' : idx === 2 ? '#3299cd' : 'rgba(255,255,255,0.2)';
                    return (
                      <div key={leader.user_id} style={{
                        display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px',
                        borderRadius: 0, background: idx < 3 ? 'rgba(56, 189, 248,0.06)' : 'transparent',
                        border: idx < 3 ? '1px solid rgba(56, 189, 248,0.15)' : '1px solid rgba(255,255,255,0.05)'
                      }}>
                        <div style={{
                          width: 28, height: 28, borderRadius: '50%', background: medal,
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                          fontSize: 12, fontWeight: 800, color: idx < 3 ? '#000' : '#fff', flexShrink: 0
                        }}>{idx + 1}</div>
                        <img
                          src={resolveAvatarDisplay(leader.avatar_url, leader.full_name || leader.user_name)}
                          alt=""
                          loading="lazy"
                          onError={handleAvatarImageError}
                          style={{ width: 32, height: 32, borderRadius: '50%', objectFit: 'cover', flexShrink: 0, background: '#1a1a2e' }}
                        />
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ fontSize: 14, fontWeight: 600, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {leader.full_name || leader.user_name}
                          </div>
                          {leader.username && <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)' }}>@{leader.username}</div>}
                        </div>
                        <div style={{ fontSize: 14, fontWeight: 700, color: '#38bdf8' }}>{leader.count}</div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* ============================================ */}
            {/* 7-DAY ACTIVITY CHART                        */}
            {/* ============================================ */}
            {venueActivity.days.length > 0 && venueActivity.days.some(function(d) { return d.count > 0; }) && (
              <section style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 0, border: '1px solid rgba(255,255,255,0.08)', padding: 16, marginBottom: 16 }}>
                <h3 style={{ margin: '0 0 12px', fontSize: 16, fontWeight: 700, color: '#fff', display: 'flex', alignItems: 'center', gap: 8 }}>
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#7dd3fc" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 3v18h18"/><path d="m19 9-5 5-4-4-3 3"/></svg>
                  7-Day Check-In Activity
                </h3>
                <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 80 }}>
                  {venueActivity.days.map(function (d) {
                    var pct = venueActivity.maxCount > 0 ? (d.count / venueActivity.maxCount) * 100 : 0;
                    return (
                      <div key={d.date} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4 }}>
                        <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.5)', fontWeight: 600 }}>{d.count || ''}</span>
                        <div style={{
                          width: '100%', minHeight: 4, height: Math.max(4, pct * 0.7) + 'px',
                          borderRadius: 3, background: d.count > 0 ? 'linear-gradient(180deg, #0369a1, #0369a1)' : 'rgba(255,255,255,0.05)',
                          transition: 'height 0.3s ease'
                        }} />
                        <span style={{ fontSize: 12, color: 'rgba(255,255,255,0.4)' }}>{d.dayName}</span>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* ============================================ */}
            {/* POPULAR HOURS (REPLACED WITH PeakHoursHeatmap) */}
            {/* ============================================ */}
            <section hidden={popularTimesQuiet || undefined} className="venue-popular-times" style={{ background: 'rgba(255,255,255,0.03)', borderRadius: 0, border: '1px solid rgba(255,255,255,0.08)', padding: 16, marginBottom: 16, position: 'relative' }}>
              <h3 style={{ margin: '0 0 4px', fontSize: 16, fontWeight: 700, color: '#fff', display: 'flex', alignItems: 'center', gap: 8 }}>
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#86daff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                Popular Times Heatmap
              </h3>
              
              {/* While the server has not said no, the heatmap shows its own loading line. */}
              {!lowerNear ? null : !isVip && !vipLoading && !vipUnread ? (
                <div style={{ position: 'relative', minHeight: 220 }}>
                  <div style={{ filter: 'blur(8px)', opacity: 0.5, pointerEvents: 'none' }}>
                    <PeakHoursHeatmap venueId={id} behindLock onAvailabilityChange={onPopularTimesAvailability} />
                  </div>
                  <div style={{
                    position: 'absolute', top: 0, left: 0, right: 0, bottom: 0,
                    display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', zIndex: 10
                  }}>
                    <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#bdd0e2" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ marginBottom: 8 }}><rect x="4" y="11" width="16" height="10" rx="1" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
                    <h4 style={{ color: '#fff', margin: '0 0 8px', fontSize: 16, fontWeight: 800 }}>VIP Feature</h4>
                    <p style={{ color: '#a0aec0', fontSize: 13, marginBottom: 16, textAlign: 'center', maxWidth: 220 }}>
                      Upgrade To View Peak Hour Predictions And Avoid Long Wait Lists.
                    </p>
                    <button
                      onClick={() => guardAction(() => {})}
                      className="peak-analytics-upgrade"
                      style={{
                        background: 'linear-gradient(90deg, #2563eb, #1d4ed8)',
                        color: '#ffffff', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: 0, padding: '10px 20px',
                        fontSize: 14, fontWeight: 700, cursor: 'pointer', boxShadow: '0 4px 15px rgba(37, 99, 235, 0.35)'
                      }}
                    >
                      Unlock Peak Analytics
                    </button>
                    {UpgradePopup}
                  </div>
                </div>
              ) : (
                <PeakHoursHeatmap venueId={id} onAvailabilityChange={onPopularTimesAvailability} />
              )}
            </section>

            {/* ============================================ */}
            {/* UNIFIED COMMANDER LIVE FLOOR PANEL           */}
            {/* ============================================ */}
            {venue?.commander_enabled && (
              <section id="commander-live-floor" style={{ marginBottom: 20 }}>
                {floorUnavailable ? (
                  <div role="status">
                    Live Floor Unavailable
                    {commanderId && <button type="button" className="section-action-btn" onClick={fetchCommanderFloor}>Retry Live Floor</button>}
                  </div>
                ) : (
                  <LiveClubFloorPanel
                    key={'floor-' + id}
                    page={{
                      id: venue.social_page_id || null,
                      name: venue.name,
                      slug: venue.social_page_slug || venue.slug || null,
                      linked_venue_id: /^\d+$/.test(String(venue.id ?? '')) ? Number(venue.id) : null,
                      live_summary: commanderFloor?.summary || null,
                    }}
                    floorData={commanderFloor}
                    loading={commanderFloorLoading}
                    user={authUserForRole || null}
                    onRefresh={fetchCommanderFloor}
                    onOpenWaitlistModal={(game) => {
                      setWaitlistSelection({ owner: fetchCommanderFloor, game });
                    }}
                  />
                )}
                <ClubWaitlistModal
                  key={'waitlist-' + id}
                  isOpen={!floorUnavailable && waitlistSelection?.owner === fetchCommanderFloor}
                  onClose={() => setWaitlistSelection(null)}
                  club={{
                    id: venue.social_page_id || venue.id,
                    name: venue.name,
                    slug: venue.social_page_slug || venue.slug || null,
                    linked_venue_id: /^\d+$/.test(String(venue.id ?? '')) ? Number(venue.id) : null,
                    commander_enabled: true,
                    location_city: venue.city,
                    location_state: venue.state,
                    avatar_url: venue.profile_photo_url || venue.logo_url || null,
                    live_summary: commanderFloor?.summary || null,
                  }}
                  initialGame={waitlistSelection?.owner === fetchCommanderFloor ? waitlistSelection.game : null}
                  floorData={commanderFloor}
                  onUpdated={fetchCommanderFloor}
                />
              </section>
            )}

            {/* ============================================ */}
            {/* REVIEWS & RATINGS SECTION (REPLACED WITH VenueReviews) */}
            {/* ============================================ */}
            {lowerNear && /^\d+$/.test(String(venue?.id ?? '')) && venue.venue_type !== 'home_game' && <VenuePhotos venueId={venue.id} venueName={venue.name} />}
            <section id={reviewsQuiet ? undefined : 'reviews-section'} hidden={reviewsQuiet || undefined} className="reviews-section">
              {lowerNear && <VenueReviews venueId={id} venueName={venue?.name} defaultOpen={showReviewForm} openFormRequest={reviewOpenRequest} onAvailabilityChange={onReviewsAvailability} />}
            </section>

            {/* ============================================ */}
            {/* ACTIVITY FEED SECTION                        */}
            {/* ============================================ */}
            {!activityQuiet && (
            <section className="activity-section" id="activity-section">
              <div className="section-header-row">
                <h2 className="section-title">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#00D4FF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '8px', verticalAlign: 'middle' }}>
                    <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
                  </svg>
                  Activity Feed
                </h2>
                {canPostOfficialUpdate && (
                  <button
                    className="section-action-btn"
                    onClick={function () { setShowPostForm(!showPostForm); }}
                  >
                    {showPostForm ? 'Cancel' : 'Post Update'}
                  </button>
                )}
              </div>

              {/* Post Form */}
              {showPostForm && (
                <form className="inline-form" onSubmit={handlePostActivity}>
                  <div className="form-group">
                    <label className="form-label">What Is Happening?</label>
                    <textarea
                      className="form-textarea"
                      rows="3"
                      placeholder="Share An Update About This Venue..."
                      value={postContent}
                      onChange={function (e) { setPostContent(e.target.value); }}
                      required
                    />
                  </div>
                  <button
                    type="submit"
                    className="form-submit-btn"
                    disabled={postSubmitting || !postContent.trim()}
                  >
                    {postSubmitting ? 'Posting...' : 'Post'}
                  </button>
                </form>
              )}

              {/* Activity List */}
              {activities.length > 0 ? (
                <div className="activity-list">
                  {activities.map(function (activity, idx) {
                    var typeStyle = getActivityTypeStyle(activity.activity_type);
                    return (
                      <div key={activity.id || idx} className="activity-card">
                        <div className="activity-header">
                          <span
                            className="activity-type-badge"
                            style={{
                              background: typeStyle.bg,
                              borderColor: typeStyle.border,
                              color: typeStyle.color,
                            }}
                          >
                            {activity.activity_type || 'update'}
                          </span>
                          <span className="activity-time">{timeAgo(activity.created_at)}</span>
                        </div>
                        <p className="activity-content">{activity.content}</p>
                        {activity.likes_count > 0 && (
                          <span className="activity-likes">
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="currentColor" stroke="none">
                              <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
                            </svg>
                            {activity.likes_count}
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              ) : !showPostForm && (
                <div className="empty-section-card">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
                  </svg>
                  <p>No Updates Yet. Follow This Venue For The Latest News!</p>
                </div>
              )}
            </section>
            )}

            {/* ============================================ */}
            {/* LIVE CLUB COMMANDER FREEROLLS SECTION         */}
            {/* ============================================ */}
            {lowerNear && venue?.id && (
              <LiveClubFreerollsBanner
                venueId={venue.id}
                title="Live Club Freerolls At This Room"
              />
            )}

            {/* ============================================ */}
            {/* PROMOTIONS SECTION                            */}
            {/* ============================================ */}
            {(roomPromotionsUnavailable || publicPromotionsUnavailable) && (
              <div role="status">
                Some Promotions Are Unavailable
                <button type="button" className="section-action-btn" onClick={() => {
                  if (roomPromotionsUnavailable) fetchCommanderFloor();
                  if (publicPromotionsUnavailable) promoRead.refresh();
                }}>Retry Promotions</button>
              </div>
            )}
            {promotions.length > 0 && (
              <section className="promotions-section">
                <div className="section-header-row">
                  <h2 className="section-title">
                    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#00D4FF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '8px', verticalAlign: 'middle' }}>
                      <polyline points="20 12 20 22 4 22 4 12" />
                      <rect x="2" y="7" width="20" height="5" />
                      <line x1="12" y1="22" x2="12" y2="7" />
                      <path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z" />
                      <path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z" />
                    </svg>
                    Promotions
                  </h2>
                  <Link href="/hub/promotions" legacyBehavior>
                    <a className="section-action-btn">View All</a>
                  </Link>
                </div>
                <div className="promotions-list">
                  {promotions.map(function (promo) {
                    const promoKind = promo.promotion_type || promo.promo_type || '';
                    const badgeLabel = promoKind === 'jackpot'
                      ? 'Progressive Jackpot'
                      : promoKind === 'high_hand'
                        ? 'High Hand'
                        : 'Promotion';
                    const bodyText = promo.content || promo.description || '';
                    return (
                      <div key={promo.id} className="promo-card">
                        <div className="promo-header">
                          <span className="promo-badge">{badgeLabel}</span>
                          {promo.created_at ? <span className="promo-time">{timeAgo(promo.created_at)}</span> : null}
                        </div>
                        {promo.title && <h3 className="promo-title">{promo.title}</h3>}
                        {bodyText && <p className="promo-content">{bodyText}</p>}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* PLAYER NOTES (2026-12-01): recent-visit notes, newest first.
                Names follow the check-in privacy rule (venuePlayerNotes.mjs). */}
            {lowerNear && id && (
              <VenuePlayerNotes
                venueId={id}
                timeZone={venueZone}
                onSignIn={function () { router.push('/auth/login?redirect=' + encodeURIComponent('/hub/venues/' + id)); }}
              />
            )}

            {reportTarget && (
              <VenueReportProblem
                venueId={id}
                venueName={venue.name}
                initialField={reportTarget.field}
                tournament={reportTarget.tournament}
                onClose={closeVenueReport}
              />
            )}

            {/* ============================================ */}
            {/* RELATED TOURS & SERIES SECTION                */}
            {/* ============================================ */}
            {relatedSeries.length > 0 && (
              <section className="related-series-section">
                <h2 className="section-title">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#00D4FF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '8px', verticalAlign: 'middle' }}>
                    <path d="M6 9H4.5a2.5 2.5 0 0 1 0-5C7 4 7 7 7 7" />
                    <path d="M18 9h1.5a2.5 2.5 0 0 0 0-5C17 4 17 7 17 7" />
                    <path d="M4 22h16" />
                    <path d="M10 22V2h4v20" />
                    <path d="M8 9h8" />
                  </svg>
                  Tournament Series At This Venue
                </h2>
                {(function () {
                  var seriesAt = newestTimestamp(relatedSeries.map(function (row) { return row.last_scraped || row.scrape_timestamp || row.updated_at; }));
                  var copy = lastCheckedCopy(seriesAt, { timeZone: venueZone });
                  return copy ? <p className="bravo-live-updated" data-last-checked="true"><time dateTime={seriesAt}>{copy}</time></p> : null;
                })()}
                <div className="related-series-list">
                  {relatedSeries.map(function (s) {
                    return (
                      <Link key={s.id} href={'/hub/series/' + s.id} legacyBehavior>
                        <a className="related-series-card">
                          <div className="related-series-info">
                            <span className="related-series-tour">{s.tour || 'Tour'}</span>
                            <span className="related-series-name">{s.name}</span>
                            <span className="related-series-dates">{formatDateRange(s.start_date, s.end_date)}</span>
                          </div>
                          <div className="related-series-meta">
                            {Number(s.total_events) > 0 && <span className="related-series-events">{s.total_events} Events</span>}
                            {Number(s.main_event_buyin) > 0 && <span className="related-series-buyin">ME: {formatMoney(s.main_event_buyin)}</span>}
                          </div>
                          <svg className="related-series-arrow" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="9 18 15 12 9 6" />
                          </svg>
                        </a>
                      </Link>
                    );
                  })}
                </div>
              </section>
            )}

            {/* The sign-up invitation comes after the room itself. It used to sit above the games. */}
            <SmarterAccountUnlockGate
              variant="live-venue-intel"
              context={`venue-${String(id || 'detail')}`}
              title={`See Live Waitlists, Peak Hours & Seat Alerts At ${venue?.name || 'This Poker Room'} Free`}
              redirectPath={`/hub/venues/${id || ''}`}
            />
            <SmarterConversionCta
              eyebrow="Free Live Poker Room Companion"
              title="Check In Live, Track Waitlists & Log Sessions Free"
              description="Join Smarter.Poker Free To Check In, Save Rooms, See Which Friends Are Going, And Track Your Results."
              primaryLabel="Create Free Account"
              primaryHref={`/auth/signup?redirect=${encodeURIComponent(`/hub/venues/${id || ''}`)}&src=venue`}
              secondaryLabel="Sign In"
              secondaryHref={`/auth/login?redirect=${encodeURIComponent(`/hub/venues/${id || ''}`)}`}
              highlights={['Free Account', 'Room Alerts', 'Bankroll Tracker']}
            />

            {/* Conversational People Also Ask (AEO FAQ Section).
                AN ACCORDION, ONE OPEN AT A TIME (2026-11-28). Every question
                starts closed and opening one closes the last. Each toggle is
                a real <button> with aria-expanded; each answer is rendered
                into the server HTML with the hidden attribute, so crawlers
                read the same text the FAQPage JSON-LD carries. */}
            {venue && (
              <section className="info-section venue-paa-section" aria-label="Frequently Asked Questions">
                <h2 className="section-title">Frequently Asked Questions</h2>
                <div className="venue-faq">
                  {buildVenuePaaQuestions(venue).map(function (item, qIdx) {
                    var open = openFaqIndex === qIdx;
                    var buttonId = 'venue-faq-q-' + qIdx;
                    var panelId = 'venue-faq-a-' + qIdx;
                    return (
                      <div key={qIdx} className="venue-faq__item" data-open={open ? 'true' : 'false'}>
                        <h3 className="venue-faq__question">
                          <button
                            type="button"
                            id={buttonId}
                            className="venue-faq__toggle"
                            aria-expanded={open}
                            aria-controls={panelId}
                            onClick={function () { setOpenFaqIndex(open ? null : qIdx); }}
                          >
                            <span className="venue-faq__label">{item.question}</span>
                            <span className="venue-faq__mark" aria-hidden="true" />
                          </button>
                        </h3>
                        <div id={panelId} className="venue-faq__answer" role="region" aria-labelledby={buttonId} hidden={!open}>
                          <p>{item.answer}</p>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* ============================================ */}
            {/* NEARBY VENUES SECTION                         */}
            {/* ============================================ */}
            {nearbyVenues.length > 0 && (
              <section className="nearby-venues-section">
                <h2 className="section-title">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="#00D4FF" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={{ marginRight: '8px', verticalAlign: 'middle' }}>
                    <circle cx="12" cy="12" r="10" />
                    <line x1="2" y1="12" x2="22" y2="12" />
                    <path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z" />
                  </svg>
                  Nearby Poker Rooms
                </h2>
                <div className="nearby-venues-grid">
                  {nearbyVenues.map(function (nv) {
                    return (
                      <Link key={nv.id} href={'/hub/venues/' + nv.id} legacyBehavior>
                        <a className="nearby-venue-card">
                          <div className="nearby-venue-info">
                            <span className="nearby-venue-name">{nv.name}</span>
                            <span className="nearby-venue-location">
                              {nv.city}{nv.state ? ', ' + nv.state : ''}
                            </span>
                            {nv.venue_type && (
                              <span className="nearby-venue-type">{VENUE_TYPE_LABELS[nv.venue_type] || nv.venue_type}</span>
                            )}
                          </div>
                          {nv.distance_km != null && (
                            <span className="nearby-venue-distance">
                              {formatDistance(nv.distance_km * 0.621371, distanceUnit)
                                || (nv.distance_km < 1.6
                                  ? (nv.distance_km * 0.621371).toFixed(1) + ' mi'
                                  : Math.round(nv.distance_km * 0.621371) + ' mi')}
                            </span>
                          )}
                          <svg className="nearby-venue-arrow" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                            <polyline points="9 18 15 12 9 6" />
                          </svg>
                        </a>
                      </Link>
                    );
                  })}
                </div>
              </section>
            )}
            {lowerNear && venue.venue_type !== 'home_game' && <FoundIt venueId={venue.id} />}
            {/* This room comes first; where the player has been sits with the other rooms. */}
            <PokerNearMeRecentRail currentHref={'/hub/venues/' + encodeURIComponent(String(id))} />

            {/* ============================================ */}
            {/* CLAIM THIS PAGE SECTION                      */}
            {/* ============================================ */}
            {lowerNear && venue.venue_type !== 'home_game' && venue.is_claimed !== true && venueContributionAccess?.is_claimed !== true && (
              <VenueOwnerClaimCard venue={venue} views={pageViews} />
            )}
            {venue.venue_type !== 'home_game' && (
              <div id="venue-contributions-section">
                {pageViews > 0 && Object.values(venueContributionAccess?.permissions || {}).some(Boolean) && (
                  <p data-testid="manager-venue-views" style={{ margin: '0 0 12px', fontSize: '15px', fontWeight: 700, color: '#f8fafc' }}>
                    Your Page Was Opened {pageViews.toLocaleString('en-US')} Times In The Last 30 Days.
                  </p>
                )}
                {canEditVenueGames && <ConfirmRoom venueId={venue.id} hours={venue.hours} phone={venue.phone} stakes={venue.stakes_cash} />}
                {venueContributionAccess?.permissions?.can_view_analytics === true && <RoomWeek venueId={venue.id} />}
                <VenueContributions key={id} venue={venue} onAccessChange={function (access) {
                  setVenueContributionAccess(access);
                  setClaimStatus(access?.claim?.status || null);
                  if (access?.permissions?.can_edit_games !== true) setShowScheduleEditor(false);
                }} />
              </div>
            )}

            <div style={{ margin: '18px 0' }}>
              <PreSessionWarmupCard
                contextLabel="Warm Up For Tonight's Room"
                venueName={venue?.name}
                gameFormat="live"
                compact
              />
            </div>

            <div style={{ margin: '0 0 18px' }}>
              <Link
                href="/hub/poker-academy?walkthrough=1"
                data-venue-academy-walkthrough="true"
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: 12,
                  padding: '14px 16px',
                  borderRadius: 6,
                  background: 'linear-gradient(135deg, rgba(0, 212, 255, 0.1) 0%, rgba(11, 18, 32, 0.94) 68%, rgba(56, 189, 248, 0.08) 100%)',
                  border: '1px solid rgba(56, 189, 248, 0.34)',
                  color: '#F8FAFC',
                  textDecoration: 'none',
                  minHeight: 48,
                }}
              >
                <span style={{ display: 'grid', gap: 2, flex: '1 1 240px', minWidth: 0 }}>
                  <span style={{ fontSize: 12, fontWeight: 800, letterSpacing: '0.05em', color: '#00D4FF' }}>
                    Zero-To-Hero Poker Academy {'\u00B7'} Live Room Prep
                  </span>
                  <span style={{ fontSize: 14, fontWeight: 800, lineHeight: 1.35, color: '#F8FAFC' }}>
                    First Time Playing Live? Take The 2-Min Casino Walkthrough &amp; Rack-To-Seat Checklist {'\u2192'}
                  </span>
                </span>
                <span
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '6px 12px',
                    borderRadius: 6,
                    background: 'rgba(0, 212, 255, 0.16)',
                    border: '1px solid rgba(0, 212, 255, 0.42)',
                    color: '#BAE6FD',
                    fontSize: 12.5,
                    fontWeight: 800,
                    whiteSpace: 'nowrap',
                  }}
                >
                  Open Walkthrough
                </span>
              </Link>
            </div>

            <VenueMobileActionBar
              venue={venue}
              locationConflict={locationConflict}
              onReportProblem={function () { openVenueReport('other', null); }}
            />
          </>
        )}
      </main>

      <style suppressHydrationWarning dangerouslySetInnerHTML={{ __html: `
        /* Metal UI Variables */
        :root {
          --metal-dark: #0a0a15;
          --metal-base: #0d1117;
          --metal-mid: #1a2332;
          --metal-highlight: #3d4f5f;
          --neon-cyan: #00D4FF;
          --neon-cyan-glow: rgba(0, 212, 255, 0.6);
          --metal-gradient: linear-gradient(180deg, #3d4f5f 0%, #1a2332 50%, #0d1117 100%);
          --glow-cyan: 0 0 10px var(--neon-cyan), 0 0 20px var(--neon-cyan-glow);
        }

        /* ═══ CASH GAME SCHEDULE ═══ */
        .cash-game-schedule-section {
          background: var(--metal-bg, #0d1117);
          border: 1px solid rgba(0, 212, 255, 0.12);
          border-radius: 0;
          padding: 20px;
          margin: 0 16px 20px;
        }
        .game-schedule-grid {
          display: flex;
          flex-direction: column;
          gap: 8px;
          margin-top: 12px;
        }
        .game-schedule-day {
          background: rgba(255, 255, 255, 0.02);
          border: 1px solid rgba(255, 255, 255, 0.06);
          border-radius: 0;
          padding: 12px 16px;
          transition: all 0.2s;
        }
        .game-schedule-day.today {
          border-color: rgba(0, 212, 255, 0.3);
          background: rgba(0, 212, 255, 0.04);
          box-shadow: 0 0 20px rgba(0, 212, 255, 0.06);
        }
        .game-schedule-day.empty {
          opacity: 0.4;
        }
        .game-schedule-day-header {
          display: flex;
          align-items: center;
          gap: 8px;
          margin-bottom: 8px;
        }
        .game-schedule-day-name {
          font-size: 14px;
          font-weight: 700;
          color: #e4e8f0;
          margin: 0;
          text-transform: capitalize;
        }
        .game-schedule-day-count {
          font-size:12px;
          color: rgba(200, 214, 229, 0.5);
          font-weight: 600;
          margin-left: auto;
        }
        .game-schedule-entries {
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .game-schedule-entry {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 8px 12px;
          background: rgba(255, 255, 255, 0.03);
          border-radius: 0;
          border: 1px solid rgba(255, 255, 255, 0.04);
          flex-wrap: wrap;
        }
        .game-schedule-entry-main {
          display: flex;
          align-items: center;
          gap: 10px;
          flex: 1;
          min-width: 0;
        }
        .game-schedule-game-name {
          font-size: 14px;
          font-weight: 700;
          color: #38bdf8;
          white-space: nowrap;
        }
        .game-schedule-time {
          font-size: 12px;
          color: rgba(200, 214, 229, 0.6);
          white-space: nowrap;
        }
        .game-schedule-notes {
          font-size:12px;
          color: rgba(200, 214, 229, 0.45);
          font-style: italic;
        }
        .game-schedule-no-games {
          font-size: 12px;
          color: rgba(200, 214, 229, 0.3);
          font-style: italic;
        }
        .game-schedule-empty {
          text-align: center;
          padding: 24px 16px;
          color: rgba(200, 214, 229, 0.5);
          font-size: 14px;
        }
        .game-schedule-empty p { margin: 0 0 12px; }
        .game-schedule-delete-btn {
          padding: 4px 10px;
          border-radius: 0;
          border: 1px solid rgba(239, 68, 68, 0.3);
          background: rgba(239, 68, 68, 0.1);
          color: #ef4444;
          font-size:12px;
          font-weight: 600;
          cursor: pointer;
          font-family: inherit;
          transition: all 0.15s;
          flex-shrink: 0;
        }
        .game-schedule-delete-btn:hover {
          background: rgba(239, 68, 68, 0.2);
          border-color: rgba(239, 68, 68, 0.5);
        }
        .game-schedule-editor {
          margin-top: 16px;
          padding: 16px;
          background: rgba(0, 212, 255, 0.04);
          border: 1px solid rgba(0, 212, 255, 0.15);
          border-radius: 0;
        }
        .editor-subtitle {
          font-size: 14px;
          font-weight: 700;
          color: #00D4FF;
          margin: 0 0 12px;
        }
        .editor-row {
          display: flex;
          gap: 10px;
          margin-bottom: 10px;
          flex-wrap: wrap;
        }
        .editor-row .form-group {
          flex: 1;
          min-width: 120px;
        }
        .schedule-add-btn {
          padding: 10px 24px;
          border-radius: 0;
          border: 1px solid rgba(0, 212, 255, 0.3);
          background: rgba(0, 212, 255, 0.12);
          color: #00D4FF;
          font-size: 14px;
          font-weight: 700;
          cursor: pointer;
          font-family: inherit;
          transition: all 0.2s;
          width: 100%;
        }
        .schedule-add-btn:hover:not(:disabled) {
          background: rgba(0, 212, 255, 0.2);
          box-shadow: 0 0 20px rgba(0, 212, 255, 0.15);
        }
        .schedule-add-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }

        .venue-page {
          min-height: 100vh;
          background: linear-gradient(180deg, #030712 0%, #0f172a 100%);
          font-family: 'Rajdhani', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
          color: #e2e8f0;
          padding-bottom: 72px;
        }
        @media (max-width: 768px) {
          .venue-page {
            padding-bottom: calc(116px + env(safe-area-inset-bottom, 0px));
          }
        }

        /* Let wrapped action rows contribute their actual height at the end
           of the page. The shared spacer already clears the world footer. */
        @media (max-width: 768px) {
          [data-sp-scroll-shell="docked"] .venue-page .venue-mobile-sticky-bar {
            position: sticky;
            bottom: var(--sp-footer-dock-height);
            padding-bottom: 8px;
          }
          [data-sp-scroll-shell="docked"]:has(> [data-sp-signup-dock]) .venue-page .venue-mobile-sticky-bar {
            bottom: calc(var(--sp-footer-dock-height) + 72px);
          }
          /* The footer slides away while reading; the bar takes its place
             instead of floating over the page. */
          body:has([data-global-bottom-nav][data-footer-hidden="true"]) [data-sp-scroll-shell="docked"]:not(:has(> [data-sp-signup-dock])) .venue-page .venue-mobile-sticky-bar {
            bottom: 0;
            padding-bottom: calc(8px + env(safe-area-inset-bottom, 0px));
          }
        }

        /* Loading State */
        .loading-state {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          min-height: 60vh;
          gap: 16px;
        }
        .loading-state p {
          color: #94a3b8;
          font-size: 15px;
        }
        .spinner {
          width: 36px;
          height: 36px;
          border: 3px solid rgba(0, 212, 255, 0.2);
          border-top-color: #00D4FF;
          border-radius: 50%;
          animation: spin 0.8s linear infinite;
        }
        @keyframes spin {
          to { transform: rotate(360deg); }
        }

        /* Error State */
        .error-state {
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          min-height: 60vh;
          gap: 12px;
          text-align: center;
          padding: 24px;
        }
        .error-icon {
          width: 48px;
          height: 48px;
          border-radius: 50%;
          background: rgba(239, 68, 68, 0.15);
          border: 2px solid #ef4444;
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 24px;
          font-weight: 700;
          color: #ef4444;
        }
        .error-state h2 {
          font-size: 20px;
          color: #f1f5f9;
          margin: 0;
        }
        .error-state p {
          color: #94a3b8;
          font-size: 14px;
          margin: 0;
        }
        .back-link-btn {
          margin-top: 8px;
          padding: 10px 24px;
          background: rgba(0, 212, 255, 0.15);
          border: 1px solid #00D4FF;
          border-radius: 0;
          color: #00D4FF;
          font-size: 14px;
          font-weight: 600;
          text-decoration: none;
          transition: background 0.2s;
        }
        .back-link-btn:hover {
          background: rgba(0, 212, 255, 0.25);
        }

        /* Back Navigation */
        .back-nav {
          padding: 16px 24px 0;
          max-width: 900px;
          margin: 0 auto;
        }
        .back-link {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          color: #94a3b8;
          text-decoration: none;
          font-size: 13px;
          font-weight: 500;
          transition: color 0.2s;
        }
        .back-link:hover {
          color: #00D4FF;
        }

        /* Header Section. The painted chassis owns this block's width,
           gutters and frame: see the venue and tour head rules in
           src/styles/worlds/poker-near-me-command-surfaces.css. Only the
           copy inside it is styled here. */
        .venue-logo-plate {
          width: min(100%, 360px);
          margin: 0 0 16px;
        }
        .venue-logo-plate img {
          display: block;
          width: 100%;
          height: auto;
          aspect-ratio: 16 / 10;
          object-fit: cover;
          border: 0.5px solid rgba(203, 213, 225, 0.55);
          border-radius: 10px;
          background: #0b1018;
        }
        .venue-header-top {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 16px;
          flex-wrap: wrap;
        }
        .venue-name-group {
          flex: 1;
        }
        .venue-name {
          font-size: 32px;
          font-weight: 800;
          color: #f8fafc;
          margin: 0 0 12px;
          line-height: 1.2;
          letter-spacing: -0.5px;
        }
        .venue-meta {
          display: flex;
          align-items: center;
          gap: 10px;
          flex-wrap: wrap;
        }
        .featured-badge {
          display: inline-block;
          padding: 3px 12px;
          border-radius: 0;
          font-size:12px;
          font-weight: 700;
          letter-spacing: 0.5px;
          background: linear-gradient(135deg, rgba(0, 212, 255, 0.2), rgba(0, 212, 255, 0.1));
          border: 1px solid rgba(0, 212, 255, 0.4);
          color: #00D4FF;
        }
        .verified-inline-badge {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          padding: 3px 12px;
          border-radius: 0;
          font-size:12px;
          font-weight: 700;
          letter-spacing: 0.5px;
          background: rgba(56, 189, 248, 0.12);
          border: 1px solid rgba(56, 189, 248, 0.3);
          color: #7dd3fc;
        }
        .venue-trust {
          display: flex;
          align-items: center;
          gap: 12px;
          margin-top: 14px;
        }
        .trust-text {
          font-size: 13px;
          color: #64748b;
          font-weight: 500;
        }

        /* Action Buttons */
        .action-buttons {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
          margin-top: 20px;
        }
        .venue-action-notice {
          min-height: 46px;
          margin-top: 10px;
          padding: 8px 10px 8px 14px;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          border: 1px solid #526071;
          border-radius: 3px;
          background: #090e16;
          box-shadow: inset 2px 0 0 #38bdf8, inset 0 0 0 1px rgba(255,255,255,.035);
          color: #cbd5e1;
          font-size: 13px;
          line-height: 1.45;
        }
        .venue-action-notice button {
          min-height: 40px;
          flex: 0 0 auto;
          border: 1px solid #526071;
          border-radius: 2px;
          padding: 0 12px;
          background: #0d131c;
          color: #bae6fd;
          font: inherit;
          font-size: 12px;
          font-weight: 800;
          letter-spacing: .08em;
          cursor: pointer;
        }
        .venue-action-notice button:focus-visible {
          outline: 2px solid #e0f2fe;
          outline-offset: 2px;
        }
        .action-btn {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 10px 20px;
          border-radius: 0;
          font-size: 14px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.2s;
          font-family: inherit;
        }
        .follow-btn {
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid rgba(255, 255, 255, 0.15);
          color: #cbd5e1;
        }
        .follow-btn:hover {
          border-color: #00D4FF;
          color: #00D4FF;
          background: rgba(0, 212, 255, 0.08);
        }
        .follow-btn.followed {
          background: rgba(0, 212, 255, 0.12);
          border-color: #00D4FF;
          color: #00D4FF;
        }
        .stake-alert-btn {
          min-height: 44px;
          background: #0b1120;
          border: 1px solid #1e3a5f;
          color: #38bdf8;
        }
        .stake-alert-btn:hover {
          background: #2563eb;
          border-color: #38bdf8;
          color: #ffffff;
        }
        .stake-alert-btn.active {
          background: rgba(37, 99, 235, 0.22);
          border-color: #38bdf8;
          color: #ffffff;
        }
        .share-btn {
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid rgba(255, 255, 255, 0.15);
          color: #cbd5e1;
        }
        .share-btn:hover {
          border-color: rgba(255, 255, 255, 0.3);
          color: #f1f5f9;
        }
        .follow-count {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          min-width: 20px;
          height: 20px;
          padding: 0 6px;
          border-radius: 0;
          background: rgba(0, 212, 255, 0.2);
          font-size:12px;
          font-weight: 700;
          color: #00D4FF;
        }

        /* Section Titles */
        .section-title {
          font-size: 20px;
          font-weight: 700;
          color: #f1f5f9;
          margin: 0 0 16px;
          padding-bottom: 8px;
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
        }

        /* Section Header Row */
        .section-header-row {
          display: flex;
          align-items: flex-start;
          justify-content: space-between;
          gap: 16px;
          margin-bottom: 0;
        }
        .section-header-row .section-title {
          margin-bottom: 16px;
          flex: 1;
        }
        .section-action-btn {
          flex-shrink: 0;
          padding: 8px 18px;
          border-radius: 0;
          font-size: 13px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.2s;
          font-family: inherit;
          background: rgba(0, 212, 255, 0.1);
          border: 1px solid rgba(0, 212, 255, 0.3);
          color: #00D4FF;
          white-space: nowrap;
          margin-top: 2px;
        }
        .section-action-btn:hover {
          background: rgba(0, 212, 255, 0.2);
          border-color: #00D4FF;
        }

        /* Info Section */
        .info-section {
          max-width: 900px;
          margin: 8px auto 0;
          padding: 0 24px;
        }
        .venue-location-integrity {
          max-width: 900px;
          margin: 14px auto 4px;
          padding: 13px 18px;
          display: flex;
          align-items: center;
          gap: 13px;
          border: 1px solid rgba(75, 168, 214, 0.42);
          border-radius: 3px;
          background: linear-gradient(90deg, rgba(12, 24, 38, 0.96), rgba(7, 10, 14, 0.96));
          box-shadow: inset 0 1px rgba(255, 255, 255, 0.04), 0 14px 28px rgba(0, 0, 0, 0.28);
        }
        .venue-location-integrity__signal {
          width: 11px;
          height: 11px;
          flex: 0 0 11px;
          transform: rotate(45deg);
          border: 1px solid #4ba8d6;
          background: #0f2537;
          box-shadow: 0 0 12px rgba(75, 168, 214, 0.45);
        }
        .venue-location-integrity strong {
          display: block;
          color: #9bd0ea;
          font-size:12px;
          letter-spacing: 0.12em;
        }
        .venue-location-integrity p {
          margin: 4px 0 0;
          color: #9ca8b2;
          font-size: 12px;
          line-height: 1.45;
        }
        /* Quick Facts: label over value, two columns at every width, no
           framed card inside the framed section (2026-11-28). */
        body.world-poker-near-me .info-grid.venue-facts {
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr)) !important;
          gap: 0 16px !important;
          margin: 0;
        }
        .venue-fact {
          display: flex;
          min-width: 0;
          flex-direction: column;
          gap: 2px;
          padding: 10px 0;
          border-bottom: 1px solid rgba(159, 186, 204, 0.16);
        }
        .venue-fact--wide {
          grid-column: 1 / -1;
        }
        .venue-fact .info-value {
          min-height: 24px;
          display: flex;
          align-items: center;
        }
        .venue-fact__link {
          min-height: 44px;
          padding: 0;
          border: 0;
          background: none;
          font: inherit;
          text-align: left;
          cursor: pointer;
          word-break: break-word;
        }

        /* FAQ accordion: chrome toggles, one open at a time. */
        .venue-faq {
          display: flex;
          flex-direction: column;
          gap: 8px;
          margin-top: 12px;
        }
        .venue-faq__item {
          border: 3px solid transparent;
          border-image: var(--sd-body-image, url('/images/smarterdesign/chrome-row.webp') 13 / 4px stretch);
          border-radius: var(--sd-body-radius);
          outline: var(--sd-body-outline);
          outline-offset: var(--sd-body-offset);
          background: #06111d padding-box;
        }
        .venue-faq__question {
          margin: 0;
          font: inherit;
        }
        .venue-faq__toggle {
          all: unset;
          box-sizing: border-box;
          display: flex;
          width: 100%;
          min-height: 44px;
          padding: 10px 12px;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          color: #f2f7ff;
          font: 600 14px / 1.35 var(--font-inter), Inter, system-ui, sans-serif;
          cursor: pointer;
          touch-action: manipulation;
        }
        .venue-faq__toggle:focus-visible {
          outline: 2px solid #8fd4ff;
          outline-offset: -2px;
        }
        .venue-faq__toggle[aria-expanded='true'] {
          color: #86daff;
        }
        .venue-faq__mark {
          position: relative;
          flex: 0 0 14px;
          width: 14px;
          height: 14px;
        }
        .venue-faq__mark::before,
        .venue-faq__mark::after {
          content: '';
          position: absolute;
          top: 6px;
          left: 0;
          width: 14px;
          height: 2px;
          background: #86daff;
        }
        .venue-faq__mark::after {
          transform: rotate(90deg);
        }
        .venue-faq__toggle[aria-expanded='true'] .venue-faq__mark::after {
          transform: none;
        }
        .venue-faq__answer {
          padding: 0 12px 12px;
        }
        .venue-faq__answer[hidden] {
          display: none;
        }
        .venue-faq__answer p {
          margin: 0;
          color: #c3d3df;
          font-size: 13px;
          line-height: 1.5;
        }
        .info-label {
          font-size:12px;
          font-weight: 600;
          color: #9fbacc;
          letter-spacing: 0.5px;
        }
        .info-value {
          margin: 0;
          font-size: 14px;
          color: #e2e8f0;
          font-weight: 500;
          word-break: break-word;
        }
        .info-value.muted {
          color: #9fbacc;
          font-style: italic;
        }
        .info-value.has-yes {
          color: #7dd3fc;
        }
        .info-link {
          color: #00D4FF;
          display: inline-flex;
          align-items: center;
          min-height: 44px;
          text-decoration: none;
          transition: color 0.2s;
        }
        .info-link:hover {
          color: #74c1e8;
          text-decoration: underline;
        }

        /* Tournaments Section */
        .tournaments-section {
          max-width: 900px;
          margin: 32px auto 0;
          padding: 0 24px;
        }
        .schedule-container {
          display: flex;
          flex-direction: column;
          gap: 20px;
        }
        .day-group {
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 0;
          overflow: hidden;
          backdrop-filter: blur(12px);
        }
        .day-group.today {
          border-color: rgba(0, 212, 255, 0.3);
          box-shadow: 0 0 20px rgba(0, 212, 255, 0.05);
        }
        .day-header {
          display: flex;
          align-items: center;
          gap: 10px;
          padding: 12px 18px;
          background: rgba(255, 255, 255, 0.03);
          border-bottom: 1px solid rgba(255, 255, 255, 0.06);
        }
        .day-name {
          font-size: 16px;
          font-weight: 700;
          color: #f1f5f9;
          margin: 0;
        }
        .today-badge {
          font-size:12px;
          font-weight: 700;
          letter-spacing: 0.5px;
          padding: 2px 10px;
          border-radius: 0;
          background: rgba(0, 212, 255, 0.15);
          border: 1px solid rgba(0, 212, 255, 0.3);
          color: #00D4FF;
        }
        .schedule-cards {
          padding: 12px 18px;
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .schedule-card {
          padding: 10px 14px;
          background: rgba(255, 255, 255, 0.02);
          border: 1px solid rgba(255, 255, 255, 0.05);
          border-radius: 0;
          transition: border-color 0.2s;
        }
        .schedule-card:hover {
          border-color: rgba(255, 255, 255, 0.12);
        }
        .schedule-row {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 6px;
        }
        .schedule-time {
          font-size: 15px;
          font-weight: 700;
          color: #f1f5f9;
          display: flex;
          align-items: center;
        }
        .schedule-buyin {
          font-size: 15px;
          font-weight: 700;
          color: #00D4FF;
        }
        .schedule-details {
          display: flex;
          align-items: center;
          gap: 6px;
          flex-wrap: wrap;
        }
        .detail-chip {
          font-size:12px;
          font-weight: 600;
          padding: 3px 10px;
          border-radius: 0;
          letter-spacing: 0.3px;
        }
        .detail-chip.game-type {
          background: rgba(59, 130, 246, 0.12);
          color: #60a5fa;
          border: 1px solid rgba(59, 130, 246, 0.2);
        }
        .detail-chip.format {
          background: rgba(56, 189, 248, 0.12);
          color: #86daff;
          border: 1px solid rgba(56, 189, 248, 0.2);
        }
        .detail-chip.guaranteed {
          background: rgba(56, 189, 248, 0.12);
          color: #7dd3fc;
          border: 1px solid rgba(56, 189, 248, 0.2);
        }
        .schedule-notes {
          margin: 6px 0 0;
          font-size: 12px;
          color: #94a3b8;
          line-height: 1.4;
          font-style: italic;
        }

        /* Empty Tournaments */
        .empty-tournaments {
          text-align: center;
          padding: 32px 24px;
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 0;
        }
        .empty-tournaments p {
          color: #64748b;
          font-size: 14px;
          margin: 0 0 12px;
        }
        .pa-link {
          display: inline-block;
          color: #00D4FF;
          font-size: 14px;
          font-weight: 600;
          text-decoration: none;
        }
        .pa-link:hover {
          text-decoration: underline;
        }

        /* Last Scraped Badge */
        .last-scraped-badge {
          max-width: 900px;
          margin: 12px auto 0;
          padding: 8px 16px;
          font-size: 12px;
          /* #SmarterDesign: a data date is support text, so silver ink; green is for real success. */
          color: #c3cfdb;
          background: rgba(134, 218, 255, 0.05);
          border: 1px solid rgba(170, 184, 196, 0.22);
          border-radius: 0;
          text-align: center;
          font-weight: 500;
        }
        /* An out-of-date schedule is called out in white over an ice-blue rim,
           never warning yellow or orange (#SmarterDesign palette). */
        .last-scraped-badge.is-stale {
          color: #ffffff;
          border-color: rgba(116, 223, 255, 0.55);
        }

        /* Venue News Section */
        .venue-news-section {
          max-width: 900px;
          margin: 32px auto 0;
          padding: 0 24px;
        }
        .venue-news-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
          gap: 16px;
        }
        .venue-news-card {
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 0;
          overflow: hidden;
          transition: border-color 0.2s, transform 0.2s;
        }
        .venue-news-card:hover {
          border-color: rgba(0, 212, 255, 0.25);
          transform: translateY(-2px);
        }
        .news-card-image {
          width: 100%;
          height: 140px;
          background-size: cover;
          background-position: center;
          background-color: rgba(255, 255, 255, 0.03);
        }
        .news-card-content {
          padding: 16px;
        }
        .news-card-title {
          font-size: 15px;
          font-weight: 600;
          color: #f1f5f9;
          margin: 0 0 8px;
          line-height: 1.35;
        }
        .news-card-excerpt {
          font-size: 13px;
          color: #94a3b8;
          line-height: 1.5;
          margin: 0 0 12px;
        }
        .news-card-footer {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 8px;
        }
        .news-card-date {
          font-size: 12px;
          color: #64748b;
        }
        .news-card-source {
          font-size: 12px;
          color: #00D4FF;
          font-weight: 600;
          text-decoration: none;
        }
        .news-card-source:hover {
          text-decoration: underline;
        }

        /* ========================================= */
        /* SHARED FORM STYLES                        */
        /* ========================================= */
        .inline-form {
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid rgba(0, 212, 255, 0.2);
          border-radius: 0;
          padding: 20px;
          margin-bottom: 16px;
          display: flex;
          flex-direction: column;
          gap: 14px;
        }
        .form-row {
          display: flex;
          gap: 12px;
        }
        .form-group {
          display: flex;
          flex-direction: column;
          gap: 6px;
          flex: 1;
        }
        .form-label {
          font-size: 12px;
          font-weight: 600;
          color: #94a3b8;
          letter-spacing: 0.5px;
        }
        .form-input,
        .form-select,
        .form-textarea {
          width: 100%;
          padding: 10px 14px;
          background: rgba(15, 23, 42, 0.8);
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 0;
          color: #e2e8f0;
          font-size: 14px;
          font-family: inherit;
          transition: border-color 0.2s;
          outline: none;
          box-sizing: border-box;
        }
        .form-input:focus,
        .form-select:focus,
        .form-textarea:focus {
          border-color: rgba(0, 212, 255, 0.5);
        }
        .form-input::placeholder,
        .form-textarea::placeholder {
          color: #475569;
        }
        .form-select {
          cursor: pointer;
          appearance: auto;
        }
        .form-textarea {
          resize: vertical;
          min-height: 60px;
        }
        .form-submit-btn {
          align-self: flex-start;
          padding: 10px 24px;
          background: rgba(0, 212, 255, 0.15);
          border: 1px solid #00D4FF;
          border-radius: 0;
          color: #00D4FF;
          font-size: 14px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.2s;
          font-family: inherit;
        }
        .form-submit-btn:hover:not(:disabled) {
          background: rgba(0, 212, 255, 0.25);
        }
        .form-submit-btn:disabled {
          opacity: 0.5;
          cursor: not-allowed;
        }
        .form-actions {
          display: flex;
          gap: 10px;
          align-items: center;
        }
        .form-cancel-btn {
          padding: 10px 20px;
          background: transparent;
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 0;
          color: #94a3b8;
          font-size: 14px;
          font-weight: 600;
          cursor: pointer;
          transition: all 0.2s;
          font-family: inherit;
        }
        .form-cancel-btn:hover {
          border-color: rgba(255, 255, 255, 0.25);
          color: #cbd5e1;
        }

        /* ========================================= */
        /* EMPTY SECTION CARD                        */
        /* ========================================= */
        .empty-section-card {
          text-align: center;
          padding: 40px 24px;
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 0;
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 12px;
        }
        .empty-section-card p {
          color: #9fbacc;
          font-size: 14px;
          margin: 0;
          max-width: 360px;
          line-height: 1.5;
        }

        /* ========================================= */
        /* WAITLIST BOARD SECTION (columns)          */
        /* ========================================= */
        .waitlist-board-section {
          max-width: 900px;
          margin: 32px auto 0;
          padding: 0 24px;
        }
        .waitlist-board {
          display: flex;
          gap: 0;
          border: 1px solid rgba(255,255,255,0.1);
          border-radius: 0;
          overflow: hidden;
          background: rgba(10, 22, 40, 0.8);
        }
        .waitlist-column {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          border-right: 1px solid rgba(255,255,255,0.08);
        }
        .waitlist-column:last-child {
          border-right: none;
        }
        .waitlist-column-header {
          padding: 10px 8px;
          text-align: center;
        }
        .waitlist-column-title {
          font-size: 13px;
          font-weight: 800;
          color: #fff;
          letter-spacing: 0.06em;
          text-shadow: 0 1px 3px rgba(0,0,0,0.5);
        }
        .waitlist-column-body {
          flex: 1;
          padding: 4px 2px;
          min-height: 80px;
        }
        .waitlist-player-row {
          padding: 4px 8px;
          text-align: center;
          border-bottom: 1px solid rgba(255,255,255,0.04);
        }
        .waitlist-player-row.called {
          animation: pulse-called 1.2s ease-in-out infinite;
          color: #ffffff;
          font-weight: 700;
        }
        @keyframes pulse-called {
          0%, 100% { opacity: 1; }
          50% { opacity: 0.5; }
        }
        .waitlist-player-name {
          font-size: 13px;
          font-weight: 600;
          letter-spacing: 0.02em;
        }
        .waitlist-overflow {
          text-align: center;
          font-size:12px;
          color: rgba(255,255,255,0.3);
          padding: 4px;
        }
        .waitlist-column-footer {
          padding: 8px;
          text-align: center;
          font-size:12px;
          font-weight: 700;
          color: rgba(255,255,255,0.5);
          letter-spacing: 0.08em;
          border-top: 1px solid rgba(255,255,255,0.08);
          background: rgba(255,255,255,0.03);
        }
        .waitlist-join-link {
          text-align: center;
          margin-top: 12px;
        }
        .waitlist-join-btn {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 10px 24px;
          background: linear-gradient(135deg, #0369a1, #0369a1);
          color: #fff;
          font-size: 14px;
          font-weight: 700;
          letter-spacing: 0.06em;
          border-radius: 0;
          text-decoration: none;
          transition: all 0.2s ease;
        }
        .waitlist-join-btn:hover {
          transform: translateY(-1px);
          box-shadow: 0 4px 12px rgba(56, 189, 248, 0.3);
        }
        .waitlist-powered-by {
          margin-top: 8px;
          font-size:12px;
          color: rgba(255,255,255,0.3);
          letter-spacing: 0.06em;
        }

        /* ========================================= */
        /* LIVE GAMES SECTION                        */
        /* ========================================= */
        .live-games-section {
          max-width: 900px;
          margin: 32px auto 0;
          padding: 0 24px;
        }
        .live-count-badge {
          display: inline-block;
          margin-left: 10px;
          padding: 2px 10px;
          border-radius: 0;
          font-size:12px;
          font-weight: 700;
          letter-spacing: 0.3px;
          background: rgba(56, 189, 248, 0.12);
          border: 1px solid rgba(56, 189, 248, 0.25);
          color: #7dd3fc;
          vertical-align: middle;
        }
        .live-games-grid {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .live-game-card {
          padding: 16px 18px;
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid rgba(0, 212, 255, 0.15);
          border-radius: 0;
          backdrop-filter: blur(12px);
          transition: border-color 0.2s;
        }
        .live-game-card:hover {
          border-color: rgba(0, 212, 255, 0.3);
        }
        .live-game-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 8px;
        }
        .live-game-type {
          font-size: 13px;
          font-weight: 700;
          color: #00D4FF;
          letter-spacing: 0.3px;
        }
        .live-game-stakes {
          font-size: 18px;
          font-weight: 800;
          color: #f1f5f9;
        }
        .live-game-details {
          display: flex;
          gap: 16px;
          align-items: center;
          flex-wrap: wrap;
        }
        .live-game-detail {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          font-size: 13px;
          color: #94a3b8;
          font-weight: 500;
        }
        .live-game-notes {
          margin: 8px 0 0;
          font-size: 13px;
          color: #94a3b8;
          line-height: 1.4;
          font-style: italic;
        }
        .live-game-time {
          display: block;
          margin-top: 8px;
          font-size:12px;
          color: #64748b;
        }

        /* ========================================= */
        /* CHECK-INS SECTION                         */
        /* ========================================= */
        .checkins-section {
          max-width: 900px;
          margin: 32px auto 0;
          padding: 0 24px;
        }
        .checkin-count-text {
          display: inline-block;
          margin-left: 10px;
          font-size: 13px;
          font-weight: 500;
          color: #94a3b8;
          vertical-align: middle;
        }
        .checkin-btn {
          background: rgba(56, 189, 248, 0.1) !important;
          border-color: rgba(56, 189, 248, 0.3) !important;
          color: #7dd3fc !important;
        }
        .checkin-btn:hover {
          background: rgba(56, 189, 248, 0.2) !important;
          border-color: #7dd3fc !important;
        }
        .checked-in-badge {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 6px 14px;
          border-radius: 0;
          font-size: 13px;
          font-weight: 600;
          background: rgba(56, 189, 248, 0.1);
          border: 1px solid rgba(56, 189, 248, 0.25);
          color: #7dd3fc;
          margin-top: 2px;
          flex-shrink: 0;
        }
        .checkin-confirm-banner {
          display: flex;
          align-items: center;
          gap: 8px;
          padding: 12px 16px;
          background: rgba(56, 189, 248, 0.08);
          border: 1px solid rgba(56, 189, 248, 0.2);
          border-radius: 0;
          color: #7dd3fc;
          font-size: 14px;
          font-weight: 500;
          margin-bottom: 16px;
        }
        .checkins-list {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .checkin-item {
          display: flex;
          align-items: center;
          gap: 12px;
          padding: 12px 16px;
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 0;
          transition: border-color 0.2s;
        }
        .checkin-item:hover {
          border-color: rgba(255, 255, 255, 0.15);
        }
        .checkin-avatar {
          width: 36px;
          height: 36px;
          border-radius: 50%;
          background: rgba(0, 212, 255, 0.15);
          border: 1px solid rgba(0, 212, 255, 0.3);
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 14px;
          font-weight: 700;
          color: #00D4FF;
          flex-shrink: 0;
        }
        .checkin-info {
          flex: 1;
          min-width: 0;
          display: flex;
          flex-direction: column;
          gap: 2px;
        }
        .checkin-name {
          font-size: 14px;
          font-weight: 600;
          color: #f1f5f9;
        }
        .checkin-msg {
          font-size: 13px;
          color: #94a3b8;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .checkin-time {
          font-size: 12px;
          color: #64748b;
          flex-shrink: 0;
        }

        /* ========================================= */
        /* REVIEWS SECTION                           */
        /* ========================================= */
        .reviews-section {
          max-width: 900px;
          margin: 32px auto 0;
          padding: 0 24px;
        }
        .rating-summary {
          display: flex;
          gap: 32px;
          align-items: flex-start;
          padding: 20px 24px;
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 0;
          margin-bottom: 16px;
        }
        .rating-overview {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 6px;
          min-width: 100px;
        }
        .rating-big-number {
          font-size: 42px;
          font-weight: 800;
          color: #00D4FF;
          line-height: 1;
        }
        .rating-total {
          font-size: 13px;
          color: #64748b;
          font-weight: 500;
        }
        .rating-bars {
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 6px;
        }
        .rating-bar-row {
          display: flex;
          align-items: center;
          gap: 8px;
        }
        .rating-bar-label {
          font-size: 13px;
          font-weight: 600;
          color: #94a3b8;
          width: 14px;
          text-align: right;
        }
        .rating-bar-track {
          flex: 1;
          height: 8px;
          background: rgba(255, 255, 255, 0.06);
          border-radius: 4px;
          overflow: hidden;
        }
        .rating-bar-fill {
          height: 100%;
          background: #00D4FF;
          border-radius: 4px;
          transition: width 0.3s ease;
          min-width: 0;
        }
        .rating-bar-count {
          font-size: 12px;
          color: #64748b;
          width: 24px;
          text-align: left;
        }
        .star-selector {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .star-selector-label {
          font-size: 14px;
          color: #00D4FF;
          font-weight: 600;
        }
        .reviews-list {
          display: flex;
          flex-direction: column;
          gap: 12px;
        }
        .review-card {
          padding: 16px 18px;
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 0;
          transition: border-color 0.2s;
        }
        .review-card:hover {
          border-color: rgba(255, 255, 255, 0.15);
        }
        .review-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 10px;
        }
        .review-author {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .review-avatar {
          width: 32px;
          height: 32px;
          border-radius: 50%;
          background: rgba(56, 189, 248, 0.15);
          border: 1px solid rgba(56, 189, 248, 0.3);
          display: flex;
          align-items: center;
          justify-content: center;
          font-size: 13px;
          font-weight: 700;
          color: #86daff;
          flex-shrink: 0;
        }
        .review-name {
          display: block;
          font-size: 14px;
          font-weight: 600;
          color: #f1f5f9;
        }
        .review-date {
          display: block;
          font-size: 12px;
          color: #64748b;
        }
        .review-text {
          margin: 0;
          font-size: 14px;
          color: #cbd5e1;
          line-height: 1.6;
        }
        .review-helpful {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          margin-top: 10px;
          font-size: 12px;
          color: #64748b;
          font-weight: 500;
        }

        /* ========================================= */
        /* ACTIVITY FEED SECTION                     */
        /* ========================================= */
        .activity-section {
          max-width: 900px;
          margin: 32px auto 0;
          padding: 0 24px;
        }
        .activity-list {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .activity-card {
          padding: 16px 18px;
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 0;
          transition: border-color 0.2s;
        }
        .activity-card:hover {
          border-color: rgba(255, 255, 255, 0.15);
        }
        .activity-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 8px;
        }
        .activity-type-badge {
          display: inline-block;
          padding: 3px 10px;
          border-radius: 0;
          font-size:12px;
          font-weight: 700;
          letter-spacing: 0.3px;
          border: 1px solid;
        }
        .activity-time {
          font-size: 12px;
          color: #64748b;
        }
        .activity-content {
          margin: 0;
          font-size: 14px;
          color: #cbd5e1;
          line-height: 1.6;
        }
        .activity-likes {
          display: inline-flex;
          align-items: center;
          gap: 5px;
          margin-top: 10px;
          font-size: 12px;
          color: #ef4444;
          font-weight: 500;
        }

        /* ========================================= */
        /* CLAIM PAGE SECTION                        */
        /* ========================================= */
        .claim-section {
          max-width: 900px;
          margin: 32px auto 0;
          padding: 0 24px;
        }
        .claim-cta-card {
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid rgba(0, 212, 255, 0.15);
          border-radius: 0;
          padding: 28px 24px;
          text-align: center;
        }
        .claim-cta-content {
          display: flex;
          flex-direction: column;
          align-items: center;
          gap: 10px;
        }
        .claim-cta-title {
          font-size: 18px;
          font-weight: 700;
          color: #f1f5f9;
          margin: 0;
        }
        .claim-cta-desc {
          font-size: 14px;
          color: #94a3b8;
          margin: 0;
          max-width: 480px;
          line-height: 1.5;
        }
        .claim-cta-btn {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          margin-top: 8px;
          padding: 12px 28px;
          background: rgba(0, 212, 255, 0.12);
          border: 1px solid #00D4FF;
          border-radius: 0;
          color: #00D4FF;
          font-size: 15px;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.2s;
          font-family: inherit;
        }
        .claim-cta-btn:hover {
          background: rgba(0, 212, 255, 0.25);
        }
        .claim-form {
          margin-top: 16px;
        }
        .claim-verified-card,
        .claim-pending-card {
          display: flex;
          align-items: center;
          gap: 16px;
          padding: 20px 24px;
          border-radius: 0;
        }
        .claim-verified-card {
          background: rgba(56, 189, 248, 0.06);
          border: 1px solid rgba(56, 189, 248, 0.2);
        }
        .claim-pending-card {
          background: rgba(0, 212, 255, 0.06);
          border: 1px solid rgba(0, 212, 255, 0.2);
        }
        .claim-verified-icon,
        .claim-pending-icon {
          flex-shrink: 0;
          width: 48px;
          height: 48px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
        }
        .claim-verified-icon {
          background: rgba(56, 189, 248, 0.1);
        }
        .claim-pending-icon {
          background: rgba(0, 212, 255, 0.1);
        }
        .claim-verified-text,
        .claim-pending-text {
          display: flex;
          flex-direction: column;
          gap: 4px;
        }
        .claim-verified-title {
          font-size: 16px;
          font-weight: 700;
          color: #7dd3fc;
        }
        .claim-pending-title {
          font-size: 16px;
          font-weight: 700;
          color: #00D4FF;
        }
        .claim-verified-desc,
        .claim-pending-desc {
          font-size: 14px;
          color: #94a3b8;
          line-height: 1.4;
        }

        /* ========================================= */
        /* MAP & DIRECTIONS                          */
        /* ========================================= */
        .map-section {
          max-width: 900px;
          margin: 32px auto 0;
          padding: 0 24px;
        }
        .venue-map-wrapper {
          border-radius: 0;
          overflow: hidden;
          border: 1px solid rgba(255, 255, 255, 0.08);
        }
        .venue-map-container {
          width: 100%;
          height: 280px;
          background: #0f172a;
        }
        .map-actions {
          display: flex;
          align-items: center;
          gap: 16px;
          margin-top: 12px;
          flex-wrap: wrap;
        }
        .directions-btn {
          display: inline-flex;
          align-items: center;
          gap: 8px;
          padding: 10px 24px;
          background: rgba(0, 212, 255, 0.12);
          border: 1px solid #00D4FF;
          border-radius: 0;
          color: #00D4FF;
          font-size: 14px;
          font-weight: 700;
          font-family: inherit;
          text-decoration: none;
          transition: all 0.2s;
          cursor: pointer;
          flex-shrink: 0;
          -webkit-appearance: none;
          appearance: none;
        }
        .directions-btn:hover {
          background: rgba(0, 212, 255, 0.25);
        }
        .viewmap-btn {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          padding: 8px 16px;
          background: rgba(255, 255, 255, 0.04);
          border: 1px solid rgba(148, 163, 184, 0.2);
          border-radius: 0;
          color: rgba(148, 163, 184, 0.7);
          font-size: 13px;
          font-weight: 600;
          font-family: inherit;
          text-decoration: none;
          transition: all 0.2s;
          cursor: pointer;
          flex-shrink: 0;
          -webkit-appearance: none;
          appearance: none;
        }
        .viewmap-btn:hover {
          background: rgba(255, 255, 255, 0.08);
          color: rgba(255, 255, 255, 0.9);
          border-color: rgba(148, 163, 184, 0.35);
        }
        .map-address-text {
          font-size: 13px;
          color: #94a3b8;
          line-height: 1.4;
        }

        /* ========================================= */
        /* PROMOTIONS SECTION                        */
        /* ========================================= */
        .promotions-section {
          max-width: 900px;
          margin: 32px auto 0;
          padding: 0 24px;
        }
        .promotions-list {
          display: flex;
          flex-direction: column;
          gap: 10px;
        }
        .promo-card {
          padding: 16px 18px;
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid rgba(0, 212, 255, 0.12);
          border-radius: 0;
          transition: border-color 0.2s;
        }
        .promo-card:hover {
          border-color: rgba(0, 212, 255, 0.3);
        }
        .promo-header {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          margin-bottom: 8px;
        }
        .promo-badge {
          display: inline-block;
          padding: 3px 10px;
          border-radius: 0;
          font-size:12px;
          font-weight: 700;
          letter-spacing: 0.3px;
          background: rgba(56, 189, 248, 0.15);
          border: 1px solid rgba(56, 189, 248, 0.3);
          color: #7dd3fc;
        }
        .promo-time {
          font-size: 12px;
          color: #64748b;
        }
        .promo-title {
          font-size: 16px;
          font-weight: 700;
          color: #f1f5f9;
          margin: 0 0 6px;
        }
        .promo-content {
          margin: 0;
          font-size: 14px;
          color: #cbd5e1;
          line-height: 1.6;
        }

        /* ========================================= */
        /* RELATED SERIES SECTION                    */
        /* ========================================= */
        .venue-row-report {
          display: inline-flex;
          align-items: center;
          min-height: 44px;
          margin-left: 8px;
          padding: 0 8px;
          background: none;
          border: 1px solid rgba(0, 212, 255, 0.35);
          border-radius: 8px;
          color: #86daff;
          font-size: 12px;
          font-weight: 600;
          cursor: pointer;
        }
        .related-series-section {
          max-width: 900px;
          margin: 32px auto 0;
          padding: 0 24px;
        }
        .related-series-list {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .related-series-card {
          display: flex;
          align-items: center;
          gap: 16px;
          padding: 14px 18px;
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 0;
          text-decoration: none;
          transition: all 0.2s;
          cursor: pointer;
        }
        .related-series-card:hover {
          border-color: rgba(0, 212, 255, 0.3);
          background: rgba(0, 212, 255, 0.04);
        }
        .related-series-info {
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 3px;
          min-width: 0;
        }
        .related-series-tour {
          font-size:12px;
          font-weight: 700;
          color: #00D4FF;
          letter-spacing: 0.5px;
        }
        .related-series-name {
          font-size: 15px;
          font-weight: 600;
          color: #f1f5f9;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .related-series-dates {
          font-size: 13px;
          color: #94a3b8;
        }
        .related-series-meta {
          display: flex;
          flex-direction: column;
          align-items: flex-end;
          gap: 4px;
          flex-shrink: 0;
        }
        .related-series-events {
          font-size: 12px;
          color: #94a3b8;
          font-weight: 500;
        }
        .related-series-buyin {
          font-size: 13px;
          color: #00D4FF;
          font-weight: 700;
        }
        .related-series-arrow {
          color: #475569;
          flex-shrink: 0;
        }

        /* ========================================= */
        /* NEARBY VENUES SECTION                     */
        /* ========================================= */
        .nearby-venues-section {
          max-width: 900px;
          margin: 32px auto 0;
          padding: 0 24px;
        }
        .nearby-venues-grid {
          display: flex;
          flex-direction: column;
          gap: 8px;
        }
        .nearby-venue-card {
          display: flex;
          align-items: center;
          gap: 14px;
          padding: 14px 18px;
          background: rgba(15, 23, 42, 0.5);
          border: 1px solid rgba(255, 255, 255, 0.08);
          border-radius: 0;
          text-decoration: none;
          transition: all 0.2s;
          cursor: pointer;
        }
        .nearby-venue-card:hover {
          border-color: rgba(0, 212, 255, 0.3);
          background: rgba(0, 212, 255, 0.04);
        }
        .nearby-venue-info {
          flex: 1;
          display: flex;
          flex-direction: column;
          gap: 2px;
          min-width: 0;
        }
        .nearby-venue-name {
          font-size: 15px;
          font-weight: 600;
          color: #f1f5f9;
        }
        .nearby-venue-location {
          font-size: 13px;
          color: #94a3b8;
        }
        .nearby-venue-type {
          font-size:12px;
          font-weight: 600;
          color: #9fbacc;
          letter-spacing: 0.3px;
        }
        .nearby-venue-distance {
          font-size: 14px;
          font-weight: 700;
          color: #00D4FF;
          flex-shrink: 0;
          white-space: nowrap;
        }
        .nearby-venue-arrow {
          color: #475569;
          flex-shrink: 0;
        }

        /* ========================================= */
        /* BRAVO LIVE GAMES BANNER                   */
        /* ========================================= */
        .bravo-live-banner {
          max-width: 900px;
          margin: 24px auto 0;
          padding: 0 24px;
        }
        .bravo-live-banner > * {
          background: linear-gradient(135deg, rgba(56, 189, 248, 0.08) 0%, rgba(0, 212, 255, 0.06) 100%);
          border: 1px solid rgba(56, 189, 248, 0.25);
          border-radius: 0;
          box-shadow: 0 0 24px rgba(56, 189, 248, 0.08), 0 4px 16px rgba(0, 0, 0, 0.3);
        }
        .bravo-live-banner {
          background: none !important;
          border: none !important;
          box-shadow: none !important;
        }
        .bravo-live-header {
          padding: 16px 20px 12px;
          background: linear-gradient(135deg, rgba(56, 189, 248, 0.10) 0%, rgba(0, 212, 255, 0.06) 100%);
          border: 1px solid rgba(56, 189, 248, 0.28);
          border-radius: 0 16px 0 0;
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-wrap: wrap;
          gap: 8px;
        }
        .bravo-live-title-row {
          display: flex;
          align-items: center;
          gap: 10px;
        }
        .bravo-live-pulse {
          width: 10px;
          height: 10px;
          border-radius: 50%;
          background: #0369a1;
          box-shadow: 0 0 12px #7dd3fc, 0 0 24px rgba(56, 189, 248, 0.4);
          animation: bravoPulse 1.5s ease-in-out infinite;
          flex-shrink: 0;
        }
        @keyframes bravoPulse {
          0% { opacity: 1; transform: scale(1); box-shadow: 0 0 12px #7dd3fc, 0 0 24px rgba(56, 189, 248, 0.4); }
          50% { opacity: 0.6; transform: scale(1.2); box-shadow: 0 0 20px #7dd3fc, 0 0 40px rgba(56, 189, 248, 0.6); }
          100% { opacity: 1; transform: scale(1); box-shadow: 0 0 12px #7dd3fc, 0 0 24px rgba(56, 189, 248, 0.4); }
        }
        .bravo-live-title {
          font-size: 18px;
          font-weight: 800;
          color: #7dd3fc;
          margin: 0;
          letter-spacing: 0.3px;
        }
        .bravo-live-count {
          font-size: 13px;
          font-weight: 700;
          color: #fff;
          background: rgba(56, 189, 248, 0.2);
          border: 1px solid rgba(56, 189, 248, 0.35);
          padding: 4px 12px;
          border-radius: 0;
          letter-spacing: 0.3px;
        }
        .bravo-live-updated {
          font-size:12px;
          color: #86daff;
          font-style: italic;
        }
        .bravo-live-games-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
          gap: 8px;
          padding: 12px 16px;
          background: rgba(15, 23, 42, 0.4);
          border-left: 1px solid rgba(56, 189, 248, 0.18);
          border-right: 1px solid rgba(56, 189, 248, 0.18);
        }
        .bravo-live-game-card {
          padding: 10px 14px;
          background: rgba(56, 189, 248, 0.06);
          border: 1px solid rgba(56, 189, 248, 0.15);
          border-radius: 0;
          transition: all 0.2s;
        }
        .bravo-live-game-card:hover {
          background: rgba(56, 189, 248, 0.12);
          border-color: rgba(56, 189, 248, 0.3);
          transform: translateY(-1px);
          box-shadow: 0 4px 12px rgba(0, 0, 0, 0.2);
        }
        .bravo-game-name {
          font-size: 13px;
          font-weight: 700;
          color: #f1f5f9;
          margin-bottom: 6px;
          letter-spacing: 0.2px;
          line-height: 1.3;
        }
        .bravo-game-stats {
          display: flex;
          align-items: center;
          gap: 12px;
          flex-wrap: wrap;
        }
        .bravo-game-tables {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 12px;
          font-weight: 600;
          color: #7dd3fc;
        }
        .bravo-game-waiting {
          display: inline-flex;
          align-items: center;
          gap: 4px;
          font-size: 12px;
          font-weight: 600;
          color: #38bdf8;
        }
        .bravo-live-footer {
          padding: 10px 16px;
          background: rgba(15, 23, 42, 0.3);
          border: 1px solid rgba(56, 189, 248, 0.18);
          border-top: none;
          border-radius: 0 0 16px 16px;
          display: flex;
          align-items: center;
          justify-content: space-between;
        }
        .bravo-live-source {
          font-size:13px;
          color: #adc5da;
          margin: 0;
          padding: 0 16px 12px;
          font-weight: 600;
        }
        .bravo-live-scroll-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          gap: 6px;
          box-sizing: border-box;
          min-width: 44px;
          min-height: 44px;
          padding: 6px 14px;
          background: rgba(0, 212, 255, 0.12);
          border: 1px solid rgba(0, 212, 255, 0.25);
          border-radius: 0;
          color: #00D4FF;
          font-size: 12px;
          font-weight: 700;
          cursor: pointer;
          transition: all 0.2s;
          letter-spacing: 0.2px;
        }
        .bravo-live-scroll-btn:hover {
          background: rgba(0, 212, 255, 0.22);
          box-shadow: 0 0 12px rgba(0, 212, 255, 0.15);
        }
        .bravo-live-loading {
          max-width: 900px;
          margin: 16px auto 0;
          padding: 0 24px;
          display: flex;
          align-items: center;
          gap: 10px;
          font-size: 13px;
          color: rgba(255, 255, 255, 0.4);
          font-style: italic;
        }
        .bravo-loading-pulse {
          width: 8px;
          height: 8px;
          border-radius: 50%;
          background: rgba(56, 189, 248, 0.5);
          animation: bravoPulse 1.2s ease-in-out infinite;
        }

        /* ========================================= */
        /* MOBILE RESPONSIVE                         */
        /* ========================================= */
        @media (max-width: 640px) {
          .venue-name {
            font-size: 24px;
          }
          .info-grid {
            grid-template-columns: 1fr;
          }
          .bravo-live-banner {
            padding: 0 16px;
          }
          .bravo-live-title {
            font-size: 15px;
          }
          .bravo-live-games-grid {
            grid-template-columns: 1fr;
          }
          .bravo-live-footer {
            flex-direction: column;
            gap: 8px;
            align-items: stretch;
            text-align: center;
          }
          .bravo-live-scroll-btn {
            justify-content: center;
          }
          .venue-location-integrity,
          .info-section,
          .tournaments-section,
          .live-games-section,
          .waitlist-board-section,
          .checkins-section,
          .reviews-section,
          .activity-section,
          .promotions-section,
          .related-series-section,
          .nearby-venues-section,
          .claim-section,
          .map-section {
            padding-left: 16px;
            padding-right: 16px;
          }
          .waitlist-board {
            overflow-x: auto;
          }
          .waitlist-column {
            min-width: 120px;
          }
          .action-buttons {
            flex-direction: column;
          }
          .action-btn {
            justify-content: center;
          }
          .schedule-row {
            flex-direction: column;
            align-items: flex-start;
            gap: 4px;
          }
          .form-row {
            flex-direction: column;
            gap: 14px;
          }
          .section-header-row {
            flex-direction: column;
            gap: 8px;
          }
          .section-action-btn {
            align-self: flex-start;
          }
          .rating-summary {
            flex-direction: column;
            gap: 20px;
            align-items: stretch;
          }
          .rating-overview {
            flex-direction: row;
            justify-content: center;
            gap: 12px;
          }
          .rating-big-number {
            font-size: 32px;
          }
          .live-game-header {
            flex-direction: column;
            align-items: flex-start;
            gap: 4px;
          }
          .review-header {
            flex-direction: column;
            align-items: flex-start;
            gap: 8px;
          }
          .claim-verified-card,
          .claim-pending-card {
            flex-direction: column;
            text-align: center;
            gap: 12px;
          }
        }
        @media print {
          .pnm-console-family-nav,
          .pnm-sd-top,
          .action-buttons,
          .checkin-btn,
          .review-form,
          .waitlist-join-link,
          .nearby-venues-section,
          .claim-section,
          .map-section,
          .venue-row-report {
            display: none !important;
          }
          body,
          main,
          section,
          .daily-tournaments-matrix-table {
            background: #ffffff !important;
            color: #0f172a !important;
            box-shadow: none !important;
          }
        }
      ` }} />
    </>
  );
}
