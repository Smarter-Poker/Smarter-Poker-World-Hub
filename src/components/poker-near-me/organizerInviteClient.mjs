import { readContributionJson } from './venueContributionClient.mjs';

const COMMANDER = 'https://commander.smarter.poker';
const KINDS = new Set(['venue', 'lead', 'social', 'group', 'import']);

export function organizerId(value) {
  return typeof value === 'string' && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)
    ? value.toLowerCase() : null;
}

export function organizerAuthLinks(id) {
  const key = organizerId(id);
  if (!key) return null;
  const target = encodeURIComponent('/hub/poker-near-me/claim-venue?organizer=' + key);
  return { login: '/auth/login?redirect=' + target, signup: '/auth/signup?redirect=' + target };
}

// Only the admitted invitation can supply a registration destination. Never
// pass the current query string, contact details or a caller-provided redirect.
export function registrationPath(id, nextUrl) {
  const key = organizerId(id);
  if (!key) return null;
  const path = '/commander/register?organizer=' + key;
  return nextUrl === path || nextUrl === COMMANDER + path ? path : null;
}

export function organizerSsoUrl(id, nextUrl, userId, ssoUrl) {
  const path = registrationPath(id, nextUrl);
  if (!path || !userId || typeof ssoUrl !== 'string') return null;
  try {
    const url = new URL(ssoUrl);
    if (url.origin !== COMMANDER || url.pathname !== '/auth/sso' || url.username || url.password ||
        url.hash || url.searchParams.get('uid') !== userId || !url.searchParams.get('token')) return null;
    const target = new URL('/auth/sso', COMMANDER);
    target.searchParams.set('token', url.searchParams.get('token'));
    target.searchParams.set('uid', userId);
    target.searchParams.set('organizer', organizerId(id));
    return target.href;
  } catch {
    return null;
  }
}

export function organizerDetails(contact) {
  const name = typeof contact?.name === 'string' ? contact.name.trim() : '';
  const phone = typeof contact?.phone === 'string' ? contact.phone.trim() : '';
  const digits = phone.replace(/\D/g, '');
  if (name.length < 2 || name.length > 120 || !/^\+?[\d ().-]{7,40}$/.test(phone) ||
      phone.length > 40 || digits.length < 7 || digits.length > 15 || contact?.confirmed !== true) return null;
  return { name, phone, confirmed: true };
}

export function organizerProof(id, win, clear = false) {
  const key = organizerId(id);
  if (!key) return null;
  try {
    const slot = 'pnm:organizer:' + key;
    if (clear) {
      win.sessionStorage.removeItem(slot);
      return null;
    }
    const value = win.sessionStorage.getItem(slot);
    return /^[a-f0-9]{64}$/.test(value) ? value : null;
  } catch {
    return null;
  }
}

/** What the private link shows before sign-in, or null. Never blocks signing in. */
export async function lookAtOrganizerInvite({ id, proof, signal }, fetcher = fetch) {
  const key = organizerId(id);
  if (!key || !/^[a-f0-9]{64}$/.test(proof || '')) return null;
  try {
    const response = await fetcher('/api/public/venue/organizer-invite', {
      method: 'POST', cache: 'no-store', redirect: 'error', signal,
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: key, action: 'look', proof }),
    });
    if (!response.ok) return null;
    const data = await response.json();
    return data?.success && data.id === key && KINDS.has(data.kind) && data.listing && typeof data.listing === 'object'
      && typeof data.email === 'string' ? data : null;
  } catch {
    return null;
  }
}

/** The account must use the invited address, so sign-in and signup start with it. */
export function rememberInvitedEmail(email, win) {
  try {
    win.sessionStorage.setItem('signup_email_prefill', email);
    win.sessionStorage.setItem('login_email_prefill', email);
  } catch { /* typed by hand instead */ }
}

export async function readOrganizerInvite({ id, token, contact, proof, signal }, fetcher = fetch) {
  const key = organizerId(id);
  const details = contact === undefined ? null : organizerDetails(contact);
  if (!key || (contact !== undefined && !details)) throw new Error('Check your invitation and contact details.');
  if (!token) throw Object.assign(new Error('Sign in to continue.'), { status: 401 });
  const body = { id: key, action: details ? 'accept' : 'preview', ...details };
  if (typeof proof === 'string' && /^[a-f0-9]{64}$/.test(proof)) body.proof = proof;
  const response = await fetcher('/api/public/venue/organizer-invite', {
    method: 'POST', cache: 'no-store', redirect: 'error', signal,
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
    body: JSON.stringify(body),
  });
  const data = await readContributionJson(response);
  if (!KINDS.has(data.kind) || !['accepted', 'pending'].includes(data.status) ||
      (details && data.status !== 'accepted') || !data.listing || typeof data.listing !== 'object' ||
      Array.isArray(data.listing) || typeof data.email !== 'string' || !data.email.trim()) {
    throw new Error('Invitation status could not be confirmed.');
  }
  return data;
}
