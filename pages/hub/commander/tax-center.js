/**
 * Player Self-Service Certified Annual Win/Loss & W-2G Tax Center + Satellite Vouchers
 * /hub/commander/tax-center
 * Multi-venue Cash + Tournament Ledger, Tamper-Evident VER-TAX-* HMAC CPA Verification,
 * Certified CSV Export, Print View, Statement Code Verifier, & Online-to-Live SAT-ARENA-* / SAT-* Vouchers
 */
import { useState, useCallback } from 'react';
import dynamic from 'next/dynamic';
import useSWR from 'swr';
import { useRouter } from 'next/router';
import SEOHead from '../../../src/components/seo/SEOHead';
import {
  ArrowLeft,
  FileText,
  Download,
  Printer,
  ShieldCheck,
  Search,
  Copy,
  CheckCircle,
  AlertCircle,
  Loader2,
  Ticket,
  Building2,
  DollarSign,
} from 'lucide-react';
import { useRequireAuth, getAccessToken, getFreshAccessToken } from '../../../src/lib/authUtils';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import CommanderPageShell, { commanderPageLayout } from '../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../src/lib/commander/usePlayerLocale';
import { tPlayer } from '../../../src/lib/commander/playerLocaleCatalog';

const PlayerReceiptWalletAndVerifierCard = dynamic(
  () => import('../../../src/components/commander/player/PlayerReceiptWalletAndVerifierCard'),
  { ssr: false }
);

const TAX_CENTER_PRINT_CSS = `
@media print {
  @page { margin: 12mm; }
  html, body, .cmd-page, .cmd-panel, .cmd-inset, header.cmd-header-full, header.cmd-header-bar {
    background: #FFFFFF !important;
    background-color: #FFFFFF !important;
    background-image: none !important;
    color: #000000 !important;
    box-shadow: none !important;
    text-shadow: none !important;
  }
  .cmd-page *, .cmd-panel *, .cmd-inset * {
    color: #000000 !important;
    border-color: #999999 !important;
    box-shadow: none !important;
    text-shadow: none !important;
  }
  .cmd-panel, .cmd-inset, [data-testid^="tracked-cash-session-row-"], [data-testid^="w2g-event-card-"], [data-testid^="satellite-voucher-card-"], [data-testid^="promo-1099-venue-row-"], [data-testid^="signed-receipt-row-"], tr {
    border: 1px solid #999999 !important;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  nav, footer, .cmd-back-row, .sd-header-help, .sd-header-scene-img, [data-no-print="true"], .print\\:hidden, button {
    display: none !important;
  }
  [class*="overflow-"], [class*="max-h-"], .cmd-page, .cmd-panel, main {
    max-height: none !important;
    overflow: visible !important;
  }
}
`;

const SENSITIVE_TIN_KEYS = [
  'tin',
  'ssn',
  'raw_tin',
  'tax_id',
  'taxpayer_tin',
  'tin_ciphertext',
  'tin_encrypted',
  'encrypted_tin',
  'ssn_encrypted',
  'ssn_ciphertext',
  'tin_iv',
  'tin_auth_tag',
  'tin_hash',
  'signature_data',
  'signature_svg',
  'signature_image',
];

function sanitizeTaxAscii(val) {
  return String(val ?? '').replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-');
}

const MEMBER_TAG_RE = /\[member:([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})\]/i;

function readAmountFlexible(dollarsVal, centsVal) {
  if (centsVal !== undefined && centsVal !== null && Number.isFinite(Number(centsVal))) {
    return Number(centsVal) / 100;
  }
  if (dollarsVal !== undefined && dollarsVal !== null && Number.isFinite(Number(dollarsVal))) {
    return Number(dollarsVal);
  }
  return 0;
}

export function extractTrackedCardedCashSessions(rawSource = {}, extraSessions = [], targetYear = null) {
  const root = rawSource?.data && typeof rawSource.data === 'object' ? rawSource.data : (rawSource || {});
  const candidates = [
    ...(Array.isArray(root.tracked_cash_sessions) ? root.tracked_cash_sessions : []),
    ...(Array.isArray(root.cash_sessions) ? root.cash_sessions : []),
    ...(Array.isArray(root.carded_cash_sessions) ? root.carded_cash_sessions : []),
    ...(Array.isArray(root.sessions) ? root.sessions : []),
    ...(Array.isArray(extraSessions) ? extraSessions : []),
  ];

  const seenIds = new Set();
  const rows = [];

  for (let i = 0; i < candidates.length; i += 1) {
    const s = candidates[i];
    if (!s || typeof s !== 'object') continue;

    // Exclude tournament rows if mixed into generic sessions array
    const kind = String(s.session_type || s.entry_type || s.kind || 'cash').toLowerCase();
    if (kind === 'tournament' || kind === 'mtt') continue;

    const sessionDate = s.session_date || s.check_out_at || s.ended_at || s.check_in_at || s.started_at || s.created_at || null;
    if (targetYear && sessionDate) {
      const parsedMs = Date.parse(String(sessionDate));
      if (Number.isFinite(parsedMs)) {
        const rowYear = new Date(parsedMs).getUTCFullYear();
        const localYear = new Date(parsedMs).getFullYear();
        if (rowYear !== Number(targetYear) && localYear !== Number(targetYear)) {
          continue;
        }
      }
    }

    const noteBlob = [s.notes, s.reference, s.description, s.cage_notes, s.member_tag]
      .filter((v) => typeof v === 'string' && v.trim())
      .join(' ');
    const tagMatch = noteBlob.match(MEMBER_TAG_RE);
    const taggedMemberId = tagMatch ? tagMatch[1].toLowerCase() : null;
    const explicitMemberId = s.member_id ? String(s.member_id).trim().toLowerCase() : null;
    const resolvedMemberId = taggedMemberId || explicitMemberId || null;

    const buyinAmount = readAmountFlexible(
      s.buyin_amount ?? s.total_buyin ?? s.buy_in ?? s.cash_buyin ?? s.amount_in,
      s.buyin_cents ?? s.total_buyin_cents ?? s.cash_buyin_cents
    );
    const cashoutAmount = readAmountFlexible(
      s.cashout_amount ?? s.total_cashout ?? s.cash_out ?? s.cash_cashout ?? s.amount_out,
      s.cashout_cents ?? s.total_cashout_cents ?? s.cash_out_cents
    );
    const netCashResult = (
      s.net_cents != null
      || s.net_cash_result != null
      || s.net_result != null
      || s.profit_loss != null
    )
      ? readAmountFlexible(
          s.net_cash_result ?? s.net_result ?? s.profit_loss,
          s.net_cents ?? s.net_cash_cents
        )
      : cashoutAmount - buyinAmount;

    if (buyinAmount === 0 && cashoutAmount === 0 && netCashResult === 0 && !resolvedMemberId) {
      continue;
    }

    const id = String(s.id || s.session_id || `cash-session-${i + 1}`);
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    rows.push({
      id,
      member_id: resolvedMemberId,
      member_tag: resolvedMemberId ? `[member:${resolvedMemberId}]` : null,
      venue_id: s.venue_id ?? null,
      venue_name: sanitizeTaxAscii(s.venue_name || s.poker_venues?.name || 'Club Commander Room'),
      session_date: sessionDate,
      game_type: sanitizeTaxAscii(s.game_type || 'NLH').toUpperCase(),
      stakes: sanitizeTaxAscii(s.stakes || ''),
      buyin_amount: buyinAmount,
      cashout_amount: cashoutAmount,
      net_cash_result: netCashResult,
    });
  }

  return rows;
}

export function extractTournamentTaxEntries(rawSource = {}, targetYear = null) {
  const root = rawSource?.data && typeof rawSource.data === 'object' ? rawSource.data : (rawSource || {});
  const rawList =
    root.tournament_entries
    || root.tournaments
    || root.tournament_ledger
    || root.mtt_entries
    || [];
  if (!Array.isArray(rawList)) return [];

  const rows = [];
  const seen = new Set();
  for (let i = 0; i < rawList.length; i += 1) {
    const t = rawList[i];
    if (!t || typeof t !== 'object') continue;
    const entryDate = t.entry_date || t.event_date || t.scheduled_start || t.created_at || null;
    if (targetYear && entryDate) {
      const ms = Date.parse(String(entryDate));
      if (Number.isFinite(ms)) {
        const utcYr = new Date(ms).getUTCFullYear();
        const locYr = new Date(ms).getFullYear();
        if (utcYr !== Number(targetYear) && locYr !== Number(targetYear)) continue;
      }
    }
    const id = String(t.id || t.entry_id || `tourn-entry-${i + 1}`);
    if (seen.has(id)) continue;
    seen.add(id);

    const buyin = readAmountFlexible(
      t.total_buyin ?? ((Number(t.buyin_amount ?? t.buy_in ?? 0) || 0) + (Number(t.buyin_fee ?? t.fee_amount ?? 0) || 0)),
      t.total_buyin_cents ?? t.buyin_cents
    );
    const payout = readAmountFlexible(
      t.payout_amount ?? t.prize_amount ?? t.winnings ?? t.cashout_amount,
      t.payout_cents ?? t.prize_cents
    );
    const netResult = (t.net_cents != null || t.net_result != null)
      ? readAmountFlexible(t.net_result, t.net_cents)
      : payout - buyin;

    rows.push({
      id,
      tournament_name: sanitizeTaxAscii(t.tournament_name || t.event_name || t.name || 'Club Tournament'),
      venue_name: sanitizeTaxAscii(t.venue_name || t.poker_venues?.name || 'Club Commander Room'),
      entry_date: entryDate,
      finish_position: Number(t.finish_position ?? t.place ?? 0) || null,
      buyin_amount: buyin,
      payout_amount: payout,
      net_result: netResult,
    });
  }
  return rows;
}

export function summarizeW2gFilings(w2gEvents = []) {
  const list = Array.isArray(w2gEvents) ? w2gEvents : [];
  return list.reduce(
    (acc, ev) => ({
      filings_count: acc.filings_count + 1,
      total_gross_winnings: acc.total_gross_winnings + (Number(ev.gross_winnings) || 0),
      total_buyin_deducted: acc.total_buyin_deducted + (Number(ev.buyin_amount) || 0),
      total_net_reportable: acc.total_net_reportable + (Number(ev.net_reportable) || 0),
      total_federal_withholding: acc.total_federal_withholding + (Number(ev.federal_withholding) || 0),
    }),
    {
      filings_count: 0,
      total_gross_winnings: 0,
      total_buyin_deducted: 0,
      total_net_reportable: 0,
      total_federal_withholding: 0,
    }
  );
}

function normalizeW2gTaxEvent(ev, idx = 0) {
  if (!ev || typeof ev !== 'object') return null;

  const readAmount = (dollars, cents) => {
    if (cents !== undefined && cents !== null && Number.isFinite(Number(cents))) return Number(cents) / 100;
    if (dollars !== undefined && dollars !== null && Number.isFinite(Number(dollars))) return Number(dollars);
    return 0;
  };

  const grossWinnings = readAmount(
    ev.gross_winnings ?? ev.payout_amount ?? ev.gross_amount ?? ev.amount,
    ev.gross_amount_cents ?? ev.gross_winnings_cents
  );
  const buyinAmount = readAmount(
    ev.buyin_amount ?? ev.wager_amount ?? ev.buy_in,
    ev.buy_in_cents ?? ev.buyin_amount_cents
  );
  const netReportable = (ev.net_amount_cents != null || ev.net_reportable != null || ev.net_winnings != null || ev.net_amount != null)
    ? readAmount(ev.net_reportable ?? ev.net_winnings ?? ev.net_amount, ev.net_amount_cents)
    : Math.max(0, grossWinnings - buyinAmount);
  const federalWithholding = readAmount(
    ev.federal_withholding ?? ev.tax_withheld ?? ev.withholding_amount,
    ev.withholding_amount_cents ?? ev.federal_withholding_cents
  );

  const candidateLast4 = ev.tin_last4 ?? ev.taxpayer_tin_last4 ?? null;
  const cleanLast4 = candidateLast4 != null && /^\d{4}$/.test(String(candidateLast4).trim())
    ? String(candidateLast4).trim()
    : null;

  const rawSignedAt = ev.signed_at ?? ev.player_signed_at ?? ev.signature_timestamp ?? null;
  const signedMs = rawSignedAt ? Date.parse(String(rawSignedAt)) : NaN;
  const signedAtIso = Number.isFinite(signedMs) ? new Date(signedMs).toISOString() : null;
  const signedDateLabel = signedAtIso
    ? new Date(signedMs).toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      })
    : null;

  const isCertified = Boolean(
    ev.w2g_generated !== false
    || ev.w2g_certified
    || cleanLast4
    || signedAtIso
  );

  const fallbackEventType = ev.event_type
    ? String(ev.event_type).replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())
    : 'Reportable W-2G Event';

  const safeRecord = {
    id: ev.id || `w2g-${idx}`,
    event_name: sanitizeTaxAscii(ev.event_name || ev.tournament_name || ev.description || fallbackEventType),
    venue_name: sanitizeTaxAscii(ev.venue_name || ev.poker_venues?.name || 'Poker Venue'),
    event_date: ev.event_date || ev.reported_at || ev.created_at || null,
    gross_winnings: grossWinnings,
    buyin_amount: buyinAmount,
    net_reportable: netReportable,
    federal_withholding: federalWithholding,
    form_reference: ev.form_reference || ev.form_id || ev.receipt_code || null,
    tin_last4: cleanLast4,
    masked_tin_label: cleanLast4 ? `TIN On File: ***-**-${cleanLast4}` : null,
    signed_at: signedAtIso,
    signed_date_label: signedDateLabel ? `Signed ${signedDateLabel}` : null,
    w2g_certified: isCertified,
  };

  for (const key of SENSITIVE_TIN_KEYS) {
    delete safeRecord[key];
  }
  return safeRecord;
}

const CURRENT_YEAR = new Date().getFullYear();
const AVAILABLE_YEARS = [
  CURRENT_YEAR,
  CURRENT_YEAR - 1,
  CURRENT_YEAR - 2,
  CURRENT_YEAR - 3,
  CURRENT_YEAR - 4,
];

function formatUsd(amount, signed = false) {
  const num = Number(amount);
  if (!Number.isFinite(num)) return '$0.00';
  const absFormatted = Math.abs(num).toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (num < 0) return `-$${absFormatted}`;
  if (signed && num > 0) return `+$${absFormatted}`;
  return `$${absFormatted}`;
}

export function normalizePromo1099MiscYtd(rawPromo, fallbackYear) {
  const src = rawPromo && typeof rawPromo === 'object' && !Array.isArray(rawPromo) ? rawPromo : {};
  const thresholdRaw = Number(src.threshold_usd);
  const thresholdUsd = Number.isFinite(thresholdRaw) && thresholdRaw > 0 ? thresholdRaw : 600;

  let totalUsd = 0;
  if (src.total_cents !== undefined && src.total_cents !== null && Number.isFinite(Number(src.total_cents))) {
    totalUsd = Math.max(0, Number(src.total_cents) / 100);
  } else if (src.total_usd !== undefined && src.total_usd !== null && Number.isFinite(Number(src.total_usd))) {
    totalUsd = Math.max(0, Number(src.total_usd));
  }
  const totalCents = Math.round(totalUsd * 100);
  const tinOnFile = Boolean(src.tin_on_file ?? src.w9_on_file);
  const requiresTin = src.requires_tin !== undefined && src.requires_tin !== null
    ? Boolean(src.requires_tin)
    : totalUsd >= thresholdUsd;

  const stripCurrencyUnitSuffix = (key) =>
    String(key || '')
      .trim()
      .replace(/_(?:cents|usd)$/i, '');

  const formatCategoryLabel = (key) =>
    sanitizeTaxAscii(stripCurrencyUnitSuffix(key) || 'Promotional Award')
      .replace(/[_-]+/g, ' ')
      .replace(/\s+(?:cents|usd)\b$/i, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/\b\w/g, (c) => c.toUpperCase());

  const breakdown = [];
  if (Array.isArray(src.breakdown)) {
    const byBase = new Map();
    src.breakdown.forEach((item, idx) => {
      if (!item || typeof item !== 'object') return;
      const rawCat = String(item.category || item.type || `cat-${idx + 1}`).trim();
      if (SENSITIVE_TIN_KEYS.includes(rawCat)) return;
      const baseKey = stripCurrencyUnitSuffix(rawCat) || `cat-${idx + 1}`;
      if (SENSITIVE_TIN_KEYS.includes(baseKey)) return;
      const hasCents = item.amount_cents != null && Number.isFinite(Number(item.amount_cents));
      const amt = hasCents
        ? Math.max(0, Number(item.amount_cents) / 100)
        : /_cents$/i.test(rawCat) && Number.isFinite(Number(item.amount ?? item.value))
          ? Math.max(0, Number(item.amount ?? item.value) / 100)
          : Math.max(0, Number(item.amount_usd ?? item.total_usd ?? item.amount ?? 0) || 0);
      const rawLabel = item.label || item.category_label;
      const cleanLabel = rawLabel
        ? sanitizeTaxAscii(String(rawLabel).replace(/\s+(?:Cents|Usd|USD)\b$/i, '').trim())
        : formatCategoryLabel(baseKey);
      const count = Math.max(0, Math.trunc(Number(item.count ?? item.awards_count ?? 0) || 0));
      const prev = byBase.get(baseKey);
      if (!prev || hasCents || amt > prev.amount_usd) {
        byBase.set(baseKey, {
          id: sanitizeTaxAscii(baseKey),
          label: cleanLabel || formatCategoryLabel(baseKey),
          amount_usd: Math.round(amt * 100) / 100,
          count: Math.max(count, prev?.count || 0),
        });
      }
    });
    for (const entry of byBase.values()) {
      if (entry.amount_usd > 0) {
        breakdown.push(entry);
      }
    }
  } else if (src.breakdown && typeof src.breakdown === 'object') {
    const rawBreakdown = src.breakdown;
    const baseOrder = [];
    const seenBases = new Set();
    for (const catKey of Object.keys(rawBreakdown)) {
      if (SENSITIVE_TIN_KEYS.includes(catKey)) continue;
      if (/_count$/i.test(catKey)) continue;
      const baseKey = stripCurrencyUnitSuffix(catKey);
      if (!baseKey || SENSITIVE_TIN_KEYS.includes(baseKey)) continue;
      if (!seenBases.has(baseKey)) {
        seenBases.add(baseKey);
        baseOrder.push(baseKey);
      }
    }

    for (const baseKey of baseOrder) {
      const centsKey = `${baseKey}_cents`;
      const usdKey = `${baseKey}_usd`;
      const countKey = `${baseKey}_count`;
      const directVal = rawBreakdown[baseKey];
      const centsVal = rawBreakdown[centsKey];
      const usdVal = rawBreakdown[usdKey];

      let amt = 0;
      let count = Number.isFinite(Number(rawBreakdown[countKey]))
        ? Math.max(0, Math.trunc(Number(rawBreakdown[countKey])))
        : 0;
      let label = formatCategoryLabel(baseKey);

      const objCandidate =
        (directVal && typeof directVal === 'object' ? directVal : null)
        || (centsVal && typeof centsVal === 'object' ? centsVal : null)
        || (usdVal && typeof usdVal === 'object' ? usdVal : null);

      if (objCandidate) {
        amt = objCandidate.amount_cents != null && Number.isFinite(Number(objCandidate.amount_cents))
          ? Math.max(0, Number(objCandidate.amount_cents) / 100)
          : Math.max(0, Number(objCandidate.amount_usd ?? objCandidate.total_usd ?? objCandidate.amount ?? 0) || 0);
        if (objCandidate.label) {
          label = sanitizeTaxAscii(String(objCandidate.label).replace(/\s+(?:Cents|Usd|USD)\b$/i, '').trim()) || label;
        }
        count = Math.max(count, Math.trunc(Number(objCandidate.count ?? objCandidate.awards_count ?? 0) || 0));
      } else if (centsVal !== undefined && centsVal !== null && Number.isFinite(Number(centsVal))) {
        amt = Math.max(0, Number(centsVal) / 100);
      } else if (usdVal !== undefined && usdVal !== null && Number.isFinite(Number(usdVal))) {
        amt = Math.max(0, Number(usdVal));
      } else if (directVal !== undefined && directVal !== null && Number.isFinite(Number(directVal))) {
        amt = Math.max(0, Number(directVal));
      }

      const roundedAmt = Math.round(amt * 100) / 100;
      if (roundedAmt > 0) {
        breakdown.push({
          id: sanitizeTaxAscii(baseKey),
          label,
          amount_usd: roundedAmt,
          count,
        });
      }
    }
  }

  const progressPct = Math.min(100, Math.max(0, Math.round((totalUsd / thresholdUsd) * 1000) / 10));
  const remainingUsd = Math.max(0, Math.round((thresholdUsd - totalUsd) * 100) / 100);

  const venues = [];
  if (Array.isArray(src.venues)) {
    src.venues.forEach((rawVenue, idx) => {
      if (!rawVenue || typeof rawVenue !== 'object' || Array.isArray(rawVenue)) return;
      const cleaned = { ...rawVenue };
      for (const secretKey of SENSITIVE_TIN_KEYS) {
        delete cleaned[secretKey];
      }
      const venueThresholdCentsRaw = Number(cleaned.threshold_cents);
      const venueThresholdUsdRaw = Number(cleaned.threshold_usd);
      const venueThresholdUsd =
        Number.isFinite(venueThresholdCentsRaw) && venueThresholdCentsRaw > 0
          ? venueThresholdCentsRaw / 100
          : Number.isFinite(venueThresholdUsdRaw) && venueThresholdUsdRaw > 0
            ? venueThresholdUsdRaw
            : thresholdUsd;
      const venueThresholdCents = Math.round(venueThresholdUsd * 100);

      let venueYtdUsd = 0;
      if (cleaned.ytd_cents !== undefined && cleaned.ytd_cents !== null && Number.isFinite(Number(cleaned.ytd_cents))) {
        venueYtdUsd = Math.max(0, Number(cleaned.ytd_cents) / 100);
      } else if (cleaned.total_cents !== undefined && cleaned.total_cents !== null && Number.isFinite(Number(cleaned.total_cents))) {
        venueYtdUsd = Math.max(0, Number(cleaned.total_cents) / 100);
      } else if (cleaned.ytd_usd !== undefined && cleaned.ytd_usd !== null && Number.isFinite(Number(cleaned.ytd_usd))) {
        venueYtdUsd = Math.max(0, Number(cleaned.ytd_usd));
      } else if (cleaned.total_usd !== undefined && cleaned.total_usd !== null && Number.isFinite(Number(cleaned.total_usd))) {
        venueYtdUsd = Math.max(0, Number(cleaned.total_usd));
      }
      venueYtdUsd = Math.round(venueYtdUsd * 100) / 100;
      const venueYtdCents = Math.round(venueYtdUsd * 100);
      const venueTinOnFile = Boolean(cleaned.tin_on_file ?? cleaned.w9_on_file);
      const requires1099Misc =
        cleaned.requires_1099_misc !== undefined && cleaned.requires_1099_misc !== null
          ? Boolean(cleaned.requires_1099_misc)
          : venueYtdCents >= venueThresholdCents;
      const venueIdVal = cleaned.venue_id ?? cleaned.id ?? `venue-${idx + 1}`;
      const venueNameVal = sanitizeTaxAscii(
        cleaned.venue_name || cleaned.name || `Venue ${venueIdVal}`
      );

      const safeVenueRow = {
        venue_id: venueIdVal,
        venue_name: venueNameVal,
        ytd_cents: venueYtdCents,
        ytd_usd: venueYtdUsd,
        threshold_cents: venueThresholdCents,
        threshold_usd: venueThresholdUsd,
        requires_1099_misc: requires1099Misc,
        tin_on_file: venueTinOnFile,
        w9_badge_label: venueTinOnFile
          ? 'W-9 Verified On File'
          : 'W-9 Required At Cage Before $600 Payout',
      };
      for (const secretKey of SENSITIVE_TIN_KEYS) {
        delete safeVenueRow[secretKey];
      }
      venues.push(safeVenueRow);
    });
  }

  return {
    year: Number(src.year ?? fallbackYear) || fallbackYear,
    total_usd: totalUsd,
    total_cents: totalCents,
    threshold_usd: thresholdUsd,
    progress_pct: progressPct,
    remaining_usd: remainingUsd,
    threshold_reached: totalUsd >= thresholdUsd,
    requires_tin: requiresTin,
    tin_on_file: tinOnFile,
    w9_badge_label: tinOnFile
      ? 'W-9 Verified On File'
      : 'W-9 Required At Cage Before $600 Payout',
    breakdown,
    venues,
  };
}

export function normalizeTaxStatement(raw, fallbackYear, extraSessions = []) {
  const root = raw?.data && typeof raw.data === 'object' ? raw.data : (raw || {});
  const summary = (root.summary && typeof root.summary === 'object')
    ? root.summary
    : (root.totals && typeof root.totals === 'object' ? root.totals : root);

  const readMoney = (dollarVal, centsVal) => {
    if (centsVal != null && Number.isFinite(Number(centsVal))) return Number(centsVal) / 100;
    if (dollarVal != null && Number.isFinite(Number(dollarVal))) return Number(dollarVal);
    return 0;
  };

  const resolvedYear = Number(root.year ?? fallbackYear) || fallbackYear;
  const trackedCashSessions = extractTrackedCardedCashSessions(root, extraSessions, resolvedYear);
  const tournamentEntries = extractTournamentTaxEntries(root, resolvedYear);

  const itemizedCashBuyins = trackedCashSessions.reduce((s, r) => s + r.buyin_amount, 0);
  const itemizedCashCashouts = trackedCashSessions.reduce((s, r) => s + r.cashout_amount, 0);
  const itemizedCashNet = trackedCashSessions.reduce((s, r) => s + r.net_cash_result, 0);

  const itemizedTournBuyins = tournamentEntries.reduce((s, r) => s + r.buyin_amount, 0);
  const itemizedTournPayouts = tournamentEntries.reduce((s, r) => s + r.payout_amount, 0);
  const itemizedTournNet = tournamentEntries.reduce((s, r) => s + r.net_result, 0);

  const hasExplicitCashSummary =
    summary.cash_buyins != null
    || summary.cash_game_buyins != null
    || root.cash_buyins != null
    || summary.cash_buyin_cents != null
    || root.cash_buyin_cents != null
    || summary.cash_cashouts != null
    || summary.cash_out_cents != null;

  const cashBuyins = hasExplicitCashSummary
    ? Math.max(
        readMoney(
          summary.cash_buyins ?? summary.cash_game_buyins ?? root.cash_buyins,
          summary.cash_buyin_cents ?? root.cash_buyin_cents
        ),
        itemizedCashBuyins
      )
    : itemizedCashBuyins;
  const cashCashouts = hasExplicitCashSummary
    ? Math.max(
        readMoney(
          summary.cash_cashouts ?? summary.cash_game_cashouts ?? root.cash_cashouts,
          summary.cash_out_cents ?? root.cash_out_cents
        ),
        itemizedCashCashouts
      )
    : itemizedCashCashouts;
  const cashNet = (
    hasExplicitCashSummary
    && itemizedCashBuyins === 0
    && itemizedCashCashouts === 0
    && (summary.cash_net_cents != null || Number.isFinite(Number(summary.cash_net)))
  )
    ? readMoney(summary.cash_net, summary.cash_net_cents)
    : (trackedCashSessions.length > 0 && !hasExplicitCashSummary ? itemizedCashNet : cashCashouts - cashBuyins);

  const hasExplicitTournSummary =
    summary.tournament_buyins != null
    || root.tournament_buyins != null
    || summary.tournament_buyin_cents != null
    || root.tournament_buyin_cents != null
    || summary.tournament_payouts != null
    || summary.tournament_payout_cents != null;

  const tournamentBuyins = hasExplicitTournSummary
    ? Math.max(
        readMoney(
          summary.tournament_buyins ?? root.tournament_buyins,
          summary.tournament_buyin_cents ?? root.tournament_buyin_cents
        ),
        itemizedTournBuyins
      )
    : itemizedTournBuyins;
  const tournamentPayouts = hasExplicitTournSummary
    ? Math.max(
        readMoney(
          summary.tournament_payouts ?? summary.tournament_cashouts ?? root.tournament_payouts,
          summary.tournament_payout_cents ?? root.tournament_payout_cents
        ),
        itemizedTournPayouts
      )
    : itemizedTournPayouts;
  const tournamentNet = (
    hasExplicitTournSummary
    && itemizedTournBuyins === 0
    && itemizedTournPayouts === 0
    && (summary.tournament_net_cents != null || Number.isFinite(Number(summary.tournament_net)))
  )
    ? readMoney(summary.tournament_net, summary.tournament_net_cents)
    : (tournamentEntries.length > 0 && !hasExplicitTournSummary ? itemizedTournNet : tournamentPayouts - tournamentBuyins);

  const unitedTotalBuyins = cashBuyins + tournamentBuyins;
  const unitedTotalPayouts = cashCashouts + tournamentPayouts;
  const unitedNetWinLoss = cashNet + tournamentNet;

  const hasItemizedAdditions =
    trackedCashSessions.length > 0 || tournamentEntries.length > 0;

  const rawCertifiedNetCents = root.totals?.net_cents ?? summary.net_cents;
  const hasCertifiedNetCents =
    rawCertifiedNetCents !== undefined
    && rawCertifiedNetCents !== null
    && rawCertifiedNetCents !== ''
    && Number.isFinite(Number(rawCertifiedNetCents));
  const certifiedNetCents = hasCertifiedNetCents
    ? Math.round(Number(rawCertifiedNetCents))
    : null;

  const totalBuyins = (
    !hasItemizedAdditions
    && (summary.total_buyin_cents != null || Number.isFinite(Number(summary.total_buyins)))
  )
    ? readMoney(summary.total_buyins, summary.total_buyin_cents)
    : unitedTotalBuyins;
  const totalPayouts = (
    !hasItemizedAdditions
    && (summary.total_payout_cents != null || Number.isFinite(Number(summary.total_cashouts ?? summary.total_payouts)))
  )
    ? readMoney(summary.total_cashouts ?? summary.total_payouts, summary.total_payout_cents)
    : unitedTotalPayouts;
  const netWinLoss = hasCertifiedNetCents
    ? certifiedNetCents / 100
    : (
        !hasItemizedAdditions
        && Number.isFinite(Number(summary.net_win_loss ?? summary.total_net ?? summary.net_usd))
      )
      ? readMoney(summary.net_win_loss ?? summary.total_net ?? summary.net_usd, null)
      : unitedNetWinLoss;

  const rawVenues = root.venues || root.venue_breakdown || root.by_venue || [];
  const venues = Array.isArray(rawVenues)
    ? rawVenues.map((v, idx) => {
        const vCashIn = readMoney(v.cash_buyins ?? v.cash_in, v.cash_buyin_cents);
        const vCashOut = readMoney(v.cash_cashouts ?? v.cash_out, v.cash_out_cents);
        const vTournIn = readMoney(v.tournament_buyins ?? v.tourn_in, v.tournament_buyin_cents);
        const vTournOut = readMoney(v.tournament_payouts ?? v.tourn_out, v.tournament_payout_cents);
        const vNet = (v.net_cents != null || Number.isFinite(Number(v.net_win_loss ?? v.net)))
          ? readMoney(v.net_win_loss ?? v.net, v.net_cents)
          : (vCashOut - vCashIn) + (vTournOut - vTournIn);
        const totalSessionsCount = Number(
          v.sessions_count
          ?? v.sessions
          ?? ((Number(v.cash_sessions_count) || 0) + (Number(v.tournament_entries_count) || 0))
        ) || 0;
        return {
          id: v.venue_id || v.id || `venue-${idx}`,
          venue_name: v.venue_name || v.name || 'Poker Room',
          location: [v.city, v.state].filter(Boolean).join(', '),
          sessions_count: totalSessionsCount,
          cash_buyins: vCashIn,
          cash_cashouts: vCashOut,
          tournament_buyins: vTournIn,
          tournament_payouts: vTournOut,
          net_win_loss: vNet,
        };
      })
    : [];

  const rawW2g = root.w2g_events || root.w2g_forms || root.tax_events || [];
  const w2gEvents = Array.isArray(rawW2g)
    ? rawW2g.map((ev, idx) => normalizeW2gTaxEvent(ev, idx)).filter(Boolean)
    : [];

  const rawVouchers =
    root.satellite_vouchers
    || root.active_satellite_vouchers
    || root.vouchers
    || root.arena_vouchers
    || [];
  const vouchers = Array.isArray(rawVouchers)
    ? rawVouchers.map((vc, idx) => {
        const code = String(vc.voucher_code || vc.code || `SAT-${idx + 1}`).toUpperCase();
        const isArenaOnline =
          code.startsWith('SAT-ARENA-')
          || vc.is_arena_bridge === true
          || vc.source === 'club_arena'
          || vc.origin === 'online';
        const valUsd = vc.ticket_value_cents != null
          ? Number(vc.ticket_value_cents) / 100
          : (Number(vc.value_amount ?? vc.seat_value ?? vc.amount ?? 0) || 0);
        return {
          id: vc.id || code,
          code,
          is_arena_online: isArenaOnline,
          target_event: vc.target_event || vc.tournament_name || vc.event_name || 'Live Target Event Seat',
          venue_name: vc.venue_name || vc.poker_venues?.name || 'Participating Live Poker Room',
          value_amount: valUsd,
          status: String(vc.status || 'active').toLowerCase(),
          expires_at: vc.expires_at || null,
          issued_at: vc.issued_at || vc.created_at || null,
        };
      })
    : [];

  const w2gSummary = summarizeW2gFilings(w2gEvents);

  const resolvedNetCents = hasCertifiedNetCents
    ? certifiedNetCents
    : Math.round(netWinLoss * 100);
  const resolvedPlayerId = root.player_id || summary.player_id || null;
  const promo1099MiscYtd = normalizePromo1099MiscYtd(
    root.promo_1099_misc_ytd ?? summary.promo_1099_misc_ytd,
    resolvedYear
  );

  return {
    year: resolvedYear,
    player_id: resolvedPlayerId,
    player_name: root.player_name || root.display_name || null,
    generated_at: root.generated_at || null,
    verification_code:
      root.verification_code
      || root.verify_code
      || root.cpa_verification_code
      || root.hmac_code
      || null,
    verification_query: root.verification_query || null,
    signature_digest: root.signature_hmac || root.digest || root.statement_hash || null,
    certified_net_cents: certifiedNetCents ?? resolvedNetCents,
    net_cents: resolvedNetCents,
    totals: {
      ...(root.totals && typeof root.totals === 'object' ? root.totals : {}),
      net_cents: resolvedNetCents,
    },
    cash_buyins: cashBuyins,
    cash_cashouts: cashCashouts,
    cash_net: cashNet,
    tournament_buyins: tournamentBuyins,
    tournament_payouts: tournamentPayouts,
    tournament_net: tournamentNet,
    total_buyins: totalBuyins,
    total_payouts: totalPayouts,
    net_win_loss: netWinLoss,
    tracked_cash_sessions: trackedCashSessions,
    tournament_entries: tournamentEntries,
    w2g_summary: w2gSummary,
    venues,
    w2g_events: w2gEvents,
    promo_1099_misc_ytd: promo1099MiscYtd,
    vouchers,
  };
}

export function buildTaxVerifySearchParams({ year, code, statement }) {
  const params = new URLSearchParams({
    year: String(year),
    verify_code: String(code),
    verification_code: String(code),
  });
  if (statement?.player_id) {
    params.set('player_id', String(statement.player_id));
  }
  const netCentsVal =
    statement?.certified_net_cents
    ?? statement?.totals?.net_cents
    ?? statement?.net_cents;
  if (netCentsVal != null && Number.isFinite(Number(netCentsVal))) {
    params.set('net_cents', String(Math.round(Number(netCentsVal))));
  }
  return params;
}

export default function PlayerTaxCenterPage() {
  const router = useRouter();
  const { locale, t } = usePlayerLocale();
  const tr = (key, fallback) => {
    const res = typeof t === 'function' ? t(key) : '';
    return res && res !== key ? res : fallback;
  };
  const [selectedYear, setSelectedYear] = useState(CURRENT_YEAR);
  const [csvBusy, setCsvBusy] = useState(false);
  const [banner, setBanner] = useState(null);
  const [copiedCode, setCopiedCode] = useState(null);

  const [lookupCode, setLookupCode] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [lookupResult, setLookupResult] = useState(null);

  const { checking: authChecking } = useRequireAuth('/hub/commander/tax-center');
  useTrainingBus('tax-center');

  const resolveBearerToken = useCallback(async () => {
    try {
      const fresh = await getFreshAccessToken();
      if (fresh) return fresh;
    } catch {
      /* fallback below */
    }
    return getAccessToken();
  }, []);

  const { data: statement, isLoading: loading, error: fetchError } = useSWR(
    authChecking ? null : `commander:tax-statement:${selectedYear}`,
    async () => {
      const token = await resolveBearerToken();
      if (!token) return null;
      const headers = { Authorization: `Bearer ${token}` };
      const [res, sessionsRes] = await Promise.all([
        fetch(
          `/api/commander/player/tax-statement?year=${encodeURIComponent(selectedYear)}`,
          { headers, cache: 'no-store' }
        ),
        fetch('/api/commander/sessions?status=all&limit=200', {
          headers,
          cache: 'no-store',
        }).catch(() => null),
      ]);
      const json = await res.json().catch(() => ({}));
      if (!res.ok || json?.success === false) {
        throw new Error(
          json?.error?.message
          || (typeof json?.error === 'string' ? json.error : '')
          || 'Could Not Load Certified Tax Statement'
        );
      }
      const sessionsJson = sessionsRes && sessionsRes.ok
        ? await sessionsRes.json().catch(() => ({}))
        : {};
      const extraSessions = Array.isArray(sessionsJson?.data?.sessions)
        ? sessionsJson.data.sessions
        : Array.isArray(sessionsJson?.sessions)
          ? sessionsJson.sessions
          : [];
      return normalizeTaxStatement(json, selectedYear, extraSessions);
    }
  );

  const handleCopyText = async (value, label) => {
    if (!value || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(value);
      setCopiedCode(value);
      setBanner({ kind: 'success', text: `${label} Copied To Clipboard` });
      setTimeout(() => setCopiedCode(null), 2500);
    } catch {
      setBanner({ kind: 'error', text: 'Could Not Copy Code Automatically' });
    }
  };

  const handleDownloadCsv = async () => {
    if (csvBusy) return;
    setCsvBusy(true);
    setBanner(null);
    try {
      const token = await resolveBearerToken();
      if (!token) {
        setBanner({ kind: 'error', text: 'Sign In Required To Export Certified CSV' });
        return;
      }
      const res = await fetch(
        `/api/commander/player/tax-statement?year=${encodeURIComponent(selectedYear)}&format=csv`,
        {
          headers: { Authorization: `Bearer ${token}` },
          cache: 'no-store',
        }
      );
      if (!res.ok) {
        const errJson = await res.json().catch(() => ({}));
        throw new Error(
          errJson?.error?.message
          || (typeof errJson?.error === 'string' ? errJson.error : '')
          || 'Could Not Download Certified CSV'
        );
      }
      const csvText = await res.text();
      const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = `smarter-poker-certified-tax-statement-${selectedYear}.csv`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
      setBanner({ kind: 'success', text: `Certified ${selectedYear} Tax Statement CSV Downloaded` });
    } catch (err) {
      setBanner({ kind: 'error', text: err?.message || 'Could Not Download Certified CSV' });
    } finally {
      setCsvBusy(false);
    }
  };

  const handlePrintStatement = () => {
    if (typeof window !== 'undefined' && typeof window.print === 'function') {
      window.print();
    }
  };

  const handleVerifyStatementCode = async (e) => {
    e.preventDefault();
    const cleaned = lookupCode.trim().toUpperCase();
    if (!cleaned) {
      setLookupResult({ valid: false, message: 'Enter A VER-TAX Verification Code To Check' });
      return;
    }
    if (!cleaned.startsWith('VER-TAX-')) {
      setLookupResult({ valid: false, message: 'Certified Codes Must Begin With VER-TAX-' });
      return;
    }

    setLookupBusy(true);
    setLookupResult(null);
    try {
      const token = await resolveBearerToken();
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const currentStmt = statement || normalizeTaxStatement({}, selectedYear);
      const verifyParams = buildTaxVerifySearchParams({
        year: selectedYear,
        code: cleaned,
        statement: currentStmt,
      });
      let res = await fetch(
        `/api/commander/player/tax-statement?${verifyParams.toString()}`,
        { headers, cache: 'no-store' }
      );
      if (res.status === 405) {
        const netCentsBody =
          currentStmt?.certified_net_cents
          ?? currentStmt?.totals?.net_cents
          ?? currentStmt?.net_cents;
        res = await fetch('/api/commander/player/tax-statement', {
          method: 'POST',
          headers: { ...headers, 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'verify',
            year: selectedYear,
            verify_code: cleaned,
            verification_code: cleaned,
            ...(currentStmt?.player_id ? { player_id: currentStmt.player_id } : {}),
            ...(netCentsBody != null && Number.isFinite(Number(netCentsBody))
              ? { net_cents: Math.round(Number(netCentsBody)) }
              : {}),
          }),
        });
      }
      const json = await res.json().catch(() => ({}));
      const payload = json?.data || json || {};

      if (
        typeof payload.authentic === 'boolean'
        || typeof payload.verified === 'boolean'
        || typeof payload.valid === 'boolean'
      ) {
        const isValid = Boolean(payload.authentic ?? payload.verified ?? payload.valid);
        setLookupResult({
          valid: isValid,
          code: cleaned,
          message:
            payload.message
            || (isValid
              ? 'Authentic Tamper-Evident HMAC CPA Statement Verified'
              : 'Verification Failed - Code Does Not Match Certified Statement Digest'),
        });
        return;
      }

      const returnedCode = String(
        payload.verification_code || payload.cpa_verification_code || statement?.verification_code || ''
      ).toUpperCase();
      if (res.ok && returnedCode && returnedCode === cleaned) {
        setLookupResult({
          valid: true,
          code: cleaned,
          message: `Verified Authentic ${selectedYear} Certified Statement Signature`,
        });
      } else {
        setLookupResult({
          valid: false,
          code: cleaned,
          message:
            json?.error?.message
            || 'Code Did Not Match This Tax Year Statement - Confirm Tax Year And Code',
        });
      }
    } catch {
      setLookupResult({
        valid: false,
        code: cleaned,
        message: 'Could Not Reach Verification Service. Check Connection And Retry.',
      });
    } finally {
      setLookupBusy(false);
    }
  };

  const activeStatement = statement || normalizeTaxStatement({}, selectedYear);
  const netPositive = activeStatement.net_win_loss >= 0;

  return (
    <CommanderPageShell>
      <>
        <SEOHead
          title="Certified Win/Loss & W-2G Tax Center"
          description="Smarter.Poker Certified Annual Win/Loss Statements, W-2G Tax Records, And Satellite Vouchers"
          noindex={true}
        />
        <style dangerouslySetInnerHTML={{ __html: TAX_CENTER_PRINT_CSS }} />

        <div className="cmd-page min-h-screen">
          <div className="cmd-back-row print:hidden">
            <button
              type="button"
              className="cmd-back-link"
              onClick={() => router.push('/hub/commander/history')}
              aria-label="Back To Session History"
            >
              <ArrowLeft size={20} aria-hidden="true" />
              <span>Back</span>
            </button>
          </div>

          <header className="cmd-header-full text-white">
            <div className="max-w-3xl mx-auto px-4 py-5 flex items-center gap-3">
              <div className="cmd-icon-box w-12 h-12 flex items-center justify-center shrink-0">
                <FileText className="w-6 h-6 text-[#3B82F6]" aria-hidden="true" />
              </div>
              <div>
                <h1 className="text-xl sm:text-2xl font-bold">{t('tax_center_title')}</h1>
              </div>
            </div>
          </header>

          <main className="max-w-3xl mx-auto px-4 py-6 space-y-6">
            <div className="flex justify-end print:hidden">
              <PlayerLocaleSwitcher />
            </div>

            {/* Year Selector + Export Actions */}
            <section className="cmd-panel p-4 space-y-4 print:hidden" aria-label="Tax Year And Export Controls">
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {AVAILABLE_YEARS.map((yr) => (
                    <button
                      key={yr}
                      type="button"
                      data-testid={`tax-year-tab-${yr}`}
                      onClick={() => {
                        setSelectedYear(yr);
                        setLookupResult(null);
                      }}
                      className={`px-3.5 py-2 rounded-lg text-sm font-bold tabular-nums transition-colors ${
                        selectedYear === yr ? 'cmd-tab cmd-tab--active' : 'cmd-tab'
                      }`}
                    >
                      {yr}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <button
                    type="button"
                    data-testid="download-certified-tax-csv-btn"
                    onClick={handleDownloadCsv}
                    disabled={csvBusy || loading}
                    className="cmd-btn cmd-btn-primary px-3.5 py-2.5 text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
                  >
                    {csvBusy ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <Download className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>Download Certified CSV</span>
                  </button>

                  <button
                    type="button"
                    data-testid="print-cpa-statement-btn"
                    onClick={handlePrintStatement}
                    className="cmd-btn cmd-btn-secondary min-h-[44px] print:hidden px-3.5 py-2.5 text-xs font-bold flex items-center gap-1.5"
                  >
                    <Printer className="w-4 h-4 text-[#86DAFF]" aria-hidden="true" />
                    <span>{tPlayer('print_cpa_statement', locale)}</span>
                  </button>
                </div>
              </div>

              {banner && (
                <div
                  role={banner.kind === 'error' ? 'alert' : 'status'}
                  className="rounded-lg p-3 flex items-center gap-2 text-xs font-semibold"
                  style={{
                    background: banner.kind === 'success' ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
                    border: banner.kind === 'success' ? '1px solid rgba(16, 185, 129, 0.35)' : '1px solid rgba(239, 68, 68, 0.35)',
                    color: banner.kind === 'success' ? '#10B981' : '#EF4444',
                  }}
                >
                  {banner.kind === 'success' ? (
                    <CheckCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  )}
                  <span>{banner.text}</span>
                </div>
              )}

              {fetchError && (
                <div
                  role="alert"
                  className="rounded-lg p-3 flex items-center gap-2 text-xs font-semibold bg-[#EF4444]/10 border border-[#EF4444]/40 text-[#EF4444]"
                >
                  <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                  <span>{fetchError.message || 'Could Not Load Certified Statement'}</span>
                </div>
              )}
            </section>

            {loading ? (
              <div className="cmd-panel p-10 flex flex-col items-center justify-center gap-3">
                <Loader2 className="w-7 h-7 animate-spin text-[#3B82F6]" aria-hidden="true" />
                <span className="text-sm text-[#9FB3C8]">Compiling Certified {selectedYear} Ledger...</span>
              </div>
            ) : (
              <>
                {/* Tamper-Evident VER-TAX-* HMAC CPA Certificate Header */}
                <section
                  className="cmd-panel p-4 sm:p-5 space-y-3"
                  data-testid="cpa-verification-certificate"
                  aria-labelledby="cpa-cert-heading"
                >
                  <div className="flex items-start justify-between gap-3 flex-wrap">
                    <div className="flex items-center gap-2.5">
                      <ShieldCheck className="w-6 h-6 text-[#10B981] shrink-0" aria-hidden="true" />
                      <div>
                        <h2 id="cpa-cert-heading" className="font-bold text-[#F2F7FF] text-base">
                          {selectedYear} Certified Annual Win/Loss Statement
                        </h2>
                        <p className="text-xs text-[#9FB3C8]">
                          Tamper-Evident Multi-Venue Cash Game &amp; Tournament Audit Record
                        </p>
                      </div>
                    </div>

                    {activeStatement.verification_code ? (
                      <div className="flex items-center gap-2 bg-[#0A1829] border border-[#0C55C0] rounded-lg px-3 py-2">
                        <div>
                          <div className="text-[10px] font-bold text-[#9FB3C8]">HMAC CPA Verification Code</div>
                          <div
                            data-testid="tax-statement-verification-code"
                            className="font-mono text-sm font-extrabold text-[#F2F7FF]"
                          >
                            {activeStatement.verification_code}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyText(activeStatement.verification_code, 'CPA Verification Code')}
                          aria-label="Copy CPA Verification Code"
                          className="p-2 rounded bg-[#132A42] border border-[#1E3A5F] hover:border-[#3B82F6] print:hidden"
                        >
                          {copiedCode === activeStatement.verification_code ? (
                            <CheckCircle className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
                          ) : (
                            <Copy className="w-4 h-4 text-[#BDD0E2]" aria-hidden="true" />
                          )}
                        </button>
                      </div>
                    ) : (
                      <span className="cmd-badge cmd-badge-chrome text-xs">
                        Awaiting Recorded {selectedYear} Activity
                      </span>
                    )}
                  </div>

                  {/* Annual Summary Metrics */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                    <div className="cmd-inset rounded-xl p-3.5">
                      <div className="text-xs text-[#9FB3C8]">Total Buy-Ins (Cash + MTT)</div>
                      <div className="text-xl font-extrabold text-[#F2F7FF] tabular-nums mt-1">
                        {formatUsd(activeStatement.total_buyins)}
                      </div>
                      <div className="text-[11px] text-[#9FB3C8] mt-1 tabular-nums">
                        Cash {formatUsd(activeStatement.cash_buyins)} · MTT {formatUsd(activeStatement.tournament_buyins)}
                      </div>
                    </div>

                    <div className="cmd-inset rounded-xl p-3.5">
                      <div className="text-xs text-[#9FB3C8]">Total Cash-Outs &amp; Payouts</div>
                      <div className="text-xl font-extrabold text-[#F2F7FF] tabular-nums mt-1">
                        {formatUsd(activeStatement.total_payouts)}
                      </div>
                      <div className="text-[11px] text-[#9FB3C8] mt-1 tabular-nums">
                        Cash {formatUsd(activeStatement.cash_cashouts)} · MTT {formatUsd(activeStatement.tournament_payouts)}
                      </div>
                    </div>

                    <div className="cmd-inset rounded-xl p-3.5">
                      <div className="text-xs text-[#9FB3C8]">Certified Net Win / Loss</div>
                      <div
                        data-testid="tax-statement-net-win-loss"
                        className="text-xl font-extrabold tabular-nums mt-1"
                        style={{ color: netPositive ? '#10B981' : '#EF4444' }}
                      >
                        {formatUsd(activeStatement.net_win_loss, true)}
                      </div>
                      <div className="text-[11px] text-[#9FB3C8] mt-1 tabular-nums">
                        Cash {formatUsd(activeStatement.cash_net, true)} · MTT {formatUsd(activeStatement.tournament_net, true)}
                      </div>
                    </div>
                  </div>
                </section>

                {/* Multi-Venue Breakdown */}
                <section className="cmd-panel overflow-hidden" aria-labelledby="multi-venue-ledger-heading">
                  <div className="p-4 border-b border-[#445E77] flex items-center gap-2">
                    <Building2 className="w-5 h-5 text-[#3B82F6]" aria-hidden="true" />
                    <h2 id="multi-venue-ledger-heading" className="font-semibold text-[#F2F7FF]">
                      Multi-Venue Win/Loss Breakdown
                    </h2>
                  </div>

                  {activeStatement.venues.length === 0 ? (
                    <div className="p-6 text-center text-sm text-[#9FB3C8]">
                      No Recorded Multi-Venue Cash Or Tournament Sessions For {selectedYear}.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#445E77]">
                      {activeStatement.venues.map((v) => (
                        <div key={v.id} className="p-4 space-y-2">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <div className="font-bold text-[#F2F7FF]">{v.venue_name}</div>
                              <div className="text-xs text-[#9FB3C8]">
                                {[v.location, `${v.sessions_count} Sessions`].filter(Boolean).join(' · ')}
                              </div>
                            </div>
                            <div
                              className="text-base font-extrabold tabular-nums"
                              style={{ color: v.net_win_loss >= 0 ? '#10B981' : '#EF4444' }}
                            >
                              {formatUsd(v.net_win_loss, true)}
                            </div>
                          </div>

                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
                            <div className="cmd-inset rounded p-2">
                              <span className="text-[#9FB3C8] block">Cash Buy-Ins</span>
                              <span className="font-bold text-[#F2F7FF] tabular-nums">{formatUsd(v.cash_buyins)}</span>
                            </div>
                            <div className="cmd-inset rounded p-2">
                              <span className="text-[#9FB3C8] block">Cash-Outs</span>
                              <span className="font-bold text-[#F2F7FF] tabular-nums">{formatUsd(v.cash_cashouts)}</span>
                            </div>
                            <div className="cmd-inset rounded p-2">
                              <span className="text-[#9FB3C8] block">MTT Buy-Ins</span>
                              <span className="font-bold text-[#F2F7FF] tabular-nums">{formatUsd(v.tournament_buyins)}</span>
                            </div>
                            <div className="cmd-inset rounded p-2">
                              <span className="text-[#9FB3C8] block">MTT Payouts</span>
                              <span className="font-bold text-[#F2F7FF] tabular-nums">{formatUsd(v.tournament_payouts)}</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Tracked Carded Cash-Game Sessions ([member:<uuid>] Ledger, P4-14) */}
                <section
                  className="cmd-panel overflow-hidden"
                  data-testid="tracked-carded-cash-sessions-section"
                  aria-labelledby="tracked-cash-sessions-heading"
                >
                  <div className="p-4 border-b border-[#445E77] flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <DollarSign className="w-5 h-5 text-[#3B82F6]" aria-hidden="true" />
                      <h2 id="tracked-cash-sessions-heading" className="font-semibold text-[#F2F7FF]">
                        Tracked Carded Cash-Game Sessions
                      </h2>
                    </div>
                    <span className="text-xs font-bold text-[#BDD0E2]">
                      {`${activeStatement.tracked_cash_sessions.length} Carded Sessions`}
                    </span>
                  </div>

                  {activeStatement.tracked_cash_sessions.length === 0 ? (
                    <div className="p-6 text-center text-sm text-[#9FB3C8]">
                      No Itemized Carded Cash-Game Sessions Recorded In {selectedYear}. Summary Totals Above Include Any Room-Certified Cash Aggregates.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#445E77]">
                      {activeStatement.tracked_cash_sessions.map((cs) => (
                        <div
                          key={cs.id}
                          data-testid={`tracked-cash-session-row-${cs.id}`}
                          className="p-4 space-y-2"
                        >
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div>
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-bold text-[#F2F7FF]">{cs.venue_name}</span>
                                {cs.stakes && (
                                  <span className="text-xs font-semibold text-[#BDD0E2]">
                                    {`${cs.stakes} ${cs.game_type}`}
                                  </span>
                                )}
                                {cs.member_tag && (
                                  <span className="px-2 py-0.5 rounded bg-[#0A1829] border border-[#0C55C0] font-mono text-[11px] font-bold text-[#BDD0E2]">
                                    {cs.member_tag}
                                  </span>
                                )}
                              </div>
                              {cs.session_date && (
                                <div className="text-xs text-[#9FB3C8] mt-0.5">
                                  {new Date(cs.session_date).toLocaleDateString('en-US', {
                                    month: 'short',
                                    day: 'numeric',
                                    year: 'numeric',
                                  })}
                                </div>
                              )}
                            </div>
                            <div
                              className="text-base font-extrabold tabular-nums"
                              style={{ color: cs.net_cash_result >= 0 ? '#10B981' : '#EF4444' }}
                            >
                              {formatUsd(cs.net_cash_result, true)}
                            </div>
                          </div>

                          <div className="grid grid-cols-3 gap-2 text-xs">
                            <div className="cmd-inset rounded p-2">
                              <span className="text-[#9FB3C8] block">Buy-Ins</span>
                              <span className="font-bold text-[#F2F7FF] tabular-nums">{formatUsd(cs.buyin_amount)}</span>
                            </div>
                            <div className="cmd-inset rounded p-2">
                              <span className="text-[#9FB3C8] block">Cash-Outs</span>
                              <span className="font-bold text-[#F2F7FF] tabular-nums">{formatUsd(cs.cashout_amount)}</span>
                            </div>
                            <div className="cmd-inset rounded p-2">
                              <span className="text-[#9FB3C8] block">Net Cash Result</span>
                              <span className="font-bold text-[#F2F7FF] tabular-nums">{formatUsd(cs.net_cash_result, true)}</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Tournament Entries & Payouts Ledger (P4-14) */}
                {activeStatement.tournament_entries.length > 0 && (
                  <section
                    className="cmd-panel overflow-hidden"
                    data-testid="tournament-tax-entries-section"
                    aria-labelledby="tournament-tax-entries-heading"
                  >
                    <div className="p-4 border-b border-[#445E77] flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-2">
                        <FileText className="w-5 h-5 text-[#3B82F6]" aria-hidden="true" />
                        <h2 id="tournament-tax-entries-heading" className="font-semibold text-[#F2F7FF]">
                          Tournament Entries &amp; Payouts Ledger
                        </h2>
                      </div>
                      <span className="text-xs font-bold text-[#BDD0E2]">
                        {`${activeStatement.tournament_entries.length} Entries`}
                      </span>
                    </div>
                    <div className="divide-y divide-[#445E77]">
                      {activeStatement.tournament_entries.map((te) => (
                        <div key={te.id} className="p-4 flex items-center justify-between gap-3 flex-wrap">
                          <div>
                            <div className="font-bold text-[#F2F7FF]">{te.tournament_name}</div>
                            <div className="text-xs text-[#9FB3C8]">
                              {[
                                te.venue_name,
                                `Buy-In ${formatUsd(te.buyin_amount)}`,
                                `Payout ${formatUsd(te.payout_amount)}`,
                              ].join(' · ')}
                            </div>
                          </div>
                          <div
                            className="text-sm font-extrabold tabular-nums"
                            style={{ color: te.net_result >= 0 ? '#10B981' : '#EF4444' }}
                          >
                            {formatUsd(te.net_result, true)}
                          </div>
                        </div>
                      ))}
                    </div>
                  </section>
                )}

                {/* IRS Form 1099-MISC Promotional Winnings (YTD) Tracker (P6-17) */}
                {(() => {
                  const promo = activeStatement.promo_1099_misc_ytd
                    || normalizePromo1099MiscYtd(null, selectedYear);
                  const w9Verified = promo.tin_on_file;
                  const nearOrOverThreshold = promo.requires_tin || promo.total_usd >= promo.threshold_usd * 0.75;
                  return (
                    <section
                      className="cmd-panel overflow-hidden"
                      data-testid="promo-1099-misc-ytd-card"
                      aria-labelledby="promo-1099-misc-heading"
                    >
                      <div className="p-4 border-b border-[#445E77] flex items-center justify-between gap-3 flex-wrap">
                        <div className="flex items-center gap-2">
                          <DollarSign className="w-5 h-5 text-[#10B981]" aria-hidden="true" />
                          <div>
                            <h2 id="promo-1099-misc-heading" className="font-semibold text-[#F2F7FF]">
                              {tr('tax_1099_title', 'IRS Form 1099-MISC Promotional Winnings (YTD)')}
                            </h2>
                            <p className="text-xs text-[#9FB3C8]">
                              {`High Hands, Splash Pots & Freeroll Awards Tracked Toward $${promo.threshold_usd.toFixed(2)} Threshold`}
                            </p>
                          </div>
                        </div>

                        <span
                          data-testid="promo-1099-w9-status-badge"
                          className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold border ${
                            w9Verified
                              ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#10B981]'
                              : nearOrOverThreshold
                                ? 'bg-[#EF4444]/15 border-[#EF4444]/50 text-[#EF4444]'
                                : 'bg-[#1054AE]/25 border-[#1054AE] text-[#F2F7FF]'
                          }`}
                        >
                          {w9Verified ? (
                            <ShieldCheck className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          ) : (
                            <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                          )}
                          <span>
                            {w9Verified
                              ? tr('tax_1099_w9_verified', promo.w9_badge_label)
                              : tr('tax_1099_w9_required', promo.w9_badge_label)}
                          </span>
                        </span>
                      </div>

                      <div className="p-4 space-y-4">
                        <div className="flex items-baseline justify-between gap-3 flex-wrap">
                          <div>
                            <div className="text-xs text-[#9FB3C8]">
                              {`${promo.year} Promotional Winnings YTD`}
                            </div>
                            <div
                              data-testid="promo-1099-total-usd"
                              className="text-2xl font-extrabold text-[#F2F7FF] tabular-nums mt-0.5"
                            >
                              {formatUsd(promo.total_usd)}
                            </div>
                          </div>

                          <div className="text-right">
                            <div className="text-xs text-[#9FB3C8]">
                              {tr('tax_1099_threshold_label', 'IRS 1099-MISC Threshold')}
                            </div>
                            <div className="text-sm font-bold text-[#BDD0E2] tabular-nums mt-0.5">
                              {promo.threshold_reached
                                ? `${formatUsd(promo.threshold_usd)} Threshold Reached`
                                : `${formatUsd(promo.remaining_usd)} Below ${formatUsd(promo.threshold_usd)} Threshold`}
                            </div>
                          </div>
                        </div>

                        {/* Progress Bar Toward $600.00 Threshold */}
                        <div className="space-y-1.5">
                          <div
                            role="progressbar"
                            aria-label="IRS Form 1099-MISC Threshold Progress"
                            aria-valuemin={0}
                            aria-valuemax={promo.threshold_usd}
                            aria-valuenow={Math.min(promo.threshold_usd, Math.round(promo.total_usd * 100) / 100)}
                            className="w-full h-3 rounded-full bg-[#040D18] border border-[#445E77] overflow-hidden"
                          >
                            <div
                              data-testid="promo-1099-progress-fill"
                              className={`h-full transition-all ${
                                promo.threshold_reached && !w9Verified
                                  ? 'bg-[#EF4444]'
                                  : 'bg-[#10B981]'
                              }`}
                              style={{ width: `${promo.progress_pct}%` }}
                            />
                          </div>
                          <div className="flex items-center justify-between text-[11px] text-[#9FB3C8] tabular-nums">
                            <span>$0.00</span>
                            <span>{`${promo.progress_pct.toFixed(1)}% Of ${formatUsd(promo.threshold_usd)}`}</span>
                            <span>{formatUsd(promo.threshold_usd)}</span>
                          </div>
                        </div>

                        {/* Category Breakdown */}
                        {promo.breakdown.length > 0 ? (
                          <div
                            data-testid="promo-1099-breakdown-list"
                            className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1"
                          >
                            {promo.breakdown.map((cat) => (
                              <div
                                key={cat.id}
                                className="cmd-inset rounded-xl p-3 flex items-center justify-between gap-2"
                              >
                                <div className="min-w-0">
                                  <div className="text-xs font-bold text-[#F2F7FF] truncate">{cat.label}</div>
                                  {cat.count > 0 && (
                                    <div className="text-[11px] text-[#9FB3C8]">
                                      {`${cat.count} ${cat.count === 1 ? 'Award' : 'Awards'}`}
                                    </div>
                                  )}
                                </div>
                                <div className="text-sm font-extrabold text-[#10B981] tabular-nums shrink-0">
                                  {formatUsd(cat.amount_usd)}
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : (
                          <p data-testid="promo-1099-empty-state" className="text-xs text-[#9FB3C8]">
                            {tr('tax_1099_empty', `No Reportable Promotional Awards Recorded In ${promo.year} Yet.`)}
                          </p>
                        )}

                        {/* Per-Venue 1099-MISC YTD & W-9 Status Breakdown (P9-16) */}
                        {Array.isArray(promo.venues) && promo.venues.length > 0 && (
                          <div
                            data-testid="promo-1099-per-venue-breakdown"
                            className="pt-2 border-t border-[#445E77]/60 space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <h3 className="text-xs font-bold uppercase tracking-wide text-[#BDD0E2]">
                                Per-Venue 1099-MISC Payer Threshold &amp; W-9 Status
                              </h3>
                              <span className="text-[11px] text-[#9FB3C8]">
                                IRS $600.00 Threshold Tracked Per Payer Venue
                              </span>
                            </div>
                            <div className="space-y-2">
                              {promo.venues.map((vRow) => (
                                <div
                                  key={String(vRow.venue_id)}
                                  data-testid={`promo-1099-venue-row-${vRow.venue_id}`}
                                  className="cmd-inset rounded-xl p-3 flex items-center justify-between gap-3 flex-wrap"
                                >
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="text-xs font-bold text-[#F2F7FF] truncate">
                                      {vRow.venue_name}
                                    </div>
                                    <div className="text-[11px] text-[#9FB3C8]">
                                      {vRow.requires_1099_misc
                                        ? `${formatUsd(vRow.threshold_usd)} 1099-MISC Threshold Reached`
                                        : `${formatUsd(Math.max(0, vRow.threshold_usd - vRow.ytd_usd))} Below ${formatUsd(vRow.threshold_usd)} Threshold`}
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-2.5 flex-wrap shrink-0">
                                    <span className="text-sm font-extrabold text-[#F2F7FF] tabular-nums">
                                      {formatUsd(vRow.ytd_usd)}
                                    </span>
                                    <span
                                      data-testid={`promo-1099-venue-w9-${vRow.venue_id}`}
                                      className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold border ${
                                        vRow.tin_on_file
                                          ? 'bg-[#10B981]/15 border-[#10B981]/50 text-[#10B981]'
                                          : vRow.requires_1099_misc
                                            ? 'bg-[#EF4444]/15 border-[#EF4444]/50 text-[#EF4444]'
                                            : 'bg-[#1054AE]/25 border-[#1054AE] text-[#F2F7FF]'
                                      }`}
                                    >
                                      {vRow.tin_on_file ? 'W-9 Verified On File' : 'W-9 Required At Cage'}
                                    </span>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    </section>
                  );
                })()}

                {/* W-2G Reported Tax Events */}
                <section className="cmd-panel overflow-hidden" aria-labelledby="w2g-events-heading">
                  <div className="p-4 border-b border-[#445E77] flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <DollarSign className="w-5 h-5 text-[#3B82F6]" aria-hidden="true" />
                      <h2 id="w2g-events-heading" className="font-semibold text-[#F2F7FF]">
                        IRS Form W-2G Reportable Filings Summary &amp; Events
                      </h2>
                    </div>
                    <span className="text-xs font-bold text-[#9FB3C8]">
                      {activeStatement.w2g_events.length} Reported
                    </span>
                  </div>

                  {/* W-2G Reportable Filings Summary Strip */}
                  <div
                    data-testid="w2g-filings-summary-strip"
                    className="p-4 bg-[#040D18] border-b border-[#1E3A5F] grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs"
                  >
                    <div className="rounded-lg bg-[#0A1829] border border-[#1E3A5F] p-2.5">
                      <span className="text-[#9FB3C8] block">W-2G Filings</span>
                      <span className="text-sm font-extrabold text-[#F2F7FF] tabular-nums">
                        {activeStatement.w2g_summary.filings_count}
                      </span>
                    </div>
                    <div className="rounded-lg bg-[#0A1829] border border-[#1E3A5F] p-2.5">
                      <span className="text-[#9FB3C8] block">Gross W-2G Winnings</span>
                      <span className="text-sm font-extrabold text-[#F2F7FF] tabular-nums">
                        {formatUsd(activeStatement.w2g_summary.total_gross_winnings)}
                      </span>
                    </div>
                    <div className="rounded-lg bg-[#0A1829] border border-[#1E3A5F] p-2.5">
                      <span className="text-[#9FB3C8] block">Net Reportable W-2G</span>
                      <span className="text-sm font-extrabold text-[#F2F7FF] tabular-nums">
                        {formatUsd(activeStatement.w2g_summary.total_net_reportable)}
                      </span>
                    </div>
                    <div className="rounded-lg bg-[#0A1829] border border-[#1E3A5F] p-2.5">
                      <span className="text-[#9FB3C8] block">Federal Tax Withheld</span>
                      <span className="text-sm font-extrabold text-[#F2F7FF] tabular-nums">
                        {formatUsd(activeStatement.w2g_summary.total_federal_withholding)}
                      </span>
                    </div>
                  </div>

                  {activeStatement.w2g_events.length === 0 ? (
                    <div className="p-6 text-center text-sm text-[#9FB3C8]">
                      No Reportable IRS Form W-2G Threshold Payouts Recorded In {selectedYear}.
                    </div>
                  ) : (
                    <div className="divide-y divide-[#445E77]">
                      {activeStatement.w2g_events.map((ev) => (
                        <div key={ev.id} data-testid={`w2g-event-card-${ev.id}`} className="p-4 space-y-2.5">
                          <div className="flex items-start justify-between gap-2 flex-wrap">
                            <div>
                              <div className="font-bold text-[#F2F7FF]">{ev.event_name}</div>
                              <div className="text-xs text-[#9FB3C8]">
                                {ev.venue_name}
                                {ev.event_date
                                  ? ` · ${new Date(ev.event_date).toLocaleDateString('en-US', {
                                      month: 'short',
                                      day: 'numeric',
                                      year: 'numeric',
                                    })}`
                                  : ''}
                                {ev.form_reference ? ` · Ref ${ev.form_reference}` : ''}
                              </div>
                            </div>
                            <span className="cmd-badge cmd-badge-primary text-xs font-mono">
                              {formatUsd(ev.net_reportable)} Net W-2G
                            </span>
                          </div>

                          {/* Masked W-2G Tax Vault Compliance Badges (Zero Raw TIN / Ciphertext Exposure) */}
                          <div className="flex items-center gap-2 flex-wrap">
                            {ev.w2g_certified && (
                              <span
                                data-testid={`w2g-certified-badge-${ev.id}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-bold bg-[#10B981]/15 border border-[#10B981]/40 text-[#10B981]"
                              >
                                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>IRS Form W-2G Certified</span>
                              </span>
                            )}

                            {ev.tin_last4 && (
                              <span
                                data-testid={`w2g-masked-tin-${ev.id}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-mono font-bold bg-[#0A1829] border border-[#0C55C0] text-[#BDD0E2]"
                              >
                                <span>TIN On File: ***-**-{ev.tin_last4}</span>
                              </span>
                            )}

                            {ev.signed_date_label && (
                              <span
                                data-testid={`w2g-signed-badge-${ev.id}`}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-bold bg-[#0C55C0]/25 border border-[#3B82F6]/40 text-[#BDD0E2]"
                              >
                                <CheckCircle className="w-3 h-3 text-[#10B981]" aria-hidden="true" />
                                <span>{ev.signed_date_label}</span>
                              </span>
                            )}
                          </div>

                          <div className="grid grid-cols-3 gap-2 text-xs">
                            <div className="cmd-inset rounded p-2">
                              <span className="text-[#9FB3C8] block">Gross Payout</span>
                              <span className="font-bold text-[#F2F7FF] tabular-nums">{formatUsd(ev.gross_winnings)}</span>
                            </div>
                            <div className="cmd-inset rounded p-2">
                              <span className="text-[#9FB3C8] block">Buy-In Deducted</span>
                              <span className="font-bold text-[#F2F7FF] tabular-nums">{formatUsd(ev.buyin_amount)}</span>
                            </div>
                            <div className="cmd-inset rounded p-2">
                              <span className="text-[#9FB3C8] block">Federal Withheld</span>
                              <span className="font-bold text-[#F2F7FF] tabular-nums">{formatUsd(ev.federal_withholding)}</span>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </section>

                {/* Online-to-Live Club Arena SAT-ARENA-* & Live SAT-* Satellite Vouchers */}
                <section
                  className="cmd-panel overflow-hidden"
                  data-testid="satellite-vouchers-section"
                  aria-labelledby="satellite-vouchers-heading"
                >
                  <div className="p-4 border-b border-[#445E77] flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <Ticket className="w-5 h-5 text-[#3B82F6]" aria-hidden="true" />
                      <h2 id="satellite-vouchers-heading" className="font-semibold text-[#F2F7FF]">
                        Online-To-Live &amp; Room Satellite Vouchers
                      </h2>
                    </div>
                    <span className="text-xs text-[#BDD0E2] font-bold">
                      SAT-ARENA-* &amp; SAT-* Cage Ready
                    </span>
                  </div>

                  {activeStatement.vouchers.length === 0 ? (
                    <div className="p-6 text-center space-y-1">
                      <p className="text-sm font-semibold text-[#BDD0E2]">
                        No Unredeemed Satellite Vouchers On File
                      </p>
                      <p className="text-xs text-[#9FB3C8]">
                        Win An Online-To-Live Club Arena Satellite (`SAT-ARENA-*`) Or Live Qualifier (`SAT-*`) To Redeem Directly At The Venue Cage.
                      </p>
                    </div>
                  ) : (
                    <div className="divide-y divide-[#445E77]">
                      {activeStatement.vouchers.map((vc) => {
                        const isReady = vc.status === 'active' || vc.status === 'issued' || vc.status === 'ready';
                        return (
                          <div
                            key={vc.id}
                            data-testid={`satellite-voucher-card-${vc.code}`}
                            className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div className="space-y-1">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span className="font-mono text-sm font-extrabold text-[#F2F7FF] bg-[#0A1829] border border-[#0C55C0] px-2.5 py-1 rounded">
                                  {vc.code}
                                </span>
                                <span className={vc.is_arena_online ? 'cmd-badge cmd-badge-primary text-xs' : 'cmd-badge cmd-badge-chrome text-xs'}>
                                  {vc.is_arena_online ? 'Club Arena Online-To-Live' : 'Live Room Satellite'}
                                </span>
                                <span className={isReady ? 'cmd-badge cmd-badge-live text-xs' : 'cmd-badge cmd-badge-chrome text-xs'}>
                                  {isReady ? 'Ready For Cage Redemption' : vc.status.toUpperCase()}
                                </span>
                              </div>
                              <div className="text-sm font-bold text-[#F2F7FF]">{vc.target_event}</div>
                              <div className="text-xs text-[#9FB3C8]">
                                {vc.venue_name}
                                {vc.expires_at
                                  ? ` · Expires ${new Date(vc.expires_at).toLocaleDateString('en-US', {
                                      month: 'short',
                                      day: 'numeric',
                                      year: 'numeric',
                                    })}`
                                  : ''}
                              </div>
                            </div>

                            <div className="flex items-center gap-3 shrink-0">
                              <div className="text-right">
                                <div className="text-xs text-[#9FB3C8]">Seat Value</div>
                                <div className="text-lg font-extrabold text-[#10B981] tabular-nums">
                                  {formatUsd(vc.value_amount)}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleCopyText(vc.code, 'Satellite Voucher Code')}
                                aria-label="Copy Satellite Voucher Code"
                                className="cmd-btn cmd-btn-secondary px-3 py-2 text-xs font-bold flex items-center gap-1.5 print:hidden"
                              >
                                <Copy className="w-3.5 h-3.5 text-[#3B82F6]" aria-hidden="true" />
                                <span>Copy</span>
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </section>

                {/* Printable CPA Tax Notice (P4-14) */}
                <section
                  data-testid="printable-cpa-tax-notice"
                  aria-labelledby="cpa-tax-notice-heading"
                  className="cmd-panel p-4 sm:p-5 space-y-2 border border-[#1E3A5F]"
                >
                  <div className="flex items-center gap-2">
                    <ShieldCheck className="w-5 h-5 text-[#3B82F6]" aria-hidden="true" />
                    <h2 id="cpa-tax-notice-heading" className="font-semibold text-[#F2F7FF] text-sm">
                      Printable CPA &amp; Tax Preparer Substantiation Notice
                    </h2>
                  </div>
                  <p className="text-xs text-[#BDD0E2] leading-relaxed">
                    This Certified Annual Win/Loss Statement Unites Tracked Carded Cash-Game Sessions ([Member:Uuid] Verified Cage &amp; Table Logs), Registered Tournament Entries And Payouts, And Official IRS Form W-2G Threshold Filings Recorded Across Participating Club Commander Venues For Tax Year {selectedYear}. Uncarded Cash Transactions Are Not Captured By Electronic Room Ledgers; Retain Contemporaneous Personal Session Logs Alongside Official Form W-2G Copies (Box 1 Gross Winnings &amp; Box 4 Federal Income Tax Withheld) For Federal And State Tax Preparation.
                  </p>
                </section>

                {/* Verify Any Statement Code Lookup Form */}
                <PlayerReceiptWalletAndVerifierCard
                  defaultVenueId={activeStatement.venues[0]?.id || null}
                  venues={activeStatement.venues}
                />

                <section
                  className="cmd-panel p-4 sm:p-5 space-y-3 print:hidden"
                  aria-labelledby="verify-statement-code-heading"
                >
                  <div className="flex items-center gap-2">
                    <Search className="w-5 h-5 text-[#3B82F6]" aria-hidden="true" />
                    <h2 id="verify-statement-code-heading" className="font-semibold text-[#F2F7FF]">
                      {tr('tax_verify_heading', 'Verify Any Statement Code')}
                    </h2>
                  </div>

                  <form
                    onSubmit={handleVerifyStatementCode}
                    data-testid="verify-tax-code-form"
                    className="flex flex-col sm:flex-row gap-2"
                  >
                    <input
                      type="text"
                      value={lookupCode}
                      onChange={(e) => setLookupCode(e.target.value)}
                      placeholder="Enter VER-TAX-XXXX Verification Code"
                      aria-label="Enter Statement Verification Code"
                      className="cmd-input h-11 flex-1 font-mono text-sm"
                    />
                    <button
                      type="submit"
                      disabled={lookupBusy}
                      data-testid="verify-tax-code-submit-btn"
                      className="cmd-btn cmd-btn-primary px-5 h-11 text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60"
                    >
                      {lookupBusy ? (
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                      ) : (
                        <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                      )}
                      <span>Verify Code</span>
                    </button>
                  </form>

                  {lookupResult && (
                    <div
                      role={lookupResult.valid ? 'status' : 'alert'}
                      data-testid="verify-tax-code-result"
                      className="rounded-lg p-3 flex items-center gap-2 text-xs font-semibold"
                      style={{
                        background: lookupResult.valid ? 'rgba(16, 185, 129, 0.12)' : 'rgba(239, 68, 68, 0.12)',
                        border: lookupResult.valid ? '1px solid rgba(16, 185, 129, 0.4)' : '1px solid rgba(239, 68, 68, 0.4)',
                        color: lookupResult.valid ? '#10B981' : '#EF4444',
                      }}
                    >
                      {lookupResult.valid ? (
                        <CheckCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <AlertCircle className="w-4 h-4 shrink-0" aria-hidden="true" />
                      )}
                      <span>{lookupResult.message}</span>
                    </div>
                  )}
                </section>
              </>
            )}
          </main>
        </div>
      </>
    </CommanderPageShell>
  );
}

PlayerTaxCenterPage.getLayout = commanderPageLayout;
