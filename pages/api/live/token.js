/**
 * POST /api/live/token
 * Generates a LiveKit access token for broadcaster or viewer.
 *
 * BUG FIXED (v2): livekit-server-sdk v2 is ESM-only with no CJS dist.
 * Static import 'AccessToken' doesn't work — must use dynamic import().
 * Also: v2's toJwt() is async, must be awaited.
 *
 * Body: { room: string, identity: string, name?: string, broadcaster?: boolean }
 * Returns: { token: string, url: string }
 */
import { requireServiceRoleKey, sendServiceKeyMissing } from '../../../src/lib/server/serviceRoleKey';
import { getServerUserWithFallback } from '../../../src/lib/serverAuth';
import { createClient } from '../../../src/lib/supabaseServerClient';
import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { secretMatches } from '../../../src/lib/operationalAlerts.mjs';
import { refuseWithoutLivesAccess } from '../../../src/lib/gates/livesAccess';

const LIVE_TOKEN_TTL_SECONDS = 7200; // 2 hours max short-lived grant

let _supabase = null;
function getSupabase() {
  if (!_supabase) {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = requireServiceRoleKey('live/token');
    _supabase = createClient(url, key);
  }
  return _supabase;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  if (!applyRateLimit(req, res, LIMITS.write)) return;

  // BUG-FIX-TOKEN-1: strip literal \n/\r sequences that get embedded when env vars
  // are copy-pasted from .env files into the Vercel dashboard. These two-char sequences
  // (backslash + n) are NOT stripped by .trim() which only removes real whitespace.
  // A dirty key here makes every JWT invalid → LiveKit rejects with "invalid api key".
  const sanitizeEnv = (v) =>
    (v || '')
      .replace(/\\n|\\r/g, '')
      .replace(/[\r\n]/g, '')
      .trim();
  const apiKey = sanitizeEnv(process.env.LIVEKIT_API_KEY);
  const apiSecret = sanitizeEnv(process.env.LIVEKIT_API_SECRET);
  const livekitUrl = sanitizeEnv(process.env.NEXT_PUBLIC_LIVEKIT_URL);

  if (!apiKey || !apiSecret || !livekitUrl) {
    return res.status(503).json({
      error: 'Live streaming is temporarily unavailable',
    });
  }

  try {
    const supabase = getSupabase();
    // BUG-FIX-LIVE2-3a: anonymous viewers can watch public streams.
    // Previously this 401'd any unauthenticated user — even though
    // streams are public content. We now allow anon callers to get a
    // VIEWER-only token (no publish, no data, no roomCreate). Auth is
    // still required for broadcaster/guest claims and for any state-
    // changing action (gifts, comments, follows have their own
    // authenticated endpoints).
    const { user } = await getServerUserWithFallback(req, supabase);
    const isAnonymous = !user;

    const {
      room,
      name,
      broadcaster: clientClaimsBroadcaster = false,
      guestInviteCode = null,
    } = req.body;
    if (!room) return res.status(400).json({ error: 'room required' });
    // Private camera credentials only come from the membership-aware issuer.
    if (String(room).startsWith('camera.')) return res.status(403).json({ error: 'Use the room camera page.' });

    // Block anonymous from claiming privileged roles outright
    if (isAnonymous && (clientClaimsBroadcaster || guestInviteCode)) {
      return res.status(401).json({ error: 'Sign in to broadcast or join as guest' });
    }

    // BUG-FIX-LIVE-API-AUDIT (C1): SECURITY — identity is forced to the
    // server-known user.id for broadcaster + guest claims so a malicious
    // viewer cannot impersonate the broadcaster by sending another
    // user's id in the token request.
    //
    // STREAM-BUG-5 (per Dan: "CLICKING ON A STORY ON ANOTHER DEVICE
    // WHILE I WAS LIVE KILLED MY STREAM"). LiveKit kicks any older
    // participant when a new one joins with the same identity. With
    // viewer-side identity hard-pinned to `user.id`, the broadcaster's
    // OWN account joining the room as a viewer from a different device
    // (e.g. tapping a story surface that mounts LiveStreamViewer for
    // a stream owned by the same account) would evict Device A's
    // broadcaster session via LiveKit dedup.
    //
    // Fix: authenticated VIEWERS get a per-device random suffix
    // appended to their user id (`<user.id>:vw-<random>`). Multiple
    // devices for the same user can now coexist as distinct LiveKit
    // participants. The ban check below still uses `user.id` (the
    // auth user) so cross-device bans continue to work.
    // Broadcasters + guests keep the bare user.id so LiveKit's
    // intentional dedup still prevents the same account from
    // publishing video from two devices at once.
    let identity;
    if (isAnonymous) {
      // BUG-FIX-LIVE2-3a: anon viewers get a random anon-N identity.
      identity = `anon-${Math.random().toString(36).slice(2, 12)}`;
    } else if (clientClaimsBroadcaster || guestInviteCode) {
      // Broadcaster + guest co-host: bare user.id, single device per identity.
      identity = String(user.id);
    } else {
      // STREAM-BUG-5: authenticated VIEWER — random per-device suffix
      // to prevent cross-device identity collision.
      const deviceSuffix = Math.random().toString(36).slice(2, 10);
      identity = `${String(user.id)}:vw-${deviceSuffix}`;
    }

    // BUG FIX (#15): SECURITY — Never trust the client-supplied broadcaster flag.
    // A malicious viewer could POST { broadcaster: true } and receive a token that
    // lets them publish their own video/audio into someone else's live stream room.
    // Server-side verify: the caller must be the actual broadcaster_id of the stream.
    let isVerifiedBroadcaster = false;
    let isVerifiedGuest = false;

    const { data: streamRow } = await supabase
      .from('live_streams')
      .select('broadcaster_id, guest_invite_code, status')
      .eq('id', room)
      .maybeSingle();

    // BUG-FIX-LIVE-API-AUDIT (C4): Reject token issuance for non-existent
    // or non-live streams. Without this, LiveKit tokens were minted for
    // any room id including ended/cancelled streams.
    if (!streamRow) {
      return res.status(404).json({ error: 'Stream not found' });
    }
    if (streamRow.status !== 'live' && !clientClaimsBroadcaster) {
      // Broadcaster must be able to mint their own token at the moment
      // they go live (status flip happens after token issuance in some
      // flows). Viewers/guests get tokens only for live streams.
      return res.status(400).json({ error: 'Stream is not live' });
    }

    if (clientClaimsBroadcaster) {
      // Grant broadcast if the user IS the broadcaster of this stream.
      isVerifiedBroadcaster = streamRow.broadcaster_id === user.id;
      if (!isVerifiedBroadcaster) {
        return res.status(403).json({ error: 'Not the broadcaster of this stream' });
      }
      // GOING LIVE NEEDS VIP OR A LIVES PASS (owner ruling 2026-12-22).
      // This is the choke point: the browser writes its own live_streams row,
      // but nobody can publish video without the token minted here. Viewer
      // tokens (signed in or anonymous) are never asked: watching is free.
      if (await refuseWithoutLivesAccess(res, supabase, user.id, 'broadcast')) return;
    } else if (guestInviteCode) {
      isVerifiedGuest = secretMatches(String(guestInviteCode), String(streamRow.guest_invite_code || ''));
      if (!isVerifiedGuest) {
        return res.status(403).json({ error: 'Invalid guest invite code' });
      }
      // STREAM-POLISH-R3 CO-HOST-1: even with a valid invite code, a
      // co-host the broadcaster has banned via /api/live/moderate must
      // not be able to mint a fresh token. Previously this branch
      // skipped the ban check entirely — a banned co-host could rejoin
      // with publish privileges by re-using their still-valid code.
      const [{ data: guestBan }, { data: guestRevoked }] = await Promise.all([
        supabase.from('live_bans').select('id').eq('stream_id', room).eq('banned_user_id', user.id).maybeSingle(),
        // 2026-08-15 audit: a co-host the broadcaster removed mid-stream must
        // not be able to re-mint a publish token (auto-reconnect replays the
        // cached invite code). The revocation makes the kick stick.
        supabase.from('live_guest_revocations').select('id').eq('stream_id', room).eq('user_id', user.id).maybeSingle(),
      ]);
      if (guestBan) {
        return res.status(403).json({ error: 'You are banned from this stream' });
      }
      if (guestRevoked) {
        return res.status(403).json({ error: 'You have been removed as a co-host of this stream' });
      }
    } else if (!isAnonymous) {
      // BUG-FIX-LIVE-API-AUDIT (C3): authenticated viewer tokens are
      // ban-checked. Banned users can't join the LiveKit room. Anonymous
      // viewers skip this check (no user.id to ban against — moderators
      // can't ban anon-N* anyway. They can ban a real account if the
      // user signs in.)
      const { data: ban } = await supabase
        .from('live_bans')
        .select('id')
        .eq('stream_id', room)
        .eq('banned_user_id', user.id)
        .maybeSingle();
      if (ban) {
        return res.status(403).json({ error: 'You are banned from this stream' });
      }
    }

    // Get display name from profile
    let displayName;
    if (isAnonymous) {
      // BUG-HUNT-9: ignore client-passed `name` for anon. Otherwise an
      // anon caller could impersonate any display name in the viewer
      // list. Always 'Guest viewer'.
      displayName = 'Guest viewer';
    } else {
      // BUG-FIX-DEEP-AUDIT-R2 T-1: authenticated users must also have
      // their display name resolved from their profile, NOT the request
      // body. Previously the server only fetched profile when `name`
      // was falsy — so any direct API call with `name: "Verified Mod"`
      // would impersonate any identity in the LiveKit viewer list.
      // BH-9 only fixed the anon path. This fixes the authenticated
      // path too. The client doesn't send `name` (see
      // LiveStreamService._getToken), so this is server-side defense
      // in depth against a malicious direct API call.
      const { data: profile } = await supabase
        .from('profiles')
        .select('username, display_name')
        .eq('id', user.id)
        .maybeSingle();
      displayName = profile?.username || profile?.display_name || identity;
    }

    // Dynamic import REQUIRED — livekit-server-sdk v2 is ESM-only, no CJS build
    const { AccessToken } = await import('livekit-server-sdk');

    const at = new AccessToken(apiKey, apiSecret, {
      identity,
      name: String(displayName),
      ttl: LIVE_TOKEN_TTL_SECONDS, // Short-lived 2h cap (clients refresh transparently)
    });

    at.addGrant({
      roomJoin: true,
      room: String(room),
      roomAdmin: false,
      roomList: false,
      canPublish: isVerifiedBroadcaster || isVerifiedGuest,
      canSubscribe: true,
      // BUG-FIX-LIVE2-3a: anon viewers can't send room data messages.
      // Authenticated viewers retain canPublishData so emoji reactions
      // / typing indicators / cursors keep working for them.
      canPublishData: !isAnonymous,
      roomCreate: isVerifiedBroadcaster,
    });

    // v2 SDK: toJwt() returns a Promise — must await
    const token = await at.toJwt();

    res.setHeader('Cache-Control', 'private, no-store');
    return res.json({ token, url: livekitUrl });
  } catch (err) {
    if (sendServiceKeyMissing(res, err)) return;
    console.error('[live/token] error:', err.message);
    return res.status(500).json({ error: 'Live Is Temporarily Unavailable. Try Again' });
  }
}
