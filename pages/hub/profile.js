/**
 * PROFILE PAGE - SmarterPoker-Style Redirect
 * 
 * When users click "Profile", they see their own SmarterPoker-style public profile
 * (same view others see when visiting /hub/user/[username])
 * 
 * Edit functionality is at /hub/profile-edit
 * 
 * PERFORMANCE:
 * - Reads cached username from localStorage for instant redirect
 * - Falls back to Supabase query only if cache is cold
 * - Caches username on successful fetch for future visits
 */

import { useEffect, useState } from 'react';
import { useRouter } from 'next/router';
import { supabase } from '../../src/lib/supabase';

import SEOHead from '../../src/components/seo/SEOHead';
import TriviaReadinessCard from '../../src/components/trivia/TriviaReadinessCard';

const CACHE_KEY = 'sp-profile-username';

function ProfileRedirectBody() {
    const router = useRouter();
    const [loading, setLoading] = useState(true);
    const [authUserId, setAuthUserId] = useState(null);

    useEffect(() => {
        const redirectToProfile = async () => {
            try {
                // ── STEP 1: Get auth user from localStorage (instant, no network) ──
                let authUser = null;

                // Try unified storage key first
                const unifiedToken = localStorage.getItem('smarter-poker-auth');
                if (unifiedToken) {
                    try {
                        const tokenData = JSON.parse(unifiedToken);
                        authUser = tokenData?.user || null;
                    } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
                }

                // Fallback: legacy Supabase keys
                if (!authUser) {
                    const sbKeys = Object.keys(localStorage || {}).filter(k => k.startsWith('sb-') && k.endsWith('-auth-token'));
                    if (sbKeys.length > 0) {
                        try {
                            const tokenData = JSON.parse(localStorage.getItem(sbKeys[0]) || '{}');
                            authUser = tokenData?.user || null;
                        } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
                    }
                }

                if (!authUser) {
                    // Not logged in, redirect to login
                    router.replace('/auth/login?redirect=/hub/profile');
                    return;
                }
                setAuthUserId(authUser.id || null);

                // ── STEP 2: Check cached username (instant redirect) ──
                try {
                    const cached = localStorage.getItem(CACHE_KEY);
                    if (cached) {
                        const { userId, username, ts } = JSON.parse(cached);
                        // Use cache if same user and less than 24 hours old (username changes are rare)
                        if (userId === authUser.id && username && (Date.now() - ts) < 86400000) {
                            router.replace(`/hub/user/${username}`);
                            return;
                        }
                    }
                } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }

                // ── STEP 3: Fetch username from Supabase (network call) ──
                const { data: profile } = await supabase
                    .from('profiles')
                    .select('username')
                    .eq('id', authUser.id)
                    .maybeSingle();

                if (profile?.username) {
                    // Cache for next time
                    try {
                        localStorage.setItem(CACHE_KEY, JSON.stringify({
                            userId: authUser.id,
                            username: profile.username,
                            ts: Date.now()
                        }));
                    } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }

                    // Redirect to their SmarterPoker-style public profile
                    router.replace(`/hub/user/${profile.username}`);
                } else {
                    // No username set, go to edit page to set one
                    router.replace('/hub/profile-edit');
                }
            } catch (e) {
                console.warn('[Profile] Redirect error:', e);
                router.replace('/hub/profile-edit');
            }
        };

        redirectToProfile();
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    // Show Smarter.Poker logo while redirecting
    return (
        <div style={{
            minHeight: '100vh', width: '100%', maxWidth: '100vw', overflowX: 'hidden', boxSizing: 'border-box',
            background: '#0a0e1a',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            color: 'white'
        }}>
            <div style={{ textAlign: 'center' }}>
                {/* Smarter.Poker logo with pulse animation */}
                <img
                    src="/brand/smarter-poker-crest.webp"
                    alt="Smarter.Poker"
                    width={72}
                    height={72}
                    style={{
                        marginBottom: 16,
                        animation: 'profilePulse 1.5s ease-in-out infinite',
                    }}
                />
                <div style={{ opacity: 0.7, fontSize: 14 }}>Loading Your Profile...</div>
                <div style={{ marginTop: 20, maxWidth: 520, width: '100%', textAlign: 'left', padding: '0 16px', boxSizing: 'border-box' }}>
                    <TriviaReadinessCard signedIn={Boolean(authUserId)} />
                </div>
                <style>{`
                    @keyframes profilePulse {
                        0%, 100% { opacity: 1; transform: scale(1); }
                        50% { opacity: 0.6; transform: scale(0.95); }
                    }
                `}</style>
            </div>
        </div>
    );
}

/**
 * AEO phase 3 (2026-09-18): this page served 200 with no <title> and no
 * robots meta, so an engine saw a nameless page of nine words and had to
 * judge the site on it. A redirect shim, not a destination. It now names
 * itself and asks not to be indexed, which is what /hub/vip-
 * membership/manage already does.
 */
export default function ProfileRedirect() {
  return (
    <>
      <SEOHead
        title="Opening Your Profile"
        description="A Redirect That Sends A Signed In Player To Their Own Profile Page."
        canonical="/hub/profile"
        noindex
      />
      <ProfileRedirectBody />
    </>
  );
}
