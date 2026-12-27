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
 * 2026-12-22: ticket wording is further scoped to links that actually lead to
 * a ticket. An offer-less KINGS CLUB link promised "Your Tournament Ticket" to
 * every signup, whoever sent it. Only the club host hands those out, so a
 * player invited by an ordinary member (J3TheGoat inviting Ciara223) was told
 * to text the member for a ticket nobody would issue. Now the wording shows
 * only for an automatic ad offer or the host's own link.
 *
 * All UI copy here follows Dan's Title Case rule and contains zero em dashes.
 */

import {
  normalizeKingsClubAdOffer,
  resolveKingsClubAdCreativeHook,
} from './acquisition/kingsClubAdOffers.mjs';
import { simplifyInviteFigureLines } from './clubInvite.js';

export const KINGS_CLUB_NUMBER = '25450';
/** The KINGS CLUB host (KingFish), the only inviter who issues tickets by hand. */
export const KINGS_CLUB_HOST_PLAYER_NUMBER = '1';

export function isKingsClubHostInvite(referral) {
  return isKingsClubInvite(referral)
    && String(referral?.playerNumber ?? '').trim() === KINGS_CLUB_HOST_PLAYER_NUMBER;
}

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

export function resolveClubInvitePromo(referral, { utmContent = '', utmCampaign = '' } = {}) {
  const { clubDisplayName, hostDisplayName, hostShortName, hostInitials } = formatClubHostIdentity(referral);
  const rawAdOffer = isKingsClubInvite(referral) ? normalizeKingsClubAdOffer(referral?.adOffer) : null;
  const creativeHook = isKingsClubInvite(referral)
    ? resolveKingsClubAdCreativeHook({
        adId: referral?.adId || '',
        utmContent,
        utmCampaign,
        adOffer: rawAdOffer,
      })
    : null;
  const adOffer = rawAdOffer || creativeHook?.offerType || null;
  // A ticket is promised only where one is delivered: an automatic ad offer,
  // or the host's own link (he issues it by hand).
  const hasTicketPromo = Boolean(adOffer) || isKingsClubHostInvite(referral);
  const figureLines = simplifyInviteFigureLines(referral?.figureLines).slice(0, 3);

  let step1Promise;
  let step1Subline;
  let step2Subline;
  let completionTicketLine;
  let offerBadge = null;

  if (adOffer === 'chips25') {
    offerBadge = creativeHook?.badgeLabel || 'Auto-Drop: 25 Free Bankroll Builder Chips';
    step1Promise = creativeHook?.step1Promise || `Finish Your Free Smarter.Poker Account And Verify Your Phone & Email To Automatically Receive 25 Free Bankroll Builder Chips In ${clubDisplayName}.`;
    step1Subline = `Step 1: Create Your Free Account · Step 2: Pick Your Poker Alias & Avatar To Join ${clubDisplayName} · Verify Phone & Email For Instant 25 Free Chips.`;
    step2Subline = `Step 2: Pick Your Poker Alias & Avatar Below To Join ${clubDisplayName}, Then Verify Your Phone & Email To Auto-Receive Your 25 Free Chips.`;
    completionTicketLine = `Verify Your Phone & Email Next And Your 25 Free Bankroll Builder Chips Will Drop Automatically Into Your ${clubDisplayName} Wallet.`;
  } else if (adOffer === 'ticket35') {
    offerBadge = creativeHook?.badgeLabel || 'Auto-Drop: 35 Free Tournament Ticket (30 Days)';
    step1Promise = creativeHook?.step1Promise || `Finish Your Free Smarter.Poker Account And Verify Your Phone & Email To Automatically Receive Your 35 Free Tournament Ticket In ${clubDisplayName}.`;
    step1Subline = `Step 1: Create Your Free Account · Step 2: Pick Your Poker Alias & Avatar To Join ${clubDisplayName} · Verify Phone & Email For Your Instant 35 Ticket.`;
    step2Subline = `Step 2: Pick Your Poker Alias & Avatar Below To Join ${clubDisplayName}, Then Verify Your Phone & Email To Auto-Receive Your 35 Tournament Ticket (Valid 30 Days).`;
    completionTicketLine = `Verify Your Phone & Email Next And Your 35 Free Tournament Ticket (Valid 30 Days) Will Drop Automatically Into Your ${clubDisplayName} Cashier.`;
  } else if (hasTicketPromo) {
    step1Promise = `Finish Your Free Smarter.Poker Account Below To Claim Your Tournament Ticket And Join ${clubDisplayName}.`;
    step1Subline = `Step 1: Create Your Free Account · Step 2: Pick Your Poker Alias To Join ${clubDisplayName} And Get Your Username For Your Ticket.`;
    step2Subline = `Step 2: Pick Your Poker Alias Below To Finish Joining ${clubDisplayName}, Then Send Your Username To ${hostDisplayName} For Your Ticket.`;
    completionTicketLine = `Send This Username To Your Host (${hostDisplayName}) For Your Tournament Ticket.`;
  } else {
    step1Promise = `Finish Your Free Smarter.Poker Account Below To Join ${clubDisplayName} With ${hostDisplayName}.`;
    step1Subline = `Step 1: Create Your Free Account · Step 2: Pick Your Poker Alias And Join ${clubDisplayName}.`;
    step2Subline = `Step 2: Pick Your Poker Alias Below To Finish Setting Up Your Account And Enter ${clubDisplayName}.`;
    completionTicketLine = `Share This Username With ${hostDisplayName} Or Tap Below To Enter ${clubDisplayName}.`;
  }

  const smsBody = (alias) => (
    adOffer === 'chips25'
      ? `Hey ${hostShortName}, my Smarter.Poker username is ${alias} - just joined ${clubDisplayName} for the 25 chip Bankroll Builder!`
      : adOffer === 'ticket35'
        ? `Hey ${hostShortName}, my Smarter.Poker username is ${alias} - just joined ${clubDisplayName} for the 35 tournament ticket!`
        : hasTicketPromo
          ? `Hey ${hostShortName}, my Smarter.Poker username is ${alias} - ready for my ${clubDisplayName} tournament ticket!`
          : `Hey ${hostShortName}, I just joined ${clubDisplayName} on Smarter.Poker - my username is ${alias}!`
  );

  return {
    hasTicketPromo,
    adOffer,
    offerBadge,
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
