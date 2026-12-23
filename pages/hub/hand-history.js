import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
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
// 2026-05-07 — UI-UX-Pro-Max icons (no-emoji-icons rule)
import { History, Check, X, Share2, Sparkles } from 'lucide-react';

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
function isRed(card) {
  const s = typeof card === 'string' ? card : cardStr(card);
  return s.endsWith('h') || s.endsWith('d');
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

  const T = {
    bg: '#0a0a0a', card: '#18191a', border: '#3E4042',
    text: '#E4E6EB', textSec: '#B0B3B8', textDim: '#65676B',
    green: '#4ade80', red: '#ef4444', gold: '#FFD700',
    accent: '#4facfe',
  };

  return (
    <div style={{ minHeight: '100vh', paddingBottom: 70, width: '100%', maxWidth: '100vw', overflowX: 'hidden', boxSizing: 'border-box', background: T.bg, padding: '20px 16px', fontFamily: "'Segoe UI', sans-serif" }}>
      <div style={{ maxWidth: 640, margin: '0 auto' }}>
        {/* Header */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
          <div>
            <h1 style={{ color: T.text, fontSize: 22, fontWeight: 600, margin: 0, letterSpacing: '-0.4px', display: 'flex', alignItems: 'center', gap: 8 }}>
              <History size={22} aria-hidden style={{ color: T.accent }} />
              <span>Hand History</span>
            </h1>
            {stats && (
              <span style={{ color: T.textSec, fontSize: 11, fontWeight: 600, display: 'block', marginTop: 4 }}>
                {stats.totalHands} Hands • {stats.winPct}% Win • Avg Pot {stats.avgPot.toLocaleString()}
              </span>
            )}
          </div>
          <div>
            <button 
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingImage}
              style={{
                background: 'linear-gradient(135deg, #a78bfa, #8b5cf6)', border: 'none',
                padding: '8px 14px', borderRadius: 8, color: '#fff', fontSize: 12, fontWeight: 700,
                cursor: 'pointer', opacity: uploadingImage ? 0.7 : 1, display: 'flex', alignItems: 'center', gap: 6
              }}
            >
              <Sparkles size={14} aria-hidden />
              {uploadingImage ? 'Scanning...' : 'AI Scan'}
            </button>
            <input type="file" ref={fileInputRef} onChange={handleFileInput} accept="image/*" style={{ display: 'none' }} />
          </div>
        </div>

        {/* Table Filter */}
        {tableIds.length > 1 && (
          <div style={{ display: 'flex', gap: 4, marginBottom: 12, flexWrap: 'wrap' }}>
            <motion.button
              whileHover={{ scale: 1.03 }}
              whileTap={{ scale: 0.97 }}
              onClick={() => { setFilterTable('all'); setLoading(true); }}
              style={{
                padding: '5px 12px', borderRadius: 8, fontSize: 10, fontWeight: 700, cursor: 'pointer',
                background: filterTable === 'all' ? 'rgba(79,172,254,0.15)' : 'rgba(255,255,255,0.04)',
                border: filterTable === 'all' ? '1px solid rgba(79,172,254,0.4)' : `1px solid ${T.border}`,
                color: filterTable === 'all' ? T.accent : T.textSec,
              }}
            >All Tables</motion.button>
            {tableIds.map(tid => (
              <motion.button
                key={tid}
                whileHover={{ scale: 1.03 }}
                whileTap={{ scale: 0.97 }}
                onClick={() => { setFilterTable(tid); setLoading(true); }}
                style={{
                  padding: '5px 12px', borderRadius: 8, fontSize: 10, fontWeight: 700, cursor: 'pointer',
                  background: filterTable === tid ? 'rgba(79,172,254,0.15)' : 'rgba(255,255,255,0.04)',
                  border: filterTable === tid ? '1px solid rgba(79,172,254,0.4)' : `1px solid ${T.border}`,
                  color: filterTable === tid ? T.accent : T.textSec,
                }}
              >{tid.length > 12 ? tid.slice(0, 12) + '…' : tid}</motion.button>
            ))}
          </div>
        )}

        {loading && (
          <div style={{ color: T.textSec, textAlign: 'center', padding: 40 }}>Loading Hand Histories...</div>
        )}

        {!loading && loadError && (
          <div role="alert" style={{ color: T.red, textAlign: 'center', padding: 16 }}>
            {loadError}
          </div>
        )}

        {!loading && !loadError && hands.length === 0 && (
          <div style={{ color: T.textDim, textAlign: 'center', padding: 40 }}>
            No Saved Hands Yet. Scan A Hand Screenshot To Save It Here.
          </div>
        )}

        {!loading && !loadError && olderLocked > 0 && (
          <div role="status" style={{
            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 12,
            padding: '10px 14px', borderRadius: 10, background: 'rgba(79,172,254,0.08)', border: '1px solid rgba(79,172,254,0.3)',
          }}>
            <span style={{ color: T.text, fontSize: 13, lineHeight: 1.4 }}>
              Showing Your Newest {olderLocked} Hands. Your Older Hands Are Saved And Open With VIP.
            </span>
            <button onClick={showUpgradeModal} style={{
              flexShrink: 0, minHeight: 44, padding: '0 16px', borderRadius: 8, cursor: 'pointer',
              background: 'rgba(79,172,254,0.15)', border: '1px solid rgba(79,172,254,0.4)', color: T.accent, fontSize: 13, fontWeight: 700,
            }}>Go VIP</button>
          </div>
        )}

        {/* Hand List */}
        <AnimatePresence>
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
              <motion.div
                key={h.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                onClick={() => setExpandedId(isExpanded ? null : h.id)}
                style={{
                  background: T.card, borderRadius: 10, padding: 12, marginBottom: 6,
                  border: `1px solid ${isExpanded ? (heroWon ? T.green : T.red) + '44' : T.border}`,
                  cursor: 'pointer', transition: 'border-color 0.2s',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div>
                    <div style={{ color: T.text, fontSize: 11, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
                      <span style={{ color: heroWon ? T.green : T.red, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        {heroWon ? <Check size={12} aria-hidden /> : <X size={12} aria-hidden />}
                        {heroWon ? 'Won' : 'Lost'}
                      </span>
                      <span style={{ color: T.textDim, fontSize: 9 }}>Hand #{h.hand_number || '-'}</span>
                    </div>
                    <div style={{ color: T.textDim, fontSize: 9, marginTop: 2 }}>
                      {formatDate(h.completed_at || h.created_at)} • {h.small_blind}/{h.big_blind} {h.variant || 'NLH'}
                    </div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div style={{
                      fontSize: 14, fontWeight: 800,
                      color: heroNet >= 0 ? T.green : T.red,
                    }}>
                      {heroNet >= 0 ? '+' : ''}{heroNet.toLocaleString()}
                    </div>
                    <div style={{ fontSize: 8, color: T.textDim }}>Pot {(h.pot_total || 0).toLocaleString()}</div>
                  </div>
                </div>

                {/* Expanded Detail */}
                <AnimatePresence>
                  {isExpanded && (
                    <motion.div
                      initial={{ height: 0, opacity: 0 }}
                      animate={{ height: 'auto', opacity: 1 }}
                      exit={{ height: 0, opacity: 0 }}
                      style={{ overflow: 'hidden', marginTop: 10 }}
                    >
                      {/* Hero Cards */}
                      {heroCards.length > 0 && (
                        <div style={{ marginBottom: 8 }}>
                          <div style={{ fontSize: 8, color: T.textDim, fontWeight: 700, textTransform: 'uppercase', marginBottom: 3 }}>Your Cards</div>
                          <div style={{ display: 'flex', gap: 3 }}>
                            {heroCards.map((c, i) => (
                              <div key={i} style={{
                                width: 28, height: 38, borderRadius: 4,
                                background: 'linear-gradient(135deg, #1a1a3e, #2a2a4e)',
                                border: '1px solid rgba(255,255,255,0.2)',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                fontSize: 11, fontWeight: 800,
                                color: isRed(c) ? '#e53935' : '#fff',
                              }}>{cardStr(c)}</div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Board */}
                      {board.length > 0 && (
                        <div style={{ marginBottom: 8 }}>
                          <div style={{ fontSize: 8, color: T.textDim, fontWeight: 700, textTransform: 'uppercase', marginBottom: 3 }}>Board</div>
                          <div style={{ display: 'flex', gap: 2 }}>
                            {board.map((c, i) => (
                              <div key={i} style={{
                                width: 24, height: 32, borderRadius: 3,
                                background: 'linear-gradient(135deg, #0a0a1e, #1a1a3e)',
                                border: '1px solid rgba(255,255,255,0.12)',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                fontSize: 9, fontWeight: 800,
                                color: isRed(c) ? '#e53935' : '#fff',
                              }}>{cardStr(c)}</div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Winners */}
                      {winners.length > 0 && (
                        <div style={{ marginBottom: 8 }}>
                          <div style={{ fontSize: 8, color: T.textDim, fontWeight: 700, textTransform: 'uppercase', marginBottom: 3 }}>Winners</div>
                          {winners.map((w, i) => (
                            <div key={i} style={{ fontSize: 10, color: T.green, fontWeight: 600 }}>
                              {w.hand || 'Winner'} - {(w.amount || 0).toLocaleString()} Chips
                            </div>
                          ))}
                        </div>
                      )}

                      {/* Players */}
                      {(hd.players || []).length > 0 && (
                        <div style={{ marginBottom: 8 }}>
                          <div style={{ fontSize: 8, color: T.textDim, fontWeight: 700, textTransform: 'uppercase', marginBottom: 3 }}>Players</div>
                          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                            {(hd.players || []).map((pl, i) => (
                              <div key={i} style={{
                                fontSize: 9, color: pl.netResult >= 0 ? T.green : T.red, fontWeight: 600,
                                background: 'rgba(255,255,255,0.03)', padding: '2px 6px', borderRadius: 4,
                              }}>
                                {String(pl.id) === String(userIdRef.current) ? '⭐ You' : `Seat ${pl.seatIndex}`}
                                : {pl.netResult >= 0 ? '+' : ''}{pl.netResult}
                                {pl.showedCards && pl.holeCards ? ` [${pl.holeCards.map(c => cardStr(c)).join('')}]` : ''}
                              </div>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Action Log */}
                      {actionLog.length > 0 && (
                        <div>
                          <div style={{ fontSize: 8, color: T.textDim, fontWeight: 700, textTransform: 'uppercase', marginBottom: 3 }}>Action Log ({actionLog.length})</div>
                          <div style={{ maxHeight: 100, overflowY: 'auto' }}>
                            {actionLog.map((a, i) => {
                              const isHero = String(a.playerId) === String(userIdRef.current);
                              return (
                                <div key={i} style={{ fontSize: 9, color: T.textSec, padding: '1px 0' }}>
                                  <span style={{ color: isHero ? T.accent : T.text, fontWeight: isHero ? 700 : 600 }}>
                                    {isHero ? '⭐ You' : `${a.playerId?.slice(0, 8) || 'Player'}`}
                                  </span>{' '}
                                  {a.type}{a.amount > 0 ? ` ${a.amount.toLocaleString()}` : ''}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* Share Button */}
                      <div style={{ marginTop: 12, textAlign: 'right' }}>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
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
                          style={{
                            background: 'rgba(79,172,254,0.1)', border: '1px solid rgba(79,172,254,0.3)',
                            color: T.accent, fontSize: 11, fontWeight: 700, padding: '6px 14px',
                            borderRadius: 20, cursor: 'pointer'
                          }}
                        >
                          <Share2 size={12} aria-hidden style={{ verticalAlign: '-1px', marginRight: 4 }} />Share Hand Card
                        </button>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </motion.div>
            );
          })}
        </AnimatePresence>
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
