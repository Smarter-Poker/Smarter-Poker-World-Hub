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
 * and linked social_page_followers, and backfills profiles.birth_year /
 * profiles.birthday only when currently null.
 */
import crypto from 'node:crypto';
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { reportApiError } from '../../../src/lib/apiErrorHandler';

const TOKEN_RE = /^[A-Za-z0-9_-]{24,128}$/;
const DOB_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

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

    const alreadyClaimedBySelf = invite.claimed_by_user_id === user.id;
    if (
      (invite.claimed_by_user_id && invite.claimed_by_user_id !== user.id)
      || (invite.claimed_at && !invite.claimed_by_user_id)
    ) {
      return res.status(409).json({
        ok: false,
        status: 'claimed',
        error: 'This invite has already been claimed by another account',
      });
    }

    const expiresMs = invite.expires_at ? Date.parse(invite.expires_at) : NaN;
    if (!alreadyClaimedBySelf && (!Number.isFinite(expiresMs) || expiresMs <= Date.now())) {
      return res.status(410).json({
        ok: false,
        status: 'expired',
        error: 'This invite has expired',
      });
    }

    const [{ data: member, error: memberErr }, { data: venue, error: venueErr }] = await Promise.all([
      supabase
        .from('commander_members')
        .select('id, venue_id, user_id, membership_status, date_of_birth, first_name, last_name')
        .eq('id', invite.member_id)
        .maybeSingle(),
      supabase
        .from('poker_venues')
        .select('id, name')
        .eq('id', invite.venue_id)
        .maybeSingle(),
    ]);

    if (memberErr) throw memberErr;
    if (venueErr) throw venueErr;
    if (!member || !venue) {
      return res.status(404).json({ ok: false, status: 'not_found', error: 'Club or member record not found' });
    }
    if (String(member.venue_id) !== String(invite.venue_id)) {
      return res.status(409).json({ ok: false, status: 'conflict', error: 'Invite does not match member venue' });
    }

    // Refuse banned/suspended members before claiming or mutating follows.
    if (['banned', 'suspended'].includes(String(member.membership_status || '').toLowerCase())) {
      return res.status(403).json({
        ok: false,
        status: 'restricted',
        error: 'This club membership is currently restricted',
      });
    }

    // Refuse if staff or another invite already linked this member row to a different account.
    if (member.user_id && String(member.user_id) !== String(user.id)) {
      return res.status(409).json({
        ok: false,
        status: 'claimed',
        error: 'This club membership is already linked to another Smarter.Poker account',
      });
    }

    // Helper: read-only lookup of the venue's linked social_pages row.
    const venueIdStr = String(invite.venue_id);
    const findLinkedSocialPage = async () => {
      const { data: byLinkedVenue, error: spVenueErr } = await supabase
        .from('social_pages')
        .select('id, slug')
        .eq('linked_venue_id', venueIdStr)
        .limit(1)
        .maybeSingle();
      if (spVenueErr) {
        console.warn('[commander-invite/claim] social_pages linked_venue_id lookup warning:', spVenueErr.message);
      } else if (byLinkedVenue) {
        return byLinkedVenue;
      }

      const { data: byLinkedEntity, error: spEntityErr } = await supabase
        .from('social_pages')
        .select('id, slug')
        .eq('linked_entity_type', 'venue')
        .eq('linked_entity_id', venueIdStr)
        .limit(1)
        .maybeSingle();
      if (spEntityErr) {
        console.warn('[commander-invite/claim] social_pages linked_entity lookup warning:', spEntityErr.message);
      } else if (byLinkedEntity) {
        return byLinkedEntity;
      }
      return null;
    };

    // Idempotent self-reclaim: skip all write mutations so a previously claimed token
    // can never re-insert removed follows or overwrite later moderation decisions.
    if (alreadyClaimedBySelf) {
      const existingSocialPage = await findLinkedSocialPage();
      return res.status(200).json({
        ok: true,
        venue_id: invite.venue_id,
        club_name: venue.name || 'Your Poker Club',
        club_page_slug: existingSocialPage?.slug || null,
        profile_edit_url: '/hub/profile-edit',
        clubs_url: '/hub/social-pages?tab=following',
      });
    }

    // Atomically mark invite claimed first so two concurrent accounts cannot both win.
    {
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
        if (recheck?.claimed_by_user_id !== user.id) {
          return res.status(409).json({
            ok: false,
            status: 'claimed',
            error: 'This invite has already been claimed by another account',
          });
        }
      }
    }

    // Link commander_members.user_id only when currently null and no other row
    // at this venue already points to this user (honors uq_commander_members_venue_user_id).
    if (!member.user_id) {
      const { data: existingAtVenue, error: existingErr } = await supabase
        .from('commander_members')
        .select('id')
        .eq('venue_id', invite.venue_id)
        .eq('user_id', user.id)
        .maybeSingle();

      if (existingErr) {
        console.warn('[commander-invite/claim] existing venue member lookup warning:', existingErr.message);
      } else if (!existingAtVenue) {
        const { error: linkErr } = await supabase
          .from('commander_members')
          .update({ user_id: user.id })
          .eq('id', member.id)
          .is('user_id', null);
        if (linkErr && linkErr.code !== '23505') {
          console.warn('[commander-invite/claim] commander_members user_id link warning:', linkErr.message);
        }
      }
    }

    // Auto-connect the club to the user's Smarter.Poker account (idempotent upserts).
    const [{ error: cvfErr }, { error: pfErr }] = await Promise.all([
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
    ]);

    if (cvfErr && cvfErr.code !== '23505') {
      console.warn('[commander-invite/claim] commander_venue_followers upsert warning:', cvfErr.message);
    }
    if (pfErr && pfErr.code !== '23505') {
      console.warn('[commander-invite/claim] page_followers upsert warning:', pfErr.message);
    }

    // Look up linked social_pages row and auto-follow (never overwrite 'rejected').
    const socialPage = await findLinkedSocialPage();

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
      } else if (existingSpf.status === 'pending') {
        const { error: spfApproveErr } = await supabase
          .from('social_page_followers')
          .update({ status: 'approved' })
          .eq('page_id', socialPage.id)
          .eq('user_id', user.id);
        if (spfApproveErr) {
          console.warn('[commander-invite/claim] social_page_followers approve warning:', spfApproveErr.message);
        }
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

    return res.status(200).json({
      ok: true,
      venue_id: invite.venue_id,
      club_name: venue.name || 'Your Poker Club',
      club_page_slug: socialPage?.slug || null,
      profile_edit_url: '/hub/profile-edit',
      clubs_url: '/hub/social-pages?tab=following',
    });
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
