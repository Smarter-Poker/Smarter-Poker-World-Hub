/**
 * CLUB INVITE PROMO & COPY SCOPING (2026-12-19)
 * ═══════════════════════════════════════════════════════════════════════════
 * Root cause prevented:
 *   Previously /auth/signup rendered tournament-ticket wording for EVERY club
 *   invite. Unrelated private clubs using /i/<code> do not necessarily run
 *   Kings Club's tournament ticket promotion, so promising a ticket on every
 *   club invite would misrepresent other clubs.
 *
 * This module scopes tournament-ticket copy explicitly to Kings Club (club_id
 * 25450 / "KINGS CLUB") while giving every other club accurate, branded invite
 * copy with its own name, logo, host identity, and measured club figures.
 *
 * All UI copy here follows Dan's Title Case rule and contains zero em dashes.
 */

export const KINGS_CLUB_NUMBER = '25450';

export function isKingsClubInvite(referral) {
  if (!referral || referral.kind !== 'club') return false;
  if (String(referral.clubNumber || '').trim() === KINGS_CLUB_NUMBER) return true;
  return /^kings\s+club$/i.test(String(referral.clubName || '').trim());
}

export function formatClubHostIdentity(referral) {
  const clubDisplayName = String(referral?.clubName || 'Smarter.Poker Club').trim() || 'Smarter.Poker Club';
  const rawName = typeof referral?.inviterName === 'string' ? referral.inviterName.trim() : '';
  const rawAlias = typeof referral?.alias === 'string' ? referral.alias.trim() : '';
  const hostDisplayName = rawName && rawAlias && rawName.toLowerCase() !== rawAlias.toLowerCase()
    ? `${rawName} (${rawAlias})`
    : (rawName || rawAlias || 'Your Host');
  const hostShortName = (rawName || rawAlias || 'Your Host').split(/\s+/)[0] || 'Your Host';
  const hostInitials = (rawName || rawAlias || 'H')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word[0].toUpperCase())
    .join('') || 'H';
  return { clubDisplayName, hostDisplayName, hostShortName, hostInitials };
}

export function resolveClubInvitePromo(referral) {
  const { clubDisplayName, hostDisplayName, hostShortName, hostInitials } = formatClubHostIdentity(referral);
  const hasTicketPromo = isKingsClubInvite(referral);
  const figureLines = Array.isArray(referral?.figureLines)
    ? referral.figureLines.filter((line) => typeof line === 'string' && line.trim()).slice(0, 3)
    : [];

  const step1Promise = hasTicketPromo
    ? `Finish Your Free Smarter.Poker Account Below To Claim Your Tournament Ticket And Join ${clubDisplayName}.`
    : `Finish Your Free Smarter.Poker Account Below To Join ${clubDisplayName} With ${hostDisplayName}.`;

  const step1Subline = hasTicketPromo
    ? `Step 1: Create Your Free Account · Step 2: Pick Your Poker Alias To Join ${clubDisplayName} And Get Your Username For Your Ticket.`
    : `Step 1: Create Your Free Account · Step 2: Pick Your Poker Alias And Join ${clubDisplayName}.`;

  const step2Subline = hasTicketPromo
    ? `Step 2: Pick Your Poker Alias Below To Finish Joining ${clubDisplayName}, Then Send Your Username To ${hostDisplayName} For Your Ticket.`
    : `Step 2: Pick Your Poker Alias Below To Finish Setting Up Your Account And Enter ${clubDisplayName}.`;

  const completionTicketLine = hasTicketPromo
    ? `Send This Username To Your Host (${hostDisplayName}) For Your Tournament Ticket.`
    : `Share This Username With ${hostDisplayName} Or Tap Below To Enter ${clubDisplayName}.`;

  const smsBody = (alias) => (
    hasTicketPromo
      ? `Hey ${hostShortName}, my Smarter.Poker username is ${alias} - ready for my ${clubDisplayName} tournament ticket!`
      : `Hey ${hostShortName}, I just joined ${clubDisplayName} on Smarter.Poker - my username is ${alias}!`
  );

  return {
    hasTicketPromo,
    clubDisplayName,
    hostDisplayName,
    hostShortName,
    hostInitials,
    figureLines,
    trustLine: 'Free Account · No Card Needed · 18+ · No Real-Money Gambling',
    step1Promise,
    step1Subline,
    step2Subline,
    completionTicketLine,
    smsBody,
  };
}
