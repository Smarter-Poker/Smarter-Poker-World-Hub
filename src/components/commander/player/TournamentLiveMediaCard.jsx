/**
 * Live Tournament Media Blog, Public Chip-Count Leaderboard & RFID Feed (#7)
 *
 * Mounted on:
 *   - `/hub/commander/tournament/[id]/clock`
 *   - `/hub/commander/tournament/[id]/my-status`
 *
 * Follows `#SMARTERDESIGN` palette, Rule 0 (zero em-dashes), and zero
 * `window.alert` / `window.confirm` / `dangerouslySetInnerHTML`.
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { Trophy, Newspaper, Spade, Share2, CheckCircle, Loader2, Users } from 'lucide-react';
import { getAccessToken } from '../../../lib/authUtils';

function cleanCopy(str) {
  return String(str || '').replace(/\u2014/g, '-').trim();
}

function normalizeMediaFeed(raw) {
  const root = raw?.data && typeof raw.data === 'object' ? raw.data : (raw || {});

  const rawLeaders = Array.isArray(root.chip_leaders)
    ? root.chip_leaders
    : Array.isArray(root.leaderboard)
      ? root.leaderboard
      : [];
  const chipLeaders = rawLeaders.slice(0, 10).map((item, idx) => ({
    id: item?.id || item?.entry_id || `leader-${idx}`,
    rank: Number(item?.rank) || idx + 1,
    player_name: cleanCopy(item?.player_name || item?.display_name || item?.name || 'Player'),
    chips: Math.max(0, Number(item?.chips ?? item?.current_chips ?? item?.stack ?? 0) || 0),
    table_number: item?.table_number ?? null,
    seat_number: item?.seat_number ?? null,
    big_blinds: Number(item?.big_blinds ?? item?.bb) > 0 ? Number(item?.big_blinds ?? item?.bb) : null,
  }));

  const rawUpdates = Array.isArray(root.updates)
    ? root.updates
    : Array.isArray(root.posts)
      ? root.posts
      : Array.isArray(root.media_posts)
        ? root.media_posts
        : Array.isArray(root.feed)
          ? root.feed
          : [];
  const updates = rawUpdates.map((u, idx) => ({
    id: u?.id || `post-${idx}`,
    category: cleanCopy(u?.category || u?.post_type || u?.type || 'update').toLowerCase(),
    title: cleanCopy(u?.title || u?.headline || ''),
    body: cleanCopy(u?.body || u?.content || u?.summary || u?.message || ''),
    level: u?.level ?? null,
    created_at: u?.created_at || u?.posted_at || null,
  })).filter((u) => u.title || u.body);

  const rawHands = Array.isArray(root.embargo_cleared_hands)
    ? root.embargo_cleared_hands
    : Array.isArray(root.rfid_hands)
      ? root.rfid_hands
      : Array.isArray(root.featured_hands)
        ? root.featured_hands
        : [];
  const rfidHands = rawHands.map((h, idx) => ({
    id: h?.id || h?.hand_id || `rfid-${idx}`,
    hand_id: h?.hand_id || h?.id || null,
    hand_number: h?.hand_number ?? null,
    winner_name: cleanCopy(h?.winner_name || h?.winner || 'Winner'),
    pot_size: Math.max(0, Number(h?.pot_size ?? h?.pot ?? 0) || 0),
    summary: cleanCopy(h?.summary || h?.action_summary || ''),
    board: Array.isArray(h?.board) ? h.board.map((c) => cleanCopy(c)).filter(Boolean) : [],
  }));

  const rawShare = root.share_card || root.winner_card || root.final_table_card || null;
  const shareCard = rawShare && typeof rawShare === 'object'
    ? {
        card_type: cleanCopy(rawShare.card_type || rawShare.type || 'final_table'),
        headline: cleanCopy(rawShare.headline || rawShare.title || ''),
        winner_name: cleanCopy(rawShare.winner_name || ''),
        prize_amount: Number(rawShare.prize_amount ?? rawShare.payout ?? 0) || 0,
        share_url: cleanCopy(rawShare.share_url || ''),
      }
    : null;

  return { chipLeaders, updates, rfidHands, shareCard };
}

function categoryLabel(cat) {
  if (cat === 'bustout' || cat === 'elimination') return 'Elimination';
  if (cat === 'final_table') return 'Final Table';
  if (cat === 'winner' || cat === 'champion') return 'Champion';
  if (cat === 'hand' || cat === 'notable_hand') return 'Featured Hand';
  return 'Live Update';
}

export default function TournamentLiveMediaCard({
  tournamentId,
  tournamentName = '',
  className = '',
}) {
  const [feed, setFeed] = useState({ chipLeaders: [], updates: [], rfidHands: [], shareCard: null });
  const [loading, setLoading] = useState(true);
  const [copiedShare, setCopiedShare] = useState(false);
  const activeIdRef = useRef(tournamentId);
  activeIdRef.current = tournamentId;

  const loadMediaFeed = useCallback(async (signal) => {
    if (!tournamentId) {
      setLoading(false);
      return;
    }
    try {
      const token = typeof getAccessToken === 'function' ? getAccessToken() : null;
      const headers = token ? { Authorization: `Bearer ${token}` } : {};
      const res = await fetch(
        `/api/commander/tournaments/${encodeURIComponent(String(tournamentId))}/media-feed`,
        {
          headers,
          cache: 'no-store',
          ...(signal instanceof AbortSignal ? { signal } : {}),
        }
      );
      if (signal?.aborted || String(activeIdRef.current) !== String(tournamentId)) return;
      if (!res.ok) {
        setFeed({ chipLeaders: [], updates: [], rfidHands: [], shareCard: null });
        return;
      }
      const json = await res.json().catch(() => ({}));
      setFeed(normalizeMediaFeed(json));
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setFeed({ chipLeaders: [], updates: [], rfidHands: [], shareCard: null });
      }
    } finally {
      if (!signal?.aborted && String(activeIdRef.current) === String(tournamentId)) {
        setLoading(false);
      }
    }
  }, [tournamentId]);

  useEffect(() => {
    if (!tournamentId) return undefined;
    setLoading(true);
    const controller = new AbortController();
    loadMediaFeed(controller.signal);
    const timer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      loadMediaFeed(controller.signal);
    }, 30000);
    return () => {
      controller.abort();
      clearInterval(timer);
    };
  }, [tournamentId, loadMediaFeed]);

  const handleCopyShareCard = useCallback(async () => {
    const cleanTitle = cleanCopy(tournamentName) || 'Club Commander Live Tournament';
    const topLeader = feed.chipLeaders[0];
    const url = feed.shareCard?.share_url
      || `https://smarter.poker/hub/commander/tournament/${encodeURIComponent(String(tournamentId))}/clock`;
    const parts = [cleanTitle];
    if (feed.shareCard?.winner_name) {
      const prizeStr = feed.shareCard.prize_amount > 0
        ? ` ($${feed.shareCard.prize_amount.toLocaleString('en-US')})`
        : '';
      parts.push(`Champion: ${feed.shareCard.winner_name}${prizeStr}`);
    } else if (feed.shareCard?.headline) {
      parts.push(feed.shareCard.headline);
    } else if (topLeader) {
      parts.push(`Chip Leader: ${topLeader.player_name} (${topLeader.chips.toLocaleString('en-US')} Chips)`);
    } else {
      parts.push('Final Table & Live Chip Leaderboard');
    }
    parts.push(url);
    const textToCopy = parts.join(' - ');

    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(textToCopy);
      }
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 3000);
    } catch {
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 3000);
    }
  }, [feed, tournamentId, tournamentName]);

  if (!tournamentId) return null;

  const hasAnyContent =
    feed.chipLeaders.length > 0
    || feed.updates.length > 0
    || feed.rfidHands.length > 0
    || Boolean(feed.shareCard);

  return (
    <section
      data-testid="tournament-live-media-card"
      aria-labelledby="tournament-live-media-heading"
      className={`rounded-2xl bg-[#0A1829] border border-[#445E77] overflow-hidden ${className}`.trim()}
    >
      <div className="p-4 border-b border-[#445E77] flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#040D18] border border-[#22D3EE]/40 flex items-center justify-center shrink-0">
            <Newspaper className="w-5 h-5 text-[#22D3EE]" aria-hidden="true" />
          </div>
          <div>
            <h2 id="tournament-live-media-heading" className="font-bold text-[#F2F7FF] text-base">
              Live Media Blog &amp; Chip Leaderboard
            </h2>
            <p className="text-xs text-[#9FB3C8]">
              Verified Floor Updates, Public Stacks, &amp; Embargo-Cleared RFID Hands
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="copy-tournament-share-card-btn"
          onClick={handleCopyShareCard}
          className="px-3 py-2 rounded-lg bg-[#0C55C0] hover:bg-[#1981EC] border border-[#86DAFF] text-[#F2F7FF] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
        >
          {copiedShare ? (
            <>
              <CheckCircle className="w-3.5 h-3.5 text-[#10B981]" aria-hidden="true" />
              <span data-testid="tournament-share-card-copied-status">Share Card Copied</span>
            </>
          ) : (
            <>
              <Share2 className="w-3.5 h-3.5 text-[#86DAFF]" aria-hidden="true" />
              <span>Copy Winner / Final-Table Card</span>
            </>
          )}
        </button>
      </div>

      {loading ? (
        <div className="p-6 flex items-center justify-center gap-2 text-sm text-[#9FB3C8]">
          <Loader2 className="w-5 h-5 animate-spin text-[#22D3EE]" aria-hidden="true" />
          <span>Loading Live Media Feed...</span>
        </div>
      ) : !hasAnyContent ? (
        <div className="p-6 text-center">
          <Users className="w-8 h-8 text-[#5A7590] mx-auto mb-2" aria-hidden="true" />
          <p className="text-sm font-semibold text-[#BDD0E2]">
            No Media Posts Yet For This Tournament
          </p>
          <p className="text-xs text-[#9FB3C8] mt-1">
            Chip Leaders, Eliminations, And Embargo-Cleared RFID Hands Appear Automatically As Play Progresses.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#445E77]">
          {/* Public Chip-Count Leaderboard */}
          {feed.chipLeaders.length > 0 && (
            <div className="p-4" data-testid="tournament-media-chip-leaders">
              <div className="flex items-center gap-2 mb-3">
                <Trophy className="w-4 h-4 text-[#22D3EE]" aria-hidden="true" />
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#86DAFF]">
                  Public Chip-Count Leaders
                </h3>
              </div>
              <div className="space-y-2">
                {feed.chipLeaders.map((leader) => (
                  <div
                    key={leader.id}
                    data-testid={`media-chip-leader-row-${leader.rank}`}
                    className="flex items-center justify-between gap-3 px-3 py-2 rounded-lg bg-[#040D18] border border-[#2A4560]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-6 h-6 rounded-full bg-[#132A42] border border-[#86DAFF]/50 text-[#86DAFF] text-xs font-extrabold flex items-center justify-center shrink-0">
                        {leader.rank}
                      </span>
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[#F2F7FF] truncate">
                          {leader.player_name}
                        </p>
                        {leader.table_number != null && (
                          <p className="text-[11px] text-[#9FB3C8]">
                            Table {leader.table_number}
                            {leader.seat_number != null ? ` / Seat ${leader.seat_number}` : ''}
                          </p>
                        )}
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="text-sm font-extrabold text-[#10B981] tabular-nums">
                        {leader.chips.toLocaleString('en-US')}
                      </p>
                      {leader.big_blinds != null && (
                        <p className="text-[11px] text-[#86DAFF] tabular-nums">
                          {leader.big_blinds} BB
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Bustouts & Floor Hand Updates */}
          {feed.updates.length > 0 && (
            <div className="p-4" data-testid="tournament-media-updates-list">
              <div className="flex items-center gap-2 mb-3">
                <Newspaper className="w-4 h-4 text-[#86DAFF]" aria-hidden="true" />
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#86DAFF]">
                  Live Tournament Blog &amp; Bustouts
                </h3>
              </div>
              <div className="space-y-2.5">
                {feed.updates.map((post) => (
                  <article
                    key={post.id}
                    className="p-3 rounded-lg bg-[#040D18] border border-[#2A4560]"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="px-2 py-0.5 rounded bg-[#0C55C0]/30 border border-[#86DAFF]/40 text-[#86DAFF] text-[11px] font-bold">
                        {categoryLabel(post.category)}
                        {post.level != null ? ` · Level ${post.level}` : ''}
                      </span>
                      {post.created_at && Number.isFinite(Date.parse(post.created_at)) && (
                        <span className="text-[11px] text-[#9FB3C8]">
                          {new Date(post.created_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                        </span>
                      )}
                    </div>
                    {post.title && (
                      <h4 className="text-sm font-bold text-[#F2F7FF] mt-1">{post.title}</h4>
                    )}
                    {post.body && (
                      <p className="text-xs text-[#BDD0E2] mt-1 leading-relaxed">{post.body}</p>
                    )}
                  </article>
                ))}
              </div>
            </div>
          )}

          {/* Embargo-Cleared RFID Broadcast Hands */}
          {feed.rfidHands.length > 0 && (
            <div className="p-4" data-testid="tournament-media-rfid-hands">
              <div className="flex items-center gap-2 mb-3">
                <Spade className="w-4 h-4 text-[#10B981]" aria-hidden="true" />
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#10B981]">
                  Embargo-Cleared RFID Feature Hands
                </h3>
              </div>
              <div className="space-y-2">
                {feed.rfidHands.map((hand) => (
                  <div
                    key={hand.id}
                    className="p-3 rounded-lg bg-[#040D18] border border-[#2A4560] flex items-center justify-between gap-3 flex-wrap"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-xs font-bold text-[#86DAFF]">
                          {hand.hand_number != null ? `RFID Hand #${hand.hand_number}` : 'RFID Feature Hand'}
                        </span>
                        <span className="text-xs font-semibold text-[#10B981]">
                          Winner: {hand.winner_name}
                        </span>
                        {hand.pot_size > 0 && (
                          <span className="text-xs text-[#9FB3C8]">
                            Pot: {hand.pot_size.toLocaleString('en-US')}
                          </span>
                        )}
                      </div>
                      {hand.summary && (
                        <p className="text-xs text-[#BDD0E2] mt-1">{hand.summary}</p>
                      )}
                      {hand.board.length > 0 && (
                        <p className="text-[11px] font-mono text-[#86DAFF] mt-1">
                          Board: {hand.board.join(' ')}
                        </p>
                      )}
                    </div>
                    {hand.hand_id && (
                      <Link
                        href={`/hub/commander/hand-history/${encodeURIComponent(String(hand.hand_id))}`}
                        className="px-2.5 py-1.5 rounded bg-[#132A42] border border-[#86DAFF]/50 text-[#86DAFF] text-xs font-bold hover:bg-[#0C55C0] hover:text-[#F2F7FF] transition-colors shrink-0"
                      >
                        Replay Hand
                      </Link>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
