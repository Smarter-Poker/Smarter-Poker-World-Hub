/**
 * Shared, dependency-free operational notification copy & title-case normaliser.
 *
 * Mirrors Club Arena's `src/lib/notificationDisplay.ts` so system and
 * operational alerts (`type === 'system'`, `data.source === 'owner-real-alert'`,
 * `OWNER_OPERATIONAL_TYPES`, or rows carrying `data.alert`) humanise raw
 * database/telemetry `snake_case` tokens (`all_in_showdown` -> `All-In Showdown`,
 * `showdown_checked_river` -> `Showdown Checked River`,
 * `fn_ca_hand_gap_watch` -> `Hand Gap Watch`) while preserving URLs, `/paths`,
 * `@handles`, `.sql`/code filenames, internal-dot hostnames, UUIDs, hex SHAs/IDs,
 * `$35K` magnitude suffixes, trailing `...`, and all player/social copy verbatim.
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

function humaniseNonUrlFragment(fragment) {
    const trailingPunctMatch = /[.?:]+$/.exec(fragment);
    const trailingPunct = trailingPunctMatch ? trailingPunctMatch[0] : '';
    const core = trailingPunct ? fragment.slice(0, -trailingPunct.length) : fragment;
    if (!/^[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+$/.test(core)) {
        return fragment;
    }
    return humaniseSnakeToken(core) + trailingPunct;
}

export function formatNotificationDisplayText(text, type, data) {
    if (typeof text !== 'string' || !text) return text ?? '';
    if (!text.includes('_') || !isOperationalTelemetryNotification(type, data)) return text;

    return text.replace(/[^\s()[\]{}<>"'\u2018\u2019\u201c\u201d,;!`]+/g, (word) => {
        if (word.includes('/') || word.includes('://') || word.startsWith('@')) {
            return word;
        }
        if (word.includes('=')) {
            return word.split('=').map(humaniseNonUrlFragment).join('=');
        }
        return humaniseNonUrlFragment(word);
    });
}

/**
 * Title-case notification copy for display without destroying acronyms,
 * `$35K` magnitude suffixes, URLs, `/paths`, `@handles`, `.sql` filenames,
 * multi-label hostnames (`accounts.hetzner.com`), UUIDs, or hex SHAs/entity IDs.
 *
 * Kept behaviourally identical to `enforceTitleCase` in `pages/api/notifications/feed.js`
 * (pinned by `__tests__/operational-alert-resolution-and-copy.law.test.mjs`).
 */
export function enforceNotificationTitleCase(str) {
    if (!str) return '';
    return String(str)
        .split(' ')
        .map((word, idx, words) => {
            if (!word) return word;
            const trimmed = word
                .replace(/^[("'\u2018\u201c[\]{}<>`]+/, '')
                .replace(/[)"'\u2019\u201d[\]{}<>`,.;:!?]+$/, '');
            if (!trimmed) return word;
            // Preserve URLs, relative paths, @handles, code/SQL filenames, domains, and UUIDs verbatim.
            if (
                trimmed.includes('://') ||
                trimmed.startsWith('/') ||
                trimmed.startsWith('@') ||
                /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(trimmed) ||
                /\.(?:sql|mjs|cjs|jsx?|tsx?|json|ya?ml|md|sh|py)$/i.test(trimmed) ||
                /^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/.*)?$/i.test(trimmed) && /\.(?:com|poker|io|net|org|dev|co|gov|edu|app|cloud|ai)\b/i.test(trimmed)
            ) {
                return word;
            }
            // Preserve parenthesised lowercase hex git SHAs `(abcdefab)` and entity tag hex prefixes `[table aabbccdd]`.
            if (/^\([0-9a-f]{7,40}\)[.,;:!?]*$/.test(word)) return word;
            if (/^[0-9a-f]{7,40}$/.test(trimmed) && idx > 0) {
                const prevCore = (words[idx - 1] || '').replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '').toLowerCase();
                if (prevCore === 'table' || prevCore === 'tournament' || prevCore === 'club' ||
                    prevCore === 'hand' || prevCore === 'commit' || prevCore === 'sha') {
                    return word;
                }
            }
            // Already an acronym / deliberately capitalised, or numeric magnitude token (`$35K`, `$100M`, `5X`, `PLO5`).
            const letters = word.replace(/[^A-Za-z]/g, '');
            if (letters.length >= 2 && letters === letters.toUpperCase()) return word;
            if (letters.length >= 1 && /[0-9]/.test(word) && letters === letters.toUpperCase()) return word;
            return word.toLowerCase().replace(/[A-Za-z0-9]+/g, (run, offset, full) => {
                if (/[0-9]/.test(run)) return run;
                const prev = offset > 0 ? full[offset - 1] : '';
                if (prev === "'" || prev === '\u2019') return run;
                if (prev === '(' && offset >= 2 && /[A-Za-z0-9]/.test(full[offset - 2])) return run;
                return run.charAt(0).toUpperCase() + run.slice(1);
            });
        })
        .join(' ');
}
