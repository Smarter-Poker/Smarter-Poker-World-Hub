/**
 * Squad Join Page - Join a squad via invite code
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 */
import { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import SEOHead from '../../../../../src/components/seo/SEOHead';
import { Users, Loader2, CheckCircle, XCircle, ArrowLeft } from 'lucide-react';
import { useRequireAuth, getAccessToken } from '../../../../../src/lib/authUtils';
import useTrainingBus from '../../../../../src/hooks/useTrainingBus';
import { busEmit } from '../../../../../src/engine/EventBus';
import CommanderPageShell, { commanderPageLayout } from '../../../../../src/components/commander/CommanderPageShell';
import { normalizeSquadRecord } from '@smarter-poker/commander-shared/lib/commander/playerApiContracts';

export default function SquadJoinPage() {
  const router = useRouter();
  const { code } = router.query;
  const { checking: authChecking } = useRequireAuth(`/hub/commander/squads/join/${code}`);
  useTrainingBus('squad-join');
  const [status, setStatus] = useState('loading');
  const [squad, setSquad] = useState(null);
  const [error, setError] = useState(null);
  const [joining, setJoining] = useState(false);

  useEffect(() => {
    if (authChecking || !code) return;
    fetchSquad();
  }, [code, authChecking]);

  // 2026-07-25 audit fix: this page was calling the HOME-GAMES join API - squad
  // invite codes never resolved. Lookup and join both live at
  // /api/commander/squads/join/[code] (GET returns {success,data:{squad}},
  // POST joins and returns {success,data:{squad_id}}).
  async function fetchSquad() {
    try {
      const token = getAccessToken();
      const res = await fetch(`/api/commander/squads/join/${encodeURIComponent(String(code))}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {}
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success && data.data?.squad) {
        const raw = data.data.squad;
        setSquad(normalizeSquadRecord({ ...raw, members: raw.members || raw.commander_waitlist_group_members || [] }));
        setStatus('found');
      } else {
        setError(data.error?.message || (typeof data.error === 'string' ? data.error : '') || 'Squad Not Found');
        setStatus('error');
      }
    } catch (err) {
      setError('Failed To Look Up Invite Code');
      setStatus('error');
    }
  }

  async function handleJoin() {
    setJoining(true);
    try {
      const token = getAccessToken();
      const res = await fetch(`/api/commander/squads/join/${encodeURIComponent(String(code))}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        busEmit.dataMutated('squads');
        setStatus('joined');
        const squadId = data.data?.squad_id || data.data?.squad?.id || squad?.id || '';
        setTimeout(() => {
          router.push(squadId ? `/hub/commander/squads/${squadId}` : '/hub/commander/squads');
        }, 1500);
      } else {
        setError(data.error?.message || (typeof data.error === 'string' ? data.error : '') || 'Failed To Join');
        setStatus('error');
      }
    } catch (err) {
      setError('Failed To Join Squad');
      setStatus('error');
    } finally {
      setJoining(false);
    }
  }


  // AEO phase 3 (2026-09-18): the head used to sit below this guard.
  // The guard is true on the server, so the branch a crawler always
  // takes returned nothing and the page served a 200 with no title and
  // zero words. The head is hoisted above it and returned from it, so
  // the page says what it is before it says it is still loading.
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
            <h1 className="text-lg font-bold text-white">Join Squad</h1>
          </div>
        </header>

        <main className="max-w-lg mx-auto px-4 py-12">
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
                <h2 className="text-xl font-bold text-white">{squad.name}</h2>
                {squad.venue_name && (
                  <p className="text-sm text-[#9FB3C8] mt-1">{squad.venue_name}</p>
                )}
                {squad.description && (
                  <p className="text-sm text-[#9FB3C8] mt-2">{squad.description}</p>
                )}
                <div className="text-sm text-[#9FB3C8] mt-3">
                  {squad.member_count || 0} Members
                </div>
                <button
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
                <CheckCircle size={48} className="mx-auto text-[#10B981] mb-4" />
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
