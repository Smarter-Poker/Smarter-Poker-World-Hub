import { createHash } from 'node:crypto';
import { appendSetCookie, ensureDeviceIdCookie, readDeviceIdFromRequest } from '../acquisition/deviceIdCookie.mjs';
import { deviceCookie, newDeviceId, readDeviceId } from '../security/signInDevice.mjs';

const digest = (kind, value) => createHash('sha256')
  .update('player_profile_survey:v1:' + kind + ':' + value).digest('hex');

// The survey reward key is lifetime, independent of question revisions.
// No account, IP, user agent or browser-supplied JSON contributes to the device key.
export async function checkSurveyDevice(req, res, db, userId, claim) {
  const secret = (process.env.EMAIL_VERIFY_SECRET || process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_SECRET_KEY || '').trim();
  if (!secret) throw new Error('Survey device signing is unavailable');
  let signed;
  try {
    signed = readDeviceIdFromRequest(req, { secret });
  } catch (error) {
    if (!(error instanceof URIError)) throw error;
  }
  let login = readDeviceId(req);
  if (!signed || !login) {
    // A write must return a cookie issued by a previous request. Never accept
    // a newly minted ID as evidence that the browser retained it.
    if (claim) {
      res.status(409).json({ error: 'Enable Cookies And Reload The Survey To Continue.' });
      return false;
    }
    if (!signed) signed = ensureDeviceIdCookie({ headers: {} }, res, { secret, secure: true });
    if (!login) {
      login = newDeviceId();
      appendSetCookie(res, deviceCookie(login));
    }
  }
  const { data, error } = await db.rpc('fn_player_survey_device', {
    p_user_id: userId,
    p_signed_hash: digest('signed', signed),
    p_login_hash: digest('login', login),
    p_claim: claim,
  });
  if (error?.code === 'PS002') {
    res.status(403).json({ reason: 'verify_phone', error: 'Verify Your Phone To Continue The Survey.' });
    return false;
  }
  if (error?.code === 'PS003') {
    res.status(403).json({ reason: 'phone_changed', error: 'Your Phone Has Changed. Contact Support To Check Survey Eligibility.' });
    return false;
  }
  if (error || typeof data !== 'boolean') {
    res.status(503).json({ error: 'Device Check Unavailable. Please Try Again.' });
    return false;
  }
  if (!data) {
    res.status(409).json({ error: 'This Survey Is Limited To One Account Per Device And Verified Phone Number. Use The Account That Started It.' });
    return false;
  }
  return true;
}
