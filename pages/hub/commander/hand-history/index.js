/**
 * Hand History Player Page
 * View hands from completed sessions
 * UI: Dark industrial sci-fi gaming theme, no emojis, Inter font
 * Per API_REFERENCE.md: /hands endpoints
 */
import { useState, useEffect } from 'react';
import { useRouter } from 'next/router';
import SEOHead from '../../../../src/components/seo/SEOHead';
import { usePersistedFilters } from '../../../../src/hooks/usePersistedFilters';
import {
  FileText,
  ChevronLeft,
  Loader2,
  Clock,
  ChevronRight,
  Spade
} from 'lucide-react';
import { getAccessToken } from '../../../../src/lib/authUtils';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PostSessionGtoFlywheelCard from '../../../../src/components/commander/player/PostSessionGtoFlywheelCard';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';

export function formatHandProfitDisplay(profit) {
  if (profit === null || profit === undefined || profit === '') {
    return { text: '-', className: 'text-[#9FB3C8]' };
  }
  const num = Number(profit);
  if (!Number.isFinite(num)) {
    return { text: '-', className: 'text-[#9FB3C8]' };
  }
  if (num < 0) {
    return { text: `-$${Math.abs(num).toLocaleString('en-US')}`, className: 'text-[#EF4444]' };
  }
  if (num > 0) {
    return { text: `+$${num.toLocaleString('en-US')}`, className: 'text-[#10B981]' };
  }
  return { text: '$0', className: 'text-[#9FB3C8]' };
}

function CardDisplay({ cards }) {
  if (!cards || cards.length === 0) return null;

  function getCardColor(card) {
    const suit = card.slice(-1);
    return suit === 'h' || suit === 'd' ? '#DC2626' : '#FFFFFF';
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
          className="px-1.5 py-0.5 bg-[#0A1525] border border-[#445E77] rounded text-sm font-mono font-bold"
          style={{ color: getCardColor(card) }}
        >
          {formatCard(card)}
        </span>
      ))}
    </div>
  );
}

function HandCard({ hand, onClick }) {
  const isWinner = hand.result === 'won';
  const profitDisplay = formatHandProfitDisplay(hand.profit);

  return (
    <button
      type="button"
      onClick={() => onClick(hand)}
      className="w-full cmd-panel p-4 text-left hover:shadow-[0_0_15px_rgba(34,211,238,0.15)] hover:border-[#22D3EE]/50 transition-all"
    >
      <div className="flex items-start justify-between mb-3">
        <div>
          <div className="flex items-center gap-2 mb-1">
            <span className="text-sm font-medium text-[#9FB3C8]">Hand #{hand.hand_number}</span>
            {isWinner && (
              <span className="px-2 py-0.5 bg-[#10B981]/15 text-[#10B981] text-xs font-medium rounded border border-[#10B981]/30">
                Won
              </span>
            )}
          </div>
          <p className="text-sm text-[#9FB3C8]">{hand.game_type}</p>
        </div>
        <div className="text-right">
          <p className={`font-semibold ${profitDisplay.className}`}>
            {profitDisplay.text}
          </p>
          <p className="text-xs text-[#9FB3C8]">Pot: {hand.pot_size != null ? `$${hand.pot_size}` : '-'}</p>
        </div>
      </div>

      {/* Player Cards */}
      <div className="mb-3">
        <p className="text-xs text-[#9FB3C8] mb-1">Your Hand</p>
        <CardDisplay cards={hand.player_cards} />
      </div>

      {/* Board */}
      {hand.board && hand.board.length > 0 && (
        <div className="mb-3">
          <p className="text-xs text-[#9FB3C8] mb-1">Board</p>
          <CardDisplay cards={hand.board} />
        </div>
      )}

      <div className="flex items-center justify-between text-xs text-[#9FB3C8]">
        <span className="flex items-center gap-1">
          <Clock className="w-3 h-3" />
          {new Date(hand.created_at).toLocaleTimeString()}
        </span>
        <ChevronRight className="w-4 h-4" />
      </div>
    </button>
  );
}

function SessionCard({ session, onSelect }) {
  const sessionProfit = formatHandProfitDisplay(session.profit);
  return (
    <button
      type="button"
      onClick={() => onSelect(session)}
      className="w-full cmd-panel p-4 text-left hover:shadow-[0_0_15px_rgba(34,211,238,0.15)] hover:border-[#22D3EE]/50 transition-all relative"
    >
      <div className="absolute top-3 left-3"><span className="cmd-rivet cmd-rivet-sm" /></div>
      <div className="absolute top-3 right-3"><span className="cmd-rivet cmd-rivet-sm" /></div>
      <div className="absolute bottom-3 left-3"><span className="cmd-rivet cmd-rivet-sm" /></div>
      <div className="absolute bottom-3 right-3"><span className="cmd-rivet cmd-rivet-sm" /></div>

      <div className="flex items-center justify-between mb-2">
        <h3 className="font-semibold text-white">{session.venue_name}</h3>
        <ChevronRight className="w-5 h-5 text-[#9FB3C8]" />
      </div>

      <p className="text-sm text-[#9FB3C8] mb-3">{session.game_type}</p>

      <div className="grid grid-cols-3 gap-4 text-center">
        <div>
          <p className="text-lg font-bold text-white">{session.hands_played}</p>
          <p className="text-xs text-[#9FB3C8]">Hands</p>
        </div>
        <div>
          <p className={`text-lg font-bold ${sessionProfit.className}`}>
            {sessionProfit.text}
          </p>
          <p className="text-xs text-[#9FB3C8]">Profit</p>
        </div>
        <div>
          <p className="text-lg font-bold text-white">{session.duration_hours}h</p>
          <p className="text-xs text-[#9FB3C8]">Duration</p>
        </div>
      </div>

      <p className="text-xs text-[#9FB3C8] mt-3">
        {new Date(session.date).toLocaleDateString()}
      </p>
    </button>
  );
}

export default function HandHistoryPage() {
  const router = useRouter();
  const { t } = usePlayerLocale();

  const [loading, setLoading] = useState(true);
  const [sessions, setSessions] = useState([]);
  const [selectedSession, setSelectedSession] = useState(null);
  const [hands, setHands] = useState([]);
  const [handsLoading, setHandsLoading] = useState(false);
  const { filters: _hf, setFilter: _setHF } = usePersistedFilters('commander-hand-history', { filter: 'all' });
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState(_hf.filter);
  // Sync non-text filter changes to localStorage; clear search when switching filter tab
  useEffect(() => { _setHF('filter', filter); setSearchQuery(''); }, [filter, _setHF]);

  useEffect(() => {
    fetchSessions();
  }, []);

  async function fetchSessions(signal) {
    setLoading(true);
    try {
      const token = getAccessToken();
      const res = await fetch('/api/commander/hands/sessions', {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      if (data.success) {
        setSessions(data.data?.sessions || []);
      }
    } catch (err) {
      console.warn('Fetch failed:', err);
      setSessions([]);
    } finally {
      setLoading(false);
    }
  }

  async function fetchHands(gameId) {
    setHandsLoading(true);
    try {
      const token = getAccessToken();
      const res = await fetch(`/api/commander/hands/game/${gameId}?limit=50`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      if (data.success) {
        setHands(data.data?.hands || []);
      }
    } catch (err) {
      console.warn('Fetch hands failed:', err);
      setHands([]);
    } finally {
      setHandsLoading(false);
    }
  }

  function handleSelectSession(session) {
    setSelectedSession(session);
    fetchHands(session.game_id);
  }

  function handleHandClick(hand) {
    router.push(`/hub/commander/hand-history/${hand.id}`);
  }

  function handleBackToSessions() {
    setSelectedSession(null);
    setHands([]);
  }

  const filteredHands = hands.filter(hand => {
    if (filter === 'won' && hand.result !== 'won') return false;
    if (filter === 'lost' && hand.result !== 'lost') return false;
    return true;
  });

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
            onClick={selectedSession ? handleBackToSessions : () => router.push('/hub/commander')}
            >
            <ChevronLeft className="w-5 h-5 text-[#9FB3C8]" aria-hidden="true" />
            <span>Back</span>
          </button>
        </div>
        <header className="cmd-header-full sticky top-0 z-40">
          <div className="max-w-2xl mx-auto px-4 py-4">
            <div className="flex items-center gap-3">
              <div>
                <h1 className="text-xl font-bold text-white flex items-center gap-2">
                  <FileText className="w-6 h-6 text-[#22D3EE]" />
                  {selectedSession ? selectedSession.venue_name : t('hub_hand_history')}
                </h1>
                {selectedSession && (
                  <p className="text-sm text-[#9FB3C8]">
                    {`${selectedSession.game_type} - ${selectedSession.hands_played} Hands`}
                  </p>
                )}
              </div>
            </div>
          </div>
        </header>

        <main className="max-w-2xl mx-auto px-4 py-6">
          <div className="flex justify-end mb-4">
            <PlayerLocaleSwitcher />
          </div>

          <div className="mb-4">
            <PostSessionGtoFlywheelCard
              session={selectedSession || sessions[0] || null}
              hands={hands}
            />
          </div>

          {loading ? (
            <div className="flex justify-center py-12">
              <Loader2 className="w-8 h-8 animate-spin text-[#22D3EE]" />
            </div>
          ) : selectedSession ? (
            /* Hands View */
            <div className="space-y-4">
              {/* Session Summary */}
              <div className="cmd-panel p-4">
                <div className="grid grid-cols-3 gap-4 text-center">
                  <div>
                    <p className="text-2xl font-bold text-white">{selectedSession.hands_played}</p>
                    <p className="text-sm text-[#9FB3C8]">Hands</p>
                  </div>
                  <div>
                    <p className={`text-2xl font-bold ${formatHandProfitDisplay(selectedSession.profit).className}`}>
                      {formatHandProfitDisplay(selectedSession.profit).text}
                    </p>
                    <p className="text-sm text-[#9FB3C8]">Profit</p>
                  </div>
                  <div>
                    <p className="text-2xl font-bold text-white">{selectedSession.duration_hours}h</p>
                    <p className="text-sm text-[#9FB3C8]">Duration</p>
                  </div>
                </div>
              </div>

              {/* Filters */}
              <div className="flex gap-2">
                {[
                  { id: 'all', label: 'All Hands' },
                  { id: 'won', label: 'Won' },
                  { id: 'lost', label: 'Lost' }
                ].map(f => (
                  <button
                    key={f.id}
                    onClick={() => setFilter(f.id)}
                    className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${filter === f.id
                      ? 'cmd-tab cmd-tab--active'
                      : 'cmd-tab'
                      }`}
                  >
                    {f.label}
                  </button>
                ))}
              </div>

              {/* Hands List */}
              {handsLoading ? (
                <div className="flex justify-center py-8">
                  <Loader2 className="w-6 h-6 animate-spin text-[#22D3EE]" />
                </div>
              ) : filteredHands.length > 0 ? (
                <div className="space-y-3">
                  {filteredHands.map(hand => (
                    <HandCard
                      key={hand.id}
                      hand={hand}
                      onClick={handleHandClick}
                    />
                  ))}
                </div>
              ) : (
                <div className="cmd-panel p-8 text-center">
                  <div className="cmd-icon-box mx-auto mb-3">
                    <Spade className="w-12 h-12 text-[#9FB3C8]" />
                  </div>
                  <p className="text-[#9FB3C8]">No Hands Match Your Filter</p>
                </div>
              )}
            </div>
          ) : (
            /* Sessions List */
            <div className="space-y-4">
              <h2 className="font-semibold text-white">Recent Sessions</h2>

              {sessions.length > 0 ? (
                <div className="space-y-3">
                  {sessions.map(session => (
                    <SessionCard
                      key={session.id}
                      session={session}
                      onSelect={handleSelectSession}
                    />
                  ))}
                </div>
              ) : (
                <div className="cmd-panel p-8 text-center">
                  <div className="cmd-icon-box mx-auto mb-3">
                    <FileText className="w-12 h-12 text-[#9FB3C8]" />
                  </div>
                  <p className="text-[#9FB3C8]">No Sessions With Hand History</p>
                  <p className="text-sm text-[#9FB3C8] mt-1">
                    Play At A Venue With RFID Tables To Capture Hands
                  </p>
                </div>
              )}
            </div>
          )}
        </main>
      </div>
    </>
    </CommanderPageShell>
  );
}

HandHistoryPage.getLayout = commanderPageLayout;
