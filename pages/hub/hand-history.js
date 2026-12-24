import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import supabase from '../../src/lib/supabase';
import { authedFetch } from '../../src/lib/authUtils';
import useTrainingBus from '../../src/hooks/useTrainingBus';
import { eventBus } from '../../src/engine/EventBus';
import useVIP from '../../src/hooks/useVIP';
import useVIPGate from '../../src/hooks/useVIPGate';
import VIPGateModal from '../../src/components/ui/VIPGateModal';
import dynamic from 'next/dynamic';
import ImageCropModal from '../../src/components/poker/ImageCropModal';
import ReviewHandModal from '../../src/components/poker/ReviewHandModal';

const ShareableHandCard = dynamic(() => import('../../src/components/poker/ShareableHandCard'), { ssr: false });

import BankrollImageHeader from '../../src/components/bankroll/BankrollImageHeader';
import PlayingCard from '../../src/components/poker/PlayingCard';
import { VipCrest, VipCta, VipGhost } from '../../src/components/vip/VipKit';
import styles from '../../src/components/poker/HandsAndNotes.module.css';
import SEOHead from '../../src/components/seo/SEOHead';

const getSupabase = () => typeof window !== 'undefined' ? supabase : null;

// Card index → display string (matches engine output: 0-51)
const SUITS = ['c', 'd', 'h', 's'];
const RANKS = ['2', '3', '4', '5', '6', '7', '8', '9', 'T', 'J', 'Q', 'K', 'A'];
function cardStr(idx) {
  if (typeof idx === 'string') return idx; // already string like "Ah"
  if (typeof idx !== 'number' || idx < 0 || idx > 51) return '??';
  return RANKS[idx % 13] + SUITS[Math.floor(idx / 13)];
}
function cardToIdx(s) {
  if (!s || s.length !== 2) return null;
  const rank = RANKS.indexOf(s[0].toUpperCase());
  const suit = SUITS.indexOf(s[1].toLowerCase());
  if (rank === -1 || suit === -1) return null;
  return suit * 13 + rank;
}
function parseCards(str) {
  if (!str) return [];
  const tokens = str.replace(/[^A-Za-z0-9]/g, ' ').split(/\s+/).filter(Boolean);
  return tokens.map(cardToIdx).filter(n => n !== null);
}

function HandHistoryPageBody() {
  useTrainingBus('hand-history');
  const [hands, setHands] = useState([]);
  const [loading, setLoading] = useState(true);
  const [expandedId, setExpandedId] = useState(null);
  const [filterTable, setFilterTable] = useState('all');
  const [sharingHand, setSharingHand] = useState(null);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [cropFile, setCropFile] = useState(null);
  const [reviewData, setReviewData] = useState(null);
  const [loadError, setLoadError] = useState(null);
  const [olderLocked, setOlderLocked] = useState(0); // the server's own answer, never worked out here
  const userIdRef = useRef(null);
  const fileInputRef = useRef(null);
  const { isVip } = useVIP();
  const { allowed, showUpgradeModal, upgradeModalVisible, hideUpgradeModal, featureConfig } = useVIPGate('hand-history');

  useEffect(() => {
    const handlePaste = (e) => {
      const items = (e.clipboardData || e.originalEvent?.clipboardData)?.items;
      if (!items) return;
      for (let index in items) {
        const item = items[index];
        if (item.kind === 'file' && item.type.startsWith('image/')) {
          const blob = item.getAsFile();
          setCropFile(blob);
          break;
        }
      }
    };
    document.addEventListener('paste', handlePaste);
    return () => document.removeEventListener('paste', handlePaste);
  }, []);

  const handleFileInput = (e) => {
    const file = e.target.files[0];
    if (!file) return;
    setCropFile(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const processCroppedImage = async (base64Str) => {
    setCropFile(null); // Close crop modal

    // AI Scanner is VIP only
    if (!allowed) {
      showUpgradeModal();
      return;
    }

    setUploadingImage(true);
    try {
      const sessionStr = localStorage.getItem('smarter-poker-auth');
      const token = sessionStr ? JSON.parse(sessionStr).access_token : null;
      
      const res = await fetch('/api/poker/ai-hand-reader', { 
          method: 'POST', 
          headers: {
              'Content-Type': 'application/json',
              ...(token ? { 'Authorization': `Bearer ${token}` } : {})
          },
          body: JSON.stringify({ imageBase64: base64Str })
      });
      if (res.ok) {
        const { handData } = await res.json();
        setReviewData(handData);
        window.dispatchEvent(new CustomEvent('vip-status-changed')); // Force refresh to show deducted diamonds
      } else {
        const errData = await res.json().catch(() => ({}));
        alert(`Failed to parse image: ${errData.error || 'Server error'}`);
      }
    } catch(err) {
      console.warn("Upload error", err);
      alert("Error analyzing hand image.");
    }
    setUploadingImage(false);
  };

  // 2026-10-19: the save used to insert into public.hand_history from the
  // browser and ignore the result. authenticated has no INSERT there (and that
  // table is the engine's dealt-hand record), so every save failed while this
  // page said "Hand saved successfully!" - after the player had paid for the
  // scan. The save now goes through /api/poker/saved-hands, which writes the
  // caller's own row in hand_histories, and the page only reports success when
  // the server stored it.
  const handleReviewSave = async (formData) => {
    const heroCards = parseCards(formData.hero_cards);
    const boardCards = parseCards(formData.board);
    const sbStr = formData.stakes?.split('/')[0]?.replace(/[^0-9]/g, '');
    const bbStr = formData.stakes?.split('/')[1]?.replace(/[^0-9]/g, '');
    const smallBlind = sbStr ? parseInt(sbStr, 10) : 0;
    const bigBlind = bbStr ? parseInt(bbStr, 10) : 0;
    let pot = parseInt(String(formData.pot_size || '0').replace(/[^0-9]/g, ''), 10);
    if (isNaN(pot)) pot = 0;
    let heroNet = parseInt(String(formData.amount || '0').replace(/[^0-9-]/g, ''), 10);
    if (isNaN(heroNet)) heroNet = 0;
    const result = formData.result === 'Won' ? 'Won' : 'Lost';
    if (result === 'Lost' && heroNet > 0) heroNet = -heroNet; // fix sign

    let res;
    let body = null;
    try {
      res = await authedFetch('/api/poker/saved-hands', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          heroCards,
          boardCards,
          smallBlind,
          bigBlind,
          pot,
          heroNet,
          result,
          variant: formData.game_type || 'NLH',
        }),
      });
      body = await res.json().catch(() => null);
    } catch (err) {
      console.warn('[hand-history] save request failed:', err?.message || err);
      alert('Could Not Save This Hand. Check Your Connection And Try Again.');
      return;
    }
    if (!res.ok || !body?.success) {
      alert(body?.error ? `Could Not Save This Hand: ${body.error}` : `Could Not Save This Hand (Error ${res.status}).`);
      return; // keep the review open so nothing typed is lost
    }

    alert('Hand Saved.');
    eventBus.emit('DATA_MUTATED', 'hand_history_updated'); // Trigger real-time sync across connected tabs
    setReviewData(null);
    fetchHands();
  };

  // Fetch the caller's saved hands through the server (hand_histories RLS
  // admits club admins only, and the old direct read of hand_history named
  // columns that table does not have, so it always came back empty).
  const fetchHands = useCallback(async () => {
    const sb = getSupabase();
    if (!sb) return;
    try {
      if (!userIdRef.current) {
        const { data: authData } = await sb.auth.getUser();
        const user = authData?.user;
        if (!user) { setLoading(false); return; }
        userIdRef.current = user.id;
      }
      // The server decides how far back this list goes; the page follows its
      // cursor until there is no more (a member's first 1,000 hands).
      const list = [];
      let body = null;
      let cursor = null;
      let failed = false;
      for (let page = 0; page < 10; page += 1) {
        const res = await authedFetch(`/api/poker/saved-hands?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`);
        body = await res.json().catch(() => null);
        failed = !res.ok || !body?.success;
        if (failed) break;
        if (Array.isArray(body.hands)) list.push(...body.hands);
        cursor = body.nextCursor || null;
        if (!cursor) break;
      }
      if (failed) {
        setLoadError(body?.error || 'Could Not Load Your Saved Hands');
      } else {
        setOlderLocked(body?.olderHandsLocked === true ? body.freeHands : 0);
        setHands(filterTable === 'all' ? list : list.filter(h => h.table_id === filterTable));
        setLoadError(null);
      }
    } catch (_) {
      console.warn('[hand-history] load failed:', _?.message || _);
      setLoadError('Could Not Load Your Saved Hands');
    }
    setLoading(false);
  }, [filterTable]);

  useEffect(() => { fetchHands(); }, [fetchHands]);

  // I4: EventBus reactivity — auto-refresh when a hand completes
  useEffect(() => {
    const handler = (payload) => {
      if (payload === 'hand_history_updated') fetchHands();
    };
    const unsub = eventBus.on('DATA_MUTATED', handler);
    return () => { if (typeof unsub === 'function') unsub(); else eventBus.off('DATA_MUTATED', handler); };
  }, [fetchHands]);

  // Unique table IDs for filter
  const tableIds = useMemo(() => {
    const ids = [...new Set(hands.map(h => h.table_id).filter(Boolean))];
    return ids;
  }, [hands]);

  // Stats
  const stats = useMemo(() => {
    if (!hands.length) return null;
    const totalHands = hands.length;
    const totalPot = hands.reduce((a, h) => a + (h.pot_total || 0), 0);
    const avgPot = totalHands ? Math.round(totalPot / totalHands) : 0;
    const winsCount = hands.filter(h => (h.winner_ids || []).includes(userIdRef.current)).length;
    return { totalHands, totalPot, avgPot, winsCount, winPct: totalHands ? Math.round(winsCount / totalHands * 100) : 0 };
  }, [hands]);

  const formatDate = (d) => {
    if (!d) return '-';
    const dt = new Date(d);
    return dt.toLocaleDateString('en-US', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  };

  const signed = (n) => `${n > 0 ? '+' : ''}${Number(n || 0).toLocaleString()}`;
  const tone = (n) => (n > 0 ? styles.up : n < 0 ? styles.down : '');
  const pickTable = (tid) => {
    if (tid === filterTable) return; // nothing would be read, so nothing would end the loading state
    setFilterTable(tid);
    setLoading(true);
  };
  const retry = () => { setLoading(true); fetchHands(); };
  const filterButton = (tid, label) => {
    const Button = filterTable === tid ? VipCta : VipGhost;
    return <Button key={tid} className={styles.fit} aria-pressed={filterTable === tid} onClick={() => pickTable(tid)}>{label}</Button>;
  };

  return (
    <div className={`smarterdesign ${styles.page}`}>
      <div className={styles.column}>
        <BankrollImageHeader
          art="training-hand-comparison"
          artwork={{ seal: '/images/smarterdesign/headers/training-my-playbook-seal.webp' }}
          title="Hand History"
          parent="Your Saved Hands"
          helpContent={(
            <>
              <p>Every Hand You Save Is Listed Here, Newest First. Open A Hand To See The Cards, The Board, The Players And The Action.</p>
              <p>AI Scan Reads A Screenshot Of A Hand. Check What It Read, Then Save It To This List.</p>
            </>
          )}
        />

        {stats && (
          <div className={styles.readouts}>
            <div className={styles.readout}><strong>{stats.totalHands.toLocaleString()}</strong><span>Hands</span></div>
            <div className={styles.readout}><strong>{stats.winPct}%</strong><span>Hands Won</span></div>
            <div className={styles.readout}><strong>{stats.avgPot.toLocaleString()}</strong><span>Average Pot</span></div>
          </div>
        )}

        <VipCta onClick={() => fileInputRef.current?.click()} disabled={uploadingImage} sub="Read A Hand From A Screenshot">
          {uploadingImage ? 'Scanning...' : 'AI Scan'}
        </VipCta>
        <input type="file" ref={fileInputRef} onChange={handleFileInput} accept="image/*" style={{ display: 'none' }} />

        {!loading && !loadError && olderLocked > 0 && (
          <div role="status" className={`${styles.panel} ${styles.vip}`}>
            <VipCrest className={styles.crest} />
            <div className={styles.vipCopy}>
              <strong>Showing Your Newest {olderLocked} Hands</strong>
              <p>Your Older Hands Are Saved And Open With VIP.</p>
            </div>
            <VipCta className={styles.fit} onClick={showUpgradeModal}>Go VIP</VipCta>
          </div>
        )}

        {/* A chosen table leaves one id in the list; All Tables must stay reachable. */}
        {(tableIds.length > 1 || filterTable !== 'all') && (
          <div className={styles.filters} role="group" aria-label="Filter By Table">
            {filterButton('all', 'All Tables')}
            {tableIds.map(tid => filterButton(tid, tid.length > 12 ? tid.slice(0, 12) + '…' : tid))}
          </div>
        )}

        <section className={styles.panel} aria-label="Saved Hands" aria-busy={loading || undefined}>
          <div className={styles.bar}>
            <h2>Saved Hands</h2>
            {hands.length > 0 && <span className={styles.barCount}>Newest First</span>}
          </div>

          {loading && (
            <div className={styles.state} role="status">
              <span className={styles.scan} aria-hidden="true" />
              <p>Loading Your Saved Hands...</p>
            </div>
          )}

          {!loading && loadError && (
            <div className={styles.state} role="alert">
              <strong>{loadError}</strong>
              <p>Your Hands Are Still Saved. Try Again In A Moment.</p>
              <VipGhost className={styles.fit} onClick={retry}>Try Again</VipGhost>
            </div>
          )}

          {!loading && !loadError && hands.length === 0 && (
            <div className={styles.state}>
              <strong>No Saved Hands Yet</strong>
              <p>Scan A Hand Screenshot To Save It Here.</p>
            </div>
          )}

          {hands.length > 0 && (
            <ul className={styles.hands}>
              {hands.map(h => {
                const hd = h.hand_data || {};
                const heroPlayer = (hd.players || []).find(p => String(p.id) === String(userIdRef.current));
                const heroWon = (h.winner_ids || []).includes(userIdRef.current);
                const heroNet = heroPlayer?.netResult || 0;
                const heroCards = heroPlayer?.holeCards || [];
                const winners = hd.winners || [];

                // Community cards — use hand_data.streets.flop/turn/river cards or communityCards
                const streets = hd.streets || {};
                const flopCards = streets.flop?.cards || [];
                const turnCards = streets.turn?.cards || [];
                const riverCards = streets.river?.cards || [];
                const allBoardCards = [...new Set([...flopCards, ...turnCards.slice(flopCards.length), ...riverCards.slice(turnCards.length)])].slice(0, 5);
                // Fallback to communityCards if streets didn't give us anything
                const board = allBoardCards.length > 0 ? allBoardCards : (hd.communityCards || []).slice(0, 5);

                // Action log from all streets
                const actionLog = [
                  ...(streets.preflop?.actions || []),
                  ...(streets.flop?.actions || []),
                  ...(streets.turn?.actions || []),
                  ...(streets.river?.actions || []),
                ];

                const isExpanded = expandedId === h.id;

                return (
                  <li key={h.id} className={styles.hand} style={{ '--led': heroWon ? '#4dc660' : '#f0495a' }}>
                    <button
                      type="button"
                      className={styles.handHead}
                      aria-expanded={isExpanded}
                      onClick={() => setExpandedId(isExpanded ? null : h.id)}
                    >
                      <span>
                        <span className={styles.title}>
                          <span className={heroWon ? styles.up : styles.down}>{heroWon ? 'Won' : 'Lost'}</span> Hand #{h.hand_number || '-'}
                        </span>
                        <span className={styles.meta}>
                          {formatDate(h.completed_at || h.created_at)} • {h.small_blind}/{h.big_blind} {h.variant || 'NLH'}
                        </span>
                      </span>
                      <span>
                        <span className={`${styles.net} ${tone(heroNet)}`}>{signed(heroNet)}</span>
                        <span className={styles.pot}>Pot {(h.pot_total || 0).toLocaleString()}</span>
                      </span>
                    </button>

                    {isExpanded && (
                      <div className={styles.detail}>
                        {heroCards.length > 0 && (
                          <div>
                            <h4>Your Cards</h4>
                            <div className={styles.cards}>{heroCards.map((c, i) => <PlayingCard key={i} card={cardStr(c)} width={46} arena />)}</div>
                          </div>
                        )}

                        {board.length > 0 && (
                          <div>
                            <h4>Board</h4>
                            <div className={styles.cards}>{board.map((c, i) => <PlayingCard key={i} card={cardStr(c)} width={46} arena />)}</div>
                          </div>
                        )}

                        {winners.length > 0 && (
                          <div>
                            <h4>Winners</h4>
                            <ul className={styles.lines}>
                              {winners.map((w, i) => (
                                <li key={i}><strong>{w.hand || 'Winner'}</strong> {(w.amount || 0).toLocaleString()} Chips</li>
                              ))}
                            </ul>
                          </div>
                        )}

                        {(hd.players || []).length > 0 && (
                          <div>
                            <h4>Players</h4>
                            <ul className={styles.lines}>
                              {(hd.players || []).map((pl, i) => {
                                const isHero = String(pl.id) === String(userIdRef.current);
                                return (
                                  <li key={i}>
                                    <strong className={isHero ? styles.me : undefined}>{isHero ? 'You' : `Seat ${pl.seatIndex}`}</strong>{' '}
                                    <span className={tone(pl.netResult)}>{signed(pl.netResult)}</span>
                                    {pl.showedCards && pl.holeCards ? ` [${pl.holeCards.map(c => cardStr(c)).join(' ')}]` : ''}
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        )}

                        {actionLog.length > 0 && (
                          <div>
                            <h4>Action Log ({actionLog.length})</h4>
                            <ul className={`${styles.lines} ${styles.log}`} tabIndex={0} aria-label="Action Log">
                              {actionLog.map((a, i) => {
                                const isHero = String(a.playerId) === String(userIdRef.current);
                                return (
                                  <li key={i}>
                                    <strong className={isHero ? styles.me : undefined}>{isHero ? 'You' : `${a.playerId?.slice(0, 8) || 'Player'}`}</strong>{' '}
                                    {a.type}{a.amount > 0 ? ` ${a.amount.toLocaleString()}` : ''}
                                  </li>
                                );
                              })}
                            </ul>
                          </div>
                        )}

                        <VipGhost
                          onClick={() => {
                            if (!allowed) {
                              showUpgradeModal();
                              return;
                            }
                            setSharingHand({
                              heroCards: heroCards.map(c => cardStr(c)),
                              board: board.map(c => cardStr(c)),
                              result: heroWon ? 'Won' : 'Lost',
                              amount: (heroNet >= 0 ? '+' : '') + heroNet.toLocaleString(),
                              stakes: h.small_blind + '/' + h.big_blind,
                              venue: h.table_id || 'Cash Game',
                              pot: (h.pot_total || 0).toLocaleString(),
                              playerName: 'Smarter.Poker User'
                            });
                          }}
                        >
                          Share Hand Card
                        </VipGhost>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {cropFile && <ImageCropModal file={cropFile} onCropComplete={processCroppedImage} onCancel={() => setCropFile(null)} />}
      {reviewData && <ReviewHandModal initialData={reviewData} onSave={handleReviewSave} onCancel={() => setReviewData(null)} />}
      
      {/* Modals */}
      {sharingHand && <ShareableHandCard hand={sharingHand} onClose={() => setSharingHand(null)} />}
      
      <VIPGateModal 
        visible={upgradeModalVisible}
        onClose={hideUpgradeModal}
        featureName="Hand History Pro"
        featureConfig={featureConfig}
      />
      
    </div>
  );
}

/**
 * AEO phase 3 (2026-09-18): this page served 200 with no <title> and no
 * robots meta, so an engine saw a nameless page of thirteen words and had
 * to judge the site on it. A signed-in library of one account’s own saved
 * hands. It now names itself and asks not to be indexed, which is what
 * /hub/vip-membership/manage already does.
 */
export default function HandHistoryPage() {
  return (
    <>
      <SEOHead
        title="Your Saved Hands"
        description="The Signed In Library Of Hands You Have Saved, Pasted, Or Imported, Ready To Replay And Review."
        canonical="/hub/hand-history"
        noindex
      />
      <HandHistoryPageBody />
    </>
  );
}
