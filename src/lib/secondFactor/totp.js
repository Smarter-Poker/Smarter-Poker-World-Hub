/**
 * AUTHENTICATOR APP (Supabase Auth MFA TOTP) FOR WORLD HUB - 2026-12-11, wave 2.
 *
 * The same module shape as Club Arena (src/lib/secondFactor/totp.ts there) and
 * Club Commander (src/lib/commander/secondFactor.js there): find a verified
 * TOTP factor, enrol, challenge, verify. Not a third design: the functions,
 * names and messages are those two, so one account's factor behaves the same
 * on all three surfaces (it IS one factor: the three share one Supabase Auth
 * project).
 *
 * World Hub adds a server step after a code verifies: the browser's session
 * is now aal2, and POST /api/auth/mfa/authenticator turns that into World
 * Hub's own proof (activate, sign-in proof, remove). See that route.
 *
 * Secrets: the authenticator secret lives only in Supabase Auth. `enroll`
 * returns it once so the person can scan or type it; it is shown in the
 * dialog and never stored, logged or sent anywhere else. supabase-js saves the
 * aal2 session itself inside `mfa.verify`.
 */

export const CODE_LENGTH = 6;


export function normalizeCode(input) {
  return String(input || '').replace(/\D+/g, '').slice(0, CODE_LENGTH);
}

export function groupSecret(secret) {
  return (String(secret || '').match(/.{1,4}/g) || []).join(' ');
}

/**
 * supabase-js hands the QR back as `data:image/svg+xml;utf-8,<svg ...>` with
 * the SVG unescaped; a `#` colour inside it would end the URL at a fragment
 * and the image would not draw. Re-encode it so it always draws.
 */
export function qrImageSrc(qr) {
  const s = String(qr || '');
  const m = s.match(/^data:image\/svg\+xml;utf-8,([\s\S]*)$/);
  const raw = m ? m[1] : s;
  if (raw.trimStart().startsWith('<')) return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(raw)}`;
  return s;
}

export async function findVerifiedTotpFactor(mfa) {
  const { data, error } = await mfa.listFactors();
  if (error) throw new Error(error.message || 'Could Not Read Your Two-Factor Status');
  const all = (data && data.all) || [];
  return all.find((f) => f.factor_type === 'totp' && f.status === 'verified') || null;
}

/** A half-finished earlier attempt is removed first (an unverified factor needs no aal2 to remove). */
export async function startTotpEnrolment(mfa, now = Date.now) {
  const { data: listed } = await mfa.listFactors();
  for (const f of (listed && listed.all) || []) {
    if (f.factor_type === 'totp' && f.status !== 'verified') await mfa.unenroll({ factorId: f.id });
  }
  const { data, error } = await mfa.enroll({
    factorType: 'totp',
    friendlyName: `Smarter.Poker ${new Date(now()).toISOString()}`,
    issuer: 'Smarter.Poker',
  });
  if (error || !data || !data.id || !data.totp || !data.totp.secret) {
    throw new Error((error && error.message) || 'Two-Factor Setup Could Not Start');
  }
  return { factorId: data.id, qrCode: data.totp.qr_code || '', secret: data.totp.secret };
}

/** ok:true carries the aal2 access token; a wrong code is ok:false and nothing else happens. */
export async function verifyTotpCode(mfa, factorId, rawCode) {
  const code = normalizeCode(rawCode);
  if (code.length !== CODE_LENGTH) {
    return { ok: false, message: 'Enter The 6 Digit Code From Your Authenticator App' };
  }
  const { data: challenge, error: challengeError } = await mfa.challenge({ factorId });
  if (challengeError || !challenge || !challenge.id) {
    return { ok: false, message: 'Could Not Start The Check. Try Again.' };
  }
  const { data, error } = await mfa.verify({ factorId, challengeId: challenge.id, code });
  if (error || !data || !data.access_token) {
    return { ok: false, message: 'That Code Did Not Match. Check Your App And Try Again.' };
  }
  return { ok: true, accessToken: data.access_token };
}
