import { applyRateLimit, LIMITS } from '../../../src/lib/apiRateLimit';
import { readSignupReferralBinding, clearSignupReferralBinding } from '../../../src/lib/signupReferralBinding';
import { canonicalSignupData } from '../../../src/lib/signupReferralAccount.mjs';
import { isSafeRelativePath } from '../../../src/lib/clubInvite';
import { resolveAnonKey, SUPABASE_URL_FALLBACK } from '../../../src/lib/supabaseKeys';

/** Forward the browser SDK's PKCE signup to GoTrue with the canonical first-touch referrer. */
export default async function handler(req, res) {
    res.setHeader('Cache-Control', 'private, no-store');
    if (req.method !== 'POST') { res.setHeader('Allow', 'POST'); return res.status(405).json({ msg: 'Method Not Allowed' }); }
    if (!applyRateLimit(req, res, LIMITS.write)) return;
    try {
        const body = req.body || {};
        if (typeof body.email !== 'string' || typeof body.password !== 'string') return res.status(400).json({ msg: 'Email And Password Are Required' });
        const referral = readSignupReferralBinding(req);
        const expected = body.data?.signup_referral_expected;
        if (expected && (!referral || String(expected).toUpperCase() !== String(referral.code).toUpperCase())) {
            return res.status(409).json({ msg: 'Your Referral Could Not Be Confirmed. Please Check The Code And Try Again.' });
        }
        const upstream = new URL('/auth/v1/signup', (process.env.NEXT_PUBLIC_SUPABASE_URL || SUPABASE_URL_FALLBACK).trim());
        if (req.query.redirect_to) {
            // Keep only the app callback and its supported query. Never forward an arbitrary callback origin.
            const supplied = new URL(req.query.redirect_to);
            const trusted = new Set(['https://smarter.poker', 'https://www.smarter.poker']);
            for (const host of [process.env.VERCEL_URL, process.env.VERCEL_BRANCH_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL]) {
                if (host && /^[a-z0-9.-]+$/i.test(host)) trusted.add(`https://${host}`);
            }
            const local = process.env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1', '[::1]'].includes(supplied.hostname);
            if ((!trusted.has(supplied.origin) && !local) || supplied.pathname !== '/auth/callback') {
                return res.status(400).json({ msg: 'Invalid Signup Callback' });
            }
            const callback = new URL('/auth/callback', supplied.origin);
            const next = supplied.searchParams.get('next');
            if (isSafeRelativePath(next)) callback.searchParams.set('next', next);
            for (const key of ['src', 'unlock']) {
                const value = supplied.searchParams.get(key);
                if (value && /^[a-z0-9._-]{1,64}$/i.test(value)) callback.searchParams.set(key, value);
            }
            upstream.searchParams.set('redirect_to', callback.toString());
        }
        const response = await fetch(upstream, { method: 'POST',
            headers: { 'Content-Type': 'application/json', apikey: resolveAnonKey(process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim()).key,
                ...(typeof req.headers['x-supabase-api-version'] === 'string' ? { 'X-Supabase-Api-Version': req.headers['x-supabase-api-version'] } : {}) },
            body: JSON.stringify({ email: body.email, password: body.password, data: canonicalSignupData(body.data, referral),
                code_challenge: body.code_challenge, code_challenge_method: body.code_challenge_method, gotrue_meta_security: body.gotrue_meta_security }),
        });
        const version = response.headers.get('x-supabase-api-version');
        if (version) res.setHeader('X-Supabase-Api-Version', version);
        const json = await response.json();
        const user = json.user || json;
        if (referral && response.ok && Array.isArray(user.identities) && user.identities.length && user.id) clearSignupReferralBinding(res);
        return res.status(response.status).json(json);
    } catch {
        return res.status(503).json({ msg: 'Signup Is Temporarily Unavailable. Please Try Again.' });
    }
}
