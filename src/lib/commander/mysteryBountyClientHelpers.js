/**
 * Client-Safe Mystery-Bounty Helpers & Express Pay Constants (P4-26).
 *
 * Pure browser-safe JavaScript (zero `node:crypto` or server-only imports)
 * so page components and UI modals can classify Mystery Bounty tournaments
 * and normalize revealed bounty pulls without pulling Node built-ins into
 * client webpack bundles.
 */
export const EXPRESS_PAY_TOKEN_PREFIX = 'EXPR1';
export const EXPRESS_PAY_HOLD_TTL_MS = 30 * 60 * 1000;

function sanitizeBountyText(val) {
  return String(val ?? '')
    .replace(/[\u2010\u2011\u2012\u2013\u2014\u2015]/g, '-')
    .replace(/\p{Extended_Pictographic}/gu, '')
    .trim();
}

export function isMysteryBountyTournament(tourn) {
  if (!tourn || typeof tourn !== 'object') return false;
  if (tourn.is_mystery_bounty === true || tourn.has_mystery_bounty === true) return true;
  const typeStr = String(tourn.tournament_type || tourn.bounty_type || tourn.format || '').toLowerCase();
  if (typeStr.includes('mystery')) return true;
  const nameStr = String(tourn.name || '').toLowerCase();
  if (nameStr.includes('mystery bounty') || nameStr.includes('mystery-bounty')) return true;
  if (Number(tourn.mystery_bounty_pool ?? tourn.mystery_bounty_top_prize ?? 0) > 0) return true;
  if (Array.isArray(tourn.mystery_bounty_reveals) && tourn.mystery_bounty_reveals.length > 0) return true;
  if (Array.isArray(tourn.mystery_reveals) && tourn.mystery_reveals.length > 0) return true;
  return false;
}

export function normalizeMysteryBountyReveals(tournaments = [], snapshotReveals = []) {
  const reveals = [];
  const seenIds = new Set();

  const pushReveal = (raw, fallbackTournament = null, idx = 0) => {
    if (!raw || typeof raw !== 'object') return;
    const id = String(
      raw.id
      || raw.envelope_id
      || `${fallbackTournament?.id || 'mb'}-${raw.envelope_number || idx}`
    );
    if (seenIds.has(id)) return;
    seenIds.add(id);

    const amountDollars = raw.amount_cents != null && Number.isFinite(Number(raw.amount_cents))
      ? Number(raw.amount_cents) / 100
      : (Number(raw.prize_amount ?? raw.bounty_amount ?? raw.amount ?? 0) || 0);

    const tierRaw = String(raw.tier || raw.envelope_tier || '').toLowerCase();
    const isTopEnvelope = Boolean(
      raw.is_top_prize
      || raw.is_grand_bounty
      || tierRaw === 'top'
      || tierRaw === 'grand'
      || tierRaw === 'jackpot'
    );

    reveals.push({
      id,
      tournament_id: String(raw.tournament_id || fallbackTournament?.id || ''),
      tournament_name: sanitizeBountyText(
        raw.tournament_name || fallbackTournament?.name || 'Mystery Bounty Event'
      ),
      player_name: sanitizeBountyText(
        raw.player_name || raw.winner_name || raw.drawn_by || 'Verified Finalist'
      ),
      envelope_label: sanitizeBountyText(
        raw.envelope_label
        || (raw.envelope_number != null ? `Envelope #${raw.envelope_number}` : '')
        || (isTopEnvelope ? 'Top Mystery Envelope' : 'Mystery Envelope')
      ),
      amount_dollars: Math.max(0, amountDollars),
      is_top_envelope: isTopEnvelope,
      revealed_at: raw.revealed_at || raw.drawn_at || raw.created_at || null,
    });
  };

  if (Array.isArray(snapshotReveals)) {
    snapshotReveals.forEach((r, idx) => pushReveal(r, null, idx));
  }

  for (const t of Array.isArray(tournaments) ? tournaments : []) {
    const list = Array.isArray(t?.mystery_bounty_reveals)
      ? t.mystery_bounty_reveals
      : Array.isArray(t?.mystery_reveals)
        ? t.mystery_reveals
        : [];
    list.forEach((r, idx) => pushReveal(r, t, idx));
  }

  return reveals.sort((a, b) => {
    const ta = a.revealed_at ? Date.parse(a.revealed_at) : 0;
    const tb = b.revealed_at ? Date.parse(b.revealed_at) : 0;
    if (Number.isFinite(tb) && Number.isFinite(ta) && tb !== ta) return tb - ta;
    return b.amount_dollars - a.amount_dollars;
  });
}
