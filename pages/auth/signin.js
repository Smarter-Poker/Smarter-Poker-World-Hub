/* ═══════════════════════════════════════════════════════════════════════════
   /auth/signin → /auth/login SAFETY-NET REDIRECT
   ─────────────────────────────────────────────────────────────────────────
   pages/auth/login.js has warned since Vanguard Silver that "a redirect
   exists at pages/auth/signin.js as a safety net" — but the file did not
   actually exist, so any link, bookmark, email, or agent that guessed
   /auth/signin got a 404 instead of the sign-in page. This file makes the
   comment true. It preserves the query string (?redirect=, ?provider=)
   so deep-links keep working through the bounce.

   Canonical sign-in page: /auth/login (do NOT move it here).
   ═══════════════════════════════════════════════════════════════════════════ */

import { safeRedirectPath } from '../../src/lib/security/safeRedirect.mjs';

const REDIRECT_QUERY_KEYS = new Set(['redirect', 'next', 'returnTo', 'callbackUrl']);

export async function getServerSideProps({ query }) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(query || {})) {
        const values = Array.isArray(v) ? v : (typeof v === 'string' ? [v] : []);
        for (const item of values) {
            if (typeof item !== 'string') continue;
            if (REDIRECT_QUERY_KEYS.has(k)) {
                const safe = safeRedirectPath(item, null);
                if (safe) params.append(k, safe);
            } else {
                params.append(k, item);
            }
        }
    }
    const qs = params.toString();
    return {
        redirect: {
            destination: `/auth/login${qs ? `?${qs}` : ''}`,
            permanent: false,
        },
    };
}

// Never rendered — getServerSideProps always redirects. Kept minimal so the
// page adds nothing to the client bundle beyond the route itself.
export default function SignInRedirect() {
    return null;
}
