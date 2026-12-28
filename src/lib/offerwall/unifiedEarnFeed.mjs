/**
 * Client helpers for the Earn Diamonds task list.
 * GET /api/offerwall/feed returns:
 *   { userId, dailyCap, unlimited, starters: [id],
 *     offers: [NormalizedOffer], completed, inProgress,
 *     failures, providers, cached, generatedAt }
 */

import {
  categoryLabel as baseCategoryLabel,
  statedOfferMinutes,
  normalizeMilestones,
} from './adapters/contract.mjs';
import { EFFORT_LABELS } from './guidance.mjs';
import { cleanMicroTaskTitle, describeMicroTask, plainPartnerText } from './ratings.mjs';
import { SCREENOUT_DISCLOSURE } from './screenout.mjs';
import { dedupeAdjacentOfferArt } from './microTaskArt.mjs';

export { EFFORT_LABELS, dedupeAdjacentOfferArt };

export function formatRemainingClaimCountdown(remainingHours) {
  const hoursFloat = Number(remainingHours);
  if (!Number.isFinite(hoursFloat) || hoursFloat <= 0) return '0h 0m';
  const totalMinutes = Math.max(0, Math.round(hoursFloat * 60));
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return `${hours}h ${mins}m`;
}

export { FEED_PATH } from './feedPath.mjs';
export const LAUNCH_PATH = '/api/offerwall/launch';
export const ACTIVITY_PATH = '/api/offerwall/activity';
export const VIEW_EVENT = 'view';
export const MISSING_CLAIM_PATH = '/api/offerwall/missing-claim';
export const RATE_PATH = '/api/offerwall/rate';
export const SAVED_PATH = '/api/offerwall/saved';
export const PAGE_SIZE = 48;
export const SURVEY_DISCLOSURE = SCREENOUT_DISCLOSURE;

export const FEED_FAVORITES_KEY = 'smarter-earn-feed-favorites';
export const FEED_STARTED_KEY = 'smarter-earn-feed-started';

export function categoryLabel(id) {
  return id === 'signups' ? 'Sign-Ups' : baseCategoryLabel(id);
}

function finiteNumber(value) {
  if (value === null || value === undefined || value === '') return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

export function diamondsOf(offer) {
  const amount = finiteNumber(offer?.payoutDiamonds ?? offer?.diamonds);
  return amount === null ? 0 : Math.max(0, Math.floor(amount));
}

/** Minutes the task takes, or null when nobody has said. */
export function minutesOf(offer) {
  const amount = finiteNumber(offer?.estimatedMinutes);
  if (amount !== null && amount > 0) return amount;
  return statedOfferMinutes(offer);
}

/** "8 Min", "Partner: 8 Min", or an empty string when the time is unknown. */
export function minutesLabel(offer) {
  const labeled = String(offer?.timeLabel || '').trim();
  if (labeled) return labeled;
  const minutes = minutesOf(offer);
  if (minutes === null) return '';
  const shown = `${Math.max(1, Math.round(minutes))} Min`;
  return offer?.timeSource === 'partner' ? `Partner: ${shown}` : shown;
}

/** Average player stars, or null when no player has rated the task. */
export function playerStarsOf(offer) {
  const rating = finiteNumber(offer?.rating);
  const count = finiteNumber(offer?.ratingCount ?? offer?.rating_count);
  if (rating === null || rating < 1 || rating > 5 || count === null || count < 1) return null;
  return Math.round(rating * 10) / 10;
}

export function ratingCountLabel(offer) {
  const count = Math.floor(Number(offer?.ratingCount) || 0);
  return `${count.toLocaleString('en-US')} Player Rating${count === 1 ? '' : 's'}`;
}

export function isSurveyOffer(offer) {
  return String(offer?.category || '') === 'surveys' || offer?.kind === 'wall';
}

const FEATURED_SURVEY_TITLE = /smarter\.?poker\s+player\s+survey/i;
const HOSTED_WALL_HOST = /(^|\.)(admantum\.com|offerwall\.gg|rewardtym\.online)$/i;
const PAYMENT_REQUIRED = /\b(credit\s*card|deposit|purchase|buy\s+now|subscribe|subscription|paid\s+trial|payment\s+required|requires?\s+payment|wager|loans?|mortgages?|refi(?:nance|nancing|menow)?|cash\s+advances?|credit\s+genie|klover|link\s+your\s+bank\s+account|(?:insurance|auto|car|home|life|health)\s+quote|get\s+an?\s+(?:(?:auto|car|home|life|health|insurance)\s+)?quote|(?:check|try|trial|sign\s*up)\b[^.]{0,40}\bfor\s+\$\d+)/i;
const GAMBLING_TEXT = /\b(gambling|casino|sportsbook|slot\s*machine|slots?\b|poker\s*room|real[\s-]?money|win\s+real\s+(?:cash|money)|sweepstakes?|betting|wager|place\s+your\s+bets?|roulette|blackjack|lottery|zerdice)\b/i;
const THIRD_PARTY_AD_TEXT = /\b(banner\s*ad|display\s*ad|third[\s-]?party\s*ad|interstitial\s*ad|pop[\s-]?under|advertisement|zerads)\b/i;

export function isFeaturedPlayerSurvey(offer) {
  if (!offer || typeof offer !== 'object') return false;
  if (offer.featured === true && isSurveyOffer(offer)) return true;
  const provider = String(offer.provider || '').trim().toLowerCase();
  if (
    provider === 'smarterpoker'
    || provider === 'smarter'
    || provider === 'player-survey'
    || provider === 'smarter-survey'
  ) {
    return true;
  }
  return FEATURED_SURVEY_TITLE.test(String(offer.title || ''));
}

export function isOfferwallGgHostedWallUrl(raw) {
  try {
    const url = new URL(String(raw || ''));
    if (!/(^|\.)offerwall\.gg$/i.test(url.hostname)) return false;
    return /^\/wall\/[^/]+\/?$/i.test(url.pathname);
  } catch {
    return false;
  }
}

export function isHostedWallOffer(offer) {
  if (!offer || typeof offer !== 'object') return false;
  const provider = String(offer.provider || '').trim().toLowerCase();
  if (
    offer.kind === 'wall'
    && (
      provider === 'admantum'
      || provider === 'offerwallgg'
      || provider === 'rewardtym'
      || provider === 'gemiad'
      || provider === 'mylead'
    )
  ) {
    return true;
  }
  if (isOfferwallGgHostedWallUrl(offer.clickUrl)) return true;
  try {
    const url = new URL(String(offer.clickUrl || ''));
    const host = url.hostname.toLowerCase();
    if (HOSTED_WALL_HOST.test(host) && offer.kind === 'wall') return true;
    if (provider === 'admantum' && /(^|\.)admantum\.com$/i.test(host) && /\/offers\/?$/i.test(url.pathname)) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function offerText(offer) {
  return `${offer?.title || ''} ${offer?.description || ''} ${offer?.category || ''}`;
}

export function isGamblingOffer(offer) {
  return GAMBLING_TEXT.test(offerText(offer));
}

export function isThirdPartyAdOffer(offer) {
  return THIRD_PARTY_AD_TEXT.test(offerText(offer));
}

export function offerRequiresPayment(offer) {
  if (!offer || typeof offer !== 'object') return false;
  if (offer.requiresPayment === true || offer.paymentRequired === true) return true;
  return PAYMENT_REQUIRED.test(`${offer.title || ''} ${offer.description || ''}`);
}

export function keepFeedOffer(offer) {
  if (!offer) return false;
  if (isFeaturedPlayerSurvey(offer)) return true;
  if (isHostedWallOffer(offer)) return false;
  if (offerRequiresPayment(offer)) return false;
  if (isGamblingOffer(offer)) return false;
  if (isThirdPartyAdOffer(offer)) return false;
  return true;
}

export function pinFeaturedSurvey(offers) {
  const rows = Array.isArray(offers) ? [...offers] : [];
  const featured = [];
  const rest = [];
  for (const offer of rows) {
    if (isFeaturedPlayerSurvey(offer)) featured.push(offer);
    else rest.push(offer);
  }
  return [...featured, ...rest];
}

export function offerMatchesSearch(offer, query) {
  const needle = String(query || '').trim().toLowerCase();
  if (!needle) return true;
  const hay = `${offer?.title || ''} ${offer?.description || ''} ${offer?.category || ''} ${offer?.providerName || ''} ${offer?.provider || ''}`.toLowerCase();
  return hay.includes(needle);
}

export function hideCompletedOffers(offers, completed = []) {
  const done = new Set(
    (Array.isArray(completed) ? completed : [])
      .filter((row) => String(row?.status || '') !== 'reversed')
      .map((row) => String(row?.id || row?.offerId || row?.offer_id || '').trim())
      .filter(Boolean),
  );
  return (Array.isArray(offers) ? offers : []).filter((offer) => {
    if (!offer) return false;
    if (offer.repeatable) return true;
    return !done.has(String(offer.id || ''));
  });
}

/** Diamonds really arrived for this finished task. */
export function wasPaid(row) {
  if (!(row?.diamonds > 0)) return false;
  return row.stage ? row.stage === 'paid' || row.stage === 'screened_out' : row.status !== 'reversed';
}

/** A newer feed over the one on screen. A history that could not be read is not an empty one. */
export function newerFeed(held, next) {
  if (!next.historyUnread || !held || held.userId !== next.userId) return next;
  const started = new Set(held.inProgress.map((item) => item.id));
  return {
    ...next,
    offers: hideCompletedOffers(next.offers, held.completed)
      .map((offer) => (started.has(offer.id) ? { ...offer, inProgress: true } : offer)),
    completed: held.completed,
    inProgress: held.inProgress,
    holds: held.holds,
    streak: held.streak,
    starters: held.starters,
    because: held.because,
    historyUnread: held.historyUnread,
  };
}

export function stepsOf(offer) {
  if (Array.isArray(offer?.milestones) && offer.milestones.length > 0) {
    return offer.milestones
      .map((m) => {
        const title = String(m?.title || '').trim();
        const pts = Math.max(0, Math.floor(Number(m?.payoutDiamonds) || 0));
        if (!title) return '';
        return pts > 0 ? `${title} (+${pts} Diamonds)` : title;
      })
      .filter(Boolean);
  }
  const raw = offer?.steps ?? offer?.requirements ?? offer?.instructions;
  if (Array.isArray(raw)) {
    return raw.map((item) => String(item || '').trim()).filter(Boolean);
  }
  const text = plainPartnerText(raw);
  if (text) return [text];
  const description = String(offer?.description || '').trim();
  return description ? [description] : [];
}

export function providerVia(offer, providers = []) {
  const named = String(offer?.providerName || '').trim();
  if (named) return named;
  const id = String(offer?.provider || '').trim();
  const match = (Array.isArray(providers) ? providers : []).find((row) => row && row.id === id);
  return String(match?.name || id).trim();
}

/** What the server says a task takes. Nothing is worked out here. */
function guidanceOf(input) {
  const first = input.firstPayout && typeof input.firstPayout === 'object' ? input.firstPayout : null;
  const firstDiamonds = Math.floor(finiteNumber(first?.diamonds) || 0);
  const holdDays = Math.floor(finiteNumber(input.holdDays) || 0);
  return {
    effort: Object.hasOwn(EFFORT_LABELS, String(input.effort)) ? String(input.effort) : '',
    firstPayout: firstDiamonds > 0 && first.title ? { title: String(first.title), diamonds: firstDiamonds } : null,
    warnings: Array.isArray(input.warnings) ? input.warnings.map(String) : [],
    toDo: Array.isArray(input.toDo) ? input.toDo.map(String).filter(Boolean) : [],
    moneyTask: Boolean(input.moneyTask),
    holdDays: holdDays > 0 ? holdDays : null,
    deviceMatch: input.deviceMatch !== false,
    paidBefore: Boolean(input.paidBefore),
    // Only our own address: a partner's picture host would see every player.
    appImage: /^\/api\/offerwall\/art\?/.test(String(input.appImage || '')) ? String(input.appImage) : '',
    buys: String(input.buys || '').trim(),
  };
}

export function normalizeOfferRow(input, providers = []) {
  if (!input || typeof input !== 'object') return null;
  const id = String(input.id || '').trim();
  const title = String(input.title || '').trim();
  if (!id || !title) return null;
  const diamonds = diamondsOf(input);
  if (diamonds <= 0) return null;
  const category = String(input.category || 'other');
  const provider = String(input.provider || '').trim();
  const milestones = Array.isArray(input.milestones)
    ? input.milestones
        .map((m, idx) => ({
          ...(m?.id ? { id: String(m.id) } : { id: String(idx + 1) }),
          title: String(m?.title || m?.name || '').trim(),
          payoutDiamonds: Math.max(0, Math.floor(Number(m?.payoutDiamonds ?? m?.diamonds) || 0)),
          paid: Boolean(m?.paid),
        }))
        .filter((m) => m.title)
    : normalizeMilestones(input.events, {}, provider).map((m) => ({ ...m, paid: false }));
  const paidMilestonesCount = finiteNumber(input.paidMilestonesCount) !== null
    ? Math.max(0, Math.floor(Number(input.paidMilestonesCount)))
    : milestones.filter((m) => m.paid).length;
  const typicalCreditMinutes = finiteNumber(input.typicalCreditMinutes);
  const fastCredit = Boolean(input.fastCredit || (typicalCreditMinutes !== null && typicalCreditMinutes > 0 && typicalCreditMinutes <= 15));
  const estimatedMinutes = minutesOf(input);
  const previousPayoutRaw = finiteNumber(input.previousPayoutDiamonds ?? input.previous_payout_diamonds);
  const previousPayoutDiamonds = previousPayoutRaw !== null && previousPayoutRaw > 0
    ? Math.floor(previousPayoutRaw)
    : null;
  const cleanTitle = cleanMicroTaskTitle(title);
  const rating = playerStarsOf(input);
  const ratingCount = rating === null ? 0 : Math.floor(Number(input.ratingCount ?? input.rating_count));
  const description = describeMicroTask({
    ...input,
    id,
    provider,
    title: cleanTitle,
    category,
    payoutDiamonds: diamonds,
    estimatedMinutes,
    milestones,
  });
  return {
    id,
    provider,
    title: cleanTitle,
    description,
    details: String(input.details || '').trim(),
    listingProof: String(input.listingProof || ''),
    image: String(input.image || '').trim(),
    partnerImage: String(input.partnerImage || '').trim(),
    category,
    payoutDiamonds: diamonds,
    estimatedMinutes,
    timeSource: String(input.timeSource || (estimatedMinutes === null ? 'unknown' : 'partner')),
    timeLabel: String(input.timeLabel || '').trim(),
    successRate: finiteNumber(input.successRate),
    successSource: String(input.successSource || 'unknown'),
    successLabel: String(input.successLabel || '').trim(),
    valueScore: finiteNumber(input.valueScore),
    qualityScore: finiteNumber(input.qualityScore),
    thumbsUp: Math.max(0, Math.floor(finiteNumber(input.thumbsUp) || 0)),
    thumbsDown: Math.max(0, Math.floor(finiteNumber(input.thumbsDown) || 0)),
    funnel: input.funnel && typeof input.funnel === 'object' ? {
      viewed: Math.max(0, Math.floor(finiteNumber(input.funnel.viewed) || 0)),
      clicked: Math.max(0, Math.floor(finiteNumber(input.funnel.clicked) || 0)),
      started: Math.max(0, Math.floor(finiteNumber(input.funnel.started) || 0)),
      credited: Math.max(0, Math.floor(finiteNumber(input.funnel.credited) || 0)),
    } : null,
    serverRank: finiteNumber(input.serverRank),
    devices: Array.isArray(input.devices) ? input.devices.map(String) : [],
    repeatable: Boolean(input.repeatable),
    clickUrl: String(input.clickUrl || '').trim(),
    kind: input.kind === 'wall' ? 'wall' : 'offer',
    providerName: providerVia({ ...input, provider }, providers),
    pending: Boolean(input.pending),
    completed: Boolean(input.completed),
    inProgress: Boolean(input.inProgress || input.in_progress),
    featured: Boolean(input.featured),
    ...guidanceOf(input),
    payoutBoosted: Boolean(input.payoutBoosted),
    previousPayoutDiamonds,
    endingSoon: Boolean(input.endingSoon),
    previouslyInstalled: Boolean(input.previouslyInstalled),
    rating,
    ratingCount,
    playerRatingsCount: Math.max(0, Math.floor(finiteNumber(input.playerRatingsCount) || 0)),
    userRating: finiteNumber(input.userRating),
    typicalCreditMinutes: typicalCreditMinutes !== null && typicalCreditMinutes > 0 ? Math.round(typicalCreditMinutes) : null,
    fastCredit,
    paidMilestonesCount,
    milestones,
    steps: stepsOf({ ...input, description, milestones }),
  };
}

function asList(value) {
  return Array.isArray(value) ? value : [];
}

export function readFeedPayload(payload) {
  const source = payload && typeof payload === 'object' ? payload : {};
  const providers = asList(source.providers).map((row) => ({
    id: String(row?.id || '').trim(),
    name: String(row?.name || row?.id || '').trim(),
    ok: row?.ok !== false,
    count: Number.isFinite(Number(row?.count)) ? Number(row.count) : 0,
  })).filter((row) => row.id);
  const featuredRow = source.featured ? normalizeOfferRow(source.featured, providers) : null;
  const offers = asList(source.offers)
    .map((row) => normalizeOfferRow(row, providers))
    .filter(Boolean)
    .filter(keepFeedOffer);
  if (featuredRow && keepFeedOffer(featuredRow) && !offers.some((offer) => offer.id === featuredRow.id)) {
    offers.unshift(featuredRow);
  }
  const pending = asList(source.pending).map((row) => normalizeOfferRow(row, providers)).filter(Boolean);
  const pendingIds = new Set(pending.map((offer) => offer.id));
  const completed = asList(source.completed).map((row, index) => ({
    id: String(row?.id || row?.offerId || row?.offer_id || `completed-${index}`),
    provider: String(row?.provider || '').trim(),
    title: String(row?.title || 'Offer'),
    diamonds: Math.max(0, Math.floor(finiteNumber(row?.payoutDiamonds ?? row?.diamonds) || 0)),
    status: String(row?.status || 'credited'),
    stage: String(row?.stage || ''),
    stageNote: String(row?.stageNote || ''),
    completedAt: row?.completedAt || row?.createdAt || row?.created_at || '',
    createdAt: row?.createdAt || row?.completedAt || row?.created_at || '',
    providerName: providerVia(row, providers),
  }));
  const inProgress = asList(source.inProgress).map((row, index) => {
    const provider = String(row?.provider || '').trim();
    const rawId = String(row?.id || row?.offerId || row?.offer_id || `in-progress-${index}`);
    const fullId = provider && !rawId.startsWith(`${provider}:`) ? `${provider}:${rawId}` : rawId;
    const matchedOffer = offers.find((o) => o.id === fullId) || null;
    const payoutDiamonds = Math.max(
      0,
      Math.floor(finiteNumber(row?.payoutDiamonds ?? row?.diamonds ?? matchedOffer?.payoutDiamonds) || 0),
    );
    return {
      id: fullId,
      offerId: String(row?.offerId || row?.offer_id || rawId).replace(new RegExp(`^${provider}:`), ''),
      provider,
      providerName: providerVia({ ...row, provider }, providers),
      title: String(row?.title || matchedOffer?.title || 'Micro Task'),
      category: String(row?.category || matchedOffer?.category || 'other'),
      payoutDiamonds,
      diamonds: payoutDiamonds,
      estimatedMinutes: minutesOf(row) ?? matchedOffer?.estimatedMinutes ?? null,
      startedAt: String(row?.startedAt || row?.created_at || ''),
      ageHours: finiteNumber(row?.ageHours) || 0,
      remainingClaimHours: finiteNumber(row?.remainingClaimHours) !== null
        ? Math.max(0, Number(row.remainingClaimHours))
        : Math.max(0, Math.round((24 - (finiteNumber(row?.ageHours) || 0)) * 10) / 10),
      typicalCreditMinutes: finiteNumber(row?.typicalCreditMinutes) ?? matchedOffer?.typicalCreditMinutes ?? null,
      canClaimMissing: Boolean(row?.canClaimMissing),
      claimSubmitted: Boolean(row?.claimSubmitted),
      ticket: String(row?.ticket || ''),
      ticketStatus: String(row?.ticketStatus || ''),
      ticketStatusWords: String(row?.ticketStatusWords || ''),
      stage: String(row?.stage || ''),
      stageNote: String(row?.stageNote || ''),
      releaseAt: row?.releaseAt || null,
      milestones: Array.isArray(row?.milestones) && row.milestones.length > 0
        ? row.milestones
        : (matchedOffer?.milestones || []),
      paidMilestones: finiteNumber(row?.paidMilestones ?? row?.paidMilestonesCount)
        ?? matchedOffer?.paidMilestonesCount
        ?? 0,
      paidMilestonesCount: finiteNumber(row?.paidMilestonesCount ?? row?.paidMilestones)
        ?? matchedOffer?.paidMilestonesCount
        ?? 0,
      creditedDiamonds: Math.max(0, Math.floor(finiteNumber(row?.creditedDiamonds) || 0)),
      deadlineAt: row?.deadlineAt || null,
      timeLeftWords: String(row?.timeLeftWords || ''),
      deadlineListed: row?.deadlineListed === true,
      image: String(row?.image || matchedOffer?.image || '').trim(),
      startUrl: String(row?.startUrl || row?.clickUrl || matchedOffer?.clickUrl || '').trim(),
      clickUrl: String(row?.startUrl || row?.clickUrl || matchedOffer?.clickUrl || '').trim(),
    };
  });
  const inProgressIds = new Set(inProgress.map((item) => item.id));
  const visible = hideCompletedOffers(offers, completed);
  const marked = visible.map((offer) => ({
    ...offer,
    ...(pendingIds.has(offer.id) || offer.pending ? { pending: true } : {}),
    ...(inProgressIds.has(offer.id) || offer.inProgress ? { inProgress: true } : {}),
  }));
  const earnedRaw = finiteNumber(source.earnedToday);
  const dailyCapRaw = finiteNumber(source.dailyCap);
  const dailyCap = dailyCapRaw !== null && dailyCapRaw > 0 ? Math.floor(dailyCapRaw) : null;
  const unlimited = source.unlimited === true || dailyCap === null;
  const failures = asList(source.failures).map((row) => ({
    provider: String(row?.provider || '').trim(),
    error: String(row?.error || '').trim(),
  })).filter((row) => row.provider);
  const streakSource = source.streak && typeof source.streak === 'object' ? source.streak : null;
  const streak = {
    currentDays: Math.max(0, Math.floor(finiteNumber(streakSource?.currentDays) || 0)),
    nextMilestoneDays: Math.max(0, Math.floor(finiteNumber(streakSource?.nextMilestoneDays) || 0)),
    nextBonusDiamonds: Math.max(0, Math.floor(finiteNumber(streakSource?.nextBonusDiamonds) || 0)),
    earnedTodayCount: Math.max(0, Math.floor(finiteNumber(streakSource?.earnedTodayCount) || 0)),
    nextDailyDiamonds: Math.max(0, Math.floor(finiteNumber(streakSource?.nextDailyDiamonds) || 0)),
    dailyBonusDiamonds: Math.max(0, Math.floor(finiteNumber(streakSource?.dailyBonusDiamonds) || 0)),
  };
  const refSource = source.referralProgress && typeof source.referralProgress === 'object' ? source.referralProgress : null;
  const referralProgress = {
    totalInvited: Math.max(0, Math.floor(finiteNumber(refSource?.totalInvited) || 0)),
    verifiedCount: Math.max(0, Math.floor(finiteNumber(refSource?.verifiedCount) || 0)),
    paidCount: Math.max(0, Math.floor(finiteNumber(refSource?.paidCount) || 0)),
    chipsPaid: Math.max(0, Math.floor(finiteNumber(refSource?.chipsPaid) || 0)),
  };
  const anomalies = asList(source.anomalies);
  return {
    userId: String(source.userId || ''),
    saved: source.savedKnown === true && Array.isArray(source.saved) ? source.saved.map(String) : null,
    featured: featuredRow && keepFeedOffer(featuredRow) ? featuredRow : marked.find(isFeaturedPlayerSurvey) || null,
    // The feed's own order: easy first, and real players' paid tasks before others.
    offers: pinFeaturedSurvey(marked),
    starters: asList(source.starters).map(String),
    because: source.because?.title && asList(source.because.offerIds).length > 0
      ? { title: String(source.because.title), offerIds: source.because.offerIds.map(String) } : null,
    surveysPending: source.surveysPending === true,
    historyUnread: source.historyKnown === false,
    storeSafe: source.storeSafe === true,
    deviceTestKit: source.deviceTestKit && source.deviceTestKit.visible === true ? source.deviceTestKit : null,
    diamondsTermsAccepted: source.diamondsTermsAccepted === true,
    surveyMatchOptIn: source.surveyMatchOptIn === true,
    bigOfferOptIn: source.bigOfferOptIn === true,
    leaderboardOptOut: source.leaderboardOptOut === true,
    comebackOptOut: source.comebackOptOut === true,
    featuredDaily: source.featuredDaily && source.featuredDaily.offer ? source.featuredDaily : null,
    leaderboard: asList(source.leaderboard),
    leaderboardWeekStart: String(source.leaderboardWeekStart || ''),
    spendOptions: asList(source.spendOptions),
    chipMilestones: asList(source.chipMilestones),
    chipRate: Math.max(0, Math.floor(finiteNumber(source.chipRate) || 0)),
    comebackNudge: source.comebackNudge && source.comebackNudge.title ? source.comebackNudge : null,
    pending,
    inProgress,
    completed,
    holds: asList(source.holds).map((row, index) => ({
      id: String(row?.id || `hold-${index}`),
      provider: String(row?.provider || '').trim(),
      offerId: String(row?.offerId || row?.offer_id || ''),
      title: String(row?.title || 'Micro Task'),
      diamonds: Math.max(0, Math.floor(finiteNumber(row?.diamonds) || 0)),
      status: String(row?.status || ''),
      releaseAt: row?.releaseAt || row?.release_at || null,
      createdAt: row?.createdAt || row?.created_at || '',
      transactionId: String(row?.transactionId || row?.transaction_id || ''),
    })),
    streak,
    referralProgress,
    anomalies,
    availableCount: marked.length,
    earnedToday: earnedRaw === null ? null : Math.max(0, Math.floor(earnedRaw)),
    dailyCap,
    unlimited,
    failures,
    providers,
    cached: Boolean(source.cached),
    generatedAt: String(source.generatedAt || ''),
  };
}

// ---------------------------------------------------------------------------
// The keys over the list. One is lit at a time and there is nothing else to set
// (Dan, 2026-12-25: "AS EASY AND SIMPLE TO USE AS POSSIBLE").
// ---------------------------------------------------------------------------

export const TASK_KEYS = Object.freeze([
  Object.freeze({ id: 'easy', label: 'Easy', none: 'No Easy Tasks' }),
  Object.freeze({ id: 'top', label: 'Highest Pay', none: 'No Tasks' }),
  Object.freeze({ id: 'games', label: 'Games', none: 'No Games' }),
  Object.freeze({ id: 'surveys', label: 'Surveys', none: 'No Surveys' }),
  Object.freeze({ id: 'saved', label: 'Saved', none: 'No Saved Tasks' }),
]);

const KEY_SHOWS = {
  easy: (offer) => offer.effort === 'easy' || isFeaturedPlayerSurvey(offer),
  top: () => true,
  games: (offer) => offer.category === 'games',
  surveys: (offer) => offer.category === 'surveys',
  saved: (offer, saved) => saved.has(offer.id),
};

/** Saved appears once something is saved. Easy needs a feed that says how much work a task is. */
export function shownTaskKeys(offers, savedIds = []) {
  const rows = asList(offers);
  const saved = new Set(savedIds);
  return TASK_KEYS.filter(({ id }) => (id !== 'easy' || rows.some((offer) => offer.effort))
    && (id !== 'saved' || rows.some((offer) => saved.has(offer.id))));
}

/**
 * The key the list opens on: Easy when it holds a task besides our own survey that this
 * player can do here, and Highest Pay otherwise. Opened on the survey alone, the list read
 * as "no tasks" to a player who had seventeen others (live check, 2026-12-27).
 */
export function openingTaskKey(feed) {
  const easy = hideCompletedOffers(feed?.offers, feed?.completed).some((offer) => offer.effort === 'easy'
    && offer.deviceMatch !== false && !isFeaturedPlayerSurvey(offer));
  return easy ? 'easy' : 'top';
}

/**
 * The tasks under one key, and how many more another device could do. A search
 * looks through every task, whichever key is lit.
 */
export function listTasks(feed, { key = 'easy', query = '', savedIds = [], allDevices = false, surveyFirst = false } = {}) {
  const saved = new Set(savedIds);
  const searching = Boolean(String(query).trim());
  const wanted = hideCompletedOffers(feed?.offers, feed?.completed)
    .filter((offer) => (searching ? offerMatchesSearch(offer, query) : KEY_SHOWS[key](offer, saved)));
  const tasks = allDevices ? wanted : wanted.filter((offer) => offer.deviceMatch !== false);
  if (key === 'top' && !searching) {
    const lead = (offer) => Number(surveyFirst && isFeaturedPlayerSurvey(offer));
    tasks.sort((a, b) => lead(b) - lead(a) || diamondsOf(b) - diamondsOf(a) || a.id.localeCompare(b.id));
  }
  return { tasks: dedupeAdjacentOfferArt(tasks), elsewhere: wanted.length - tasks.length };
}

/** The first task the feed picked for a first win, or null when it picked none. */
export function nextEasyTask(feed) {
  return (feed?.starters || []).map((id) => feed.offers.find((offer) => offer.id === id)).find(Boolean) || null;
}

/** Tasks like the one that paid this player last, still open and doable here. */
export function becausePicks(feed) {
  return (feed?.because?.offerIds || [])
    .map((id) => feed.offers.find((offer) => offer.id === id))
    .filter((offer) => offer && offer.deviceMatch !== false && !offer.inProgress);
}

/** Links saved before December 25, 2026 carry ?category=, ?sort= or ?quick=. '' opens the first key. */
export function taskKeyFromLink(search) {
  const params = new URLSearchParams(search || '');
  const quick = params.get('quick');
  if (quick === 'saved') return 'saved';
  const category = params.get('category');
  if (category === 'games' || category === 'surveys') return category;
  return quick === 'high_reward' || /^reward(?:_desc)?$/.test(params.get('sort') || '') ? 'top' : '';
}

/** /hub/smarter-rewards?offer=<id>, and the older filter links, belong to the Earn Diamonds list. */
export function isTaskListLink(query) {
  return ['offer', 'category', 'sort', 'quick'].some((name) => Boolean(query?.[name]));
}

export const taskLink = (offer) => `/hub/smarter-rewards?offer=${encodeURIComponent(offer.id)}`;

/** "Get Paid: 38 Diamonds When The Partner Confirms", or what pays first when that is known. */
export function payLine(offer) {
  const first = offer?.firstPayout;
  if (first && first.diamonds < diamondsOf(offer)) {
    const place = /^(?:Reach(?:ed)? )?((?:Level|Stage|Wave|Round|Chapter) \S+)$/i.exec(first.title);
    return `First Payout: ${first.diamonds.toLocaleString('en-US')} Diamonds${place ? ` At ${place[1]}` : `, ${first.title}`}`;
  }
  return `Get Paid: ${diamondsOf(offer).toLocaleString('en-US')} Diamonds ${isFeaturedPlayerSurvey(offer) ? 'As Soon As You Finish' : 'When The Partner Confirms'}`;
}

export function holdLine(offer) {
  return offer?.holdDays ? `Large Reward: Arrives After A ${offer.holdDays} Day Check` : '';
}

const PHONES = ['ios', 'android'];

/** The feed says it does not run here, this is not a phone, and it runs on one. */
export function needsPhone(offer, userAgent = globalThis.navigator?.userAgent || '') {
  return offer?.deviceMatch === false && !/iphone|ipad|ipod|android/i.test(userAgent)
    && (offer.devices || []).some((device) => PHONES.includes(String(device).toLowerCase()));
}

export function phoneLine(offer) {
  const devices = (offer?.devices || []).map((device) => String(device).toLowerCase());
  if (PHONES.every((device) => devices.includes(device))) return 'Runs On A Phone';
  return devices.includes('ios') ? 'Runs On An iPhone Or iPad' : 'Runs On An Android Phone';
}
