// "Verified Host" on a Home Games listing (2026-12-18).
//
// The database lane decides who is verified (a host who confirmed a phone
// number through Prelude) and publishes it as `host_verified` on the listing
// projection. The public APIs pass that boolean through unchanged; anything
// but a literal true reads as not verified, so a missing field never shows
// a badge. Public listing without it is refused by the database with
// HOST_VERIFICATION_REQUIRED (src/lib/home-games/trustMessages.mjs).
export function hostVerified(group, listing) {
  return group?.host_verified === true || listing?.host_verified === true;
}

// Where host setup sends a host to confirm a phone number before a public
// listing: the existing phone verification flow, returning to the setup.
export function verifyPhoneHref(returnTo) {
  const back = typeof returnTo === 'string' && returnTo.startsWith('/') && !returnTo.startsWith('//') ? returnTo : '/hub/commander/home-games/create';
  return '/hub/verify-phone?next=' + encodeURIComponent(back);
}
