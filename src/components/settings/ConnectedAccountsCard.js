/**
 * Connected Accounts Card - Account Security Settings (`/hub/settings`).
 *
 * Lets an existing Smarter.Poker member link or unlink Facebook and Google
 * sign-in methods (`supabase.auth.linkIdentity` / `unlinkIdentity`) so players
 * who click a Facebook ad or Messenger link with a different email never end
 * up stranded in a duplicate account.
 *
 * Hardening invariants:
 * - Uses deduplicated FACEBOOK_OAUTH_SCOPES ('public_profile') so GoTrue
 *   requests clean `email public_profile`.
 * - Enforces Google WebView 403 guard inside Facebook/Messenger/Instagram IABs.
 * - Uses `skipBrowserRedirect: true` + `window.top.location.assign` so linking
 *   works cleanly even when Settings is hosted inside an iframe overlay.
 * - Refuses to unlink the user's final remaining login identity (`identities.length <= 1`).
 */
import { useEffect, useState, useCallback } from 'react';
import { supabase } from '../../lib/supabase';
import { getAuthUser } from '../../lib/authUtils';
import {
  FACEBOOK_OAUTH_SCOPES,
  detectInAppBrowser,
  googleBlockedInAppMessage,
} from '../../lib/auth/inAppBrowser.mjs';
import styles from './settingsStyles';

const MANAGED_PROVIDERS = [
  { id: 'facebook', label: 'Facebook', description: 'One-Tap Sign-In Inside Facebook And Messenger' },
  { id: 'google', label: 'Google', description: 'One-Tap Sign-In On Chrome And Safari' },
];

export default function ConnectedAccountsCard() {
  const [identities, setIdentities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyProvider, setBusyProvider] = useState('');
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');
  const [iabInfo, setIabInfo] = useState({ googleBlocked: false, appName: null });

  const loadIdentities = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const authClient = supabase?.auth;
      if (typeof authClient?.getUserIdentities === 'function') {
        const { data, error: idErr } = await authClient.getUserIdentities();
        if (idErr) throw idErr;
        setIdentities(Array.isArray(data?.identities) ? data.identities : []);
      } else {
        const cachedUser = getAuthUser();
        setIdentities(Array.isArray(cachedUser?.identities) ? cachedUser.identities : []);
      }
    } catch (err) {
      setError(err?.message || 'Could Not Load Connected Accounts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadIdentities();
    if (typeof window !== 'undefined' && typeof detectInAppBrowser === 'function') {
      setIabInfo(detectInAppBrowser(window.navigator?.userAgent || ''));
    }
  }, [loadIdentities]);

  const handleLink = async (providerId) => {
    if (busyProvider) return;
    setError('');
    setFeedback('');
    if (providerId === 'google' && iabInfo?.googleBlocked) {
      setError(googleBlockedInAppMessage(iabInfo));
      return;
    }
    if (typeof supabase?.auth?.linkIdentity !== 'function') {
      setError('Account Linking Is Unavailable In This Browser Session.');
      return;
    }
    setBusyProvider(providerId);
    try {
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://smarter.poker';
      const redirectTo = `${origin}/auth/callback?next=${encodeURIComponent('/hub/settings?section=account')}`;
      const { data, error: linkErr } = await supabase.auth.linkIdentity({
        provider: providerId,
        options: {
          redirectTo,
          skipBrowserRedirect: true,
          scopes: providerId === 'facebook' ? FACEBOOK_OAUTH_SCOPES : undefined,
          queryParams: providerId === 'google' ? { prompt: 'select_account' } : undefined,
        },
      });
      if (linkErr) throw linkErr;
      if (!data?.url) throw new Error('Could Not Start Account Connection.');
      try {
        if (window.top && window.top !== window) {
          window.top.location.assign(data.url);
          return;
        }
      } catch {
        /* cross-origin frame fallback */
      }
      window.location.assign(data.url);
    } catch (err) {
      setError(err?.message || 'Could Not Connect This Sign-In Method.');
      setBusyProvider('');
    }
  };

  const handleUnlink = async (identity) => {
    if (busyProvider || !identity) return;
    setError('');
    setFeedback('');
    if (identities.length <= 1) {
      setError('Keep At Least One Sign-In Method Connected So You Do Not Lose Account Access.');
      return;
    }
    if (typeof supabase?.auth?.unlinkIdentity !== 'function') {
      setError('Disconnecting Accounts Is Unavailable In This Browser Session.');
      return;
    }
    setBusyProvider(identity.provider);
    try {
      const { error: unlinkErr } = await supabase.auth.unlinkIdentity(identity);
      if (unlinkErr) throw unlinkErr;
      setFeedback('Sign-In Method Disconnected.');
      await loadIdentities();
    } catch (err) {
      setError(err?.message || 'Could Not Disconnect This Sign-In Method.');
    } finally {
      setBusyProvider('');
    }
  };

  return (
    <div style={styles.card} data-testid="connected-accounts-card">
      <h3 style={styles.cardTitle}>Connected Accounts</h3>
      <p style={{ ...styles.settingDesc, marginTop: -8, marginBottom: 12 }}>
        Link Facebook Or Google To Sign In To This Same Account Across Every Browser Without Creating A Duplicate.
      </p>

      {error && (
        <div
          role="alert"
          style={{
            padding: '10px 12px',
            borderRadius: 8,
            marginBottom: 12,
            background: 'rgba(255, 71, 87, 0.12)',
            border: '1px solid rgba(255, 71, 87, 0.4)',
            color: '#ff979e',
            fontSize: 13,
          }}
        >
          {error}
        </div>
      )}

      {feedback && (
        <div
          role="status"
          style={{
            padding: '10px 12px',
            borderRadius: 8,
            marginBottom: 12,
            background: 'rgba(29, 155, 240, 0.14)',
            border: '1px solid rgba(29, 155, 240, 0.45)',
            color: '#95dcfe',
            fontSize: 13,
          }}
        >
          {feedback}
        </div>
      )}

      {loading ? (
        <p style={styles.settingDesc}>Loading Connected Accounts…</p>
      ) : (
        MANAGED_PROVIDERS.map((provider, idx) => {
          const linked = identities.find((item) => item?.provider === provider.id);
          const linkedEmail = linked?.identity_data?.email || '';
          const canUnlink = Boolean(linked) && identities.length > 1;
          const isBusy = busyProvider === provider.id;

          return (
            <div
              key={provider.id}
              data-testid={`connected-account-${provider.id}`}
              style={{
                ...styles.settingRow,
                ...(idx === MANAGED_PROVIDERS.length - 1 ? { borderBottom: 'none', paddingBottom: 4 } : {}),
              }}
            >
              <div style={styles.settingInfo}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={styles.settingLabel}>{provider.label}</span>
                  {linked && (
                    <span
                      style={{
                        fontSize: 11,
                        fontWeight: 700,
                        color: '#95dcfe',
                        background: 'rgba(29, 155, 240, 0.18)',
                        border: '1px solid rgba(29, 155, 240, 0.45)',
                        borderRadius: 999,
                        padding: '2px 8px',
                      }}
                    >
                      Connected
                    </span>
                  )}
                </div>
                <span style={styles.settingDesc}>
                  {linked ? (linkedEmail || provider.description) : provider.description}
                </span>
              </div>

              {linked ? (
                <button
                  type="button"
                  disabled={!canUnlink || Boolean(busyProvider)}
                  onClick={() => handleUnlink(linked)}
                  title={canUnlink ? `Disconnect ${provider.label}` : 'Add Another Sign-In Method Before Disconnecting'}
                  style={{
                    ...styles.secondaryButton,
                    opacity: canUnlink ? 1 : 0.45,
                    cursor: canUnlink ? 'pointer' : 'not-allowed',
                  }}
                >
                  {isBusy ? 'Updating…' : 'Disconnect'}
                </button>
              ) : (
                <button
                  type="button"
                  disabled={Boolean(busyProvider)}
                  onClick={() => handleLink(provider.id)}
                  style={styles.secondaryButton}
                >
                  {isBusy ? 'Connecting…' : `Connect ${provider.label}`}
                </button>
              )}
            </div>
          );
        })
      )}
    </div>
  );
}
