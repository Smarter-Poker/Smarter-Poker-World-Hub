/**
 * ╔═══════════════════════════════════════════════════════════════════════════╗
 * ║  🚨🚨🚨 PROTECTED FILE - READ BEFORE MODIFYING 🚨🚨🚨                      ║
 * ╠═══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                           ║
 * ║  THIS FILE CONTAINS MULTIPLE CRITICAL FEATURES THAT BREAK FREQUENTLY.    ║
 * ║  BEFORE MAKING ANY CHANGES:                                              ║
 * ║                                                                           ║
 * ║  1. RUN: /social-feed-protection workflow                                ║
 * ║  2. READ: .agent/PROTECTED_FILES.md                                      ║
 * ║  3. TEST BEFORE: node scripts/test-article-reader.js                     ║
 * ║  4. TEST AFTER: node scripts/test-article-reader.js                      ║
 * ║                                                                           ║
 * ╠═══════════════════════════════════════════════════════════════════════════╣
 * ║  CRITICAL FEATURES IN THIS FILE - DO NOT BREAK:                          ║
 * ║                                                                           ║
 * ║  Article Reader                                                           ║
 * ║     - ArticleCard with onClick(url, title) -> ArticleReaderModal          ║
 * ║     - articleReader state {open, url, title}                              ║
 * ║     - onOpenArticle prop passed to PostCard                               ║
 * ║                                                                           ║
 * ║  Stories Bar - StoriesBar component with stories fetch                    ║
 * ║                                                                           ║
 * ║   Reels Carousel                                                          ║
 * ║     - ONE ReelsFeedCarousel, after the 3rd post (or the last, if fewer).  ║
 * ║       Each instance owns a 50-row fetch and a realtime channel.           ║
 * ║                                                                           ║
 * ║  Live Streaming - GoLiveModal, LiveStreamCard, LiveStreamViewer           ║
 * ║                                                                           ║
 * ║  PostCard - renders every post type; onOpenArticle for article clicks      ║
 * ║                                                                           ║
 * ║  NO LINE NUMBERS HERE ON PURPOSE. Every offset this header used to carry  ║
 * ║  was wrong by thousands of lines - they were written once and the file    ║
 * ║  moved underneath them. Search for the name instead.                      ║
 * ║                                                                           ║
 * ║  Behaviour above is pinned by __tests__/a-wired-feature-stays-wired.law   ║
 * ║  and the two sibling laws for the avatar ring and the footer geometry.    ║
 * ║                                                                           ║
 * ╠═══════════════════════════════════════════════════════════════════════════╣
 * ║  SMARTER.POKER SOCIAL HUB                                                ║
 * ║  Light Theme + Working Supabase Integration + Go Live Streaming          ║
 * ╚═══════════════════════════════════════════════════════════════════════════╝
 */

import SEOHead from '../../../src/components/seo/SEOHead';
import Link from 'next/link';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import { useFeedPrefetchObserver } from '../../../src/hooks/useProfilePrefetch';
import { useRouter } from 'next/router';
import React, { useState, useEffect, useRef, useCallback } from 'react';
import { supabase } from '../../../src/lib/supabase';
import { subscribeSocialAuthority } from '../../../src/lib/socialAuthorityBroadcast.mjs';
import { eventBus, EventType, busEmit } from '../../../src/engine/EventBus';
import { getAuthUser, ensureAuthReady } from '../../../src/lib/authUtils';
import { useUnreadCount, MESSENGER_ACTIVITY_EVENT } from '../../../src/hooks/useUnreadCount';
import { StoriesBar } from '../../../src/components/social/Stories';
import { ReelsFeedCarousel } from '../../../src/components/social/ReelsFeedCarousel';
import ReelPublicationRecoveryBanner from '../../../src/components/reels/ReelPublicationRecoveryBanner';
// 2026-09-10: these two were STATIC imports and they cost every reader 825 KB.
// GoLiveModal pulls lottie-react and LiveStreamViewer reaches livekit-client, so
// a feed scroll downloaded a 298 KB Lottie chunk and a 527 KB WebRTC chunk -
// 27% of this page's 3,076 KB - for two components that render nothing until
// somebody opens them. GoLiveModal has `if (!isOpen) return null` and
// LiveStreamViewer sits behind `watchingStream &&`, so deferring both is
// transparent. Same pattern and same reason as the _app trim that took the
// shell from 1,588 KB to 683 KB.
const GoLiveModal = dynamic(
  () => import('../../../src/components/social/GoLiveModal').then((m) => m.GoLiveModal),
  { ssr: false, loading: () => null }
);
import { LiveStreamCard } from '../../../src/components/social/LiveStreamCard';
const LiveStreamViewer = dynamic(
  () => import('../../../src/components/social/LiveStreamViewer').then((m) => m.LiveStreamViewer),
  { ssr: false, loading: () => null }
);
const ActiveWaitlistPill = dynamic(
  () => import('../../../src/components/social/ActiveWaitlistPill'),
  { ssr: false, loading: () => null }
);
// Reads only (getLiveStreams / getStream). Importing LiveStreamService here
// pulled livekit-client - a 527 KB WebRTC chunk - onto every feed load.
import * as LiveStreamService from '../../../src/services/liveStreamReads';
import { resolveNotificationRoute } from '../../../src/lib/notificationRoute';
import { notificationMessageText } from '../../../src/lib/notificationMessageText.mjs';
import {
  enforceNotificationTitleCase,
  formatNotificationDisplayText,
} from '../../../src/lib/notifications/operationalCopy.mjs';
import {
  ACTIVE_OPERATIONAL_ALERT_REFRESH_MS,
  unresolvedOwnerOperationalAlertIds,
} from '../../../src/lib/notifications/operationalResolution.mjs';
import { persistMarkAllNotificationsRead } from '../../../src/lib/notificationReads.mjs';
import {
  LONG_PRESS_MS,
  LONG_PRESS_MOVE_PX,
  listTurnedOffNotificationTargets,
  resolveNotificationMuteTarget,
  isNotificationTypeTurnedOff,
  fetchTurnedOffNotificationTypes,
  setNotificationTypeEnabled,
} from '../../../src/lib/notificationTypeMute.mjs';
import ArticleCard, { prewarmLinkPreviews } from '../../../src/components/social/ArticleCard';
import ArticleReaderModal from '../../../src/components/social/ArticleReaderModal';
import InviteFriendsModal from '../../../src/components/ui/InviteFriendsModal';
import { SocialProfileGateForCurrentUser } from '../../../src/components/gates/SocialProfileCompletionGate';
import { HubErrorBoundary } from '../../../src/components/ui/HubErrorBoundary';
import { useActiveIdentity } from '../../../src/contexts/ActiveIdentityContext';
import { usePresence } from '../../../src/hooks/usePresence';
import { blockUser, getBlockedUsers } from '../../../src/services/privacy-service';
import { buildReelPath } from '../../../src/lib/reelsFeedClient';
import {
  buildSocialFeedSequence,
  SOCIAL_FEED_REELS_KEY,
} from '../../../src/lib/socialFeedSequence.mjs';

// God-Mode Stack
import { useSocialStore } from '../../../src/stores/socialStore';
import PageTransition from '../../../src/components/transitions/PageTransition';
import toast from '../../../src/stores/toastStore';
import { getAccessToken } from '../../../src/lib/authUtils';
import { fetchBrowserPost, mergeCanonicalBrowserPost } from '../../../src/lib/socialPostClient';
import useTrainingBus from '../../../src/hooks/useTrainingBus';
import { broadcastSync, listenBroadcast, BROADCAST_TAB_ID } from '../../../src/lib/broadcastSync';
import GiphyPicker from '../../../src/components/shared/GiphyPicker';
import TrendingVenues from '../../../src/components/social/TrendingVenues';
import { SharedPostCreator } from '../../../src/components/social/SharedPostCreator';
import { videoLibrarySocialShareHref } from '../../../src/lib/videoLibrarySocialShare.mjs';
import GhostPostCard from '../../../src/components/social/GhostPostCard';
import PuzzleAnswerCard from '../../../src/components/social/PuzzleAnswerCard';
import PokerCardText, { PokerCardSnippet } from '../../../src/components/social/PokerCardText';
import FeedTabs, { normalizeFeedTab } from '../../../src/components/social/FeedTabs';
import FeedVideoPlayer, { isNativeFeedVideo } from '../../../src/components/social/FeedVideoPlayer';
import { uploadVideoCover } from '../../../src/lib/thumbnailUploader';
import { isVideoCoverFile } from '../../../src/lib/videoCover.mjs';
import { normalizePokerPostContent, stripPokerCardMarkup, truncatePokerText } from '../../../src/lib/pokerCardMarkup';
import dynamic from 'next/dynamic';
const SharePostModal = dynamic(() => import('../../../src/components/social/SharePostModal'), {
  ssr: false,
});
const ShareStreakLeaderboard = dynamic(
  () => import('../../../src/components/social/ShareStreakLeaderboard'),
  { ssr: false }
);
const ClubPageDashboard = dynamic(() => import("../../../src/components/social/ClubPageDashboard"));
const PublicGameBoard = dynamic(() => import("../../../src/components/social/PublicGameBoard"));
const ClubPagesView = dynamic(() => import("../../../src/components/social/ClubPagesView"));
const LiveClubsFeedStrip = dynamic(() => import("../../../src/components/social/LiveClubsFeedStrip"), { ssr: false });
const ClubWaitlistModal = dynamic(() => import("../../../src/components/social/ClubWaitlistModal"), { ssr: false });

// Shared utilities — single source of truth (extracted from this file)
import {
  SOCIAL_COLORS as C,
  timeAgo,
  buildUserVideoProvenance,
} from '../../../src/lib/socialHelpers';
import { spKeyActivate } from '../../../src/lib/keyboardActivate';
import { SharedAvatar as Avatar } from '../../../src/components/social/SharedAvatar';
import {
  VideoPostWrapper,
} from '../../../src/components/social/SharedVideoComponents';

import { feedCache } from '../../../src/lib/feedCache';
import { retryUserReelPublication } from '../../../src/lib/userReelPublicationRecovery.mjs';
import { normalizeUserReelTopic, USER_REEL_TOPIC_LABELS } from '../../../src/lib/userReelTopics.mjs';

function videoPostExplicitlyRevoked(post) {
  if (!post || post.content_type !== 'video') return false;
  const audience = post.audience_mode
    || (post.visibility !== 'public' ? post.visibility : null)
    || 'public';
  if (post.is_deleted === true || audience !== 'public') return true;
  if (post.taken_down_at || (post.moderation_state && post.moderation_state !== 'active')) return true;
  if (post.playback_type === 'youtube_embed' && post.rights_status) {
    return !['embed_only', 'owned', 'licensed'].includes(post.rights_status);
  }
  if (post.playback_type === 'native') {
    if (post.rights_status && !['owned', 'licensed', 'user_authorized'].includes(post.rights_status)) {
      return true;
    }
    if (post.transcode_status !== undefined && ![null, 'done'].includes(post.transcode_status)) {
      return true;
    }
  }
  return false;
}

import { createLatestRequestGuard } from '../../../src/lib/latestRequestGuard.mjs';
import { isVisibleNotification } from '../../../src/lib/notificationVisibility.mjs';
import HubPageSummary from '../../../src/components/seo/HubPageSummary';
import { hubProductSchema } from '../../../src/lib/seo/hubPageSchema';
import { readOwnProfile } from '../../../src/lib/ownProfile';

// AEO phase 3 (2026-09-17).
const SOCIAL_SCHEMA = hubProductSchema({
  path: '/hub/social-media',
  name: 'Smarter.Poker Social Hub',
  description:
    'The Poker Feed On Smarter.Poker: Share Hands And Results, Follow Players You Play With, And Join Discussions. Free To Read And Free To Post.',
  applicationCategory: 'SocialNetworkingApplication',
  trail: [['Hub', '/hub'], ['Social Hub', '/hub/social-media']],
});

// 2026-08-15 audit: typing-indicator broadcasts used to construct a brand-new
// RealtimeChannel PER KEYSTROKE (supabase.channel() registers a new channel
// object every call) — ~100 leaked channel objects per 30s of typing. One
// module-scope sender instance is enough; send() on an unjoined channel uses
// the HTTP broadcast path, which is exactly what these fire-and-forget
// typing events want.
let _typingSendChannel = null;
function getTypingChannel() {
  if (_typingSendChannel && _typingSendChannel.state !== 'closed' && _typingSendChannel.state !== 'errored') {
    return _typingSendChannel;
  }
  if (_typingSendChannel) {
    try { supabase.removeChannel(_typingSendChannel); } catch { /* already removed */ }
    _typingSendChannel = null;
  }
  const existing = typeof supabase.getChannels === 'function'
    ? supabase.getChannels().find((ch) => ch.topic === 'realtime:social-feed' || ch.topic === 'social-feed')
    : null;
  _typingSendChannel = existing || supabase.channel('social-feed');
  return _typingSendChannel;
}

function sharedReelPathForPost(post) {
  const sharedReelId = String(post?.metadata?.shared_reel_id || '').trim();
  if (!sharedReelId) return null;
  const canonicalPath = buildReelPath({
    id: sharedReelId,
    topic: post?.metadata?.shared_reel_topic,
  });
  if (canonicalPath === '/hub/reels') return null;
  // Older shares predate shared_reel_topic. Keep those category-neutral so
  // the detail reader can find poker, slots, or sports without guessing.
  if (!post?.metadata?.shared_reel_topic) {
    return `/hub/reels?id=${encodeURIComponent(sharedReelId)}`;
  }
  return canonicalPath;
}

/*
 * prefetch={false} on the author links still prefetches on hover and
 * touchstart in the Pages Router - it only drops the speculative
 * in-viewport fetch. Those links appear ONCE PER POST, so a feed of
 * twenty posts had twenty in-viewport Links all pulling the same 159KB
 * /hub/user/[username] chunk before the reader touched anything. Intent
 * is preserved; the bulk speculation is not. Same reasoning for the 16
 * links in the sidebar drawer, which is mounted off-screen.
 */
const PostCard = React.memo(
  function PostCard({
    post,
    currentUserId,
    currentUserName,
    currentUserAvatar,
    onLike,
    onDelete,
    onComment,
    onOpenArticle,
    onBlock,
    onShare,
    onOpenClubWaitlist,
    authorOnline = false,
  }) {
    const router = useRouter();
    const [liked, setLiked] = useState(post.isLiked);
    const [likeCount, setLikeCount] = useState(post.likeCount);
    const [reactions, setReactions] = useState(post.reactions || []);
    const [replyingTo, setReplyingTo] = useState(null);
    const [editing, setEditing] = useState(false);
    const [editContent, setEditContent] = useState('');
    const [editCoverFile, setEditCoverFile] = useState(null);
    const incomingCoverUrl = post.thumbnailUrl || post.thumbnail_url || post.coverFrameUrl || null;
    const [coverUrl, setCoverUrl] = useState(incomingCoverUrl);
    const [savingEdit, setSavingEdit] = useState(false);
    const mayEditCover = post.contentType === 'video' && isNativeFeedVideo(post);
    useEffect(() => { setCoverUrl(incomingCoverUrl); }, [incomingCoverUrl]);
    const [showReactionPicker, setShowReactionPicker] = useState(false);

    // Phase 28: Render @mentions as clickable links
    function renderMentions(text) {
      if (!text) return text;
      const parts = text.split(/(@[\w.]+)/g);
      return parts.map((part, i) => {
        if (part.startsWith('@')) {
          const username = part.slice(1);
          return React.createElement(
            'a',
            {
              key: i,
              href: `/hub/user/${username}`,
              style: { color: C.blue, fontWeight: 600, textDecoration: 'none' },
              onClick: (e) => {
                e.preventDefault();
                router.push(`/hub/user/${username}`);
              },
            },
            part
          );
        }
        return React.createElement(PokerCardText, { key: i, text: part });
      });
    }
    const [bookmarked, setBookmarked] = useState(post.isBookmarked || false);
    const [showComments, setShowComments] = useState(false);
    const [comments, setComments] = useState([]);
    const [newComment, setNewComment] = useState('');
    const [loadingComments, setLoadingComments] = useState(false);
    const [commentCount, setCommentCount] = useState(post.commentCount || 0);
    const [shareCount, setShareCount] = useState(post.shareCount || 0);
    const [hasShared, setHasShared] = useState(false); // Can be hydrated from props if needed later
    const [hasMoreComments, setHasMoreComments] = useState(false);
    // Comment rows actually returned by the server. Paging used `comments.length`,
    // which also counts optimistic entries, realtime-injected ones and replies,
    // so "View More Comments" skipped or re-fetched rows once any of those existed.
    const fetchedCommentCountRef = useRef(0);
    const [typists, setTypists] = useState({}); // { [userId]: { name, avatar_url, timestamp } }
    const [displayContent, setDisplayContent] = useState(post.content);
    const [editingCommentId, setEditingCommentId] = useState(null);
    const [editCommentText, setEditCommentText] = useState('');
    const [deletingCommentId, setDeletingCommentId] = useState(null); // graceful delete confirm
    const commentInputRef = useRef(null); // auto-focus on open
    // GIF + Image attachment state for comments
    const [showCommentGifPicker, setShowCommentGifPicker] = useState(false);
    const [commentMediaUrl, setCommentMediaUrl] = useState(null);
    const [commentMediaType, setCommentMediaType] = useState(null); // 'gif' | 'image'
    const [uploadingCommentImage, setUploadingCommentImage] = useState(false);
    const commentFileInputRef = useRef(null);
    // Phase 3: See More, lightbox, double-tap, comment scroll
    const [expanded, setExpanded] = useState(false);
    const [lightboxUrl, setLightboxUrl] = useState(null);
    const [lightboxImages, setLightboxImages] = useState([]);
    const [lightboxIndex, setLightboxIndex] = useState(0);
    const [doubleTapHeart, setDoubleTapHeart] = useState(false);
    const [isReporting, setIsReporting] = useState(false);
    const [submittingComment, setSubmittingComment] = useState(false);
    const [collapsedThreads, setCollapsedThreads] = useState({});
    const lastTapRef = useRef(0);
    const commentEndRef = useRef(null);
    const lightboxTouchRef = useRef({ startX: 0, startY: 0 });

    // A cached card intentionally carries no personalized interaction truth.
    // When the live, JWT-scoped response arrives, synchronize the local
    // controls so a prior account or stale tab cannot invert an action.
    useEffect(() => {
      setLiked(Boolean(post.isLiked));
      setBookmarked(Boolean(post.isBookmarked));
      setReactions(Array.isArray(post.reactions) ? post.reactions : []);
    }, [post.id, post.isLiked, post.isBookmarked, post.reactions]);

    // Haptic feedback utility (mobile vibration)
    const haptic = (ms = 10) => {
      try {
        navigator?.vibrate?.(ms);
      } catch (e) {
        console.warn('[App] Handled exception:', e);
      }
    };
    const showCommentsRef = useRef(false);
    const commentsRef = useRef([]);
    const typingDebounceRef = useRef(null);

    // Format large counts as "99+"
    const fmtCount = (n) => (n > 99 ? '99+' : n);

    // Lightbox: Escape key to close + Arrow keys to navigate
    useEffect(() => {
      if (!lightboxUrl) return;
      const handler = (e) => {
        if (e.key === 'Escape') {
          setLightboxUrl(null);
          setLightboxImages([]);
        }
        if (e.key === 'ArrowRight' && lightboxImages.length > 1) {
          const next = (lightboxIndex + 1) % lightboxImages.length;
          setLightboxIndex(next);
          setLightboxUrl(lightboxImages[next]);
        }
        if (e.key === 'ArrowLeft' && lightboxImages.length > 1) {
          const prev = (lightboxIndex - 1 + lightboxImages.length) % lightboxImages.length;
          setLightboxIndex(prev);
          setLightboxUrl(lightboxImages[prev]);
        }
      };
      window.addEventListener('keydown', handler);
      return () => window.removeEventListener('keydown', handler);
    }, [lightboxUrl, lightboxImages, lightboxIndex]);

    // Auto-scroll to newest comment when comments change
    useEffect(() => {
      if (showComments && comments.length > 0) {
        commentEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }
    }, [comments.length, showComments]);

    // Keep refs in sync with state for real-time callbacks
    useEffect(() => {
      showCommentsRef.current = showComments;
    }, [showComments]);
    useEffect(() => {
      commentsRef.current = comments;
    }, [comments]);

    // 📡 Real-time sync for Likes & Comments (Broadcast from WebSocket)
    useEffect(() => {
      if (!post.id) return;
      const cleanupLike = eventBus.on('SOCIAL_LIKE_UPDATE', (payload) => {
        if (payload?.postId === post.id) {
          setLikeCount((prev) => Math.max(0, prev + payload.delta));
        }
      });
      const cleanupComment = eventBus.on('SOCIAL_COMMENT_UPDATE', (payload) => {
        if (payload?.postId === post.id) {
          if (payload.removed) {
            setCommentCount((prev) => Math.max(0, prev - 1));
            return; // No injection needed for deletions
          }
          setCommentCount((prev) => prev + 1);
          // If comments are visible, inject the new comment in real-time
          if (showCommentsRef.current && payload.commentId) {
            const alreadyHave = commentsRef.current.some((c) => c.id === payload.commentId);
            if (!alreadyHave) {
              // Fetch author profile for the new comment
              (async () => {
                try {
                  const { data: author } = await supabase
                    .from('profiles')
                    .select('id, username, avatar_url')
                    .eq('id', payload.authorId)
                    .maybeSingle();
                  setComments((prev) => {
                    if (prev.some((c) => c.id === payload.commentId)) return prev;
                    return [
                      ...prev,
                      {
                        id: payload.commentId,
                        text: payload.content || '',
                        authorId: payload.authorId,
                        parentId: payload.parentId || null,
                        authorName: author?.display_name || author?.username || 'Player',
                        authorAvatar: author?.avatar_url || null,
                        authorUsername: author?.username || null,
                        time: 'Just now',
                        likeCount: 0,
                        isLikedByMe: false,
                        mediaUrl: payload.mediaUrl || null,
                        mediaType: payload.mediaType || null,
                      },
                    ];
                  });
                } catch (e) {
                  console.warn('[Social] Real-time comment inject failed:', e.message);
                }
              })();
            }
          }
        }
      });
      const cleanupTyping = eventBus.on('SOCIAL_TYPING_UPDATE', (payload) => {
        if (payload?.postId === post.id) {
          setTypists((prev) => {
            const next = { ...prev };
            if (payload.isTyping) {
              next[payload.userId] = { name: payload.name, avatar: payload.avatar, ts: Date.now() };
            } else {
              delete next[payload.userId];
            }
            return next;
          });
        }
      });

      // Auto-clear stale typists after 10s fallback
      const typeInterval = setInterval(() => {
        setTypists((prev) => {
          const now = Date.now();
          let changed = false;
          const next = { ...prev };
          for (const uid in next) {
            if (now - next[uid].ts > 10000) {
              delete next[uid];
              changed = true;
            }
          }
          return changed ? next : prev;
        });
      }, 5000);

      return () => {
        if (cleanupLike) cleanupLike();
        if (cleanupComment) cleanupComment();
        if (cleanupTyping) cleanupTyping();
        clearInterval(typeInterval);
        if (typingDebounceRef.current) clearTimeout(typingDebounceRef.current);
      };
    }, [post.id]);

    const handleBookmark = async () => {
      if (!currentUserId) return;
      const newBookmarked = !bookmarked;
      setBookmarked(newBookmarked);
      haptic(newBookmarked ? 15 : 5);
      try {
        if (newBookmarked) {
          // social_interactions has no UNIQUE constraint, so upsert fails.
          // Delete-then-insert pattern: idempotent without needing a DB migration.
          const { error: err_social_interactions_1yi55 } = await supabase
            .from('social_interactions')
            .delete()
            .eq('post_id', post.id)
            .eq('user_id', currentUserId)
            .eq('interaction_type', 'bookmark');
          if (err_social_interactions_1yi55) console.warn('[Supabase] Silent mutation failed in social_interactions:', err_social_interactions_1yi55.message);
          const { error } = await supabase
            .from('social_interactions')
            .insert({ post_id: post.id, user_id: currentUserId, interaction_type: 'bookmark' });
          if (error) throw error;
          toast.success('Post saved');
        } else {
          const { error } = await supabase
            .from('social_interactions')
            .delete()
            .eq('post_id', post.id)
            .eq('user_id', currentUserId)
            .eq('interaction_type', 'bookmark');
          if (error) throw error;
          toast.success('Removed from saved');
        }
      } catch (e) {
        console.warn('Bookmark error:', e);
        setBookmarked(!newBookmarked);
        toast.error('Could not save post');
      }
    };

    const likeDebounceRef = useRef(false);
    const handleLike = async (reactionType) => {
      // Debounce: prevent rapid-fire like clicks
      if (likeDebounceRef.current) return;
      likeDebounceRef.current = true;
      setTimeout(() => {
        likeDebounceRef.current = false;
      }, 300);
      haptic(reactionType ? 12 : 5);

      // 3 cases: (1) new like, (2) unlike, (3) change reaction on existing like
      const isUnlike = !reactionType;
      const isChangeReaction = liked && !isUnlike; // already liked, picking a new reaction
      const newLiked = !isUnlike;
      const prevLiked = liked;
      const prevLikeCount = likeCount;
      const prevReactions = [...reactions];

      if (isChangeReaction) {
        // Just swap the reaction type, no count change
        setReactions((prev) => {
          const updated = [...prev];
          if (updated.length > 0) updated[updated.length - 1] = reactionType;
          else updated.push(reactionType);
          return updated;
        });
      } else if (newLiked) {
        setLiked(true);
        setLikeCount((prev) => prev + 1);
        setReactions((prev) => [...prev, reactionType]);
      } else {
        setLiked(false);
        setLikeCount((prev) => Math.max(0, prev - 1));
        const idx = reactions.findIndex((r) => r);
        if (idx > -1) {
          const updated = [...reactions];
          updated.splice(idx, 1);
          setReactions(updated);
        }
      }
      try {
        await onLike(post.id, reactionType || null);
      } catch (e) {
        // Revert optimistic UI to pre-click snapshot on any DB/network failure
        setLiked(prevLiked);
        setLikeCount(prevLikeCount);
        setReactions(prevReactions);
        toast.error('Could not save reaction, please try again');
        console.warn('[PostCard] handleLike error (reverted):', e?.message || e);
      }
    };

    const loadComments = async (offset = 0) => {
      // Only skip when paginating forward AND we already have those pages
      // On offset=0 (re-open), always re-fetch to avoid stale data
      setLoadingComments(true);
      try {
        // Step 1: Fetch comments and embedded likes
        const COMMENT_PAGE_SIZE = 50;
        const { data: commentsData, error: commentsError } = await supabase
          .from('social_comments')
          .select(
            'id, content, created_at, author_id, parent_id, media_url, media_type, social_comment_likes(id, user_id)'
          )
          .eq('post_id', post.id)
          .order('created_at', { ascending: true })
          .range(offset, offset + COMMENT_PAGE_SIZE - 1);

        if (commentsError) {
          console.warn('[Comments] Error fetching comments:', commentsError);
          setLoadingComments(false);
          return;
        }

        if (!commentsData || commentsData.length === 0) {
          if (offset === 0) setComments([]);
          setHasMoreComments(false);
          setLoadingComments(false);
          return;
        }

        // Track if there might be more comments
        setHasMoreComments(commentsData.length === COMMENT_PAGE_SIZE);

        // Step 2: Fetch author profiles for all comments
        const authorIds = [...new Set(commentsData.map((c) => c.author_id).filter(Boolean))];
        let profilesMap = {};

        if (authorIds.length > 0) {
          const { data: profilesData } = await supabase
            .from('profiles')
            .select('id, username, avatar_url')
            // in-list: bounded by one comment page (COMMENT_PAGE_SIZE, 50)
            .in('id', authorIds);

          if (profilesData) {
            profilesData.forEach((p) => {
              profilesMap[p.id] = p;
            });
          }
        }

        // Step 3: Combine comments with author profiles and likes
        const newComments = commentsData.map((c) => {
          const author = profilesMap[c.author_id] || {};
          const likes = c.social_comment_likes || [];
          return {
            id: c.id,
            text: c.content,
            authorId: c.author_id,
            parentId: c.parent_id || null,
            authorName: author.display_name || author.username || 'Player',
            authorAvatar: author.avatar_url || null,
            authorUsername: author.username || null,
            time: timeAgo(c.created_at),
            likeCount: likes.length,
            isLikedByMe: likes.some((like) => like.user_id === currentUserId),
            mediaUrl: c.media_url || null,
            mediaType: c.media_type || null,
          };
        });
        setComments((prev) => (offset === 0 ? newComments : [...prev, ...newComments]));
        // Rows actually fetched from the server. `comments.length` is NOT this
        // number - it also counts optimistic entries, realtime-injected ones and
        // replies - so paging on it skipped or re-fetched rows.
        fetchedCommentCountRef.current = offset === 0 ? newComments.length : offset + newComments.length;
      } catch (e) {
        console.warn('[Comments] Error loading comments:', e);
      }
      setLoadingComments(false);
    };

    const loadMoreComments = () => {
      loadComments(fetchedCommentCountRef.current);
    };

    // Phase 3: Double-tap to like handler
    const handleDoubleTap = useCallback(() => {
      const now = Date.now();
      if (now - lastTapRef.current < 300) {
        // Double tap detected — trigger like + heart animation + haptic
        if (!liked) handleLike('like');
        setDoubleTapHeart(true);
        haptic(20);
        setTimeout(() => setDoubleTapHeart(false), 800);
      }
      lastTapRef.current = now;
    }, [liked, handleLike]);

    const handleToggleComments = () => {
      setShowComments(!showComments);
      if (!showComments) {
        loadComments();
        // Auto-focus comment input after opening
        setTimeout(() => commentInputRef.current?.focus(), 200);
      }
    };

    const handleLikeComment = async (commentId, isCurrentlyLiked) => {
      if (!currentUserId) return;

      // Optimistic update
      setComments((prev) =>
        prev.map((c) => {
          if (c.id === commentId) {
            return {
              ...c,
              isLikedByMe: !isCurrentlyLiked,
              likeCount: isCurrentlyLiked ? Math.max(0, c.likeCount - 1) : c.likeCount + 1,
            };
          }
          return c;
        })
      );

      try {
        if (!isCurrentlyLiked) {
          const { error } = await supabase.from('social_comment_likes').insert({
            comment_id: commentId,
            user_id: currentUserId,
          });
          if (error) throw error;
        } else {
          const { error } = await supabase
            .from('social_comment_likes')
            .delete()
            .eq('comment_id', commentId)
            .eq('user_id', currentUserId);
          if (error) throw error;
        }
      } catch (e) {
        console.warn('[Comments] Error liking comment:', e);
        // Revert optimistic update on failure
        setComments((prev) =>
          prev.map((c) => {
            if (c.id === commentId) {
              return {
                ...c,
                isLikedByMe: isCurrentlyLiked,
                likeCount: isCurrentlyLiked ? c.likeCount + 1 : Math.max(0, c.likeCount - 1),
              };
            }
            return c;
          })
        );
      }
    };

    // Typing indicator animation component
    const TypingDot = ({ delay }) => (
      <span
        style={{
          display: 'inline-block',
          width: 6,
          height: 6,
          borderRadius: '50%',
          background: C.textSec,
          margin: '0 2px',
          animation: `sp-bounce 1.4s infinite ease-in-out both`,
          animationDelay: delay,
        }}
      ></span>
    );

    const handleSubmitComment = async () => {
      if ((!newComment.trim() && !commentMediaUrl) || !currentUserId || submittingComment) return;
      setSubmittingComment(true);

      // Stop typing indicator immediately on submit
      if (typingDebounceRef.current) clearTimeout(typingDebounceRef.current);
      try {
        getTypingChannel()
          .send({
            type: 'broadcast',
            event: 'typing',
            payload: {
              post_id: post.id,
              user_id: currentUserId,
              name: currentUserName,
              avatar_url: currentUserAvatar,
              isTyping: false,
            },
          })
          .catch((e) => console.warn('[App] Handled promise rejection:', e?.message || e));
      } catch (e) {
        console.warn('[App] Handled exception:', e);
      }

      // Capture values and clear input immediately for snappy UX
      const commentText = newComment.trim();
      const parentInfo = replyingTo;
      const mediaUrl = commentMediaUrl;
      const mediaType = commentMediaType;
      setNewComment('');
      setReplyingTo(null);
      setCommentMediaUrl(null);
      setCommentMediaType(null);
      setShowCommentGifPicker(false);

      // Optimistic insert: show comment instantly with a temporary ID
      const tempId = `temp-${Date.now()}`;
      const optimisticComment = {
        id: tempId,
        text: commentText,
        parentId: parentInfo?.id || null,
        authorName: currentUserName || 'You',
        authorId: currentUserId,
        authorAvatar: currentUserAvatar,
        time: 'Just now',
        likeCount: 0,
        isLikedByMe: false,
        mediaUrl: mediaUrl || null,
        mediaType: mediaType || null,
      };
      setComments((prev) => [...prev, optimisticComment]);
      setCommentCount((prev) => prev + 1);
      if (onComment) onComment(post.id);

      try {
        const payload = { post_id: post.id, author_id: currentUserId, content: commentText || '' };
        if (parentInfo) payload.parent_id = parentInfo.id;
        if (mediaUrl) {
          payload.media_url = mediaUrl;
          payload.media_type = mediaType;
        }

        const { data, error } = await supabase
          .from('social_comments')
          .insert(payload)
          .select('id, content, created_at, parent_id')
          .maybeSingle();
        if (!error && data) {
          // Replace optimistic entry with real server data
          setComments((prev) =>
            prev.map((c) =>
              c.id === tempId
                ? {
                    ...c,
                    id: data.id,
                    parentId: data.parent_id || null,
                  }
                : c
            )
          );

          // Emit EventBus for cross-component comment count updates
          busEmit.socialCommentAdded(post.id, currentUserId);

          // Secondary operations: notifications (isolated — failure must NOT affect comment UX)
          try {
            // Trigger reply notification
            if (parentInfo && parentInfo.authorId !== currentUserId) {
              const { error: err_notifications_h99dp } = await supabase.from('notifications').insert({
                user_id: parentInfo.authorId,
                type: 'reply',
                message: `replied to your comment`,
                data: { actor_id: currentUserId, reference_id: post.id },
              });
              if (err_notifications_h99dp) console.warn('[Supabase] Silent mutation failed in notifications:', err_notifications_h99dp.message);
            }

            // Phase 28 Fix: Trigger mention notifications
            const mentions = commentText.match(/@([\w.]+)/g);
            if (mentions && mentions.length > 0) {
              // Deduplicated and capped: a comment pasting hundreds of
              // @handles must not build a URL past the gateway limit.
              const usernames = [...new Set(mentions.map((m) => m.slice(1)))].slice(0, 50);
              const { data: mentionedUsers } = await supabase
                .from('profiles')
                .select('id, username')
                // in-list: bounded to 50 deduplicated handles above
                .in('username', usernames);
              if (mentionedUsers && mentionedUsers.length > 0) {
                // Filter out self-mentions — don't notify yourself
                const notifications = mentionedUsers
                  .filter((u) => u.id !== currentUserId)
                  .map((u) => ({
                    user_id: u.id,
                    type: 'mention',
                    message: `mentioned you in a comment`,
                    data: { actor_id: currentUserId, reference_id: post.id },
                  }));
                if (notifications.length > 0) {
                  const { error: err_notifications_fvbj9 } = await supabase.from('notifications').insert(notifications);
                  if (err_notifications_fvbj9) console.warn('[Supabase] Silent mutation failed in notifications:', err_notifications_fvbj9.message);
                }
              }
            }
          } catch (notifErr) {
            console.warn('[App] Handled exception:', notifErr?.message || notifErr);
          }
        } else {
          // DB insert returned error — rollback optimistic entry
          setComments((prev) => prev.filter((c) => c.id !== tempId));
          setCommentCount((prev) => Math.max(0, prev - 1));
          console.warn('[Social] Comment insert error:', error);
        }
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }
      setSubmittingComment(false);
    };

    // Phase 8.1: the text of a video post is its caption and renders under the
    // media grid; every other post keeps its text above the media. One element
    // definition serves both positions (PokerCardText and the mention split
    // are unchanged).
    const postBody = editing ? (
      <div
        style={{
          padding: '0 12px 12px',
          transition: 'opacity 0.2s ease',
          animationName: 'sp-fade-in',
          animationDuration: '0.2s',
        }}
      >
        {post.isClubPagePost && (
          <div
            style={{
              fontSize: 11,
              color: '#1877F2',
              marginBottom: 6,
              fontWeight: 600,
              display: 'flex',
              alignItems: 'center',
              gap: 4,
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: '#1877F2',
                display: 'inline-block',
              }}
            />
            Editing As {post.author?.name || 'Club Page'} - Club Branding Preserved
          </div>
        )}
        <textarea
          value={editContent}
          onChange={(e) => setEditContent(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setEditing(false);
          }}
          autoFocus
          style={{
            width: '100%',
            minHeight: 60,
            padding: 8,
            borderRadius: 8,
            border: `1px solid ${C.border}`,
            background: C.bg,
            color: C.text,
            fontSize: 15,
            fontFamily: 'inherit',
            resize: 'vertical',
            outline: 'none',
            boxSizing: 'border-box',
          }}
        />
        {mayEditCover && (
          <label style={{ display: 'block', marginTop: 8 }}>
            Upload Custom Video Cover
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              disabled={savingEdit}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (!file) return;
                if (!isVideoCoverFile(file)) {
                  toast.error('Choose A JPEG, PNG Or WebP Cover Up To 10 MB.');
                  event.target.value = '';
                  return;
                }
                setEditCoverFile(file);
              }}
            />
          </label>
        )}
        <div style={{ display: 'flex', gap: 8, marginTop: 6, justifyContent: 'flex-end' }}>
          <button
            disabled={savingEdit}
            onClick={() => setEditing(false)}
            style={{
              padding: '6px 16px',
              borderRadius: 20,
              border: `1px solid ${C.border}`,
              background: 'transparent',
              color: C.textSec,
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: 500,
            }}
          >
            Cancel
          </button>
          <button
            onClick={async () => {
              if (savingEdit) return;
              const content = normalizePokerPostContent(editContent.trim());
              if (!content && !editCoverFile) return;
              setSavingEdit(true);
              try {
                const patch = {};
                if (!editCoverFile || editContent !== displayContent) patch.content = content;
                if (editCoverFile) {
                  const thumbnailUrl = await uploadVideoCover(editCoverFile, currentUserId);
                  if (!thumbnailUrl) throw new Error('Cover Upload Failed');
                  patch.thumbnail_url = thumbnailUrl;
                }
                if (Object.keys(patch).length > 0) {
                  const write = supabase.from('social_posts').update(patch)
                    .eq('id', post.id).eq('author_id', currentUserId);
                  if (patch.thumbnail_url) {
                    const { data, error } = await write.select('id, content, thumbnail_url').maybeSingle();
                    if (error) throw error;
                    if (data?.thumbnail_url !== patch.thumbnail_url) {
                      throw new Error('Post Update Was Not Confirmed');
                    }
                    setDisplayContent(data.content);
                    setCoverUrl(data.thumbnail_url);
                  } else {
                    const { error } = await write;
                    if (error) throw error;
                    setDisplayContent(content);
                  }
                  busEmit.dataMutated?.('social_posts');
                  broadcastSync('smarter_poker_social_sync', {
                    action: 'refresh_feed',
                    tabId: BROADCAST_TAB_ID,
                  });
                }
                setEditing(false);
                toast.success('Post updated');
              } catch (e) {
                toast.error('Could not update post');
                console.warn('[Social] Edit error:', e);
              } finally {
                setSavingEdit(false);
              }
            }}
            disabled={savingEdit || (!editContent.trim() && !editCoverFile)}
            style={{
              padding: '6px 16px',
              borderRadius: 20,
              border: 'none',
              background: C.blue,
              color: 'white',
              cursor: 'pointer',
              fontSize: 13,
              fontWeight: 600,
              opacity: editContent.trim() || editCoverFile ? 1 : 0.5,
            }}
          >
            Save
          </button>
        </div>
        <style>{`@keyframes sp-fade-in { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: translateY(0); } }`}</style>
      </div>
    ) : (
      displayContent && (
        <div
          className="no-capitalize post-content"
          data-preserve-case="true"
          data-post-content="true"
          data-user-content="true"
          style={{ padding: '0 12px 12px', color: C.text, fontSize: 15, lineHeight: 1.4, textTransform: 'none' }}
        >
          {(() => {
            // For link-type posts, strip URLs from displayed content (SmarterPoker-style)
            let displayText = displayContent;
            if (post.contentType === 'link' || post.contentType === 'video') {
              displayText = displayText
                .replace(/https?:\/\/[^\s]+/gi, '')
                .replace(/🔗\s*/g, '')
                .trim();
            }

            // If content is empty after stripping URL, don't render this block
            if (!displayText) return null;

            // See More: truncate at 300 chars unless expanded
            const TRUNCATE_LENGTH = 300;
            const truncated = truncatePokerText(displayText, TRUNCATE_LENGTH);
            const needsTruncation = truncated.truncated && !expanded;
            const visibleText = needsTruncation ? `${truncated.text}...` : displayText;

            // Two things have to be true here at once, so this stays a local
            // split rather than a call to renderMentions(): the non-mention
            // parts must keep going through PokerCardText, and the mention
            // parts must actually navigate. They rendered as blue
            // cursor:pointer text with NO onClick, so @mentions in posts
            // looked clickable and did nothing - they work in comments only.
            // The regex is now /(@[\w.]+)/ to match renderMentions; the old
            // /(@\w+)/ split usernames containing a dot differently in posts
            // than in comments.
            const rendered = visibleText.split(/(@[\w.]+)/g).map((part, i) =>
              part.startsWith('@') ? (
                <a
                  key={i}
                  href={`/hub/user/${part.slice(1)}`}
                  style={{ color: C.blue, fontWeight: 600, textDecoration: 'none' }}
                  onClick={(e) => {
                    e.preventDefault();
                    router.push(`/hub/user/${part.slice(1)}`);
                  }}
                >
                  {part}
                </a>
              ) : (
                <PokerCardText key={i} text={part} />
              )
            );
            return (
              <>
                {rendered}
                {needsTruncation && (
                  <span
                    role="button"
                    tabIndex={0}
                    onKeyDown={spKeyActivate}
                    onClick={() => setExpanded(true)}
                    style={{
                      color: C.textSec,
                      cursor: 'pointer',
                      fontWeight: 600,
                      marginLeft: 4,
                    }}
                  >
                    See More
                  </span>
                )}
              </>
            );
          })()}
        </div>
      )
    );

    const clubSlugOrId = post.clubPage?.slug || post.clubPage?.id || post.metadata?.source_page_id || null;
    const authorHref = clubSlugOrId
      ? `/hub/social-pages/${clubSlugOrId}`
      : `/hub/user/${post.author?.username || 'player'}`;
    const clubLiveSummary = post.clubPage?.live_summary || null;
    const hasClubLiveActivity = Boolean(
      clubSlugOrId &&
      clubLiveSummary &&
      (clubLiveSummary.tables_running > 0 || clubLiveSummary.total_waiting > 0 || clubLiveSummary.room_open)
    );

    return (
      <div
        className="no-capitalize"
        data-preserve-case="true"
        data-post-card="true"
        data-post-id={post.id}
        data-user-content="true"
        style={{
          background: C.card,
          boxShadow: '0 1px 2px rgba(0,0,0,0.1)',
          marginBottom: 2,
          overflow: 'hidden',
          textTransform: 'none',
        }}
      >
        <div style={{ padding: 12, display: 'flex', alignItems: 'center', gap: 10 }}>
          <Link prefetch={false}
            href={authorHref}
            style={{ textDecoration: 'none', position: 'relative', display: 'inline-block' }}
          >
            <Avatar src={post.author?.avatar} name={post.author?.name} size={40} />
            {!clubSlugOrId && (
              <>
                {authorOnline && (
                  <span
                    style={{
                      position: 'absolute',
                      bottom: 0,
                      right: 0,
                      width: 12,
                      height: 12,
                      background: '#31a24c',
                      border: '2px solid white',
                      borderRadius: '50%',
                    }}
                  />
                )}
              </>
            )}
          </Link>
          <div style={{ flex: 1 }}>
            <Link prefetch={false}
              href={authorHref}
              className="no-capitalize"
              data-preserve-case="true"
              style={{ fontWeight: 600, color: C.text, textDecoration: 'none', textTransform: 'none' }}
            >
              {post.author?.name || 'Player'}
            </Link>
            <div style={{ fontSize: 12, color: C.textSec }}>
              {post.timeAgo}
              {post.visibility !== 'private' ? ' · 🌐' : ' · 🔒'}
              {post.viewCount > 0
                ? ` · ${post.viewCount > 999 ? (post.viewCount / 1000).toFixed(1) + 'k' : post.viewCount} view${post.viewCount !== 1 ? 's' : ''}`
                : ''}
            </div>
          </div>
          {(post.authorId === currentUserId || post.isGodMode) && (
            <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
              {post.authorId !== currentUserId && post.isGodMode && (
                <span
                  style={{
                    fontSize: 10,
                    background: '#FFD700',
                    color: '#000',
                    padding: '2px 6px',
                    borderRadius: 4,
                    fontWeight: 600,
                  }}
                >
                  {' '}
                  GOD
                </span>
              )}
              {post.authorId === currentUserId && !editing && (
                <button
                  onClick={() => {
                    setEditing(true);
                    setEditContent(displayContent || '');
                    setEditCoverFile(null);
                  }}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: C.textSec,
                    fontSize: 14,
                  }}
                  title="Edit post"
                >
                  ✎
                </button>
              )}
              <button
                onClick={() => onDelete(post.id)}
                aria-label="Delete post"
                title="Delete post"
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color: C.textSec,
                  fontSize: 16,
                }}
              >🗑</button>
            </div>
          )}
          {post.authorId !== currentUserId && currentUserId && (
            <>
              <button
                onClick={async () => {
                  if (isReporting) return;
                  setIsReporting(true);
                  try {
                    const { error: err_social_interactions_wwcu4 } = await supabase
                      .from('social_interactions')
                      .delete()
                      .eq('post_id', post.id)
                      .eq('user_id', currentUserId)
                      .eq('interaction_type', 'report');
                    if (err_social_interactions_wwcu4) console.warn('[Supabase] Silent mutation failed in social_interactions:', err_social_interactions_wwcu4.message);
                    const { error } = await supabase.from('social_interactions').insert({
                      post_id: post.id,
                      user_id: currentUserId,
                      interaction_type: 'report',
                    });
                    if (error) throw error;
                    toast.success('Post reported. We will review it shortly.');
                  } catch (e) {
                    console.warn('[Social] Report failed:', e.message || e);
                    toast.error('Could not report post');
                  }
                  setIsReporting(false);
                }}
                disabled={isReporting}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: isReporting ? 'wait' : 'pointer',
                  color: C.textSec,
                  fontSize: 12,
                  opacity: isReporting ? 0.3 : 0.6,
                }}
                title="Report this post"
              >
                {isReporting ? '...' : '⚠'}
              </button>
              {onBlock && (
                <button
                  onClick={() => onBlock(post.authorId, post.author?.name)}
                  style={{
                    background: 'none',
                    border: 'none',
                    cursor: 'pointer',
                    color: C.textSec,
                    fontSize: 11,
                    opacity: 0.5,
                  }}
                  title="Hide posts from this user"
                >
                  🚫
                </button>
              )}
            </>
          )}
        </div>
        {hasClubLiveActivity && (
          <div
            style={{
              margin: '0 12px 10px',
              padding: '8px 12px',
              borderRadius: 10,
              background: '#0F172A',
              border: '1px solid #334155',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: 8,
              color: '#F8FAFC',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12, fontWeight: 700 }}>
              <span
                style={{
                  width: 8,
                  height: 8,
                  borderRadius: '50%',
                  background: '#22C55E',
                  boxShadow: '0 0 6px rgba(34, 197, 94, 0.8)',
                  display: 'inline-block',
                }}
              />
              <span style={{ color: '#34D399' }}>
                {clubLiveSummary.tables_running || 0} Table{(clubLiveSummary.tables_running || 0) === 1 ? '' : 's'} Running
              </span>
              <span style={{ color: '#CBD5E1' }}>· {clubLiveSummary.total_seated || 0} Seated</span>
              <span style={{ color: '#22D3EE' }}>· {clubLiveSummary.total_waiting || 0} Waiting</span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
              <Link
                prefetch={false}
                href={`/hub/social-pages/${clubSlugOrId}?tab=games`}
                style={{
                  padding: '4px 10px',
                  borderRadius: 6,
                  border: '1px solid #475569',
                  background: '#1E293B',
                  color: '#E2E8F0',
                  fontSize: 11,
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                Live Look
              </Link>
              <button
                type="button"
                onClick={() => onOpenClubWaitlist?.(post.clubPage)}
                style={{
                  padding: '4px 10px',
                  borderRadius: 6,
                  border: 'none',
                  background: '#1877F2',
                  color: '#FFFFFF',
                  fontSize: 11,
                  fontWeight: 700,
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                Join List
              </button>
            </div>
          </div>
        )}
        {/* The author's words always precede their media in DOM and visual order. */}
        {postBody}
        {/* Phase 7: a puzzle post carries its options in metadata.puzzle. The
            board is already drawn by the text body above through PokerCardText;
            the card adds the choices, the clock and, after the reveal, the
            answer. See src/components/social/PuzzleAnswerCard.jsx. */}
        {post.metadata?.puzzle && (
          <PuzzleAnswerCard
            puzzle={post.metadata.puzzle}
            postId={post.id}
            authorId={post.authorId}
            viewerId={currentUserId}
          />
        )}
        {/* 📍 Check-in venue badge — shown on posts with "Checked in at" content */}
        {post.content &&
          /^Checked in at /i.test(post.content) &&
          (() => {
            const checkIn = stripPokerCardMarkup(post.content);
            const match = checkIn.match(/^Checked in at (.+?)(?:\s*[--]\s*(.+))?$/i);
            const venueName =
              match?.[1] ||
              checkIn
                .replace(/^Checked in at /i, '')
                .split('-')[0]
                .trim();
            const locationText = match?.[2]?.trim() || '';
            return (
              <div
                style={{
                  margin: '0 12px 10px',
                  padding: '12px 14px',
                  borderRadius: 10,
                  background: 'linear-gradient(135deg, #E7F3FF 0%, #F0F7FF 100%)',
                  border: '1px solid #B8D4F0',
                  display: 'flex',
                  alignItems: 'center',
                  gap: 10,
                }}
              >
                <div
                  style={{
                    width: 36,
                    height: 36,
                    borderRadius: 8,
                    background: 'linear-gradient(135deg, #e74c3c, #c0392b)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    flexShrink: 0,
                  }}
                >
                  <svg
                    width="16"
                    height="16"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="white"
                    strokeWidth="2"
                  >
                    <path d="M21 10c0 7-9 13-9 13s-9-6-9-13a9 9 0 0118 0z" />
                    <circle cx="12" cy="10" r="3" />
                  </svg>
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 13, fontWeight: 700, color: '#1877F2' }}>{venueName}</div>
                  {locationText && (
                    <div style={{ fontSize: 11, color: '#65676B', marginTop: 1 }}>
                      {locationText}
                    </div>
                  )}
                </div>
              </div>
            );
          })()}
        {/* Media Grid - supports up to 10 images/videos.
                Live-type posts always render their card even with empty media_urls (thumbnail may be missing). */}
        {(post.mediaUrls?.length > 0 ||
          post.contentType === 'live' ||
          post.contentType?.startsWith('live_session')) && (
          <div style={{ padding: (post.mediaUrls?.length ?? 0) > 1 ? '0 2px 2px' : 0 }}>
            {/* Double-tap to like + heart animation overlay */}
            <div
              data-sp-skip-a11y="decorative overlay: double-tap to like, not a control" onClick={handleDoubleTap} style={{ position: 'relative', cursor: 'pointer' }}>
              {doubleTapHeart && (
                <div
                  style={{
                    position: 'absolute',
                    top: '50%',
                    left: '50%',
                    transform: 'translate(-50%, -50%)',
                    zIndex: 5,
                    fontSize: 64,
                    pointerEvents: 'none',
                    animation: 'sp-heart-pop 0.8s ease forwards',
                  }}
                >
                  ❤️
                </div>
              )}
              <style>{`@keyframes sp-heart-pop { 0% { opacity: 1; transform: translate(-50%, -50%) scale(0.5); } 40% { opacity: 1; transform: translate(-50%, -50%) scale(1.2); } 100% { opacity: 0; transform: translate(-50%, -50%) scale(1.4); } }`}</style>
              {(post.mediaUrls?.length ?? 0) <= 1 ? (
                // Single media or no-media live card - full width
                post.contentType === 'live' ? (
                  // BUG-FIX-LIVE-2 (per Dan: "VIDEO IS NOT PLAYING ON THE
                  // SOCIAL FEED, ITS STILL JUST A STATIC IMAGE INSTEAD OF
                  // THE LIVE VIDEO FOR USERS TO CLICK AND WATCH"):
                  // delegates to LiveStreamCard with `inlineAutoplay`
                  // so the LiveKit preview track mounts immediately
                  // (no hover required — hover doesn't fire on touch).
                  // The Watch Now overlay is preserved. Ended streams
                  // keep the static tile (no live track to subscribe).
                  (() => {
                    const isEnded = post.metadata?.ended === true;
                    const streamId = post.metadata?.stream_id;
                    const handleOpen = () => {
                      if (!streamId) return;
                      if (isEnded) {
                        toast.info('This stream has ended');
                        return;
                      }
                      router.push(`/hub/social-media?stream=${streamId}`);
                    };
                    if (isEnded || !streamId) {
                      return (
                        <div
                          role="button"
                          tabIndex={0}
                          onKeyDown={spKeyActivate}
                          onClick={handleOpen}
                          style={{
                            position: 'relative',
                            cursor: 'default',
                            background: '#000',
                            borderRadius: 8,
                            overflow: 'hidden',
                            aspectRatio: '16/9',
                          }}
                        >
                          {post.mediaUrls?.[0] && (
                            <img
                              src={post.mediaUrls[0]}
                              alt=""
                              style={{
                                width: '100%',
                                height: '100%',
                                objectFit: 'cover',
                                opacity: 0.4,
                              }}
                              onError={(e) => {
                                e.target.style.display = 'none';
                              }}
                            />
                          )}
                          <div
                            style={{
                              position: 'absolute',
                              top: 12,
                              left: 12,
                              background: '#65676B',
                              color: 'white',
                              padding: '4px 12px',
                              borderRadius: 6,
                              fontSize: 13,
                              fontWeight: 800,
                              letterSpacing: 1,
                              display: 'flex',
                              alignItems: 'center',
                              gap: 6,
                            }}
                          >
                            <span
                              style={{
                                width: 8,
                                height: 8,
                                borderRadius: '50%',
                                background: 'white',
                                display: 'inline-block',
                              }}
                            />
                            STREAM ENDED
                          </div>
                        </div>
                      );
                    }
                    return (
                      <div style={{ position: 'relative' }}>
                        <LiveStreamCard
                          stream={{
                            id: streamId,
                            thumbnail_url:
                              post.thumbnail_url ||
                              post.thumbnailUrl ||
                              post.mediaUrls?.[0] ||
                              null, // Bug26/27: prefer thumbnail_url over first media frame
                            title: post.content || '',
                          }}
                          inlineAutoplay
                          onClick={handleOpen}
                        />
                        <div
                          style={{
                            position: 'absolute',
                            top: 12,
                            left: 12,
                            background: '#FF0000',
                            color: 'white',
                            padding: '4px 12px',
                            borderRadius: 6,
                            fontSize: 13,
                            fontWeight: 800,
                            letterSpacing: 1,
                            animation: 'sp-live-pulse 1.5s ease-in-out infinite',
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            pointerEvents: 'none',
                          }}
                        >
                          <span
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: '50%',
                              background: 'white',
                              display: 'inline-block',
                            }}
                          />
                          LIVE NOW
                        </div>
                        <div
                          style={{
                            position: 'absolute',
                            bottom: 0,
                            left: 0,
                            right: 0,
                            background: 'linear-gradient(transparent, rgba(0,0,0,0.85))',
                            padding: '32px 16px 16px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            pointerEvents: 'none',
                          }}
                        >
                          <div
                            style={{
                              background: C.blue,
                              color: 'white',
                              padding: '10px 28px',
                              borderRadius: 24,
                              fontSize: 15,
                              fontWeight: 700,
                              boxShadow: '0 4px 12px rgba(24,119,242,0.4)',
                            }}
                          >
                            Watch Now
                          </div>
                        </div>
                        <style>{`@keyframes sp-live-pulse { 0%, 100% { box-shadow: 0 0 8px rgba(255,0,0,0.4); } 50% { box-shadow: 0 0 20px rgba(255,0,0,0.8); } }`}</style>
                      </div>
                    );
                  })()
                ) : post.contentType?.startsWith('live_session') ? (
                  // LIVE SESSION ("I'm at the table")
                  (() => {
                    const isEnded = post.contentType === 'live_session_ended';
                    return (
                      <div
                        style={{
                          background: 'linear-gradient(135deg, #182848, #4b6cb7)',
                          padding: '24px 20px',
                          color: 'white',
                          borderRadius: 8,
                          margin: '8px 12px 16px',
                          position: 'relative',
                          overflow: 'hidden',
                          boxShadow: '0 4px 12px rgba(0,0,0,0.15)',
                        }}
                      >
                        {/* Glowing orb effect */}
                        {!isEnded && (
                          <div
                            style={{
                              position: 'absolute',
                              top: -20,
                              right: -20,
                              width: 100,
                              height: 100,
                              background:
                                'radial-gradient(circle, rgba(0,255,136,0.2) 0%, rgba(0,0,0,0) 70%)',
                              borderRadius: '50%',
                            }}
                          />
                        )}

                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            marginBottom: 12,
                          }}
                        >
                          <div
                            style={{
                              width: 10,
                              height: 10,
                              borderRadius: '50%',
                              background: isEnded ? '#65676B' : '#00E676',
                              boxShadow: isEnded ? 'none' : '0 0 10px #00E676',
                              animation: isEnded ? 'none' : 'sp-pulse-green 2s infinite',
                            }}
                          />
                          <div
                            style={{
                              fontSize: 12,
                              fontWeight: 700,
                              letterSpacing: 1,
                              color: isEnded ? '#B0B3B8' : '#00E676',
                            }}
                          >
                            {isEnded ? 'SESSION ENDED' : 'AT THE TABLE NOW'}
                          </div>
                        </div>

                        <div
                          style={{
                            fontSize: 24,
                            fontWeight: 800,
                            marginBottom: 4,
                            textShadow: '0 2px 4px rgba(0,0,0,0.3)',
                          }}
                        >
                          {post.metadata?.venue_name || 'Live Poker'}
                        </div>
                        <div
                          style={{
                            fontSize: 15,
                            color: 'rgba(255,255,255,0.85)',
                            marginBottom: 16,
                          }}
                        >
                          {post.metadata?.game_type || 'NLH'} • {post.metadata?.stakes || '$1/$2'}
                        </div>

                        {post.metadata?.current_profit !== undefined &&
                          post.metadata?.current_profit !== 0 && (
                            <div
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 6,
                                background: 'rgba(0,0,0,0.3)',
                                padding: '6px 12px',
                                borderRadius: 20,
                                fontSize: 14,
                                fontWeight: 600,
                                color: post.metadata.current_profit > 0 ? '#00E676' : '#FF5252',
                              }}
                            >
                              <span>
                                Session {post.metadata.current_profit > 0 ? 'Win' : 'Loss'}:
                              </span>
                              <span>
                                {post.metadata.current_profit > 0 ? '+' : '-'}$
                                {Math.abs(post.metadata.current_profit)}
                              </span>
                            </div>
                          )}

                        {post.metadata?.notes && (
                          <div
                            style={{
                              marginTop: 12,
                              fontSize: 14,
                              fontStyle: 'italic',
                              color: 'rgba(255,255,255,0.7)',
                              borderLeft: '3px solid rgba(255,255,255,0.2)',
                              paddingLeft: 12,
                            }}
                          >
                            "{post.metadata.notes}"
                          </div>
                        )}
                        <style>{`@keyframes sp-pulse-green { 0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(0, 230, 118, 0.7); } 70% { transform: scale(1); box-shadow: 0 0 0 6px rgba(0, 230, 118, 0); } 100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(0, 230, 118, 0); } }`}</style>
                      </div>
                    );
                  })()
                ) : post.contentType === 'video' ? (
                  // FEED-VIDEO-POSTER-2026-05-07 — supersedes the prior
                  // FEED-VIDEO-THUMBNAIL-FIX-2026-05-06 inline branch.
                  //
                  // The previous inline branch had two failure modes that
                  // both rendered as "black + play button":
                  //   1. <img background:#000 alt=""> hides image-load
                  //      failures (404 / CORS / slow CDN) as a black box
                  //      with no broken-image icon — user can't tell it
                  //      failed.
                  //   2. <video src + #t=0.001> fallback was supposed to
                  //      decode first frame, but iOS Safari refuses to
                  //      decode without playback → black <video>.
                  // VideoPostWrapper above always overlays a play button,
                  // so both modes look identical to the user.
                  //
                  // FeedVideoPoster wraps both branches with onError
                  // fallthrough + IntersectionObserver autoplay so the
                  // iOS first-frame trick actually works. See the source
                  // comment in SharedVideoComponents.jsx for the full
                  // root-cause writeup.
                  //
                  // Phase 8.1: native rows play muted in view with a corner
                  // Unmute control (FeedVideoPlayer); YouTube rows stay a poster
                  // that opens Reels. The poster falls back to the chosen cover
                  // frame when the thumbnail write was skipped.
                  <VideoPostWrapper
                    url={post.mediaUrls[0]}
                    onValidVideoClick={() => router.push(`/hub/reels?id=${post.id}`)}
                  >
                    <FeedVideoPlayer
                      post={post}
                      posterUrl={coverUrl}
                    />
                  </VideoPostWrapper>
                ) : post.contentType === 'link' || post.contentType === 'article' ? (
                  // LINK/ARTICLE: Use centralized ArticleCard component
                  <ArticleCard
                    url={
                      post.link_url ||
                      (() => {
                        const match = post.content?.match(/https?:\/\/[^\s"'<>]+/);
                        return match ? match[0] : null;
                      })()
                    }
                    title={post.link_title}
                    description={post.link_description}
                    image={post.link_image || post.mediaUrls?.[0]}
                    siteName={post.link_site_name}
                    fallbackContent={post.content}
                    onClick={onOpenArticle}
                  />
                ) : (
                  <img
                    role="button"
                    tabIndex={0}
                    onKeyDown={spKeyActivate}
                    src={post.mediaUrls[0]}
                    loading="lazy"
                    alt=""
                    style={{
                      maxWidth: '100%',
                      display: 'block',
                      margin: '0 auto',
                      cursor: 'pointer',
                    }}
                    onClick={() => {
                      setLightboxImages(post.mediaUrls);
                      setLightboxIndex(0);
                      setLightboxUrl(post.mediaUrls[0]);
                    }}
                    onError={(e) => {
                      e.target.style.display = 'none';
                    }}
                  />
                )
              ) : post.mediaUrls.length === 2 ? (
                // 2 media - side by side
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
                  {post.mediaUrls.map((url, i) => (
                    <div key={i} style={{ aspectRatio: '1', overflow: 'hidden' }}>
                      {post.contentType === 'video' && i === 0 ? (
                        // FEED-VIDEO-POSTER-2026-05-07: same self-healing tile
                        // as the 1-up branch — see comment there and in
                        // SharedVideoComponents.jsx for root-cause details.
                        // Wrapper div has pointerEvents: none so the
                        // IntersectionObserver autoplay <video> doesn't
                        // capture taps meant for the parent.
                        <div
                          role="button"
                          tabIndex={0}
                          onKeyDown={spKeyActivate}
                          style={{
                            width: '100%',
                            height: '100%',
                            cursor: 'pointer',
                            position: 'relative',
                            background: '#000',
                          }}
                          onClick={() => router.push(`/hub/reels?id=${post.id}`)}
                        >
                          <div style={{ width: '100%', height: '100%' }}>
                            <FeedVideoPlayer
                              post={post}
                              posterUrl={coverUrl}
                            />
                          </div>
                          <div
                            style={{
                              position: 'absolute',
                              inset: 0,
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                            }}
                          >
                            <div
                              style={{
                                width: 40,
                                height: 40,
                                borderRadius: '50%',
                                background: 'rgba(0,0,0,0.6)',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                              }}
                            >
                              <svg width="16" height="16" viewBox="0 0 24 24" fill="white">
                                <polygon points="5,3 19,12 5,21" />
                              </svg>
                            </div>
                          </div>
                        </div>
                      ) : (
                        <img
                          role="button"
                          tabIndex={0}
                          onKeyDown={spKeyActivate}
                          src={url}
                          loading="lazy"
                          alt=""
                          style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                            cursor: 'pointer',
                          }}
                          onClick={() => {
                            setLightboxImages(post.mediaUrls);
                            setLightboxIndex(post.mediaUrls.indexOf(url));
                            setLightboxUrl(url);
                          }}
                          onError={(e) => {
                            e.target.style.display = 'none';
                          }}
                        />
                      )}
                    </div>
                  ))}
                </div>
              ) : post.mediaUrls.length === 3 ? (
                // 3 media - 1 large + 2 small
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 2 }}>
                  <div style={{ aspectRatio: '1', overflow: 'hidden' }}>
                    <img
                      role="button"
                      tabIndex={0}
                      onKeyDown={spKeyActivate}
                      src={post.mediaUrls[0]}
                      loading="lazy"
                      alt=""
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover',
                        cursor: 'pointer',
                      }}
                      onClick={() => {
                        setLightboxImages(post.mediaUrls);
                        setLightboxIndex(0);
                        setLightboxUrl(post.mediaUrls[0]);
                      }}
                      onError={(e) => {
                        e.target.style.display = 'none';
                      }}
                    />
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {post.mediaUrls.slice(1).map((url, i) => (
                      <div key={i} style={{ flex: 1, overflow: 'hidden' }}>
                        <img
                          role="button"
                          tabIndex={0}
                          onKeyDown={spKeyActivate}
                          src={url}
                          loading="lazy"
                          alt=""
                          style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                            cursor: 'pointer',
                          }}
                          onClick={() => {
                            setLightboxImages(post.mediaUrls);
                            setLightboxIndex(post.mediaUrls.indexOf(url));
                            setLightboxUrl(url);
                          }}
                          onError={(e) => {
                            e.target.style.display = 'none';
                          }}
                        />
                      </div>
                    ))}
                  </div>
                </div>
              ) : post.mediaUrls.length === 4 ? (
                // 4 media - 2x2 grid
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 2 }}>
                  {post.mediaUrls.map((url, i) => (
                    <div key={i} style={{ aspectRatio: '1', overflow: 'hidden' }}>
                      <img
                        role="button"
                        tabIndex={0}
                        onKeyDown={spKeyActivate}
                        src={url}
                        loading="lazy"
                        alt=""
                        style={{
                          width: '100%',
                          height: '100%',
                          objectFit: 'cover',
                          cursor: 'pointer',
                        }}
                        onClick={() => {
                          setLightboxImages(post.mediaUrls);
                          setLightboxIndex(post.mediaUrls.indexOf(url));
                          setLightboxUrl(url);
                        }}
                        onError={(e) => {
                          e.target.style.display = 'none';
                        }}
                      />
                    </div>
                  ))}
                </div>
              ) : (
                // 5+ media - 2 large + rest in row with +N overlay
                <div>
                  <div
                    style={{
                      display: 'grid',
                      gridTemplateColumns: '1fr 1fr',
                      gap: 2,
                      marginBottom: 2,
                    }}
                  >
                    {post.mediaUrls.slice(0, 2).map((url, i) => (
                      <div key={i} style={{ aspectRatio: '1', overflow: 'hidden' }}>
                        <img
                          role="button"
                          tabIndex={0}
                          onKeyDown={spKeyActivate}
                          src={url}
                          loading="lazy"
                          alt=""
                          style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                            cursor: 'pointer',
                          }}
                          onClick={() => {
                            setLightboxImages(post.mediaUrls);
                            setLightboxIndex(post.mediaUrls.indexOf(url));
                            setLightboxUrl(url);
                          }}
                          onError={(e) => {
                            e.target.style.display = 'none';
                          }}
                        />
                      </div>
                    ))}
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 2 }}>
                    {post.mediaUrls.slice(2, 5).map((url, i) => (
                      <div
                        key={i}
                        style={{ aspectRatio: '1', overflow: 'hidden', position: 'relative' }}
                      >
                        <img
                          role="button"
                          tabIndex={0}
                          onKeyDown={spKeyActivate}
                          src={url}
                          loading="lazy"
                          alt=""
                          style={{
                            width: '100%',
                            height: '100%',
                            objectFit: 'cover',
                            cursor: 'pointer',
                          }}
                          onClick={() => {
                            setLightboxImages(post.mediaUrls);
                            setLightboxIndex(post.mediaUrls.indexOf(url));
                            setLightboxUrl(url);
                          }}
                          onError={(e) => {
                            e.target.style.display = 'none';
                          }}
                        />
                        {i === 2 && post.mediaUrls.length > 5 && (
                          <div
                            style={{
                              position: 'absolute',
                              inset: 0,
                              background: 'rgba(0,0,0,0.6)',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              color: 'white',
                              fontSize: 24,
                              fontWeight: 600,
                            }}
                          >
                            +{post.mediaUrls.length - 5}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
        {/* Link preview for posts with link_url but no media_urls. Shared Reel
            wrappers must reopen their canonical Reel rather than the sharing
            post ID or the article proxy. */}
        {(!post.mediaUrls || post.mediaUrls.length === 0) && post.link_url &&
          (() => {
            const sharedReelPath = sharedReelPathForPost(post);
            if (!sharedReelPath) {
              return (
                <ArticleCard
                  url={post.link_url}
                  title={post.link_title}
                  description={post.link_description}
                  image={post.link_image}
                  siteName={post.link_site_name}
                  fallbackContent={post.content}
                  onClick={onOpenArticle}
                />
              );
            }

            const sourceName =
              post.metadata?.shared_reel_channel_name || post.link_site_name || 'Smarter.Poker Reels';
            return (
              <button
                type="button"
                onClick={() => router.push(sharedReelPath)}
                aria-label={`Open Shared Reel From ${sourceName}`}
                style={{
                  display: 'block',
                  width: 'calc(100% - 24px)',
                  margin: '4px 12px 12px',
                  padding: 0,
                  overflow: 'hidden',
                  borderRadius: 8,
                  border: '1px solid #dadde1',
                  background: '#fff',
                  color: '#050505',
                  textAlign: 'left',
                  cursor: 'pointer',
                  fontFamily: 'inherit',
                }}
              >
                <span style={{ display: 'block', padding: '12px 16px', minWidth: 0 }}>
                  <span
                    style={{
                      display: 'block',
                      marginBottom: 4,
                      color: '#65676b',
                      fontSize: 11,
                      fontWeight: 600,
                      letterSpacing: '0.04em',
                      textTransform: 'uppercase',
                    }}
                  >
                    {sourceName} · Shared Reel
                  </span>
                  <span
                    style={{
                      display: '-webkit-box',
                      overflow: 'hidden',
                      WebkitBoxOrient: 'vertical',
                      WebkitLineClamp: 2,
                      color: '#050505',
                      fontSize: 15,
                      fontWeight: 600,
                      lineHeight: 1.3,
                    }}
                  >
                    {post.link_title || 'Watch This Reel On Smarter.Poker'}
                  </span>
                  {post.link_description ? (
                    <span style={{ display: 'block', marginTop: 5, color: '#65676b', fontSize: 13, lineHeight: 1.35 }}>
                      {post.link_description}
                    </span>
                  ) : null}
                </span>
                {post.link_image ? (
                  <span style={{ display: 'block', overflow: 'hidden', background: '#f0f2f5' }}>
                    <img
                      src={post.link_image}
                      alt=""
                      loading="lazy"
                      style={{ display: 'block', width: '100%', maxHeight: 260, objectFit: 'cover' }}
                      onError={(event) => {
                        event.currentTarget.style.display = 'none';
                      }}
                    />
                  </span>
                ) : null}
              </button>
            );
          })()}
        <div
          style={{
            padding: '8px 12px',
            display: 'flex',
            justifyContent: 'space-between',
            color: C.textSec,
            fontSize: 13,
          }}
        >
          <span>
            {likeCount > 0 &&
              (() => {
                // Phase 24 Actual Breakdown: Aggregate true reactions and show top 3
                if (reactions.length === 0) return `👍 ${likeCount}`;

                const counts = {};
                reactions.forEach((r) => {
                  counts[r] = (counts[r] || 0) + 1;
                });

                // Sort descending by count
                const sortedReactions = Object.entries(counts || {}).sort((a, b) => b[1] - a[1]);

                const emojiMap = {
                  like: '👍',
                  love: '❤️',
                  haha: '😂',
                  wow: '😮',
                  sad: '😢',
                  angry: '😡',
                  fire: '🔥', // legacy — kept for backwards compat
                };

                // Get up to 3 icons
                const icons = sortedReactions
                  .slice(0, 3)
                  .map((r) => emojiMap[r[0]] || '👍')
                  .join('');
                return `${icons} ${fmtCount(likeCount)}`;
              })()}
          </span>
          <span style={{ cursor: 'pointer', display: 'flex', gap: 12 }}>
            {commentCount > 0 && (
              <span
                role="button"
                tabIndex={0}
                onKeyDown={spKeyActivate}
                onClick={handleToggleComments}
              >{`${fmtCount(commentCount)} ${commentCount === 1 ? 'comment' : 'comments'}`}</span>
            )}
            {shareCount > 0 && (
              <span>{`${fmtCount(shareCount)} ${shareCount === 1 ? 'share' : 'shares'}`}</span>
            )}
          </span>
        </div>
        {/* Action buttons row — overflow:visible so reaction picker escapes card border-radius clip */}
        <div style={{ borderTop: `1px solid ${C.border}`, display: 'flex', overflow: 'visible' }}>
          <div style={{ flex: 1, position: 'relative' }}>
            <button
              onClick={() => {
                if (!liked) {
                  handleLike('like');
                } else {
                  handleLike(null);
                }
              }}
              onMouseEnter={() => setShowReactionPicker(true)}
              onMouseLeave={() => setShowReactionPicker(false)}
              style={{
                width: '100%',
                padding: 10,
                border: 'none',
                background: 'transparent',
                cursor: 'pointer',
                color: liked ? C.blue : C.textSec,
                fontWeight: 500,
                fontSize: 13,
              }}
              aria-label={liked ? 'Unlike this post' : 'Like this post'}
            >
              {liked ? '👍 Liked' : '👍 Like'}
            </button>
            {showReactionPicker && (
              <style>{`@keyframes reactionFadeUp { from { opacity: 0; transform: translateY(4px); } to { opacity: 1; transform: translateY(0); } }`}</style>
            )}
            {showReactionPicker && (
              <div
                onMouseEnter={() => setShowReactionPicker(true)}
                onMouseLeave={() => setShowReactionPicker(false)}
                style={{
                  position: 'absolute',
                  bottom: 'calc(100% + 4px)',
                  left: 0, // anchor to left edge of Like button — no viewport clip
                  whiteSpace: 'nowrap', // never wrap onto second line
                  background: C.card,
                  borderRadius: 24,
                  padding: '6px 10px',
                  boxShadow: '0 4px 20px rgba(0,0,0,0.18)',
                  display: 'flex',
                  gap: 2,
                  zIndex: 9999,
                  border: `1px solid ${C.border}`,
                  animation: 'reactionFadeUp 0.15s ease',
                }}
              >
                {[
                  ['like', '👍'],
                  ['love', '❤️'],
                  ['haha', '😂'],
                  ['wow', '😮'],
                  ['sad', '😢'],
                  ['angry', '😡'],
                ].map(([type, emoji]) => (
                  <button
                    key={type}
                    onClick={(e) => {
                      e.stopPropagation();
                      handleLike(type);
                      setShowReactionPicker(false);
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: 24,
                      padding: '4px 6px',
                      borderRadius: 8,
                      transition: 'transform 0.15s',
                      lineHeight: 1,
                    }}
                    onMouseEnter={(e) => (e.currentTarget.style.transform = 'scale(1.35)')}
                    onMouseLeave={(e) => (e.currentTarget.style.transform = 'scale(1)')}
                    title={type.charAt(0).toUpperCase() + type.slice(1)}
                  >
                    {emoji}
                  </button>
                ))}
              </div>
            )}
          </div>
          <button
            onClick={handleToggleComments}
            aria-label="Toggle comments"
            style={{
              flex: 1,
              padding: 10,
              border: 'none',
              background: 'transparent',
              cursor: 'pointer',
              color: showComments ? C.blue : C.textSec,
              fontWeight: 500,
              fontSize: 13,
            }}
          >
            {' '}
            Comment
          </button>
          <button
            onClick={() => {
              if (onShare)
                onShare({ ...post, shareCount }, () => {
                  setShareCount((s) => s + 1);
                  setHasShared(true);
                });
            }}
            style={{
              flex: 1,
              padding: 10,
              border: 'none',
              background: 'transparent',
              cursor: 'pointer',
              color: hasShared ? C.blue : C.textSec,
              fontWeight: 500,
              fontSize: 13,
            }}
            aria-label="Share this post"
          >
            ↗️ {hasShared ? 'Shared' : 'Share'}
          </button>
          <button
            onClick={handleBookmark}
            style={{
              flex: 1,
              padding: 10,
              border: 'none',
              background: 'transparent',
              cursor: 'pointer',
              color: bookmarked ? '#FFB800' : C.textSec,
              fontWeight: 500,
              fontSize: 13,
            }}
            aria-label={bookmarked ? 'Remove from saved' : 'Save this post'}
          >
            {bookmarked ? '🔖 ' : ''}Save
          </button>
        </div>

        {/* Display Animated Typing Indicators (Phase 11) */}
        {Object.values(typists || {}).length > 0 && (
          <div
            style={{
              display: 'flex',
              gap: 8,
              marginTop: 12,
              padding: '0 12px',
              alignItems: 'center',
            }}
          >
            <div style={{ display: 'flex', position: 'relative', width: 24, height: 24 }}>
              {Object.values(typists || {})
                .slice(0, 3)
                .map((t, i) => (
                  <img
                    key={i}
                    src={t.avatar || '/default-avatar.png'}
                    alt="typing"
                    style={{
                      width: 24,
                      height: 24,
                      borderRadius: '50%',
                      objectFit: 'cover',
                      border: '2px solid white',
                      position: 'absolute',
                      left: i * 12,
                      zIndex: 3 - i,
                    }}
                  />
                ))}
            </div>
            <div
              style={{
                background: C.bg,
                borderRadius: 16,
                padding: '8px 12px',
                fontSize: 12,
                color: C.textSec,
                display: 'flex',
                alignItems: 'center',
                gap: 6,
                marginLeft:
                  Object.values(typists || {}).length > 2
                    ? 30
                    : (Object.values(typists || {}).length - 1) * 12,
              }}
            >
              <span>{(Object.values(typists || {})[0]?.name || 'Someone').split(' ')[0]} Is Typing</span>
              <div style={{ display: 'flex' }}>
                <TypingDot delay="-0.32s" />
                <TypingDot delay="-0.16s" />
                <TypingDot delay="0s" />
              </div>
              <style>{`@keyframes sp-bounce { 0%, 80%, 100% { transform: scale(0); } 40% { transform: scale(1); } }`}</style>
            </div>
          </div>
        )}

        {showComments && (
          <div style={{ borderTop: `1px solid ${C.border}`, padding: 12 }}>
            {loadingComments && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, padding: '4px 0' }}>
                {[1, 2, 3].map((i) => (
                  <div key={i} style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                    <div
                      style={{
                        width: 28,
                        height: 28,
                        borderRadius: '50%',
                        background: C.border,
                        animation: 'sp-shimmer 1.5s infinite',
                      }}
                    />
                    <div style={{ flex: 1 }}>
                      <div
                        style={{
                          width: `${60 + i * 10}%`,
                          height: 12,
                          borderRadius: 6,
                          background: C.border,
                          marginBottom: 6,
                          animation: 'sp-shimmer 1.5s infinite',
                        }}
                      />
                      <div
                        style={{
                          width: `${30 + i * 5}%`,
                          height: 10,
                          borderRadius: 5,
                          background: C.border,
                          animation: 'sp-shimmer 1.5s infinite',
                        }}
                      />
                    </div>
                  </div>
                ))}
                <style>{`@keyframes sp-shimmer { 0%, 100% { opacity: 1; } 50% { opacity: 0.4; } }`}</style>
              </div>
            )}

            {/* Separate top level comments and replies */}
            {(() => {
              const topLevel = comments.filter((c) => !c.parentId);
              const replies = comments.filter((c) => c.parentId);
              const topLevelIds = new Set(topLevel.map((c) => c.id));
              // Recover orphaned replies (where parent was deleted)
              const orphanedReplies = replies.filter((r) => !topLevelIds.has(r.parentId));
              topLevel.push(...orphanedReplies);
              const validReplies = replies.filter((r) => topLevelIds.has(r.parentId));

              const renderCommentBlock = (c, isReply = false) => {
                const isEditingComment = editingCommentId === c.id;
                return (
                  <div
                    key={c.id}
                    style={{
                      display: 'flex',
                      gap: 8,
                      marginBottom: isReply ? 8 : 12,
                      marginTop: isReply ? 8 : 0,
                    }}
                  >
                    <Avatar src={c.authorAvatar} name={c.authorName} size={isReply ? 24 : 28} />
                    <div style={{ flex: 1 }}>
                      {isEditingComment ? (
                        <div style={{ background: C.bg, borderRadius: 12, padding: '6px 10px' }}>
                          <textarea
                            value={editCommentText}
                            onChange={(e) => setEditCommentText(e.target.value)}
                            maxLength={2000}
                            style={{
                              width: '100%',
                              border: `1px solid ${C.border}`,
                              borderRadius: 8,
                              padding: '6px 10px',
                              fontSize: 14,
                              outline: 'none',
                              resize: 'vertical',
                              minHeight: 40,
                              fontFamily: 'inherit',
                              boxSizing: 'border-box',
                            }}
                          />
                          {c.mediaUrl && (
                            <div style={{ marginTop: 6 }}>
                              <img
                                src={c.mediaUrl}
                                alt={c.mediaType === 'gif' ? 'GIF' : 'Image'}
                                style={{
                                  maxWidth: 120,
                                  maxHeight: 80,
                                  borderRadius: 6,
                                  opacity: 0.7,
                                }}
                                loading="lazy"
                              />
                              <div style={{ fontSize: 10, color: C.textSec, marginTop: 2 }}>
                                {c.mediaType === 'gif' ? 'GIF attached' : 'Image attached'}
                              </div>
                            </div>
                          )}
                          <div
                            style={{
                              display: 'flex',
                              gap: 8,
                              marginTop: 6,
                              justifyContent: 'flex-end',
                            }}
                          >
                            <button
                              onClick={() => setEditingCommentId(null)}
                              style={{
                                padding: '4px 12px',
                                borderRadius: 20,
                                border: `1px solid ${C.border}`,
                                background: 'transparent',
                                color: C.textSec,
                                cursor: 'pointer',
                                fontSize: 12,
                                fontWeight: 500,
                              }}
                            >
                              Cancel
                            </button>
                            <button
                              onClick={async () => {
                                if (!editCommentText.trim() && !c.mediaUrl) return;
                                const { error } = await supabase
                                  .from('social_comments')
                                  .update({ content: editCommentText.trim() })
                                  .eq('id', c.id)
                                  .eq('author_id', currentUserId);
                                if (!error) {
                                  setComments((prev) =>
                                    prev.map((cm) =>
                                      cm.id === c.id ? { ...cm, text: editCommentText.trim() } : cm
                                    )
                                  );
                                  setEditingCommentId(null);
                                } else {
                                  toast.error('Could not update comment');
                                }
                              }}
                              disabled={!editCommentText.trim() && !c.mediaUrl}
                              style={{
                                padding: '4px 12px',
                                borderRadius: 20,
                                border: 'none',
                                background: C.blue,
                                color: 'white',
                                cursor: 'pointer',
                                fontSize: 12,
                                fontWeight: 600,
                                opacity: editCommentText.trim() || c.mediaUrl ? 1 : 0.5,
                              }}
                            >
                              Save
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div
                          className="no-capitalize comment-content"
                          data-preserve-case="true"
                          data-comment-content="true"
                          data-user-content="true"
                          style={{
                            background: C.bg,
                            borderRadius: 12,
                            padding: '6px 10px',
                            display: 'inline-block',
                            minWidth: '80%',
                            textTransform: 'none',
                          }}
                        >
                          <div
                            className="no-capitalize"
                            data-preserve-case="true"
                            style={{ fontWeight: 600, fontSize: 13, color: C.text, textTransform: 'none' }}
                          >
                            {c.authorName}
                          </div>
                          {c.text && (
                            <div
                              className="no-capitalize"
                              data-preserve-case="true"
                              data-user-content="true"
                              style={{ fontSize: 14, color: C.text, textTransform: 'none' }}
                            >
                              {renderMentions(c.text)}
                            </div>
                          )}
                          {c.mediaUrl && (
                            <div
                              style={{
                                position: 'relative',
                                display: 'inline-block',
                                marginTop: c.text ? 6 : 0,
                              }}
                            >
                              <img
                                role="button"
                                tabIndex={0}
                                onKeyDown={spKeyActivate}
                                src={c.mediaUrl}
                                alt={c.mediaType === 'gif' ? 'GIF' : 'Image'}
                                style={{
                                  maxWidth: 220,
                                  maxHeight: 180,
                                  borderRadius: 8,
                                  display: 'block',
                                  cursor: 'pointer',
                                }}
                                onClick={() => {
                                  setLightboxImages([c.mediaUrl]);
                                  setLightboxIndex(0);
                                  setLightboxUrl(c.mediaUrl);
                                }}
                                loading="lazy"
                                onError={(e) => {
                                  e.target.style.display = 'none';
                                }}
                              />
                              {c.mediaType === 'gif' && (
                                <span
                                  style={{
                                    position: 'absolute',
                                    bottom: 6,
                                    left: 6,
                                    background: 'rgba(0,0,0,0.6)',
                                    color: 'white',
                                    fontSize: 9,
                                    fontWeight: 700,
                                    padding: '2px 5px',
                                    borderRadius: 4,
                                    letterSpacing: 0.5,
                                  }}
                                >
                                  GIF
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      )}
                      {/* Comment Meta row: Time, Like, Reply, Edit, Delete, Count */}
                      <div
                        style={{
                          display: 'flex',
                          gap: 12,
                          paddingLeft: 10,
                          marginTop: 4,
                          fontSize: 12,
                          color: C.textSec,
                          fontWeight: 600,
                        }}
                      >
                        <span>{c.time}</span>
                        <span
                          role="button"
                          tabIndex={0}
                          onKeyDown={spKeyActivate}
                          style={{ cursor: 'pointer', color: c.isLikedByMe ? C.blue : C.textSec }}
                          onClick={() => handleLikeComment(c.id, c.isLikedByMe)}
                        >
                          Like
                        </span>
                        <span
                          role="button"
                          tabIndex={0}
                          onKeyDown={spKeyActivate}
                          style={{ cursor: 'pointer', color: C.textSec }}
                          onClick={() =>
                            setReplyingTo({
                              id: isReply ? c.parentId : c.id,
                              name: c.authorName,
                              authorId: c.authorId,
                            })
                          }
                        >
                          Reply
                        </span>
                        {c.authorId === currentUserId && !isEditingComment && (
                          <>
                            <span
                              role="button"
                              tabIndex={0}
                              onKeyDown={spKeyActivate}
                              style={{ cursor: 'pointer', color: C.textSec }}
                              onClick={() => {
                                setEditingCommentId(c.id);
                                setEditCommentText(c.text || '');
                              }}
                            >
                              Edit
                            </span>
                            {deletingCommentId === c.id ? (
                              <span
                                style={{ display: 'inline-flex', gap: 6, alignItems: 'center' }}
                              >
                                <span style={{ fontSize: 11, color: C.textSec }}>Delete?</span>
                                <span
                                  role="button"
                                  tabIndex={0}
                                  onKeyDown={spKeyActivate}
                                  style={{ cursor: 'pointer', color: '#FA383E', fontWeight: 700 }}
                                  onClick={async () => {
                                    const { error } = await supabase
                                      .from('social_comments')
                                      .delete()
                                      .eq('id', c.id)
                                      .eq('author_id', currentUserId);
                                    if (!error) {
                                      setComments((prev) => prev.filter((cm) => cm.id !== c.id));
                                      setCommentCount((prev) => Math.max(0, prev - 1));
                                      eventBus.emit(
                                        'SOCIAL_COMMENT_UPDATE',
                                        { postId: post.id, removed: true },
                                        'CommentDelete'
                                      );
                                      try {
                                        await supabase.rpc('decrement_post_count', {
                                          p_post_id: post.id,
                                          p_field: 'comment_count',
                                        });
                                      } catch (e) {
                                        console.warn('[App] Handled exception:', e);
                                      }
                                    }
                                    setDeletingCommentId(null);
                                  }}
                                >
                                  Yes
                                </span>
                                <span
                                  role="button"
                                  tabIndex={0}
                                  onKeyDown={spKeyActivate}
                                  style={{ cursor: 'pointer', color: C.textSec }}
                                  onClick={() => setDeletingCommentId(null)}
                                >
                                  No
                                </span>
                              </span>
                            ) : (
                              <span
                                role="button"
                                tabIndex={0}
                                onKeyDown={spKeyActivate}
                                style={{ cursor: 'pointer', color: '#FA383E' }}
                                onClick={() => setDeletingCommentId(c.id)}
                              >
                                Delete
                              </span>
                            )}
                          </>
                        )}
                        {c.likeCount > 0 && (
                          <span style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                            👍 {c.likeCount}
                          </span>
                        )}
                      </div>

                      {/* Render its children if it's a top-level comment AND has replies */}
                      {(() => {
                        if (isReply) return null;
                        const childReplies = validReplies.filter((r) => r.parentId === c.id);
                        if (childReplies.length === 0) return null;
                        const isCollapsed = collapsedThreads[c.id];
                        return (
                          <div
                            style={{
                              marginLeft: 36,
                              borderLeft: `2px solid ${C.border}`,
                              paddingLeft: 8,
                              marginTop: 8,
                            }}
                          >
                            <button
                              onClick={() =>
                                setCollapsedThreads((prev) => ({ ...prev, [c.id]: !prev[c.id] }))
                              }
                              style={{
                                background: 'none',
                                border: 'none',
                                color: C.blue,
                                fontSize: 12,
                                cursor: 'pointer',
                                padding: '2px 0',
                                fontWeight: 600,
                                marginBottom: isCollapsed ? 0 : 4,
                              }}
                            >
                              {isCollapsed
                                ? `Show ${childReplies.length} ${childReplies.length === 1 ? 'reply' : 'replies'}`
                                : `Hide ${childReplies.length === 1 ? 'reply' : 'replies'}`}
                            </button>
                            {!isCollapsed && childReplies.map((r) => renderCommentBlock(r, true))}
                          </div>
                        );
                      })()}
                    </div>
                  </div>
                );
              };

              return topLevel.map((c) => renderCommentBlock(c, false));
            })()}

            {/* Load more comments button */}
            {hasMoreComments && !loadingComments && (
              <button
                onClick={loadMoreComments}
                style={{
                  width: '100%',
                  padding: '8px 12px',
                  background: 'none',
                  border: 'none',
                  color: C.blue,
                  fontWeight: 600,
                  fontSize: 13,
                  cursor: 'pointer',
                  marginTop: 4,
                }}
              >
                View More Comments
              </button>
            )}

            {replyingTo && (
              <div
                style={{
                  fontSize: 12,
                  color: C.textSec,
                  marginBottom: 4,
                  display: 'flex',
                  justifyContent: 'space-between',
                  padding: '0 40px',
                }}
              >
                <span>
                  Replying To <strong>{replyingTo.name}</strong>
                </span>
                <span
                  role="button"
                  tabIndex={0}
                  onKeyDown={spKeyActivate}
                  style={{ cursor: 'pointer', fontWeight: 600 }}
                  onClick={() => setReplyingTo(null)}
                >
                  Cancel
                </span>
              </div>
            )}
            <div ref={commentEndRef} />
            {/* GIF Picker for comments */}
            {showCommentGifPicker && (
              <div style={{ marginTop: 8, marginBottom: 4 }}>
                <GiphyPicker
                  compact
                  onSelect={(gifUrl) => {
                    setCommentMediaUrl(gifUrl);
                    setCommentMediaType('gif');
                    setShowCommentGifPicker(false);
                  }}
                  onClose={() => setShowCommentGifPicker(false)}
                />
              </div>
            )}

            {/* Media preview before submitting */}
            {commentMediaUrl && (
              <div style={{ marginTop: 8, position: 'relative', display: 'inline-block' }}>
                <img
                  src={commentMediaUrl}
                  alt={commentMediaType === 'gif' ? 'GIF' : 'Image'}
                  style={{
                    maxWidth: 180,
                    maxHeight: 140,
                    borderRadius: 10,
                    border: `1px solid ${C.border}`,
                    display: 'block',
                  }}
                />
                <button
                  onClick={() => {
                    setCommentMediaUrl(null);
                    setCommentMediaType(null);
                  }}
                  style={{
                    position: 'absolute',
                    top: 4,
                    right: 4,
                    width: 22,
                    height: 22,
                    borderRadius: '50%',
                    background: 'rgba(0,0,0,0.6)',
                    color: 'white',
                    border: 'none',
                    cursor: 'pointer',
                    fontSize: 13,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    lineHeight: 1,
                  }}
                  title="Remove"
                >
                  &times;
                </button>
              </div>
            )}

            {/* Hidden file input for image upload */}
            <input
              type="file"
              accept="image/*"
              ref={commentFileInputRef}
              style={{ display: 'none' }}
              onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file || !currentUserId) return;
                setUploadingCommentImage(true);
                try {
                  // Client-side compression for large images
                  let uploadFile = file;
                  if (file.size > 500 * 1024 && file.type !== 'image/gif') {
                    try {
                      const bitmap = await createImageBitmap(file);
                      const canvas = document.createElement('canvas');
                      const maxDim = 1200;
                      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height));
                      canvas.width = bitmap.width * scale;
                      canvas.height = bitmap.height * scale;
                      const ctx = canvas.getContext('2d');
                      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
                      const blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', 0.82));
                      uploadFile = new File([blob], file.name.replace(/\.[^.]+$/, '.jpg'), {
                        type: 'image/jpeg',
                      });
                    } catch {
                      uploadFile = file;
                    }
                  }
                  const formData = new FormData();
                  formData.append('image', uploadFile);
                  const token = getAccessToken();
                  const resp = await fetch('/api/social/upload-comment-image', {
                    method: 'POST',
                    headers: token ? { Authorization: `Bearer ${token}` } : {},
                    body: formData,
                  });
                  const result = await resp.json();
                  if (!resp.ok || !result.success) {
                    toast.error(result.error || 'Image upload failed');
                    console.warn('[Comment] Upload error:', result.error);
                    setUploadingCommentImage(false);
                    return;
                  }
                  setCommentMediaUrl(result.url);
                  setCommentMediaType('image');
                } catch (err) {
                  console.warn('[Comment] Upload exception:', err);
                  toast.error('Could not upload image');
                }
                setUploadingCommentImage(false);
                e.target.value = ''; // reset file input
              }}
            />

            <div style={{ display: 'flex', gap: 8, marginTop: 8, alignItems: 'flex-end' }}>
              <Avatar src={currentUserAvatar} name={currentUserName} size={28} />
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', gap: 0 }}>
                <textarea
                  value={newComment}
                  onChange={(e) => {
                    setNewComment(e.target.value);
                    // Auto-grow textarea
                    e.target.style.height = 'auto';
                    e.target.style.height = Math.min(e.target.scrollHeight, 120) + 'px';
                    // Broadcast typing indicator
                    if (typingDebounceRef.current) clearTimeout(typingDebounceRef.current);
                    try {
                      const ch = getTypingChannel();
                      ch.send({
                        type: 'broadcast',
                        event: 'typing',
                        payload: {
                          post_id: post.id,
                          user_id: currentUserId,
                          name: currentUserName,
                          avatar_url: currentUserAvatar,
                          isTyping: true,
                        },
                      }).catch((e) =>
                        console.warn('[App] Handled promise rejection:', e?.message || e)
                      );
                    } catch (e) {
                      console.warn('[App] Handled exception:', e);
                    }
                    typingDebounceRef.current = setTimeout(() => {
                      try {
                        getTypingChannel()
                          .send({
                            type: 'broadcast',
                            event: 'typing',
                            payload: {
                              post_id: post.id,
                              user_id: currentUserId,
                              name: currentUserName,
                              avatar_url: currentUserAvatar,
                              isTyping: false,
                            },
                          })
                          .catch((e) =>
                            console.warn('[App] Handled promise rejection:', e?.message || e)
                          );
                      } catch (e) {
                        console.warn('[App] Handled exception:', e);
                      }
                    }, 3000);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSubmitComment();
                    }
                    if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                      e.preventDefault();
                      handleSubmitComment();
                    }
                  }}
                  placeholder={replyingTo ? `Reply to ${replyingTo.name}...` : 'Write a comment...'}
                  style={{
                    flex: 1,
                    padding: '8px 14px',
                    borderRadius: 18,
                    border: 'none',
                    background: C.bg,
                    fontSize: 14,
                    outline: 'none',
                    fontFamily: 'inherit',
                    resize: 'none',
                    overflow: 'hidden',
                    minHeight: 36,
                    maxHeight: 120,
                    lineHeight: 1.4,
                    boxSizing: 'border-box',
                  }}
                  autoFocus={!!replyingTo}
                  ref={commentInputRef}
                  maxLength={2000}
                  rows={1}
                  aria-label="Write a comment"
                  onPaste={(e) => {
                    const items = e.clipboardData?.items;
                    if (!items) return;
                    for (const item of items) {
                      if (item.type.startsWith('image/')) {
                        e.preventDefault();
                        const file = item.getAsFile();
                        if (file && currentUserId) {
                          setUploadingCommentImage(true);
                          (async () => {
                            try {
                              let uploadFile = file;
                              if (file.size > 500 * 1024 && file.type !== 'image/gif') {
                                try {
                                  const bitmap = await createImageBitmap(file);
                                  const canvas = document.createElement('canvas');
                                  const maxDim = 1200;
                                  const scale = Math.min(
                                    1,
                                    maxDim / Math.max(bitmap.width, bitmap.height)
                                  );
                                  canvas.width = bitmap.width * scale;
                                  canvas.height = bitmap.height * scale;
                                  const ctx = canvas.getContext('2d');
                                  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
                                  const blob = await new Promise((r) =>
                                    canvas.toBlob(r, 'image/jpeg', 0.82)
                                  );
                                  uploadFile = new File([blob], 'pasted.jpg', {
                                    type: 'image/jpeg',
                                  });
                                } catch {
                                  uploadFile = file;
                                }
                              }
                              const formData = new FormData();
                              formData.append('image', uploadFile);
                              const token = getAccessToken();
                              const resp = await fetch('/api/social/upload-comment-image', {
                                method: 'POST',
                                headers: token ? { Authorization: `Bearer ${token}` } : {},
                                body: formData,
                              });
                              const result = await resp.json();
                              if (resp.ok && result.success) {
                                setCommentMediaUrl(result.url);
                                setCommentMediaType('image');
                              }
                            } catch (err) {
                              console.warn('[Comment] Paste upload error:', err);
                            }
                            setUploadingCommentImage(false);
                          })();
                        }
                        return;
                      }
                    }
                  }}
                />
                {/* GIF + Image toolbar row */}
                <div style={{ display: 'flex', gap: 6, paddingLeft: 14, paddingTop: 4 }}>
                  <button
                    onClick={() => setShowCommentGifPicker(!showCommentGifPicker)}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: showCommentGifPicker ? C.blue : C.textSec,
                      fontWeight: 700,
                      fontSize: 12,
                      padding: '2px 6px',
                      borderRadius: 4,
                      letterSpacing: 0.5,
                    }}
                    title="Add a GIF"
                  >
                    GIF
                  </button>
                  <button
                    onClick={() => commentFileInputRef.current?.click()}
                    disabled={uploadingCommentImage}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: uploadingCommentImage ? 'wait' : 'pointer',
                      color: C.textSec,
                      fontSize: 16,
                      padding: '0 4px',
                      opacity: uploadingCommentImage ? 0.5 : 1,
                    }}
                    title="Attach an image"
                  >
                    {uploadingCommentImage ? '...' : '📷'}
                  </button>
                </div>
              </div>
              {newComment.length > 1800 && (
                <span
                  style={{
                    fontSize: 11,
                    color: newComment.length >= 2000 ? '#FA383E' : C.textSec,
                    alignSelf: 'center',
                    whiteSpace: 'nowrap',
                  }}
                >
                  {2000 - newComment.length}
                </span>
              )}
              <button
                onClick={handleSubmitComment}
                disabled={(!newComment.trim() && !commentMediaUrl) || submittingComment}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  color:
                    (newComment.trim() || commentMediaUrl) && !submittingComment
                      ? C.blue
                      : C.textSec,
                  fontWeight: 600,
                  fontSize: 13,
                  opacity: submittingComment ? 0.5 : 1,
                  alignSelf: 'flex-end',
                  paddingBottom: 4,
                }}
              >
                {submittingComment ? '...' : 'Post'}
              </button>
            </div>
          </div>
        )}

        {/* Image Lightbox Modal */}
        {lightboxUrl && (
          <div
            data-sp-skip-a11y="backdrop: click to dismiss the lightbox, Escape is the keyboard path"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setLightboxUrl(null);
                setLightboxImages([]);
              }
            }}
            onTouchStart={(e) => {
              lightboxTouchRef.current = {
                startX: e.touches[0].clientX,
                startY: e.touches[0].clientY,
              };
            }}
            onTouchEnd={(e) => {
              const dx = e.changedTouches[0].clientX - lightboxTouchRef.current.startX;
              const dy = e.changedTouches[0].clientY - lightboxTouchRef.current.startY;
              if (Math.abs(dx) > 60 && Math.abs(dx) > Math.abs(dy) && lightboxImages.length > 1) {
                if (dx < 0) {
                  const next = (lightboxIndex + 1) % lightboxImages.length;
                  setLightboxIndex(next);
                  setLightboxUrl(lightboxImages[next]);
                } else {
                  const prev = (lightboxIndex - 1 + lightboxImages.length) % lightboxImages.length;
                  setLightboxIndex(prev);
                  setLightboxUrl(lightboxImages[prev]);
                }
              }
            }}
            style={{
              position: 'fixed',
              top: 0,
              left: 0,
              right: 0,
              bottom: 0,
              background: 'rgba(0,0,0,0.9)',
              zIndex: 9999,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'zoom-out',
            }}
          >
            {/* Close: below the status bar, 44x44 tap target (mobile phase 0b). */}
            <button
              onClick={() => {
                setLightboxUrl(null);
                setLightboxImages([]);
              }}
              aria-label="Close"
              className="sp-icon-btn sp-overlay-close"
              style={{ '--sp-btn-size': '44px',
                position: 'absolute',
                top: 'calc(env(safe-area-inset-top, 0px) + 12px)',
                right: 12,
                width: 44,
                height: 44,
                minWidth: 44,
                minHeight: 44,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: '50%',
                background: 'rgba(255,255,255,0.1)',
                border: 'none',
                color: 'white',
                fontSize: 32,
                lineHeight: 1,
                cursor: 'pointer',
                zIndex: 10000,
                touchAction: 'manipulation',
                WebkitTapHighlightColor: 'transparent',
              }}
            >
              ×
            </button>
            {lightboxImages.length > 1 && (
              <>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    const prev =
                      (lightboxIndex - 1 + lightboxImages.length) % lightboxImages.length;
                    setLightboxIndex(prev);
                    setLightboxUrl(lightboxImages[prev]);
                  }}
                  style={{
                    position: 'absolute',
                    left: 16,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'rgba(255,255,255,0.15)',
                    border: 'none',
                    color: 'white',
                    fontSize: 28,
                    cursor: 'pointer',
                    zIndex: 10000,
                    width: 44,
                    height: 44,
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    backdropFilter: 'blur(4px)',
                  }}
                >
                  ‹
                </button>
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    const next = (lightboxIndex + 1) % lightboxImages.length;
                    setLightboxIndex(next);
                    setLightboxUrl(lightboxImages[next]);
                  }}
                  style={{
                    position: 'absolute',
                    right: 16,
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'rgba(255,255,255,0.15)',
                    border: 'none',
                    color: 'white',
                    fontSize: 28,
                    cursor: 'pointer',
                    zIndex: 10000,
                    width: 44,
                    height: 44,
                    borderRadius: '50%',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    backdropFilter: 'blur(4px)',
                  }}
                >
                  ›
                </button>
              </>
            )}
            <img
              src={lightboxUrl}
              alt=""
              style={{
                maxWidth: '95vw',
                maxHeight: '85vh',
                objectFit: 'contain',
                borderRadius: 4,
                userSelect: 'none',
              }}
            />
            {lightboxImages.length > 1 && (
              <div
                style={{
                  position: 'absolute',
                  bottom: 24,
                  left: '50%',
                  transform: 'translateX(-50%)',
                  display: 'flex',
                  gap: 6,
                }}
              >
                {lightboxImages.map((_, i) => (
                  <div
                    key={i}
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      background: i === lightboxIndex ? 'white' : 'rgba(255,255,255,0.4)',
                      transition: 'background 0.2s',
                    }}
                  />
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    );
  },
  (prevProps, nextProps) => {
    // Custom comparator: only re-render if meaningful post data changed
    // Avoids re-rendering all posts when parent state (e.g. user typing) changes
    return (
      prevProps.post.id === nextProps.post.id &&
      prevProps.post.likeCount === nextProps.post.likeCount &&
      prevProps.post.commentCount === nextProps.post.commentCount &&
      prevProps.post.isLiked === nextProps.post.isLiked &&
      prevProps.post.isBookmarked === nextProps.post.isBookmarked &&
      prevProps.post.content === nextProps.post.content &&
      // 2026-08-15 audit: these fields are mutated by the realtime UPDATE
      // handler — omitting them made those updates invisible.
      prevProps.post.thumbnail_url === nextProps.post.thumbnail_url &&
      prevProps.post.mediaUrls === nextProps.post.mediaUrls &&
      prevProps.post.metadata === nextProps.post.metadata &&
      prevProps.post.shareCount === nextProps.post.shareCount &&
      prevProps.currentUserId === nextProps.currentUserId &&
      // These three change without currentUserId changing: a profile edit
      // re-sets `user` (name + avatar) and presence arrives async. Left out,
      // the comment composer's avatar and the author name stayed stale and
      // the online dot never appeared.
      prevProps.currentUserName === nextProps.currentUserName &&
      prevProps.currentUserAvatar === nextProps.currentUserAvatar &&
      prevProps.authorOnline === nextProps.authorOnline
    );
  }
);

// ===== CLUB PAGE CREATE MODAL =====
function ClubPageCreateModal({ C, commanderData, userId, onCreated, onClose }) {
  const [pageName, setPageName] = useState(commanderData?.venue_name || '');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState('poker_room');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  const categories = [
    { key: 'poker_room', label: 'Poker Room' },
    { key: 'casino', label: 'Casino' },
    { key: 'card_club', label: 'Card Club' },
    { key: 'charity', label: 'Charity Organization' },
    { key: 'league', label: 'League / Tour' },
    { key: 'other', label: 'Other' },
  ];

  const handleCreate = async () => {
    if (!pageName.trim()) {
      setError('Page name is required');
      return;
    }
    setCreating(true);
    setError('');
    try {
      const token = getAccessToken();
      const res = await fetch('/api/social/pages', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          name: pageName.trim(),
          page_type: 'club',
          description: description.trim(),
          category,
          owner_id: userId,
          linked_venue_id: commanderData?.venue_id ? String(commanderData.venue_id) : undefined,
          location_city: (() => {
            try {
              const v = JSON.parse(localStorage.getItem('commander_venue') || '{}');
              return v.city || v.location_city || '';
            } catch {
              return '';
            }
          })(),
          location_state: (() => {
            try {
              const v = JSON.parse(localStorage.getItem('commander_venue') || '{}');
              return v.state || v.location_state || '';
            } catch {
              return '';
            }
          })(),
          is_public: true,
          allow_member_posts: false,
        }),
      });
      if (!res.ok) throw new Error(`Request failed (${res.status})`);
      const json = await res.json();
      if (json.success && json.data) {
        onCreated(json.data);
      } else {
        setError(json.error || 'Failed to create page');
      }
    } catch (e) {
      setError('Network error. Please try again.');
    }
    setCreating(false);
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <div
        role="button"
        tabIndex={0}
        onKeyDown={spKeyActivate}
        onClick={onClose}
        style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.6)' }}
      />
      <div
        style={{
          position: 'relative',
          background: '#fff',
          borderRadius: 12,
          width: '90%',
          maxWidth: 480,
          padding: 24,
          boxShadow: '0 8px 32px rgba(0,0,0,0.3)',
        }}
      >
        <h2 style={{ margin: '0 0 4px', fontSize: 22, fontWeight: 800, color: C.text }}>
          Create Your Club Page
        </h2>
        <p style={{ margin: '0 0 20px', fontSize: 14, color: C.textSec }}>
          Set Up A Public Page For Your Venue On Smarter.Poker Social
        </p>

        <label
          style={{
            display: 'block',
            fontSize: 13,
            fontWeight: 600,
            color: C.text,
            marginBottom: 4,
          }}
        >
          Page Name
        </label>
        <input
          value={pageName}
          onChange={(e) => setPageName(e.target.value)}
          placeholder="Your Venue Name"
          style={{
            width: '100%',
            padding: '10px 14px',
            border: '1px solid #CCD0D5',
            borderRadius: 8,
            fontSize: 15,
            outline: 'none',
            marginBottom: 14,
            boxSizing: 'border-box',
            fontFamily: 'inherit',
            color: '#050505',
            background: '#fff',
          }}
        />

        <label
          style={{
            display: 'block',
            fontSize: 13,
            fontWeight: 600,
            color: C.text,
            marginBottom: 4,
          }}
        >
          Category
        </label>
        <select
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          style={{
            width: '100%',
            padding: '10px 14px',
            border: '1px solid #CCD0D5',
            borderRadius: 8,
            fontSize: 14,
            outline: 'none',
            marginBottom: 14,
            boxSizing: 'border-box',
            fontFamily: 'inherit',
            background: '#fff',
            color: '#050505',
          }}
        >
          {categories.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
            </option>
          ))}
        </select>

        <label
          style={{
            display: 'block',
            fontSize: 13,
            fontWeight: 600,
            color: C.text,
            marginBottom: 4,
          }}
        >
          Description
        </label>
        <textarea
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          placeholder="Tell People About Your Venue..."
          rows={3}
          style={{
            width: '100%',
            padding: '10px 14px',
            border: '1px solid #CCD0D5',
            borderRadius: 8,
            fontSize: 14,
            outline: 'none',
            resize: 'vertical',
            marginBottom: 14,
            boxSizing: 'border-box',
            fontFamily: 'inherit',
            color: '#050505',
            background: '#fff',
          }}
        />

        {error && <p style={{ color: C.red, fontSize: 13, margin: '0 0 10px' }}>{error}</p>}

        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          <button
            onClick={onClose}
            style={{
              padding: '10px 20px',
              borderRadius: 20,
              border: 'none',
              background: '#E4E6EB',
              color: C.text,
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
              fontFamily: 'inherit',
            }}
          >
            Cancel
          </button>
          <button
            onClick={handleCreate}
            disabled={creating || !pageName.trim()}
            style={{
              padding: '10px 24px',
              borderRadius: 20,
              border: 'none',
              background: C.blue,
              color: '#fff',
              fontSize: 14,
              fontWeight: 600,
              cursor: 'pointer',
              fontFamily: 'inherit',
              opacity: creating || !pageName.trim() ? 0.5 : 1,
            }}
          >
            {creating ? 'Creating...' : 'Create Page'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ===== CLUB PAGE DASHBOARD (Owner Management View) =====
const CATEGORY_LABELS = {
  poker_room: 'Poker Room',
  casino: 'Casino',
  card_club: 'Card Club',
  charity: 'Charity Organization',
  league: 'League / Tour',
  home_game: 'Home Game',
  other: 'Other',
};
function SocialMediaPage() {
  const router = useRouter();
  useTrainingBus('social-media');

  // Auto-prefetch profile data when posts scroll into view
  useFeedPrefetchObserver();

  // Zustand Global State (replaces UI-related useState)
  const sidebarOpen = useSocialStore((s) => s.sidebarOpen);
  const setSidebarOpen = useSocialStore((s) => s.setSidebarOpen);
  const [commandMenuOpen, setCommandMenuOpen] = useState(false);
  // Migration safety: older sessions can retain the pre-command-drawer
  // sidebar flag in the shared store. Clear it on entry so the Facebook-style
  // canonical command menu is the only global navigation surface.
  useEffect(() => {
    setSidebarOpen(false);
  }, [setSidebarOpen]);
  const showNotifications = useSocialStore((s) => s.showNotifications);
  const setShowNotifications = useSocialStore((s) => s.setShowNotifications);
  const [notifMuteMenuId, setNotifMuteMenuId] = useState(null);
  const [mutedNotifKeys, setMutedNotifKeys] = useState(() => new Set());
  const [mutingNotifKey, setMutingNotifKey] = useState(null);
  const [notifUndoMute, setNotifUndoMute] = useState(null);
  const [showSocialMutedPanel, setShowSocialMutedPanel] = useState(false);
  const notifLongPressRef = useRef(null);
  const notifTouchOriginRef = useRef({ x: 0, y: 0 });
  const notifSuppressClickRef = useRef(false);

  const clearNotifLongPress = useCallback(() => {
    if (notifLongPressRef.current) {
      clearTimeout(notifLongPressRef.current);
      notifLongPressRef.current = null;
    }
  }, []);

  useEffect(() => () => clearNotifLongPress(), [clearNotifLongPress]);

  // Auto-dismiss Undo bar after 8s so it does not linger across a session
  useEffect(() => {
    if (!notifUndoMute) return;
    const timer = setTimeout(() => setNotifUndoMute(null), 8000);
    return () => clearTimeout(timer);
  }, [notifUndoMute]);

  // Hydrate muted notification types whenever the drawer opens & sync across tabs/surfaces
  useEffect(() => {
    const cleanup = listenBroadcast('smarter_poker_notif_prefs_sync', (msg) => {
      if (!msg?.key || msg.tabId === BROADCAST_TAB_ID) return;
      setMutedNotifKeys((prev) => {
        const next = new Set(prev);
        if (msg.enabled) next.delete(msg.key);
        else next.add(msg.key);
        return next;
      });
    });
    return cleanup;
  }, []);

  useEffect(() => {
    if (!showNotifications) {
      setNotifMuteMenuId(null);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        const token = getAccessToken();
        if (!token || cancelled) return;
        const muted = await fetchTurnedOffNotificationTypes(token);
        if (!cancelled) setMutedNotifKeys(muted);
      } catch (_) { /* best-effort pref sync */ }
    })();
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return;
      if (notifMuteMenuId) {
        setNotifMuteMenuId(null);
      } else {
        setShowNotifications(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      cancelled = true;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [showNotifications, notifMuteMenuId, setShowNotifications]);

  const openNotifMuteMenu = useCallback(async (notifId) => {
    clearNotifLongPress();
    const willOpen = notifMuteMenuId !== notifId;
    setNotifMuteMenuId(willOpen ? notifId : null);
    if (!willOpen) return;
    try {
      const token = getAccessToken();
      if (!token) return;
      const muted = await fetchTurnedOffNotificationTypes(token);
      setMutedNotifKeys(muted);
    } catch (_) { /* best-effort pref sync */ }
  }, [clearNotifLongPress, notifMuteMenuId]);

  const handleToggleNotifTypeMute = useCallback(async (target, nextEnabled) => {
    if (!target?.key || mutingNotifKey) return;
    setMutingNotifKey(target.key);
    try {
      const token = getAccessToken();
      await setNotificationTypeEnabled(target.key, nextEnabled, token);
      setMutedNotifKeys((prev) => {
        const next = new Set(prev);
        if (nextEnabled) next.delete(target.key);
        else next.add(target.key);
        return next;
      });
      broadcastSync('smarter_poker_notif_prefs_sync', {
        key: target.key,
        enabled: Boolean(nextEnabled),
        tabId: BROADCAST_TAB_ID,
      });
      setNotifMuteMenuId(null);
      setNotifUndoMute(nextEnabled ? null : target);
      toast.success(
        nextEnabled
          ? `Turned On ${target.label} Notifications`
          : `Turned Off ${target.label} Notifications`
      );
    } catch (_) {
      toast.error('Could Not Update Notification Preference');
    } finally {
      setMutingNotifKey(null);
    }
  }, [mutingNotifKey]);
  const showGlobalSearch = useSocialStore((s) => s.showGlobalSearch);
  const setShowGlobalSearch = useSocialStore((s) => s.setShowGlobalSearch);
  const showGoLiveModal = useSocialStore((s) => s.showGoLiveModal);
  const setShowGoLiveModal = useSocialStore((s) => s.setShowGoLiveModal);

  // 🛡️ INSTANT AUTH: Initialize user synchronously from localStorage
  // Prevents "Log In" flash while async profile fetch completes
  // Priority: sp-social-user cache (has DB username) → JWT user_metadata (may be stale)
  const [user, setUser] = useState(() => {
    if (typeof window === 'undefined') return null;
    try {
      // First: try our own profile cache written after DB fetch (always fresh)
      const cached = localStorage.getItem('sp-social-user');
      if (cached) {
        const parsed = JSON.parse(cached);
        // Cache TTL: 1 hour
        if (parsed?.id && parsed?.ts && Date.now() - parsed.ts < 3600000) {
          return {
            id: parsed.id,
            // user.name is sent to other people (check-in user_name, typing
            // indicator), so it is never the owner-only real name. A cache
            // written before 2026-10-05 may still hold full_name here.
            name:
              parsed.name && parsed.name !== parsed.full_name
                ? parsed.name
                : parsed.username || 'Player',
            display_name: parsed.display_name || null,
            full_name: parsed.full_name,
            username: parsed.username,
            avatar: parsed.avatar,
            tier: null,
            role: parsed.role || 'user',
            hendon: null,
          };
        }
      }
    } catch (_) {
      /* cache miss */
    }
    try {
      const authUser = getAuthUser();
      if (authUser) {
        // JWT fallback — public handle only. full_name is owner-only
        // (2026-09-30) and user.name is sent to other people (check-in
        // user_name, typing indicator), so the real name is never used here.
        const fullName = authUser.user_metadata?.full_name;
        const alias = authUser.user_metadata?.poker_alias;
        const name =
          authUser.user_metadata?.display_name || alias || authUser.user_metadata?.username;
        return {
          id: authUser.id,
          name: name || 'Player',
          display_name: authUser.user_metadata?.display_name || null,
          full_name: fullName || null,
          username: alias || null,
          avatar: authUser.user_metadata?.avatar_url || null,
          tier: null,
          role: 'user',
          hendon: null,
        };
      }
    } catch (_) {
      console.warn('[App] Handled exception:', _?.message || _);
    }
    return null;
  });
  const [loading, setLoading] = useState(true);
  const [posts, setPosts] = useState([]);
  const [contacts, setContacts] = useState([]);
  const [searchResults, setSearchResults] = useState([]);

  // showMoreMenu state removed — all sidebar items now always visible
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [isPosting, setIsPosting] = useState(false);
  const [deletePostId, setDeletePostId] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const notificationsSnapshotRef = useRef([]);
  notificationsSnapshotRef.current = notifications;
  const locallyReadIdsRef = useRef(new Set());
  const markedInOpenCycleRef = useRef(new Set());
  const NOTIF_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  const applyLocalNotificationReads = useCallback((rows) => {
    if (!Array.isArray(rows)) return [];
    if (locallyReadIdsRef.current.size === 0) return rows;
    return rows.map((row) =>
      row?.id && locallyReadIdsRef.current.has(row.id)
        ? { ...row, read: true, is_read: true }
        : row
    );
  }, []);
  useEffect(() => {
    locallyReadIdsRef.current.clear();
    markedInOpenCycleRef.current.clear();
  }, [user?.id]);
  // A type the player turned off is not received (Dan, 2026-12-17): its rows
  // are left out of the drawer and the unread badge, never painted "Muted".
  const shownNotifications = notifications.filter((n) => !isNotificationTypeTurnedOff(n, mutedNotifKeys));
  const [blockedUserIds, setBlockedUserIds] = useState(new Set());
  const undoDeleteRef = useRef(null);
  const [shareModalPost, setShareModalPost] = useState(null);

  // Online dots for the authors in the feed. Presence is answered by
  // /api/social/presence for every player alike; the page only asks.
  const presenceIds = React.useMemo(() => posts.map((p) => p.authorId), [posts]);
  const onlineIds = usePresence(presenceIds);

  // Phase 2: Load blocked user IDs for feed filtering
  useEffect(() => {
    if (!user?.id) return;
    getBlockedUsers(user.id)
      .then((blocked) => {
        setBlockedUserIds(new Set((blocked || []).map((b) => b.blocked_id)));
      })
      .catch((e) => console.warn('[App] Handled promise rejection:', e?.message || e));
  }, [user?.id]);

  // Phase 2: Block/hide a user's posts
  const handleBlockUser = async (authorId, authorName) => {
    if (!user?.id || !authorId) return;
    // Optimistically hide their posts
    setBlockedUserIds((prev) => new Set([...prev, authorId]));
    toast.success(`Posts from ${authorName || 'this user'} hidden`, 5000);
    try {
      await blockUser(user.id, authorId);
      broadcastSync('smarter_poker_block_sync', { action: 'block', authorId });
      busEmit.dataMutated('social');
    } catch (e) {
      console.warn('[Social] Block failed:', e);
      // Revert on failure
      setBlockedUserIds((prev) => {
        const s = new Set(prev);
        s.delete(authorId);
        return s;
      });
      toast.error('Could not hide user');
    }
  };
  // Global Search State
  const [globalSearchQuery, setGlobalSearchQuery] = useState('');
  const [globalSearchResults, setGlobalSearchResults] = useState({ users: [], posts: [] });
  const [globalSearchLoading, setGlobalSearchLoading] = useState(false);
  useEffect(() => {
    if (!showGlobalSearch) {
      setGlobalSearchQuery('');
      setGlobalSearchResults({ users: [], posts: [] });
      setGlobalSearchLoading(false);
    }
  }, [showGlobalSearch]);
  const searchTimeout = useRef(null);
  const globalSearchTimeout = useRef(null);
  // Stable ref to always-fresh loadFeed — prevents stale closure in BroadcastChannel/Realtime listeners
  const loadFeedRef = useRef(null);
  // The ids on screen, so a Realtime update re-reads only a post the reader holds.
  const shownPostIdsRef = useRef(new Set());
  const postsRef = useRef([]);
  useEffect(() => {
    shownPostIdsRef.current = new Set(posts.map((p) => p.id));
    postsRef.current = posts;
  }, [posts]);
  const feedRequestGuardRef = useRef(createLatestRequestGuard());

  // Unmount cleanup: cancel deferred timers to prevent zombie state writes
  // after component unmount (e.g., page navigation mid-undo-window or mid-search-debounce)
  useEffect(() => {
    return () => {
      if (undoDeleteRef.current) clearTimeout(undoDeleteRef.current);
      if (searchTimeout.current) clearTimeout(searchTimeout.current);
      if (globalSearchTimeout.current) clearTimeout(globalSearchTimeout.current);
      feedRequestGuardRef.current.abort();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Article Reader Modal State
  const [articleReader, setArticleReader] = useState({ open: false, url: null, title: null });

  // Club Pages View State — hydration-safe: read URL param after mount
  const [showClubPages, setShowClubPages] = useState(false);
  // Identity context for feed filter
  const { activeIdentity, switchToPersonal, switchToClub, isClubMode, clubPage, hasClubPage, ownedPages } = useActiveIdentity();
  const [showClubPostsOnly, setShowClubPostsOnly] = useState(false);
  const [waitlistModalClub, setWaitlistModalClub] = useState(null);
  // ?compose=1 from the footer's Create control - focus the inline composer
  // instead of routing to the /compose redirect stub.
  useEffect(() => {
    if (router.query.compose !== '1' || !user) return;
    const t = setTimeout(() => window.dispatchEvent(new CustomEvent('sp-focus-composer')), 120);
    // Keep the share handoff while the composer verifies its catalog row.
    // Clearing every query here used to abort that request on its first render.
    router.replace(router.query.shareVideo !== undefined
      ? { pathname: '/hub/social-media', query: { shareVideo: router.query.shareVideo } }
      : '/hub/social-media', undefined, { shallow: true });
    return () => clearTimeout(t);
  }, [router.query.compose, router.query.shareVideo, user]);

  // router.query, not window.location.search with empty deps: the hamburger
  // links to /hub/social-media?view=club-pages, and from the feed itself that is
  // a same-route client transition with no remount - the effect never re-ran and
  // the panel never opened.
  useEffect(() => {
    if (router.query.view === 'club-pages') setShowClubPages(true);
  }, [router.query.view]);
  const [clubPages, setClubPages] = useState([]);
  const [clubPagesLoading, setClubPagesLoading] = useState(false);
  const [clubPagesCategory, setClubPagesCategory] = useState('all');
  const [clubPagesSearch, setClubPagesSearch] = useState('');
  const [clubPagesFollowing, setClubPagesFollowing] = useState(new Set());

  // Club Page Management State (Commander users)
  const [isCommander, setIsCommander] = useState(false);
  const [commanderData, setCommanderData] = useState(null);
  const [myClubPage, setMyClubPage] = useState(null);
  const [showCreatePage, setShowCreatePage] = useState(false);
  const [showPageDashboard, setShowPageDashboard] = useState(false);
  const [myPageLoading, setMyPageLoading] = useState(false);
  const [viewingLiveGamesPage, setViewingLiveGamesPage] = useState(null);

  // ♾️ INFINITE SCROLL STATE
  const [feedOffset, setFeedOffset] = useState(0);
  const [hasMorePosts, setHasMorePosts] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [feedCycle, setFeedCycle] = useState(0); // Track how many times we've looped
  const seenPostIdsRef = useRef(new Set()); // Ref instead of state — avoids re-render on every scroll
  const POSTS_PER_PAGE = 20;
  // Phase 8.1: no recycling. The feed used to restart at offset 0 up to ten
  // times and re-deliver the same posts flagged isSuggested. The server now
  // skips what this client already holds (exclude=) and the end state says so.
  const MAX_FEED_CYCLES = 0;
  // Phase 8.1: the All / Hands tab. The API pages one row sequence per tab, so
  // a tab change is a full refresh from offset 0. The choice is remembered per
  // browser; it starts as All and reads the stored tab after mount so the
  // server markup and the first client render agree.
  const FEED_TAB_STORAGE_KEY = 'sp:feed:tab';
  const [feedTab, setFeedTab] = useState('all');
  const feedTabRef = useRef(feedTab);
  useEffect(() => {
    try {
      const stored = normalizeFeedTab(localStorage.getItem(FEED_TAB_STORAGE_KEY));
      if (stored !== feedTabRef.current) {
        feedTabRef.current = stored;
        setFeedTab(stored);
      }
    } catch (_) {
      /* storage unavailable: the All tab */
    }
  }, []);
  // The ids of the last two pages this client holds (oldest page first). The
  // next request sends them as exclude= so raw-offset drift cannot repeat a
  // row; a full refresh clears them together with the seen Set.
  const FEED_EXCLUDE_MAX = 40;
  const feedCarryRef = useRef([]);
  const feedExcludeIds = () => {
    const ids = [];
    const held = new Set();
    for (const page of feedCarryRef.current.slice(-2)) {
      for (const id of page) {
        if (typeof id === 'string' && id && !held.has(id)) {
          held.add(id);
          ids.push(id);
        }
      }
    }
    return ids.slice(-FEED_EXCLUDE_MAX);
  };

  // ⚡ PERF: Cache friends/follows in refs — fetched ONCE on mount, reused on every infinite scroll page
  const friendIdsRef = useRef([]);
  const followingIdsRef = useRef([]);
  const socialGraphLoadedRef = useRef(false); // Guard against duplicate fetches

  //  GOD MODE STATE
  const [isGodMode, setIsGodMode] = useState(false);

  // Global unread message count
  const { unreadCount } = useUnreadCount();

  // LIVE STREAMING STATE
  const [liveStreams, setLiveStreams] = useState([]);
  const [watchingStream, setWatchingStream] = useState(null);
  const processedStreamIdRef = useRef(null);
  const processedPostIdRef = useRef(null);
  // ?ref= had no idempotency guard while ?post= and ?stream= both did, and its
  // effect depends on the whole `user` object - which is replaced at least once
  // per session (localStorage cache then DB fetch), so the auto-follow POST
  // could fire twice before router.replace cleared the param.
  const processedRefRef = useRef(null);
  // The post opened from a share link / notification, held so the feed load
  // that lands after it cannot drop it.
  const deepLinkPostRef = useRef(null);
  const formatDeepLinkPost = (p) => {
    if (!p?.id) return null;
    const meta = p.metadata || {};
    return {
      id: p.id,
      authorId: p.author_id,
      content: p.content,
      // Older news/article rows were published with a text-ish content_type
      // but a real link_url. The normal feed formatter promotes those into
      // link cards; deep links must do the same. Explicit media types remain
      // authoritative: a video's paired Reel link is navigation, not an article.
      contentType: p.link_url && (!p.content_type || p.content_type === 'text') ? 'link' : p.content_type,
      mediaUrls: p.media_urls || [],
      thumbnailUrl: p.thumbnail_url || null,
      thumbnail_url: p.thumbnail_url || null,
      likeCount: p.like_count || 0,
      commentCount: p.comment_count || 0,
      shareCount: p.share_count || 0,
      reactions: [],
      isLiked: false,
      isBookmarked: false,
      viewCount: p.view_count || 0,
      createdAt: p.created_at,
      // Every other post-construction site sets this; without it the
      // deep-linked post rendered with a blank timestamp.
      timeAgo: timeAgo(p.created_at),
      link_url: p.link_url || null,
      link_title: p.link_title || null,
      link_description: p.link_description || null,
      link_image: p.link_image || null,
      link_site_name: p.link_site_name || null,
      metadata: meta,
      author: {
        name: meta.page_name || p.author?.display_name || p.author?.username || 'Player',
        username: p.author?.username || null,
        avatar: meta.page_avatar_url || p.author?.avatar_url || null,
      },
    };
  };
  // "N new posts" pill — replaces the destructive full-feed reset on
  // realtime INSERT (2026-08-15 audit).
  const [newPostsCount, setNewPostsCount] = useState(0);
  const [showScrollTop, setShowScrollTop] = useState(false); // Scroll-to-top FAB
  const [pullRefreshState, setPullRefreshState] = useState('idle'); // 'idle' | 'pulling' | 'refreshing'
  const pullStartY = useRef(0);

  // Pull-to-refresh: touch gesture at top of page
  // BUG-01 FIX: Use ref to avoid stale closure — effect registers once on mount
  const pullRefreshStateRef = useRef(pullRefreshState);
  useEffect(() => {
    pullRefreshStateRef.current = pullRefreshState;
  }, [pullRefreshState]);
  useEffect(() => {
    let startY = 0;
    const onTouchStart = (e) => {
      if (window.scrollY < 10) startY = e.touches[0].clientY;
      else startY = 0;
    };
    const onTouchMove = (e) => {
      if (!startY || window.scrollY > 10) return;
      const dy = e.touches[0].clientY - startY;
      if (dy > 60 && pullRefreshStateRef.current === 'idle') {
        pullRefreshStateRef.current = 'pulling';
        setPullRefreshState('pulling');
      }
    };
    const onTouchEnd = async () => {
      if (pullRefreshStateRef.current === 'pulling') {
        pullRefreshStateRef.current = 'refreshing';
        setPullRefreshState('refreshing');
        // BUG-02 FIX: use loadFeedRef so we always call the latest closure (not mount-time stale capture)
        try {
          await (loadFeedRef.current || loadFeed)(0, false);
        } catch (e) {
          console.warn('[App] Handled exception:', e);
        }
        pullRefreshStateRef.current = 'idle';
        setPullRefreshState('idle');
      }
      startY = 0;
    };
    window.addEventListener('touchstart', onTouchStart, { passive: true });
    window.addEventListener('touchmove', onTouchMove, { passive: true });
    window.addEventListener('touchend', onTouchEnd);
    return () => {
      window.removeEventListener('touchstart', onTouchStart);
      window.removeEventListener('touchmove', onTouchMove);
      window.removeEventListener('touchend', onTouchEnd);
    };
  }, []);

  // Realtime: auto-refresh Live Now section when any stream goes live or ends
  // BUG FIX (Bug #12): static 'social-live-monitor' name caused a zombie subscription on
  // React StrictMode double-invoke. Fixed with a unique per-mount name.
  useEffect(() => {
    const ch = supabase
      .channel(`social-live-monitor-${Date.now()}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'live_streams' }, () => {
        LiveStreamService.getLiveStreams()
          .then((streams) => setLiveStreams(streams || []))
          .catch(() => {});
      })
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, []);

  // BUG-FIX-LIVE-LIST-8b: lazy stale-stream cleanup. Every active user
  // pulling the feed sweeps any stream that's been status='live' but
  // disconnected for 60+ seconds. Auto-saves recordings (preserved as
  // drafts) rather than deleting them. Fire-and-forget — no need to
  // block feed render on this. Auth required server-side so this can't
  // be hammered anonymously.
  useEffect(() => {
    const token = getAccessToken();
    // The route refuses anyone signed out, so a signed-out visit only produced
    // a 401 in the console on every load (2026-10-12 sweep). Skip it.
    if (!token) return;
    fetch('/api/live/cleanup-stale', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      credentials: 'same-origin',
    }).catch(() => {
      /* best-effort, don't surface */
    });
  }, []);

  // Intro video removed by request
    
  // BUG FIX (2026-04-30 per Dan): on iOS Safari, simply unmounting the
  // <video> element does NOT free a queued audio buffer that the browser
  // had been waiting to play. The next user gesture (e.g. tapping
  // Photo/Video) unlocks the audio context and the queued buffer plays
  // 10–20 seconds later — sounds like the intro audio "randomly" appears
  // long after the user clicked Skip. Fix: pause + mute + clear src
  // before unmount, AND track skipped state in a ref so any late-firing
  // onPlay event doesn't re-unmute.

  // Unmute video after first play event — but ONLY if the user hasn't
  // already skipped. Without this guard, a buffered onPlay event fired
  // post-skip would re-unmute and the queued audio would play.

  // Scroll-to-top FAB visibility. The page no longer owns a bottom navigation
  // bar, so nothing here moves the footer: pages/_app.js mounts the single
  // global world footer and it stays welded to the viewport bottom.
  useEffect(() => {
    const handleScroll = () => {
      const currentScrollY = window.scrollY;
      // Scroll-to-top FAB: show after scrolling down 500px
      setShowScrollTop(currentScrollY > 500);
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  /*
   * Route prefetch, during idle time - which is what this comment always
   * claimed and the code never did. Three router.prefetch calls fired
   * synchronously in a useEffect on mount, so /hub/notifications,
   * /hub/friends and /hub/messenger came down WHILE the feed was still
   * fetching its own posts and images: measured at ~310KB of neighbouring
   * page chunks on a feed whose own chunk is 252KB.
   *
   * requestIdleCallback runs it when the main thread is actually free.
   * Safari has no requestIdleCallback, hence the timeout fallback, and both
   * paths are cancelled on unmount so a fast navigation does not leave the
   * prefetch running for a page nobody is on.
   */
  useEffect(() => {
    const warmNeighbours = () => {
      for (const href of ['/hub/notifications', '/hub/friends', '/hub/messenger']) {
        try {
          router.prefetch(href);
        } catch (_) {
          // Prefetch is best-effort; the Links themselves still navigate.
        }
      }
    };
    if (typeof window === 'undefined') return undefined;
    if (typeof window.requestIdleCallback === 'function') {
      const id = window.requestIdleCallback(warmNeighbours, { timeout: 4000 });
      return () => window.cancelIdleCallback?.(id);
    }
    const t = setTimeout(warmNeighbours, 2500);
    return () => clearTimeout(t);
  }, [router]);

  // ═══════════════════════════════════════════════════════════════════════════
  // TIER 3 REALTIME: Social Feed Subscription
  // ═══════════════════════════════════════════════════════════════════════════
  useEffect(() => {
    if (!user?.id) return;
    let realtimeActive = true;

    // Subscribe to new posts (INSERT events)
    const feedChannel = supabase
      .channel(`social-feed:${user.id}`)
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'social_posts',
        },
        async (payload) => {
          // Skip self-authored posts — already added optimistically in handlePost
          if (payload.new.author_id === user.id) return;
          if (typeof window !== 'undefined' && window.localStorage?.getItem('social_debug') === '1')
            console.log('[Social] 🔄 New post detected via realtime:', payload.new.id);
          // 2026-08-15 audit: this used to loadFeed(0,false) on EVERY post
          // platform-wide, wiping all loaded pages and resetting the reader's
          // scroll mid-read (and broadcast the same reset to other tabs).
          // Now: show a non-destructive "new posts" pill instead. Each tab
          // has its own subscription, so no cross-tab broadcast is needed.
          // Phase 8.1: on the Hands tab only a post that carries the hand
          // facet counts; anything else would never appear in this tab.
          if (feedTabRef.current === 'hands') {
            const topics = Array.isArray(payload.new?.topics) ? payload.new.topics : [];
            if (!topics.includes('hand')) return;
          }
          setNewPostsCount((n) => Math.min(n + 1, 99));
        }
      )
      .on(
        'postgres_changes',
        {
          // BUG-11 FIX: thumbnail race condition.
          // Device A receives INSERT when thumbnail_url is NULL (upload still in-flight).
          // Device B opens later and gets the row with thumbnail already set via REST.
          // Device A never re-rendered because it only subscribed to INSERT.
          // Fix: handle UPDATE events and merge changed fields (especially thumbnail_url)
          // into the local posts state so Device A sees the thumbnail without a reload.
          event: 'UPDATE',
          schema: 'public',
          table: 'social_posts',
        },
        (payload) => {
          const updatedPost = payload.new;
          if (!updatedPost?.id) return;
          const effectiveAudience = updatedPost.audience_mode
            || (updatedPost.visibility !== 'public' ? updatedPost.visibility : null)
            || 'public';
          if (updatedPost.is_deleted === true || effectiveAudience !== 'public') {
            setPosts((prev) => prev.filter((post) => post.id !== updatedPost.id));
            return;
          }
          if (updatedPost.content_type === 'video') {
            // Never reset or reorder the whole feed for a single video row.
            // Explicit revocations fail closed immediately. Other changes are
            // read through the caller-scoped canonical endpoint and update only
            // an already-mounted card; an update can never insert a new post.
            if (!shownPostIdsRef.current.has(updatedPost.id)) return;
            if (videoPostExplicitlyRevoked(updatedPost)) {
              setPosts((prev) => prev.filter((post) => post.id !== updatedPost.id));
              return;
            }
            fetchBrowserPost(updatedPost.id)
              .then((fresh) => {
                if (!realtimeActive) return;
                // The single-post endpoint has already applied the complete
                // feed authority. Missing means revoked/ineligible; a returned
                // browser row is authoritative and needs no weaker client gate.
                if (!fresh) {
                  setPosts((prev) => prev.filter((post) => post.id !== updatedPost.id));
                  return;
                }
                setPosts((prev) => prev.map((post) => (
                  post.id === fresh.id ? mergeCanonicalBrowserPost(post, fresh) : post
                )));
              })
              .catch(() => {
                if (!realtimeActive) return;
                // An uncertain authorization read cannot preserve potentially
                // revoked video content. Remove only that card; never reset the feed.
                setPosts((prev) => prev.filter((post) => post.id !== updatedPost.id));
              });
            return;
          }
          setPosts((prev) =>
            prev.map((p) =>
              p.id === updatedPost.id
                ? {
                    ...p,
                    thumbnail_url: updatedPost.thumbnail_url ?? p.thumbnail_url,
                    thumbnailUrl: updatedPost.thumbnail_url ?? p.thumbnailUrl,
                    content: updatedPost.content ?? p.content,
                  }
                : p
            )
          );
          // The payload is never trusted for metadata. The post is read again
          // through /api/social/post, which answers with the keys the UI
          // renders and nothing else, whoever wrote it.
          if (!shownPostIdsRef.current.has(updatedPost.id)) return;
          fetchBrowserPost(updatedPost.id)
            .then((fresh) => {
              if (!realtimeActive || !fresh) return;
              setPosts((prev) =>
                prev.map((p) => (p.id === fresh.id ? { ...p, metadata: fresh.metadata } : p))
              );
            })
            .catch(() => {});
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'social_likes' },
        (payload) => {
          if (payload.new && payload.new.post_id) {
            // Skip self-like events — handled optimistically in PostCard.handleLike
            if (payload.new.user_id === user.id) return;
            eventBus.emit(
              'SOCIAL_LIKE_UPDATE',
              { postId: payload.new.post_id, delta: 1 },
              'SocialRealtime'
            );
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'social_likes' },
        (payload) => {
          if (payload.old && payload.old.post_id) {
            // Skip self-unlike events — handled optimistically in PostCard.handleLike
            if (payload.old.user_id === user.id) return;
            eventBus.emit(
              'SOCIAL_LIKE_UPDATE',
              { postId: payload.old.post_id, delta: -1 },
              'SocialRealtime'
            );
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'social_comments' },
        (payload) => {
          if (payload.new && payload.new.post_id) {
            // Skip self-comment events — handled optimistically in PostCard.handleSubmitComment
            if (payload.new.author_id === user.id) return;
            eventBus.emit(
              'SOCIAL_COMMENT_UPDATE',
              {
                postId: payload.new.post_id,
                commentId: payload.new.id,
                content: payload.new.content,
                authorId: payload.new.author_id,
                parentId: payload.new.parent_id || null,
                mediaUrl: payload.new.media_url || null,
                mediaType: payload.new.media_type || null,
              },
              'SocialRealtime'
            );
          }
        }
      )
      .on(
        'postgres_changes',
        { event: 'DELETE', schema: 'public', table: 'social_comments' },
        (payload) => {
          if (payload.old && payload.old.post_id) {
            // Skip self-delete events — handled optimistically in PostCard
            if (payload.old.author_id === user.id) return;
            eventBus.emit(
              'SOCIAL_COMMENT_UPDATE',
              {
                postId: payload.old.post_id,
                commentId: payload.old.id,
                removed: true,
              },
              'SocialRealtime'
            );
          }
        }
      )
      .subscribe();
    if (_typingSendChannel && (_typingSendChannel.state === 'closed' || _typingSendChannel.state === 'errored')) {
      try { supabase.removeChannel(_typingSendChannel); } catch { /* already removed */ }
      _typingSendChannel = null;
    }
    const typingChannel = (_typingSendChannel || supabase.channel('social-feed'))
      .on('broadcast', { event: 'typing' }, (payload) => {
        const p = payload?.payload;
        if (p) {
          eventBus.emit(
            'SOCIAL_TYPING_UPDATE',
            {
              postId: p.post_id,
              userId: p.user_id,
              name: p.name,
              avatar: p.avatar_url || null,
              isTyping: p.isTyping,
            },
            'SocialRealtime'
          );
        }
      })
      .subscribe();
    _typingSendChannel = typingChannel;

    // ── Bus Listeners: cross-page + horse engine reactive hydration ──
    // (Phase 26/27/28: Horse Engine emits masterBus events when commenting/liking)
    let unsubMasterBus = [];
    if (typeof window !== 'undefined' && window.masterBus) {
      unsubMasterBus.push(
        window.masterBus.subscribe('SOCIAL_POST', () => {
          if (typeof window !== 'undefined' && window.localStorage?.getItem('social_debug') === '1')
            console.log('[Social] 🔄 New post detected via masterBus');
          setNewPostsCount((count) => Math.min(count + 1, 99));
        })
      );
      unsubMasterBus.push(
        window.masterBus.subscribe('SOCIAL_LIKE', (payload) => {
          if (payload?.postId) {
            eventBus.emit(
              'SOCIAL_LIKE_UPDATE',
              { postId: payload.postId, delta: payload.delta || 1 },
              'MasterBus_Bridge'
            );
          }
        })
      );
      unsubMasterBus.push(
        window.masterBus.subscribe('SOCIAL_COMMENT', (payload) => {
          if (payload?.postId) {
            eventBus.emit('SOCIAL_COMMENT_UPDATE', { postId: payload.postId }, 'MasterBus_Bridge');
          }
        })
      );
    }

    return () => {
      realtimeActive = false;
      supabase.removeChannel(feedChannel);
      if (_typingSendChannel && _typingSendChannel !== typingChannel) {
        supabase.removeChannel(_typingSendChannel);
        _typingSendChannel = null;
      }
      if (_typingSendChannel === typingChannel) {
        _typingSendChannel = null;
      }
      supabase.removeChannel(typingChannel);
      unsubMasterBus.forEach((unsub) => unsub());
    };
  }, [user?.id]);

  // Visibility/deletion authority changes are broadcast as strict public IDs. The
  // row itself is always re-read through caller RLS before it can be retained,
  // so a forged or delayed broadcast can never hide an eligible post or expose
  // private authority fields. A socket reconnect checks only mounted posts,
  // closing the offline-event gap without replacing or reordering the feed.
  useEffect(() => {
    let active = true;
    let subscribedOnce = false;
    const MAX_RECONNECT_POSTS = 100; // matches the durable feed-cache ceiling
    const postIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
    const reconcileHeldPost = async (postId) => {
      if (!postIdPattern.test(String(postId || '')) || !shownPostIdsRef.current.has(postId)) return;
      try {
        const fresh = await fetchBrowserPost(postId);
        if (!active) return;
        if (!fresh) {
          setPosts((current) => current.filter((post) => post.id !== postId));
          feedCache.invalidatePosts(user?.id || null);
          return;
        }
        setPosts((current) => current.map((post) => (
          post.id === postId ? mergeCanonicalBrowserPost(post, fresh) : post
        )));
      } catch {
        if (!active) return;
        setPosts((current) => current.filter((post) => post.id !== postId));
        feedCache.invalidatePosts(user?.id || null);
      }
    };
    const reconcileMountedPosts = () => {
      const held = postsRef.current;
      const ids = held.slice(0, MAX_RECONNECT_POSTS).map((post) => post.id);
      if (held.length > MAX_RECONNECT_POSTS) {
        // Rows beyond the bounded authority window cannot remain trusted after
        // a missed socket interval. Drop only that old tail; keep order/scroll
        // and re-read it only if the reader explicitly continues the feed.
        setPosts((current) => current.slice(0, MAX_RECONNECT_POSTS));
        feedCache.invalidatePosts(user?.id || null);
      }
      ids.forEach((id) => { reconcileHeldPost(id); });
    };
    const unsubscribeAuthority = subscribeSocialAuthority(supabase, (event) => {
      if (event.type === 'broadcast') {
        const notice = event.payload;
        const keys = notice && typeof notice === 'object' ? Object.keys(notice).sort() : [];
        if (
          keys.join(',') === 'id,kind'
          && notice.kind === 'post'
          && typeof notice.id === 'string'
        ) reconcileHeldPost(notice.id);
        return;
      }
      if (event.type === 'status' && event.status === 'SUBSCRIBED') {
        if (subscribedOnce) reconcileMountedPosts();
        subscribedOnce = true;
      }
    });
    return () => {
      active = false;
      unsubscribeAuthority();
    };
  }, [user?.id]);

  // Positive YouTube verification expires even when no row changes. Schedule
  // one exact check at the earliest server-supplied deadline; this is not a
  // periodic refresh and it never inserts or reorders feed content.
  useEffect(() => {
    let active = true;
    const now = Date.now();
    const deadlines = posts
      .filter((post) => post?.contentType === 'video')
      .map((post) => Date.parse(post.eligibilityExpiresAt || ''))
      .filter(Number.isFinite);
    if (!deadlines.length) return undefined;
    const earliest = Math.min(...deadlines);
    const timer = setTimeout(async () => {
      const dueIds = postsRef.current
        .filter((post) => post?.contentType === 'video'
          && Date.parse(post.eligibilityExpiresAt || '') <= Date.now() + 1000)
        .slice(0, 50)
        .map((post) => post.id);
      const results = await Promise.all(dueIds.map(async (id) => {
        try { return [id, await fetchBrowserPost(id)]; } catch { return [id, null]; }
      }));
      if (!active) return;
      const freshById = new Map(results);
      setPosts((current) => current.flatMap((post) => {
        if (!freshById.has(post.id)) return [post];
        const fresh = freshById.get(post.id);
        return fresh ? [mergeCanonicalBrowserPost(post, fresh)] : [];
      }));
      if (results.some(([, fresh]) => !fresh)) feedCache.invalidatePosts(user?.id || null);
    }, Math.max(0, earliest - now + 25));
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [posts, user?.id]);

  // ═══════════════════════════════════════════════════════════════════════════
  // REALTIME: Notification subscription — live badge updates
  // ═══════════════════════════════════════════════════════════════════════════
  useEffect(() => {
    if (!user?.id) return;
    let notifChannel = null;
    let cancelled = false;
    const startNotifChannel = async () => {
      try {
        const token = typeof getAccessToken === 'function' ? await getAccessToken() : null;
        if (cancelled) return;
        if (token && typeof supabase.realtime?.setAuth === 'function') {
          await supabase.realtime.setAuth(token);
        }
        if (cancelled) return;
      } catch {
        /* continue best-effort */
      }
      notifChannel = supabase
        .channel(`notifications:${user.id}:${Math.random().toString(36).slice(2, 8)}`)
        .on(
          'postgres_changes',
          {
            event: 'INSERT',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${user.id}`,
          },
          async (payload) => {
            const n = payload.new;
            if (!n || !isVisibleNotification(n, user.id)) return;
            // Enrich with actor profile (validated UUID only so non-UUID actor tags never 400 PostgREST)
            let actorProfile = null;
            const actorId =
              n.data?.commenter_id || n.data?.actor_id || n.actor_id || n.data?.sender_id;
            if (actorId && NOTIF_UUID_RE.test(String(actorId))) {
              try {
                const { data: prof } = await supabase
                  .from('profiles')
                  .select('id, username, display_name, avatar_url')
                  .eq('id', actorId)
                  .maybeSingle();
                actorProfile = prof;
              } catch {
                /* non-critical */
              }
            }
            if (cancelled) return;
            const isOwnerAlert =
              n.type === 'system' &&
              (n.data?.source === 'owner-real-alert' || n.data?.source === 'owner-attention') &&
              n.data?.route !== 'digest';
            const formattedTitle = typeof n.title === 'string'
              ? enforceNotificationTitleCase(formatNotificationDisplayText(n.title, n.type, n.data))
              : n.title;
            const formattedMessage = typeof n.message === 'string'
              ? enforceNotificationTitleCase(formatNotificationDisplayText(n.message, n.type, n.data))
              : n.message;
            const displayNameRaw = n.data?.actor_name || n.data?.sender_name || n.title || 'Someone';
            const formattedActorFallback = enforceNotificationTitleCase(
              formatNotificationDisplayText(displayNameRaw, n.type, n.data)
            );
            const normalizedRead =
              n.read === true || n.is_read === true || locallyReadIdsRef.current.has(n.id);
            setNotifications((prev) => {
              // Deduplicate — skip if this notification ID is already in the list
              if (prev.some((existing) => existing.id === n.id)) return prev;
              const insertedRow = {
                ...n,
                title: formattedTitle,
                message: formattedMessage,
                read: normalizedRead,
                is_read: normalizedRead,
                actor_avatar_url: actorProfile?.avatar_url || n.data?.actor_avatar || null,
                actor_name:
                  actorProfile?.username ||
                  (actorProfile?.display_name
                    ? enforceNotificationTitleCase(actorProfile.display_name)
                    : formattedActorFallback),
                actor_username: actorProfile?.username || null,
                ...(isOwnerAlert ? { operationalResolution: { status: 'open' } } : {}),
              };
              return [
                {
                  ...insertedRow,
                  link: resolveNotificationRoute(insertedRow),
                },
                ...prev,
              ];
            });
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'UPDATE',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${user.id}`,
          },
          (payload) => {
            const updated = payload.new;
            if (!updated?.id) return;
            if (!isVisibleNotification(updated, user.id)) {
              setNotifications((prev) => prev.filter((item) => item.id !== updated.id));
              return;
            }
            const isReadNow =
              updated.read === true ||
              updated.is_read === true ||
              locallyReadIdsRef.current.has(updated.id);
            setNotifications((prev) =>
              prev.map((item) => {
                if (item.id !== updated.id) return item;
                const mergedData =
                  updated.data && typeof updated.data === 'object'
                    ? { ...(item.data && typeof item.data === 'object' ? item.data : {}), ...updated.data }
                    : (updated.data ?? item.data);
                const effectiveType = updated.type || item.type;
                let nextTitle =
                  typeof updated.title === 'string'
                    ? enforceNotificationTitleCase(formatNotificationDisplayText(updated.title, effectiveType, mergedData))
                    : item.title;
                if (
                  item.operationalResolution?.status === 'resolved' &&
                  typeof nextTitle === 'string' &&
                  nextTitle &&
                  !nextTitle.endsWith(' (Resolved)')
                ) {
                  nextTitle = `${nextTitle} (Resolved)`;
                }
                let nextMessage =
                  typeof updated.message === 'string'
                    ? enforceNotificationTitleCase(formatNotificationDisplayText(updated.message, effectiveType, mergedData))
                    : item.message;
                if (
                  mergedData?.source === 'owner-attention' &&
                  item.operationalResolution?.status === 'resolved' &&
                  typeof nextMessage === 'string'
                ) {
                  nextMessage = nextMessage.replace(/\bIt is still open and waiting for your review\.?\s*$/i, 'Resolved.');
                }
                const nextActionUrl = updated.action_url !== undefined ? updated.action_url : item.action_url;
                const nextActorName =
                  !item.actor_username && item.actor_name === item.title && typeof nextTitle === 'string'
                    ? nextTitle
                    : item.actor_name;
                const nextRow = {
                  ...item,
                  type: effectiveType,
                  title: nextTitle,
                  message: nextMessage,
                  actor_name: nextActorName,
                  action_url: nextActionUrl,
                  read: isReadNow,
                  is_read: isReadNow,
                  data: mergedData,
                };
                const routeSource = {
                  ...nextRow,
                  link: updated.link ?? null,
                };
                return { ...nextRow, link: resolveNotificationRoute(routeSource) };
              })
            );
          }
        )
        .on(
          'postgres_changes',
          {
            event: 'DELETE',
            schema: 'public',
            table: 'notifications',
            filter: `user_id=eq.${user.id}`,
          },
          (payload) => {
            if (!payload.old?.id) return;
            setNotifications((prev) => prev.filter((item) => item.id !== payload.old.id));
          }
        )
        .subscribe();
    };
    void startNotifChannel();

    return () => {
      cancelled = true;
      if (notifChannel) supabase.removeChannel(notifChannel);
    };
  }, [user?.id]);

  // Cross-tab Social Feed sync
  useEffect(() => {
    const cleanupSocialBc = listenBroadcast('smarter_poker_social_sync', (msg) => {
      // Support both legacy string and new object payloads
      const isRefresh = msg === 'refresh_feed' || msg?.action === 'refresh_feed';
      const isSameTab = msg?.tabId === BROADCAST_TAB_ID;
      if (isRefresh && !isSameTab) {
        if (typeof window !== 'undefined' && window.localStorage?.getItem('social_debug') === '1')
          console.log('[Social] New feed content is available from another tab');
        setNewPostsCount((count) => Math.min(count + 1, 99));
      }
    });

    // Friends sync: refresh feed when friend list changes in another tab
    const cleanupFriendsBc = listenBroadcast('smarter_poker_friends_sync', (msg) => {
      // Self-tab suppression + support both string and object payloads
      if (msg?.tabId === BROADCAST_TAB_ID) return;
      if (typeof window !== 'undefined' && window.localStorage?.getItem('social_debug') === '1')
        console.log('[Social] Friends changed in another tab');
      // Reset graph cache, then let the reader apply the new ordering with an
      // explicit refresh. Never replace the feed underneath their scroll.
      socialGraphLoadedRef.current = false;
      setNewPostsCount((count) => Math.min(count + 1, 99));
    });

    // Block sync: when user blocks someone in another tab, hide their posts here too
    const cleanupBlockBc = listenBroadcast('smarter_poker_block_sync', (msg) => {
      if (msg?.authorId) {
        setBlockedUserIds((prev) => new Set([...prev, msg.authorId]));
      }
    });

    return () => {
      cleanupSocialBc();
      cleanupFriendsBc();
      cleanupBlockBc();
    };
  }, []);

  // ═══════════════════════════════════════════════════════════════════════════
  // PROFILE SYNC: Update local user state when profile is edited
  // ═══════════════════════════════════════════════════════════════════════════
  useEffect(() => {
    let debounceTimer = null;
    // Same-tab: profile-edit.js dispatches this after saving
    const handleProfileUpdated = (e) => {
      // OPTIMISTIC: Instant UI update from event.detail (no network needed)
      const d = e?.detail;
      if (d && (d.full_name || d.avatar_url || d.username)) {
        const newFullName = d.full_name || null;
        const newUsername = d.username || null;
        setUser((prev) => ({
          ...prev,
          ...(newFullName !== null ? { full_name: newFullName } : {}),
          ...(newUsername !== null ? { username: newUsername } : {}),
          ...(d.display_name ? { display_name: d.display_name } : {}),
          // Public name only: user.name is sent to other people.
          name: d.display_name || newUsername || prev?.username || prev?.name,
          ...(d.avatar_url ? { avatar: d.avatar_url } : {}),
        }));
      }
      // VERIFY: Debounced fetch confirms and fills remaining fields
      clearTimeout(debounceTimer);
      debounceTimer = setTimeout(async () => {
        try {
          const authUser = getAuthUser();
          if (!authUser) return;
          const { data, error } = await readOwnProfile(supabase, 'id,username,full_name,display_name,avatar_url,role', { expectId: authUser.id });

          if (!error && data) {
            const p = data;
            // Public name only: user.name is sent to other people.
            const freshName = p.display_name || p.username || null;
            setUser((prev) => ({
              ...prev,
              name: freshName || prev?.name,
              display_name: p.display_name || null,
              full_name: p.full_name || prev?.full_name,
              username: p.username || prev?.username,
              avatar: p.avatar_url || null,
            }));
            // Keep sp-social-user cache in sync after any profile save
            try {
              const cached = JSON.parse(localStorage.getItem('sp-social-user') || '{}');
              localStorage.setItem(
                'sp-social-user',
                JSON.stringify({
                  ...cached,
                  name: freshName || cached.name,
                  display_name: p.display_name || null,
                  full_name: p.full_name || cached.full_name,
                  username: p.username || cached.username,
                  avatar: p.avatar_url || cached.avatar,
                  ts: Date.now(),
                })
              );
            } catch (_) {
              /* non-critical */
            }
          }
        } catch {
          /* non-critical */
        }
      }, 300);
    };

    window.addEventListener('profile-updated', handleProfileUpdated);

    // Cross-tab: BroadcastChannel avatar sync
    const cleanupAvatarBc = listenBroadcast('smarter_poker_avatar_sync', (msg) => {
      if (msg?.tabId === BROADCAST_TAB_ID) return; // Self-tab suppression
      handleProfileUpdated();
    });

    // No Settings listener here any more: Settings used to broadcast a
    // "posting name" choice (display_name_preference) that recomputed
    // user.name. Ruling 25 retired it - user.name is always the public
    // display_name, then username - and profile edits arrive above through
    // 'profile-updated' and the avatar channel.

    return () => {
      clearTimeout(debounceTimer);
      window.removeEventListener('profile-updated', handleProfileUpdated);
      cleanupAvatarBc();
    };
  }, []);

  useEffect(() => {
    (async () => {
      try {
        // ⚡ FAST PATH: Try localStorage first (instant, no network)
        let authUser = getAuthUser();
        if (!authUser) {
          // Only fall back to ensureAuthReady if localStorage miss
          authUser = await ensureAuthReady(supabase);
        }
        if (authUser) {
          if (typeof window !== 'undefined' && window.localStorage?.getItem('social_debug') === '1')
            console.log('[Social] ✅ Auth hydrated:', authUser.email || authUser.id);
        } else {
          console.warn('[Social] ❌ No valid auth session found');
        }

        // Feed rows are authorization-bearing data. Retire any persisted
        // snapshot before the live read: a post may have changed from public
        // to friends/specific/only-me while this browser was closed.
        try {
          await feedCache.invalidatePosts(authUser?.id || null);
          // Warm in-memory profile cache from IndexedDB (avatars, names — instant re-use)
          feedCache.warmProfileCache().catch(() => {});
        } catch {
          /* cache miss is fine */
        }

        if (authUser) {
          // Profile fetch — needed for user state before other operations
          let p = null;
          try {
            if (
              typeof window !== 'undefined' &&
              window.localStorage?.getItem('social_debug') === '1'
            )
              console.log('[Social] Fetching profile for user:', authUser.id);

            const { data, error } = await readOwnProfile(supabase, 'id,username,full_name,display_name,skill_tier,avatar_url,role', { expectId: authUser.id });

            if (!error) {
              p = data || null;
            } else {
              console.warn(
                '[Social] Profile fetch returned error',
                error.message,
                '- falling back to auth data'
              );
            }
          } catch (profileErr) {
            console.warn(
              '[Social] Profile fetch failed:',
              profileErr.message,
              '- using auth session data'
            );
          }

          // ALWAYS set user if authUser exists — profile data is enrichment, not a gate
          if (p?.role === 'god') {
            setIsGodMode(true);
          }
          // Public name only: user.name is sent to other people (check-in
          // user_name, typing indicator), and full_name is owner-only
          // (2026-09-30), so display_name_preference no longer picks the real name.
          const displayName =
            p?.display_name ||
            p?.username ||
            authUser.user_metadata?.poker_alias ||
            authUser.user_metadata?.username ||
            'Player';
          setUser({
            id: p?.id || authUser.id,
            name: displayName,
            display_name: p?.display_name || null,
            full_name: p?.full_name || null,
            username: p?.username || null,
            avatar: p?.avatar_url || null,
            tier: p?.skill_tier || null,
            role: p?.role || 'user',
            hendon: null,
          });
          // Cache DB profile to localStorage — eliminates stale alias flash on next load
          try {
            localStorage.setItem(
              'sp-social-user',
              JSON.stringify({
                id: p?.id || authUser.id,
                name: displayName,
                display_name: p?.display_name || null,
                full_name: p?.full_name || null,
                username: p?.username || null,
                avatar: p?.avatar_url || null,
                role: p?.role || 'user',
                ts: Date.now(),
              })
            );
          } catch (_) {
            /* non-critical */
          }

          // 🕐 Update last_seen (fire-and-forget, non-blocking)
          supabase
            .from('profiles')
            .update({ last_seen: new Date().toISOString() })
            .eq('id', p?.id || authUser.id)
            .then(() => {
              if (
                typeof window !== 'undefined' &&
                window.localStorage?.getItem('social_debug') === '1'
              )
                console.log('[Social] Updated last_seen timestamp');
            })
            .catch((e) => {
              console.warn('[App] Handled promise rejection:', e?.message || e);
            });

          // ⚡ PARALLEL LOADING: Fire contacts, notifications, feed, and streams ALL AT ONCE
          const [, , ,] = await Promise.allSettled([
            // 1. Load contacts (non-critical)
            loadContacts(authUser.id).catch((e) => {
              console.warn('[App] Handled promise rejection:', e?.message || e);
            }),

            // 2. Load & enrich notifications (prefer /api/notifications/feed for full server parity)
            (async () => {
              try {
                try {
                  const token = await getAccessToken();
                  const feedResp = await fetch('/api/notifications/feed?limit=50', {
                    headers: token ? { Authorization: `Bearer ${token}` } : {},
                    credentials: 'include',
                    cache: 'no-store',
                  });
                  if (feedResp.ok) {
                    const feedJson = await feedResp.json();
                    if (feedJson?.success && Array.isArray(feedJson.notifications)) {
                      setNotifications(applyLocalNotificationReads(feedJson.notifications));
                      return;
                    }
                  }
                } catch (_) {
                  // Fall back to direct Supabase read below if feed endpoint is unreachable.
                }
                const { data: notifs, error: notifsError } = await supabase
                  .from('notifications')
                  .select('*')
                  .eq('user_id', authUser.id)
                  .order('created_at', { ascending: false })
                  .limit(50);
                if (notifsError) {
                  console.warn('[Social] Failed to load notifications:', notifsError);
                  return;
                }
                if (notifs && notifs.length > 0) {
                  const visibleNotifs = notifs.filter((n) => isVisibleNotification(n, authUser.id));
                  const actorIds = [
                    ...new Set(
                      visibleNotifs
                        .map(
                          (n) =>
                            n.data?.commenter_id ||
                            n.data?.actor_id ||
                            n.actor_id ||
                            n.data?.sender_id
                        )
                        .filter((id) => typeof id === 'string' && NOTIF_UUID_RE.test(id))
                    ),
                  ];
                  // Actors are looked up by id only. There is no lookup by
                  // legal name: full_name is readable only by its owner and
                  // staff (ruling 25), so a stranger cannot be found by it.
                  const profilesByIdRes =
                    actorIds.length > 0
                      ? await supabase
                          .from('profiles')
                          .select('id, username, display_name, avatar_url')
                          // in-list: bounded by the .limit(50) notification read above
                          .in('id', actorIds)
                      : { data: [] };

                  const profileById = {};
                  (profilesByIdRes.data || []).forEach((p) => {
                    profileById[p.id] = p;
                  });

                  const SOCIAL_VERB = /^(commented|liked|replied|mentioned|shared|posted|started|sent|accepted|added|followed|invited|is\s+now|wants)/i;
                  const enrichedNotifs = visibleNotifs.map((n) => {
                    const actorId =
                      n.data?.commenter_id || n.data?.actor_id || n.actor_id || n.data?.sender_id;
                    const profile = actorId ? profileById[actorId] : null;
                    const personFromTitle = (() => {
                      if (typeof n.title !== 'string') return null;
                      const m = n.title.match(/^([A-Za-z][A-Za-z'\u2019-]*\s+[A-Za-z][A-Za-z'\u2019-]*)\s+(.*)$/);
                      return m && SOCIAL_VERB.test(m[2]) ? m[1] : null;
                    })();
                    const dispName =
                      n.data?.actor_name ||
                      n.data?.sender_name ||
                      personFromTitle ||
                      n.title;
                    const normalizedRead = n.read === true || n.is_read === true;
                    const rawActorName = profile?.username || profile?.display_name || dispName;
                    const fallbackRow = {
                      ...n,
                      read: normalizedRead,
                      is_read: normalizedRead,
                      title: typeof n.title === 'string'
                        ? enforceNotificationTitleCase(formatNotificationDisplayText(n.title, n.type, n.data))
                        : n.title,
                      message: typeof n.message === 'string'
                        ? enforceNotificationTitleCase(formatNotificationDisplayText(n.message, n.type, n.data))
                        : n.message,
                      actor_avatar_url: profile?.avatar_url || n.data?.actor_avatar || null,
                      actor_name: profile?.username
                        ? profile.username
                        : enforceNotificationTitleCase(formatNotificationDisplayText(rawActorName, n.type, n.data)),
                      actor_username: profile?.username || null,
                    };
                    return {
                      ...fallbackRow,
                      link: resolveNotificationRoute(fallbackRow),
                    };
                  });
                  setNotifications(applyLocalNotificationReads(enrichedNotifs));
                }
              } catch (e) {
                console.warn('[Social] Notification load error:', e);
              }
            })(),

            // 3. Load feed (runs its own parallel queries internally now)
            loadFeed(),

            // 4. Load live streams (non-critical)
            LiveStreamService.getLiveStreams()
              .then((streams) => setLiveStreams(streams || []))
              .catch((e) => console.warn('[App] Handled promise rejection:', e?.message || e)),
          ]);
        } else {
          if (typeof window !== 'undefined' && window.localStorage?.getItem('social_debug') === '1')
            console.log('[Social] No authenticated user found');
          // Still load the public feed even without auth
          await loadFeed();
        }
      } catch (e) {
        console.warn('[Social] Auth error:', e);
      }
      // Only set loading false here if cache didn't already do it
      setLoading(false);
    })();
  }, []);

  // Commander Detection & My Club Page Fetching
  useEffect(() => {
    // Compatibility for Reel links emitted by older carousel builds. Validate
    // the identifier before moving to the canonical Reel route so malformed
    // query values can never be reflected into navigation.
    if (router.query.reel) {
      const legacyReelId = Array.isArray(router.query.reel)
        ? router.query.reel[0]
        : router.query.reel;
      const isValidReelId =
        typeof legacyReelId === 'string' &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(legacyReelId);
      if (isValidReelId) {
        router.replace(`/hub/reels?id=${encodeURIComponent(legacyReelId)}`);
      } else {
        toast.info('That Reel link is invalid');
        router.replace('/hub/social-media', undefined, { shallow: true });
      }
      return;
    }

    try {
      const stored = localStorage.getItem('commander_staff');
      if (stored) {
        const data = JSON.parse(stored);
        if (data && data.venue_id) {
          setIsCommander(true);
          setCommanderData(data);
          if (typeof window !== 'undefined' && window.localStorage?.getItem('social_debug') === '1')
            console.log('[Social] Commander account detected:', data.venue_name);

          // Fetch if this Commander already has a club page
          setMyPageLoading(true);
          fetch(`/api/social/pages?linked_venue_id=${data.venue_id}`, { headers: getAccessToken() ? { Authorization: `Bearer ${getAccessToken()}` } : {} })
            .then((r) => r.json())
            .then((json) => {
              if (json.success && json.data && json.data.length > 0 && !json.data[0].restricted) {
                setMyClubPage(json.data[0]);
                if (
                  typeof window !== 'undefined' &&
                  window.localStorage?.getItem('social_debug') === '1'
                )
                  console.log('[Social] Found existing Club Page:', json.data[0].name);
              } else if (json.success && json.data) {
                // Also check by owner_id if no linked_venue_id match
                if (user?.id) {
                  fetch(`/api/social/pages?owner_id=${user.id}`, { headers: getAccessToken() ? { Authorization: `Bearer ${getAccessToken()}` } : {} })
                    .then((r2) => r2.json())
                    .then((json2) => {
                      if (json2.success && json2.data && json2.data.length > 0) {
                        setMyClubPage(json2.data[0]);
                      }
                    })
                    .catch((e) =>
                      console.warn('[App] Handled promise rejection:', e?.message || e)
                    );
                }
              }
            })
            .catch((e) => console.warn('[Social] Club page fetch error:', e))
            .finally(() => setMyPageLoading(false));
        }
      }
    } catch (e) {
      setMyPageLoading(false);
      console.warn('[Social] Commander detection error:', e);
    }

    // Handle ?createPage=true query param (from Commander popup redirect)
    if (router.query.createPage === 'true') {
      setShowClubPages(true);
      router.replace('/hub/social-media?view=club-pages', undefined, { shallow: true });
      // Small delay to let state settle, then open create modal if Commander
      setTimeout(() => {
        const stored = localStorage.getItem('commander_staff');
        if (stored) setShowCreatePage(true);
      }, 500);
    }

    // Handle ?viewPage=<pageId> query param (from Commander "Edit Club Page" link)
    if (router.query.viewPage && user) {
      const pageId = router.query.viewPage;
      (async () => {
        try {
          // A page that is not public is read only with the owner's token.
          const viewToken = getAccessToken();
          const res = await fetch(`/api/social/pages?id=${pageId}`, { headers: viewToken ? { Authorization: `Bearer ${viewToken}` } : {} });
          if (!res.ok) throw new Error(`Request failed (${res.status})`);
          const json = await res.json();
          if (json.success && json.data) {
            const pageData = Array.isArray(json.data) ? json.data[0] : json.data;
            if (pageData) {
              setMyClubPage(pageData);
              setShowClubPages(true);
              setShowPageDashboard(true);
            }
          }
        } catch (e) {
          console.warn('viewPage error:', e);
        }
        // Clean up the URL but preserve club-pages view state
        router.replace('/hub/social-media?view=club-pages', undefined, { shallow: true });
      })();
    }

    // Handle ?ref=<referral_code> query param (from QR code scan)
    if (router.query.ref && user && processedRefRef.current !== router.query.ref) {
      const refCode = router.query.ref;
      processedRefRef.current = refCode;
      (async () => {
        try {
          // Look up the page by referral code
          const res = await fetch(`/api/social/pages/qrcode?ref=${refCode}`);
          if (!res.ok) throw new Error(`Request failed (${res.status})`);
          const json = await res.json();
          if (json.success && json.data) {
            const refPage = json.data;
            const token = getAccessToken();
            // Auto-follow the page
            await fetch('/api/social/pages/follow', {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                ...(token ? { Authorization: `Bearer ${token}` } : {}),
              },
              body: JSON.stringify({ page_id: refPage.id, user_id: user.id, action: 'follow' }),
            });
            // Show the club pages view and navigate to the referred page's live games
            setShowClubPages(true);
            setViewingLiveGamesPage(refPage);
            // Clean up the URL but preserve club-pages view state
            router.replace('/hub/social-media?view=club-pages', undefined, { shallow: true });
          }
        } catch (e) {
          console.warn('Referral follow error:', e);
        }
      })();
    }
    // Handle ?post=<postId> deep link (notifications, search, share links).
    // The one-post API is already caller-scoped (bearer token when present,
    // anon/public RLS otherwise), so do not wait on local user state here:
    // auth can finish before the React profile object hydrates, and that race
    // drops older article/share links back into the normal feed.
    if (router.isReady && router.query.post) {
      const postId = router.query.post;
      if (processedPostIdRef.current !== postId) {
        (async () => {
          try {
            // The server answers as this viewer, with only the metadata the
            // UI renders: a browser never reads a whole social_posts row.
            const p = await fetchBrowserPost(String(postId));
            if (p) {
              processedPostIdRef.current = postId;
              const formatted = formatDeepLinkPost(p);
              if (!formatted) return;
              // Pin it. The mount effect's loadFeed() resolves later and calls
              // setPosts(formattedPosts), replacing the whole array - which
              // silently threw away every post opened from a share link or a
              // notification. loadFeed re-applies this pin on the way through.
              deepLinkPostRef.current = formatted;
              setPosts((prev) => [formatted, ...prev.filter((x) => x.id !== formatted.id)]);
              if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
            } else {
              processedPostIdRef.current = postId;
              toast.info('That post is no longer available');
            }
          } catch (e) {
            console.warn('[post param] failed:', e);
            // Keep the URL intact so the effect can retry after the auth/session
            // state finishes hydrating instead of permanently dropping the share.
            return;
          }
          // Keep ?post= in the URL until the initial feed load has completed.
          // A replace here races the loadFeed safety pin: if the normal page
          // fetch returns after the query is removed, an older shared article
          // can be dropped back into the feed window and never hydrate its
          // preview image in the live deep-link certificate.
        })();
      }
    }
    // Handle ?stream=<streamId> query param (from go-live notifications)
    if (router.query.stream && user) {
      const streamId = router.query.stream;
      if (processedStreamIdRef.current !== streamId) {
        processedStreamIdRef.current = streamId;
        (async () => {
          try {
            const streamData = await LiveStreamService.getStream(streamId);
            if (streamData && streamData.status === 'live') {
              setWatchingStream(streamData);
            } else if (streamData && streamData.status === 'ended') {
              toast.info('This stream has ended');
            } else if (!streamData) {
              toast.info('This stream is no longer available');
            }
          } catch (e) {
            console.warn('[stream param] failed:', e);
          }
          router.replace('/hub/social-media', undefined, { shallow: true });
        })();
      }
    }
  }, [user?.id, router.isReady, router.query.createPage, router.query.ref, router.query.viewPage, router.query.stream, router.query.post, router.query.reel]);

  //  REFRESH NOTIFICATIONS when modal opens — always show latest server-enriched data
  useEffect(() => {
    if (!showNotifications || !user) return;
    (async () => {
      try {
        try {
          const token = await getAccessToken();
          const feedResp = await fetch('/api/notifications/feed?limit=50', {
            headers: token ? { Authorization: `Bearer ${token}` } : {},
            credentials: 'include',
            cache: 'no-store',
          });
          if (feedResp.ok) {
            const feedJson = await feedResp.json();
            if (feedJson?.success && Array.isArray(feedJson.notifications)) {
              setNotifications(applyLocalNotificationReads(feedJson.notifications));
              return;
            }
          }
        } catch (_) {
          // Fall back to direct Supabase read below if feed endpoint is unreachable.
        }
        const { data: notifs, error } = await supabase
          .from('notifications')
          .select('*')
          .eq('user_id', user.id)
          .order('created_at', { ascending: false })
          .limit(50);
        if (error) {
          console.warn('[Social] Notification refresh error:', error);
          return;
        }
        const visibleNotifs = (notifs || []).filter((n) => isVisibleNotification(n, user.id));
        if (visibleNotifs.length === 0) {
          setNotifications([]);
          return;
        }

        // Enrich with actor profiles
        const actorIds = [
          ...new Set(
            visibleNotifs
              .map(
                (n) => n.data?.commenter_id || n.data?.actor_id || n.actor_id || n.data?.sender_id
              )
              .filter((id) => typeof id === 'string' && NOTIF_UUID_RE.test(id))
          ),
        ];
        let profileById = {};
        if (actorIds.length > 0) {
          const { data: profiles } = await supabase
            .from('profiles')
            .select('id, username, display_name, avatar_url')
            // in-list: bounded by the .limit(50) notification read above
            .in('id', actorIds);
          (profiles || []).forEach((p) => {
            profileById[p.id] = p;
          });
        }
        const SOCIAL_VERB = /^(commented|liked|replied|mentioned|shared|posted|started|sent|accepted|added|followed|invited|is\s+now|wants)/i;
        const enriched = visibleNotifs.map((n) => {
          const actorId =
            n.data?.commenter_id || n.data?.actor_id || n.actor_id || n.data?.sender_id;
          const profile = actorId ? profileById[actorId] : null;
          const personFromTitle = (() => {
            if (typeof n.title !== 'string') return null;
            const m = n.title.match(/^([A-Za-z][A-Za-z'\u2019-]*\s+[A-Za-z][A-Za-z'\u2019-]*)\s+(.*)$/);
            return m && SOCIAL_VERB.test(m[2]) ? m[1] : null;
          })();
          const displayName =
            n.data?.actor_name ||
            n.data?.sender_name ||
            personFromTitle ||
            n.title;
          const normalizedRead = n.read === true || n.is_read === true;
          const rawActorName = profile?.username || profile?.display_name || displayName;
          const fallbackRow = {
            ...n,
            read: normalizedRead,
            is_read: normalizedRead,
            title: typeof n.title === 'string'
              ? enforceNotificationTitleCase(formatNotificationDisplayText(n.title, n.type, n.data))
              : n.title,
            message: typeof n.message === 'string'
              ? enforceNotificationTitleCase(formatNotificationDisplayText(n.message, n.type, n.data))
              : n.message,
            actor_avatar_url: profile?.avatar_url || n.data?.actor_avatar || null,
            actor_name: profile?.username
              ? profile.username
              : enforceNotificationTitleCase(formatNotificationDisplayText(rawActorName, n.type, n.data)),
            actor_username: profile?.username || null,
          };
          return {
            ...fallbackRow,
            link: resolveNotificationRoute(fallbackRow),
          };
        });
        setNotifications(applyLocalNotificationReads(enriched));
      } catch (e) {
        console.warn('[Social] Notification refresh failed:', e);
      }
    })();
  }, [showNotifications, user, applyLocalNotificationReads]);

  // Bounded 15s revalidation of open/unknown owner operational alerts while drawer is open
  useEffect(() => {
    if (!showNotifications || !user?.id) return undefined;
    let cancelled = false;
    const refreshOpenOperationalAlerts = async () => {
      if (cancelled) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const pendingIds = unresolvedOwnerOperationalAlertIds(
        notificationsSnapshotRef.current,
        user.id
      );
      if (!pendingIds.length) return;
      try {
        const token = await getAccessToken();
        if (!token || cancelled) return;
        const resp = await fetch(`/api/notifications/feed?ids=${pendingIds.join(',')}`, {
          headers: { Authorization: `Bearer ${token}` },
          credentials: 'include',
        });
        if (!resp.ok || cancelled) return;
        const json = await resp.json();
        if (!json?.success || !Array.isArray(json.notifications) || cancelled) return;
        const byId = new Map(json.notifications.map((row) => [row.id, row]));
        setNotifications((prev) =>
          prev.map((item) => {
            const updated = byId.get(item.id);
            if (!updated) return item;
            const nextUnknownCount =
              updated.operationalResolution?.status === 'unknown'
                ? (item._unknownPollCount || 0) + 1
                : 0;
            const isRead =
              item.read === true ||
              item.is_read === true ||
              locallyReadIdsRef.current.has(item.id) ||
              updated.read === true ||
              updated.is_read === true;
            return {
              ...item,
              ...updated,
              read: isRead,
              is_read: isRead,
              ...(nextUnknownCount > 0
                ? { _unknownPollCount: nextUnknownCount }
                : { _unknownPollCount: undefined }),
            };
          })
        );
      } catch (_) {
        // Silent background poll: transient failure must never disrupt the drawer.
      }
    };
    const intervalId = window.setInterval(
      refreshOpenOperationalAlerts,
      ACTIVE_OPERATIONAL_ALERT_REFRESH_MS
    );
    return () => {
      cancelled = true;
      window.clearInterval(intervalId);
    };
  }, [showNotifications, user?.id]);

  //  AUTO-MARK NOTIFICATIONS AS READ when dropdown opens
  // BUG-04 FIX: Track per-ID reads so feed refresh cannot clobber optimistic/confirmed reads,
  // while newly loaded unreads arriving during the open cycle are still marked read once.
  const markReadFiredRef = useRef(false);
  useEffect(() => {
    // Reset the cycle guard when dropdown closes
    if (!showNotifications) {
      markReadFiredRef.current = false;
      markedInOpenCycleRef.current.clear();
      return;
    }
    if (!user || notifications.length === 0) return;
    const unreadIds = notifications
      .filter((n) => !(n.read || n.is_read) && !markedInOpenCycleRef.current.has(n.id))
      .map((n) => n.id);
    if (unreadIds.length === 0) return; // Nothing new to mark — skip entirely
    markReadFiredRef.current = true;
    unreadIds.forEach((id) => {
      markedInOpenCycleRef.current.add(id);
      locallyReadIdsRef.current.add(id);
    });
    // BUG-25 FIX: Was marking read directly via Supabase client (bypassed server cache).
    // Now uses mark-read API so server-side feed cache is invalidated on write.
    (async () => {
      try {
        const accessToken = getAccessToken();
        if (!accessToken) {
          unreadIds.forEach((id) => {
            markedInOpenCycleRef.current.delete(id);
            locallyReadIdsRef.current.delete(id);
          });
          return;
        }
        const res = await fetch('/api/notifications/mark-read', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${accessToken}`,
          },
          body: JSON.stringify({ ids: unreadIds }),
        });
        const receipt = await res.json().catch(() => null);
        if (!res.ok || receipt?.success !== true) {
          throw new Error(receipt?.error || `mark-read HTTP ${res.status}`);
        }
        const markedSet = new Set(unreadIds);
        setNotifications((prev) =>
          prev.map((n) => (markedSet.has(n.id) ? { ...n, read: true, is_read: true } : n))
        );
        // Sync: tell other tabs + header to update badge count only after DB confirms
        broadcastSync('smarter_poker_notif_sync', { action: 'refresh_notifications', tabId: BROADCAST_TAB_ID });
        eventBus.emit(
          EventType.NOTIFICATIONS_READ,
          { count: unreadIds.length },
          'SocialNotifDropdown'
        );
        busEmit.dataMutated('notifications');
      } catch (e) {
        markReadFiredRef.current = false;
        unreadIds.forEach((id) => {
          markedInOpenCycleRef.current.delete(id);
          locallyReadIdsRef.current.delete(id);
        });
        console.warn('[Social] Notification mark-read failed:', e);
        toast.error('Could Not Mark Notifications Read. Please Try Again.');
      }
    })();
  }, [showNotifications, notifications, user]);

  const loadFeed = async (offset = 0, append = false) => {
    // Always keep ref up-to-date so BroadcastChannel listeners get the fresh closure
    loadFeedRef.current = loadFeed;
    const request = feedRequestGuardRef.current.begin({ append });
    // A full refresh owns the snapshot. Ignore a stale-cursor append until it
    // finishes instead of letting the append race and resurrect removed rows.
    if (!request) return;
    let authUserId = null;
    try {
      // BUG-03 FIX: on a full refresh (not append), reset offset state + clear seen-post cache
      // Without this: loadMorePosts() uses stale feedOffsetRef, and old posts get -30 penalty score on re-render
      if (!append) {
        setFeedOffset(0);
        seenPostIdsRef.current = new Set();
        feedCarryRef.current = [];
      }
      if (append) setLoadingMore(true);

      // Read user ID from localStorage (avoids getSession AbortError)
      try {
        const explicitAuth = localStorage.getItem('smarter-poker-auth');
        if (explicitAuth) {
          authUserId = JSON.parse(explicitAuth)?.user?.id || null;
        }
        if (!authUserId) {
          const sbKeys = Object.keys(localStorage || {}).filter(
            (k) => k.startsWith('sb-') && k.endsWith('-auth-token')
          );
          if (sbKeys.length > 0) {
            const tokenData = JSON.parse(localStorage.getItem(sbKeys[0]) || '{}');
            authUserId = tokenData?.user?.id || null;
          }
        }
      } catch (e) {
        console.warn('[App] Handled exception:', e?.message || e);
      }

      // ⚡ PERF: Fetch social graph ONCE, cache in refs for all subsequent scroll pages
      let friendIds = friendIdsRef.current;
      let followingIds = followingIdsRef.current;

      if (authUserId && !socialGraphLoadedRef.current) {
        socialGraphLoadedRef.current = true;
        try {
          const [{ data: friendships }, { data: follows }] = await Promise.all([
            supabase
              .from('friendships')
              .select('user_id, friend_id')
              .or(`user_id.eq.${authUserId},friend_id.eq.${authUserId}`)
              .eq('status', 'accepted'),
            supabase.from('social_follows').select('following_id').eq('follower_id', authUserId),
          ]);
          if (friendships)
            friendIds = [
              ...new Set(
                friendships.map((f) => (f.user_id === authUserId ? f.friend_id : f.user_id))
              ),
            ];
          if (follows) followingIds = follows.map((f) => f.following_id);
          friendIdsRef.current = friendIds;
          followingIdsRef.current = followingIds;
        } catch (e) {
          socialGraphLoadedRef.current = false;
          console.warn('[Social] Social graph fetch failed:', e);
        }
      }

      const prioritySet = new Set([...friendIds, ...followingIds]);

      // ─────────────────────────────────────────────────────────────────────
      // ⚡ UNIFIED API CALL: 1 round trip = posts + author profiles + bookmarks
      //    Previously: 3 sequential client→Supabase fetches (~240ms+)
      //    Now: 1 server-side Next.js API call with service role key (~60-80ms)
      // ─────────────────────────────────────────────────────────────────────
      // No user_id param: /api/social/feed ignores it and derives identity from
      // the JWT (pages/_app.js injects the bearer token globally). All it did was
      // put a user UUID into every CDN and access log line.
      // Phase 8.1: one row sequence per tab, plus the ids this client already
      // holds so the server consumes them instead of returning them again.
      const tab = normalizeFeedTab(feedTabRef.current);
      const excludeIds = feedExcludeIds();
      const apiUrl =
        `/api/social/feed?offset=${offset}&limit=${POSTS_PER_PAGE}&tab=${tab}` +
        (excludeIds.length > 0 ? `&exclude=${excludeIds.join(',')}` : '');
      const feedToken = getAccessToken();
      const response = await fetch(apiUrl, {
        cache: 'no-store',
        signal: request.signal,
        headers: {
          Accept: 'application/json',
          ...(feedToken ? { Authorization: `Bearer ${feedToken}` } : {}),
        },
      });

      if (!response.ok) {
        throw new Error(`Feed API error: ${response.status}`);
      }

      const {
        posts: rawPosts,
        hasMore,
        nextOffset,
        partial,
        ranked,
        carry,
      } = await response.json();
      // Browsers and service workers are allowed to resolve a fetch after an
      // abort. Sequence identity is the final guard against stale state.
      if (!request.isCurrent()) return;
      const rawContinuation = Number(nextOffset);
      if (Number.isFinite(rawContinuation) && rawContinuation >= 0) {
        setFeedOffset(rawContinuation);
      }

      // Pagination state
      if (!rawPosts || rawPosts.length === 0) {
        if (partial === true && hasMore === true && rawContinuation > offset) {
          // The server consumed its bounded unsafe-row scan without finding a
          // displayable post. Continue from the exact raw offset; resetting to
          // zero here creates a permanent rescan loop on hostile datasets.
          setHasMorePosts(true);
          setTimeout(() => {
            if (request.isCurrent()) {
              loadFeedRef.current?.(rawContinuation, append);
            }
          }, 0);
        } else if (feedCycleRef.current < MAX_FEED_CYCLES) {
          setFeedCycle((prev) => prev + 1);
          setFeedOffset(0);
        } else {
          setHasMorePosts(false);
        }
      } else {
        setHasMorePosts(hasMore !== false);
      }

      if (!rawPosts?.length) return;

      // ── Client-side ranking (uses cached social graph — zero extra fetches) ──
      const now = Date.now();
      const calculatePostScore = (post) => {
        let score = 0;
        if (friendIds.includes(post.authorId)) score += 100;
        else if (followingIds.includes(post.authorId)) score += 50;
        score += Math.min((post.likeCount || 0) * 2, 30);
        score += Math.min((post.commentCount || 0) * 3, 30);
        score += Math.min((post.shareCount || 0) * 4, 20);
        const ageHours = (now - new Date(post.createdAt).getTime()) / 3600000;
        if (ageHours < 6) score += 50;
        else if (ageHours < 24) score += 40;
        else if (ageHours < 72) score += 20;
        score -= Math.min((ageHours / 24) * 2, 20);
        if (seenPostIdsRef.current.has(post.id)) score -= 30;
        score += Math.random() * 30 - 15;
        return score;
      };

      // Enrich + rank (API already returns profiles & likes embedded)
      const formattedPosts = rawPosts.map((p) => ({
        ...p,
        _interactionStateVerified: true,
        timeAgo: timeAgo(p.createdAt),
        isPriority: prioritySet.has(p.authorId),
        isSuggested: feedCycleRef.current > 0,
        isFriend: friendIds.includes(p.authorId),
        isFollowing: followingIds.includes(p.authorId),
        score: calculatePostScore(p),
      }));

      // Phase 8.1: a ranked page (a signed-in viewer whose played-with call
      // succeeded) keeps the server order; the score sort is today's fallback
      // and still runs whenever the field is absent or false.
      if (ranked !== true) formattedPosts.sort((a, b) => b.score - a.score);

      // Track seen post IDs (ref = no re-render)
      formattedPosts.forEach((p) => seenPostIdsRef.current.add(p.id));
      // The server echoes the ids it returned (carry); the last two pages
      // become the next exclude=. Without the field there is no exclude.
      if (Array.isArray(carry)) {
        const carried = carry.filter((id) => typeof id === 'string' && id);
        feedCarryRef.current = [...feedCarryRef.current, carried].slice(-2);
      }

      // Cache author profiles in IndexedDB for instant avatar render next visit
      const profileMap = {};
      formattedPosts.forEach((p) => {
        if (p.authorId && p.author) profileMap[p.authorId] = p.author;
      });
      if (Object.keys(profileMap).length > 0) feedCache.setProfiles(profileMap);

      if (!append) {
        const requestedPostId = Array.isArray(router.query.post)
          ? router.query.post[0]
          : router.query.post;
        if (
          requestedPostId
          && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(requestedPostId))
          && deepLinkPostRef.current?.id !== requestedPostId
          && !formattedPosts.some((post) => post.id === requestedPostId)
        ) {
          try {
            const linkedPost = await fetchBrowserPost(String(requestedPostId));
            const formatted = formatDeepLinkPost(linkedPost);
            if (formatted) {
              deepLinkPostRef.current = formatted;
              processedPostIdRef.current = requestedPostId;
            }
          } catch (e) {
            console.warn('[post param] loadFeed pin failed:', e);
          }
        }
      }

      if (append) {
        // Appends de-duplicate by id: raw-offset drift can hand back a row
        // this client already holds, and a repeated key remounts a card.
        setPosts((prev) => {
          const held = new Set(prev.map((x) => x.id));
          const fresh = [];
          for (const row of formattedPosts) {
            if (held.has(row.id)) continue;
            held.add(row.id);
            fresh.push(row);
          }
          return [...prev, ...fresh];
        });
      } else {
        const pinned = deepLinkPostRef.current;
        setPosts(
          pinned
            ? [pinned, ...formattedPosts.filter((x) => x.id !== pinned.id)]
            : formattedPosts
        );
      }

      // Batch-prefill the ArticleCard link-preview cache for every post that
      // has a link URL.  A single POST /api/link-preview/batch replaces what
      // (N+1 API Call at /api/link-preview?url=* on /hub/social-media, 2026-09-10).
      const linkUrls = formattedPosts
        .map((p) => p.link_url || p.linkUrl)
        .filter(Boolean);
      if (linkUrls.length > 0) {
        prewarmLinkPreviews(linkUrls).catch(() => {
          // Non-fatal — individual ArticleCards fall back to their own single-URL fetch
        });
      }
    } catch (e) {
      if (e?.name === 'AbortError' || !request.isCurrent()) return;
      console.warn('[Social] Feed error:', e);
      // A network drop invalidates the whole authorization-bearing snapshot.
      // Realtime delivery can stop after a post becomes private, so retaining
      // even cached text/image rows here could disclose revoked content.
      setPosts([]);
      feedCache.invalidatePosts(authUserId);
    } finally {
      const wasCurrent = request.isCurrent();
      request.finish();
      if (wasCurrent) setLoadingMore(false);
    }
  };

  // Phase 8.1: a tab change is a full refresh from offset 0 (loadFeed already
  // resets the offset, the seen Set and the carry list). The pill count
  // belongs to the tab that was loaded, so it starts over too.
  const handleFeedTabChange = (next) => {
    const tab = normalizeFeedTab(next);
    if (tab === feedTabRef.current) return;
    feedTabRef.current = tab;
    setFeedTab(tab);
    try {
      localStorage.setItem(FEED_TAB_STORAGE_KEY, tab);
    } catch (_) {
      /* storage unavailable: the tab still switches for this visit */
    }
    setNewPostsCount(0);
    loadFeed(0, false);
  };

  // ♾️ INFINITE SCROLL: Refs to avoid stale closures in IntersectionObserver
  const feedOffsetRef = useRef(feedOffset);
  const hasMorePostsRef = useRef(hasMorePosts);
  const loadingMoreRef = useRef(loadingMore);
  // feedCycle needs the same treatment as the three above and was missed:
  // loadMoreCallbackRef is a useCallback([]), so the loadFeed it reaches is the
  // one from the first render, where feedCycle is frozen at 0 forever. That made
  // MAX_FEED_CYCLES unreachable, hasMorePosts never went false, and the
  // "You're All Caught Up!" state never rendered - the feed just looped.
  const feedCycleRef = useRef(feedCycle);

  // Keep refs in sync with state
  useEffect(() => {
    feedCycleRef.current = feedCycle;
  }, [feedCycle]);
  useEffect(() => {
    feedOffsetRef.current = feedOffset;
  }, [feedOffset]);
  useEffect(() => {
    hasMorePostsRef.current = hasMorePosts;
  }, [hasMorePosts]);
  useEffect(() => {
    loadingMoreRef.current = loadingMore;
  }, [loadingMore]);

  // ♾️ INFINITE SCROLL: Load more posts when scrolling
  const loadMorePosts = async () => {
    if (typeof window !== 'undefined' && window.localStorage?.getItem('social_debug') === '1')
      console.log(
        '[Social] loadMorePosts called, loadingMore:',
        loadingMoreRef.current,
        'hasMorePosts:',
        hasMorePostsRef.current
      );
    if (loadingMoreRef.current || !hasMorePostsRef.current) return;
    const newOffset = feedOffsetRef.current;
    if (typeof window !== 'undefined' && window.localStorage?.getItem('social_debug') === '1')
      console.log('[Social] Loading more from offset:', newOffset);
    setFeedOffset(newOffset);
    await loadFeed(newOffset, true);
  };

  // ♾️ INFINITE SCROLL: Store observer in ref to avoid recreating
  const observerRef = useRef(null);

  // ♾️ INFINITE SCROLL: Callback ref that attaches observer immediately when element mounts
  const loadMoreCallbackRef = useCallback((node) => {
    // Cleanup previous observer if any
    if (observerRef.current) {
      observerRef.current.disconnect();
      observerRef.current = null;
    }

    // If node is null (unmounting), we're done
    if (!node) {
      if (typeof window !== 'undefined' && window.localStorage?.getItem('social_debug') === '1')
        console.log('[Social] Sentinel unmounted, observer disconnected');
      return;
    }

    if (typeof window !== 'undefined' && window.localStorage?.getItem('social_debug') === '1')
      console.log('[Social] ✅ Sentinel mounted! Attaching IntersectionObserver...');

    // Create and attach new observer
    observerRef.current = new IntersectionObserver(
      (entries) => {
        if (entries[0].isIntersecting) {
          if (typeof window !== 'undefined' && window.localStorage?.getItem('social_debug') === '1')
            console.log('[Social] Sentinel visible! Calling loadMorePosts...');
          loadMorePosts();
        }
      },
      { threshold: 0.1, rootMargin: '600px' } // Pre-fetch 600px before bottom — feels instant
    );

    observerRef.current.observe(node);
  }, []); // Empty deps - uses refs for current values

  const handlePost = async (
    content,
    urls,
    type,
    mentions = [],
    linkPreview = null,
    visibility = 'public',
    thumbnailUrl = null,
    pokerContentConfirmed = false,
    reelPublicationIntentId = null
  ) => {
    if (typeof window !== 'undefined' && window.localStorage?.getItem('social_debug') === '1')
      console.log('[Social]  handlePost called with:', {
        content: content?.substring(0, 50),
        urls,
        type,
        mentions,
        hasLinkPreview: !!linkPreview,
      });
    if (typeof window !== 'undefined' && window.localStorage?.getItem('social_debug') === '1')
      console.log('[Social]  linkPreview FULL OBJECT:', JSON.stringify(linkPreview, null, 2));
    if (typeof window !== 'undefined' && window.localStorage?.getItem('social_debug') === '1')
      console.log('[Social]  User state:', { id: user?.id, name: user?.name, hasUser: !!user });

    if (!user?.id) {
      console.warn('[Social] ❌ Cannot post: user.id is missing!', user);
      return false;
    }

    // Reels are an explicitly public, single-video publication. Defend this
    // boundary here as well as in the composer because callers can invoke
    // handlePost without going through the current checkbox UI.
    // pokerContentConfirmed carries the attested Reel topic ('poker' or
    // 'sports'); a legacy `true` means Poker.
    const reelTopic = pokerContentConfirmed ? normalizeUserReelTopic(pokerContentConfirmed) : null;
    if (pokerContentConfirmed && !reelTopic) {
      toast.error('Choose Poker Reels or Sports Reels before publishing.', 6000);
      return false;
    }
    const reelLabel = reelTopic ? `${USER_REEL_TOPIC_LABELS[reelTopic]} Reels` : 'Reels';
    if (pokerContentConfirmed && visibility !== 'public') {
      toast.error(`${reelLabel} are public. Change this post to Public before publishing.`, 6000);
      return false;
    }
    if (
      pokerContentConfirmed &&
      (type !== 'video' || !Array.isArray(urls) || urls.length !== 1)
    ) {
      toast.error(`${reelLabel} can publish exactly one video at a time.`, 6000);
      return false;
    }

    setIsPosting(true);

    // Check if posting as Club Page
    let identityStoredRaw = null;
    try {
      identityStoredRaw = localStorage.getItem('active-identity');
    } catch (e) {
      console.warn('[App] Handled exception:', e?.message || e);
    }
    let identityStored = null;
    try {
      identityStored = identityStoredRaw ? JSON.parse(identityStoredRaw) : null;
    } catch (e) {
      console.warn('[App] Handled exception:', e?.message || e);
    }
    const isClubPost = identityStored?.mode === 'club' && identityStored?.clubPage?.id;

    try {
      if (isClubPost) {
        // ═══ CLUB PAGE POST — route through page posts API ═══
        const clubPageId = identityStored.clubPage.id;
        if (typeof window !== 'undefined' && window.localStorage?.getItem('social_debug') === '1')
          console.log(
            '[Social] 🏢 Posting as Club Page:',
            identityStored.clubPage.name,
            clubPageId
          );

        const token = getAccessToken();
        // REFUSED-WRITES-ARE-KEPT-AND-SENT-1: kept and sent again after a refusal (429).
        const { sendKeptWrite, keptWriteFailure } = await import('../../../src/lib/refusedRequest.mjs');
        const res = await sendKeptWrite('/api/social/pages/posts', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          body: JSON.stringify({
            page_id: clubPageId,
            author_id: user.id,
            content,
            content_type: type,
            media_urls: urls,
            visibility: visibility || 'public',
            // AUDIT-4 FIX (2026-04-30): include thumbnail_url. The
            // club-page path optimistically rendered the thumbnail
            // in the feed (line 5232) but NEVER persisted it via
            // the API. /api/social/pages/posts already destructures
            // and writes thumbnail_url, so the field was silently
            // dropped on the client side. Result: every club-page
            // video saved with thumbnail_url=null and the next
            // page load showed a black box until the video decoded.
            ...(thumbnailUrl ? { thumbnail_url: thumbnailUrl } : {}),
            ...(linkPreview
              ? {
                  link_preview: {
                    url: linkPreview.url || urls[0],
                    title: linkPreview.title || null,
                    description: linkPreview.description || null,
                    image: linkPreview.image || null,
                  },
                }
              : {}),
          }),
        });
        if (!res.ok) throw new Error(await keptWriteFailure(res, `Request failed (${res.status})`));
        const json = await res.json();
        if (!json.success) throw new Error(json.error || 'Failed to post as club');

        if (typeof window !== 'undefined' && window.localStorage?.getItem('social_debug') === '1')
          console.log('[Social] ✅ Club page post created:', json.data?.id);

        // Add to feed with club identity
        setPosts((prev) => [
          {
            id: json.data?.id || Date.now(),
            authorId: user.id,
            content,
            contentType: type,
            mediaUrls: urls,
            likeCount: 0,
            commentCount: 0,
            shareCount: 0,
            // RACE FIX (2026-04-29): propagate thumbnail_url so the
            // freshly-posted video shows a thumbnail immediately
            thumbnailUrl: thumbnailUrl || null,
            thumbnail_url: thumbnailUrl || null,
            reactions: [],
            timeAgo: 'Just now',
            isLiked: false,
            isBookmarked: false,
            justPosted: true,
            // Link metadata for ArticleCard rendering
            link_url: linkPreview?.url || null,
            link_title: linkPreview?.title || null,
            link_description: linkPreview?.description || null,
            link_image: linkPreview?.image || null,
            link_site_name: linkPreview?.domain || null,
            author: {
              name: identityStored.clubPage.name,
              username: null,
              avatar: identityStored.clubPage.avatar_url,
            },
            isClubPagePost: true,
            clubPageId: clubPageId,
          },
          ...prev,
        ]);

        window.scrollTo({ top: 0, behavior: 'smooth' });
        toast.success(`Posted as ${identityStored.clubPage.name}!`, 2000);
        busEmit.dataMutated('social');
        busEmit.socialPostCreated(json.data?.id, user.id);
        broadcastSync('smarter_poker_social_sync', {
          action: 'refresh_feed',
          tabId: BROADCAST_TAB_ID,
        });
        return true;
      }

      // ═══ PERSONAL POST — use fn_create_social_post RPC (supports thumbnail_url, achievement_data) ═══
      // Build link metadata for achievement_data field
      let achievementData = null;
      if (linkPreview) {
        if (typeof window !== 'undefined' && window.localStorage?.getItem('social_debug') === '1')
          console.log('[Social]  Adding link metadata from preview:', linkPreview);
        achievementData = JSON.stringify({
          link_url: linkPreview.url || urls[0],
          link_title: linkPreview.title || null,
          link_description: linkPreview.description || null,
          link_image: linkPreview.image || null,
          link_site_name: linkPreview.domain || null,
        });
      }

      if (typeof window !== 'undefined' && window.localStorage?.getItem('social_debug') === '1')
        console.log('[Social]  Calling fn_create_social_post with:', {
          content: content?.substring(0, 50),
          type,
          urlCount: urls.length,
          hasThumbnail: !!thumbnailUrl,
        });

      // AUDIT-15 (2026-04-30 per Dan: "JUST GIVE ME THE FUCKING ABILITY
      // TO POST VIDEOS"): The most common cause of 'Unable to post at
      // this time' on mobile after a long upload is JWT expiration.
      // Video upload can take 30s-3min. During that window the
      // Supabase JS SDK auto-refresh may not run if the tab was
      // backgrounded (iOS aggressively suspends background timers).
      // Result: by the time we call fn_create_social_post, the
      // session is expired → role='anon' → RPC returns 'forbidden:
      // anonymous callers cannot create posts' and the user sees a
      // generic 'Unable to post' banner.
      //
      // Fix: ensure the session is fresh BEFORE the post-create call.
      // getSession() auto-refreshes if the token is within 60s of
      // expiry. If refresh fails (e.g., refresh token revoked),
      // surface a clear 'session expired, please log in again' message
      // instead of the cryptic generic banner.
      // AUDIT-17: timeout-guarded session refresh. Bare getSession()
      // can hang forever on iPhone Safari if a stale tab is holding
      // the navigator.locks lock. Race against a 4s timer; if the
      // SDK doesn't respond, fall through to localStorage-only check
      // (same approach bgUpload._ensureBearer takes for the same
      // reason). Never hang the post on an SDK lock.
      try {
        const _withTimeout = (p, ms, label) =>
          Promise.race([
            p,
            new Promise((_, rej) =>
              setTimeout(() => rej(new Error(`${label} timed out after ${ms}ms`)), ms)
            ),
          ]);
        // AUDIT-18: a JWT in localStorage may be shape-valid but
        // expired — accepting it leads fn_create_social_post to
        // see role='anon' and return 'forbidden'. Validate exp
        // claim (same pattern as bgUpload._isFreshJWT) so the
        // localStorage fast-path only applies when the token is
        // genuinely fresh; otherwise fall through to refreshSession.
        const _isFreshJwt = (tok) => {
          if (typeof tok !== 'string') return false;
          const parts = tok.split('.');
          if (parts.length !== 3) return false;
          try {
            const b64 = parts[1].replace(/-/g, '+').replace(/_/g, '/');
            const pad = b64.length % 4 ? '='.repeat(4 - (b64.length % 4)) : '';
            const json =
              typeof atob === 'function'
                ? atob(b64 + pad)
                : Buffer.from(b64 + pad, 'base64').toString('utf-8');
            const payload = JSON.parse(json);
            if (typeof payload.exp !== 'number') return false;
            return payload.exp > Math.floor(Date.now() / 1000) + 30; // 30s skew
          } catch (_) {
            return false;
          }
        };
        let sessionOk = false;
        try {
          const { data } = await _withTimeout(supabase.auth['getSession'](), 4000, 'getSession');
          sessionOk = _isFreshJwt(data?.session?.access_token);
        } catch (lockErr) {
          console.warn('[Social] getSession timed out:', lockErr?.message);
        }
        if (!sessionOk) {
          try {
            const raw = localStorage.getItem('smarter-poker-auth');
            if (raw) {
              const parsed = JSON.parse(raw);
              if (_isFreshJwt(parsed?.access_token)) sessionOk = true;
            }
          } catch (_) {}
        }
        if (!sessionOk) {
          try {
            const { data: refreshed } = await _withTimeout(
              supabase.auth['refreshSession'](),
              4000,
              'refreshSession'
            );
            if (_isFreshJwt(refreshed?.session?.access_token)) sessionOk = true;
          } catch (refreshErr) {
            console.warn('[Social] refreshSession timed out:', refreshErr?.message);
          }
        }
        if (!sessionOk) {
          throw new Error('Your session has expired. Please refresh the page or log in again.');
        }
      } catch (sessionErr) {
        // If we genuinely can't recover a session, fail fast with the clear msg.
        // (Lock timeouts above are caught and don't bubble — only an explicit
        // 'session expired' throw lands here.)
        throw new Error(sessionErr?.message || 'Your session has expired. Please log in again.');
      }

      const submittedVideoUrl =
        type === 'video' && urls.length > 0
          ? urls.find(
              (url) =>
                url.includes('.mp4') ||
                url.includes('.webm') ||
                url.includes('.mov') ||
                url.includes('video') ||
                !url.match(/\.(jpg|jpeg|png|gif|webp)$/i)
            ) || urls[0]
          : null;
      const submittedVideoProvenance = submittedVideoUrl
        ? buildUserVideoProvenance(
            submittedVideoUrl,
            'social_post',
            reelTopic || 'unknown',
            user.id
          )
        : null;

      // Topic-attested (Poker or Sports) videos use the atomic post+Reel boundary. Generic
      // videos remain ordinary posts with topic=unknown until classified.
      let data = null;
      let rpcResult = null;
      let atomicReelId = null;
      if (submittedVideoUrl && reelTopic) {
        let publication;
        if (reelPublicationIntentId) {
          const publicationResult = await retryUserReelPublication({
            supabase,
            storage: window.localStorage,
            userId: user.id,
            intentId: reelPublicationIntentId,
            attemptKind: 'initial',
            eventTarget: window,
          });
          if (publicationResult.status !== 'published') {
            throw new Error(
              publicationResult.error
              || 'Your video is uploaded safely and is waiting to finish publishing.',
            );
          }
          publication = {
            social_post_id: publicationResult.publication.socialPostId,
            social_reel_id: publicationResult.publication.socialReelId,
          };
        } else {
          const { data: publicationRows, error: publicationError } = await supabase.rpc(
            'publish_user_video_reel',
            {
              p_video_url: submittedVideoUrl,
              p_topic: reelTopic,
              p_topic_confirmed: true,
              p_caption: content || null,
              p_thumbnail_url: thumbnailUrl || null,
              p_visibility: 'public',
            }
          );
          publication = Array.isArray(publicationRows)
            ? publicationRows[0]
            : publicationRows;
          if (
            publicationError
            || !publication?.social_post_id
            || !publication?.social_reel_id
          ) {
            throw publicationError || new Error('Atomic Reel publication returned incomplete lineage');
          }
        }
        data = { id: publication.social_post_id };
        atomicReelId = publication.social_reel_id;
      } else {
        const { data: genericRpcResult, error: rpcError } = await supabase.rpc(
          'fn_create_social_post',
          {
            p_author_id: user.id,
            p_content: content || '',
            p_content_type: type,
            p_media_urls: urls,
            p_visibility: visibility || 'public',
            p_achievement_data: achievementData,
            p_thumbnail_url: thumbnailUrl || null,
          }
        );
        rpcResult = genericRpcResult;

        if (rpcError || !rpcResult?.success || !rpcResult?.id) {
          const rpcReason = rpcError?.message || rpcResult?.error || 'unknown RPC failure';
          console.warn('[Social] Post RPC acknowledgement was not confirmed:', rpcReason);
          throw new Error(
            `Post creation could not be confirmed (${rpcReason}). Refresh your feed before retrying.`
          );
        }
        data = rpcResult; // { success: true, id: uuid }
      }

      if (!data?.id) {
        throw new Error('Post creation returned no confirmed ID');
      }

      if (typeof window !== 'undefined' && window.localStorage?.getItem('social_debug') === '1')
        console.log('[Social] ✅ Post created successfully:', data.id);

      // ═══ PRIMARY SUCCESS: Add to feed IMMEDIATELY ═══
      // This must happen before ANY secondary operations (mentions, reels)
      // so that failures in those don't prevent the post from appearing.
      //
      // PHASE-A (2026-05-03): the RPC now returns a hydrated payload
      // (id, author_id, content, content_type, created_at, media_urls,
      // thumbnail_url, like_count, comment_count). Use it directly when
      // available so the optimistic card matches what the realtime sub
      // will deliver moments later — eliminating the brief flicker where
      // the card's timestamp jumps from "Just now" to the real time and
      // counts re-zero.
      const hydrated = rpcResult && rpcResult.success ? rpcResult : null;
      setPosts((prev) => [
        {
          id: data.id,
          authorId: user.id,
          content,
          contentType: type,
          mediaUrls: urls,
          likeCount: 0,
          commentCount: 0,
          shareCount: 0,
          // Use the RPC's NOW() timestamp when available so the realtime
          // INSERT event from the same row doesn't reorder the feed.
          created_at: hydrated?.created_at || new Date().toISOString(),
          createdAt: hydrated?.created_at || new Date().toISOString(),
          // Mirror DB shape for code paths that key off snake_case.
          author_id: user.id,
          content_type: type,
          media_urls: urls,
          like_count: hydrated?.like_count ?? 0,
          comment_count: hydrated?.comment_count ?? 0,
          // RACE FIX (2026-04-29): include thumbnailUrl in BOTH camelCase and
          // snake_case so the SmarterPokerStyleCard's `post.thumbnail_url`
          // lookup hits on the just-posted video. Without this, the freshly
          // posted video shows as a black box with a play button until the
          // feed reloads from /api/social/feed.
          thumbnailUrl: thumbnailUrl || null,
          thumbnail_url: thumbnailUrl || null,
          reactions: [],
          timeAgo: 'Just now',
          isLiked: false,
          isBookmarked: false,
          justPosted: true, // Mark as just posted for highlight
          // Link metadata for ArticleCard rendering (parity with club page posts + loadFeed)
          link_title: linkPreview?.title || null,
          link_description: linkPreview?.description || null,
          link_image: linkPreview?.image || null,
          link_site_name: linkPreview?.domain || null,
          ...(submittedVideoProvenance || {}),
          link_url: atomicReelId ? `/hub/reels?id=${atomicReelId}` : linkPreview?.url || null,
          author: { name: user.name, username: user.username, avatar: user.avatar },
        },
        ...prev,
      ]);

      // Scroll to top of feed so user sees their new post immediately (SmarterPoker behavior)
      window.scrollTo({ top: 0, behavior: 'smooth' });

      // Show success toast + audio chirp (Dan request 2026-04-29)
      // Lightweight WebAudio "ding" — no asset dependency, no preload step.
      try {
        if (typeof window !== 'undefined' && window.AudioContext) {
          const ac = new (window.AudioContext || window.webkitAudioContext)();
          const o = ac.createOscillator();
          const g = ac.createGain();
          o.connect(g);
          g.connect(ac.destination);
          o.type = 'sine';
          o.frequency.setValueAtTime(880, ac.currentTime); // A5
          o.frequency.exponentialRampToValueAtTime(1320, ac.currentTime + 0.12); // E6 — bright "chirp up"
          g.gain.setValueAtTime(0.0001, ac.currentTime);
          g.gain.exponentialRampToValueAtTime(0.18, ac.currentTime + 0.02);
          g.gain.exponentialRampToValueAtTime(0.0001, ac.currentTime + 0.18);
          o.start();
          o.stop(ac.currentTime + 0.2);
          setTimeout(() => {
            try {
              ac.close();
            } catch (_) {}
          }, 400);
        }
      } catch (_) {
        /* audio is a nice-to-have, never block the post */
      }
      toast.success('Posted Successfully!', 2000);
      busEmit.dataMutated('social');
      busEmit.socialPostCreated(data.id, user.id);
      broadcastSync('smarter_poker_social_sync', {
        action: 'refresh_feed',
        tabId: BROADCAST_TAB_ID,
      });

      // ═══ SECONDARY OPERATIONS (isolated — failure must NOT affect post UX) ═══
      try {
        // Insert mentions if any
        if (mentions.length > 0 && data?.id) {
          // Look up user IDs for mentioned usernames
          const { data: mentionedUsers } = await supabase
            .from('profiles')
            .select('id, username')
            // Deduplicated and capped like comment mentions (URL limit).
            .in('username', [...new Set(mentions)].slice(0, 50));

          if (mentionedUsers?.length > 0) {
            const mentionInserts = mentionedUsers.map((u) => ({
              post_id: data.id,
              mentioned_user_id: u.id,
              mentioned_by_id: user.id,
            }));
            const { error: err_mentions_zgy35 } = await supabase.from('mentions').insert(mentionInserts);
            if (err_mentions_zgy35) console.warn('[Supabase] Silent mutation failed in mentions:', err_mentions_zgy35.message);
          }
        }

        // Video-to-Reel creation is part of the post transaction. Never add a
        // second best-effort Reel write here: it can orphan public media when
        // post privacy or deletion changes.
      } catch (secondaryErr) {
        console.warn('[App] Handled exception:', secondaryErr?.message || secondaryErr);
      }

      return true;
    } catch (e) {
      // AUDIT-14 (2026-04-30 per Dan: "Unable to post at this time" with
      // no further detail). The previous catch swallowed the actual
      // error message and returned false → SharedPostCreator showed the
      // generic 'Unable to post at this time. Please try again later.'
      // banner with no clue what actually broke. Surface the real error
      // via toast.error AND console.error so Dan can read what failed
      // on the next attempt. Most common causes:
      //   • RLS denied on fn_create_social_post (auth.uid() check fails)
      //   • Token expired between upload and post
      //   • Network failure mid-RPC
      const msg = e?.message || e?.error_description || String(e) || 'unknown';
      console.error('[Social] Post error:', e);
      try {
        toast.error(`Post failed: ${String(msg).slice(0, 200)}`, 8000);
      } catch (_) {}
      return false;
    } finally {
      setIsPosting(false);
    }
  };

  const handleLike = async (postId, type) => {
    if (!user?.id) return;
    try {
      if (!type) {
        // Unlike: remove from social_likes
        // DB trigger (trig_sync_like_count) handles like_count decrement atomically — no RPC needed
        const { error } = await supabase
          .from('social_likes')
          .delete()
          .eq('post_id', postId)
          .eq('user_id', user.id);
        if (error) throw new Error(error.message);

        // Notify other views/tabs of unlike
        busEmit.socialPostLiked(postId, user.id, { added: false, reactionType: null });
      } else {
        // Like: write to social_likes with reaction_type
        // DB trigger (trig_sync_like_count) handles like_count increment atomically — no RPC needed
        const { data: existing } = await supabase
          .from('social_likes')
          .select('id')
          .eq('post_id', postId)
          .eq('user_id', user.id)
          .maybeSingle();

        if (!existing) {
          const { error } = await supabase.from('social_likes').insert({
            post_id: postId,
            user_id: user.id,
            reaction_type: type || 'like',
          });
          if (error) throw new Error(error.message);

          // Notify other views/tabs of new like
          busEmit.socialPostLiked(postId, user.id, { added: true, reactionType: type || 'like' });
        } else {
          // Change reaction type on existing like (no count change — no INSERT/DELETE, no trigger)
          const { error: err_social_likes_x89sm } = await supabase
            .from('social_likes')
            .update({ reaction_type: type || 'like' })
            .eq('id', existing.id);
          if (err_social_likes_x89sm) console.warn('[Supabase] Silent mutation failed in social_likes:', err_social_likes_x89sm.message);

          // Notify other views/tabs of reaction swap (added:null = no count change)
          busEmit.socialPostLiked(postId, user.id, { added: null, reactionType: type || 'like' });
        }
      }
    } catch (e) {
      console.warn('[Social] handleLike error:', e.message);
      throw e; // Re-throw so PostCard can revert optimistic UI
    }
  };

  const handleDelete = async (id) => {
    if (!user?.id) return;
    setDeletePostId(id);
  };

  const confirmDeletePost = async () => {
    const id = deletePostId;
    if (!id) return;
    setDeletePostId(null);

    // Phase 2: Undo-delete — optimistically remove from UI, delay actual API call 5s
    const deletedPost = posts.find((p) => p.id === id);
    const deletedIndex = posts.findIndex((p) => p.id === id);
    setPosts((prev) => prev.filter((p) => p.id !== id));

    // Clear any existing undo timer
    if (undoDeleteRef.current) clearTimeout(undoDeleteRef.current);

    // Real Undo (2026-08-15 audit): the dialog promised an undo that never
    // existed. Tapping the toast cancels the pending delete and restores.
    toast.action(
      'Post deleted - tap to undo',
      () => {
        if (undoDeleteRef.current) {
          clearTimeout(undoDeleteRef.current);
          undoDeleteRef.current = null;
        }
        if (deletedPost) {
          setPosts((prev) => {
            if (prev.some((p) => p.id === deletedPost.id)) return prev;
            const updated = [...prev];
            updated.splice(Math.min(deletedIndex, updated.length), 0, deletedPost);
            return updated;
          });
        }
      },
      'success',
      5000
    );

    // Schedule actual deletion after 5s
    undoDeleteRef.current = setTimeout(async () => {
      undoDeleteRef.current = null;
      try {
        const token = getAccessToken();
        if (!token) {
          console.warn('[Delete] No auth token');
          return;
        }
        const response = await fetch('/api/posts/delete', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ postId: id }),
        });
        const result = await response.json();
        if (!response.ok || result.error) {
          console.warn('[Delete] Server error:', result);
          // Restore on API failure
          if (deletedPost) {
            setPosts((prev) => {
              const updated = [...prev];
              updated.splice(Math.min(deletedIndex, updated.length), 0, deletedPost);
              return updated;
            });
          }
          toast.error(result.error || 'Failed to delete post');
          return;
        }
        try {
          // invalidatePosts clears BOTH IndexedDB and localStorage — the old
          // localStorage-only clear let deleted posts reappear from IDB cache.
          await feedCache.invalidatePosts(user.id);
        } catch (e) {
          console.warn('[App] Handled exception:', e);
        }
        busEmit.dataMutated('social');
      } catch (e) {
        console.warn('[Delete] Error:', e);
        if (deletedPost) {
          setPosts((prev) => {
            const updated = [...prev];
            updated.splice(Math.min(deletedIndex, updated.length), 0, deletedPost);
            return updated;
          });
        }
        toast.error('Error deleting post');
      }
    }, 5000);

    // Expose undo: clicking anywhere before 5s restores the post
    // Post is removed from UI immediately. If the 5s timer completes, it's permanently deleted.
    // If they want to undo, they can re-navigate or refresh before 5s
  };

  const loadContacts = async (userId) => {
    try {
      // Step 1: Fetch all conversations the user is in (single query)
      const { data: myConvos } = await supabase
        .from('social_conversation_participants')
        .select('conversation_id, social_conversations(last_message_preview)')
        .eq('user_id', userId);
      if (!myConvos || myConvos.length === 0) return;

      // Step 2: Fetch the other participants in bounded batches. One IN list
      // of every conversation id passed the database gateway's URL limit for
      // busy agents (2026-11-06: ~1,000 ids = 39KB -> 400), leaving the
      // contacts rail empty. 100 UUIDs per request stays near 4KB.
      const conversationIds = [...new Set(myConvos.map((c) => c.conversation_id))];
      const allParts = [];
      for (let start = 0; start < conversationIds.length; start += 100) {
        const { data: batch, error: batchError } = await supabase
          .from('social_conversation_participants')
          .select('conversation_id, user_id')
          .in('conversation_id', conversationIds.slice(start, start + 100))
          .neq('user_id', userId);
        if (batchError) throw batchError;
        allParts.push(...(batch || []));
      }
      if (allParts.length === 0) return;

      // Build a map: conversation_id -> other user_id
      const convToUser = {};
      for (const p of allParts) {
        if (!convToUser[p.conversation_id]) convToUser[p.conversation_id] = p.user_id;
      }

      // Step 3: Batch-fetch all profiles in one query
      const uniqueUserIds = [...new Set(Object.values(convToUser || {}))];
      const profiles = [];
      for (let start = 0; start < uniqueUserIds.length; start += 100) {
        const { data: batch, error: profileError } = await supabase
          .from('profiles')
          .select('id, username')
          .in('id', uniqueUserIds.slice(start, start + 100));
        if (profileError) throw profileError;
        profiles.push(...(batch || []));
      }
      const profileMap = Object.fromEntries(profiles.map((p) => [p.id, p]));

      // Assemble contacts in-memory
      const list = myConvos.map((c) => {
        const otherUserId = convToUser[c.conversation_id];
        if (!otherUserId) return null;
        const prof = profileMap[otherUserId];
        return {
          id: otherUserId,
          name: prof?.username || 'Player',
          avatar: null,
          conversationId: c.conversation_id,
          lastMessage: c.social_conversations?.last_message_preview,
          online: false,
        };
      });
      setContacts(list.filter(Boolean));
    } catch (e) {
      console.warn(e);
    }
  };

  const handleSearch = (q) => {
    if (searchTimeout.current) clearTimeout(searchTimeout.current);
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    searchTimeout.current = setTimeout(async () => {
      try {
        const { data } = await supabase
          .from('profiles')
          .select('id, username')
          .ilike('username', `%${q}%`)
          .limit(10);
        if (data) setSearchResults(data.map((u) => ({ id: u.id, username: u.username })));
      } catch (e) {
        console.warn(e);
      }
    }, 300);
  };

  // Global search for users and posts
  const handleGlobalSearch = (query) => {
    setGlobalSearchQuery(query);
    if (globalSearchTimeout.current) clearTimeout(globalSearchTimeout.current);
    if (query.length < 2) {
      setGlobalSearchResults({ users: [], posts: [] });
      return;
    }
    setGlobalSearchLoading(true);
    globalSearchTimeout.current = setTimeout(async () => {
      try {
        // Search users (search both username and display_name)
        const { data: users } = await supabase
          .from('profiles')
          .select('id, username, avatar_url')
          .or(`username.ilike.%${query}%,display_name.ilike.%${query}%`)
          .limit(8);

        // Search posts
        const { data: posts } = await supabase
          .from('social_posts')
          .select('id, content, author_id, created_at')
          .ilike('content', `%${query}%`)
          .limit(5);

        // Get author info for posts
        let enrichedPosts = [];
        if (posts?.length) {
          const authorIds = [...new Set(posts.map((p) => p.author_id))];
          const { data: authors } = await supabase
            .from('profiles')
            .select('id, username')
            // in-list: bounded by the .limit(5) post search above
            .in('id', authorIds);
          const authorMap = Object.fromEntries((authors || []).map((a) => [a.id, a]));
          enrichedPosts = posts.map((p) => ({
            ...p,
            author: authorMap[p.author_id],
          }));
        }

        setGlobalSearchResults({
          users: users || [],
          posts: enrichedPosts,
        });
      } catch (e) {
        console.warn('Global search error:', e);
      }
      setGlobalSearchLoading(false);
    }, 300);
  };

  const handleOpenChat = (c) => {
    if (!c) return;
    // Deep-link to the unified messenger with compose mode — no local chat dock
    const targetUsername = c.username || c.name || c.id;
    if (targetUsername && c.id) {
      router.push(`/hub/messenger?compose=${encodeURIComponent(targetUsername)}&uid=${c.id}`);
    }
  };

  // Forward incoming messenger activity from the existing MessengerDockHost
  // listener (MESSENGER_ACTIVITY_EVENT) onto EventBus without opening a
  // duplicate unfiltered social_messages Postgres WAL subscription here.
  useEffect(() => {
    if (!user?.id || typeof window === 'undefined') return undefined;
    const onMessengerActivity = () => {
      eventBus.emit(EventType.MESSAGE_RECEIVED, { userId: user.id }, 'SocialMedia');
    };
    window.addEventListener(MESSENGER_ACTIVITY_EVENT, onMessengerActivity);
    return () => {
      window.removeEventListener(MESSENGER_ACTIVITY_EVENT, onMessengerActivity);
    };
  }, [user?.id]);

  // THE HEAD RENDERS IN BOTH BRANCHES (AEO phase 3, 2026-09-17). The skeleton
  // below returns before the head did, so a crawler and a signed-out reader
  // met it with the app's default head: no title, no description, no canonical
  // and no words. Measured on production this page returned 0 of each. Same
  // shape as the responsible gaming page, same fix.
  const head = (
    <SEOHead
      title="Poker Social Hub: Feed And Discussion"
      description="The Smarter.Poker Social Hub: Share Hands And Results, Follow Players You Play With, Join Discussions And Build A Poker Network. Free To Read And Free To Post. No Real-Money Gambling."
      canonical="/hub/social-media"
      jsonLd={SOCIAL_SCHEMA}
    />
  );
  // One element definition, mounted from mutually exclusive empty/populated
  // branches below. This preserves the populated-feed insertion point without
  // ever opening two 50-row readers or two realtime channels.
  const inlineReelsCarousel = <ReelsFeedCarousel key={SOCIAL_FEED_REELS_KEY} />;

  // Keep the navigation owner at the same keyed position under the same
  // parent through feed hydration. Remounting it after Escape detaches the
  // button that just received focus and can interrupt modal cleanup.
  const commandHeader = (
    <UniversalHeader
      key="social-command-header"
      pageDepth={1}
      onBackClick={showClubPages ? () => setShowClubPages(false) : undefined}
      showSearch={false}
      commandMenuOpen={commandMenuOpen}
      onCommandMenuOpenChange={setCommandMenuOpen}
    />
  );
  // Only show loading skeleton if intro is done and still loading
  if (loading )
    return (
      // No paddingBottom here: pages/_app.js mounts BottomNavSpacer after every
      // page, which is the one sanctioned bottom-nav clearance (PR #766, #992).
      <PageTransition>
      {head}
      {commandHeader}
      <div style={{ minHeight: '100dvh', background: C.bg }}>
        <style>{`
                @keyframes sf-shimmer {
                    0%   { background-position: -800px 0; }
                    100% { background-position: 800px 0; }
                }
                .sf-skel {
                    background-image: linear-gradient(90deg, rgba(255,255,255,0.04) 0%, rgba(255,255,255,0.10) 50%, rgba(255,255,255,0.04) 100%);
                    background-size: 800px 100%;
                    animation: sf-shimmer 1.4s ease-in-out infinite;
                    border-radius: 6px;
                }
            `}</style>
        {/* Stories row skeleton */}
        <div style={{ display: 'flex', gap: 12, padding: '16px 16px 8px', overflowX: 'hidden' }}>
          {[1, 2, 3, 4, 5].map((i) => (
            <div
              key={i}
              style={{
                flexShrink: 0,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 6,
              }}
            >
              <div className="sf-skel" style={{ width: 60, height: 60, borderRadius: '50%' }} />
              <div className="sf-skel" style={{ width: 48, height: 10 }} />
            </div>
          ))}
        </div>
        {/* Post card skeletons */}
        {[1, 2, 3].map((i) => (
          <div
            key={i}
            style={{
              background: C.card,
              borderRadius: 12,
              margin: '8px 0',
              padding: 16,
              border: `1px solid ${C.border}`,
            }}
          >
            <div style={{ display: 'flex', gap: 10, marginBottom: 14 }}>
              <div
                className="sf-skel"
                style={{ width: 44, height: 44, borderRadius: '50%', flexShrink: 0 }}
              />
              <div style={{ flex: 1 }}>
                <div className="sf-skel" style={{ width: '55%', height: 13, marginBottom: 8 }} />
                <div className="sf-skel" style={{ width: '35%', height: 11 }} />
              </div>
            </div>
            <div className="sf-skel" style={{ width: '90%', height: 14, marginBottom: 10 }} />
            <div className="sf-skel" style={{ width: '75%', height: 14, marginBottom: 14 }} />
            {i === 1 && (
              <div
                className="sf-skel"
                style={{ width: '100%', height: 200, borderRadius: 10, marginBottom: 14 }}
              />
            )}
            <div style={{ display: 'flex', gap: 16 }}>
              {[60, 70, 60].map((w, j) => (
                <div key={j} className="sf-skel" style={{ width: w, height: 12 }} />
              ))}
            </div>
          </div>
        ))}
      </div>
      <HubPageSummary page="social-media" as="h1" />
      </PageTransition>
    );

  return (
    <PageTransition>
      {head}
      {commandHeader}

      {/* Slide-out Sidebar Overlay */}
      {sidebarOpen && (
        <div
          data-sp-skip-a11y="backdrop: click to dismiss the sidebar, Escape is the keyboard path"
          onClick={() => setSidebarOpen(false)}
          style={{
            position: 'fixed',
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            background: 'rgba(0,0,0,0.5)',
            zIndex: 999,
          }}
        />
      )}

      {/* Slide-out Sidebar Panel */}
      {sidebarOpen && (
      <div
        style={{
          position: 'fixed',
          top: 0,
          left: 0,
          bottom: 0,
          width: 320,
          background: C.card,
          zIndex: 1000,
          boxShadow: '2px 0 10px rgba(0,0,0,0.2)',
          transform: sidebarOpen ? 'translateX(0)' : 'translateX(-100%)',
          transition: 'transform 0.3s ease',
          overflowY: 'auto',
          paddingBottom: 80,
        }}
      >
        {/* Close button */}
        <div style={{ display: 'flex', justifyContent: 'flex-end', padding: 12 }}>
          <button
            onClick={() => setSidebarOpen(false)}
            style={{
              background: '#f0f0f0',
              border: 'none',
              width: 32,
              height: 32,
              borderRadius: '50%',
              cursor: 'pointer',
              fontSize: 16,
            }}
          >
            ×
          </button>
        </div>

        {/* Active Identity Switcher */}
        {user && (
          <div style={{ margin: '0 12px 16px', background: C.card, borderRadius: 12, boxShadow: '0 1px 3px rgba(0,0,0,0.15)', border: '1px solid ' + C.border, overflow: 'hidden' }}>
             <div style={{ display: 'flex', alignItems: 'center', gap: 12, padding: '12px 16px', borderBottom: ownedPages.length > 0 ? `1px solid ${C.border}` : 'none' }}>
                <Avatar src={isClubMode && clubPage ? clubPage.avatar_url : user.avatar} name={isClubMode && clubPage ? clubPage.name : user.name} size={48} />
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600, fontSize: 17, color: isClubMode ? C.blue : 'inherit' }}>
                    {isClubMode && clubPage ? clubPage.name : user.name}
                  </div>
            {/* ITEM 4: the drawer stays mounted and is moved off-screen with a
                transform, so Next prefetched every one of these routes for a
                menu the reader has not opened. ~310KB of neighbouring page
                chunks arrived on the feed that way. They prefetch on hover
                and on tap instead. */}
                  <Link prefetch={false} href={isClubMode && clubPage ? `/hub/social-pages/${clubPage.id}` : `/hub/profile`} onClick={() => setSidebarOpen(false)} style={{ fontSize: 13, color: C.textSec, textDecoration: 'none' }}>
                    View Profile
                  </Link>
                </div>
                {(() => {
                  const unread = shownNotifications.filter((n) => !(n.read || n.is_read)).length;
                  if (!unread || isClubMode) return null; // Notifications are for personal right now
                  return (
                    <div
                      style={{ background: C.blue, color: 'white', borderRadius: '50%', width: 24, height: 24, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 11, fontWeight: 600 }}
                    >
                      {unread > 9 ? '9+' : unread}
                    </div>
                  );
                })()}
             </div>
             
             {/* Switch Options (if any owned pages) */}
             {ownedPages.length > 0 && (
                 <div style={{ background: 'rgba(0,0,0,0.2)', padding: '8px 0' }}>
                     <div style={{ padding: '0 16px 8px', fontSize: 11, fontWeight: 600, color: C.textSec, textTransform: 'uppercase' }}>Switch Account</div>
                     
                     {isClubMode && (
                         <div
                           role="button"
                           tabIndex={0}
                           onKeyDown={spKeyActivate} 
                           onClick={() => { switchToPersonal(); setSidebarOpen(false); }}
                           style={{ padding: '8px 16px', display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', transition: 'background 0.2s' }}
                           onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.05)'}
                           onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                         >
                            <Avatar src={user.avatar} name={user.name} size={32} />
                            <div style={{ fontSize: 14, fontWeight: 500, flex: 1 }}>{user.name} (Personal)</div>
                         </div>
                     )}
                     
                     {ownedPages.map(page => {
                         if (isClubMode && clubPage?.id === page.id) return null;
                         return (
                             <div
                               role="button"
                               tabIndex={0}
                               onKeyDown={spKeyActivate} 
                               key={page.id}
                               onClick={() => { switchToClub(page); setSidebarOpen(false); }}
                               style={{ padding: '8px 16px', display: 'flex', alignItems: 'center', gap: 10, cursor: 'pointer', transition: 'background 0.2s' }}
                               onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.05)'}
                               onMouseLeave={(e) => e.currentTarget.style.background = 'transparent'}
                             >
                                <Avatar src={page.avatar_url} name={page.name} size={32} />
                                <div style={{ fontSize: 14, fontWeight: 500, flex: 1 }}>{page.name}</div>
                             </div>
                         );
                     })}
                 </div>
             )}
          </div>
        )}

        {/* Poker Resume - Show when HendonMob is linked */}
        {user?.hendon && (
          <Link prefetch={false}
            href={user.username ? `/hub/user/${user.username}` : '/hub/profile'}
            onClick={() => setSidebarOpen(false)}
            style={{ textDecoration: 'none', display: 'block' }}
          >
            <div
              style={{
                margin: '0 12px 16px',
                padding: 16,
                borderRadius: 12,
                background: 'linear-gradient(135deg, #0a0a1a 0%, #1a1a3e 100%)',
                border: '1px solid rgba(255, 215, 0, 0.3)',
                cursor: 'pointer',
                transition: 'transform 0.2s, box-shadow 0.2s',
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = 'translateY(-2px)';
                e.currentTarget.style.boxShadow = '0 4px 12px rgba(255, 215, 0, 0.3)';
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = 'translateY(0)';
                e.currentTarget.style.boxShadow = 'none';
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 12 }}>
                <span style={{ fontSize: 24 }}>Trophy</span>
                <div>
                  <div style={{ color: '#FFD700', fontWeight: 700, fontSize: 14 }}>
                    POKER RESUME
                  </div>
                  <div style={{ color: 'rgba(255,255,255,0.5)', fontSize: 10 }}>
                    Tournament Stats
                  </div>
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 8 }}>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ color: '#FFD700', fontSize: 18, fontWeight: 700 }}>
                    {user.hendon.cashes || '-'}
                  </div>
                  <div style={{ color: 'rgba(255,255,255,0.5)', fontSize: 9 }}>CASHES</div>
                </div>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ color: '#00ff88', fontSize: 18, fontWeight: 700 }}>
                    ${user.hendon.earnings?.toLocaleString() || '-'}
                  </div>
                  <div style={{ color: 'rgba(255,255,255,0.5)', fontSize: 9 }}>EARNINGS</div>
                </div>
                <div style={{ textAlign: 'center' }}>
                  <div style={{ color: '#00d4ff', fontSize: 18, fontWeight: 700 }}>
                    {user.hendon.biggestCash ? `$${user.hendon.biggestCash.toLocaleString()}` : '-'}
                  </div>
                  <div style={{ color: 'rgba(255,255,255,0.5)', fontSize: 9 }}>BIGGEST CASH</div>
                </div>
              </div>
            </div>
          </Link>
        )}

        {/* Your Shortcuts - Dynamic from Owned Pages */}
        {ownedPages.length > 0 && (
          <div style={{ padding: '0 16px', marginBottom: 24 }}>
            <h4 style={{ fontSize: 14, fontWeight: 600, color: C.textSec, marginBottom: 12 }}>
              Your Shortcuts
            </h4>
            <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 4 }}>
              {ownedPages.slice(0, 3).map((page) => (
                <Link prefetch={false}
                  key={page.id}
                  href={`/hub/social-pages/${page.id}`}
                  onClick={() => setSidebarOpen(false)}
                  style={{ textAlign: 'center', textDecoration: 'none', color: 'inherit', flexShrink: 0, width: 64 }}
                >
                  <div
                    style={{
                      width: 56,
                      height: 56,
                      margin: '0 auto',
                      borderRadius: 12,
                      background: page.avatar_url ? `url(${page.avatar_url}) center/cover` : 'linear-gradient(135deg, #1f2937 0%, #111827 100%)',
                      border: '1px solid ' + C.border,
                      boxShadow: '0 2px 4px rgba(0,0,0,0.2)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: 'white',
                      fontWeight: 700,
                    }}
                  >
                    {!page.avatar_url && (page.name || 'C').charAt(0).toUpperCase()}
                  </div>
                  <div style={{ fontSize: 11, marginTop: 6, color: C.textSec, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {page.name}
                  </div>
                </Link>
              ))}
            </div>
          </div>
        )}

        {/* Menu Grid - Custom AI-Generated Smarter.Poker Icons */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 8,
            padding: '0 16px',
            marginBottom: 16,
          }}
        >
          {/* Friends - Custom AI icon */}
          <Link prefetch={false}
            href="/hub/friends"
            onClick={() => setSidebarOpen(false)}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              padding: '14px 12px',
              background: '#fff',
              borderRadius: 8,
              textDecoration: 'none',
              border: '1px solid #dadde1',
            }}
          >
            <img
              src="/icons/friends.png"
              alt=""
              style={{ width: 36, height: 36, marginBottom: 8, objectFit: 'contain' }}
            />
            <span style={{ fontSize: 15, fontWeight: 500, color: '#1c1e21' }}>Friends</span>
          </Link>
          {/* Club Arena - Purple columns SVG (fallback) */}
          <a
            href="/hub/club-arena"
            onClick={() => setSidebarOpen(false)}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              padding: '14px 12px',
              background: '#fff',
              borderRadius: 8,
              textDecoration: 'none',
              border: '1px solid #dadde1',
            }}
          >
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" style={{ marginBottom: 8 }}>
              <rect x="2" y="6" width="6" height="14" rx="1" fill="#8b5cf6" />
              <rect x="9" y="3" width="6" height="17" rx="1" fill="#a78bfa" />
              <rect x="16" y="6" width="6" height="14" rx="1" fill="#c4b5fd" />
              <ellipse cx="12" cy="20" rx="10" ry="2" fill="#ddd6fe" opacity="0.5" />
            </svg>
            <span style={{ fontSize: 15, fontWeight: 500, color: '#1c1e21' }}>Club Arena</span>
          </a>
          {/* Diamond Store - Custom AI icon */}
          <Link prefetch={false}
            href="/hub/diamond-store"
            onClick={() => setSidebarOpen(false)}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              padding: '14px 12px',
              background: '#fff',
              borderRadius: 8,
              textDecoration: 'none',
              border: '1px solid #dadde1',
            }}
          >
            <img
              src="/icons/diamond.png"
              alt=""
              style={{ width: 36, height: 36, marginBottom: 8, objectFit: 'contain' }}
            />
            <span style={{ fontSize: 15, fontWeight: 500, color: '#1c1e21' }}>Diamond Store</span>
          </Link>
          {/* Tournaments - Custom AI icon */}
          <Link prefetch={false}
            href="/hub/tournaments"
            onClick={() => setSidebarOpen(false)}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              padding: '14px 12px',
              background: '#fff',
              borderRadius: 8,
              textDecoration: 'none',
              border: '1px solid #dadde1',
            }}
          >
            <img
              src="/icons/tournaments.png"
              alt=""
              style={{ width: 36, height: 36, marginBottom: 8, objectFit: 'contain' }}
            />
            <span style={{ fontSize: 15, fontWeight: 500, color: '#1c1e21' }}>Tournaments</span>
          </Link>
          {/* Saved Posts. /hub/saved-posts is a complete, working page that had
              zero inbound links anywhere in the app - no menu row, no footer
              slot, no Link - so the only way to reach it was typing the URL. */}
          <Link prefetch={false}
            href="/hub/saved-posts"
            onClick={() => setSidebarOpen(false)}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              padding: '14px 12px',
              background: '#fff',
              borderRadius: 8,
              textDecoration: 'none',
              border: '1px solid #dadde1',
            }}
          >
            <svg
              aria-hidden="true"
              width="36"
              height="36"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#1877f2"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
              style={{ marginBottom: 8 }}
            >
              <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
            </svg>
            <span style={{ fontSize: 15, fontWeight: 500, color: '#1c1e21' }}>Saved Posts</span>
          </Link>
          {/* Club Pages - Venue/Tour/Series Pages (inline view) */}
          <div
            role="button"
            tabIndex={0}
            onKeyDown={spKeyActivate}
            onClick={() => {
              setShowClubPages(true);
              setSidebarOpen(false);
              router.replace('/hub/social-media?view=club-pages', undefined, { shallow: true });
            }}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              padding: '14px 12px',
              background: '#fff',
              borderRadius: 8,
              textDecoration: 'none',
              border: '1px solid #dadde1',
              cursor: 'pointer',
            }}
          >
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none" style={{ marginBottom: 8 }}>
              <rect x="2" y="3" width="20" height="18" rx="2" fill="#1877F2" opacity="0.15" />
              <rect x="2" y="3" width="20" height="7" rx="2" fill="#1877F2" opacity="0.3" />
              <circle cx="8" cy="14" r="2" fill="#1877F2" />
              <rect x="12" y="13" width="8" height="2" rx="1" fill="#1877F2" opacity="0.6" />
              <rect x="12" y="17" width="5" height="1.5" rx="0.75" fill="#1877F2" opacity="0.3" />
            </svg>
            <span style={{ fontSize: 15, fontWeight: 500, color: '#1c1e21' }}>Club Pages</span>
          </div>
          {/* GTO Training - Custom AI icon */}
          <Link prefetch={false}
            href="/hub/gto-trainer"
            onClick={() => setSidebarOpen(false)}
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              padding: '14px 12px',
              background: '#fff',
              borderRadius: 8,
              textDecoration: 'none',
              border: '1px solid #dadde1',
            }}
          >
            <img
              src="/icons/gto.png"
              alt=""
              style={{ width: 36, height: 36, marginBottom: 8, objectFit: 'contain' }}
            />
            <span style={{ fontSize: 15, fontWeight: 500, color: '#1c1e21' }}>GTO Training</span>
          </Link>
          {/* Reels entry — conventional Social Media navigation, never a decorative console. */}
          <Link prefetch={false}
            href="/hub/reels"
            onClick={() => setSidebarOpen(false)}
            aria-label="Open Poker Reels"
            style={{
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'flex-start',
              padding: '14px 12px',
              background: '#fff',
              borderRadius: 8,
              textDecoration: 'none',
              border: '1px solid #dadde1',
            }}
          >
            <span style={{ fontSize: 15, fontWeight: 500, color: '#1c1e21' }}>Poker Reels</span>
            <span style={{ marginTop: 4, fontSize: 13, color: '#65676b' }}>Watch And Share Short Videos</span>
          </Link>
        </div>

        {/* Additional Navigation Items */}
        <div style={{ padding: '0 16px', marginBottom: 16 }}>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <Link prefetch={false}
              href="/hub/profile"
              onClick={() => setSidebarOpen(false)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                padding: '14px 12px',
                background: '#fff',
                borderRadius: 8,
                textDecoration: 'none',
                border: '1px solid #dadde1',
              }}
            >
              <svg
                width="36"
                height="36"
                viewBox="0 0 24 24"
                fill="none"
                style={{ marginBottom: 8 }}
              >
                <circle cx="12" cy="12" r="11" fill="#e3f2fd" />
                <circle cx="12" cy="9" r="4" fill="#1877f2" />
                <path d="M4 21c0-4.4 3.6-8 8-8s8 3.6 8 8" fill="#1877f2" />
              </svg>
              <span style={{ fontSize: 15, fontWeight: 500, color: '#1c1e21' }}>Profile</span>
            </Link>
            <Link prefetch={false}
              href="/hub/messenger"
              onClick={() => setSidebarOpen(false)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                padding: '14px 12px',
                background: '#fff',
                borderRadius: 8,
                textDecoration: 'none',
                border: '1px solid #dadde1',
              }}
            >
              <svg
                width="36"
                height="36"
                viewBox="0 0 24 24"
                fill="none"
                style={{ marginBottom: 8 }}
              >
                <path
                  d="M21 11.5a8.38 8.38 0 01-.9 3.8 8.5 8.5 0 01-7.6 4.7 8.38 8.38 0 01-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 01-.9-3.8 8.5 8.5 0 014.7-7.6 8.38 8.38 0 013.8-.9h.5a8.48 8.48 0 018 8v.5z"
                  fill="#0084ff"
                />
              </svg>
              <span style={{ fontSize: 15, fontWeight: 500, color: '#1c1e21' }}>Messenger</span>
            </Link>
            <Link
              href="/hub/lives"
              prefetch={false}
              onClick={() => setSidebarOpen(false)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                padding: '14px 12px',
                background: '#fff',
                borderRadius: 8,
                textDecoration: 'none',
                border: '1px solid #dadde1',
              }}
            >
              <svg
                width="36"
                height="36"
                viewBox="0 0 24 24"
                fill="none"
                style={{ marginBottom: 8 }}
              >
                <circle cx="12" cy="12" r="11" fill="#ff4444" />
                <circle cx="12" cy="12" r="5" fill="white" />
              </svg>
              <span style={{ fontSize: 15, fontWeight: 500, color: '#1c1e21' }}>Lives</span>
            </Link>
            <Link prefetch={false}
              href="/hub/news"
              onClick={() => setSidebarOpen(false)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                padding: '14px 12px',
                background: '#fff',
                borderRadius: 8,
                textDecoration: 'none',
                border: '1px solid #dadde1',
              }}
            >
              <svg
                width="36"
                height="36"
                viewBox="0 0 24 24"
                fill="none"
                style={{ marginBottom: 8 }}
              >
                <rect x="3" y="4" width="18" height="16" rx="2" fill="#4267B2" />
                <rect x="6" y="8" width="6" height="4" fill="white" />
                <rect x="6" y="14" width="12" height="2" fill="white" opacity="0.7" />
                <rect x="14" y="8" width="4" height="2" fill="white" opacity="0.7" />
              </svg>
              <span style={{ fontSize: 15, fontWeight: 500, color: '#1c1e21' }}>News</span>
            </Link>
            <Link prefetch={false}
              href="/hub/poker-near-me/lobby"
              onClick={() => setSidebarOpen(false)}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                padding: '14px 12px',
                background: '#fff',
                borderRadius: 8,
                textDecoration: 'none',
                border: '1px solid #dadde1',
              }}
            >
              <svg
                width="36"
                height="36"
                viewBox="0 0 24 24"
                fill="none"
                style={{ marginBottom: 8 }}
              >
                <path
                  d="M12 2C8.13 2 5 5.13 5 9c0 5.25 7 13 7 13s7-7.75 7-13c0-3.87-3.13-7-7-7z"
                  fill="#ea4335"
                />
                <circle cx="12" cy="9" r="3" fill="white" />
              </svg>
              <span style={{ fontSize: 15, fontWeight: 500, color: '#1c1e21' }}>Poker Near Me</span>
            </Link>
            <div
              role="button"
              tabIndex={0}
              onKeyDown={spKeyActivate}
              onClick={() => {
                setSidebarOpen(false);
                setShowNotifications(true);
              }}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                padding: '14px 12px',
                background: '#fff',
                borderRadius: 8,
                textDecoration: 'none',
                border: '1px solid #dadde1',
                cursor: 'pointer',
              }}
            >
              <svg
                width="36"
                height="36"
                viewBox="0 0 24 24"
                fill="none"
                style={{ marginBottom: 8 }}
              >
                <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" fill="#f5a623" />
                <path d="M13.73 21a2 2 0 01-3.46 0" stroke="#f5a623" strokeWidth="2" />
              </svg>
              <span style={{ fontSize: 15, fontWeight: 500, color: '#1c1e21' }}>Notifications</span>
            </div>
            {/* Invite Friends Card */}
            <div
              role="button"
              tabIndex={0}
              onKeyDown={spKeyActivate}
              onClick={() => {
                if (!user) {
                  toast.error('Please log in to invite friends.');
                  return;
                }
                setShowInviteModal(true);
              }}
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'flex-start',
                padding: '14px 12px',
                background: '#fff',
                borderRadius: 8,
                textDecoration: 'none',
                border: '1px solid #dadde1',
                cursor: 'pointer',
              }}
            >
              <svg
                width="36"
                height="36"
                viewBox="0 0 24 24"
                fill="none"
                style={{ marginBottom: 8 }}
              >
                <circle cx="9" cy="7" r="4" fill="#1877F2" />
                <path d="M2 21v-2a7 7 0 0114 0v2" fill="#1877F2" opacity="0.5" />
                <line
                  x1="19"
                  y1="8"
                  x2="19"
                  y2="14"
                  stroke="#1877F2"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <line
                  x1="16"
                  y1="11"
                  x2="22"
                  y2="11"
                  stroke="#1877F2"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
              </svg>
              <span style={{ fontSize: 15, fontWeight: 500, color: '#1c1e21' }}>
                Invite Friends
              </span>
            </div>
          </div>
        </div>

        {/* Bottom Links */}
        <div style={{ padding: '0 16px' }}>
          <Link prefetch={false}
            href="/hub/help"
            onClick={() => setSidebarOpen(false)}
            style={{
              padding: '12px 0',
              borderTop: `1px solid ${C.border}`,
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              cursor: 'pointer',
              textDecoration: 'none',
              color: 'inherit',
            }}
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#65676b"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="10" />
              <path d="M9.09 9a3 3 0 015.83 1c0 2-3 3-3 3" />
              <path d="M12 17h.01" />
            </svg>
            <span style={{ flex: 1, fontSize: 15, color: '#1c1e21', textAlign: 'left' }}>Live Support And Help</span>
            <span style={{ color: C.textSec }}>›</span>
          </Link>
          <Link prefetch={false}
            href="/hub/settings?section=account"
            onClick={() => setSidebarOpen(false)}
            style={{
              padding: '12px 0',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              cursor: 'pointer',
              textDecoration: 'none',
              color: 'inherit',
            }}
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#65676b"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 010 2.83 2 2 0 01-2.83 0l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 01-2 2 2 2 0 01-2-2v-.09A1.65 1.65 0 009 19.4a1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 01-2.83 0 2 2 0 010-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 01-2-2 2 2 0 012-2h.09A1.65 1.65 0 004.6 9a1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 010-2.83 2 2 0 012.83 0l.06.06a1.65 1.65 0 001.82.33H9a1.65 1.65 0 001-1.51V3a2 2 0 012-2 2 2 0 012 2v.09a1.65 1.65 0 001 1.51 1.65 1.65 0 001.82-.33l.06-.06a2 2 0 012.83 0 2 2 0 010 2.83l-.06.06a1.65 1.65 0 00-.33 1.82V9a1.65 1.65 0 001.51 1H21a2 2 0 012 2 2 2 0 01-2 2h-.09a1.65 1.65 0 00-1.51 1z" />
            </svg>
            <span style={{ flex: 1, fontSize: 15, color: '#1c1e21', textAlign: 'left' }}>Settings</span>
            <span style={{ color: C.textSec }}>›</span>
          </Link>
          <button
            onClick={() => {
              setSidebarOpen(false);
              supabase.auth.signOut().finally(() => {
                // BUG FIX (Bug #11): match the full cache purge from settings.js handleLogout.
                // Missing keys (sp-cached-header-user, sp-vip-status, etc.) left stale avatar
                // and VIP badge data visible after switching accounts.
                try {
                  localStorage.removeItem('sp-social-user');
                } catch (_) {}
                try {
                  localStorage.removeItem('sp-vip-status');
                } catch (_) {}
                try {
                  localStorage.removeItem('smarter-poker-auth');
                } catch (_) {}
                try {
                  localStorage.removeItem('sp-cached-header-user');
                } catch (_) {}
                try {
                  localStorage.removeItem('sp-cached-settings-profile');
                } catch (_) {}
                try {
                  localStorage.removeItem('sp-notif-count');
                } catch (_) {}
                try {
                  localStorage.removeItem('sp-notif-cache');
                } catch (_) {}
                window.top.location.href = '/';
              });
            }}
            style={{
              padding: '12px 0',
              display: 'flex',
              alignItems: 'center',
              gap: 12,
              cursor: 'pointer',
              background: 'none',
              border: 'none',
              width: '100%',
              textAlign: 'left',
              color: 'inherit',
              fontFamily: 'inherit',
            }}
          >
            <svg
              width="24"
              height="24"
              viewBox="0 0 24 24"
              fill="none"
              stroke="#65676b"
              strokeWidth="1.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M9 21H5a2 2 0 01-2-2V5a2 2 0 012-2h4" />
              <polyline points="16 17 21 12 16 7" />
              <line x1="21" y1="12" x2="9" y2="12" />
            </svg>
            <span style={{ flex: 1, fontSize: 15, color: '#1c1e21', textAlign: 'left' }}>Log Out</span>
          </button>
        </div>
      </div>
      )}

      <div
        style={{
          minHeight: '100vh',
          background: '#0a0e1a',
          fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif',
          // No paddingBottom: the app shell (pages/_app.js) renders BottomNavSpacer
          // after this page, so the page never reserves footer clearance itself.
          width: '100%',
          maxWidth: '100vw',
          overflowX: 'hidden',
          boxSizing: 'border-box',
        }}
      >
        {/* Global Search Overlay */}
        {showGlobalSearch && (
          <div
            data-sp-skip-a11y="backdrop: click to dismiss search, Escape is the keyboard path"
            style={{
              position: 'fixed',
              top: 60,
              left: 0,
              right: 0,
              bottom: 0,
              background: 'rgba(0,0,0,0.5)',
              zIndex: 998,
            }}
            onClick={() => setShowGlobalSearch(false)}
          />
        )}
        {showGlobalSearch && (
          <div
            style={{
              position: 'fixed',
              top: 60,
              left: '50%',
              transform: 'translateX(-50%)',
              width: '100%',
              maxWidth: 600,
              background: C.card,
              borderRadius: '0 0 12px 12px',
              boxShadow: '0 4px 20px rgba(0,0,0,0.2)',
              zIndex: 999,
              maxHeight: 'calc(100vh - 80px)',
              overflowY: 'auto',
            }}
          >
            <div style={{ padding: 16 }}>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: 12,
                  background: C.bg,
                  borderRadius: 24,
                  padding: '0 16px',
                }}
              >
                {/* BUG-07 FIX: was empty <span> with no icon */}
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke={C.textSec}
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  style={{ flexShrink: 0 }}
                >
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
                <input
                  type="text"
                  value={globalSearchQuery}
                  onChange={(e) => handleGlobalSearch(e.target.value)}
                  autoComplete="off"
                  spellCheck={false}
                  onKeyDown={(e) => { if (e.key === 'Escape' && (globalSearchQuery)) { e.preventDefault(); e.stopPropagation(); handleGlobalSearch(''); } }}
                  placeholder="Search Smarter.Poker..."
                  autoFocus
                  style={{
                    flex: 1,
                    border: 'none',
                    background: 'transparent',
                    padding: '12px 0',
                    fontSize: 16,
                    outline: 'none',
                  }}
                />
                {globalSearchQuery && (
                  <button
                    onClick={() => {
                      setGlobalSearchQuery('');
                      setGlobalSearchResults({ users: [], posts: [] });
                    }}
                    style={{
                      background: 'none',
                      border: 'none',
                      cursor: 'pointer',
                      color: C.textSec,
                    }}
                  >
                    ×
                  </button>
                )}
              </div>
            </div>

            {/* Search Results */}
            {globalSearchLoading && (
              <div style={{ padding: '20px', textAlign: 'center', color: C.textSec }}>
                Searching...
              </div>
            )}

            {!globalSearchLoading && globalSearchQuery.length >= 2 && (
              <div>
                {/* Users */}
                {globalSearchResults.users.length > 0 && (
                  <div style={{ borderTop: `1px solid ${C.border}` }}>
                    <div
                      style={{
                        padding: '12px 16px',
                        fontSize: 13,
                        fontWeight: 600,
                        color: C.textSec,
                      }}
                    >
                      People
                    </div>
                    {globalSearchResults.users.map((u) => (
                      <Link prefetch={false}
                        key={u.id}
                        href={`/hub/user/${u.username}`}
                        onClick={() => setShowGlobalSearch(false)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: 12,
                          padding: '10px 16px',
                          textDecoration: 'none',
                          color: 'inherit',
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = C.bg)}
                        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                      >
                        <Avatar src={u.avatar_url} name={u.username} size={40} />
                        <div style={{ fontWeight: 500 }}>{u.username}</div>
                      </Link>
                    ))}
                  </div>
                )}

                {/* Posts */}
                {globalSearchResults.posts.length > 0 && (
                  <div style={{ borderTop: `1px solid ${C.border}` }}>
                    <div
                      style={{
                        padding: '12px 16px',
                        fontSize: 13,
                        fontWeight: 600,
                        color: C.textSec,
                      }}
                    >
                      Posts
                    </div>
                    {globalSearchResults.posts.map((p) => (
                      <div
                        role="button"
                        tabIndex={0}
                        onKeyDown={spKeyActivate}
                        key={p.id}
                        onClick={() => {
                          setShowGlobalSearch(false);
                          router.push(`/hub/social-media?post=${p.id}`);
                        }}
                        style={{
                          padding: '10px 16px',
                          cursor: 'pointer',
                        }}
                        onMouseEnter={(e) => (e.currentTarget.style.background = C.bg)}
                        onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                      >
                        <div style={{ fontSize: 13, color: C.textSec, marginBottom: 4 }}>
                          {p.author?.username || 'Player'}
                        </div>
                        <div style={{ fontSize: 14, color: C.text }}>
                          <PokerCardSnippet text={p.content} maxLength={100} />
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                {/* No results */}
                {globalSearchResults.users.length === 0 &&
                  globalSearchResults.posts.length === 0 && (
                    <div style={{ padding: '40px 20px', textAlign: 'center', color: C.textSec }}>
                      {/* BUG-08 FIX: was empty div with no icon */}
                      <svg
                        width="48"
                        height="48"
                        viewBox="0 0 24 24"
                        fill="none"
                        stroke={C.textSec}
                        strokeWidth="1.5"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        style={{ marginBottom: 8, opacity: 0.5 }}
                      >
                        <circle cx="11" cy="11" r="8" />
                        <line x1="21" y1="21" x2="16.65" y2="16.65" />
                      </svg>
                      No Results Found For "{globalSearchQuery}"
                    </div>
                  )}
              </div>
            )}
          </div>
        )}

        {/* Notification Full-Screen Modal */}
        {showNotifications && (
          <>
            <style>{`
                        .notif-modal-backdrop {
                            position: fixed;
                            top: 0; left: 0; right: 0; bottom: 0;
                            background: rgba(0,0,0,0.5);
                            z-index: 9999;
                            display: flex;
                            align-items: center;
                            justify-content: center;
                        }
                        .notif-modal-panel {
                            position: relative;
                            width: 100%;
                            max-width: 520px;
                            height: 90vh;
                            background: #ffffff;
                            border-radius: 16px;
                            box-shadow: 0 8px 40px rgba(0,0,0,0.3);
                            display: flex;
                            flex-direction: column;
                            overflow: hidden;
                            margin: 0 12px;
                        }
                        @media (max-width: 600px) {
                            .notif-modal-backdrop {
                                align-items: flex-end;
                            }
                            .notif-modal-panel {
                                max-width: 100%;
                                width: 100%;
                                height: 92vh;
                                border-radius: 16px 16px 0 0;
                                margin: 0;
                            }
                        }
                    `}</style>
            <div
              data-sp-skip-a11y="backdrop: modal scrim, not a control"
              className="notif-modal-backdrop"
              onClick={(e) => {
                if (e.target === e.currentTarget) setShowNotifications(false);
              }}
            >
              <div className="notif-modal-panel">
                {/* Header */}
                <div
                  style={{
                    padding: '16px 20px',
                    borderBottom: `1px solid ${C.border}`,
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    flexShrink: 0,
                  }}
                >
                  <h3 style={{ margin: 0, fontSize: 22, fontWeight: 800, color: C.text }}>
                    Notifications
                  </h3>
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    {(() => {
                      const turnedOffCount = listTurnedOffNotificationTargets(mutedNotifKeys).length;
                      if (turnedOffCount === 0) return null;
                      return (
                        <button
                          type="button"
                          data-testid="social-turned-off-manager-trigger"
                          onClick={() => setShowSocialMutedPanel((p) => !p)}
                          style={{
                            background: '#E4E6EB',
                            border: 'none',
                            borderRadius: 14,
                            cursor: 'pointer',
                            fontSize: 12,
                            color: C.text,
                            fontWeight: 600,
                            padding: '4px 10px',
                          }}
                        >
                          {`Turned Off (${turnedOffCount})`}
                        </button>
                      );
                    })()}
                    {shownNotifications.some((n) => !(n.read || n.is_read)) && (
                      <button
                        type="button"
                        onClick={async () => {
                          const unreadIds = notifications.filter((n) => !(n.read || n.is_read)).map((n) => n.id);
                          if (unreadIds.length === 0) return;
                          try {
                            const token = getAccessToken();
                            if (!token) {
                              toast.error('Sign In Again To Mark Notifications Read');
                              return;
                            }
                            await persistMarkAllNotificationsRead(token);
                            unreadIds.forEach((id) => locallyReadIdsRef.current.add(id));
                            setNotifications((prev) => prev.map((n) => ({ ...n, read: true, is_read: true })));
                            try {
                              localStorage.setItem('sp-notif-count', '0');
                              localStorage.removeItem('sp-notif-cache');
                            } catch (_) {}
                            broadcastSync('smarter_poker_notif_sync', { action: 'mark_all_read', tabId: BROADCAST_TAB_ID });
                            eventBus.emit(
                              EventType.NOTIFICATIONS_READ,
                              { count: unreadIds.length, allRead: true },
                              'ManualMarkAllRead'
                            );
                            busEmit.dataMutated('notifications');
                            toast.success('All Notifications Marked As Read');
                          } catch (e) {
                            toast.error('Could Not Mark As Read');
                          }
                        }}
                        style={{
                          background: 'none',
                          border: 'none',
                          cursor: 'pointer',
                          fontSize: 12,
                          color: C.blue,
                          fontWeight: 600,
                          padding: '4px 8px',
                        }}
                      >
                        Mark All Read
                      </button>
                    )}
                    <button
                      type="button"
                      aria-label="Close Notifications"
                      onClick={() => setShowNotifications(false)}
                      style={{
                        background: C.bg,
                        border: 'none',
                        cursor: 'pointer',
                        fontSize: 18,
                        width: 36,
                        height: 36,
                        borderRadius: '50%',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        color: C.text,
                      }}
                    >
                      ✕
                    </button>
                  </div>
                </div>
                {/* Turned Off Notifications quick-manager inside Social Media drawer */}
                {showSocialMutedPanel && (() => {
                  const mutedTargets = listTurnedOffNotificationTargets(mutedNotifKeys);
                  if (mutedTargets.length === 0) return null;
                  return (
                    <div
                      data-testid="social-turned-off-manager-panel"
                      style={{
                        padding: '10px 16px',
                        background: '#F7F8FA',
                        borderBottom: `1px solid ${C.border}`,
                      }}
                    >
                      <div style={{ fontSize: 12, fontWeight: 700, color: C.textSec, marginBottom: 6 }}>
                        Turned Off Notifications
                      </div>
                      {mutedTargets.map((target) => (
                        <div
                          key={target.key}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 10,
                            padding: '5px 0',
                          }}
                        >
                          <span style={{ fontSize: 13, fontWeight: 600, color: C.text }}>{target.label}</span>
                          <button
                            type="button"
                            disabled={mutingNotifKey === target.key}
                            onClick={() => void handleToggleNotifTypeMute(target, true)}
                            style={{
                              background: C.blue,
                              border: 'none',
                              borderRadius: 8,
                              color: '#FFFFFF',
                              fontSize: 12,
                              fontWeight: 600,
                              padding: '5px 10px',
                              cursor: 'pointer',
                            }}
                          >
                            Turn On
                          </button>
                        </div>
                      ))}
                    </div>
                  );
                })()}
                {/* Undo bar for per-type notification mute */}
                {notifUndoMute && (
                  <div
                    role="status"
                    style={{
                      padding: '10px 16px',
                      background: '#1C1E21',
                      color: '#FFFFFF',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: 10,
                      fontSize: 13,
                      fontWeight: 500,
                    }}
                  >
                    <span>{`Turned Off ${notifUndoMute.label} Notifications`}</span>
                    <button
                      type="button"
                      disabled={mutingNotifKey === notifUndoMute.key}
                      onClick={() => void handleToggleNotifTypeMute(notifUndoMute, true)}
                      style={{
                        background: 'none',
                        border: 'none',
                        color: '#4599FF',
                        fontWeight: 700,
                        fontSize: 13,
                        cursor: 'pointer',
                      }}
                    >
                      Undo
                    </button>
                  </div>
                )}
                {/* Scrollable notification list */}
                <div style={{ flex: 1, overflowY: 'auto' }}>
                  {shownNotifications.length === 0 ? (
                    <div style={{ padding: '60px 24px', textAlign: 'center', color: C.textSec }}>
                      <div style={{ fontSize: 48, marginBottom: 12 }}>🔔</div>
                      <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 4 }}>
                        No Notifications Yet
                      </div>
                      <div style={{ fontSize: 14 }}>
                        When Someone Interacts With Your Posts Or Profile, You'll See It Here.
                      </div>
                    </div>
                  ) : (
                    shownNotifications.map((n) => {
                      const muteTarget = resolveNotificationMuteTarget(n);
                      const isMuted = muteTarget ? mutedNotifKeys.has(muteTarget.key) : false;
                      const menuOpen = notifMuteMenuId === n.id;
                      const actionIcon =
                        n.type === 'like'
                          ? '👍'
                          : n.type === 'comment'
                            ? '💬'
                            : n.type === 'mention'
                              ? '@'
                              : n.type === 'friend_request'
                                ? '👤'
                                : n.type === 'live'
                                  ? '🔴'
                                  : '🔔';
                      const iconBg =
                        n.type === 'like'
                          ? '#1877F2'
                          : n.type === 'comment'
                            ? '#44BD32'
                            : n.type === 'live'
                              ? '#FA383E'
                              : n.type === 'friend_request'
                                ? '#1877F2'
                                : '#65676B';

                      return (
                        <div
                          key={n.id}
                          style={{ borderBottom: `1px solid ${C.border}` }}
                          onContextMenu={(e) => {
                            if (!muteTarget) return;
                            e.preventDefault();
                            void openNotifMuteMenu(n.id);
                          }}
                          onTouchStart={(e) => {
                            if (!muteTarget) return;
                            clearNotifLongPress();
                            const touch = e.touches?.[0];
                            if (!touch) return;
                            notifTouchOriginRef.current = { x: touch.clientX, y: touch.clientY };
                            notifLongPressRef.current = setTimeout(() => {
                              notifLongPressRef.current = null;
                              notifSuppressClickRef.current = true;
                              void openNotifMuteMenu(n.id);
                            }, LONG_PRESS_MS);
                          }}
                          onTouchMove={(e) => {
                            if (!notifLongPressRef.current) return;
                            const touch = e.touches?.[0];
                            if (!touch) return;
                            if (
                              Math.abs(touch.clientX - notifTouchOriginRef.current.x) > LONG_PRESS_MOVE_PX ||
                              Math.abs(touch.clientY - notifTouchOriginRef.current.y) > LONG_PRESS_MOVE_PX
                            ) {
                              clearNotifLongPress();
                            }
                          }}
                          onTouchEnd={clearNotifLongPress}
                          onTouchCancel={clearNotifLongPress}
                        >
                        <div
                          role="button"
                          tabIndex={0}
                          onKeyDown={spKeyActivate}
                          onClick={() => {
                            if (notifSuppressClickRef.current) {
                              notifSuppressClickRef.current = false;
                              return;
                            }
                            setShowNotifications(false);
                            // BUG-09 FIX: was always navigating to actor profile.
                            // Like/comment/mention → deep-link to the specific post.
                            // Live → open the stream viewer directly.
                            // Friend request / other → actor profile.
                            if (n.type === 'live' || n.type === 'live_started' || n.type === 'live_now') {
                              // Try to open stream viewer directly; fall back to /hub/lives when no stream_id is present
                              const linkStreamId = (() => {
                                if (typeof n.link !== 'string' || !n.link.includes('?')) return null;
                                try {
                                  const qs = n.link.slice(n.link.indexOf('?') + 1).split('#')[0];
                                  const params = new URLSearchParams(qs);
                                  return params.get('stream') || params.get('id') || null;
                                } catch (_) {
                                  return null;
                                }
                              })();
                              const streamId =
                                n.data?.stream_id || n.data?.streamId || linkStreamId;
                              if (streamId) {
                                (async () => {
                                  try {
                                    const stream = await LiveStreamService.getStream(streamId);
                                    if (stream && stream.status === 'live') {
                                      setWatchingStream(stream);
                                    } else {
                                      toast.info('This stream has ended');
                                    }
                                  } catch (_) {
                                    toast.info('This stream is no longer available');
                                  }
                                })();
                              } else {
                                router.push('/hub/lives');
                              }
                            } else {
                              // ONE resolver, shared with /api/notifications/feed
                              // and /hub/notifications (src/lib/notificationRoute.js).
                              //
                              // This branch used to hand-roll its own routes and
                              // never looked at n.link or n.action_url at all, so
                              // every destination the backend had already computed
                              // -- seat-open alerts, home games, union statements,
                              // page nudges -- was dead HERE while working on the
                              // notifications page, which is exactly the "five
                              // renderers, five answers" split that made taps
                              // silently fail in the first place.
                              const target = resolveNotificationRoute(n);
                              if (target) {
                                if (target.startsWith('http://') || target.startsWith('https://')) {
                                  window.open(target, '_blank', 'noopener,noreferrer');
                                } else if (
                                  target === '/hub/club-arena' ||
                                  target.startsWith('/hub/club-arena/') ||
                                  target.startsWith('/hub/club-arena?') ||
                                  target.startsWith('/hub/club-arena#')
                                ) {
                                  window.location.assign(target);
                                } else {
                                  router.push(target);
                                }
                              }
                            }
                          }}
                          style={{
                            padding: '14px 20px',
                            display: 'flex',
                            gap: 14,
                            alignItems: 'flex-start',
                            cursor: 'pointer',
                            background: (n.read || n.is_read) ? 'transparent' : 'rgba(24, 119, 242, 0.06)',
                            transition: 'background 0.15s',
                          }}
                          onMouseEnter={(e) =>
                            (e.currentTarget.style.background = (n.read || n.is_read)
                              ? 'rgba(0,0,0,0.03)'
                              : 'rgba(24,119,242,0.1)')
                          }
                          onMouseLeave={(e) =>
                            (e.currentTarget.style.background = (n.read || n.is_read)
                              ? 'transparent'
                              : 'rgba(24,119,242,0.06)')
                          }
                        >
                          <div style={{ position: 'relative', flexShrink: 0 }}>
                            <img
                              src={
                                n.actor_avatar_url || n.data?.actor_avatar || '/default-avatar.png'
                              }
                              alt={n.actor_name || n.data?.actor_name || 'Notification avatar'}
                              style={{
                                width: 56,
                                height: 56,
                                borderRadius: '50%',
                                objectFit: 'cover',
                                border: '2px solid #ddd',
                              }}
                            />
                            <div
                              style={{
                                position: 'absolute',
                                bottom: -2,
                                right: -2,
                                width: 24,
                                height: 24,
                                borderRadius: '50%',
                                background: iconBg,
                                border: '2px solid white',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontSize: 12,
                              }}
                            >
                              {actionIcon}
                            </div>
                          </div>
                          <div style={{ flex: 1 }}>
                            <div style={{ fontSize: 15, color: C.text, lineHeight: 1.4 }}>
                              <span style={{ fontWeight: 700 }}>
                                {formatNotificationDisplayText(
                                  n.actor_name || n.data?.actor_name || n.title,
                                  n.type,
                                  n.data
                                )}
                              </span>{' '}
                              {notificationMessageText(n)}
                            </div>
                            <div
                              style={{
                                fontSize: 12,
                                color: (n.read || n.is_read) ? C.textSec : C.blue,
                                marginTop: 4,
                                fontWeight: (n.read || n.is_read) ? 400 : 600,
                                display: 'flex',
                                alignItems: 'center',
                                gap: 8,
                              }}
                            >
                              <span>{timeAgo(n.created_at)}</span>
                              {n.operationalResolution && n.operationalResolution.status !== 'resolved' && (
                                <span style={{ color: C.textSec }}>
                                  · {n.operationalResolution.status === 'open' ? 'Open' : 'Status Unavailable'}
                                </span>
                              )}
                            </div>
                            {(n.type === 'cashout_overdue' || n.type === 'cashout_prebreach_warning') &&
                              (n.data?.resolution_label || n.metadata?.resolution_label) && (
                                <div
                                  data-payout-resolution={
                                    n.data?.resolution_status || n.metadata?.resolution_status || 'resolved'
                                  }
                                  style={{
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    marginTop: 5,
                                    padding: '2px 8px',
                                    borderRadius: 999,
                                    fontSize: 11,
                                    fontWeight: 700,
                                    color: '#166534',
                                    background: 'rgba(34, 197, 94, 0.14)',
                                  }}
                                >
                                  {`✓ ${n.data?.resolution_label || n.metadata?.resolution_label}`}
                                </div>
                              )}
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0, marginTop: 4 }}>
                            {muteTarget && (
                              <button
                                type="button"
                                aria-label="Notification Options"
                                title="Notification Options"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void openNotifMuteMenu(n.id);
                                }}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  cursor: 'pointer',
                                  color: C.textSec,
                                  fontSize: 18,
                                  lineHeight: 1,
                                  padding: '4px 6px',
                                }}
                              >
                                ⋯
                              </button>
                            )}
                            {!(n.read || n.is_read) && (
                              <div
                                style={{
                                  width: 12,
                                  height: 12,
                                  borderRadius: '50%',
                                  background: C.blue,
                                  flexShrink: 0,
                                }}
                              />
                            )}
                          </div>
                        </div>
                        {menuOpen && muteTarget && (
                          <div
                            style={{
                              padding: '8px 20px 12px',
                              background: '#F7F8FA',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 10,
                            }}
                          >
                            <button
                              type="button"
                              disabled={mutingNotifKey === muteTarget.key}
                              onClick={(e) => {
                                e.stopPropagation();
                                void handleToggleNotifTypeMute(muteTarget, isMuted);
                              }}
                              style={{
                                flex: 1,
                                background: '#E4E6EB',
                                border: 'none',
                                borderRadius: 8,
                                color: C.text,
                                fontSize: 13,
                                fontWeight: 600,
                                padding: '8px 12px',
                                textAlign: 'left',
                                cursor: mutingNotifKey === muteTarget.key ? 'wait' : 'pointer',
                              }}
                            >
                              {isMuted
                                ? `Turn On ${muteTarget.label} Notifications`
                                : `Don't Receive ${muteTarget.label} Notifications`}
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setNotifMuteMenuId(null);
                              }}
                              style={{
                                background: 'none',
                                border: 'none',
                                color: C.textSec,
                                fontSize: 13,
                                fontWeight: 600,
                                cursor: 'pointer',
                                padding: '6px 8px',
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </div>
          </>
        )}

        {/* Main Feed - 800px Design Canvas */}
        <main
          className="social-page-container"
          style={{
            padding: 0,
            width: '100%',
            maxWidth: '100%',
            overflowX: 'hidden',
            boxSizing: 'border-box',
          }}
        >
          {/* ===== CLUB PAGES: CREATE MODAL ===== */}
          {showCreatePage && isCommander && (
            <ClubPageCreateModal
              C={C}
              commanderData={commanderData}
              userId={user?.id}
              onCreated={(page) => {
                setMyClubPage(page);
                setShowCreatePage(false);
                setShowPageDashboard(true);
              }}
              onClose={() => setShowCreatePage(false)}
            />
          )}

          {/* ===== CLUB PAGE DASHBOARD (Owner) ===== */}
          {showClubPages && showPageDashboard && myClubPage && (
            <ClubPageDashboard
              C={C}
              page={myClubPage}
              userId={user?.id}
              userName={user?.username || user?.name}
              onBack={() => setShowPageDashboard(false)}
              onPageUpdated={(updated) => setMyClubPage(updated)}
              onGoLive={() => setShowGoLiveModal(true)}
            />
          )}

          {/* ===== PUBLIC LIVE GAME BOARD (Any User) ===== */}
          {showClubPages && viewingLiveGamesPage && (
            <PublicGameBoard
              C={C}
              pageId={viewingLiveGamesPage.id}
              pageName={viewingLiveGamesPage.name}
              userId={user?.id}
              userName={user?.username || user?.name || ''}
              onClose={() => setViewingLiveGamesPage(null)}
            />
          )}

          {/* ===== CLUB PAGES VIEW (Browse) ===== */}
          {showClubPages && !showPageDashboard && !viewingLiveGamesPage && (
            <>
              {/* Commander Banner — Create or Manage Page */}
              {isCommander && !myPageLoading && (
                <div
                  style={{
                    background: '#FFFFFF',
                    borderRadius: 12,
                    padding: 16,
                    marginBottom: 8,
                    border: '1px solid #CCD0D5',
                    boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
                  }}
                >
                  {myClubPage ? (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                        <div
                          style={{
                            width: 48,
                            height: 48,
                            borderRadius: 10,
                            background: '#fff',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontSize: 22,
                            fontWeight: 800,
                            color: '#1877F2',
                            flexShrink: 0,
                            boxShadow: '0 1px 4px rgba(0,0,0,0.1)',
                            overflow: 'hidden',
                          }}
                        >
                          {(myClubPage.metadata || {}).logo_url ? (
                            <img
                              src={myClubPage.metadata.logo_url}
                              alt={myClubPage.name}
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            />
                          ) : (
                            (myClubPage.name || 'C')[0].toUpperCase()
                          )}
                        </div>
                        <div>
                          <div style={{ fontSize: 16, fontWeight: 700, color: '#050505' }}>
                            {myClubPage.name}
                          </div>
                          <div style={{ fontSize: 12, color: '#65676B', marginTop: 1 }}>
                            {CATEGORY_LABELS[myClubPage.category] || myClubPage.category || 'Club'}{' '}
                            · {myClubPage.follower_count || 0} Followers
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 8 }}>
                        <button
                          onClick={() => setShowPageDashboard(true)}
                          style={{
                            padding: '8px 20px',
                            borderRadius: 8,
                            border: 'none',
                            background: '#1877F2',
                            color: '#fff',
                            fontSize: 14,
                            fontWeight: 600,
                            cursor: 'pointer',
                            fontFamily: 'inherit',
                          }}
                        >
                          Manage Page
                        </button>
                        <button
                          onClick={() => setViewingLiveGamesPage(myClubPage)}
                          style={{
                            padding: '8px 16px',
                            borderRadius: 8,
                            border: 'none',
                            background: '#E4E6EB',
                            color: '#050505',
                            fontSize: 13,
                            fontWeight: 600,
                            cursor: 'pointer',
                            fontFamily: 'inherit',
                          }}
                        >
                          Live Games
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                      }}
                    >
                      <div>
                        <span style={{ fontSize: 14, fontWeight: 700, color: '#050505' }}>
                          Create Your Club Page
                        </span>
                        <p style={{ margin: '2px 0 0', fontSize: 13, color: '#65676B' }}>
                          Set Up A Public Page For Your Venue
                        </p>
                      </div>
                      <button
                        onClick={() => setShowCreatePage(true)}
                        style={{
                          padding: '8px 20px',
                          borderRadius: 8,
                          border: 'none',
                          background: '#fff',
                          color: '#1877F2',
                          fontSize: 14,
                          fontWeight: 700,
                          cursor: 'pointer',
                          fontFamily: 'inherit',
                        }}
                      >
                        Create Page
                      </button>
                    </div>
                  )}
                </div>
              )}
              <ClubPagesView
                C={C}
                pages={clubPages}
                setPages={setClubPages}
                loading={clubPagesLoading}
                setLoading={setClubPagesLoading}
                category={clubPagesCategory}
                setCategory={setClubPagesCategory}
                search={clubPagesSearch}
                setSearch={setClubPagesSearch}
                followingIds={clubPagesFollowing}
                setFollowingIds={setClubPagesFollowing}
                onClose={() => {
                  setShowClubPages(false);
                  router.replace('/hub/social-media', undefined, { shallow: true });
                }}
                onViewLiveGames={setViewingLiveGamesPage}
              />
            </>
          )}

          {/* ===== NORMAL FEED ===== */}
          {!showClubPages && (
            <>
              <div
                className="social-feed-layout"
                style={{
                  display: 'flex',
                  gap: 16,
                  justifyContent: 'center',
                  width: '100%',
                  boxSizing: 'border-box',
                }}
              >
                <div className="social-feed-column" style={{ flex: 1, minWidth: 0 }}>
                  {/* Stories Bar */}
                  {user && (
                    <ReelPublicationRecoveryBanner
                      user={user}
                      onRecovered={() => loadFeedRef.current?.(0, false)}
                    />
                  )}
                  {user && (
                    <StoriesBar
                      userId={user.id}
                      userAvatar={user.avatar}
                      onOpenLive={(stream) => setWatchingStream(stream)}
                    />
                  )}

                  {/* Post Creator */}
                  {user && (
                    <SharedPostCreator
                      context="social-media"
                      shareVideoId={router.query.shareVideo}
                      user={user}
                      onPost={handlePost}
                      isPosting={isPosting}
                      onGoLive={() => setShowGoLiveModal(true)}
                    />
                  )}

                  {/* Ghost Post — shows placeholder card during background video upload */}
                  {user && <GhostPostCard user={user} />}

                  {/* Login prompt — only show after auth check completes */}
                  {!user && !loading && (
                    <div
                      style={{
                        background: C.card,
                        borderRadius: 8,
                        padding: 24,
                        textAlign: 'center',
                        marginBottom: 8,
                      }}
                    >
                      <p style={{ color: C.textSec, marginBottom: 12 }}>
                        Log In To Post And Interact!
                      </p>
                      <Link prefetch={false}
                        href={videoLibrarySocialShareHref(router.query.shareVideo)
                          ? `/auth/login?redirect=${encodeURIComponent(videoLibrarySocialShareHref(router.query.shareVideo))}`
                          : '/auth/login'}
                        style={{
                          display: 'inline-block',
                          padding: '10px 24px',
                          background: C.blue,
                          color: 'white',
                          borderRadius: 6,
                          fontWeight: 600,
                          textDecoration: 'none',
                        }}
                      >
                        Log In
                      </Link>
                    </div>
                  )}

                  {/* LIVE STREAMS SECTION */}
                  {liveStreams.length > 0 && (
                    <div style={{ marginBottom: 12 }}>
                      <h4
                        style={{
                          margin: '0 0 10px 4px',
                          fontSize: 16,
                          fontWeight: 700,
                          color: C.text,
                          display: 'flex',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        🔴 Live Now
                      </h4>
                      <div
                        style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 8 }}
                      >
                        {liveStreams.map((stream) => (
                          <div key={stream.id} style={{ flexShrink: 0, width: 280 }}>
                            <LiveStreamCard
                              stream={stream}
                              onClick={() => setWatchingStream(stream)}
                            />
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Pull-to-refresh indicator */}
                  {pullRefreshState !== 'idle' && (
                    <div
                      style={{
                        textAlign: 'center',
                        padding: '12px 0',
                        color: C.textSec,
                        fontSize: 13,
                        fontWeight: 500,
                      }}
                    >
                      {pullRefreshState === 'pulling'
                        ? '\u2193 Release to refresh'
                        : '\u21bb Refreshing...'}
                    </div>
                  )}



                  {/* Phase 8.1: the All / Hands tab, for every visitor. It sits
                      directly above the club filter so the two controls stack;
                      the club "Only" filter keeps narrowing whichever tab is
                      loaded. */}
                  <FeedTabs value={feedTab} onChange={handleFeedTabChange} />

                  {/* ITEM 10: the club-posts filter used to be unreachable -
                      setShowClubPostsOnly(true) was never called anywhere, so both
                      filter expressions below and the "No Club Posts Yet" empty
                      state were dead code. This is the switch. It only appears for
                      someone who actually has a club page. */}
                  {(hasClubPage || ownedPages.length > 0 || posts.some((p) => p.isClubPagePost || p.clubPage?.id || p.metadata?.source_page_id)) && (
                    <div
                      role="group"
                      aria-label="Filter the feed"
                      style={{
                        display: 'flex',
                        gap: 8,
                        padding: '10px 12px',
                        background: C.card,
                        borderRadius: 8,
                        marginBottom: 2,
                        boxShadow: '0 1px 2px rgba(0,0,0,0.1)',
                      }}
                    >
                      {[
                        { on: false, label: 'All Posts' },
                        { on: true, label: 'Clubs Only' },
                      ].map((opt) => {
                        const active = showClubPostsOnly === opt.on;
                        return (
                          <button
                            key={opt.label}
                            type="button"
                            onClick={() => setShowClubPostsOnly(opt.on)}
                            aria-pressed={active}
                            style={{
                              padding: '6px 14px',
                              borderRadius: 20,
                              fontSize: 13,
                              fontWeight: 600,
                              cursor: 'pointer',
                              border: `1px solid ${active ? C.blue : C.border}`,
                              background: active ? '#E7F3FF' : 'transparent',
                              color: active ? C.blue : C.textSec,
                            }}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                  )}

                  {/* Posts Feed. Test the FILTERED array: if every loaded post
                      is from a blocked author, `posts.length` is non-zero but
                      the feed body renders nothing - an empty region with no
                      message and no call to action. */}
                  {posts.filter((p) => !blockedUserIds.has(p.authorId)).length === 0 &&
                  !showClubPostsOnly &&
                  feedTab !== 'hands' ? (
                    <>
                      {inlineReelsCarousel}
                      <div style={{ textAlign: 'center', padding: '36px 24px 48px', color: C.textSec }}>
                        <div style={{ fontSize: 56, marginBottom: 12 }}>🎰</div>
                        <h3 style={{ color: C.text, fontSize: 18, marginBottom: 8 }}>
                          Welcome To Smarter.Poker
                        </h3>
                        <p style={{ marginBottom: 16, lineHeight: 1.5 }}>
                          Your Poker Community Feed Is Empty. Follow Players, Join Clubs, Or Share
                          Your First Hand To Get Started!
                        </p>
                        <div
                          style={{
                            display: 'flex',
                            gap: 8,
                            justifyContent: 'center',
                            flexWrap: 'wrap',
                          }}
                        >
                          <Link prefetch={false}
                            href="/hub/friends"
                            style={{
                              padding: '8px 16px',
                              background: C.blue,
                              color: 'white',
                              borderRadius: 20,
                              fontWeight: 600,
                              textDecoration: 'none',
                              fontSize: 13,
                            }}
                          >
                            Find Players
                          </Link>
                          <span
                            role="button"
                            tabIndex={0}
                            onKeyDown={spKeyActivate}
                            onClick={() => {
                              const input = document.querySelector(
                                '[placeholder*="What\'s on your mind"]'
                              );
                              if (input) {
                                input.scrollIntoView({ behavior: 'smooth' });
                                setTimeout(() => input.focus(), 400);
                              }
                            }}
                            style={{
                              padding: '8px 16px',
                              background: C.card,
                              color: C.text,
                              borderRadius: 20,
                              fontWeight: 600,
                              cursor: 'pointer',
                              fontSize: 13,
                              border: `1px solid ${C.border}`,
                            }}
                          >
                            Create A Post
                          </span>
                        </div>
                      </div>
                    </>
                  ) : (
                    <>
                      {/* Render posts, with one Reels carousel and one Trending Venues
                          card injected near the top - see the insertion points below. */}
                      {(() => {
                        const filteredPosts = posts
                          .filter((p) => !blockedUserIds.has(p.authorId))
                          .filter(
                            (p) =>
                              !showClubPostsOnly ||
                              p.isClubPagePost ||
                              Boolean(p.clubPage?.id) ||
                              Boolean(p.metadata?.source_page_id)
                          );
                        if (showClubPostsOnly && filteredPosts.length === 0) {
                          return (
                            <div
                              style={{
                                textAlign: 'center',
                                padding: '48px 24px',
                                color: C.textSec,
                              }}
                            >
                              <div style={{ fontSize: 48, marginBottom: 12 }}>📋</div>
                              <h3 style={{ color: C.text, fontSize: 16, marginBottom: 8 }}>
                                No Club Posts Yet
                              </h3>
                              <p style={{ marginBottom: 16, lineHeight: 1.5, fontSize: 13 }}>
                                Post As Your Club To See Content Here!
                              </p>
                              <button
                                onClick={() => setShowClubPostsOnly(false)}
                                style={{
                                  padding: '8px 20px',
                                  background: C.blue,
                                  color: 'white',
                                  borderRadius: 6,
                                  fontWeight: 600,
                                  fontSize: 13,
                                  border: 'none',
                                  cursor: 'pointer',
                                  fontFamily: 'inherit',
                                }}
                              >
                                Clear Filter
                              </button>
                            </div>
                          );
                        }
                        if (feedTab === 'hands' && filteredPosts.length === 0) {
                          return (
                            <div
                              data-feed-empty="hands"
                              style={{
                                textAlign: 'center',
                                padding: '48px 24px',
                                color: C.textSec,
                              }}
                            >
                              <h3 style={{ color: C.text, fontSize: 16, marginBottom: 8 }}>
                                No Hands Yet
                              </h3>
                              <p style={{ marginBottom: 16, lineHeight: 1.5, fontSize: 13 }}>
                                Hands Played At The Tables And Shared Here Will Show Up In This Tab.
                              </p>
                              <button
                                type="button"
                                onClick={() => handleFeedTabChange('all')}
                                style={{
                                  padding: '8px 20px',
                                  minHeight: 44,
                                  background: C.blue,
                                  color: 'white',
                                  borderRadius: 6,
                                  fontWeight: 600,
                                  fontSize: 13,
                                  border: 'none',
                                  cursor: 'pointer',
                                  fontFamily: 'inherit',
                                }}
                              >
                                Show All Posts
                              </button>
                            </div>
                          );
                        }
                        // Post cards and injected surfaces are one keyed sibling
                        // sequence. A realtime prepend can move the carousel, but
                        // cannot reparent and remount it under a different post.
                        return buildSocialFeedSequence(filteredPosts).map((item) => {
                          if (item.kind === 'reels') return inlineReelsCarousel;
                          if (item.kind === 'live-clubs') {
                            return <LiveClubsFeedStrip key={item.key} />;
                          }
                          if (item.kind === 'trending-venues') {
                            return (
                              <TrendingVenues
                                key={item.key}
                                onCheckIn={(venue) =>
                                  window.dispatchEvent(
                                    new CustomEvent('sp-trigger-checkin', { detail: venue })
                                  )
                                }
                              />
                            );
                          }
                          if (item.kind === 'share-streak-leaderboard') {
                            return (
                              <ShareStreakLeaderboard
                                key={item.key}
                                currentUserId={user?.id}
                              />
                            );
                          }

                          const p = item.post;
                          return (
                            <PostCard
                              key={item.key}
                              post={{ ...p, isGodMode }}
                              currentUserId={user?.id}
                              currentUserName={user?.name}
                              currentUserAvatar={user?.avatar}
                              onLike={handleLike}
                              onDelete={handleDelete}
                              onComment={(postId) => {
                                // Optimistically update commentCount in parent's post list
                                setPosts((prev) =>
                                  prev.map((post) =>
                                    post.id === postId
                                      ? { ...post, commentCount: (post.commentCount || 0) + 1 }
                                      : post
                                  )
                                );
                              }}
                              onBlock={handleBlockUser}
                              onShare={(postObj, onSuccess) =>
                                setShareModalPost({ ...postObj, _onSuccess: onSuccess })
                              }
                              onOpenClubWaitlist={(clubObj) => setWaitlistModalClub(clubObj)}
                              onOpenArticle={(url, cardTitle) => {
                                // All articles open in-app via the proxy reader.
                                // Cardplayer.com is handled via RSS fallback in /api/proxy — no redirect needed.
                                // ArticleCard resolves its own display title
                                // (metadata, then the post body, then a fallback).
                                // Using the outer post's link_title showed the wrong
                                // heading for any card that was not the primary link.
                                setArticleReader({
                                  open: true,
                                  url,
                                  title: cardTitle || p.link_title || null,
                                });
                              }}
                              authorOnline={onlineIds.has(p.authorId)}
                            />
                          );
                        });
                      })()}

                      {/* Leaderboard fallback: show after all posts if feed has < 5 posts */}
                      {(() => {
                        const fp = posts
                          .filter((p) => !blockedUserIds.has(p.authorId))
                          .filter(
                            (p) =>
                              !showClubPostsOnly ||
                              p.isClubPagePost ||
                              Boolean(p.clubPage?.id) ||
                              Boolean(p.metadata?.source_page_id)
                          );
                        return fp.length < 5 ? (
                          <ShareStreakLeaderboard
                            key="share-streak-lb-fallback"
                            currentUserId={user?.id}
                          />
                        ) : null;
                      })()}

                      {/* ♾️ INFINITE SCROLL: Load more trigger */}
                      <div
                        ref={loadMoreCallbackRef}
                        style={{
                          padding: '20px',
                          textAlign: 'center',
                          minHeight: 60,
                        }}
                      >
                        {loadingMore && (
                          <>
                            {/* Skeleton Post Placeholders */}
                            {[1, 2].map((i) => (
                              <div
                                key={`skeleton-${i}`}
                                style={{
                                  background: C.card,
                                  borderRadius: 8,
                                  padding: 16,
                                  marginBottom: 12,
                                  boxShadow: '0 1px 2px rgba(0,0,0,0.1)',
                                }}
                              >
                                {/* Skeleton header */}
                                <div
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 12,
                                    marginBottom: 16,
                                  }}
                                >
                                  <div
                                    style={{
                                      width: 40,
                                      height: 40,
                                      borderRadius: '50%',
                                      background: '#E4E6EB',
                                      animation: 'pulse 1.5s infinite',
                                    }}
                                  />
                                  <div style={{ flex: 1 }}>
                                    <div
                                      style={{
                                        width: 120,
                                        height: 12,
                                        background: '#E4E6EB',
                                        borderRadius: 6,
                                        marginBottom: 6,
                                        animation: 'pulse 1.5s infinite',
                                      }}
                                    />
                                    <div
                                      style={{
                                        width: 80,
                                        height: 10,
                                        background: '#E4E6EB',
                                        borderRadius: 5,
                                        animation: 'pulse 1.5s infinite',
                                      }}
                                    />
                                  </div>
                                </div>
                                {/* Skeleton content */}
                                <div style={{ marginBottom: 12 }}>
                                  <div
                                    style={{
                                      width: '100%',
                                      height: 10,
                                      background: '#E4E6EB',
                                      borderRadius: 5,
                                      marginBottom: 8,
                                      animation: 'pulse 1.5s infinite',
                                    }}
                                  />
                                  <div
                                    style={{
                                      width: '80%',
                                      height: 10,
                                      background: '#E4E6EB',
                                      borderRadius: 5,
                                      animation: 'pulse 1.5s infinite',
                                    }}
                                  />
                                </div>
                                {/* Skeleton image placeholder */}
                                <div
                                  style={{
                                    width: '100%',
                                    height: 200,
                                    background: '#E4E6EB',
                                    borderRadius: 8,
                                    animation: 'pulse 1.5s infinite',
                                  }}
                                />
                              </div>
                            ))}
                          </>
                        )}
                        {!hasMorePosts && posts.length > 0 && (
                          <p style={{ color: C.textSec, fontSize: 14, textAlign: 'center' }}>
                            You Are Caught Up. New Posts Will Appear Above.
                          </p>
                        )}
                      </div>
                    </>
                  )}

                  {/* Layout CSS — rendered outside of posts conditional so it always applies */}
                  <style>{`
                                    @keyframes spin {
                                        to { transform: rotate(360deg); }
                                    }
                                    @keyframes pulse {
                                        0%, 100% { opacity: 1; }
                                        50% { opacity: 0.5; }
                                    }
                                    .social-feed-column {
                                        max-width: 680px;
                                        overflow-x: hidden;
                                    }
                                    .social-contacts-sidebar {
                                        width: 220px;
                                        flex-shrink: 0;
                                    }
                                    @media (max-width: 768px) {
                                        .social-feed-column {
                                            max-width: 100% !important;
                                            width: 100% !important;
                                        }
                                        .social-feed-layout {
                                            gap: 0 !important;
                                            width: 100% !important;
                                            padding: 0 !important;
                                        }
                                        .social-page-container {
                                            padding: 0 !important;
                                            width: 100% !important;
                                            max-width: 100vw !important;
                                            overflow-x: hidden !important;
                                        }
                                    }
                                    @media (max-width: 900px) {
                                        .social-contacts-sidebar { display: none; }
                                    }
                                `}</style>
                </div>
              </div>
            </>
          )}
        </main>

        {/* Go Live Modal */}
        <GoLiveModal
          isOpen={showGoLiveModal}
          onClose={(action) => {
            setShowGoLiveModal(false);
            LiveStreamService.getLiveStreams()
              .then((streams) => setLiveStreams(streams || []))
              .catch((e) => console.warn('[App] Handled promise rejection:', e?.message || e));
            if (action === 'posted') {
              loadFeed();
            }
          }}
          user={user}
        />

        {/* Live Stream Viewer Modal */}
        {watchingStream && (
          <LiveStreamViewer
            stream={watchingStream}
            userId={user?.id}
            user={user}
            onClose={() => {
              setWatchingStream(null);
              // Refresh live streams
              LiveStreamService.getLiveStreams()
                .then((streams) => setLiveStreams(streams || []))
                .catch((e) => console.warn('[App] Handled promise rejection:', e?.message || e));
            }}
          />
        )}
      </div>

      {/* In-App Article Reader Modal */}
      {articleReader.open && (
        <ArticleReaderModal
          url={articleReader.url}
          title={articleReader.title}
          onClose={() => setArticleReader({ open: false, url: null, title: null })}
        />
      )}

      {/* Delete Post Confirmation Modal */}
      {deletePostId && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Delete post confirmation"
          onKeyDown={(e) => {
            if (e.key === 'Escape') setDeletePostId(null);
          }}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(0,0,0,0.5)',
            zIndex: 1000,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: 16,
          }}
          onClick={() => setDeletePostId(null)}
        >
          <div
            data-sp-skip-a11y="propagation guard, not a control"
            style={{
              background: C.card,
              borderRadius: 12,
              padding: 24,
              maxWidth: 320,
              width: '100%',
              boxShadow: '0 8px 32px rgba(0,0,0,0.3)',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ fontSize: 18, fontWeight: 700, color: C.text, marginBottom: 12 }}>
              Delete This Post?
            </div>
            <div style={{ fontSize: 14, color: C.textSec, marginBottom: 20 }}>
              This Post Will Be Removed From The Feed. You Can Tap The
              &ldquo;Post Deleted&rdquo; Message Within 5 Seconds To Undo.
            </div>
            <div style={{ display: 'flex', gap: 8 }}>
              <button
                onClick={() => setDeletePostId(null)}
                style={{
                  flex: 1,
                  padding: '10px 16px',
                  background: C.bg,
                  color: C.text,
                  border: `1px solid ${C.border}`,
                  borderRadius: 20,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                onClick={confirmDeletePost}
                style={{
                  flex: 1,
                  padding: '10px 16px',
                  background: '#F02849',
                  color: 'white',
                  border: 'none',
                  borderRadius: 20,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Scroll-to-top FAB — hidden during live stream viewing */}
      {showScrollTop && !watchingStream && (
        <button
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          style={{
            position: 'fixed',
            // Sit above the shared footer plus the iPhone home indicator; a
            // literal 80 cleared the nav but not the safe-area inset.
            bottom: 'calc(56px + 16px + env(safe-area-inset-bottom, 0px))',
            right: 20,
            zIndex: 999,
            width: 44,
            height: 44,
            borderRadius: '50%',
            background: C.blue,
            color: 'white',
            border: 'none',
            cursor: 'pointer',
            fontSize: 20,
            fontWeight: 700,
            boxShadow: '0 3px 12px rgba(0,0,0,0.25)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            transition: 'opacity 0.2s ease, transform 0.2s ease',
            opacity: 1,
          }}
          title="Back to top"
        >
          ↑
        </button>
      )}

      {/* Invite Friends Modal */}
      <InviteFriendsModal
        isOpen={showInviteModal}
        onClose={() => setShowInviteModal(false)}
        user={user}
        contacts={contacts}
        onOpenChat={handleOpenChat}
        onSearch={handleSearch}
        searchResults={searchResults}
      />

      {/* Share Post Modal (V2: Share To Feed + Send To Friend) */}
      {shareModalPost && (
        <SharePostModal
          post={shareModalPost}
          authorUsername={shareModalPost?.author?.username}
          currentUser={
            user
              ? { id: user.id, username: user.username || user.name, avatar_url: user.avatar }
              : null
          }
          onClose={() => setShareModalPost(null)}
          onShared={(platform) => {
            if (shareModalPost._onSuccess) shareModalPost._onSuccess();
          }}
        />
      )}
      {/* Live Club Waitlist Modal triggered from Club Posts in Feed */}
      <ClubWaitlistModal
        isOpen={Boolean(waitlistModalClub)}
        onClose={() => setWaitlistModalClub(null)}
        club={waitlistModalClub}
      />

      {newPostsCount > 0 && (
        <button
          onClick={async () => {
            setNewPostsCount(0);
            if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
            await loadFeed(0, false);
          }}
          style={{
            position: 'fixed',
            top: 76,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1200,
            background: '#2374E1',
            color: '#fff',
            border: 'none',
            borderRadius: 20,
            padding: '8px 18px',
            fontSize: 13,
            fontWeight: 700,
            cursor: 'pointer',
            boxShadow: '0 4px 16px rgba(0,0,0,0.25)',
          }}
        >
          {newPostsCount === 1 ? '1 new post' : `${newPostsCount} new posts`} ↑
        </button>
      )}
      <ActiveWaitlistPill />
    </PageTransition>
  );
}

export default function SocialMediaPageWithBoundary() {
  return (
    <HubErrorBoundary name="SocialMedia">
      <SocialProfileGateForCurrentUser />
      <SocialMediaPage />
    </HubErrorBoundary>
  );
}
