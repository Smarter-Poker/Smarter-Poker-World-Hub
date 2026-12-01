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
import { getAccessToken } from '../../../../src/lib/authUtils';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';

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
    <div className="flex gap-1">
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

  const [loading, setLoading] = useState(true);
  const [hand, setHand] = useState(null);
  const [analyzing, setAnalyzing] = useState(false);

  useEffect(() => {
    if (!router.isReady) return;

    if (handId) {
      fetchHand();
    }
  }, [router.isReady, handId]);

  async function fetchHand(signal) {
    setLoading(true);
    try {
      const token = getAccessToken();
      const res = await fetch(`/api/commander/hands/${handId}`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      if (data.success) {
        setHand(data.data?.hand);
      }
    } catch (err) {
      console.warn('Fetch failed:', err);
      setHand(null);
    } finally {
      setLoading(false);
    }
  }

  async function handleAnalyze(signal) {
    setAnalyzing(true);
    try {
      const token = getAccessToken();
      const res = await fetch(`/api/commander/hands/${handId}/analyze`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`
        }
      });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      if (data.success && data.data?.redirect_url) {
        router.push(data.data.redirect_url);
      }
    } catch (err) {
      setLoading(false);
      console.warn('Analysis failed:', err);
      // Demo redirect
      router.push(`/hub/godmode?hand=${handId}`);
    } finally {
      setAnalyzing(false);
    }
  }

  async function handleShare(signal) {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `Hand #${hand?.hand_number}`,
          text: `Check out this ${hand?.winning_hand || 'hand'} from my session!`,
          url: window.location.href
        });
      } catch (err) { console.warn('[App] Handled exception:', err?.message || err); }
    }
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
          <p className="text-[#9FB3C8]">Hand Not Found</p>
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
                onClick={handleShare}
                className="p-2 hover:bg-[#132240] rounded-lg transition-colors"
              >
                <Share2 className="w-5 h-5 text-[#9FB3C8]" />
              </button>
            </div>
          </div>
        </header>

        <main className="max-w-2xl mx-auto px-4 py-6 space-y-4">
          {/* Result Card */}
          <div className={`rounded-xl p-4 ${hand.profit >= 0 ? 'bg-[#10B981]/10 border border-[#10B981]/20' : 'bg-[#EF4444]/10 border border-[#EF4444]/20'
            }`}>
            <div className="flex items-center justify-between">
              <div>
                <p className="text-sm text-[#9FB3C8]">{hand.game_type}</p>
                <p className={`text-2xl font-bold ${hand.profit >= 0 ? 'text-[#10B981]' : 'text-[#EF4444]'}`}>
                  {hand.profit >= 0 ? '+' : ''}${Math.abs(hand.profit)}
                </p>
                {hand.winning_hand && (
                  <p className="text-sm text-white mt-1">{hand.winning_hand}</p>
                )}
              </div>
              <div className="text-right">
                <p className="text-sm text-[#9FB3C8]">Pot Size</p>
                <p className="text-xl font-bold text-white">${hand.pot_size}</p>
              </div>
            </div>
          </div>

          {/* Your Cards */}
          <div className="cmd-panel p-4">
            <p className="text-sm text-[#9FB3C8] mb-2">Your Hand (Seat {hand.player_seat})</p>
            <CardDisplay cards={hand.player_cards} size="lg" />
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
