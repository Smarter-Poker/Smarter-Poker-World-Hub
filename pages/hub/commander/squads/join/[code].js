/**
 * Squad Join Page - Join a squad via invite code
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import { useRouter } from 'next/router';
import SEOHead from '../../../../../src/components/seo/SEOHead';
import { Users, Loader2, CheckCircle, XCircle, ArrowLeft } from 'lucide-react';
import { useRequireAuth, getAccessToken, getFreshAccessToken } from '../../../../../src/lib/authUtils';
import useTrainingBus from '../../../../../src/hooks/useTrainingBus';
import { busEmit } from '../../../../../src/engine/EventBus';
import CommanderPageShell, { commanderPageLayout } from '../../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../../../src/lib/commander/usePlayerLocale';
import { extractSquadFromPayload } from '../../../../../src/lib/commander/squadHelpers.mjs';
import { normalizeSquadRecord } from '@smarter-poker/commander-shared/lib/commander/playerApiContracts';

export default function SquadJoinPage() {
  const router = useRouter();
  const { t } = usePlayerLocale();
  const rawCode = Array.isArray(router.query.code) ? router.query.code[0] : router.query.code;
  const inviteCode = typeof rawCode === 'string' && rawCode.trim() ? rawCode.trim() : '';

  const authRedirectPath = inviteCode
    ? `/hub/commander/squads/join/${encodeURIComponent(inviteCode)}`
    : '/hub/commander/squads';
  const { checking: authChecking } = useRequireAuth(authRedirectPath);
  useTrainingBus('squad-join');

  const [status, setStatus] = useState('loading');
  const [squad, setSquad] = useState(null);
  const [error, setError] = useState(null);
  const [joining, setJoining] = useState(false);
  const redirectTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (redirectTimerRef.current) clearTimeout(redirectTimerRef.current);
    };
  }, []);

  const resolveBearerToken = useCallback(async () => {
    const fresh = await getFreshAccessToken().catch(() => null);
    return fresh || getAccessToken() || null;
  }, []);

  useEffect(() => {
    if (!router.isReady || authChecking || !inviteCode) return undefined;
    const controller = new AbortController();

    (async () => {
      setStatus('loading');
      try {
        const token = await resolveBearerToken();
        const res = await fetch(`/api/commander/squads/join/${encodeURIComponent(inviteCode)}`, {
          signal: controller.signal,
          headers: token ? { Authorization: `Bearer ${token}` } : {},
          cache: 'no-store',
        });
        const data = await res.json().catch(() => ({}));
        if (controller.signal.aborted) return;

        const raw = extractSquadFromPayload(data) || data?.data?.squad || null;
        const normalized = raw
          ? normalizeSquadRecord({ ...raw, members: raw.members || raw.commander_waitlist_group_members || [] })
          : null;
        if (res.ok && data?.success && normalized) {
          setSquad(normalized);
          setStatus('found');
        } else {
          setError(data?.error?.message || (typeof data?.error === 'string' ? data.error : '') || 'Squad Not Found');
          setStatus('error');
        }
      } catch (err) {
        if (err?.name === 'AbortError') return;
        setError('Failed To Look Up Invite Code');
        setStatus('error');
      }
    })();

    return () => controller.abort();
  }, [router.isReady, inviteCode, authChecking, resolveBearerToken]);

  async function handleJoin() {
    if (!inviteCode) return;
    setJoining(true);
    try {
      const token = await resolveBearerToken();
      if (!token) {
        setError('Sign In Required To Join Squad');
        setStatus('error');
        return;
      }
      const res = await fetch(`/api/commander/squads/join/${encodeURIComponent(inviteCode)}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data?.success) {
        busEmit.dataMutated('squads');
        setStatus('joined');
        const squadId = data.data?.squad_id || data.data?.squad?.id || squad?.id || '';
        redirectTimerRef.current = setTimeout(() => {
          if (squadId) {
            router.push(`/hub/commander/squads/${encodeURIComponent(String(squadId))}`);
          } else {
            router.push('/hub/commander/squads');
          }
        }, 1200);
      } else {
        setError(data?.error?.message || (typeof data?.error === 'string' ? data.error : '') || 'Failed To Join');
        setStatus('error');
      }
    } catch {
      setError('Failed To Join Squad');
      setStatus('error');
    } finally {
      setJoining(false);
    }
  }

  const pageHead = (
    <SEOHead
      title="Join Squad"
      description="Smarter.Poker - The Future Of The Game."
      noindex={true}
    />
  );

  if (!router.isReady) return pageHead;

  return (
    <CommanderPageShell>
    <>
      {pageHead}
      <div className="cmd-page" style={{ fontFamily: 'Inter, sans-serif' }}>
        <div className="cmd-back-row">
          <button type="button" className="cmd-back-link" onClick={() => router.push('/hub/commander/squads')}>
            <ArrowLeft size={20} className="text-[#9FB3C8]" aria-hidden="true" />
            <span>Back</span>
          </button>
        </div>
        <header className="cmd-header-bar">
          <div className="max-w-lg mx-auto px-4 py-3 flex items-center gap-4">
            <h1 className="text-lg font-bold text-white">{t('squad_join_title')}</h1>
          </div>
        </header>

        <main className="max-w-lg mx-auto px-4 py-12 space-y-4">
          <div className="flex justify-end">
            <PlayerLocaleSwitcher />
          </div>
          <div className="cmd-panel cmd-corner-lights p-8 text-center">
            {status === 'loading' && (
              <>
                <Loader2 size={48} className="mx-auto text-[#22D3EE] animate-spin mb-4" />
                <p className="text-[#9FB3C8]">Looking Up Invite Code...</p>
              </>
            )}

            {status === 'found' && squad && (
              <>
                <div className="w-16 h-16 rounded-full bg-[#22D3EE]/20 flex items-center justify-center mx-auto mb-4">
                  <Users size={32} className="text-[#22D3EE]" />
                </div>
                <h2 className="text-xl font-bold text-white">{squad.name || 'Waitlist Squad'}</h2>
                {squad.venue_name && (
                  <p className="text-sm text-[#9FB3C8] mt-1">{squad.venue_name}</p>
                )}
                {(squad.stakes || squad.game_type) && (
                  <p className="text-sm text-[#22D3EE] font-medium mt-1">
                    {squad.stakes} {squad.game_type?.toUpperCase()}
                  </p>
                )}
                {squad.description && (
                  <p className="text-sm text-[#9FB3C8] mt-2">{squad.description}</p>
                )}
                <div className="text-sm text-[#9FB3C8] mt-3">
                  {squad.member_count || 0} Members
                </div>
                <button
                  type="button"
                  onClick={handleJoin}
                  disabled={joining}
                  className="cmd-btn cmd-btn-primary w-full h-12 justify-center font-medium mt-6 disabled:opacity-50"
                >
                  {joining ? 'Joining...' : 'Join Squad'}
                </button>
              </>
            )}

            {status === 'joined' && (
              <>
                <CheckCircle size={48} className="mx-auto text-[#38BDF8] mb-4" />
                <h2 className="text-xl font-bold text-white">Joined</h2>
                <p className="text-sm text-[#9FB3C8] mt-2">Redirecting To Your Squad...</p>
              </>
            )}

            {status === 'error' && (
              <>
                <XCircle size={48} className="mx-auto text-[#EF4444] mb-4" />
                <h2 className="text-xl font-bold text-white">Could Not Join</h2>
                <p className="text-sm text-[#EF4444] mt-2">{error}</p>
                <button
                  type="button"
                  onClick={() => router.push('/hub/commander/squads')}
                  className="cmd-btn cmd-btn-secondary mt-6"
                >
                  Back To Squads
                </button>
              </>
            )}
          </div>
        </main>
      </div>
    </>
    </CommanderPageShell>
  );
}

SquadJoinPage.getLayout = commanderPageLayout;
