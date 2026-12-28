/**
 * Hand Detail Page
 * View detailed hand replay and analysis
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 * Per API_REFERENCE.md: /hands/:handId
 */
import { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import {
  ChevronLeft,
  Loader2,
  Clock,
  Share2,
  Lightbulb,
  ChevronDown
} from 'lucide-react';
import { safeCopyToClipboard } from '../../../../src/lib/clipboard';
import { getAccessToken, useRequireAuth } from '../../../../src/lib/authUtils';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';

function formatDetailProfit(profit) {
  if (profit === null || profit === undefined || profit === '') {
    return {
      text: '-',
      textClass: 'text-[#9FB3C8]',
      cardClass: 'bg-[#132240]/60 border border-[#445E77]',
    };
  }
  const num = Number(profit);
  if (!Number.isFinite(num)) {
    return {
      text: '-',
      textClass: 'text-[#9FB3C8]',
      cardClass: 'bg-[#132240]/60 border border-[#445E77]',
    };
  }
  if (num < 0) {
    return {
      text: `-$${Math.abs(num).toLocaleString('en-US')}`,
      textClass: 'text-[#EF4444]',
      cardClass: 'bg-[#EF4444]/10 border border-[#EF4444]/20',
    };
  }
  if (num > 0) {
    return {
      text: `+$${num.toLocaleString('en-US')}`,
      textClass: 'text-[#10B981]',
      cardClass: 'bg-[#10B981]/10 border border-[#10B981]/20',
    };
  }
  return {
    text: '$0',
    textClass: 'text-[#9FB3C8]',
    cardClass: 'bg-[#132240]/60 border border-[#445E77]',
  };
}

function CardDisplay({ cards, size = 'md' }) {
  if (!cards || cards.length === 0) return null;

  const sizeClasses = {
    sm: 'px-1.5 py-0.5 text-sm',
    md: 'px-2 py-1 text-lg',
    lg: 'px-3 py-2 text-xl'
  };

  function getCardColor(card) {
    const suit = card.slice(-1);
    return suit === 'h' || suit === 'd' ? '#DC2626' : '#C0CDE0';
  }

  function formatCard(card) {
    const rank = card.slice(0, -1);
    const suit = card.slice(-1);
    const suitSymbols = { h: '\u2665', d: '\u2666', c: '\u2663', s: '\u2660' };
    return rank + (suitSymbols[suit] || suit);
  }

  return (
    <div className="flex flex-wrap gap-1">
      {cards.map((card, idx) => (
        <span
          key={idx}
          className={`bg-[#132240] border border-[#445E77] rounded font-mono font-bold shadow-sm ${sizeClasses[size]}`}
          style={{ color: getCardColor(card) }}
        >
          {formatCard(card)}
        </span>
      ))}
    </div>
  );
}

function ActionLine({ action, isLast }) {
  const actionColors = {
    fold: '#9FB3C8',
    check: '#9FB3C8',
    call: '#22D3EE',
    bet: '#22D3EE',
    raise: '#EF4444',
    'all-in': '#DC2626'
  };

  return (
    <div className={`flex items-center gap-3 py-2 ${!isLast ? 'border-b border-[#445E77]' : ''}`}>
      <div className="w-8 h-8 bg-[#0D192E] rounded-full flex items-center justify-center text-sm font-medium text-[#9FB3C8]">
        {action.seat}
      </div>
      <div className="flex-1">
        <span
          className="font-medium"
          style={{ color: actionColors[action.action.toLowerCase()] || '#FFFFFF' }}
        >
          {action.action}
        </span>
        {action.amount && (
          <span className="text-[#9FB3C8] ml-2">${action.amount}</span>
        )}
      </div>
      <span className="text-xs text-[#8FA6BE]">{action.pot_after && `Pot: $${action.pot_after}`}</span>
    </div>
  );
}

function StreetSection({ street, actions, board }) {
  const [expanded, setExpanded] = useState(true);

  const streetLabels = {
    preflop: 'Preflop',
    flop: 'Flop',
    turn: 'Turn',
    river: 'River'
  };

  return (
    <div className="cmd-panel overflow-hidden">
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full px-4 py-3 flex items-center justify-between bg-[#0D192E]"
      >
        <div className="flex items-center gap-3">
          <span className="font-semibold text-white">{streetLabels[street]}</span>
          {board && board.length > 0 && <CardDisplay cards={board} size="sm" />}
        </div>
        <ChevronDown
          className={`w-5 h-5 text-[#9FB3C8] transition-transform ${expanded ? '' : '-rotate-90'}`}
        />
      </button>

      {expanded && actions && actions.length > 0 && (
        <div className="px-4 py-2">
          {actions.map((action, idx) => (
            <ActionLine
              key={idx}
              action={action}
              isLast={idx === actions.length - 1}
            />
          ))}
        </div>
      )}
    </div>
  );
}

export default function HandDetailPage() {
  const router = useRouter();
  const { handId } = router.query;

  const { checking, user } = useRequireAuth(router.asPath);
  return <Hand key={JSON.stringify([handId, user?.id])} handId={handId} ready={router.isReady && !checking} />;
}

function Hand({ handId, ready }) {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [hand, setHand] = useState(null);
  const [retry, setRetry] = useState(0);
  const [analyzing, setAnalyzing] = useState(false);
  const [analysis, setAnalysis] = useState('');
  const [shareResult, setShareResult] = useState('');

  useEffect(() => {
    if (!ready || !handId) return;
    const controller = new AbortController();
    const { signal } = controller;
    async function load() {
      setLoading(true);
      try {
        const res = await fetch(`/api/commander/hands/${handId}`, {
          headers: { Authorization: `Bearer ${getAccessToken()}` }, signal,
        });
        const data = await res.json();
        if (!signal.aborted) setHand(res.ok && data?.success === true ? data.data?.hand : null);
      } catch {
        if (!signal.aborted) setHand(null);
      } finally {
        if (!signal.aborted) setLoading(false);
      }
    }
    load();
    return () => controller.abort();
  }, [handId, ready, retry]);

  async function handleAnalyze() {
    if (analyzing) return;
    const origin = router.asPath;
    setAnalyzing(true);
    setAnalysis('');
    try {
      const res = await fetch(`/api/commander/hands/${handId}/analyze`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${getAccessToken()}` },
      });
      const data = await res.json();
      if (!res.ok || data?.success !== true || data.error) throw new Error();
      if (origin !== router.asPath) return;
      const result = data.data;
      if (result?.redirect_url) {
        const url = new URL(result.redirect_url, window.location.origin);
        if (url.origin !== window.location.origin || !url.pathname.startsWith('/hub/')) throw new Error();
        if (!await router.push(url.pathname + url.search + url.hash)) throw new Error();
      } else {
        const text = typeof result === 'string' ? result : result?.analysis || result?.summary;
        if (typeof text !== 'string' || !text.trim()) throw new Error();
        setAnalysis(text);
      }
    } catch {
      setAnalysis('Analysis Unavailable. Please Try Again Later.');
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleShare() {
    const url = new URL(window.location.pathname, window.location.origin).href;
    setShareResult('');
    if (navigator.share) {
      try {
        await navigator.share({ title: `Hand #${hand.hand_number}`, url });
        return;
      } catch (error) {
        if (error?.name === 'AbortError') return;
      }
    }
    setShareResult(await safeCopyToClipboard(url) ? 'Hand Link Copied' : `Copy This Link ${url}`);
  }

  if (loading) {
    return (
      <div className="cmd-page flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#22D3EE]" />
      </div>
    );
  }

  if (!hand) {
    return (
      <div className="cmd-page">
        <header className="cmd-header-bar">
          <div className="max-w-lg mx-auto px-4 py-3">
            <h1 className="text-lg font-bold text-white">Hand History</h1>
          </div>
        </header>
        <main className="max-w-lg mx-auto px-4 py-12 text-center">
          <p className="text-[#9FB3C8]">Hand Unavailable</p>
          <button className="cmd-btn min-h-11" onClick={() => setRetry(value => value + 1)}>Try Again</button>
          <button className="cmd-btn min-h-11" onClick={() => router.push('/hub/commander/hand-history')}>Hand History</button>
        </main>
      </div>
    );
  }

  const flopBoard = hand.board?.slice(0, 3) || [];
  const turnBoard = hand.board?.slice(3, 4) || [];
  const riverBoard = hand.board?.slice(4, 5) || [];

  return (
    <CommanderPageShell>
    <>
      <SEOHead
        title="Hand History"
        description="Smarter.Poker - The Future Of The Game."
        noindex={true}
      />

      <div className="cmd-page">
        {/* Header */}
        <div className="cmd-back-row">
          <button type="button" className="cmd-back-link"
            onClick={() => router.back()}
            >
            <ChevronLeft className="w-5 h-5 text-[#9FB3C8]" aria-hidden="true" />
            <span>Back</span>
          </button>
        </div>
        <header className="cmd-header-bar sticky top-0 z-40">
          <div className="max-w-2xl mx-auto px-4 py-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <div>
                  <h1 className="text-xl font-bold text-white">
                    Hand #{hand.hand_number}
                  </h1>
                  <p className="text-sm text-[#9FB3C8]">{hand.venue_name}</p>
                </div>
              </div>
              <button
                onClick={handleShare} aria-label="Share Hand"
                className="min-h-11 min-w-11 grid place-items-center p-2 hover:bg-[#132240] rounded-lg transition-colors"
              >
                <Share2 className="w-5 h-5 text-[#9FB3C8]" />
              </button>
            </div>
          </div>
        </header>

        <main className="max-w-2xl mx-auto px-4 py-6 space-y-4">
          {shareResult && <p role="status" className="break-all select-all">{shareResult}</p>}
          {/* Result Card */}
          {(() => {
            const profitView = formatDetailProfit(hand.profit);
            return (
              <div className={`rounded-xl p-4 ${profitView.cardClass}`}>
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm text-[#9FB3C8]">{hand.game_type}</p>
                    <p className={`text-2xl font-bold ${profitView.textClass}`}>
                      {profitView.text}
                    </p>
                    {hand.winning_hand && (
                      <p className="text-sm text-white mt-1">{hand.winning_hand}</p>
                    )}
                  </div>
                  <div className="text-right">
                    <p className="text-sm text-[#9FB3C8]">Pot Size</p>
                    <p className="text-xl font-bold text-white">{hand.pot_size != null ? `$${hand.pot_size}` : '-'}</p>
                  </div>
                </div>
              </div>
            );
          })()}

          {/* Your Cards */}
          <div className="cmd-panel p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <p className="text-sm text-[#9FB3C8]">Your Hand (Seat {hand.player_seat})</p>
              {Boolean(hand.rfid_captured) && hand.embargo_cleared !== false && (
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span
                    data-testid="detail-rfid-stream-badge"
                    className="px-2.5 py-0.5 rounded bg-[#1054AE]/30 border border-[#1054AE] text-xs font-bold text-[#F2F7FF]"
                  >
                    RFID Stream
                  </span>
                  {(Boolean(hand.has_showdown_cards) || (Array.isArray(hand.showdown_cards) && hand.showdown_cards.length > 0)) && (
                    <span
                      data-testid="detail-rfid-showdown-badge"
                      className="px-2.5 py-0.5 rounded bg-[#10B981]/15 border border-[#10B981]/40 text-xs font-bold text-[#10B981]"
                    >
                      Hole-Card Showdown
                    </span>
                  )}
                </div>
              )}
            </div>
            <CardDisplay cards={hand.player_cards} size="lg" />
            {Boolean(hand.rfid_captured) && Array.isArray(hand.showdown_cards) && hand.showdown_cards.length > 0 && (
              <div className="pt-2 border-t border-[#445E77]/60">
                <p className="text-xs text-[#BDD0E2] mb-2">Embargo-Cleared Showdown Hole Cards</p>
                <div className="flex flex-wrap gap-2">
                  {hand.showdown_cards.map((sd, idx) => (
                    <div
                      key={`detail-sd-${sd.seat || idx}`}
                      className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[#040D18] border border-[#445E77]"
                    >
                      {sd.seat && (
                        <span className="text-xs font-bold text-[#BDD0E2]">{`Seat ${sd.seat}`}</span>
                      )}
                      <CardDisplay cards={sd.cards} size="sm" />
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Final Board */}
          {hand.board && hand.board.length > 0 && (
            <div className="cmd-panel p-4">
              <p className="text-sm text-[#9FB3C8] mb-2">Board</p>
              <CardDisplay cards={hand.board} size="lg" />
            </div>
          )}

          {/* Action Replay */}
          <h2 className="font-semibold text-white pt-2">Action Replay</h2>

          <div className="space-y-3">
            {hand.actions_by_street?.preflop && (
              <StreetSection
                street="preflop"
                actions={hand.actions_by_street.preflop}
              />
            )}
            {flopBoard.length > 0 && (
              <StreetSection
                street="flop"
                board={flopBoard}
                actions={hand.actions_by_street?.flop}
              />
            )}
            {turnBoard.length > 0 && (
              <StreetSection
                street="turn"
                board={turnBoard}
                actions={hand.actions_by_street?.turn}
              />
            )}
            {riverBoard.length > 0 && (
              <StreetSection
                street="river"
                board={riverBoard}
                actions={hand.actions_by_street?.river}
              />
            )}
          </div>

          {/* Analyze Button */}
          <div className="pt-4">
            <button
              onClick={handleAnalyze}
              disabled={analyzing}
              className="cmd-btn cmd-btn-primary w-full h-14 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
            >
              {analyzing ? (
                <Loader2 className="w-5 h-5 animate-spin" />
              ) : (
                <>
                  <Lightbulb className="w-5 h-5" />
                  Analyze With GodMode
                </>
              )}
            </button>
            <p className="text-center text-xs text-[#9FB3C8] mt-2">
              Get AI-Powered Analysis Of Your Decisions
            </p>
          </div>

          {analysis && <p role="status" className="cmd-panel p-4 whitespace-pre-wrap break-words">{analysis}</p>}
          {/* Metadata */}
          <div className="flex items-center justify-center gap-4 text-xs text-[#8FA6BE] pt-4">
            <span className="flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {new Date(hand.created_at).toLocaleString()}
            </span>
          </div>
        </main>
      </div>
    </>
    </CommanderPageShell>
  );
}

HandDetailPage.getLayout = commanderPageLayout;
