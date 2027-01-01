/**
 * Smarter.Poker Daily Operations Digest - email rendering.
 *
 * Pure functions: digest JSON (public.fn_sp_daily_digest) in, subject / HTML /
 * plain text out. No I/O, so the whole layout is covered by
 * __tests__/daily-digest.test.mjs. The look matches the Pep Nation Lab digest
 * (dark card, teal accent, red only where a rule fired).
 */
import { homeGameHostRows, homeGamesRows, weekRows } from './homeGames.mjs';
import { hubStuckRows } from './hubStuck.mjs';
import { searchGrowthRows } from './searchGrowth.mjs';

const C = {
    page: '#05070a',
    card: '#0b0f14',
    row: '#121821',
    line: '#1e2632',
    text: '#e7edf3',
    muted: '#8a97a8',
    teal: '#4fc1b3',
    red: '#ef4444',
    amber: '#86daff',
    green: '#22c55e',
};

export function esc(v) {
    return String(v ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

const num = (v) => (v === null || v === undefined || v === '' || Number.isNaN(Number(v)) ? null : Number(v));

export function fmtInt(v) {
    const n = num(v);
    if (n === null) return '0';
    return Math.round(n).toLocaleString('en-US');
}

export function fmtNum(v, digits = 2) {
    const n = num(v);
    if (n === null) return '0';
    return n.toLocaleString('en-US', { minimumFractionDigits: 0, maximumFractionDigits: digits });
}

/** Chips: whole numbers bare, anything fractional to exactly two places (4,166.20). */
export function fmtChips(v) {
    const n = num(v);
    if (n === null) return '0';
    const whole = Math.abs(n - Math.round(n)) < 0.005;
    return n.toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: whole ? 0 : 2 });
}

export function fmtUsd(v) {
    const n = num(v) ?? 0;
    return `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function fmtPct(part, whole) {
    const p = num(part);
    const w = num(whole);
    if (!w) return 'n/a';
    return `${Math.round((p / w) * 100)}%`;
}

/** A 0 to 1 share as a whole percent ("42%"). */
export function fmtShare(v) {
    const n = num(v);
    if (n === null) return '0%';
    return `${Math.round(n * 100)}%`;
}

/**
 * Shown for a Phase 4 metric that an older day's metrics JSON does not carry.
 * Not an em dash: the owner bans em dashes in user-visible text (AGENT-PLAYBOOK).
 */
export const MISSING = 'n/a';

export function get(obj, path) {
    return path.split('.').reduce((o, k) => (o === null || o === undefined ? undefined : o[k]), obj);
}

/** Average of the series for `key` over the days before the digest day. */
export function priorAverage(digest, key) {
    const s = (digest?.series?.[key] || []).filter((p) => p.day !== digest.day && p.v !== null);
    if (!s.length) return null;
    return s.reduce((a, p) => a + Number(p.v || 0), 0) / s.length;
}

function delta(cur, prev) {
    const c = num(cur);
    const p = num(prev);
    if (c === null || p === null) return '';
    const d = c - p;
    if (Math.abs(d) < 1e-9) return 'same';
    const sign = d > 0 ? '+' : '-';
    const abs = Math.abs(d);
    return `${sign}${abs >= 100 ? Math.round(abs).toLocaleString('en-US') : fmtNum(abs, 2)}`;
}

/** Seven small bars, built from table cells so every inbox renders them. */
export function trendBars(points) {
    const vals = (points || []).map((p) => Math.max(0, Number(p.v) || 0));
    if (vals.length < 2) return '';
    const max = Math.max(...vals, 1);
    const cells = vals
        .map((v, i) => {
            const h = Math.max(2, Math.round((v / max) * 18));
            const color = i === vals.length - 1 ? C.teal : '#2a3442';
            return `<td style="padding:0 1px;vertical-align:bottom;"><div style="width:6px;height:${h}px;background:${color};border-radius:1px;font-size:0;line-height:0;">&nbsp;</div></td>`;
        })
        .join('');
    return `<table role="presentation" cellpadding="0" cellspacing="0" style="display:inline-table;vertical-align:middle;margin-right:8px;"><tr>${cells}</tr></table>`;
}

const SECTION_DEFS = [
    {
        title: 'Growth',
        rows: [
            { label: 'New Signups (Real Players)', path: 'growth.signups', fmt: fmtInt, series: 'signups' },
            { label: '- Phone Verified', path: 'growth.signups_phone_verified', fmt: fmtInt },
            { label: '- Email Confirmed', path: 'growth.signups_email_confirmed', fmt: fmtInt },
            { label: 'Active Players', path: 'growth.active_humans', fmt: fmtInt, series: 'active_humans' },
            { label: 'Active Horses', path: 'growth.active_horses', fmt: fmtInt },
            { label: 'Referral Signups', path: 'growth.referral_signups', fmt: fmtInt },
            { label: 'Club Joins', path: 'growth.club_joins', fmt: fmtInt },
            { label: 'Clubs Created', path: 'growth.clubs_created', fmt: fmtInt },
            { label: 'Active VIPs', path: 'growth.vip_active_humans', fmt: fmtInt },
            { label: 'Total Real Players', path: 'growth.humans_total', fmt: fmtInt },
            { label: 'Test Accounts Created (Excluded)', path: 'growth.fixture_accounts_created', fmt: fmtInt, quiet: true },
        ],
    },
    {
        title: 'Money',
        rows: [
            { label: 'Cash Game Rake', path: 'money.cash_rake', fmt: fmtNum, series: 'cash_rake' },
            { label: 'Tournament And Spin Rake', path: 'money.tournament_rake', fmt: fmtNum, series: 'tournament_rake' },
            { label: '- Paid By Real Players', path: 'money.rake_paid_by_humans', fmt: fmtNum },
            { label: '- Paid By Horses', path: 'money.rake_paid_by_horses', fmt: fmtNum },
            { label: 'Rakeback Paid', path: 'money.rakeback_paid', fmt: fmtNum },
            { label: 'Commissions Paid', path: 'money.commissions_paid', fmt: fmtNum },
            { label: 'Bad Beat Jackpot Contributions', path: 'money.bbj_contributions', fmt: fmtNum },
            { label: 'Bad Beat Jackpot Pools', path: 'money.bbj_pool_total', fmt: fmtNum },
            { label: 'Chips Minted', path: 'money.minted', fmt: fmtNum },
            { label: 'Chips Burned', path: 'money.burned', fmt: fmtNum },
            { label: 'Unexplained Supply Drift', path: 'money.supply_unexplained', fmt: fmtNum, redIf: (v) => Number(v) !== 0 },
        ],
    },
    {
        title: 'Diamonds',
        rows: [
            { label: 'Diamonds Given Out', path: 'diamonds.given_out', fmt: fmtInt, series: 'diamonds_given' },
            { label: 'Diamonds Taken In', path: 'diamonds.taken_in', fmt: fmtInt, series: 'diamonds_taken' },
            { label: 'Net Issued', path: 'diamonds.net_issued', fmt: fmtInt },
            { label: 'Moved Into Club Arena', path: 'diamonds.into_club_arena', fmt: fmtInt },
            { label: 'Moved Out Of Club Arena', path: 'diamonds.out_of_club_arena', fmt: fmtInt },
            { label: 'Transfers', path: 'diamonds.transfers', fmt: fmtInt },
            { label: 'Held By Real Players', path: 'diamonds.circulation_players', fmt: fmtInt },
            { label: '- Liability In USD', path: 'diamonds.circulation_usd', fmt: fmtUsd },
            { label: 'All Wallets (Incl. Horses)', path: 'diamonds.circulation', fmt: fmtInt, quiet: true },
        ],
        breakdowns: [
            { label: 'Given Out By Source', path: 'diamonds.given_by_source' },
            { label: 'Taken In By Game Or Store', path: 'diamonds.taken_by_sink' },
        ],
    },
    {
        title: 'Sales And VIP',
        rows: [
            { label: 'Total Revenue', path: 'sales.revenue_usd', fmt: fmtUsd, series: 'revenue_usd' },
            { label: 'Diamond Packages', path: 'sales.diamond_packages.count', fmt: fmtInt, extra: 'sales.diamond_packages.usd' },
            { label: 'New VIP Subscriptions', path: 'sales.vip_new.count', fmt: fmtInt, extra: 'sales.vip_new.usd' },
            { label: 'VIP Auto-Renewals', path: 'sales.vip_renewals.count', fmt: fmtInt, extra: 'sales.vip_renewals.usd', naIfMissing: true },
            { label: 'Commander Subscriptions', path: 'sales.commander_subscriptions.count', fmt: fmtInt, extra: 'sales.commander_subscriptions.usd', naIfMissing: true },
            { label: 'Lifetime VIP', path: 'sales.vip_lifetime.count', fmt: fmtInt, extra: 'sales.vip_lifetime.usd' },
            { label: 'Merch Orders', path: 'sales.merch.count', fmt: fmtInt, extra: 'sales.merch.usd' },
            { label: 'VIP Cancellations', path: 'sales.vip_cancelled', fmt: fmtInt },
            // Owner direction 2026-12-27: never show declined cards / payment failures in the daily digest.
            { label: 'VIP Renewal Rewards Pending / Failed', path: 'sales.vip_renewal_rewards_open.pending', fmt: fmtInt, extraRaw: 'sales.vip_renewal_rewards_open.failed', naIfMissing: true, redIf: (v) => Number(v) > 0 },
            { label: 'Estimated Active VIP MRR', path: 'sales.vip_active_breakdown.mrr_usd', fmt: fmtUsd, naIfMissing: true },
            { label: 'Upcoming 7d VIP Renewals', path: 'sales.vip_upcoming_7d.renewing_count', fmt: fmtInt, extra: 'sales.vip_upcoming_7d.renewing_usd', naIfMissing: true },
            { label: '$1 Promo To $20 Renewal Rate', path: 'sales.vip_promo_conversion.rate', fmt: fmtShare, naIfMissing: true },
            { label: '$1 VIP Offer Seen', path: 'vip_funnel.offer_seen', fmt: fmtInt, naIfMissing: true },
            { label: '$1 VIP Checkouts Started', path: 'vip_funnel.checkout_started', fmt: fmtInt, naIfMissing: true },
            { label: '$1 VIP Stripe Sessions Opened', path: 'vip_funnel.sessions_created', fmt: fmtInt, naIfMissing: true },
            { label: '$1 VIP Seen-To-Paid Rate', path: 'vip_funnel.seen_to_paid_rate', fmt: fmtShare, naIfMissing: true },
            { label: 'VIP Plan Switches', path: 'sales.vip_plan_switches', fmt: fmtInt },
            { label: 'Test VIP Checkouts (Excluded)', path: 'sales.vip_test_excluded', fmt: fmtInt, naIfMissing: true, quiet: true },
            { label: 'Store Purchases (Diamonds)', path: 'sales.store_purchases.count', fmt: fmtInt },
            { label: 'Club Shop Purchases', path: 'sales.club_shop_purchases', fmt: fmtInt },
            { label: 'Merch Shipped / Delivered', path: 'sales.merch_shipped', fmt: fmtInt, extraRaw: 'sales.merch_delivered' },
            { label: 'Refunds', path: 'sales.refunds_usd', fmt: fmtUsd, redIf: (v) => Number(v) > 0 },
            { label: 'Disputes', path: 'sales.disputes', fmt: fmtInt, redIf: (v) => Number(v) > 0 },
        ],
        breakdowns: [
            { label: '$1 VIP Checkouts By Entry Channel', path: 'vip_funnel.by_entry', skipIfEmpty: true },
            { label: '$1 VIP Signups By Payment Method', path: 'vip_funnel.payment_instruments', skipIfEmpty: true },
        ],
    },
    {
        title: 'Club Arena Play',
        rows: [
            { label: 'Hands Dealt', path: 'play.hands', fmt: fmtInt, series: 'hands' },
            { label: '- Cash / Tournament', path: 'play.hands_cash', fmt: fmtInt, extraRaw: 'play.hands_tournament' },
            { label: '- With A Real Player', path: 'play.hands_with_human', fmt: fmtInt },
            { label: 'Tables Dealing', path: 'play.tables_dealing', fmt: fmtInt },
            { label: 'Biggest Pot', path: 'play.biggest_pot', fmt: fmtNum },
            { label: 'Tournaments Cancelled', path: 'play.tournaments_cancelled', fmt: fmtInt },
            { label: 'Lightning Hands', path: 'play.lightning_hands', fmt: fmtInt },
            { label: 'Horse Fleet Seated (Avg / Max)', path: 'play.horse_fleet.avg_seated', fmt: fmtInt, extraRaw: 'play.horse_fleet.max_seated' },
            { label: 'Horse Net Result (BB, UTC Day)', path: 'play.horse_net_bb', fmt: fmtNum },
        ],
        breakdowns: [
            { label: 'Tournaments Started', path: 'play.tournaments_started' },
            { label: 'Tournaments Completed', path: 'play.tournaments_completed' },
        ],
    },
    {
        title: 'Agents And Cashouts',
        rows: [
            { label: 'Cashouts Requested', path: 'agents.cashouts_requested.count', fmt: fmtInt },
            { label: 'Cashouts Completed', path: 'agents.cashouts_completed', fmt: fmtInt },
            { label: 'Agent Credit Invoices', path: 'agents.agent_credit_invoices', fmt: fmtInt, redIf: (v) => Number(v) > 0 },
            { label: 'Agent Funding', path: 'agents.agent_funding', fmt: fmtNum },
            { label: 'Commission Settlements', path: 'agents.commission_settlements.count', fmt: fmtInt },
        ],
        breakdowns: [{ label: 'Invoices Issued', path: 'agents.invoices_issued' }],
    },
    {
        title: 'Platform Health',
        rows: [
            { label: 'Engine Breaks Passed', path: 'health.breaks.passed', fmt: fmtInt, extraRaw: 'health.breaks.total', of: true },
            { label: 'Breaks Restartable', path: 'health.breaks.gate_opened', fmt: fmtInt, extraRaw: 'health.breaks.total', of: true, naIfMissing: true },
            { label: 'Engine Restarts Outside A Break', path: 'health.engine_restarts_outside_break', fmt: fmtInt, naIfMissing: true, redIf: (v) => Number(v) > 0 },
            { label: 'Engine Deploys Shipped', path: 'health.deploys.shipped', fmt: fmtInt, extraRaw: 'health.deploys.attempted', of: true },
            { label: 'New Critical Alerts', path: 'health.alerts_new.critical', fmt: fmtInt, series: 'critical_alerts' },
            { label: '- Distinct Critical Alerts', path: 'health.alerts_new.critical_distinct', fmt: fmtInt, naIfMissing: true },
            { label: 'New Warning Alerts', path: 'health.alerts_new.warning', fmt: fmtInt },
            { label: 'Alerts Verified Fixed', path: 'health.alerts_fixed', fmt: fmtInt },
            { label: 'Open Financial Alerts', path: 'health.financial_alerts_open', fmt: fmtInt },
            { label: '- Actionable', path: 'health.financial_alerts_open_actionable', fmt: fmtInt, naIfMissing: true },
            { label: 'Tournaments Stuck Running', path: 'health.tournaments_stuck_running', fmt: fmtInt, naIfMissing: true, redIf: (v) => Number(v) > 0 },
            { label: 'Tournaments Past Start Still Registering', path: 'health.tournaments_past_start_registering', fmt: fmtInt, naIfMissing: true, redIf: (v) => Number(v) > 0 },
            { label: 'Open Drift Incidents', path: 'health.drift_open', fmt: fmtInt },
            { label: '- Past Deadline', path: 'health.drift_past_deadline', fmt: fmtInt, redIf: (v) => Number(v) > 0 },
            { label: '- Needing Manual Repair', path: 'health.drift_open_manual_needed', fmt: fmtInt, naIfMissing: true },
            { label: 'Ledger Invariant Findings', path: 'health.ledger_findings', fmt: fmtInt, redIf: (v) => Number(v) > 0 },
            { label: 'Diamond Incidents (Warning+)', path: 'health.diamond_incidents_new', fmt: fmtInt },
            { label: 'Client Errors', path: 'health.client_errors', fmt: fmtInt, series: 'client_errors' },
            { label: '- Distinct Users Affected', path: 'health.client_errors_distinct_users', fmt: fmtInt, naIfMissing: true },
            { label: '- Share From The Top Error', path: 'health.client_errors_top_share', fmt: fmtShare, naIfMissing: true },
            { label: '- Database Timeouts', path: 'health.db_timeouts', fmt: fmtInt },
            { label: 'App Crashes', path: 'health.crashes', fmt: fmtInt, redIf: (v) => Number(v) > 0 },
            { label: 'Signup Errors', path: 'health.signup_errors', fmt: fmtInt, redIf: (v) => Number(v) > 0 },
            { label: 'Anti-Cheat Signals (Real Players)', path: 'health.collusion_signals', fmt: fmtInt, redIf: (v) => Number(v) > 0 },
            { label: 'Anti-Cheat Signals (Horse Pairs Only)', path: 'health.collusion_signals_horse_only', fmt: fmtInt, quiet: true },
            { label: 'Push Sent / Failed', path: 'health.push.sent', fmt: fmtInt, extraRaw: 'health.push.failed' },
        ],
    },
    {
        title: 'Engagement',
        rows: [
            { label: 'Daily Challenges Claimed', path: 'engagement.challenges_claimed', fmt: fmtInt },
            { label: 'Trivia Sessions', path: 'engagement.trivia_sessions', fmt: fmtInt },
            { label: 'Training Answers', path: 'engagement.training_answers', fmt: fmtInt },
            { label: 'Social Posts / Comments', path: 'engagement.social_posts', fmt: fmtInt, extraRaw: 'engagement.social_comments' },
            { label: 'Likes', path: 'engagement.social_likes', fmt: fmtInt },
            { label: 'Reels Posted', path: 'engagement.reels', fmt: fmtInt },
            { label: 'Videos Added To The Library', path: 'engagement.videos_added', fmt: fmtInt },
        ],
    },
    {
        title: 'Security',
        rows: [
            { label: 'Signup Abuse Hits', path: 'security.signup_abuse_hits', fmt: fmtInt },
            { label: 'Player Accounts Deleted', path: 'security.accounts_deleted', fmt: fmtInt },
            { label: 'Login Probe Failures', path: 'security.login_probe_failures', fmt: fmtInt, redIf: (v) => Number(v) > 0 },
            { label: 'Recovery Probe Failures', path: 'security.recovery_probe_failures', fmt: fmtInt, naIfMissing: true, redIf: (v) => Number(v) > 0 },
            { label: 'Signup Probe Failures', path: 'security.signup_probe_failures', fmt: fmtInt, naIfMissing: true, redIf: (v) => Number(v) > 0 },
            { label: 'Trigger Audit Failures', path: 'security.trigger_audit_failures', fmt: fmtInt, naIfMissing: true, redIf: (v) => Number(v) > 0 },
            { label: 'Admin Accounts', path: 'security.admin_ids.length', fmt: fmtInt },
        ],
    },
    {
        title: 'Cost And Capacity',
        rows: [
            { label: 'Database Size (GB)', path: 'capacity.db_size_gb', fmt: fmtNum },
            { label: 'Database Connections', path: 'capacity.connections', fmt: fmtInt },
            { label: 'Cache Hit Rate (%)', path: 'capacity.cache_hit_pct', fmt: fmtNum },
        ],
    },
];

// Dan, 2026-10-26: the digest must read in one screen. A value cell used to be
// white-space:nowrap as a whole, sub-line included, so one long value (an
// 886-character name list) or a long grey sub-line forced the 600px card to
// 6,300px and Gmail stretched every label away from its number. Short values
// stay on one line; long values and every sub-line wrap inside the card.
const NOWRAP_VALUE_MAX = 28;

function rowHtml(label, valueHtml, sub, red, quiet) {
    const vColor = red ? C.red : quiet ? C.muted : C.text;
    const plainLen = String(valueHtml ?? '').replace(/<[^>]*>/g, '').length;
    const valueWrap = plainLen <= NOWRAP_VALUE_MAX && /^[\s\d.,+/$%:−-]*$/.test(String(valueHtml ?? '').replace(/<[^>]*>/g, '')) ? 'white-space:nowrap;' : 'white-space:normal;word-break:break-word;';
    return `<tr><td style="padding:10px 14px;border-top:1px solid ${C.line};color:${quiet ? C.muted : C.text};font-size:14px;">${esc(label)}</td>`
        + `<td style="padding:10px 14px;border-top:1px solid ${C.line};text-align:right;">`
        + `<span style="color:${vColor};font-weight:700;font-size:14px;${valueWrap}">${valueHtml}</span>`
        + (sub ? `<div style="color:${C.muted};font-size:11px;margin-top:2px;white-space:normal;word-break:break-word;">${esc(sub)}</div>` : '')
        + `</td></tr>`;
}

function cardOpen(title) {
    return `<tr><td style="padding:22px 0 8px 0;color:${C.teal};font-size:12px;font-weight:700;letter-spacing:1.5px;text-transform:uppercase;">${esc(title)}</td></tr>`
        + `<tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;background:${C.row};border:1px solid ${C.line};border-radius:10px;border-collapse:separate;overflow:hidden;">`;
}
const cardClose = '</table></td></tr>';

function hasBreakdownEntries(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return false;
    return Object.values(obj).some((v) => Number(v) !== 0 && Number.isFinite(Number(v)));
}

function breakdownText(obj) {
    if (!obj || typeof obj !== 'object') return '';
    const entries = Object.entries(obj).filter(([, v]) => Number(v) !== 0);
    if (!entries.length) return 'None';
    return entries
        .sort((a, b) => Number(b[1]) - Number(a[1]))
        .map(([k, v]) => `${k.replace(/_/g, ' ')} ${fmtInt(v)}`)
        .join(', ');
}

/** Rows that render for one section: label, formatted value, comparison line, red flag. */
export function sectionRows(def, digest) {
    const m = digest.metrics || {};
    const p = digest.prev || null;
    return def.rows.map((r) => {
        let raw = get(m, r.path);
        if (r.path.endsWith('.length')) raw = (get(m, r.path.replace(/\.length$/, '')) || []).length;
        // Phase 4 rows: a day computed before the key existed shows MISSING,
        // never a made-up 0 and never a red flag.
        if (r.naIfMissing && num(raw) === null) {
            return { label: r.label, value: MISSING, sub: '', red: false, quiet: !!r.quiet, bars: '' };
        }
        let value = r.fmt(raw);
        if (r.extra) value += ` (${fmtUsd(get(m, r.extra))})`;
        if (r.extraRaw) {
            const extraVal = r.naIfMissing && num(get(m, r.extraRaw)) === null ? MISSING : fmtInt(get(m, r.extraRaw));
            value += r.of ? ` of ${extraVal}` : ` / ${extraVal}`;
        }
        const parts = [];
        if (p) {
            const prevRaw = r.path.endsWith('.length') ? (get(p, r.path.replace(/\.length$/, '')) || []).length : get(p, r.path);
            const d = delta(raw, prevRaw);
            if (d) parts.push(`${d} vs prior day`);
        }
        if (r.series) {
            const avg = priorAverage(digest, r.series);
            if (avg !== null) parts.push(`7 day avg ${avg >= 100 ? fmtInt(avg) : fmtNum(avg, 1)}`);
        }
        return {
            label: r.label,
            value,
            sub: parts.join(' · '),
            red: r.redIf ? !!r.redIf(raw) : false,
            quiet: !!r.quiet,
            bars: r.series ? trendBars(digest.series?.[r.series]) : '',
        };
    });
}

/** Long grouped titles end at the last complete item, never mid-word. */
export function shortTitle(title, max = 260) {
    const t = String(title || '');
    if (t.length <= max) return t;
    const cut = t.slice(0, max);
    const at = Math.max(cut.lastIndexOf(';'), cut.lastIndexOf(','));
    return `${(at > 40 ? cut.slice(0, at) : cut.slice(0, cut.lastIndexOf(' '))).trim()} and more`;
}

/** Clip prose cleanly on a separator or word boundary, never leaving an unclosed quote or parenthesis. */
export function cleanClip(text, max = 160) {
    const t = String(text ?? '').trim();
    if (t.length <= max) return t;
    const budget = Math.max(20, max - 3);
    const slice = t.slice(0, budget);
    const sep = Math.max(slice.lastIndexOf('; '), slice.lastIndexOf(', '));
    const space = slice.lastIndexOf(' ');
    const cutAt = sep > Math.floor(budget * 0.5) ? sep : (space > Math.floor(budget * 0.4) ? space : budget);
    let head = slice.slice(0, cutAt).replace(/[,;:\-\s]+$/, '');
    const openQuotes = (head.match(/"/g) || []).length % 2 === 1;
    const openParens = (head.match(/\(/g) || []).length - (head.match(/\)/g) || []).length;
    return `${head}...${openQuotes ? '"' : ''}${openParens > 0 ? ')'.repeat(openParens) : ''}`;
}

/** Format verified fix references cleanly on entry boundaries; never chop mid-quote. */
export function formatFixList(fixes, max = 260) {
    const unique = [];
    const seen = new Set();
    for (const raw of Array.isArray(fixes) ? fixes : []) {
        const s = String(raw ?? '').trim();
        if (!s || seen.has(s)) continue;
        seen.add(s);
        unique.push(s);
    }
    if (!unique.length) return '';
    const full = unique.join('; ');
    if (full.length <= max) return full;
    const kept = [];
    for (let i = 0; i < unique.length; i++) {
        const rem = unique.length - i - 1;
        const suffix = rem > 0 ? `; and ${rem} more` : '';
        const candidate = [...kept, unique[i]].join('; ');
        if (candidate.length + suffix.length <= max) {
            kept.push(unique[i]);
        } else {
            break;
        }
    }
    if (kept.length) {
        const rem = unique.length - kept.length;
        return rem > 0 ? `${kept.join('; ')}; and ${rem} more` : kept.join('; ');
    }
    const suffix = unique.length > 1 ? `; and ${unique.length - 1} more` : '';
    return `${cleanClip(unique[0], Math.max(40, max - suffix.length))}${suffix}`;
}

export const ATTENTION_STATUS_LABELS = Object.freeze({
    fixed: 'Resolved Or Reviewed',
    in_progress: 'Under Investigation',
    recovered: 'Recovered (Fix Unverified)',
    not_picked_up: 'Not Yet Picked Up',
    tracked: 'Recorded Alert; Assignment Unconfirmed',
});

function recoveredUnderInvestigation(item) {
    return item.status === 'in_progress' && Array.isArray(item.fixes) && item.fixes.length > 0
        && item.fixes.every((group) => group.total > 0 && group.recovered === group.total);
}

function attentionStatusLabel(item) {
    if (recoveredUnderInvestigation(item)) return 'Recovered (Under Investigation)';
    return ATTENTION_STATUS_LABELS[item.status] || 'Not Yet Picked Up';
}

/**
 * Formats the top blocker from a `db_activity_snapshot` array captured by
 * `public.fn_ca_post_commit_lag_watch()`. Pure, never emits em dashes.
 */
export function formatTopDbBlocker(snapshot) {
    const rows = Array.isArray(snapshot)
        ? snapshot
        : (Array.isArray(snapshot?.db_activity_snapshot) ? snapshot.db_activity_snapshot : []);
    const top = rows.find((r) => r && typeof r === 'object' && (r.wait_event || r.query_prefix || r.state));
    if (!top) return '';
    const waitParts = [top.wait_event_type, top.wait_event].filter(Boolean).map((s) => String(s).trim());
    const waitLabel = waitParts.length ? waitParts.join(':') : String(top.state || 'active').trim();
    const ageNum = num(top.age_s);
    const ageSuffix = ageNum !== null ? ` (${fmtNum(ageNum, 1)}s)` : '';
    const rawQuery = String(top.query_prefix || '').replace(/\s+/g, ' ').trim();
    const querySuffix = rawQuery ? `: ${cleanClip(rawQuery, 90)}` : '';
    return `[Top blocker: ${waitLabel}${ageSuffix}${querySuffix}]`;
}

/** One line per alert type: durable repair and recovery evidence for its original records. */
export function alertFixLines(it) {
    if (!Array.isArray(it?.fixes)) return [];
    return it.fixes.map((f) => {
        const formatted = formatFixList(f.fixes);
        const synthetic = Number.isSafeInteger(f.synthetic) && f.synthetic > 0 && f.synthetic <= f.total ? f.synthetic : 0;
        const production = f.total - synthetic;
        const lines = [];
        if (production || !synthetic) {
            const recovery = f.recovered > 0
                ? `. ${fmtInt(f.recovered)} of ${fmtInt(production)} recovered (cause not yet verified fixed)`
                : '';
            lines.push(`${fmtInt(f.verified)} of ${fmtInt(production)}${synthetic ? ' production alert records' : ''} verified fixed${
                formatted ? ` (Fix: ${formatted})` : f.verified < production ? ' (no verified fix yet)' : ''}${recovery}`);
        }
        if (synthetic) {
            const reviews = formatFixList(f.synthetic_reviews);
            lines.push(`${fmtInt(f.reviewed_synthetic)} of ${fmtInt(synthetic)} synthetic drills reviewed${
                reviews ? ` (Review: ${reviews})` : ' (review pending)'}`);
        }
        const recurrenceNote = Number.isFinite(f.recurrence_count_7d) && f.recurrence_count_7d >= 3
            ? ` [Escalated: ${fmtInt(f.recurrence_count_7d)} unverified self-recoveries in 7d]`
            : '';
        const blockerSnap = f.db_activity_snapshot
            || (f.alertname === 'fn_ca_post_commit_lag_watch' ? it?.detail?.db_activity_snapshot : null);
        const blockerText = formatTopDbBlocker(blockerSnap);
        const blockerNote = blockerText ? ` ${blockerText}` : '';
        return `${f.alertname}: ${lines.join('; ')}${recurrenceNote}${blockerNote}`;
    });
}

/**
 * Classifies an open attention item as requiring the owner's personal action
 * (billing/credits, domain/TLS renewal, Stripe discrepancy, manual ad-offer
 * review, money integrity) versus system/fleet-handled operational alerts.
 */
export function isOwnerActionAttentionItem(it) {
    if (!it || typeof it !== 'object') return false;
    const rule = String(it.rule || '').toLowerCase();
    const title = String(it.title || '').toLowerCase();
    if (
        rule === 'stripe_revenue_mismatch' ||
        rule === 'magazine_writer_refused' ||
        rule === 'meta_unmapped_ad_ids' ||
        rule.includes('domain') ||
        rule.includes('tls') ||
        rule.includes('billing') ||
        rule.includes('credit') ||
        rule.includes('money') ||
        rule.includes('supply') ||
        rule.includes('ledger') ||
        rule.includes('dispute') ||
        rule.includes('promo_wallet')
    ) {
        return true;
    }
    return /anthropic|credit balance|renewal|stripe|manual review|dispute|promo wallet/i.test(title);
}

export function isBusinessOpsAttentionItem(it) {
    if (!it || typeof it !== 'object') return false;
    const rule = String(it.rule || '').toLowerCase();
    return rule === 'commander_room_health' || rule === 'invoices_overdue';
}

export function attentionHtml(digest) {
    const items = digest.attention || [];
    if (!items.length) {
        return `<tr><td style="padding:14px 16px;border:1px solid ${C.line};border-radius:10px;background:${C.row};color:${C.green};font-size:14px;font-weight:600;">Nothing needs your attention.</td></tr>`;
    }
    const s = digest.attention_status || {};
    const openItems = items.filter((it) => it.status !== 'fixed');
    const fixedItems = items.filter((it) => it.status === 'fixed');
    const ownerActionItems = openItems.filter(isOwnerActionAttentionItem);
    const businessOpsItems = openItems.filter((it) => !isOwnerActionAttentionItem(it) && isBusinessOpsAttentionItem(it));
    const fleetItems = openItems.filter((it) => !isOwnerActionAttentionItem(it) && !isBusinessOpsAttentionItem(it));
    const allFixed = openItems.length === 0 && fixedItems.length > 0;
    const borderColor = allFixed ? C.green : C.red;
    const bgColor = allFixed ? '#0d1a12' : '#1a0d10';
    const titleColor = allFixed ? C.green : C.red;
    const investigatingRecovered = items.filter(recoveredUnderInvestigation).length;
    const investigationDetail = investigatingRecovered ? ` (including ${fmtInt(investigatingRecovered)} recovered)` : '';
    const head = `<div style="color:${titleColor};font-size:13px;font-weight:700;letter-spacing:1.2px;text-transform:uppercase;margin-bottom:6px;">Needs Your Attention (${items.length})</div>`
        + `<div style="color:${C.muted};font-size:12px;margin-bottom:10px;">Alert records show ${fmtInt(s.fixed)} resolved or reviewed, ${fmtInt(s.in_progress)} under investigation${investigationDetail}, ${fmtInt(s.recovered)} recovered without an open investigation, ${fmtInt(s.not_picked_up)} not yet picked up, and ${fmtInt(s.tracked)} recorded without confirmed assignment. Recording an alert does not confirm that a repair is underway.</div>`;
    const renderItem = (it) => {
        const color = it.status === 'fixed' ? C.green : it.severity === 'critical' ? C.red : C.amber;
        const status = attentionStatusLabel(it);
        const sColor = it.status === 'fixed' ? C.green : it.status === 'in_progress' || it.status === 'tracked' ? C.amber : C.muted;
        return `<tr><td style="padding:8px 0;border-top:1px solid ${C.line};font-size:14px;color:${C.text};">`
            + `<span style="display:inline-block;width:8px;height:8px;border-radius:4px;background:${color};margin-right:8px;"></span>${esc(shortTitle(it.title))}`
            + `<div style="margin:3px 0 0 16px;font-size:11px;color:${sColor};">${esc(status)}${it.resolution ? ` - ${esc(cleanClip(it.resolution, 200))}` : ''}</div>`
            + alertFixLines(it).map((line) => `<div style="margin:2px 0 0 16px;font-size:11px;color:${C.muted};">${esc(line)}</div>`).join('')
            + `</td></tr>`;
    };
    const subhead = (label, color) => `<tr><td style="padding:8px 0 4px;font-size:11px;font-weight:700;letter-spacing:0.8px;text-transform:uppercase;color:${color};">${esc(label)}</td></tr>`;
    let list = '';
    if (openItems.length) {
        const hasBuckets = [ownerActionItems.length > 0, fleetItems.length > 0, businessOpsItems.length > 0].filter(Boolean).length > 1;
        if (hasBuckets) {
            if (ownerActionItems.length) {
                list += subhead(`Requires Owner Action (${ownerActionItems.length})`, C.red)
                    + ownerActionItems.map(renderItem).join('');
            }
            if (fleetItems.length) {
                list += subhead(`Tracked by System & Fleet (${fleetItems.length})`, C.amber)
                    + fleetItems.map(renderItem).join('');
            }
            if (businessOpsItems.length) {
                list += subhead(`Business & Room Ops (${businessOpsItems.length})`, C.muted)
                    + businessOpsItems.map(renderItem).join('');
            }
        } else if (ownerActionItems.length) {
            list += subhead(`Requires Owner Action (${ownerActionItems.length})`, C.red)
                + ownerActionItems.map(renderItem).join('');
        } else if (businessOpsItems.length) {
            list += subhead(`Business & Room Ops (${businessOpsItems.length})`, C.muted)
                + businessOpsItems.map(renderItem).join('');
        } else if (fixedItems.length) {
            list += subhead(`Still Open (${openItems.length})`, C.amber)
                + openItems.map(renderItem).join('');
        } else {
            list += openItems.map(renderItem).join('');
        }
    }
    if (fixedItems.length) {
        list += subhead(`Resolved / Verified (${fixedItems.length})`, C.green)
            + fixedItems.map(renderItem).join('');
    }
    return `<tr><td style="padding:16px;border:1px solid ${borderColor};border-radius:10px;background:${bgColor};">${head}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;">${list}</table></td></tr>`;
}

function listCard(title, rows) {
    if (!rows.length) return '';
    return cardOpen(title) + rows.map((r) => rowHtml(r[0], esc(r[1]), r[2], false, false)).join('') + cardClose;
}

/**
 * Period boundaries in the card titles (Dan 2026-11-11): the day is the
 * Chicago calendar day, the week is the rolling seven Chicago days ending on
 * it, and the month is the month to date. Every figure in those cards uses
 * exactly these windows (fn_sp_daily_digest, loadWeeklySummary and
 * fn_sp_digest_house_figures all read report day - 6 and the month start).
 */
function isoShort(iso, withWeekday = false) {
    const d = new Date(`${iso}T12:00:00Z`);
    if (Number.isNaN(d.getTime())) return null;
    return d.toLocaleDateString('en-US', { timeZone: 'UTC', month: 'short', day: 'numeric', ...(withWeekday ? { weekday: 'short' } : {}) });
}
function shiftIso(iso, days) {
    const d = new Date(`${iso}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() + days);
    return d.toISOString().slice(0, 10);
}
export function updatePeriodTitles(digest) {
    const day = typeof digest?.day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(digest.day) ? digest.day : null;
    if (!day || !isoShort(day)) return { day: 'Daily Update', week: 'Weekly Update', month: 'Monthly Update' };
    const weekFrom = shiftIso(day, -6);
    const monthFrom = `${day.slice(0, 8)}01`;
    return {
        day: `Daily Update: ${isoShort(day, true)} (Chicago Day)`,
        week: `Weekly Update: ${isoShort(weekFrom)} To ${isoShort(day)} (Rolling 7 Days)`,
        month: `Monthly Update: ${isoShort(monthFrom)} To ${isoShort(day)} (Month To Date)`,
    };
}

/**
 * Daily Update, Weekly Update, and Monthly Update (Dan 2026-11-09):
 * Directly below Needs Your Attention, render Daily Update, Weekly Update,
 * and Monthly Update in that exact order.
 */
/**
 * BBJ rake (Dan 2026-11-11): the cash pots' bad beat jackpot drop, collected
 * on top of the rake. Day, trailing seven Central days and Central month to
 * date come from fn_sp_digest_house_figures; an unavailable period says so
 * instead of showing 0.
 */
export function bbjRakeRow(digest, period) {
    const b = digest?.house_figures?.bbj_rake;
    const v = b ? b[period] : undefined;
    if (v === undefined || v === null) {
        const day = get(digest?.metrics || {}, 'money.bbj_contributions');
        if (period === 'day' && day !== undefined && day !== null) return ['BBJ Rake', fmtNum(day), BBJ_SUB];
        return ['BBJ Rake', 'Unavailable', 'Bad beat jackpot drop could not be read'];
    }
    const days = period === 'week' ? b.week_days : period === 'month' ? b.month_days : null;
    const expected = period === 'week' ? 7 : period === 'month' ? Number(digest?.mtd?.day_of_month) || null : null;
    const gap = days !== null && expected !== null && Number(days) < expected ? `; ${fmtInt(days)} of ${fmtInt(expected)} days recorded` : '';
    return ['BBJ Rake', fmtNum(v), `${BBJ_SUB}${gap}`];
}
const BBJ_SUB = 'Bad beat jackpot drop from cash pots, collected on top of the rake';

/**
 * The horse fleet's cash result (Dan 2026-11-11, "the math isn't mathing").
 * The old row summed big blinds across every stake and tournament for the UTC
 * day and called it house exposure. The horses mostly play each other, so
 * nearly all of that loss is the rake and BBJ they pay to the house. The row
 * is now chips for the Central day, cash only, split into what the horses
 * paid the house and what they won or lost against the other players.
 */
export function horseCashRow(h, bbSub) {
    if (!h || h.net === undefined || h.net === null) return null;
    const vs = Number(h.vs_others) || 0;
    const against = Math.abs(vs) < 0.005 ? 'broke even against the other players'
        : `${vs > 0 ? 'won' : 'lost'} ${fmtNum(Math.abs(vs))} against the other players`;
    const bb = h.net_bb_utc === undefined || h.net_bb_utc === null ? '' : `; ${bbSub} ${fmtNum(h.net_bb_utc)} BB`;
    return ['Horse Cash Result (Chips)', fmtSigned(h.net),
        `Paid the house ${fmtNum(h.rake)} rake and ${fmtNum(h.bbj)} BBJ, ${against}${bb}`];
}

const HORSE_BB_FALLBACK_SUB = 'Big blinds summed across all stakes and tournaments, UTC days; includes the rake and BBJ the horses pay the house, so it is not a chip loss';

/** Recorded results and accounting checks share the email and online layout. */
export function dailyResultsRows(digest) {
    const r = digest?.daily_results;
    if (!r || r.error || !r.results || !r.reconciliation) return [
        ['Horse Tournament Result (Chips)', 'Unavailable', 'Daily results could not be verified'],
        ['Human Cash / Tournament Result (Chips)', 'Unavailable', 'Kingfish inclusion and chip reconciliation could not be verified'],
        ['Daily Chip Reconciliation', 'UNVERIFIED', 'Report Unavailable'],
    ];
    const rows = [];
    for (const [cohort, label] of [['horses', 'Horse'], ['humans', 'Human'], ['unknown', 'Unknown Account']]) {
        for (const [kind, game] of [['cash', 'Cash'], ['tournament', 'Tournament']]) {
            const x = r.results[kind]?.[cohort];
            if (cohort === 'unknown' && !Number(x?.players)) continue;
            rows.push([`${label} ${game} Result (Chips)`, x?.net == null ? 'Unavailable' : fmtSigned(x.net),
                x?.wins == null || x?.losses == null ? 'Win/loss breakdown unavailable'
                    : `Wins ${fmtNum(x.wins)}; losses ${fmtNum(x.losses)}; ${fmtInt(x.players)} players${cohort === 'humans' ? '; includes Kingfish' : ''}${kind === 'tournament' ? '; posted entry costs and payouts, not tournament play stacks' : ''}`]);
        }
    }
    const k = r.kingfish;
    rows.push(['Kingfish Result (Included In Human Totals)', k?.included === true && k.cash_net != null && k.tournament_net != null
        ? fmtSigned(Number(k.cash_net) + Number(k.tournament_net)) : 'Unavailable',
    k?.included === true ? `Cash ${fmtSigned(k.cash_net)}; tournament ${fmtSigned(k.tournament_net)}; counted once` : 'Inclusion unverified']);
    const c = r.reconciliation;
    rows.push(['Cash Reconciliation', c.cash_residual == null ? 'UNVERIFIED' : fmtSigned(c.cash_residual),
        `Cash results + rake ${fmtNum(c.cash_rake)} + BBJ ${fmtNum(c.bbj)}; expected 0; ${fmtInt(c.incomplete_cash_hands)} incomplete hands`],
    ['Rake + BBJ + Wins - Losses', c.raw_residual == null ? 'Unavailable' : fmtSigned(c.raw_residual),
        'Raw cash and tournament balance, tournaments counted on the Chicago day they started, before prize liabilities and funding movements'],
    ['Tournament Prize Liability Change', c.prize_liability_change == null ? 'Unavailable' : fmtSigned(c.prize_liability_change),
        'Increase in chips held for prizes across midnight; a decrease is negative'],
    ['Other Tournament Funding Movements', c.other_prize_movements == null ? 'Unavailable' : fmtSigned(c.other_prize_movements),
        'Chips moved out of (+) or into (-) tournament prize pools by something other than a player: spin reserves, satellite seat tickets, promo funding and overlays']);
    const t = r.tournament_settlements;
    rows.push(['Tournament Settlement Verification', t ? `${fmtInt(t.unbalanced)} discrepancies / ${fmtInt(t.checked)} checked` : 'UNVERIFIED',
        t ? `Absolute drift ${fmtNum(t.absolute_drift)}; independent event check for completed/cancelled paid non-spin tournaments` : 'Independent settlement check unavailable']);
    const supply = r.chip_supply;
    rows.push(['Chip Supply Verification', supply?.status === 'balanced' ? 'BALANCED: 0' : supply?.status === 'discrepancy' ? 'DISCREPANCY' : 'UNVERIFIED',
        supply ? `${fmtInt(supply.hours)} / ${fmtInt(supply.expected_hours)} hourly inventory checks; absolute unexplained ${fmtNum(supply.absolute_unexplained)}; net unexplained ${fmtSigned(supply.net_unexplained)}. Includes wallets, cash stacks, BBJ, reserves and liabilities; intervals ending this Chicago day.` : 'Supply inventory checks unavailable']);
    rows.push(['Daily Chip Reconciliation', supply?.status === 'balanced' && c.status === 'balanced' && c.accounted_residual === 0 && t && t.unbalanced === 0
        ? 'BALANCED: 0' : c.status === 'unverified' ? 'UNVERIFIED' : `DISCREPANCY: ${c.accounted_residual == null ? 'Unavailable' : fmtSigned(c.accounted_residual)}`,
        'Raw balance + prize liability change + other tournament funding; expected 0. Verifies recorded game flows, checked settlements and hourly supply inventory. Supply intervals do not use exact midnight cuts.'],
    ['Result Basis', 'Chicago Day / Chips', 'Wins and losses are positive and negative player net results by game type. Diamond Arena excluded. Rake and BBJ are already included in player net; they are added back once for reconciliation.']);
    return rows;
}

/**
 * Promo chips in the Daily Update (Dan 2026-11-14): "TOTALS ON PROMO CHIPS,
 * HOW MANY WERE SENT AND WHO RECEIVED THEM ... BROKEN DOWN BY AGENT TO PLAYER
 * ... AS WELL AS IF THERE WERE ANY PROMO CHIPS SENT TO USERS BY ANY AND ALL
 * AUTOMATED SYSTEMS." One total row, one row per agent naming every player
 * they sent to and how much, and one row per automated system with its
 * recipients. A day with no agent or no automated sends says so. The email
 * names the first PROMO_EMAIL_NAMES recipients of a system (the Monday weekly
 * distribution reaches about a thousand players); the online view names all.
 */
export const PROMO_EMAIL_NAMES = 30;

function plural(n, word) {
    return `${fmtInt(n)} ${word}${Number(n) === 1 ? '' : 's'}`;
}

function promoName(r) {
    const tags = [r.horse ? 'horse' : null, Number(r.sends) > 1 ? `${fmtInt(r.sends)} sends` : null].filter(Boolean);
    return `${r.player} ${fmtNum(r.amount)}${tags.length ? ` (${tags.join(', ')})` : ''}`;
}

export function promoChipsRows(digest, opts = {}) {
    const p = digest?.promo_chips;
    if (p === undefined || p === null) return [];
    if (p.error) return [['Promo Chips Sent', 'Unavailable', `Promo chip report could not be read: ${String(p.error).slice(0, 160)}`]];
    const agents = Array.isArray(p.agents) ? p.agents : [];
    const systems = Array.isArray(p.systems) ? p.systems : [];
    const rows = [['Promo Chips Sent', fmtNum(p.total ?? 0),
        `${plural(p.sends ?? 0, 'send')} to ${plural(p.recipients ?? 0, 'player')}; agents ${fmtNum(p.agent_total ?? 0)}, automated systems ${fmtNum(p.automated_total ?? 0)}`]];
    // Separate Real-Player vs Horse-Fleet promo chip totals when recipient rows are present.
    let humanPromo = 0;
    let horsePromo = 0;
    let hasRecipients = false;
    for (const a of agents) {
        for (const r of Array.isArray(a.recipients) ? a.recipients : []) {
            hasRecipients = true;
            if (r.horse) horsePromo += Number(r.amount) || 0;
            else humanPromo += Number(r.amount) || 0;
        }
    }
    for (const s of systems) {
        for (const r of Array.isArray(s.recipients) ? s.recipients : []) {
            hasRecipients = true;
            if (r.horse) horsePromo += Number(r.amount) || 0;
            else humanPromo += Number(r.amount) || 0;
        }
    }
    if (hasRecipients && horsePromo > 0) {
        rows.push(['- Real Players / Horses', `${fmtNum(humanPromo)} / ${fmtNum(horsePromo)}`,
            `Real players received ${fmtNum(humanPromo)} promo chips; horse fleet received ${fmtNum(horsePromo)}`]);
    }
    if (!agents.length) rows.push(['Agent Promo Sends', 'None', 'No agent sent promo chips this day']);
    for (const a of agents) {
        const list = Array.isArray(a.recipients) ? a.recipients : [];
        rows.push([`Agent Promo: ${a.agent}`, fmtNum(a.total),
            `To ${list.map(promoName).join('; ')}`]);
    }
    if (!systems.length) rows.push(['Automated Promo Sends', 'None', 'No automated system sent promo chips this day']);
    for (const s of systems) {
        const list = Array.isArray(s.recipients) ? s.recipients : [];
        const shown = opts.email ? list.slice(0, PROMO_EMAIL_NAMES) : list;
        const more = list.length - shown.length;
        const horses = Number(s.horses) ? ` (${plural(s.horses, 'horse')})` : '';
        rows.push([`Automated Promo: ${s.system}`, fmtNum(s.total),
            `${plural(s.players, 'player')}${horses}: ${shown.map(promoName).join('; ')}${more > 0 ? `; and ${fmtInt(more)} more in the online digest` : ''}`]);
    }
    const check = promoRuleCheckRow(p);
    if (check) rows.push(check);
    return rows;
}

/**
 * Promo Rule Check (Dan 2026-11-14, "how do we insure users never get promo
 * chips they aren't supposed to"): the database refuses Welcome Back Chips to
 * any player who has received chips; this row is the daily proof that nothing
 * got past it, and that no automated campaign paid the same player in the same
 * club twice. A violation also raises a Needs Your Attention item.
 */
export const PROMO_RULE_LABELS = {
    welcome_back_after_chips: 'Welcome Back Chips after other chips',
    duplicate_automated_promo: 'automated promo paid twice',
};

export function promoRuleCheckRow(p) {
    if (!p || p.error || p.violation_count === undefined || p.violation_count === null) return null;
    const list = Array.isArray(p.violations) ? p.violations : [];
    const n = Number(p.violation_count) || 0;
    if (!n) return ['Promo Rule Check', 'Passed', 'No Welcome Back Chips to a player who already had chips; no automated promo paid twice'];
    return ['Promo Rule Check', `${plural(n, 'Violation')}`,
        list.map((v) => `${v.player} ${fmtNum(v.amount)} (${PROMO_RULE_LABELS[v.rule] || v.rule}${v.club ? `, ${v.club}` : ''})`).join('; ')];
}

/** One Needs Your Attention line naming every promo rule violation of the day. */
export function promoViolationTitle(p) {
    const list = Array.isArray(p?.violations) ? p.violations : [];
    const n = Number(p?.violation_count) || list.length;
    const names = list.slice(0, 4).map((v) => `${v.player} (${PROMO_RULE_LABELS[v.rule] || v.rule})`);
    return `${n} promo payment${n === 1 ? '' : 's'} broke a promo rule: ${names.join('; ')}${list.length > 4 ? '; more in the Daily Update' : ''}`;
}

function revenueBreakdownSub(sales, stripeSummary = null) {
    if (!sales || typeof sales !== 'object') return '';
    const parts = [];
    const diamondUsd = Number(sales?.diamond_packages?.usd) || 0;
    const vipNewUsd = Number(sales?.vip_new?.usd) || 0;
    const vipRenewUsd = Number(sales?.vip_renewals?.usd) || 0;
    const cmdUsd = Number(sales?.commander_subscriptions?.usd) || 0;
    const lifetimeUsd = Number(sales?.vip_lifetime?.usd) || 0;
    const merchUsd = Number(sales?.merch?.usd) || 0;
    if (diamondUsd > 0) parts.push(`Diamond packages ${fmtUsd(diamondUsd)}`);
    if (vipNewUsd > 0) parts.push(`VIP signups ${fmtUsd(vipNewUsd)}`);
    if (vipRenewUsd > 0) parts.push(`VIP auto-renewals ${fmtUsd(vipRenewUsd)}`);
    if (cmdUsd > 0) parts.push(`Commander ${fmtUsd(cmdUsd)}`);
    if (lifetimeUsd > 0) parts.push(`Lifetime VIP ${fmtUsd(lifetimeUsd)}`);
    if (merchUsd > 0) parts.push(`Merch ${fmtUsd(merchUsd)}`);

    const refundsUsd = Number(sales?.refunds_usd) || 0;
    if (refundsUsd > 0) {
        const gross = Number(sales?.revenue_usd) || 0;
        parts.push(`after ${fmtUsd(refundsUsd)} refunds (net ${fmtUsd(gross - refundsUsd)})`);
    }
    if (stripeSummary && !stripeSummary.error && (Number(stripeSummary.fees_usd) > 0 || Number(stripeSummary.gross_usd) > 0)) {
        parts.push(`Stripe fees ${fmtUsd(stripeSummary.fees_usd)}, net settled ${fmtUsd(stripeSummary.net_usd)}`);
    }
    const refusedCount = Number(stripeSummary?.compensated_count) || 0;
    if (stripeSummary && !stripeSummary.error && refusedCount > 0) {
        parts.push(`${refusedCount} VIP payment${refusedCount === 1 ? '' : 's'} refused and refunded in full (${fmtUsd(stripeSummary.compensated_usd)}, not revenue)`);
    }
    return parts.join(', ');
}

export function vipSignupsRenewalsRow(m) {
    const sales = m?.sales || {};
    const vipNew = sales.vip_new || {};
    const newCount = Number(vipNew.count) || 0;
    const newUsd = Number(vipNew.usd) || 0;
    const promoCount = Number(vipNew.promo_count) || 0;
    const promoNotes = [];
    if (promoCount > 0) promoNotes.push(`${fmtInt(promoCount)} $1 promo`);
    const signupPart = `${plural(newCount, 'signup')} (${fmtUsd(newUsd)}${promoNotes.length ? `; ${promoNotes.join(', ')}` : ''})`;

    const renewalsObj = sales.vip_renewals;
    if (!renewalsObj || typeof renewalsObj !== 'object' || num(renewalsObj.count) === null) {
        return ['VIP Signups / Renewals', `${fmtInt(newCount)} / ${MISSING}`, `${signupPart}, auto-renewals not recorded for this day`];
    }
    const renewCount = Number(renewalsObj.count) || 0;
    const renewUsd = Number(renewalsObj.usd) || 0;
    const renewNotes = [];
    const rewardsPending = Number(renewalsObj.rewards_pending) || 0;
    const rewardsFailed = Number(renewalsObj.rewards_failed) || 0;
    if (rewardsFailed > 0) renewNotes.push(`${fmtInt(rewardsFailed)} reward failed`);
    else if (rewardsPending > 0) renewNotes.push(`${fmtInt(rewardsPending)} reward pending`);
    const renewPart = `${plural(renewCount, 'auto-renewal')} (${fmtUsd(renewUsd)}${renewNotes.length ? `; ${renewNotes.join(', ')}` : ''})`;

    const tail = [`${signupPart}, ${renewPart}`];
    const cancelled = Number(sales.vip_cancelled) || 0;
    if (cancelled > 0) tail.push(plural(cancelled, 'cancel'));
    const active = sales.vip_active_breakdown;
    if (active && typeof active === 'object' && num(active.card) !== null) {
        tail.push(`${fmtInt(active.card)} card (${fmtUsd(active.mrr_usd)}/mo MRR), ${fmtInt(active.lifetime)} lifetime, ${fmtInt(active.other)} diamond/comp`);
    }
    const testExcluded = Number(sales.vip_test_excluded) || 0;
    if (testExcluded > 0) tail.push(`${fmtInt(testExcluded)} test excluded`);
    return ['VIP Signups / Renewals', `${fmtInt(newCount)} / ${fmtInt(renewCount)}`, tail.join(' · ')];
}

export function vipRenewalWatchRow(m) {
    // Owner direction 2026-12-27: never notify or report declined cards /
    // failed payments (vip_payment_failed_events, vip_past_due) on the daily digest.
    const sales = m?.sales || {};
    const upcoming = sales.vip_upcoming_7d;
    const openRewards = sales.vip_renewal_rewards_open;
    const openPending = Number(openRewards?.pending) || 0;
    const openFailed = Number(openRewards?.failed) || 0;
    const conv = sales.vip_promo_conversion;
    const matured = Number(conv?.matured) || 0;
    const renewing = Number(upcoming?.renewing_count) || 0;
    const renewingUsd = Number(upcoming?.renewing_usd) || 0;
    const canceling = Number(upcoming?.canceling_count) || 0;

    if (!renewing && !canceling && !openPending && !openFailed && !matured) {
        return null;
    }
    const valueParts = [];
    if (renewing > 0 || canceling > 0) valueParts.push(`${fmtInt(renewing)} Due 7d (${fmtUsd(renewingUsd)})`);
    if (!valueParts.length && matured > 0) valueParts.push(`${fmtShare(conv.rate)} $1 To $20`);
    if (!valueParts.length) valueParts.push(`${fmtInt(openPending + openFailed)} Reward Issue${openPending + openFailed === 1 ? '' : 's'}`);

    const subParts = [];
    if (canceling > 0) subParts.push(`${plural(canceling, 'subscription')} set to cancel in next 7d`);
    if (matured > 0) subParts.push(`$1 promo cohort: ${fmtInt(conv.converted)} of ${fmtInt(matured)} renewed (${fmtShare(conv.rate)}), ${fmtInt(conv.canceled)} canceled`);
    if (openFailed > 0 || openPending > 0) subParts.push(`open renewal rewards: ${fmtInt(openPending)} pending, ${fmtInt(openFailed)} failed`);
    return ['VIP Renewal Watch', valueParts.join(' · '), subParts.join('; ')];
}

export function dailyUpdateRows(digest, opts = {}) {
    const m = digest?.metrics || {};
    const cashRake = Number(get(m, 'money.cash_rake')) || 0;
    const tourneyRake = Number(get(m, 'money.tournament_rake')) || 0;
    const horse = horseCashRow(digest?.house_figures?.horse_cash?.day, 'engine tally for the UTC day')
        || ['Horse Net Result (BB, UTC Day)', fmtNum(get(m, 'play.horse_net_bb')), HORSE_BB_FALLBACK_SUB];
    const watchRow = vipRenewalWatchRow(m);
    // Dan 2026-11-13: Real Player Signups is the first line under Needs Your Attention.
    return [
        ['Real Player Signups', fmtInt(get(m, 'growth.signups')), `${fmtInt(get(m, 'growth.active_humans'))} active real players`],
        ...(digest?.independent_signups && Number(digest.independent_signups.total_signups) > 0
            ? (() => {
                const s = digest.independent_signups;
                const names = Array.isArray(s.non_kings_club_usernames) ? s.non_kings_club_usernames.filter(Boolean) : [];
                const preview = names.slice(0, 8).join(', ');
                const extra = Math.max(0, Number(s.non_kings_club_count || 0) - Math.min(names.length, 8));
                const sub = Number(s.non_kings_club_count || 0) === 0
                    ? `All ${fmtInt(s.kings_club_count)} joined KINGS CLUB`
                    : `${fmtInt(s.kings_club_count)} joined KINGS CLUB; independent: ${preview}${extra > 0 ? ` (+${fmtInt(extra)} more)` : ''}`;
                return [[
                    'Independent Signups (No KINGS CLUB)',
                    `${fmtInt(s.non_kings_club_count)} of ${fmtInt(s.total_signups)}`,
                    sub,
                ]];
            })()
            : []),
        ['Revenue', fmtUsd(get(m, 'sales.revenue_usd')), revenueBreakdownSub(m.sales, digest?.stripe_summary)],
        vipSignupsRenewalsRow(m),
        ...(watchRow ? [watchRow] : []),
        ['Rake (Cash + Tournament)', fmtNum(cashRake + tourneyRake), `Cash ${fmtNum(cashRake)}, tournament and spin ${fmtNum(tourneyRake)}`],
        bbjRakeRow(digest, 'day'),
        ['Rakeback Paid', fmtNum(get(m, 'money.rakeback_paid')), ''],
        ...promoChipsRows(digest, opts),
        ...(digest?.kings_club_ad_offers && (digest.kings_club_ad_offers.paid_total > 0 || digest.kings_club_ad_offers.manual_review > 0)
            ? [[
                'KINGS CLUB Ad Offers',
                `${fmtInt(digest.kings_club_ad_offers.paid_total)} Auto-Paid (${fmtInt(digest.kings_club_ad_offers.paid_chips25)} Chips, ${fmtInt(digest.kings_club_ad_offers.paid_ticket35)} Tickets)`,
                `Pending ${fmtInt(digest.kings_club_ad_offers.pending_total)}, manual review ${fmtInt(digest.kings_club_ad_offers.manual_review)}${digest.kings_club_ad_offers.promo_wallet != null ? `, promo wallet ${fmtInt(digest.kings_club_ad_offers.promo_wallet)} chips` : ''}`,
            ]]
            : []),
        ...(Array.isArray(digest?.meta_ad_creative_roi?.top) && digest.meta_ad_creative_roi.top.length > 0
            ? (() => {
                const top = digest.meta_ad_creative_roi.top[0];
                const unmappedCount = Array.isArray(digest.meta_ad_creative_roi.unmapped_ad_ids)
                    ? digest.meta_ad_creative_roi.unmapped_ad_ids.length
                    : 0;
                return [[
                    'Top Meta Ad Creative (14d)',
                    `${top.adName || top.adId}: ${fmtInt(top.kingsClubJoined)} Joined / ${fmtInt(top.leads)} Leads`,
                    `First hand ${fmtInt(top.firstHandPlayed)}, 10+ hands ${fmtInt(top.retained10Hands)}, VIP ${fmtInt(top.vipOrPurchased)}${unmappedCount > 0 ? `, ${fmtInt(unmappedCount)} unmapped ad IDs` : ''}`,
                ]];
            })()
            : []),
        ['Hands Dealt', fmtInt(get(m, 'play.hands')), `Cash ${fmtInt(get(m, 'play.hands_cash'))}, tournament ${fmtInt(get(m, 'play.hands_tournament'))}`],
        ...(digest?.daily_results ? dailyResultsRows(digest) : [horse, ...dailyResultsRows(digest)]),
        ['Diamonds Given Out / Taken In', `${fmtInt(get(m, 'diamonds.given_out'))} / ${fmtInt(get(m, 'diamonds.taken_in'))}`, ''],
        ['Chips Minted / Burned', `${fmtNum(get(m, 'money.minted'))} / ${fmtNum(get(m, 'money.burned'))}`, ''],
        (() => {
            const pf = get(m, 'health.probe_failures');
            const probeFailCount = pf && typeof pf === 'object'
                ? Object.values(pf).reduce((acc, v) => acc + (Number(v) || 0), 0)
                : 0;
            const totalAttn = Array.isArray(digest?.attention) ? digest.attention.length : 0;
            const ownerAttn = Array.isArray(digest?.attention)
                ? digest.attention.filter((it) => it?.status !== 'fixed' && isOwnerActionAttentionItem(it)).length
                : 0;
            const audit = digest?.internal_email_audit;
            const auditValue = audit?.ok
                ? `${fmtInt(audit.total)} Sent (${fmtInt(audit.unexpected)} Unexpected)`
                : '1 Daily Digest Email';
            return [
                'Internal Alerts & Email Audit',
                auditValue,
                `Probes: ${fmtInt(probeFailCount)} failures · Owner actions: ${fmtInt(ownerAttn)} · Total alerts tracked: ${fmtInt(totalAttn)} (standalone cron/Alertmanager/signup emails retired)`,
            ];
        })(),
    ];
}

function sumSeries(digest, key, fallbackPath) {
    const pts = digest?.series?.[key];
    if (Array.isArray(pts) && pts.length) {
        return pts.reduce((acc, p) => acc + (Number(p?.v) || 0), 0);
    }
    return Number(get(digest?.metrics || {}, fallbackPath)) || 0;
}

/**
 * Rolling 7-day Poker Academy funnel summary row inside the Weekly Update card.
 * Zero PII; renders an honest Unavailable notice if the read failed.
 */
export function academyScorecardRow(digest) {
    const s = digest?.academy_scorecard;
    if (!s || typeof s !== 'object') return null;
    if (s.error) {
        const reason = cleanClip(String(s.error), 140);
        return [
            'Poker Academy (7d)',
            'Unavailable',
            reason ? `Poker Academy 7-day scorecard could not be read: ${reason}` : 'Poker Academy 7-day scorecard could not be read',
        ];
    }
    const value = `${fmtInt(s.enrolled)} Enrolled · ${fmtInt(s.started_lesson_1)} Started Lesson 1 · ${fmtInt(s.graduated)} Graduated · ${fmtInt(s.first_table)} First Table`;
    const sub = s.from && s.to ? `${s.from} To ${s.to}` : 'Last 7 days';
    return ['Poker Academy (7d)', value, sub];
}

export function academyScorecardLine(digest) {
    const row = academyScorecardRow(digest);
    return row ? `${row[0]}: ${row[1]}` : '';
}

export function weeklyUpdateRows(digest) {
    const m = digest?.metrics || {};
    const w = digest?.week || {
        from: null,
        to: null,
        revenue_usd: sumSeries(digest, 'revenue_usd', 'sales.revenue_usd'),
        cash_rake: sumSeries(digest, 'cash_rake', 'money.cash_rake'),
        tournament_rake: sumSeries(digest, 'tournament_rake', 'money.tournament_rake'),
        rakeback_paid: Number(get(m, 'money.rakeback_paid')) || 0,
        signups: sumSeries(digest, 'signups', 'growth.signups'),
        hands: sumSeries(digest, 'hands', 'play.hands'),
        diamonds_given: sumSeries(digest, 'diamonds_given', 'diamonds.given_out'),
        diamonds_taken: sumSeries(digest, 'diamonds_taken', 'diamonds.taken_in'),
        minted: Number(get(m, 'money.minted')) || 0,
        burned: Number(get(m, 'money.burned')) || 0,
    };
    const cashRake = Number(w.cash_rake) || 0;
    const tourneyRake = Number(w.tournament_rake) || 0;
    const rangeSub = w.from && w.to ? `${w.from} To ${w.to}` : 'Last 7 days';
    const rows = [
        ['Revenue', fmtUsd(w.revenue_usd), rangeSub],
        ...(num(w.vip_new_count) !== null
            ? [['VIP Signups / Renewals', `${fmtInt(w.vip_new_count)} / ${fmtInt(w.vip_renewals_count)}`,
                `${plural(w.vip_new_count, 'signup')} (${fmtUsd(w.vip_new_usd)}), ${plural(w.vip_renewals_count, 'auto-renewal')} (${fmtUsd(w.vip_renewals_usd)})`]]
            : []),
        ['Rake (Cash + Tournament)', fmtNum(cashRake + tourneyRake), `Cash ${fmtNum(cashRake)}, tournament and spin ${fmtNum(tourneyRake)}`],
        bbjRakeRow(digest, 'week'),
        ['Rakeback Paid', fmtNum(w.rakeback_paid), ''],
        ['Real Player Signups', fmtInt(w.signups), ''],
        ...(digest?.offerwall_weekly && typeof digest.offerwall_weekly === 'object'
            ? [[
                'Offerwall Weekly Summary',
                `Week of ${digest.offerwall_weekly.week_start || 'latest'}`,
                `Active offers ${fmtInt(digest.offerwall_weekly.activeOffers ?? digest.offerwall_weekly.offers?.active ?? 0)}, net payouts tracked in offerwall_weekly_owner_summaries`,
            ]]
            : []),
        ['Hands Dealt', fmtInt(w.hands), ''],
        ['Diamonds Given Out / Taken In', `${fmtInt(w.diamonds_given)} / ${fmtInt(w.diamonds_taken)}`, ''],
        ['Chips Minted / Burned', `${fmtNum(w.minted)} / ${fmtNum(w.burned)}`, ''],
    ];
    const academy = academyScorecardRow(digest);
    if (academy) rows.push(academy);
    return rows;
}

export function monthlyUpdateRows(digest) {
    const mtd = digest?.mtd || {};
    const cashRake = Number(mtd.cash_rake) || 0;
    const tourneyRake = Number(mtd.tournament_rake) || 0;
    return [
        ['Revenue', fmtUsd(mtd.revenue_usd), `Projected month end ${fmtUsd(mtd.projected_revenue_usd)}`],
        ...(num(mtd.vip_new_count) !== null
            ? [['VIP Signups / Renewals', `${fmtInt(mtd.vip_new_count)} / ${fmtInt(mtd.vip_renewals_count)}`,
                `${plural(mtd.vip_new_count, 'signup')} (${fmtUsd(mtd.vip_new_usd)}), ${plural(mtd.vip_renewals_count, 'auto-renewal')} (${fmtUsd(mtd.vip_renewals_usd)})`]]
            : []),
        ['Rake (Cash + Tournament)', fmtNum(cashRake + tourneyRake), `Projected month end ${fmtNum(mtd.projected_rake)}`],
        bbjRakeRow(digest, 'month'),
        ['Real Player Signups', fmtInt(mtd.signups), `${fmtInt(mtd.days)} days recorded this month`],
        horseCashRow(digest?.house_figures?.horse_cash?.month, 'engine tally for the UTC days')
            || ['Horse Net Result (BB, UTC Days)', fmtNum(mtd.horse_net_bb), HORSE_BB_FALLBACK_SUB],
    ];
}

/**
 * Free Buy And Guarantee Funding (fn_sp_digest_free_buy_funding, Dan
 * 2026-11-06): every guaranteed event and Midway Free Buy that started on the
 * Central day, required against posted. Guaranteed: H = max(0, G - C), C the
 * players' qualifying buy-ins, rebuys and add-ons. Free Buy without a
 * guarantee: H = V, one chip per first entry. Promo is the Midway Union Promo
 * Wallet; house is the union bank or club treasury. Rows are
 * [label, value, sub, red].
 */
const FUNDING_VERDICT = { exact: 'Exact', pending: 'Still Open' };
function fundingValue(e) {
    if (e.verdict === 'over') return `Over By ${fmtNum(e.variance)}`;
    if (e.verdict === 'under') return `Under By ${fmtNum(Math.abs(Number(e.variance) || 0))}`;
    return FUNDING_VERDICT[e.verdict] || 'Unknown';
}
function fundingSub(e) {
    const parts = [];
    if (Number(e.guarantee) > 0) {
        parts.push(`Guarantee ${fmtNum(e.guarantee)}: players ${fmtNum(e.player_coverage)}, needs ${fmtNum(e.required)}`);
    } else {
        parts.push(`${fmtInt(e.entries)} first entries need ${fmtNum(e.required)}`);
    }
    parts.push(`posted ${fmtNum(e.posted)} (promo ${fmtNum(e.promo)}, house ${fmtNum(e.house)})`);
    if (e.free_buy_format) parts.push(`${fmtInt(e.tickets)} tickets`);
    return parts.join('; ');
}
export function freeBuyFundingRows(digest) {
    const f = digest && digest.free_buy_funding;
    if (!f) return [];
    if (f.error) return [['Report Unavailable', 'Unavailable', String(f.error), false]];
    const settled = (Number(f.events) || 0) - (Number(f.pending) || 0);
    const off = (Number(f.over) || 0) + (Number(f.under) || 0);
    const rows = [
        ['Events Funded Exactly', `${fmtInt(f.exact)} Of ${fmtInt(settled)}`,
            `${off ? `${fmtInt(f.over)} over, ${fmtInt(f.under)} under` : 'None over or under'}; ${fmtInt(f.pending)} still open`, off > 0],
        ['Required / Posted', `${fmtNum(f.required_total)} / ${fmtNum(f.posted_total)} Chips`,
            `Promo ${fmtNum(f.promo_total)}, house ${fmtNum(f.house_total)}; finalized events only`, false],
    ];
    for (const e of f.free_buy || []) {
        rows.push([`${e.name} (${e.starts_ct})`, fundingValue(e), fundingSub(e), e.verdict === 'over' || e.verdict === 'under']);
    }
    for (const e of (f.off || []).filter((x) => !x.free_buy_format)) {
        rows.push([`${e.name} (${e.starts_ct})`, fundingValue(e), fundingSub(e), true]);
    }
    const t = f.tickets || {};
    rows.push(['Free Buy Tickets Used', `${fmtInt(t.redeemed)} By ${fmtInt(t.players)} Players`,
        `${fmtInt(t.returned)} returned; ${fmtInt(t.players_at_limit)} used all ${fmtInt(t.allotment)} (gaming day ${t.gaming_day || f.day})`, false]);
    const w = f.open_findings || {};
    const kinds = Object.entries(w.by_kind || {}).map(([k, n]) => `${k.replace(/_/g, ' ')} ${fmtInt(n)}`).join(', ');
    rows.push(['Open Funding Watch Findings', fmtInt(w.total), kinds || 'None', Number(w.total) > 0]);
    return rows;
}
/**
 * Engine Build And 4 AM Cutover (fn_sp_digest_engine_cutover via
 * fn_sp_daily_digest's 'engine_cutover' key, Dan 2026-11-08): the live engine
 * build and since when, and whether the 04:00 Chicago cutover on the morning
 * after the digest day sealed, was missed, or was not owed. One row; the label
 * stays beside its value.
 */
const READINESS_LABEL = { ready: 'Ready', not_owed: 'Nothing New To Ship', not_ready: 'At Risk', unknown: 'Could Not Tell' };
const CUTOVER_LABEL = { sealed: 'Happened', missed: 'Missed', not_owed: 'Not Needed', unknown: 'Could Not Tell', not_checked: 'Not Checked Yet' };
export function engineCutoverRow(digest) {
    const e = digest && digest.engine_cutover;
    if (!e) return null;
    const verdict = CUTOVER_LABEL[e.cutover] || 'Unknown';
    const parts = [`since ${e.live_since_ct || 'unknown'} Central`, `${e.cutover_day || ''} 4 AM cutover: ${verdict}`];
    if (e.cutover === 'missed') parts.push(`owed ${e.owed_build || 'unknown'}${e.resolved_at ? ', since installed' : ''}${e.reason ? `; ${e.reason}` : ''}`);
    // The 03:00 readiness verdict for the same cutover (fn_ca_cutover_readiness_watch,
    // Club Arena migration 20261119234116): whether the 4 AM update was going to ship.
    const r = e.readiness;
    if (r && r.verdict) {
        const first = Array.isArray(r.reasons) && r.reasons.length ? String(r.reasons[0]) : '';
        parts.push(`${r.checked_at_ct || '03:00'} readiness check: ${READINESS_LABEL[r.verdict] || 'Unknown'}`
            + (r.verdict === 'not_ready' && first ? ` (${first.length > 160 ? `${first.slice(0, 157)}...` : first})` : ''));
    }
    return ['Live Engine Build', e.live_build || 'Unknown', parts.join('; '), e.cutover === 'missed' && !e.resolved_at];
}

/**
 * Rakeback, Invoices And Engine Health (fn_sp_digest_rakeback_invoices, Dan
 * 2026-12-02): the morning answer to "did everyone get paid, who still owes
 * whom, and is the engine healthy". Rakeback is the weekly union run due 4:00 AM
 * Chicago each Monday (rounds, amounts, start against the due time, union books
 * close). Invoices are the union square-ups and agent credit bills read through
 * the Messenger invoice reader, so the balances match Messenger exactly. Engine
 * health summarizes figures already in Platform Health. Rows are
 * [label, value, sub, red].
 */
const INVOICE_SIDES = [
    ['clubs_owe_union', 'Clubs Owe The Union', 'union square-ups; the same figure as the union Balance Board'],
    ['union_owes_clubs', 'Union Owes Clubs', 'union square-ups the union pays out, including its own house club'],
    ['agents_owe_clubs', 'Agents Owe Clubs', 'agent credit bills, owed to the club and not to the union'],
];
const INVOICE_KIND = { union: 'Union Square-Up', squareup: 'Union Square-Up', credit: 'Agent Credit Bill' };
function invoiceKindLabel(k) {
    return INVOICE_KIND[k] || String(k || 'Invoice').replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
/**
 * Union square-ups stay one row per club and union; agent credit bills are
 * one row per club they are owed to, with the largest debtors named, so a
 * club with dozens of agents never pushes the square-ups out of the card.
 */
export function invoiceGroupRows(groups) {
    const out = [];
    const credit = new Map();
    for (const g of Array.isArray(groups) ? groups : []) {
        if (g.kind !== 'credit') { out.push({ ...g, payers: null }); continue; }
        const c = credit.get(g.payee) || { kind: 'credit', payee: g.payee, open: 0, remaining: 0, overdue: 0, overdue_remaining: 0, oldest: null, oldest_due_ct: null, next_due_ct: null, payers: [] };
        c.open += Number(g.open) || 0;
        c.remaining = Math.round((c.remaining + (Number(g.remaining) || 0)) * 100) / 100;
        c.overdue += Number(g.overdue) || 0;
        c.overdue_remaining = Math.round((c.overdue_remaining + (Number(g.overdue_remaining) || 0)) * 100) / 100;
        if (g.oldest_due_ct && Number(g.overdue)) {
            const t = Date.parse(`${g.oldest_due_ct} 2000`);
            if (c.oldest === null || t < c.oldest) { c.oldest = t; c.oldest_due_ct = g.oldest_due_ct; }
        }
        if (g.next_due_ct && !c.next_due_ct) c.next_due_ct = g.next_due_ct;
        c.payers.push({ payer: g.payer, remaining: Number(g.remaining) || 0 });
        credit.set(g.payee, c);
    }
    for (const c of credit.values()) out.push(c);
    return out.sort((a, b) => (Number(b.remaining) || 0) - (Number(a.remaining) || 0));
}
export function rakebackRows(digest) {
    const ri = digest && digest.rakeback_invoices;
    if (!ri) return [];
    if (ri.error) return [['Rakeback Run', 'Could Not Be Read', ri.error, true]];
    const rb = ri.rakeback || {};
    const unions = Array.isArray(rb.unions) ? rb.unions : [];
    if (!unions.length) return [['Rakeback Run', 'No Unions', `No union had a rakeback run or union books in the last five weeks. Next run ${rb.next_due_ct || 'unknown'}.`, false]];
    return unions.map((u) => {
        const done = Number(u.rounds_done) || 0;
        const shortfalls = Number(u.shortfalls) || 0;
        let value;
        if (u.complete) value = 'Paid';
        else if (!rb.run_due_yet) value = 'Not Due Yet';
        else if (done === 0) value = 'Not Run';
        else value = `${done} Of 3 Rounds`;
        const parts = [];
        const first = u.first_payout_ct || u.started_ct;
        if (first) {
            const late = Number(u.start_minutes_late) || 0;
            parts.push(`first payout ${first}${late > 0 ? ` (${fmtInt(late)} min after the 4:00 AM due time)` : ' on time'}${u.finished_ct && u.complete ? `, last round paid ${u.finished_ct}` : ''}`);
        } else if (rb.run_due_yet) {
            parts.push(`due ${rb.due_ct || '4:00 AM'}, not started`);
        }
        const count = (n, one) => (n === null || n === undefined ? '' : ` to ${plural(n, one)}`);
        if (u.clubs_paid !== null && u.clubs_paid !== undefined) parts.push(`clubs ${fmtChips(u.clubs_paid)}${count(u.clubs, 'club')}`);
        if (u.agents_paid !== null && u.agents_paid !== undefined) parts.push(`agents ${fmtChips(u.agents_paid)}${count(u.agents, 'agent')}`);
        if (u.players_paid !== null && u.players_paid !== undefined) parts.push(`players ${fmtChips(u.players_paid)}${count(u.players, 'player')}`);
        if (u.player_accounts_closed !== null && u.player_accounts_closed !== undefined) {
            const zero = Number(u.player_accounts_zero) || 0;
            parts.push(`${fmtInt(u.player_accounts_closed)} player rakeback accounts closed in ${u.union} clubs${zero ? `, ${fmtInt(zero)} of them owed nothing` : ''}`);
        }
        if (shortfalls > 0) parts.push(`${fmtInt(shortfalls)} shortfall${shortfalls === 1 ? '' : 's'}`);
        parts.push(u.books_status === 'complete'
            ? `union books closed ${u.books_closed_ct || ''}`.trim()
            : `union books ${String(u.books_status || 'not started').replace(/_/g, ' ')}`);
        parts.push(`next run ${rb.next_due_ct || 'unknown'}`);
        const red = (rb.run_due_yet && !u.complete) || shortfalls > 0;
        return [`Rakeback: ${u.union} (${rb.week_label || 'last week'})`, value, parts.join('; '), red];
    });
}

export function invoiceRows(digest) {
    const ri = digest && digest.rakeback_invoices;
    if (!ri || ri.error) return ri && ri.error ? [['Invoices', 'Could Not Be Read', ri.error, true]] : [];
    const inv = ri.invoices || {};
    const rows = [];
    const overdue = Number(inv.overdue_count) || 0;
    // Each total says who owes whom, so it can be read against the union
    // Balance Board (clubs owe the union) and each club's credit bills.
    const sides = inv.by_side && typeof inv.by_side === 'object' ? inv.by_side : null;
    if (sides) {
        for (const [key, label, note] of INVOICE_SIDES) {
            const x = sides[key];
            if (!x || !Number(x.count)) continue;
            const od = Number(x.overdue) || 0;
            rows.push([label, `${fmtInt(x.count)} For ${fmtChips(x.remaining)}`,
                `${od ? `${fmtInt(od)} overdue for ${fmtChips(x.overdue_remaining)}` : 'none overdue'}; ${note}`, od > 0]);
        }
    }
    rows.push([sides ? 'All Open Invoices' : 'Open Invoices', `${fmtInt(inv.open_count)} For ${fmtChips(inv.open_remaining)}`,
        `${overdue ? `${fmtInt(overdue)} overdue for ${fmtChips(inv.overdue_remaining)}, oldest due ${inv.oldest_overdue_ct}` : 'none overdue'}${sides ? '; every direction added together' : ''}; as of ${inv.as_of_ct} Central`, !sides && overdue > 0]);
    const groups = invoiceGroupRows(inv.groups);
    for (const g of groups.slice(0, 6)) {
        const od = Number(g.overdue) || 0;
        const sub = [`${fmtInt(g.open)} open ${invoiceKindLabel(g.kind)}${Number(g.open) === 1 ? '' : 's'}`];
        if (g.payers) sub[0] += ` from ${fmtInt(g.payers.length)} agent${g.payers.length === 1 ? '' : 's'}`;
        if (od) sub.push(`${fmtInt(od)} overdue for ${fmtChips(g.overdue_remaining)} since ${g.oldest_due_ct}`);
        if (g.next_due_ct) sub.push(`next due ${g.next_due_ct}`);
        if (g.payers) {
            const top = [...g.payers].sort((a, b) => b.remaining - a.remaining);
            sub.push(`largest ${top.slice(0, 3).map((x) => `${x.payer} ${fmtChips(x.remaining)}`).join(', ')}${top.length > 3 ? `, ${fmtInt(top.length - 3)} more` : ''}`);
        }
        const label = g.payers ? `- Agent Credit Bills Owed To ${g.payee}`
            : g.own_club ? `- ${g.payer} Owes Its Own Club` : `- ${g.payer} Owes ${g.payee}`;
        rows.push([label, fmtChips(g.remaining), sub.join('; '), od > 0]);
    }
    if (groups.length > 6) rows.push(['- Others', `${fmtInt(groups.length - 6)} More`, 'Every open invoice is in Messenger.', false]);
    const pd = inv.paid_day || {};
    const items = Array.isArray(pd.items) ? pd.items : [];
    const pw = inv.paid_week || {};
    const paidSub = items.slice(0, 4).map((x) => `${x.payer} to ${x.payee} ${fmtChips(x.amount)} at ${x.at_ct}${x.by ? ` by ${x.by}` : ''}`);
    if (items.length > 4) paidSub.push(`${fmtInt(items.length - 4)} more`);
    paidSub.push(`last 7 days ${fmtInt(pw.count)} for ${fmtChips(pw.amount)}`);
    rows.push(['Invoice Payments Recorded', `${fmtInt(pd.count)} For ${fmtChips(pd.amount)}`, paidSub.join('; '), false]);
    return rows;
}

function sumValues(obj) {
    if (!obj || typeof obj !== 'object') return Number(obj) || 0;
    return Object.values(obj).reduce((a, v) => a + (Number(v) || 0), 0);
}
export function engineHealthRow(digest) {
    const h = get(digest, 'metrics.health');
    if (!h || typeof h !== 'object') return null;
    const restarts = Number(h.engine_restarts_outside_break) || 0;
    const crashes = Number(h.crashes) || 0;
    const probes = sumValues(h.probe_failures);
    const stuck = Number(h.tournaments_stuck_running) || 0;
    const breaks = h.breaks || {};
    const deploys = h.deploys || {};
    const breaksMissed = Math.max((Number(breaks.total) || 0) - (Number(breaks.passed) || 0), 0);
    const cut = digest.engine_cutover;
    const cutMissed = !!(cut && cut.cutover === 'missed' && !cut.resolved_at);
    const issues = [restarts, crashes, probes, stuck, breaksMissed].filter((n) => n > 0).length + (cutMissed ? 1 : 0);
    const probeDetail = h.probe_failures && typeof h.probe_failures === 'object' && probes
        ? ` (${Object.entries(h.probe_failures).filter(([, v]) => Number(v)).map(([k, v]) => `${k} ${fmtInt(v)}`).join(', ')})` : '';
    const parts = [
        `restarts outside a break ${fmtInt(restarts)}`,
        `app crashes ${fmtInt(crashes)}`,
        `probe failures ${fmtInt(probes)}${probeDetail}`,
        `breaks passed ${fmtInt(breaks.passed)} of ${fmtInt(breaks.total)}`,
        `deploys shipped ${fmtInt(deploys.shipped)} of ${fmtInt(deploys.attempted)}`,
        `tournaments stuck ${fmtInt(stuck)}`,
    ];
    if (cut) parts.push(`live build ${cut.live_build || 'unknown'}, 4 AM cutover ${CUTOVER_LABEL[cut.cutover] || 'unknown'}${cut.cutover === 'missed' && cut.resolved_at ? ' (since installed)' : ''}`);
    return ['Engine Health', issues ? `${fmtInt(issues)} Issue${issues === 1 ? '' : 's'}` : 'All Clear', parts.join('; '), issues > 0];
}

export function opsHealthRows(digest) {
    const rows = [...rakebackRows(digest), ...invoiceRows(digest)];
    const eng = engineHealthRow(digest);
    if (eng) rows.push(eng);
    return rows;
}

function opsHealthCard(digest) {
    const rows = opsHealthRows(digest);
    if (!rows.length) return '';
    return cardOpen('Rakeback, Invoices And Engine Health') + rows.map((r) => rowHtml(r[0], esc(r[1]), r[2], r[3], false)).join('') + cardClose;
}

/**
 * Player-Felt Latency (fn_sp_digest_felt_latency via fn_sp_daily_digest's
 * 'felt_latency' key, Dan 2026-11-19): the wait players feel between hands,
 * from the last player action of a hand to the next deal, for the Central day,
 * per kind (exact p50/p95 from the hourly histograms), the worst hour, the
 * intended waits left out, the slowest table and how many hours were recorded.
 * A p95 of 20 seconds or more, or a day with missing hours, is shown in red.
 */
export const FELT_LATENCY_RED_MS = 20000;
const FELT_KINDS = [['cash', 'Cash Games'], ['tournament', 'Tournaments'], ['lightning', 'Lightning']];
function fmtSeconds(ms) {
    return ms === null || ms === undefined || ms === '' || !Number.isFinite(Number(ms)) ? 'unknown' : `${(Number(ms) / 1000).toFixed(1)} s`;
}
export function feltLatencyRows(digest) {
    const f = digest && digest.felt_latency;
    if (!f) return [];
    const rows = [];
    const kinds = f.kinds || {};
    for (const [key, label] of FELT_KINDS) {
        const k = kinds[key];
        if (!k) continue;
        const excluded = Object.entries(k.excluded || {}).filter(([, n]) => Number(n) > 0)
            .map(([why, n]) => `${why.replace(/_/g, ' ')} ${fmtInt(n)}`).join(', ');
        const sub = [`${fmtInt(k.pairs)} hand-to-hand waits`];
        if (k.worst_hour_ct) sub.push(`worst hour ${k.worst_hour_ct} Central, p95 ${fmtSeconds(k.worst_hour_p95_ms)}`);
        sub.push(`left out as intended waits: ${excluded || 'none'}`);
        rows.push([label, `p50 ${fmtSeconds(k.p50_ms)}, p95 ${fmtSeconds(k.p95_ms)}`, sub.join('; '), Number(k.p95_ms) >= FELT_LATENCY_RED_MS]);
    }
    const t = f.slowest_table;
    if (t) rows.push(['Slowest Table', t.name || 'Unnamed table', `${t.kind || 'unknown'}, p95 ${fmtSeconds(t.p95_ms)} over ${fmtInt(t.pairs)} waits`, Number(t.p95_ms) >= FELT_LATENCY_RED_MS]);
    const hours = Number(f.hours_recorded);
    if (!rows.length) rows.push(['Hours Recorded', `${fmtInt(hours || 0)} of 24`, 'No player-felt latency was recorded for this day', true]);
    else if (hours < 23) rows.push(['Hours Recorded', `${fmtInt(hours)} of 24`, 'Some hours of the day were not recorded; the figures above cover the recorded hours only', true]);
    return rows;
}
function feltLatencyCard(digest) {
    const rows = feltLatencyRows(digest);
    if (!rows.length) return '';
    return cardOpen('Player-Felt Latency (Last Action To Next Deal)') + rows.map((r) => rowHtml(r[0], esc(r[1]), r[2], r[3], false)).join('') + cardClose;
}

/**
 * Cost Watch (fn_sp_digest_cost_watch via fn_sp_daily_digest's 'cost_watch'
 * key, cost programme 2026-12-07): the work the platform did for nobody, in
 * plain words. The database sends every row ready to print ({label, value,
 * note, worse}): the day beside the day before and the same weekday last
 * week, and a last row naming the largest change for the worse above 15%.
 * Nothing is computed here, so the email and the database can never disagree.
 * A figure that got worse is shown in red. Absent key (an older database):
 * no card.
 */
export function costWatchRows(digest) {
    const c = digest && digest.cost_watch;
    if (!c || !Array.isArray(c.rows)) return [];
    const rows = c.rows
        .filter((r) => r && typeof r.label === 'string' && r.label)
        .map((r) => [r.label, r.value === null || r.value === undefined || r.value === '' ? 'Unknown' : String(r.value), r.note ? String(r.note) : '', r.worse === true]);
    if (c.unavailable) rows.push(['Cost Figures', 'Unavailable', `The nightly cost read failed: ${String(c.unavailable).slice(0, 160)}`, true]);
    return rows;
}
function costWatchCard(digest) {
    const rows = costWatchRows(digest);
    if (!rows.length) return '';
    return cardOpen('Cost Watch') + rows.map((r) => rowHtml(r[0], esc(r[1]), r[2], r[3], false)).join('') + cardClose;
}

function freeBuyFundingCard(digest) {
    const rows = freeBuyFundingRows(digest);
    if (!rows.length) return '';
    return cardOpen('Free Buy And Guarantee Funding') + rows.map((r) => rowHtml(r[0], esc(r[1]), r[2], r[3], false)).join('') + cardClose;
}

/**
 * Tour Schedule Sources (2026-11-20): every active, non-manual tour source
 * whose last successful scrape is over the line (loadTourSourceHealth in
 * assemble.mjs). Shown only when there is something to say: a stale source
 * or an unreadable registry.
 */
export function tourSourceRows(digest) {
    const h = digest && digest.tour_sources;
    if (!h) return [];
    if (h.error) return [['Report Unavailable', 'Unavailable', `tour_source_registry could not be read: ${String(h.error).slice(0, 160)}`, true]];
    const stale = Array.isArray(h.stale) ? h.stale : [];
    if (!stale.length) return [];
    const rows = [['Stale Sources', `${fmtInt(stale.length)} Of ${fmtInt(h.active)}`,
        `Active scraped sources with no successful scrape in over ${fmtInt(h.stale_days)} days; ${fmtInt(h.manual)} manual sources not scraped; between-season (pending) sources excluded`, true]];
    for (const s of stale) {
        const value = s.reason === 'not_checked'
            ? (s.days_since_check === null ? 'Never Checked' : `${fmtInt(s.days_since_check)} Days Unchecked`)
            : (s.days_since_success === null ? 'Never Succeeded' : `${fmtInt(s.days_since_success)} Days`);
        const sub = s.reason === 'not_checked'
            ? `Status ${s.scrape_status}; the collector has not checked this source recently`
            : `Status ${s.scrape_status}; days since last successful scrape`;
        rows.push([`${s.tour_code} - ${s.tour_name}`, value, sub, true]);
    }
    return rows;
}

// Requests refused for volume (2026-12-20). Hidden on a day with none.
const LIMITER_REFUSALS_RED_AT = 50;
// RATELIMIT-REFUSAL-CLIENT-KIND-1: a refused request that named no page says what kind of client sent it.
const NO_PAGE_CLIENT = {
    'no-page:crawler': 'a crawler, not one of our pages',
    'no-page:script': 'a script or app, not one of our pages',
    'no-page:browser': 'a browser that named no page',
    'no-page:unnamed': 'a client that did not name itself',
    unknown: 'no page named',
};
export function limiterRefusalRows(digest) {
    const l = digest && digest.limiter_refusals;
    if (!l) return [];
    if (l.error) return [['Report Unavailable', 'Unavailable', `api_rate_limit_refusals could not be read: ${String(l.error).slice(0, 160)}`, true]];
    const nearMisses = Array.isArray(l.near_misses) ? l.near_misses : [];
    if (!(l.total > 0) && !nearMisses.length) return [];
    const rows = [];
    if (l.total > 0) {
        rows.push(['Refused Requests', fmtInt(l.total),
            `Across ${fmtInt(l.route_count)} route${l.route_count === 1 ? '' : 's'}; a floor, not an exact count`, false]);
        for (const r of l.routes || []) {
            const from = r.from ? `Mostly from ${NO_PAGE_CLIENT[r.from.page] || r.from.page} (${fmtInt(r.from.refusals)}); ${r.from.signed_in_share}% signed in` : '';
            rows.push([r.route, fmtInt(r.refusals), from, r.refusals >= LIMITER_REFUSALS_RED_AT]);
        }
    }
    if (nearMisses.length) {
        rows.push(['Approaching Cap (80%+ Near-Misses)', fmtInt(nearMisses.reduce((s, r) => s + (Number(r.near_misses) || 0), 0)),
            'Counters that crossed 80% of their cap; inspect before players hit 429', false]);
        for (const r of nearMisses) {
            rows.push([`Near-Miss: ${r.route}`, fmtInt(r.near_misses), r.caps?.length ? `cap ${r.caps.join(', ')}` : '', false]);
        }
    }
    // Four times a year: every route refused in the last 90 days, for a cap review.
    if (l.review && !l.review.error && (l.review.routes || []).length) {
        rows.push(['Quarterly Cap Review', fmtInt(l.review.route_count),
            `Routes refused since ${l.review.since}. Refused on many days means the cap or the page needs a look`, false]);
        for (const r of l.review.routes) {
            rows.push([`Review: ${r.route}`, fmtInt(r.refusals), `${fmtInt(r.days)} day${r.days === 1 ? '' : 's'}; cap ${r.caps.join(', ')}`, r.days >= 10]);
        }
    }
    return rows;
}

function limiterRefusalCard(digest) {
    const rows = limiterRefusalRows(digest);
    if (!rows.length) return '';
    return cardOpen('Requests Refused For Volume') + rows.map((r) => rowHtml(r[0], esc(r[1]), r[2], r[3], false)).join('') + cardClose;
}

function homeGamesCard(digest) {
    const card = (title, rows) => (rows.length ? cardOpen(title) + rows.map((r) => rowHtml(r[0], esc(r[1]), r[2], r[3], false)).join('') + cardClose : '');
    return card('Home Games', homeGamesRows(digest)) + card('Home Game Hosts', homeGameHostRows(digest)) + card('Poker Near Me This Week', weekRows(digest));
}

function hubStuckCard(digest) {
    const rows = hubStuckRows(digest);
    if (!rows.length) return '';
    return cardOpen('Where Players Got Stuck This Week') + rows.map((r) => rowHtml(r[0], esc(r[1]), r[2], r[3], false)).join('') + cardClose;
}

function searchGrowthCard(digest) {
    const rows = searchGrowthRows(digest);
    if (!rows.length) return '';
    return cardOpen('Search Growth, Last 30 Days') + rows.map((r) => rowHtml(r[0], esc(r[1]), r[2], r[3], false)).join('') + cardClose;
}

function tourSourceCard(digest) {
    const rows = tourSourceRows(digest);
    if (!rows.length) return '';
    return cardOpen('Tour Schedule Sources') + rows.map((r) => rowHtml(r[0], esc(r[1]), r[2], r[3], false)).join('') + cardClose;
}

/**
 * Quiet informational review queue for Meta ad mappings auto-inferred in the
 * last 7 days (`club_invite_ad_offer_map.source = 'auto_inferred'`).
 * Never rendered as a critical alert.
 */
export function autoInferredMappingsRows(digest) {
    const items = Array.isArray(digest?.meta_auto_inferred_mappings?.items)
        ? digest.meta_auto_inferred_mappings.items
        : [];
    if (!items.length) return [];
    const rows = items.slice(0, 15).map((item) => {
        const label = item.label ? `${item.label} (${item.adId})` : item.adId;
        const created = item.createdAt ? String(item.createdAt).slice(0, 10) : 'recent';
        return [
            label,
            item.offerType || 'chips25',
            `Auto-inferred on ${created}. Confirm or override to source='operator' in club_invite_ad_offer_map.`,
        ];
    });
    if (items.length > 15) {
        rows.push(['Additional Auto-Inferred Mappings', `+${fmtInt(items.length - 15)} more`, 'Review remaining rows in club_invite_ad_offer_map.']);
    }
    return rows;
}

function autoInferredMappingsCard(digest) {
    const rows = autoInferredMappingsRows(digest);
    if (!rows.length) return '';
    const days = Number(digest?.meta_auto_inferred_mappings?.window_days) || 7;
    return listCard(`Meta Ad Mappings Awaiting Review (${fmtInt(days)}d)`, rows);
}

export function growthLeadEngineRows(digest) {
    const g = digest?.growth_lead_engine;
    if (!g || typeof g !== 'object') return [];
    const captured = Number(g.capturedToday || 0);
    const step2Today = Number(g.step2Today || 0);
    const convertedToday = Number(g.convertedToday || 0);
    const creatorPartners = Number(g.creatorPartners || 0);
    const reminders = Array.isArray(g.upcomingCharityReminders) ? g.upcomingCharityReminders : [];
    const claims = Array.isArray(g.readyVenueClaims) ? g.readyVenueClaims : [];
    if (captured <= 0 && convertedToday <= 0 && reminders.length === 0 && claims.length === 0) return [];

    const rows = [];
    if (captured > 0) {
        rows.push([
            'Inbound Tool & QR Leads Captured',
            fmtInt(captured),
            '2-step calculators, TV clocks, charity pages, and physical QR table scans',
        ]);
    }
    if (step2Today > 0 || convertedToday > 0) {
        rows.push([
            'Step-2 Enriched & Account Conversions',
            `${fmtInt(step2Today)} Step-2 / ${fmtInt(convertedToday)} Converted`,
            'Progressive contact enrichment and Smarter.Poker account conversions today',
        ]);
    }
    if (creatorPartners > 0) {
        rows.push([
            'Active Creator & Dealer Ambassadors',
            fmtInt(creatorPartners),
            'Active CREATOR-* and DEALER-* partner referral codes',
        ]);
    }
    if (reminders.length > 0) {
        const preview = reminders
            .slice(0, 3)
            .map((r) => `${r.author_handle || 'Organizer'}${r.city ? ` (${r.city})` : ''} due ${r.next_anniversary_remind_at}`)
            .join('; ');
        rows.push([
            '60-Day Pre-Season Anniversary Queue',
            fmtInt(reminders.length),
            preview || 'Review outreach queue in /admin/growth-leads',
        ]);
    }
    if (claims.length > 0) {
        const preview = claims
            .slice(0, 3)
            .map((c) => `${c.venue_name || c.city || c.venue_key} (${fmtInt(c.player_request_count)} requests)`)
            .join('; ');
        rows.push([
            'Unclaimed Rooms With Reverse Demand',
            fmtInt(claims.length),
            preview || 'Ready for Club Commander outreach in /admin/growth-leads',
        ]);
    }
    return rows;
}

function growthLeadEngineCard(digest) {
    const rows = growthLeadEngineRows(digest);
    if (!rows.length) return '';
    let html = cardOpen('Growth Lead Engine And Pre-Season Queue');
    html += rows.map((r) => rowHtml(r[0], esc(r[1]), r[2], false, false)).join('');
    html += `<tr><td colspan="2" style="padding:10px 14px;border-top:1px solid ${C.line};font-size:13px;"><a href="https://smarter.poker/admin/growth-leads" style="color:${C.teal};font-weight:700;text-decoration:none;">Open Growth Leads CRM (/admin/growth-leads)</a></td></tr>`;
    return html + cardClose;
}

export function buildSubject(digest) {
    const m = digest.metrics || {};
    const n = (digest.attention || []).length;
    const rake = (Number(get(m, 'money.cash_rake')) || 0) + (Number(get(m, 'money.tournament_rake')) || 0);
    const label = digest.day_label ? digest.day_label.replace(/^\w+,\s*/, '') : digest.day;
    return `${n ? `[${n} Need Attention] ` : ''}Smarter.Poker Daily Digest - ${fmtInt(get(m, 'growth.signups'))} Signups, ${fmtInt(rake)} Rake, ${fmtUsd(get(m, 'sales.revenue_usd'))} Sales (${label})`;
}

export function buildHtml(digest, opts = {}) {
    const name = opts.recipientName || 'Admin';
    const m = digest.metrics || {};
    let body = '';

    if (opts.aiSummary) {
        body += `<tr><td style="padding:14px 16px;background:${C.row};border:1px solid ${C.line};border-left:3px solid ${C.teal};border-radius:10px;color:${C.text};font-size:14px;line-height:1.55;">${esc(opts.aiSummary)}</td></tr><tr><td style="height:14px;"></td></tr>`;
    }
    body += attentionHtml(digest);

    // Daily Update, Weekly Update, then Monthly Update directly below Needs Your Attention
    const periods = updatePeriodTitles(digest);
    body += listCard(periods.day, dailyUpdateRows(digest, opts));
    body += listCard(periods.week, weeklyUpdateRows(digest));
    body += listCard(periods.month, monthlyUpdateRows(digest));
    body += opsHealthCard(digest);

    body += playerTotalsCard(digest, opts);
    body += playerPeriodCards(digest);
    for (const [title, rows] of [...triviaRows(digest), ...spinsSpendRows(digest, opts)]) {
        body += opts.email ? cardOpen(title) + rows.map(([label, value, sub]) =>
            `<tr><td colspan="2" class="digest-row"><b>${esc(label)}: ${esc(value)}</b>${sub ? `<div style="color:${C.muted};font-size:11px;">${esc(sub)}</div>` : ''}</td></tr>`).join('') + cardClose : listCard(title, rows);
    }
    body += freeBuyFundingCard(digest);
    body += tourSourceCard(digest);
    body += limiterRefusalCard(digest);
    body += hubStuckCard(digest);
    body += searchGrowthCard(digest);
    body += growthLeadEngineCard(digest);
    body += homeGamesCard(digest);
    if (!opts.email) body += horseRosterCard(digest);
    else body += listCard('Horse Roster', horseRosterRows(digest).slice(0, 6));

    for (const def of SECTION_DEFS) {
        body += cardOpen(def.title);
        for (const r of sectionRows(def, digest)) {
            body += rowHtml(r.label, `${r.bars}${esc(r.value)}`, r.sub, r.red, r.quiet);
        }
        for (const b of def.breakdowns || []) {
            const rawBreakdown = get(m, b.path);
            if (b.skipIfEmpty && !hasBreakdownEntries(rawBreakdown)) continue;
            body += rowHtml(b.label, `<span style="font-weight:400;font-size:12px;color:${C.muted};">${esc(breakdownText(rawBreakdown))}</span>`, '', false, false);
        }
        body += cardClose;
        if (def.title === 'Growth') body += signupsCard(digest) + funnelCard(m);
        if (def.title === 'Money') body += topListCard('Top Clubs By Rake', get(m, 'money.rake_by_club'), (x) => [x.club, fmtNum(x.rake)])
            + topListCard('Top Real Players By Rake (Whale Watch)', get(m, 'money.top_human_rakers'), (x) => [x.username, fmtNum(x.rake)]);
        if (def.title === 'Diamonds') body += topListCard('Diamond Movements Over 10,000', get(m, 'diamonds.big_movements'), (x) => [`${x.username || 'unknown'} (${String(x.type).replace(/_/g, ' ')}, ${x.at_ct})`, fmtInt(x.amount)]);
        if (def.title === 'Platform Health') {
            const cut = engineCutoverRow(digest);
            if (cut) body += cardOpen('Engine Build And 4 AM Cutover') + rowHtml(cut[0], esc(cut[1]), cut[2], cut[3], false) + cardClose;
            body += feltLatencyCard(digest);
            body += costWatchCard(digest);
            body += topListCard('Top Alerts', get(m, 'health.alerts_top'), (x) => [`${x.alertname} (${x.severity})`, fmtInt(x.n)])
                + topListCard('Top Client Errors', get(m, 'health.client_errors_top'), (x) => [x.k, fmtInt(x.n)]);
        }
        if (def.title === 'Cost And Capacity' && opts.costs) body += costsCard(opts.costs);
    }

    body += autoInferredMappingsCard(digest);
    body += freshnessCard(digest);
    body += academyReminderCard(digest);
    if (opts.email && opts.viewUrl) body += listCard('Full Player And Horse Details', [['View This Digest Online', 'Complete Report', 'The signed link above contains every player, game and horse roster entry.']]);

    const viewUrl = opts.viewUrl ? `<a href="${esc(opts.viewUrl)}" style="display:inline-block;margin:0 8px 8px 0;background:transparent;color:${C.teal};border:1px solid ${C.teal};text-decoration:none;font-weight:700;font-size:14px;padding:13px 22px;border-radius:8px;">View This Digest Online</a>` : '';
    const buttons = `<tr><td style="padding:26px 0 10px 0;">`
        + `<a href="${esc(opts.dashboardUrl || 'https://smarter.poker/admin')}" style="display:inline-block;margin:0 8px 8px 0;background:${C.teal};color:#05221f;text-decoration:none;font-weight:700;font-size:14px;padding:14px 24px;border-radius:8px;">Open The Admin Dashboard</a>${viewUrl}</td></tr>`;

    const footer = `<tr><td style="padding:18px 0 0 0;border-top:1px solid ${C.line};color:${C.muted};font-size:11px;line-height:1.6;">`
        + `Data window: ${esc(get(digest, 'metrics.window.start'))} to ${esc(get(digest, 'metrics.window.end'))} (Central day ${esc(digest.day)}). `
        + `Real players exclude horses, test and certification accounts. Generated ${esc(digest.generated_at)}${opts.runId ? `, run ${esc(opts.runId)}` : ''}.`
        + `<br>&copy; ${new Date().getUTCFullYear()} Smarter.Poker</td></tr>`;

    const html = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><title>${esc(buildSubject(digest))}</title></head>`
        + `<body style="margin:0;padding:0;background:${C.page};overflow-wrap:anywhere;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">`
        + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:${C.page};"><tr><td align="center" style="padding:28px 12px;">`
        + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;max-width:600px;background:${C.card};border-radius:12px;"><tr><td style="padding:30px 26px;">`
        + `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;">`
        + `<tr><td style="color:${C.teal};font-size:18px;font-weight:800;letter-spacing:3px;">SMARTER.POKER</td></tr>`
        + `<tr><td style="padding:18px 0 6px 0;color:#ffffff;font-size:22px;font-weight:800;">Daily Operations Digest</td></tr>`
        + `<tr><td style="padding:0 0 18px 0;color:${C.text};font-size:14px;">Hi ${esc(name)}, here is the platform snapshot for ${esc(digest.day_label || digest.day)} (Central).</td></tr>`
        + (viewUrl ? `<tr><td style="padding:0 0 10px 0;">${viewUrl}</td></tr>` : '')
        + body + buttons + footer
        + `</table></td></tr></table></td></tr></table></body></html>`;
    // Keep the email below inbox clipping limits without dropping summary data.
    // These properties inherit from the body; online rendering stays unchanged.
    return opts.email ? html.replaceAll('font-size:14px;', '')
        .replaceAll(`color:${C.text};`, '').replaceAll('white-space:normal;', '').replaceAll('word-break:break-word;', '')
        .replaceAll(`<td style="padding:10px 14px;border-top:1px solid ${C.line};`, '<td class="digest-row" style="')
        .replace('</head>', `<style>.digest-row{padding:10px 14px;border-top:1px solid ${C.line}}</style></head>`)
        .replaceAll(' style=""', '')
        .replace('<body style="', `<body style="font-size:14px;color:${C.text};`) : html;
}

function funnelCard(m) {
    const f = get(m, 'growth.funnel_30d');
    const r = get(m, 'growth.retention') || {};
    if (!f) return '';
    const ret = (k, label) => {
        const x = r[k] || {};
        return [label, `${fmtInt(x.returned)} of ${fmtInt(x.cohort)}`, x.cohort ? fmtPct(x.returned, x.cohort) : 'No players in that cohort'];
    };
    return listCard('Player Funnel (Last 30 Days) And Retention', [
        ['Signed Up', fmtInt(f.signed_up), ''],
        ['Confirmed Email', fmtInt(f.email_confirmed), fmtPct(f.email_confirmed, f.signed_up)],
        ['Verified Phone', fmtInt(f.phone_verified), fmtPct(f.phone_verified, f.signed_up)],
        ['Joined A Club', fmtInt(f.joined_club), fmtPct(f.joined_club, f.signed_up)],
        ['Played A Hand', fmtInt(f.played_hand), fmtPct(f.played_hand, f.signed_up)],
        ret('d1', 'Day 1 Retention'),
        ret('d7', 'Day 7 Retention'),
        ret('d30', 'Day 30 Retention'),
    ]);
}

/**
 * New Sign-Ups (Dan 2026-11-04): "under real player sign ups, I want to know
 * where they came from, like what agent they were referred by and the name of
 * the new players, and also if they are part of the KINGS CLUB or not."
 * One row per sign-up from fn_sp_digest_signups ('signups' key): the player's
 * name on the left, the club they joined on the right, and the referrer, agent,
 * sign-up time and whether they have played a hand beneath. Returns
 * { title, rows, note } for the card; rows is empty when nothing can be shown.
 */
export function signupsRows(digest) {
    const s = digest && digest.signups;
    if (!s) return { title: 'New Sign-Ups (Real Players)', rows: [], note: '' };
    if (s.error) return { title: 'New Sign-Ups (Real Players)', rows: [['Unavailable', 'Could not be built', String(s.error).slice(0, 160)]], note: '' };
    const list = Array.isArray(s.signups) ? s.signups : [];
    const title = `New Sign-Ups (Real Players) - ${fmtInt(list.length)}`;
    if (!list.length) return { title, rows: [['Nobody signed up', '0', '']], note: '' };
    const rows = list.map((p) => {
        const clubs = Array.isArray(p.clubs) ? p.clubs : [];
        const pendingTag = (c) => (c.status && !['active', 'approved'].includes(String(c.status).toLowerCase()) ? ` (${c.status})` : '');
        const kings = clubs.find((c) => c.is_kings_club);
        const others = clubs.filter((c) => !c.is_kings_club).map((c) => c.club ? `${c.club}${pendingTag(c)}` : null).filter(Boolean);
        let value;
        if (kings) value = others.length ? `KINGS CLUB${pendingTag(kings)} + ${others.join(', ')}` : `KINGS CLUB${pendingTag(kings)}`;
        else if (others.length) value = `${others.join(', ')} (not KINGS CLUB)`;
        else value = 'No club yet';
        const name = p.display_name && p.display_name !== p.username ? `${p.username} (${p.display_name})` : (p.username || 'Unknown');
        const bits = [];
        bits.push(p.referred_by ? `Referred by ${p.referred_by}${p.referral_code_used ? ` (code ${p.referral_code_used})` : ''}` : 'No referral');
        if (p.agent) bits.push(`Agent ${p.agent}`);
        if (p.signed_up_ct) bits.push(`Signed up ${p.signed_up_ct}`);
        bits.push(p.played_hand ? `Played ${fmtInt(p.hands)} hands${p.first_hand_ct ? `, first ${p.first_hand_ct}` : ''}` : 'No hand played yet');
        if (p.phone_verified) bits.push('Phone verified');
        else if (p.phone_on_file) bits.push('Phone on file, not verified');
        else bits.push('No phone');
        const wb = p.welcome_back?.status;
        if (wb === 'awarded') bits.push('Welcome-back chips sent');
        else if (wb === 'no_club') bits.push('Welcome-back chips waiting on a club');
        else if (wb === 'failed') bits.push('Welcome-back chips could not be paid');
        else if (wb === 'closed') bits.push('Played before welcome-back chips were due');
        return [name, value, bits.join('; ')];
    });
    return { title, rows, note: '' };
}

/**
 * Welcome-Back Chips (Dan 2026-11-04): sign-ups with no hand after 24 hours who
 * have never received a chip (Dan 2026-11-14) are paid 25 free chips from the Midway Union promo wallet and told by push,
 * email and text. One row per award that day; players who could not be paid
 * because they are in no club yet are listed beneath.
 */
export function welcomeBackRows(digest) {
    const sg = digest && digest.signups && !digest.signups.error ? digest.signups : null;
    const w = sg && sg.welcome_back;
    if (!w) return { title: 'Welcome-Back Chips', rows: [] };
    const amount = fmtInt(w.amount || 25);
    const hours = fmtInt(sg.settings?.hours || 24);
    const awarded = Array.isArray(w.awarded) ? w.awarded : [];
    const waiting = Array.isArray(w.waiting_for_club) ? w.waiting_for_club : [];
    const title = `Welcome-Back Chips (${amount} Free Chips, No Hand After ${hours} Hours) - ${fmtInt(awarded.length)}`;
    const rows = [];
    // Did the chips work: who has since sat down.
    const cv = sg.conversion;
    if (cv) {
        const part = (x) => (x && Number(x.awarded) ? `${fmtInt(x.played)} of ${fmtInt(x.awarded)} (${fmtPct(x.played, x.awarded)})` : 'none paid');
        rows.push(['Played A Hand Since Getting Chips', part(cv.day), `Last 7 days ${part(cv.week)}; all time ${part(cv.all)}${cv.all ? `, ${fmtNum(cv.all.chips)} chips paid in total` : ''}`]);
    }
    // The wallet that funds it, and how long it lasts.
    const pw = sg.promo_wallet;
    if (pw) {
        const runway = [];
        if (pw.days_left_at_welcome_back_pace !== null && pw.days_left_at_welcome_back_pace !== undefined) runway.push(`${fmtNum(pw.days_left_at_welcome_back_pace, 1)} days at the welcome-back pace`);
        if (pw.days_left_at_net_pace !== null && pw.days_left_at_net_pace !== undefined) runway.push(`${fmtNum(pw.days_left_at_net_pace, 1)} days at the wallet's net pace`);
        else runway.push('refilled faster than it is spent this week');
        rows.push([pw.low ? 'Midway Union Promo Wallet - LOW' : 'Midway Union Promo Wallet', `${fmtNum(pw.balance)} chips`,
            `${fmtInt(pw.awards_left_at_amount)} more awards at ${amount}; welcome-back took ${fmtNum(pw.welcome_back_7d_chips)} in 7 days; wallet out ${fmtNum(pw.all_promo_7d_out)} / in ${fmtNum(pw.all_promo_7d_in)} (net ${fmtSigned(pw.net_7d)}); ${runway.join(', ')}${pw.low ? `; at or under the ${fmtNum(pw.low_threshold)} line` : ''}`]);
    }
    // Push reach and the two nudges.
    const pc = sg.push_coverage;
    if (pc) rows.push(['Push Enabled On A Device', `${fmtInt(pc.week_with_device)} of ${fmtInt(pc.week_signups)} sign-ups this week`, `${fmtInt(pc.paid_with_device)} of ${fmtInt(pc.paid_total)} welcome-back players can receive a push; the rest hear by email and text`]);
    const nd = sg.nudges;
    if (nd) {
        rows.push(['Join-A-Club Nudges Sent', fmtInt(nd.club_nudges_day), `${fmtInt(nd.club_nudged_then_joined)} of ${fmtInt(nd.club_nudged_total)} ever nudged have since joined and been paid`]);
        rows.push(['Play Nudges Sent', fmtInt(nd.play_nudges_day), `${fmtInt(nd.play_nudged_then_played)} of ${fmtInt(nd.play_nudged_total)} ever nudged have since played; sent ${fmtInt(sg.settings?.play_nudge_hours || 72)} hours after the chips if still no hand`]);
    }
    rows.push(...awarded.map((a) => {
        const name = a.display_name && a.display_name !== a.username ? `${a.username} (${a.display_name})` : (a.username || 'Unknown');
        const bits = [
            a.signed_up_ct ? `Signed up ${a.signed_up_ct}` : null,
            a.awarded_ct ? `Chips sent ${a.awarded_ct}` : null,
            `Push ${a.push_status || (a.push ? 'queued' : 'not raised')}`,
            `Email ${a.email || 'pending'}`,
            `Text ${a.text || 'pending'}`,
            a.played_since ? 'Played since' : 'Still has not played',
            a.play_nudge ? `Play nudge ${a.play_nudge.at_ct} (email ${a.play_nudge.email}, text ${a.play_nudge.text})` : null,
        ].filter(Boolean);
        return [name, `${fmtInt(a.amount)} chips to ${a.club || 'club wallet'}`, bits.join('; ')];
    }));
    if (!awarded.length) rows.push(['Nobody qualified', '0', `Every sign-up older than ${hours} hours has played a hand or was already paid`]);
    if (waiting.length) rows.push(['Waiting To Join A Club', fmtInt(waiting.length), `Cannot be paid until they join a Midway Union club: ${waiting.map((x) => `${x.username}${x.club_nudge && x.club_nudge !== 'not yet' ? ` (nudged: ${x.club_nudge})` : ''}`).join(', ')}`]);
    const failed = Array.isArray(w.failed) ? w.failed : [];
    for (const f of failed) rows.push([`Could Not Be Paid: ${f.username || 'Unknown'}`, 'Retrying hourly', `${f.error || 'unknown error'}${f.since_ct ? `; first tried ${f.since_ct}` : ''}`]);
    return { title, rows };
}

/**
 * Agent scoreboard (Dan 2026-11-04): who brought the week's sign-ups, and
 * whether they joined, played, enabled push and were paid welcome-back chips.
 */
export function agentScoreboardRows(digest) {
    const sg = digest && digest.signups && !digest.signups.error ? digest.signups : null;
    const list = sg && Array.isArray(sg.agents_7d) ? sg.agents_7d : [];
    const title = 'Agents And Referrers (Last 7 Days)';
    if (!list.length) return { title, rows: sg ? [['No sign-ups this week', '0', '']] : [] };
    return { title, rows: list.map((a) => [
        a.referrer || 'No referral',
        `${fmtInt(a.signups)} sign-up${Number(a.signups) === 1 ? '' : 's'}`,
        `${fmtInt(a.joined)} joined a club (${fmtInt(a.kings_club)} KINGS CLUB), ${fmtInt(a.played)} played a hand, ${fmtInt(a.push_on)} push on, ${fmtInt(a.welcome_back_paid)} paid welcome-back chips`,
    ]) };
}

function signupsCard(digest) {
    const s = signupsRows(digest);
    const w = welcomeBackRows(digest);
    const a = agentScoreboardRows(digest);
    return listCard(s.title, s.rows) + listCard(w.title, w.rows) + listCard(a.title, a.rows);
}

/**
 * The horse roster (Dan 2026-10-23): the 35 to 50 horses that are the only ones
 * at cash, sized to the live cash floor, and the PLO list inside it. Comes from
 * fn_ca_horse_roster_digest via fn_sp_daily_digest's 'horse_roster' key.
 */
export function horseRosterRows(digest) {
    const r = digest && digest.horse_roster;
    if (!r || !Array.isArray(r.members)) return [];
    const names = (a) => (Array.isArray(a) && a.length ? a.join(', ') : 'None');
    const rows = [
        ['Horses At Cash', fmtInt(r.size), `Sized to ${fmtInt(r.demand)} live cash games (held between 35 and 50), ${fmtInt(r.refreshes_today)} refreshes that day`],
        ['PLO List', fmtInt(r.plo_count), 'At least 5,000 PLO hands and 1.0 BB/100 over 30 days'],
        ['Added To The Roster', names(r.added), ''],
        ['Dropped From The Roster', names(r.dropped), ''],
        ['Added To The PLO List', names(r.plo_added), ''],
        ['Dropped From The PLO List', names(r.plo_dropped), ''],
    ];
    for (const m of r.members) {
        const plo = m.plo ? `, PLO ${fmtNum(m.plo_bb100)} BB/100` : '';
        rows.push([`${fmtInt(m.rank)}. ${m.name || 'Unknown'}`, `${fmtNum(m.bb100)} BB/100`, `${fmtInt(m.hands)} cash hands in 30 days${plo}`]);
    }
    return rows;
}

function horseRosterCard(digest) {
    return listCard('Horse Roster', horseRosterRows(digest));
}

/** +1,234.5 / -60 / 0: a player's result with its sign. */
export function fmtSigned(v) {
    const n = num(v) ?? 0;
    if (Math.abs(n) < 0.005) return '0';
    return `${n > 0 ? '+' : '-'}${fmtNum(Math.abs(n))}`;
}

/** 822 minutes -> 13h 42m; 45 -> 45m. */
export function fmtMinutes(v) {
    const m = Math.max(0, Math.round(num(v) ?? 0));
    if (m < 60) return `${m}m`;
    return `${Math.floor(m / 60)}h ${String(m % 60).padStart(2, '0')}m`;
}

function gameLabel(g) {
    if (g.kind === 'tournament') {
        const times = Number(g.entries) > 1 ? ` x${fmtInt(g.entries)}` : '';
        return `${g.label || 'Tournament'}${g.type ? ` (${g.type})` : ''}${times}`;
    }
    if (g.kind === 'diamond_arena') return `Diamond Arena ${g.label || ''} (Diamonds)`.trim();
    return `${g.label || 'Other'} Cash`;
}

/**
 * Real Player Totals (Dan 2026-10-25): what every real player did that Central
 * day. Comes from fn_sp_digest_player_totals (Club Arena migration
 * 20261026033215) as digest.player_totals. Returns the summary rows and one
 * block per player: their day, their balances, then every game they played.
 */
export function playerTotalsRows(digest) {
    const p = digest && digest.player_totals;
    if (!p) return null;
    if (p.error) return { error: String(p.error), summary: [], players: [] };
    const t = p.totals || {};
    const players = Array.isArray(p.players) ? p.players : [];
    const summary = [
        ['Real Players Who Played', fmtInt(t.players), `${fmtInt(t.hands)} hands, ${fmtMinutes(t.minutes)} played in all`],
        ['Players Net Won / Lost (Chips)', fmtSigned(t.net), `Cash games ${fmtSigned(t.cash_net)}, tournaments ${fmtSigned(t.tournament_net)}; already after rake and BBJ`],
        ['Winning Players / Losing Players', t.won === undefined ? 'Unavailable' : `${fmtSigned(t.won)} / ${fmtSigned(-Number(t.lost))}`, 'Positive and negative player results shown separately'],
        ['Rake Paid - Cash Games', fmtNum(t.cash_rake), ''],
        ['Rake Paid - Tournaments', fmtNum(t.tournament_rake), ''],
        ['BBJ Rake Paid', t.bbj_rake === undefined ? 'Unavailable' : fmtNum(t.bbj_rake), 'Player contributions to the bad beat jackpot'],
        ['Rake Paid - Total', t.bbj_rake === undefined ? 'Unavailable' : fmtNum((Number(t.cash_rake) || 0) + (Number(t.tournament_rake) || 0) + Number(t.bbj_rake)), 'Cash games, tournaments and BBJ'],
        ['Chip Wallets At End Of Day', fmtNum(t.wallet_end), 'All of these players together'],
    ];
    if (p.result_basis) summary.push(['Result Calculation', 'Central Day', String(p.result_basis)]);
    if (Number(t.diamond_arena_net) || Number(t.diamond_arena_rake)) {
        summary.push(['Diamond Arena Won / Lost (Diamonds)', fmtSigned(t.diamond_arena_net), `Rake ${fmtNum(t.diamond_arena_rake)} diamonds, not in the chip totals`]);
    }
    return {
        error: null,
        summary,
        players: players.map((x) => ({
            name: x.username || 'Unknown',
            net: num(x.net) ?? 0,
            head: `${fmtMinutes(x.minutes)} played, ${fmtInt(x.hands)} hands`,
            rows: [
                ['Won / Lost', fmtSigned(x.net), `Cash games ${fmtSigned(x.cash_net)}, tournaments ${fmtSigned(x.tournament_net)}`],
                ['Rake Paid', x.bbj_rake === undefined ? 'Unavailable' : fmtNum((Number(x.cash_rake) || 0) + (Number(x.tournament_rake) || 0) + Number(x.bbj_rake)), `Cash games ${fmtNum(x.cash_rake)}, tournaments ${fmtNum(x.tournament_rake)}, BBJ ${x.bbj_rake === undefined ? 'unavailable' : fmtNum(x.bbj_rake)}`],
                ['Balances At End Of Day', `${fmtNum(x.wallet_end)} chips`, `${fmtInt(x.diamonds_end)} diamonds`],
                ...(Array.isArray(x.games) ? x.games : []).map((g) => [
                    gameLabel(g),
                    fmtSigned(g.net),
                    `${fmtInt(g.hands)} hands, ${fmtMinutes(g.minutes)}, rake ${fmtNum(g.rake)}`,
                ]),
            ],
            gamesFrom: 3,
        })),
    };
}

function playerPeriodCards(digest) {
    const period = digest.player_totals?.period;
    if (!period) return '';
    if (period.error) return listCard('Player Period Totals', [['Could Not Be Built', 'Unavailable', period.error]]);
    return [['week', 'Real Players - Last 7 Days'], ['month', 'Real Players - Month To Date']].map(([key, title]) => {
        const p = period[key];
        if (!p) return '';
        if (p.missing_days) return listCard(title, [['History Incomplete', 'Unavailable', `${fmtInt(p.missing_days)} missing days; partial totals are not shown.`]]);
        return listCard(title, [
            ['Period', `${p.from} To ${p.to}`, 'Central calendar days'],
            ['Real Players Who Played', fmtInt(p.players), `${fmtInt(p.hands)} hands, ${fmtMinutes(p.minutes)}`],
            ['Net Won / Lost (Chips)', fmtSigned(p.net), `Cash ${fmtSigned(p.cash_net)}, tournaments ${fmtSigned(p.tournament_net)}`],
            ['Rake Paid - Cash Games', fmtNum(p.cash_rake), ''],
            ['Rake Paid - Tournaments', fmtNum(p.tournament_rake), ''],
            ['BBJ Rake Paid', p.bbj_rake === undefined ? 'Unavailable' : fmtNum(p.bbj_rake), ''],
            ['Rake Paid - Total', p.bbj_rake === undefined ? 'Unavailable' : fmtNum(Number(p.cash_rake) + Number(p.tournament_rake) + Number(p.bbj_rake)), 'Includes BBJ'],
        ]);
    }).join('');
}

function signedColor(v) {
    const n = Number(String(v).replace(/,/g, ''));
    if (!Number.isFinite(n) || n === 0) return C.text;
    return n > 0 ? C.green : C.text;
}

function playerTotalsCard(digest, opts = {}) {
    const r = playerTotalsRows(digest);
    if (!r) return '';
    let html = cardOpen('Real Player Totals');
    if (r.error) {
        html += rowHtml('Player totals could not be built', '', r.error.slice(0, 200), true, false);
        return html + cardClose;
    }
    for (const [label, value, sub] of r.summary) html += rowHtml(label, `<span style="color:${label.includes('Won / Lost') ? signedColor(value) : C.text};">${esc(value)}</span>`, sub, false, false);
    if (!r.players.length) html += rowHtml('No real player played a hand or a tournament', '', '', false, true);
    if (opts.email) {
        for (const pl of r.players) html += rowHtml(pl.name, esc(fmtSigned(pl.net)), `${pl.head}; rake ${pl.rows[1][1]}; ${pl.rows[2][1]}`, false, false);
    }
    html += cardClose;
    for (const pl of opts.email ? [] : r.players) {
        html += `<tr><td style="padding:14px 0 6px 0;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;background:${C.row};border:1px solid ${C.line};border-radius:10px;border-collapse:separate;overflow:hidden;">`;
        html += `<tr><td style="padding:10px 14px;color:#ffffff;font-size:15px;font-weight:800;">${esc(pl.name)}<div style="color:${C.muted};font-size:11px;font-weight:400;margin-top:2px;">${esc(pl.head)}</div></td>`
            + `<td style="padding:10px 14px;text-align:right;white-space:nowrap;font-size:15px;font-weight:800;color:${signedColor(pl.net)};">${esc(fmtSigned(pl.net))}</td></tr>`;
        pl.rows.forEach(([label, value, sub], i) => {
            const isGame = i >= pl.gamesFrom;
            const shown = isGame || i === 0 ? `<span style="color:${signedColor(value)};">${esc(value)}</span>` : esc(value);
            html += rowHtml(isGame ? `- ${label}` : label, shown, sub, false, false);
        });
        html += '</table></td></tr>';
    }
    return html;
}

function playerTotalsText(digest) {
    const r = playerTotalsRows(digest);
    if (!r) return [];
    const lines = ['', 'REAL PLAYER TOTALS'];
    if (r.error) return [...lines, `Player totals could not be built: ${r.error.slice(0, 200)}`];
    for (const [label, value, sub] of r.summary) lines.push(`${label}: ${value}${sub ? `  (${sub})` : ''}`);
    for (const pl of r.players) {
        lines.push('');
        lines.push(`${pl.name}: ${fmtSigned(pl.net)}  (${pl.head})`);
        pl.rows.forEach(([label, value, sub], i) => lines.push(`  ${i >= pl.gamesFrom ? '- ' : ''}${label}: ${value}${sub ? `  (${sub})` : ''}`));
    }
    return lines;
}

function topListCard(title, arr, map) {
    if (!Array.isArray(arr) || !arr.length) return '';
    return listCard(title, arr.map((x) => [...map(x), '']));
}

function costsCard(costs) {
    const rows = [];
    for (const c of costs.items || []) rows.push([c.label, c.value === null ? 'Unavailable' : fmtUsd(c.value), c.note || '']);
    return listCard('Provider Spend (Yesterday)', rows);
}

function freshnessCard(digest) {
    const f = get(digest, 'metrics.freshness') || {};
    const rows = Object.entries(f).map(([k, v]) => {
        const ts = v ? new Date(v) : null;
        const label = ts ? ts.toLocaleString('en-US', { timeZone: 'America/Chicago', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Never';
        return [k.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()), label, ''];
    });
    return listCard('Data Freshness (Newest Row When The Snapshot Ran)', rows);
}

export function academyReminderRows(digest) {
    const ar = digest?.academyReminder;
    if (!ar || typeof ar !== 'object') return [];
    const rows = [];
    const streakDays = Number(ar.streakDays || 0);
    const streakAtRiskCount = Number(ar.streakAtRiskCount || 0);
    const dueReviewCount = Number(ar.dueReviewCount || 0);
    const dueLearnerCount = Number(ar.dueLearnerCount || 0);

    if (streakDays > 0) {
        rows.push([
            'Streak At Risk',
            `${fmtInt(streakDays)} Day${streakDays === 1 ? '' : 's'}`,
            'Complete 1 quick lesson or lab today to keep your Poker Academy streak alive',
        ]);
    } else if (streakAtRiskCount > 0) {
        rows.push([
            'Streaks At Risk',
            `${fmtInt(streakAtRiskCount)} Learner${streakAtRiskCount === 1 ? '' : 's'}`,
            'Active Poker Academy streaks last updated yesterday',
        ]);
    }

    if (dueReviewCount > 0) {
        rows.push([
            'Due Mistake Vault Cards',
            `${fmtInt(dueReviewCount)} Card${dueReviewCount === 1 ? '' : 's'}`,
            dueLearnerCount > 0
                ? `${fmtInt(dueLearnerCount)} learner${dueLearnerCount === 1 ? '' : 's'} with spaced-repetition reviews due`
                : 'Ready for a 2-minute spaced-repetition warmup',
        ]);
    }

    return rows;
}

function academyReminderCard(digest) {
    const rows = academyReminderRows(digest);
    if (!rows.length) return '';
    const href = typeof digest?.academyReminder?.href === 'string' && digest.academyReminder.href.startsWith('/')
        ? `https://smarter.poker${digest.academyReminder.href}`
        : 'https://smarter.poker/hub/training/academy';
    let html = cardOpen('Poker Academy Reminder');
    html += rows.map((r) => rowHtml(r[0], esc(r[1]), r[2], false, false)).join('');
    html += `<tr><td colspan="2" style="padding:10px 14px;border-top:1px solid ${C.line};font-size:13px;"><a href="${esc(href)}" style="color:${C.teal};font-weight:700;text-decoration:none;">Open Poker Academy (/hub/training/academy)</a></td></tr>`;
    return html + cardClose;
}

export function buildText(digest, opts = {}) {
    const lines = [];
    lines.push('SMARTER.POKER - DAILY OPERATIONS DIGEST');
    lines.push(`${digest.day_label || digest.day} (Central)`);
    if (opts.viewUrl) lines.push(`View online: ${opts.viewUrl}`);
    lines.push('');
    if (opts.aiSummary) {
        lines.push(opts.aiSummary);
        lines.push('');
    }
    const items = digest.attention || [];
    lines.push(items.length ? `NEEDS YOUR ATTENTION (${items.length})` : 'Nothing needs your attention.');
    const openItems = items.filter((it) => it.status !== 'fixed');
    const fixedItems = items.filter((it) => it.status === 'fixed');
    const pushItemLines = (list) => {
        for (const it of list) {
            lines.push(`- ${shortTitle(it.title)} [${attentionStatusLabel(it)}]${it.resolution ? ` - ${cleanClip(it.resolution, 200)}` : ''}`);
            for (const line of alertFixLines(it)) lines.push(`    ${line}`);
        }
    };
    if (openItems.length && fixedItems.length) {
        lines.push(`Still Open (${openItems.length}):`);
        pushItemLines(openItems);
        lines.push(`Resolved / Verified (${fixedItems.length}):`);
        pushItemLines(fixedItems);
    } else if (!openItems.length && fixedItems.length) {
        lines.push(`Resolved / Verified (${fixedItems.length}):`);
        pushItemLines(fixedItems);
    } else {
        pushItemLines(openItems);
    }
    const periods = updatePeriodTitles(digest);
    lines.push('', periods.day.toUpperCase());
    for (const [label, value, sub] of dailyUpdateRows(digest, { email: true })) lines.push(`${label}: ${value}${sub ? `  (${sub})` : ''}`);
    lines.push('', periods.week.toUpperCase());
    for (const [label, value, sub] of weeklyUpdateRows(digest)) lines.push(`${label}: ${value}${sub ? `  (${sub})` : ''}`);
    lines.push('', periods.month.toUpperCase());
    for (const [label, value, sub] of monthlyUpdateRows(digest)) lines.push(`${label}: ${value}${sub ? `  (${sub})` : ''}`);
    const ops = opsHealthRows(digest);
    if (ops.length) {
        lines.push('', 'RAKEBACK, INVOICES AND ENGINE HEALTH');
        for (const [label, value, sub] of ops) lines.push(`${label}: ${value}${sub ? `  (${sub})` : ''}`);
    }
    lines.push(...playerTotalsText(digest));
    for (const [title, rows] of [...triviaRows(digest), ...spinsSpendRows(digest)]) {
        lines.push('', title.toUpperCase());
        for (const [label, value, sub] of rows) lines.push(`${label}: ${value}${sub ? ` (${sub})` : ''}`);
    }
    for (const key of ['week', 'month']) {
        const p = digest.player_totals?.period?.[key];
        if (!p) continue;
        lines.push('', key === 'week' ? 'REAL PLAYERS - LAST 7 DAYS' : 'REAL PLAYERS - MONTH TO DATE');
        if (p.missing_days) lines.push(`Unavailable: ${fmtInt(p.missing_days)} missing days; partial totals are not shown.`);
        else lines.push(`${p.from} To ${p.to}: ${fmtInt(p.players)} players, net ${fmtSigned(p.net)}, cash rake ${fmtNum(p.cash_rake)}, tournament rake ${fmtNum(p.tournament_rake)}, BBJ ${p.bbj_rake === undefined ? 'unavailable' : fmtNum(p.bbj_rake)}`);
    }
    const funding = freeBuyFundingRows(digest);
    if (funding.length) {
        lines.push('', 'FREE BUY AND GUARANTEE FUNDING');
        for (const [label, value, sub] of funding) lines.push(`${label}: ${value}${sub ? `  (${sub})` : ''}`);
    }
    const tourRows = tourSourceRows(digest);
    if (tourRows.length) {
        lines.push('', 'TOUR SCHEDULE SOURCES');
        for (const [label, value, sub] of tourRows) lines.push(`${label}: ${value}${sub ? `  (${sub})` : ''}`);
    }
    const refusalRows = limiterRefusalRows(digest);
    if (refusalRows.length) {
        lines.push('', 'REQUESTS REFUSED FOR VOLUME');
        for (const [label, value, sub] of refusalRows) lines.push(`${label}: ${value}${sub ? `  (${sub})` : ''}`);
    }
    const homeRows = homeGamesRows(digest);
    if (homeRows.length) {
        lines.push('', 'HOME GAMES');
        for (const [label, value, sub] of homeRows) lines.push(`${label}: ${value}${sub ? `  (${sub})` : ''}`);
    }
    const hostRows = homeGameHostRows(digest);
    if (hostRows.length) {
        lines.push('', 'HOME GAME HOSTS');
        for (const [label, value, sub] of hostRows) lines.push(`${label}: ${value}  (${sub})`);
    }
    const week = weekRows(digest);
    if (week.length) {
        lines.push('', 'POKER NEAR ME THIS WEEK');
        for (const [label, value, sub] of week) lines.push(`${label}: ${value}  (${sub})`);
    }
    const stuck = hubStuckRows(digest);
    if (stuck.length) {
        lines.push('', 'WHERE PLAYERS GOT STUCK THIS WEEK');
        for (const [label, value, sub] of stuck) lines.push(`${label}: ${value}${sub ? `  (${sub})` : ''}`);
    }
    const growthRows = searchGrowthRows(digest);
    if (growthRows.length) {
        lines.push('', 'SEARCH GROWTH, LAST 30 DAYS');
        for (const [label, value, sub] of growthRows) lines.push(`${label}: ${value}${sub ? `  (${sub})` : ''}`);
    }
    const leadEngineRows = growthLeadEngineRows(digest);
    if (leadEngineRows.length) {
        lines.push('', 'GROWTH LEAD ENGINE AND PRE-SEASON QUEUE');
        for (const [label, value, sub] of leadEngineRows) lines.push(`${label}: ${value}${sub ? `  (${sub})` : ''}`);
        lines.push('Growth Leads CRM: https://smarter.poker/admin/growth-leads');
    }
    const autoInferredRows = autoInferredMappingsRows(digest);
    if (autoInferredRows.length) {
        const days = Number(digest?.meta_auto_inferred_mappings?.window_days) || 7;
        lines.push('', `META AD MAPPINGS AWAITING REVIEW (${fmtInt(days)}D)`);
        for (const [label, value, sub] of autoInferredRows) lines.push(`${label}: ${value}${sub ? `  (${sub})` : ''}`);
    }
    const roster = horseRosterRows(digest);
    if (roster.length) {
        lines.push('');
        lines.push('HORSE ROSTER');
        for (const [label, value, sub] of roster) lines.push(`${label}: ${value}${sub ? `  (${sub})` : ''}`);
    }
    for (const def of SECTION_DEFS) {
        lines.push('');
        lines.push(def.title.toUpperCase());
        for (const r of sectionRows(def, digest)) lines.push(`${r.label}: ${r.value}${r.sub ? `  (${r.sub})` : ''}`);
        for (const b of def.breakdowns || []) {
            const rawBreakdown = get(digest.metrics, b.path);
            if (b.skipIfEmpty && !hasBreakdownEntries(rawBreakdown)) continue;
            lines.push(`${b.label}: ${breakdownText(rawBreakdown)}`);
        }
        if (def.title === 'Platform Health') {
            const cut = engineCutoverRow(digest);
            if (cut) lines.push(`${cut[0]}: ${cut[1]}  (${cut[2]})`);
            const felt = feltLatencyRows(digest);
            if (felt.length) {
                lines.push('', 'PLAYER-FELT LATENCY (LAST ACTION TO NEXT DEAL)');
                for (const [label, value, sub] of felt) lines.push(`${label}: ${value}  (${sub})`);
            }
            const cost = costWatchRows(digest);
            if (cost.length) {
                lines.push('', 'COST WATCH');
                for (const [label, value, sub] of cost) lines.push(`${label}: ${value}${sub ? `  (${sub})` : ''}`);
            }
        }
        if (def.title === 'Growth') {
            for (const block of [signupsRows(digest), welcomeBackRows(digest), agentScoreboardRows(digest)]) {
                if (!block.rows.length) continue;
                lines.push('', block.title.toUpperCase());
                for (const [label, value, sub] of block.rows) lines.push(`${label}: ${value}${sub ? `  (${sub})` : ''}`);
            }
        }
    }
    const academyRows = academyReminderRows(digest);
    if (academyRows.length) {
        const academyHref = typeof digest?.academyReminder?.href === 'string' && digest.academyReminder.href.startsWith('/')
            ? `https://smarter.poker${digest.academyReminder.href}`
            : 'https://smarter.poker/hub/training/academy';
        lines.push('', 'POKER ACADEMY REMINDER');
        for (const [label, value, sub] of academyRows) lines.push(`${label}: ${value}${sub ? `  (${sub})` : ''}`);
        lines.push(`Open Poker Academy: ${academyHref}`);
    }
    lines.push('');
    lines.push(`Admin dashboard: ${opts.dashboardUrl || 'https://smarter.poker/admin'}`);
    return lines.join('\n');
}

/** Every number a reader could see in the email, normalised, for the AI guard. */
export function allowedNumbers(digest, extra = []) {
    const set = new Set();
    const add = (v) => {
        const n = Number(v);
        if (!Number.isFinite(n)) return;
        for (const x of [n, Math.round(n), Math.round(n * 10) / 10, Math.round(n * 100) / 100, Math.abs(n), Math.round(Math.abs(n))]) set.add(String(x));
    };
    const walk = (o) => {
        if (o === null || o === undefined) return;
        if (typeof o === 'number' || (typeof o === 'string' && /^-?\d+(\.\d+)?$/.test(o))) return add(o);
        if (Array.isArray(o)) return o.forEach(walk);
        if (typeof o === 'object') Object.values(o).forEach(walk);
    };
    walk(digest);
    for (const def of SECTION_DEFS) for (const r of def.rows) {
        if (r.series) {
            const avg = priorAverage(digest, r.series);
            if (avg !== null) add(avg);
        }
    }
    extra.forEach(add);
    // counts the email states (attention items, status buckets) and the 7 of "7 day"
    add((digest.attention || []).length);
    add(7); add(24); add(30); add(35); add(50); add(5000); add(1);
    return set;
}

export { SECTION_DEFS, C as COLORS };

/**
 * Trivia (Dan 2026-12-06): the evening's Nightly, every real player's run,
 * what the no-show safety net did, how reminders reached players, 1v1 and the
 * Trivia treasury. One card; each label sits beside its number.
 */
export function triviaRows(digest) {
    const r = digest.trivia;
    if (!r) return [];
    if (r.error) return [['Trivia', [['Report Unavailable', 'Unavailable', String(r.error)]]]];
    const rows = [];
    const n = r.nightly;
    if (n) {
        rows.push(['Nightly', `${fmtInt(n.real_players)} Real Players, ${fmtInt(n.horses)} Horses`,
            `${n.state === 'settled' ? 'Settled' : String(n.state || 'Unknown')}; ${fmtInt(n.rounds_played)} of ${fmtInt(n.total_rounds)} rounds; ${fmtInt(n.entry_fee)} Diamond entry`]);
        rows.push(['Diamonds Paid Out', `${fmtNum(n.diamonds_paid_out)} Diamonds`,
            `${fmtNum(n.paid_to_real_players)} to real players; ${n.champion_kind === 'human' ? 'champion was a real player' : n.champion_kind === 'horse' ? 'champion was a horse' : 'no champion'}`]);
        for (const p of Array.isArray(r.real_players) ? r.real_players : []) {
            const how = p.no_show ? 'No-show' : `Out in Round ${fmtInt(p.out_in_round ?? p.rounds_played)}`;
            rows.push([`Player: ${p.name}`, `Rank ${fmtInt(p.final_rank)}, ${fmtNum(p.payout)} Diamonds`,
                `${how}; ${p.seat_ticket === true ? 'Daily seat ticket entry' : p.funding === 'promo_treasury' ? 'free first entry' : `${fmtInt(p.entry_fee)} Diamond entry`}`]);
        }
        const rem = r.reminders || {};
        rows.push(['Reminders', `${fmtInt(rem.push_sent)} Device Pushes, ${fmtInt(rem.emails_sent)} Emails`,
            `${fmtInt(rem.push_no_device)} entrants had no device for the push${Number(rem.emails_failed) ? `; ${fmtInt(rem.emails_failed)} emails failed` : ''}${Number(rem.emails_pending) ? `; ${fmtInt(rem.emails_pending)} emails never finished` : ''}`]);
        for (const x of Array.isArray(r.no_shows) ? r.no_shows : []) {
            rows.push([`No-Show: ${x.name}`, Number(x.amount) ? `${fmtNum(x.amount)} Diamonds Returned` : 'Nothing Returned',
                x.cause === 'system' ? 'Platform-caused: they tried to open the round' : `Absent; ${String(x.action).replace(/_/g, ' ')}`]);
        }
    } else {
        rows.push(['Nightly', 'None Scheduled', 'No public Nightly ran on this Central day']);
    }
    // The 1:00 PM Matinee (second daily start, live 2026-12-06).
    const m = r.matinee;
    if (m) {
        rows.push(['Matinee (1 PM)', `${fmtInt(m.real_players)} Real Players, ${fmtInt(m.horses)} Horses`,
            `${m.state === 'settled' ? 'Settled' : String(m.state || 'Unknown')}; ${fmtNum(m.diamonds_paid_out)} Diamonds paid out, ${fmtNum(m.paid_to_real_players)} to real players; ${m.champion_kind === 'human' ? 'champion was a real player' : m.champion_kind === 'horse' ? 'champion was a horse' : 'no champion'}`]);
    }
    const pvp = r.pvp || {};
    rows.push(['1v1 Matches', `${fmtInt(pvp.matches)} Played`, `${fmtInt(pvp.completed)} completed; ${fmtNum(pvp.stakes_total)} Diamonds staked`]);
    rows.push(['Questions Reported', `${fmtInt(r.reports_today ?? 0)} Today, ${fmtInt(r.open_reports ?? 0)} Awaiting Review`,
        'One valid report takes a question out of play until it is reviewed']);
    rows.push(['Trivia Treasury', `${fmtNum(r.treasury)} Diamonds`, 'Topped up by the Mint when under 60,000']);
    return [['Trivia', rows]];
}

export function spinsSpendRows(digest, opts = {}) {
    const r = digest.spins_spend;
    if (!r) return [];
    if (r.error) return [['Diamond Spins And Spend', [['Report Unavailable', 'Unavailable', String(r.error)]]]];
    const diamondRows = [], chipRows = [];
    for (const [key, name] of [['humans', 'Humans'], ['horses', 'Horses'], ['unknown', 'Unknown'], ['total', 'Total']]) {
        const x = r.spins?.[key] || {};
        if (key === 'unknown' && !x.spins) continue;
        diamondRows.push(
            [`${name} - Diamonds Collected`, `${fmtNum(x.diamonds_collected ?? 0)} Diamonds`, ''],
            [`${name} - Diamond Prizes Paid`, `${fmtNum(x.diamonds_paid ?? 0)} Diamonds`, ''],
            [`${name} - Collected Less Diamond Prizes`, `${fmtNum(Number(x.diamonds_collected ?? 0) - Number(x.diamonds_paid ?? 0))} Diamonds`, 'Before platform burn, inventory costs and separate Chip payouts'],
        );
        chipRows.push(
            [`${name} - Direct Spin Payouts`, `${fmtNum(x.direct_chips_paid ?? 0)} Chips`, ''],
            [`${name} - Bonus Game Payouts`, `${fmtNum(x.bonus_chips_paid ?? 0)} Chips`, ''],
            [`${name} - Total Chips Paid`, `${fmtNum(x.chips_paid ?? 0)} Chips`, `${fmtInt(x.spins ?? 0)} spins${Number(x.pending_awards) ? `; ${fmtInt(x.pending_awards)} unsettled awards` : ''}`],
        );
    }
    diamondRows.push(['Reporting Basis', 'Diamonds And Chips Kept Separate', 'Spins started during this Central day, including their linked bonus games and picked Diamond prizes. Diamond amounts above are before platform burn and inventory costs.']);
    const spend = Array.isArray(r.spend) ? r.spend : [];
    const paid = spend.filter(x => x.to_type === 'player_wallet');
    const leaderboard = paid.filter(x => x.category === 'leaderboard_payout');
    const promo = paid.filter(x => x.category !== 'leaderboard_payout');
    let internal = spend.filter(x => x.to_type !== 'player_wallet');
    if (opts.email) {
        const grouped = new Map();
        for (const x of internal) {
            const key = `${x.category}:${x.from_type}:${x.to_type}`;
            const prior = grouped.get(key);
            if (prior) { prior.amount += Number(x.amount); prior.transactions += Number(x.transactions); }
            else grouped.set(key, { ...x, recipient: x.to_type === 'union_wallet' ? x.recipient : x.to_type.replace(/_/g, ' '), amount: Number(x.amount), transactions: Number(x.transactions) });
        }
        internal = [...grouped.values()];
    }
    const detail = x => [`${x.recipient} (${x.recipient_kind})`, `${fmtNum(x.amount)} Chips`, `${x.category}; ${x.from_type} to ${x.to_type}; ${fmtInt(x.transactions)} transactions`];
    const payouts = (items) => [['Total Paid', `${fmtNum(items.reduce((sum, x) => sum + Number(x.amount), 0))} Chips`, 'Actual player-wallet payments for this Central day'], ...items.map(detail)];
    return [['Diamond Spins - Diamonds', diamondRows],
        ['Diamond Spins - Chips', chipRows],
        ['Promo Player Payouts - Chips', payouts(promo)],
        ['Leaderboard Player Payouts - Chips', payouts(leaderboard)],
        ['Internal Funding Movements - Chips', internal.length ? internal.map(detail) : [['Internal Movements', '0 Chips', '']]]];
}
