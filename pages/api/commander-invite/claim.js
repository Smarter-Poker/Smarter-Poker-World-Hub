/**
 * Club Commander Member Invite Claim
 *
 * POST /api/commander-invite/claim
 * Headers: Authorization: Bearer <access_token>
 * Body: { token: string }
 *
 * Authenticates the caller via Supabase JWT, atomically claims the invite,
 * links commander_members.user_id when unlinked and unique for the venue,
 * auto-follows the club across commander_venue_followers, page_followers,
 * poker_near_me_favorites, and linked social_page_followers, and backfills
 * profiles.birth_year / profiles.birthday only when currently null.
 */
import crypto from 'node:crypto';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';
import { requireMfaIfEnrolled } from '../../../src/lib/mfaGate';

const TOKEN_RE = /^[A-Za-z0-9_-]{24,128}$/;
const DOB_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const RESTRICTED_MEMBER_STATUSES = new Set(['banned', 'suspended', 'self_excluded']);
const SELF_EXCLUSION_TAG_RE = /\[SELF_EXCLUSION(?::([^\]]*))?\]/gi;
const ISO_TIMESTAMP_RE = /(\d{4}-\d{2}-\d{2}T[0-9:.]+(?:Z|[+-]\d{2}:?\d{2})?)/i;
const ISO_DATE_RE = /(\d{4}-\d{2}-\d{2})/;
const SOCIAL_PAGE_SELECT = 'id, slug, page_type, is_public, linked_entity_type, linked_entity_id';

function hasActiveSelfExclusionNote(notes, nowMs = Date.now()) {
  if (typeof notes !== 'string' || !notes) return false;
  SELF_EXCLUSION_TAG_RE.lastIndex = 0;
  let match;
  while ((match = SELF_EXCLUSION_TAG_RE.exec(notes)) !== null) {
    const raw = String(match[1] || '').trim();
    if (!raw || /permanent|indefinite|active|lifetime/i.test(raw)) {
      return true;
    }
    const tsMatch = ISO_TIMESTAMP_RE.exec(raw);
    if (tsMatch) {
      const tsMs = Date.parse(tsMatch[1]);
      if (!Number.isFinite(tsMs) || tsMs > nowMs) return true;
      continue;
    }
    const dateMatch = ISO_DATE_RE.exec(raw);
    if (dateMatch) {
      const endOfDayMs = Date.parse(`${dateMatch[1]}T23:59:59.999Z`);
      if (!Number.isFinite(endOfDayMs) || endOfDayMs > nowMs) return true;
      continue;
    }
    return true;
  }
  return false;
}

function isMemberRestricted(member, nowMs = Date.now()) {
  if (!member || typeof member !== 'object') return false;
  const status = String(member.membership_status || '').trim().toLowerCase();
  if (RESTRICTED_MEMBER_STATUSES.has(status)) return true;
  return hasActiveSelfExclusionNote(member.notes, nowMs);
}

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://kuklfnapbkmacvwxktbh.supabase.co';
    const key = requireServiceRoleKey('commander-invite/claim');
    _supabase = createClient(url, key, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
      },
    });
  }
  return _supabase;
}

export function parseValidDateOfBirth(raw) {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const match = DOB_RE.exec(trimmed);
  if (!match) return null;

  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const maxYear = new Date().getUTCFullYear();
  if (!Number.isInteger(year) || year < 1900 || year > maxYear) return null;
  if (month < 1 || month > 12 || day < 1 || day > 31) return null;

  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year
    || check.getUTCMonth() !== month - 1
    || check.getUTCDate() !== day
  ) {
    return null;
  }

  return { dob: trimmed, birthYear: year };
}

function extractBearerJwt(req) {
  const raw = req?.headers?.authorization;
  if (typeof raw !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(raw.trim());
  const token = match ? match[1].trim() : '';
  return token.length > 0 ? token : null;
}

/**
 * Deterministic read-only lookup of the venue's linked social_pages row.
 * Checks poker_venues.social_hub_page_id, social_pages.linked_venue_id,
 * linked_entity_type ('venue' | 'poker_venue') + linked_entity_id, and
 * metadata->>linked_venue_id, ordered deterministically by created_at ASC.
 */
export async function findLinkedSocialPage(sb, venueId, venueRow = null) {
  const venueIdStr = String(venueId);

  const rawHubPageId = typeof venueRow?.social_hub_page_id === 'string'
    ? venueRow.social_hub_page_id.trim()
    : '';
  if (rawHubPageId && UUID_RE.test(rawHubPageId)) {
    const { data: byHubPageId, error: spHubErr } = await sb
      .from('social_pages')
      .select(SOCIAL_PAGE_SELECT)
      .eq('id', rawHubPageId)
      .limit(1)
      .maybeSingle();
    if (spHubErr) {
      console.warn('[commander-invite/claim] social_pages social_hub_page_id lookup warning:', spHubErr.message);
    } else if (byHubPageId) {
      return byHubPageId;
    }
  }

  const { data: byLinkedVenue, error: spVenueErr } = await sb
    .from('social_pages')
    .select(SOCIAL_PAGE_SELECT)
    .eq('linked_venue_id', venueIdStr)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (spVenueErr) {
    console.warn('[commander-invite/claim] social_pages linked_venue_id lookup warning:', spVenueErr.message);
  } else if (byLinkedVenue) {
    return byLinkedVenue;
  }

  const { data: byLinkedEntity, error: spEntityErr } = await sb
    .from('social_pages')
    .select(SOCIAL_PAGE_SELECT)
    .in('linked_entity_type', ['venue', 'poker_venue'])
    .eq('linked_entity_id', venueIdStr)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (spEntityErr) {
    console.warn('[commander-invite/claim] social_pages linked_entity lookup warning:', spEntityErr.message);
  } else if (byLinkedEntity) {
    return byLinkedEntity;
  }

  const { data: byMetadata, error: spMetaErr } = await sb
    .from('social_pages')
    .select(SOCIAL_PAGE_SELECT)
    .eq('metadata->>linked_venue_id', venueIdStr)
    .order('created_at', { ascending: true })
    .limit(1)
    .maybeSingle();
  if (spMetaErr) {
    console.warn('[commander-invite/claim] social_pages metadata linked_venue_id lookup warning:', spMetaErr.message);
  } else if (byMetadata) {
    return byMetadata;
  }

  return null;
}

function buildClaimResponse({ venueId, clubName, socialPage }) {
  const venueIdStr = String(venueId);
  const socialPageSlug = socialPage?.slug ? String(socialPage.slug).trim() : null;
  const isHomeGame = String(socialPage?.page_type || '').trim().toLowerCase() === 'home_game';
  const isPrivatePage = socialPage?.is_public === false;
  const venueFallbackUrl = `/hub/venues/${encodeURIComponent(venueIdStr)}`;
  const clubUrl = socialPageSlug
    ? (isHomeGame
      ? `/hub/home-games/${encodeURIComponent(socialPageSlug)}`
      : `/hub/social-pages/${encodeURIComponent(socialPageSlug)}`)
    : venueFallbackUrl;
  const clubsUrl = socialPage?.id
    ? ((isHomeGame || isPrivatePage) ? clubUrl : '/hub/social-pages?tab=following')
    : venueFallbackUrl;

  return {
    ok: true,
    venue_id: venueId,
    club_name: clubName || 'Your Poker Club',
    club_page_slug: socialPageSlug || null,
    club_url: clubUrl,
    profile_edit_url: '/hub/profile-edit?welcome=club',
    clubs_url: clubsUrl,
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  try {
    if (!applyRateLimit(req, res, LIMITS.write)) return;

    const jwt = extractBearerJwt(req);
    if (!jwt) {
      return res.status(401).json({ ok: false, error: 'Authentication required' });
    }

    const supabase = getSupabase();
    const { data: authData, error: authErr } = await supabase.auth.getUser(jwt);
    const user = authData?.user;
    if (authErr || !user?.id) {
      return res.status(401).json({ ok: false, error: 'Invalid or expired authentication token' });
    }

    // Enforce MFA before touching commander_member_invites or mutating any club state.
    const mfaCheck = await requireMfaIfEnrolled(req, supabase, user);
    if (!mfaCheck?.ok) {
      if (mfaCheck?.status === 503) {
        return res.status(503).json({
          ok: false,
          error: mfaCheck.reason || 'Multi-factor authentication verification unavailable',
        });
      }
      return res.status(403).json({
        ok: false,
        requiresMfa: true,
        error: 'Multi-factor authentication verification required',
      });
    }

    const rawToken = typeof req.body?.token === 'string' ? req.body.token.trim() : '';
    if (!TOKEN_RE.test(rawToken)) {
      return res.status(404).json({ ok: false, status: 'not_found', error: 'Invite not found' });
    }

    const tokenHash = crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');

    const { data: invite, error: inviteErr } = await supabase
      .from('commander_member_invites')
      .select('id, venue_id, member_id, email, expires_at, claimed_at, claimed_by_user_id')
      .eq('token_hash', tokenHash)
      .maybeSingle();

    if (inviteErr) throw inviteErr;
    if (!invite) {
      return res.status(404).json({ ok: false, status: 'not_found', error: 'Invite not found' });
    }

    const alreadyClaimedBySelf = Boolean(
      invite.claimed_by_user_id && String(invite.claimed_by_user_id) === String(user.id)
    );
    if (
      (invite.claimed_by_user_id && !alreadyClaimedBySelf)
      || (invite.claimed_at && !invite.claimed_by_user_id)
    ) {
      return res.status(409).json({
        ok: false,
        status: 'claimed',
        error: 'This invite has already been claimed by another account',
      });
    }

    const [{ data: member, error: memberErr }, { data: venue, error: venueErr }] = await Promise.all([
      supabase
        .from('commander_members')
        .select('id, venue_id, user_id, membership_status, notes, date_of_birth, first_name, last_name')
        .eq('id', invite.member_id)
        .maybeSingle(),
      supabase
        .from('poker_venues')
        .select('id, name, social_hub_page_id')
        .eq('id', invite.venue_id)
        .maybeSingle(),
    ]);

    if (memberErr) throw memberErr;
    if (venueErr) throw venueErr;

    const alreadyLinkedToSelf = Boolean(member && String(member.user_id || '') === String(user.id));
    const expiresMs = invite.expires_at ? Date.parse(invite.expires_at) : NaN;
    const isExpired = !Number.isFinite(expiresMs) || expiresMs <= Date.now();
    if (!alreadyClaimedBySelf && !alreadyLinkedToSelf && isExpired) {
      return res.status(410).json({
        ok: false,
        status: 'expired',
        error: 'This invite has expired',
      });
    }

    if (!member || !venue) {
      return res.status(404).json({ ok: false, status: 'not_found', error: 'Club or member record not found' });
    }
    if (String(member.venue_id) !== String(invite.venue_id)) {
      return res.status(409).json({ ok: false, status: 'conflict', error: 'Invite does not match member venue' });
    }

    // Refuse banned/suspended/self-excluded members before claiming or mutating follows.
    if (isMemberRestricted(member)) {
      return res.status(403).json({
        ok: false,
        status: 'restricted',
        error: 'This club membership is currently restricted',
      });
    }

    // Refuse if staff or another invite already linked this member row to a different account.
    if (member.user_id && !alreadyLinkedToSelf) {
      return res.status(409).json({
        ok: false,
        status: 'claimed',
        error: 'This club membership is already linked to another Smarter.Poker account',
      });
    }

    const venueIdStr = String(invite.venue_id);
    const venueName = venue.name || 'Your Poker Club';

    // Idempotent read-only fast path: when this member is already linked to THIS
    // user (from a prior claim or staff link on an expired invite), return 200
    // with zero write mutations so removed follows are never re-inserted.
    if (alreadyLinkedToSelf && (alreadyClaimedBySelf || isExpired)) {
      const existingSocialPage = await findLinkedSocialPage(supabase, invite.venue_id, venue);
      return res.status(200).json(buildClaimResponse({
        venueId: invite.venue_id,
        clubName: venueName,
        socialPage: existingSocialPage,
      }));
    }

    // Self-reclaim recovery: if claimed_by_user_id === user.id but member.user_id
    // is still null, allow crash-recovery repair ONLY within a bounded 15-minute
    // window on a non-expired invite (and only when no other row at this venue
    // links this user). Outside that window, return the read-only 200 fast path
    // with zero write mutations so an explicit staff unlink or expired invite
    // can never be re-attached by replaying an old token.
    const SELF_RECLAIM_REPAIR_WINDOW_MS = 15 * 60 * 1000;
    if (alreadyClaimedBySelf && !alreadyLinkedToSelf) {
      const claimedMs = invite.claimed_at ? Date.parse(invite.claimed_at) : NaN;
      const withinRepairWindow = !isExpired
        && Number.isFinite(claimedMs)
        && (Date.now() - claimedMs) <= SELF_RECLAIM_REPAIR_WINDOW_MS;

      if (!withinRepairWindow) {
        const existingSocialPage = await findLinkedSocialPage(supabase, invite.venue_id, venue);
        return res.status(200).json(buildClaimResponse({
          venueId: invite.venue_id,
          clubName: venueName,
          socialPage: existingSocialPage,
        }));
      }
    }

    // Check whether user.id is ALREADY linked to a different commander_members row
    // at this venue BEFORE burning the invite token (honors uq_commander_members_venue_user_id).
    if (!alreadyLinkedToSelf) {
      const { data: existingAtVenue, error: existingAtVenueErr } = await supabase
        .from('commander_members')
        .select('id, membership_status, notes')
        .eq('venue_id', invite.venue_id)
        .eq('user_id', user.id)
        .limit(1)
        .maybeSingle();
      if (existingAtVenueErr) {
        // Fail safe: never burn invite or write follows when uniqueness check errored.
        throw existingAtVenueErr;
      }
      if (existingAtVenue && String(existingAtVenue.id) !== String(invite.member_id)) {
        if (isMemberRestricted(existingAtVenue)) {
          return res.status(403).json({
            ok: false,
            status: 'restricted',
            error: 'This club membership is currently restricted',
          });
        }
        return res.status(409).json({
          ok: false,
          code: 'ALREADY_LINKED_AT_VENUE',
          error: 'Your Smarter.Poker Account Is Already Linked To Another Member Profile At This Club',
        });
      }
    }

    // Atomically mark invite claimed first so two concurrent accounts cannot both win.
    if (!alreadyClaimedBySelf) {
      const nowIso = new Date().toISOString();
      const { data: claimedRow, error: claimErr } = await supabase
        .from('commander_member_invites')
        .update({
          claimed_at: nowIso,
          claimed_by_user_id: user.id,
        })
        .eq('id', invite.id)
        .is('claimed_by_user_id', null)
        .is('claimed_at', null)
        .select('id, claimed_by_user_id')
        .maybeSingle();

      if (claimErr) throw claimErr;
      if (!claimedRow) {
        const { data: recheck, error: recheckErr } = await supabase
          .from('commander_member_invites')
          .select('claimed_by_user_id')
          .eq('id', invite.id)
          .maybeSingle();
        if (recheckErr) throw recheckErr;
        if (String(recheck?.claimed_by_user_id || '') !== String(user.id)) {
          return res.status(409).json({
            ok: false,
            status: 'claimed',
            error: 'This invite has already been claimed by another account',
          });
        }
        // Same-user concurrent race: another in-flight request by this user won
        // the atomic claim; treat cleanly as idempotent self-reclaim.
        const racedSocialPage = await findLinkedSocialPage(supabase, invite.venue_id, venue);
        return res.status(200).json(buildClaimResponse({
          venueId: invite.venue_id,
          clubName: venueName,
          socialPage: racedSocialPage,
        }));
      }
    }

    // Link commander_members.user_id only when currently null; surface 23505 as 409
    // and transient DB errors as 500 (never falsely report 200 OK).
    if (!member.user_id) {
      const { data: linkedRow, error: linkErr } = await supabase
        .from('commander_members')
        .update({ user_id: user.id })
        .eq('id', member.id)
        .is('user_id', null)
        .select('id, user_id')
        .maybeSingle();
      if (linkErr) {
        if (linkErr.code === '23505') {
          return res.status(409).json({
            ok: false,
            code: 'ALREADY_LINKED_AT_VENUE',
            error: 'Your Smarter.Poker Account Is Already Linked To Another Member Profile At This Club',
          });
        }
        console.warn('[commander-invite/claim] commander_members user_id link failed:', linkErr.message);
        return res.status(500).json({
          ok: false,
          error: 'Unable to link your club membership right now',
        });
      }
      if (!linkedRow) {
        const { data: recheckMember, error: recheckMemberErr } = await supabase
          .from('commander_members')
          .select('user_id')
          .eq('id', member.id)
          .maybeSingle();
        if (recheckMemberErr) throw recheckMemberErr;
        if (String(recheckMember?.user_id || '') !== String(user.id)) {
          return res.status(409).json({
            ok: false,
            status: 'claimed',
            error: 'This club membership is already linked to another Smarter.Poker account',
          });
        }
      }
    }

    // Auto-connect the club to the user's Smarter.Poker account (idempotent upserts).
    const [{ error: cvfErr }, { error: pfErr }, { error: pnmFavErr }] = await Promise.all([
      supabase
        .from('commander_venue_followers')
        .upsert(
          { venue_id: invite.venue_id, user_id: user.id },
          { onConflict: 'venue_id,user_id', ignoreDuplicates: true }
        ),
      supabase
        .from('page_followers')
        .upsert(
          { user_id: user.id, page_type: 'venue', page_id: venueIdStr },
          { onConflict: 'user_id,page_type,page_id', ignoreDuplicates: true }
        ),
      supabase
        .from('poker_near_me_favorites')
        .upsert(
          {
            user_id: user.id,
            venue_id: venueIdStr,
            venue_name: venueName,
            venue_type: 'poker_club',
          },
          { onConflict: 'user_id,venue_id', ignoreDuplicates: true }
        ),
    ]);

    if (cvfErr && cvfErr.code !== '23505') {
      console.warn('[commander-invite/claim] commander_venue_followers upsert warning:', cvfErr.message);
    }
    if (pfErr && pfErr.code !== '23505') {
      console.warn('[commander-invite/claim] page_followers upsert warning:', pfErr.message);
    }
    if (pnmFavErr && pnmFavErr.code !== '23505') {
      console.warn('[commander-invite/claim] poker_near_me_favorites upsert warning:', pnmFavErr.message);
    }

    // Look up linked social_pages row and auto-follow (never overwrite 'rejected').
    const socialPage = await findLinkedSocialPage(supabase, invite.venue_id, venue);

    if (socialPage?.id) {
      const { data: existingSpf, error: existingSpfErr } = await supabase
        .from('social_page_followers')
        .select('id, status')
        .eq('page_id', socialPage.id)
        .eq('user_id', user.id)
        .maybeSingle();

      if (existingSpfErr) {
        console.warn('[commander-invite/claim] social_page_followers lookup warning:', existingSpfErr.message);
      } else if (!existingSpf) {
        const { error: spfErr } = await supabase
          .from('social_page_followers')
          .upsert(
            {
              page_id: socialPage.id,
              user_id: user.id,
              role: 'follower',
              status: 'approved',
            },
            { onConflict: 'page_id,user_id', ignoreDuplicates: true }
          );
        if (spfErr && spfErr.code !== '23505') {
          console.warn('[commander-invite/claim] social_page_followers upsert warning:', spfErr.message);
        }
      } else if (String(existingSpf.status || '').trim().toLowerCase() === 'pending') {
        const { error: spfApproveErr } = await supabase
          .from('social_page_followers')
          .update({ status: 'approved' })
          .eq('page_id', socialPage.id)
          .eq('user_id', user.id)
          .eq('status', 'pending');
        if (spfApproveErr) {
          console.warn('[commander-invite/claim] social_page_followers approve warning:', spfApproveErr.message);
        }
      }
    }

    // For home_game social pages linked to a home_group, ensure approved membership
    // in commander_home_members (never overriding banned/rejected/declined rows).
    const isHomeGamePage = String(socialPage?.page_type || '').trim().toLowerCase() === 'home_game';
    const homeGroupId = socialPage?.linked_entity_type === 'home_group'
      && typeof socialPage?.linked_entity_id === 'string'
      && UUID_RE.test(socialPage.linked_entity_id.trim())
      ? socialPage.linked_entity_id.trim()
      : null;

    if (isHomeGamePage && homeGroupId) {
      try {
        const { data: existingHomeMember, error: existingHomeErr } = await supabase
          .from('commander_home_members')
          .select('id, status')
          .eq('group_id', homeGroupId)
          .eq('user_id', user.id)
          .maybeSingle();

        if (existingHomeErr) {
          console.warn('[commander-invite/claim] commander_home_members lookup warning:', existingHomeErr.message);
        } else if (!existingHomeMember) {
          const nowIso = new Date().toISOString();
          const { error: homeInsertErr } = await supabase
            .from('commander_home_members')
            .insert({
              group_id: homeGroupId,
              user_id: user.id,
              role: 'member',
              status: 'approved',
              joined_at: nowIso,
            });
          if (homeInsertErr && homeInsertErr.code !== '23505') {
            console.warn('[commander-invite/claim] commander_home_members insert warning:', homeInsertErr.message);
          }
        } else if (String(existingHomeMember.status || '').trim().toLowerCase() === 'pending') {
          const nowIso = new Date().toISOString();
          const { error: homeApproveErr } = await supabase
            .from('commander_home_members')
            .update({ status: 'approved', joined_at: nowIso })
            .eq('group_id', homeGroupId)
            .eq('user_id', user.id)
            .eq('status', 'pending');
          if (homeApproveErr) {
            console.warn('[commander-invite/claim] commander_home_members approve warning:', homeApproveErr.message);
          }
        }
      } catch (homeMemberErr) {
        console.warn('[commander-invite/claim] commander_home_members sync warning:', homeMemberErr?.message || 'Error');
      }
    }

    // Backfill profiles.birth_year (and birthday if null) ONLY when birth_year is currently null.
    const parsedDob = parseValidDateOfBirth(member.date_of_birth);
    if (parsedDob) {
      const { error: bothErr } = await supabase
        .from('profiles')
        .update({ birth_year: parsedDob.birthYear, birthday: parsedDob.dob })
        .eq('id', user.id)
        .is('birth_year', null)
        .is('birthday', null);
      if (bothErr) {
        console.warn('[commander-invite/claim] profiles dob backfill warning:', bothErr.message);
      }

      const { error: yearErr } = await supabase
        .from('profiles')
        .update({ birth_year: parsedDob.birthYear })
        .eq('id', user.id)
        .is('birth_year', null);
      if (yearErr) {
        console.warn('[commander-invite/claim] profiles birth_year backfill warning:', yearErr.message);
      }
    }

    return res.status(200).json(buildClaimResponse({
      venueId: invite.venue_id,
      clubName: venueName,
      socialPage,
    }));
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    try {
      reportApiError(err, req);
    } catch (_reportErr) {
      // ignore error reporter failure
    }
    if (!res.headersSent) {
      return res.status(500).json({ ok: false, error: 'Internal server error' });
    }
  }
}
