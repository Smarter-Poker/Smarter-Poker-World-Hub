/**
 * Shared, dependency-free operational notification copy normaliser.
 *
 * Mirrors Club Arena's `src/lib/notificationDisplay.ts` so system and
 * operational alerts (`type === 'system'`, `data.source === 'owner-real-alert'`,
 * `OWNER_OPERATIONAL_TYPES`, or rows carrying `data.alert`) humanise raw
 * database/telemetry `snake_case` tokens (`all_in_showdown` -> `All-In Showdown`,
 * `showdown_checked_river` -> `Showdown Checked River`,
 * `fn_ca_hand_gap_watch` -> `Hand Gap Watch`) while preserving URLs, `/paths`,
 * `@handles`, internal-dot hostnames, trailing `...`, and all player/social
 * notification copy verbatim.
 */
import { OWNER_OPERATIONAL_TYPES } from './ownerOperationalClassifier.mjs';

const SYSTEM_TELEMETRY_TYPES = new Set([
    'system',
    'club_security',
    'page_completion_nudge',
    'weekly_wire_published',
    'monthly_magazine_published',
    'engine_break_failed',
    'engine_break_recovered',
    'estate_digest',
    'admin_test',
    'self_test',
    'diagnostic',
    'financial_digest',
    'weekly_payout_report',
    'weekly_horse_promo_report',
    'weekly_settlement_summary',
    ...OWNER_OPERATIONAL_TYPES,
]);

export function isOperationalTelemetryNotification(type, data) {
    const t = typeof type === 'string' ? type.trim().toLowerCase() : '';
    if (SYSTEM_TELEMETRY_TYPES.has(t)) return true;
    if (data && typeof data === 'object') {
        const src = typeof data.source === 'string' ? data.source.trim() : '';
        if (src === 'owner-real-alert' || src === 'owner-route-reader-silence') return true;
        if (typeof data.alert === 'string' && data.alert.trim().length > 0) return true;
        if (typeof data.alertname === 'string' && data.alertname.trim().length > 0) return true;
    }
    return false;
}

function humaniseSegment(segment) {
    if (!segment) return segment;
    if (segment === segment.toLowerCase()) {
        return segment.charAt(0).toUpperCase() + segment.slice(1);
    }
    return segment;
}

function humaniseSnakeToken(token) {
    const rawParts = token.split('_').filter(Boolean);
    if (rawParts.length < 2) return token;
    let parts = rawParts;
    if (parts[0]?.toLowerCase() === 'fn' && parts.length >= 3) {
        const second = parts[1]?.toLowerCase();
        parts = (second === 'ca' || second === 'sp') && parts.length >= 4 ? parts.slice(2) : parts.slice(1);
    }
    if (parts[0]?.toLowerCase() === 'all' && parts[1]?.toLowerCase() === 'in') {
        const rest = parts.slice(2).map(humaniseSegment);
        return ['All-In', ...rest].join(' ');
    }
    return parts.map(humaniseSegment).join(' ');
}

export function formatNotificationDisplayText(text, type, data) {
    if (typeof text !== 'string' || !text) return text ?? '';
    if (!text.includes('_') || !isOperationalTelemetryNotification(type, data)) return text;

    return text.replace(/[^\s()[\]{}<>"',;:!?]+/g, (word) => {
        if (word.includes('/') || word.includes('://') || word.startsWith('@')) {
            return word;
        }
        const trailingDotsMatch = /\.+$/.exec(word);
        const trailingDots = trailingDotsMatch ? trailingDotsMatch[0] : '';
        const core = trailingDots ? word.slice(0, -trailingDots.length) : word;
        if (!/^[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+$/.test(core)) {
            return word;
        }
        return humaniseSnakeToken(core) + trailingDots;
    });
}
