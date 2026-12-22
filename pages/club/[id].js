/**
 * Public Club Page
 * Like a SmarterPoker Page for poker venues/clubs
 * Features: Posts, Photos, Events, Reviews, Live Games
 * UI: SmarterPoker color scheme, no emojis, Inter font
 */
import { useState, useEffect, useRef, useCallback } from 'react';
import dynamic from 'next/dynamic';
import { useRouter } from 'next/router';
import { supabase } from '../../src/lib/supabase';
import { resolveAvatarDisplay, handleAvatarImageError } from '../../src/lib/resolveAvatarDisplay';
const ClubWaitlistModal = dynamic(() => import('../../src/components/social/ClubWaitlistModal'), { ssr: false, loading: () => null });
import { getSafeUser, getAccessToken } from '../../src/lib/authUtils';
import SEOHead from '../../src/components/seo/SEOHead';
import PokerCardText from '../../src/components/social/PokerCardText';
import Link from 'next/link';
import { isPublishableStreetAddress } from '../../src/lib/poker-near-me/structuredData';
import { pagePostIdentity } from '../../src/lib/socialHelpers';
import { sendKeptWrite, keptWriteFailure } from '../../src/lib/refusedRequest.mjs';
import {
  MapPin,
  Phone,
  Globe,
  Clock,
  Users,
  Star,
  Heart,
  MessageCircle,
  Share2,
  ChevronRight,
  Calendar,
  CheckCircle,
  Image as ImageIcon,
  Trophy,
  Play,
  Loader2,
  ExternalLink,
  ThumbsUp,
  Send,
  X,
} from 'lucide-react';


// Strip codec suffixes from MIME types (iOS/Android report e.g. "video/quicktime; codecs=avc1")
// Supabase bucket allowed_mime_types uses exact string matching — codec suffix causes rejection.
const _CLUB_EXT_MIME = {
  mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v',
  avi: 'video/x-msvideo', webm: 'video/webm',
  '3gp': 'video/3gpp', '3g2': 'video/3gpp2',
  hevc: 'video/hevc', mkv: 'video/x-matroska',
};
function _sniffCleanMime(file) {
  let mime = (file.type || '').split(';')[0].trim();
  if (!mime || mime === 'application/octet-stream') {
    const ext = (file.name || '').split('.').pop().toLowerCase();
    mime = _CLUB_EXT_MIME[ext] || 'application/octet-stream';
  }
  return mime;
}

const GAME_TYPE_LABELS = {
  nlh: 'No-Limit Hold\'em',
  nlhe: 'No-Limit Hold\'em',
  plo: 'Pot-Limit Omaha',
  plo8: 'PLO Hi-Lo',
  mixed: 'Mixed Games',
  limit: 'Limit Hold\'em',
  stud: 'Seven Card Stud',
  omaha: 'Omaha'
};

function LiveGameCard({ game, onJoinWaitlist }) {
  const seatedPlayers = Array.isArray(game.seats)
    ? game.seats.filter((s) => s.status !== 'waitlist' && s.player_name)
    : [];
  const seatedCount = game.seated_count ?? game.current_players ?? seatedPlayers.length;
  const maxSeats = game.max_seats ?? game.max_players ?? 9;
  const openSeats = Math.max(0, maxSeats - seatedCount);
  const wlCount = Number(game.waitlist_count || 0);

  return (
    <div className="p-3 bg-[#0F172A] border border-[#334155] rounded-xl text-[#F8FAFC] space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div>
          <p className="font-bold text-white text-sm">
            {GAME_TYPE_LABELS[(game.game_type || '').toLowerCase()] || game.game_type?.toUpperCase()} {game.stakes}
          </p>
          <p className="text-xs text-[#94A3B8]">
            {game.table_number ? `${game.table_number} · ` : ''}
            {seatedCount}/{maxSeats} Seated
            {openSeats > 0 ? ` · ${openSeats} Open` : ''}
            {wlCount > 0 ? ` · ${wlCount} Waiting` : ''}
            {game.dealer_name ? ` · Dealer: ${game.dealer_name}` : ''}
          </p>
        </div>
        <div className={`px-2 py-0.5 rounded-full text-xs font-bold ${game.status === 'running'
          ? 'bg-[#10B981]/20 text-[#34D399]'
          : 'bg-[#22D3EE]/20 text-[#22D3EE]'
          }`}>
          {game.status === 'running' ? 'Live' : 'Forming'}
        </div>
      </div>

      {/* Visible redacted "First L." seated players */}
      {seatedPlayers.length > 0 && (
        <div className="flex flex-wrap gap-1 pt-1 border-t border-[#1E293B]">
          {seatedPlayers.map((s, idx) => (
            <span
              key={s.id || `${game.id}-s-${idx}`}
              className="px-2 py-0.5 rounded bg-[#1E293B] border border-[#334155] text-[11px] font-medium text-[#E2E8F0]"
            >
              S{s.seat_number || idx + 1}: {s.player_name}
            </span>
          ))}
        </div>
      )}

      {onJoinWaitlist && (
        <button
          type="button"
          onClick={() => onJoinWaitlist(game)}
          className="w-full py-1.5 px-3 rounded-lg bg-[#1877F2] hover:bg-[#1664d9] text-white text-xs font-bold transition-colors"
        >
          Put Name On List{wlCount > 0 ? ` (${wlCount} Waiting)` : ''}
        </button>
      )}
    </div>
  );
}

function PostCard({ post, page, onLike, onComment, isLiked, onShare }) {
  const [showComments, setShowComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [submittingComment, setSubmittingComment] = useState(false);

  // A club post is shown as the club, never as the person who posted it. With
  // no readable page identity the placeholder stays; an author name (a person)
  // is never used in its place.
  const shownAs = pagePostIdentity(post, page);
  const shownName = shownAs?.name || 'Venue';

  const isVideoUrl = (url) => {
    if (!url) return false;
    return /\.(mp4|webm|mov|avi|m4v)$/i.test(url) ||
      url.includes('/videos/') ||
      (post.content_type === 'video');
  };

  const handleCommentSubmit = async () => {
    if (!commentText.trim() || submittingComment) return;
    setSubmittingComment(true);
    try {
      // REFUSED-WRITES-ARE-KEPT-AND-SENT-1: the box is cleared only when the
      // comment was stored; a refused or failed comment keeps what was typed.
      const sent = commentText.trim();
      const stored = await onComment?.(post.id, sent);
      if (stored) setCommentText((current) => (current.trim() === sent ? '' : current));
    } finally {
      setSubmittingComment(false);
    }
  };

  return (
    <div className="bg-white rounded-xl border border-[#E5E7EB] overflow-hidden">
      {/* Post Header: the page's avatar and name, linked to the page */}
      <div className="p-4 flex items-center gap-3">
        {shownAs?.avatar_url ? (
          <img src={shownAs.avatar_url} alt="" width={40} height={40} loading="lazy" decoding="async" className="w-10 h-10 rounded-full object-cover" />
        ) : (
          <div className="w-10 h-10 bg-[#1877F2]/10 rounded-full flex items-center justify-center">
            <Users className="w-5 h-5 text-[#1877F2]" />
          </div>
        )}
        <div className="flex-1">
          <p className="font-semibold text-[#1F2937]">
            {shownAs?.href ? <a href={shownAs.href} className="hover:underline">{shownName}</a> : shownName}
          </p>
          <p className="text-xs text-[#6B7280]">
            {new Date(post.created_at).toLocaleDateString('en-US', {
              month: 'short',
              day: 'numeric',
              hour: 'numeric',
              minute: '2-digit'
            })}
          </p>
        </div>
        {post.is_pinned && (
          <span className="px-2 py-1 bg-[#1877F2]/10 text-[#1877F2] text-xs font-medium rounded">
            Pinned
          </span>
        )}
      </div>

      {/* Post Content */}
      <div className="px-4 pb-3">
        <p className="text-[#1F2937] whitespace-pre-wrap"><PokerCardText text={post.content} /></p>
      </div>

      {/* Post Media (images + videos) */}
      {post.image_urls?.length > 0 && (
        <div className={`grid gap-1 ${post.image_urls.length === 1 ? 'grid-cols-1' : 'grid-cols-2'}`}>
          {post.image_urls.slice(0, 4).map((url, idx) => (
            <div key={idx} className={`relative ${post.image_urls.length > 1 ? 'aspect-video overflow-hidden' : ''}`}>
              {isVideoUrl(url) ? (
                <video
                  src={url}
                  controls
                  preload="metadata"
                  className={`${post.image_urls.length > 1 ? 'w-full h-full object-cover' : 'max-w-full block mx-auto'}`}
                />
              ) : (
                <img src={url} alt="" className={`${post.image_urls.length > 1 ? 'w-full h-full object-cover' : 'max-w-full block mx-auto'}`} loading="lazy" />
              )}
              {idx === 3 && post.image_urls.length > 4 && (
                <div className="absolute inset-0 bg-black/50 flex items-center justify-center">
                  <span className="text-white font-semibold text-lg">+{post.image_urls.length - 4}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {/* Engagement Stats */}
      <div className="px-4 py-2 flex items-center justify-between text-sm text-[#6B7280]">
        <span>{post.likes_count || 0} Likes</span>
        <span>{post.comments_count || 0} Comments</span>
      </div>

      {/* Action Buttons */}
      <div className="px-4 py-2 border-t border-[#E5E7EB] flex items-center gap-2">
        <button
          onClick={() => onLike?.(post.id)}
          className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-lg transition-colors ${isLiked ? 'text-[#1877F2] bg-[#1877F2]/5' : 'text-[#6B7280] hover:bg-[#F3F4F6]'
            }`}
        >
          <ThumbsUp className={`w-5 h-5 ${isLiked ? 'fill-current' : ''}`} />
          <span className="font-medium">{isLiked ? 'Liked' : 'Like'}</span>
        </button>
        <button
          onClick={() => setShowComments(!showComments)}
          className="flex-1 flex items-center justify-center gap-2 py-2 text-[#6B7280] hover:bg-[#F3F4F6] rounded-lg transition-colors"
        >
          <MessageCircle className="w-5 h-5" />
          <span className="font-medium">Comment</span>
        </button>
        <button
          onClick={() => onShare?.(post.id)}
          className="flex-1 flex items-center justify-center gap-2 py-2 text-[#6B7280] hover:bg-[#F3F4F6] rounded-lg transition-colors"
        >
          <Share2 className="w-5 h-5" />
          <span className="font-medium">Share</span>
        </button>
      </div>

      {/* Comments Section */}
      {showComments && (
        <div className="px-4 py-3 border-t border-[#E5E7EB] bg-[#F9FAFB]">
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={commentText}
              onChange={(e) => setCommentText(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && handleCommentSubmit()}
              placeholder="Write A Comment..."
              className="flex-1 h-10 px-4 bg-white border border-[#E5E7EB] rounded-full focus:outline-none focus:ring-2 focus:ring-[#1877F2] text-sm"
              disabled={submittingComment}
            />
            <button
              onClick={handleCommentSubmit}
              disabled={!commentText.trim() || submittingComment}
              className="p-2 text-[#1877F2] hover:bg-[#1877F2]/10 rounded-full disabled:opacity-50"
            >
              <Send className="w-5 h-5" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ReviewCard({ review }) {
  const reviewerName = review.reviewer?.display_name || 'Anonymous';
  const reviewerAvatar = review.reviewer?.avatar_url;
  return (
    <div className="bg-white rounded-xl border border-[#E5E7EB] p-4">
      <div className="flex items-start gap-3 mb-3">
        <img
          src={resolveAvatarDisplay(reviewerAvatar, reviewerName)}
          alt={reviewerName}
          className="w-10 h-10 rounded-full object-cover"
          loading="lazy"
          onError={handleAvatarImageError}
        />
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <p className="font-semibold text-[#1F2937]">{reviewerName}</p>
            <div className="flex items-center">
              {[...Array(5)].map((_, i) => (
                <Star
                  key={i}
                  className={`w-4 h-4 ${i < review.overall_rating ? 'text-[#F59E0B] fill-current' : 'text-[#E5E7EB]'}`}
                />
              ))}
            </div>
          </div>
          <p className="text-xs text-[#6B7280]">
            {new Date(review.created_at).toLocaleDateString()}
          </p>
        </div>
        {review.is_verified && (
          <span className="flex items-center gap-1 text-xs text-[#10B981]">
            <CheckCircle className="w-3 h-3" />
            Verified
          </span>
        )}
      </div>
      {review.title && (
        <p className="font-medium text-[#1F2937] mb-2">{review.title}</p>
      )}
      {review.content && (
        <p className="text-sm text-[#6B7280]">{review.content}</p>
      )}
      {review.games_played?.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {review.games_played.map((game, idx) => (
            <span key={idx} className="px-2 py-0.5 bg-[#F3F4F6] rounded text-xs text-[#6B7280]">
              {game}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function TournamentCard({ tournament }) {
  const startDate = new Date(tournament.scheduled_start || tournament.start_time);
  const buyIn = tournament.buyin_amount || tournament.buy_in_amount || 0;
  const gtd = tournament.guaranteed_prize;
  const gameType = tournament.game_type;
  const isLive = ['running', 'break', 'final_table'].includes(tournament.status);
  const isCompleted = tournament.status === 'completed';
  const prizePool = (tournament.current_entries || 0) * buyIn;

  const GAME_LABELS = { NLH: "NL Hold'em", PLO: 'PLO', PLO5: 'PLO-5', PLO8: 'PLO Hi-Lo', nlh: "NL Hold'em", plo: 'PLO', plo5: 'PLO-5', plo8: 'PLO Hi-Lo' };

  return (
    <div
      className={`flex items-center gap-3 p-3 rounded-lg cursor-pointer transition-colors ${
        isLive ? 'bg-[#10B981]/5 border border-[#10B981]/20 hover:bg-[#10B981]/10' :
        isCompleted ? 'bg-[#F3F4F6] opacity-60' : 'bg-[#F3F4F6] hover:bg-[#E5E7EB]'
      }`}
      onClick={() => tournament.id && window.open(`/commander/tournaments/${tournament.id}/public`, '_blank')}
    >
      <div className={`w-12 h-12 rounded-lg flex flex-col items-center justify-center border ${
        isLive ? 'bg-[#10B981]/10 border-[#10B981]/30' : 'bg-white border-[#E5E7EB]'
      }`}>
        <span className="text-xs text-[#6B7280] uppercase">
          {startDate.toLocaleDateString('en-US', { month: 'short' })}
        </span>
        <span className={`text-lg font-bold ${isLive ? 'text-[#10B981]' : 'text-[#1F2937]'}`}>
          {startDate.getDate()}
        </span>
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <p className="font-medium text-[#1F2937] truncate">{tournament.name}</p>
          {isLive && (
            <span className="flex items-center gap-1 px-1.5 py-0.5 bg-[#10B981]/10 text-[#10B981] text-xs font-bold rounded whitespace-nowrap">
              <span className="w-1.5 h-1.5 bg-[#10B981] rounded-full animate-pulse" />
              LIVE
            </span>
          )}
        </div>
        <p className="text-sm text-[#6B7280]">
          {startDate.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
          {gameType ? ` · ${GAME_LABELS[gameType] || gameType}` : ''}
          {buyIn ? ` · $${buyIn} Buy-in` : ''}
          {gtd ? ` · $${gtd.toLocaleString()} GTD` : ''}
        </p>
        {isLive && (
          <p className="text-xs text-[#10B981] font-medium mt-0.5">
            {tournament.players_remaining ? `${tournament.players_remaining} players remaining` : ''}
            {tournament.players_remaining && prizePool > 0 ? ' · ' : ''}
            {prizePool > 0 ? `$${prizePool.toLocaleString()} prize pool` : ''}
            {!tournament.players_remaining && tournament.current_entries ? `${tournament.current_entries} entries` : ''}
          </p>
        )}
      </div>
      <ChevronRight className="w-5 h-5 text-[#9CA3AF] flex-shrink-0" />
    </div>
  );
}

export default function ClubPage() {
  const router = useRouter();
  const { id } = router.query;

  const [venue, setVenue] = useState(null);
  const [posts, setPosts] = useState([]);
  const [likedPosts, setLikedPosts] = useState(new Set());
  const [photos, setPhotos] = useState([]);
  const [reviews, setReviews] = useState([]);
  const [liveGames, setLiveGames] = useState([]);
  const [waitlists, setWaitlists] = useState([]);
  const [waitlistModalOpen, setWaitlistModalOpen] = useState(false);
  const [waitlistInitialGame, setWaitlistInitialGame] = useState(null);
  const [tournaments, setTournaments] = useState([]);
  const [dailyScheduleUnavailable, setDailyScheduleUnavailable] = useState(false);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('posts');
  const [isFollowing, setIsFollowing] = useState(false);
  const [user, setUser] = useState(null);
  const [showReviewForm, setShowReviewForm] = useState(false);
  const [reviewRating, setReviewRating] = useState(0);
  const [reviewTitle, setReviewTitle] = useState('');
  const [reviewContent, setReviewContent] = useState('');
  const [reviewSubmitting, setReviewSubmitting] = useState(false);
  const [reviewError, setReviewError] = useState('');
  const [reviewSuccess, setReviewSuccess] = useState('');

  // Post creation state
  const [postContent, setPostContent] = useState('');
  const [postMedia, setPostMedia] = useState([]);
  const [postUploading, setPostUploading] = useState(false);
  const [posting, setPosting] = useState(false);
  const postMediaRef = useRef(null);

  useEffect(() => {
    async function loadUser() {
      try {
        const authUser = await getSafeUser(supabase);
        if (authUser) {
          const { data: profile } = await supabase
            .from('profiles')
            .select('display_name, username, avatar_url')
            .eq('id', authUser.id)
            .maybeSingle();
          setUser({
            id: authUser.id,
            email: authUser.email,
            display_name: profile?.display_name || profile?.username || 'Player',
            avatar_url: profile?.avatar_url
          });
        }
      } catch (e) {
        console.warn('Auth check error:', e);
      }
    }
    loadUser();
  }, []);

  // Check follow status when user and page id are available
  useEffect(() => {
    if (!router.isReady) return;

    if (!id || !user?.id) return;
    async function checkFollowStatus() {
      try {
        // Identity is the bearer token, never a query id (the API ignores requester_id).
        const token = getAccessToken();
        const res = await fetch(`/api/social/pages/follow?page_id=${id}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        });
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        const json = await res.json();
        if (json.success) {
          setIsFollowing(json.is_following || false);
        }
      } catch (e) {
        console.warn('Follow status check error:', e);
      }
    }
    checkFollowStatus();
  }, [id, user]);

  // Refetch live data (games + waitlists + tournaments) without resetting the whole page
  const refetchLiveData = useCallback(async () => {
    if (!id) return;
    try {
      const res = await fetch(`/api/public/venue/${id}`, { cache: 'no-store', headers: ((t) => (t ? { Authorization: `Bearer ${t}` } : {}))(getAccessToken()) });
      if (!res.ok) return;
      const data = await res.json();
      if (data.success) {
        setLiveGames(data.data.live_games || []);
        setWaitlists(data.data.waitlists || []);
        setTournaments(data.data.upcoming_tournaments || []);
        setDailyScheduleUnavailable(data.data.daily_schedule_unavailable === true);
      }
    } catch (err) {
      if (err.name !== 'AbortError') console.warn('Live data refresh failed:', err);
    }
  }, [id]);

  useEffect(() => {
    if (!id) return;
    const controller = new AbortController();
    const { signal } = controller;

    async function fetchVenueData() {
      setLoading(true);
      try {
        // Fetch venue info (works with both UUID and slug via API fallback)
        // The session goes along when there is one: a private Home Game answers only its host and approved players.
        const res = await fetch(`/api/public/venue/${id}`, { signal, headers: ((t) => (t ? { Authorization: `Bearer ${t}` } : {}))(getAccessToken()) });
        if (!res.ok) throw new Error(`Request failed (${res.status})`);
        const data = await res.json();
        if (data.success) {
          setVenue(data.data.venue);
          setLiveGames(data.data.live_games || []);
          setWaitlists(data.data.waitlists || []);
          setTournaments(data.data.upcoming_tournaments || []);
          setDailyScheduleUnavailable(data.data.daily_schedule_unavailable === true);

          // Use the resolved venue ID for subsequent calls (handles slug-based access)
          const resolvedId = data.data.venue.id || id;

          // Parallel: fetch posts + photos + reviews simultaneously
          const [postsRes, photosRes, reviewsRes] = await Promise.allSettled([
            fetch(`/api/public/venue/${resolvedId}/posts?limit=10`, { signal }),
            fetch(`/api/public/venue/${resolvedId}/photos?limit=20`, { signal }),
            fetch(`/api/public/venue/${resolvedId}/reviews?limit=10`, { signal }),
          ]);

          if (postsRes.status === 'fulfilled' && postsRes.value?.ok) {
            const postsData = await postsRes.value.json();
            if (postsData.success) setPosts(postsData.data?.posts || []);
          }
          if (photosRes.status === 'fulfilled' && photosRes.value?.ok) {
            const photosData = await photosRes.value.json();
            if (photosData.success) setPhotos(photosData.data?.photos || []);
          }
          if (reviewsRes.status === 'fulfilled' && reviewsRes.value?.ok) {
            const reviewsData = await reviewsRes.value.json();
            if (reviewsData.success) setReviews(reviewsData.data?.reviews || []);
          }
        }
      } catch (error) {
        if (error.name !== 'AbortError') console.warn('Fetch venue data failed:', error);
      } finally {
        setLoading(false);
      }
    }

    fetchVenueData();
    return () => controller.abort();
  }, [id]);

  // Real-time: Supabase channel for live Commander tables, sessions, waitlists & tournaments
  useEffect(() => {
    if (!venue?.id) return;
    const cmdVenueId = venue.linked_venue_id || (/^\d+$/.test(String(venue.id)) ? Number(venue.id) : null);
    if (!cmdVenueId) return;

    let timer = null;
    let dirtyWhileHidden = false;
    const schedule = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        dirtyWhileHidden = true;
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        return;
      }
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        timer = null;
        if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
          dirtyWhileHidden = true;
          return;
        }
        refetchLiveData();
      }, 600);
    };
    let hiddenAt = 0;
    const onVisibilityChange = () => {
      if (typeof document === 'undefined') return;
      if (document.visibilityState === 'hidden') {
        if (!hiddenAt) hiddenAt = Date.now();
        return;
      }
      const wasAway = hiddenAt > 0 && Date.now() - hiddenAt >= 5000;
      hiddenAt = 0;
      if (dirtyWhileHidden || wasAway) {
        dirtyWhileHidden = false;
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        refetchLiveData();
      }
    };
    const onPageShow = (e) => {
      if (e?.persisted) {
        dirtyWhileHidden = false;
        hiddenAt = 0;
        if (timer) {
          clearTimeout(timer);
          timer = null;
        }
        refetchLiveData();
      }
    };

    const channel = supabase
      .channel(`club-page:${cmdVenueId}`)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'commander_tables',
        filter: `venue_id=eq.${cmdVenueId}`
      }, schedule)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'commander_table_sessions',
        filter: `venue_id=eq.${cmdVenueId}`
      }, schedule)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'commander_waitlist',
        filter: `venue_id=eq.${cmdVenueId}`
      }, schedule)
      .on('postgres_changes', {
        event: '*',
        schema: 'public',
        table: 'commander_tournaments',
        filter: `venue_id=eq.${cmdVenueId}`
      }, schedule)
      .subscribe();

    // Fallback polling every 30s for live data freshness (paused while hidden)
    const pollInterval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        dirtyWhileHidden = true;
        return;
      }
      refetchLiveData();
    }, 30000);
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('pageshow', onPageShow);
    }

    return () => {
      if (timer) clearTimeout(timer);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('pageshow', onPageShow);
      }
      supabase.removeChannel(channel);
      clearInterval(pollInterval);
    };
  }, [venue?.id, venue?.linked_venue_id, refetchLiveData]);

  async function handleFollow() {
    // Use pre-loaded user if available, otherwise do inline auth check
    let activeUserId = user?.id;
    if (!activeUserId) {
      try {
        const freshUser = await getSafeUser(supabase);
        if (freshUser) {
          activeUserId = freshUser.id;
          // Also populate user state so future clicks are instant
          const { data: profile } = await supabase
            .from('profiles')
            .select('display_name, username, avatar_url')
            .eq('id', freshUser.id)
            .maybeSingle();
          setUser({
            id: freshUser.id,
            email: freshUser.email,
            display_name: profile?.display_name || profile?.username || 'Player',
            avatar_url: profile?.avatar_url
          });
        }
      } catch (e) {
        console.warn('Inline auth check failed:', e);
      }
    }

    if (!activeUserId) {
      router.push('/auth/login?redirect=' + encodeURIComponent(router.asPath));
      return;
    }

    try {
      const res = await fetch('/api/social/pages/follow', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          page_id: id,
          user_id: activeUserId,
          action: isFollowing ? 'unfollow' : undefined
        })
      });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      if (data.success) {
        setIsFollowing(!isFollowing);
      }
    } catch (error) {
      console.warn('Follow failed:', error);
    }
  }

  async function handleLike(postId) {
    if (!user?.id) {
      router.push('/auth/login?redirect=' + encodeURIComponent(router.asPath));
      return;
    }
    // Optimistic update
    const wasLiked = likedPosts.has(postId);
    setLikedPosts(prev => {
      const next = new Set(prev);
      wasLiked ? next.delete(postId) : next.add(postId);
      return next;
    });
    setPosts(prev => prev.map(p =>
      p.id === postId
        ? { ...p, likes_count: Math.max(0, (p.likes_count || 0) + (wasLiked ? -1 : 1)) }
        : p
    ));
    try {
      const res = await fetch('/api/social/interactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ post_id: postId, user_id: user.id, interaction_type: 'like' }),
      });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
    } catch (err) {
      console.warn('Like error:', err);
      // Revert optimistic update on failure
      setLikedPosts(prev => {
        const next = new Set(prev);
        wasLiked ? next.add(postId) : next.delete(postId);
        return next;
      });
      setPosts(prev => prev.map(p =>
        p.id === postId
          ? { ...p, likes_count: Math.max(0, (p.likes_count || 0) + (wasLiked ? 1 : -1)) }
          : p
      ));
    }
  }

  async function handleComment(postId, content) {
    if (!user?.id || !content) return false;
    try {
      // REFUSED-WRITES-ARE-KEPT-AND-SENT-1: a refusal (429) waits the time the
      // server named and sends the same comment again ("Sending..." notice).
      const res = await sendKeptWrite('/api/social/interactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ post_id: postId, user_id: user.id, interaction_type: 'comment', content }),
      });
      if (res.ok) {
        // Increment comment count locally
        setPosts(prev => prev.map(p =>
          p.id === postId
            ? { ...p, comments_count: (p.comments_count || 0) + 1 }
            : p
        ));
        return true;
      }
      alert('Comment Not Posted: ' + await keptWriteFailure(res, `Request Failed (${res.status})`));
    } catch (err) {
      console.warn('Comment error:', err);
    }
    return false;
  }

  async function handleShare(postId) {
    const shareUrl = `${window.location.origin}/club/${id}`;
    if (navigator.share) {
      try {
        await navigator.share({ url: shareUrl, title: venue?.name || 'Check out this club' });
      } catch (e) {
        if (e.name !== 'AbortError') console.warn('Share error:', e);
      }
    } else {
      try {
        await navigator.clipboard.writeText(shareUrl);
        alert('Link copied to clipboard!');
      } catch (e) {
        console.warn('Copy error:', e);
      }
    }
    // Record the share interaction
    if (user?.id && postId) {
      fetch('/api/social/interactions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ post_id: postId, user_id: user.id, interaction_type: 'share' }),
      }).catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
    }
  }

  // Post media upload handler
  const handlePostMediaSelect = async (e) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;
    const remaining = 10 - postMedia.length;
    if (remaining <= 0) return;
    const toUpload = files.slice(0, remaining);
    setPostUploading(true);
    const uploaded = [];
    for (const file of toUpload) {
      const isVideo = file.type.startsWith('video/');
      try {
        if (isVideo) {
          // Direct-to-Supabase upload for videos (bypasses Vercel body limit)
          // Read the cached token directly to avoid SDK session-lock contention.
          let _clubVidToken = null;
          try {
            const _raw = localStorage.getItem('smarter-poker-auth');
            if (_raw) _clubVidToken = JSON.parse(_raw)?.access_token || null;
            if (!_clubVidToken) {
              const _sbKeys = Object.keys(localStorage).filter(k => k.startsWith('sb-') && k.endsWith('-auth-token'));
              if (_sbKeys.length > 0) _clubVidToken = JSON.parse(localStorage.getItem(_sbKeys[0]) || '{}')?.access_token || null;
            }
          } catch (_) {}
          const metaRes = await fetch('/api/social/upload-url', {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              ...(_clubVidToken ? { Authorization: `Bearer ${_clubVidToken}` } : {}),
            },
            body: JSON.stringify({
              fileName: file.name,
              fileSize: file.size,
              // Clean MIME — strips codec suffixes that cause Supabase bucket rejection
              mimeType: _sniffCleanMime(file),
              folder: 'club-posts',
              prefix: venue?.social_page_id || id,
            }),
          });
          if (!metaRes.ok) throw new Error(`Request failed (${metaRes.status})`);
          const meta = await metaRes.json();
          if (!meta.success) {
            alert('Upload failed: ' + (meta.error || 'Unknown error'));
            continue;
          }
          const uploadRes = await fetch(meta.signedUrl, {
            method: 'PUT',
            // Clean MIME — raw file.type may include codec suffix causing Supabase bucket rejection
            headers: { 'Content-Type': _sniffCleanMime(file) },
            body: file,
          });
          if (!uploadRes.ok) {
            alert('Video upload failed - please try again');
            continue;
          }
          uploaded.push({ type: 'video', url: meta.publicUrl });
        } else {
          // Keep existing API for images (small files)
          const formData = new FormData();
          formData.append('file', file);
          formData.append('folder', 'club-posts');
          formData.append('prefix', venue?.social_page_id || id);
          // Image upload — read token from localStorage (no lock)
          let _clubImgToken = null;
          try {
            const _raw2 = localStorage.getItem('smarter-poker-auth');
            if (_raw2) _clubImgToken = JSON.parse(_raw2)?.access_token || null;
            if (!_clubImgToken) {
              const _sbKeys2 = Object.keys(localStorage).filter(k => k.startsWith('sb-') && k.endsWith('-auth-token'));
              if (_sbKeys2.length > 0) _clubImgToken = JSON.parse(localStorage.getItem(_sbKeys2[0]) || '{}')?.access_token || null;
            }
          } catch (_) {}
          const res = await fetch('/api/social/upload', {
            method: 'POST',
            headers: _clubImgToken ? { Authorization: `Bearer ${_clubImgToken}` } : {},
            body: formData,
          });
          if (!res.ok) throw new Error(`Request failed (${res.status})`);
          const json = await res.json();
          if (json.success && json.url) {
            uploaded.push({ type: json.type || 'photo', url: json.url });
          } else {
            console.warn('[ClubPage] Upload failed:', json.error);
            alert('Upload failed: ' + (json.error || 'Unknown error'));
          }
        }
      } catch (err) {
        console.warn('[ClubPage] Upload error:', err);
        alert('Upload failed: ' + err.message);
      }
    }
    setPostMedia(prev => [...prev, ...uploaded]);
    setPostUploading(false);
    if (postMediaRef.current) postMediaRef.current.value = '';
  };

  // The identity every post on this page is shown under. The hub page link
  // exists only for a venue that is (or is linked to) a social page.
  const venuePage = venue ? pagePostIdentity(null, {
    id: venue.social_page_id || venue.id,
    name: venue.name,
    slug: venue.slug,
    avatar_url: venue.profile_photo_url,
    href: venue.social_page_id ? `/hub/social-pages/${encodeURIComponent(String(venue.slug || venue.social_page_id))}` : null,
  }) : null;

  // Create post handler
  const handleCreatePost = async () => {
    if (!postContent.trim() && postMedia.length === 0) return;
    if (!user?.id) return;
    setPosting(true);
    try {
      const mediaUrls = postMedia.map(m => m.url);
      const contentType = postMedia.some(m => m.type === 'video') ? 'video' : (postMedia.length > 0 ? 'image' : 'text');
      const pageId = venue?.social_page_id || id;
      // REFUSED-WRITES-ARE-KEPT-AND-SENT-1: kept and sent again after a refusal.
      const res = await sendKeptWrite('/api/social/pages/posts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          page_id: pageId,
          author_id: user.id,
          content: postContent.trim(),
          content_type: contentType,
          media_urls: mediaUrls
        }),
      });
      if (!res.ok) throw new Error(await keptWriteFailure(res, `Request failed (${res.status})`));
      const json = await res.json();
      if (json.success && json.data) {
        // Add to posts list with mapped shape for PostCard. The post is the
        // club's, so it is queued under the club's name, not the poster's.
        setPosts(prev => [{
          ...json.data,
          author_name: venuePage?.name || 'Venue',
          page: venuePage,
          image_urls: mediaUrls,
          likes_count: 0,
          comments_count: 0,
          shares_count: 0
        }, ...prev]);
        setPostContent('');
        setPostMedia([]);
      } else if (json.error) {
        alert('Post failed: ' + json.error);
      }
    } catch (e) {
      console.warn('Post error:', e);
      alert('Post failed: ' + e.message);
    }
    setPosting(false);
  };

  // Review submission handler
  const handleSubmitReview = async () => {
    if (!user?.id) {
      setReviewError('You must be signed in to leave a review');
      return;
    }
    if (reviewRating === 0) {
      setReviewError('Please select a star rating');
      return;
    }
    setReviewSubmitting(true);
    setReviewError('');
    setReviewSuccess('');
    try {
      const resolvedId = venue?.id || id;
      // REFUSED-WRITES-ARE-KEPT-AND-SENT-1: kept and sent again after a refusal.
      const res = await sendKeptWrite('/api/social/pages/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          page_id: resolvedId,
          reviewer_id: user.id,
          overall_rating: reviewRating,
          title: reviewTitle.trim() || null,
          content: reviewContent.trim() || null
        })
      });
      if (res.status === 429) {
        setReviewError(await keptWriteFailure(res, 'Failed to submit review. Please try again.'));
        return;
      }
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const data = await res.json();
      if (data.success) {
        setReviewSuccess(data.updated ? 'Review updated!' : 'Review submitted!');
        setShowReviewForm(false);
        setReviewRating(0);
        setReviewTitle('');
        setReviewContent('');
        // Refresh reviews (non-critical — review is already saved)
        try {
          const reviewsRes = await fetch(`/api/public/venue/${resolvedId}/reviews?limit=10`);
          if (reviewsRes.ok) {
            const reviewsData = await reviewsRes.json();
            if (reviewsData.success) {
              setReviews(reviewsData.data?.reviews || []);
            }
          }
        } catch (refreshErr) {
          console.warn('Review refresh failed (review was saved):', refreshErr);
        }
      } else {
        setReviewError(data.error || 'Failed to submit review');
      }
    } catch (e) {
      setReviewError('Failed to submit review. Please try again.');
    } finally {
      setReviewSubmitting(false);
    }
  };

  const handleWriteReviewClick = () => {
    if (!user?.id) {
      router.push('/auth/login?redirect=' + encodeURIComponent(router.asPath));
      return;
    }
    setShowReviewForm(true);
    setReviewError('');
    setReviewSuccess('');
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F9FAFB] flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-[#1877F2]" />
      </div>
    );
  }

  if (!venue) {
    return (
      <div className="min-h-screen bg-[#F9FAFB] flex items-center justify-center">
        <div className="text-center">
          <p className="text-[#6B7280] mb-4">Venue Not Found</p>
          <Link href="/" className="text-[#1877F2] font-medium">
            Go Home
          </Link>
        </div>
      </div>
    );
  }

  const averageRating = reviews.length > 0
    ? (reviews.reduce((sum, r) => sum + r.overall_rating, 0) / reviews.length).toFixed(1)
    : venue.trust_score || '4.0';

  return (
    <>
      <SEOHead
        title={`${venue.name} - Poker Room`}
        description={venue.tagline || `${venue.name} - Poker room in ${venue.city}, ${venue.state}. Live games, tournaments, and more on Smarter.Poker.`}
        canonical={`/club/${id}`}
        ogImage={venue.cover_photo_url || undefined}
        jsonLd={{
          '@type': 'LocalBusiness',
          name: venue.name,
          description: venue.tagline || `Poker room in ${venue.city}, ${venue.state}`,
          address: {
            '@type': 'PostalAddress',
            // A placeholder left in a venue record is not a fact about a real
            // business; publish the locality and leave the street out.
            streetAddress: isPublishableStreetAddress(venue.address) ? venue.address : undefined,
            addressLocality: venue.city,
            addressRegion: venue.state,
          },
          telephone: venue.phone,
          url: `https://smarter.poker/club/${id}`,
          image: venue.cover_photo_url,
          aggregateRating: reviews.length > 0 ? {
            '@type': 'AggregateRating',
            ratingValue: averageRating,
            reviewCount: reviews.length,
          } : undefined,
        }}
      />

      <div className="min-h-screen bg-[#F9FAFB]">
        {/* Cover Photo */}
        <div className="relative h-48 md:h-64 bg-gradient-to-r from-[#1877F2] to-[#0B5FCC]">
          {venue.cover_photo_url && (
            <img
              src={venue.cover_photo_url}
              alt={venue.name}
              className="w-full h-full object-cover" loading="lazy" />
          )}
          {/* Back Button */}
          <button
            onClick={() => router.back()}
            className="absolute top-4 left-4 flex items-center gap-1 px-3 py-2 bg-black/40 hover:bg-black/60 backdrop-blur-sm text-white rounded-lg text-sm font-medium transition-colors"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M19 12H5" /><polyline points="12 19 5 12 12 5" />
            </svg>
            Back
          </button>
        </div>

        {/* Profile Section */}
        <div className="max-w-4xl mx-auto px-4 -mt-16 relative z-10">
          <div className="bg-white rounded-xl border border-[#E5E7EB] overflow-hidden">
            <div className="p-4 md:p-6">
              <div className="flex flex-col md:flex-row md:items-end gap-4">
                {/* Profile Photo */}
                <div className="w-24 h-24 md:w-32 md:h-32 bg-white rounded-xl border-4 border-white shadow-lg flex items-center justify-center -mt-16 md:-mt-20">
                  {venue.profile_photo_url ? (
                    <img src={venue.profile_photo_url} alt="" className="w-full h-full object-cover rounded-lg" loading="lazy" />
                  ) : (
                    <div className="w-full h-full bg-[#1877F2]/10 rounded-lg flex items-center justify-center">
                      <Users className="w-12 h-12 text-[#1877F2]" />
                    </div>
                  )}
                </div>

                {/* Venue Info */}
                <div className="flex-1">
                  <div className="flex items-center gap-2 mb-1">
                    <h1 className="text-xl md:text-2xl font-bold text-[#1F2937]">{venue.name}</h1>
                    {venue.is_featured && (
                      <CheckCircle className="w-5 h-5 text-[#1877F2]" />
                    )}
                  </div>
                  <div className="flex items-center gap-2 mb-2">
                    <p className="text-[#6B7280]">
                      {venue.venue_type === 'casino' ? 'Casino' :
                        venue.venue_type === 'card_room' ? 'Card Room' :
                          venue.venue_type === 'poker_club' ? 'Poker Club' :
                            venue.venue_type === 'charity' ? 'Charity' :
                              venue.venue_type === 'home_game' ? 'Home Game' : 'Venue'}
                      {venue.city && ` in ${venue.city}, ${venue.state}`}
                    </p>
                    {(() => {
                      // Determine open/closed status from schedule or live games
                      const hasLiveGames = liveGames.length > 0;
                      const schedule = venue.run_schedule;
                      let isOpen = hasLiveGames; // If live games exist, definitely open
                      if (!isOpen && schedule) {
                        const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
                        const today = days[new Date().getDay()];
                        const todaySchedule = schedule[today];
                        isOpen = todaySchedule?.open === true;
                      }
                      return (
                        <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-semibold ${
                          isOpen
                            ? 'bg-[#10B981]/10 text-[#10B981]'
                            : 'bg-[#6B7280]/10 text-[#6B7280]'
                        }`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${isOpen ? 'bg-[#10B981] animate-pulse' : 'bg-[#6B7280]'}`} />
                          {isOpen ? 'Open Now' : 'Closed'}
                        </span>
                      );
                    })()}
                  </div>
                  {venue.address && (
                    <p className="text-sm text-[#6B7280] mb-2 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" />
                      {venue.address}{venue.city ? `, ${venue.city}` : ''}{venue.state ? `, ${venue.state}` : ''}
                    </p>
                  )}
                  <div className="flex items-center gap-4 text-sm">
                    <span className="flex items-center gap-1">
                      <Star className="w-4 h-4 text-[#F59E0B] fill-current" />
                      <span className="font-medium">{averageRating}</span>
                      <span className="text-[#6B7280]">({reviews.length || venue.review_count || 0} Reviews)</span>
                    </span>
                    <span className="flex items-center gap-1 text-[#6B7280]">
                      <Heart className="w-4 h-4" />
                      {venue.follower_count || 0} Followers
                    </span>
                  </div>
                </div>

                {/* Action Buttons */}
                <div className="flex gap-2">
                  <button
                    onClick={handleFollow}
                    className={`px-4 py-2 rounded-lg font-medium transition-colors ${isFollowing
                      ? 'bg-[#F3F4F6] text-[#1F2937] hover:bg-[#E5E7EB]'
                      : 'bg-[#1877F2] text-white hover:bg-[#1664d9]'
                      }`}
                  >
                    {isFollowing ? 'Following' : 'Follow'}
                  </button>
                  <button
                    onClick={() => {
                      const shareUrl = window.location.href;
                      if (navigator.share) {
                        navigator.share({ url: shareUrl, title: venue?.name || 'Poker Club' }).catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
                      } else {
                        navigator.clipboard.writeText(shareUrl).then(() => alert('Link copied!')).catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
                      }
                    }}
                    className="p-2 border border-[#E5E7EB] rounded-lg hover:bg-[#F3F4F6]"
                  >
                    <Share2 className="w-5 h-5 text-[#6B7280]" />
                  </button>
                </div>
              </div>

              {/* Quick Info */}
              <div className="mt-4 flex flex-wrap gap-4 text-sm text-[#6B7280]">
                {venue.address && (
                  <span className="flex items-center gap-1">
                    <MapPin className="w-4 h-4" />
                    {venue.address}, {venue.city}, {venue.state}
                  </span>
                )}
                {venue.phone && (
                  <a href={`tel:${venue.phone}`} className="flex items-center gap-1 hover:text-[#1877F2]">
                    <Phone className="w-4 h-4" />
                    {venue.phone}
                  </a>
                )}
                {venue.website && (
                  <a href={venue.website} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 hover:text-[#1877F2]">
                    <Globe className="w-4 h-4" />
                    Website
                    <ExternalLink className="w-3 h-3" />
                  </a>
                )}
                {venue.hours_weekday && (
                  <span className="flex items-center gap-1">
                    <Clock className="w-4 h-4" />
                    {venue.hours_weekday}
                  </span>
                )}
              </div>
            </div>

            {/* Navigation Tabs */}
            <div className="flex border-t border-[#E5E7EB] overflow-x-auto">
              {[
                { id: 'posts', label: 'Posts' },
                { id: 'about', label: 'About' },
                { id: 'photos', label: 'Photos' },
                { id: 'reviews', label: 'Reviews' },
                { id: 'events', label: `Events${tournaments.length > 0 ? ` (${tournaments.length})` : ''}` }
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`px-4 py-3 text-sm font-medium border-b-2 transition-colors whitespace-nowrap ${activeTab === tab.id
                    ? 'border-[#1877F2] text-[#1877F2]'
                    : 'border-transparent text-[#6B7280] hover:text-[#1F2937]'
                    }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Main Content */}
        <div className="max-w-4xl mx-auto px-4 py-6">
          <div className="grid md:grid-cols-3 gap-6">
            {/* Left Sidebar - Live Info */}
            <div className="space-y-4">
              {/* Live Games */}
              {venue.commander_enabled && liveGames.length > 0 && (
                <div className="bg-white rounded-xl border border-[#E5E7EB] p-4">
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <div className="flex items-center gap-2">
                      <div className="w-2 h-2 bg-[#10B981] rounded-full animate-pulse" />
                      <h3 className="font-semibold text-[#1F2937]">Live Games ({liveGames.length})</h3>
                    </div>
                  </div>
                  <div className="space-y-2">
                    {liveGames.slice(0, 6).map((game) => (
                      <LiveGameCard
                        key={game.id}
                        game={game}
                        onJoinWaitlist={(g) => {
                          setWaitlistInitialGame({ game_type: g.game_type, stakes: g.stakes, source: 'commander' });
                          setWaitlistModalOpen(true);
                        }}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Join Waitlist — opens inline ClubWaitlistModal when Commander is enabled */}
              {venue.commander_enabled && (
                <button
                  type="button"
                  onClick={() => {
                    setWaitlistInitialGame(null);
                    setWaitlistModalOpen(true);
                  }}
                  className="block w-full text-center py-3 px-4 bg-[#1877F2] text-white font-semibold rounded-xl hover:bg-[#1664d9] transition-colors shadow-sm"
                >
                  Put Name On Waitlist{waitlists.length > 0 ? ` (${waitlists.reduce((s, w) => s + (w.count || 0), 0)} Waiting)` : ''}
                </button>
              )}

              {/* Games Offered */}
              <div className="bg-white rounded-xl border border-[#E5E7EB] p-4">
                <h3 className="font-semibold text-[#1F2937] mb-3">Games Offered</h3>
                <div className="flex flex-wrap gap-2">
                  {(venue.games_offered || []).map((game) => (
                    <span key={game} className="px-2 py-1 bg-[#F3F4F6] rounded text-sm text-[#1F2937]">
                      {game}
                    </span>
                  ))}
                </div>
                {venue.stakes_cash?.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-[#E5E7EB]">
                    <p className="text-xs text-[#6B7280] mb-2">Cash Stakes</p>
                    <div className="flex flex-wrap gap-1">
                      {venue.stakes_cash.map((stake) => (
                        <span key={stake} className="px-2 py-0.5 bg-[#10B981]/10 text-[#10B981] rounded text-xs font-medium">
                          {stake}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Amenities */}
              <div className="bg-white rounded-xl border border-[#E5E7EB] p-4">
                <h3 className="font-semibold text-[#1F2937] mb-3">Poker Room Features</h3>
                <div className="space-y-2">
                  {/* Dynamic amenities from JSON metadata */}
                  {venue.amenities && Object.entries(venue.amenities || {})
                    .filter(([, v]) => v === true)
                    .map(([key]) => {
                      const labels = {
                        food_service: 'Food Service', food_tableside: 'Food Tableside',
                        order_food_at_table: 'Order Food at Table', full_bar: 'Full Bar',
                        cocktail_service: 'Cocktail Service', self_serve_drinks: 'Self Serve Drink Station',
                        snack_bar: 'Snack Bar', room_service: 'Room Service',
                        free_parking: 'Free Parking', self_parking: 'Self Parking',
                        valet_parking: 'Valet Parking', parking_garage: 'Parking Garage',
                        hotel_onsite: 'Hotel On-Site', discounted_hotel: 'Discounted Hotel Rates',
                        phone_in_list: 'Phone-in Waitlist', check_cashing: 'Check Cashing',
                        currency_exchange: 'Currency Exchange', safe_deposit: 'Safe Deposit Boxes',
                        atm_onsite: 'ATM On-Site', coat_check: 'Coat Check',
                        comps_program: 'Comps Program', loyalty_program: 'Loyalty Program',
                        rewards_card: 'Player Rewards Card', hourly_drawings: 'Hourly Drawings',
                        jackpot_promos: 'Jackpot Promotions',
                        non_smoking: 'Non-Smoking', smoking_area: 'Smoking Area',
                        massage: 'Massage Service', nearby_restrooms: 'Nearby Restrooms',
                        wifi: 'Free WiFi', usb_chargers: 'USB Chargers',
                        charging_stations: 'Charging Stations', televisions: 'Televisions',
                        tvs_at_tables: 'TVs at Tables',
                        auto_shufflers: 'Auto Shufflers', rfid_tables: 'RFID Tables',
                        live_streaming: 'Live Streaming',
                        private_room: 'Private Card Room', high_limit: 'High-Limit Room',
                        tournament_room: 'Tournament Room', membership_required: 'Membership Required',
                      };
                      return (
                        <div key={key} className="flex items-center gap-2 text-sm text-[#6B7280]">
                          <CheckCircle className="w-4 h-4 text-[#10B981]" />
                          {labels[key] || key.replace(/_/g, ' ')}
                        </div>
                      );
                    })
                  }
                  {/* Fallback: legacy hardcoded fields for venues not yet using JSON amenities */}
                  {!venue.amenities && (
                    <>
                      {venue.has_bad_beat_jackpot && (
                        <div className="flex items-center gap-2 text-sm text-[#6B7280]">
                          <Trophy className="w-4 h-4 text-[#F59E0B]" />
                          Bad Beat Jackpot
                        </div>
                      )}
                      {venue.has_food_service && (
                        <div className="flex items-center gap-2 text-sm text-[#6B7280]">
                          <CheckCircle className="w-4 h-4 text-[#10B981]" />
                          Food Service
                        </div>
                      )}
                      {venue.has_hotel && (
                        <div className="flex items-center gap-2 text-sm text-[#6B7280]">
                          <CheckCircle className="w-4 h-4 text-[#10B981]" />
                          Hotel On-Site
                        </div>
                      )}
                      {venue.has_valet && (
                        <div className="flex items-center gap-2 text-sm text-[#6B7280]">
                          <CheckCircle className="w-4 h-4 text-[#10B981]" />
                          Valet Parking
                        </div>
                      )}
                      {venue.has_comps && (
                        <div className="flex items-center gap-2 text-sm text-[#6B7280]">
                          <CheckCircle className="w-4 h-4 text-[#10B981]" />
                          Comps Available
                        </div>
                      )}
                    </>
                  )}
                  {venue.poker_tables && (
                    <div className="flex items-center gap-2 text-sm text-[#6B7280]">
                      <Users className="w-4 h-4 text-[#1877F2]" />
                      {venue.poker_tables} Tables
                    </div>
                  )}
                </div>
              </div>

              {/* Upcoming Tournaments — sidebar preview */}
              {tournaments.length > 0 && (
                <div className="bg-white rounded-xl border border-[#E5E7EB] p-4">
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="font-semibold text-[#1F2937] flex items-center gap-2">
                      <Trophy className="w-4 h-4 text-[#F59E0B]" />
                      Upcoming Events
                    </h3>
                    <button
                      onClick={() => setActiveTab('events')}
                      className="text-xs text-[#1877F2] font-medium hover:underline"
                    >
                      View All
                    </button>
                  </div>
                  <div className="space-y-2">
                    {tournaments.slice(0, 3).map((t) => {
                      const d = new Date(t.scheduled_start || t.start_time);
                      const isLive = ['running', 'break', 'final_table'].includes(t.status);
                      return (
                        <div
                          key={t.id}
                          className={`flex items-center gap-2 p-2 rounded-lg cursor-pointer transition-colors ${
                            isLive ? 'bg-[#10B981]/5 hover:bg-[#10B981]/10' : 'bg-[#F3F4F6] hover:bg-[#E5E7EB]'
                          }`}
                          onClick={() => t.id && window.open(`/commander/tournaments/${t.id}/public`, '_blank')}
                        >
                          <div className={`w-10 h-10 rounded-lg flex flex-col items-center justify-center text-center ${
                            isLive ? 'bg-[#10B981]/10' : 'bg-white border border-[#E5E7EB]'
                          }`}>
                            <span className="text-[9px] text-[#6B7280] uppercase leading-none">{d.toLocaleDateString('en-US', { month: 'short' })}</span>
                            <span className={`text-sm font-bold leading-none ${isLive ? 'text-[#10B981]' : 'text-[#1F2937]'}`}>{d.getDate()}</span>
                          </div>
                          <div className="flex-1 min-w-0">
                            <p className="text-xs font-medium text-[#1F2937] truncate">{t.name}</p>
                            <p className="text-[10px] text-[#6B7280]">
                              {d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                              {t.buyin_amount ? ` · $${t.buyin_amount}` : ''}
                            </p>
                          </div>
                          {isLive && <span className="w-2 h-2 bg-[#10B981] rounded-full animate-pulse flex-shrink-0" />}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Promotions / Hours Summary */}
              {(venue.hours_weekday || venue.hours_weekend) && (
                <div className="bg-white rounded-xl border border-[#E5E7EB] p-4">
                  <h3 className="font-semibold text-[#1F2937] mb-3 flex items-center gap-2">
                    <Clock className="w-4 h-4 text-[#6B7280]" />
                    Hours
                  </h3>
                  <div className="space-y-1 text-sm text-[#6B7280]">
                    {venue.hours_weekday && (
                      <div className="flex justify-between">
                        <span>Weekdays</span>
                        <span className="font-medium text-[#1F2937]">{venue.hours_weekday}</span>
                      </div>
                    )}
                    {venue.hours_weekend && (
                      <div className="flex justify-between">
                        <span>Weekends</span>
                        <span className="font-medium text-[#1F2937]">{venue.hours_weekend}</span>
                      </div>
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Main Content Area */}
            <div className="md:col-span-2 space-y-4">
              {activeTab === 'posts' && (
                <>
                  {/* Post Composer (for page owner) */}
                  {user?.id && (
                    <div className="bg-white rounded-xl border border-[#E5E7EB] p-4 mb-4">
                      {/* Session Share Quick Card */}
                      <div className="flex items-center gap-2 mb-3 pb-3 border-b border-[#E5E7EB]">
                        <button
                          onClick={() => {
                            const outcomes = ['Won', 'Lost', 'Break Even'];
                            const outcome = prompt('How did your session go?\n\n1 = Won\n2 = Lost\n3 = Break Even');
                            const outcomeLabel = outcomes[parseInt(outcome) - 1];
                            if (!outcomeLabel) return;
                            const gameInfo = prompt('What game? (e.g., NLH 1/3, PLO 2/5)');
                            if (!gameInfo) return;
                            const duration = prompt('How long did you play? (e.g., 4 hours)');
                            const sessionText = `Session at ${venue?.name || 'the club'}\nGame: ${gameInfo}\nResult: ${outcomeLabel}${duration ? `\nDuration: ${duration}` : ''}\n\n#PokerSession #LivePoker`;
                            setPostContent(sessionText);
                          }}
                          className="flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-[#F59E0B] bg-[#F59E0B]/5 hover:bg-[#F59E0B]/10 rounded-lg transition-colors border border-[#F59E0B]/20"
                        >
                          <Trophy className="w-3.5 h-3.5" />
                          Share Session Results
                        </button>
                      </div>
                      <div className="flex items-start gap-3">
                        <img
                          src={resolveAvatarDisplay(user.avatar_url, user.display_name || 'Player')}
                          alt=""
                          width={40}
                          height={40}
                          loading="lazy"
                          decoding="async"
                          className="w-10 h-10 rounded-full object-cover"
                          style={{ borderRadius: '50%' }}
                          onError={handleAvatarImageError}
                        />
                        <div className="flex-1">
                          <textarea
                            value={postContent}
                            onChange={(e) => setPostContent(e.target.value)}
                            placeholder={`Write something about ${venue?.name || 'this club'}...`}
                            className="w-full p-3 bg-[#F0F2F5] rounded-xl border-none focus:outline-none focus:ring-2 focus:ring-[#1877F2] resize-none text-sm"
                            rows={2}
                          />
                          {/* Image Preview Strip */}
                          {postMedia.length > 0 && (
                            <div className="flex gap-2 mt-2 flex-wrap">
                              {postMedia.map((m, idx) => (
                                <div key={idx} className="relative w-20 h-20 rounded-lg overflow-hidden">
                                  {m.type === 'video' ? (
                                    <div className="w-full h-full bg-black/80 flex items-center justify-center">
                                      <Play className="w-6 h-6 text-white" />
                                    </div>
                                  ) : (
                                    <img src={m.url} alt="" className="w-full h-full object-cover" loading="lazy" />
                                  )}
                                  <button
                                    onClick={() => setPostMedia(prev => prev.filter((_, i) => i !== idx))}
                                    className="absolute top-0.5 right-0.5 w-5 h-5 bg-black/60 rounded-full flex items-center justify-center"
                                  >
                                    <X className="w-3 h-3 text-white" />
                                  </button>
                                </div>
                              ))}
                            </div>
                          )}
                          {/* Action Row */}
                          <div className="flex items-center justify-between mt-3">
                            <div className="flex items-center gap-2">
                              <input
                                type="file"
                                accept="image/*,video/*"
                                multiple
                                ref={postMediaRef}
                                onChange={handlePostMediaSelect}
                                className="hidden"
                              />
                              <button
                                onClick={() => postMediaRef.current?.click()}
                                className="flex items-center gap-1.5 px-3 py-1.5 text-sm text-[#45bd62] hover:bg-[#45bd62]/10 rounded-lg transition-colors"
                                disabled={postUploading}
                              >
                                <ImageIcon className="w-5 h-5" />
                                {postUploading ? 'Uploading...' : 'Photo/Video'}
                              </button>
                            </div>
                            <button
                              onClick={handleCreatePost}
                              disabled={posting || postUploading || (!postContent.trim() && postMedia.length === 0)}
                              className="px-5 py-1.5 bg-[#1877F2] text-white text-sm font-semibold rounded-lg hover:bg-[#1664d9] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                            >
                              {posting ? 'Posting...' : 'Post'}
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                  {posts.length === 0 ? (
                    <div className="bg-white rounded-xl border border-[#E5E7EB] p-8 text-center">
                      <MessageCircle className="w-12 h-12 text-[#9CA3AF] mx-auto mb-3" />
                      <p className="text-[#6B7280]">No Posts Yet</p>
                      {user?.id && <p className="text-sm text-[#9CA3AF] mt-1">Be The First To Post!</p>}
                    </div>
                  ) : (
                    posts.map((post) => (
                      <PostCard key={post.id} post={post} page={venuePage} onLike={handleLike} onComment={handleComment} onShare={handleShare} isLiked={likedPosts.has(post.id)} />
                    ))
                  )}
                </>
              )}

              {activeTab === 'about' && (
                <div className="bg-white rounded-xl border border-[#E5E7EB] p-6">
                  <h2 className="font-semibold text-[#1F2937] mb-4">About {venue.name}</h2>
                  {venue.about ? (
                    <p className="text-[#6B7280] whitespace-pre-wrap">{venue.about}</p>
                  ) : (
                    <p className="text-[#6B7280]">
                      {venue.name} Is A {venue.venue_type === 'casino' ? 'casino' : 'poker room'} Located In {venue.city}, {venue.state}.
                      {venue.poker_tables && ` The poker room features ${venue.poker_tables} tables.`}
                      {venue.hours_weekday && ` Hours: ${venue.hours_weekday}.`}
                    </p>
                  )}

                  {/* Contact Info */}
                  <div className="mt-6 pt-6 border-t border-[#E5E7EB]">
                    <h3 className="font-semibold text-[#1F2937] mb-3">Contact Information</h3>
                    <div className="space-y-2">
                      {venue.address && (
                        <p className="flex items-start gap-2 text-sm text-[#6B7280]">
                          <MapPin className="w-4 h-4 mt-0.5" />
                          {venue.address}, {venue.city}, {venue.state} {venue.zip_code}
                        </p>
                      )}
                      {venue.phone && (
                        <p className="flex items-center gap-2 text-sm">
                          <Phone className="w-4 h-4 text-[#6B7280]" />
                          <a href={`tel:${venue.phone}`} className="text-[#1877F2]">{venue.phone}</a>
                        </p>
                      )}
                      {venue.poker_room_phone && venue.poker_room_phone !== venue.phone && (
                        <p className="flex items-center gap-2 text-sm">
                          <Phone className="w-4 h-4 text-[#6B7280]" />
                          <a href={`tel:${venue.poker_room_phone}`} className="text-[#1877F2]">
                            {venue.poker_room_phone} (Poker Room)
                          </a>
                        </p>
                      )}
                      {venue.email && (
                        <p className="flex items-center gap-2 text-sm">
                          <Send className="w-4 h-4 text-[#6B7280]" />
                          <a href={`mailto:${venue.email}`} className="text-[#1877F2]">{venue.email}</a>
                        </p>
                      )}
                      {venue.website && (
                        <p className="flex items-center gap-2 text-sm">
                          <Globe className="w-4 h-4 text-[#6B7280]" />
                          <a href={venue.website} target="_blank" rel="noopener noreferrer" className="text-[#1877F2]">
                            {venue.website}
                          </a>
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Detailed Schedule */}
                  {venue.run_schedule && (
                    <div className="mt-6 pt-6 border-t border-[#E5E7EB]">
                      <h3 className="font-semibold text-[#1F2937] mb-3 flex items-center gap-2">
                        <Calendar className="w-4 h-4 text-[#6B7280]" />
                        Weekly Poker Schedule
                      </h3>
                      <div className="space-y-1">
                        {['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'].map((day) => {
                          const sched = venue.run_schedule[day];
                          const isToday = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'][new Date().getDay()] === day;
                          const isOpen = sched?.open === true;
                          return (
                            <div
                              key={day}
                              className={`flex items-center justify-between p-2 rounded-lg text-sm ${
                                isToday ? 'bg-[#1877F2]/5 border border-[#1877F2]/20' : ''
                              }`}
                            >
                              <span className={`font-medium capitalize ${isToday ? 'text-[#1877F2]' : 'text-[#1F2937]'}`}>
                                {day.charAt(0).toUpperCase() + day.slice(1)}
                                {isToday && <span className="text-xs font-normal text-[#1877F2] ml-1">(Today)</span>}
                              </span>
                              <div className="text-right">
                                {isOpen ? (
                                  <div className="flex items-center gap-2">
                                    <span className="text-[#10B981] font-medium">Open</span>
                                    {sched.games?.length > 0 && (
                                      <span className="text-xs text-[#6B7280]">
                                        {sched.games.map(g => `${g.game_type || ''} ${g.stakes || ''}`).filter(Boolean).join(', ')}
                                      </span>
                                    )}
                                    {sched.start_time && (
                                      <span className="text-xs text-[#6B7280]">
                                        {sched.start_time}{sched.end_time ? ` - ${sched.end_time}` : ''}
                                      </span>
                                    )}
                                  </div>
                                ) : (
                                  <span className="text-[#9CA3AF]">Closed</span>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Hours Summary (fallback when no detailed schedule) */}
                  {!venue.run_schedule && (venue.hours_weekday || venue.hours_weekend) && (
                    <div className="mt-6 pt-6 border-t border-[#E5E7EB]">
                      <h3 className="font-semibold text-[#1F2937] mb-3 flex items-center gap-2">
                        <Clock className="w-4 h-4 text-[#6B7280]" />
                        Hours
                      </h3>
                      <div className="space-y-2 text-sm text-[#6B7280]">
                        {venue.hours_weekday && (
                          <div className="flex justify-between">
                            <span>Monday - Friday</span>
                            <span className="font-medium text-[#1F2937]">{venue.hours_weekday}</span>
                          </div>
                        )}
                        {venue.hours_weekend && (
                          <div className="flex justify-between">
                            <span>Saturday - Sunday</span>
                            <span className="font-medium text-[#1F2937]">{venue.hours_weekend}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'photos' && (
                <div className="bg-white rounded-xl border border-[#E5E7EB] p-4">
                  <h2 className="font-semibold text-[#1F2937] mb-4">Photos</h2>
                  {photos.length === 0 ? (
                    <div className="p-8 text-center">
                      <ImageIcon className="w-12 h-12 text-[#9CA3AF] mx-auto mb-3" />
                      <p className="text-[#6B7280]">No Photos Yet</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-3 gap-2">
                      {photos.map((photo) => (
                        <div key={photo.id} className="aspect-square bg-[#F3F4F6] rounded-lg overflow-hidden">
                          <img src={photo.url} alt={photo.caption || ''} className="w-full h-full object-cover" loading="lazy" />
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {activeTab === 'reviews' && (
                <div className="space-y-4">
                  {/* Rating Summary */}
                  <div className="bg-white rounded-xl border border-[#E5E7EB] p-4">
                    <div className="flex items-center gap-4">
                      <div className="text-center">
                        <p className="text-3xl font-bold text-[#1F2937]">{averageRating}</p>
                        <div className="flex items-center justify-center">
                          {[...Array(5)].map((_, i) => (
                            <Star
                              key={i}
                              className={`w-4 h-4 ${i < Math.round(parseFloat(averageRating)) ? 'text-[#F59E0B] fill-current' : 'text-[#E5E7EB]'}`}
                            />
                          ))}
                        </div>
                        <p className="text-sm text-[#6B7280]">{reviews.length} Reviews</p>
                      </div>
                      <div className="flex-1">
                        <button
                          onClick={handleWriteReviewClick}
                          className="w-full h-10 bg-[#1877F2] text-white font-medium rounded-lg hover:bg-[#1664d9] transition-colors"
                        >
                          Write A Review
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Reviews List */}
                  {reviews.length === 0 ? (
                    <div className="bg-white rounded-xl border border-[#E5E7EB] p-8 text-center">
                      <Star className="w-12 h-12 text-[#9CA3AF] mx-auto mb-3" />
                      <p className="text-[#6B7280]">No Reviews Yet</p>
                      <p className="text-sm text-[#9CA3AF] mt-1">Be The First To Review!</p>
                      <button onClick={handleWriteReviewClick} className="mt-3 px-4 py-2 bg-[#1877F2] text-white rounded-lg text-sm font-medium hover:bg-[#1664d9] transition-colors">Write A Review</button>
                    </div>
                  ) : (
                    reviews.map((review) => (
                      <ReviewCard key={review.id} review={review} />
                    ))
                  )}
                  {reviewSuccess && (
                    <div className="bg-green-50 border border-green-200 text-green-700 p-3 rounded-lg text-sm">{reviewSuccess}</div>
                  )}
                </div>
              )}

              {/* Review Form Modal */}
              {showReviewForm && (
                <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
                  <div className="bg-white rounded-xl max-w-md w-full p-6 shadow-xl">
                    <div className="flex items-center justify-between mb-4">
                      <h3 className="text-lg font-semibold text-[#1F2937]">Write A Review</h3>
                      <button onClick={() => setShowReviewForm(false)} className="text-[#6B7280] hover:text-[#1F2937]">
                        <X className="w-5 h-5" />
                      </button>
                    </div>

                    <p className="text-sm text-[#6B7280] mb-4">Reviewing As <strong>{user?.display_name || 'Player'}</strong></p>

                    {/* Star Rating */}
                    <div className="mb-4">
                      <label className="block text-sm font-medium text-[#1F2937] mb-2">Rating *</label>
                      <div className="flex items-center gap-1">
                        {[1, 2, 3, 4, 5].map((star) => (
                          <button
                            key={star}
                            onClick={() => setReviewRating(star)}
                            className="p-1 transition-transform hover:scale-110"
                          >
                            <Star
                              className={`w-8 h-8 ${star <= reviewRating
                                ? 'text-[#F59E0B] fill-current'
                                : 'text-[#D1D5DB]'
                                }`}
                            />
                          </button>
                        ))}
                        {reviewRating > 0 && (
                          <span className="ml-2 text-sm text-[#6B7280]">
                            {reviewRating === 1 ? 'Poor' : reviewRating === 2 ? 'Fair' : reviewRating === 3 ? 'Good' : reviewRating === 4 ? 'Very Good' : 'Excellent'}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Title */}
                    <div className="mb-4">
                      <label className="block text-sm font-medium text-[#1F2937] mb-1">Title (Optional)</label>
                      <input
                        type="text"
                        value={reviewTitle}
                        onChange={(e) => setReviewTitle(e.target.value)}
                        placeholder="Sum Up Your Experience"
                        maxLength={100}
                        className="w-full px-3 py-2 border border-[#D1D5DB] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#1877F2] focus:border-transparent"
                      />
                    </div>

                    {/* Content */}
                    <div className="mb-4">
                      <label className="block text-sm font-medium text-[#1F2937] mb-1">Your Review (Optional)</label>
                      <textarea
                        value={reviewContent}
                        onChange={(e) => setReviewContent(e.target.value)}
                        placeholder="Tell Others About Your Experience..."
                        rows={4}
                        maxLength={2000}
                        className="w-full px-3 py-2 border border-[#D1D5DB] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#1877F2] focus:border-transparent resize-none"
                      />
                    </div>

                    {reviewError && (
                      <div className="mb-3 p-2 bg-red-50 border border-red-200 text-red-600 text-sm rounded-lg">{reviewError}</div>
                    )}

                    <div className="flex gap-3">
                      <button
                        onClick={() => setShowReviewForm(false)}
                        className="flex-1 py-2.5 border border-[#D1D5DB] rounded-lg text-sm font-medium text-[#6B7280] hover:bg-[#F9FAFB] transition-colors"
                      >
                        Cancel
                      </button>
                      <button
                        onClick={handleSubmitReview}
                        disabled={reviewSubmitting || reviewRating === 0}
                        className="flex-1 py-2.5 bg-[#1877F2] text-white rounded-lg text-sm font-medium hover:bg-[#1664d9] transition-colors disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-2"
                      >
                        {reviewSubmitting ? (
                          <><Loader2 className="w-4 h-4 animate-spin" /> Submitting...</>
                        ) : 'Submit Review'}
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {activeTab === 'events' && (
                <div className="space-y-4">
                  {dailyScheduleUnavailable && (
                    <p role="status" className="text-sm text-[#6B7280]">
                      Daily Schedule Unavailable. Contact The Venue To Confirm Its Published Schedule.
                    </p>
                  )}
                  {/* Live Tournaments */}
                  {tournaments.filter(t => ['running', 'break', 'final_table'].includes(t.status)).length > 0 && (
                    <div className="bg-white rounded-xl border border-[#10B981]/20 p-4">
                      <div className="flex items-center gap-2 mb-3">
                        <span className="w-2 h-2 bg-[#10B981] rounded-full animate-pulse" />
                        <h2 className="font-semibold text-[#10B981]">Live Now</h2>
                      </div>
                      <div className="space-y-2">
                        {tournaments.filter(t => ['running', 'break', 'final_table'].includes(t.status)).map((tournament) => (
                          <TournamentCard key={tournament.id} tournament={tournament} />
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Upcoming Tournaments */}
                  <div className="bg-white rounded-xl border border-[#E5E7EB] p-4">
                    <h2 className="font-semibold text-[#1F2937] mb-4">Upcoming Tournaments</h2>
                    {tournaments.filter(t => !['running', 'break', 'final_table', 'completed'].includes(t.status)).length === 0 ? (
                      <div className="p-8 text-center">
                        <Calendar className="w-12 h-12 text-[#9CA3AF] mx-auto mb-3" />
                        <p className="text-[#6B7280]">No Upcoming Tournaments</p>
                      </div>
                    ) : (
                      <div className="space-y-2">
                        {tournaments.filter(t => !['running', 'break', 'final_table', 'completed'].includes(t.status)).map((tournament) => (
                          <TournamentCard key={tournament.id} tournament={tournament} />
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Completed Tournaments */}
                  {tournaments.filter(t => t.status === 'completed').length > 0 && (
                    <div className="bg-white rounded-xl border border-[#E5E7EB] p-4">
                      <h2 className="font-semibold text-[#1F2937] mb-4">Recent Results</h2>
                      <div className="space-y-2">
                        {tournaments.filter(t => t.status === 'completed').map((tournament) => (
                          <TournamentCard key={tournament.id} tournament={tournament} />
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="max-w-4xl mx-auto px-4 py-6 text-center text-sm text-[#6B7280]">
          <p>Powered By <a href="https://smarter.poker" className="text-[#1877F2]">Smarter Poker</a></p>
        </footer>
      </div>

      <ClubWaitlistModal
        isOpen={waitlistModalOpen}
        onClose={() => setWaitlistModalOpen(false)}
        club={{
          id: venue?.social_page_id || null,
          slug: venue?.slug || null,
          name: venue?.name || 'Poker Club',
          avatar_url: venue?.profile_photo_url || null,
          linked_venue_id: venue?.linked_venue_id || (/^\d+$/.test(String(venue?.id || '')) ? Number(venue.id) : null),
          location_city: venue?.city || null,
          location_state: venue?.state || null,
        }}
        initialGame={waitlistInitialGame}
        onUpdated={refetchLiveData}
      />
    </>
  );
}
