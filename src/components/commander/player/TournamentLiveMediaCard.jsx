/**
 * Live Tournament Media Blog, Public Chip-Count Leaderboard, Winner SVG Trophy Card & RFID Feed (#7 / P4-23)
 *
 * Mounted on:
 *   - `/hub/commander/tournament/[id]`
 *   - `/hub/commander/tournament/[id]/clock`
 *   - `/hub/commander/tournament/[id]/my-status`
 *
 * Follows `#SMARTERDESIGN` Cobalt / Satin palette, Rule 0 (zero em-dashes / en-dashes),
 * and zero `window.alert` / `window.confirm` / `dangerouslySetInnerHTML`.
 */
import { useState, useEffect, useCallback, useRef } from 'react';
import Link from 'next/link';
import { Trophy, Newspaper, Spade, Share2, CheckCircle, Loader2, Users, Download, Award } from 'lucide-react';
import { getAccessToken, getFreshAccessToken } from '../../../lib/authUtils';

function cleanCopy(str) {
  return String(str || '').replace(/[\u2012\u2013\u2014\u2015]/g, '-').trim();
}

function cleanMarkdownBody(str) {
  return cleanCopy(str)
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/^#{1,4}\s+/gm, '')
    .trim();
}

export function formatMediaUpdateTypeLabel(rawType) {
  const key = cleanCopy(rawType || 'update').toLowerCase().replace(/[\s-]+/g, '_');
  if (key === 'chip_leader' || key === 'chipleader') return 'Chip Leader';
  if (key === 'rfid_feature_hand' || key === 'rfid_hand') return 'RFID Feature Hand';
  if (key === 'hand_update' || key === 'hand' || key === 'notable_hand') return 'Hand Update';
  if (key === 'bustout' || key === 'elimination') return 'Elimination';
  if (key === 'final_table') return 'Final Table';
  if (key === 'winner' || key === 'champion') return 'Champion';
  if (key === 'level_change' || key === 'blind_level') return 'Blind Level';
  if (key === 'payout_update' || key === 'in_the_money') return 'In The Money';
  if (key === 'update' || key === 'general') return 'Live Update';
  return key
    .split('_')
    .filter(Boolean)
    .map((word) => (word.toLowerCase() === 'rfid' ? 'RFID' : word.charAt(0).toUpperCase() + word.slice(1)))
    .join(' ') || 'Live Update';
}

export function normalizeMediaFeed(raw) {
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

  const updates = rawUpdates.map((u, idx) => {
    const rawCat = cleanCopy(u?.update_type || u?.category || u?.post_type || u?.type || 'update').toLowerCase();
    const rawBody = u?.body_markdown || u?.body || u?.content || u?.summary || u?.message || '';
    return {
      id: u?.id || `post-${idx}`,
      category: rawCat,
      update_type: rawCat,
      category_label: formatMediaUpdateTypeLabel(rawCat),
      title: cleanCopy(u?.title || u?.headline || ''),
      body: cleanMarkdownBody(rawBody),
      body_markdown: cleanCopy(u?.body_markdown || ''),
      level: u?.level ?? u?.blind_level ?? null,
      created_at: u?.created_at || u?.posted_at || null,
      raw: u,
    };
  }).filter((u) => u.title || u.body);

  const explicitHands = Array.isArray(root.embargo_cleared_hands)
    ? root.embargo_cleared_hands
    : Array.isArray(root.rfid_hands)
      ? root.rfid_hands
      : Array.isArray(root.featured_hands)
        ? root.featured_hands
        : null;

  let rfidHands = [];
  if (Array.isArray(explicitHands) && explicitHands.length > 0) {
    rfidHands = explicitHands.map((h, idx) => ({
      id: h?.id || h?.hand_id || `rfid-${idx}`,
      hand_id: h?.hand_id || h?.id || null,
      hand_number: h?.hand_number ?? null,
      winner_name: cleanCopy(h?.winner_name || h?.winner || h?.player_name || 'Winner'),
      pot_size: Math.max(0, Number(h?.pot_size ?? h?.pot ?? 0) || 0),
      summary: cleanMarkdownBody(h?.summary || h?.action_summary || h?.body_markdown || h?.body || ''),
      board: Array.isArray(h?.board) ? h.board.map((c) => cleanCopy(c)).filter(Boolean) : [],
    }));
  } else {
    const derivedFromUpdates = rawUpdates.filter((u) => {
      const t = cleanCopy(u?.update_type || u?.category || u?.post_type || u?.type || '').toLowerCase();
      return t === 'rfid_feature_hand' || t === 'rfid_hand';
    });
    rfidHands = derivedFromUpdates.map((u, idx) => {
      const meta = (u?.metadata && typeof u.metadata === 'object') ? u.metadata : {};
      const boardArr = Array.isArray(u?.board)
        ? u.board
        : Array.isArray(meta.board)
          ? meta.board
          : [];
      return {
        id: u?.id || meta.hand_id || u?.hand_id || `rfid-update-${idx}`,
        hand_id: u?.hand_id || meta.hand_id || null,
        hand_number: u?.hand_number ?? meta.hand_number ?? null,
        winner_name: cleanCopy(
          u?.winner_name
          || meta.winner_name
          || u?.player_name
          || meta.player_name
          || u?.title
          || 'Feature Table Winner'
        ),
        pot_size: Math.max(0, Number(u?.pot_size ?? meta.pot_size ?? u?.pot ?? meta.pot ?? 0) || 0),
        summary: cleanMarkdownBody(u?.body_markdown || u?.body || u?.summary || meta.summary || u?.title || ''),
        board: boardArr.map((c) => cleanCopy(c)).filter(Boolean),
      };
    });
  }

  const rawShare = root.winner_share_card || root.share_card || root.winner_card || root.final_table_card || null;
  let shareCard = null;
  if (rawShare && typeof rawShare === 'object') {
    const playerName = cleanCopy(rawShare.player_name || rawShare.winner_name || '');
    const payoutUsd = Number(rawShare.payout_usd ?? rawShare.prize_amount ?? rawShare.payout ?? 0) || 0;
    const payoutFormatted = cleanCopy(
      rawShare.payout_formatted
      || (payoutUsd > 0 ? `$${payoutUsd.toLocaleString('en-US')}` : '')
    );
    const rawSvg = typeof rawShare.svg === 'string' ? cleanCopy(rawShare.svg) : '';
    const rawDataUri = typeof rawShare.svg_data_uri === 'string' ? rawShare.svg_data_uri.trim() : '';
    const svgDataUri = rawDataUri.startsWith('data:image/svg+xml')
      ? rawDataUri
      : (rawSvg.startsWith('<svg') ? `data:image/svg+xml;utf8,${encodeURIComponent(rawSvg)}` : '');

    shareCard = {
      card_type: cleanCopy(rawShare.card_type || rawShare.type || 'winner_trophy'),
      player_name: playerName,
      winner_name: playerName,
      badge_title: cleanCopy(rawShare.badge_title || rawShare.headline || rawShare.title || 'Tournament Champion'),
      headline: cleanCopy(rawShare.headline || rawShare.badge_title || rawShare.title || ''),
      place_ordinal: cleanCopy(rawShare.place_ordinal || (rawShare.place ? `#${rawShare.place}` : '')),
      payout_formatted: payoutFormatted,
      payout_usd: payoutUsd,
      prize_amount: payoutUsd,
      event_name: cleanCopy(rawShare.event_name || rawShare.tournament_name || ''),
      venue_name: cleanCopy(rawShare.venue_name || ''),
      verification_code: cleanCopy(rawShare.verification_code || ''),
      share_caption: cleanCopy(rawShare.share_caption || ''),
      svg: rawSvg,
      svg_data_uri: svgDataUri,
      share_url: cleanCopy(rawShare.share_url || ''),
    };
  }

  return { chipLeaders, updates, rfidHands, shareCard };
}

export default function TournamentLiveMediaCard({
  tournamentId,
  tournamentName = '',
  className = '',
  t = null,
}) {
  const tr = (key, fallback) =>
    typeof t === 'function' && t(key) && t(key) !== key ? t(key) : fallback;
  const [feed, setFeed] = useState({ chipLeaders: [], updates: [], rfidHands: [], shareCard: null });
  const [loading, setLoading] = useState(true);
  const [copiedShare, setCopiedShare] = useState(false);
  const [downloadedSvg, setDownloadedSvg] = useState(false);
  const activeIdRef = useRef(tournamentId);
  activeIdRef.current = tournamentId;

  const loadMediaFeed = useCallback(async (signal) => {
    if (!tournamentId) {
      setLoading(false);
      return;
    }
    try {
      const token =
        (typeof getFreshAccessToken === 'function'
          ? await getFreshAccessToken().catch(() => null)
          : null)
        || (typeof getAccessToken === 'function' ? getAccessToken() : null);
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
      if (typeof document !== 'undefined' && (document.visibilityState === 'hidden' || document.hidden)) return;
      loadMediaFeed(controller.signal);
    }, 30000);
    const onVisibility = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible' && !document.hidden) {
        loadMediaFeed(controller.signal);
      }
    };
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      document.addEventListener('visibilitychange', onVisibility);
    }
    return () => {
      controller.abort();
      clearInterval(timer);
      if (typeof document !== 'undefined' && typeof document.removeEventListener === 'function') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
    };
  }, [tournamentId, loadMediaFeed]);

  const buildShareText = useCallback(() => {
    const cleanTitle = feed.shareCard?.event_name || cleanCopy(tournamentName) || 'Club Commander Live Tournament';
    const topLeader = feed.chipLeaders[0];
    const url = feed.shareCard?.share_url
      || `https://smarter.poker/hub/commander/tournament/${encodeURIComponent(String(tournamentId))}/clock`;

    if (feed.shareCard?.share_caption) {
      return {
        title: cleanTitle,
        text: `${feed.shareCard.share_caption} ${url}`.trim(),
        url,
      };
    }

    const parts = [cleanTitle];
    if (feed.shareCard?.player_name) {
      const placePrefix = feed.shareCard.place_ordinal ? `${feed.shareCard.place_ordinal} ` : 'Champion: ';
      const prizeStr = feed.shareCard.payout_formatted
        ? ` (${feed.shareCard.payout_formatted})`
        : (feed.shareCard.prize_amount > 0 ? ` ($${feed.shareCard.prize_amount.toLocaleString('en-US')})` : '');
      parts.push(`${placePrefix}${feed.shareCard.player_name}${prizeStr}`);
    } else if (feed.shareCard?.headline) {
      parts.push(feed.shareCard.headline);
    } else if (topLeader) {
      parts.push(`Chip Leader: ${topLeader.player_name} (${topLeader.chips.toLocaleString('en-US')} Chips)`);
    } else {
      parts.push('Final Table & Live Chip Leaderboard');
    }
    parts.push(url);
    return {
      title: cleanTitle,
      text: parts.join(' - '),
      url,
    };
  }, [feed, tournamentId, tournamentName]);

  const handleCopyShareCard = useCallback(async () => {
    const { title, text, url } = buildShareText();
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
        await navigator.share({ title, text, url });
        setCopiedShare(true);
        setTimeout(() => setCopiedShare(false), 3000);
        return;
      }
    } catch {
      /* fall through to clipboard */
    }
    try {
      if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
      }
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 3000);
    } catch {
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 3000);
    }
  }, [buildShareText]);

  const handleDownloadTrophySvg = useCallback(() => {
    const card = feed.shareCard;
    if (!card || typeof document === 'undefined') return;
    let svgContent = card.svg || '';
    if (!svgContent && card.svg_data_uri) {
      const commaIdx = card.svg_data_uri.indexOf(',');
      if (commaIdx > 0) {
        const meta = card.svg_data_uri.slice(0, commaIdx);
        const payload = card.svg_data_uri.slice(commaIdx + 1);
        try {
          svgContent = meta.includes(';base64')
            ? atob(payload)
            : decodeURIComponent(payload);
        } catch {
          svgContent = '';
        }
      }
    }
    if (!svgContent && !card.svg_data_uri) return;

    const slug = String(card.verification_code || tournamentId || 'winner')
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-');
    const filename = `smarter-poker-trophy-${slug}.svg`;

    if (svgContent && typeof Blob !== 'undefined' && typeof URL !== 'undefined' && URL.createObjectURL) {
      const blob = new Blob([svgContent], { type: 'image/svg+xml;charset=utf-8' });
      const blobUrl = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = blobUrl;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 5000);
    } else if (card.svg_data_uri) {
      const anchor = document.createElement('a');
      anchor.href = card.svg_data_uri;
      anchor.download = filename;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
    }
    setDownloadedSvg(true);
    setTimeout(() => setDownloadedSvg(false), 3000);
  }, [feed.shareCard, tournamentId]);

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
      className={`rounded-2xl bg-[#0A192F] border border-[#445E77] overflow-hidden ${className}`.trim()}
    >
      <div className="p-4 border-b border-[#445E77] flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[#040D18] border border-[#1981EC]/50 flex items-center justify-center shrink-0">
            <Newspaper className="w-5 h-5 text-[#86DAFF]" aria-hidden="true" />
          </div>
          <div>
            <h2 id="tournament-live-media-heading" className="font-bold text-[#F2F7FF] text-base">
              {tr('media_feed_title', 'Live Media Blog & Chip Leaderboard')}
            </h2>
            <p className="text-xs text-[#D7E5F8]/80">
              {tr('media_feed_subtitle', 'Verified Floor Updates, Public Stacks, & Embargo-Cleared RFID Hands')}
            </p>
          </div>
        </div>

        <button
          type="button"
          data-testid="copy-tournament-share-card-btn"
          onClick={handleCopyShareCard}
          className="min-h-[44px] px-3.5 py-2 rounded-lg bg-[#1054AE] hover:bg-[#1981EC] border border-[#86DAFF] text-[#F2F7FF] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
        >
          {copiedShare ? (
            <>
              <CheckCircle className="w-3.5 h-3.5 text-[#38BDF8]" aria-hidden="true" />
              <span data-testid="tournament-share-card-copied-status">
                {tr('media_feed_copied', 'Share Card Copied')}
              </span>
            </>
          ) : (
            <>
              <Share2 className="w-3.5 h-3.5 text-[#86DAFF]" aria-hidden="true" />
              <span>{tr('media_feed_share_btn', 'Share Result')}</span>
            </>
          )}
        </button>
      </div>

      {loading ? (
        <div className="p-6 flex items-center justify-center gap-2 text-sm text-[#D7E5F8]">
          <Loader2 className="w-5 h-5 animate-spin text-[#86DAFF]" aria-hidden="true" />
          <span>{tr('media_feed_loading', 'Loading Live Media Feed...')}</span>
        </div>
      ) : !hasAnyContent ? (
        <div className="p-6 text-center">
          <Users className="w-8 h-8 text-[#5A7590] mx-auto mb-2" aria-hidden="true" />
          <p className="text-sm font-semibold text-[#D7E5F8]">
            {tr('media_feed_empty', 'No Media Posts Yet For This Tournament')}
          </p>
          <p className="text-xs text-[#9FB3C8] mt-1">
            Chip Leaders, Eliminations, And Embargo-Cleared RFID Hands Appear Automatically As Play Progresses.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-[#445E77]">
          {/* Certified Winner / Final-Table SVG Trophy Card */}
          {feed.shareCard && (
            <div className="p-4 bg-[#040D18]/80 space-y-3" data-testid="tournament-winner-trophy-card">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <Award className="w-4 h-4 text-[#86DAFF]" aria-hidden="true" />
                  <h3 className="text-xs font-bold uppercase tracking-wide text-[#86DAFF]">
                    {feed.shareCard.badge_title || 'Official Winner Trophy Card'}
                  </h3>
                </div>
                {feed.shareCard.verification_code && (
                  <span
                    data-testid="winner-trophy-verification-code"
                    className="px-2 py-0.5 rounded bg-[#1054AE]/25 border border-[#86DAFF]/40 text-[11px] font-mono font-bold text-[#D7E5F8]"
                  >
                    {feed.shareCard.verification_code}
                  </span>
                )}
              </div>

              {feed.shareCard.svg_data_uri && (
                <div className="rounded-xl overflow-hidden border border-[#445E77] bg-[#0A192F]">
                  <img
                    data-testid="winner-trophy-svg-preview"
                    src={feed.shareCard.svg_data_uri}
                    alt={`${feed.shareCard.player_name || 'Tournament Winner'} Trophy Card`}
                    className="w-full h-auto block"
                  />
                </div>
              )}

              <div className="flex items-center justify-between gap-3 flex-wrap">
                <div>
                  {feed.shareCard.player_name && (
                    <p className="text-sm font-extrabold text-[#F2F7FF]">
                      {feed.shareCard.place_ordinal ? `${feed.shareCard.place_ordinal} - ` : ''}
                      {feed.shareCard.player_name}
                    </p>
                  )}
                  <p className="text-xs text-[#D7E5F8]/80">
                    {[feed.shareCard.event_name, feed.shareCard.venue_name].filter(Boolean).join(' · ')}
                  </p>
                </div>
                {feed.shareCard.payout_formatted && (
                  <span className="text-base font-extrabold text-[#38BDF8] tabular-nums">
                    {feed.shareCard.payout_formatted}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                {(feed.shareCard.svg_data_uri || feed.shareCard.svg) && (
                  <button
                    type="button"
                    data-testid="download-winner-trophy-svg-btn"
                    onClick={handleDownloadTrophySvg}
                    className="min-h-[44px] px-3.5 py-2 rounded-lg bg-[#1054AE] hover:bg-[#1981EC] border border-[#86DAFF] text-[#F2F7FF] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Download className="w-4 h-4 text-[#D7E5F8]" aria-hidden="true" />
                    <span>{downloadedSvg ? 'Trophy Card Downloaded' : 'Download Trophy Card (.SVG)'}</span>
                  </button>
                )}
                <button
                  type="button"
                  data-testid="share-winner-trophy-btn"
                  onClick={handleCopyShareCard}
                  className="min-h-[44px] px-3.5 py-2 rounded-lg bg-[#0A192F] hover:bg-[#132A42] border border-[#445E77] text-[#F2F7FF] text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                >
                  <Share2 className="w-4 h-4 text-[#86DAFF]" aria-hidden="true" />
                  <span>{copiedShare ? 'Result Shared' : 'Share Result'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Public Chip-Count Leaderboard */}
          {feed.chipLeaders.length > 0 && (
            <div className="p-4" data-testid="tournament-media-chip-leaders">
              <div className="flex items-center gap-2 mb-3">
                <Trophy className="w-4 h-4 text-[#86DAFF]" aria-hidden="true" />
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#86DAFF]">
                  {tr('media_feed_chip_leaders', 'Public Chip-Count Leaders')}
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
                      <span className="w-6 h-6 rounded-full bg-[#1054AE]/30 border border-[#86DAFF]/50 text-[#D7E5F8] text-xs font-extrabold flex items-center justify-center shrink-0">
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
                      <p className="text-sm font-extrabold text-[#38BDF8] tabular-nums">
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
                  {tr('media_feed_blog_bustouts', 'Live Tournament Blog & Bustouts')}
                </h3>
              </div>
              <div className="space-y-2.5">
                {feed.updates.map((post) => (
                  <article
                    key={post.id}
                    className="p-3 rounded-lg bg-[#040D18] border border-[#2A4560]"
                  >
                    <div className="flex items-center justify-between gap-2 mb-1">
                      <span className="px-2 py-0.5 rounded bg-[#1054AE]/30 border border-[#86DAFF]/40 text-[#86DAFF] text-[11px] font-bold">
                        {post.category_label}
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
                      <p className="text-xs text-[#D7E5F8] mt-1 leading-relaxed whitespace-pre-line">{post.body}</p>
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
                <Spade className="w-4 h-4 text-[#38BDF8]" aria-hidden="true" />
                <h3 className="text-xs font-bold uppercase tracking-wide text-[#38BDF8]">
                  {tr('media_feed_rfid_hands', 'Embargo-Cleared RFID Feature Hands')}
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
                        <span className="text-xs font-semibold text-[#38BDF8]">
                          Winner: {hand.winner_name}
                        </span>
                        {hand.pot_size > 0 && (
                          <span className="text-xs text-[#9FB3C8]">
                            Pot: {hand.pot_size.toLocaleString('en-US')}
                          </span>
                        )}
                      </div>
                      {hand.summary && (
                        <p className="text-xs text-[#D7E5F8] mt-1">{hand.summary}</p>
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
                        className="min-h-[44px] inline-flex items-center px-3 py-2 rounded-lg bg-[#1054AE] border border-[#86DAFF]/60 text-[#F2F7FF] text-xs font-bold hover:bg-[#1981EC] transition-colors shrink-0"
                      >
                        {tr('media_feed_replay_hand', 'Replay Hand')}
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
