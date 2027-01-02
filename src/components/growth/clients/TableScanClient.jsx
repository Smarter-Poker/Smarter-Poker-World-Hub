import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import GrowthFastUnlockBar from '../GrowthFastUnlockBar';
import { supabase } from '../../../lib/supabase';
import { getAccessToken, getAuthUserId } from '../../../lib/authUtils';
import { isClubArenaHref } from '../../../lib/clubArenaNav.mjs';
import { solveChop } from '../../../lib/poker/tools/chop-calculator.mjs';
import {
  assignAndBalanceMultiTableSeats,
  buildGroupChatInviteLinks,
  buildPoweredByOrganizerUrl,
  buildViralUnlockRewardPack,
  calculateHomeGamePlan,
  normalizeGrowthLang,
} from '../../../lib/growth/pokerLeadEngine.mjs';

const CODE_RE = /^[A-Z0-9-]{4,24}$/i;
const OFFLINE_SCAN_QUEUE_KEY = 'sp_offline_table_scans_v1';
const ALLOWED_RESCUE_PATH_RE = /^\/(?:hub\/club-arena|clubs|start\/play-online)(?:$|[/?#])/i;

export function buildWaitlistWarmupArenaHref(rawCode, rawWarmupClubUrl = '') {
  const code = String(rawCode || 'HG-LIVE01').trim().toUpperCase() || 'HG-LIVE01';
  const sanitized = sanitizeClientRescueUrl(rawWarmupClubUrl);
  if (sanitized) {
    const isRelative = sanitized.startsWith('/');
    try {
      const parsed = isRelative
        ? new URL(sanitized, 'https://smarter.poker')
        : new URL(sanitized);
      parsed.searchParams.delete('auto');
      parsed.searchParams.set('warmup', '1');
      parsed.searchParams.set('return_clock', code);
      if (!parsed.searchParams.get('utm_source')) {
        parsed.searchParams.set('utm_source', 'waitlist_warmup');
      }
      return isRelative
        ? `${parsed.pathname}${parsed.search}${parsed.hash}`
        : parsed.toString();
    } catch {
      /* fallback below */
    }
  }
  return `/hub/club-arena/?warmup=1&return_clock=${encodeURIComponent(code)}&utm_source=waitlist_warmup`;
}

export function buildPlayerToHostBountyUrls(rawHandle) {
  const cleaned = String(rawHandle || '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/[@'’‘()#]+/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .replace(/[^A-Za-z0-9_.-]/g, '')
    .slice(0, 48);
  const safeHandle =
    cleaned.length >= 2 && !/^(?:player|guest|anonymous|user|null|undefined|none)$/i.test(cleaned)
      ? cleaned
      : 'table_player';
  const encodedHandle = encodeURIComponent(safeHandle);
  const relativePath = `/start/home-game?ref_player=${encodedHandle}&utm_source=qr_checkin_bounty`;
  return {
    encodedHandle,
    relativePath,
    fullUrl: `https://smarter.poker${relativePath}`,
  };
}

export function sanitizeClientRescueUrl(raw) {
  if (typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || /[\u0000-\u001f\u007f]/.test(trimmed)) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//') && !trimmed.startsWith('/\\')) {
    return ALLOWED_RESCUE_PATH_RE.test(trimmed) ? trimmed : '';
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return '';
    if (parsed.hostname.toLowerCase() !== 'smarter.poker') return '';
    if (parsed.port) return '';
    if (!ALLOWED_RESCUE_PATH_RE.test(parsed.pathname)) return '';
    return parsed.toString();
  } catch {
    return '';
  }
}

function normalizeRsvpChoice(raw) {
  const upper = String(raw || '').trim().toUpperCase();
  if (upper === 'DECLINED' || upper === 'OUT') return 'OUT';
  if (upper === 'CONFIRMED' || upper === 'IN') return 'IN';
  return '';
}

function readStoredGuestCheckIn(code) {
  if (typeof window === 'undefined' || !code) return null;
  try {
    const raw = window.localStorage.getItem(`sp_guest_checkin_${code}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      typeof parsed === 'object' &&
      (parsed.captureToken || parsed.playerPassCode || parsed.leadId || parsed.checkedIn)
    ) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

function saveStoredGuestCheckIn(code, record) {
  if (typeof window === 'undefined' || !code || !record || typeof record !== 'object') return;
  try {
    window.localStorage.setItem(`sp_guest_checkin_${code}`, JSON.stringify(record));
  } catch {
    /* ignore restricted storage */
  }
}

const LANG_OPTIONS = [
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Espanol' },
  { code: 'pt', label: 'Portugues' },
];

function formatClock(totalSeconds) {
  const safe = Math.max(0, Math.floor(Number(totalSeconds) || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = typeof window !== 'undefined' ? window.atob(base64) : '';
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function readOfflineQueue() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(OFFLINE_SCAN_QUEUE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 3) : [];
  } catch {
    return [];
  }
}

function writeOfflineQueue(items) {
  if (typeof window === 'undefined') return;
  try {
    if (!items || items.length === 0) {
      window.localStorage.removeItem(OFFLINE_SCAN_QUEUE_KEY);
    } else {
      window.localStorage.setItem(OFFLINE_SCAN_QUEUE_KEY, JSON.stringify(items.slice(0, 3)));
    }
  } catch {
    /* ignore restricted storage */
  }
}

export default function TableScanCheckInPage({
  initialTable = null,
  initialClock = null,
  initialCode = '',
  initialRsvpQuery = '',
  initialRsvpToken = '',
}) {
  const router = useRouter();
  const mountedAtRef = useRef(Date.now());
  const realtimeChannelRef = useRef(null);
  const trackedScanCodeRef = useRef('');
  const wakeLockWantedRef = useRef(false);
  const wakeLockSentinelRef = useRef(null);
  const [wakeLockSupported, setWakeLockSupported] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [passingSeat, setPassingSeat] = useState(false);
  const [passSeatNotice, setPassSeatNotice] = useState('');
  const [lang, setLang] = useState('en');
  const [honeypot, setHoneypot] = useState('');

  const [loading, setLoading] = useState(!initialTable);
  const [table, setTable] = useState(initialTable);
  const [showAllLevels, setShowAllLevels] = useState(false);

  // Live Synchronized Pocket Blind Clock & Cash/Bomb-Pot State
  const [liveClockActive, setLiveClockActive] = useState(Boolean(initialClock));
  const [clockLevelNum, setClockLevelNum] = useState(
    Number(initialClock?.current_level || 1)
  );
  const [clockSecondsLeft, setClockSecondsLeft] = useState(
    Number(initialClock?.remaining_seconds || 1200)
  );
  const [clockPaused, setClockPaused] = useState(
    initialClock ? Boolean(initialClock.is_paused ?? true) : true
  );
  const [gameMode, setGameMode] = useState(
    initialClock?.game_mode === 'cash' ? 'cash' : 'tournament'
  );
  const [cashStakes, setCashStakes] = useState(
    initialClock?.cash_stakes_label ||
      initialClock?.cashStakesLabel ||
      initialClock?.cash_stakes ||
      initialTable?.cashStakesLabel ||
      initialTable?.cash_stakes_label ||
      '$1 / $2 NLH'
  );
  const [bombPotIntervalMinutes, setBombPotIntervalMinutes] = useState(
    Number(initialClock?.bomb_pot_interval_minutes || 20)
  );
  const [playersRemaining, setPlayersRemaining] = useState(
    Number(initialClock?.players_remaining || initialTable?.checkedInPlayers || 9)
  );
  const [rebuysCount, setRebuysCount] = useState(
    Number(initialClock?.rebuy_count ?? initialClock?.rebuys_count ?? 0)
  );
  const [addonCount, setAddonCount] = useState(
    Number(initialClock?.addon_count ?? initialClock?.metadata?.addon_count ?? 0)
  );
  const [bountiesCount, setBountiesCount] = useState(
    Number(
      initialClock?.bounties_count ??
        initialClock?.bountiesCount ??
        initialClock?.metadata?.bounty_claims_approved ??
        0
    )
  );
  const [seatRequests, setSeatRequests] = useState(
    Array.isArray(initialClock?.seatRequests)
      ? initialClock.seatRequests
      : Array.isArray(initialClock?.seat_requests)
        ? initialClock.seat_requests
        : Array.isArray(initialClock?.metadata?.seat_requests)
          ? initialClock.metadata.seat_requests
          : []
  );
  const [playerBounties, setPlayerBounties] = useState(
    initialClock?.playerBounties && typeof initialClock.playerBounties === 'object'
      ? initialClock.playerBounties
      : initialClock?.metadata?.player_bounties && typeof initialClock.metadata.player_bounties === 'object'
        ? initialClock.metadata.player_bounties
        : {}
  );
  const [actionPlayerName, setActionPlayerName] = useState('');
  const [actionSeatLabel, setActionSeatLabel] = useState('');
  const [actionTargetPlayerName, setActionTargetPlayerName] = useState('');
  const [actionBusyType, setActionBusyType] = useState('');
  const [actionFeedback, setActionFeedback] = useState('');
  const [resolvingReqId, setResolvingReqId] = useState('');
  const [seatAssignments, setSeatAssignments] = useState(
    Array.isArray(initialClock?.seat_assignments) ? initialClock.seat_assignments : []
  );
  const [tableBalanceMoves, setTableBalanceMoves] = useState([]);
  const [podiumWinners, setPodiumWinners] = useState(
    Array.isArray(initialClock?.podium_winners) ? initialClock.podium_winners : []
  );
  const [clubArenaRescueUrl, setClubArenaRescueUrl] = useState(() =>
    sanitizeClientRescueUrl(
      initialClock?.club_arena_rescue_url ||
        initialClock?.clubArenaRescueUrl ||
        initialTable?.clubArenaRescueUrl ||
        initialTable?.club_arena_rescue_url ||
        ''
    )
  );
  const [onlineWarmupClubUrl, setOnlineWarmupClubUrl] = useState(() =>
    sanitizeClientRescueUrl(
      initialClock?.online_warmup_club_url ||
        initialClock?.onlineWarmupClubUrl ||
        initialTable?.onlineWarmupClubUrl ||
        initialTable?.online_warmup_club_url ||
        ''
    )
  );
  const [isAuthenticated, setIsAuthenticated] = useState(false);

  // Fast 1-Tap Check-In & RSVP Toggle State
  const [contactInput, setContactInput] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [preferredGame, setPreferredGame] = useState(initialTable?.preferredGame || 'NLH');
  const [smsOptIn, setSmsOptIn] = useState(true);
  const [onlineOptIn, setOnlineOptIn] = useState(true);

  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [emailSuggestion, setEmailSuggestion] = useState('');
  const [checkInDone, setCheckInDone] = useState(null);
  const [queuedOfflineNotice, setQueuedOfflineNotice] = useState('');
  const [rsvpState, setRsvpState] = useState(() =>
    normalizeRsvpChoice(initialRsvpQuery) === 'OUT' ? 'OUT' : 'IN'
  );
  const [rsvpUpdating, setRsvpUpdating] = useState(false);
  const [rollCallContact, setRollCallContact] = useState('');
  const [rollCallBusy, setRollCallBusy] = useState(false);
  const [rollCallNotice, setRollCallNotice] = useState('');
  const [rollCallError, setRollCallError] = useState('');
  const [copiedBragShare, setCopiedBragShare] = useState(false);
  const [copiedHostBounty, setCopiedHostBounty] = useState(false);
  const autoRollCallRef = useRef('');

  // 1-Tap Zero-Cost Web Push Alerts State
  const [pushSubscribing, setPushSubscribing] = useState(false);
  const [pushStatusMsg, setPushStatusMsg] = useState('');

  // Viral 2-Invite Unlock Card State
  const [inviteCount, setInviteCount] = useState(0);
  const [showRewardPack, setShowRewardPack] = useState(false);
  const [shareFeedback, setShareFeedback] = useState('');

  // Wireless Mobile Host Remote Control Drawer State
  const [hostToken, setHostToken] = useState('');
  const [hostUnlockOpen, setHostUnlockOpen] = useState(false);
  const [hostTokenInput, setHostTokenInput] = useState('');
  const [hostRemoteStatus, setHostRemoteStatus] = useState('');
  const [podiumFirst, setPodiumFirst] = useState('');
  const [podiumSecond, setPodiumSecond] = useState('');
  const [podiumThird, setPodiumThird] = useState('');

  // 1-Tap Final-Table ICM & Chip-Chop Drawer State
  const [chopDrawerOpen, setChopDrawerOpen] = useState(false);
  const [chopPlayerCount, setChopPlayerCount] = useState(3);
  const [chopStacks, setChopStacks] = useState([240000, 165000, 95000, 60000, 45000, 30000]);
  const [chopPayouts, setChopPayouts] = useState([500, 300, 200, 120, 80, 50]);
  const [chopSaveAmount, setChopSaveAmount] = useState(0);

  // Guest-To-Sponsor Self-Intake Form State (#11)
  const [guestSponsorOpen, setGuestSponsorOpen] = useState(false);
  const [guestSponsorBrand, setGuestSponsorBrand] = useState('');
  const [guestSponsorContact, setGuestSponsorContact] = useState('');
  const [guestSponsorItem, setGuestSponsorItem] = useState('');
  const [guestSponsorDollars, setGuestSponsorDollars] = useState('250');
  const [guestSponsorBusy, setGuestSponsorBusy] = useState(false);
  const [guestSponsorErr, setGuestSponsorErr] = useState('');
  const [guestSponsorDone, setGuestSponsorDone] = useState(false);

  const rawCode =
    typeof router.query.code === 'string' && router.query.code.trim()
      ? router.query.code.trim().toUpperCase()
      : initialCode;
  const activeCode = table?.tableCode || rawCode || 'HG-LIVE01';
  const code = activeCode;
  const playerBountyLinks = useMemo(
    () =>
      buildPlayerToHostBountyUrls(
        displayName.trim() ||
          checkInDone?.displayName ||
          checkInDone?.playerPassCode ||
          code
      ),
    [displayName, checkInDone?.displayName, checkInDone?.playerPassCode, code]
  );

  const handleCopyHostBountyLink = async () => {
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(playerBountyLinks.fullUrl);
      }
      setCopiedHostBounty(true);
      if (typeof window !== 'undefined') {
        window.setTimeout(() => setCopiedHostBounty(false), 2600);
      }
    } catch {
      /* ignore clipboard restrictions */
    }
  };

  const isEs = lang === 'es';
  const isPt = lang === 'pt';
  const tr = (enText, esText, ptText) => (isEs ? esText : isPt ? ptText || esText : enText);

  const applyIncomingClockState = useCallback((rawClock) => {
    if (!rawClock || typeof rawClock !== 'object') return;
    setLiveClockActive(true);

    const lvlNum = Number(
      rawClock.current_level ??
        rawClock.currentLevel ??
        (rawClock.levelIndex !== undefined ? Number(rawClock.levelIndex) + 1 : 1)
    );
    if (Number.isFinite(lvlNum) && lvlNum >= 1) {
      setClockLevelNum(lvlNum);
    }

    const paused = Boolean(rawClock.is_paused ?? rawClock.isPaused ?? true);
    setClockPaused(paused);

    const incomingMode = rawClock.game_mode || rawClock.gameMode;
    if (incomingMode === 'cash' || incomingMode === 'tournament') {
      setGameMode(incomingMode);
    }
    const incomingCashStakes =
      rawClock.cash_stakes_label ||
      rawClock.cashStakesLabel ||
      rawClock.cash_stakes ||
      rawClock.cashStakes;
    if (incomingCashStakes) {
      setCashStakes(String(incomingCashStakes));
    }
    const bpMins = Number(rawClock.bomb_pot_interval_minutes ?? rawClock.bombPotIntervalMinutes);
    if (Number.isFinite(bpMins) && bpMins >= 1) {
      setBombPotIntervalMinutes(bpMins);
    }

    const baseSecs = Number(
      rawClock.remaining_seconds ?? rawClock.remainingSeconds ?? rawClock.secondsLeft ?? 1200
    );
    const startedAtRaw = rawClock.level_started_at ?? rawClock.levelStartedAt ?? null;
    if (!paused && startedAtRaw) {
      const startedMs = Date.parse(startedAtRaw);
      const elapsed = Number.isFinite(startedMs)
        ? Math.max(0, Math.floor((Date.now() - startedMs) / 1000))
        : 0;
      setClockSecondsLeft(Math.max(0, baseSecs - elapsed));
    } else if (Number.isFinite(baseSecs)) {
      setClockSecondsLeft(Math.max(0, baseSecs));
    }

    const pRem = Number(rawClock.players_remaining ?? rawClock.playersRemaining);
    if (Number.isFinite(pRem) && pRem >= 0) setPlayersRemaining(pRem);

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

    const bounties = Number(
      rawClock.bounties_count ??
        rawClock.bountiesCount ??
        rawClock.metadata?.bounty_claims_approved ??
        embeddedClockMeta?.bounty_claims_approved
    );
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

    const incomingBountiesMap =
      rawClock.playerBounties ??
      rawClock.player_bounties ??
      rawClock.metadata?.player_bounties ??
      rawClock.metadata?.playerBounties ??
      embeddedClockMeta?.player_bounties;
    if (incomingBountiesMap && typeof incomingBountiesMap === 'object') {
      setPlayerBounties(incomingBountiesMap);
    }

    const incomingSeats = rawClock.seat_assignments ?? rawClock.seatAssignments;
    if (Array.isArray(incomingSeats)) {
      setSeatAssignments(incomingSeats);
    }

    const winners = rawClock.podium_winners ?? rawClock.podiumWinners;
    if (Array.isArray(winners)) {
      setPodiumWinners(winners);
    }

    if ('club_arena_rescue_url' in rawClock || 'clubArenaRescueUrl' in rawClock) {
      const rescue = rawClock.club_arena_rescue_url ?? rawClock.clubArenaRescueUrl;
      setClubArenaRescueUrl(rescue ? sanitizeClientRescueUrl(rescue) : '');
    }
    if ('online_warmup_club_url' in rawClock || 'onlineWarmupClubUrl' in rawClock) {
      const warmup = rawClock.online_warmup_club_url ?? rawClock.onlineWarmupClubUrl;
      setOnlineWarmupClubUrl(warmup ? sanitizeClientRescueUrl(warmup) : '');
    }

    const incomingBlinds = rawClock.blind_structure ?? rawClock.blindStructure;
    if (Array.isArray(incomingBlinds) && incomingBlinds.length > 0) {
      setTable((prev) => (prev ? { ...prev, blindLevels: incomingBlinds } : prev));
    }
  }, []);

  const loadTable = useCallback(
    async (codeStr, rawSrcParam = '') => {
      if (!codeStr) return;
      const cleanCode = String(codeStr).trim().toUpperCase();
      const cleanSrc =
        typeof rawSrcParam === 'string' && rawSrcParam.trim()
          ? rawSrcParam.trim().toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 40) || 'direct'
          : 'direct';
      const trackKey = `${cleanCode}_${cleanSrc}`;
      let shouldTrackScan = false;
      if (cleanSrc !== 'resume' && trackedScanCodeRef.current !== trackKey) {
        shouldTrackScan = true;
        if (typeof window !== 'undefined') {
          try {
            const storageKey = `sp_qr_scan_tracked_${cleanCode}_${cleanSrc}`;
            if (window.sessionStorage.getItem(storageKey) === '1') {
              shouldTrackScan = false;
            } else {
              window.sessionStorage.setItem(storageKey, '1');
            }
          } catch {
            /* ignore restricted sessionStorage */
          }
        }
        trackedScanCodeRef.current = trackKey;
      }
      const scanQueryUrl = shouldTrackScan
        ? `/api/growth/table-scan?code=${encodeURIComponent(cleanCode)}&track=1&src=${encodeURIComponent(cleanSrc)}`
        : `/api/growth/table-scan?code=${encodeURIComponent(cleanCode)}`;

      try {
        const [res, syncRes] = await Promise.all([
          fetch(scanQueryUrl),
          fetch(`/api/growth/clock-sync?code=${encodeURIComponent(cleanCode)}`),
        ]);
        const body = await res.json().catch(() => ({}));
        const syncBody = await syncRes.json().catch(() => ({}));
        if (res.ok && body.ok && body.table) {
          setTable(body.table);
          if (body.table.preferredGame) {
            setPreferredGame(body.table.preferredGame);
          }
          if (body.table.cashStakesLabel || body.table.cash_stakes_label) {
            setCashStakes(String(body.table.cashStakesLabel || body.table.cash_stakes_label));
          }
          if ('clubArenaRescueUrl' in body.table || 'club_arena_rescue_url' in body.table) {
            const tblRescue = body.table.clubArenaRescueUrl ?? body.table.club_arena_rescue_url;
            setClubArenaRescueUrl(tblRescue ? sanitizeClientRescueUrl(tblRescue) : '');
          }
          const topWarmup =
            body.onlineWarmupClubUrl ??
            body.online_warmup_club_url ??
            body.table.onlineWarmupClubUrl ??
            body.table.online_warmup_club_url;
          if (topWarmup !== undefined) {
            setOnlineWarmupClubUrl(topWarmup ? sanitizeClientRescueUrl(topWarmup) : '');
          }
          const lc = body.liveClock || body.table.liveClock;
          if (lc) {
            applyIncomingClockState(lc);
          }
        }
        if (syncRes.ok && syncBody?.ok) {
          if (syncBody.clock) {
            applyIncomingClockState(syncBody.clock);
          }
          if (Array.isArray(syncBody.seatRequests)) {
            setSeatRequests(syncBody.seatRequests);
          }
          if (Number.isFinite(Number(syncBody.rebuyCount))) {
            setRebuysCount(Number(syncBody.rebuyCount));
          }
          if (Number.isFinite(Number(syncBody.addonCount))) {
            setAddonCount(Number(syncBody.addonCount));
          }
          if (Number.isFinite(Number(syncBody.bountyClaimsApproved ?? syncBody.bountiesCount))) {
            setBountiesCount(Number(syncBody.bountyClaimsApproved ?? syncBody.bountiesCount));
          }
          if (syncBody.playerBounties && typeof syncBody.playerBounties === 'object') {
            setPlayerBounties(syncBody.playerBounties);
          }
        }
      } catch {
        /* fallback gracefully offline */
      } finally {
        setLoading(false);
      }
    },
    [applyIncomingClockState]
  );

  // Restore Guest Check-In session from localStorage (`sp_guest_checkin_${activeCode}`)
  useEffect(() => {
    if (typeof window === 'undefined' || !activeCode) return;
    const savedGuest = readStoredGuestCheckIn(activeCode);
    if (!savedGuest) return;
    setCheckInDone((prev) => prev || savedGuest);
    if (savedGuest.seatStatus === 'declined') {
      setRsvpState((prev) => (normalizeRsvpChoice(router.query.rsvp || initialRsvpQuery) ? prev : 'OUT'));
    }
    if (typeof savedGuest.displayName === 'string' && savedGuest.displayName.trim()) {
      setDisplayName((prev) => prev || savedGuest.displayName.trim());
    }
    const savedContact = savedGuest.email || savedGuest.phone || '';
    if (typeof savedContact === 'string' && savedContact.trim()) {
      setContactInput((prev) => prev || savedContact.trim());
      setRollCallContact((prev) => prev || savedContact.trim());
    }
  }, [activeCode, initialRsvpQuery, router.query.rsvp]);

  // Hydrate Host Remote captureToken from `?host_token=` or `localStorage.getItem('sp_host_token_<code>')`
  useEffect(() => {
    if (typeof window === 'undefined' || !activeCode) return;
    const queryHostToken =
      typeof router.query.host_token === 'string' ? router.query.host_token.trim() : '';
    if (queryHostToken) {
      setHostToken(queryHostToken);
      try {
        window.localStorage.setItem(`sp_host_token_${activeCode}`, queryHostToken);
      } catch {
        /* ignore */
      }
      return;
    }
    try {
      const stored = window.localStorage.getItem(`sp_host_token_${activeCode}`);
      if (stored && stored.trim()) {
        setHostToken(stored.trim());
        return;
      }
      // Also check local home game storage if tableCode matches
      const hgRaw = window.localStorage.getItem('sp_hg_clock_v2');
      if (hgRaw) {
        const parsed = JSON.parse(hgRaw);
        if (parsed?.tableCode === activeCode && parsed?.captureToken) {
          setHostToken(String(parsed.captureToken));
        }
      }
    } catch {
      /* ignore */
    }
  }, [activeCode, router.query.host_token]);

  // Flush queued offline basement check-ins on reconnect
  const flushOfflineQueue = useCallback(async () => {
    const queued = readOfflineQueue();
    if (queued.length === 0) return;
    const remaining = [];
    for (let retryIdx = 0; retryIdx < queued.length && retryIdx < 3; retryIdx += 1) {
      const item = queued[retryIdx];
      try {
        const res = await fetch('/api/growth/table-scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(item),
        });
        const body = await res.json().catch(() => ({}));
        if (res.ok && body.ok) {
          setCheckInDone(body);
          saveStoredGuestCheckIn(item.tableCode || activeCode, {
            ...body,
            displayName: item.displayName || body.displayName,
            email: item.email || undefined,
            phone: item.phone || undefined,
          });
          setQueuedOfflineNotice('');
        } else if (res.status >= 500) {
          remaining.push(item);
        }
      } catch {
        remaining.push(item);
      }
    }
    writeOfflineQueue(remaining);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onOnline = () => {
      void flushOfflineQueue();
    };
    window.addEventListener('online', onOnline);
    if (window.navigator?.onLine !== false) {
      void flushOfflineQueue();
    }
    return () => window.removeEventListener('online', onOnline);
  }, [flushOfflineQueue]);

  useEffect(() => {
    if (initialClock) {
      applyIncomingClockState(initialClock);
    }
  }, [initialClock, applyIncomingClockState]);

  useEffect(() => {
    if (!router.isReady) return;
    setLang(normalizeGrowthLang(router.query.lang));
    if (typeof router.query.rsvp === 'string') {
      const normRsvp = normalizeRsvpChoice(router.query.rsvp);
      if (normRsvp) setRsvpState(normRsvp);
    }
    if (rawCode) {
      const qSrc = typeof router.query.src === 'string' ? router.query.src : 'direct';
      void loadTable(rawCode, qSrc);
    } else {
      setLoading(false);
    }
  }, [router.isReady, router.query.lang, router.query.rsvp, router.query.src, rawCode, loadTable]);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined' || !activeCode) {
      return undefined;
    }
    const checkAuthState = () => {
      try {
        setIsAuthenticated(Boolean(getAccessToken() || getAuthUserId()));
      } catch {
        setIsAuthenticated(false);
      }
    };
    checkAuthState();
    const handleVisibilityRefresh = () => {
      if (document.visibilityState === 'visible') {
        checkAuthState();
        void loadTable(activeCode, 'resume');
      }
    };
    const handleFocusRefresh = () => {
      checkAuthState();
      if (document.visibilityState !== 'hidden') {
        void loadTable(activeCode, 'resume');
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityRefresh);
    window.addEventListener('focus', handleFocusRefresh);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityRefresh);
      window.removeEventListener('focus', handleFocusRefresh);
    };
  }, [activeCode, loadTable]);

  // Pocket Clock Screen Wake Lock API (optional user-activated Keep Screen Awake toggle)
  const acquirePocketWakeLock = useCallback(async () => {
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
          if (wakeLockSentinelRef.current === sentinel) setWakeLockActive(false);
        });
      }
      return true;
    } catch {
      setWakeLockActive(false);
      return false;
    }
  }, []);

  const releasePocketWakeLock = useCallback(async () => {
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
    setWakeLockSupported(Boolean(navigator.wakeLock && typeof navigator.wakeLock.request === 'function'));
    const onVisibility = () => {
      if (document.visibilityState === 'visible' && wakeLockWantedRef.current) {
        void acquirePocketWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      void releasePocketWakeLock();
    };
  }, [acquirePocketWakeLock, releasePocketWakeLock]);

  const handleTogglePocketWakeLock = async () => {
    if (wakeLockActive) {
      wakeLockWantedRef.current = false;
      await releasePocketWakeLock();
    } else {
      wakeLockWantedRef.current = true;
      await acquirePocketWakeLock();
    }
  };

  // Subscribe to Supabase Realtime broadcast channel `growth-clock:${activeCode}`
  useEffect(() => {
    if (!activeCode) return undefined;
    let channel = null;
    try {
      channel = supabase
        .channel(`growth-clock:${activeCode}`)
        .on('broadcast', { event: 'clock_state' }, (eventMsg) => {
          const payload = eventMsg?.payload || eventMsg;
          applyIncomingClockState(payload);
        })
        .subscribe();
      realtimeChannelRef.current = channel;
    } catch {
      /* realtime unavailable */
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
  }, [activeCode, applyIncomingClockState]);

  // Local-only 1-second Pocket Blind / Bomb-Pot Clock tick (ZERO network polling!)
  const blindLevels = Array.isArray(table?.blindLevels) ? table.blindLevels : [];

  useEffect(() => {
    if (!liveClockActive || clockPaused) return undefined;
    const timer = window.setInterval(() => {
      setClockSecondsLeft((prev) => {
        if (prev > 1) return prev - 1;
        if (gameMode === 'cash') {
          return Math.max(60, bombPotIntervalMinutes * 60);
        }
        setClockLevelNum((lvlNum) => {
          const maxLvls = blindLevels.length || 12;
          const nextNum = Math.min(maxLvls, lvlNum + 1);
          const nextSpec = blindLevels[nextNum - 1];
          setClockSecondsLeft((nextSpec?.minutes || 20) * 60);
          return nextNum;
        });
        return 0;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [liveClockActive, clockPaused, gameMode, bombPotIntervalMinutes, blindLevels]);

  const selectLanguage = (nextCode) => {
    const norm = normalizeGrowthLang(nextCode);
    setLang(norm);
    if (!router.isReady) return;
    const nextQuery = { ...router.query };
    if (norm === 'es' || norm === 'pt') nextQuery.lang = norm;
    else delete nextQuery.lang;
    router.replace({ pathname: router.pathname, query: nextQuery }, undefined, { shallow: true });
  };

  const parsedContact = useMemo(() => {
    const raw = contactInput.trim();
    if (raw.includes('@')) {
      return { email: raw, phone: '' };
    }
    return { email: '', phone: raw };
  }, [contactInput]);

  // Resolve Player's Assigned `Table # - Seat #`
  const myAssignedSeat = useMemo(() => {
    if (checkInDone) {
      const directTable =
        checkInDone.assignedTableNumber ??
        checkInDone.assigned_table_number ??
        checkInDone.seatAssignment?.tableNumber;
      const directSeat =
        checkInDone.assignedSeatNumber ??
        checkInDone.assigned_seat_number ??
        checkInDone.seatAssignment?.seatNumber;
      if (directTable && directSeat) {
        return { tableNumber: Number(directTable), seatNumber: Number(directSeat) };
      }
    }
    if (seatAssignments.length > 0) {
      const passKey = String(checkInDone?.playerPassCode || '').trim().toLowerCase();
      const nameKey = displayName.trim().toLowerCase();
      const found = seatAssignments.find((s) => {
        const k = String(s.playerKey || '').toLowerCase();
        const n = String(s.displayName || '').toLowerCase();
        return (passKey && k.includes(passKey)) || (nameKey && (n === nameKey || k === nameKey));
      });
      if (found) {
        return {
          tableNumber: Number(found.tableNumber || 1),
          seatNumber: Number(found.seatNumber || 1),
        };
      }
    }
    if (checkInDone && checkInDone.seatStatus !== 'waitlist') {
      const idx = Math.max(1, Number(table?.checkedInPlayers || 1));
      return {
        tableNumber: Math.ceil(idx / 9),
        seatNumber: ((idx - 1) % 9) + 1,
      };
    }
    return null;
  }, [checkInDone, seatAssignments, displayName, table?.checkedInPlayers]);

  useEffect(() => {
    const candidateName =
      displayName.trim() ||
      String(checkInDone?.displayName || checkInDone?.display_name || '').trim();
    if (candidateName && !actionPlayerName) {
      setActionPlayerName(candidateName);
    }
  }, [displayName, checkInDone, actionPlayerName]);

  useEffect(() => {
    if (myAssignedSeat && !actionSeatLabel) {
      setActionSeatLabel(`Table #${myAssignedSeat.tableNumber} - Seat #${myAssignedSeat.seatNumber}`);
    }
  }, [myAssignedSeat, actionSeatLabel]);

  const handleRequestSeatAction = async (requestType) => {
    if (!activeCode || actionBusyType) return;
    const resolvedName = (
      actionPlayerName.trim() ||
      displayName.trim() ||
      String(checkInDone?.displayName || '').trim()
    ).slice(0, 80);
    if (!resolvedName) {
      setActionFeedback('Enter Your Player Name Before Submitting A Table Action Request.');
      return;
    }
    const resolvedSeat = (
      actionSeatLabel.trim() ||
      (myAssignedSeat ? `Table #${myAssignedSeat.tableNumber} - Seat #${myAssignedSeat.seatNumber}` : '')
    ).slice(0, 48);
    const resolvedTarget = actionTargetPlayerName.trim().slice(0, 80);

    setActionBusyType(requestType);
    setActionFeedback('');
    try {
      const res = await fetch('/api/growth/clock-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'request_seat_action',
          code: activeCode,
          tableCode: activeCode,
          playerName: resolvedName,
          seatLabel: resolvedSeat || undefined,
          requestType,
          targetPlayerName: requestType === 'bounty_claim' && resolvedTarget ? resolvedTarget : undefined,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body?.ok) {
        setActionFeedback(body?.error || 'Could Not Submit Request Right Now. Ask The Floor Host Directly.');
        return;
      }
      if (body.clock) applyIncomingClockState(body.clock);
      const nextReqs = Array.isArray(body.seatRequests)
        ? body.seatRequests
        : Array.isArray(body.clock?.seatRequests)
          ? body.clock.seatRequests
          : Array.isArray(body.clock?.metadata?.seat_requests)
            ? body.clock.metadata.seat_requests
            : null;
      if (nextReqs) setSeatRequests(nextReqs);
      if (Number.isFinite(Number(body.rebuyCount))) setRebuysCount(Number(body.rebuyCount));
      if (Number.isFinite(Number(body.addonCount))) setAddonCount(Number(body.addonCount));
      if (body.playerBounties && typeof body.playerBounties === 'object') {
        setPlayerBounties(body.playerBounties);
      }
      if (requestType === 'bounty_claim') setActionTargetPlayerName('');
      const typeLabel =
        requestType === 'addon'
          ? 'Add-On'
          : requestType === 'bounty_claim'
            ? 'Knockout Bounty'
            : 'Rebuy';
      setActionFeedback(`${typeLabel} Request Sent To Tournament Director Queue (Pending Host Approval).`);

      if (realtimeChannelRef.current) {
        void Promise.resolve(
          realtimeChannelRef.current.send({
            type: 'broadcast',
            event: 'clock_state',
            payload: {
              ...(body.clock || {}),
              seatRequests: nextReqs || seatRequests,
            },
          })
        ).catch(() => {});
      }
    } catch {
      setActionFeedback('Network Interrupted Submitting Request. Please Retry Or Notify Your Table Host.');
    } finally {
      setActionBusyType('');
    }
  };

  const handleHostResolveSeatAction = async (requestId, resolution) => {
    if (!activeCode || !requestId || resolvingReqId) return;
    setResolvingReqId(requestId);
    try {
      const res = await fetch('/api/growth/clock-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'resolve_seat_action',
          code: activeCode,
          tableCode: activeCode,
          leadToken: hostToken || undefined,
          captureToken: hostToken || undefined,
          requestId,
          resolution,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body?.ok) {
        if (body.clock) applyIncomingClockState(body.clock);
        if (Array.isArray(body.seatRequests)) setSeatRequests(body.seatRequests);
        if (Number.isFinite(Number(body.rebuyCount))) setRebuysCount(Number(body.rebuyCount));
        if (Number.isFinite(Number(body.addonCount))) setAddonCount(Number(body.addonCount));
        if (body.playerBounties && typeof body.playerBounties === 'object') {
          setPlayerBounties(body.playerBounties);
        }
        setHostRemoteStatus(
          resolution === 'approve' ? 'Seat Request Approved & Synced To TV' : 'Seat Request Dismissed'
        );
        if (realtimeChannelRef.current) {
          void Promise.resolve(
            realtimeChannelRef.current.send({
              type: 'broadcast',
              event: 'clock_state',
              payload: {
                ...(body.clock || {}),
                seatRequests: body.seatRequests || [],
                rebuyCount: body.rebuyCount ?? rebuysCount,
                addonCount: body.addonCount ?? addonCount,
                playerBounties: body.playerBounties || playerBounties,
              },
            })
          ).catch(() => {});
        }
      } else {
        setHostRemoteStatus(body?.error || 'Could Not Resolve Seat Request.');
      }
    } catch {
      setHostRemoteStatus('Network Error Resolving Seat Request.');
    } finally {
      setResolvingReqId('');
    }
  };

  const bountyLeaderEntries = useMemo(() => {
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

  const pendingHostSeatRequests = useMemo(
    () =>
      (Array.isArray(seatRequests) ? seatRequests : []).filter(
        (r) => String(r?.status || 'pending').toLowerCase() === 'pending'
      ),
    [seatRequests]
  );

  const handleCheckIn = async (e) => {
    e.preventDefault();
    if (!activeCode) return;
    setSubmitting(true);
    setSubmitError('');
    setEmailSuggestion('');

    const payload = {
      tableCode: activeCode,
      displayName: displayName.trim() || undefined,
      phone: parsedContact.phone,
      email: parsedContact.email,
      city: table?.city || undefined,
      preferredGame,
      smsOptIn,
      onlineOptIn,
      honeypot,
      website_url: honeypot,
      elapsedMs: Date.now() - mountedAtRef.current,
    };

    try {
      const res = await fetch('/api/growth/table-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || !body.ok) {
        if (body.suggestion) setEmailSuggestion(body.suggestion);
        setSubmitError(
          body.error ||
            tr(
              'Please Enter Your Mobile Number Or Email Address To Check In.',
              'Ingresa Tu Numero Celular O Correo Electronico Para Hacer Check-In.',
              'Informe Seu Celular Ou Email Para Fazer Check-In.'
            )
        );
        return;
      }
      const enrichedCheckIn = {
        ...body,
        displayName: displayName.trim() || body.displayName || undefined,
        email: parsedContact.email || undefined,
        phone: parsedContact.phone || undefined,
      };
      setCheckInDone(enrichedCheckIn);
      saveStoredGuestCheckIn(activeCode, enrichedCheckIn);
      if (Array.isArray(body.seatAssignments)) {
        setSeatAssignments(body.seatAssignments);
      }
      setRsvpState('IN');
      setTable((prev) =>
        prev ? { ...prev, checkedInPlayers: Number(prev.checkedInPlayers || 0) + 1 } : prev
      );
    } catch {
      const currentQueue = readOfflineQueue();
      writeOfflineQueue([...currentQueue, payload]);
      setQueuedOfflineNotice(
        'Offline Basement Signal Detected: Your Seat Check-In Is Saved Locally And Will Sync Automatically Once Connection Returns.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const rawRollCallQuery =
    typeof router.query.rsvp === 'string' && router.query.rsvp.trim()
      ? router.query.rsvp
      : initialRsvpQuery;
  const rollCallTarget = normalizeRsvpChoice(rawRollCallQuery);
  const activeRsvpToken =
    typeof router.query.rt === 'string' && router.query.rt.trim()
      ? router.query.rt.trim()
      : initialRsvpToken;

  const submitRollCallRsvp = useCallback(
    async (targetChoice, tokenOverride) => {
      if (!activeCode) return;
      const choice = targetChoice === 'OUT' ? 'OUT' : 'IN';
      const rsvpApiVal = choice === 'OUT' ? 'declined' : 'confirmed';
      const rsvpTok =
        (tokenOverride !== undefined ? tokenOverride : activeRsvpToken) || '';
      const capTok = checkInDone?.captureToken || '';
      const rawContact = (rollCallContact || contactInput).trim();
      const emailVal = rawContact.includes('@') ? rawContact : '';
      const phoneVal = !rawContact.includes('@') && rawContact ? rawContact : '';

      if (!rsvpTok && !capTok && !emailVal && !phoneVal) {
        setRollCallError(
          'Enter Your Registered Email Address Or Mobile Number To Confirm Or Release Your Seat.'
        );
        return;
      }

      setRollCallBusy(true);
      setRollCallError('');
      try {
        const res = await fetch('/api/growth/table-scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'rollcall_rsvp',
            code: activeCode,
            tableCode: activeCode,
            rsvp: rsvpApiVal,
            ...(rsvpTok ? { rt: rsvpTok } : {}),
            ...(capTok ? { captureToken: capTok } : {}),
            ...(emailVal ? { email: emailVal } : {}),
            ...(phoneVal ? { phone: phoneVal } : {}),
          }),
        });
        const body = await res.json().catch(() => ({}));
        if (!res.ok || body?.ok === false) {
          setRollCallError(
            body?.error || 'Could Not Update Seat Roll-Call Status. Verify Your Email Or Phone.'
          );
          return;
        }
        setRsvpState(choice);
        setRollCallNotice(
          choice === 'OUT' ? 'Seat Released To Next Waitlisted Player' : 'Seat Confirmed'
        );
        if (checkInDone) {
          const nextSaved = {
            ...checkInDone,
            seatStatus: choice === 'OUT' ? 'declined' : 'confirmed',
          };
          setCheckInDone(nextSaved);
          saveStoredGuestCheckIn(activeCode, nextSaved);
        }
      } catch {
        setRollCallError('Network Error Updating Roll-Call Seat Status. Please Tap Again.');
      } finally {
        setRollCallBusy(false);
      }
    },
    [activeCode, activeRsvpToken, checkInDone, contactInput, rollCallContact]
  );

  useEffect(() => {
    if (!activeCode || !rollCallTarget || !activeRsvpToken) return;
    const autoKey = `${activeCode}:${activeRsvpToken}:${rollCallTarget}`;
    if (autoRollCallRef.current === autoKey) return;
    autoRollCallRef.current = autoKey;
    void submitRollCallRsvp(rollCallTarget, activeRsvpToken);
  }, [activeCode, activeRsvpToken, rollCallTarget, submitRollCallRsvp]);

  const handleRsvpToggle = async (nextRsvp) => {
    if (!activeCode || rsvpUpdating) return;
    setRsvpState(nextRsvp);
    setRsvpUpdating(true);
    const isGoingIn = nextRsvp === 'IN';
    try {
      await fetch('/api/growth/table-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'rsvp_toggle',
          tableCode: activeCode,
          playerPassCode: checkInDone?.playerPassCode || undefined,
          captureToken: checkInDone?.captureToken || undefined,
          seatStatus: isGoingIn ? 'confirmed' : 'declined',
          status: isGoingIn ? 'confirmed' : 'declined',
          rsvp: nextRsvp,
          phone: parsedContact.phone,
          email: parsedContact.email,
        }),
      });
      setTable((prev) => {
        if (!prev) return prev;
        const delta = isGoingIn ? 1 : -1;
        return {
          ...prev,
          checkedInPlayers: Math.max(0, Number(prev.checkedInPlayers || 0) + delta),
        };
      });
    } catch {
      /* keep local optimistic toggle */
    } finally {
      setRsvpUpdating(false);
    }
  };

  // 1-Tap Waitlist "Can't Make It? Pass My Seat To Next Waitlisted Player"
  const handlePassMySeat = async () => {
    if (!activeCode || passingSeat) return;
    setPassingSeat(true);
    setPassSeatNotice('');
    const resolvedDisplayName = (
      displayName.trim() ||
      actionPlayerName.trim() ||
      String(checkInDone?.displayName || checkInDone?.display_name || '').trim()
    ).slice(0, 80);
    try {
      const res = await fetch('/api/growth/table-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'pass_seat',
          code: activeCode,
          tableCode: activeCode,
          leadId: checkInDone?.leadId || undefined,
          captureToken: checkInDone?.captureToken || undefined,
          playerPassCode: checkInDone?.playerPassCode || undefined,
          displayName: resolvedDisplayName || undefined,
          phone: parsedContact.phone || undefined,
          email: parsedContact.email || undefined,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body?.ok) {
        setRsvpState('OUT');
        if (!body.promotedLeadId && !body.promotedPlayer) {
          setTable((prev) =>
            prev
              ? { ...prev, checkedInPlayers: Math.max(0, Number(prev.checkedInPlayers || 0) - 1) }
              : prev
          );
        }
        setPassSeatNotice(
          body.promotedLeadId || body.promotedPlayer
            ? 'Seat Passed! Next Waitlisted Player Promoted & Notified Automatically.'
            : 'Your Seat Was Released So Any Incoming Waitlisted Player Can Claim It.'
        );
      } else if (checkInDone?.captureToken) {
        await handleRsvpToggle('OUT');
        setPassSeatNotice('Your Seat Was Released To The Next Waitlisted Player.');
      } else {
        setPassSeatNotice(body?.error || 'Could Not Pass Seat Right Now. Tap I Am OUT Above.');
      }
    } catch {
      setRsvpState('OUT');
      setPassSeatNotice('Seat Marked Released Locally And Will Sync Automatically.');
    } finally {
      setPassingSeat(false);
    }
  };

  // 1-Tap Zero-Cost Web Push Alerts Handler
  const handleSubscribeWebPush = async () => {
    if (typeof window === 'undefined' || !('serviceWorker' in navigator) || !('PushManager' in window)) {
      setPushStatusMsg('Browser Web Push Is Unavailable On This Device. Use SMS Alerts Above.');
      return;
    }
    setPushSubscribing(true);
    setPushStatusMsg('');
    try {
      if (typeof Notification !== 'undefined' && Notification.permission === 'denied') {
        setPushStatusMsg('Notifications Are Muted In Browser Settings. Enable Notifications To Subscribe.');
        return;
      }
      const keyRes = await fetch('/api/push/vapid-public-key');
      const keyBody = await keyRes.json().catch(() => ({}));
      if (!keyRes.ok || !keyBody?.key) {
        setPushStatusMsg('Live Pocket Clock Sync Is Active. Web Push Alerts Will Activate Once Configured.');
        return;
      }
      const reg =
        (await navigator.serviceWorker.getRegistration()) ||
        (await Promise.race([
          navigator.serviceWorker.ready,
          new Promise((_, reject) => setTimeout(() => reject(new Error('sw_timeout')), 3000)),
        ]));
      if (!reg || !reg.pushManager) {
        setPushStatusMsg('Service Worker Ready Pending: Keep This Pocket Tab Open For Real-Time Clock Sync.');
        return;
      }
      const subscription = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(keyBody.key),
      });
      const subJson = subscription.toJSON ? subscription.toJSON() : subscription;
      const saveRes = await fetch('/api/growth/table-scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'subscribe_push',
          tableCode: activeCode,
          subscription: subJson,
          leadId: checkInDone?.leadId || checkInDone?.lead_id || undefined,
          captureToken: checkInDone?.captureToken || undefined,
          playerPassCode: checkInDone?.playerPassCode || undefined,
        }),
      });
      if (saveRes.ok) {
        setPushStatusMsg('1-Tap Web Push Blind & Waitlist Alerts Activated!');
      } else {
        setPushStatusMsg('Pocket Clock Realtime Alerts Active In Browser.');
      }
    } catch {
      setPushStatusMsg('Pocket Clock Realtime Sync Active. Check Browser Notification Permissions For Push.');
    } finally {
      setPushSubscribing(false);
    }
  };

  // Wireless Mobile Host Remote Control Dispatcher
  const sendHostRemoteCommand = async (overrides = {}, statusLabel = 'Synced To Big-Screen TV & Phones') => {
    if (!hostToken || !activeCode) return;
    const nowIso = new Date().toISOString();
    const nextPaused = overrides.isPaused !== undefined ? overrides.isPaused : clockPaused;
    const nextLevel = overrides.currentLevel !== undefined ? overrides.currentLevel : clockLevelNum;
    const nextSecs = overrides.remainingSeconds !== undefined ? overrides.remainingSeconds : clockSecondsLeft;
    const nextMode = overrides.gameMode || gameMode;
    const nextRebuys = overrides.rebuysCount !== undefined ? overrides.rebuysCount : rebuysCount;
    const nextBounties = overrides.bountiesCount !== undefined ? overrides.bountiesCount : bountiesCount;
    const nextRemaining =
      overrides.playersRemaining !== undefined ? overrides.playersRemaining : playersRemaining;
    const nextSeats = overrides.seatAssignments !== undefined ? overrides.seatAssignments : seatAssignments;

    setLiveClockActive(true);
    setClockPaused(nextPaused);
    setClockLevelNum(nextLevel);
    setClockSecondsLeft(nextSecs);
    setGameMode(nextMode);
    setRebuysCount(nextRebuys);
    setBountiesCount(nextBounties);
    setPlayersRemaining(nextRemaining);
    if (Array.isArray(nextSeats)) setSeatAssignments(nextSeats);

    const payload = {
      captureToken: hostToken,
      tableCode: activeCode,
      eventTitle: table?.title || 'Live Poker Night',
      currentLevel: nextLevel,
      current_level: nextLevel,
      remainingSeconds: nextSecs,
      remaining_seconds: nextSecs,
      isPaused: nextPaused,
      is_paused: nextPaused,
      levelStartedAt: nextPaused ? null : nowIso,
      level_started_at: nextPaused ? null : nowIso,
      gameMode: nextMode,
      game_mode: nextMode,
      cashStakes,
      cash_stakes: cashStakes,
      cashStakesLabel: cashStakes,
      cash_stakes_label: cashStakes,
      bombPotIntervalMinutes,
      bomb_pot_interval_minutes: bombPotIntervalMinutes,
      rebuysCount: nextRebuys,
      rebuys_count: nextRebuys,
      bountiesCount: nextBounties,
      bounties_count: nextBounties,
      playersRemaining: nextRemaining,
      players_remaining: nextRemaining,
      seatAssignments: nextSeats,
      seat_assignments: nextSeats,
      blindStructure: blindLevels,
      blind_structure: blindLevels,
      ...overrides,
    };

    try {
      if (realtimeChannelRef.current) {
        const broadcastCopy = { ...payload };
        delete broadcastCopy.captureToken;
        void Promise.resolve(
          realtimeChannelRef.current.send({
            type: 'broadcast',
            event: 'clock_state',
            payload: broadcastCopy,
          })
        ).catch(() => {});
      }
    } catch {
      /* ignore */
    }

    try {
      const res = await fetch('/api/growth/clock-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.ok) {
        if (body.clock) applyIncomingClockState(body.clock);
        setHostRemoteStatus(statusLabel);
      } else {
        setHostRemoteStatus(body.error || 'Broadcast Sent Locally (Verify Host Token For Cloud Sync)');
      }
    } catch {
      setHostRemoteStatus('Broadcast Sent Locally (Offline Basement Mode)');
    }
  };

  const handleHostEliminatePlayer = () => {
    const nextRem = Math.max(1, (playersRemaining || Number(table?.checkedInPlayers || 9)) - 1);
    let nextSeats = seatAssignments;
    if (seatAssignments.length > 1) {
      const victim = seatAssignments[seatAssignments.length - 1];
      const balanced = assignAndBalanceMultiTableSeats({
        existingAssignments: seatAssignments,
        bustedPlayerKeys: [victim.playerKey],
        maxPerTable: 9,
      });
      nextSeats = balanced.assignments;
      setTableBalanceMoves(balanced.moves || []);
    }
    void sendHostRemoteCommand(
      {
        action: 'eliminate_player',
        playersRemaining: nextRem,
        seatAssignments: nextSeats,
      },
      `Player Eliminated (${nextRem} Remaining) - Tables Balanced`
    );
  };

  const handleHostSavePodium = (e) => {
    e.preventDefault();
    if (!podiumFirst.trim()) return;
    const winners = [
      { place: 1, name: podiumFirst.trim() },
      ...(podiumSecond.trim() ? [{ place: 2, name: podiumSecond.trim() }] : []),
      ...(podiumThird.trim() ? [{ place: 3, name: podiumThird.trim() }] : []),
    ];
    setPodiumWinners(winners);
    void sendHostRemoteCommand(
      {
        action: 'record_podium',
        isPaused: true,
        podiumWinners: winners,
        podium_winners: winners,
        recordLeaguePoints: true,
        totalEntrants: Math.max(winners.length, Number(table?.checkedInPlayers || playersRemaining || 9)),
      },
      'Podium Crowned & Season League Points Recorded!'
    );
  };

  const checkedInCount = Number(table?.checkedInPlayers || 0);
  const maxSeats = Number(table?.maxSeats || 9);
  const seatsLeftCount = Math.max(0, maxSeats - checkedInCount);
  const isWaitlistActive = checkedInCount >= maxSeats;

  const inviteLinks = useMemo(
    () =>
      buildGroupChatInviteLinks({
        tableCode: activeCode || 'HG-LIVE01',
        title: table?.title || 'Live Poker Table',
        seatsTaken: checkedInCount,
        maxSeats,
        inboundSmsNumber: table?.inboundSmsNumber || '',
      }),
    [activeCode, table?.title, table?.inboundSmsNumber, checkedInCount, maxSeats]
  );

  // Viral 2-Invite OS Share & Reward Pack
  const rewardPack = useMemo(
    () =>
      buildViralUnlockRewardPack({
        tableCode: activeCode,
        hostName: table?.hostName || 'Poker Night',
        gameFormat: preferredGame,
      }),
    [activeCode, table?.hostName, preferredGame]
  );

  const handleViralInviteShare = async () => {
    const nextInvites = inviteCount + 1;
    setInviteCount(nextInvites);
    if (nextInvites >= 2) {
      setShowRewardPack(true);
    }
    const shareData = {
      title: `${table?.title || 'Poker Night'} (${seatsLeftCount} Of ${maxSeats} Seats Left)`,
      text: inviteLinks.shareCopy,
      url: inviteLinks.scanUrl,
    };
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share(shareData);
        setShareFeedback('Invite Sent! Invite 1 More Player To Unlock The Full Table Pack.');
      } else if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(inviteLinks.shareCopy);
        setShareFeedback('Table Invite Link Copied To Clipboard!');
      }
    } catch {
      /* user dismissed native sheet */
    }
    const tokenToCredit = checkInDone?.captureToken || hostToken;
    if (tokenToCredit) {
      fetch('/api/growth/capture', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'record_invite',
          captureToken: tokenToCredit,
          invitedCount: 1,
        }),
      }).catch(() => {});
    }
  };

  // Final-Table ICM & Chip-Chop Calculation
  const chopSolution = useMemo(() => {
    try {
      const stacks = chopStacks.slice(0, chopPlayerCount).map((n) => Math.max(1, Number(n) || 1000));
      const payouts = chopPayouts.slice(0, chopPlayerCount).map((n) => Math.max(0, Number(n) || 0));
      return solveChop({
        stacks,
        payouts,
        save: Math.max(0, Number(chopSaveAmount) || 0),
      });
    } catch {
      return null;
    }
  }, [chopStacks, chopPayouts, chopPlayerCount, chopSaveAmount]);

  const activeBlindSpec = blindLevels[Math.max(0, clockLevelNum - 1)] || blindLevels[0] || {
    level: clockLevelNum,
    smallBlind: 25,
    bigBlind: 50,
    ante: 0,
    minutes: 20,
  };
  const nextBlindSpec = blindLevels[clockLevelNum] || null;
  const visibleLevels = showAllLevels ? blindLevels : blindLevels.slice(0, 5);

  const ogTitle = `${table?.title || 'Live Poker Night'} - ${
    seatsLeftCount > 0 ? `${seatsLeftCount} Of ${maxSeats} Seats Left` : 'Waitlist Open'
  } | Smarter.Poker`;
  const ogDescription = `${checkedInCount} Of ${maxSeats} Seats Claimed (${seatsLeftCount} Of ${maxSeats} Seats Left). Claim Your Seat, View Table & Seat Assignment, And Open Live Pocket Blind Clock.`;
  const ogImageUrl = `https://smarter.poker/api/og/table-invite?code=${encodeURIComponent(activeCode)}&title=${encodeURIComponent(
    table?.title || 'Live Poker Night'
  )}&taken=${checkedInCount}&max=${maxSeats}`;

  const poweredByHref = useMemo(
    () =>
      buildPoweredByOrganizerUrl({
        surface: 'table_scan',
        vertical: table?.vertical || 'home_games',
        code: activeCode,
      }),
    [table?.vertical, activeCode]
  );

  return (
    <>

      <div
        style={{
          minHeight: '100vh',
          background:
            'radial-gradient(circle at top center, rgba(56, 189, 248, 0.16), transparent 48%), #070b14',
          color: '#f8fafc',
          fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif",
          padding: '16px 14px 56px',
        }}
      >
        <div style={{ maxWidth: '580px', margin: '0 auto' }}>
          <header
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '10px',
              marginBottom: '16px',
              flexWrap: 'wrap',
            }}
          >
            <Link
              href="/start/hub"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '8px',
                minHeight: '46px',
                color: '#ffffff',
                textDecoration: 'none',
                fontWeight: 900,
                fontSize: '16px',
              }}
            >
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  width: '32px',
                  height: '32px',
                  borderRadius: '9px',
                  background: 'linear-gradient(135deg, #38bdf8, #00d4ff)',
                  color: '#070b14',
                  fontWeight: 900,
                  fontSize: '14px',
                }}
              >
                SP
              </span>
              <span>Smarter.Poker</span>
            </Link>

            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Link
                href={`/tv/${encodeURIComponent(activeCode)}`}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  minHeight: '34px',
                  padding: '0 10px',
                  borderRadius: '8px',
                  border: '1px solid rgba(56, 189, 248, 0.4)',
                  background: 'rgba(56, 189, 248, 0.12)',
                  color: '#38bdf8',
                  textDecoration: 'none',
                  fontSize: '12px',
                  fontWeight: 800,
                }}
              >
                4K TV View
              </Link>

              <div
                role="group"
                aria-label="Select Language"
                style={{
                  display: 'inline-flex',
                  borderRadius: '10px',
                  border: '1px solid rgba(255, 255, 255, 0.16)',
                  background: '#111827',
                  padding: '2px',
                  gap: '3px',
                }}
              >
                {LANG_OPTIONS.map((opt) => {
                  const active = lang === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => selectLanguage(opt.code)}
                      style={{
                        minHeight: '34px',
                        padding: '0 9px',
                        borderRadius: '8px',
                        border: 'none',
                        background: active ? '#00d4ff' : 'transparent',
                        color: active ? '#070b14' : '#cbd5e1',
                        fontSize: '12.5px',
                        fontWeight: 800,
                        cursor: 'pointer',
                      }}
                    >
                      {opt.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </header>

          {/* RAINOUT RESCUE ONLINE TABLE BANNER WHEN ACTIVE */}
          {sanitizeClientRescueUrl(clubArenaRescueUrl) && (
            <section
              data-testid="rainout-rescue-player-banner"
              style={{
                background: '#0c192e',
                border: '2px solid #38bdf8',
                borderRadius: '16px',
                padding: '16px',
                marginBottom: '14px',
              }}
            >
              <div style={{ fontSize: '12px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
                LIVE HOST RAINOUT RESCUE BROADCAST
              </div>
              <div style={{ fontSize: '16px', fontWeight: 900, color: '#f8fafc', marginTop: '4px', marginBottom: '10px' }}>
                {"Tonight's Table Moved Online - Take Your Seat In Club Arena"}
              </div>
              <a
                href={sanitizeClientRescueUrl(clubArenaRescueUrl)}
                data-testid="rainout-rescue-take-seat-btn"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '46px',
                  borderRadius: '12px',
                  background: '#38bdf8',
                  color: '#060d1a',
                  textDecoration: 'none',
                  fontWeight: 900,
                  fontSize: '14.5px',
                }}
              >
                Take Your Seat In Club Arena
              </a>
            </section>
          )}

          {/* PODIUM WINNERS BANNER WHEN CROWNED */}
          {podiumWinners.length > 0 && (
            <section
              style={{
                background: 'rgba(56, 189, 248, 0.14)',
                border: '2px solid #38bdf8',
                borderRadius: '16px',
                padding: '16px',
                marginBottom: '14px',
                textAlign: 'center',
              }}
            >
              <div style={{ fontSize: '12px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
                OFFICIAL TOURNAMENT PODIUM RESULTS
              </div>
              <div style={{ display: 'grid', gap: '6px', marginTop: '8px' }}>
                {podiumWinners.map((w, idx) => (
                  <div key={idx} style={{ fontSize: '15px', fontWeight: 800, color: '#ffffff' }}>
                    {`#${w.place || idx + 1}: ${w.name || 'Winner'}`}
                  </div>
                ))}
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '8px', marginTop: '10px' }}>
                <Link
                  href={`/league/${encodeURIComponent(activeCode)}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '40px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    background: '#38bdf8',
                    color: '#060d1a',
                    textDecoration: 'none',
                    fontWeight: 900,
                    fontSize: '13px',
                  }}
                >
                  View Updated Season League Leaderboard
                </Link>

                <button
                  type="button"
                  onClick={() => {
                    const bragShareUrl = `https://smarter.poker/table-scan/${encodeURIComponent(activeCode)}?src=brag_card`;
                    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
                      navigator.clipboard
                        .writeText(bragShareUrl)
                        .then(() => {
                          setCopiedBragShare(true);
                          window.setTimeout(() => setCopiedBragShare(false), 2400);
                        })
                        .catch(() => {});
                    }
                  }}
                  style={{
                    minHeight: '40px',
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
                  {copiedBragShare ? 'Copied Brag Card Link' : 'Share Winner Brag Card'}
                </button>

                <Link
                  href={`/recap/${encodeURIComponent(activeCode)}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '40px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    border: '1px solid rgba(56, 189, 248, 0.5)',
                    background: '#081121',
                    color: '#38bdf8',
                    textDecoration: 'none',
                    fontWeight: 900,
                    fontSize: '13px',
                  }}
                >
                  Open Session Recap
                </Link>

                <Link
                  href={`/auth/signup?table=${encodeURIComponent(activeCode)}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '40px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    background: '#081121',
                    color: '#38bdf8',
                    textDecoration: 'none',
                    fontWeight: 800,
                    fontSize: '13px',
                  }}
                >
                  Save Podium Stats To Free Account
                </Link>
              </div>
            </section>
          )}

          {/* LIVE TABLE HEADER + SEAT AVAILABILITY */}
          <section
            style={{
              background: '#111827',
              border: '1px solid rgba(56, 189, 248, 0.35)',
              borderRadius: '18px',
              padding: '18px',
              marginBottom: '14px',
            }}
          >
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '8px',
                marginBottom: '8px',
              }}
            >
              <span
                style={{
                  padding: '4px 10px',
                  borderRadius: '8px',
                  background: 'rgba(56, 189, 248, 0.18)',
                  color: '#5cc8fb',
                  fontSize: '12px',
                  fontWeight: 800,
                }}
              >
                {activeCode ? `TABLE ${activeCode}` : 'LIVE TABLE QR'}
              </span>

              <span
                style={{
                  padding: '4px 10px',
                  borderRadius: '999px',
                  background: isWaitlistActive ? 'rgba(0, 212, 255, 0.16)' : 'rgba(244, 248, 255, 0.16)',
                  color: isWaitlistActive ? '#38bdf8' : '#f4f8ff',
                  fontSize: '12px',
                  fontWeight: 800,
                }}
              >
                {isWaitlistActive
                  ? 'Waitlist Active'
                  : `${seatsLeftCount} Of ${maxSeats} Seats Left`}
              </span>
            </div>

            <h1 style={{ margin: '0 0 6px', fontSize: '22px', lineHeight: 1.22, fontWeight: 900 }}>
              {loading && !table
                ? tr('Loading Live Table Structure...', 'Conectando Con La Mesa...', 'Conectando Com A Mesa...')
                : table?.title || 'Live Pocket Blind Clock & Seat Check-In'}
            </h1>

            <div style={{ fontSize: '13.5px', color: '#cbd5e1' }}>
              {table?.hostName || 'Smarter.Poker Live Table'}
              {table?.city ? ` | ${[table.city, table.state].filter(Boolean).join(', ')}` : ''}
            </div>

            {table?.cobrandVendorName && (
              <div
                style={{
                  display: 'inline-block',
                  marginTop: '8px',
                  padding: '4px 10px',
                  borderRadius: '8px',
                  background: 'rgba(0, 212, 255, 0.14)',
                  border: '1px solid rgba(0, 212, 255, 0.35)',
                  color: '#38bdf8',
                  fontSize: '12px',
                  fontWeight: 800,
                }}
              >
                {`Powered By ${table.cobrandVendorName} x Smarter.Poker`}
              </div>
            )}
          </section>

          {/* LIVE SYNCHRONIZED POCKET BLIND / BOMB-POT CLOCK */}
          <section
            style={{
              background: 'linear-gradient(160deg, #0b1324 0%, #111827 100%)',
              border: '2px solid rgba(0, 212, 255, 0.42)',
              borderRadius: '18px',
              padding: '18px',
              marginBottom: '16px',
              textAlign: 'center',
            }}
          >
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                fontSize: '12px',
                fontWeight: 800,
                color: '#38bdf8',
                textTransform: 'uppercase',
              }}
            >
              <span>
                {gameMode === 'cash'
                  ? `Cash Game & ${bombPotIntervalMinutes}m Bomb-Pot Clock`
                  : 'Synchronized Pocket Blind Clock'}
              </span>
              <span style={{ color: clockPaused ? '#94a3b8' : '#5cc8fb' }}>
                {clockPaused ? 'Clock Paused / Ready' : 'Live Sync Running'}
              </span>
            </div>

            <div
              style={{
                fontSize: '52px',
                fontWeight: 900,
                fontVariantNumeric: 'tabular-nums',
                color: clockPaused ? '#ffffff' : '#5cc8fb',
                margin: '6px 0 2px',
              }}
            >
              {formatClock(clockSecondsLeft)}
            </div>

            <div style={{ fontSize: '22px', fontWeight: 900, color: '#38bdf8' }}>
              {gameMode === 'cash'
                ? `${cashStakes} (Bomb Pot Timer)`
                : `Level ${activeBlindSpec.level}: ${Number(activeBlindSpec.smallBlind || 25).toLocaleString()} / ${Number(activeBlindSpec.bigBlind || 50).toLocaleString()}${
                    activeBlindSpec.ante ? ` (Ante ${Number(activeBlindSpec.ante).toLocaleString()})` : ''
                  }`}
            </div>

            {gameMode !== 'cash' && nextBlindSpec && (
              <div style={{ fontSize: '13px', color: '#cbd5e1', marginTop: '4px' }}>
                {`Next Level ${nextBlindSpec.level}: ${Number(nextBlindSpec.smallBlind).toLocaleString()} / ${Number(nextBlindSpec.bigBlind).toLocaleString()}`}
              </div>
            )}

            <div
              style={{
                display: 'flex',
                justifyContent: 'center',
                alignItems: 'center',
                flexWrap: 'wrap',
                gap: '14px',
                marginTop: '10px',
                paddingTop: '10px',
                borderTop: '1px solid rgba(255, 255, 255, 0.08)',
                fontSize: '12px',
                color: '#cbd5e1',
                fontWeight: 700,
              }}
            >
              <span>{`Players Active: ${playersRemaining}`}</span>
              <span>{`Rebuys: ${rebuysCount}`}</span>
              {addonCount > 0 ? <span>{`Add-Ons: ${addonCount}`}</span> : null}
              <span>{`KO Bounties: ${bountiesCount}`}</span>
              {wakeLockSupported ? (
                <button
                  type="button"
                  onClick={() => void handleTogglePocketWakeLock()}
                  style={{
                    minHeight: '32px',
                    padding: '0 10px',
                    borderRadius: '8px',
                    border: wakeLockActive
                      ? '1px solid #f4f8ff'
                      : '1px solid rgba(56, 189, 248, 0.35)',
                    background: wakeLockActive ? 'rgba(56, 189, 248, 0.18)' : '#060d1a',
                    color: wakeLockActive ? '#f4f8ff' : '#38bdf8',
                    fontSize: '11.5px',
                    fontWeight: 800,
                    cursor: 'pointer',
                  }}
                >
                  {wakeLockActive ? 'Screen Wake Lock: Active' : 'Keep Screen Awake'}
                </button>
              ) : null}
            </div>
          </section>

          {/* DEDICATED 24-HOUR SEAT ROLL-CALL BANNER */}
          {rollCallTarget ? (
            <section
              aria-label="24-Hour Seat Roll-Call Confirmation"
              data-testid="table-scan-rollcall-banner"
              style={{
                background: '#0c192e',
                border:
                  rollCallTarget === 'OUT'
                    ? '2px solid #38bdf8'
                    : '2px solid #f4f8ff',
                borderRadius: '18px',
                padding: '18px',
                marginBottom: '16px',
                display: 'grid',
                gap: '12px',
              }}
            >
              <div>
                <div
                  style={{
                    fontSize: '11.5px',
                    fontWeight: 900,
                    color: rollCallTarget === 'OUT' ? '#38bdf8' : '#f4f8ff',
                    textTransform: 'uppercase',
                  }}
                >
                  24-Hour Seat Roll-Call Confirmation
                </div>
                <h2 style={{ margin: '4px 0 4px', fontSize: '19px', fontWeight: 900, color: '#f8fafc' }}>
                  {rollCallNotice ||
                    (rollCallTarget === 'OUT'
                      ? 'Confirm Seat Release So Next Waitlisted Player Can Join'
                      : 'Confirm Your Reserved Seat For Upcoming Game Night')}
                </h2>
                <p style={{ margin: 0, fontSize: '13px', color: '#cbd5e1', lineHeight: 1.45 }}>
                  {activeRsvpToken || checkInDone?.captureToken
                    ? 'Tap Below In One Click To Confirm Or Release Your Table Seat Immediately.'
                    : 'Enter Your Registered Email Or Mobile Number Below To Confirm Your Seat Or Release It To The Waitlist.'}
                </p>
              </div>

              {rollCallNotice ? (
                <div
                  role="status"
                  style={{
                    padding: '10px 12px',
                    borderRadius: '10px',
                    background: 'rgba(56, 189, 248, 0.18)',
                    border: '1px solid #38bdf8',
                    color: '#38bdf8',
                    fontSize: '13.5px',
                    fontWeight: 900,
                    textAlign: 'center',
                  }}
                >
                  {rollCallNotice}
                </div>
              ) : null}

              {rollCallError ? (
                <div
                  role="alert"
                  style={{
                    padding: '10px 12px',
                    borderRadius: '10px',
                    background: 'rgba(239, 68, 68, 0.14)',
                    border: '1px solid #ef4444',
                    color: '#fca5a5',
                    fontSize: '13px',
                    fontWeight: 700,
                  }}
                >
                  {rollCallError}
                </div>
              ) : null}

              {!activeRsvpToken && !checkInDone?.captureToken ? (
                <div>
                  <label
                    htmlFor="ts-rollcall-contact"
                    style={{
                      display: 'block',
                      fontSize: '12.5px',
                      fontWeight: 700,
                      color: '#cbd5e1',
                      marginBottom: '5px',
                    }}
                  >
                    Registered Email Address Or Mobile Number
                  </label>
                  <input
                    id="ts-rollcall-contact"
                    type="text"
                    value={rollCallContact}
                    onChange={(e) => setRollCallContact(e.target.value)}
                    placeholder="(555) 234-5678 Or Registered Email"
                    style={{
                      width: '100%',
                      minHeight: '46px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.42)',
                      background: '#060d1a',
                      color: '#f8fafc',
                      padding: '0 14px',
                      fontSize: '16px',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
              ) : null}

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(185px, 1fr))', gap: '10px' }}>
                <button
                  type="button"
                  disabled={rollCallBusy}
                  onClick={() => void submitRollCallRsvp('IN')}
                  style={{
                    minHeight: '46px',
                    borderRadius: '12px',
                    border: 'none',
                    background: '#38bdf8',
                    color: '#060d1a',
                    fontWeight: 900,
                    fontSize: '14px',
                    cursor: rollCallBusy ? 'wait' : 'pointer',
                  }}
                >
                  {rollCallBusy && rollCallTarget === 'IN' ? 'Confirming Seat...' : 'Confirm My Seat'}
                </button>

                <button
                  type="button"
                  disabled={rollCallBusy}
                  onClick={() => void submitRollCallRsvp('OUT')}
                  style={{
                    minHeight: '46px',
                    borderRadius: '12px',
                    border: '1px solid rgba(56, 189, 248, 0.5)',
                    background: '#1d4ed8',
                    color: '#f8fafc',
                    fontWeight: 900,
                    fontSize: '14px',
                    cursor: rollCallBusy ? 'wait' : 'pointer',
                  }}
                >
                  {rollCallBusy && rollCallTarget === 'OUT'
                    ? 'Releasing Seat...'
                    : 'Release My Seat To Waitlist'}
                </button>
              </div>
            </section>
          ) : null}

          {/* 1-TAP MOBILE PLAYER CHECK-IN + ASSIGNED TABLE/SEAT CARD + PUSH ALERTS */}
          <section
            style={{
              background: '#111827',
              border: '2px solid rgba(56, 189, 248, 0.5)',
              borderRadius: '20px',
              padding: '20px 18px',
              marginBottom: '18px',
              boxShadow: '0 20px 50px rgba(0, 0, 0, 0.5)',
            }}
          >
            {queuedOfflineNotice && (
              <div
                role="status"
                style={{
                  background: 'rgba(0, 212, 255, 0.14)',
                  border: '1px solid #00d4ff',
                  color: '#e2e8f0',
                  padding: '12px 14px',
                  borderRadius: '12px',
                  fontSize: '13px',
                  fontWeight: 700,
                  marginBottom: '14px',
                }}
              >
                {queuedOfflineNotice}
              </div>
            )}

            {checkInDone ? (
              <div>
                <div
                  style={{
                    display: 'inline-block',
                    padding: '4px 10px',
                    borderRadius: '8px',
                    background: 'rgba(56, 189, 248, 0.2)',
                    color: '#5cc8fb',
                    fontSize: '12px',
                    fontWeight: 800,
                    marginBottom: '8px',
                  }}
                >
                  {`SEAT CHECK-IN CONFIRMED | PASS ${checkInDone.playerPassCode || activeCode}`}
                </div>

                {/* PROMINENT ASSIGNED TABLE # - SEAT # CARD */}
                {myAssignedSeat && rsvpState === 'IN' && (
                  <div
                    style={{
                      background: 'linear-gradient(135deg, rgba(56, 189, 248, 0.18), rgba(56, 189, 248, 0.16))',
                      border: '2px solid #5cc8fb',
                      borderRadius: '16px',
                      padding: '14px 16px',
                      marginBottom: '14px',
                      textAlign: 'center',
                    }}
                  >
                    <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
                      Official Balanced Floor Assignment
                    </div>
                    <div style={{ fontSize: '28px', fontWeight: 900, color: '#ffffff', marginTop: '4px' }}>
                      {`Table #${myAssignedSeat.tableNumber} - Seat #${myAssignedSeat.seatNumber}`}
                    </div>
                    <div style={{ fontSize: '12.5px', color: '#cbd5e1', marginTop: '2px' }}>
                      Updates Automatically When Tables Break Or Re-Balance
                    </div>
                  </div>
                )}

                <h2 style={{ margin: '0 0 8px', fontSize: '20px', fontWeight: 900 }}>
                  {rsvpState === 'IN'
                    ? 'Your Seat Status Is Confirmed (IN)'
                    : 'Your Seat Is Released To Next On Waitlist (OUT)'}
                </h2>

                {/* IN / OUT SEAT RSVP TOGGLE */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px', margin: '12px 0 14px' }}>
                  <button
                    type="button"
                    disabled={rsvpUpdating}
                    onClick={() => handleRsvpToggle('IN')}
                    style={{
                      minHeight: '46px',
                      borderRadius: '12px',
                      border: rsvpState === 'IN' ? '2px solid #38bdf8' : '1px solid rgba(255, 255, 255, 0.16)',
                      background: rsvpState === 'IN' ? 'rgba(56, 189, 248, 0.2)' : '#070b14',
                      color: rsvpState === 'IN' ? '#5cc8fb' : '#cbd5e1',
                      fontWeight: 900,
                      fontSize: '14.5px',
                      cursor: 'pointer',
                    }}
                  >
                    {"I'm IN (Hold Seat)"}
                  </button>

                  <button
                    type="button"
                    disabled={rsvpUpdating}
                    onClick={() => handleRsvpToggle('OUT')}
                    style={{
                      minHeight: '46px',
                      borderRadius: '12px',
                      border: rsvpState === 'OUT' ? '2px solid #38bdf8' : '1px solid rgba(148, 184, 224, 0.28)',
                      background: rsvpState === 'OUT' ? '#0c192e' : '#060d1a',
                      color: rsvpState === 'OUT' ? '#38bdf8' : '#cbd5e1',
                      fontWeight: 900,
                      fontSize: '14.5px',
                      cursor: 'pointer',
                    }}
                  >
                    {"I'm OUT (Release Seat)"}
                  </button>
                </div>

                {/* 1-TAP WAITLIST "PASS MY SEAT" BUTTON */}
                {rsvpState === 'IN' ? (
                  <div style={{ marginBottom: '12px' }}>
                    <button
                      type="button"
                      disabled={passingSeat}
                      onClick={() => void handlePassMySeat()}
                      data-testid="pass-my-seat-btn"
                      style={{
                        width: '100%',
                        minHeight: '48px',
                        borderRadius: '12px',
                        border: '1px solid rgba(56, 189, 248, 0.5)',
                        background: '#1d4ed8',
                        color: '#f8fafc',
                        fontWeight: 900,
                        fontSize: '13.5px',
                        padding: '0 14px',
                        cursor: passingSeat ? 'wait' : 'pointer',
                      }}
                    >
                      {passingSeat
                        ? 'Passing Your Seat To Waitlist...'
                        : "Can't Make It? Pass My Seat To Next Waitlisted Player"}
                    </button>
                  </div>
                ) : null}

                {passSeatNotice ? (
                  <div
                    role="status"
                    style={{
                      marginBottom: '12px',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      background: 'rgba(56, 189, 248, 0.16)',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      color: '#38bdf8',
                      fontSize: '12.5px',
                      fontWeight: 800,
                      textAlign: 'center',
                    }}
                  >
                    {passSeatNotice}
                  </div>
                ) : null}

                {/* DELIVERABLE #23: 1-TAP .VCF TABLE VIP CONTACT CARD SAVER + HOME SCREEN HELPER */}
                <div
                  style={{
                    marginBottom: '12px',
                    display: 'grid',
                    gap: '8px',
                  }}
                >
                  <a
                    href={`/api/calendar/charity-event.ics?format=vcf&code=${encodeURIComponent(activeCode)}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '46px',
                      borderRadius: '12px',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: '#1d4ed8',
                      color: '#f8fafc',
                      textDecoration: 'none',
                      fontWeight: 900,
                      fontSize: '13.5px',
                      padding: '0 14px',
                      textAlign: 'center',
                    }}
                  >
                    {'Save Table VIP Contact Card (.vcf)'}
                  </a>
                  <a
                    href={`/api/calendar/charity-event.ics?code=${encodeURIComponent(activeCode)}&recurrence=weekly`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '46px',
                      borderRadius: '12px',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: '#081121',
                      color: '#38bdf8',
                      textDecoration: 'none',
                      fontWeight: 900,
                      fontSize: '13.5px',
                      padding: '0 14px',
                      textAlign: 'center',
                    }}
                  >
                    {'Add Game Night To Calendar (.ics)'}
                  </a>
                  <div
                    style={{
                      background: '#081121',
                      border: '1px solid rgba(148, 184, 224, 0.25)',
                      borderRadius: '10px',
                      padding: '8px 12px',
                      fontSize: '12px',
                      color: '#cbd5e1',
                      lineHeight: 1.45,
                    }}
                  >
                    <strong style={{ color: '#38bdf8' }}>Add Pocket Clock To Home Screen:</strong> Tap Share In Safari Or Menu In Chrome And Choose Add To Home Screen For 1-Tap Synchronized Blind Access All Night.
                  </div>
                </div>

                {/* 1-TAP ZERO-COST WEB PUSH ALERTS */}
                <div style={{ marginBottom: '12px' }}>
                  <button
                    type="button"
                    disabled={pushSubscribing}
                    onClick={handleSubscribeWebPush}
                    style={{
                      width: '100%',
                      minHeight: '46px',
                      borderRadius: '12px',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: 'rgba(56, 189, 248, 0.14)',
                      color: '#38bdf8',
                      fontWeight: 900,
                      fontSize: '13.5px',
                      cursor: pushSubscribing ? 'wait' : 'pointer',
                    }}
                  >
                    {pushSubscribing
                      ? 'Activating Browser Push Alerts...'
                      : 'Enable 1-Tap Web Push Blind & Seat Alerts'}
                  </button>
                  {pushStatusMsg && (
                    <div style={{ fontSize: '12.5px', color: '#5cc8fb', fontWeight: 700, marginTop: '6px', textAlign: 'center' }}>
                      {pushStatusMsg}
                    </div>
                  )}
                </div>

                <div style={{ display: 'grid', gap: '10px' }}>
                  {(() => {
                    const targetHref =
                      checkInDone.playOnlineUrl || `/start/play-online?ref=lf_qr_${encodeURIComponent(activeCode)}`;
                    return isClubArenaHref(targetHref) ? (
                      <a
                        href={targetHref}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minHeight: '46px',
                          borderRadius: '12px',
                          background: 'linear-gradient(135deg, #0284c7, #5cc8fb)',
                          color: '#070b14',
                          textDecoration: 'none',
                          fontWeight: 900,
                          fontSize: '14.5px',
                        }}
                      >
                        Take 3-Hand EV Spot Quiz + Freeroll Pass
                      </a>
                    ) : (
                      <Link
                        href={targetHref}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          minHeight: '46px',
                          borderRadius: '12px',
                          background: 'linear-gradient(135deg, #0284c7, #5cc8fb)',
                          color: '#070b14',
                          textDecoration: 'none',
                          fontWeight: 900,
                          fontSize: '14.5px',
                        }}
                      >
                        Take 3-Hand EV Spot Quiz + Freeroll Pass
                      </Link>
                    );
                  })()}

                  <a
                    href={`/api/og/podium-card?mode=vip_pass&code=${encodeURIComponent(activeCode)}&title=${encodeURIComponent(table?.title || 'Live Poker Night')}&player=${encodeURIComponent(displayName.trim() || checkInDone?.displayName || 'VIP Player')}&verified=${isAuthenticated ? '1' : '0'}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-testid="table-scan-vip-pass-link"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '46px',
                      borderRadius: '12px',
                      border: '1px solid rgba(56, 189, 248, 0.48)',
                      background: '#081121',
                      color: '#38bdf8',
                      textDecoration: 'none',
                      fontWeight: 900,
                      fontSize: '14px',
                    }}
                  >
                    Download My VIP Table Pass
                  </a>

                  <Link
                    href={`/auth/signup?table=${encodeURIComponent(activeCode)}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '46px',
                      borderRadius: '12px',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: '#1d4ed8',
                      color: '#f8fafc',
                      textDecoration: 'none',
                      fontWeight: 900,
                      fontSize: '14px',
                    }}
                  >
                    Claim Free Player Stats Account
                  </Link>

                  {table?.charitySlug && (
                    <Link
                      href={`/charity/${encodeURIComponent(table.charitySlug)}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        minHeight: '46px',
                        borderRadius: '12px',
                        border: '1px solid rgba(255, 255, 255, 0.16)',
                        background: '#070b14',
                        color: '#e2e8f0',
                        textDecoration: 'none',
                        fontWeight: 700,
                        fontSize: '14px',
                      }}
                    >
                      View Charity Event & Table Sponsors Page
                    </Link>
                  )}
                </div>
              </div>
            ) : (
              <form onSubmit={handleCheckIn}>
                <input
                  type="text"
                  name="website_url"
                  value={honeypot}
                  onChange={(e) => setHoneypot(e.target.value)}
                  tabIndex={-1}
                  autoComplete="off"
                  aria-hidden="true"
                  style={{ position: 'absolute', left: -9999, opacity: 0, height: 0, width: 0 }}
                />

                <h2 style={{ margin: '0 0 6px', fontSize: '20px', fontWeight: 900 }}>
                  {tr(
                    'Instant 1-Field Seat & Blind Alert Check-In',
                    'Check-In Rapido En 1 Campo',
                    'Check-In Rapido Em 1 Campo'
                  )}
                </h2>

                <p style={{ margin: '0 0 14px', fontSize: '13.5px', color: '#cbd5e1', lineHeight: 1.45 }}>
                  Enter Your Mobile Number Or Email Below To Receive Your Balanced Table & Seat Assignment, Or Tap 1.5-Second Scan-To-Text.
                </p>

                <GrowthFastUnlockBar
                  vertical="home_games"
                  roleType="table_player"
                  lang={lang}
                  captureEndpoint="/api/growth/table-scan"
                  buildExtraPayload={(u, geo) => ({
                    tableCode: activeCode,
                    displayName:
                      displayName.trim() ||
                      u?.user_metadata?.full_name ||
                      u?.user_metadata?.name ||
                      undefined,
                    city: table?.city || geo?.city || undefined,
                    preferredGame,
                  })}
                  onFastUnlocked={(body, seed) => {
                    if (seed?.email && !contactInput) setContactInput(seed.email);
                    if (seed?.displayName && !displayName) setDisplayName(seed.displayName);
                    const enriched = {
                      ...body,
                      displayName: seed?.displayName || displayName.trim() || body.displayName || undefined,
                      email: seed?.email || undefined,
                    };
                    setCheckInDone(enriched);
                    saveStoredGuestCheckIn(activeCode, enriched);
                    if (Array.isArray(body.seatAssignments)) {
                      setSeatAssignments(body.seatAssignments);
                    }
                    setRsvpState('IN');
                    setTable((prev) =>
                      prev ? { ...prev, checkedInPlayers: Number(prev.checkedInPlayers || 0) + 1 } : prev
                    );
                  }}
                />

                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
                    gap: '8px',
                    marginBottom: '12px',
                  }}
                >
                  <a
                    href={`/api/calendar/charity-event.ics?format=vcf&code=${encodeURIComponent(activeCode)}`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '44px',
                      borderRadius: '12px',
                      border: '1px solid rgba(148, 184, 224, 0.3)',
                      background: '#081121',
                      color: '#f8fafc',
                      textDecoration: 'none',
                      fontWeight: 800,
                      fontSize: '13px',
                      padding: '0 12px',
                      textAlign: 'center',
                    }}
                  >
                    {'Save Table VIP Contact Card (.vcf)'}
                  </a>
                  <a
                    href={`/api/calendar/charity-event.ics?code=${encodeURIComponent(activeCode)}&recurrence=weekly`}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '44px',
                      borderRadius: '12px',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      background: '#081121',
                      color: '#38bdf8',
                      textDecoration: 'none',
                      fontWeight: 800,
                      fontSize: '13px',
                      padding: '0 12px',
                      textAlign: 'center',
                    }}
                  >
                    {'Add Game Night To Calendar (.ics)'}
                  </a>
                  <div
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '44px',
                      borderRadius: '12px',
                      border: '1px solid rgba(56, 189, 248, 0.28)',
                      background: '#0c192e',
                      color: '#cbd5e1',
                      fontWeight: 700,
                      fontSize: '12px',
                      padding: '6px 10px',
                      textAlign: 'center',
                    }}
                  >
                    Add Pocket Clock To Home Screen Via Browser Share Menu
                  </div>
                </div>

                <a
                  href={inviteLinks.scanToTextHref}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: '46px',
                    borderRadius: '12px',
                    border: '1px solid rgba(0, 212, 255, 0.45)',
                    background: 'rgba(0, 212, 255, 0.14)',
                    color: '#38bdf8',
                    textDecoration: 'none',
                    fontWeight: 900,
                    fontSize: '14px',
                    marginBottom: '14px',
                  }}
                >
                  {`1-Tap Scan-To-Text SMS Check-In (JOIN ${activeCode || 'TABLE'})`}
                </a>

                {submitError && (
                  <div
                    role="alert"
                    style={{
                      background: 'rgba(248, 113, 113, 0.14)',
                      border: '1px solid #f87171',
                      color: '#f87171',
                      padding: '12px 14px',
                      borderRadius: '12px',
                      fontSize: '13.5px',
                      marginBottom: '14px',
                    }}
                  >
                    <div>{submitError}</div>
                    {emailSuggestion && (
                      <button
                        type="button"
                        onClick={() => {
                          setContactInput(emailSuggestion);
                          setEmailSuggestion('');
                          setSubmitError('');
                        }}
                        style={{
                          marginTop: '8px',
                          minHeight: '44px',
                          padding: '0 14px',
                          borderRadius: '10px',
                          border: '1px solid #5cc8fb',
                          background: 'rgba(56, 189, 248, 0.2)',
                          color: '#5cc8fb',
                          fontWeight: 800,
                          cursor: 'pointer',
                        }}
                      >
                        {`Did You Mean ${emailSuggestion}? Tap To Fix`}
                      </button>
                    )}
                  </div>
                )}

                <div style={{ display: 'grid', gap: '12px' }}>
                  <div>
                    <label
                      htmlFor="ts-contact"
                      style={{ display: 'block', fontSize: '13px', fontWeight: 700, color: '#e2e8f0', marginBottom: '5px' }}
                    >
                      Mobile Number Or Email Address
                    </label>
                    <input
                      id="ts-contact"
                      type="text"
                      required
                      value={contactInput}
                      onChange={(e) => setContactInput(e.target.value)}
                      placeholder="(555) 234-5678 Or Email Address"
                      style={{
                        width: '100%',
                        minHeight: '50px',
                        borderRadius: '12px',
                        border: '1px solid rgba(255, 255, 255, 0.2)',
                        background: '#070b14',
                        color: '#ffffff',
                        padding: '0 14px',
                        fontSize: '16px',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>

                  <div>
                    <label
                      htmlFor="ts-name"
                      style={{ display: 'block', fontSize: '12.5px', fontWeight: 700, color: '#cbd5e1', marginBottom: '5px' }}
                    >
                      First Name Or Seat Initials (For Seat & League Leaderboard)
                    </label>
                    <input
                      id="ts-name"
                      type="text"
                      value={displayName}
                      onChange={(e) => setDisplayName(e.target.value)}
                      placeholder="Chris M."
                      style={{
                        width: '100%',
                        minHeight: '46px',
                        borderRadius: '12px',
                        border: '1px solid rgba(255, 255, 255, 0.14)',
                        background: '#070b14',
                        color: '#ffffff',
                        padding: '0 14px',
                        fontSize: '16px',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      minHeight: '44px',
                      padding: '6px 12px',
                      borderRadius: '12px',
                      background: 'rgba(255, 255, 255, 0.03)',
                      border: '1px solid rgba(255, 255, 255, 0.08)',
                      cursor: 'pointer',
                      fontSize: '12.5px',
                      color: '#cbd5e1',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={smsOptIn}
                      onChange={(e) => setSmsOptIn(e.target.checked)}
                      style={{ width: '18px', height: '18px', accentColor: '#38bdf8', flexShrink: 0 }}
                    />
                    <span>Send Me SMS Blind Level And Waitlist Alerts (Reply STOP To Opt Out)</span>
                  </label>

                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '12px',
                      minHeight: '44px',
                      padding: '6px 12px',
                      borderRadius: '12px',
                      background: 'rgba(0, 212, 255, 0.07)',
                      border: '1px solid rgba(0, 212, 255, 0.25)',
                      cursor: 'pointer',
                      fontSize: '12.5px',
                      color: '#e2e8f0',
                    }}
                  >
                    <input
                      type="checkbox"
                      checked={onlineOptIn}
                      onChange={(e) => setOnlineOptIn(e.target.checked)}
                      style={{ width: '18px', height: '18px', accentColor: '#00d4ff', flexShrink: 0 }}
                    />
                    <span>Include Free-Entry Daily Online Freeroll Schedule Alerts</span>
                  </label>

                  <button
                    type="submit"
                    disabled={submitting}
                    style={{
                      width: '100%',
                      minHeight: '52px',
                      borderRadius: '14px',
                      border: 'none',
                      background: 'linear-gradient(135deg, #0284c7, #5cc8fb)',
                      color: '#070b14',
                      fontWeight: 900,
                      fontSize: '16px',
                      cursor: submitting ? 'wait' : 'pointer',
                    }}
                  >
                    {submitting
                      ? 'Checking In...'
                      : isWaitlistActive
                        ? 'Join Backup Seat Waitlist Now'
                        : 'Confirm My Table Seat Now'}
                  </button>

                  <button
                    type="button"
                    disabled={pushSubscribing}
                    onClick={handleSubscribeWebPush}
                    style={{
                      width: '100%',
                      minHeight: '44px',
                      borderRadius: '12px',
                      border: '1px solid rgba(56, 189, 248, 0.35)',
                      background: 'transparent',
                      color: '#38bdf8',
                      fontWeight: 800,
                      fontSize: '13px',
                      cursor: pushSubscribing ? 'wait' : 'pointer',
                    }}
                  >
                    {pushSubscribing
                      ? 'Subscribing To Browser Alerts...'
                      : 'Or Subscribe To Zero-Cost Browser Push Alerts'}
                  </button>
                  {pushStatusMsg && (
                    <div style={{ fontSize: '12.5px', color: '#5cc8fb', fontWeight: 700, textAlign: 'center' }}>
                      {pushStatusMsg}
                    </div>
                  )}
                </div>
              </form>
            )}
          </section>

          {/* PHASE 19: WAITLIST DEAD-TIME -> FREE ONLINE WARMUP HANDS BRIDGE & PLAYER-TO-HOST BOUNTY */}
          {(Boolean(checkInDone) || liveClockActive || Boolean(table)) ? (
            <section
              aria-label="Waitlist Online Warmup And Host Referral Bounty"
              data-testid="waitlist-warmup-and-host-bounty-section"
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 280px), 1fr))',
                gap: '14px',
                marginBottom: '18px',
              }}
            >
              <div
                data-testid="waitlist-warmup-bridge-card"
                style={{
                  background: '#081526',
                  border: '1.5px solid rgba(56, 189, 248, 0.48)',
                  borderRadius: '16px',
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '12px',
                }}
              >
                <div>
                  <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
                    Live Queue Warmup Bridge
                  </div>
                  <h3 style={{ margin: '4px 0 6px', fontSize: '17px', fontWeight: 900, color: '#f8fafc' }}>
                    Waiting For Your Seat? Play Free Warmup Hands
                  </h3>
                  <p style={{ margin: 0, fontSize: '13px', color: '#cbd5e1', lineHeight: 1.5 }}>
                    {`Poker Arena Uses Free Play Credits Only With No Cash Value, And Your Live Seat Alert For Table ${code} Stays Active While You Warm Up.`}
                  </p>
                </div>

                {onlineWarmupClubUrl ? (
                  <a
                    href={buildWaitlistWarmupArenaHref(code, onlineWarmupClubUrl)}
                    data-testid="waitlist-warmup-arena-link"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '46px',
                      padding: '0 16px',
                      borderRadius: '11px',
                      background: '#38bdf8',
                      color: '#060d1a',
                      fontWeight: 900,
                      fontSize: '13.5px',
                      textDecoration: 'none',
                      textAlign: 'center',
                    }}
                  >
                    Play Free Warmup Hands In Poker Arena
                  </a>
                ) : (
                  <a
                    href={`/hub/club-arena/?warmup=1&return_clock=${encodeURIComponent(code)}&utm_source=waitlist_warmup`}
                    data-testid="waitlist-warmup-arena-link"
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '46px',
                      padding: '0 16px',
                      borderRadius: '11px',
                      background: '#38bdf8',
                      color: '#060d1a',
                      fontWeight: 900,
                      fontSize: '13.5px',
                      textDecoration: 'none',
                      textAlign: 'center',
                    }}
                  >
                    Play Free Warmup Hands In Poker Arena
                  </a>
                )}
              </div>

              <div
                data-testid="player-to-host-bounty-card"
                style={{
                  background: '#081121',
                  border: '1.5px solid rgba(56, 189, 248, 0.45)',
                  borderRadius: '16px',
                  padding: '16px',
                  display: 'flex',
                  flexDirection: 'column',
                  justifyContent: 'space-between',
                  gap: '12px',
                }}
              >
                <div>
                  <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
                    Player-To-Host Organizer Referral
                  </div>
                  <h3 style={{ margin: '4px 0 6px', fontSize: '17px', fontWeight: 900, color: '#f8fafc' }}>
                    Play In Another Weekly Game? Send Your Host Free 4K Clocks
                  </h3>
                  <p style={{ margin: 0, fontSize: '13px', color: '#cbd5e1', lineHeight: 1.5 }}>
                    Share Your Personal Organizer Link So Another Home Game Or League Host Can Launch Synchronized 4K TV Blind Clocks And QR Seat Check-Ins.
                  </p>
                  <code
                    data-testid="player-host-bounty-url"
                    style={{
                      display: 'block',
                      marginTop: '8px',
                      padding: '7px 10px',
                      borderRadius: '8px',
                      background: '#060d1a',
                      border: '1px solid rgba(148, 184, 224, 0.24)',
                      color: '#7dd3fc',
                      fontSize: '12px',
                      wordBreak: 'break-all',
                    }}
                  >
                    {playerBountyLinks.relativePath}
                  </code>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  <button
                    type="button"
                    data-testid="copy-host-bounty-link-btn"
                    onClick={handleCopyHostBountyLink}
                    style={{
                      flex: 1,
                      minHeight: '46px',
                      padding: '0 14px',
                      borderRadius: '11px',
                      border: '1px solid #38bdf8',
                      background: copiedHostBounty ? '#38bdf8' : '#1d4ed8',
                      color: copiedHostBounty ? '#060d1a' : '#f8fafc',
                      fontWeight: 900,
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    {copiedHostBounty ? 'Copied Host 4K Clock Link' : 'Copy Host Invite Link'}
                  </button>
                  <Link
                    href={playerBountyLinks.relativePath}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      minHeight: '46px',
                      padding: '0 14px',
                      borderRadius: '11px',
                      border: '1px solid rgba(148, 184, 224, 0.3)',
                      background: '#060d1a',
                      color: '#cbd5e1',
                      fontWeight: 800,
                      fontSize: '12.5px',
                      textDecoration: 'none',
                    }}
                  >
                    Open Setup Kit
                  </Link>
                </div>
              </div>
            </section>
          ) : null}

          {/* TABLE ACTION REQUESTS (REBUY, ADD-ON & KNOCKOUT BOUNTY) */}
          <section
            aria-label="Table Action Requests"
            style={{
              background: '#081121',
              border: '1px solid rgba(56, 189, 248, 0.36)',
              borderRadius: '18px',
              padding: '18px',
              marginBottom: '18px',
              display: 'grid',
              gap: '12px',
            }}
          >
            <div>
              <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
                Seat-Phone Floor Signaler
              </div>
              <h3 style={{ margin: '2px 0 4px', fontSize: '17px', fontWeight: 900, color: '#f8fafc' }}>
                Table Action Requests (Rebuy, Add-On &amp; Knockout Bounty)
              </h3>
              <p style={{ margin: 0, fontSize: '13px', color: '#cbd5e1', lineHeight: 1.45 }}>
                Send A 1-Tap Rebuy, Add-On, Or Knockout Bounty Claim Straight To The Tournament Director Queue And Big-Screen TV HUD.
              </p>
            </div>

            {(rebuysCount > 0 || addonCount > 0 || bountyLeaderEntries.length > 0) ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                {rebuysCount > 0 ? (
                  <span
                    style={{
                      padding: '4px 10px',
                      borderRadius: '999px',
                      background: 'rgba(56, 189, 248, 0.14)',
                      border: '1px solid rgba(56, 189, 248, 0.38)',
                      color: '#38bdf8',
                      fontSize: '12px',
                      fontWeight: 800,
                    }}
                  >
                    {`Rebuys: ${rebuysCount}`}
                  </span>
                ) : null}
                {addonCount > 0 ? (
                  <span
                    style={{
                      padding: '4px 10px',
                      borderRadius: '999px',
                      background: 'rgba(56, 189, 248, 0.16)',
                      border: '1px solid rgba(56, 189, 248, 0.4)',
                      color: '#38bdf8',
                      fontSize: '12px',
                      fontWeight: 800,
                    }}
                  >
                    {`Add-Ons: ${addonCount}`}
                  </span>
                ) : null}
                {bountyLeaderEntries.slice(0, 3).map((ldr) => (
                  <span
                    key={ldr.name}
                    style={{
                      padding: '4px 10px',
                      borderRadius: '999px',
                      background: '#0c192e',
                      border: '1px solid rgba(148, 184, 224, 0.28)',
                      color: '#f8fafc',
                      fontSize: '12px',
                      fontWeight: 800,
                    }}
                  >
                    {`Bounty Leader: ${ldr.name} (${ldr.count} KO)`}
                  </span>
                ))}
              </div>
            ) : null}

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '8px' }}>
              <div>
                <label
                  htmlFor="ts-req-player"
                  style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#cbd5e1', marginBottom: '4px' }}
                >
                  Seated Player Name
                </label>
                <input
                  id="ts-req-player"
                  type="text"
                  value={actionPlayerName}
                  onChange={(e) => setActionPlayerName(e.target.value)}
                  placeholder="Your Name Or Seat Initials"
                  style={{
                    width: '100%',
                    minHeight: '44px',
                    borderRadius: '10px',
                    border: '1px solid rgba(148, 184, 224, 0.28)',
                    background: '#060d1a',
                    color: '#f8fafc',
                    padding: '0 12px',
                    fontSize: '16px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div>
                <label
                  htmlFor="ts-req-seat"
                  style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#cbd5e1', marginBottom: '4px' }}
                >
                  Seat Label (Optional)
                </label>
                <input
                  id="ts-req-seat"
                  type="text"
                  value={actionSeatLabel}
                  onChange={(e) => setActionSeatLabel(e.target.value)}
                  placeholder="Table #1 - Seat #4"
                  style={{
                    width: '100%',
                    minHeight: '44px',
                    borderRadius: '10px',
                    border: '1px solid rgba(148, 184, 224, 0.28)',
                    background: '#060d1a',
                    color: '#f8fafc',
                    padding: '0 12px',
                    fontSize: '16px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              <div>
                <label
                  htmlFor="ts-req-target"
                  style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#cbd5e1', marginBottom: '4px' }}
                >
                  Eliminated Opponent (KO Claim)
                </label>
                <input
                  id="ts-req-target"
                  type="text"
                  value={actionTargetPlayerName}
                  onChange={(e) => setActionTargetPlayerName(e.target.value)}
                  placeholder="Opponent Name (Optional)"
                  style={{
                    width: '100%',
                    minHeight: '44px',
                    borderRadius: '10px',
                    border: '1px solid rgba(148, 184, 224, 0.28)',
                    background: '#060d1a',
                    color: '#f8fafc',
                    padding: '0 12px',
                    fontSize: '16px',
                    boxSizing: 'border-box',
                  }}
                />
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(150px, 1fr))', gap: '8px' }}>
              <button
                type="button"
                disabled={Boolean(actionBusyType)}
                onClick={() => void handleRequestSeatAction('rebuy')}
                style={{
                  minHeight: '46px',
                  borderRadius: '10px',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  background: '#1d4ed8',
                  color: '#ffffff',
                  fontWeight: 900,
                  fontSize: '13.5px',
                  cursor: actionBusyType ? 'wait' : 'pointer',
                }}
              >
                {actionBusyType === 'rebuy' ? 'Sending...' : 'Request Rebuy'}
              </button>

              <button
                type="button"
                disabled={Boolean(actionBusyType)}
                onClick={() => void handleRequestSeatAction('addon')}
                style={{
                  minHeight: '46px',
                  borderRadius: '10px',
                  border: 'none',
                  background: '#38bdf8',
                  color: '#060d1a',
                  fontWeight: 900,
                  fontSize: '13.5px',
                  cursor: actionBusyType ? 'wait' : 'pointer',
                }}
              >
                {actionBusyType === 'addon' ? 'Sending...' : 'Request Add-On'}
              </button>

              <button
                type="button"
                disabled={Boolean(actionBusyType)}
                onClick={() => void handleRequestSeatAction('bounty_claim')}
                style={{
                  minHeight: '46px',
                  borderRadius: '10px',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  background: '#0c192e',
                  color: '#38bdf8',
                  fontWeight: 900,
                  fontSize: '13.5px',
                  cursor: actionBusyType ? 'wait' : 'pointer',
                }}
              >
                {actionBusyType === 'bounty_claim' ? 'Sending...' : 'Claim Knockout Bounty'}
              </button>
            </div>

            {actionFeedback ? (
              <div
                role="status"
                style={{
                  padding: '9px 12px',
                  borderRadius: '10px',
                  background: '#060d1a',
                  border: '1px solid rgba(56, 189, 248, 0.35)',
                  color: '#38bdf8',
                  fontSize: '12.5px',
                  fontWeight: 700,
                }}
              >
                {actionFeedback}
              </div>
            ) : null}

            {Array.isArray(seatRequests) && seatRequests.length > 0 ? (
              <div
                style={{
                  background: '#060d1a',
                  border: '1px solid rgba(148, 184, 224, 0.22)',
                  borderRadius: '12px',
                  padding: '10px 12px',
                  display: 'grid',
                  gap: '6px',
                }}
              >
                <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#cbd5e1', textTransform: 'uppercase' }}>
                  Recent Seat Action Queue Status
                </div>
                {seatRequests.slice(0, 6).map((reqItem, idx) => {
                  const rawType = String(reqItem?.requestType || reqItem?.request_type || 'rebuy').toLowerCase();
                  const typeLabel =
                    rawType === 'addon'
                      ? 'Add-On'
                      : rawType === 'bounty_claim'
                        ? 'Knockout Bounty'
                        : 'Rebuy';
                  const rawStatus = String(reqItem?.status || 'pending').toLowerCase();
                  const statusLabel =
                    rawStatus === 'approved'
                      ? 'Approved'
                      : rawStatus === 'dismissed'
                        ? 'Dismissed'
                        : 'Pending Host Approval';
                  const pName = reqItem?.playerName || reqItem?.player_name || 'Player';
                  const sLbl = reqItem?.seatLabel || reqItem?.seat_label || '';
                  return (
                    <div
                      key={reqItem?.id || `${pName}-${idx}`}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        flexWrap: 'wrap',
                        gap: '8px',
                        fontSize: '12.5px',
                        paddingBottom: '4px',
                        borderBottom: '1px solid rgba(148, 184, 224, 0.1)',
                      }}
                    >
                      <span style={{ fontWeight: 700, color: '#f8fafc' }}>
                        {`${pName}${sLbl ? ` (${sLbl})` : ''} · ${typeLabel}`}
                      </span>
                      <span
                        style={{
                          padding: '2px 8px',
                          borderRadius: '999px',
                          fontSize: '11px',
                          fontWeight: 800,
                          background:
                            rawStatus === 'approved'
                              ? 'rgba(244, 248, 255, 0.18)'
                              : rawStatus === 'dismissed'
                                ? 'rgba(148, 184, 224, 0.14)'
                                : 'rgba(56, 189, 248, 0.16)',
                          color:
                            rawStatus === 'approved'
                              ? '#f4f8ff'
                              : rawStatus === 'dismissed'
                                ? '#cbd5e1'
                                : '#38bdf8',
                        }}
                      >
                        {statusLabel}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : null}
          </section>

          {/* WIRELESS MOBILE HOST REMOTE CONTROL DRAWER */}
          <section
            style={{
              background: '#111827',
              border: hostToken
                ? '2px solid rgba(56, 189, 248, 0.55)'
                : '1px solid rgba(255, 255, 255, 0.12)',
              borderRadius: '18px',
              padding: '18px',
              marginBottom: '16px',
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '10px',
                flexWrap: 'wrap',
              }}
            >
              <div>
                <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
                  Wireless Tournament Director Remote
                </div>
                <h3 style={{ margin: '2px 0 0', fontSize: '16.5px', fontWeight: 900 }}>
                  {hostToken ? 'Pocket Host Remote Control Active' : 'Host Remote Control (Unlock To Control TV)'}
                </h3>
              </div>

              {!hostToken && (
                <button
                  type="button"
                  onClick={() => setHostUnlockOpen((v) => !v)}
                  style={{
                    minHeight: '40px',
                    padding: '0 12px',
                    borderRadius: '10px',
                    border: '1px solid rgba(56, 189, 248, 0.4)',
                    background: 'rgba(56, 189, 248, 0.12)',
                    color: '#38bdf8',
                    fontWeight: 800,
                    fontSize: '12.5px',
                    cursor: 'pointer',
                  }}
                >
                  {hostUnlockOpen ? 'Close' : 'Unlock Host Remote'}
                </button>
              )}
            </div>

            {!hostToken && hostUnlockOpen && (
              <div style={{ marginTop: '12px', display: 'grid', gap: '8px' }}>
                <input
                  type="text"
                  value={hostTokenInput}
                  onChange={(e) => setHostTokenInput(e.target.value)}
                  placeholder="Paste Host Capture Token From Setup Device"
                  aria-label="Host Capture Token"
                  style={{
                    width: '100%',
                    minHeight: '44px',
                    borderRadius: '10px',
                    border: '1px solid rgba(56, 189, 248, 0.4)',
                    background: '#070b14',
                    color: '#ffffff',
                    padding: '0 12px',
                    fontSize: '16px',
                    boxSizing: 'border-box',
                  }}
                />
                <button
                  type="button"
                  onClick={() => {
                    const clean = hostTokenInput.trim();
                    if (!clean) return;
                    setHostToken(clean);
                    setHostUnlockOpen(false);
                    try {
                      window.localStorage.setItem(`sp_host_token_${activeCode}`, clean);
                    } catch {
                      /* ignore */
                    }
                  }}
                  style={{
                    minHeight: '44px',
                    borderRadius: '10px',
                    border: 'none',
                    background: '#00d4ff',
                    color: '#070b14',
                    fontWeight: 900,
                    fontSize: '14px',
                    cursor: 'pointer',
                  }}
                >
                  Connect Wireless Host Remote
                </button>
              </div>
            )}

            {hostToken && (
              <div style={{ marginTop: '14px', display: 'grid', gap: '10px' }}>
                {pendingHostSeatRequests.length > 0 ? (
                  <div
                    style={{
                      background: '#060d1a',
                      border: '1px solid rgba(56, 189, 248, 0.45)',
                      borderRadius: '12px',
                      padding: '12px',
                      display: 'grid',
                      gap: '8px',
                    }}
                  >
                    <div style={{ fontSize: '12.5px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
                      {`Pending Seat Rebuy & Bounty Requests (${pendingHostSeatRequests.length})`}
                    </div>
                    {pendingHostSeatRequests.map((reqItem) => {
                      const rawType = String(reqItem?.requestType || reqItem?.request_type || 'rebuy').toLowerCase();
                      const typeLabel =
                        rawType === 'addon'
                          ? 'Add-On'
                          : rawType === 'bounty_claim'
                            ? 'Knockout Bounty'
                            : 'Rebuy';
                      const targetOpponent = reqItem?.targetPlayerName || reqItem?.target_player_name || '';
                      return (
                        <div
                          key={reqItem.id}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            flexWrap: 'wrap',
                            gap: '8px',
                            padding: '8px 10px',
                            borderRadius: '10px',
                            background: '#081121',
                            border: '1px solid rgba(148, 184, 224, 0.22)',
                          }}
                        >
                          <div style={{ fontSize: '12.5px', color: '#f8fafc', fontWeight: 800 }}>
                            {`${reqItem.playerName || reqItem.player_name || 'Player'}${
                              reqItem.seatLabel || reqItem.seat_label ? ` (${reqItem.seatLabel || reqItem.seat_label})` : ''
                            } · ${typeLabel}${targetOpponent ? ` vs ${targetOpponent}` : ''}`}
                          </div>
                          <div style={{ display: 'flex', gap: '6px' }}>
                            <button
                              type="button"
                              disabled={resolvingReqId === reqItem.id}
                              onClick={() => void handleHostResolveSeatAction(reqItem.id, 'approve')}
                              style={{
                                minHeight: '36px',
                                padding: '0 12px',
                                borderRadius: '8px',
                                border: 'none',
                                background: '#1d4ed8',
                                color: '#ffffff',
                                fontWeight: 800,
                                fontSize: '12px',
                                cursor: 'pointer',
                              }}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              disabled={resolvingReqId === reqItem.id}
                              onClick={() => void handleHostResolveSeatAction(reqItem.id, 'dismiss')}
                              style={{
                                minHeight: '36px',
                                padding: '0 10px',
                                borderRadius: '8px',
                                border: '1px solid rgba(148, 184, 224, 0.28)',
                                background: '#060d1a',
                                color: '#cbd5e1',
                                fontWeight: 700,
                                fontSize: '12px',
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
                ) : null}

                {hostRemoteStatus && (
                  <div
                    style={{
                      padding: '8px 12px',
                      borderRadius: '10px',
                      background: 'rgba(56, 189, 248, 0.14)',
                      border: '1px solid rgba(56, 189, 248, 0.35)',
                      color: '#5cc8fb',
                      fontSize: '12.5px',
                      fontWeight: 800,
                    }}
                  >
                    {hostRemoteStatus}
                  </div>
                )}

                <div style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 1fr', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() =>
                      void sendHostRemoteCommand(
                        { isPaused: !clockPaused },
                        clockPaused ? 'Clock Started On Big-Screen TV' : 'Clock Paused On Big-Screen TV'
                      )
                    }
                    style={{
                      minHeight: '46px',
                      borderRadius: '10px',
                      border: 'none',
                      background: clockPaused ? '#f4f8ff' : '#00d4ff',
                      color: '#070b14',
                      fontWeight: 900,
                      fontSize: '13.5px',
                      cursor: 'pointer',
                    }}
                  >
                    {clockPaused ? 'Resume Clock' : 'Pause Clock'}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const prevLvl = Math.max(1, clockLevelNum - 1);
                      const spec = blindLevels[prevLvl - 1];
                      void sendHostRemoteCommand(
                        {
                          currentLevel: prevLvl,
                          remainingSeconds: (spec?.minutes || 20) * 60,
                        },
                        `Moved To Level ${prevLvl}`
                      );
                    }}
                    style={{
                      minHeight: '46px',
                      borderRadius: '10px',
                      border: '1px solid rgba(255, 255, 255, 0.18)',
                      background: '#070b14',
                      color: '#e2e8f0',
                      fontWeight: 800,
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    Prev Level
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      const maxLvls = blindLevels.length || 12;
                      const nextLvl = Math.min(maxLvls, clockLevelNum + 1);
                      const spec = blindLevels[nextLvl - 1];
                      void sendHostRemoteCommand(
                        {
                          currentLevel: nextLvl,
                          remainingSeconds: (spec?.minutes || 20) * 60,
                        },
                        `Advanced To Level ${nextLvl}`
                      );
                    }}
                    style={{
                      minHeight: '46px',
                      borderRadius: '10px',
                      border: '1px solid rgba(255, 255, 255, 0.18)',
                      background: '#070b14',
                      color: '#e2e8f0',
                      fontWeight: 800,
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    Next Level
                  </button>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                  <button
                    type="button"
                    onClick={() =>
                      void sendHostRemoteCommand(
                        { action: 'rebuy', rebuysCount: rebuysCount + 1 },
                        `Recorded Rebuy #${rebuysCount + 1}`
                      )
                    }
                    style={{
                      minHeight: '44px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.4)',
                      background: 'rgba(56, 189, 248, 0.14)',
                      color: '#38bdf8',
                      fontWeight: 800,
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    {`+1 Rebuy (${rebuysCount})`}
                  </button>

                  <button
                    type="button"
                    onClick={() =>
                      void sendHostRemoteCommand(
                        { action: 'bounty', bountiesCount: bountiesCount + 1 },
                        `Recorded Knockout Bounty #${bountiesCount + 1}`
                      )
                    }
                    style={{
                      minHeight: '44px',
                      borderRadius: '10px',
                      border: '1px solid rgba(56, 189, 248, 0.4)',
                      background: 'rgba(56, 189, 248, 0.14)',
                      color: '#5cc8fb',
                      fontWeight: 800,
                      fontSize: '13px',
                      cursor: 'pointer',
                    }}
                  >
                    {`+1 Knockout Bounty (${bountiesCount})`}
                  </button>
                </div>

                <button
                  type="button"
                  onClick={handleHostEliminatePlayer}
                  style={{
                    minHeight: '46px',
                    borderRadius: '10px',
                    border: '1px solid rgba(248, 113, 113, 0.45)',
                    background: 'rgba(248, 113, 113, 0.14)',
                    color: '#f87171',
                    fontWeight: 900,
                    fontSize: '13px',
                    cursor: 'pointer',
                  }}
                >
                  {`Player Eliminated - Auto Table-Break & Balance (${playersRemaining} Left)`}
                </button>

                {tableBalanceMoves.length > 0 && (
                  <div
                    style={{
                      background: '#070b14',
                      border: '1px solid rgba(56, 189, 248, 0.35)',
                      borderRadius: '10px',
                      padding: '10px 12px',
                      fontSize: '12.5px',
                      color: '#e2e8f0',
                    }}
                  >
                    <div style={{ fontWeight: 900, color: '#38bdf8', marginBottom: '4px' }}>
                      Table Re-Balance Moves Announced:
                    </div>
                    {tableBalanceMoves.map((mv, idx) => (
                      <div key={idx}>
                        {`Move ${mv.displayName}: Table #${mv.fromTable} Seat #${mv.fromSeat} -> Table #${mv.toTable} Seat #${mv.toSeat}`}
                      </div>
                    ))}
                  </div>
                )}

                {/* SWITCH TOURNAMENT / CASH & BOMB-POT MODE */}
                <div
                  style={{
                    background: '#070b14',
                    border: '1px solid rgba(255, 255, 255, 0.1)',
                    borderRadius: '12px',
                    padding: '12px',
                    display: 'grid',
                    gap: '8px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '12.5px', fontWeight: 800, color: '#cbd5e1' }}>
                      {`Active Mode: ${gameMode === 'cash' ? 'Cash & Bomb-Pot' : 'Tournament Blinds'}`}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextMode = gameMode === 'cash' ? 'tournament' : 'cash';
                        const nextSecs =
                          nextMode === 'cash'
                            ? bombPotIntervalMinutes * 60
                            : (activeBlindSpec?.minutes || 20) * 60;
                        void sendHostRemoteCommand(
                          {
                            action: 'switch_mode',
                            gameMode: nextMode,
                            remainingSeconds: nextSecs,
                          },
                          nextMode === 'cash'
                            ? `Switched To Cash & ${bombPotIntervalMinutes}m Bomb-Pot Mode`
                            : 'Switched To Tournament Blind Schedule'
                        );
                      }}
                      style={{
                        minHeight: '38px',
                        padding: '0 12px',
                        borderRadius: '8px',
                        border: '1px solid rgba(56, 189, 248, 0.45)',
                        background: 'rgba(56, 189, 248, 0.14)',
                        color: '#38bdf8',
                        fontWeight: 800,
                        fontSize: '12px',
                        cursor: 'pointer',
                      }}
                    >
                      Switch Tournament / Cash & Bomb-Pot Mode
                    </button>
                  </div>

                  {gameMode === 'cash' && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1.3fr 1fr', gap: '8px' }}>
                      <input
                        type="text"
                        value={cashStakes}
                        onChange={(e) => setCashStakes(e.target.value)}
                        placeholder="$1 / $2 NLH"
                        aria-label="Cash Game Stakes"
                        style={{
                          minHeight: '42px',
                          borderRadius: '8px',
                          border: '1px solid rgba(255, 255, 255, 0.16)',
                          background: '#111827',
                          color: '#ffffff',
                          padding: '0 10px',
                          fontSize: '16px',
                        }}
                      />
                      <input
                        type="number"
                        min="5"
                        max="120"
                        value={bombPotIntervalMinutes}
                        onChange={(e) => setBombPotIntervalMinutes(Math.max(5, Number(e.target.value) || 20))}
                        aria-label="Bomb Pot Interval Minutes"
                        style={{
                          minHeight: '42px',
                          borderRadius: '8px',
                          border: '1px solid rgba(255, 255, 255, 0.16)',
                          background: '#111827',
                          color: '#ffffff',
                          padding: '0 10px',
                          fontSize: '16px',
                        }}
                      />
                    </div>
                  )}
                </div>

                {/* SAVE PODIUM & RECORD SEASON LEAGUE POINTS */}
                <form
                  onSubmit={handleHostSavePodium}
                  style={{
                    background: '#070b14',
                    border: '1px solid rgba(56, 189, 248, 0.35)',
                    borderRadius: '12px',
                    padding: '12px',
                    display: 'grid',
                    gap: '8px',
                  }}
                >
                  <div style={{ fontSize: '12.5px', fontWeight: 900, color: '#5cc8fb' }}>
                    Save Podium & Record Season League Points
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '6px' }}>
                    <input
                      type="text"
                      required
                      value={podiumFirst}
                      onChange={(e) => setPodiumFirst(e.target.value)}
                      placeholder="1st Winner"
                      aria-label="1st Place Winner"
                      style={{
                        minHeight: '42px',
                        borderRadius: '8px',
                        border: '1px solid rgba(56, 189, 248, 0.45)',
                        background: '#111827',
                        color: '#ffffff',
                        padding: '0 8px',
                        fontSize: '16px',
                      }}
                    />
                    <input
                      type="text"
                      value={podiumSecond}
                      onChange={(e) => setPodiumSecond(e.target.value)}
                      placeholder="2nd Place"
                      aria-label="2nd Place Finisher"
                      style={{
                        minHeight: '42px',
                        borderRadius: '8px',
                        border: '1px solid rgba(255, 255, 255, 0.16)',
                        background: '#111827',
                        color: '#ffffff',
                        padding: '0 8px',
                        fontSize: '16px',
                      }}
                    />
                    <input
                      type="text"
                      value={podiumThird}
                      onChange={(e) => setPodiumThird(e.target.value)}
                      placeholder="3rd Place"
                      aria-label="3rd Place Finisher"
                      style={{
                        minHeight: '42px',
                        borderRadius: '8px',
                        border: '1px solid rgba(255, 255, 255, 0.16)',
                        background: '#111827',
                        color: '#ffffff',
                        padding: '0 8px',
                        fontSize: '16px',
                      }}
                    />
                  </div>
                  <button
                    type="submit"
                    style={{
                      minHeight: '44px',
                      borderRadius: '10px',
                      border: 'none',
                      background: 'linear-gradient(135deg, #0284c7, #5cc8fb)',
                      color: '#070b14',
                      fontWeight: 900,
                      fontSize: '13.5px',
                      cursor: 'pointer',
                    }}
                  >
                    Save Podium & Post Season League Points
                  </button>
                </form>
              </div>
            )}
          </section>

          {/* 1-TAP FINAL-TABLE ICM & CHIP-CHOP DRAWER */}
          <section
            style={{
              background: '#111827',
              border: '1px solid rgba(56, 189, 248, 0.32)',
              borderRadius: '18px',
              padding: '18px',
              marginBottom: '16px',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
              <div>
                <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
                  Malmuth-Harville ICM Vs. Chip Chop
                </div>
                <h3 style={{ margin: '2px 0 0', fontSize: '16.5px', fontWeight: 900 }}>
                  1-Tap Final-Table ICM & Chip-Chop Calculator
                </h3>
              </div>

              <button
                type="button"
                onClick={() => setChopDrawerOpen((v) => !v)}
                style={{
                  minHeight: '40px',
                  padding: '0 14px',
                  borderRadius: '10px',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  background: chopDrawerOpen ? '#00d4ff' : 'rgba(56, 189, 248, 0.14)',
                  color: chopDrawerOpen ? '#070b14' : '#38bdf8',
                  fontWeight: 900,
                  fontSize: '12.5px',
                  cursor: 'pointer',
                }}
              >
                {chopDrawerOpen ? 'Hide Deal Math' : 'Open Chop Drawer'}
              </button>
            </div>

            {chopDrawerOpen && (
              <div style={{ marginTop: '14px', display: 'grid', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
                  <span style={{ fontSize: '13px', fontWeight: 800, color: '#cbd5e1' }}>
                    Remaining Players In Deal:
                  </span>
                  <div style={{ display: 'flex', gap: '6px' }}>
                    {[2, 3, 4, 5, 6].map((cnt) => (
                      <button
                        key={cnt}
                        type="button"
                        onClick={() => setChopPlayerCount(cnt)}
                        style={{
                          minHeight: '36px',
                          padding: '0 11px',
                          borderRadius: '8px',
                          border: chopPlayerCount === cnt ? '2px solid #38bdf8' : '1px solid rgba(255, 255, 255, 0.16)',
                          background: chopPlayerCount === cnt ? 'rgba(56, 189, 248, 0.2)' : '#070b14',
                          color: chopPlayerCount === cnt ? '#5cc8fb' : '#cbd5e1',
                          fontWeight: 900,
                          fontSize: '13px',
                          cursor: 'pointer',
                        }}
                      >
                        {`${cnt}P`}
                      </button>
                    ))}
                  </div>
                </div>

                <div style={{ display: 'grid', gap: '8px' }}>
                  {Array.from({ length: chopPlayerCount }, (_, idx) => (
                    <div
                      key={idx}
                      style={{
                        display: 'grid',
                        gridTemplateColumns: '64px 1fr 1fr',
                        gap: '8px',
                        alignItems: 'center',
                      }}
                    >
                      <span style={{ fontSize: '12.5px', fontWeight: 800, color: '#38bdf8' }}>
                        {`Seat ${idx + 1}`}
                      </span>
                      <input
                        type="number"
                        min="1"
                        value={chopStacks[idx]}
                        onChange={(e) => {
                          const val = Math.max(1, Number(e.target.value) || 1);
                          setChopStacks((prev) => prev.map((v, i) => (i === idx ? val : v)));
                        }}
                        aria-label={`Seat ${idx + 1} Chip Stack`}
                        placeholder="Chips"
                        style={{
                          minHeight: '42px',
                          borderRadius: '8px',
                          border: '1px solid rgba(255, 255, 255, 0.16)',
                          background: '#070b14',
                          color: '#ffffff',
                          padding: '0 10px',
                          fontSize: '16px',
                        }}
                      />
                      <input
                        type="number"
                        min="0"
                        value={chopPayouts[idx]}
                        onChange={(e) => {
                          const val = Math.max(0, Number(e.target.value) || 0);
                          setChopPayouts((prev) => prev.map((v, i) => (i === idx ? val : v)));
                        }}
                        aria-label={`Place ${idx + 1} Scheduled Payout`}
                        placeholder="Prize $"
                        style={{
                          minHeight: '42px',
                          borderRadius: '8px',
                          border: '1px solid rgba(56, 189, 248, 0.35)',
                          background: '#070b14',
                          color: '#ffffff',
                          padding: '0 10px',
                          fontSize: '16px',
                        }}
                      />
                    </div>
                  ))}
                </div>

                <div>
                  <label htmlFor="ts-chop-save" style={{ display: 'block', fontSize: '12px', fontWeight: 700, color: '#cbd5e1', marginBottom: '4px' }}>
                    Optional Winner Save Set Aside For 1st ($)
                  </label>
                  <input
                    id="ts-chop-save"
                    type="number"
                    min="0"
                    value={chopSaveAmount}
                    onChange={(e) => setChopSaveAmount(Math.max(0, Number(e.target.value) || 0))}
                    style={{
                      width: '100%',
                      minHeight: '42px',
                      borderRadius: '8px',
                      border: '1px solid rgba(255, 255, 255, 0.16)',
                      background: '#070b14',
                      color: '#ffffff',
                      padding: '0 10px',
                      fontSize: '16px',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>

                {chopSolution && (
                  <div
                    style={{
                      background: '#070b14',
                      border: '1px solid rgba(56, 189, 248, 0.4)',
                      borderRadius: '12px',
                      overflow: 'hidden',
                    }}
                  >
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '12.5px' }}>
                      <thead>
                        <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', color: '#94a3b8', textAlign: 'left' }}>
                          <th style={{ padding: '8px 10px' }}>Seat</th>
                          <th style={{ padding: '8px 10px' }}>Chips %</th>
                          <th style={{ padding: '8px 10px', color: '#5cc8fb' }}>Exact ICM</th>
                          <th style={{ padding: '8px 10px', color: '#38bdf8' }}>Chip Chop</th>
                        </tr>
                      </thead>
                      <tbody>
                        {chopSolution.players.map((p) => (
                          <tr key={p.seat} style={{ borderBottom: '1px solid rgba(255,255,255,0.05)' }}>
                            <td style={{ padding: '8px 10px', fontWeight: 800 }}>{`#${p.seat}`}</td>
                            <td style={{ padding: '8px 10px', color: '#cbd5e1' }}>
                              {`${p.chipSharePct.toFixed(1)}%`}
                            </td>
                            <td style={{ padding: '8px 10px', fontWeight: 900, color: '#5cc8fb' }}>
                              {`$${Math.round(chopSolution.saveAmount > 0 ? p.saveChop : p.icmChop).toLocaleString()}`}
                            </td>
                            <td style={{ padding: '8px 10px', fontWeight: 800, color: '#38bdf8' }}>
                              {`$${Math.round(p.chipChop).toLocaleString()}`}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}
          </section>

          {/* TANGIBLE 2-INVITE VIRAL UNLOCK CARD (TDA HOUSE RULES + PREFLOP RANGES) */}
          <section
            style={{
              background: '#111827',
              border: '1px solid rgba(56, 189, 248, 0.38)',
              borderRadius: '18px',
              padding: '18px',
              marginBottom: '16px',
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px', marginBottom: '8px' }}>
              <span style={{ fontSize: '12px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
                {`2-Invite Table Bonus (${Math.min(2, inviteCount)}/2 Shared)`}
              </span>
              <button
                type="button"
                onClick={() => setShowRewardPack((v) => !v)}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#38bdf8',
                  fontSize: '12.5px',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {showRewardPack ? 'Hide Pack' : 'Preview TDA & Range Sheet'}
              </button>
            </div>

            <h3 style={{ margin: '0 0 6px', fontSize: '17px', fontWeight: 900 }}>
              Share Seat Invite With 2 Friends To Unlock TDA Rules & Opening Ranges
            </h3>
            <p style={{ margin: '0 0 12px', fontSize: '13px', color: '#cbd5e1', lineHeight: 1.45 }}>
              Fill Remaining Seats Faster And Unlock The Printable TDA House-Rules Placard Plus 6-Max And 9-Max Preflop Quick-Reference Ranges.
            </p>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              <button
                type="button"
                onClick={handleViralInviteShare}
                style={{
                  flex: 1,
                  minHeight: '46px',
                  borderRadius: '12px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #0284c7, #5cc8fb)',
                  color: '#070b14',
                  fontWeight: 900,
                  fontSize: '14px',
                  cursor: 'pointer',
                }}
              >
                Share Table Seat Link Now
              </button>

              <a
                href={inviteLinks.whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  const next = inviteCount + 1;
                  setInviteCount(next);
                  if (next >= 2) setShowRewardPack(true);
                }}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '46px',
                  padding: '0 14px',
                  borderRadius: '12px',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  background: 'rgba(56, 189, 248, 0.14)',
                  color: '#38bdf8',
                  textDecoration: 'none',
                  fontWeight: 800,
                  fontSize: '13.5px',
                }}
              >
                WhatsApp
              </a>
            </div>

            {shareFeedback && (
              <div style={{ marginTop: '8px', fontSize: '12.5px', color: '#5cc8fb', fontWeight: 700 }}>
                {shareFeedback}
              </div>
            )}

            {(showRewardPack || inviteCount >= 2) && (
              <div
                style={{
                  marginTop: '14px',
                  background: '#070b14',
                  border: '1px solid rgba(56, 189, 248, 0.4)',
                  borderRadius: '14px',
                  padding: '14px',
                  display: 'grid',
                  gap: '12px',
                }}
              >
                <div>
                  <div style={{ fontSize: '12px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase', marginBottom: '6px' }}>
                    {rewardPack.headline} - Official TDA House Rules
                  </div>
                  <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '12.5px', color: '#e2e8f0', lineHeight: 1.5, display: 'grid', gap: '4px' }}>
                    {rewardPack.tdaHouseRules.map((rule, idx) => (
                      <li key={idx}>{rule}</li>
                    ))}
                  </ul>
                </div>

                <div style={{ paddingTop: '10px', borderTop: '1px solid rgba(255, 255, 255, 0.08)' }}>
                  <div style={{ fontSize: '12px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase', marginBottom: '6px' }}>
                    6-Max & 9-Max Unopened Opening Ranges
                  </div>
                  <div style={{ display: 'grid', gap: '6px', fontSize: '12.5px', color: '#cbd5e1' }}>
                    <div>
                      <strong style={{ color: '#ffffff' }}>9-Max Early Position: </strong>
                      <span>{rewardPack.preflopQuickRanges.earlyPosition9Max}</span>
                    </div>
                    <div>
                      <strong style={{ color: '#ffffff' }}>6-Max Cutoff: </strong>
                      <span>{rewardPack.preflopQuickRanges.cutoff6Max}</span>
                    </div>
                    <div>
                      <strong style={{ color: '#ffffff' }}>6-Max Button: </strong>
                      <span>{rewardPack.preflopQuickRanges.button6Max}</span>
                    </div>
                    <div>
                      <strong style={{ color: '#5cc8fb' }}>15BB Short-Stack Push: </strong>
                      <span>{rewardPack.preflopQuickRanges.shortStack15BbPushHint}</span>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* LIVE BLIND STRUCTURE CARD */}
          {blindLevels.length > 0 && (
            <section
              style={{
                background: '#111827',
                border: '1px solid rgba(255, 255, 255, 0.1)',
                borderRadius: '18px',
                padding: '18px',
                marginBottom: '16px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '10px',
                }}
              >
                <h3 style={{ margin: 0, fontSize: '16px', fontWeight: 800 }}>
                  Live Table Blind Schedule
                </h3>
                {blindLevels.length > 5 && (
                  <button
                    type="button"
                    onClick={() => setShowAllLevels((v) => !v)}
                    style={{
                      minHeight: '40px',
                      padding: '0 12px',
                      borderRadius: '10px',
                      border: '1px solid rgba(255, 255, 255, 0.14)',
                      background: '#070b14',
                      color: '#5cc8fb',
                      fontSize: '12.5px',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    {showAllLevels ? 'Show Compact' : `View All ${blindLevels.length} Levels`}
                  </button>
                )}
              </div>

              <div
                style={{
                  borderRadius: '12px',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  background: '#070b14',
                  overflow: 'hidden',
                }}
              >
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13.5px' }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid rgba(255,255,255,0.1)', color: '#94a3b8', textAlign: 'left' }}>
                      <th style={{ padding: '9px 12px' }}>Lvl</th>
                      <th style={{ padding: '9px 12px' }}>Blinds</th>
                      <th style={{ padding: '9px 12px' }}>Ante</th>
                      <th style={{ padding: '9px 12px' }}>Min</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleLevels.map((lvl) => {
                      const isCurrent = Number(lvl.level) === Number(clockLevelNum);
                      return (
                        <tr
                          key={lvl.level}
                          style={{
                            borderBottom: '1px solid rgba(255,255,255,0.05)',
                            background: isCurrent ? 'rgba(0, 212, 255, 0.1)' : 'transparent',
                          }}
                        >
                          <td style={{ padding: '8px 12px', fontWeight: 800, color: isCurrent ? '#38bdf8' : '#f4f8ff' }}>
                            {lvl.level}
                          </td>
                          <td style={{ padding: '8px 12px', fontWeight: 700 }}>
                            {`${Number(lvl.smallBlind || 0).toLocaleString()} / ${Number(lvl.bigBlind || 0).toLocaleString()}`}
                          </td>
                          <td style={{ padding: '8px 12px', color: '#cbd5e1' }}>
                            {lvl.ante ? Number(lvl.ante).toLocaleString() : '-'}
                          </td>
                          <td style={{ padding: '8px 12px', color: '#94a3b8' }}>{`${lvl.minutes}m`}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          {/* GUEST-TO-SPONSOR SELF-INTAKE & VIRAL HOST CLONING + AI HORSE WARMUP (#11, #12, #13) */}
          <section
            data-testid="table-scan-guest-sponsor-and-viral-cards"
            style={{
              display: 'grid',
              gap: '14px',
              marginBottom: '16px',
            }}
          >
            {/* SPONSOR A TABLE OR DONATE A PRIZE */}
            <div
              style={{
                background: '#111827',
                border: '1px solid rgba(56, 189, 248, 0.4)',
                borderRadius: '18px',
                padding: '18px',
                display: 'grid',
                gap: '10px',
              }}
            >
              <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                <div>
                  <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
                    Featured Floor &amp; TV Ticker Placement
                  </div>
                  <h3 style={{ margin: '2px 0 0', fontSize: '16.5px', fontWeight: 900, color: '#f8fafc' }}>
                    Sponsor A Table Or Donate A Prize
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setGuestSponsorOpen((v) => !v)}
                  style={{
                    minHeight: '44px',
                    padding: '0 14px',
                    borderRadius: '10px',
                    border: '1px solid rgba(56, 189, 248, 0.45)',
                    background: guestSponsorOpen ? '#38bdf8' : '#081121',
                    color: guestSponsorOpen ? '#060d1a' : '#5cc8fb',
                    fontWeight: 900,
                    fontSize: '12.5px',
                    cursor: 'pointer',
                  }}
                >
                  {guestSponsorOpen ? 'Hide Sponsor Form' : 'Sponsor A Table Or Donate A Prize'}
                </button>
              </div>

              {guestSponsorDone ? (
                <div role="status" style={{ fontSize: '13px', fontWeight: 800, color: '#5cc8fb' }}>
                  Sponsor Pledge Sent To Host Director Queue For 1-Tap TV Ticker Approval!
                </div>
              ) : guestSponsorOpen ? (
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    if (guestSponsorBusy) return;
                    const rawContact = guestSponsorContact.trim();
                    if (!guestSponsorBrand.trim() || !rawContact) {
                      setGuestSponsorErr('Enter Business Or Donor Name Plus Email Or Mobile Phone.');
                      return;
                    }
                    setGuestSponsorBusy(true);
                    setGuestSponsorErr('');
                    const isEm = rawContact.includes('@');
                    try {
                      const res = await fetch('/api/growth/charity-event', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({
                          action: 'submit_guest_sponsor_pledge',
                          code: activeCode,
                          tableCode: activeCode,
                          displayName: displayName.trim() || guestSponsorBrand.trim(),
                          companyName: guestSponsorBrand.trim(),
                          businessName: guestSponsorBrand.trim(),
                          prizeDescription: guestSponsorItem.trim() || 'Table Sponsorship / Donated Prize',
                          pledgeDollars: Math.max(0, Number(guestSponsorDollars) || 250),
                          email: isEm ? rawContact : '',
                          phone: isEm ? '' : rawContact,
                          smsOptIn: !isEm,
                          honeypot,
                          website_url: honeypot,
                          elapsedMs: Date.now() - mountedAtRef.current,
                        }),
                      });
                      const body = await res.json().catch(() => ({}));
                      if (!res.ok || !body?.ok) {
                        setGuestSponsorErr(body?.error || 'Could Not Submit Sponsor Pledge.');
                      } else {
                        setGuestSponsorDone(true);
                      }
                    } catch {
                      setGuestSponsorErr('Network Error Submitting Guest Sponsor Pledge.');
                    } finally {
                      setGuestSponsorBusy(false);
                    }
                  }}
                  style={{ display: 'grid', gap: '8px' }}
                >
                  <input
                    type="text"
                    required
                    value={guestSponsorBrand}
                    onChange={(e) => setGuestSponsorBrand(e.target.value)}
                    placeholder="Business, Brand, Or Donor Name"
                    aria-label="Business, Brand, Or Donor Name"
                    style={{ minHeight: '44px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.3)', background: '#070b14', color: '#f8fafc', padding: '0 12px', fontSize: '16px' }}
                  />
                  <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '8px' }}>
                    <input
                      type="text"
                      value={guestSponsorItem}
                      onChange={(e) => setGuestSponsorItem(e.target.value)}
                      placeholder="Table Sponsorship Or Donated Prize"
                      aria-label="Table Sponsorship Or Donated Prize"
                      style={{ minHeight: '44px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.3)', background: '#070b14', color: '#f8fafc', padding: '0 12px', fontSize: '16px' }}
                    />
                    <input
                      type="number"
                      min="0"
                      value={guestSponsorDollars}
                      onChange={(e) => setGuestSponsorDollars(e.target.value)}
                      placeholder="Value ($)"
                      aria-label="Pledge Value Dollars"
                      style={{ minHeight: '44px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.3)', background: '#070b14', color: '#f8fafc', padding: '0 12px', fontSize: '16px' }}
                    />
                  </div>
                  <input
                    type="text"
                    required
                    value={guestSponsorContact}
                    onChange={(e) => setGuestSponsorContact(e.target.value)}
                    placeholder="Email Or Mobile Phone"
                    aria-label="Sponsor Email Or Mobile Phone"
                    style={{ minHeight: '44px', borderRadius: '10px', border: '1px solid rgba(148,184,224,0.3)', background: '#070b14', color: '#f8fafc', padding: '0 12px', fontSize: '16px' }}
                  />
                  {guestSponsorErr ? <div role="alert" style={{ fontSize: '12.5px', fontWeight: 800, color: '#fca5a5' }}>{guestSponsorErr}</div> : null}
                  <button
                    type="submit"
                    disabled={guestSponsorBusy}
                    style={{ minHeight: '44px', borderRadius: '10px', border: 'none', background: '#1d4ed8', color: '#f8fafc', fontWeight: 900, fontSize: '13.5px', cursor: guestSponsorBusy ? 'wait' : 'pointer' }}
                  >
                    {guestSponsorBusy ? 'Sending To Host...' : 'Send Sponsor Or Prize Pledge To Host'}
                  </button>
                </form>
              ) : null}
            </div>

            {/* VIRAL CONVERSION CARDS: AI HORSES WARMUP & CLONE HOST CLOCK */}
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(min(100%, 240px), 1fr))',
                gap: '10px',
              }}
            >
              <a
                href={buildWaitlistWarmupArenaHref(activeCode, onlineWarmupClubUrl)}
                style={{
                  background: '#0c192e',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  borderRadius: '14px',
                  padding: '14px',
                  textDecoration: 'none',
                  color: '#f8fafc',
                  display: 'grid',
                  gap: '6px',
                }}
              >
                <span style={{ fontSize: '11px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
                  Club Arena Warmup Suite
                </span>
                <strong style={{ fontSize: '14.5px', fontWeight: 900 }}>
                  {"Practice Tonight's Blinds Against AI Horses In Club Arena"}
                </strong>
              </a>

              <Link
                href={`/start/home-game?ref=${encodeURIComponent(activeCode)}&title=My%20Home%20Game`}
                style={{
                  background: '#081121',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  borderRadius: '14px',
                  padding: '14px',
                  textDecoration: 'none',
                  color: '#f8fafc',
                  display: 'grid',
                  gap: '6px',
                }}
              >
                <span style={{ fontSize: '11px', fontWeight: 900, color: '#5cc8fb', textTransform: 'uppercase' }}>
                  Zero-Cost Host Cloning
                </span>
                <strong style={{ fontSize: '14.5px', fontWeight: 900 }}>
                  Run This Same Live Clock At Your Own Home Game
                </strong>
              </Link>
            </div>
          </section>

          {/* POST-BUSTOUT RAIL RECOVERY HOOK */}
          <section
            aria-label="Post-Bustout Rail Recovery"
            data-testid="rail-recovery-card"
            style={{
              background: '#081121',
              border: '1.5px solid rgba(56, 189, 248, 0.45)',
              borderRadius: '18px',
              padding: '18px',
              marginBottom: '16px',
              display: 'grid',
              gap: '12px',
              minWidth: 0,
              maxWidth: '100%',
              boxSizing: 'border-box',
            }}
          >
            <div>
              <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase' }}>
                Rail Recovery &amp; Spot Review
              </div>
              <h3 style={{ margin: '4px 0 4px', fontSize: '17px', fontWeight: 900, color: '#f8fafc' }}>
                On Break Or Busted Out? Study Your Spot Or Play A Rescue Hand
              </h3>
              <p style={{ margin: 0, fontSize: '13px', color: '#cbd5e1', lineHeight: 1.45 }}>
                Check Your Exact All-In Equity From That Last Cooler, Jump Into A No-Wait Online Practice Table With AI Horses, Or Find More Games Near You.
              </p>
            </div>

            <div style={{ display: 'grid', gap: '8px' }}>
              <Link
                href={`/tools/odds-calculator?from_table=${encodeURIComponent(activeCode)}&utm_source=table_scan&utm_medium=rail_recovery`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '46px',
                  padding: '0 14px',
                  borderRadius: '12px',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  background: '#1d4ed8',
                  color: '#f8fafc',
                  textDecoration: 'none',
                  fontWeight: 900,
                  fontSize: '13.5px',
                  textAlign: 'center',
                }}
              >
                Run All-In Equity Calculator
              </Link>

              <a
                href={`/hub/club-arena?rescue=1&table=${encodeURIComponent(activeCode)}&horses=1`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '46px',
                  padding: '0 14px',
                  borderRadius: '12px',
                  background: '#38bdf8',
                  color: '#060d1a',
                  textDecoration: 'none',
                  fontWeight: 900,
                  fontSize: '13.5px',
                  textAlign: 'center',
                }}
              >
                Launch Online Practice &amp; Rescue Club
              </a>

              <Link
                href={`/start/play-online?from_table=${encodeURIComponent(activeCode)}&utm_source=table_scan&utm_medium=rail_recovery`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '46px',
                  padding: '0 14px',
                  borderRadius: '12px',
                  border: '1px solid rgba(148, 184, 224, 0.32)',
                  background: '#060d1a',
                  color: '#38bdf8',
                  textDecoration: 'none',
                  fontWeight: 800,
                  fontSize: '13.5px',
                  textAlign: 'center',
                }}
              >
                Find More Local Games &amp; Clubs
              </Link>
            </div>
          </section>

          {/* POST-GAME ECOSYSTEM FLYWHEEL BRIDGES */}
          <section
            style={{
              background: '#111827',
              border: '1px solid rgba(56, 189, 248, 0.28)',
              borderRadius: '18px',
              padding: '18px',
              marginBottom: '20px',
            }}
          >
            <div style={{ fontSize: '12px', fontWeight: 900, color: '#38bdf8', textTransform: 'uppercase', marginBottom: '4px' }}>
              Smarter.Poker Player & League Ecosystem
            </div>
            <h3 style={{ margin: '0 0 12px', fontSize: '16.5px', fontWeight: 900 }}>
              Log Tonight Session, View League Standings, Or Train EV
            </h3>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
              <Link
                href={rewardPack.ecosystemLinks.bankrollPrefillUrl}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '0 10px',
                  borderRadius: '10px',
                  background: 'rgba(56, 189, 248, 0.16)',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  color: '#5cc8fb',
                  textDecoration: 'none',
                  fontWeight: 800,
                  fontSize: '12.5px',
                  textAlign: 'center',
                }}
              >
                Log Session In Bankroll Manager
              </Link>

              <Link
                href={`/league/${encodeURIComponent(activeCode)}`}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '0 10px',
                  borderRadius: '10px',
                  background: 'rgba(56, 189, 248, 0.14)',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  color: '#38bdf8',
                  textDecoration: 'none',
                  fontWeight: 800,
                  fontSize: '12.5px',
                  textAlign: 'center',
                }}
              >
                Season League Standings
              </Link>

              <Link
                href="/hub/poker-academy"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '0 10px',
                  borderRadius: '10px',
                  background: '#070b14',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  color: '#f8fafc',
                  textDecoration: 'none',
                  fontWeight: 800,
                  fontSize: '12.5px',
                  textAlign: 'center',
                }}
              >
                Poker Academy EV Drills
              </Link>

              <Link
                href="/freerolls"
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '0 10px',
                  borderRadius: '10px',
                  background: '#070b14',
                  border: '1px solid rgba(255, 255, 255, 0.14)',
                  color: '#f8fafc',
                  textDecoration: 'none',
                  fontWeight: 800,
                  fontSize: '12.5px',
                  textAlign: 'center',
                }}
              >
                Daily Online Freerolls
              </Link>

              <Link
                href={`/auth/signup?table=${encodeURIComponent(activeCode)}`}
                style={{
                  gridColumn: '1 / -1',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  minHeight: '44px',
                  padding: '0 12px',
                  borderRadius: '10px',
                  background: '#1d4ed8',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  color: '#f8fafc',
                  textDecoration: 'none',
                  fontWeight: 900,
                  fontSize: '13px',
                  textAlign: 'center',
                }}
              >
                Claim Lifetime Player Stats Account
              </Link>
            </div>
          </section>

          <footer style={{ textAlign: 'center', paddingTop: '6px' }}>
            <a
              href={poweredByHref}
              style={{
                color: '#38bdf8',
                fontWeight: 800,
                fontSize: '13px',
                textDecoration: 'none',
              }}
            >
              Powered By Smarter.Poker - Run Your Own No-Cost Live TV Clock &amp; Table Check-In
            </a>
          </footer>
        </div>
      </div>
    </>
  );
}
