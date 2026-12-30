/**
 * Consented survey matching.
 *
 * Player Survey answers stay first-party unless the player turns on survey
 * matching. Even then, only attributes a partner documents for pre-qualification
 * are sent, and only values we actually hold. Birth-year ranges are not turned
 * into a fake birthday. Gender values a partner does not accept are omitted.
 *
 * CPX Research (docs read 2026-12-27, https://cpx-research.com/en/doc.php):
 *   optional main_info, birthday_day/month/year, gender m|f, user_country_code,
 *   zip_code on get-surveys.php.
 * BitLabs (https://developer.bitlabs.ai/docs/user-based-survey-api):
 *   POST /v1/publishers/users with birthdate, gender MALE|FEMALE|OTHER, zipcode.
 *   Needs BITLABS_S2S_TOKEN. Without it, nothing is sent.
 * AdMantum Offers API (https://www.admantum.com/documentation/):
 *   appid, uid, ip, country, device, subid only. No demographic pre-qualification.
 *   Ipsos iSay on AdMantum is an app-install offer, not a survey API.
 * RapidoReach / Prime Surveys: current adapters send user, IP, country/language.
 *   No documented Player Survey demographic fields are added here.
 */

const GENDER_CPX = Object.freeze({ man: 'm', woman: 'f' });
const GENDER_BITLABS = Object.freeze({ man: 'MALE', woman: 'FEMALE', nonbinary: 'OTHER' });

function answersOf(surveyRow) {
  const answers = surveyRow?.answers && typeof surveyRow.answers === 'object' ? surveyRow.answers : {};
  return {
    gender: String(surveyRow?.gender || answers.gender || '').trim().toLowerCase(),
    country: String(surveyRow?.country || answers.country || '').trim().toUpperCase(),
    postal: String(surveyRow?.postal_code || answers.postal_code || '').trim(),
    birthYear: String(surveyRow?.birth_year || answers.birth_year || '').trim(),
  };
}

function zipOf(postal) {
  if (postal === 'prefer_not') return '';
  const cleaned = String(postal || '').replace(/[^A-Za-z0-9]/g, '').slice(0, 12);
  return cleaned.length >= 3 ? cleaned : '';
}

function countryOf(code, fallback = '') {
  if (code === 'PREFER_NOT') return '';
  if (/^[A-Z]{2}$/.test(code) && code !== 'OTHER') return code;
  const next = String(fallback || '').trim().toUpperCase();
  return /^[A-Z]{2}$/.test(next) ? next : '';
}

/** First-party ranking may still use age and phone OS. Partner payloads may not, unless opted in. */
export function firstPartySurveyHints(surveyRow, country = '') {
  const params = {};
  const ageRange = String(surveyRow?.age_range || surveyRow?.answers?.age_range || '').trim();
  const phoneOs = String(surveyRow?.phone_os || surveyRow?.answers?.phone_os || '').trim();
  const normCountry = String(country || '').trim().toUpperCase();
  if (ageRange && ageRange !== 'prefer_not') params.age_range = ageRange;
  if (phoneOs) params.phone_os = phoneOs;
  if (/^[A-Z]{2}$/.test(normCountry)) params.country = normCountry;
  return params;
}

export function partnerMatchProfile(surveyRow, { optedIn = false, country = '' } = {}) {
  if (optedIn !== true || !surveyRow) return null;
  const answers = answersOf(surveyRow);
  const profile = {
    country: countryOf(answers.country, country),
    zip: zipOf(answers.postal),
    genderCpx: GENDER_CPX[answers.gender] || '',
    genderBitlabs: GENDER_BITLABS[answers.gender] || '',
  };
  if (!profile.country && !profile.zip && !profile.genderCpx && !profile.genderBitlabs) return null;
  return profile;
}

export function applyCpxMatchParams(searchParams, profile) {
  if (!profile || !searchParams) return searchParams;
  searchParams.set('main_info', 'true');
  if (profile.genderCpx) searchParams.set('gender', profile.genderCpx);
  if (profile.country) searchParams.set('user_country_code', profile.country);
  if (profile.zip) searchParams.set('zip_code', profile.zip);
  return searchParams;
}

export function bitlabsImportBody(userId, profile) {
  if (!profile || !userId) return null;
  const user = { uid: String(userId) };
  if (profile.genderBitlabs) user.gender = profile.genderBitlabs;
  if (profile.zip) user.zipcode = profile.zip;
  if (!user.gender && !user.zipcode) return null;
  return { users: [user] };
}

export function matchCacheStamp(profile) {
  if (!profile) return 'nomatch';
  return [profile.country, profile.zip, profile.genderCpx, profile.genderBitlabs].join(':');
}

export const PARTNER_MATCH_SUPPORT = Object.freeze({
  cpx: 'gender m|f, country, zip. Birth year from the survey is a range, so no birthday is sent.',
  bitlabs: 'gender and zip via the publisher user import, only when BITLABS_S2S_TOKEN is set. No fake birthdate.',
  admantum: 'no demographic pre-qualification on the Offers API. Ipsos iSay is an install offer.',
  rapidoreach: 'user, IP, city, country language. No extra survey attributes.',
  primesurveys: 'user, IP, user agent. No extra survey attributes.',
});
