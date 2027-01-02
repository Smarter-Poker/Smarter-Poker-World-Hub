/**
 * 16:9 4K Big-Screen Smart TV & Chromecast Tournament / Cash Spectator Display
 * ============================================================================
 * Route: /tv/[code]
 *
 * Ultra-high-contrast `#050811` full-viewport display synchronized via Supabase
 * Realtime (`growth-clock:<code>`) and initial snapshot from `/api/growth/table-scan`
 * + `/api/growth/clock-sync`. Supports Tournament Blind Clock Mode, Cash-Game &
 * Recurring Bomb-Pot Countdown Mode, Rotating 8-Second Table-Sponsor Signage,
 * Web Audio Bell Chimes & Tri-Lingual Spoken Callouts, and Corner QR Check-In.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { supabase } from '../../../lib/supabase';
import {
  buildPoweredByOrganizerUrl,
  calculateHomeGamePlan,
  normalizeGrowthLang,
} from '../../../lib/growth/pokerLeadEngine.mjs';
import {
  announceBlindLevel,
  playBlindClockChime,
} from '../../../lib/growth/blindClockAudio.mjs';
import { renderQrSvgString } from '../../../lib/growth/qrSvg.mjs';

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

const ALLOWED_TV_RESCUE_PATH_RE = /^\/(?:hub\/club-arena|clubs|start\/play-online)(?:$|[/?#])/i;
export const MAX_TV_SPONSORS = 8;
export const SPONSOR_TIER_OPTIONS = Object.freeze([
  'Presenting Sponsor',
  'Title Gala Sponsor',
  'Final Table Sponsor',
  'Beverage / Dinner Sponsor',
  'Table Sponsor',
]);

export function normalizeTvSponsorItem(raw, idx = 0) {
  if (typeof raw === 'string') {
    const cleanStr = raw.trim().slice(0, 80);
    return cleanStr
      ? {
          id: `sp_${idx + 1}`,
          name: cleanStr,
          tier: 'Table Sponsor',
          tagline: '',
          tableNumber: idx + 1,
        }
      : null;
  }
  if (!raw || typeof raw !== 'object') return null;
  const name = String(
    raw.name || raw.businessName || raw.companyName || raw.sponsorName || raw.displayName || ''
  )
    .trim()
    .slice(0, 80);
  if (!name) return null;
  const rawTier = String(raw.tier || raw.tierLabel || '')
    .replace(/[\u0000-\u001F\u007F<>]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 60);
  const tier = rawTier || 'Table Sponsor';
  const tagline = String(raw.tagline || raw.subtitle || raw.item || '')
    .trim()
    .slice(0, 120);
  const tableNumber = Number.isFinite(Number(raw.tableNumber ?? raw.table_number))
    ? Number(raw.tableNumber ?? raw.table_number)
    : null;
  return {
    id: String(raw.id || `sp_${idx + 1}`),
    name,
    tier,
    tagline,
    tableNumber,
  };
}

export function buildPostEventRecapMessages({
  eventTitle = 'Charity Poker Fundraiser',
  code = 'HG-LIVE01',
  checkedInPlayers = 0,
  tablesActive = 1,
  levelsCompleted = 1,
  sponsors = [],
  nextSeasonDate = '',
} = {}) {
  const safeTitle = String(eventTitle || 'Charity Poker Fundraiser').trim();
  const safeCode = String(code || 'HG-LIVE01').trim().toUpperCase();
  const safePlayers = Math.max(0, Math.round(Number(checkedInPlayers) || 0));
  const safeTables = Math.max(1, Math.round(Number(tablesActive) || 1));
  const safeLevels = Math.max(1, Math.round(Number(levelsCompleted) || 1));
  const normalizedSponsors = (Array.isArray(sponsors) ? sponsors : [])
    .map((s, idx) => normalizeTvSponsorItem(s, idx))
    .filter(Boolean)
    .slice(0, MAX_TV_SPONSORS);
  const dateClause = String(nextSeasonDate || '').trim()
    ? `Save The Date For Next Season: ${String(nextSeasonDate).trim()}`
    : 'Save The Date For Our Next Fundraiser Gala';
  const joinUrl = `https://smarter.poker/table-scan/${encodeURIComponent(safeCode)}`;

  const sponsorNamesLine =
    normalizedSponsors.length > 0
      ? `Thank You To Our ${normalizedSponsors.length} Official Sponsors: ${normalizedSponsors
          .map((s) => `${s.name} (${s.tier})`)
          .join(', ')}.`
      : 'Thank You To Every Donor And Table Supporter.';

  const playerReInviteText = [
    `Thank You For Playing In ${safeTitle} (${safeCode})!`,
    `Event Recap: ${safePlayers} Players Checked In Across ${safeTables} Tables - ${safeLevels} Blind Levels Completed.`,
    sponsorNamesLine,
    `${dateClause} - RSVP Early & Bookmark Your Seat Pass: ${joinUrl}`,
  ].join('\n');

  const sponsorLines =
    normalizedSponsors.length > 0
      ? normalizedSponsors.map(
          (s, idx) =>
            `  ${idx + 1}. ${s.name} [${s.tier}]${s.tagline ? ` - ${s.tagline}` : ''}`
        )
      : ['  1. Open Presenting, Final Table, And Table Sponsor Slots Available For Next Season'];

  const sponsorRenewalSheetText = [
    `${safeTitle} (${safeCode}) - Post-Event Table Sponsor Impact & Next-Season Renewal Sheet`,
    `Floor Reach: ${safePlayers} Checked-In Donors Across ${safeTables} Tables (${safeLevels} Levels Completed On 4K Smart TV Spotlight Rotation).`,
    `Sponsors Showcased (${normalizedSponsors.length}):`,
    ...sponsorLines,
    `${dateClause} - Lock In Your Presenting, Final Table, Or Table Sponsor Placement At ${joinUrl}`,
  ].join('\n');

  return {
    playerReInviteText,
    sponsorRenewalSheetText,
  };
}

function getTvOfflineQueueKey(codeStr) {
  return `sp_tv_offline_queue_${String(codeStr || 'HG-LIVE01').trim().toUpperCase()}`;
}

function readTvOfflineQueue(codeStr) {
  if (typeof window === 'undefined' || !codeStr) return [];
  try {
    const raw = window.localStorage.getItem(getTvOfflineQueueKey(codeStr));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 50) : [];
  } catch {
    return [];
  }
}

function writeTvOfflineQueue(codeStr, items) {
  if (typeof window === 'undefined' || !codeStr) return;
  try {
    const key = getTvOfflineQueueKey(codeStr);
    if (!Array.isArray(items) || items.length === 0) {
      window.localStorage.removeItem(key);
    } else {
      window.localStorage.setItem(key, JSON.stringify(items.slice(0, 50)));
    }
  } catch {
    /* ignore restricted storage */
  }
}

function sanitizeTvRescueUrl(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.startsWith('/\\')) {
    return ALLOWED_TV_RESCUE_PATH_RE.test(trimmed) ? trimmed : '';
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return '';
    if (parsed.hostname.toLowerCase() !== 'smarter.poker') return '';
    if (parsed.port) return '';
    if (!ALLOWED_TV_RESCUE_PATH_RE.test(parsed.pathname)) return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

export default function BigScreenTvSpectatorPage({
  initialCode = 'HG-LIVE01',
  initialLang = 'en',
  initialObsMode = '',
  initialEventTitle = 'Live Poker Tournament & Seat Display',
  initialVertical = 'home_games',
}) {
  const router = useRouter();
  const [lang, setLang] = useState(initialLang);
  const [soundEnabled, setSoundEnabled] = useState(false);
  const soundEnabledRef = useRef(false);
  const langRef = useRef(initialLang);
  const realtimeChannelRef = useRef(null);

  // Screen Wake Lock API State
  const [wakeLockSupported, setWakeLockSupported] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const wakeLockWantedRef = useRef(true);
  const wakeLockSentinelRef = useRef(null);

  const [eventTitle, setEventTitle] = useState(initialEventTitle || 'Live Poker Tournament & Seat Display');
  const [hostName, setHostName] = useState('Smarter.Poker Live Floor');
  const [vertical, setVertical] = useState(initialVertical || 'home_games');
  const [blindLevels, setBlindLevels] = useState(
    () => calculateHomeGamePlan({ players: 27, buyIn: 50, smallestChip: 100 }).blindLevels
  );
  const [startingStack, setStartingStack] = useState(54700);

  const [clockLevelNum, setClockLevelNum] = useState(1);
  const [clockSecondsLeft, setClockSecondsLeft] = useState(1200);
  const [clockPaused, setClockPaused] = useState(true);

  const [gameMode, setGameMode] = useState('tournament');
  const [cashStakes, setCashStakes] = useState('$1 / $2 NLH');
  const [bombPotIntervalMinutes, setBombPotIntervalMinutes] = useState(20);
  const [bombPotSecondsLeft, setBombPotSecondsLeft] = useState(1200);

  const [playersRemaining, setPlayersRemaining] = useState(9);
  const [totalEntrants, setTotalEntrants] = useState(9);
  const [rebuysCount, setRebuysCount] = useState(0);
  const [addonCount, setAddonCount] = useState(0);
  const [bountiesCount, setBountiesCount] = useState(0);
  const [knockoutBountyDollars, setKnockoutBountyDollars] = useState(0);
  const [maxSeats, setMaxSeats] = useState(27);
  const [seatsTaken, setSeatsTaken] = useState(0);

  const [seatAssignments, setSeatAssignments] = useState([]);
  const [seatRequests, setSeatRequests] = useState([]);
  const [playerBounties, setPlayerBounties] = useState({});
  const [directorControlsOpen, setDirectorControlsOpen] = useState(false);
  const [leadToken, setLeadToken] = useState('');
  const [hostPin, setHostPin] = useState('');
  const [assistantPin, setAssistantPin] = useState('');
  const [newAssistantPin, setNewAssistantPin] = useState('');
  const [directorBusyAction, setDirectorBusyAction] = useState('');
  const [resolvingReqId, setResolvingReqId] = useState('');
  const [directorStatus, setDirectorStatus] = useState('');
  const [sponsorBanners, setSponsorBanners] = useState([]);
  const [sponsorIdx, setSponsorIdx] = useState(0);
  const [sponsorDraftName, setSponsorDraftName] = useState('');
  const [sponsorDraftTier, setSponsorDraftTier] = useState('Table Sponsor');
  const [sponsorDraftTagline, setSponsorDraftTagline] = useState('');
  const [showPostEventRecap, setShowPostEventRecap] = useState(false);
  const [nextSeasonDateInput, setNextSeasonDateInput] = useState('');
  const [copiedRecapKey, setCopiedRecapKey] = useState('');
  const [podiumWinners, setPodiumWinners] = useState([]);
  const [activeBreak, setActiveBreak] = useState(null);
  const [breakSecondsLeft, setBreakSecondsLeft] = useState(0);
  const [qrScansTotal, setQrScansTotal] = useState(0);
  const [qrScansBySurface, setQrScansBySurface] = useState({});
  const [showSponsorReport, setShowSponsorReport] = useState(false);
  const [waitlistCount, setWaitlistCount] = useState(0);
  const [targetRaiseDollars, setTargetRaiseDollars] = useState(0);
  const [targetRaiseInput, setTargetRaiseInput] = useState('');
  const [suggestedBuyinDollars, setSuggestedBuyinDollars] = useState(100);
  const [tableSponsorDollars, setTableSponsorDollars] = useState(250);
  const [copiedRollCallBlast, setCopiedRollCallBlast] = useState(false);
  const [clubArenaRescueUrl, setClubArenaRescueUrl] = useState('');
  const [activeServerRescueUrl, setActiveServerRescueUrl] = useState('');
  const [rescueBroadcastNotice, setRescueBroadcastNotice] = useState('');
  const [rescueBroadcasting, setRescueBroadcasting] = useState(false);
  const [nightFinalized, setNightFinalized] = useState(false);
  const [podiumFirstInput, setPodiumFirstInput] = useState('');
  const [podiumSecondInput, setPodiumSecondInput] = useState('');
  const [podiumThirdInput, setPodiumThirdInput] = useState('');
  const [cobrandVendorName, setCobrandVendorName] = useState('');
  const [pendingSponsorPledges, setPendingSponsorPledges] = useState([]);
  const [resolvingSponsorId, setResolvingSponsorId] = useState('');
  const [onlineWarmupClubUrl, setOnlineWarmupClubUrl] = useState('');
  const [onlineWarmupPublishing, setOnlineWarmupPublishing] = useState(false);
  const [onlineWarmupNotice, setOnlineWarmupNotice] = useState('');
  const [isOnline, setIsOnline] = useState(true);
  const [offlineQueueCount, setOfflineQueueCount] = useState(0);
  const flushingOfflineQueueRef = useRef(false);
  const offlineRetryNotBeforeRef = useRef(0);
  const pendingQueryRescueUrlRef = useRef(false);
  const hostPinInputRef = useRef(null);

  const rawQueryCode = typeof router.query.code === 'string' ? router.query.code.trim().toUpperCase() : '';
  const activeCode = rawQueryCode || initialCode || 'HG-LIVE01';

  const rawObsParam = (
    typeof router.query.obs === 'string' ? router.query.obs : initialObsMode || ''
  )
    .trim()
    .toLowerCase();
  const isObsOverlay =
    rawObsParam === '1' ||
    rawObsParam === 'true' ||
    rawObsParam === 'compact' ||
    rawObsParam === 'banner';
  const isObsBanner = rawObsParam === 'banner';

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    langRef.current = lang;
  }, [lang]);

  const applyClockPayload = useCallback((rawClock) => {
    if (!rawClock || typeof rawClock !== 'object') return;

    if (rawClock.event_title || rawClock.eventTitle) {
      setEventTitle(String(rawClock.event_title || rawClock.eventTitle));
    }
    if (rawClock.vertical) {
      setVertical(String(rawClock.vertical));
    }

    const incomingMode = rawClock.game_mode || rawClock.gameMode;
    if (incomingMode === 'cash' || incomingMode === 'tournament') {
      setGameMode(incomingMode);
    }
    if (rawClock.cash_stakes || rawClock.cashStakes) {
      setCashStakes(String(rawClock.cash_stakes || rawClock.cashStakes));
    }
    const bpMins = Number(rawClock.bomb_pot_interval_minutes ?? rawClock.bombPotIntervalMinutes);
    if (Number.isFinite(bpMins) && bpMins >= 1) {
      setBombPotIntervalMinutes(bpMins);
    }

    const incomingBlinds = rawClock.blind_structure ?? rawClock.blindStructure;
    if (Array.isArray(incomingBlinds) && incomingBlinds.length > 0) {
      setBlindLevels(incomingBlinds);
    }

    const lvlNum = Number(
      rawClock.current_level ??
        rawClock.currentLevel ??
        (rawClock.levelIndex !== undefined ? Number(rawClock.levelIndex) + 1 : NaN)
    );
    if (Number.isFinite(lvlNum) && lvlNum >= 1) {
      setClockLevelNum((prevLvl) => {
        if (prevLvl !== lvlNum && soundEnabledRef.current) {
          const list = Array.isArray(incomingBlinds) && incomingBlinds.length > 0 ? incomingBlinds : [];
          const spec = list[lvlNum - 1];
          playBlindClockChime('level_up');
          if (spec) {
            announceBlindLevel({
              level: lvlNum,
              smallBlind: spec.smallBlind,
              bigBlind: spec.bigBlind,
              ante: spec.ante || 0,
              lang: langRef.current,
            });
          }
        }
        return lvlNum;
      });
    }

    const paused = Boolean(rawClock.is_paused ?? rawClock.isPaused ?? true);
    setClockPaused(paused);

    const baseSecs = Number(
      rawClock.remaining_seconds ?? rawClock.remainingSeconds ?? rawClock.secondsLeft ?? NaN
    );
    const startedAtRaw = rawClock.level_started_at ?? rawClock.levelStartedAt ?? null;
    if (Number.isFinite(baseSecs)) {
      if (!paused && startedAtRaw) {
        const startedMs = Date.parse(startedAtRaw);
        const elapsed = Number.isFinite(startedMs)
          ? Math.max(0, Math.floor((Date.now() - startedMs) / 1000))
          : 0;
        const computed = Math.max(0, baseSecs - elapsed);
        setClockSecondsLeft(computed);
        setBombPotSecondsLeft(computed > 0 ? computed : (Number.isFinite(bpMins) && bpMins > 0 ? bpMins * 60 : 1200));
      } else {
        setClockSecondsLeft(Math.max(0, baseSecs));
        setBombPotSecondsLeft(Math.max(0, baseSecs));
      }
    }

    const pRem = Number(rawClock.players_remaining ?? rawClock.playersRemaining);
    if (Number.isFinite(pRem) && pRem >= 0) setPlayersRemaining(pRem);

    const tEnt = Number(rawClock.total_entrants ?? rawClock.totalEntrants);
    if (Number.isFinite(tEnt) && tEnt >= 1) setTotalEntrants(tEnt);

    const embeddedClockMeta = Array.isArray(rawClock.payout_structure)
      ? rawClock.payout_structure.find((x) => x && typeof x === 'object' && x.__clockMeta === true)
      : null;

    const rebuys = Number(
      rawClock.rebuy_count ??
        rawClock.rebuys_count ??
        rawClock.rebuyCount ??
        rawClock.rebuysCount ??
        rawClock.metadata?.rebuy_count ??
        embeddedClockMeta?.rebuy_count
    );
    if (Number.isFinite(rebuys) && rebuys >= 0) setRebuysCount(rebuys);

    const addons = Number(
      rawClock.addon_count ??
        rawClock.addons_count ??
        rawClock.addonCount ??
        rawClock.addonsCount ??
        rawClock.metadata?.addon_count ??
        embeddedClockMeta?.addon_count
    );
    if (Number.isFinite(addons) && addons >= 0) setAddonCount(addons);

    const bounties = Number(rawClock.bounties_count ?? rawClock.bountiesCount);
    if (Number.isFinite(bounties) && bounties >= 0) setBountiesCount(bounties);

    const incomingReqs =
      rawClock.seatRequests ??
      rawClock.seat_requests ??
      rawClock.metadata?.seat_requests ??
      rawClock.metadata?.seatRequests ??
      embeddedClockMeta?.seat_requests;
    if (Array.isArray(incomingReqs)) {
      setSeatRequests(incomingReqs);
    }

    const incomingBountyMap =
      rawClock.playerBounties ??
      rawClock.player_bounties ??
      rawClock.metadata?.player_bounties ??
      rawClock.metadata?.playerBounties ??
      embeddedClockMeta?.player_bounties;
    if (incomingBountyMap && typeof incomingBountyMap === 'object') {
      setPlayerBounties(incomingBountyMap);
    }

    const bountyUsd = Number(
      rawClock.bounty_amount_dollars ?? rawClock.knockout_bounty_dollars ?? rawClock.knockoutBountyDollars
    );
    if (Number.isFinite(bountyUsd) && bountyUsd >= 0) setKnockoutBountyDollars(bountyUsd);

    const mSeats = Number(rawClock.max_seats ?? rawClock.maxSeats);
    if (Number.isFinite(mSeats) && mSeats >= 2) setMaxSeats(mSeats);

    const sStack = Number(rawClock.starting_stack ?? rawClock.startingStack);
    if (Number.isFinite(sStack) && sStack >= 100) setStartingStack(sStack);

    const incomingSeats = rawClock.seat_assignments ?? rawClock.seatAssignments;
    if (Array.isArray(incomingSeats)) {
      setSeatAssignments(incomingSeats);
    }

    const incomingSponsors =
      rawClock.sponsor_banners ??
      rawClock.sponsorBanners ??
      rawClock.sponsor_slots ??
      rawClock.sponsorSlots ??
      rawClock.tool_config?.sponsorBanners ??
      rawClock.tool_config?.sponsor_banners ??
      rawClock.toolConfig?.sponsorBanners ??
      rawClock.metadata?.sponsor_banners ??
      rawClock.metadata?.sponsorBanners;
    if (Array.isArray(incomingSponsors) && incomingSponsors.length > 0) {
      const normalized = incomingSponsors
        .map((s, idx) => normalizeTvSponsorItem(s, idx))
        .filter(Boolean)
        .slice(0, MAX_TV_SPONSORS);
      if (normalized.length > 0) setSponsorBanners(normalized);
    }

    const incomingCobrand =
      rawClock.cobrand_vendor_name ??
      rawClock.cobrandVendorName ??
      rawClock.metadata?.cobrand_vendor_name ??
      embeddedClockMeta?.cobrand_vendor_name;
    if (typeof incomingCobrand === 'string' && incomingCobrand.trim()) {
      setCobrandVendorName(incomingCobrand.trim());
    }

    const incomingPendingSponsors =
      rawClock.pending_sponsor_pledges ??
      rawClock.pendingSponsorPledges ??
      rawClock.metadata?.pending_sponsor_pledges ??
      rawClock.metadata?.pendingSponsorPledges ??
      embeddedClockMeta?.pending_sponsor_pledges ??
      embeddedClockMeta?.pendingSponsorPledges;
    if (Array.isArray(incomingPendingSponsors)) {
      setPendingSponsorPledges(
        incomingPendingSponsors.filter(
          (p) => p && String(p.status || 'pending').toLowerCase() === 'pending'
        )
      );
    }

    const incomingWarmupUrl =
      rawClock.online_warmup_club_url ??
      rawClock.onlineWarmupClubUrl ??
      rawClock.metadata?.online_warmup_club_url ??
      embeddedClockMeta?.online_warmup_club_url;
    if (typeof incomingWarmupUrl === 'string' && incomingWarmupUrl.trim()) {
      setOnlineWarmupClubUrl((prev) => prev || incomingWarmupUrl.trim());
    }

    const winners = rawClock.podium_winners ?? rawClock.podiumWinners;
    if (Array.isArray(winners)) {
      setPodiumWinners(winners);
      if (winners.length > 0) setNightFinalized(true);
    }
    if ('club_arena_rescue_url' in rawClock || 'clubArenaRescueUrl' in rawClock) {
      const incomingRescueUrl = rawClock.club_arena_rescue_url ?? rawClock.clubArenaRescueUrl;
      if (incomingRescueUrl === null || incomingRescueUrl === '') {
        setActiveServerRescueUrl('');
        if (!pendingQueryRescueUrlRef.current) {
          setClubArenaRescueUrl('');
        }
      } else if (typeof incomingRescueUrl === 'string' && incomingRescueUrl.trim()) {
        const cleanUrl = sanitizeTvRescueUrl(incomingRescueUrl) || incomingRescueUrl.trim();
        setActiveServerRescueUrl(sanitizeTvRescueUrl(incomingRescueUrl));
        setClubArenaRescueUrl(cleanUrl);
      }
    }

    const incomingBreak =
      rawClock.active_break ??
      rawClock.activeBreak ??
      rawClock.metadata?.active_break ??
      rawClock.metadata?.activeBreak ??
      embeddedClockMeta?.active_break;
    if (incomingBreak !== undefined) {
      if (incomingBreak && typeof incomingBreak === 'object' && incomingBreak.active !== false) {
        setActiveBreak(incomingBreak);
        const endsIso = incomingBreak.endsAt || incomingBreak.ends_at || '';
        const endsMs = endsIso ? Date.parse(endsIso) : NaN;
        if (Number.isFinite(endsMs)) {
          const left = Math.max(0, Math.floor((endsMs - Date.now()) / 1000));
          setBreakSecondsLeft(left);
          if (left === 0) setActiveBreak(null);
        } else {
          const fallbackSecs = Number(
            incomingBreak.remainingSeconds ??
              incomingBreak.remaining_seconds ??
              Number(incomingBreak.durationMinutes || 15) * 60
          );
          setBreakSecondsLeft(Math.max(0, Number.isFinite(fallbackSecs) ? fallbackSecs : 900));
        }
      } else {
        setActiveBreak(null);
        setBreakSecondsLeft(0);
      }
    }

    const incomingScansTotal = Number(
      rawClock.qr_scans_total ??
        rawClock.qrScansTotal ??
        rawClock.metadata?.qr_scans_total ??
        rawClock.metadata?.qrScansTotal ??
        embeddedClockMeta?.qr_scans_total
    );
    if (Number.isFinite(incomingScansTotal) && incomingScansTotal >= 0) {
      setQrScansTotal(incomingScansTotal);
    }

    const incomingScansBySurface =
      rawClock.qr_scans_by_surface ??
      rawClock.qrScansBySurface ??
      rawClock.metadata?.qr_scans_by_surface ??
      rawClock.metadata?.qrScansBySurface ??
      embeddedClockMeta?.qr_scans_by_surface;
    if (incomingScansBySurface && typeof incomingScansBySurface === 'object' && !Array.isArray(incomingScansBySurface)) {
      setQrScansBySurface(incomingScansBySurface);
    }

    const incomingTargetRaise = Number(
      rawClock.target_raise_dollars ??
        rawClock.targetRaiseDollars ??
        rawClock.metadata?.target_raise_dollars ??
        rawClock.metadata?.targetRaiseDollars ??
        embeddedClockMeta?.target_raise_dollars ??
        embeddedClockMeta?.targetRaiseDollars
    );
    if (Number.isFinite(incomingTargetRaise) && incomingTargetRaise >= 0) {
      setTargetRaiseDollars(incomingTargetRaise);
      if (incomingTargetRaise > 0) {
        setTargetRaiseInput((prev) => prev || String(incomingTargetRaise));
      }
    }

    const incomingBuyin = Number(
      rawClock.suggested_buyin_dollars ??
        rawClock.suggestedBuyinDollars ??
        rawClock.metadata?.suggested_buyin_dollars ??
        embeddedClockMeta?.suggested_buyin_dollars
    );
    if (Number.isFinite(incomingBuyin) && incomingBuyin > 0) {
      setSuggestedBuyinDollars(incomingBuyin);
    }

    const incomingSponsorTier = Number(
      rawClock.table_sponsor_dollars ??
        rawClock.tableSponsorDollars ??
        rawClock.metadata?.table_sponsor_dollars ??
        embeddedClockMeta?.table_sponsor_dollars
    );
    if (Number.isFinite(incomingSponsorTier) && incomingSponsorTier >= 0) {
      setTableSponsorDollars(incomingSponsorTier);
    }
  }, []);

  const fetchInitialSnapshot = useCallback(
    async (codeStr) => {
      if (!codeStr) return;
      try {
        const [scanRes, syncRes] = await Promise.all([
          fetch(`/api/growth/table-scan?code=${encodeURIComponent(codeStr)}`),
          fetch(`/api/growth/clock-sync?code=${encodeURIComponent(codeStr)}`),
        ]);
        const scanBody = await scanRes.json().catch(() => ({}));
        const syncBody = await syncRes.json().catch(() => ({}));

        if (scanRes.ok && scanBody?.ok && scanBody.table) {
          const tbl = scanBody.table;
          if (tbl.title) setEventTitle(tbl.title);
          if (tbl.hostName) setHostName(tbl.hostName);
          if (tbl.vertical) setVertical(tbl.vertical);
          if (tbl.cobrandVendorName || tbl.cobrand_vendor_name) {
            setCobrandVendorName(String(tbl.cobrandVendorName || tbl.cobrand_vendor_name));
          }
          if (Array.isArray(tbl.blindLevels) && tbl.blindLevels.length > 0) {
            setBlindLevels(tbl.blindLevels);
          }
          if (Number.isFinite(Number(tbl.maxSeats))) setMaxSeats(Number(tbl.maxSeats));
          const confirmed = Number(scanBody.seatsTaken ?? tbl.checkedInPlayers ?? 0);
          if (Number.isFinite(confirmed)) {
            setSeatsTaken(confirmed);
            if (confirmed > 0) {
              setTotalEntrants((prev) => Math.max(prev, confirmed));
              setPlayersRemaining((prev) => (prev === 9 && confirmed !== 9 ? confirmed : prev));
            }
          }
          const incomingWaitlist = Number(scanBody.waitlistCount ?? tbl.waitlistPlayers ?? 0);
          if (Number.isFinite(incomingWaitlist) && incomingWaitlist >= 0) {
            setWaitlistCount(incomingWaitlist);
          }
          const incomingGoalFromTbl = Number(tbl.targetRaiseDollars ?? tbl.target_raise_dollars ?? 0);
          if (Number.isFinite(incomingGoalFromTbl) && incomingGoalFromTbl > 0) {
            setTargetRaiseDollars((prev) => (prev > 0 ? prev : incomingGoalFromTbl));
            setTargetRaiseInput((prev) => prev || String(incomingGoalFromTbl));
          }
          if (Number(tbl.suggestedBuyinDollars ?? tbl.suggested_buyin_dollars) > 0) {
            setSuggestedBuyinDollars(Number(tbl.suggestedBuyinDollars ?? tbl.suggested_buyin_dollars));
          }
          if (Number(tbl.tableSponsorDollars ?? tbl.table_sponsor_dollars) > 0) {
            setTableSponsorDollars(Number(tbl.tableSponsorDollars ?? tbl.table_sponsor_dollars));
          }
          const slots = Array.isArray(tbl.sponsorSlots) ? tbl.sponsorSlots : [];
          if (slots.length > 0) {
            setSponsorBanners(slots);
          }
          if (scanBody.liveClock) {
            applyClockPayload(scanBody.liveClock);
          }
        }

        if (syncRes.ok && syncBody?.ok) {
          if (Number.isFinite(Number(syncBody.seatsTaken))) {
            setSeatsTaken(Number(syncBody.seatsTaken));
          }
          if (syncBody.clock) {
            applyClockPayload(syncBody.clock);
          }
          if (Array.isArray(syncBody.seatRequests)) {
            setSeatRequests(syncBody.seatRequests);
          }
          if (Array.isArray(syncBody.pendingSponsorPledges)) {
            setPendingSponsorPledges(
              syncBody.pendingSponsorPledges.filter(
                (p) => p && String(p.status || 'pending').toLowerCase() === 'pending'
              )
            );
          }
          if (Number.isFinite(Number(syncBody.rebuyCount))) {
            setRebuysCount(Number(syncBody.rebuyCount));
          }
          if (Number.isFinite(Number(syncBody.addonCount))) {
            setAddonCount(Number(syncBody.addonCount));
          }
          if (syncBody.playerBounties && typeof syncBody.playerBounties === 'object') {
            setPlayerBounties(syncBody.playerBounties);
          }
          if (Number.isFinite(Number(syncBody.qrScansTotal))) {
            setQrScansTotal(Number(syncBody.qrScansTotal));
          }
          if (syncBody.qrScansBySurface && typeof syncBody.qrScansBySurface === 'object') {
            setQrScansBySurface(syncBody.qrScansBySurface);
          }
        }
      } catch {
        /* keep local defaults offline */
      }
    },
    [applyClockPayload]
  );

  // Screen Wake Lock API: request on mount, re-acquire on visibilitychange, release on unmount
  const acquireWakeLock = useCallback(async () => {
    if (typeof navigator === 'undefined' || !navigator.wakeLock || typeof navigator.wakeLock.request !== 'function') {
      return false;
    }
    try {
      if (wakeLockSentinelRef.current && !wakeLockSentinelRef.current.released) {
        setWakeLockActive(true);
        return true;
      }
      const sentinel = await navigator.wakeLock.request('screen');
      wakeLockSentinelRef.current = sentinel;
      setWakeLockActive(true);
      if (typeof sentinel.addEventListener === 'function') {
        sentinel.addEventListener('release', () => {
          if (wakeLockSentinelRef.current === sentinel) {
            setWakeLockActive(false);
          }
        });
      }
      return true;
    } catch {
      setWakeLockActive(false);
      return false;
    }
  }, []);

  const releaseWakeLock = useCallback(async () => {
    const sentinel = wakeLockSentinelRef.current;
    wakeLockSentinelRef.current = null;
    setWakeLockActive(false);
    if (sentinel && typeof sentinel.release === 'function') {
      try {
        await sentinel.release();
      } catch {
        /* ignore */
      }
    }
  }, []);

  useEffect(() => {
    if (typeof navigator === 'undefined' || typeof document === 'undefined') return undefined;
    const supported = Boolean(navigator.wakeLock && typeof navigator.wakeLock.request === 'function');
    setWakeLockSupported(supported);
    if (!supported) return undefined;

    if (wakeLockWantedRef.current) {
      void acquireWakeLock();
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible' && wakeLockWantedRef.current) {
        void acquireWakeLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      void releaseWakeLock();
    };
  }, [acquireWakeLock, releaseWakeLock]);

  const handleToggleWakeLock = async () => {
    if (wakeLockActive) {
      wakeLockWantedRef.current = false;
      await releaseWakeLock();
    } else {
      wakeLockWantedRef.current = true;
      await acquireWakeLock();
    }
  };

  // OBS Transparent Browser Source Canvas Mode (restores prior background on cleanup)
  useEffect(() => {
    if (typeof document === 'undefined' || !isObsOverlay) return undefined;
    const prevHtmlBg = document.documentElement.style.background;
    const prevBodyBg = document.body.style.background;
    document.documentElement.style.background = 'transparent';
    document.body.style.background = 'transparent';
    return () => {
      document.documentElement.style.background = prevHtmlBg;
      document.body.style.background = prevBodyBg;
    };
  }, [isObsOverlay]);

  // 1-Second Active Break Countdown Ticker
  useEffect(() => {
    if (!activeBreak || breakSecondsLeft <= 0) return undefined;
    const timer = window.setInterval(() => {
      setBreakSecondsLeft((prev) => {
        if (prev <= 1) {
          setActiveBreak(null);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [activeBreak, breakSecondsLeft]);

  useEffect(() => {
    if (typeof window === 'undefined' || !activeCode) return;
    const qToken = typeof router.query.host_token === 'string' ? router.query.host_token.trim() : '';
    const qPin = typeof router.query.pin === 'string' ? router.query.pin.trim() : '';
    if (qPin) {
      setHostPin(qPin);
      try {
        window.sessionStorage.setItem(`sp_host_pin_${activeCode}`, qPin);
      } catch {
        /* ignore */
      }
    } else {
      try {
        const storedPin = window.sessionStorage.getItem(`sp_host_pin_${activeCode}`);
        if (storedPin && storedPin.trim()) {
          setHostPin((prev) => prev || storedPin.trim());
        }
      } catch {
        /* ignore */
      }
    }
    if (qToken) {
      setLeadToken(qToken);
      try {
        window.localStorage.setItem(`sp_host_token_${activeCode}`, qToken);
      } catch {
        /* ignore */
      }
      return;
    }
    try {
      const savedTok = window.localStorage.getItem(`sp_host_token_${activeCode}`);
      if (savedTok && savedTok.trim()) {
        setLeadToken(savedTok.trim());
        return;
      }
      const hgRaw = window.localStorage.getItem('sp_hg_clock_v2');
      if (hgRaw) {
        const parsed = JSON.parse(hgRaw);
        if (parsed?.tableCode === activeCode && parsed?.captureToken) {
          setLeadToken(String(parsed.captureToken));
        }
      }
    } catch {
      /* ignore */
    }
  }, [activeCode, router.query.host_token, router.query.pin]);

  const persistVerifiedHostPin = useCallback(
    (pinVal) => {
      const clean = String(pinVal || '').trim();
      if (!clean || typeof window === 'undefined' || !activeCode) return;
      try {
        window.sessionStorage.setItem(`sp_host_pin_${activeCode}`, clean);
      } catch {
        /* ignore */
      }
    },
    [activeCode]
  );

  const promptHostPinFocus = useCallback((promptMsg) => {
    setDirectorControlsOpen(true);
    setDirectorStatus(promptMsg);
    if (typeof window !== 'undefined') {
      window.requestAnimationFrame(() => {
        if (hostPinInputRef.current && typeof hostPinInputRef.current.focus === 'function') {
          hostPinInputRef.current.focus();
        }
      });
    }
  }, []);

  const pendingSeatRequests = useMemo(
    () =>
      (Array.isArray(seatRequests) ? seatRequests : []).filter(
        (r) => String(r?.status || 'pending').toLowerCase() === 'pending'
      ),
    [seatRequests]
  );

  const bountyLeaders = useMemo(() => {
    if (Array.isArray(playerBounties)) {
      return playerBounties
        .map((item) => ({
          name: String(item?.playerName || item?.displayName || item?.name || ''),
          count: Number(item?.bounties ?? item?.count ?? 0),
        }))
        .filter((x) => x.name && x.count > 0)
        .sort((a, b) => b.count - a.count);
    }
    if (playerBounties && typeof playerBounties === 'object') {
      return Object.entries(playerBounties)
        .map(([name, count]) => ({ name: String(name), count: Number(count || 0) }))
        .filter((x) => x.name && x.count > 0)
        .sort((a, b) => b.count - a.count);
    }
    return [];
  }, [playerBounties]);

  const hasHostAuthCredentials = Boolean(
    leadToken.trim() || hostPin.trim() || assistantPin.trim()
  );

  const enqueueOfflineClockMutation = useCallback(
    (payload) => {
      if (!activeCode || !payload) return 0;
      const current = readTvOfflineQueue(activeCode);
      const next = [
        ...current,
        {
          id: `tvq_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          payload,
          queuedAt: new Date().toISOString(),
        },
      ];
      writeTvOfflineQueue(activeCode, next);
      setOfflineQueueCount(next.length);
      return next.length;
    },
    [activeCode]
  );

  const flushTvOfflineQueue = useCallback(async () => {
    const MAX_TV_OFFLINE_FLUSH_PER_PASS = 15;
    if (!activeCode || flushingOfflineQueueRef.current) return;
    if (Date.now() < offlineRetryNotBeforeRef.current) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    const queued = readTvOfflineQueue(activeCode);
    if (queued.length === 0) {
      setOfflineQueueCount(0);
      return;
    }
    flushingOfflineQueueRef.current = true;
    const batchLimit = Math.min(queued.length, MAX_TV_OFFLINE_FLUSH_PER_PASS);
    const remaining = [];
    let haltedEarly = false;
    for (let i = 0; i < batchLimit; i += 1) {
      const entry = queued[i];
      try {
        const res = await fetch('/api/growth/clock-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(entry.payload),
        });
        const body = await res.json().catch(() => ({}));
        if (res.ok && body?.ok) {
          if (body.clock) applyClockPayload(body.clock);
        } else if (res.status === 429) {
          const retryHeader = res.headers && typeof res.headers.get === 'function' ? res.headers.get('Retry-After') : null;
          const statedWaitSecs = Math.max(1, Math.min(300, Number(retryHeader || body?.retryAfter) || 60));
          offlineRetryNotBeforeRef.current = Date.now() + statedWaitSecs * 1000;
          remaining.push(...queued.slice(i));
          haltedEarly = true;
          break;
        } else if (res.status >= 500) {
          remaining.push(...queued.slice(i));
          haltedEarly = true;
          break;
        }
      } catch {
        remaining.push(...queued.slice(i));
        haltedEarly = true;
        break;
      }
    }
    if (!haltedEarly && queued.length > batchLimit) {
      remaining.push(...queued.slice(batchLimit));
    }
    writeTvOfflineQueue(activeCode, remaining);
    setOfflineQueueCount(remaining.length);
    if (remaining.length === 0) {
      setDirectorStatus('Queued Offline Floor Actions Synced Live To Cloud!');
    }
    flushingOfflineQueueRef.current = false;
  }, [activeCode, applyClockPayload]);

  useEffect(() => {
    if (typeof window === 'undefined' || !activeCode) return undefined;
    setIsOnline(window.navigator?.onLine !== false);
    setOfflineQueueCount(readTvOfflineQueue(activeCode).length);
    if (typeof router.query.cobrand === 'string' && router.query.cobrand.trim()) {
      setCobrandVendorName((prev) => prev || router.query.cobrand.trim());
    }
    const onOnline = () => {
      setIsOnline(true);
      void flushTvOfflineQueue();
    };
    const onOffline = () => {
      setIsOnline(false);
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    const retryTimer = window.setInterval(() => {
      if (window.navigator?.onLine !== false && readTvOfflineQueue(activeCode).length > 0) {
        void flushTvOfflineQueue();
      }
    }, 10000);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.clearInterval(retryTimer);
    };
  }, [activeCode, flushTvOfflineQueue, router.query.cobrand]);

  const sendOrQueueClockMutation = useCallback(
    async (payload) => {
      const authed = Boolean(
        payload.leadToken || payload.captureToken || payload.hostPin || payload.assistantPin
      );
      if (authed && typeof navigator !== 'undefined' && navigator.onLine === false) {
        const count = enqueueOfflineClockMutation(payload);
        return { queuedOffline: true, queueCount: count };
      }
      try {
        const res = await fetch('/api/growth/clock-sync', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        if (authed && res.status >= 500) {
          const count = enqueueOfflineClockMutation(payload);
          return { queuedOffline: true, queueCount: count };
        }
        const body = await res.json().catch(() => ({}));
        return { res, body, queuedOffline: false };
      } catch (err) {
        if (authed) {
          const count = enqueueOfflineClockMutation(payload);
          return { queuedOffline: true, queueCount: count };
        }
        throw err;
      }
    },
    [enqueueOfflineClockMutation]
  );

  const handleResolveSeatAction = async (requestId, resolution) => {
    if (!activeCode || !requestId || resolvingReqId) return;
    if (!leadToken.trim() && !hostPin.trim() && !assistantPin.trim()) {
      promptHostPinFocus('Enter Primary Host PIN, Assistant PIN, Or Host Token In Director Controls First.');
      return;
    }
    setResolvingReqId(requestId);
    setDirectorStatus('');
    const reqPayload = {
      action: 'resolve_seat_action',
      code: activeCode,
      tableCode: activeCode,
      hostPin: hostPin.trim() || undefined,
      assistantPin: assistantPin.trim() || undefined,
      leadToken: leadToken.trim() || undefined,
      captureToken: leadToken.trim() || undefined,
      requestId,
      resolution,
    };
    try {
      const outcome = await sendOrQueueClockMutation(reqPayload);
      if (outcome.queuedOffline) {
        setSeatRequests((prev) => prev.filter((r) => r?.id !== requestId));
        setDirectorStatus(`Saved Offline (${outcome.queueCount} Queued) - Auto-Syncing On Wi-Fi Reconnect.`);
        return;
      }
      const { res, body } = outcome;
      if (res.ok && body?.ok) {
        persistVerifiedHostPin(hostPin);
        if (body.clock) applyClockPayload(body.clock);
        if (Array.isArray(body.seatRequests)) setSeatRequests(body.seatRequests);
        if (Number.isFinite(Number(body.rebuyCount))) setRebuysCount(Number(body.rebuyCount));
        if (Number.isFinite(Number(body.addonCount))) setAddonCount(Number(body.addonCount));
        if (body.playerBounties && typeof body.playerBounties === 'object') {
          setPlayerBounties(body.playerBounties);
        }
        setDirectorStatus(
          resolution === 'approve' ? 'Request Approved & Applied To Live Floor Totals.' : 'Request Dismissed.'
        );
      } else {
        setDirectorStatus(body?.error || 'Enter Host Token Or PIN In Director Controls To Resolve Requests.');
        setDirectorControlsOpen(true);
      }
    } catch {
      setDirectorStatus('Network Error Resolving Seat Request.');
    } finally {
      setResolvingReqId('');
    }
  };

  const handleDirectorFloorAction = async (actionName, extraPayload = {}, successMsg = 'Floor Action Synced.') => {
    if (!activeCode || directorBusyAction) return;
    const allowsAssistant = actionName === 'start_break' || actionName === 'end_break';
    if (!leadToken.trim() && !hostPin.trim() && !(allowsAssistant && assistantPin.trim())) {
      promptHostPinFocus(
        allowsAssistant
          ? 'Enter Primary Host PIN, Assistant PIN, Or Host Token Before Running Floor Controls.'
          : 'Enter Primary Host PIN Or Host Token In Director Controls First.'
      );
      return;
    }
    setDirectorBusyAction(actionName);
    setDirectorStatus('');
    const floorPayload = {
      action: actionName,
      code: activeCode,
      tableCode: activeCode,
      hostPin: hostPin.trim() || undefined,
      assistantPin: assistantPin.trim() || undefined,
      leadToken: leadToken.trim() || undefined,
      captureToken: leadToken.trim() || undefined,
      ...extraPayload,
    };
    try {
      const outcome = await sendOrQueueClockMutation(floorPayload);
      if (outcome.queuedOffline) {
        if (actionName === 'start_break') {
          const endsAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
          setActiveBreak({ active: true, label: '15-Minute Color-Up Break', durationMinutes: 15, endsAt });
          setBreakSecondsLeft(900);
          setClockPaused(true);
        } else if (actionName === 'end_break') {
          setActiveBreak(null);
          setBreakSecondsLeft(0);
        }
        setDirectorStatus(`Saved In Offline Queue (${outcome.queueCount}) - Auto-Syncing On Wi-Fi Reconnect.`);
        return;
      }
      const { res, body } = outcome;
      if (res.ok && body?.ok) {
        persistVerifiedHostPin(hostPin);
        if (body.clock) applyClockPayload(body.clock);
        if (actionName === 'start_break' && !body.clock?.metadata?.active_break) {
          const endsAt = new Date(Date.now() + 15 * 60 * 1000).toISOString();
          setActiveBreak({ active: true, label: '15-Minute Color-Up Break', durationMinutes: 15, endsAt });
          setBreakSecondsLeft(900);
          setClockPaused(true);
        } else if (actionName === 'end_break') {
          setActiveBreak(null);
          setBreakSecondsLeft(0);
        } else if (actionName === 'start_new_session_night') {
          setClockLevelNum(1);
          const lvl1Mins = Number(blindLevels[0]?.minutes || 20);
          setClockSecondsLeft(lvl1Mins * 60);
          setClockPaused(true);
          setRebuysCount(0);
          setAddonCount(0);
          setBountiesCount(0);
          setPlayerBounties({});
          setPodiumWinners([]);
          setActiveBreak(null);
          setBreakSecondsLeft(0);
          pendingQueryRescueUrlRef.current = false;
          setActiveServerRescueUrl('');
          setClubArenaRescueUrl('');
          setRescueBroadcastNotice('');
          setNightFinalized(false);
          setPodiumFirstInput('');
          setPodiumSecondInput('');
          setPodiumThirdInput('');
        }
        if (actionName === 'set_assistant_pin') {
          setNewAssistantPin('');
        }
        if (actionName === 'finalize_league_night') {
          setNightFinalized(true);
        }
        setDirectorStatus(successMsg);
        if (realtimeChannelRef.current && body.clock) {
          void Promise.resolve(
            realtimeChannelRef.current.send({
              type: 'broadcast',
              event: 'clock_state',
              payload: body.clock,
            })
          ).catch(() => {});
        }
      } else {
        setDirectorStatus(
          body?.error || 'Provide Valid Host Token, Primary Host PIN, Or Scoped Assistant PIN.'
        );
        setDirectorControlsOpen(true);
      }
    } catch {
      setDirectorStatus('Network Error Syncing Floor Action.');
    } finally {
      setDirectorBusyAction('');
    }
  };

  useEffect(() => {
    if (typeof window !== 'undefined' && activeCode) {
      try {
        const storedTok = window.localStorage.getItem(`sp_host_token_${activeCode}`);
        if (storedTok) setLeadToken((prev) => prev || storedTok);
        const searchParams = new URLSearchParams(window.location.search || '');
        const searchMode = (searchParams.get('mode') || '').trim().toLowerCase();
        const fromWarmup = (searchParams.get('warmupUrl') || '').trim();
        const fromRescue = (searchParams.get('rescueUrl') || '').trim();
        if (fromWarmup || (fromRescue && searchMode === 'warmup')) {
          setOnlineWarmupClubUrl(fromWarmup || fromRescue);
          setDirectorControlsOpen(true);
        } else if (fromRescue) {
          pendingQueryRescueUrlRef.current = true;
          setClubArenaRescueUrl(fromRescue);
          setDirectorControlsOpen(true);
        }
      } catch {
        /* ignore */
      }
    }
    if (router.isReady) {
      const queryMode =
        typeof router.query.mode === 'string' ? router.query.mode.trim().toLowerCase() : '';
      const queryWarmup =
        typeof router.query.warmupUrl === 'string' ? router.query.warmupUrl.trim() : '';
      const queryRescue =
        typeof router.query.rescueUrl === 'string' ? router.query.rescueUrl.trim() : '';
      if (queryWarmup || (queryRescue && queryMode === 'warmup')) {
        setOnlineWarmupClubUrl(queryWarmup || queryRescue);
        setDirectorControlsOpen(true);
      } else if (queryRescue) {
        pendingQueryRescueUrlRef.current = true;
        setClubArenaRescueUrl(queryRescue);
        setDirectorControlsOpen(true);
      }
    }
  }, [activeCode, router.isReady, router.query.mode, router.query.rescueUrl, router.query.warmupUrl]);

  const handleBroadcastRainoutRescue = async () => {
    const cleanRescue = clubArenaRescueUrl.trim();
    if (!activeCode || !cleanRescue || rescueBroadcasting) return;
    if (!leadToken.trim() && !hostPin.trim()) {
      promptHostPinFocus('Enter Primary Host PIN Or Host Token Before Broadcasting An Online Rescue Table.');
      return;
    }
    setRescueBroadcasting(true);
    setRescueBroadcastNotice('');
    setDirectorStatus('');
    const rescuePayload = {
      tableCode: activeCode,
      code: activeCode,
      action: 'announce_rainout_rescue',
      clubArenaRescueUrl: cleanRescue,
      captureToken: leadToken.trim() || undefined,
      leadToken: leadToken.trim() || undefined,
      hostPin: hostPin.trim() || undefined,
    };
    try {
      const outcome = await sendOrQueueClockMutation(rescuePayload);
      if (outcome.queuedOffline) {
        setRescueBroadcastNotice(`Saved Offline (${outcome.queueCount}) - Auto-Syncing On Reconnect.`);
        return;
      }
      const { res, body } = outcome;
      if (res.ok && body?.ok) {
        pendingQueryRescueUrlRef.current = false;
        persistVerifiedHostPin(hostPin);
        if (body.clock) applyClockPayload(body.clock);
        else setActiveServerRescueUrl(sanitizeTvRescueUrl(cleanRescue));
        setRescueBroadcastNotice('Online Rescue Table Broadcast Live To Seated Players!');
        setDirectorStatus('Online Rescue Table Broadcast Live To Seated Players!');
        if (realtimeChannelRef.current && body.clock) {
          void Promise.resolve(
            realtimeChannelRef.current.send({
              type: 'broadcast',
              event: 'clock_state',
              payload: body.clock,
            })
          ).catch(() => {});
        }
      } else {
        setDirectorStatus(
          body?.error || 'Enter Host Token Or Primary Host PIN To Broadcast Online Rescue Table.'
        );
        setDirectorControlsOpen(true);
      }
    } catch {
      setDirectorStatus('Network Error Broadcasting Online Rescue Table.');
    } finally {
      setRescueBroadcasting(false);
    }
  };

  const handleResolveGuestSponsorPledge = async (pledgeId, resolution) => {
    if (!activeCode || !pledgeId || resolvingSponsorId) return;
    if (!leadToken.trim() && !hostPin.trim()) {
      promptHostPinFocus('Enter Primary Host PIN Or Host Token Before Approving Sponsor Signage.');
      return;
    }
    setResolvingSponsorId(pledgeId);
    setDirectorStatus('');
    const payload = {
      action: 'approve_guest_sponsor_pledge',
      code: activeCode,
      tableCode: activeCode,
      pledgeId,
      resolution,
      approved: resolution === 'approve',
      hostPin: hostPin.trim() || undefined,
      leadToken: leadToken.trim() || undefined,
      captureToken: leadToken.trim() || undefined,
    };
    try {
      const outcome = await sendOrQueueClockMutation(payload);
      if (outcome.queuedOffline) {
        setPendingSponsorPledges((prev) => prev.filter((p) => (p.id || p.pledgeId) !== pledgeId));
        setDirectorStatus(`Sponsor Decision Queued Offline (${outcome.queueCount}) - Auto-Syncing On Reconnect.`);
        return;
      }
      const { res, body } = outcome;
      if (res.ok && body?.ok) {
        persistVerifiedHostPin(hostPin);
        if (body.clock) applyClockPayload(body.clock);
        setPendingSponsorPledges((prev) => prev.filter((p) => (p.id || p.pledgeId) !== pledgeId));
        setDirectorStatus(
          resolution === 'approve'
            ? 'Guest Sponsor Approved & Added To Live TV Ticker!'
            : 'Guest Sponsor Application Dismissed.'
        );
      } else {
        setDirectorStatus(body?.error || 'Provide Valid Host Token Or Host PIN To Approve Sponsor Pledges.');
        setDirectorControlsOpen(true);
      }
    } catch {
      setDirectorStatus('Network Error Resolving Guest Sponsor Pledge.');
    } finally {
      setResolvingSponsorId('');
    }
  };

  const handlePublishOnlineWarmupClub = async () => {
    const defaultWarmup = `https://smarter.poker/hub/club-arena/?warmup=1&auto=1&table=${encodeURIComponent(
      activeCode
    )}&title=${encodeURIComponent(eventTitle)}`;
    const cleanWarmup = (onlineWarmupClubUrl || defaultWarmup).trim();
    if (!activeCode || !cleanWarmup || onlineWarmupPublishing) return;
    if (!leadToken.trim() && !hostPin.trim()) {
      promptHostPinFocus('Enter Primary Host PIN Or Host Token Before Publishing Online Warmup Club.');
      return;
    }
    setOnlineWarmupPublishing(true);
    setOnlineWarmupNotice('');
    setDirectorStatus('');
    const payload = {
      action: 'announce_online_warmup_club',
      code: activeCode,
      tableCode: activeCode,
      onlineWarmupClubUrl: cleanWarmup,
      online_warmup_club_url: cleanWarmup,
      captureToken: leadToken.trim() || undefined,
      leadToken: leadToken.trim() || undefined,
      hostPin: hostPin.trim() || undefined,
    };
    try {
      const outcome = await sendOrQueueClockMutation(payload);
      if (outcome.queuedOffline) {
        setOnlineWarmupNotice(`Saved Offline (${outcome.queueCount}) - Auto-Syncing On Reconnect.`);
        return;
      }
      const { res, body } = outcome;
      if (res.ok && body?.ok) {
        persistVerifiedHostPin(hostPin);
        if (body.clock) applyClockPayload(body.clock);
        setOnlineWarmupClubUrl(cleanWarmup);
        setOnlineWarmupNotice('Year-Round Online Warmup Club Published Live!');
        setDirectorStatus('Year-Round Online Warmup Club Published Live!');
      } else {
        setDirectorStatus(body?.error || 'Provide Valid Host Token Or Host PIN To Publish Warmup Club.');
        setDirectorControlsOpen(true);
      }
    } catch {
      setDirectorStatus('Network Error Publishing Online Warmup Club.');
    } finally {
      setOnlineWarmupPublishing(false);
    }
  };

  useEffect(() => {
    if (router.isReady && router.query.lang) {
      setLang(normalizeGrowthLang(router.query.lang));
    }
    void fetchInitialSnapshot(activeCode);
  }, [router.isReady, router.query.lang, activeCode, fetchInitialSnapshot]);

  // Realtime subscription to `growth-clock:${activeCode}`
  useEffect(() => {
    if (!activeCode) return undefined;
    let channel = null;
    try {
      channel = supabase
        .channel(`growth-clock:${activeCode}`)
        .on('broadcast', { event: 'clock_state' }, (msg) => {
          applyClockPayload(msg?.payload || msg);
        })
        .subscribe();
      realtimeChannelRef.current = channel;
    } catch {
      /* ignore offline */
    }
    return () => {
      realtimeChannelRef.current = null;
      if (channel) {
        try {
          supabase.removeChannel(channel);
        } catch {
          /* ignore */
        }
      }
    };
  }, [activeCode, applyClockPayload]);

  // 1-Second Tournament or Bomb-Pot Countdown Tick + Audio Chimes
  useEffect(() => {
    if (clockPaused) return undefined;

    if (gameMode === 'cash') {
      const timer = window.setInterval(() => {
        setBombPotSecondsLeft((prev) => {
          if (prev === 61 && soundEnabledRef.current) {
            playBlindClockChime('warning_60s');
          }
          if (prev > 1) return prev - 1;
          if (soundEnabledRef.current) {
            playBlindClockChime('bomb_pot');
            announceBlindLevel({
              isBombPot: true,
              lang: langRef.current,
            });
          }
          return Math.max(60, bombPotIntervalMinutes * 60);
        });
      }, 1000);
      return () => window.clearInterval(timer);
    }

    const timer = window.setInterval(() => {
      setClockSecondsLeft((prev) => {
        if (prev === 61 && soundEnabledRef.current) {
          playBlindClockChime('warning_60s');
        }
        if (prev > 1) return prev - 1;
        setClockLevelNum((lvlNum) => {
          const maxLvls = blindLevels.length || 12;
          const nextNum = Math.min(maxLvls, lvlNum + 1);
          const nextSpec = blindLevels[nextNum - 1] || blindLevels[blindLevels.length - 1];
          setClockSecondsLeft((nextSpec?.minutes || 20) * 60);
          if (soundEnabledRef.current && nextSpec) {
            playBlindClockChime('level_up');
            announceBlindLevel({
              level: nextNum,
              smallBlind: nextSpec.smallBlind,
              bigBlind: nextSpec.bigBlind,
              ante: nextSpec.ante || 0,
              lang: langRef.current,
            });
          }
          return nextNum;
        });
        return 0;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [clockPaused, gameMode, blindLevels, bombPotIntervalMinutes]);

  // 10-Second Rotating Table-Sponsor TV Signage Ribbon (pure client UI rotation - zero /api/ calls)
  useEffect(() => {
    if (sponsorBanners.length <= 1) return undefined;
    const rotator = window.setInterval(() => {
      setSponsorIdx((prev) => (prev + 1) % sponsorBanners.length);
    }, 10000);
    return () => window.clearInterval(rotator);
  }, [sponsorBanners.length]);

  // Hydrate persisted local Table Sponsors for this clock code
  useEffect(() => {
    if (typeof window === 'undefined' || !activeCode) return;
    try {
      const saved = window.localStorage.getItem(`sp_tv_sponsors_${activeCode}`);
      if (!saved) return;
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        const normalized = parsed
          .map((s, idx) => normalizeTvSponsorItem(s, idx))
          .filter(Boolean)
          .slice(0, MAX_TV_SPONSORS);
        if (normalized.length > 0) {
          setSponsorBanners((prev) => (prev.length > 0 ? prev : normalized));
        }
      }
    } catch {
      /* ignore restricted storage */
    }
  }, [activeCode]);

  const persistLocalSponsors = useCallback(
    (nextList) => {
      const normalized = (Array.isArray(nextList) ? nextList : [])
        .map((s, idx) => normalizeTvSponsorItem(s, idx))
        .filter(Boolean)
        .slice(0, MAX_TV_SPONSORS);
      setSponsorBanners(normalized);
      if (typeof window !== 'undefined' && activeCode) {
        try {
          if (normalized.length === 0) {
            window.localStorage.removeItem(`sp_tv_sponsors_${activeCode}`);
          } else {
            window.localStorage.setItem(`sp_tv_sponsors_${activeCode}`, JSON.stringify(normalized));
          }
        } catch {
          /* ignore */
        }
      }
      return normalized;
    },
    [activeCode]
  );

  const handleAddSponsorSpotlight = () => {
    const cleanName = sponsorDraftName.trim().slice(0, 80);
    if (!cleanName || sponsorBanners.length >= MAX_TV_SPONSORS) return;
    const nextItem = {
      id: `sp_${Date.now()}_${sponsorBanners.length + 1}`,
      name: cleanName,
      tier: SPONSOR_TIER_OPTIONS.includes(sponsorDraftTier) ? sponsorDraftTier : 'Table Sponsor',
      tagline: sponsorDraftTagline.trim().slice(0, 120),
    };
    persistLocalSponsors([...sponsorBanners, nextItem]);
    setSponsorDraftName('');
    setSponsorDraftTagline('');
  };

  const handleUpdateSponsorItem = (index, patch) => {
    const next = sponsorBanners.map((item, idx) => {
      const norm = normalizeTvSponsorItem(item, idx) || {
        id: `sp_${idx + 1}`,
        name: `Sponsor ${idx + 1}`,
        tier: 'Table Sponsor',
        tagline: '',
      };
      return idx === index ? { ...norm, ...patch } : norm;
    });
    persistLocalSponsors(next);
  };

  const handleRemoveSponsorItem = (index) => {
    const next = sponsorBanners.filter((_, idx) => idx !== index);
    persistLocalSponsors(next);
    setSponsorIdx(0);
  };

  const activeBlind = blindLevels[Math.max(0, clockLevelNum - 1)] || blindLevels[0] || {
    level: 1,
    smallBlind: 100,
    bigBlind: 200,
    ante: 0,
    minutes: 20,
  };
  const nextBlind = blindLevels[clockLevelNum] || null;

  const avgStackChips = useMemo(() => {
    const safeRem = Math.max(1, playersRemaining || 1);
    const totalStacks = Math.max(safeRem, totalEntrants) + Math.max(0, rebuysCount);
    return Math.round((totalStacks * startingStack) / safeRem);
  }, [playersRemaining, totalEntrants, rebuysCount, startingStack]);

  const avgStackBbs = useMemo(() => {
    const bb = Math.max(1, Number(activeBlind?.bigBlind) || 100);
    return Math.round((avgStackChips / bb) * 10) / 10;
  }, [avgStackChips, activeBlind?.bigBlind]);

  const spectatorRescueFullUrl = useMemo(() => {
    if (!activeServerRescueUrl) return '';
    return activeServerRescueUrl.startsWith('/')
      ? `https://smarter.poker${activeServerRescueUrl}`
      : activeServerRescueUrl;
  }, [activeServerRescueUrl]);

  const rescueQrSvg = useMemo(() => {
    if (!spectatorRescueFullUrl) return '';
    try {
      return renderQrSvgString(spectatorRescueFullUrl, {
        margin: 2,
        pixelSize: 116,
        darkColor: '#060d1a',
        lightColor: '#ffffff',
      });
    } catch {
      return '';
    }
  }, [spectatorRescueFullUrl]);

  const qrSvg = useMemo(() => {
    try {
      return renderQrSvgString(
        `https://smarter.poker/table-scan/${encodeURIComponent(activeCode)}?src=tv_bug`,
        {
          margin: 3,
          pixelSize: 168,
          darkColor: '#060d1a',
          lightColor: '#ffffff',
        }
      );
    } catch {
      return '';
    }
  }, [activeCode]);

  const obsQrSvg = useMemo(() => {
    try {
      return renderQrSvgString(
        `https://smarter.poker/table-scan/${encodeURIComponent(activeCode)}?src=obs_overlay`,
        {
          margin: 2,
          pixelSize: isObsBanner ? 112 : 124,
          darkColor: '#060d1a',
          lightColor: '#ffffff',
        }
      );
    } catch {
      return '';
    }
  }, [activeCode, isObsBanner]);

  const activeSponsor = useMemo(() => {
    if (sponsorBanners.length === 0) return null;
    const rawItem = sponsorBanners[sponsorIdx % sponsorBanners.length];
    const norm = normalizeTvSponsorItem(rawItem, sponsorIdx % sponsorBanners.length);
    if (!norm) return null;
    const label = norm.tier
      ? norm.tier
      : norm.tableNumber
        ? `Table #${norm.tableNumber} Official Sponsor`
        : 'Table Sponsor';
    return {
      label,
      tier: norm.tier || 'Table Sponsor',
      name: norm.name,
      tagline: norm.tagline || '',
    };
  }, [sponsorBanners, sponsorIdx]);

  const recapStats = useMemo(() => {
    const checkedIn = Math.max(Number(seatsTaken) || 0, Number(totalEntrants) || 0);
    const tablesActive = Math.max(1, Math.ceil(Math.max(1, checkedIn) / 9));
    const levelsCompleted = Math.max(1, Number(clockLevelNum) || 1);
    return {
      checkedIn,
      tablesActive,
      levelsCompleted,
      sponsorsShowcased: sponsorBanners.length,
    };
  }, [seatsTaken, totalEntrants, clockLevelNum, sponsorBanners.length]);

  const recapMessages = useMemo(
    () =>
      buildPostEventRecapMessages({
        eventTitle,
        code: activeCode,
        checkedInPlayers: recapStats.checkedIn,
        tablesActive: recapStats.tablesActive,
        levelsCompleted: recapStats.levelsCompleted,
        sponsors: sponsorBanners,
        nextSeasonDate: nextSeasonDateInput,
      }),
    [eventTitle, activeCode, recapStats, sponsorBanners, nextSeasonDateInput]
  );

  const handleCopyRecapSheet = async (key, text) => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      setCopiedRecapKey(key);
      if (typeof window !== 'undefined') {
        window.setTimeout(() => {
          setCopiedRecapKey((prev) => (prev === key ? '' : prev));
        }, 2600);
      }
    } catch {
      /* ignore clipboard restriction */
    }
  };

  const handleToggleSound = () => {
    const next = !soundEnabled;
    setSoundEnabled(next);
    if (next) {
      playBlindClockChime('level_up');
      announceBlindLevel({
        level: activeBlind.level,
        smallBlind: activeBlind.smallBlind,
        bigBlind: activeBlind.bigBlind,
        ante: activeBlind.ante || 0,
        lang,
        isBombPot: gameMode === 'cash',
      });
    }
  };

  const handleFullscreen = () => {
    if (typeof document === 'undefined') return;
    try {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        void document.documentElement.requestFullscreen();
      } else if (document.exitFullscreen) {
        void document.exitFullscreen();
      }
    } catch {
      /* ignore browser restrictions */
    }
  };

  const poweredByHref = useMemo(
    () =>
      buildPoweredByOrganizerUrl({
        surface: isObsOverlay ? 'obs_stream_overlay' : 'tv_spectator_display',
        vertical,
        code: activeCode,
      }),
    [isObsOverlay, vertical, activeCode]
  );

  const isBreakRunning = Boolean(activeBreak && breakSecondsLeft > 0);
  const effectiveQrScans = useMemo(() => {
    const bySurf = qrScansBySurface && typeof qrScansBySurface === 'object' ? qrScansBySurface : {};
    const sumSurf = Object.values(bySurf).reduce((acc, v) => acc + (Number(v) || 0), 0);
    return Math.max(Number(qrScansTotal) || 0, sumSurf);
  }, [qrScansTotal, qrScansBySurface]);

  const showCharityGoalBar = vertical === 'charities' || Number(targetRaiseDollars) > 0;
  const tvCharityProgress = useMemo(() => {
    const effectiveGoal = Math.max(100, Number(targetRaiseDollars) > 0 ? Number(targetRaiseDollars) : 5000);
    const activeDonors = Math.max(Number(seatsTaken || 0), Number(totalEntrants || 0));
    const estimatedRaised =
      activeDonors * Number(suggestedBuyinDollars || 100) +
      Number(rebuysCount || 0) * Math.round(Number(suggestedBuyinDollars || 100) * 0.5) +
      Number(sponsorBanners.length || 0) * Number(tableSponsorDollars || 250);
    const pct = Math.min(100, Math.max(0, Math.round((estimatedRaised / effectiveGoal) * 100)));
    return { effectiveGoal, activeDonors, estimatedRaised, pct };
  }, [targetRaiseDollars, seatsTaken, totalEntrants, suggestedBuyinDollars, rebuysCount, sponsorBanners.length, tableSponsorDollars]);

  const rollCallBlast = useMemo(() => {
    const confirmedNames = seatAssignments
      .map((s) => String(s?.displayName || '').trim().split(/\s+/)[0])
      .filter(Boolean)
      .slice(0, 8);
    const confirmedCount = Math.max(Number(seatsTaken || 0), seatAssignments.length);
    const safeMaxSeats = Math.max(2, Number(maxSeats || 27));
    const seatsRemaining = Math.max(0, safeMaxSeats - confirmedCount);
    const rsvpUrl = `https://smarter.poker/table-scan/${encodeURIComponent(activeCode)}?rsvp=confirmed`;
    const namesPart = confirmedNames.length > 0 ? ` (${confirmedNames.join(', ')})` : '';
    const openPart =
      seatsRemaining > 0
        ? `${seatsRemaining} Open Seats Remaining`
        : `Table Full - Waitlist Open (${waitlistCount} Waiting)`;
    const waitlistPart =
      seatsRemaining > 0 && waitlistCount > 0 ? ` | Waitlist: ${waitlistCount}` : '';
    const text = `Tonight's Live Roster Roll-Call: ${eventTitle} (${activeCode})\nConfirmed: ${confirmedCount}/${safeMaxSeats}${namesPart} | ${openPart}${waitlistPart}\n1-Tap Seat Confirmation: ${rsvpUrl}`;
    return {
      confirmedCount,
      seatsRemaining,
      rsvpUrl,
      text,
      whatsappUrl: `https://wa.me/?text=${encodeURIComponent(text)}`,
    };
  }, [seatAssignments, seatsTaken, maxSeats, activeCode, waitlistCount, eventTitle]);

  const handleCopyRollCallBlast = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(rollCallBlast.text);
        setCopiedRollCallBlast(true);
        window.setTimeout(() => setCopiedRollCallBlast(false), 2600);
      }
    } catch {
      /* ignore */
    }
  };

  if (isObsOverlay) {
    if (isObsBanner) {
      return (
        <div
          data-testid="obs-banner-overlay"
          style={{
            position: 'fixed',
            left: 0,
            right: 0,
            bottom: 0,
            height: '160px',
            minHeight: '160px',
            background: 'rgba(8, 17, 33, 0.94)',
            borderTop: '3px solid #1d4ed8',
            boxShadow: '0 -12px 36px rgba(6, 13, 26, 0.65)',
            color: '#f8fafc',
            fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
            padding: '12px 24px',
            boxSizing: 'border-box',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '20px',
          }}
        >
          <div style={{ minWidth: 0, flex: '1 1 260px' }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '4px' }}>
              <span
                style={{
                  padding: '3px 10px',
                  borderRadius: '999px',
                  background: '#1d4ed8',
                  color: '#f8fafc',
                  fontSize: '11.5px',
                  fontWeight: 900,
                }}
              >
                {activeCode}
              </span>
              <span style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                {isBreakRunning
                  ? activeBreak?.label || 'Color-Up Break Active'
                  : gameMode === 'cash'
                    ? 'Live Cash Bomb-Pot Stream'
                    : `Level ${activeBlind.level} Of ${blindLevels.length}`}
              </span>
            </div>
            <div
              style={{
                fontSize: '22px',
                fontWeight: 900,
                color: '#f8fafc',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {eventTitle}
            </div>
            <div style={{ fontSize: '13.5px', fontWeight: 800, color: '#cbd5e1', marginTop: '3px' }}>
              {`${playersRemaining} / ${Math.max(playersRemaining, totalEntrants)} Players · ${rebuysCount} Rebuys${
                activeSponsor ? ` · ${activeSponsor.name}` : ''
              }`}
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '24px', flexShrink: 0 }}>
            <div style={{ textAlign: 'right' }}>
              <div
                style={{
                  fontSize: '58px',
                  lineHeight: 1,
                  fontWeight: 900,
                  fontVariantNumeric: 'tabular-nums',
                  color: isBreakRunning ? '#38bdf8' : clockPaused ? '#f8fafc' : '#bdd0e2',
                }}
              >
                {formatClock(
                  isBreakRunning
                    ? breakSecondsLeft
                    : gameMode === 'cash'
                      ? bombPotSecondsLeft
                      : clockSecondsLeft
                )}
              </div>
              <div style={{ fontSize: '22px', fontWeight: 900, color: '#38bdf8', marginTop: '4px' }}>
                {isBreakRunning
                  ? 'Break Countdown'
                  : gameMode === 'cash'
                    ? cashStakes
                    : `${Number(activeBlind.smallBlind || 0).toLocaleString()} / ${Number(activeBlind.bigBlind || 0).toLocaleString()}${
                        activeBlind.ante ? ` + BBA ${Number(activeBlind.ante).toLocaleString()}` : ''
                      }`}
              </div>
            </div>

            {obsQrSvg ? (
              <div
                style={{
                  background: '#ffffff',
                  padding: '6px',
                  borderRadius: '10px',
                  border: '2px solid #1d4ed8',
                  lineHeight: 0,
                }}
                dangerouslySetInnerHTML={{ __html: obsQrSvg }}
              />
            ) : null}
          </div>
        </div>
      );
    }

    return (
      <div
        style={{
          background: 'transparent',
          padding: '12px',
          boxSizing: 'border-box',
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
        }}
      >
        <aside
          data-testid="obs-compact-overlay"
          style={{
            width: '100%',
            maxWidth: '420px',
            background: 'rgba(8, 17, 33, 0.92)',
            border: '2px solid #1d4ed8',
            borderRadius: '18px',
            padding: '16px 18px',
            color: '#f8fafc',
            boxShadow: '0 18px 42px rgba(6, 13, 26, 0.7)',
            boxSizing: 'border-box',
            display: 'grid',
            gap: '10px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
            <span
              style={{
                padding: '3px 10px',
                borderRadius: '999px',
                background: '#1d4ed8',
                color: '#f8fafc',
                fontSize: '11.5px',
                fontWeight: 900,
              }}
            >
              {`LIVE · ${activeCode}`}
            </span>
            <span style={{ fontSize: '12px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
              {isBreakRunning
                ? 'Color-Up Break'
                : gameMode === 'cash'
                  ? `${bombPotIntervalMinutes}m Bomb Pot`
                  : `Level ${activeBlind.level} / ${blindLevels.length}`}
            </span>
          </div>

          <div
            style={{
              fontSize: '17px',
              fontWeight: 900,
              color: '#f8fafc',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {eventTitle}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
            <div style={{ minWidth: 0 }}>
              <div
                style={{
                  fontSize: '54px',
                  lineHeight: 1,
                  fontWeight: 900,
                  fontVariantNumeric: 'tabular-nums',
                  color: isBreakRunning ? '#38bdf8' : clockPaused ? '#f8fafc' : '#bdd0e2',
                }}
              >
                {formatClock(
                  isBreakRunning
                    ? breakSecondsLeft
                    : gameMode === 'cash'
                      ? bombPotSecondsLeft
                      : clockSecondsLeft
                )}
              </div>

              <div style={{ fontSize: '20px', fontWeight: 900, color: '#38bdf8', marginTop: '6px' }}>
                {isBreakRunning
                  ? activeBreak?.label || '15-Min Color-Up Break'
                  : gameMode === 'cash'
                    ? cashStakes
                    : `${Number(activeBlind.smallBlind || 0).toLocaleString()} / ${Number(activeBlind.bigBlind || 0).toLocaleString()}${
                        activeBlind.ante ? ` (${Number(activeBlind.ante).toLocaleString()})` : ''
                      }`}
              </div>

              <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#cbd5e1', marginTop: '4px' }}>
                {`${playersRemaining}/${Math.max(playersRemaining, totalEntrants)} Players · ${rebuysCount} Rebuys`}
              </div>
            </div>

            {obsQrSvg ? (
              <div style={{ textAlign: 'center', flexShrink: 0 }}>
                <div
                  style={{
                    background: '#ffffff',
                    padding: '6px',
                    borderRadius: '10px',
                    border: '1.5px solid #38bdf8',
                    lineHeight: 0,
                  }}
                  dangerouslySetInnerHTML={{ __html: obsQrSvg }}
                />
                <div style={{ fontSize: '10px', fontWeight: 800, color: '#38bdf8', marginTop: '4px' }}>
                  Scan To Join
                </div>
              </div>
            ) : null}
          </div>
        </aside>
      </div>
    );
  }

  return (
    <>
      <style>{`
        @media print {
          body { background: #ffffff !important; color: #060d1a !important; }
          .tv-no-print { display: none !important; }
          .tv-sponsor-print-report {
            display: block !important;
            background: #ffffff !important;
            color: #060d1a !important;
            border: 2px solid #060d1a !important;
            box-shadow: none !important;
            margin: 0 !important;
          }
        }
      `}</style>

      <div
        className={showSponsorReport ? '' : undefined}
        style={{
          minHeight: '100vh',
          background:
            'radial-gradient(circle at 50% 0%, rgba(56, 189, 248, 0.14), transparent 52%), radial-gradient(circle at 15% 95%, rgba(56, 189, 248, 0.12), transparent 45%), #060d1a',
          color: '#f8fafc',
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
          padding: '20px 24px 24px',
          boxSizing: 'border-box',
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          gap: '18px',
          maxWidth: '100%',
          overflowX: 'hidden',
        }}
      >
        {/* TOP 4K HEADER BAR */}
        <header
          className="tv-no-print"
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '14px',
            borderBottom: '1px solid rgba(148, 184, 224, 0.2)',
            paddingBottom: '14px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
            <span
              style={{
                padding: '6px 14px',
                borderRadius: '10px',
                background: 'rgba(56, 189, 248, 0.18)',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                color: '#5cc8fb',
                fontWeight: 900,
                fontSize: '14px',
                letterSpacing: '1px',
              }}
            >
              {`TABLE CODE: ${activeCode}`}
            </span>
            <div>
              <h1 style={{ margin: 0, fontSize: 'clamp(22px, 2.4vw, 34px)', fontWeight: 900, color: '#f8fafc' }}>
                {eventTitle}
              </h1>
              <div style={{ fontSize: '14px', color: '#94a3b8', fontWeight: 700 }}>
                {cobrandVendorName
                  ? `Powered By ${cobrandVendorName} x Smarter.Poker | ${clockPaused ? 'Clock Paused / Ready' : 'Live Sync Active'}`
                  : `${hostName} | ${clockPaused ? 'Clock Paused / Ready' : 'Live Sync Active'}`}
              </div>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
            {offlineQueueCount > 0 || !isOnline ? (
              <span
                role="status"
                data-testid="tv-offline-queue-pill"
                style={{
                  padding: '6px 12px',
                  borderRadius: '999px',
                  background: '#0c192e',
                  border: '1.5px solid #38bdf8',
                  color: '#f8fafc',
                  fontSize: '12.5px',
                  fontWeight: 900,
                }}
              >
                {`Offline Queue (${offlineQueueCount} Saved Locally - Auto-Syncing On Wi-Fi Reconnect)`}
              </span>
            ) : (
              <span
                role="status"
                data-testid="tv-live-cloud-sync-pill"
                style={{
                  padding: '6px 12px',
                  borderRadius: '999px',
                  background: 'rgba(56, 189, 248, 0.18)',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  color: '#5cc8fb',
                  fontSize: '12.5px',
                  fontWeight: 900,
                }}
              >
                Live Cloud Sync Active
              </span>
            )}
            {rebuysCount > 0 ? (
              <span
                style={{
                  padding: '6px 12px',
                  borderRadius: '999px',
                  background: 'rgba(56, 189, 248, 0.16)',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  color: '#38bdf8',
                  fontSize: '13px',
                  fontWeight: 900,
                }}
              >
                {`Rebuys: ${rebuysCount}`}
              </span>
            ) : null}

            {addonCount > 0 ? (
              <span
                style={{
                  padding: '6px 12px',
                  borderRadius: '999px',
                  background: 'rgba(56, 189, 248, 0.18)',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  color: '#38bdf8',
                  fontSize: '13px',
                  fontWeight: 900,
                }}
              >
                {`Add-Ons: ${addonCount}`}
              </span>
            ) : null}

            <button
              type="button"
              onClick={() => void handleToggleWakeLock()}
              style={{
                minHeight: '44px',
                padding: '0 14px',
                borderRadius: '10px',
                border: wakeLockActive
                  ? '1.5px solid #38bdf8'
                  : '1px solid rgba(148, 184, 224, 0.28)',
                background: wakeLockActive ? 'rgba(56, 189, 248, 0.18)' : '#081121',
                color: wakeLockActive ? '#38bdf8' : '#cbd5e1',
                fontWeight: 800,
                fontSize: '13px',
                cursor: wakeLockSupported ? 'pointer' : 'default',
              }}
            >
              {wakeLockActive
                ? 'Screen Wake Lock: Active'
                : wakeLockSupported
                  ? 'Keep Screen Awake'
                  : 'Screen Wake Lock: Standby'}
            </button>

            <button
              type="button"
              data-testid="tv-open-post-event-recap-btn"
              onClick={() => setShowPostEventRecap((v) => !v)}
              style={{
                minHeight: '44px',
                padding: '0 14px',
                borderRadius: '10px',
                border: '1px solid rgba(56, 189, 248, 0.5)',
                background: showPostEventRecap ? '#38bdf8' : 'rgba(56, 189, 248, 0.14)',
                color: showPostEventRecap ? '#060d1a' : '#5cc8fb',
                fontWeight: 800,
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              {showPostEventRecap
                ? 'Hide Gala Recap'
                : 'Post-Event Fundraiser Recap & Next-Season Save-The-Date'}
            </button>

            <button
              type="button"
              onClick={() => setShowSponsorReport((v) => !v)}
              style={{
                minHeight: '44px',
                padding: '0 14px',
                borderRadius: '10px',
                border: '1px solid rgba(56, 189, 248, 0.42)',
                background: showSponsorReport ? '#1d4ed8' : '#0c192e',
                color: '#f8fafc',
                fontWeight: 800,
                fontSize: '13px',
                cursor: 'pointer',
              }}
            >
              {showSponsorReport ? 'Hide Sponsor Report' : 'Print Sponsor Impact Report'}
            </button>

            <button
              type="button"
              onClick={() => setDirectorControlsOpen((v) => !v)}
              style={{
                minHeight: '44px',
                padding: '0 14px',
                borderRadius: '10px',
                border: pendingSeatRequests.length > 0 ? '2px solid #38bdf8' : '1px solid rgba(148, 184, 224, 0.28)',
                background: directorControlsOpen ? '#1d4ed8' : '#081121',
                color: '#f8fafc',
                fontWeight: 800,
                fontSize: '13.5px',
                cursor: 'pointer',
              }}
            >
              {pendingSeatRequests.length > 0
                ? `Director Queue (${pendingSeatRequests.length})`
                : 'Director Controls'}
            </button>

            <button
              type="button"
              onClick={handleToggleSound}
              style={{
                minHeight: '44px',
                padding: '0 16px',
                borderRadius: '10px',
                border: soundEnabled ? '2px solid #38bdf8' : '1px solid rgba(255, 255, 255, 0.2)',
                background: soundEnabled ? 'rgba(56, 189, 248, 0.2)' : '#111827',
                color: soundEnabled ? '#5cc8fb' : '#cbd5e1',
                fontWeight: 800,
                fontSize: '13.5px',
                cursor: 'pointer',
              }}
            >
              {soundEnabled ? 'Sound & Voice Alerts: On' : 'Sound & Voice Alerts: Off'}
            </button>

            <button
              type="button"
              onClick={handleFullscreen}
              style={{
                minHeight: '44px',
                padding: '0 16px',
                borderRadius: '10px',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                background: 'rgba(56, 189, 248, 0.14)',
                color: '#38bdf8',
                fontWeight: 800,
                fontSize: '13.5px',
                cursor: 'pointer',
              }}
            >
              Fullscreen TV Display
            </button>

            <Link
              href={`/league/${encodeURIComponent(activeCode)}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: '44px',
                padding: '0 14px',
                borderRadius: '10px',
                border: '1px solid rgba(255, 255, 255, 0.16)',
                background: '#111827',
                color: '#f8fafc',
                textDecoration: 'none',
                fontWeight: 800,
                fontSize: '13.5px',
              }}
            >
              Season Standings
            </Link>

            <Link
              href={`/auth/signup?table=${encodeURIComponent(activeCode)}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: '44px',
                padding: '0 14px',
                borderRadius: '10px',
                border: '1px solid rgba(56, 189, 248, 0.45)',
                background: '#1d4ed8',
                color: '#f8fafc',
                textDecoration: 'none',
                fontWeight: 800,
                fontSize: '13.5px',
              }}
            >
              Claim Player Account
            </Link>
          </div>
        </header>

        {/* POST-EVENT FUNDRAISER RECAP & NEXT-SEASON SAVE-THE-DATE DRAWER */}
        {showPostEventRecap ? (
          <section
            aria-label="Post-Event Fundraiser Recap And Next-Season Save-The-Date"
            data-testid="tv-post-event-recap-modal"
            className="tv-no-print"
            style={{
              background: '#081121',
              border: '2px solid #38bdf8',
              borderRadius: '18px',
              padding: '22px',
              display: 'grid',
              gap: '16px',
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '12px' }}>
              <div>
                <div style={{ fontSize: '12px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
                  Host Gala Closeout &amp; Sponsor Retention Kit
                </div>
                <h2 style={{ margin: '4px 0 0', fontSize: '21px', fontWeight: 900, color: '#f8fafc' }}>
                  {`Post-Event Fundraiser Recap & Next-Season Save-The-Date (${activeCode})`}
                </h2>
              </div>
              <input
                type="text"
                data-testid="tv-next-season-date-input"
                value={nextSeasonDateInput}
                onChange={(e) => setNextSeasonDateInput(e.target.value)}
                placeholder="Next Season Date (e.g. October 16, 2027)"
                aria-label="Next Season Save The Date"
                style={{
                  minHeight: '42px',
                  minWidth: '250px',
                  borderRadius: '10px',
                  border: '1px solid rgba(56, 189, 248, 0.42)',
                  background: '#060d1a',
                  color: '#f8fafc',
                  padding: '0 12px',
                  fontSize: '14px',
                }}
              />
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))',
                gap: '12px',
              }}
            >
              <div style={{ background: '#0c192e', border: '1px solid rgba(56, 189, 248, 0.4)', borderRadius: '12px', padding: '14px' }}>
                <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#5cc8fb', textTransform: 'uppercase' }}>
                  Tables / Players Checked In
                </div>
                <div data-testid="recap-stat-players-tables" style={{ fontSize: '24px', fontWeight: 900, marginTop: '4px', color: '#f8fafc' }}>
                  {`${recapStats.tablesActive} Tables / ${recapStats.checkedIn} Players`}
                </div>
              </div>

              <div style={{ background: '#0c192e', border: '1px solid rgba(56, 189, 248, 0.4)', borderRadius: '12px', padding: '14px' }}>
                <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                  Levels Completed
                </div>
                <div data-testid="recap-stat-levels" style={{ fontSize: '24px', fontWeight: 900, marginTop: '4px', color: '#f8fafc' }}>
                  {`${recapStats.levelsCompleted} Levels`}
                </div>
              </div>

              <div style={{ background: '#0c192e', border: '1px solid rgba(148, 184, 224, 0.3)', borderRadius: '12px', padding: '14px' }}>
                <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#cbd5e1', textTransform: 'uppercase' }}>
                  Sponsors Showcased
                </div>
                <div data-testid="recap-stat-sponsors" style={{ fontSize: '24px', fontWeight: 900, marginTop: '4px', color: '#5cc8fb' }}>
                  {`${recapStats.sponsorsShowcased} Sponsors`}
                </div>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 300px), 1fr))', gap: '14px' }}>
              <div style={{ background: '#060d1a', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: '12px', padding: '14px', display: 'grid', gap: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '13.5px', color: '#5cc8fb' }}>Player Re-Invite Message</strong>
                  <button
                    type="button"
                    data-testid="tv-copy-player-reinvite-btn"
                    onClick={() => void handleCopyRecapSheet('player_reinvite', recapMessages.playerReInviteText)}
                    style={{
                      minHeight: '38px',
                      padding: '0 14px',
                      borderRadius: '8px',
                      border: 'none',
                      background: '#38bdf8',
                      color: '#060d1a',
                      fontWeight: 900,
                      fontSize: '12.5px',
                      cursor: 'pointer',
                    }}
                  >
                    {copiedRecapKey === 'player_reinvite' ? 'Copied Player Re-Invite' : 'Copy Player Re-Invite Message'}
                  </button>
                </div>
                <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: '12px', color: '#cbd5e1', lineHeight: 1.45 }}>
                  {recapMessages.playerReInviteText}
                </pre>
              </div>

              <div style={{ background: '#060d1a', border: '1px solid rgba(56, 189, 248, 0.35)', borderRadius: '12px', padding: '14px', display: 'grid', gap: '10px' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                  <strong style={{ fontSize: '13.5px', color: '#38bdf8' }}>Table Sponsor Renewal Sheet</strong>
                  <button
                    type="button"
                    data-testid="tv-copy-sponsor-renewal-btn"
                    onClick={() => void handleCopyRecapSheet('sponsor_renewal', recapMessages.sponsorRenewalSheetText)}
                    style={{
                      minHeight: '38px',
                      padding: '0 14px',
                      borderRadius: '8px',
                      border: 'none',
                      background: '#38bdf8',
                      color: '#060d1a',
                      fontWeight: 900,
                      fontSize: '12.5px',
                      cursor: 'pointer',
                    }}
                  >
                    {copiedRecapKey === 'sponsor_renewal' ? 'Copied Sponsor Renewal Sheet' : 'Copy Table Sponsor Renewal Sheet'}
                  </button>
                </div>
                <pre style={{ margin: 0, whiteSpace: 'pre-wrap', fontSize: '12px', color: '#cbd5e1', lineHeight: 1.45 }}>
                  {recapMessages.sponsorRenewalSheetText}
                </pre>
              </div>
            </div>
          </section>
        ) : null}

        {/* PRINTABLE 1-PAGE POST-EVENT SPONSOR IMPACT & QR IMPRESSIONS REPORT */}
        {showSponsorReport ? (
          <section
            aria-label="Printable Sponsor Impact And QR Impressions Report"
            className="tv-sponsor-print-report"
            style={{
              background: '#081121',
              border: '2px solid #38bdf8',
              borderRadius: '18px',
              padding: '22px',
              display: 'grid',
              gap: '16px',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                flexWrap: 'wrap',
                gap: '12px',
                borderBottom: '1px solid rgba(148, 184, 224, 0.28)',
                paddingBottom: '14px',
              }}
            >
              <div>
                <div style={{ fontSize: '12px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
                  Verified Post-Event Sponsor Impact &amp; Floor Telemetry
                </div>
                <h2 style={{ margin: '4px 0 2px', fontSize: '22px', fontWeight: 900 }}>
                  {`${eventTitle} (${activeCode}) - Sponsor Impact Report`}
                </h2>
                <div style={{ fontSize: '13px', color: '#cbd5e1' }}>
                  {`Host Floor: ${hostName} · Verified Smarter.Poker QR & Table Attribution`}
                </div>
              </div>

              <button
                type="button"
                className="tv-no-print"
                onClick={() => {
                  if (typeof window !== 'undefined' && typeof window.print === 'function') {
                    window.print();
                  }
                }}
                style={{
                  minHeight: '46px',
                  padding: '0 20px',
                  borderRadius: '12px',
                  border: 'none',
                  background: '#38bdf8',
                  color: '#060d1a',
                  fontWeight: 900,
                  fontSize: '14px',
                  cursor: 'pointer',
                }}
              >
                Print 1-Page Sponsor Report / Save PDF
              </button>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 170px), 1fr))',
                gap: '12px',
              }}
            >
              <div style={{ background: '#0c192e', border: '1px solid rgba(148, 184, 224, 0.28)', borderRadius: '12px', padding: '14px' }}>
                <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                  Total Verified QR Scans
                </div>
                <div style={{ fontSize: '26px', fontWeight: 900, marginTop: '4px' }}>{effectiveQrScans}</div>
              </div>

              <div style={{ background: '#0c192e', border: '1px solid rgba(148, 184, 224, 0.28)', borderRadius: '12px', padding: '14px' }}>
                <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                  Confirmed Seats Checked In
                </div>
                <div style={{ fontSize: '26px', fontWeight: 900, marginTop: '4px' }}>
                  {`${seatsTaken} / ${maxSeats}`}
                </div>
              </div>

              <div style={{ background: '#0c192e', border: '1px solid rgba(148, 184, 224, 0.28)', borderRadius: '12px', padding: '14px' }}>
                <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#cbd5e1', textTransform: 'uppercase' }}>
                  Total Entrants &amp; Rebuys
                </div>
                <div style={{ fontSize: '26px', fontWeight: 900, marginTop: '4px' }}>
                  {`${Math.max(seatsTaken, totalEntrants)} + ${rebuysCount} Rebuys`}
                </div>
              </div>

              <div style={{ background: '#0c192e', border: '1px solid rgba(148, 184, 224, 0.28)', borderRadius: '12px', padding: '14px' }}>
                <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#38bdf8', textTransform: 'uppercase' }}>
                  Active Sponsor Placements
                </div>
                <div style={{ fontSize: '26px', fontWeight: 900, marginTop: '4px' }}>
                  {sponsorBanners.length}
                </div>
              </div>
            </div>

            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
                gap: '14px',
              }}
            >
              <div style={{ background: '#060d1a', border: '1px solid rgba(148, 184, 224, 0.24)', borderRadius: '12px', padding: '14px' }}>
                <div style={{ fontSize: '12.5px', fontWeight: 900, color: '#38bdf8', marginBottom: '8px' }}>
                  QR Scans By Attribution Surface
                </div>
                <div style={{ display: 'grid', gap: '6px', fontSize: '13px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>4K TV Display QR Bug</span>
                    <strong>{Number(qrScansBySurface?.tv_bug || 0)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Printed Table-Tent Cards</span>
                    <strong>{Number(qrScansBySurface?.qr_tent || 0)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>OBS Stream Overlay QR</span>
                    <strong>{Number(qrScansBySurface?.obs_overlay || 0)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Brag Cards</span>
                    <strong>{Number(qrScansBySurface?.brag_card || 0)}</strong>
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <span>Direct Invite &amp; Group Links</span>
                    <strong>{Number(qrScansBySurface?.direct || 0)}</strong>
                  </div>
                </div>
              </div>

              <div style={{ background: '#060d1a', border: '1px solid rgba(148, 184, 224, 0.24)', borderRadius: '12px', padding: '14px' }}>
                <div style={{ fontSize: '12.5px', fontWeight: 900, color: '#38bdf8', marginBottom: '8px' }}>
                  Featured Table &amp; Event Sponsors
                </div>
                {sponsorBanners.length === 0 ? (
                  <div style={{ fontSize: '13px', color: '#cbd5e1' }}>
                    Partner-Branded Event Floor Ready For Table-Sponsor Rotation &amp; Printed QR Tents.
                  </div>
                ) : (
                  <div style={{ display: 'grid', gap: '6px', fontSize: '13px' }}>
                    {sponsorBanners.map((sp, i) => {
                      const spName =
                        typeof sp === 'string'
                          ? sp
                          : sp?.businessName || sp?.companyName || sp?.sponsorName || sp?.name || `Sponsor #${i + 1}`;
                      const tNum = typeof sp === 'object' ? sp?.tableNumber || sp?.table_number || i + 1 : i + 1;
                      return (
                        <div key={`${spName}-${i}`} style={{ display: 'flex', justifyContent: 'space-between' }}>
                          <span>{`Table #${tNum}`}</span>
                          <strong>{spName}</strong>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </section>
        ) : null}

        {/* ACTIVE COLOR-UP BREAK COUNTDOWN BANNER */}
        {isBreakRunning ? (
          <section
            aria-label="Active Color-Up Break Countdown"
            className="tv-no-print"
            style={{
              background: '#0c192e',
              border: '2px solid #38bdf8',
              borderRadius: '18px',
              padding: '16px 22px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '14px',
            }}
          >
            <div>
              <div style={{ fontSize: '12px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
                Official Tournament Floor Break In Progress
              </div>
              <div style={{ fontSize: '24px', fontWeight: 900, color: '#f8fafc', marginTop: '2px' }}>
                {activeBreak?.label || '15-Minute Color-Up & Registration Break'}
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '16px', flexWrap: 'wrap' }}>
              <div
                style={{
                  fontSize: '42px',
                  fontWeight: 900,
                  fontVariantNumeric: 'tabular-nums',
                  color: '#38bdf8',
                }}
              >
                {formatClock(breakSecondsLeft)}
              </div>
              <button
                type="button"
                disabled={Boolean(directorBusyAction)}
                onClick={() =>
                  void handleDirectorFloorAction('end_break', {}, 'Floor Break Ended - Play Resumed.')
                }
                style={{
                  minHeight: '44px',
                  padding: '0 16px',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#38bdf8',
                  color: '#060d1a',
                  fontWeight: 900,
                  fontSize: '13.5px',
                  cursor: 'pointer',
                }}
              >
                End Break Now
              </button>
            </div>
          </section>
        ) : null}

        {/* PENDING SEAT REBUY, BOUNTY & GUEST SPONSOR REQUESTS + HOST DIRECTOR CONTROLS */}
        {(pendingSeatRequests.length > 0 || (hasHostAuthCredentials && pendingSponsorPledges.length > 0) || directorControlsOpen) ? (
          <section
            aria-label="Pending Seat Rebuy And Bounty Requests"
            className="tv-no-print"
            style={{
              background: '#081121',
              border: '1.5px solid rgba(56, 189, 248, 0.48)',
              borderRadius: '18px',
              padding: '16px 20px',
              display: 'grid',
              gap: '12px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
              <div>
                <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
                  Host Mobile Remote &amp; Floor Approval Queue
                </div>
                <h2 style={{ margin: '2px 0 0', fontSize: '18px', fontWeight: 900, color: '#f8fafc' }}>
                  {`Pending Seat Rebuy & Bounty Requests (${pendingSeatRequests.length})`}
                </h2>
              </div>

              {directorControlsOpen ? (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                  <input
                    ref={hostPinInputRef}
                    type="password"
                    autoComplete="off"
                    value={hostPin}
                    onChange={(e) => setHostPin(e.target.value)}
                    placeholder="Primary Host PIN"
                    aria-label="Primary Host PIN"
                    style={{
                      minHeight: '40px',
                      width: '145px',
                      borderRadius: '10px',
                      border: '1px solid rgba(148, 184, 224, 0.32)',
                      background: '#060d1a',
                      color: '#f8fafc',
                      padding: '0 12px',
                      fontSize: '16px',
                      boxSizing: 'border-box',
                    }}
                  />
                  <input
                    type="password"
                    autoComplete="off"
                    value={assistantPin}
                    onChange={(e) => setAssistantPin(e.target.value)}
                    placeholder="Assistant PIN"
                    aria-label="Floor Assistant PIN"
                    style={{
                      minHeight: '40px',
                      width: '140px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.38)',
                      background: '#060d1a',
                      color: '#f8fafc',
                      padding: '0 12px',
                      fontSize: '16px',
                      boxSizing: 'border-box',
                    }}
                  />
                  <input
                    type="password"
                    autoComplete="off"
                    value={leadToken}
                    onChange={(e) => {
                      const v = e.target.value;
                      setLeadToken(v);
                      try {
                        if (v.trim()) window.localStorage.setItem(`sp_host_token_${activeCode}`, v.trim());
                      } catch {
                        /* ignore */
                      }
                    }}
                    placeholder="Host Token"
                    aria-label="Host Capture Token"
                    style={{
                      minHeight: '40px',
                      width: '190px',
                      borderRadius: '10px',
                      border: '1px solid rgba(148, 184, 224, 0.32)',
                      background: '#060d1a',
                      color: '#f8fafc',
                      padding: '0 12px',
                      fontSize: '16px',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
              ) : null}
            </div>

            {directorControlsOpen ? (
              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '10px',
                  paddingTop: '10px',
                  borderTop: '1px solid rgba(148, 184, 224, 0.18)',
                }}
              >
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {isBreakRunning ? (
                    <button
                      type="button"
                      disabled={Boolean(directorBusyAction)}
                      onClick={() =>
                        void handleDirectorFloorAction('end_break', {}, 'Floor Break Ended.')
                      }
                      style={{
                        minHeight: '42px',
                        padding: '0 14px',
                        borderRadius: '10px',
                        border: 'none',
                        background: '#38bdf8',
                        color: '#060d1a',
                        fontWeight: 900,
                        fontSize: '13px',
                        cursor: 'pointer',
                      }}
                    >
                      End Break
                    </button>
                  ) : (
                    <button
                      type="button"
                      disabled={Boolean(directorBusyAction)}
                      onClick={() =>
                        void handleDirectorFloorAction(
                          'start_break',
                          { durationMinutes: 15, label: '15-Minute Color-Up Break' },
                          '15-Minute Color-Up Break Started.'
                        )
                      }
                      style={{
                        minHeight: '42px',
                        padding: '0 14px',
                        borderRadius: '10px',
                        border: 'none',
                        background: '#38bdf8',
                        color: '#060d1a',
                        fontWeight: 900,
                        fontSize: '13px',
                        cursor: 'pointer',
                      }}
                    >
                      Start 15-Min Color-Up Break
                    </button>
                  )}

                  <button
                    type="button"
                    disabled={Boolean(directorBusyAction)}
                    onClick={() =>
                      void handleDirectorFloorAction(
                        'start_new_session_night',
                        {},
                        'Next Session Night Initialized At Level 1 (Season Standings Preserved).'
                      )
                    }
                    style={{
                      minHeight: '42px',
                      padding: '0 14px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: '#1d4ed8',
                      color: '#f8fafc',
                      fontWeight: 900,
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    Start Next Session Night
                  </button>

                  <Link
                    href={`/tv/${encodeURIComponent(activeCode)}?obs=1`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      minHeight: '42px',
                      padding: '0 12px',
                      borderRadius: '10px',
                      border: '1px solid rgba(148, 184, 224, 0.3)',
                      background: '#060d1a',
                      color: '#38bdf8',
                      textDecoration: 'none',
                      fontWeight: 800,
                      fontSize: '12.5px',
                    }}
                  >
                    OBS Corner HUD
                  </Link>

                  <Link
                    href={`/tv/${encodeURIComponent(activeCode)}?obs=banner`}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      minHeight: '42px',
                      padding: '0 12px',
                      borderRadius: '10px',
                      border: '1px solid rgba(148, 184, 224, 0.3)',
                      background: '#060d1a',
                      color: '#cbd5e1',
                      textDecoration: 'none',
                      fontWeight: 800,
                      fontSize: '12.5px',
                    }}
                  >
                    OBS Broadcast Ticker
                  </Link>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px', alignItems: 'center' }}>
                  <input
                    type="password"
                    autoComplete="off"
                    value={newAssistantPin}
                    onChange={(e) => setNewAssistantPin(e.target.value)}
                    placeholder="Set Dealer Assistant PIN"
                    aria-label="Configure Scoped Floor Assistant PIN"
                    style={{
                      minHeight: '40px',
                      width: '185px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.4)',
                      background: '#060d1a',
                      color: '#f8fafc',
                      padding: '0 12px',
                      fontSize: '16px',
                      boxSizing: 'border-box',
                    }}
                  />
                  <button
                    type="button"
                    disabled={!newAssistantPin.trim() || Boolean(directorBusyAction)}
                    onClick={() =>
                      void handleDirectorFloorAction(
                        'set_assistant_pin',
                        {
                          assistantPinToSet: newAssistantPin.trim(),
                          setAssistantPin: newAssistantPin.trim(),
                        },
                        'Scoped Floor Assistant PIN Saved For Dealers & Volunteers.'
                      )
                    }
                    style={{
                      minHeight: '40px',
                      padding: '0 14px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: '#0c192e',
                      color: '#38bdf8',
                      fontWeight: 900,
                      fontSize: '12.5px',
                      cursor: 'pointer',
                    }}
                  >
                    Save Assistant PIN
                  </button>

                  <input
                    type="number"
                    min="0"
                    max="5000000"
                    value={targetRaiseInput}
                    onChange={(e) => setTargetRaiseInput(e.target.value)}
                    placeholder="Charity Goal ($)"
                    aria-label="Charity Fundraising Goal Dollars"
                    style={{
                      minHeight: '40px',
                      width: '165px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.4)',
                      background: '#060d1a',
                      color: '#f8fafc',
                      padding: '0 12px',
                      fontSize: '16px',
                      boxSizing: 'border-box',
                    }}
                  />
                  <button
                    type="button"
                    disabled={Boolean(directorBusyAction)}
                    onClick={() =>
                      void handleDirectorFloorAction(
                        'set_fundraising_goal',
                        {
                          targetRaiseDollars: Math.max(0, Math.round(Number(targetRaiseInput) || 0)),
                          target_raise_dollars: Math.max(0, Math.round(Number(targetRaiseInput) || 0)),
                        },
                        Math.max(0, Math.round(Number(targetRaiseInput) || 0)) > 0
                          ? `Gala Fundraising Goal Set To $${Math.max(0, Math.round(Number(targetRaiseInput) || 0)).toLocaleString()}.`
                          : 'Gala Fundraising Goal Cleared.'
                      )
                    }
                    style={{
                      minHeight: '40px',
                      padding: '0 14px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: '#1d4ed8',
                      color: '#f8fafc',
                      fontWeight: 900,
                      fontSize: '12.5px',
                      cursor: 'pointer',
                    }}
                  >
                    Set Charity Goal
                  </button>

                  <button
                    type="button"
                    disabled={Boolean(directorBusyAction)}
                    onClick={() => {
                      const inlineWinners = [
                        podiumFirstInput.trim() ? { place: 1, name: podiumFirstInput.trim() } : null,
                        podiumSecondInput.trim() ? { place: 2, name: podiumSecondInput.trim() } : null,
                        podiumThirdInput.trim() ? { place: 3, name: podiumThirdInput.trim() } : null,
                      ].filter(Boolean);
                      void handleDirectorFloorAction(
                        'finalize_league_night',
                        {
                          recordLeaguePoints: true,
                          ...(inlineWinners.length > 0
                            ? { podiumWinners: inlineWinners, podium_winners: inlineWinners }
                            : {}),
                        },
                        'League Night Finalized & Season Recap Published!'
                      );
                    }}
                    style={{
                      minHeight: '40px',
                      padding: '0 14px',
                      borderRadius: '10px',
                      border: 'none',
                      background: '#38bdf8',
                      color: '#060d1a',
                      fontWeight: 900,
                      fontSize: '12.5px',
                      cursor: 'pointer',
                    }}
                  >
                    Finalize League Night
                  </button>

                  {(nightFinalized || podiumWinners.length > 0) ? (
                    <Link
                      href={`/recap/${encodeURIComponent(activeCode)}`}
                      data-testid="tv-share-session-recap-link"
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        minHeight: '40px',
                        padding: '0 14px',
                        borderRadius: '10px',
                        border: '1px solid rgba(56, 189, 248, 0.5)',
                        background: '#081121',
                        color: '#38bdf8',
                        textDecoration: 'none',
                        fontWeight: 900,
                        fontSize: '12.5px',
                      }}
                    >
                      Share Session Recap
                    </Link>
                  ) : null}
                </div>

                {/* INLINE 1ST / 2ND / 3RD PLACE PODIUM WINNER INPUTS FOR FINALIZE LEAGUE NIGHT */}
                <div
                  data-testid="tv-inline-podium-inputs"
                  style={{
                    width: '100%',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 190px), 1fr))',
                    gap: '8px',
                    alignItems: 'center',
                    paddingTop: '10px',
                    borderTop: '1px solid rgba(148, 184, 224, 0.16)',
                  }}
                >
                  <input
                    type="text"
                    value={podiumFirstInput}
                    onChange={(e) => setPodiumFirstInput(e.target.value)}
                    placeholder="1st Place Winner Name"
                    aria-label="1st Place Winner Name"
                    style={{
                      width: '100%',
                      minHeight: '40px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: '#060d1a',
                      color: '#f8fafc',
                      padding: '0 12px',
                      fontSize: '16px',
                      boxSizing: 'border-box',
                    }}
                  />
                  <input
                    type="text"
                    value={podiumSecondInput}
                    onChange={(e) => setPodiumSecondInput(e.target.value)}
                    placeholder="2nd Place Winner Name"
                    aria-label="2nd Place Winner Name"
                    style={{
                      width: '100%',
                      minHeight: '40px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.38)',
                      background: '#060d1a',
                      color: '#f8fafc',
                      padding: '0 12px',
                      fontSize: '16px',
                      boxSizing: 'border-box',
                    }}
                  />
                  <input
                    type="text"
                    value={podiumThirdInput}
                    onChange={(e) => setPodiumThirdInput(e.target.value)}
                    placeholder="3rd Place Winner Name"
                    aria-label="3rd Place Winner Name"
                    style={{
                      width: '100%',
                      minHeight: '40px',
                      borderRadius: '10px',
                      border: '1px solid rgba(148, 184, 224, 0.32)',
                      background: '#060d1a',
                      color: '#f8fafc',
                      padding: '0 12px',
                      fontSize: '16px',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                {/* TABLE SPONSOR SPOTLIGHT ROTATION MANAGER (UP TO 8 SPONSORS) */}
                <div
                  data-testid="tv-sponsor-spotlight-editor"
                  style={{
                    width: '100%',
                    display: 'grid',
                    gap: '10px',
                    paddingTop: '12px',
                    borderTop: '1px solid rgba(148, 184, 224, 0.16)',
                  }}
                >
                  <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                    <div>
                      <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
                        Table Sponsor Spotlight Rotation (10-Sec Smart TV Ribbon)
                      </div>
                      <div style={{ fontSize: '13px', fontWeight: 700, color: '#cbd5e1' }}>
                        {`Configure Up To ${MAX_TV_SPONSORS} Event & Table Sponsors (${sponsorBanners.length}/${MAX_TV_SPONSORS} Active)`}
                      </div>
                    </div>
                    <button
                      type="button"
                      data-testid="tv-sync-sponsors-btn"
                      disabled={Boolean(directorBusyAction)}
                      onClick={() =>
                        void handleDirectorFloorAction(
                          'update_sponsor_banners',
                          {
                            sponsorBanners,
                            sponsor_banners: sponsorBanners,
                            toolConfig: { sponsorBanners },
                            tool_config: { sponsor_banners: sponsorBanners },
                          },
                          'Table Sponsor Spotlight Rotation Synced To Live 4K Clock.'
                        )
                      }
                      style={{
                        minHeight: '38px',
                        padding: '0 14px',
                        borderRadius: '9px',
                        border: '1px solid rgba(56, 189, 248, 0.5)',
                        background: '#0c192e',
                        color: '#5cc8fb',
                        fontWeight: 800,
                        fontSize: '12.5px',
                        cursor: 'pointer',
                      }}
                    >
                      Save &amp; Sync Sponsors To Cloud Clock
                    </button>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 180px), 1fr))', gap: '8px' }}>
                    <input
                      type="text"
                      data-testid="tv-sponsor-name-input"
                      value={sponsorDraftName}
                      onChange={(e) => setSponsorDraftName(e.target.value)}
                      placeholder="Sponsor Business Or Donor Name"
                      aria-label="Sponsor Business Or Donor Name"
                      style={{
                        minHeight: '40px',
                        borderRadius: '9px',
                        border: '1px solid rgba(148, 184, 224, 0.32)',
                        background: '#060d1a',
                        color: '#f8fafc',
                        padding: '0 12px',
                        fontSize: '14px',
                      }}
                    />
                    <select
                      data-testid="tv-sponsor-tier-select"
                      value={sponsorDraftTier}
                      onChange={(e) => setSponsorDraftTier(e.target.value)}
                      aria-label="Sponsor Tier"
                      style={{
                        minHeight: '40px',
                        borderRadius: '9px',
                        border: '1px solid rgba(56, 189, 248, 0.38)',
                        background: '#060d1a',
                        color: '#f8fafc',
                        padding: '0 12px',
                        fontSize: '14px',
                      }}
                    >
                      {SPONSOR_TIER_OPTIONS.map((tierOpt) => (
                        <option key={tierOpt} value={tierOpt}>
                          {tierOpt}
                        </option>
                      ))}
                    </select>
                    <input
                      type="text"
                      data-testid="tv-sponsor-tagline-input"
                      value={sponsorDraftTagline}
                      onChange={(e) => setSponsorDraftTagline(e.target.value)}
                      placeholder="Optional Tagline (e.g. Proud Community Partner)"
                      aria-label="Sponsor Tagline"
                      style={{
                        minHeight: '40px',
                        borderRadius: '9px',
                        border: '1px solid rgba(148, 184, 224, 0.32)',
                        background: '#060d1a',
                        color: '#f8fafc',
                        padding: '0 12px',
                        fontSize: '14px',
                      }}
                    />
                    <button
                      type="button"
                      data-testid="tv-add-sponsor-btn"
                      disabled={!sponsorDraftName.trim() || sponsorBanners.length >= MAX_TV_SPONSORS}
                      onClick={handleAddSponsorSpotlight}
                      style={{
                        minHeight: '40px',
                        padding: '0 14px',
                        borderRadius: '9px',
                        border: 'none',
                        background: !sponsorDraftName.trim() || sponsorBanners.length >= MAX_TV_SPONSORS ? '#1e293b' : '#38bdf8',
                        color: !sponsorDraftName.trim() || sponsorBanners.length >= MAX_TV_SPONSORS ? '#64748b' : '#060d1a',
                        fontWeight: 900,
                        fontSize: '13px',
                        cursor: !sponsorDraftName.trim() || sponsorBanners.length >= MAX_TV_SPONSORS ? 'not-allowed' : 'pointer',
                      }}
                    >
                      + Add Sponsor To TV Ribbon
                    </button>
                  </div>

                  {sponsorBanners.length > 0 ? (
                    <div style={{ display: 'grid', gap: '6px' }}>
                      {sponsorBanners.map((rawSp, idx) => {
                        const sp = normalizeTvSponsorItem(rawSp, idx);
                        if (!sp) return null;
                        return (
                          <div
                            key={sp.id || `sp-row-${idx}`}
                            style={{
                              display: 'grid',
                              gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 150px), 1fr))',
                              gap: '6px',
                              alignItems: 'center',
                              background: '#060d1a',
                              border: '1px solid rgba(148, 184, 224, 0.2)',
                              borderRadius: '8px',
                              padding: '6px 8px',
                            }}
                          >
                            <input
                              type="text"
                              value={sp.name}
                              onChange={(e) => handleUpdateSponsorItem(idx, { name: e.target.value.slice(0, 80) })}
                              aria-label={`Sponsor ${idx + 1} Name`}
                              style={{ minHeight: '34px', borderRadius: '6px', border: '1px solid rgba(148,184,224,0.25)', background: '#081121', color: '#f8fafc', padding: '0 8px', fontSize: '13px' }}
                            />
                            <select
                              value={sp.tier}
                              onChange={(e) => handleUpdateSponsorItem(idx, { tier: e.target.value })}
                              aria-label={`Sponsor ${idx + 1} Tier`}
                              style={{ minHeight: '34px', borderRadius: '6px', border: '1px solid rgba(148,184,224,0.25)', background: '#081121', color: '#38bdf8', padding: '0 8px', fontSize: '13px' }}
                            >
                              {SPONSOR_TIER_OPTIONS.map((tOpt) => (
                                <option key={tOpt} value={tOpt}>
                                  {tOpt}
                                </option>
                              ))}
                            </select>
                            <input
                              type="text"
                              value={sp.tagline}
                              onChange={(e) => handleUpdateSponsorItem(idx, { tagline: e.target.value.slice(0, 120) })}
                              placeholder="Tagline"
                              aria-label={`Sponsor ${idx + 1} Tagline`}
                              style={{ minHeight: '34px', borderRadius: '6px', border: '1px solid rgba(148,184,224,0.25)', background: '#081121', color: '#cbd5e1', padding: '0 8px', fontSize: '13px' }}
                            />
                            <button
                              type="button"
                              onClick={() => handleRemoveSponsorItem(idx)}
                              style={{ minHeight: '34px', borderRadius: '6px', border: '1px solid rgba(248,113,113,0.4)', background: 'rgba(248,113,113,0.12)', color: '#fca5a5', fontWeight: 800, fontSize: '12px', cursor: 'pointer' }}
                            >
                              Remove
                            </button>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </div>

                {/* #8: BIDIRECTIONAL RAINOUT RESCUE LIVE BROADCAST BAR */}
                <div
                  data-testid="tv-rainout-rescue-broadcast-bar"
                  style={{
                    width: '100%',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
                    gap: '8px',
                    alignItems: 'center',
                    paddingTop: '10px',
                    borderTop: '1px solid rgba(148, 184, 224, 0.16)',
                  }}
                >
                  <input
                    type="text"
                    value={clubArenaRescueUrl}
                    onChange={(e) => setClubArenaRescueUrl(e.target.value)}
                    placeholder="https://smarter.poker/hub/club-arena?table=..."
                    aria-label="Club Arena Online Rescue Table URL"
                    style={{
                      width: '100%',
                      minHeight: '42px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.42)',
                      background: '#060d1a',
                      color: '#f8fafc',
                      padding: '0 12px',
                      fontSize: '16px',
                      boxSizing: 'border-box',
                    }}
                  />
                  <button
                    type="button"
                    disabled={!clubArenaRescueUrl.trim() || rescueBroadcasting}
                    onClick={() => void handleBroadcastRainoutRescue()}
                    data-testid="broadcast-rainout-rescue-btn"
                    style={{
                      minHeight: '42px',
                      padding: '0 16px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.48)',
                      background: '#1d4ed8',
                      color: '#f8fafc',
                      fontWeight: 900,
                      fontSize: '13px',
                      cursor: !clubArenaRescueUrl.trim() ? 'default' : 'pointer',
                    }}
                  >
                    {rescueBroadcasting
                      ? 'Broadcasting Rescue Table...'
                      : 'Broadcast Online Rescue Table To Players'}
                  </button>
                  {rescueBroadcastNotice ? (
                    <span style={{ fontSize: '12.5px', fontWeight: 800, color: '#38bdf8' }}>
                      {rescueBroadcastNotice}
                    </span>
                  ) : null}
                </div>

                {/* #12: PUBLISH YEAR-ROUND ONLINE WARMUP CLUB BAR */}
                <div
                  data-testid="tv-online-warmup-publish-bar"
                  style={{
                    width: '100%',
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
                    gap: '8px',
                    alignItems: 'center',
                    paddingTop: '10px',
                    borderTop: '1px solid rgba(148, 184, 224, 0.16)',
                  }}
                >
                  <input
                    type="text"
                    value={onlineWarmupClubUrl}
                    onChange={(e) => setOnlineWarmupClubUrl(e.target.value)}
                    placeholder={`https://smarter.poker/hub/club-arena/?warmup=1&auto=1&table=${activeCode}`}
                    aria-label="Year-Round Online Warmup Club URL"
                    style={{
                      width: '100%',
                      minHeight: '44px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.42)',
                      background: '#060d1a',
                      color: '#f8fafc',
                      padding: '0 12px',
                      fontSize: '16px',
                      boxSizing: 'border-box',
                    }}
                  />
                  <button
                    type="button"
                    disabled={onlineWarmupPublishing}
                    onClick={() => void handlePublishOnlineWarmupClub()}
                    data-testid="publish-online-warmup-club-btn"
                    style={{
                      minHeight: '44px',
                      padding: '0 16px',
                      borderRadius: '10px',
                      border: 'none',
                      background: '#38bdf8',
                      color: '#060d1a',
                      fontWeight: 900,
                      fontSize: '13px',
                      cursor: onlineWarmupPublishing ? 'wait' : 'pointer',
                    }}
                  >
                    {onlineWarmupPublishing
                      ? 'Publishing Warmup Club...'
                      : 'Publish Year-Round Online Warmup Club'}
                  </button>
                  {onlineWarmupNotice ? (
                    <span style={{ fontSize: '12.5px', fontWeight: 800, color: '#5cc8fb' }}>
                      {onlineWarmupNotice}
                    </span>
                  ) : null}
                </div>
              </div>
            ) : null}

            {directorStatus ? (
              <div style={{ fontSize: '13px', fontWeight: 800, color: '#38bdf8' }}>
                {directorStatus}
              </div>
            ) : null}

            {pendingSeatRequests.length === 0 ? (
              <div style={{ fontSize: '13.5px', color: '#cbd5e1' }}>
                No Pending Seat Rebuy, Add-On, Or Knockout Bounty Requests Right Now.
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))', gap: '10px' }}>
                {pendingSeatRequests.map((reqItem) => {
                  const rawType = String(reqItem?.requestType || reqItem?.request_type || 'rebuy').toLowerCase();
                  const typeLabel =
                    rawType === 'addon'
                      ? 'Add-On'
                      : rawType === 'bounty_claim'
                        ? 'Knockout Bounty'
                        : 'Rebuy';
                  const pName = reqItem?.playerName || reqItem?.player_name || 'Seated Player';
                  const sLabel = reqItem?.seatLabel || reqItem?.seat_label || 'Table Seat';
                  const oppName = reqItem?.targetPlayerName || reqItem?.target_player_name || '';
                  return (
                    <div
                      key={reqItem.id}
                      style={{
                        background: '#060d1a',
                        border: '1px solid rgba(148, 184, 224, 0.26)',
                        borderRadius: '12px',
                        padding: '12px 14px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '10px',
                        flexWrap: 'wrap',
                      }}
                    >
                      <div>
                        <div style={{ fontSize: '15px', fontWeight: 900, color: '#f8fafc' }}>
                          {`${pName} · ${sLabel}`}
                        </div>
                        <div style={{ fontSize: '12.5px', fontWeight: 800, color: '#38bdf8', marginTop: '2px' }}>
                          {`${typeLabel}${oppName ? ` (KO: ${oppName})` : ''}`}
                        </div>
                      </div>

                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          type="button"
                          disabled={resolvingReqId === reqItem.id}
                          onClick={() => void handleResolveSeatAction(reqItem.id, 'approve')}
                          style={{
                            minHeight: '40px',
                            padding: '0 14px',
                            borderRadius: '9px',
                            border: 'none',
                            background: '#1d4ed8',
                            color: '#ffffff',
                            fontWeight: 900,
                            fontSize: '13px',
                            cursor: 'pointer',
                          }}
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          disabled={resolvingReqId === reqItem.id}
                          onClick={() => void handleResolveSeatAction(reqItem.id, 'dismiss')}
                          style={{
                            minHeight: '40px',
                            padding: '0 12px',
                            borderRadius: '9px',
                            border: '1px solid rgba(148, 184, 224, 0.28)',
                            background: '#081121',
                            color: '#cbd5e1',
                            fontWeight: 800,
                            fontSize: '13px',
                            cursor: 'pointer',
                          }}
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* #11: PENDING GUEST SPONSOR & PRIZE PLEDGE APPROVAL QUEUE */}
            {pendingSponsorPledges.length > 0 ? (
              <div
                data-testid="tv-pending-sponsor-pledges-queue"
                style={{
                  marginTop: '10px',
                  paddingTop: '12px',
                  borderTop: '1px solid rgba(148, 184, 224, 0.2)',
                  display: 'grid',
                  gap: '10px',
                }}
              >
                <div style={{ fontSize: '12.5px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
                  {`Pending Guest Sponsor & Prize Applications (${pendingSponsorPledges.length})`}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))', gap: '10px' }}>
                  {pendingSponsorPledges.map((pledge, idx) => {
                    const pId = pledge.id || pledge.pledgeId || `sp_${idx}`;
                    const brand =
                      pledge.companyName ||
                      pledge.businessName ||
                      pledge.sponsorName ||
                      pledge.displayName ||
                      'Community Sponsor';
                    const detail =
                      pledge.prizeDescription ||
                      pledge.prize_description ||
                      (pledge.pledgeDollars ? `$${Number(pledge.pledgeDollars).toLocaleString()} Sponsorship` : 'Table Sponsorship');
                    return (
                      <div
                        key={pId}
                        style={{
                          background: '#060d1a',
                          border: '1px solid rgba(56, 189, 248, 0.42)',
                          borderRadius: '12px',
                          padding: '12px 14px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          flexWrap: 'wrap',
                          gap: '10px',
                        }}
                      >
                        <div>
                          <div style={{ fontSize: '15px', fontWeight: 900, color: '#f8fafc' }}>{brand}</div>
                          <div style={{ fontSize: '12.5px', fontWeight: 700, color: '#38bdf8', marginTop: '2px' }}>
                            {detail}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: '8px' }}>
                          <button
                            type="button"
                            disabled={resolvingSponsorId === pId}
                            onClick={() => void handleResolveGuestSponsorPledge(pId, 'approve')}
                            style={{
                              minHeight: '44px',
                              padding: '0 14px',
                              borderRadius: '9px',
                              border: 'none',
                              background: '#38bdf8',
                              color: '#060d1a',
                              fontWeight: 900,
                              fontSize: '12.5px',
                              cursor: 'pointer',
                            }}
                          >
                            Approve To TV Ticker
                          </button>
                          <button
                            type="button"
                            disabled={resolvingSponsorId === pId}
                            onClick={() => void handleResolveGuestSponsorPledge(pId, 'dismiss')}
                            style={{
                              minHeight: '44px',
                              padding: '0 12px',
                              borderRadius: '9px',
                              border: '1px solid rgba(148, 184, 224, 0.28)',
                              background: '#081121',
                              color: '#cbd5e1',
                              fontWeight: 800,
                              fontSize: '12.5px',
                              cursor: 'pointer',
                            }}
                          >
                            Dismiss
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </section>
        ) : null}

        {/* CHARITY GALA LIVE FUNDRAISING GOAL BAR */}
        {showCharityGoalBar ? (
          <section
            aria-label="Charity Fundraising Goal Bar"
            data-testid="tv-charity-fundraising-bar"
            className="tv-no-print"
            style={{
              background: '#081121',
              border: '1.5px solid rgba(56, 189, 248, 0.45)',
              borderRadius: '16px',
              padding: '14px 22px',
              display: 'grid',
              gap: '10px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '12px' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
                <span
                  style={{
                    padding: '4px 12px',
                    borderRadius: '999px',
                    background: '#1d4ed8',
                    border: '1px solid #38bdf8',
                    color: '#f8fafc',
                    fontSize: '11.5px',
                    fontWeight: 900,
                    textTransform: 'uppercase',
                  }}
                >
                  Charity Fundraising Goal
                </span>
                <span style={{ fontSize: 'clamp(17px, 1.9vw, 24px)', fontWeight: 900, color: '#f8fafc' }}>
                  {`$${tvCharityProgress.estimatedRaised.toLocaleString()} Raised Of $${tvCharityProgress.effectiveGoal.toLocaleString()} Goal (${tvCharityProgress.pct}%)`}
                </span>
              </div>
              <span style={{ fontSize: '13.5px', fontWeight: 800, color: '#38bdf8' }}>
                {`${tvCharityProgress.activeDonors} Donors · ${sponsorBanners.length} Sponsored Tables`}
              </span>
            </div>

            <div
              role="progressbar"
              aria-label="Gala Fundraising Goal Progress"
              aria-valuenow={tvCharityProgress.pct}
              aria-valuemin={0}
              aria-valuemax={100}
              style={{
                width: '100%',
                height: '16px',
                borderRadius: '999px',
                background: '#060d1a',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                overflow: 'hidden',
              }}
            >
              <div
                style={{
                  width: `${Math.max(tvCharityProgress.pct > 0 ? 4 : 0, tvCharityProgress.pct)}%`,
                  height: '100%',
                  borderRadius: '999px',
                  background: 'linear-gradient(90deg, #1d4ed8 0%, #38bdf8 100%)',
                  transition: 'width 0.35s ease',
                }}
              />
            </div>
          </section>
        ) : null}

        {/* ROTATING TABLE-SPONSOR TV SIGNAGE BANNER */}
        <section
          aria-label="Official Table Sponsor Signage"
          data-testid="tv-sponsor-spotlight-ribbon"
          className="tv-no-print"
          style={{
            background: 'linear-gradient(90deg, rgba(56, 189, 248, 0.15) 0%, rgba(56, 189, 248, 0.15) 100%)',
            border: '1px solid rgba(56, 189, 248, 0.38)',
            borderRadius: '16px',
            padding: '12px 22px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', flexWrap: 'wrap' }}>
            <span
              style={{
                padding: '4px 12px',
                borderRadius: '999px',
                background: '#050811',
                border:
                  activeSponsor?.tier === 'Presenting Sponsor'
                    ? '1.5px solid #bdd0e2'
                    : activeSponsor?.tier === 'Final Table Sponsor'
                      ? '1.5px solid #38bdf8'
                      : '1px solid rgba(244, 248, 255, 0.5)',
                color:
                  activeSponsor?.tier === 'Final Table Sponsor'
                    ? '#38bdf8'
                    : '#f4f8ff',
                fontSize: '12px',
                fontWeight: 900,
                textTransform: 'uppercase',
                letterSpacing: '0.8px',
              }}
            >
              {activeSponsor ? activeSponsor.label : 'Live Sponsor Signage Ready'}
            </span>
            <span style={{ fontSize: 'clamp(18px, 2vw, 26px)', fontWeight: 900, color: '#ffffff' }}>
              {activeSponsor
                ? activeSponsor.name
                : `Scan QR Code ${activeCode} For Pocket Blind Clock & Seat Assignment`}
            </span>
            {activeSponsor?.tagline ? (
              <span style={{ fontSize: '14.5px', fontWeight: 700, color: '#cbd5e1' }}>
                {`- ${activeSponsor.tagline}`}
              </span>
            ) : null}
          </div>

          {sponsorBanners.length > 1 && (
            <span style={{ fontSize: '13px', fontWeight: 800, color: '#cbd5e1' }}>
              {`Sponsor ${(sponsorIdx % sponsorBanners.length) + 1} Of ${sponsorBanners.length}`}
            </span>
          )}
        </section>

        {/* PROMINENT RAINOUT RESCUE SPECTATOR BANNER WHEN SERVER CLOCK HAS ACTIVE RESCUE URL */}
        {spectatorRescueFullUrl ? (
          <section
            aria-label="Live Rainout Rescue Online Table Broadcast"
            data-testid="tv-rainout-rescue-spectator-banner"
            className="tv-no-print"
            style={{
              background: '#0c192e',
              border: '2px solid #38bdf8',
              borderRadius: '18px',
              padding: '16px 22px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '16px',
            }}
          >
            <div style={{ minWidth: 0, flex: '1 1 280px' }}>
              <div style={{ fontSize: '12px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
                Live Host Rainout Rescue Broadcast
              </div>
              <div style={{ fontSize: 'clamp(18px, 2vw, 26px)', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
                {"Tonight's Table Moved Online - Scan Or Open Link To Take Your Seat In Club Arena"}
              </div>
              <div
                style={{
                  fontSize: '14px',
                  fontWeight: 800,
                  color: '#38bdf8',
                  marginTop: '6px',
                  wordBreak: 'break-all',
                }}
              >
                {spectatorRescueFullUrl}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '14px', flexWrap: 'wrap' }}>
              {rescueQrSvg ? (
                <div
                  style={{
                    background: '#ffffff',
                    padding: '6px',
                    borderRadius: '12px',
                    border: '2px solid #38bdf8',
                    lineHeight: 0,
                  }}
                  dangerouslySetInnerHTML={{ __html: rescueQrSvg }}
                />
              ) : null}
              <a
                href={activeServerRescueUrl}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '46px',
                  padding: '0 18px',
                  borderRadius: '12px',
                  background: '#38bdf8',
                  color: '#060d1a',
                  textDecoration: 'none',
                  fontWeight: 900,
                  fontSize: '14px',
                }}
              >
                Join Online Club Table
              </a>
            </div>
          </section>
        ) : null}

        {/* PODIUM WINNERS CALLOUT WHEN TOURNAMENT CONCLUDES */}
        {podiumWinners.length > 0 && (
          <section
            style={{
              background: 'rgba(56, 189, 248, 0.16)',
              border: '2px solid #38bdf8',
              borderRadius: '18px',
              padding: '16px 24px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              flexWrap: 'wrap',
              gap: '24px',
            }}
          >
            <span style={{ fontSize: '15px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
              Official Tournament Podium:
            </span>
            {podiumWinners.map((w, idx) => (
              <span key={idx} style={{ fontSize: '20px', fontWeight: 900, color: '#ffffff' }}>
                {`#${w.place || idx + 1} ${w.name || 'Winner'}`}
              </span>
            ))}
            <Link
              href={`/recap/${encodeURIComponent(activeCode)}`}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                minHeight: '40px',
                padding: '0 16px',
                borderRadius: '10px',
                background: '#38bdf8',
                color: '#060d1a',
                textDecoration: 'none',
                fontWeight: 900,
                fontSize: '14px',
              }}
            >
              Share Session Recap
            </Link>
          </section>
        )}

        {/* CENTER 16:9 MAIN CLOCK + CORNER QR CHECK-IN GRID */}
        <main
          className="tv-no-print"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
            gap: '22px',
            alignItems: 'stretch',
            flex: 1,
          }}
        >
          {/* GIANT READABLE BLINDS & COUNTDOWN */}
          <section
            style={{
              background: 'linear-gradient(180deg, rgba(17, 24, 39, 0.92) 0%, rgba(5, 8, 17, 0.96) 100%)',
              border: '2px solid rgba(56, 189, 248, 0.42)',
              borderRadius: '24px',
              padding: '28px 32px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                fontSize: 'clamp(16px, 1.8vw, 24px)',
                fontWeight: 900,
                color: '#5cc8fb',
                textTransform: 'uppercase',
                letterSpacing: '2px',
              }}
            >
              {gameMode === 'cash'
                ? `Live Cash Game Mode | Recurring ${bombPotIntervalMinutes}-Minute Bomb Pot Timer`
                : `Blind Level ${activeBlind.level} Of ${blindLevels.length}`}
            </div>

            <div
              style={{
                fontSize: 'clamp(76px, 13vw, 168px)',
                lineHeight: 1.02,
                fontWeight: 900,
                fontVariantNumeric: 'tabular-nums',
                color: clockPaused ? '#f8fafc' : '#5cc8fb',
                margin: '10px 0',
              }}
            >
              {formatClock(gameMode === 'cash' ? bombPotSecondsLeft : clockSecondsLeft)}
            </div>

            <div
              style={{
                fontSize: 'clamp(36px, 5.2vw, 74px)',
                lineHeight: 1.1,
                fontWeight: 900,
                color: '#38bdf8',
                marginBottom: '10px',
              }}
            >
              {gameMode === 'cash'
                ? cashStakes
                : `${Number(activeBlind.smallBlind || 0).toLocaleString()} / ${Number(activeBlind.bigBlind || 0).toLocaleString()}${
                    activeBlind.ante ? ` + BBA ${Number(activeBlind.ante).toLocaleString()}` : ''
                  }`}
            </div>

            <div style={{ fontSize: 'clamp(16px, 1.8vw, 24px)', fontWeight: 700, color: '#cbd5e1' }}>
              {gameMode === 'cash'
                ? 'All Active Seats Post Bomb Pot Ante When Countdown Reaches Zero'
                : nextBlind
                  ? `Next Level ${nextBlind.level}: ${Number(nextBlind.smallBlind || 0).toLocaleString()} / ${Number(nextBlind.bigBlind || 0).toLocaleString()}${
                      nextBlind.ante ? ` (BBA ${Number(nextBlind.ante).toLocaleString()})` : ''
                    }`
                  : 'Final Scheduled Blind Level'}
            </div>
          </section>

          {/* CORNER QR CHECK-IN CARD & LIVE SEAT ASSIGNMENTS TICKER */}
          <aside
            style={{
              background: '#0b1222',
              border: '1px solid rgba(56, 189, 248, 0.38)',
              borderRadius: '24px',
              padding: '20px',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              alignItems: 'center',
              textAlign: 'center',
              gap: '14px',
            }}
          >
            <div>
              <div style={{ fontSize: '12.5px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
                Scan For Pocket Clock & Seat
              </div>
              {qrSvg && (
                <div
                  style={{
                    background: '#ffffff',
                    padding: '10px',
                    borderRadius: '16px',
                    marginTop: '10px',
                    display: 'inline-block',
                    lineHeight: 0,
                  }}
                  dangerouslySetInnerHTML={{ __html: qrSvg }}
                />
              )}
              <div style={{ fontSize: '13.5px', fontWeight: 800, color: '#f8fafc', marginTop: '10px' }}>
                {`Smarter.Poker/Table-Scan/${activeCode}`}
              </div>
              <div style={{ fontSize: '12.5px', color: '#94a3b8', marginTop: '3px' }}>
                {`${seatsTaken} Of ${maxSeats} Seats Checked In`}
              </div>
            </div>

            <div
              style={{
                width: '100%',
                background: '#050811',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '14px',
                padding: '12px',
                textAlign: 'left',
                flex: 1,
                overflowY: 'auto',
                maxHeight: '220px',
              }}
            >
              <div
                style={{
                  fontSize: '11.5px',
                  fontWeight: 900,
                  color: '#38bdf8',
                  textTransform: 'uppercase',
                  marginBottom: '8px',
                }}
              >
                Table & Seat Assignments
              </div>
              {seatAssignments.length === 0 ? (
                <div style={{ fontSize: '12.5px', color: '#94a3b8', lineHeight: 1.45 }}>
                  Players Receive Automatic Balanced Table And Seat Assignments Upon QR Check-In.
                </div>
              ) : (
                <div style={{ display: 'grid', gap: '6px' }}>
                  {seatAssignments.slice(0, 12).map((s, idx) => (
                    <div
                      key={`${s.playerKey || idx}`}
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontSize: '12.5px',
                        paddingBottom: '4px',
                        borderBottom: '1px solid rgba(255, 255, 255, 0.06)',
                      }}
                    >
                      <span style={{ fontWeight: 800, color: '#f8fafc' }}>
                        {s.displayName || 'Player'}
                      </span>
                      <span style={{ fontWeight: 900, color: '#5cc8fb' }}>
                        {`T${s.tableNumber || 1} - S${s.seatNumber || 1}`}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div
              data-testid="tv-rollcall-blast-bar"
              style={{
                width: '100%',
                background: '#081121',
                border: '1px solid rgba(56, 189, 248, 0.35)',
                borderRadius: '14px',
                padding: '10px 12px',
                display: 'grid',
                gap: '8px',
                boxSizing: 'border-box',
              }}
            >
              <div style={{ fontSize: '11px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
                {"Tonight's Live Roster Roll-Call Blast"}
              </div>
              <div style={{ fontSize: '11.5px', color: '#cbd5e1', fontWeight: 700 }}>
                {`${rollCallBlast.confirmedCount}/${maxSeats} Confirmed · ${rollCallBlast.seatsRemaining} Open${
                  waitlistCount > 0 ? ` · ${waitlistCount} Waitlist` : ''
                }`}
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: '6px' }}>
                <button
                  type="button"
                  onClick={() => void handleCopyRollCallBlast()}
                  style={{
                    minHeight: '38px',
                    padding: '0 8px',
                    borderRadius: '8px',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    background: '#1d4ed8',
                    color: '#f8fafc',
                    fontWeight: 800,
                    fontSize: '11.5px',
                    cursor: 'pointer',
                  }}
                >
                  {copiedRollCallBlast ? 'Copied Roll-Call!' : 'Copy Live Roll-Call Blast'}
                </button>
                <a
                  href={rollCallBlast.whatsappUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '38px',
                    padding: '0 8px',
                    borderRadius: '8px',
                    background: '#38bdf8',
                    color: '#060d1a',
                    textDecoration: 'none',
                    fontWeight: 900,
                    fontSize: '11.5px',
                  }}
                >
                  Send To WhatsApp Group
                </a>
              </div>
            </div>
          </aside>
        </main>

        {/* LIVE 5-CARD HUD STRIP */}
        <section
          aria-label="Live Tournament Metrics Strip"
          className="tv-no-print"
          style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 165px), 1fr))',
            gap: '12px',
          }}
        >
          <div
            style={{
              background: '#0b1222',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '16px',
              padding: '14px 16px',
            }}
          >
            <div style={{ fontSize: '12px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
              Players Remaining
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
              {`${playersRemaining} / ${Math.max(playersRemaining, totalEntrants)}`}
            </div>
          </div>

          <div
            style={{
              background: '#0b1222',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '16px',
              padding: '14px 16px',
            }}
          >
            <div style={{ fontSize: '12px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
              {addonCount > 0 ? 'Rebuys / Add-Ons' : 'Rebuys Recorded'}
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#38bdf8', marginTop: '4px' }}>
              {addonCount > 0 ? `${rebuysCount} / ${addonCount}` : rebuysCount}
            </div>
          </div>

          <div
            style={{
              background: '#0b1222',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '16px',
              padding: '14px 16px',
            }}
          >
            <div style={{ fontSize: '12px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
              Average Stack (BBs)
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#5cc8fb', marginTop: '4px' }}>
              {gameMode === 'cash' ? 'Deep Cash' : `${avgStackBbs} BB`}
            </div>
          </div>

          <div
            style={{
              background: '#0b1222',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '16px',
              padding: '14px 16px',
            }}
          >
            <div style={{ fontSize: '12px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
              Next Blind Level
            </div>
            <div style={{ fontSize: '24px', fontWeight: 900, color: '#f8fafc', marginTop: '4px' }}>
              {gameMode === 'cash'
                ? `${bombPotIntervalMinutes}m Cycle`
                : nextBlind
                  ? `${Number(nextBlind.smallBlind).toLocaleString()} / ${Number(nextBlind.bigBlind).toLocaleString()}`
                  : 'Final Level'}
            </div>
          </div>

          <div
            style={{
              background: '#0b1222',
              border: '1px solid rgba(255, 255, 255, 0.1)',
              borderRadius: '16px',
              padding: '14px 16px',
            }}
          >
            <div style={{ fontSize: '12px', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase' }}>
              Knockout Bounties
            </div>
            <div style={{ fontSize: '26px', fontWeight: 900, color: '#38bdf8', marginTop: '4px' }}>
              {knockoutBountyDollars > 0
                ? `${bountiesCount} ($${knockoutBountyDollars} KO)`
                : `${bountiesCount} KOs`}
            </div>
            {bountyLeaders.length > 0 ? (
              <div style={{ fontSize: '12px', color: '#38bdf8', fontWeight: 800, marginTop: '3px' }}>
                {`Leader: ${bountyLeaders[0].name} (${bountyLeaders[0].count})`}
              </div>
            ) : null}
          </div>
        </section>

        {/* SUBTLE POWERED BY SMARTER.POKER FOOTER */}
        <footer
          className="tv-no-print"
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '10px',
            fontSize: '13px',
            color: '#94a3b8',
            paddingTop: '6px',
          }}
        >
          <span>Wireless Host Remote Control Ready Via Mobile Pocket Clock</span>
          <a
            href={poweredByHref}
            style={{
              color: '#38bdf8',
              fontWeight: 800,
              textDecoration: 'none',
            }}
          >
            {cobrandVendorName
              ? `Powered By ${cobrandVendorName} x Smarter.Poker`
              : 'Powered By Smarter.Poker - No-Cost Smart TV Blind Clocks & Seat Check-In'}
          </a>
        </footer>
      </div>
    </>
  );
}
