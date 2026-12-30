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
        if (
            src === 'owner-real-alert' ||
            src === 'owner-attention' ||
            src === 'owner-route-reader-silence'
        ) {
            return true;
        }
        if (typeof data.alert === 'string' && data.alert.trim().length > 0) return true;
        if (typeof data.alertname === 'string' && data.alertname.trim().length > 0) return true;
    }
    return false;
}

const EMAIL_TOKEN_RE = /^[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}$/;
const UUID_TOKEN_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const HEX_VALUE_RE = /^(?:0x)?[0-9a-f]{7,64}$/i;
const FILE_OR_DOMAIN_EXT_RE = /\.(?:sql|mjs|cjs|jsx?|tsx?|json|ya?ml|md|sh|py|css|html|txt|csv|log|toml|ini|lock|env|com|poker|io|net|org|dev|co|gov|edu|app|cloud|ai)$/i;
const SQL_SCHEMA_NAMES = new Set([
    'public',
    'smarter_private',
    'auth',
    'storage',
    'extensions',
    'vault',
    'pg_catalog',
    'information_schema',
]);
const SQL_SCHEMA_PREFIX_RE = new RegExp(`\\b(?:${[...SQL_SCHEMA_NAMES].join('|')})\\.[A-Za-z]`, 'i');
const LOWERCASE_METRIC_UNITS = new Set([
    'ms',
    'us',
    'ns',
    'kb',
    'mb',
    'gb',
    'tb',
    'kbps',
    'mbps',
    'hz',
    'khz',
]);
const PRECEDING_NUMERIC_TOKEN_RE = /^[+-]?\$?\d+(?:[.,]\d+)*%?$/;

function stripOuterPunct(token) {
    return String(token || '')
        .replace(/^[("'\u2018\u201c[\]{}<>`]+/, '')
        .replace(/[)"'\u2019\u201d[\]{}<>`,.;:!?]+$/, '');
}

function isEmailToken(token) {
    const core = stripOuterPunct(token);
    return Boolean(core) && EMAIL_TOKEN_RE.test(core);
}

function humaniseSegment(segment) {
    if (!segment) return segment;
    if (segment === segment.toLowerCase()) {
        return segment.charAt(0).toUpperCase() + segment.slice(1);
    }
    return segment;
}

function humaniseSnakeToken(token, { allowSingle = false } = {}) {
    const rawParts = token.split('_').filter(Boolean);
    if (rawParts.length === 0) return token;
    if (rawParts.length < 2) return allowSingle ? humaniseSegment(rawParts[0]) : token;
    let parts = rawParts;
    if (parts[0]?.toLowerCase() === 'fn' && parts.length >= 2) {
        const second = parts[1]?.toLowerCase();
        if ((second === 'ca' || second === 'sp') && parts.length >= 3) {
            parts = parts.slice(2);
        } else if (parts.length >= 2) {
            parts = parts.slice(1);
        }
    }
    if (parts[0]?.toLowerCase() === 'all' && parts[1]?.toLowerCase() === 'in') {
        const rest = parts.slice(2).map(humaniseSegment);
        return ['All-In', ...rest].join(' ');
    }
    return parts.map(humaniseSegment).join(' ');
}

function humanizeTelemetrySegment(fragment) {
    const trailingPunctMatch = /[.?:]+$/.exec(fragment);
    const trailingPunct = trailingPunctMatch ? trailingPunctMatch[0] : '';
    const core = trailingPunct ? fragment.slice(0, -trailingPunct.length) : fragment;
    if (!core || FILE_OR_DOMAIN_EXT_RE.test(core)) {
        return fragment;
    }
    const schemaQual = /^([A-Za-z][A-Za-z0-9_]*)\.([A-Za-z][A-Za-z0-9_]*)$/.exec(core);
    if (schemaQual) {
        const prefix = schemaQual[1];
        const member = schemaQual[2];
        if (SQL_SCHEMA_NAMES.has(prefix.toLowerCase())) {
            return humaniseSnakeToken(member, { allowSingle: true }) + trailingPunct;
        }
        if (prefix.includes('_') || member.includes('_')) {
            const left = humaniseSnakeToken(prefix, { allowSingle: true });
            const right = humaniseSnakeToken(member, { allowSingle: true });
            return `${left}: ${right}${trailingPunct}`;
        }
    }
    if (!/^[A-Za-z][A-Za-z0-9]*(?:_[A-Za-z0-9]+)+$/.test(core)) {
        return fragment;
    }
    return humaniseSnakeToken(core) + trailingPunct;
}

const humaniseNonUrlFragment = humanizeTelemetrySegment;

function isProtectedRhsValue(segment) {
    const core = stripOuterPunct(segment);
    if (!core) return true;
    return (
        segment.includes('/') ||
        segment.includes('://') ||
        core.startsWith('@') ||
        EMAIL_TOKEN_RE.test(core) ||
        UUID_TOKEN_RE.test(core) ||
        HEX_VALUE_RE.test(core) ||
        FILE_OR_DOMAIN_EXT_RE.test(core)
    );
}

function normaliseSqlCallSpacing(chunk) {
    // Separate snake_case / schema-qualified SQL function calls `fn_name(args)` -> `fn_name (args)`
    // (or drop empty `()` on `fn_name()`) without ever touching English plurals like `subscription(s)`.
    return chunk.replace(
        /\b((?:[A-Za-z][A-Za-z0-9_]*\.)?[A-Za-z][A-Za-z0-9_]*)\(([^()\n]*)\)/g,
        (full, ident, args) => {
            const dotIdx = ident.indexOf('.');
            const schema = dotIdx > -1 ? ident.slice(0, dotIdx) : '';
            const fnName = dotIdx > -1 ? ident.slice(dotIdx + 1) : ident;
            const isSqlCall =
                fnName.includes('_') ||
                schema.includes('_') ||
                (schema && SQL_SCHEMA_NAMES.has(schema.toLowerCase()));
            if (!isSqlCall) return full;
            const trimmedArgs = args.trim();
            return trimmedArgs ? `${ident} (${trimmedArgs})` : ident;
        }
    );
}

export function formatNotificationDisplayText(text, type, data) {
    if (typeof text !== 'string' || !text) return text ?? '';
    if ((!text.includes('_') && !SQL_SCHEMA_PREFIX_RE.test(text)) || !isOperationalTelemetryNotification(type, data)) {
        return text;
    }

    // Split out full URLs first so query strings and parenthesised URL fragments stay 100% verbatim.
    return text
        .split(/(https?:\/\/\S+)/gi)
        .map((part) => {
            if (/^https?:\/\//i.test(part)) return part;
            return normaliseSqlCallSpacing(part).replace(
                /[^\s()[\]{}<>"'\u2018\u2019\u201c\u201d,;!`]+/g,
                (word) => {
                    if (
                        word.includes('://') ||
                        word.startsWith('/') ||
                        word.startsWith('@') ||
                        isEmailToken(word)
                    ) {
                        return word;
                    }
                    if (word.includes('=')) {
                        return word
                            .split('=')
                            .map((seg, idx) => {
                                if (idx === 0) return seg;
                                if (isProtectedRhsValue(seg)) return seg;
                                if (seg.includes('/') || seg.includes('://') || seg.startsWith('@') || isEmailToken(seg)) {
                                    return seg;
                                }
                                return humanizeTelemetrySegment(seg);
                            })
                            .join('=');
                    }
                    if (word.includes('/')) {
                        const core = stripOuterPunct(word);
                        if (/^[a-z0-9-]+(?:\.[a-z0-9-]+)+\//i.test(core)) {
                            return word;
                        }
                        const slashParts = word.split('/');
                        const hasSnakePart = slashParts.some((p) => p.includes('_'));
                        const allTelemetryIdentifiers =
                            slashParts.length >= 2 &&
                            slashParts.every((p) => /^[A-Za-z][A-Za-z0-9_.]*[.?:]*$/.test(p));
                        if (hasSnakePart && allTelemetryIdentifiers) {
                            return slashParts.map((p) => humanizeTelemetrySegment(p)).join('/');
                        }
                        return word;
                    }
                    return humanizeTelemetrySegment(word);
                }
            );
        })
        .join('');
}

/**
 * Title-case notification copy for display without destroying acronyms,
 * `$35K` magnitude suffixes, `PLO5-Max` / `iOS18` alphanumeric compounds,
 * space-separated metric units (`250 ms`), URLs, `/paths`, `@handles`,
 * `.sql` filenames, multi-label hostnames (`accounts.hetzner.com`), UUIDs,
 * or hex SHAs/entity IDs.
 *
 * Kept behaviourally identical to `enforceTitleCase` in `pages/api/notifications/feed.js`
 * (pinned by `__tests__/operational-alert-resolution-and-copy.law.test.mjs`).
 */
function titleCaseSingleToken(word, idx, words, { isRhsValue = false } = {}) {
    if (!word) return word;
    const trimmed = stripOuterPunct(word);
    if (!trimmed) return word;
    // Preserve URLs, relative paths, @handles, emails, code/SQL filenames, domains, and UUIDs verbatim.
    if (
        trimmed.includes('://') ||
        trimmed.startsWith('/') ||
        trimmed.startsWith('@') ||
        EMAIL_TOKEN_RE.test(trimmed) ||
        UUID_TOKEN_RE.test(trimmed) ||
        /\.(?:sql|mjs|cjs|jsx?|tsx?|json|ya?ml|md|sh|py)$/i.test(trimmed) ||
        (/^[a-z0-9-]+(?:\.[a-z0-9-]+)+(?:\/.*)?$/i.test(trimmed) &&
            /\.(?:com|poker|io|net|org|dev|co|gov|edu|app|cloud|ai)\b/i.test(trimmed))
    ) {
        return word;
    }
    if (isRhsValue && (word.includes('/') || HEX_VALUE_RE.test(trimmed))) {
        return word;
    }
    if (!trimmed.includes('://') && word.includes('=')) {
        return word
            .split('=')
            .map((seg, segIdx) => titleCaseSingleToken(seg, idx, words, { isRhsValue: segIdx > 0 }))
            .join('=');
    }
    // Preserve lowercase metric units (`250 ms`, `+420 ms`, `1.5 gb`, `100 mbps`) when preceded by a numeric token.
    if (LOWERCASE_METRIC_UNITS.has(trimmed) && idx > 0) {
        const prevTrimmed = stripOuterPunct(words[idx - 1] || '');
        if (PRECEDING_NUMERIC_TOKEN_RE.test(prevTrimmed)) {
            return word;
        }
    }
    // Preserve parenthesised lowercase hex git SHAs `(abcdefab)` and entity tag hex prefixes `[table aabbccdd]`.
    if (/^\([0-9a-f]{7,40}\)[.,;:!?]*$/.test(word)) return word;
    if (/^[0-9a-f]{7,40}$/.test(trimmed) && idx > 0) {
        const prevCore = (words[idx - 1] || '').replace(/^[^A-Za-z]+|[^A-Za-z]+$/g, '').toLowerCase();
        if (
            prevCore === 'table' ||
            prevCore === 'tournament' ||
            prevCore === 'club' ||
            prevCore === 'hand' ||
            prevCore === 'commit' ||
            prevCore === 'sha'
        ) {
            return word;
        }
    }
    // Already an acronym / deliberately capitalised whole token (`NLH`, `P&L`, `$35K`, `$100M`, `5X`, `PLO5`).
    const letters = word.replace(/[^A-Za-z]/g, '');
    if (letters.length >= 2 && letters === letters.toUpperCase()) return word;
    if (letters.length >= 1 && /[0-9]/.test(word) && letters === letters.toUpperCase()) return word;
    const isInlinePlural = /^[A-Za-z]+\((?:s|es|ies)\)[.,;:!?]*$/i.test(trimmed) ||
        /^[A-Za-z]+\((?:s|es|ies)\)[.,;:!?]*$/i.test(word);
    // Inspect each `[A-Za-z0-9]+` sub-run BEFORE lowercasing so compound alphanumeric
    // runs (`PLO5` in `PLO5-Max`, `iOS18`, `8872BB9D`) and acronym runs (`PLO`, `NLH`, `UTG`)
    // preserve their original casing.
    return word.replace(/[A-Za-z0-9]+/g, (run, offset, full) => {
        if (/[0-9]/.test(run)) return run;
        if (run.length >= 2 && run === run.toUpperCase()) return run;
        const prev = offset > 0 ? full[offset - 1] : '';
        if (prev === "'" || prev === '\u2019') return run.toLowerCase();
        if (prev === '(' && isInlinePlural && offset >= 2 && /[A-Za-z0-9]/.test(full[offset - 2])) {
            return run.toLowerCase();
        }
        return run.charAt(0).toUpperCase() + run.slice(1).toLowerCase();
    });
}

export function enforceNotificationTitleCase(str) {
    if (!str) return '';
    return String(str)
        .split(' ')
        .map((word, idx, words) => titleCaseSingleToken(word, idx, words))
        .join(' ');
}

/**
 * AN OWNER ALERT SHOWS ITS OWN HEADLINE (2026-12-30).
 *
 * Every alert in the 'dealing' group is stored with the group's one title,
 * 'Tables Have Stopped Dealing', because the push guard and the routing read it.
 * What really happened is the first line of its message ('Tournament Did Not
 * Start'). The feed printed the group title in bold over an event that had only
 * not started. The stored row is untouched; only the shown copy changes. A row
 * without a separate headline line is returned as it came.
 */
export function withOwnerAlertHeadline(row) {
    if (row?.data?.source !== 'owner-real-alert' || row.data.kind !== 'dealing') return row;
    if (typeof row.message !== 'string') return row;
    const split = row.message.indexOf('\n');
    if (split < 1) return row;
    const headline = row.message.slice(0, split).trim();
    const detail = row.message.slice(split + 1).trim();
    // A headline is a short title. A line that ends a sentence is alert detail.
    if (!headline || !detail || headline.length > 60 || /[.!?:]$/.test(headline)) return row;
    return { ...row, title: headline, message: detail };
}
