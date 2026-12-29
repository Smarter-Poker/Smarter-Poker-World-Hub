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
import { getAccessToken, getFreshAccessToken } from '../../../../src/lib/authUtils';
import CommanderPageShell, { commanderPageLayout } from '../../../../src/components/commander/CommanderPageShell';
import PostSessionGtoFlywheelCard from '../../../../src/components/commander/player/PostSessionGtoFlywheelCard';
import PlayerLocaleSwitcher from '../../../../src/components/commander/player/PlayerLocaleSwitcher';
import { usePlayerLocale } from '../../../../src/lib/commander/usePlayerLocale';

const resolveToken = async () =>
  typeof getFreshAccessToken === 'function'
    ? (await getFreshAccessToken().catch(() => null)) || getAccessToken()
    : getAccessToken();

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

export function CardDisplay({ cards }) {
  if (!Array.isArray(cards) || cards.length === 0) return null;

  function getCardColor(card) {
    const str = String(card ?? '');
    const suit = str.slice(-1);
    return suit === 'h' || suit === 'd' ? '#DC2626' : '#FFFFFF';
  }

  function formatCard(card) {
    const str = String(card ?? '');
    if (!str) return '-';
    const rank = str.slice(0, -1);
    const suit = str.slice(-1);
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

function HandCard({ hand, onClick, tr }) {
  const isWinner = hand.result === 'won';
  const profitDisplay = formatHandProfitDisplay(hand.profit);
  const isRfidStream = Boolean(hand.rfid_captured) && hand.embargo_cleared !== false;
  const showdownCards = Array.isArray(hand.showdown_cards) ? hand.showdown_cards : [];
  const hasShowdownBadge = isRfidStream && (Boolean(hand.has_showdown_cards) || showdownCards.length > 0);
  const translate = typeof tr === 'function' ? tr : (_k, fb) => fb;

  return (
    <button
      type="button"
      onClick={() => onClick(hand)}
      className="w-full cmd-panel p-4 text-left hover:border-[#1054AE] transition-all"
    >
      <div className="flex items-start justify-between mb-3 gap-2">
        <div>
          <div className="flex items-center gap-2 flex-wrap mb-1">
            <span className="text-sm font-medium text-[#9FB3C8]">Hand #{hand.hand_number}</span>
            {isWinner && (
              <span className="px-2 py-0.5 bg-[#10B981]/15 text-[#10B981] text-xs font-medium rounded border border-[#10B981]/30">
                {translate('hh_filter_won', 'Won')}
              </span>
            )}
            {isRfidStream && (
              <span
                data-testid="rfid-stream-hand-badge"
                className="px-2 py-0.5 bg-[#1054AE]/30 text-[#F2F7FF] text-xs font-bold rounded border border-[#1054AE]"
              >
                {translate('hh_rfid_stream_badge', 'RFID Stream')}
              </span>
            )}
            {hasShowdownBadge && (
              <span
                data-testid="rfid-showdown-badge"
                className="px-2 py-0.5 bg-[#10B981]/15 text-[#10B981] text-xs font-bold rounded border border-[#10B981]/40"
              >
                {translate('hh_showdown_badge', 'Hole-Card Showdown')}
              </span>
            )}
          </div>
          <p className="text-sm text-[#9FB3C8]">{hand.game_type}</p>
        </div>
        <div className="text-right shrink-0">
          <p className={`font-semibold ${profitDisplay.className}`}>
            {profitDisplay.text}
          </p>
          <p className="text-xs text-[#9FB3C8]">Pot: {hand.pot_size != null ? `$${hand.pot_size}` : '-'}</p>
        </div>
      </div>

      {/* Player Cards */}
      {Array.isArray(hand.player_cards) && hand.player_cards.length > 0 && (
        <div className="mb-3">
          <p className="text-xs text-[#9FB3C8] mb-1">{translate('hh_detail_your_hand', 'Your Hand')}</p>
          <CardDisplay cards={hand.player_cards} />
        </div>
      )}

      {/* Embargo-Cleared RFID Showdown Hole Cards */}
      {hasShowdownBadge && showdownCards.length > 0 && (
        <div className="mb-3" data-testid="rfid-showdown-cards-preview">
          <p className="text-xs text-[#BDD0E2] mb-1">Stream Showdown Cards (Delay Cleared)</p>
          <div className="flex flex-wrap gap-2">
            {showdownCards.slice(0, 4).map((sd, sIdx) => (
              <div
                key={`sd-${sd.seat || sIdx}`}
                className="inline-flex items-center gap-1.5 px-2 py-1 rounded bg-[#040D18] border border-[#445E77]"
              >
                {sd.seat && (
                  <span className="text-[11px] font-semibold text-[#9FB3C8]">{`S${sd.seat}`}</span>
                )}
                <CardDisplay cards={sd.cards} />
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Board */}
      {Array.isArray(hand.board) && hand.board.length > 0 && (
        <div className="mb-3">
          <p className="text-xs text-[#9FB3C8] mb-1">{translate('hh_detail_board', 'Board')}</p>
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

      <div className="flex items-center justify-between mb-2 gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <h3 className="font-semibold text-white">{session.venue_name}</h3>
          {Boolean(session.has_rfid_stream || (Number(session.rfid_hands_count) || 0) > 0) && (
            <span
              data-testid="session-rfid-stream-badge"
              className="px-2 py-0.5 rounded bg-[#1054AE]/30 border border-[#1054AE] text-xs font-bold text-[#F2F7FF]"
            >
              RFID Stream
            </span>
          )}
        </div>
        <ChevronRight className="w-5 h-5 text-[#9FB3C8] shrink-0" />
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
  const tr = (key, fallback) => {
    const res = typeof t === 'function' ? t(key) : '';
    return res && res !== key ? res : fallback;
  };

  const [loading, setLoading] = useState(true);
  const [sessions, setSessions] = useState([]);
  const [selectedSession, setSelectedSession] = useState(null);
  const [hands, setHands] = useState([]);
  const [handsLoading, setHandsLoading] = useState(false);
  const { filters: _hf, setFilter: _setHF } = usePersistedFilters('commander-hand-history', { filter: 'all' });
  const [searchQuery, setSearchQuery] = useState('');
  const [filter, setFilter] = useState(_hf.filter);
  const [sessionSourceFilter, setSessionSourceFilter] = useState('all');
  // Sync non-text filter changes to localStorage; clear search when switching filter tab
  useEffect(() => { _setHF('filter', filter); setSearchQuery(''); }, [filter, _setHF]);

  useEffect(() => {
    fetchSessions(sessionSourceFilter);
  }, [sessionSourceFilter]);

  async function fetchSessions(sourceMode = 'all') {
    setLoading(true);
    try {
      const token = await resolveToken();
      const qs = sourceMode === 'rfid' ? '?source=rfid' : '';
      const res = await fetch(`/api/commander/hands/sessions${qs}`, {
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

  async function fetchHands(gameId, sourceMode = 'all') {
    setHandsLoading(true);
    try {
      const token = await resolveToken();
      const sourceQs = sourceMode === 'rfid' ? '&source=rfid' : '';
      const res = await fetch(`/api/commander/hands/game/${gameId}?limit=50${sourceQs}`, {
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
    const initialMode = filter === 'rfid' || sessionSourceFilter === 'rfid' ? 'rfid' : 'all';
    if (sessionSourceFilter === 'rfid' && filter !== 'rfid') {
      setFilter('rfid');
    }
    fetchHands(session.game_id, initialMode);
  }

  function handleFilterChange(nextFilter) {
    const prevWasRfid = filter === 'rfid';
    const nextIsRfid = nextFilter === 'rfid';
    setFilter(nextFilter);
    if (selectedSession && prevWasRfid !== nextIsRfid) {
      fetchHands(selectedSession.game_id, nextIsRfid ? 'rfid' : 'all');
    }
  }

  function handleHandClick(hand) {
    router.push(`/hub/commander/hand-history/${hand.id}`);
  }

  function handleBackToSessions() {
    setSelectedSession(null);
    setHands([]);
  }

  const filteredHands = hands.filter(hand => {
    // Never render any un-elapsed embargoed RFID hand client-side either
    if (hand.embargo_cleared === false) return false;
    if (filter === 'rfid' && !hand.rfid_captured) return false;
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
              <div className="flex flex-wrap gap-2">
                {[
                  { id: 'all', label: tr('hh_filter_all', 'All Hands') },
                  { id: 'rfid', label: tr('hh_rfid_stream_hands', 'RFID Stream Hands') },
                  { id: 'won', label: tr('hh_filter_won', 'Won') },
                  { id: 'lost', label: tr('hh_filter_lost', 'Lost') }
                ].map(f => (
                  <button
                    key={f.id}
                    type="button"
                    data-testid={`hand-filter-pill-${f.id}`}
                    onClick={() => handleFilterChange(f.id)}
                    className={`min-h-[44px] px-4 py-2 rounded-lg text-sm font-medium transition-colors ${filter === f.id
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
                      tr={tr}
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
              <div className="flex items-center justify-between gap-3 flex-wrap">
                <h2 className="font-semibold text-white">{tr('hh_recent_sessions', 'Recent Sessions')}</h2>
                <div className="flex gap-2">
                  {[
                    { id: 'all', label: tr('hh_all_sessions', 'All Sessions') },
                    { id: 'rfid', label: tr('hh_rfid_stream_hands', 'RFID Stream Hands') },
                  ].map((pill) => (
                    <button
                      key={pill.id}
                      type="button"
                      data-testid={`session-filter-pill-${pill.id}`}
                      onClick={() => setSessionSourceFilter(pill.id)}
                      className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs font-bold transition-colors ${
                        sessionSourceFilter === pill.id ? 'cmd-tab cmd-tab--active' : 'cmd-tab'
                      }`}
                    >
                      {pill.label}
                    </button>
                  ))}
                </div>
              </div>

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
                  <p className="text-[#9FB3C8]">{tr('hh_empty_sessions', 'No Sessions With Hand History')}</p>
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
