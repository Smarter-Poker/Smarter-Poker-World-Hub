/**
 * Hand Of The Month (Smarter.Poker Magazine, 2026-12-03).
 *
 * Each monthly draft features one real Club Arena hand that a player chose to
 * share (table `ca_shared_hands`, link smarter.poker/h/<token>). The preview a
 * shared hand carries is what the whole table saw: hand number, table, stakes,
 * pot, board and the sender's name, never anyone's hole cards. The biggest pot
 * shared during the month wins, measured in big blinds so a cash game and a
 * late tournament level compete fairly; ties go to the most viewed, then the
 * earliest.
 *
 * The vault keeps the pick under section `tournament_result` with
 * `source_type: 'club_arena_shared_hand'`, so no schema change is needed, and
 * the Kings Club results table skips it.
 *
 * Pure module: no database, no network, safe to import anywhere.
 */
import { stripMagazineDashes } from './magazineSchema.mjs';

export const HAND_OF_MONTH_SOURCE_TYPE = 'club_arena_shared_hand';

const TOKEN_RE = /^[A-HJ-NP-Za-km-z2-9]{8}$/;
const CARD_RE = /^([2-9TJQKA])([hdcs])$/i;
const SUIT_SYMBOL = { s: '♠', h: '♥', d: '♦', c: '♣' };
const SYNTHETIC_SENDER_RE = /^(?:deleted-|crest_cert_|postdeploy|reels_qa|trivia_canary|codex-|test[_-]|qa[_-])/i;

/** "3,370.6" -> 3370.6; anything unreadable -> 0. */
export function parseChipAmount(value) {
    const n = Number(String(value ?? '').replace(/[^0-9.]/g, ''));
    return Number.isFinite(n) && n > 0 ? n : 0;
}

/** "6000/12000" -> 12000 (the big blind); unreadable -> 0. */
export function parseBigBlind(stakes) {
    const m = String(stakes || '').match(/([\d,.]+)\s*\/\s*([\d,.]+)/);
    if (!m) return 0;
    const bb = parseChipAmount(m[2]);
    return bb > 0 ? bb : 0;
}

/** "Ts Ks 5d" -> ['T♠', 'K♠', '5♦']; invalid or repeated cards drop the whole board. */
export function formatBoardCards(board) {
    const raw = String(board || '')
        .trim()
        .split(/\s+/)
        .filter(Boolean);
    const cards = [];
    const seen = new Set();
    for (const c of raw) {
        const m = CARD_RE.exec(c);
        if (!m) return [];
        const key = `${m[1].toUpperCase()}${m[2].toLowerCase()}`;
        if (seen.has(key)) return [];
        seen.add(key);
        cards.push(`${m[1].toUpperCase()}${SUIT_SYMBOL[m[2].toLowerCase()]}`);
    }
    return cards.length >= 3 && cards.length <= 5 ? cards : [];
}

function readPreview(row) {
    const p = row?.preview;
    if (p && typeof p === 'object') return p;
    if (typeof p === 'string') {
        try {
            const parsed = JSON.parse(p);
            return parsed && typeof parsed === 'object' ? parsed : {};
        } catch {
            return {};
        }
    }
    return {};
}

function cleanField(value, max = 60) {
    return stripMagazineDashes(String(value ?? '').replace(/\$/g, '').trim()).slice(0, max);
}

/**
 * Normalizes one shared-hand row, or returns null when it cannot print:
 * revoked, no valid token, no readable pot, no full board, a synthetic sender,
 * or a sender listed in `excludedSenderIds` (test accounts only; horses are players and stay in).
 */
export function normalizeSharedHand(row, { excludedSenderIds = new Set() } = {}) {
    if (!row || row.revoked_at) return null;
    const token = String(row.token || '').trim();
    if (!TOKEN_RE.test(token)) return null;
    if (row.sender_id && excludedSenderIds.has(String(row.sender_id))) return null;
    const preview = readPreview(row);
    const senderName = cleanField(preview.senderName, 40);
    if (!senderName || SYNTHETIC_SENDER_RE.test(senderName)) return null;
    const potChips = parseChipAmount(preview.pot);
    if (!potChips) return null;
    const board = formatBoardCards(preview.board);
    if (!board.length) return null;
    const bigBlind = parseBigBlind(preview.stakes);
    return {
        token,
        senderId: row.sender_id ? String(row.sender_id) : null,
        senderName,
        variant: cleanField(preview.variant, 12) || 'NLH',
        stakes: cleanField(preview.stakes, 16),
        tableName: cleanField(preview.tableName, 48),
        handNumber: /^\d{1,12}$/.test(String(preview.handNumber || '')) ? String(preview.handNumber) : '',
        potChips,
        potLabel: String(preview.pot || '').replace(/[^0-9.,]/g, ''),
        bigBlind,
        potBigBlinds: bigBlind > 0 ? Math.round((potChips / bigBlind) * 10) / 10 : 0,
        board,
        rawBoard: String(preview.board || '').trim(),
        viewCount: Math.max(0, Math.round(Number(row.view_count) || 0)),
        createdAt: row.created_at || null,
    };
}

/** The biggest shared pot of the month in big blinds (ties: most views, then earliest). */
export function pickHandOfTheMonth(rows = [], opts = {}) {
    const hands = (Array.isArray(rows) ? rows : []).map((r) => normalizeSharedHand(r, opts)).filter(Boolean);
    hands.sort(
        (a, b) =>
            b.potBigBlinds - a.potBigBlinds ||
            b.potChips - a.potChips ||
            b.viewCount - a.viewCount ||
            String(a.createdAt || '').localeCompare(String(b.createdAt || ''))
    );
    return hands[0] || null;
}

/** The printed facts line: "PLO5 1/2, PLO5 1/2 Madness, Hand #61677613". */
export function handOfMonthFactsLine(hand) {
    const h = hand || {};
    const parts = [];
    const game = [h.variant, h.stakes].filter(Boolean).join(' ');
    if (game) parts.push(game);
    if (h.tableName && h.tableName !== game) parts.push(h.tableName);
    if (h.handNumber) parts.push(`Hand #${h.handNumber}`);
    const bbs = Number(h.potBigBlinds) || 0;
    if (bbs > 0) parts.push(`${bbs.toLocaleString('en-US', { maximumFractionDigits: 1 })} Big Blinds`);
    return parts.join(', ');
}

/**
 * The `spot` object the Kings Club results page prints for the hand. Built from
 * the vault row's metadata only, so every fact traces to the shared hand.
 */
export function buildHandOfMonthSpot(vaultItem, { siteOrigin = 'https://smarter.poker' } = {}) {
    if (!vaultItem || vaultItem.source_type !== HAND_OF_MONTH_SOURCE_TYPE) return null;
    const meta =
        vaultItem.metadata_json && typeof vaultItem.metadata_json === 'object'
            ? vaultItem.metadata_json
            : vaultItem.metadata && typeof vaultItem.metadata === 'object'
              ? vaultItem.metadata
              : {};
    const token = String(meta.token || vaultItem.source_id || '').trim();
    if (!TOKEN_RE.test(token)) return null;
    const board = Array.isArray(meta.board) ? meta.board.map((c) => String(c)).filter(Boolean) : formatBoardCards(meta.rawBoard);
    const potChips = parseChipAmount(meta.potChips ?? meta.potLabel);
    const senderName = cleanField(meta.senderName, 40);
    if (!board.length || !potChips || !senderName) return null;
    const origin = String(siteOrigin || 'https://smarter.poker').replace(/\/+$/, '');
    const potLabel = `${String(meta.potLabel || potChips.toLocaleString('en-US'))} Chips`;
    const potBigBlinds = Number(meta.potBigBlinds) || 0;
    return {
        kind: 'hand_of_month',
        title: 'The Biggest Pot Shared This Month',
        headline: `${senderName}'s ${potLabel} Pot`,
        summary: `The biggest pot a Club Arena player shared this month, measured in big blinds. ${senderName} shared it from the table, so anyone can watch the full replay.`,
        senderName,
        variant: cleanField(meta.variant, 12),
        stakes: cleanField(meta.stakes, 16),
        tableName: cleanField(meta.tableName, 48),
        handNumber: String(meta.handNumber || ''),
        factsLine: handOfMonthFactsLine({ ...meta, variant: cleanField(meta.variant, 12), potBigBlinds }),
        potChips,
        potBigBlinds,
        potLabel,
        board,
        token,
        replayPath: `/h/${token}`,
        replayUrl: `${origin}/h/${token}`,
        replayLabel: `smarter.poker/h/${token}`,
    };
}
