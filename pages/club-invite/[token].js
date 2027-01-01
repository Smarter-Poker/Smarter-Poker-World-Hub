/**
 * Club Commander Member Invite Landing & Claim Page
 * Route: /club-invite/[token]
 *
 * Resolves a Club Commander member invitation token, persists it across the
 * auth flow, and either auto-connects a signed-in Smarter.Poker account or
 * guides a new / returning member into /auth/signup or /auth/login.
 */
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import SEOHead from '../../src/components/seo/SEOHead';
import { supabase } from '../../src/lib/supabase';
import {
  ensureAuthReady,
  getAccessToken,
  getFreshAccessToken,
} from '../../src/lib/authUtils';
import {
  claimPendingCommanderInvite,
  clearPendingCommanderInvite,
  isCommanderInviteToken,
  safeCommanderClubPath,
  safePostAuthInvitePath,
  savePendingCommanderInvite,
} from '../../src/lib/commanderMemberInvite';

function formatLocation(club) {
  const parts = [club?.city, club?.state].filter((v) => typeof v === 'string' && v.trim());
  return parts.length ? parts.join(', ') : null;
}

export default function ClubMemberInvitePage() {
  const router = useRouter();
  const [view, setView] = useState('loading'); // loading | claiming | connected | welcome | claimed | restricted | expired | not_found | error
  const [invite, setInvite] = useState(null);
  const [claimResult, setClaimResult] = useState(null);
  const [claimedByOther, setClaimedByOther] = useState(false);
  const [claimConflictCode, setClaimConflictCode] = useState(null);
  const [signingOut, setSigningOut] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [attempt, setAttempt] = useState(0);

  const rawToken = Array.isArray(router.query?.token) ? router.query.token[0] : router.query?.token;
  const token = typeof rawToken === 'string' ? rawToken.trim() : '';

  useEffect(() => {
    if (!router.isReady) return undefined;
    let cancelled = false;

    const run = async () => {
      setErrorMessage('');
      setClaimedByOther(false);
      setClaimConflictCode(null);

      if (!token || !isCommanderInviteToken(token)) {
        if (!cancelled) setView('not_found');
        return;
      }

      setView('loading');
      try {
        // public-api: invite preview resolves token metadata without auth
        const resolveRes = await fetch(
          `/api/commander-invite/resolve?token=${encodeURIComponent(token)}`,
          { method: 'GET', cache: 'no-store' }
        );
        if (cancelled) return;

        if (resolveRes.status === 404) {
          clearPendingCommanderInvite();
          setView('not_found');
          return;
        }

        const resolved = await resolveRes.json().catch(() => null);
        if (cancelled) return;

        if (!resolveRes.ok || !resolved?.ok) {
          setErrorMessage('We Could Not Verify This Club Invitation Right Now. Please Try Again.');
          setView('error');
          return;
        }

        setInvite(resolved);

        if (resolved.status === 'expired') {
          clearPendingCommanderInvite();
          setView('expired');
          return;
        }

        if (resolved.status === 'restricted') {
          clearPendingCommanderInvite();
          setView('restricted');
          return;
        }

        // Persist token before checking auth so signup/login can always claim it.
        if (resolved.status === 'valid') {
          savePendingCommanderInvite(token);
        }

        // Check current Supabase session using the repo's resilient auth wrapper.
        const authUser = await ensureAuthReady(supabase);
        if (cancelled) return;

        const accessToken = authUser?.id
          ? (await getFreshAccessToken()) || getAccessToken()
          : null;
        if (cancelled) return;

        if (accessToken) {
          setView('claiming');
          const claimed = await claimPendingCommanderInvite(accessToken, { token });
          if (cancelled) return;

          if (claimed?.ok) {
            setClaimResult(claimed);
            setView('connected');
            return;
          }

          if (claimed?.requiresMfa === true) {
            savePendingCommanderInvite(token);
            const returnPath = `/club-invite/${encodeURIComponent(token)}`;
            router.replace(`/auth/mfa?redirect=${encodeURIComponent(returnPath)}`);
            return;
          }

          if (claimed?.httpStatus === 403 || claimed?.status === 'restricted') {
            clearPendingCommanderInvite();
            setView('restricted');
            return;
          }

          if (claimed?.httpStatus === 409) {
            setClaimConflictCode(claimed?.code || null);
            setClaimedByOther(true);
            setView('claimed');
            return;
          }

          if (claimed?.httpStatus === 410) {
            setView('expired');
            return;
          }

          if (claimed?.httpStatus === 404) {
            setView('not_found');
            return;
          }

          // If the token expired or was revoked (401), fall back cleanly to the signed-out view.
          if (claimed?.httpStatus === 401) {
            if (resolved.status === 'claimed') {
              setView('claimed');
            } else {
              savePendingCommanderInvite(token);
              setView('welcome');
            }
            return;
          }

          setErrorMessage('We Could Not Finish Connecting Your Account Right Now. Please Try Again.');
          setView('error');
          return;
        }

        if (resolved.status === 'claimed') {
          setView('claimed');
          return;
        }

        setView('welcome');
      } catch (_err) {
        if (!cancelled) {
          setErrorMessage('Unable To Reach Smarter.Poker Right Now. Please Check Your Connection And Try Again.');
          setView('error');
        }
      }
    };

    run();
    return () => {
      cancelled = true;
    };
  }, [router.isReady, token, attempt]);

  const clubName = claimResult?.club_name || invite?.club?.name || 'Your Poker Club';
  const clubLocation = formatLocation(invite?.club);
  const memberFirstName = invite?.member?.firstName || null;
  const memberEmailHint = invite?.member?.emailHint || null;
  const memberEmail = invite?.member?.email || null;
  const inviteReturnPath = token ? `/club-invite/${encodeURIComponent(token)}` : '/hub';
  const signupHref = `/auth/signup?redirect=${encodeURIComponent(inviteReturnPath)}`;
  const loginHref = `/auth/login?redirect=${encodeURIComponent(inviteReturnPath)}`;
  const profileEditUrl = safePostAuthInvitePath(claimResult?.profile_edit_url) || '/hub/profile-edit?welcome=club';
  const clubUrl = safeCommanderClubPath(claimResult?.club_url);
  const clubsUrl = safeCommanderClubPath(claimResult?.clubs_url) || '/hub/social-pages?tab=following';

  const handleStartSignup = () => {
    if (token) savePendingCommanderInvite(token);
    if (memberEmail) {
      try {
        window.sessionStorage?.setItem('signup_email_prefill', memberEmail);
      } catch {
        /* storage unavailable in private mode */
      }
    }
    router.push(signupHref);
  };

  const handleStartLogin = () => {
    if (token) savePendingCommanderInvite(token);
    if (memberEmail) {
      try {
        window.sessionStorage?.setItem('login_email_prefill', memberEmail);
      } catch {
        /* storage unavailable in private mode */
      }
    }
    router.push(loginHref);
  };

  const handleSignOutAndSwitch = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await supabase.auth.signOut({ scope: 'local' });
    } catch {
      /* continue to sign in even if local sign-out throws */
    }
    if (token) savePendingCommanderInvite(token);
    router.push(loginHref);
  };

  const pageTitle = invite?.club?.name
    ? `${invite.club.name} Club Invitation | Smarter.Poker`
    : 'Club Member Invitation | Smarter.Poker';

  return (
    <>
      <SEOHead
        title={pageTitle}
        description="Accept Your Poker Club Invitation To Connect Your Smarter.Poker Account And Customize Your Player Profile."
        ogDescription="Accept Your Poker Club Invitation To Connect Your Smarter.Poker Account And Customize Your Player Profile."
        ogImageAlt={pageTitle}
        canonical="/club-invite"
        noindex
      />

      <main className="ci-page">
        <article className="ci-card" aria-live="polite">
          <header className="ci-mast">
            <Link href="/" className="ci-wordmark">
              Smarter.Poker
            </Link>
            <span className="ci-tag">Club Invitation</span>
          </header>

          {(view === 'loading' || view === 'claiming') && (
            <section className="ci-body ci-center">
              <div className="ci-spinner" aria-hidden="true" />
              <h1 className="ci-title">
                {view === 'claiming' ? `Connecting You To ${clubName}...` : 'Loading Your Club Invitation...'}
              </h1>
              <p className="ci-sub">
                Please Wait A Moment While We Verify Your Invitation Details.
              </p>
            </section>
          )}

          {view === 'connected' && (
            <section className="ci-body">
              <div className="ci-badge ci-badge-success">Club Connected</div>
              <h1 className="ci-title">{`You're Connected To ${clubName}!`}</h1>
              {clubLocation && <p className="ci-location">{clubLocation}</p>}
              <p className="ci-sub">
                Your Club Membership Is Now Linked To Your Smarter.Poker Account And You Are Automatically Following {clubName}.
              </p>
              <div className="ci-actions">
                {clubUrl && (
                  <Link href={clubUrl} className="ci-btn ci-btn-primary">
                    Open Club Page
                  </Link>
                )}
                <Link
                  href={profileEditUrl}
                  className={clubUrl ? 'ci-btn ci-btn-secondary' : 'ci-btn ci-btn-primary'}
                >
                  Edit Profile Photo
                </Link>
                <Link href={clubsUrl} className="ci-btn ci-btn-secondary">
                  View My Clubs
                </Link>
              </div>
            </section>
          )}

          {view === 'welcome' && (
            <section className="ci-body">
              <div className="ci-badge ci-badge-cyan">Official Club Invitation</div>
              {memberFirstName && (
                <p className="ci-kicker">
                  Hi <strong>{memberFirstName}</strong>, Your Club Invited You To Smarter.Poker
                </p>
              )}
              <h1 className="ci-title">Welcome To {clubName}!</h1>
              {clubLocation && <p className="ci-location">{clubLocation}</p>}
              <p className="ci-sub">
                Create Your Free Smarter.Poker Account To Automatically Connect With {clubName}, Follow Club Announcements, And Customize Your Profile Picture.
              </p>
              {memberEmailHint && (
                <div className="ci-meta-box">
                  Invitation Prepared For <strong>{memberEmailHint}</strong>
                </div>
              )}
              <div className="ci-actions">
                <button
                  type="button"
                  className="ci-btn ci-btn-primary"
                  onClick={handleStartSignup}
                >
                  Create Smarter.Poker Account
                </button>
                <button
                  type="button"
                  className="ci-btn ci-btn-secondary"
                  onClick={handleStartLogin}
                >
                  Already Have An Account? Sign In
                </button>
              </div>
            </section>
          )}

          {view === 'claimed' && (
            <section className="ci-body">
              <div className="ci-badge ci-badge-amber">
                {claimConflictCode === 'ALREADY_LINKED_AT_VENUE'
                  ? 'Account Already Linked'
                  : 'Invitation Already Claimed'}
              </div>
              <h1 className="ci-title">
                {claimConflictCode === 'ALREADY_LINKED_AT_VENUE'
                  ? 'Your Account Is Already Linked At This Club'
                  : 'This Invitation Has Already Been Claimed'}
              </h1>
              {clubLocation && <p className="ci-location">{clubName} · {clubLocation}</p>}
              <p className="ci-sub">
                {claimConflictCode === 'ALREADY_LINKED_AT_VENUE'
                  ? `Your Signed-In Smarter.Poker Account Is Already Linked To Another Member Profile At ${clubName}. Sign Out To Switch To A Different Account, Or Ask The Club Front Desk For Help.`
                  : claimedByOther
                    ? `This Invitation Link For ${clubName} Is Already Linked To Another Smarter.Poker Account. Sign Out To Switch Accounts, Or Ask Your Club Front Desk If You Need A Fresh Invitation.`
                    : `This Invitation Link For ${clubName} Has Already Been Connected. Sign In To Your Smarter.Poker Account To View Your Club And Profile.`}
              </p>
              <div className="ci-actions">
                {claimedByOther ? (
                  <>
                    <button
                      type="button"
                      className="ci-btn ci-btn-primary"
                      onClick={handleSignOutAndSwitch}
                      disabled={signingOut}
                    >
                      {signingOut ? 'Signing Out...' : 'Sign Out & Switch Account'}
                    </button>
                    <Link href="/hub" className="ci-btn ci-btn-secondary">
                      Go To Smarter.Poker Hub
                    </Link>
                  </>
                ) : (
                  <>
                    <button
                      type="button"
                      className="ci-btn ci-btn-primary"
                      onClick={handleStartLogin}
                    >
                      Sign In To Smarter.Poker
                    </button>
                    <Link href="/hub" className="ci-btn ci-btn-secondary">
                      Go To Smarter.Poker
                    </Link>
                  </>
                )}
              </div>
            </section>
          )}

          {view === 'restricted' && (
            <section className="ci-body">
              <div className="ci-badge ci-badge-amber">Membership Restricted</div>
              <h1 className="ci-title">Club Membership Restricted</h1>
              {clubLocation && <p className="ci-location">{clubName} · {clubLocation}</p>}
              <p className="ci-sub">
                Please Contact The Poker Room Staff For Assistance.
              </p>
              <div className="ci-actions">
                <Link href="/hub" className="ci-btn ci-btn-primary">
                  Go To Smarter.Poker
                </Link>
              </div>
            </section>
          )}

          {view === 'expired' && (
            <section className="ci-body">
              <div className="ci-badge ci-badge-amber">Invitation Expired</div>
              <h1 className="ci-title">This Invitation Link Has Expired</h1>
              {clubLocation && <p className="ci-location">{clubName} · {clubLocation}</p>}
              <p className="ci-sub">
                This Invitation Link For {clubName} Is No Longer Active. Ask The Front Desk At {clubName} To Send You A New Invitation Link.
              </p>
              <div className="ci-actions">
                <Link href="/hub" className="ci-btn ci-btn-primary">
                  Go To Smarter.Poker
                </Link>
                <Link href="/auth/login" className="ci-btn ci-btn-secondary">
                  Sign In
                </Link>
              </div>
            </section>
          )}

          {view === 'not_found' && (
            <section className="ci-body">
              <div className="ci-badge ci-badge-muted">Invitation Not Found</div>
              <h1 className="ci-title">We Could Not Find That Invitation</h1>
              <p className="ci-sub">
                This Invitation Link May Be Incomplete Or No Longer Valid. Please Check Your Email Or Ask Your Club Desk For A Fresh Invitation Link.
              </p>
              <div className="ci-actions">
                <Link href="/hub" className="ci-btn ci-btn-primary">
                  Go To Smarter.Poker
                </Link>
                <Link href="/auth/login" className="ci-btn ci-btn-secondary">
                  Sign In
                </Link>
              </div>
            </section>
          )}

          {view === 'error' && (
            <section className="ci-body">
              <div className="ci-badge ci-badge-amber">Temporary Issue</div>
              <h1 className="ci-title">Unable To Load Club Invitation</h1>
              <p className="ci-sub">
                {errorMessage || 'Something Went Wrong While Loading Your Invitation. Please Try Again.'}
              </p>
              <div className="ci-actions">
                <button
                  type="button"
                  className="ci-btn ci-btn-primary"
                  onClick={() => setAttempt((n) => n + 1)}
                >
                  Try Again
                </button>
                <Link href="/hub" className="ci-btn ci-btn-secondary">
                  Go To Smarter.Poker
                </Link>
              </div>
            </section>
          )}
        </article>
      </main>

      <style jsx>{`
        .ci-page {
          box-sizing: border-box;
          min-height: 100svh;
          padding: clamp(16px, 4vw, 48px);
          display: grid;
          place-items: center;
          background: radial-gradient(ellipse at 50% 20%, #15395a 0%, #091625 54%, #030811 100%);
          color: #f2f7ff;
          font-family: Inter, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        }
        .ci-card {
          width: min(100%, 580px);
          min-width: 0;
          overflow: hidden;
          border-radius: 18px;
          border: 1.5px solid rgba(134, 218, 255, 0.28);
          background: linear-gradient(180deg, #0e1e33 0%, #08121f 100%);
          box-shadow: 0 24px 70px rgba(1, 5, 11, 0.72), inset 0 1px 0 rgba(255, 255, 255, 0.14);
        }
        .ci-mast {
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 12px;
          padding: 16px 24px;
          border-bottom: 1px solid rgba(114, 152, 184, 0.28);
          background: linear-gradient(180deg, #182b40 0%, #0d1a2a 100%);
        }
        .ci-mast :global(.ci-wordmark) {
          color: #edf7ff;
          font-size: 17px;
          font-weight: 900;
          font-style: italic;
          letter-spacing: -0.04em;
          text-decoration: none;
        }
        .ci-tag {
          color: #9dc5e2;
          font-size: 11px;
          font-weight: 700;
          text-transform: uppercase;
          letter-spacing: 0.14em;
        }
        .ci-body {
          padding: clamp(24px, 5vw, 38px) clamp(20px, 5vw, 36px);
        }
        .ci-center {
          display: flex;
          flex-direction: column;
          align-items: center;
          text-align: center;
          padding-top: 44px;
          padding-bottom: 44px;
        }
        .ci-spinner {
          width: 40px;
          height: 40px;
          border-radius: 50%;
          border: 3px solid rgba(0, 212, 255, 0.2);
          border-top-color: #00d4ff;
          animation: ciSpin 0.85s linear infinite;
          margin-bottom: 20px;
        }
        @keyframes ciSpin {
          to {
            transform: rotate(360deg);
          }
        }
        .ci-badge {
          display: inline-flex;
          align-items: center;
          padding: 5px 12px;
          border-radius: 999px;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.04em;
          margin-bottom: 16px;
        }
        .ci-badge-cyan {
          background: rgba(0, 212, 255, 0.12);
          border: 1px solid rgba(0, 212, 255, 0.42);
          color: #7ee8ff;
        }
        .ci-badge-success {
          background: rgba(16, 185, 129, 0.14);
          border: 1px solid rgba(52, 211, 153, 0.45);
          color: #6ee7b7;
        }
        .ci-badge-amber {
          background: rgba(134, 218, 255, 0.14);
          border: 1px solid rgba(134, 218, 255, 0.45);
          color: #86daff;
        }
        .ci-badge-muted {
          background: rgba(148, 163, 184, 0.14);
          border: 1px solid rgba(148, 163, 184, 0.36);
          color: #cbd5e1;
        }
        .ci-kicker {
          margin: 0 0 8px;
          font-size: 14px;
          color: #a9cce3;
        }
        .ci-kicker strong {
          color: #ffffff;
        }
        .ci-title {
          margin: 0;
          font-size: clamp(24px, 5vw, 32px);
          font-weight: 800;
          line-height: 1.18;
          letter-spacing: -0.02em;
          color: #f4f9ff;
        }
        .ci-location {
          margin: 8px 0 0;
          font-size: 14px;
          font-weight: 600;
          color: #79c7f2;
        }
        .ci-sub {
          margin: 14px 0 0;
          font-size: 15px;
          line-height: 1.6;
          color: #bed0e1;
        }
        .ci-meta-box {
          margin-top: 18px;
          padding: 12px 14px;
          border-radius: 10px;
          border: 1px solid rgba(114, 152, 184, 0.28);
          background: rgba(15, 34, 56, 0.65);
          font-size: 13px;
          color: #c5d8ea;
        }
        .ci-meta-box strong {
          color: #ffffff;
        }
        .ci-actions {
          display: flex;
          flex-direction: column;
          gap: 12px;
          margin-top: 26px;
        }
        .ci-actions :global(.ci-btn),
        .ci-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          width: 100%;
          min-height: 48px;
          padding: 12px 20px;
          border-radius: 10px;
          font-size: 15px;
          font-weight: 700;
          text-align: center;
          text-decoration: none;
          cursor: pointer;
          box-sizing: border-box;
          transition: filter 0.15s ease, transform 0.15s ease;
        }
        .ci-actions :global(.ci-btn-primary),
        .ci-btn-primary {
          color: #ffffff;
          border: 1px solid #8ed6ff;
          background: linear-gradient(180deg, #287ed7 0%, #1057b3 58%, #0d499d 100%);
          box-shadow: inset 0 1px 0 rgba(192, 234, 255, 0.65), 0 6px 16px rgba(3, 13, 27, 0.55);
        }
        .ci-actions :global(.ci-btn-secondary),
        .ci-btn-secondary {
          color: #e4f0fb;
          border: 1px solid #526e88;
          background: linear-gradient(180deg, #1d3247 0%, #102032 100%);
        }
        .ci-actions :global(.ci-btn:hover),
        .ci-btn:hover {
          filter: brightness(1.12);
        }
        .ci-actions :global(.ci-btn:focus-visible),
        .ci-btn:focus-visible {
          outline: 3px solid #9be8ff;
          outline-offset: 2px;
        }
      `}</style>
    </>
  );
}
