/**
 * Player Session History Page
 * View past poker sessions, share cryptographically verified Brag Cards,
 * and 1-tap sync completed sessions into the World Hub Bankroll Tracker.
 * Dark industrial #SMARTERDESIGN theme, zero emojis, zero em/en-dashes, Title Case
 */
import React, { useState, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import useSWR from 'swr';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import {
  History,
  Clock,
  DollarSign,
  TrendingUp,
  FileText,
  ChevronRight,
  Share2,
  Wallet,
  CheckCircle,
  Loader2,
  AlertCircle,
  Printer,
} from 'lucide-react';
import SkeletonLoader from '../../../../src/components/ui/SkeletonLoader';
import { usePersistedState } from '../../../../src/hooks/usePersistedState';
import { useRequireAuth, getAccessToken, getFreshAccessToken } from '../../../../src/lib/authUtils';
import { supabase } from '../../../../src/lib/supabase';
import useTrainingBus from '../../../../src/hooks/useTrainingBus';
import { busEmit } from '../../../../src/engine/EventBus';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';
import { tPlayer } from '../../../../src/lib/commander/playerLocaleCatalog';
import PostSessionGtoFlywheelCard from '../../../../src/components/commander/player/PostSessionGtoFlywheelCard';

const BragCardModal = dynamic(() => import('../../../../src/components/commander/BragCardModal'), {
  ssr: false,
});
const PlayerReceiptWalletAndVerifierCard = dynamic(
  () => import('../../../../src/components/commander/player/PlayerReceiptWalletAndVerifierCard'),
  { ssr: false }
);

const HISTORY_LEDGER_PRINT_CSS = `
@media print {
  @page { margin: 12mm; }
  html, body, .cmd-page, .cmd-panel, .cmd-inset, header.cmd-header-full, header.cmd-header-bar {
    background: #FFFFFF !important;
    background-color: #FFFFFF !important;
    background-image: none !important;
    color: #000000 !important;
    box-shadow: none !important;
    text-shadow: none !important;
  }
  .cmd-page *, .cmd-panel *, .cmd-inset * {
    color: #000000 !important;
    border-color: #999999 !important;
    box-shadow: none !important;
    text-shadow: none !important;
  }
  .cmd-panel, .cmd-inset, [data-testid^="commander-session-card-"], [data-testid^="signed-receipt-row-"], tr {
    border: 1px solid #999999 !important;
    break-inside: avoid;
    page-break-inside: avoid;
  }
  nav, footer, .cmd-back-row, .sd-header-help, .sd-header-scene-img, [data-no-print="true"], .print\\:hidden, button {
    display: none !important;
  }
  [class*="overflow-"], [class*="max-h-"], .cmd-page, .cmd-panel, main {
    max-height: none !important;
    overflow: visible !important;
  }
}
`;
import {
  buildBankrollSessionImportPayload,
  extractSyncedCommanderSessionIds,
  cleanCommanderSessionRefId,
} from '../../../../src/lib/commander/ecosystemHelpers.mjs';

function SessionCard({
  session,
  isSyncedToBankroll,
  onShareBragCard,
  onConfirmBankrollSync,
  tr,
}) {
  const translate = typeof tr === 'function' ? tr : (_k, fb) => fb;
  const checkIn = new Date(session.check_in_at);
  const duration = session.total_time_minutes || 0;
  const hours = Math.floor(duration / 60);
  const minutes = duration % 60;
  const isCompleted = session.status !== 'active';

  const initialCashOut =
    session.cash_out != null && Number.isFinite(Number(session.cash_out))
      ? String(session.cash_out)
      : session.total_cashout != null && Number.isFinite(Number(session.total_cashout))
        ? String(session.total_cashout)
        : '';

  const [promptOpen, setPromptOpen] = useState(false);
  const [cashOutInput, setCashOutInput] = useState(initialCashOut);
  const [syncBusy, setSyncBusy] = useState(false);
  const [syncError, setSyncError] = useState(null);

  const handleSyncSubmit = async (e) => {
    e.preventDefault();
    if (syncBusy || isSyncedToBankroll) return;
    setSyncError(null);

    const built = buildBankrollSessionImportPayload(session, cashOutInput);
    if (!built.ok) {
      setSyncError(built.error);
      return;
    }

    setSyncBusy(true);
    try {
      const result = await onConfirmBankrollSync(session, built.payload);
      if (result?.ok) {
        setPromptOpen(false);
      } else {
        setSyncError(result?.error || 'Could Not Sync Session To Bankroll');
      }
    } finally {
      setSyncBusy(false);
    }
  };

  return (
    <div className="cmd-panel p-4" data-testid={`commander-session-card-${session.id}`}>
      <div className="flex items-start justify-between mb-3">
        <div>
          <p className="font-semibold text-white">
            {session.venue_name || session.poker_venues?.name || 'Poker Room'}
          </p>
          <p className="text-sm text-[#9FB3C8]">
            {checkIn.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}
          </p>
        </div>
        <span className={
          session.status === 'active'
            ? 'cmd-badge cmd-badge-live'
            : 'cmd-badge cmd-badge-chrome'
        }>
          {session.status === 'active' ? 'In Progress' : 'Completed'}
        </span>
      </div>

      <div className="grid grid-cols-3 gap-4 text-sm">
        <div>
          <p className="text-[#9FB3C8] flex items-center gap-1">
            <Clock className="w-4 h-4" />
            Duration
          </p>
          <p className="font-semibold text-white">
            {hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`}
          </p>
        </div>
        <div>
          <p className="text-[#9FB3C8] flex items-center gap-1">
            <DollarSign className="w-4 h-4" />
            Buy-In
          </p>
          <p className="font-semibold text-white">
            ${session.total_buyin || 0}
          </p>
        </div>
        <div>
          <p className="text-[#9FB3C8] flex items-center gap-1">
            <TrendingUp className="w-4 h-4" />
            Games
          </p>
          <p className="font-semibold text-white">
            {session.games_played || 0}
          </p>
        </div>
      </div>

      {session.stakes && (
        <div className="mt-3 pt-3 border-t border-[#445E77]">
          <span className="text-sm text-[#9FB3C8]">
            {session.stakes} {session.game_type?.toUpperCase() || 'NLHE'}
          </span>
        </div>
      )}

      {/* Completed Session Actions: Verified Brag Card & 1-Tap Bankroll Sync */}
      {isCompleted && (
        <div className="mt-3 pt-3 border-t border-[#2A4560] space-y-3">
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              data-testid={`share-brag-card-btn-${session.id}`}
              onClick={() => onShareBragCard?.(session)}
              className="cmd-btn cmd-btn-secondary min-h-[44px] px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5"
            >
              <Share2 className="w-3.5 h-3.5 text-[#86DAFF]" aria-hidden="true" />
              <span>{translate('history_share_brag', 'Share Brag Card')}</span>
            </button>

            {isSyncedToBankroll ? (
              <span
                data-testid={`synced-to-bankroll-badge-${session.id}`}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-bold bg-[#10B981]/15 border border-[#10B981]/40 text-[#10B981]"
              >
                <CheckCircle className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{translate('history_synced_bankroll', 'Synced To Bankroll')}</span>
              </span>
            ) : (
              <button
                type="button"
                data-testid={`sync-to-bankroll-btn-${session.id}`}
                onClick={() => {
                  setSyncError(null);
                  setPromptOpen((prev) => !prev);
                }}
                className="cmd-btn cmd-btn-primary min-h-[44px] px-3 py-2 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Wallet className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{translate('history_sync_bankroll', 'Sync To Bankroll')}</span>
              </button>
            )}
          </div>

          {promptOpen && !isSyncedToBankroll && (
            <form
              onSubmit={handleSyncSubmit}
              data-testid={`bankroll-sync-prompt-${session.id}`}
              className="cmd-inset rounded-xl p-3.5 space-y-3 border border-[#22D3EE]/40"
            >
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#BDD0E2]">
                  Confirm Completed Session Cash-Out
                </span>
                <span className="font-mono font-bold text-[#86DAFF]">
                  Buy-In: ${Number(session.total_buyin || 0).toLocaleString('en-US')}
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  required
                  value={cashOutInput}
                  onChange={(e) => setCashOutInput(e.target.value)}
                  placeholder="Enter Final Cash-Out USD"
                  aria-label="Final Cash-Out USD Amount"
                  data-testid={`bankroll-cashout-input-${session.id}`}
                  className="cmd-input h-10 flex-1 text-sm"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={syncBusy}
                    data-testid={`confirm-bankroll-sync-btn-${session.id}`}
                    className="cmd-btn cmd-btn-primary h-10 px-3.5 text-xs font-extrabold inline-flex items-center gap-1.5 disabled:opacity-60"
                  >
                    {syncBusy ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <CheckCircle className="w-3.5 h-3.5" aria-hidden="true" />
                    )}
                    <span>Save To Bankroll</span>
                  </button>
                  <button
                    type="button"
                    disabled={syncBusy}
                    onClick={() => {
                      setPromptOpen(false);
                      setSyncError(null);
                    }}
                    className="cmd-btn cmd-btn-secondary h-10 px-3 text-xs font-bold"
                  >
                    Cancel
                  </button>
                </div>
              </div>

              {syncError && (
                <div
                  role="alert"
                  className="flex items-center gap-1.5 text-xs font-semibold text-[#EF4444]"
                >
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                  <span>{syncError}</span>
                </div>
              )}
            </form>
          )}
        </div>
      )}
    </div>
  );
}

export default function PlayerHistoryPage() {
  const router = useRouter();
  const { locale, t } = usePlayerLocale();
  const tr = (key, fallback) => {
    const res = typeof t === 'function' ? t(key) : '';
    return res && res !== key ? res : fallback;
  };

  const [selectedPeriod, setSelectedPeriod] = usePersistedState('sp-filters-commander-history', 'all');
  const [persistedSyncedIds, setPersistedSyncedIds] = usePersistedState('sp-commander-synced-bankroll-ids', []);
  const [dbSyncedIds, setDbSyncedIds] = useState(() => new Set());
  const [bragSession, setBragSession] = useState(null);

  // Auth guard - resilient session check
  const { user, checking: authChecking } = useRequireAuth('/hub/commander/history');
  useTrainingBus('history');

  const resolveBearer = useCallback(async () => {
    try {
      const fresh = await getFreshAccessToken();
      if (fresh) return fresh;
    } catch {
      /* fallback to cached token */
    }
    return getAccessToken();
  }, []);

  // Load existing Commander-tagged rows from bankroll_ledger so already-synced sessions never double-post
  useEffect(() => {
    if (authChecking || !user?.id) return undefined;
    let cancelled = false;
    const loadExistingBankrollImports = async () => {
      try {
        const { data } = await supabase
          .from('bankroll_ledger')
          .select('external_ref, notes')
          .eq('user_id', user.id)
          .eq('is_revision', false)
          .order('created_at', { ascending: false })
          .limit(300);
        if (cancelled || !Array.isArray(data)) return;
        setDbSyncedIds(extractSyncedCommanderSessionIds(data));
      } catch {
        /* non-fatal: local persisted set + server external_ref idempotency still guard */
      }
    };
    void loadExistingBankrollImports();
    return () => {
      cancelled = true;
    };
  }, [authChecking, user?.id]);

  // SWR-backed session history - requests status=all & period=${selectedPeriod} with Bearer auth
  const { data: swrData, isLoading: loading } = useSWR(
    authChecking ? null : `/api/commander/sessions?status=all&period=${encodeURIComponent(selectedPeriod)}`,
    async (url) => {
      const token = await resolveBearer();
      if (!token) return null;
      return fetch(url, { headers: { Authorization: `Bearer ${token}` } })
        .then((r) => r.json())
        .then((data) => {
          const rawList = data?.data?.sessions ?? data?.sessions ?? [];
          const sessionList = data?.success && Array.isArray(rawList) ? rawList : [];
          const totalSessions = sessionList.length;
          const totalMinutes = sessionList.reduce((sum, s) => sum + (s.total_time_minutes || 0), 0);
          const totalBuyins = sessionList.reduce((sum, s) => sum + (s.total_buyin || 0), 0);
          return {
            sessions: sessionList,
            stats: {
              totalSessions,
              totalHours: Math.round(totalMinutes / 60),
              totalBuyins,
              avgSession: totalSessions > 0 ? Math.round((totalMinutes / totalSessions / 60) * 10) / 10 : 0,
            },
          };
        });
    }
  );

  const sessions = swrData?.sessions || [];
  const stats = swrData?.stats || { totalSessions: 0, totalHours: 0, totalBuyins: 0, avgSession: 0 };

  const isSessionSynced = useCallback(
    (session) => {
      if (!session?.id) return false;
      const rawId = String(session.id);
      const cleanId = cleanCommanderSessionRefId(rawId);
      if (dbSyncedIds.has(rawId) || dbSyncedIds.has(cleanId)) return true;
      if (Array.isArray(persistedSyncedIds)) {
        return persistedSyncedIds.includes(rawId) || persistedSyncedIds.includes(cleanId);
      }
      return false;
    },
    [dbSyncedIds, persistedSyncedIds]
  );

  const handleConfirmBankrollSync = useCallback(
    async (session, payload) => {
      try {
        const token = await resolveBearer();
        if (!token) {
          return { ok: false, error: 'Sign In Required To Sync Session To Bankroll' };
        }

        const res = await fetch('/api/bankroll/import-commander-session', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify(payload),
        });

        const json = await res.json().catch(() => ({}));
        if (!res.ok || !json?.success) {
          return {
            ok: false,
            error:
              json?.error?.message
              || (typeof json?.error === 'string' ? json.error : '')
              || `Bankroll Sync Failed (${res.status})`,
          };
        }

        const rawId = String(session.id);
        const cleanId = cleanCommanderSessionRefId(rawId);
        setDbSyncedIds((prev) => {
          const next = new Set(prev);
          next.add(rawId);
          next.add(cleanId);
          return next;
        });
        setPersistedSyncedIds((prev) => {
          const base = Array.isArray(prev) ? prev : [];
          return Array.from(new Set([...base, rawId, cleanId]));
        });
        busEmit.dataMutated('bankroll');
        return { ok: true, alreadyImported: Boolean(json.already_imported) };
      } catch (err) {
        return {
          ok: false,
          error: err?.message || 'Could Not Reach Bankroll Tracker',
        };
      }
    },
    [resolveBearer, setPersistedSyncedIds]
  );

  return (
    <CommanderPageShell>
      <>
        <SEOHead
          title="Commander History"
          description="Smarter.Poker - The Future Of The Game."
          noindex={true}
        />
        <style dangerouslySetInnerHTML={{ __html: HISTORY_LEDGER_PRINT_CSS }} />

        <div className="cmd-page">
          {/* Header */}
          <header className="cmd-header-full text-white">
            <div className="max-w-lg mx-auto px-4 py-6">
              <div className="flex items-center gap-3 mb-4">
                <div className="cmd-icon-box cmd-icon-box-glow">
                  <History className="w-8 h-8" />
                </div>
                <h1 className="text-2xl font-bold">{tr('history_title', 'My History')}</h1>
              </div>

              {/* Stats */}
              <div className="grid grid-cols-2 gap-3">
                <div className="cmd-inset rounded-lg p-3">
                  <p className="text-[#9FB3C8] text-sm">{tr('history_total_sessions', 'Total Sessions')}</p>
                  <p className="text-2xl font-bold text-white">{stats.totalSessions}</p>
                </div>
                <div className="cmd-inset rounded-lg p-3">
                  <p className="text-[#9FB3C8] text-sm">{tr('history_hours_played', 'Hours Played')}</p>
                  <p className="text-2xl font-bold text-white">{stats.totalHours}h</p>
                </div>
                <div className="cmd-inset rounded-lg p-3">
                  <p className="text-[#9FB3C8] text-sm">{tr('history_total_buyins', 'Total Buy-Ins')}</p>
                  <p className="text-2xl font-bold text-white">${stats.totalBuyins.toLocaleString()}</p>
                </div>
                <div className="cmd-inset rounded-lg p-3">
                  <p className="text-[#9FB3C8] text-sm">{tr('history_avg_session', 'Avg Session')}</p>
                  <p className="text-2xl font-bold text-white">{stats.avgSession}h</p>
                </div>
              </div>
            </div>
          </header>

          <main className="max-w-lg mx-auto px-4 py-6 space-y-4">
            <div className="flex items-center justify-between gap-2 flex-wrap print:hidden">
              <button
                type="button"
                data-testid="print-session-ledger-btn"
                onClick={() => {
                  if (typeof window !== 'undefined' && typeof window.print === 'function') {
                    window.print();
                  }
                }}
                className="cmd-btn cmd-btn-secondary min-h-[44px] print:hidden px-3.5 py-2.5 text-xs font-bold inline-flex items-center gap-1.5"
              >
                <Printer className="w-4 h-4 text-[#86DAFF]" aria-hidden="true" />
                <span>{tPlayer('print_session_ledger', locale)}</span>
              </button>
              <PlayerLocaleSwitcher />
            </div>

            <div className="print:hidden">
              <PostSessionGtoFlywheelCard session={sessions[0] || null} />
            </div>

            <PlayerReceiptWalletAndVerifierCard
              defaultVenueId={sessions[0]?.venue_id || null}
              venues={sessions
                .filter((s) => s?.venue_id != null)
                .map((s) => ({
                  id: s.venue_id,
                  name: s.venue_name || s.poker_venues?.name || `Venue ${s.venue_id}`,
                }))}
            />

            {/* Certified Win/Loss & W-2G Tax Center Link */}
            <button
              type="button"
              data-testid="open-tax-center-btn"
              onClick={() => router.push('/hub/commander/tax-center')}
              className="w-full cmd-panel p-4 flex items-center justify-between gap-3 text-left hover:border-[#22D3EE] transition-colors"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-lg bg-[#0A1525] border border-[#22D3EE]/40 flex items-center justify-center shrink-0">
                  <FileText className="w-5 h-5 text-[#86DAFF]" aria-hidden="true" />
                </div>
                <div>
                  <p className="font-bold text-[#F2F7FF] text-sm">{tr('history_tax_center_cta', 'Certified Tax & Voucher Center')}</p>
                  <p className="text-xs text-[#9FB3C8]">
                    {tr('history_tax_center_desc', 'Annual Win/Loss Statements, W-2G Records, & SAT-ARENA Vouchers')}
                  </p>
                </div>
              </div>
              <ChevronRight className="w-5 h-5 text-[#86DAFF] shrink-0" aria-hidden="true" />
            </button>

            {/* Filter */}
            <div className="flex gap-2 overflow-x-auto pb-2">
              {[
                { value: 'all', label: tr('history_period_all', 'All Time') },
                { value: 'week', label: tr('history_period_week', 'This Week') },
                { value: 'month', label: tr('history_period_month', 'This Month') },
                { value: 'year', label: tr('history_period_year', 'This Year') },
              ].map(({ value, label }) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setSelectedPeriod(value)}
                  className={`min-h-[44px] px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-colors ${
                    selectedPeriod === value ? 'cmd-tab cmd-tab--active' : 'cmd-tab'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Sessions List */}
            {loading ? (
              <div style={{ padding: 24 }}><SkeletonLoader variant="table" rows={8} /></div>
            ) : sessions.length === 0 ? (
              <div className="cmd-panel p-8 text-center">
                <div className="cmd-icon-box mx-auto mb-3">
                  <History className="w-6 h-6" />
                </div>
                <p className="text-[#9FB3C8]">{tr('history_empty', 'No Sessions Found')}</p>
                <p className="text-sm text-[#9FB3C8] mt-1">
                  {tr('history_empty_sub', 'Check In At A Venue To Start Tracking')}
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                {sessions.map((session) => (
                  <SessionCard
                    key={session.id}
                    session={session}
                    isSyncedToBankroll={isSessionSynced(session)}
                    onShareBragCard={(target) => setBragSession(target)}
                    onConfirmBankrollSync={handleConfirmBankrollSync}
                    tr={tr}
                  />
                ))}
              </div>
            )}
          </main>

          {bragSession && (
            <BragCardModal
              isOpen={true}
              kind="verified_session"
              referenceId={bragSession.id}
              onClose={() => setBragSession(null)}
            />
          )}
        </div>
      </>
    </CommanderPageShell>
  );
}

PlayerHistoryPage.getLayout = commanderPageLayout;
