// "Verified Host" on a Home Games listing (2026-12-18).
//
// The database decides who is verified (a host who confirmed a phone number
// through Prelude): `hg_hosts_verified` answers for active public groups only.
// The public APIs stamp its answer on each group as `host_verified`; anything
// but a literal true reads as not verified, so a missing field never shows
// a badge and a host cannot claim one from listing text. Public listing without it is refused by the database with
// HOST_VERIFICATION_REQUIRED (src/lib/home-games/trustMessages.mjs).
export function hostVerified(group) {
  return group?.host_verified === true;
}

// Reads the database's answer for a page of groups, 200 at a time (its limit).
// A failed read shows no badges rather than failing the listing.
export async function readVerifiedHosts(db, groupIds) {
  const verified = new Set();
  const ids = [...new Set((groupIds || []).filter(Boolean).map(String))];
  for (let i = 0; i < ids.length; i += 200) {
    try {
      const { data, error } = await db.rpc('hg_hosts_verified', { p_groups: ids.slice(i, i + 200) });
      if (error) throw error;
      for (const [id, yes] of Object.entries(data || {})) if (yes === true) verified.add(id);
    } catch (error) {
      console.warn('[home-games] host verification unavailable:', error?.message || 'unknown');
    }
  }
  return verified;
}

// Where host setup sends a host to confirm a phone number before a public
// listing: the existing phone verification flow, returning to the setup.
export function verifyPhoneHref(returnTo) {
  const back = typeof returnTo === 'string' && returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '/hub/commander/home-games/create';
  return '/hub/verify-phone?next=' + encodeURIComponent(back);
}
