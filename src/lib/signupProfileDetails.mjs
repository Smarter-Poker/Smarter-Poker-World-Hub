import { SIGNUP_ALIAS_HINT, SIGNUP_ALIAS_PATTERN } from './signupAlias.mjs';
import { NON_US_COUNTRIES, US_COUNTRY } from './countries.js';
import { isPlaceholderPlayerUsername, sanitizeSignupAvatarUrl } from './signupAvatars.mjs';

// US States for dropdown
export const US_STATES = [
  'AL',
  'AK',
  'AZ',
  'AR',
  'CA',
  'CO',
  'CT',
  'DE',
  'FL',
  'GA',
  'HI',
  'ID',
  'IL',
  'IN',
  'IA',
  'KS',
  'KY',
  'LA',
  'ME',
  'MD',
  'MA',
  'MI',
  'MN',
  'MS',
  'MO',
  'MT',
  'NE',
  'NV',
  'NH',
  'NJ',
  'NM',
  'NY',
  'NC',
  'ND',
  'OH',
  'OK',
  'OR',
  'PA',
  'RI',
  'SC',
  'SD',
  'TN',
  'TX',
  'UT',
  'VT',
  'VA',
  'WA',
  'WV',
  'WI',
  'WY',
];

/** At month precision, a birthday in the cutoff month requires the player's 18+ declaration. */
export function signupBirthMonthError(month, year, confirmed, today = new Date()) {
    if (!/^(0[1-9]|1[0-2])$/.test(month) || !/^\d{4}$/.test(year)) {
        return 'Please Select Your Birth Month And Year';
    }
    const ageYear = today.getFullYear() - Number(year);
    if (ageYear > 117) return 'Please Select A Valid Birth Year';
    if (ageYear < 18 || (ageYear === 18 && Number(month) > today.getMonth() + 1)) {
        return 'You Must Be 18 Or Older To Create An Account';
    }
    if (!confirmed) return 'Please Confirm You Are 18 Or Older And Agree To The Terms Of Service';
    return '';
}

/** Match the creating OAuth sign-in, even when Supabase stamps the two instants slightly apart. */
export function isNewSocialSignup(user, now = Date.now(), maxAgeMs = 10 * 60 * 1000) {
    if (!['google', 'facebook'].includes(user?.app_metadata?.provider)) return false;
    const created = Date.parse(user.created_at);
    const signedIn = Date.parse(user.last_sign_in_at);
    return Number.isFinite(created) && Number.isFinite(signedIn)
        && Math.abs(signedIn - created) <= 60_000 && now - created >= -60_000 && now - created <= maxAgeMs;
}

/**
 * May Step 2 begin for this account? A new social signup, or one that never got
 * past the missing email: it has no address, so it has never finished signing up,
 * however long ago it began.
 */
export function mayBeginSocialSignup(user, now = Date.now()) {
    return isNewSocialSignup(user, now)
        || (['google', 'facebook'].includes(user?.app_metadata?.provider) && !user.email);
}

/**
 * Step 2 is finished on the server, but this browser's session still says it is
 * owed until its token renews, up to an hour later. Renew it now, so nothing here
 * asks the player for it again. Never rejects, and never holds a player for long.
 */
export async function renewFinishedSignup(auth, limitMs = 4000) {
    let timer;
    const late = new Promise((resolve) => { timer = setTimeout(resolve, limitMs); });
    await Promise.race([Promise.resolve().then(() => auth.refreshSession()).catch(() => null), late]);
    clearTimeout(timer);
}

/**
 * What a player chose before Step 2 was finished, for the form to start from.
 * A player sent back to Step 2 was offered a random name and the first portrait,
 * and one tap replaced the ones they already play under (2026-12-26).
 * `keepsAvatar`: they hold a portrait, so the form preselects none over it.
 */
export function chosenIdentity(profile) {
    const username = typeof profile?.username === 'string' ? profile.username.trim() : '';
    if (!username || isPlaceholderPlayerUsername(username)) return null;
    return { username, keepsAvatar: typeof profile.arena_avatar_url === 'string' && profile.arena_avatar_url.trim() !== '' };
}

/** Whitelist the Social Signup values before either persistent write. */
export function socialProfileValues(data, today = new Date()) {
    const ageError = signupBirthMonthError(data?.birthMonth, data?.birthYear, data?.ageConfirmed === true, today);
    if (ageError) return { error: ageError };
    const city = typeof data?.city === 'string' ? data.city.trim() : '';
    if (!city || city.length > 100) return { error: 'Enter A City Of Up To 100 Characters' };
    const outsideUs = data.outsideUs === true;
    if (outsideUs ? !NON_US_COUNTRIES.includes(data.country) : !US_STATES.includes(data.state)) {
        return { error: outsideUs ? 'Select Your Country' : 'Select Your State' };
    }
    const alias = data.pokerAlias;
    if (typeof alias !== 'string' || !SIGNUP_ALIAS_PATTERN.test(alias)) return { error: SIGNUP_ALIAS_HINT };
    const hasAvatarInput = data?.avatarUrl !== undefined && data?.avatarUrl !== null && String(data.avatarUrl).trim() !== '';
    const cleanAvatarUrl = hasAvatarInput ? sanitizeSignupAvatarUrl(data.avatarUrl) : null;
    if (hasAvatarInput && !cleanAvatarUrl) return { error: 'Please Choose A Valid Poker Avatar' };
    const profile = {
        username: alias.toLowerCase(),
        city,
        state: outsideUs ? null : data.state,
        country: outsideUs ? data.country : US_COUNTRY,
        birth_year: Number(data.birthYear),
        social_profile_completed: true,
        // The Poker Avatar only. avatar_url is the social profile photo and keeps
        // the player's own sign-in picture; picking table art never replaces it.
        ...(cleanAvatarUrl ? { arena_avatar_url: cleanAvatarUrl } : {}),
    };
    return {
        profile,
        metadata: {
            ...profile,
            poker_alias: alias,
            birth_month: Number(data.birthMonth),
            age_18_confirmed: true,
        },
    };
}
