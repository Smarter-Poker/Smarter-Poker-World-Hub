/**
 * /data-deletion — Public Data Deletion Instructions & Meta Callback Status Page.
 *
 * Serves two roles:
 *   1. Direct human-readable instructions for deleting a Smarter.Poker account
 *      and any data received from Facebook Login (App ID 838993589254717).
 *   2. Status tracker when opened with `?code=sp-del-...` from Meta's
 *      automated Data Deletion Callback response (`POST /api/auth/facebook-data-deletion`).
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../src/components/seo/SEOHead';
import { hubCollectionSchema } from '../src/lib/seo/hubPageSchema';
import { styles } from './terms';

const DATA_DELETION_SCHEMA = hubCollectionSchema({
  pageType: 'WebPage',
  path: '/data-deletion',
  name: 'Data Deletion Instructions | Smarter.Poker',
  description:
    'How To Delete Your Smarter.Poker Account And Any Data Shared Via Facebook Login, Or Check The Status Of A Data Deletion Confirmation Code.',
  trail: [['Data Deletion', '/data-deletion']],
});

const STATUS_COPY = {
  completed: 'Completed - Your Facebook-linked account data and uploaded avatars have been removed.',
  no_account_found: 'Completed - No active Smarter.Poker account matched this Facebook identifier.',
  queued: 'In Progress - Your request is logged and our support team is completing final settlement checks.',
  received: 'Received - Your deletion request has been logged and queued for processing.',
  failed: 'Action Needed - Please email support@smarter.poker with your confirmation code for immediate completion.',
};

export default function DataDeletionPage() {
  const router = useRouter();
  const rawCode = Array.isArray(router.query?.code) ? router.query.code[0] : router.query?.code;
  const confirmationCode = typeof rawCode === 'string' ? rawCode.trim() : '';

  const [lookupState, setLookupState] = useState({ loading: false, data: null, error: '' });

  useEffect(() => {
    if (!router.isReady || !confirmationCode) {
      setLookupState({ loading: false, data: null, error: '' });
      return;
    }
    let cancelled = false;
    setLookupState({ loading: true, data: null, error: '' });
    fetch(`/api/auth/facebook-data-deletion?code=${encodeURIComponent(confirmationCode)}`)
      .then(async (res) => {
        const json = await res.json().catch(() => ({}));
        if (cancelled) return;
        if (!res.ok || !json.found) {
          setLookupState({
            loading: false,
            data: null,
            error: json.error || 'No deletion request was found for that confirmation code.',
          });
          return;
        }
        setLookupState({ loading: false, data: json, error: '' });
      })
      .catch(() => {
        if (!cancelled) {
          setLookupState({
            loading: false,
            data: null,
            error: 'Unable to check status right now. Please contact support@smarter.poker.',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [router.isReady, confirmationCode]);

  return (
    <>
      <SEOHead
        title="Data Deletion Instructions"
        description="Delete Your Smarter.Poker Account And Facebook Login Data, Or Check The Live Status Of A Meta Data Deletion Confirmation Code."
        ogDescription="Delete Your Smarter.Poker Account And Facebook Login Data, Or Check Your Meta Deletion Confirmation Code Status."
        ogImageAlt="Smarter.Poker User Data Deletion Instructions"
        canonical="/data-deletion"
        jsonLd={DATA_DELETION_SCHEMA}
      />

      <div style={styles.container}>
        <div style={styles.backgroundGrid} />
        <div style={styles.glowEffect} />

        <header style={styles.header}>
          <Link href="/" style={styles.logo}>
            <div style={styles.logoOrb} />
            <span style={styles.logoText}>Smarter.Poker</span>
          </Link>
          <Link href="/privacy" style={styles.link}>
            Privacy Policy
          </Link>
        </header>

        <main style={styles.main}>
          <div style={styles.card}>
            <div style={styles.content}>
              <h1 style={styles.sectionTitle}>User Data Deletion Instructions</h1>

              {confirmationCode && (
                <section
                  role="status"
                  data-testid="data-deletion-status"
                  style={{
                    margin: '16px 0 24px',
                    padding: '16px 18px',
                    borderRadius: '10px',
                    border: '1px solid rgba(0, 212, 255, 0.35)',
                    background: 'rgba(0, 212, 255, 0.08)',
                  }}
                >
                  <p style={{ marginBottom: 8, fontWeight: 700, color: '#00D4FF' }}>
                    Confirmation Code: {confirmationCode}
                  </p>
                  {lookupState.loading && <p>Checking Deletion Request Status…</p>}
                  {!lookupState.loading && lookupState.error && <p>{lookupState.error}</p>}
                  {!lookupState.loading && lookupState.data && (
                    <>
                      <p style={{ marginBottom: 6 }}>
                        {STATUS_COPY[lookupState.data.status] || `Status: ${lookupState.data.status}`}
                      </p>
                      {lookupState.data.requested_at && (
                        <p style={{ fontSize: 13, opacity: 0.8 }}>
                          Requested: {new Date(lookupState.data.requested_at).toUTCString()}
                        </p>
                      )}
                    </>
                  )}
                </section>
              )}

              <p style={styles.paragraph}>
                Smarter.Poker (Operated By Smarter Software Inc.) Lets You Delete Your Account And
                All Personal Data - Including Any Name, Profile Picture, Or Email Shared Via
                Facebook Login - At Any Time Using Any Of The Options Below.
              </p>

              <h2 style={styles.subHeading}>Option 1: Delete Directly Inside Smarter.Poker</h2>
              <p style={styles.paragraph}>
                Sign In To Your Smarter.Poker Account, Open <strong>Settings → Account</strong>,
                And Select <strong>Close My Account</strong>. Account Deletion Removes Your
                Profile Details, Uploaded Photos, Mirrored Social Avatars, And Active Sessions.
              </p>

              <h2 style={styles.subHeading}>Option 2: Remove Via Facebook Settings</h2>
              <p style={styles.paragraph}>
                Open Facebook <strong>Settings &amp; Privacy → Settings → Apps And Websites</strong>,
                Select <strong>Smarter Poker</strong>, Click <strong>Remove</strong>, And Submit
                A Data Deletion Request. Meta Sends A Signed Request Directly To Our Automated
                Deletion Webhook And Provides A Confirmation Code You Can Check On This Page.
              </p>

              <h2 style={styles.subHeading}>Option 3: Email Privacy Support</h2>
              <p style={styles.paragraph}>
                Email{' '}
                <a href="mailto:support@smarter.poker" style={styles.link}>
                  Support@Smarter.Poker
                </a>{' '}
                From Your Account Email Address With The Subject line{' '}
                <strong>Data Deletion Request</strong>. Requests Are Verified And Completed Within
                30 Days In Accordance With GDPR, CCPA, And Meta Platform Terms.
              </p>
            </div>

            <div style={styles.footer}>
              <p style={styles.lastUpdated}>Last Updated: December 18, 2026</p>
              <p style={styles.contact}>
                Need Help?{' '}
                <a href="mailto:support@smarter.poker" style={styles.link}>
                  Support@Smarter.Poker
                </a>{' '}
                ·{' '}
                <Link href="/privacy" style={styles.link}>
                  Privacy Policy
                </Link>{' '}
                ·{' '}
                <Link href="/terms" style={styles.link}>
                  Terms Of Service
                </Link>
              </p>
            </div>
          </div>
        </main>
      </div>

      <style
        dangerouslySetInnerHTML={{
          __html: `
        * { box-sizing: border-box; margin: 0; padding: 0; }
        html, body {
          background: #0a1628;
          color: #e0e0e0;
          font-family: 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif;
          min-height: 100vh;
        }
        a { text-decoration: none; }
      `,
        }}
      />
    </>
  );
}
