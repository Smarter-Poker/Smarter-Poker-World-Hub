/**
 *  SMARTER.POKER MESSENGER V2.0
 * Full-featured SmarterPoker Messenger clone with premium design
 * Real-time chat, read receipts, typing indicators, and poker-themed UI
 * Enhanced with: optimistic updates, message reactions, sound notifications
 */

import Head from 'next/head';
import { useAvatar } from '../../src/contexts/AvatarContext';
import { invoiceQuestionHref } from '../../src/lib/invoiceDisplay.mjs';
import { toggleMessageReaction } from '../../src/lib/messengerReactions.mjs';
import SEOHead from '../../src/components/seo/SEOHead';
import { hubProductSchema } from '../../src/lib/seo/hubPageSchema';

const MESSENGER_SCHEMA = hubProductSchema({
    path: '/hub/messenger',
    name: 'Smarter.Poker Messenger & Video Calls',
    description:
        'Direct And Group Messages For Poker Players, Plus One-On-One Voice And Video Calls In The Browser. Free With An Account.',
    applicationCategory: 'CommunicationApplication',
    applicationSubCategory: 'InstantMessagingApplication',
    trail: [['Hub', '/hub'], ['Messenger', '/hub/messenger']],
});
import Link from 'next/link';
import { useRouter } from 'next/router';
import dynamic from 'next/dynamic';
import { useState, useEffect, useRef, useCallback, useMemo, Fragment } from 'react';
import Image from 'next/image';
import { ArenaSupport } from '../../src/components/messenger/ArenaSupport';
import { ArenaRewardMessage, useArenaRewards } from '../../src/components/messenger/ArenaRewardMessage';
import { arenaCard, isSupportThread, SUPPORT_ID } from '../../src/lib/messenger/arenaRewards.mjs';
import { supabase } from '../../src/lib/supabase';
import { getAuthUser, getAccessToken, ensureAuthReady, authedFetch } from '../../src/lib/authUtils';
import useMessengerConversationLink from '../../src/hooks/useMessengerConversationLink';
import useMessengerContinuity from '../../src/hooks/useMessengerContinuity';
import ContinuityStatus from '../../src/components/messenger/ContinuityStatus';
import { canUseWelcome, welcomeDraftKey } from '../../src/lib/notifications/joinWelcome.mjs';
import { isMessageId, visibleMessageBoundary } from '../../src/lib/messengerContinuity.mjs';
import { broadcastSync, listenBroadcast } from '../../src/lib/broadcastSync';
import { HubErrorBoundary } from '../../src/components/ui/HubErrorBoundary';
import { getMenuConfig } from '../../src/config/hamburgerMenus';
import { messengerPreferences } from '../../src/services/preferences-service';

import UniversalHeader from '../../src/components/ui/UniversalHeader';
// The plain submission form for every account; the configured bug report
// recipient also gets the incoming reports and their unread badge here.
const BugReportInboxWidget = dynamic(() => import('../../src/components/messenger/BugReportInboxWidget'), { ssr: false });
import { eventBus, EventType, busEmit } from '../../src/engine/EventBus';
import useTrainingBus from '../../src/hooks/useTrainingBus';
import useMessengerSearch from '../../src/hooks/useMessengerSearch';
import { resolveMessengerClubEntry } from '../../src/lib/messengerClubEntry.mjs';
import MessengerChips from '../../src/components/messenger/dock/MessengerChips';
import { AccountLabel, PokerAlias, SupportBadge } from '../../src/components/messenger/dock/PokerAlias';
import {
    SMARTER_POKER_OFFICIAL_ID,
    SMARTER_POKER_SUPPORT_ID,
    dockAccount,
    dockAccountLabel,
    isOfficialBroadcastAccount,
    isOfficialMessengerAccount,
    officialConversationPreview,
} from '../../src/components/messenger/dock/dockState.mjs';
import {
    classifyOfficialThreadMessage,
    formatBatchOfficialHandoff,
    groupOfficialAlertStorms,
    officialBugReportControls,
    parseOfficialBugReport,
    publishReliabilityIncidentTriage,
    confirmedAlertHides,
    reliabilityIncidentControls,
} from '../../src/lib/messenger/reliabilityIncident.mjs';
import { safeCopyToClipboard } from '../../src/lib/clipboard';
import { organizeConversations } from '../../src/lib/messengerOrganization.mjs';
import { createMessengerSendOperation, restoreMessengerSendOperations, messengerOperationMessage,
    mergeMessengerPendingMessages, reconcileMessengerMessage, acknowledgeMessengerSend,
    performMessengerSend, forgetMessengerSendOperation, saveMessengerSendOperation, takeClearedDraftRevision } from '../../src/lib/messengerSendOperation.mjs';
import { dockFailureText } from '../../src/components/messenger/dock/dockState.mjs';


// JarvisMessengerWidget's dynamic import was removed 2026-08-21: it was
// declared here and never rendered anywhere in this page, so it only served to
// keep a chunk in the graph. The Jarvis conversation itself is handled inline
// (see handleSelectConversation's isJarvis branch).

// God-Mode Stack
import { useMessengerStore } from '../../src/stores/messengerStore';
import { useOneSignal } from '../../src/contexts/OneSignalContext';
import { useUnreadCount, UNREAD_IDLE_AFTER_MS } from '../../src/hooks/useUnreadCount';
import { announceMessengerActivity } from '../../src/lib/messenger/refreshGate.mjs';
import { useCall } from '../../src/components/calls/CallProvider';
import { isOnline } from '../../src/utils/authGuard';
import { usePresence, refreshPresence } from '../../src/hooks/usePresence';
import { useActiveIdentity } from '../../src/contexts/ActiveIdentityContext';
// BottomNavBar intentionally removed from messenger — input area was blocked

import ClubArenaWorkspace from '../../src/components/messenger/ClubArenaWorkspace';
import { requestPushNudge } from '../../src/lib/push/enrollment-nudge.mjs';
const NoticeBoard = dynamic(() => import('../../src/components/messenger/NoticeBoard'), { ssr: false });
const InvoicesFolder = dynamic(() => import('../../src/components/messenger/InvoicesFolder'), { ssr: false });
const StatementsPanel = dynamic(() => import('../../src/components/messenger/StatementsPanel'), { ssr: false });
const AccountingConversationIntroduction = dynamic(() => import('../../src/components/messenger/AccountingConversationIntroduction'), { ssr: false });
import { getTheme } from '../../src/components/messenger/MessengerTheme';
import { encodeMessageMedia, extractSharedThreadMedia, formatReplyQuote, isStructuredMessageContent, mediaThumbnailUrl, resolveUploadMedia, resolveVoiceUploadMeta, stripForwardPrefix, videoPreviewUrl } from '../../src/lib/messenger/messageMedia.mjs';
import { prepareMessengerUploadFile, uploadFileWithProgress } from '../../src/lib/messenger/mediaUpload';
import { SignedAttachmentImage, SignedAttachmentVideo, SignedMediaViewer } from '../../src/components/messenger/SignedAttachment';
import { messengerPreviewText } from '../../src/lib/messengerPreview.mjs';
import useDepositThreads from '../../src/hooks/useDepositThreads';
import { DepositCard, DepositFilter, DepositList } from '../../src/components/messenger/DepositThreads';
import { threadReceipt } from '../../src/lib/messenger/depositThreads.mjs';
import { isPersonalDirect, peopleNeedle, rankPeople } from '../../src/lib/messenger/peopleSearch.mjs';

// Default light theme (overridden at component level)
let C = getTheme(false);

// ═══════════════════════════════════════════════════════════════════════════
// 🔧 UTILITY FUNCTIONS & HOOKS
// ═══════════════════════════════════════════════════════════════════════════

// Phase 3: Sound preference gate — only play if messageSounds is enabled
let _soundPrefsRef = { messageSounds: true };
function setSoundPrefsRef(prefs) { _soundPrefsRef = prefs; }
function playMessageSound() {
    if (!_soundPrefsRef.messageSounds) return; // Respect preference
    try {
        const audio = new Audio('data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2teleR0tRXFuYz0mFTNNaWxofmh+YKStoJd/aGtbL09OYUFRYWOHeoKK');
        audio.volume = 0.3;
        audio.play().catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
    } catch (e) { console.warn("[messenger.js]", e); }
}

function timeAgo(timestamp) {
    if (!timestamp) return '';
    const now = new Date();
    const date = new Date(timestamp);
    const diff = Math.floor((now - date) / 1000);
    if (diff < 60) return 'Just now';
    if (diff < 3600) return `${Math.floor(diff / 60)}m`;
    if (diff < 86400) return `${Math.floor(diff / 3600)}h`;
    if (diff < 604800) return `${Math.floor(diff / 86400)}d`;
    return date.toLocaleDateString();
}

function formatMessageTime(timestamp) {
    if (!timestamp) return '';
    const date = new Date(timestamp);
    return date.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
}

function formatDateHeader(timestamp) {
    if (!timestamp) return '';
    const date = new Date(timestamp);
    const today = new Date();
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    if (date.toDateString() === today.toDateString()) return 'Today';
    if (date.toDateString() === yesterday.toDateString()) return 'Yesterday';
    return date.toLocaleDateString([], { weekday: 'long', month: 'short', day: 'numeric' });
}

function compareMessageTimestamps(left, right) {
    const milliseconds = Date.parse(left) - Date.parse(right);
    if (milliseconds !== 0) return milliseconds;
    // Postgres preserves microseconds; Date.parse alone would acknowledge a
    // later message within the same millisecond as an older read boundary.
    const fraction = value => Number((String(value).match(/\.(\d+)/)?.[1] || '').padEnd(9, '0'));
    return fraction(left) - fraction(right);
}

// ═══════════════════════════════════════════════════════════════════════════
// 📱 smarter-poker-style SVG ICONS
// ═══════════════════════════════════════════════════════════════════════════

import { Phone, Video, Search, Info, SquarePen } from 'lucide-react';
import { spKeyActivate } from '../../src/lib/keyboardActivate';
import { persistReadWithRetry, readFailureMessage } from '../../src/lib/messengerReadRetry.mjs';
import { HEADER_STATS_REFRESH, MESSENGER_SEARCH, pacedTimeout } from '../../src/lib/requestPace/pacedRouteBudget.mjs';

const PhoneIcon = ({ size = 24, color = '#0084FF' }) => (
    <Phone size={size} color={color} strokeWidth={2.5} />
);

const VideoIcon = ({ size = 24, color = '#0084FF' }) => (
    <Video size={size} color={color} strokeWidth={2.5} />
);

const SearchIcon = ({ size = 24, color = '#0084FF' }) => (
    <Search size={size} color={color} strokeWidth={2.5} />
);

const InfoIcon = ({ size = 24, color = '#0084FF' }) => (
    <Info size={size} color={color} strokeWidth={2.5} />
);

// ═══════════════════════════════════════════════════════════════════════════
// 📦 EXTRACTED MESSENGER COMPONENTS (CODE-SPLIT BUNDLE OVERLAY)
// ═══════════════════════════════════════════════════════════════════════════

const Avatar = dynamic(() => import('../../src/components/messenger/Avatar').then(m => m.Avatar), { ssr: false });
const SearchBar = dynamic(() => import('../../src/components/messenger/SearchBar').then(m => m.SearchBar), { ssr: false });

const MessageInput = dynamic(
    () => import('../../src/components/messenger/MessageInput').then(m => m.MessageInput),
    { ssr: false }
);

const MessageBubble = dynamic(
    () => import('../../src/components/messenger/MessageBubble').then(m => m.MessageBubble),
    { ssr: false }
);

const ConversationItem = dynamic(
    () => import('../../src/components/messenger/ConversationItem').then(m => m.ConversationItem),
    { ssr: false }
);

const Toast = dynamic(
    () => import('../../src/components/messenger/MessengerLobbyComponents').then(m => m.Toast),
    { ssr: false }
);

const TypingIndicator = dynamic(
    () => import('../../src/components/messenger/MessengerLobbyComponents').then(m => m.TypingIndicator),
    { ssr: false }
);

const ConversationSkeleton = dynamic(
    () => import('../../src/components/messenger/MessengerLobbyComponents').then(m => m.ConversationSkeleton),
    { ssr: false }
);

const EmptyConversationState = dynamic(
    () => import('../../src/components/messenger/MessengerLobbyComponents').then(m => m.EmptyConversationState),
    { ssr: false }
);


// ═══════════════════════════════════════════════════════════════════════════
// 🔴 FAVICON BADGE UTILITY
// ═══════════════════════════════════════════════════════════════════════════

// P4 FIX: Reuse cached favicon image to prevent DOM/memory leak
// CRASH FIX: This used to throw InvalidStateError when the favicon failed to
// load (network blip, extension blocking, 404 during deploy churn). The throw
// propagated all the way to HubErrorBoundary and rendered "Messenger
// Temporarily Unavailable" — the entire messenger page died because the
// favicon couldn't be drawn. Now: we never call drawImage on a broken image,
// we attach onerror to recover, and we wrap the whole thing in try/catch so a
// favicon failure can never take down the page.
let _faviconImg = null;
// The site's tab icon (pages/_app.js). There is no /favicon.ico on this site,
// so the badge used to draw on its blank fallback and clearing it pointed the
// tab at a 404 (pre-merge internal link check, 2026-11-28).
const SITE_FAVICON = '/icons/smarter-crest-192.png';
function updateFaviconBadge(count) {
    if (typeof document === 'undefined') return;
    try {
        const link = document.querySelector("link[rel*='icon']") || document.createElement('link');
        link.type = 'image/png';
        link.rel = 'icon';

        if (count <= 0) {
            link.href = SITE_FAVICON;
            if (!link.parentNode) document.head.appendChild(link);
            return;
        }

        const canvas = document.createElement('canvas');
        canvas.width = 32; canvas.height = 32;
        const ctx = canvas.getContext('2d');

        // Reuse cached image to avoid repeated Image() allocations.
        // If a previous load errored we reset to null so this call retries.
        if (!_faviconImg) {
            _faviconImg = new window.Image();
            _faviconImg.onerror = () => { _faviconImg = null; };
            _faviconImg.src = SITE_FAVICON;
        }

        const draw = () => {
            try {
                // `complete` is true for BOTH successful loads AND failed loads
                // (404, broken state). naturalWidth>0 is the actual liveness check.
                if (!_faviconImg || !_faviconImg.naturalWidth) {
                    // Image is broken — render a solid-color badge with no base
                    // so we still get the unread-count signal in the tab.
                    ctx.fillStyle = '#0a0a15';
                    ctx.fillRect(0, 0, 32, 32);
                } else {
                    ctx.drawImage(_faviconImg, 0, 0, 32, 32);
                }
                ctx.beginPath();
                ctx.arc(24, 8, 9, 0, 2 * Math.PI);
                ctx.fillStyle = '#E41E3F';
                ctx.fill();
                ctx.strokeStyle = '#fff';
                ctx.lineWidth = 1.5;
                ctx.stroke();
                ctx.fillStyle = '#fff';
                ctx.font = 'bold 11px Arial';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText(count > 9 ? '9+' : String(count), 24, 8.5);
                link.href = canvas.toDataURL('image/png');
                if (!link.parentNode) document.head.appendChild(link);
            } catch (drawErr) {
                // Never let favicon drawing crash the page.
                console.warn('[messenger] favicon draw failed (non-fatal):', drawErr?.message || drawErr);
                _faviconImg = null;
            }
        };

        if (_faviconImg.complete) {
            // complete=true for both load and error — draw() handles both branches.
            draw();
        } else {
            _faviconImg.onload = draw;
            // onerror was set above; on error _faviconImg is reset and we skip drawing.
        }
    } catch (outerErr) {
        // Defensive — DOM access can fail during tab close, page transition, etc.
        console.warn('[messenger] favicon update failed (non-fatal):', outerErr?.message || outerErr);
    }
}


// ═══════════════════════════════════════════════════════════════════════════
// 📱 MAIN MESSENGER PAGE
// ═══════════════════════════════════════════════════════════════════════════

// Recovery must work even when access to the old thread is gone. This
// account-local list never needs a history read and cannot send anything.
function PendingSends({ actorId, onRemove, theme, buttonStyle }) {
    const [records, setRecords] = useState([]);
    const [feedback, setFeedback] = useState('');
    const [removing, setRemoving] = useState(null);
    useEffect(() => {
        if (!actorId) return;
        const refresh = event => {
            if (event?.key && !event.key.startsWith('sp-messenger-send-v1:')) return;
            try { setRecords(restoreMessengerSendOperations(localStorage, actorId)); }
            catch { setRecords([]); }
        };
        refresh();
        window.addEventListener('storage', refresh);
        window.addEventListener('messenger-pending-changed', refresh);
        return () => {
            window.removeEventListener('storage', refresh);
            window.removeEventListener('messenger-pending-changed', refresh);
        };
    }, [actorId]);
    if (!records.length) return null;
    return <details style={{ padding: '6px 14px', maxHeight: '36vh', overflowY: 'auto', flexShrink: 0, color: theme.text, fontSize: 14 }}>
        <summary style={{ cursor: 'pointer', color: theme.blue, fontWeight: 600, padding: '8px 0' }}>Unconfirmed Messages ({records.length})</summary>
        <p style={{ marginBottom: 6 }}>Check The Conversation Before Sending Again.</p>
        <div role="status">{feedback}</div>
        {records.map(operation => {
            const row = messengerOperationMessage(operation);
            return <div key={operation.requestId} style={{ marginBottom: 10, borderTop: `1px solid ${theme.border}`, paddingTop: 6 }}>
                <small>{new Date(operation.createdAt).toLocaleString()}</small><br /><small>{row.sendProblem}</small>
                <textarea readOnly aria-label="Saved message" value={row.content} style={{ width: '100%', display: 'block', padding: '6px 10px', margin: '6px 0', borderRadius: 8, color: theme.text, background: theme.bg }} />
                <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                <button type="button" style={buttonStyle} onClick={async () => setFeedback(await safeCopyToClipboard(row.content) ? 'Copied' : 'Select The Text To Copy It Manually.')}>Copy Text</button>
                {removing === operation.requestId ? <>
                    <button type="button" style={buttonStyle} onClick={() => { if (!onRemove(operation)) setFeedback('Could Not Remove This Copy.'); }}>Confirm Removal</button>
                    <button type="button" style={buttonStyle} onClick={() => setRemoving(null)}>Cancel</button>
                </> : <button type="button" style={buttonStyle} onClick={() => setRemoving(operation.requestId)}>Remove Local Copy</button>}
                </div>
            </div>;
        })}
    </details>;
}

function MessengerPage() {
    // Zustand Global State (replaces UI-related useState)
    const showNewChat = useMessengerStore((s) => s.showNewChat);
    const setShowNewChat = useMessengerStore((s) => s.setShowNewChat);
    const showSearch = useMessengerStore((s) => s.showSearch);
    const setShowSearch = useMessengerStore((s) => s.setShowSearch);

    // 🚌 EventBus session tracking + DATA_MUTATED listener
    useTrainingBus('messenger');

    // Refresh friends sidebar when friendships change on other pages
    useEffect(() => {
        let debounceTimer = null;
        let mounted = true;
        const unsub = eventBus.on(EventType.DATA_MUTATED, (payload) => {
            if (payload?.entity === 'friends') {
                clearTimeout(debounceTimer);
                debounceTimer = setTimeout(async () => {
                    if (!mounted) return;
                    try {
                        const token = getAccessToken();
                        const resp = await authedFetch('/api/friends?action=list', {
                            headers: { 'Authorization': 'Bearer ' + token }
                        }).then(r => r.json()).catch(() => ({ data: { friends: [] } }));
                        if (mounted && resp?.data?.friends) setFriends(resp.data.friends);
                    } catch (e) { console.warn('[App] Handled exception:', e?.message || e); }
                }, 800);
            }
        });
        return () => { mounted = false; clearTimeout(debounceTimer); unsub(); };
    }, []);

    // Identity switching
    const { ownedPages, switchToPersonal, switchToClub } = useActiveIdentity();
    const [clubAccess, setClubAccess] = useState({ userId: null, clubs: [] });
    const [workspaceSelection, setWorkspaceSelection] = useState({ clubId: null, folder: 'messages' });
    // The combined inbox folds an issuer's per-club invoice threads into one
    // row; a read from it reads them all (see /api/messenger/mark-read).
    const combinedInboxRef = useRef(true);
    combinedInboxRef.current = !workspaceSelection.clubId;
    const [markingAllRead, setMarkingAllRead] = useState(false);
    const [inboxError, setInboxError] = useState(null);
    const [pendingConversationId, setPendingConversationId] = useState(null);
    const clubDrawerOpen = !!workspaceSelection.clubId;
    // A meaningful moment for notifications: the person opened their invoices.
    // The prompt host decides whether an ask is allowed (cool-down, already on,
    // blocked, and never for the owner's receipts).
    const invoiceWorkspaceOpen = clubDrawerOpen && workspaceSelection.folder === 'invoices';
    useEffect(() => {
        if (invoiceWorkspaceOpen) requestPushNudge('invoice_workspace');
    }, [invoiceWorkspaceOpen]);


    const getClubMetadata = () => {
        if (isClubMode && clubPage) {
            return {
                is_club_identity: true,
                club_id: clubPage.id,
                club_name: clubPage.name,
                club_avatar: clubPage.avatar_url
            };
        }
        return null;
    };

    // 🛡️ INSTANT AUTH: Initialize user synchronously from localStorage
    // Prevents "Sign In" flash while async profile fetch completes
    const [user, setUser] = useState(() => {
        if (typeof window === 'undefined') return null;
        try {
            const authUser = getAuthUser();
            if (authUser) {
                return {
                    ...authUser,
                    username: authUser.user_metadata?.poker_alias || authUser.user_metadata?.username || null,
                    avatar_url: authUser.user_metadata?.avatar_url || null,
                    full_name: authUser.user_metadata?.full_name || null,
                };
            }
        } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
        return null;
    });
    const authIdentityRef = useRef(user?.id || null);
    const authGenerationRef = useRef(0);
    // The old global cache could paint another account or club before auth.
    const [loading, setLoading] = useState(true);
    const [conversations, setConversations] = useState([]);
    const joinedClubs = clubAccess.userId === user?.id ? clubAccess.clubs : [];
    const selectedClub = joinedClubs.find(c => c.id === workspaceSelection.clubId);
    // Entering a club does not make an ordinary member its representative.
    const clubPage = selectedClub?.canManage ? ownedPages.find(p => p.id === selectedClub.pageId) : null;
    const isClubMode = !!clubPage;
    const hasClubPage = !!clubPage;
    const workspaceBase = `${user?.id || ''}:${workspaceSelection.clubId || 'social'}:${workspaceSelection.folder}`;
    const workspaceEpochRef = useRef({ key: null, generation: 0 });
    if (workspaceEpochRef.current.key !== workspaceBase) {
        workspaceEpochRef.current = { key: workspaceBase, generation: workspaceEpochRef.current.generation + 1 };
    }
    const workspaceKey = `${workspaceBase}:${workspaceEpochRef.current.generation}`;
    const workspaceRef = useRef(workspaceKey);
    workspaceRef.current = workspaceKey;
    const [activeConversation, setActiveConversation] = useState(null);
    const [recordClub, setRecordClub] = useState(null);
    const [messages, setMessages] = useState([]);
    const arenaRewards = useArenaRewards(supabase, user?.id, messages);
    const messagesRef = useRef(messages);
    messagesRef.current = messages;
    const sendOperationsRef = useRef(new Map());
    const sendOperationRef = useRef(null);
    const forwardOperationRef = useRef(null);
    const [loadingMessages, setLoadingMessages] = useState(false);
    const [hasMoreMessages, setHasMoreMessages] = useState(true);
    const [loadingOlderMessages, setLoadingOlderMessages] = useState(false);
    const [searchQuery, setSearchQuery] = useState('');
    const [people, setPeople] = useState(null);
    const [peopleDismissed, setPeopleDismissed] = useState(false);
    const [isMobile, setIsMobile] = useState(false);
    const [showSidebar, setShowSidebar] = useState(true);
    const [composing, setComposing] = useState(false);
    const [toast, setToast] = useState(null);
    const [messageRequestCount, setMessageRequestCount] = useState(0);
    const [isTyping, setIsTyping] = useState(false);
    const [otherTyping, setOtherTyping] = useState(false);
    // New enhanced features
    const [messageSearchQuery, setMessageSearchQuery] = useState('');
    const [showMessageSearch, setShowMessageSearch] = useState(false);
    useEffect(() => {
        if (!showMessageSearch) setMessageSearchQuery('');
    }, [showMessageSearch]);
    const [totalUnreadCount, setTotalUnreadCount] = useState(0);
    const [onlineUsers, setOnlineUsers] = useState(new Set());
    const [friends, setFriends] = useState([]); // Friends list for quick access
    const [showUserInfo, setShowUserInfo] = useState(false);
    const [stagedMediaFile, setStagedMediaFile] = useState(null);
    const [isDragOverChat, setIsDragOverChat] = useState(false);
    const [galleryViewerItem, setGalleryViewerItem] = useState(null);
    const dragDepthRef = useRef(0);
    // Editing State
    const [editingMessage, setEditingMessage] = useState(null); // message being edited
    const [editText, setEditText] = useState('');
    // Reply State
    const [replyToMessage, setReplyToMessage] = useState(null); // message being replied to
    // Forward State
    const [forwardingMessage, setForwardingMessage] = useState(null); // message to forward
    // Dark Mode Detection
    const [isDarkMode, setIsDarkMode] = useState(false);
    // Online Presence
    // When the other person left this messenger page during this visit (the
    // messenger-online channel's leave), shown as "Active Xm ago" only while
    // the platform answer below says they are no longer online.
    const [otherUserLastSeen, setOtherUserLastSeen] = useState(null);
    // Green dot = online anywhere on Smarter.Poker, the same answer the feed,
    // profiles and hover cards use (fn_profile_presence via /api/social/presence).
    // The messenger-online channel alone only knew who had THIS page open, so
    // everyone online elsewhere on the platform showed a red dot here.
    const presenceIds = useMemo(() => {
        const ids = [];
        for (const conv of conversations) {
            const other = conv.otherUser || conv.participants?.find(p => p.id !== user?.id);
            if (other?.id) ids.push(other.id);
        }
        if (activeConversation?.otherUser?.id) ids.push(activeConversation.otherUser.id);
        return ids;
    }, [conversations, activeConversation?.otherUser?.id, user?.id]);
    const platformOnline = usePresence(presenceIds);
    const mergedOnlineUsers = useMemo(() => {
        const merged = new Set(onlineUsers);
        for (const id of platformOnline) merged.add(id);
        return {
            has: (id) => typeof id === 'string' && (merged.has(id) || merged.has(id.toLowerCase())),
        };
    }, [onlineUsers, platformOnline]);
    const activeOtherId = activeConversation?.otherUser?.id;
    // One answer for the header, the avatar dot and the inbox dots (2026-11-11):
    // the platform presence (fn_profile_presence, refreshed every minute and
    // the moment they send a message) or this page's live channel. The header
    // used to keep its own sticky copy, set once when the chat opened and
    // overwritten to Offline by every channel sync that did not include them,
    // so a person active anywhere else on Smarter.Poker read Offline here.
    const isActiveOtherOnline = !!activeConversation?.isJarvis || (!!activeOtherId && mergedOnlineUsers.has(activeOtherId));
    const { controller: continuity, edit: editContinuity, flush: flushContinuity, beginSend: beginDraftSend, endSend: endDraftSend } = useMessengerContinuity({
        actorId: user?.id, scope: workspaceKey, identityRef: authIdentityRef,
        workspace: { workspace: workspaceSelection.clubId ? 'club' : 'social', clubId: workspaceSelection.clubId, folder: workspaceSelection.folder },
    });
    const pinnedConvoIds = continuity.pins;
    // The main inbox is read as a window: every unread thread, every pinned
    // thread, every invoice that still requires action, and the newest of the
    // rest (FEED_WINDOW in messengerWorkspace.mjs). The server is told the
    // pins so a pinned thread is returned however old it is.
    const pinnedConvoIdsRef = useRef([]);
    pinnedConvoIdsRef.current = Array.isArray(pinnedConvoIds) ? pinnedConvoIds : [];
    const feedWindowRef = useRef({ key: workspaceKey, size: 0 });
    if (feedWindowRef.current.key !== workspaceKey) feedWindowRef.current = { key: workspaceKey, size: 0 };
    const [feedOlder, setFeedOlder] = useState({ key: null, hasOlder: false, olderWindow: 0, loading: false });
    const feedHasOlder = !workspaceSelection.clubId && feedOlder.hasOlder && feedOlder.key === workspaceKey;
    const [showSavedMessages, setShowSavedMessages] = useState(false);
    const [hasNewerMessages, setHasNewerMessages] = useState(false);
    const [loadingNewerMessages, setLoadingNewerMessages] = useState(false);
    const [historyError, setHistoryError] = useState(null);
    const [firstUnreadMessageId, setFirstUnreadMessageId] = useState(null);
    const historyWindowRef = useRef({ conversationId: null, hasNewer: false });
    const pendingScrollRef = useRef(null);
    const explicitAnchorRef = useRef(null);
    const stickToBottomRef = useRef(true);
    const userTouchScrollingRef = useRef(false);
    const touchScrollReleaseTimerRef = useRef(null);
    useEffect(() => () => {
        if (touchScrollReleaseTimerRef.current) clearTimeout(touchScrollReleaseTimerRef.current);
    }, []);
    const visibleReadRef = useRef(null);
    const lastVisibleReadRef = useRef(null);
    const restoreSequenceRef = useRef(0);
    // Stable identity for "which conversations exist", independent of order or
    // of the array being rebuilt. See the request-count effect below.
    const conversationIdKey = useMemo(
        () => (conversations || []).map(c => c.id).sort().join(','),
        [conversations]
    );

    // Users this account has blocked. send-message and start-conversation have
    // enforced messenger_blocked for a while, but nothing in this messenger
    // ever wrote it - the only writer was the in-game table messenger - so the
    // table was empty platform-wide and blocking did nothing here.
    const [blockedUserIds, setBlockedUserIds] = useState([]);
    const depositInbox = useDepositThreads(supabase, user?.id,
        !workspaceSelection.clubId && workspaceSelection.folder === 'messages' ? workspaceKey : null, blockedUserIds);
    // Account-scoped tombstones also protect cached and already-running reads.
    const deletedMessageIdsRef = useRef(new Map());
    const legacyDeletionOwnerRef = useRef(null);
    const getHiddenMessageIds = () => {
        const account = user?.id;
        if (!account) return new Set();
        let ids = deletedMessageIdsRef.current.get(account);
        if (!ids) {
            try { ids = new Set(JSON.parse(localStorage.getItem(`sp-hidden-messages:${account}`) || '[]')); }
            catch { ids = new Set(); }
            // Preserve existing browser deletions during the account-scoping upgrade.
            // Claim the legacy browser state once; subsequent accounts use their own key.
            if (!legacyDeletionOwnerRef.current) legacyDeletionOwnerRef.current = account;
            if (legacyDeletionOwnerRef.current === account) {
                try {
                    const legacy = JSON.parse(localStorage.getItem('sp-hidden-messages') || '[]');
                    if (Array.isArray(legacy) && legacy.length) {
                        for (const id of legacy) if (isMessageId(id)) ids.add(id);
                        localStorage.setItem(`sp-hidden-messages:${account}`, JSON.stringify([...ids]));
                        localStorage.removeItem('sp-hidden-messages');
                    }
                } catch { /* Retain the legacy ids in this account's in-memory set. */ }
            }
            deletedMessageIdsRef.current.set(account, ids);
        }
        return ids;
    };
    const deletionFlightsRef = useRef(new Set());
    // Jarvis's daily limit applies only once the server has said "not VIP".
    const { isVip, vipResolved } = useAvatar();
    const jarvisLimited = vipResolved && !isVip;
    const { startCall: startAppCall } = useCall();

    // Hamburger Menu State
    const [menuOpen, setMenuOpen] = useState(false);
    const [preferences, setPreferences] = useState({
        notifications: true,
        readReceipts: true,
        activeStatus: true,
        messageSounds: true
    });
    // Ref mirror of preferences to avoid stale closures in long-lived WebSocket callbacks
    const preferencesRef = useRef(preferences);
    useEffect(() => { preferencesRef.current = preferences; setSoundPrefsRef(preferences); }, [preferences]);

    // Message Cache for Instant Display — Map with LRU eviction (max 20 conversations)
    const MESSAGE_CACHE_MAX = 20;
    const messageCacheRef = useRef(new Map());
    useEffect(() => {
        if (activeConversation?.id && messages.length > 0) {
            const cache = messageCacheRef.current;
            // Move to end (most recent) — delete+re-set implements LRU
            cache.delete(activeConversation.id);
            cache.set(activeConversation.id, messages);
            // Evict oldest entry if over limit
            if (cache.size > MESSAGE_CACHE_MAX) {
                const oldestKey = cache.keys().next().value;
                cache.delete(oldestKey);
            }
        }
    }, [messages, activeConversation?.id]);

    // Phase 3: Connection status state
    const [connectionStatus, setConnectionStatus] = useState('connected'); // 'connected' | 'reconnecting' | 'disconnected'
    // Phase 3: Scroll-to-bottom FAB state
    const [showScrollDown, setShowScrollDown] = useState(false);

    // OneSignal Push Notifications
    const { isInitialized: pushReady, subscribe: subscribePush } = useOneSignal();

    // Dark Mode detection & theme override
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const mq = window.matchMedia('(prefers-color-scheme: dark)');
        const handler = (e) => { setIsDarkMode(e.matches); C = getTheme(e.matches); };
        setIsDarkMode(mq.matches);
        C = getTheme(mq.matches);
        mq.addEventListener('change', handler);
        return () => mq.removeEventListener('change', handler);
    }, []);

    // Load preferences from service (localStorage + Supabase)
    useEffect(() => {
        let cancelled = false;
        messengerPreferences.get(user?.id).then(prefs => {
            if (!cancelled) setPreferences(prefs);
        });
        return () => { cancelled = true; };
    }, [user]);

    // Preference update handler with Supabase sync
    const updatePreference = async (key, value) => {
        const previous = preferences;
        const updated = { ...preferences, [key]: value };
        setPreferences(updated);
        try {
            await messengerPreferences.update(user?.id, { [key]: value });
        } catch (error) {
            // A persisted delivery setting must never be shown as changed when
            // the write failed. Restore the previous account-confirmed value.
            setPreferences(previous);
            setToast({ type: 'error', message: 'Could Not Save Notification Preference' });
            return;
        }

        // The persisted messenger_alerts setting now governs delivery. Enabling
        // it can enroll this device; disabling it leaves the subscription in
        // place but the server gate suppresses Messenger alerts on every device.
        if (key === 'notifications') {
            if (value && pushReady && subscribePush) {
                try {
                    await subscribePush();
                    setToast({ type: 'success', message: 'Push Notifications Enabled' });
                } catch (e) {
                    console.warn('[Messenger] Push subscribe error:', e);
                }
            } else if (!value && pushReady) {
                // Note: OneSignal doesn't have a direct unsubscribe in the hook,
                // but disabling the preference stops sound + visual notifications
                setToast({ type: 'info', message: 'Notifications Disabled' });
            }
        }
    };

    // Global unread count for header badge - refresh after reading messages
    const { refreshUnread, messengerUnread } = useUnreadCount();
    const [workspaceUnread, setWorkspaceUnread] = useState(null);
    const loadedWorkspaceUnreadRef = useRef({ key: null, byConv: new Map(), counts: null, noticeBoardUnread: null });
    const [incomingRead, setIncomingRead] = useState(null);
    // Owner rule 2026-10-24: a message notification must put that thread at
    // the top right away. The header snapshot updates on the notification's
    // arrival; when its unread total rises, reload the inbox instead of
    // waiting for the 30-second poll.
    const globalMessengerUnread = typeof messengerUnread?.total === 'number' ? messengerUnread.total : null;
    const lastGlobalMessengerUnreadRef = useRef(null);

    const messagesEndRef = useRef(null);
    const searchInputRef = useRef(null);
    const typingTimeout = useRef(null);
    const activeConversationRef = useRef(null);
    const profileCacheRef = useRef(new Map()); // Cache sender profiles to avoid repeated fetches (LRU, max 50)
    const PROFILE_CACHE_MAX = 50;
    const messagesContainerRef = useRef(null); // Scroll container for pagination position preservation

    // Keep ref in sync so global RT channel can read it without re-subscribing
    useEffect(() => { activeConversationRef.current = activeConversation; }, [activeConversation]);
    // The 30s inbox poll is deliberately NOT re-created when the sidebar
    // changes (that would tear down and rebuild the interval on every
    // incoming message), so it reads the current list through a ref.
    const conversationsRef = useRef([]);
    useEffect(() => { conversationsRef.current = conversations; }, [conversations]);
    const typingChannelRef = useRef(null);

    // Menu config with handlers
    const menuConfig = getMenuConfig('messenger', user, preferences, {
        setNotifications: (val) => updatePreference('notifications', val),
        setReadReceipts: (val) => updatePreference('readReceipts', val),
        setActiveStatus: (val) => updatePreference('activeStatus', val),
        setMessageSounds: (val) => updatePreference('messageSounds', val)
    });

    // Check for mobile and iOS/PWA virtual keyboard visualViewport offset
    const [keyboardOffsetPx, setKeyboardOffsetPx] = useState(0);
    const [canNativeShare, setCanNativeShare] = useState(false);
    useEffect(() => {
        setCanNativeShare(typeof navigator !== 'undefined' && typeof navigator.share === 'function');
        const check = () => {
            setIsMobile(window.innerWidth < 768);
            const vv = window.visualViewport;
            if (vv) {
                const kb = Math.max(0, Math.round(window.innerHeight - vv.height - (vv.offsetTop || 0)));
                setKeyboardOffsetPx(kb > 60 ? kb : 0);
            } else {
                setKeyboardOffsetPx(0);
            }
        };
        check();
        window.addEventListener('resize', check);
        window.visualViewport?.addEventListener('resize', check);
        window.visualViewport?.addEventListener('scroll', check);
        // iOS scrolls the whole page to clear the keyboard and can leave it there
        // when the keyboard closes. This page is exactly one screen tall on a
        // phone, so any scroll left over is that, and taps land beside the buttons.
        let settling = null;
        const settle = () => {
            clearTimeout(settling);
            settling = setTimeout(() => {
                const typing = document.activeElement?.matches?.('input, textarea, select, [contenteditable="true"]');
                if (!typing && window.innerWidth < 768 && window.scrollY > 0) window.scrollTo(0, 0);
            }, 300);
        };
        document.addEventListener('focusout', settle);
        document.addEventListener('visibilitychange', settle);
        return () => {
            clearTimeout(settling);
            document.removeEventListener('focusout', settle);
            document.removeEventListener('visibilitychange', settle);
            window.removeEventListener('resize', check);
            window.visualViewport?.removeEventListener('resize', check);
            window.visualViewport?.removeEventListener('scroll', check);
        };
    }, []);

    // Reset per-conversation overlay state whenever the active thread changes.
    useEffect(() => {
        setShowUserInfo(false);
        setStagedMediaFile(null);
        setIsDragOverChat(false);
        setGalleryViewerItem(null);
        dragDepthRef.current = 0;
    }, [activeConversation?.id]);

    // Phase 3: Keyboard shortcuts (Escape closes panels)
    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') {
                if (galleryViewerItem) { setGalleryViewerItem(null); return; }
                if (showUserInfo) { setShowUserInfo(false); return; }
                if (showMessageSearch) { setShowMessageSearch(false); return; }
                if (forwardingMessage) { setForwardingMessage(null); return; }
                if (editingMessage) { setEditingMessage(null); setEditText(''); return; }
                if (replyToMessage) { clearReply(); return; }
                if (menuOpen) { setMenuOpen(false); return; }
                // On mobile, Escape navigates back to sidebar
                if (isMobile && activeConversation) { setActiveConversation(null); setShowSidebar(true); return; }
            }
        };
        window.addEventListener('keydown', handleKeyDown);
        return () => window.removeEventListener('keydown', handleKeyDown);
    }, [galleryViewerItem, showUserInfo, showMessageSearch, forwardingMessage, editingMessage, replyToMessage, menuOpen, isMobile, activeConversation]);

    // NOTE: Identity-switch reload effect is placed AFTER loadConversationsRef declaration below

    // Phase 3: Connection status monitor (navigator.onLine + Supabase health)
    // On reconnect, reload conversations and the active conversation to catch missed messages.
    const goOnlineUserRef = useRef(null);
    const loadConversationsRef = useRef(null);
    const loadMessagesRef = useRef(null);
    const markConversationReadRef = useRef(null);
    // A read receipt retrying after this page unmounted must stop, not replay
    // or toast into a page that is gone.
    const readReceiptsMountedRef = useRef(true);
    useEffect(() => { readReceiptsMountedRef.current = true; return () => { readReceiptsMountedRef.current = false; }; }, []);
    const inboxRequestSequence = useRef(0);
    const messagesRequestSequence = useRef(0);
    // PERF 2026-08-24: in-flight de-duplication for loadConversations.
    // Opening the messenger fired the SAME full inbox request 3-4 times
    // concurrently: the init effect, the identity effect (user?.id null->id),
    // the auth listener (INITIAL_SESSION / TOKEN_REFRESHED) and the immediate
    // pollInbox() all call it on mount. Holds { key, promise } so overlapping
    // callers for the same (user, identity context) share one round-trip.
    const loadConvInFlightRef = useRef(null);
    useEffect(() => {
        setWorkspaceSelection({ clubId: null, folder: 'messages' });
        setClubAccess({ userId: null, clubs: [] });
        setPendingConversationId(null);
    }, [user?.id]);


    useEffect(() => {
        activeConversationRef.current = null;
        setActiveConversation(null);
        setMessages([]);
        paginationLockRef.current = null;
        setLoadingOlderMessages(false);
        messageCacheRef.current.clear();
        setConversations([]);
        setSearchQuery('');
        setPeople(null);
        setPeopleDismissed(false);
        setShowMessageSearch(false);
        setShowUserInfo(false);
        setInboxError(null);
        setShowSavedMessages(false);
        setFirstUnreadMessageId(null);
        setHistoryError(null);
        historyWindowRef.current = { conversationId: null, hasNewer: false };
        pendingScrollRef.current = null;
        lastVisibleReadRef.current = null;
        loadedWorkspaceUnreadRef.current = { key: null, byConv: new Map(), counts: null, noticeBoardUnread: null };
        setReplyToMessage(null);
        if (user?.id) { setLoading(true); loadConversationsRef.current?.(user.id); }
    }, [workspaceKey]);
    useEffect(() => { goOnlineUserRef.current = user; }, [user]);
    useEffect(() => {
        const previous = lastGlobalMessengerUnreadRef.current;
        lastGlobalMessengerUnreadRef.current = globalMessengerUnread;
        if (globalMessengerUnread === null || previous === null || globalMessengerUnread <= previous) return;
        const currentUser = goOnlineUserRef.current;
        if (currentUser?.id) loadConversationsRef.current?.(currentUser.id, { invalidate: true });
    }, [globalMessengerUnread]);
    useEffect(() => {
        const goOnline = () => {
            setConnectionStatus('connected');
            // Reload missed messages after reconnect — use refs to avoid stale closures
            const currentUser = goOnlineUserRef.current;
            if (currentUser?.id) {
                loadConversationsRef.current?.(currentUser.id, { invalidate: true });
                const activeConv = activeConversationRef.current;
                if (activeConv?.id && !activeConv.isJarvis) {
                    loadMessagesRef.current?.(activeConv.id);
                }
            }
        };
        // visibilitychange and focus arrive together on a tab return; one
        // reload serves both (each was a forced inbox read). Only wake on
        // focus when returning from an actually hidden tab so Alt-Tab while
        // the tab stayed visible never fires a 35-query inbox refresh.
        let lastWakeAt = 0;
        let wasHidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
        const onVisibility = (event) => {
            if (document.visibilityState === 'hidden') {
                wasHidden = true;
                return;
            }
            if (document.visibilityState !== 'visible' || !isOnline()) return;
            if (event?.type === 'focus' && !wasHidden) return;
            wasHidden = false;
            const now = Date.now();
            if (now - lastWakeAt < 1000) return;
            lastWakeAt = now;
            goOnline();
        };
        const goOffline = () => setConnectionStatus('disconnected');
        const stopUnreadSync = listenBroadcast('smarter_poker_unread_sync', msg => {
            if (msg !== 'refresh_unread') return;
            const currentUser = goOnlineUserRef.current;
            if (currentUser?.id) loadConversationsRef.current?.(currentUser.id, { invalidate: true });
        });
        document.addEventListener('visibilitychange', onVisibility);
        window.addEventListener('focus', onVisibility);
        window.addEventListener('online', goOnline);
        window.addEventListener('offline', goOffline);
        if (!navigator.onLine) setConnectionStatus('disconnected');
        return () => {
            stopUnreadSync();
            document.removeEventListener('visibilitychange', onVisibility);
            window.removeEventListener('focus', onVisibility);
            window.removeEventListener('online', goOnline);
            window.removeEventListener('offline', goOffline);
        };
    }, []);


    // Load user and conversations — PARALLEL init with cache-first render
    useEffect(() => {
        let cancelled = false;
        const authGeneration = authGenerationRef.current;
        const current = () => !cancelled && authGenerationRef.current === authGeneration;
        async function init() {
            try {
                // BULLETPROOF: Use authUtils instead of getSafeUser (avoids AbortError)
                let authUser = getAuthUser();

                // FALLBACK: If sync localStorage check fails, try async session check
                // This catches browser restarts, stale tabs, and token refresh scenarios
                if (!authUser) {
                    try {
                        authUser = await ensureAuthReady(supabase);
                    } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }
                }

                if (authUser && current()) {
                    const token = getAccessToken();
                    const headers = { 'Authorization': 'Bearer ' + token };

                    // PARALLEL: Fire all 3 independent API calls at once
                    const [profileResult, convoResult, friendsResult] = await Promise.allSettled([
                        // 1. Profile
                        authedFetch('/api/user/get-header-stats', {
                            method: 'POST',
                            headers: { ...headers, 'Content-Type': 'application/json' },
                            body: JSON.stringify({})
                        }).then(r => r.json()).catch(() => ({})),
                        // 2. Conversations
                        loadConversations(authUser.id),
                        // 3. Friends
                        authedFetch('/api/friends?action=list', { headers })
                            .then(r => r.json()).catch(() => ({ data: { friends: [] } }))
                    ]);

                    if (!current()) return;

                    // Process profile
                    const profileResp = profileResult.status === 'fulfilled' ? profileResult.value : {};
                    const prof = profileResp?.profile || {};
                    setUser({
                        ...authUser,
                        username: prof.username || authUser.user_metadata?.poker_alias || authUser.user_metadata?.username || null,
                        avatar_url: prof.avatar_url,
                        full_name: prof.full_name,
                        is_vip: prof.is_vip
                    });
                    authIdentityRef.current = authUser.id;

                    // Process friends
                    const friendsResp = friendsResult.status === 'fulfilled' ? friendsResult.value : {};
                    if (friendsResp?.data?.friends) {
                        setFriends(friendsResp.data.friends);
                    }
                }
            } catch (e) {
                console.warn('Init error:', e);
            }
            if (current()) setLoading(false);
        }
        init();
        return () => { cancelled = true; };
    }, []);

    // ═══════════════════════════════════════════════════════════════════════════
    // DEEP-LINK COMPOSE: Auto-start conversation when arriving from profile page
    // URL format: /hub/messenger?compose=username&uid=userId
    // ═══════════════════════════════════════════════════════════════════════════
    const router = useRouter();
    // Track the last-handled uid (not a boolean) so re-clicking Message for a
    // different user in the same session correctly opens THAT conversation.
    const lastHandledUid = useRef(null);
    const [composeFocus, setComposeFocus] = useState(false);
    const deepLinkDraftRef = useRef(null);
    const [questionChoices, setQuestionChoices] = useState(null);
    const [highlightedMessageId, setHighlightedMessageId] = useState(null);
    const [officialFilter, setOfficialFilter] = useState('all');
    const [officialStatusByMessageId, setOfficialStatusByMessageId] = useState({});
    const [clearingResolved, setClearingResolved] = useState(false);
    const [scanningOlderFilter, setScanningOlderFilter] = useState(false);
    const [unreadArrivalBelowId, setUnreadArrivalBelowId] = useState(null);
    const lastRealtimeArrivalIdRef = useRef(null);
    const syncedTicketStatusKeysRef = useRef(new Set());
    useEffect(() => {
        if (!user?.id) return;
        const { compose, uid } = router.query;
        if (!compose || !uid) return;
        // Prevent handling the same deep-link twice (deduplication)
        if (lastHandledUid.current === uid) return;

        lastHandledUid.current = uid;

        // Look up the target user's profile and start a conversation
        const openCompose = async () => {
            try {
                const { data: targetProfile } = await supabase
                    .from('profiles')
                    .select('id, username, avatar_url')
                    .eq('id', uid)
                    .maybeSingle();

                if (targetProfile) {
                    // Auto-start conversation with this user
                    await handleStartConversation(targetProfile);
                    // Signal that the message input should auto-focus for composing
                    setComposeFocus(true);
                } else {
                    console.warn('[Messenger] Deep-link target not found:', compose, uid);
                    setToast({ type: 'error', message: 'User not found' });
                    // Reset lock so user can retry
                    lastHandledUid.current = null;
                }
                // Clean up the URL query params without navigation or React state reset
                // We use history API directly because router.replace triggers _app.js remount via router.asPath key
                window.history.replaceState(null, '', '/hub/messenger');
            } catch (e) {
                console.warn('[Messenger] Deep-link compose error:', e?.message || e);
                setToast({ type: 'error', message: 'Failed to start conversation. Please try again.' });
                lastHandledUid.current = null; // Reset so user can retry
                window.history.replaceState(null, '', '/hub/messenger');
            }
        };

        openCompose();
    }, [user?.id, router.query]);

    const resolveConversationRef = useRef(null);
    resolveConversationRef.current = async (conversationId, draftText = '', controls = {}) => {
        const accountId = user?.id;
        const requestScope = workspaceRef.current;
        try {
            const token = getAccessToken();
            const response = await authedFetch('/api/messenger/get-conversations', {
                method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                body: JSON.stringify(controls.invoiceId ? { workspace: 'invoice-question', invoiceId: controls.invoiceId, conversationId } : { workspace: 'resolve', conversationId }),
            });
            const result = await response.json();
            if (workspaceRef.current !== requestScope || controls.isCurrent?.() === false) return;
            if (controls.invoiceId && response.ok && result.success && result.question?.invoiceId === controls.invoiceId
                && Array.isArray(result.question.choices) && result.question.choices.length > 1) {
                controls.onResolved?.();
                setQuestionChoices({ actor: accountId, ...result.question });
                return;
            }
            const target = result.conversation?.id;
            if (!response.ok || !result.success || !target || (conversationId && target !== conversationId)
                || (controls.invoiceId && (result.question?.invoiceId !== controls.invoiceId || !result.question.text || !result.question.messageId))
                || !Array.isArray(result.clubs) || !Array.isArray(result.conversations)
                || !result.conversations.some(conversation => conversation.id === target)
                || !['messages', 'invoices'].includes(result.folder)) {
                throw new Error(result.error || 'Conversation Unavailable');
            }
            controls.onResolved?.();
            setClubAccess({ userId: accountId, clubs: Array.isArray(result.clubs) ? result.clubs : [] });
            setWorkspaceSelection({ clubId: result.clubId, folder: result.folder });
            setConversations(result.conversations);
            setPendingConversationId(result.conversation.id);
            if (controls.invoiceId) {
                setQuestionChoices(null);
                deepLinkDraftRef.current = { actorId: accountId, conversationId: target, text: [result.question.text, draftText.slice(0, 300)].filter(Boolean).join('\n'), messageId: result.question.messageId };
                explicitAnchorRef.current = { conversationId: target, messageId: result.question.messageId };
            } else {
                if (controls.messageId) {
                    explicitAnchorRef.current = { conversationId: target, messageId: controls.messageId };
                }
                if (draftText) deepLinkDraftRef.current = { actorId: accountId, conversationId, text: draftText.slice(0, 2000) };
            }
        } catch (error) {
            if (workspaceRef.current === requestScope && controls.isCurrent?.() !== false) {
                if (controls.invoiceId) setQuestionChoices({ actor: accountId, invoiceId: controls.invoiceId, error: error.message });
                else setToast({ type: 'error', message: error.message });
            }
        }
    };
    useMessengerConversationLink({
        userId: user?.id, scope: workspaceKey, conversation: router.query.conversation ?? router.query.c, draft: router.query.draft, invoiceId: router.query.askInvoice, messageId: router.query.message ?? router.query.m,
        resolve: (...args) => resolveConversationRef.current(...args),
    });
    const lastHandledConvLink = useRef(null);
    // ?recipientId=...&suggest=... (Club Arena's Add Chips, owner 2026-12-05):
    // the suggested message waits as ghost writing in that person's thread.
    const [consumedWelcome, setConsumedWelcome] = useState(null);
    const selectedWelcome = useRef(null);
    const linkSuggestion = useMemo(() => {
        const { recipientId, suggest } = router.query;
        if (typeof recipientId !== 'string' || typeof suggest !== 'string' || !suggest.trim()) return null;
        const noticeId = router.query.welcomeNotice;
        if (noticeId !== undefined && (!isMessageId(noticeId) || consumedWelcome === noticeId)) return null;
        return { recipientId, text: suggest.trim().slice(0, 200), noticeId };
    }, [router.query, consumedWelcome]);
    const welcomeKey = welcomeDraftKey(linkSuggestion, activeConversation, user?.id);
    const updateMessageDraft = text => {
        if (!text.trim()) selectedWelcome.current = null;
        else if (welcomeKey && text === linkSuggestion.text) selectedWelcome.current = welcomeKey;
        editContinuity(activeConversation.id, 'draft', { text, replyToId: continuity.state(activeConversation.id).draft.replyToId });
    };
    useEffect(() => {
        if (!user?.id) return;
        const { conversation = router.query.c, recipientId, welcomeNotice } = router.query;
        if (welcomeNotice !== undefined && !isMessageId(welcomeNotice)) return;
        const key = `${user.id}:${recipientId || ''}:${welcomeNotice || ''}`;
        if (conversation || !isMessageId(recipientId) || lastHandledConvLink.current === key) return;
        lastHandledConvLink.current = key;
        const generation = authGenerationRef.current;
        const current = () => authGenerationRef.current === generation && lastHandledConvLink.current === key;
        (async () => {
            const { data, error } = await supabase.from('profiles').select('id,username,avatar_url').eq('id', recipientId).maybeSingle();
            if (!current()) return;
            if (error || !data) throw new Error('Profile Unavailable');
            await handleStartConversation(data, '', welcomeNotice);
        })().catch(error => {
            if (!current()) return;
            if (welcomeNotice && [403,409].includes(error?.status)) {
                setConsumedWelcome(welcomeNotice);
                setToast({ type: 'error', message: error.status === 409 ? 'Already Welcomed' : 'This Welcome Is No Longer Available' });
                return;
            }
            lastHandledConvLink.current = null;
            setToast({ type: 'error', message: 'Could Not Open This Player’s Conversation. Please Try Again.' });
        });
    }, [user?.id, router.query]);
    useEffect(() => {
        if (!pendingConversationId) return;
        const found = conversations.find(c => c.id === pendingConversationId);
        if (!found) return;
        handleSelectConversation(found);
        setPendingConversationId(null);
        // Remove only consumed parameters; retain the embedded host's context.
        const url = new URL(window.location.href);
        url.searchParams.delete('conversation');
        url.searchParams.delete('c');
        url.searchParams.delete('draft');
        url.searchParams.delete('askInvoice');
        url.searchParams.delete('message');
        url.searchParams.delete('m');
        window.history.replaceState(null, '', url.pathname + url.search);
    }, [pendingConversationId, conversations, workspaceKey]);

    // ═══════════════════════════════════════════════════════════════════════════
    // MESSAGE REQUEST COUNT: Fetch pending message requests for sidebar badge
    // ═══════════════════════════════════════════════════════════════════════════
    useEffect(() => {
        if (!user?.id) return;
        const fetchRequestCount = async () => {
            try {
                // Count conversations where current user is a participant AND is_request=true
                // AND the request was NOT sent by the current user (they see it in their inbox)
                const { data: participations } = await supabase
                    .from('social_conversation_participants')
                    .select('conversation_id')
                    .eq('user_id', user.id)
                    .limit(200);

                if (!participations || participations.length === 0) return;

                const convIds = participations.map(p => p.conversation_id);
                const { count } = await supabase
                    .from('social_conversations')
                    .select('id', { count: 'exact', head: true })
                    .in('id', convIds)
                    .eq('is_request', true)
                    .neq('request_sender_id', user.id);

                setMessageRequestCount(count || 0);
            } catch (e) {
                console.warn('[Messenger] Request count error:', e?.message || e);
            }
        };
        fetchRequestCount();
        // `conversations` gets a NEW array identity on every incoming message,
        // every preview update, every 30s poll tick and every re-sort, and this
        // effect runs TWO Supabase queries. Keying on the sorted id set instead
        // means it re-runs when the set of conversations actually changes, not
        // when the array is merely rebuilt or reordered.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [user?.id, conversationIdKey]);

    // ═══════════════════════════════════════════════════════════════════════════
    // PROFILE SYNC: Update local user state when profile is edited
    // ═══════════════════════════════════════════════════════════════════════════
    useEffect(() => {
        let debounceTimer = null;
        const handleProfileUpdated = (e) => {
            // OPTIMISTIC: Instant UI update from event.detail (no network needed)
            const d = e?.detail;
            if (d && (d.full_name || d.avatar_url || d.username)) {
                setUser(prev => ({
                    ...prev,
                    ...(d.full_name ? { full_name: d.full_name } : {}),
                    ...(d.username ? { username: d.username } : {}),
                    ...(d.avatar_url ? { avatar_url: d.avatar_url } : {}),
                }));
            }
            // VERIFY: Debounced fetch confirms and fills remaining fields
            clearTimeout(debounceTimer);
            debounceTimer = pacedTimeout(HEADER_STATS_REFRESH, async () => {
                try {
                    const authUser = getAuthUser();
                    if (!authUser) return;
                    const token = getAccessToken();
                    const resp = await authedFetch('/api/user/get-header-stats', {
                        method: 'POST',
                        headers: { 'Authorization': 'Bearer ' + token, 'Content-Type': 'application/json' },
                        body: JSON.stringify({})
                    }).then(r => r.json()).catch(() => ({}));
                    const p = resp?.profile;
                    if (p?.username || p?.avatar_url) {
                        setUser(prev => ({
                            ...prev,
                            username: p.username || prev?.username,
                            avatar_url: p.avatar_url ?? prev?.avatar_url,
                            full_name: p.full_name || prev?.full_name,
                        }));
                    }
                } catch { /* non-critical */ }
            }, 300);
        };

        window.addEventListener('profile-updated', handleProfileUpdated);

        // Cross-tab: BroadcastChannel avatar sync
        let avatarBc = null;
        try {
            avatarBc = new BroadcastChannel('smarter_poker_avatar_sync');
            avatarBc.onmessage = () => handleProfileUpdated();
        } catch { /* BroadcastChannel not supported */ }

        return () => {
            clearTimeout(debounceTimer);
            window.removeEventListener('profile-updated', handleProfileUpdated);
            if (avatarBc) avatarBc.close();
        };
    }, []);

    //  MULTI-DEVICE RESILIENCE: Listen for auth changes from ANY device
    // This handles: token refresh, login from another device, session recovery
    useEffect(() => {
        let cancelled = false;
        let profileSequence = 0;
        // Keep the auth callback synchronous: a slow profile request must never
        // hold or discard a later sign-out/account switch.
        const { data } = supabase.auth.onAuthStateChange((event, session) => {
            const authUser = event === 'SIGNED_OUT' ? null : session?.user;
            const nextId = authUser?.id || null;
            const changed = authIdentityRef.current !== nextId;
            const sequence = ++profileSequence;
            if (changed || event === 'SIGNED_OUT') {
                authIdentityRef.current = nextId;
                authGenerationRef.current++;
                // Invalidate pending work before React commits the new actor.
                workspaceRef.current = `auth:${authGenerationRef.current}`;
                activeConversationRef.current = null;
                setConversations([]);
                setMessages([]);
                setActiveConversation(null);
                messageCacheRef.current.clear();
                sendOperationsRef.current.clear();
                forwardOperationRef.current = null;
                sendLockRef.current = null;
                setFriends([]);
            }
            if (!authUser) {
                setUser(null);
                setLoading(false);
                return;
            }

            setUser(previous => previous?.id === nextId ? { ...previous, ...authUser } : {
                ...authUser,
                username: authUser.user_metadata?.poker_alias || authUser.user_metadata?.username || null,
                avatar_url: authUser.user_metadata?.avatar_url || null,
            });
            // The workspace effect loads a new actor after its state commits.
            if (!changed && event === 'TOKEN_REFRESHED') loadConversationsRef.current?.(nextId, { invalidate: true });
            void (async () => {
                try {
                    const { data: profile } = await supabase.from('profiles')
                        .select('id, username, avatar_url, is_vip').eq('id', nextId).maybeSingle();
                    if (cancelled || sequence !== profileSequence || authIdentityRef.current !== nextId) return;
                    setUser(previous => previous?.id === nextId ? { ...previous, ...(profile || {}) } : previous);
                } catch (error) {
                    if (!cancelled && sequence === profileSequence) console.warn('[Messenger] Profile refresh failed:', error?.message || error);
                }
            })();
        });

        return () => { cancelled = true; profileSequence++; data?.subscription?.unsubscribe(); };
    }, []);


    // isPaginatingRef: when true, the messages change was a backward-pagination prepend.
    // The scroll-to-bottom effect must NOT fire in this case — rAF in loadOlderMessages restores position.
    const isPaginatingRef = useRef(false);

    // Keep an older reading window stable; scroll only for an explicit target
    // or when the reader was already at the newest edge.
    useEffect(() => {
        if (isPaginatingRef.current) { isPaginatingRef.current = false; return; }
        const scope = workspaceRef.current;
        const conversationId = activeConversationRef.current?.id;
        let frame;
        const placeViewport = () => {
            if (scope !== workspaceRef.current || conversationId !== activeConversationRef.current?.id) return;
            const container = messagesContainerRef.current;
            const target = pendingScrollRef.current;
            if (!container || loadingMessages) return;
            // Dynamic bubbles initially render zero-height placeholders. Neither
            // a reading target nor a receipt may be resolved from that geometry.
            const rows = [...container.querySelectorAll('[data-message-id]')];
            if (rows.some(row => row.getBoundingClientRect().height <= 0)) return;
            if (container && target?.conversationId === conversationId && target.scope === scope) {
                const node = target.messageId && container.querySelector(`[data-message-id="${target.messageId}"]`);
                if (node) {
                    container.scrollTop += node.getBoundingClientRect().top - container.getBoundingClientRect().top - (target.offset || 0);
                    const nodeTall = node.getBoundingClientRect().height > container.clientHeight * 0.7;
                    stickToBottomRef.current = !nodeTall && !historyWindowRef.current.hasNewer && container.scrollHeight - container.scrollTop - container.clientHeight < 32;
                } else if (target.bottom) {
                    const lastRow = rows.at(-1);
                    if (lastRow && lastRow.getBoundingClientRect().height > container.clientHeight * 0.75) {
                        container.scrollTop += lastRow.getBoundingClientRect().top - container.getBoundingClientRect().top - 8;
                        stickToBottomRef.current = false;
                    } else {
                        container.scrollTop = container.scrollHeight;
                        stickToBottomRef.current = !historyWindowRef.current.hasNewer;
                    }
                }
                pendingScrollRef.current = null;
            } else if (container && stickToBottomRef.current && !historyWindowRef.current.hasNewer && !userTouchScrollingRef.current) {
                const lastRow = rows.at(-1);
                if (lastRow && lastRealtimeArrivalIdRef.current && lastRow.dataset?.messageId === lastRealtimeArrivalIdRef.current
                    && lastRow.getBoundingClientRect().height > container.clientHeight * 0.75) {
                    container.scrollTop += lastRow.getBoundingClientRect().top - container.getBoundingClientRect().top - 8;
                    stickToBottomRef.current = false;
                } else {
                    container.scrollTop = container.scrollHeight;
                }
                lastRealtimeArrivalIdRef.current = null;
            }
            visibleReadRef.current?.();
        };
        const queuePlacement = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(placeViewport); };
        const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(queuePlacement) : null;
        const container = messagesContainerRef.current;
        if (container) {
            observer?.observe(container);
            container.querySelectorAll('[data-message-id]').forEach(row => observer?.observe(row));
        }
        queuePlacement();
        return () => { cancelAnimationFrame(frame); observer?.disconnect(); };
    }, [messages, loadingMessages]);

    const activeDraftReplyId = isMessageId(activeConversation?.id) ? continuity.state(activeConversation.id).draft.replyToId : null;
    useEffect(() => {
        if (!activeDraftReplyId) { setReplyToMessage(null); return; }
        const conversationId = activeConversation?.id;
        const scope = workspaceRef.current;
        let cancelled = false;
        const found = messages.find(message => message.id === activeDraftReplyId && !message.is_deleted);
        if (found) { setReplyToMessage(found); return; }
        setReplyToMessage({ id: activeDraftReplyId, content: 'Loading Original Message...' });
        void (async () => {
            try {
                const response = await authedFetch('/api/messenger/get-messages', {
                    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAccessToken()}` },
                    body: JSON.stringify({ conversationId, anchorMessageId: activeDraftReplyId, limit: 10 }),
                });
                const result = await response.json();
                if (cancelled || scope !== workspaceRef.current || activeConversationRef.current?.id !== conversationId) return;
                const original = response.ok && result.success ? result.messages?.find(message => message.id === activeDraftReplyId && !message.is_deleted) : null;
                setReplyToMessage(original || { id: activeDraftReplyId, unavailable: true, content: 'Original Message Is Unavailable' });
            } catch {
                if (!cancelled && scope === workspaceRef.current) setReplyToMessage({ id: activeDraftReplyId, unavailable: true, content: 'Original Message Is Unavailable' });
            }
        })();
        return () => { cancelled = true; };
    }, [activeDraftReplyId, activeConversation?.id, workspaceKey]);
    const clearReply = () => {
        setReplyToMessage(null);
        if (isMessageId(activeConversation?.id)) editContinuity(activeConversation.id, 'draft', { text: continuity.state(activeConversation.id).draft.text, replyToId: null });
    };

    // Refresh the same authorized workspace used for initial loading.
    useEffect(() => {
        if (!user?.id) return;
        // Hidden tabs skip the poll (2026-12-05), and tabs idle > 10 minutes
        // pause polling until the next user input (matching useUnreadCount).
        const inputEvents = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
        let lastInputAt = Date.now();
        let missedWhileIdle = false;
        const pollTick = () => {
            if (document.visibilityState === 'hidden') return;
            if (Date.now() - lastInputAt > UNREAD_IDLE_AFTER_MS) {
                missedWhileIdle = true;
                return;
            }
            loadConversationsRef.current?.(user.id);
        };
        const onInput = () => {
            lastInputAt = Date.now();
            if (missedWhileIdle) {
                missedWhileIdle = false;
                pollTick();
            }
        };
        const onVisible = () => {
            if (document.visibilityState === 'visible') {
                lastInputAt = Date.now();
                missedWhileIdle = false;
            }
        };
        const timer = setInterval(pollTick, 30000);
        document.addEventListener('visibilitychange', onVisible);
        for (const type of inputEvents) window.addEventListener(type, onInput, { passive: true });
        return () => {
            clearInterval(timer);
            document.removeEventListener('visibilitychange', onVisible);
            for (const type of inputEvents) window.removeEventListener(type, onInput);
        };
    }, [workspaceKey]);

    // Load this account's block list once, so the conversation menu can offer
    // Block or Unblock correctly rather than guessing.
    useEffect(() => {
        if (!user?.id) return;
        let cancelled = false;
        (async () => {
            try {
                const token = getAccessToken();
                const resp = await authedFetch('/api/messenger/block-user', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        ...(token ? { Authorization: `Bearer ${token}` } : {}),
                    },
                    body: JSON.stringify({ action: 'list' }),
                });
                const json = await resp.json();
                if (!cancelled && json?.success) setBlockedUserIds(json.blocked || []);
            } catch (e) {
                console.warn('[Messenger] Block list load failed:', e?.message || e);
            }
        })();
        return () => { cancelled = true; };
    }, [user?.id]);

    const sidebarSearch = useMessengerSearch({
        query: searchQuery,
        scope: user?.id && !depositInbox.filtered ? workspaceKey : null,
        url: '/api/messenger/global-search',
        payload: { workspace: workspaceSelection.clubId ? 'club' : 'social', ...workspaceSelection },
        request: authedFetch,
    });
    const visibleSearchConversations = new Set(conversations.map(conversation => conversation.id));
    // The search covers the whole personal inbox on the server. While older
    // threads are not loaded, a hit in one of them is kept and opened through
    // the conversation resolver, which authorizes it again.
    const messageHits = sidebarSearch.results.filter(message => feedHasOlder || visibleSearchConversations.has(message.conversation_id));
    const messageHitsLoading = sidebarSearch.loading;
    const messageHitsError = sidebarSearch.error;
    const conversationSearch = useMessengerSearch({
        query: messageSearchQuery,
        scope: user?.id && showMessageSearch && activeConversation?.id
            ? `${workspaceKey}:${activeConversation.id}` : null,
        url: '/api/messenger/search-messages',
        payload: { conversationId: activeConversation?.id },
        request: authedFetch,
    });
    const messageSearchResults = conversationSearch.results.filter(message => message.conversation_id === activeConversation?.id);

    const handleToggleBlock = useCallback(async (targetUserId, shouldBlock) => {
        if (!targetUserId || !user?.id) return;
        // optimistic, reverted on failure
        setBlockedUserIds(prev => (shouldBlock
            ? Array.from(new Set([...prev, targetUserId]))
            : prev.filter(id => id !== targetUserId)));
        try {
            const token = getAccessToken();
            const resp = await authedFetch('/api/messenger/block-user', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({
                    action: shouldBlock ? 'block' : 'unblock',
                    targetUserId,
                }),
            });
            const json = await resp.json();
            if (!json?.success) throw new Error(json?.error || 'Block failed');
        } catch (e) {
            console.warn('[Messenger] Block toggle failed:', e?.message || e);
            setBlockedUserIds(prev => (shouldBlock
                ? prev.filter(id => id !== targetUserId)
                : Array.from(new Set([...prev, targetUserId]))));
        }
    }, [user?.id]);

    // Subscribe to real-time messages for ACTIVE conversation
    useEffect(() => {
        if (!user || !activeConversation) return;

        const requestScope = workspaceKey;
        const channel = supabase
            .channel(`conversation:${activeConversation.id}:${Math.random().toString(36).slice(2, 8)}`)
            .on('postgres_changes', {
                event: 'INSERT',
                schema: 'public',
                table: 'social_messages',
                filter: `conversation_id=eq.${activeConversation.id}`,
            }, async (payload) => {
                const newMsg = payload.new;
                if (newMsg.media_metadata?.source === 'promo_deposit_request') void depositInbox.refresh();
                if (newMsg.is_deleted || getHiddenMessageIds().has(newMsg.id)) return;
                if (newMsg.message_type === 'invoice') {
                    // Realtime data is not proof of an issued financial record.
                    if (activeConversationRef.current?.id === newMsg.conversation_id) loadMessagesRef.current?.(newMsg.conversation_id);
                    return;
                }
                if (historyWindowRef.current.conversationId === newMsg.conversation_id && historyWindowRef.current.hasNewer) {
                    // Keep the current history window contiguous. Load Newer or
                    // Jump To Latest fetches this arrival through the private reader.
                    loadConversationsRef.current?.(user.id, { invalidate: true });
                    return;
                }
                if (newMsg.sender_id === user.id) {
                    if (workspaceRef.current !== requestScope || activeConversationRef.current?.id !== newMsg.conversation_id) return;
                    const operation = sendOperationsRef.current.get(newMsg.request_id);
                    if (operation) acknowledgeMessengerSend(operation, newMsg, localStorage);
                    setMessages(previous => getHiddenMessageIds().has(newMsg.id) ? previous : reconcileMessengerMessage(previous, { ...newMsg, status: 'sent' }));
                    return;
                }

                // Sending a message is activity: the send route stamped the
                // sender's heartbeat with this row, so ask again now and the
                // header turns Active Now on the message (2026-11-11).
                refreshPresence([newMsg.sender_id]);
                setOtherUserLastSeen(null);

                // Play sound for incoming message (respect preferences — read from ref to avoid stale closure)
                if (preferencesRef.current.messageSounds !== false) playMessageSound();

                // Fetch sender profile (cached to avoid N queries for same sender)
                let profile = profileCacheRef.current.get(newMsg.sender_id);
                if (!profile) {
                    const { data } = await supabase
                        .from('profiles')
                        .select('id, username, avatar_url, is_vip')
                        .eq('id', newMsg.sender_id)
                        .maybeSingle();
                    profile = data;
                    if (profile) {
                        // LRU eviction: delete oldest entry if at capacity
                        if (profileCacheRef.current.size >= PROFILE_CACHE_MAX) {
                            const oldestKey = profileCacheRef.current.keys().next().value;
                            profileCacheRef.current.delete(oldestKey);
                        }
                        profileCacheRef.current.set(newMsg.sender_id, profile);
                    }
                }

                if (workspaceRef.current !== requestScope || activeConversationRef.current?.id !== newMsg.conversation_id) return;
                if (typeof lastRealtimeArrivalIdRef !== 'undefined' && lastRealtimeArrivalIdRef) {
                    lastRealtimeArrivalIdRef.current = newMsg.id;
                }
                if (typeof stickToBottomRef !== 'undefined' && !stickToBottomRef.current && newMsg.sender_id !== user.id) {
                    if (typeof setUnreadArrivalBelowId === 'function') setUnreadArrivalBelowId(prev => prev || newMsg.id);
                }
                setMessages(prev => {
                    // Check for duplicates (defensive against null entries)
                    if (getHiddenMessageIds().has(newMsg.id) || prev.some(m => m && m.id === newMsg.id)) return prev;
                    return [...prev, { ...newMsg, profiles: profile || null }];
                });

                setIncomingRead({ scope: requestScope, conversationId: newMsg.conversation_id, messageId: newMsg.id });

                // FIX #9: Delivery confirmation — broadcast back to sender that we received their message
                try {
                    if (typingChannelRef.current) {
                        typingChannelRef.current.send({
                            type: 'broadcast',
                            event: 'delivered',
                            payload: { messageId: newMsg.id, receiverId: user.id },
                        }).catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
                    }
                } catch (_) { console.warn('[App] Handled exception:', _?.message || _); }

                // Update conversation preview and re-sort to move to top
                setConversations(prev => {
                    const updated = prev.map(c =>
                        c.id === activeConversation.id
                            ? { ...c, last_message_preview: newMsg.content, last_message_at: newMsg.created_at }
                            : c
                    );
                    // Re-sort by last_message_at (most recent first)
                    return updated.sort((a, b) => {
                        const timeA = a.last_message_at ? new Date(a.last_message_at).getTime() : 0;
                        const timeB = b.last_message_at ? new Date(b.last_message_at).getTime() : 0;
                        return timeB - timeA;
                    });
                });
            })
            // Real-time UPDATE — catches edits, delete-for-everyone, and reactions
            .on('postgres_changes', {
                event: 'UPDATE',
                schema: 'public',
                table: 'social_messages',
                filter: `conversation_id=eq.${activeConversation.id}`,
            }, (payload) => {
                const updatedMsg = payload.new;
                if (updatedMsg.message_type === 'invoice') {
                    if (activeConversationRef.current?.id === updatedMsg.conversation_id) loadMessagesRef.current?.(updatedMsg.conversation_id);
                    return;
                }
                setMessages(prev => prev.map(m => {
                    if (!m) return m;
                    if (m.id !== updatedMsg.id) return m;
                    // Detect real edit: content changed AND message not deleted
                    const wasEdited = m.is_edited || (updatedMsg.content !== m.content && !updatedMsg.is_deleted);
                    return {
                        ...m,
                        content: updatedMsg.content,
                        is_deleted: updatedMsg.is_deleted,
                        updated_at: updatedMsg.updated_at,
                        media_metadata: updatedMsg.media_metadata !== undefined ? updatedMsg.media_metadata : m.media_metadata,
                        is_edited: wasEdited,
                    };
                }));
            })
            .subscribe();

        return () => supabase.removeChannel(channel);
    // Use activeConversation.id (primitive) not the full object — the object changes identity
    // on every setConversations call (sidebar preview refresh), which would tear down the
    // subscription and create a gap window on every incoming message.
    }, [user?.id, activeConversation?.id]);

    // A rendered row outside the viewport is not read. History navigation may
    // intentionally leave many newer rows unloaded or below the visible edge.
    visibleReadRef.current = () => {
        const conversationId = activeConversationRef.current?.id;
        if (!isMessageId(conversationId) || document.visibilityState !== 'visible' || pendingScrollRef.current) return;
        const boundary = visibleMessageBoundary(messagesContainerRef.current);
        if (!boundary || !messages.some(message => message.id === boundary.last && message.conversation_id === conversationId)) return;
        const key = `${workspaceRef.current}:${conversationId}:${boundary.last}`;
        if (lastVisibleReadRef.current?.key === key) return;
        const attempt = { key };
        lastVisibleReadRef.current = attempt;
        Promise.resolve(markConversationReadRef.current?.(conversationId, boundary.last)).then(saved => {
            // A failed request is not a read receipt. Release only this attempt;
            // a late failure must never unlock a newer displayed boundary.
            if (saved !== true && lastVisibleReadRef.current === attempt) lastVisibleReadRef.current = null;
        });
    };
    useEffect(() => {
        if (!incomingRead || incomingRead.scope !== workspaceRef.current) return;
        const frame = requestAnimationFrame(() => visibleReadRef.current?.());
        return () => cancelAnimationFrame(frame);
    }, [incomingRead]);

    // Typing indicator broadcast
    const typingTimerRef = useRef(null);
    useEffect(() => {
        if (!user || !activeConversation) return;
        const requestScope = workspaceKey;
        const current = () => workspaceRef.current === requestScope && activeConversationRef.current?.id === activeConversation.id;

        const existingTyping = typeof supabase.getChannels === 'function'
            ? supabase.getChannels().find(ch => ch.topic === `realtime:typing:${activeConversation.id}` || ch.topic === `typing:${activeConversation.id}`)
            : null;
        const ownsTypingChannel = !existingTyping;
        const typingChannel = existingTyping || supabase
            .channel(`typing:${activeConversation.id}`);
        typingChannel
            .on('broadcast', { event: 'typing' }, (payload) => {
                // Someone else is typing
                if (current() && payload.payload.userId !== user.id) {
                    setOtherTyping(true);
                    // Clear previous timer to prevent accumulation
                    if (typingTimerRef.current) clearTimeout(typingTimerRef.current);
                    typingTimerRef.current = setTimeout(() => setOtherTyping(false), 3000);
                }
            })
            .on('broadcast', { event: 'read_receipt' }, (payload) => {
                // Other user read our messages — update ✓✓ checkmarks in real-time
                const readThrough = payload.payload.readThrough;
                if (current() && payload.payload.readerId !== user.id && payload.payload.conversationId === activeConversation.id && Number.isFinite(Date.parse(readThrough))) {
                    setMessages(prev => prev.map(m =>
                        m && m.sender_id === user.id && compareMessageTimestamps(m.created_at, readThrough) <= 0 ? { ...m, is_read: true, status: 'read' } : m
                    ));
                }
            })
            // FIX #9: Listen for delivery confirmations from the other user
            .on('broadcast', { event: 'delivered' }, (payload) => {
                if (current() && payload.payload.receiverId !== user.id) {
                    const deliveredId = payload.payload.messageId;
                    setMessages(prev => prev.map(m => {
                        if (!m) return m;
                        // Only upgrade from 'sent' to 'delivered', don't downgrade from 'read'
                        if (m.id === deliveredId && m.sender_id === user.id && m.status !== 'read' && !m.is_read) {
                            return { ...m, status: 'delivered' };
                        }
                        return m;
                    }));
                }
            });
        if (ownsTypingChannel) {
            typingChannel.subscribe();
        }
            
        typingChannelRef.current = typingChannel;

        return () => {
            typingChannelRef.current = null;
            if (ownsTypingChannel) supabase.removeChannel(typingChannel);
            // Clean up any pending typing timeout on conversation switch
            if (typingTimerRef.current) {
                clearTimeout(typingTimerRef.current);
                typingTimerRef.current = null;
            }
            setOtherTyping(false);
        };
    // Same primitive-dep pattern as above — avoids teardown on every sidebar refresh
    }, [user?.id, activeConversation?.id]);


    // Broadcast our typing state — reuse the existing typing channel subscription
    // Phase 3 BUGFIX: Throttle to max once every 2s to prevent flooding Supabase
    const lastTypingBroadcast = useRef(0);
    const broadcastTyping = () => {
        if (!user || !activeConversation) return;
        const now = Date.now();
        if (now - lastTypingBroadcast.current < 2000) return; // Throttle: max once per 2s
        lastTypingBroadcast.current = now;
        if (typingChannelRef.current) {
            typingChannelRef.current.send({
                type: 'broadcast',
                event: 'typing',
                payload: { userId: user.id, username: user.username },
            }).catch(e => { console.warn('[App] Handled promise rejection:', e?.message || e); });
        }
    };

    const loadOlderConversations = () => {
        if (!user?.id || !feedHasOlder || feedOlder.loading || !feedOlder.olderWindow) return;
        feedWindowRef.current = { key: workspaceKey, size: feedOlder.olderWindow };
        setFeedOlder(previous => ({ ...previous, loading: true }));
        loadConversationsRef.current?.(user.id, { invalidate: true });
    };
    // Pins are read after the first inbox load. A pinned thread older than the
    // window is only returned once the server has been told about the pin.
    const pinnedConvoKey = pinnedConvoIdsRef.current.join(',');
    useEffect(() => {
        if (user?.id && feedHasOlder) loadConversationsRef.current?.(user.id, { invalidate: true });
    }, [pinnedConvoKey]);

    const loadConversations = async (userId, { invalidate = false } = {}) => {
        // PERF 2026-08-24: collapse concurrent duplicate loads (see
        // loadConvInFlightRef). Keyed on the exact request identity, so a
        // genuine context switch (Personal <-> Club) is never de-duplicated
        // against the previous context's request. The entry is cleared when the
        // request settles, so a LATER refresh always issues a fresh fetch.
        const inFlightKey = workspaceKey;
        const pending = loadConvInFlightRef.current;
        if (!invalidate && pending && pending.key === inFlightKey) return pending.promise;

        const run = loadConversationsInner(userId);
        loadConvInFlightRef.current = { key: inFlightKey, promise: run };
        try {
            return await run;
        } finally {
            if (loadConvInFlightRef.current?.promise === run) loadConvInFlightRef.current = null;
        }
    };

    const loadConversationsInner = async (userId) => {
        const requestKey = workspaceKey;
        const requestSequence = ++inboxRequestSequence.current;
        const current = () => workspaceRef.current === requestKey && inboxRequestSequence.current === requestSequence;
        if (!isOnline()) {
            setInboxError('You Are Offline. Reconnect To Refresh This Inbox.');
            setLoading(false);
            return;
        }
        try {
            const token = getAccessToken();
            const resp = await authedFetch('/api/messenger/get-conversations', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
                body: JSON.stringify({ workspace: workspaceSelection.clubId ? 'club' : 'feed', ...workspaceSelection,
                    ...(workspaceSelection.clubId ? {} : { window: feedWindowRef.current.size, pinnedIds: pinnedConvoIdsRef.current }) }),
            });
            const result = await resp.json();
            if (!current()) return;
            if (!resp.ok || !result.success || !Array.isArray(result.conversations)) throw new Error(result.error || 'Inbox Unavailable');
            const prevSnapshot = loadedWorkspaceUnreadRef.current;
            const hadPreviousForWorkspace = prevSnapshot.key === requestKey;
            const previous = prevSnapshot.byConv;
            if (hadPreviousForWorkspace && result.conversations.some(c => (c.unreadCount || 0) > (previous.get(c.id) || 0) && c.id !== activeConversationRef.current?.id)) {
                if (preferencesRef.current.messageSounds !== false) playMessageSound();
            }
            const nextByConv = new Map(result.conversations.map(c => [c.id, Number(c.unreadCount) || 0]));
            const convUnreadChanged = hadPreviousForWorkspace && (
                [...nextByConv.entries()].some(([id, cnt]) => (previous.get(id) || 0) !== cnt)
                || [...previous.entries()].some(([id, cnt]) => !nextByConv.has(id) && cnt > 0)
            );
            const messagesChanged = hadPreviousForWorkspace &&
                Number(result.unreadCounts?.messages || 0) !== Number(prevSnapshot.counts?.messages || 0);
            const countsChanged = hadPreviousForWorkspace && (
                messagesChanged
                || Number(result.unreadCounts?.invoices || 0) !== Number(prevSnapshot.counts?.invoices || 0)
                || Number(result.noticeBoardUnread || 0) !== Number(prevSnapshot.noticeBoardUnread || 0)
            );
            loadedWorkspaceUnreadRef.current = {
                key: requestKey,
                byConv: nextByConv,
                counts: result.unreadCounts || null,
                noticeBoardUnread: result.noticeBoardUnread ?? null,
            };
            if (convUnreadChanged || countsChanged) {
                announceMessengerActivity();
            }
            // Do not re-read private deposit receipts for invoice or notice badge changes alone.
            if (convUnreadChanged || messagesChanged) void depositInbox.refresh();
            setConnectionStatus('connected');
            setClubAccess({ userId, clubs: Array.isArray(result.clubs) ? result.clubs : [] });
            setConversations(result.conversations);
            setWorkspaceUnread({ key: requestKey, counts: result.unreadCounts, attentionCounts: result.attentionCounts, noticeBoardUnread: result.noticeBoardUnread });
            setFeedOlder({ key: requestKey, hasOlder: result.hasOlder === true, olderWindow: Number(result.olderWindow) || 0, loading: false });
            setInboxError(null);
        } catch (error) {
            if (!current()) return;
            setFeedOlder(previous => ({ ...previous, loading: false }));
            setConversations([]);
            setInboxError(dockFailureText(error));
        } finally {
            if (current()) setLoading(false);
        }
    };
    // Keep ref in sync so the reconnect handler always calls the latest version
    loadConversationsRef.current = loadConversations;

    const markConversationRead = async (conversationId, throughMessageId) => {
        const requestScope = workspaceKey;
        const current = () => readReceiptsMountedRef.current && workspaceRef.current === requestScope && activeConversationRef.current?.id === conversationId;
        try {
            if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(throughMessageId || '')
                || !current() || document.visibilityState === 'hidden') return false;
            // Do not clear local/global badges or emit a read receipt on failure.
            // A transient failure (network, 5xx, 429) retries quietly; the
            // receipt is idempotent server-side. Only a failure that survives
            // every attempt, or a refusal, is shown to the player.
            const saved = await persistReadWithRetry(async () => {
                const readResponse = await authedFetch('/api/messenger/mark-read', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAccessToken()}` },
                    // The combined inbox shows one row per invoice issuer; reading
                    // it reads that issuer's other per-club threads too.
                    body: JSON.stringify({ conversationId, throughMessageId, ...(combinedInboxRef.current ? { includeIssuerThreads: true } : {}) }),
                });
                let receipt = null;
                try { receipt = await readResponse.json(); } catch { /* unreadable body is a failed receipt */ }
                if (!readResponse.ok || receipt?.success !== true) {
                    // The wait a refusal names travels with the error (messengerReadRetry waits it out).
                    throw Object.assign(new Error(receipt?.error || 'Read Status Could Not Be Saved'), { status: readResponse.status || (readResponse.ok ? 200 : 0), retryAfter: readResponse.headers?.get?.('Retry-After') ?? receipt?.retryAfter });
                }
                return receipt;
            }, { conversationId, stillWanted: () => current() && document.visibilityState !== 'hidden' });
            if (!saved.ok) {
                if (!saved.abandoned) {
                    console.warn('[Messenger] Read persistence failed:', saved.error?.status || '', saved.error?.message || saved.error);
                    if (current()) setToast({ type: 'error', message: readFailureMessage(saved.error) });
                }
                return false;
            }
            const readResult = saved.value;
            if (current()) {
                loadConversationsRef.current?.(user.id, { invalidate: true });
            }

            // M2 FIX: Only broadcast read receipt if readReceipts preference is enabled
            // Read from ref to avoid stale closure in long-lived callback
            if (preferencesRef.current.readReceipts !== false) {
                try {
                    if (current() && typingChannelRef.current) {
                        typingChannelRef.current.send({
                            type: 'broadcast',
                            event: 'read_receipt',
                            payload: { readerId: user.id, conversationId, readThrough: readResult.readThrough },
                        }).catch(e => console.warn('[App] Handled promise rejection:', e?.message || e));
                    }
                } catch { /* non-critical */ }
            }

            //  Immediately refresh global unread count to clear header badge
            if (workspaceRef.current !== requestScope) return false;
            if (refreshUnread) refreshUnread();
            else announceMessengerActivity();
            // DEEP SWEEP FIX: Push native global unread sync event to clear badges on other tabs
            broadcastSync('smarter_poker_unread_sync', 'refresh_unread');
            if (typeof window !== 'undefined') {
                if (depositInbox.index.byThread.get(conversationId)?.unread) void depositInbox.refresh();
                window.dispatchEvent(new CustomEvent('sp:messenger-read-updated', { detail: { conversationId, throughMessageId } }));
            }
            return true;

        } catch (error) {
            console.warn('[Messenger] Read persistence failed:', error);
            if (current()) setToast({ type: 'error', message: readFailureMessage(error) });
            return false;
        }
    };
    markConversationReadRef.current = markConversationRead;

    const leaveUnavailableConversation = conversationId => {
        messageCacheRef.current.delete(conversationId);
        setConversations(previous => previous.filter(row => row.id !== conversationId));
        if (activeConversationRef.current?.id !== conversationId) return;
        activeConversationRef.current = null;
        setActiveConversation(null);
        setMessages([]);
        setLoadingMessages(false);
        setHistoryError(null);
        setShowSidebar(true);
    };

    const loadMessages = async (conversationId, navigation = {}) => {
        const requestScope = workspaceKey;
        const requestSequence = ++messagesRequestSequence.current;
        // A new bounded window invalidates pages owned by its predecessor,
        // including navigation within the same conversation.
        paginationLockRef.current = null;
        newerPageRef.current = null;
        isPaginatingRef.current = false;
        setLoadingOlderMessages(false);
        setLoadingNewerMessages(false);
        const current = () => workspaceRef.current === requestScope && activeConversationRef.current?.id === conversationId && messagesRequestSequence.current === requestSequence;
        // Optimistic UI check for instant loading
        const currentAnchor = !navigation.firstUnread && !navigation.latest && !navigation.anchorMessageId
            && historyWindowRef.current.conversationId === conversationId ? visibleMessageBoundary(messagesContainerRef.current) : null;
        const anchorMessageId = navigation.anchorMessageId || currentAnchor?.first;
        const cachedMessages = navigation.anchorMessageId || navigation.firstUnread || navigation.latest ? null : messageCacheRef.current.get(conversationId);
        const messagesAtStart = new Map((messagesRef.current || []).map(message => [message.id, message]));
        const replacingWindow = !!(navigation.anchorMessageId || navigation.firstUnread || navigation.latest);
        if (cachedMessages) {
            setMessages(cachedMessages.filter(message => !getHiddenMessageIds().has(message.id)));
            setLoadingMessages(false);
        } else {
            setMessages([]);
            setLoadingMessages(true);
        }
        setHasMoreMessages(true); // Reset on new conversation
        setHistoryError(null);
        lastVisibleReadRef.current = null;
        try {

            // Use API route to bypass RLS issues
            const msgToken = getAccessToken();
            const response = await authedFetch('/api/messenger/get-messages', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(msgToken ? { Authorization: `Bearer ${msgToken}` } : {}),
                },
                body: JSON.stringify({ conversationId, userId: user.id, limit: 50,
                    ...(anchorMessageId ? { anchorMessageId } : { firstUnread: navigation.firstUnread === true }) }),
            });

            if (response.status === 404 || response.status === 403) {
                const denial = await response.json().catch(() => null);
                if (!current()) return;
                if (denial?.success === false) {
                    leaveUnavailableConversation(conversationId);
                    setToast({ type: 'error', message: 'Conversation Unavailable. Check The Current Username.' });
                    return;
                }
            }
            if (!response.ok) throw new Error(`Request failed (${response.status})`);
            const result = await response.json();

            if (result.success && result.messages) {
                // Staleness guard: if the user switched conversations while this fetch was in-flight,
                // discard the response so we don't overwrite the current conversation's messages.
                if (!current()) return;

                // Filter out hidden messages — re-read from localStorage for freshness
                const freshHiddenIds = getHiddenMessageIds();
                const filtered = result.messages.filter(m => !freshHiddenIds.has(m.id));
                continuity.ingestSavedItems(result.savedItems);
                for (const operation of restoreMessengerSendOperations(localStorage, user.id)) {
                    if (!sendOperationsRef.current.has(operation.requestId)) sendOperationsRef.current.set(operation.requestId, operation);
                }
                for (const message of filtered) {
                    const operation = sendOperationsRef.current.get(message.request_id);
                    if (operation) acknowledgeMessengerSend(operation, message, localStorage);
                }
                setMessages(previous => {
                    if (!current()) return previous;
                    const merged = new Map(filtered.map(message => [message.id, message]));
                    // Only preserve changes made while this request was pending.
                    // Older cached rows remain owned by the server snapshot.
                    for (const message of previous) {
                        const lastReturned = filtered.at(-1);
                        const newArrivalAtLatestEdge = !messagesAtStart.has(message?.id) && result.hasNewer !== true
                            && (!lastReturned || compareMessageTimestamps(message.created_at, lastReturned.created_at) > 0
                                || (compareMessageTimestamps(message.created_at, lastReturned.created_at) === 0 && String(message.id) > String(lastReturned.id)));
                        if (replacingWindow && !merged.has(message?.id) && !newArrivalAtLatestEdge) continue;
                        if (message && !freshHiddenIds.has(message.id) && messagesAtStart.get(message.id) !== message
                            && (!message.conversation_id || message.conversation_id === conversationId)) {
                            const initial = messagesAtStart.get(message.id);
                            const snapshot = merged.get(message.id);
                            const changedFields = initial && snapshot
                                ? Object.fromEntries(Object.entries(message).filter(([key, value]) => initial[key] !== value)) : message;
                            merged.set(message.id, { ...snapshot, ...changedFields });
                        }
                    }
                    const rows = [...merged.values()].reduce((all, message) => reconcileMessengerMessage(all, message), []);
                    return mergeMessengerPendingMessages(rows, sendOperationsRef.current.values(), user.id, conversationId).sort((a, b) =>
                        compareMessageTimestamps(a.created_at, b.created_at) || String(a.id).localeCompare(String(b.id)));
                });
                setHasMoreMessages(result.hasOlder ?? result.messages.length >= 50);
                setHasNewerMessages(result.hasNewer === true);
                historyWindowRef.current = { conversationId, hasNewer: result.hasNewer === true };
                const target = result.anchorMessageId || (navigation.firstUnread ? result.firstUnreadMessageId : null);
                if (navigation.latest) setFirstUnreadMessageId(null);
                else if (result.firstUnreadMessageId && result.firstUnreadMessageId !== target) {
                    setFirstUnreadMessageId(previous => previous || result.firstUnreadMessageId);
                }
                pendingScrollRef.current = { scope: requestScope, conversationId, messageId: target,
                    offset: result.anchorUnavailable ? 0 : navigation.offset ?? currentAnchor?.offset ?? 0, bottom: !target };
                if (result.anchorUnavailable) setToast({ type: 'info', message: 'That Message Is No Longer Available. Showing Recent Messages.' });
                if (filtered.length) setIncomingRead({ scope: requestScope, conversationId, messageId: filtered[filtered.length - 1].id });
            } else {
                if (!current()) return;
                throw new Error(result.error || 'Messages Unavailable');
            }

        } catch (e) {
            console.warn('Load messages error:', e);
            if (current()) { setHistoryError({ direction: 'window', navigation }); setToast({ type: 'error', message: 'Messages Could Not Be Loaded. Please Retry.' }); }
        } finally {
            if (current()) setLoadingMessages(false);
        }
    };
    // Keep ref in sync so the reconnect handler always calls the latest version
    loadMessagesRef.current = loadMessages;

    // Own the composer submission until its response; explicit retries use the saved operation.
    const sendLockRef = useRef(null);

    // Load older messages (pagination — triggered when scrolling to top)
    // FIX #3: useRef-based lock prevents duplicate pagination from rapid scroll
    const paginationLockRef = useRef(null);
    const loadOlderMessages = useCallback(async () => {
        if (!activeConversation || !hasMoreMessages || messages.length === 0 || historyError?.direction === 'older') return;
        // Double-check with ref lock (state updates are async, ref is synchronous)
        if (paginationLockRef.current?.scope === workspaceKey && paginationLockRef.current?.conversationId === activeConversation.id) return;
        const operation = { scope: workspaceKey, conversationId: activeConversation.id };
        paginationLockRef.current = operation;
        setLoadingOlderMessages(true);
        // Capture conversation at pagination start — user may switch before fetch resolves
        const paginationConvId = activeConversation.id;
        const requestScope = workspaceKey;
        const windowSequence = messagesRequestSequence.current;
        const currentWindow = () => messagesRequestSequence.current === windowSequence && workspaceRef.current === requestScope && activeConversationRef.current?.id === paginationConvId;
        try {
            const container = messagesContainerRef.current;
            const prevScrollHeight = container?.scrollHeight || 0;
            const prevScrollTop = container?.scrollTop || 0;
            const oldestMsg = messages[0];
            const msgToken = getAccessToken();
            const response = await authedFetch('/api/messenger/get-messages', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(msgToken ? { Authorization: `Bearer ${msgToken}` } : {}),
                },
                body: JSON.stringify({
                    conversationId: paginationConvId,
                    userId: user.id,
                    firstUnread: false,
                    before: oldestMsg.created_at,
                    beforeId: oldestMsg.id,
                    limit: 50,
                }),
            });
            if (!response.ok) throw new Error(`Request failed (${response.status})`);
            const result = await response.json();
            // Staleness guard: discard if user switched conversations while paginating
            if (paginationLockRef.current !== operation || !currentWindow()) return;
            if (result.success && result.messages?.length > 0) {
                // Filter out hidden messages — re-read from localStorage for freshness
                const freshHiddenIds = getHiddenMessageIds();
                const filteredOlder = result.messages.filter(m => !freshHiddenIds.has(m.id));
                continuity.ingestSavedItems(result.savedItems);
                setMessages(prev => {
                    if (!currentWindow()) return prev;
                    // Signal scroll effect to skip — rAF below will restore position
                    isPaginatingRef.current = true;
                    const existingIds = new Set(prev.map(message => message.id));
                    return [...filteredOlder.filter(message => !existingIds.has(message.id)), ...prev];
                });
                setHasMoreMessages(result.hasOlder ?? result.messages.length >= 50);
                // Preserve scroll position after prepending older messages
                requestAnimationFrame(() => {
                    if (container && currentWindow()) {
                        container.scrollTop = prevScrollTop + container.scrollHeight - prevScrollHeight;
                    }
                });
            } else {
                setHasMoreMessages(false);
            }
        } catch (e) {
            console.warn('Load older messages error:', e);
            if (currentWindow()) setHistoryError({ direction: 'older' });
        } finally {
            if (paginationLockRef.current === operation) {
                paginationLockRef.current = null;
                setLoadingOlderMessages(false);
            }
        }
    }, [activeConversation, loadingOlderMessages, hasMoreMessages, messages, user, workspaceKey, historyError]);

    const newerPageRef = useRef(null);
    const loadNewerMessages = async () => {
        const conversationId = activeConversationRef.current?.id;
        const scope = workspaceRef.current;
        if (!conversationId || !hasNewerMessages || (newerPageRef.current?.scope === scope && newerPageRef.current?.conversationId === conversationId)) return;
        const latest = messages.filter(message => isMessageId(message.id)).at(-1);
        if (!latest) return;
        const owner = { scope, conversationId };
        const windowSequence = messagesRequestSequence.current;
        newerPageRef.current = owner;
        setLoadingNewerMessages(true);
        setHistoryError(null);
        const currentWindow = () => messagesRequestSequence.current === windowSequence && workspaceRef.current === scope && activeConversationRef.current?.id === conversationId;
        const current = () => newerPageRef.current === owner && currentWindow();
        try {
            const response = await authedFetch('/api/messenger/get-messages', {
                method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAccessToken()}` },
                body: JSON.stringify({ conversationId, after: latest.created_at, afterId: latest.id, limit: 50 }),
            });
            const result = await response.json();
            if (!current()) return;
            if (!response.ok || !result.success || !Array.isArray(result.messages)) throw new Error('Messages Unavailable');
            continuity.ingestSavedItems(result.savedItems);
            setMessages(previous => currentWindow() ? result.messages.filter(message => !getHiddenMessageIds().has(message.id)).reduce((rows, message) => reconcileMessengerMessage(rows, message), previous.filter(message => !getHiddenMessageIds().has(message.id))) : previous);
            setHasNewerMessages(result.hasNewer === true);
            historyWindowRef.current = { conversationId, hasNewer: result.hasNewer === true };
        } catch {
            if (current()) setHistoryError({ direction: 'newer' });
        } finally {
            if (newerPageRef.current === owner) { newerPageRef.current = null; setLoadingNewerMessages(false); }
        }
    };

    const rememberReadingPosition = () => {
        const conversationId = activeConversationRef.current?.id;
        if (!isMessageId(conversationId) || pendingScrollRef.current) return;
        const boundary = visibleMessageBoundary(messagesContainerRef.current);
        if (boundary) editContinuity(conversationId, 'position', { messageId: boundary.first, offset: boundary.offset });
    };

    const handleSelectConversation = async (conversation) => {
        // A global unread item opens through the same authorized workspace
        // resolver as a notification, preserving club identity and drafts.
        if (conversation.dockWorkspace?.clubId && conversation.dockWorkspace.clubId !== workspaceSelection.clubId) {
            const request = ++restoreSequenceRef.current;
            await resolveConversationRef.current(conversation.id, '', { isCurrent: () => restoreSequenceRef.current === request });
            return;
        }
        rememberReadingPosition();
        flushContinuity();
        const selectionSequence = ++restoreSequenceRef.current;
        newerPageRef.current = null;
        setLoadingNewerMessages(false);
        activeConversationRef.current = conversation;
        paginationLockRef.current = null;
        setLoadingOlderMessages(false);
        setActiveConversation(conversation);
        setReplyToMessage(null);
        setFirstUnreadMessageId(null);
        setHistoryError(null);
        setHasNewerMessages(false);
        historyWindowRef.current = { conversationId: conversation.id, hasNewer: false };
        pendingScrollRef.current = { scope: workspaceRef.current, conversationId: conversation.id, bottom: true };
        stickToBottomRef.current = true;
        setMessageSearchQuery('');
        setShowMessageSearch(false);
        setComposeFocus(false); // Reset auto-focus so switching chats doesn't pop the mobile keyboard
        setShowScrollDown(false); // Phase 3 BUGFIX: Reset FAB when switching conversations
        if (isMobile) setShowSidebar(false);

        // Special handling for Jarvis AI
        if (conversation.isJarvis) {
            // Jarvis is always online (isActiveOtherOnline).
            setOtherUserLastSeen(null);

            // Load Jarvis conversation from localStorage
            const saved = localStorage.getItem('jarvis_messenger_history');
            if (saved) {
                try {
                    const history = JSON.parse(saved);
                    setMessages(history);
                } catch (e) {
                    console.warn('Failed to load Jarvis history:', e);
                    setMessages([{
                        id: 'welcome',
                        content: "Hey! I'm Jarvis, your poker AI assistant. Ask me anything about strategy, hand analysis, or GTO concepts.",
                        created_at: new Date().toISOString(),
                        sender_id: 'jarvis',
                        profiles: { id: 'jarvis', username: 'jarvis', full_name: 'Jarvis', avatar_url: null },
                        isJarvis: true
                    }]);
                }
            } else {
                // Show welcome message
                setMessages([{
                    id: 'welcome',
                    content: "Hey! I'm Jarvis, your poker AI assistant. Ask me anything about strategy, hand analysis, or GTO concepts.",
                    created_at: new Date().toISOString(),
                    sender_id: 'jarvis',
                    profiles: { id: 'jarvis', username: 'jarvis', full_name: 'Jarvis', avatar_url: null },
                    isJarvis: true
                }]);
            }
            return;
        }

        // Read continuity before choosing a bounded history window. Edits made
        // while this response is pending stay owned by the local draft.
        const scope = workspaceRef.current;
        await continuity.read(conversation.id);
        if (selectionSequence !== restoreSequenceRef.current || scope !== workspaceRef.current || activeConversationRef.current?.id !== conversation.id) return;
        const linkedDraft = deepLinkDraftRef.current;
        if (linkedDraft?.actorId === user.id && linkedDraft.conversationId === conversation.id) {
            const saved = continuity.state(conversation.id).draft;
            if (linkedDraft.messageId) {
                const prefix = linkedDraft.text + ' ';
                const text = saved.text.startsWith(prefix) ? saved.text : prefix + saved.text;
                if (text.length <= 2000) editContinuity(conversation.id, 'draft', { text, replyToId: saved.replyToId || linkedDraft.messageId });
                else setToast({ type: 'info', message: 'Invoice Opened. Your Existing Draft Was Kept.' });
            } else if (!saved.text) editContinuity(conversation.id, 'draft', { text: linkedDraft.text, replyToId: null });
            else setToast({ type: 'info', message: 'Your Existing Draft Was Kept.' });
            deepLinkDraftRef.current = null;
        }
        const position = continuity.state(conversation.id).position;
        const explicit = explicitAnchorRef.current;
        explicitAnchorRef.current = null;
        setOfficialFilter('all');
        setUnreadArrivalBelowId(null);
        if (explicit?.conversationId === conversation.id && explicit.messageId) {
            setHighlightedMessageId(explicit.messageId);
        } else {
            setHighlightedMessageId(null);
        }
        await loadMessages(conversation.id, explicit?.conversationId === conversation.id
            ? { anchorMessageId: explicit.messageId }
            : position.messageId ? { anchorMessageId: position.messageId, offset: position.offset } : { firstUnread: true });

        // The persisted read receipt clears the badge after messages load.

        // Ask the presence door again for the person just opened, whatever
        // the cache's age. Another person's last-seen time is theirs alone
        // (2026-09-30): the door says only whether they are online now.
        setOtherUserLastSeen(null);
        if (conversation.otherUser?.id) refreshPresence([conversation.otherUser.id]);
    };

    // Jarvis history is persisted to localStorage but capped at 200 messages.
    // Without a cap, QuotaExceededError eventually throws silently, corrupting history.
    const JARVIS_HISTORY_CAP = 200;
    const saveJarvisHistory = (messages) => {
        try {
            const capped = messages.slice(-JARVIS_HISTORY_CAP);
            localStorage.setItem('jarvis_messenger_history', JSON.stringify(capped));
        } catch (e) {
            console.warn('[Jarvis] localStorage quota exceeded - history not saved:', e?.message);
        }
    };

    // `draftTicket` is set when this send also clears the draft it was written
    // from (useMessengerContinuity beginSend): the draft's revision goes with
    // the send and the server's answer is taken without a separate save.
    const runSendOperation = async (operation, draftTicket = null) => {
        if (!operation || authIdentityRef.current !== operation.actorId) {
            if (draftTicket) endDraftSend(draftTicket, { sent: false });
            return null;
        }
        const scope = workspaceRef.current;
        const generation = authGenerationRef.current;
        const current = () => authGenerationRef.current === generation && authIdentityRef.current === operation.actorId
            && workspaceRef.current === scope;
        const changed = updated => {
            if (!current()) return;
            const row = updated.receipt || messengerOperationMessage(updated);
            const cached = messageCacheRef.current.get(updated.conversationId) || [];
            messageCacheRef.current.set(updated.conversationId, getHiddenMessageIds().has(row.id) ? cached : reconcileMessengerMessage(cached, row));
            if (activeConversationRef.current?.id === updated.conversationId) {
                setMessages(previous => current() && activeConversationRef.current?.id === updated.conversationId
                    ? reconcileMessengerMessage(previous, row) : previous);
            }
        };
        try {
            const receipt = await performMessengerSend(operation, {
                storage: localStorage, currentActor: () => authGenerationRef.current === generation ? authIdentityRef.current : null,
                changed, draftRevision: draftTicket?.revision,
                send: body => {
                    if (authGenerationRef.current !== generation || authIdentityRef.current !== operation.actorId) throw new Error('Account Changed');
                    return authedFetch('/api/messenger/send-message', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAccessToken()}` },
                        body,
                    });
                },
            });
            if (draftTicket) endDraftSend(draftTicket, { sent: Boolean(receipt), clearedRevision: takeClearedDraftRevision(operation) });
            if (current()) {
                if (receipt) {
                    loadConversationsRef.current?.(operation.actorId, { invalidate: true });
                    busEmit.dataMutated('messenger');
                    busEmit.messageSent(operation.conversationId);
                } else {
                    const problem = messengerOperationMessage(operation).sendProblem;
                    if (operation.refusal === 404) {
                        leaveUnavailableConversation(operation.conversationId);
                        loadConversationsRef.current?.(operation.actorId, { invalidate: true });
                    }
                    setToast({ type: 'error', message: problem || 'Message Not Confirmed. Retry From The Original Conversation.' });
                }
            }
            return receipt;
        } catch (error) {
            if (draftTicket) endDraftSend(draftTicket, { sent: false });
            operation.status = 'failed';
            changed(operation);
            if (current()) setToast({ type: 'error', message: 'Message Could Not Be Saved For Retry. Please Check Browser Storage.' });
            return null;
        }
    };
    const queueMessengerSend = async (content, options = {}) => {
        const actorId = options.actorId || user?.id;
        if (!actorId || authIdentityRef.current !== actorId) return Promise.resolve(null);
        let operation;
        try {
        operation = createMessengerSendOperation({
            actorId, conversationId: options.conversationId || activeConversation?.id, content,
            requestId: options.requestId, metadata: options.metadata === undefined ? getClubMetadata() : options.metadata,
            messageType: options.messageType || 'text', profile: options.profile || (isClubMode && clubPage
                ? { id: actorId, username: clubPage.name, avatar_url: clubPage.avatar_url, is_club_identity: true, club_id: clubPage.id }
                : { id: actorId, username: user.username, avatar_url: user.avatar_url }),
        });
        } catch {
            setToast({ type: 'error', message: 'Message Could Not Be Prepared. Please Check The Message And Try Again.' });
            return null;
        }
        try { saveMessengerSendOperation(localStorage, operation); }
        catch { setToast({ type: 'error', message: 'Message Could Not Be Saved For Retry. Your Draft Was Kept.' }); return null; }
        sendOperationsRef.current.set(operation.requestId, operation);
        // onRecorded may hand back a draft ticket (handleSendMessage).
        const draftTicket = options.onRecorded?.() || null;
        return runSendOperation(operation, draftTicket);
    };
    sendOperationRef.current = queueMessengerSend;

    const handleSendMessage = async (content, controls = {}) => {
        if (!user || !activeConversation || !content.trim()) return;

        // Special handling for Jarvis AI
        if (activeConversation.isJarvis) {
            // ── Jarvis Daily Usage Limiter (5/day for free users, unlimited for VIP) ──
            const JARVIS_DAILY_LIMIT = 5;
            const today = new Date().toISOString().split('T')[0];
            const usageKey = `jarvis_daily_usage_${today}`;
            const currentUsage = parseInt(localStorage.getItem(usageKey) || '0', 10);

            if (jarvisLimited && currentUsage >= JARVIS_DAILY_LIMIT) {
                const limitMsg = {
                    id: `jarvis-limit-${Date.now()}`,
                    content: `⚡ You've used all ${JARVIS_DAILY_LIMIT} free Jarvis messages today. Upgrade to **VIP** for unlimited Jarvis AI access, advanced analytics, and more!\n\n👑 [Upgrade to VIP →](/hub/vip-membership/monthly)`,
                    created_at: new Date().toISOString(),
                    sender_id: 'jarvis',
                    profiles: { id: 'jarvis', username: 'jarvis', full_name: 'Jarvis', avatar_url: null },
                    isJarvis: true
                };
                setMessages(prev => [...prev, limitMsg]);
                return;
            }

            // Increment daily usage for non-VIP
            if (jarvisLimited) {
                localStorage.setItem(usageKey, String(currentUsage + 1));
            }
            const userMsg = {
                id: `user-${Date.now()}`,
                content: content.trim(),
                created_at: new Date().toISOString(),
                sender_id: user.id,
                profiles: { id: user.id, username: user.username, avatar_url: user.avatar_url },
                isUser: true
            };

            setMessages(prev => {
                const updated = [...prev, userMsg];
                saveJarvisHistory(updated);
                return updated;
            });
            controls.onRecorded?.();

            // Show typing indicator
            const typingMsg = {
                id: 'typing',
                content: 'Thinking...',
                created_at: new Date().toISOString(),
                sender_id: 'jarvis',
                profiles: { id: 'jarvis', username: 'jarvis', full_name: 'Jarvis', avatar_url: null },
                isJarvis: true,
                isTyping: true
            };
            setMessages(prev => [...prev, typingMsg]);

            try {
                const jarvisToken = getAccessToken();
                const jarvisController = new AbortController();
                const jarvisTimeout = setTimeout(() => jarvisController.abort(), 30000); // 30s — AI can be slow
                const response = await authedFetch('/api/geeves/chat', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        ...(jarvisToken ? { Authorization: `Bearer ${jarvisToken}` } : {}),
                    },
                    signal: jarvisController.signal,
                    body: JSON.stringify({
                        message: content,
                        context: 'messenger',
                        history: messages.slice(-6).map(m => ({
                            role: m.isUser ? 'user' : 'assistant',
                            content: m.content
                        }))
                    })
                });
                clearTimeout(jarvisTimeout);

                if (!response.ok) throw new Error(`Request failed (${response.status})`);
                const data = await response.json();

                // Remove typing indicator and add response
                setMessages(prev => {
                    const withoutTyping = prev.filter(m => m.id !== 'typing');
                    const jarvisMsg = {
                        id: `jarvis-${Date.now()}`,
                        content: data.response || data.message || "I'm having trouble processing that. Try asking again.",
                        created_at: new Date().toISOString(),
                        sender_id: 'jarvis',
                        profiles: { id: 'jarvis', username: 'jarvis', full_name: 'Jarvis', avatar_url: null },
                        isJarvis: true
                    };
                    const updated = [...withoutTyping, jarvisMsg];
                    saveJarvisHistory(updated);
                    return updated;
                });
            } catch (error) {
                console.warn('Jarvis chat error:', error);
                setMessages(prev => {
                    const withoutTyping = prev.filter(m => m.id !== 'typing');
                    const errorMsg = {
                        id: `jarvis-error-${Date.now()}`,
                        content: "Connection issue. Please try again.",
                        created_at: new Date().toISOString(),
                        sender_id: 'jarvis',
                        profiles: { id: 'jarvis', username: 'jarvis', full_name: 'Jarvis', avatar_url: null },
                        isJarvis: true
                    };
                    const updated = [...withoutTyping, errorMsg];
                    saveJarvisHistory(updated);
                    return updated;
                });
            }
            return;
        }

        if (replyToMessage?.unavailable || replyToMessage?.content === 'Loading Original Message...') {
            setToast({ type: 'error', message: 'Remove The Unavailable Reply Before Sending.' });
            return;
        }
        // A retry reuses this operation rather than rebuilding from the composer.
        if (sendLockRef.current) return;
        const sendOwner = {};
        let finalContent = content.trim();
        if (replyToMessage) {
            const replyText = formatReplyQuote(replyToMessage.content || replyToMessage.text || '', 80);
            finalContent = `[REPLY:${replyText}] ${finalContent}`;
        }
        const conversationId = activeConversation.id;
        const refused = messages.find(row => row.sendProblem && row.status === 'failed' && row.sender_id === user.id
            && row.conversation_id === conversationId && row.content === finalContent);
        if (refused) {
            setToast({ type: 'error', message: refused.sendProblem });
            return;
        }
        const draftOwner = continuity.state(conversationId).draft;
        sendLockRef.current = sendOwner;
        try {
            // Never trust a query-string operation ID. Resolve it against the
            // caller's current, active card before using Messenger's existing
            // atomic (sender_id, request_id) receipt. No draft click sends.
            const requestId = controls.consumeDraft && welcomeKey &&
                (selectedWelcome.current === welcomeKey || content.trim() === linkSuggestion.text)
                ? linkSuggestion.noticeId : undefined;
            if (requestId) {
                if (sendOperationsRef.current.has(requestId)) {
                    setToast({ type: 'error', message: 'Welcome Already Recorded. Check The Previous Message.' });
                    return;
                }
                let row;
                try {
                    const response = await authedFetch('/api/notifications/feed?ids=' + requestId, { cache: 'no-store' });
                    if (!response.ok) throw new Error('Lookup Failed');
                    row = (await response.json()).notifications?.[0];
                } catch {
                    setToast({ type: 'error', message: 'Could Not Verify This Welcome. Your Draft Was Kept.' });
                    return;
                }
                if (authIdentityRef.current !== user.id || activeConversationRef.current?.id !== conversationId) return;
                if (!canUseWelcome(row, user.id, activeConversation.otherUser.id, requestId)) {
                    setToast({ type: 'error', message: row?.joinNotice?.welcomed ? 'Already Welcomed' : 'This Join Notice Is No Longer Active' });
                    return;
                }
            }
            await queueMessengerSend(finalContent, { requestId, onRecorded: () => {
                if (requestId) {
                    selectedWelcome.current = null;
                    setConsumedWelcome(requestId);
                }
                // The composer empties now. The draft on the account is cleared
                // by the send itself; only when that is not possible (no ticket)
                // is it cleared the old way, with a save of its own.
                let draftTicket = null;
                if (controls.consumeDraft) {
                    draftTicket = beginDraftSend(conversationId, draftOwner);
                    if (!draftTicket) continuity.clearDraftIfUnchanged(conversationId, draftOwner);
                }
                else if (draftOwner.replyToId) editContinuity(conversationId, 'draft', { text: draftOwner.text, replyToId: null });
                setReplyToMessage(null);
                controls.onRecorded?.();
                if (historyWindowRef.current.hasNewer) void loadMessages(conversationId, { latest: true });
                stickToBottomRef.current = true;
                return draftTicket;
            } });
        } finally {
            if (sendLockRef.current === sendOwner) sendLockRef.current = null;
        }
    };

    // Only the saved original operation may be retried. A different active
    // conversation or account must never become its destination or sender.
    const handleRetryMessage = (failedMsg) => {
        if (!failedMsg?.request_id || failedMsg.sender_id !== authIdentityRef.current
            || activeConversationRef.current?.id !== failedMsg.conversation_id) return;
        const operation = sendOperationsRef.current.get(failedMsg.request_id);
        if (!operation || operation.actorId !== failedMsg.sender_id
            || operation.conversationId !== failedMsg.conversation_id) return;
        return runSendOperation(operation);
    };

    // Handle message reaction
    const handleReaction = async (messageId, emoji) => {
        if (!user) return;
        // Optimistic UI: immediately toggle the reaction in the canonical
        // Array<{ reaction, user_id }> shape returned by /api/messenger/get-messages
        // and consumed by MessageBubble.
        setMessages(prev => prev.map(m => {
            if (!m || m.id !== messageId) return m;
            return {
                ...m,
                reactions: toggleMessageReaction(m.reactions, emoji, user.id),
            };
        }));

        const rollbackReaction = () => {
            setMessages(prev => prev.map(m => {
                if (!m || m.id !== messageId) return m;
                return {
                    ...m,
                    reactions: toggleMessageReaction(m.reactions, emoji, user.id),
                };
            }));
        };

        try {
            // Route through API — fn_toggle_message_reaction is 403 for authenticated role (missing GRANT EXECUTE)
            const token = getAccessToken();
            const resp = await authedFetch('/api/messenger/react-message', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(token ? { Authorization: `Bearer ${token}` } : {}),
                },
                body: JSON.stringify({ messageId, reaction: emoji }),
            });
            const result = await resp.json().catch(() => ({}));
            if (!resp.ok || !result.success) {
                // API returned failure — roll back optimistic update
                rollbackReaction();
                setToast({ type: 'error', message: 'Could Not Update Reaction. Please Try Again.' });
                return;
            }
            // DEEP SWEEP FIX: Push native global Message Reacted event
            busEmit.messageReacted(activeConversation?.id, messageId, emoji);
        } catch (e) {
            console.warn('Reaction error:', e);
            rollbackReaction();
            setToast({ type: 'error', message: 'Could Not Update Reaction. Please Try Again.' });
        }
    };

    const handleOfficialStatusChange = useCallback((messageId, statusState) => {
        if (!messageId || !statusState) return;
        setOfficialStatusByMessageId(prev => (prev[messageId] === statusState ? prev : { ...prev, [messageId]: statusState }));
    }, []);

    useEffect(() => {
        if (!user?.id || !isOfficialBroadcastAccount(activeConversation) || !messages.length) return undefined;
        const targets = [];
        const idsByKey = new Map();
        for (const msg of messages) {
            if (!msg || msg.is_deleted || msg.media_metadata?.resolved === true) continue;
            const parsed = parseOfficialBugReport(msg);
            if (!parsed?.sourceTable || !parsed?.sourceId) continue;
            const key = `${parsed.sourceTable}:${parsed.sourceId}`;
            if (syncedTicketStatusKeysRef.current.has(key)) continue;
            syncedTicketStatusKeysRef.current.add(key);
            targets.push({ sourceTable: parsed.sourceTable, sourceId: parsed.sourceId });
            const list = idsByKey.get(key) || [];
            list.push(msg.id);
            idsByKey.set(key, list);
        }
        if (!targets.length) return undefined;
        let alive = true;
        void (async () => {
            try {
                const token = getAccessToken();
                const response = await authedFetch('/api/messenger/bug-reports', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
                    body: JSON.stringify({ action: 'ticket_statuses', targets }),
                });
                const result = await response.json().catch(() => null);
                if (!alive || !response.ok || !result?.statuses) return;
                const resolvedUpdates = {};
                for (const [key, info] of Object.entries(result.statuses)) {
                    if (info?.resolved) {
                        for (const msgId of idsByKey.get(key) || []) resolvedUpdates[msgId] = 'resolved';
                    }
                }
                if (Object.keys(resolvedUpdates).length > 0) {
                    setOfficialStatusByMessageId(prev => ({ ...prev, ...resolvedUpdates }));
                }
            } catch { /* best-effort background /admin status sync */ }
        })();
        return () => { alive = false; };
    }, [user?.id, activeConversation, messages]);

    const handleResolveBugReport = async ({ messageId, sourceTable, sourceId, notifyReporter = false }) => {
        if (!user || !sourceTable || !sourceId) return false;
        try {
            const token = getAccessToken();
            const response = await authedFetch('/api/messenger/bug-reports', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
                body: JSON.stringify({ action: 'resolve', sourceTable, sourceId, notifyReporter: notifyReporter === true }),
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok || result.success !== true) {
                throw new Error(result.error || 'Could Not Resolve Ticket');
            }
            const now = new Date().toISOString();
            setMessages(prev => prev.map(m => (m && m.id === messageId
                ? { ...m, media_metadata: { ...(m.media_metadata || {}), resolved: true, resolved_at: now } }
                : m)));
            handleOfficialStatusChange(messageId, 'resolved');
            broadcastSync('smarter_poker_unread_sync', 'refresh_unread');
            if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('sp:messenger-read-updated', { detail: { conversationId: activeConversationRef.current?.id } }));
            }
            setToast({
                type: 'success',
                message: result.resolved?.notifiedReporter ? 'Ticket Resolved & Reporter Notified' : 'Ticket Marked Resolved',
            });
            return true;
        } catch (err) {
            setToast({ type: 'error', message: err?.message || 'Could Not Resolve Ticket' });
            return false;
        }
    };

    const handleTriageIncident = async ({ messageId, incidentId, triageState }) => {
        if (!user || !incidentId || !['claimed', 'resolved'].includes(triageState)) return false;
        try {
            const token = getAccessToken();
            const response = await authedFetch('/api/messenger/bug-reports', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
                body: JSON.stringify({ action: 'triage_incident', incidentId, triageState, messageId }),
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok || result.success !== true) {
                throw new Error(result.error || 'Could Not Update Incident Status');
            }
            const now = result.triaged?.triagedAt || new Date().toISOString();
            publishReliabilityIncidentTriage(incidentId, triageState, now);
            setMessages(prev => prev.map(m => (m && (m.id === messageId || m.media_metadata?.incident_id === incidentId)
                ? {
                    ...m,
                    media_metadata: {
                        ...(m.media_metadata || {}),
                        owner_triage_status: triageState,
                        owner_triaged_at: now,
                        ...(triageState === 'resolved' ? { resolved: true, resolved_at: now } : { resolved: false }),
                    },
                }
                : m)));
            handleOfficialStatusChange(messageId, triageState);
            broadcastSync('smarter_poker_unread_sync', 'refresh_unread');
            if (typeof window !== 'undefined') {
                window.dispatchEvent(new CustomEvent('sp:messenger-read-updated', { detail: { conversationId: activeConversationRef.current?.id } }));
            }
            setToast({
                type: 'success',
                message: triageState === 'resolved' ? 'Incident Marked Resolved' : 'Incident Claimed',
            });
            return true;
        } catch (err) {
            setToast({ type: 'error', message: err?.message || 'Could Not Update Incident Status' });
            return false;
        }
    };

    const handleScanOlderFilteredHistory = async () => {
        if (!activeConversation || !hasMoreMessages || scanningOlderFilter || loadingOlderMessages) return;
        setScanningOlderFilter(true);
        try {
            await loadOlderMessages();
        } finally {
            setScanningOlderFilter(false);
        }
    };

    const refreshOfficialPreview = (account, conversationId) => {
        if (!isOfficialBroadcastAccount(activeConversationRef.current)) return;
        setConversations(prev => prev.map(c => c.id === conversationId
            ? { ...c, last_message_preview: null, lastMessage: null } : c));
        loadConversationsRef.current?.(account, { invalidate: true });
    };

    const handleClearResolvedOfficial = async (resolvedIds) => {
        if (!user || clearingResolved || !Array.isArray(resolvedIds) || resolvedIds.length === 0) return;
        const validIds = resolvedIds.filter(id => isMessageId(id));
        if (validIds.length === 0) return;
        setClearingResolved(true);
        const account = user.id;
        const scope = workspaceRef.current;
        const conversationId = activeConversationRef.current?.id;
        try {
            const token = getAccessToken();
            const response = await authedFetch('/api/messenger/delete-message', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
                body: JSON.stringify({ messageIds: validIds, deleteType: 'for_me' }),
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok || result.success !== true) throw new Error('Clear Resolved Unavailable');
            const confirmed = confirmedAlertHides(validIds, result);
            const hiddenIds = getHiddenMessageIds();
            for (const id of confirmed) hiddenIds.add(id);
            try { localStorage.setItem(`sp-hidden-messages:${account}`, JSON.stringify([...hiddenIds])); } catch { /* in-memory tombstone remains */ }
            if (workspaceRef.current === scope && activeConversationRef.current?.id === conversationId) {
                const cached = messageCacheRef.current.get(conversationId);
                if (cached) messageCacheRef.current.set(conversationId, cached.filter(m => !confirmed.has(m.id)));
                setMessages(prev => prev.filter(m => !confirmed.has(m.id)));
                setToast({ type: 'success', message: `Cleared ${confirmed.size} Resolved ${confirmed.size === 1 ? 'Alert' : 'Alerts'}` });
                refreshOfficialPreview(account, conversationId);
                busEmit.dataMutated('messenger');
                refreshUnread?.();
                broadcastSync('smarter_poker_unread_sync', 'refresh_unread');
            }
        } catch {
            setToast({ type: 'error', message: 'Could Not Clear Resolved Alerts. Try Again.' });
        } finally {
            setClearingResolved(false);
        }
    };

    // A deletion is complete only after its account-owned server write is acknowledged.
    const handleDeleteMessage = async (messageId, deleteType = 'for_me') => {
        if (!user) return false;
        if (activeConversation?.isJarvis) {
            setMessages(prev => {
                const updated = deleteType === 'all' ? [] : prev.filter(m => m.id !== messageId);
                saveJarvisHistory(updated);
                return updated;
            });
            setToast({ type: 'success', message: 'Message Deleted' });
            return true;
        }
        if (!isMessageId(messageId) || !['for_me', 'for_everyone'].includes(deleteType)) return false;
        const account = user.id;
        const scope = workspaceRef.current;
        const conversationId = activeConversationRef.current?.id;
        const flight = `${account}:${messageId}`;
        if (deletionFlightsRef.current.has(flight)) return false;
        deletionFlightsRef.current.add(flight);
        const hiddenIds = getHiddenMessageIds();
        const current = () => workspaceRef.current === scope && activeConversationRef.current?.id === conversationId;
        try {
            const token = getAccessToken();
            const response = await authedFetch('/api/messenger/delete-message', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
                body: JSON.stringify({ messageId, deleteType }),
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok || result.success !== true) throw new Error('Deletion Unavailable');
            hiddenIds.add(messageId);
            // The server is authoritative; storage failure cannot undo its committed write.
            try { localStorage.setItem(`sp-hidden-messages:${account}`, JSON.stringify([...hiddenIds])); } catch { /* in-memory tombstone remains */ }
            if (current()) {
                const cached = messageCacheRef.current.get(conversationId);
                if (cached) messageCacheRef.current.set(conversationId, cached.filter(m => m.id !== messageId));
                setMessages(prev => prev.filter(m => m.id !== messageId));
                setToast({ type: 'success', message: deleteType === 'for_everyone' ? 'Message Deleted For Everyone' : 'Message Deleted' });
                refreshOfficialPreview(account, conversationId);
                busEmit.dataMutated('messenger');
                refreshUnread?.();
                broadcastSync('smarter_poker_unread_sync', 'refresh_unread');
            }
            return true;
        } catch (error) {
            console.warn('Delete message error:', error);
            if (current()) setToast({ type: 'error', message: 'Could Not Delete Message. Please Try Again.' });
            return false;
        } finally {
            deletionFlightsRef.current.delete(flight);
        }
    };

    // Handle message editing (inline edit → API call)
    const handleEditMessage = async (message) => {
        if (!message || isStructuredMessageContent(message.content || '')) return;
        setEditingMessage(message);
        setEditText(message.content);
    };

    const handleEditSave = () => {
        if (!editingMessage || !editText.trim() || !user) return;

        // EAGER STATE SYNCHRONIZATION: Update message content immediately (BFCache-safe)
        const newContent = editText.trim();
        const editingId = editingMessage.id;
        const originalContent = editingMessage.content; // Capture for targeted rollback
        const wasEdited = Boolean(editingMessage.is_edited);
        setMessages(prev => prev.map(m =>
            m.id === editingId ? { ...m, content: newContent, is_edited: true } : m
        ));
        setEditingMessage(null);
        setEditText('');

        // Fire-and-forget API call in background
        (async () => {
            try {
                const token = getAccessToken();
                const resp = await authedFetch('/api/messenger/edit-message', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        ...(token ? { Authorization: `Bearer ${token}` } : {}),
                    },
                    body: JSON.stringify({
                        messageId: editingId,
                        userId: user.id,
                        content: newContent,
                    }),
                });
                const result = await resp.json().catch(() => ({}));
                if (resp.ok && result.success) {
                    // Apply server sanitized content if different
                    const sanitizedContent = result.content || newContent;
                    if (sanitizedContent !== newContent) {
                        setMessages(prev => prev.map(m =>
                            m.id === editingId ? { ...m, content: sanitizedContent } : m
                        ));
                    }
                    setToast({ type: 'success', message: 'Message Edited' });
                    busEmit.messageEdited(activeConversation?.id, editingId);
                } else {
                    // Targeted rollback — restore both original content and original is_edited flag
                    setMessages(prev => prev.map(m =>
                        m.id === editingId ? { ...m, content: originalContent, is_edited: wasEdited } : m
                    ));
                    setToast({ type: 'error', message: result.error || 'Edit Failed' });
                }
            } catch (e) {
                console.warn('Edit message error:', e);
                // Targeted rollback on network error
                setMessages(prev => prev.map(m =>
                    m.id === editingId ? { ...m, content: originalContent, is_edited: wasEdited } : m
                ));
                setToast({ type: 'error', message: 'Failed To Edit Message' });
            }
        })();
    };


    const handleEditCancel = () => {
        setEditingMessage(null);
        setEditText('');
    };

    // Handle reply — sets the reply state with the message being replied to
    const handleReplyMessage = (message) => {
        setReplyToMessage(message);
        if (isMessageId(activeConversation?.id) && isMessageId(message?.id)) editContinuity(activeConversation.id, 'draft', { text: continuity.state(activeConversation.id).draft.text, replyToId: message.id });
        setEditingMessage(null); // Cancel any active edit
    };

    // Unsend uses the same acknowledged deletion and cache invalidation path.
    const handleUnsendMessage = (messageId) => handleDeleteMessage(messageId, 'for_everyone');

    // Handle forwarding a message to another conversation
    const handleForwardMessage = (message) => {
        setForwardingMessage(message);
    };

    const handleForwardSend = async (targetConversation) => {
        if (!forwardingMessage || !targetConversation || !user || forwardOperationRef.current) return;
        const owner = {};
        forwardOperationRef.current = owner;
        const actorId = user.id;
        const scope = workspaceRef.current;
        const generation = authGenerationRef.current;
        const current = () => authIdentityRef.current === actorId && authGenerationRef.current === generation && workspaceRef.current === scope;
        const original = forwardingMessage;
        try {
            let rawContent = original.content || '';
            if (rawContent.startsWith('[CALL_RECEIPT]')) {
                setToast({ type: 'info', message: 'Call Receipts Cannot Be Forwarded' });
                return;
            }
            rawContent = stripForwardPrefix(rawContent.replace(/^\[REPLY:[^\]]+\]\s*/, ''));
            const content = rawContent ? `[Forwarded] ${rawContent}` : '[Forwarded Message]';
            const receipt = await queueMessengerSend(content, { actorId, conversationId: targetConversation.id });
            if (receipt && current()) {
                setToast({ type: 'success', message: `Message Forwarded To ${targetConversation.otherUser?.display_name || targetConversation.otherUser?.username || 'Conversation'}` });
                busEmit.messageForwarded(original.conversation_id || activeConversation?.id, targetConversation.id);
            }
        } finally {
            if (forwardOperationRef.current === owner) forwardOperationRef.current = null;
            if (current()) setForwardingMessage(previous => previous === original ? null : previous);
        }
    };

    // Handle GIF send — sends GIF URL as a message
    const handleGifSend = (gifUrl) => {
        if (!gifUrl) return;
        const encoded = encodeMessageMedia({ kind: 'gif', url: gifUrl });
        if (!encoded) {
            setToast({ type: 'error', message: 'That GIF Could Not Be Attached' });
            return;
        }
        handleSendMessage(encoded);
    };

    const handleTogglePin = (conversationId) => continuity.write(conversationId, 'pin', !pinnedConvoIds.includes(conversationId));
    const handleSaveMessage = async (message, saved) => {
        if (isMessageId(message?.id) && isMessageId(message.conversation_id)
            && await continuity.write(message.conversation_id, 'saved', { messageId: message.id, saved }) && saved) await continuity.read(message.conversation_id);
    };
    const openSavedMessage = async item => {
        explicitAnchorRef.current = { conversationId: item.conversationId, messageId: item.messageId };
        setShowSavedMessages(false);
        await resolveConversationRef.current(item.conversationId);
    };

    // Uploads retain their original account, destination and club identity. Only
    // the final URL enters a durable send operation; a blob preview is not retryable.
    const uploadMessengerAttachment = async (file, {
        kind = 'image',
        fileName,
        mimeType,
        contentForUrl,
        extraMetadata = null,
        onProgress,
        signal,
        timeoutMs,
    }) => {
        if (!user || !activeConversation || !file) return;
        const actorId = user.id;
        const conversationId = activeConversation.id;
        const generation = authGenerationRef.current;
        const scope = workspaceRef.current;
        const requestId = crypto.randomUUID();
        const clubMeta = getClubMetadata();
        const metadata = extraMetadata ? { ...(clubMeta || {}), ...extraMetadata } : clubMeta;
        const profile = isClubMode && clubPage
            ? { id: actorId, username: clubPage.name, avatar_url: clubPage.avatar_url, is_club_identity: true, club_id: clubPage.id }
            : { id: actorId, username: user.username || user.user_metadata?.username, avatar_url: user.avatar_url || user.user_metadata?.avatar_url };
        const sameAccount = () => authIdentityRef.current === actorId && authGenerationRef.current === generation;
        const current = () => sameAccount() && workspaceRef.current === scope && activeConversationRef.current?.id === conversationId;
        const blobUrl = URL.createObjectURL(file);
        const previewContent = contentForUrl(blobUrl);
        if (!previewContent) {
            URL.revokeObjectURL(blobUrl);
            setToast({ type: 'error', message: 'That File Could Not Be Attached' });
            return { ok: false, aborted: false };
        }
        const tempId = `temp-${requestId}`;
        setMessages(previous => [...previous, { id: tempId, request_id: requestId, conversation_id: conversationId,
            content: previewContent, media_metadata: metadata, created_at: new Date().toISOString(), sender_id: actorId,
            profiles: profile, status: 'sending' }]);
        setToast({ type: 'info', message: 'Uploading...' });
        try {
            const token = getAccessToken();
            const response = await authedFetch('/api/social/upload-url', {
                method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
                // 2026-12-11 (security lane X3): a Messenger attachment is private.
                // It goes to messenger_media under this conversation (participant
                // policy) and the message stores its authenticated address, which
                // every reader signs; it used to be a public social-media URL.
                body: JSON.stringify({ fileName, fileSize: file.size, mimeType, bucket: 'messenger_media', conversationId }),
                signal,
            });
            const upload = await response.json();
            if (!response.ok || !upload.success || !upload.signedUrl || !upload.storedUrl) throw new Error('Upload Could Not Be Started');
            if (!sameAccount()) return { ok: false, aborted: true };
            await uploadFileWithProgress(file, upload, {
                kind,
                mimeType,
                accessToken: token,
                onProgress,
                signal,
                timeoutMs,
            });
            if (!sameAccount()) return { ok: false, aborted: true };
            const sendContent = contentForUrl(upload.storedUrl);
            if (!sendContent) throw new Error('Upload Produced An Unusable Address');
            let recorded = false;
            await queueMessengerSend(sendContent, {
                actorId, conversationId, requestId, metadata, profile,
                onRecorded: () => { recorded = true; },
            });
            if (!recorded && current()) {
                setMessages(previous => current() ? previous.filter(message => message.id !== tempId) : previous);
            }
            return { ok: recorded, aborted: false };
        } catch (error) {
            const aborted = error?.name === 'AbortError';
            if (current()) {
                setMessages(previous => current() ? previous.filter(message => message.id !== tempId) : previous);
                if (aborted) {
                    setToast({ type: 'info', message: 'Upload Cancelled' });
                } else {
                    setToast({ type: 'error', message: 'Upload Failed. Press Send To Retry.' });
                }
            }
            return { ok: false, aborted };
        } finally {
            URL.revokeObjectURL(blobUrl);
        }
    };

    // Handle media (photo/video) upload with HEIC conversion, dimension capture, and TUS video resume.
    const handleMediaUpload = async (file, { caption = '', onProgress, signal } = {}) => {
        if (!user || !activeConversation || !file) return { ok: false, aborted: false };
        const prepared = await prepareMessengerUploadFile(file);
        if (!prepared) {
            setToast({ type: 'error', message: 'Only Images And Videos Are Supported' });
            return { ok: false, aborted: false };
        }
        const isVideo = prepared.kind === 'video';
        const maxSize = isVideo ? 50 * 1024 * 1024 : 10 * 1024 * 1024;
        if (prepared.file.size > maxSize) {
            setToast({ type: 'error', message: `File Too Large. Max ${isVideo ? '50MB' : '10MB'}` });
            return { ok: false, aborted: false };
        }
        if (prepared.heicUnsupportedInBrowser) {
            setToast({ type: 'info', message: 'Uploading Original HEIC File. Use JPG Or PNG For All Browsers.' });
        }
        const extraMetadata = prepared.width && prepared.height
            ? { media_width: prepared.width, media_height: prepared.height }
            : null;
        return uploadMessengerAttachment(prepared.file, {
            kind: prepared.kind,
            fileName: prepared.fileName,
            mimeType: prepared.mimeType,
            contentForUrl: url => encodeMessageMedia({ kind: prepared.kind, url, caption }),
            extraMetadata,
            onProgress,
            signal,
            timeoutMs: isVideo ? 10 * 60 * 1000 : 5 * 60 * 1000,
        });
    };

    const handleVoiceSend = async (audioBlob, durationSeconds) => {
        if (!user || !activeConversation || !audioBlob) return { ok: false, aborted: false };
        const voiceMeta = resolveVoiceUploadMeta(audioBlob.type);
        return uploadMessengerAttachment(audioBlob, {
            kind: 'audio',
            fileName: `voice_${Date.now()}.${voiceMeta.ext}`, mimeType: voiceMeta.mimeType,
            contentForUrl: url => encodeMessageMedia({ kind: 'audio', url, duration: durationSeconds }), timeoutMs: 60000,
        });
    };

    const peopleQuery = peopleNeedle(searchQuery.replace(/[,()]/g, ' ').replace(/["*]/g, ' ')).slice(0, 80);
    useEffect(() => {
        if (!user?.id || depositInbox.filtered || peopleQuery.length < 2) {
            setPeople(null);
            return;
        }
        let current = true;
        const timer = pacedTimeout(MESSENGER_SEARCH, async () => {
            try {
                const token = getAccessToken();
                const result = await authedFetch('/api/messenger/global-search', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
                    body: JSON.stringify({ query: peopleQuery, people: true }),
                });
                if (!result.ok) throw new Error('People Unavailable');
                const { results } = await result.json();
                if (!Array.isArray(results)) throw new Error('People Unavailable');
                if (current) setPeople({ scope: workspaceKey, query: peopleQuery, rows: results });
            } catch {
                if (current) setPeople({ scope: workspaceKey, query: peopleQuery, rows: [], error: true });
            }
        }, 300);
        return () => { current = false; clearTimeout(timer); };
    }, [peopleQuery, workspaceKey, user?.id, depositInbox.filtered]);
    const visiblePeople = people && !depositInbox.filtered && !peopleDismissed &&
        people?.scope === workspaceKey && people.query === peopleQuery ? people : null;
    const searchResults = useMemo(() => visiblePeople
        ? rankPeople(visiblePeople.rows, conversations, peopleQuery, user?.id, blockedUserIds)
        : [], [visiblePeople, conversations, peopleQuery, user?.id, blockedUserIds]);

    const handleStartConversation = async (otherUser, prefillText = '', welcomeNotice) => {
        if (!user) return;
        const generation = authGenerationRef.current;


        try {
            // Route through API — fn_get_or_create_conversation requires service role (no GRANT to authenticated)
            const startToken = getAccessToken();
            const resp = await authedFetch('/api/messenger/start-conversation', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    ...(startToken ? { Authorization: `Bearer ${startToken}` } : {}),
                },
                body: JSON.stringify({
                    otherUserId: otherUser.id,
                    // A welcome belongs to the signed-in operator's own receipt,
                    // never to a previously selected club page.
                    ...(welcomeNotice ? { welcomeNotice } : {
                        contextEntityId: selectedClub?.pageId || null,
                        contextEntityType: selectedClub?.pageId ? 'club' : null,
                    }),
                }),
            });
            if (!resp.ok) {
                const errData = await resp.json().catch(() => ({}));
                throw Object.assign(new Error(errData.error || `HTTP ${resp.status}`), { status: resp.status });
            }
            const { conversationId: convId, isRequest } = await resp.json();

            if (authGenerationRef.current !== generation || authIdentityRef.current !== user.id) return;
            const newConv = {
                id: convId,
                otherUser,
                pokerAlias: otherUser.username,
                last_message_preview: null,
                last_message_at: new Date().toISOString(),
                unreadCount: 0,
                isRequest: isRequest || false,
            };

            // Add to list if not exists. Look up synchronously from conversationsRef
            // so React 18 state batching never passes an unhydrated shell to
            // handleSelectConversation when opening an existing thread.
            const existingConv = conversationsRef.current.find(c => c.id === convId);
            const convToSelect = existingConv ? { ...existingConv, otherUser } : newConv;
            setConversations(prev => {
                const existing = prev.find(c => c.id === convId);
                if (existing) {
                    return prev.map(c => c.id === convId ? { ...c, otherUser } : c);
                }
                return [newConv, ...prev];
            });

            handleSelectConversation(convToSelect);
            if (typeof prefillText === 'string' && prefillText.trim()) {
                editContinuity(convId, 'draft', { text: prefillText.trim(), replyToId: null });
            }

            // Show toast if this is a message request (non-friend)
            if (isRequest) {
                setToast({
                    type: 'info',
                    message: `${otherUser.display_name || otherUser.username} isn't your friend - your message will be sent as a request`
                });
            }
        } catch (e) {
            if (welcomeNotice) throw e;
            console.warn('Start conversation error:', e);
            setToast({ type: 'error', message: e.status === 404 ? 'Conversation Unavailable. Check The Current Username.' : 'Could not create conversation. Please try again later.' });
            throw e; // re-throw so the caller (openCompose) can catch and handle it
        }
    };

    // ════════════════════════════════════════════════════════████████████████
    // 🟢🔴 REAL-TIME PRESENCE: WebSocket-based online/offline tracking
    // Uses Supabase Realtime Presence channel for instant green/red dot updates
    // ════════════════════════════════════════════════════════████████████████
    useEffect(() => {
        if (!user?.id) return;

        // The heartbeat (profiles.last_seen) is written by the app-wide
        // presence heartbeat (src/hooks/usePresenceHeartbeat.js), never here:
        // this page used to write it once on mount and write OFFLINE on
        // unmount, so a person read offline five minutes into a chat and the
        // moment they opened any other page (2026-11-11). This channel only
        // tells who has this page open right now.

        // 2. Join global Presence channel — all messenger users share this channel
        const presenceChannel = supabase.channel('messenger-online', {
            config: { presence: { key: user.id } }
        });

        presenceChannel
            .on('presence', { event: 'sync' }, () => {
                const state = presenceChannel.presenceState();
                const onlineSet = new Set(Object.keys(state || {}));
                setOnlineUsers(onlineSet);
                if (process.env.NODE_ENV === 'development') {
                    console.debug('[Presence] Sync - online users:', onlineSet.size);
                }

            })
            .on('presence', { event: 'join' }, ({ key }) => {
                setOnlineUsers(prev => new Set([...prev, key]));
                if (activeConversationRef.current?.otherUser?.id === key) setOtherUserLastSeen(null);
            })
            .on('presence', { event: 'leave' }, ({ key }) => {
                setOnlineUsers(prev => {
                    const next = new Set(prev);
                    next.delete(key);
                    return next;
                });
                // They left this page; the header still says Active Now while
                // the platform answer says they are online anywhere else.
                if (activeConversationRef.current?.otherUser?.id === key) {
                    setOtherUserLastSeen(new Date().toISOString());
                }
            })
            .subscribe(async (status) => {
                if (status === 'SUBSCRIBED') {
                    // M3 FIX: Only track presence if activeStatus preference is enabled
                    if (preferencesRef.current.activeStatus !== false) {
                        await presenceChannel.track({
                            online_at: new Date().toISOString(),
                            user_id: user.id,
                        });
                    }
                }
            });

        // 3. Leave this page's channel on page close. Never write offline:
        //    closing one tab is not leaving Smarter.Poker, and the heartbeat
        //    goes stale on its own inside the five-minute window.
        const handleUnload = () => {
            presenceChannel.untrack();
        };
        window.addEventListener('beforeunload', handleUnload);

        // 4. Handle visibility changes (tab switch = away)
        const handleVisibility = () => {
            if (document.hidden) {
                presenceChannel.untrack();
            } else if (preferencesRef.current.activeStatus !== false) {
                // Only re-track if active status is enabled (respect user preference)
                presenceChannel.track({
                    online_at: new Date().toISOString(),
                    user_id: user.id,
                });
            }
        };
        document.addEventListener('visibilitychange', handleVisibility);

        return () => {
            window.removeEventListener('beforeunload', handleUnload);
            document.removeEventListener('visibilitychange', handleVisibility);
            supabase.removeChannel(presenceChannel);
        };
    }, [user?.id]);

    // Calculate total unread count — derived from conversations, gated on primitive change
    const totalUnreadSum = conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
    useEffect(() => {
        setTotalUnreadCount(totalUnreadSum);
        // Update browser tab title with unread badge
        if (typeof document !== 'undefined') {
            document.title = totalUnreadSum > 0 ? `(${totalUnreadSum}) Messenger | Smarter.Poker` : 'Messenger | Smarter.Poker';
        }
        // Update favicon with red badge (potentially expensive canvas op — only run on actual change)
        updateFaviconBadge(totalUnreadSum);
        // Cleanup: reset favicon and title when leaving messenger
        return () => {
            if (typeof document !== 'undefined') {
                document.title = 'Smarter.Poker';
                updateFaviconBadge(0);
            }
        };
    // Use primitive dep — avoids expensive favicon/title updates on every conversations array mutation
    // (e.g. last_message_preview refresh, sidebar reorder) that doesn't change the unread count.
    }, [totalUnreadSum]);

    // ── PostMessage Bridge: emit unread count to embedding parent (Club Arena) ──
    // When embedded via iframe with ?hideHeader=true, notify the parent frame so
    // the CA GlobalHeader badge stays in real-time sync — no polling needed.
    useEffect(() => {
        if (router.query.hideHeader !== 'true') return; // Only when embedded
        if (typeof window === 'undefined' || !window.parent || window.parent === window) return;
        window.parent.postMessage(
            { type: 'MESSENGER_UNREAD_COUNT', count: totalUnreadSum, source: 'smarter-poker-messenger' },
            window.location.origin
        );
    }, [totalUnreadSum, router.query.hideHeader]);

    // ── PostMessage Bridge: emit identity switch to parent (Club Arena) ──
    // Keeps CA header identity indicator in sync when user switches inside the iframe.
    useEffect(() => {
        if (router.query.hideHeader !== 'true') return;
        if (typeof window === 'undefined' || !window.parent || window.parent === window) return;
        window.parent.postMessage(
            {
                type: 'MESSENGER_IDENTITY_CHANGED',
                mode: isClubMode ? 'club' : 'personal',
                clubPageId: clubPage?.id || null,
                source: 'smarter-poker-messenger',
            },
            window.location.origin
        );
    }, [isClubMode, clubPage?.id, router.query.hideHeader]);

    // ── PostMessage Bridge: listen for deep-link commands from parent ──
    // Allows CA to open a specific conversation inside the iframe by sending:
    //   { type: 'OPEN_CONVERSATION', id: '<conversationId>' }
    useEffect(() => {
        if (router.query.hideHeader !== 'true') return;
        const handleParentMessage = (event) => {
            // Security: only accept messages from same origin
            if (event.origin !== window.location.origin) return;
            const { type, id } = event.data || {};
            if (type === 'OPEN_CONVERSATION' && id) resolveConversationRef.current?.(id);
        };
        window.addEventListener('message', handleParentMessage);
        return () => window.removeEventListener('message', handleParentMessage);
    }, [conversations, router.query.hideHeader]);

    const enterClubWorkspace = (club, folder = 'messages') => {
        if (!club || !joinedClubs.some(c => c.id === club.id)) return;
        const normalizedFolder = ['invoices', 'statements', 'notice-board'].includes(folder) ? folder : 'messages';
        const safeFolder = normalizedFolder === 'notice-board' && club.canAccessNoticeBoard === false ? 'messages' : normalizedFolder;
        setWorkspaceSelection({ clubId: club.id, folder: safeFolder });
        if (['statements', 'notice-board'].includes(safeFolder)) setShowSidebar(false);
        const page = club.canManage && ownedPages.find(p => p.id === club.pageId);
        if (page) switchToClub(page);
        else switchToPersonal();
    };
    const leaveClubWorkspace = () => {
        setWorkspaceSelection({ clubId: null, folder: 'messages' });
        switchToPersonal();
    };
    // A URL selects only among clubs the server has confirmed this user joined.
    const handledClubEntry = useRef(null);
    useEffect(() => {
        const entry = resolveMessengerClubEntry(joinedClubs, router.query);
        if (!entry) return;
        const key = `${user?.id}:${entry.club.id}:${entry.folder}`;
        if (handledClubEntry.current === key) return;
        handledClubEntry.current = key;
        enterClubWorkspace(entry.club, entry.folder);
    }, [user?.id, joinedClubs, router.query.clubId, router.query.forceIdentity, router.query.folder, router.query.conversation, router.query.c]);

    // Jarvis was removed from Messenger (owner, 2026-11-27): no sidebar row
    // and no ?chat=jarvis deep link. /hub/live-help now lands on the inbox.

    // Calls run app-wide in src/components/calls/CallProvider.jsx (2026-10-31):
    // they ring on every page, survive a hang-up, time out, and write exactly
    // one receipt. This page only says who to call.
    const startCall = (type) => {
        if (!activeConversation || !user) return;
        void startAppCall({
            conversationId: activeConversation.id,
            otherUser: activeConversation.otherUser,
            callType: type === 'video' ? 'video' : 'audio',
            isRequest: !!activeConversation.isRequest,
            isGroup: !!activeConversation.is_group || !!activeConversation.otherUser?.isGroupChat,
        });
    };


    if (loading && clubAccess.userId !== user?.id) {
        return (
            <Fragment key="messenger-loading">
                <SEOHead
                    title="Poker Messenger & Video Calls"
                    description="Message Poker Friends And Study Groups, And Start One-On-One Voice Or Video Calls In Your Browser. Free With An Account."
                    canonical="/hub/messenger"
                    jsonLd={MESSENGER_SCHEMA}
                />
                <div key="messenger-loading-shell" style={{
                    minHeight: '100vh', width: '100%', maxWidth: '100vw', overflowX: 'hidden', boxSizing: 'border-box',
                    background: C.bg,
                    display: 'flex',
                }}>
                    {/* Skeleton sidebar */}
                    <div style={{
                        width: 360, background: C.card,
                        borderRight: `1px solid ${C.border}`,
                    }}>
                        <div style={{ padding: '12px 16px' }}>
                            <div style={{
                                width: 140, height: 28, borderRadius: 8,
                                background: `linear-gradient(110deg, ${C.bg} 8%, ${C.border} 18%, ${C.bg} 33%)`,
                                backgroundSize: '200% 100%',
                                animation: 'shimmer 1.5s infinite',
                            }} />
                        </div>
                        <ConversationSkeleton count={8} theme={C} />
                    </div>
                    {/* Skeleton chat area */}
                    <div style={{
                        flex: 1, display: 'flex',
                        alignItems: 'center', justifyContent: 'center',
                    }}>
                        <div style={{ textAlign: 'center', color: C.textSec }}>
                            <div style={{ fontSize: 36, marginBottom: 12, opacity: 0.5 }}>💬</div>
                            <div>Loading Messenger...</div>
                        </div>
                    </div>
                    <style dangerouslySetInnerHTML={{ __html: `
                        @keyframes shimmer {
                            0% { background-position: 200% 0; }
                            100% { background-position: -200% 0; }
                        }
                    ` }} />
                </div>
            </Fragment>
        );
    }

    // Not logged in — only show after loading completes to prevent flash
    if (!user && !loading) {
        return (
            <Fragment key="messenger-signed-out">
                <SEOHead
                    title="Poker Messenger & Video Calls"
                    description="Message Poker Friends And Study Groups, And Start One-On-One Voice Or Video Calls In Your Browser. Free With An Account."
                    canonical="/hub/messenger"
                    jsonLd={MESSENGER_SCHEMA}
                />
                <div key="messenger-signed-out-shell" style={{
                    minHeight: '100vh',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    background: C.bg,
                }}>
                    <div style={{
                        textAlign: 'center',
                        padding: 40,
                        background: C.card,
                        borderRadius: 16,
                        boxShadow: '0 4px 20px rgba(0,0,0,0.1)',
                    }}>
                        <div style={{ fontSize: 64, marginBottom: 16 }}></div>
                        <h2 style={{ margin: '0 0 8px', color: C.text }}>Sign In To Messenger</h2>
                        <p style={{ color: C.textSec, marginBottom: 24 }}>Connect With Your Poker Network</p>
                        <Link href="/auth/login" style={{
                            display: 'inline-block',
                            padding: '12px 32px',
                            background: C.blue,
                            color: 'white',
                            borderRadius: 8,
                            fontWeight: 600,
                            textDecoration: 'none',
                        }}>Log In</Link>
                    </div>
                </div>
            </Fragment>
        );
    }

    // MARK ALL READ (owner, 2026-12-05). Clears every thread the Messages badge
    // counts, invoice threads included, in one acknowledged request.
    const markAllConversationsRead = async () => {
        if (markingAllRead || !user?.id) return;
        setMarkingAllRead(true);
        try {
            const response = await authedFetch('/api/messenger/mark-all-read', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getAccessToken()}` },
                body: '{}',
            });
            let receipt = null;
            try { receipt = await response.json(); } catch { /* unreadable body is a failed receipt */ }
            if (!response.ok || receipt?.success !== true) throw new Error(receipt?.error || 'Read Status Could Not Be Saved');
            loadConversationsRef.current?.(user.id, { invalidate: true });
            if (refreshUnread) refreshUnread();
            else announceMessengerActivity();
            broadcastSync('smarter_poker_unread_sync', 'refresh_unread');
        } catch (error) {
            setToast({ type: 'error', message: readFailureMessage(error) });
        } finally {
            setMarkingAllRead(false);
        }
    };

    const continuityButtonStyle = { minHeight: 44, border: `1px solid ${C.border}`, borderRadius: 8, background: C.card, color: C.blue, padding: '8px 12px', cursor: 'pointer', fontSize: 13, fontWeight: 600 };
    // Refresh account details on inbox updates, including after an alias change.
    const currentThread = conversations.find(row => row.id === activeConversation?.id) || activeConversation;
    const otherUser = currentThread?.otherUser;
    const supportThread = !blockedUserIds.includes(SUPPORT_ID) && conversations.find(isSupportThread);

    // A group thread has no other user, so every header that read otherUser
    // rendered blank for one - including the union's weekly statement thread.
    // The API path names it `title`, the direct-Supabase fallback `group_name`.
    const activeTitle =
        otherUser?.display_name
        || otherUser?.username
        || activeConversation?.title
        || activeConversation?.group_name
        || (activeConversation?.is_group ? 'Group' : '');
    const account = dockAccount(currentThread, user?.id, activeTitle, recordClub);
    const accountLabel = dockAccountLabel(currentThread, user?.id, activeTitle);
    const isOfficialAccount = isOfficialMessengerAccount(currentThread);
    const isOfficialBroadcaster = isOfficialBroadcastAccount(currentThread);

    return (
        <Fragment key="messenger-authenticated">
            <SEOHead
                title="Poker Messenger & Video Calls"
                description="Message Poker Friends And Study Groups, And Start One-On-One Voice Or Video Calls In Your Browser. Free With An Account."
                canonical="/hub/messenger"
                jsonLd={MESSENGER_SCHEMA}
            />
            <Head>
                <style dangerouslySetInnerHTML={{ __html: `
                    /* MOBILE-FIRST MESSENGER */
                    .messenger-page { 
                        width: 100%; 
                        max-width: 100%; 
                        margin: 0 auto; 
                        overflow: hidden;
                        overscroll-behavior: contain;
                        /* Keep the full-screen composer above the app-shell footer. */
                        height: ${router.query.hideHeader === 'true' ? 'calc(100vh - var(--sp-footer-height, 0px))' : 'calc(100vh - var(--sp-header-height, 54px) - var(--sp-footer-height, 56px))'};
                        height: ${router.query.hideHeader === 'true' ? 'calc(100dvh - var(--sp-footer-height, 0px))' : 'calc(100dvh - var(--sp-header-height, 54px) - var(--sp-footer-height, 56px))'};
                        padding-bottom: max(${router.query.bottomPad ? `${parseInt(router.query.bottomPad, 10)}px` : '0px'}, var(--sp-active-seat-clearance, 0px));
                        box-sizing: border-box;
                    }
                    .messenger-page .sp-message-row [data-user-content] > span {
                        white-space: pre-wrap;
                        overflow-wrap: anywhere;
                    }
                    
                    /* Mobile-specific messenger styles */
                    @media (max-width: 768px) {
                        /* iOS zooms the page when a text box under 16px is focused. This
                           page used to stop that with its own viewport, but changing the
                           viewport while the installed app runs makes iOS measure the
                           screen short: a gap opened under the bottom menu. */
                        input, textarea, select, [contenteditable="true"] {
                            font-size: 16px !important;
                        }
                        .messenger-page {
                            height: ${router.query.hideHeader === 'true' ? 'calc(100vh - var(--sp-footer-height, 0px))' : 'calc(100vh - var(--sp-header-height, 54px) - var(--sp-footer-height, 56px))'};
                            height: ${router.query.hideHeader === 'true' ? 'calc(100dvh - var(--sp-footer-height, 0px))' : 'calc(100dvh - var(--sp-header-height, 54px) - var(--sp-footer-height, 56px))'};
                        }
                        
                        /* Conversation list - tighter padding */
                        .messenger-page aside {
                            padding: 0;
                        }
                        
                        /* Message bubbles - wider on mobile without horizontal overflow.
                           Wrapping the timestamp onto its own full-width row beneath the
                           bubble gives 375px phone bubbles calc(100% - 36px) = 323px
                           instead of fighting a 55px side-by-side timestamp. */
                        .messenger-page .sp-message-row {
                            padding-left: 8px !important;
                            padding-right: 8px !important;
                            flex-wrap: wrap;
                            row-gap: 2px;
                        }
                        .messenger-page .sp-message-row > div[style*="max-width"] {
                            max-width: calc(100% - 36px) !important;
                        }
                        .messenger-page .sp-message-row > span {
                            flex-shrink: 0;
                            width: 100%;
                            padding-left: 36px;
                            padding-right: 4px;
                            box-sizing: border-box;
                        }
                    }
                    
                    @keyframes bounce {
                        0%, 60%, 100% { transform: translateY(0); }
                        30% { transform: translateY(-4px); }
                    }
                    @keyframes reactionPopIn {
                        0% { transform: scale(0.7); opacity: 0; }
                        100% { transform: scale(1); opacity: 1; }
                    }
                    /* shimmer defined in loading fallback */
                    @keyframes pulse {
                        0%, 100% { opacity: 1; }
                        50% { opacity: 0.3; }
                    }
                ` }} />
            </Head>

            {/* UNIVERSAL HEADER - Mobile responsive with diamond/XP */}
            {router.query.hideHeader !== 'true' && (
                <UniversalHeader
                    pageDepth={1}
                    commandMenuOpen={menuOpen}
                    onCommandMenuOpenChange={setMenuOpen}
                    commandMenuItems={menuConfig.menuItems}
                    commandMenuBottomLinks={menuConfig.bottomLinks}
                />
            )}

            {/* Forward Message Modal */}
            {forwardingMessage && (
                <div
                  data-sp-skip-a11y="backdrop: click dismisses, Escape is the keyboard path" style={{
                    position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
                    background: 'rgba(0,0,0,0.5)', zIndex: 2000,
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    // Keep the card and its Close button below the phone's status bar.
                    paddingTop: 'env(safe-area-inset-top, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)',
                    boxSizing: 'border-box',
                }} onClick={() => setForwardingMessage(null)}>
                    <div
                      data-sp-skip-a11y="propagation guard, not a control" style={{
                        background: C.card, color: C.text, fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif', borderRadius: 12, width: 360, maxWidth: 'calc(100vw - 24px)', maxHeight: 480,
                        boxShadow: '0 8px 32px rgba(0,0,0,0.3)', overflow: 'hidden',
                    }} onClick={e => e.stopPropagation()}>
                        <div style={{ padding: '8px 8px 8px 16px', borderBottom: `1px solid ${C.border}`, fontWeight: 600, fontSize: 16, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                            <span>Forward Message</span>
                            <button onClick={() => setForwardingMessage(null)} aria-label="Close" className="sp-icon-btn" style={{
                                background: 'none', border: 'none', cursor: 'pointer',
                                color: C.textSec, fontSize: 20,
                                minWidth: 44, minHeight: 44, display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
                                touchAction: 'manipulation', WebkitTapHighlightColor: 'transparent',
                            }}>×</button>
                        </div>
                        <div style={{ padding: '8px 0', maxHeight: 360, overflowY: 'auto' }}>
                            {conversations.filter(c => c.id !== activeConversation?.id && !c.isJarvis).map(conv => (
                                <button
                                    key={conv.id}
                                    onClick={() => handleForwardSend(conv)}
                                    style={{
                                        display: 'flex', alignItems: 'center', gap: 12,
                                        width: '100%', padding: '10px 16px', border: 'none',
                                        background: 'transparent', cursor: 'pointer', textAlign: 'left',
                                        fontFamily: 'inherit', minHeight: 48, color: C.text,
                                    }}
                                    onMouseEnter={e => e.currentTarget.style.background = C.hoverBg}
                                    onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                >
                                    <Avatar src={conv.otherUser?.avatar_url} name={conv.otherUser?.display_name || conv.otherUser?.username || conv.group_name || conv.title || 'Group'} size={36} />
                                    <div style={{ minWidth: 0 }}>
                                        <div data-user-content style={{ fontWeight: 600, fontSize: 14, color: C.text, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{conv.otherUser?.display_name || conv.otherUser?.username || conv.group_name || conv.title || 'Group Chat'}</div>
                                    </div>
                                </button>
                            ))}
                            {conversations.filter(c => c.id !== activeConversation?.id && !c.isJarvis).length === 0 && (
                                <div style={{ textAlign: 'center', padding: 20, color: C.textSec }}>No Other Conversations To Forward To</div>
                            )}
                        </div>
                    </div>
                </div>
            )}

            {/* Toast Notifications */}
            <Toast toast={toast} onDismiss={() => setToast(null)} theme={C} />

            <div className="messenger-page" style={{
                display: 'flex',
                height: router.query.hideHeader === 'true' ? 'calc(100dvh - var(--sp-footer-height, 0px))' : 'calc(100dvh - var(--sp-header-height, 54px) - var(--sp-footer-height, 56px))',
                background: C.bg,
                color: C.text,
                fontFamily: '-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Arial, sans-serif',
            }}>
                {/* ════════════════════════════════════════════════════════
                    LEFT SIDEBAR - Conversation List
                    ════════════════════════════════════════════════════════ */}
                <aside style={{
                    width: isMobile ? '100%' : 360,
                    background: C.card,
                    borderRight: `1px solid ${C.border}`,
                    display: (isMobile && !showSidebar) ? 'none' : 'flex',
                    flexDirection: 'column',
                    height: '100%',
                    minHeight: 0,
                    flexShrink: 0,
                }}>
                    <div data-messenger-inbox-scroll style={{ flex: 1, minHeight: 0, overflowY: 'auto', WebkitOverflowScrolling: 'touch', overscrollBehaviorY: 'contain' }}>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, padding: '8px 16px' }}>
                        <DepositFilter inbox={depositInbox} theme={C} />
                        <button type="button" aria-label="Saved Messages" onClick={() => { setShowSavedMessages(value => !value); if (!showSavedMessages) void continuity.read(); }}
                            style={continuityButtonStyle}>
                            Saved Messages
                        </button>
                    </div>
                    <ContinuityStatus controller={continuity} theme={C} />
                    {showSavedMessages && <section aria-label="Saved Messages List" style={{ padding: '8px 16px', color: C.text, borderBottom: `1px solid ${C.border}` }}>
                        {continuity.loading ? <p key="saved-loading"><span>Loading Saved Messages...</span></p> : continuity.errors.has('read') ? <p key="saved-error"><span>Saved Messages Are Unavailable.</span></p>
                            : continuity.saved.length === 0 ? <p key="saved-empty"><span>No Saved Messages Yet</span></p> : <div key="saved-list">{continuity.saved.map(item => <div key={item.messageId} style={{ marginBottom: 12 }}>
                                <button type="button" aria-label="Open Saved Message" disabled={!item.message || item.message.is_deleted} onClick={() => openSavedMessage(item)}
                                    style={{ border: 0, background: 'none', color: C.text, textAlign: 'left', cursor: 'pointer', width: '100%', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    <span>{item.message && !item.message.is_deleted ? (messengerPreviewText(item.message.content || '', 120) || 'Saved Message') : 'Message Is No Longer Available'}</span>
                                </button>
                                <button type="button" aria-label="Remove Saved Message" onClick={() => continuity.write(item.conversationId, 'saved', { messageId: item.messageId, saved: false })}
                                    style={continuityButtonStyle}><span>Remove</span></button>
                            </div>)}</div>}
                        {continuity.hasMoreSaved && !continuity.loading && <button type="button" style={continuityButtonStyle} onClick={() => continuity.read(null, continuity.nextSavedCursor)}>Load More Saved Messages</button>}
                    </section>}
                    {/* Header - SmarterPoker Messenger Style */}
                    <div style={{
                        padding: '12px 16px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                    }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
                            <h1 style={{ margin: 0, fontSize: 26, fontWeight: 700, color: C.blue }}>Messenger</h1>
                            {/* M6: Unread badge on sidebar header */}
                            {totalUnreadCount > 0 && (
                                <div key="header-unread-badge" style={{
                                    minWidth: 22, height: 22, borderRadius: 11,
                                    background: C.red, color: 'white',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                    fontSize: 12, fontWeight: 700, padding: '0 6px',
                                }}>{totalUnreadCount > 99 ? '99+' : totalUnreadCount}</div>
                            )}
                            {totalUnreadCount > 0 && (
                                <button key="header-mark-all-read" type="button" onClick={markAllConversationsRead} disabled={markingAllRead}
                                    aria-label="Mark All Messages As Read" style={{ ...continuityButtonStyle, opacity: markingAllRead ? 0.6 : 1 }}>
                                    <span key={markingAllRead ? 'marking' : 'idle'}>{markingAllRead ? 'Marking...' : 'Mark All Read'}</span>
                                </button>
                            )}
                        </div>
                        <button
                            onClick={() => {
                                if (depositInbox.filtered) depositInbox.toggle();
                                setComposing(true);
                                setTimeout(() => searchInputRef.current?.focus(), 100);
                            }}
                            title="New Message"
                            aria-label="New Message"
                            style={{
                                width: 40, height: 40, borderRadius: '50%', flexShrink: 0,
                                background: composing ? C.blue : C.bg,
                                border: 'none', cursor: 'pointer',
                                color: composing ? 'white' : C.text,
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                transition: 'all 0.2s', touchAction: 'manipulation',
                            }}><SquarePen size={20} aria-hidden="true" /></button>
                    </div>

                    <PendingSends key={user.id} actorId={user.id} theme={C} buttonStyle={continuityButtonStyle} onRemove={operation => {
                        const saved = sendOperationsRef.current.get(operation.requestId);
                        if (authIdentityRef.current !== operation.actorId || saved?.inFlight) return false;
                        try { forgetMessengerSendOperation(localStorage, operation); } catch { return false; }
                        sendOperationsRef.current.delete(operation.requestId);
                        const keep = row => row.id !== 'temp-' + operation.requestId;
                        const cache = messageCacheRef.current;
                        if (cache.has(operation.conversationId)) cache.set(operation.conversationId, cache.get(operation.conversationId).filter(keep));
                        setMessages(previous => previous.filter(keep));
                        return true;
                    }} />
                    {/* Search */}
                    <SearchBar
                        value={searchQuery}
                        onChange={value => { setSearchQuery(value); setPeopleDismissed(false); }}
                        onFocus={() => setPeopleDismissed(false)}
                        error={visiblePeople?.error}
                        searchResults={searchResults}
                        onSelectUser={(person) => {
                            const existing = !workspaceSelection.clubId && conversations.find(conv =>
                                isPersonalDirect(conv) && conv.otherUser.id === person.id);
                            if (existing) void handleSelectConversation(existing);
                            else void handleStartConversation(person).catch(() => { /* handleStartConversation presents the error. */ });
                            if (!isMobile) setPeopleDismissed(true);
                            setComposing(false);
                        }}
                        inputRef={searchInputRef}
                        composing={composing}
                        filteringDeposits={depositInbox.filtered}
                        theme={C}
                    />

                    {!clubDrawerOpen && !isClubMode && <ArenaSupport actorId={user.id} key={`support:${user.id}`}
                        openThread={supportThread ? () => handleSelectConversation(supportThread) : null} />}
                    {questionChoices && questionChoices.actor === user?.id && questionChoices.invoiceId === router.query.askInvoice && <section aria-label="Choose Invoice Conversation" style={{ padding: 16 }}>
                        {questionChoices.error ? <p role="alert">{questionChoices.error}</p> : <strong>Who Would You Like To Ask?</strong>}
                        {questionChoices.choices?.map(choice => <a key={choice.id} href={invoiceQuestionHref(questionChoices.invoiceId, choice.id, router.query.draft)}
                            style={{ display: 'block', padding: '8px 0', color: C.blue }}>{choice.label}</a>)}
                    </section>}
                    <ClubArenaWorkspace clubs={joinedClubs} open={clubDrawerOpen}
                        clubId={workspaceSelection.clubId} folder={workspaceSelection.folder} theme={C}
                        unreadCounts={workspaceUnread?.key === workspaceKey ? workspaceUnread.counts : messengerUnread?.clubs?.[workspaceSelection.clubId]}
                        attentionCounts={workspaceUnread?.key === workspaceKey ? workspaceUnread.attentionCounts : null}
                        clubUnread={messengerUnread?.clubs}
                        noticeBoardUnread={workspaceUnread?.key === workspaceKey ? workspaceUnread.noticeBoardUnread : messengerUnread?.noticeBoard?.[workspaceSelection.clubId]}
                        clubNoticeUnread={messengerUnread?.noticeBoard}
                        onEnter={enterClubWorkspace} onExit={leaveClubWorkspace}
                        onFolder={folder => { setWorkspaceSelection(prev => ({ ...prev, folder })); if (['statements', 'notice-board'].includes(folder)) setShowSidebar(false); }} />
                    {loading && <div key="inbox-loading" role="status" style={{ padding: 12, color: C.textSec }}><span>Loading Inbox...</span></div>}
                    {inboxError && <div key="inbox-error" role="alert" style={{ padding: 16, color: C.textSec }}>
                        <span>{inboxError}</span>{' '}
                        <button type="button" onClick={() => loadConversationsRef.current?.(user.id)}>Retry</button>
                    </div>}

                    {/* Message Requests Banner — Facebook-style */}
                    {!clubDrawerOpen && messageRequestCount > 0 && (
                        <Link key="message-requests-banner" href="/hub/messenger/requests" style={{
                            display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                            padding: '12px 16px', margin: '0 12px 8px', borderRadius: 10,
                            background: 'linear-gradient(135deg, rgba(0, 132, 255, 0.08), rgba(0, 132, 255, 0.04))',
                            border: `1px solid rgba(0, 132, 255, 0.15)`,
                            cursor: 'pointer', textDecoration: 'none', transition: 'all 0.2s',
                        }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <div style={{
                                    width: 36, height: 36, borderRadius: '50%',
                                    background: 'linear-gradient(135deg, #0084FF, #0066CC)',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                                }}>
                                    <svg width="18" height="18" viewBox="0 0 24 24" fill="white" stroke="none">
                                        <path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/>
                                    </svg>
                                </div>
                                <div>
                                    <div style={{ fontSize: 14, fontWeight: 600, color: C.text }}>Message Requests</div>
                                    <div style={{ fontSize: 12, color: C.textSec }}><span>{`${messageRequestCount} Pending ${messageRequestCount === 1 ? 'request' : 'requests'}`}</span></div>
                                </div>
                            </div>
                            <div style={{
                                minWidth: 22, height: 22, borderRadius: 11,
                                background: '#0084FF', color: 'white',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                fontSize: 12, fontWeight: 700, padding: '0 6px',
                            }}>{messageRequestCount}</div>
                        </Link>
                    )}

                    {workspaceSelection.folder === 'invoices' && selectedClub && <InvoicesFolder key={`${user?.id || ''}:${selectedClub.id}`} clubId={selectedClub.id} clubName={selectedClub.name} userId={user?.id} theme={C}
                        onInboxChanged={() => { loadConversationsRef.current?.(user.id, { invalidate: true }); refreshUnread?.(); }} />}
                    {/* Conversations List - Only show actual conversations with messages */}
                    <div hidden={['statements', 'notice-board'].includes(workspaceSelection.folder)}>
                        {depositInbox.filtered ? (
                            <DepositList inbox={depositInbox} theme={C} pins={pinnedConvoIds}
                                query={searchQuery} unreadOnly={router.query.filter === 'unread'}
                                onPin={handleTogglePin} onOpen={row => resolveConversationRef.current(
                                    row.conversation_id, '', { messageId: row.message_id })} />
                        ) : loading || inboxError ? null : conversations.length === 0 ? (
                            <div key="inbox-empty" style={{ padding: 40, textAlign: 'center' }}>
                                <div style={{ fontSize: 48, marginBottom: 12 }}></div>
                                {/* An empty CLUB inbox is not the same as an empty
                                    personal one, and saying "No Conversations Yet"
                                    for both reads as a bug the first time a club
                                    inbox is opened. */}
                                <div style={{ color: C.text, fontWeight: 500, marginBottom: 4 }}>
                                    <span>{workspaceSelection.folder === 'invoices' ? 'No Issued Invoices Yet' : isClubMode
                                        ? `No Messages In ${selectedClub?.name || 'This Club'} Yet`
                                        : 'No Conversations Yet'}</span>
                                </div>
                                <div style={{ fontSize: 13, color: C.textSec, marginBottom: 20 }}>
                                    <span>{workspaceSelection.folder === 'invoices' ? 'Issued Invoices And Invoice Discussions Appear Here.' : isClubMode
                                        ? 'Conversations you start while messaging as this club appear here. Your personal messages stay in your own inbox.'
                                        : 'Search For People To Start Messaging!'}</span>
                                </div>
                                {workspaceSelection.folder !== 'invoices' && <button
                                    onClick={() => {
                                        setComposing(true);
                                        setTimeout(() => searchInputRef.current?.focus(), 100);
                                    }}
                                    style={{
                                        padding: '12px 24px',
                                        background: C.blue,
                                        color: 'white',
                                        border: 'none',
                                        borderRadius: 24,
                                        fontWeight: 600,
                                        fontSize: 15,
                                        cursor: 'pointer',
                                        marginTop: 16,
                                    }}>Search For People</button>}
                            </div>
                        ) : (
                            <Fragment key="inbox-list">                                {/* Regular Conversations */}
                                {organizeConversations(conversations, {
                                    viewerId: user.id,
                                    pinnedIds: pinnedConvoIds,
                                    unreadOnly: router.query.filter === 'unread',
                                    query: searchQuery,
                                }).map(conv => (
                                    <ConversationItem
                                        key={conv.id}
                                        conversation={conv}
                                        isActive={activeConversation?.id === conv.id}
                                        onClick={() => handleSelectConversation(conv)}
                                        currentUserId={user.id}
                                        onlineUsers={mergedOnlineUsers}
                                        depositRequest={threadReceipt(depositInbox.index, conv)}
                                        isPinned={pinnedConvoIds.includes(conv.id)}
                                        isBlocked={blockedUserIds.includes(
                                            conv.otherUser?.id
                                            || conv.participants?.find(p => p.id !== user.id)?.id
                                        )}
                                        draftText={continuity.state(conv.id).draft?.text || conv.draftPreview || ''}
                                        onBlock={handleToggleBlock}
                                        theme={C}
                                        onPin={handleTogglePin}
                                        onDelete={async (id) => {
                                            // Optimistic UI: remove immediately
                                            setConversations(prev => prev.filter(c => c.id !== id));
                                            if (activeConversation?.id === id) {
                                                setActiveConversation(null);
                                                setShowSidebar(true);
                                            }
                                            // Persist: delete from Supabase so it doesn't reappear on refresh
                                            try {
                                                const token = getAccessToken();
                                                const deleteResponse = await authedFetch('/api/messenger/delete-conversation', {
                                                    method: 'POST',
                                                    headers: {
                                                        'Content-Type': 'application/json',
                                                        ...(token ? { Authorization: `Bearer ${token}` } : {}),
                                                    },
                                                    body: JSON.stringify({ conversationId: id }),
                                                });
                                                const deleted = await deleteResponse.json().catch(() => ({}));
                                                if (!deleteResponse.ok || deleted.success !== true) throw new Error('Conversation Deletion Unavailable');
                                                messageCacheRef.current.delete(id);
                                                refreshUnread?.();
                                                busEmit.dataMutated('messenger');
                                            } catch (e) {
                                                console.warn('[Messenger] Delete conversation failed:', e);
                                                setToast({ type: 'error', message: 'Could Not Delete Conversation. Please Try Again.' });
                                                // Re-fetch to restore if delete failed
                                                loadConversations(user.id);
                                            }
                                        }}
                                    />
                                ))}

                                {feedHasOlder && router.query.filter !== 'unread' && (
                                    <div style={{ padding: '8px 16px' }}>
                                        <button type="button" style={{ ...continuityButtonStyle, width: '100%' }} disabled={feedOlder.loading} onClick={loadOlderConversations}>Load Older Conversations</button>
                                    </div>
                                )}

                                {/* Messages matching the search, from every
                                    conversation. The list above only ever
                                    filtered on the other person's name. */}
                                {searchQuery.trim().length >= 2 && (
                                    <div style={{ padding: '4px 0 12px' }}>
                                        <div style={{
                                            padding: '10px 16px 6px',
                                            fontSize: 11,
                                            fontWeight: 700,
                                            letterSpacing: '0.06em',
                                            textTransform: 'uppercase',
                                            color: C.textSec,
                                        }}>
                                            <span>Messages</span>
                                            {!messageHitsLoading && !messageHitsError && <span key="hit-count">{` (${messageHits.length})`}</span>}
                                        </div>

                                        {messageHitsLoading && (
                                            <div key="hits-loading" style={{ padding: '6px 16px', fontSize: 13, color: C.textSec }}>
                                                <span>Searching...</span>
                                            </div>
                                        )}

                                        {messageHitsError && <div key="hits-error" role="status" style={{ padding: '6px 16px', fontSize: 13, color: C.textSec }}><span>{messageHitsError}</span></div>}
                                        {!messageHitsLoading && !messageHitsError && messageHits.length === 0 && (
                                            <div key="hits-empty" style={{ padding: '6px 16px', fontSize: 13, color: C.textSec }}>
                                                <span>No Messages Match That.</span>
                                            </div>
                                        )}

                                        {!messageHitsLoading && messageHits.map(hit => {
                                            const conv = conversations.find(c => c.id === hit.conversation_id);
                                            const openable = !!conv || feedHasOlder;
                                            const who = hit.isOwn
                                                ? 'You'
                                                : (hit.sender?.display_name || hit.sender?.username || '');
                                            const isOfficialHit = String(hit.sender?.id || '').toLowerCase() === SMARTER_POKER_OFFICIAL_ID
                                                || isOfficialBroadcastAccount(conv || { otherUser: hit.sender });
                                            const plainHitPreview = messengerPreviewText(hit.content || '', 120);
                                            const officialHitPreview = isOfficialHit
                                                ? officialConversationPreview(hit.content || '', plainHitPreview)
                                                : null;
                                            return (
                                                <button
                                                    key={hit.id}
                                                    type="button"
                                                    onClick={() => {
                                                        if (conv) {
                                                            if (!isMobile) setPeopleDismissed(true);
                                                            explicitAnchorRef.current = { conversationId: conv.id, messageId: hit.id };
                                                            handleSelectConversation(conv);
                                                        } else if (openable) {
                                                            if (!isMobile) setPeopleDismissed(true);
                                                            resolveConversationRef.current(hit.conversation_id, '', { messageId: hit.id })
                                                                .then(() => loadConversationsRef.current?.(user.id, { invalidate: true }));
                                                        }
                                                    }}
                                                    disabled={!openable}
                                                    title={openable ? 'Open this conversation' : 'Conversation not in this inbox'}
                                                    style={{
                                                        display: 'block',
                                                        width: '100%',
                                                        textAlign: 'left',
                                                        padding: '8px 16px',
                                                        border: 'none',
                                                        background: 'transparent',
                                                        cursor: openable ? 'pointer' : 'default',
                                                        opacity: openable ? 1 : 0.55,
                                                    }}
                                                    onMouseEnter={e => { if (openable) e.currentTarget.style.background = C.hoverBg; }}
                                                    onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}
                                                >
                                                    <div style={{
                                                        fontSize: 12,
                                                        color: C.textSec,
                                                        display: 'flex',
                                                        justifyContent: 'space-between',
                                                        gap: 8,
                                                    }}>
                                                        <span style={{ fontWeight: 600 }}>{who}</span>
                                                        <span>{hit.created_at ? new Date(hit.created_at).toLocaleDateString() : ''}</span>
                                                    </div>
                                                    <div style={{
                                                        fontSize: 13,
                                                        color: C.text,
                                                        marginTop: 2,
                                                        overflow: 'hidden',
                                                        textOverflow: 'ellipsis',
                                                        whiteSpace: 'nowrap',
                                                    }}>
                                                        {officialHitPreview?.badge
                                                            ? `[${officialHitPreview.badge}] ${messengerPreviewText(officialHitPreview.text, 110)}`
                                                            : plainHitPreview}
                                                    </div>
                                                </button>
                                            );
                                        })}
                                    </div>
                                )}
                            </Fragment>
                        )}
                    </div>

                    {/* Bottom actions share the same anchored layout in every inbox. */}
                    </div>
                    <div data-messenger-bottom-actions style={{
                        flexShrink: 0,
                        marginTop: 'auto',
                        borderTop: `1px solid ${C.border}`,
                        display: 'flex',
                        flexDirection: 'column',
                    }}>
                        {/* Jarvis was removed from Messenger (owner, 2026-11-27). */}
                        <div style={{
                            padding: 12,
                            textAlign: 'center',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 12,
                        }}>
                            <BugReportInboxWidget contextPath="/hub/messenger" theme={isDarkMode ? 'dark' : 'light'} />
                    </div>
                </div>
                </aside>

                {/* ════════════════════════════════════════════════════════
                    RIGHT PANEL - Chat Window
                    ════════════════════════════════════════════════════════ */}
                <main
                    onDragEnter={(e) => {
                        if (!activeConversation || activeConversation.isJarvis) return;
                        if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return;
                        e.preventDefault();
                        dragDepthRef.current += 1;
                        setIsDragOverChat(true);
                    }}
                    onDragOver={(e) => {
                        if (!activeConversation || activeConversation.isJarvis) return;
                        if (!Array.from(e.dataTransfer?.types || []).includes('Files')) return;
                        e.preventDefault();
                        if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy';
                    }}
                    onDragLeave={(e) => {
                        if (!activeConversation || activeConversation.isJarvis) return;
                        e.preventDefault();
                        dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
                        if (dragDepthRef.current === 0) setIsDragOverChat(false);
                    }}
                    onDrop={(e) => {
                        if (!activeConversation || activeConversation.isJarvis) return;
                        e.preventDefault();
                        dragDepthRef.current = 0;
                        setIsDragOverChat(false);
                        const dropped = Array.from(e.dataTransfer?.files || []).find(f => resolveUploadMedia(f));
                        if (dropped) {
                            setStagedMediaFile(dropped);
                        } else if ((e.dataTransfer?.files?.length || 0) > 0) {
                            setToast({ type: 'error', message: 'Only Images And Videos Are Supported' });
                        }
                    }}
                    style={{
                    flex: 1,
                    minHeight: 0,
                    minWidth: 0,
                    display: (isMobile && showSidebar) ? 'none' : 'flex',
                    flexDirection: 'column',
                    background: C.card,
                    position: 'relative', // Phase 3 BUGFIX: anchor for scroll-to-bottom FAB
                }}>
                    {isDragOverChat && activeConversation && !activeConversation.isJarvis && (
                        <div
                            data-chat-drop-overlay
                            style={{
                                position: 'absolute',
                                inset: 12,
                                zIndex: 120,
                                borderRadius: 16,
                                border: `2px dashed ${C.blue}`,
                                background: isDarkMode ? 'rgba(24, 25, 26, 0.88)' : 'rgba(255, 255, 255, 0.92)',
                                display: 'flex',
                                flexDirection: 'column',
                                alignItems: 'center',
                                justifyContent: 'center',
                                gap: 8,
                                pointerEvents: 'none',
                            }}
                        >
                            <div style={{ fontSize: 18, fontWeight: 700, color: C.blue }}>Drop Photo Or Video To Attach</div>
                            <div style={{ fontSize: 13, color: C.textSec }}>Preview And Add An Optional Caption Before Sending</div>
                        </div>
                    )}
                    {
                        workspaceSelection.folder === 'statements' && selectedClub ? (
                            <StatementsPanel key={`${user.id}:${selectedClub.id}`} club={selectedClub} userId={user.id} theme={C}
                                onBack={() => { setWorkspaceSelection(prev => ({ ...prev, folder: 'messages' })); setShowSidebar(true); }}
                                onOpen={id => resolveConversationRef.current(id)} />
                        ) : workspaceSelection.folder === 'notice-board' && selectedClub ? (
                            <NoticeBoard key={`${user.id}:${selectedClub.id}`} club={selectedClub} userId={user.id} theme={C}
                                initialNoticeId={typeof router.query.noticeId === 'string' ? router.query.noticeId : null}
                                initialOpenThread={router.query.openThread === '1'}
                                onBack={() => { setWorkspaceSelection(prev => ({ ...prev, folder: 'messages' })); setShowSidebar(true); }}
                                onMarkRead={() => {
                                    setWorkspaceUnread(prev => prev && prev.key === workspaceKey ? { ...prev, noticeBoardUnread: 0 } : prev);
                                    refreshUnread?.();
                                    broadcastSync('smarter_poker_unread_sync', 'refresh_unread');
                                }}
                                onMessageMember={(member, prefillText) => {
                                    if (!member?.user_id || member.user_id === user.id) return;
                                    setWorkspaceSelection(prev => ({ ...prev, folder: 'messages' }));
                                    handleStartConversation({
                                        id: member.user_id,
                                        username: member.username || member.display_name,
                                        display_name: member.display_name || member.username,
                                        avatar_url: member.avatar_url || null,
                                    }, prefillText || '');
                                }} />
                        ) : activeConversation ? (
                            <Fragment key={`conv:${activeConversation.id}`}>
                                {/* Chat Header */}
                                <div data-messenger-chat-header style={{
                                    padding: isMobile ? '6px 8px 6px 4px' : '10px 16px',
                                    borderBottom: `1px solid ${C.border}`,
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: isMobile ? 6 : 12,
                                    background: C.card,
                                    minWidth: 0,
                                    flexShrink: 0,
                                }}>
                                    {isMobile && (
                                        <button
                                            key="mobile-back-btn"
                                            onClick={() => {
                                                setShowSidebar(true);
                                                setActiveConversation(null);
                                            }}
                                            style={{
                                                background: 'transparent', border: 'none', cursor: 'pointer',
                                                width: 40, height: 40, padding: 0, flexShrink: 0,
                                                borderRadius: '50%', color: C.blue,
                                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                touchAction: 'manipulation',
                                            }}
                                            aria-label="Back to conversations"
                                        >
                                            <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                                                <polyline points="15 18 9 12 15 6" />
                                            </svg>
                                        </button>
                                    )}

                                    {activeConversation.isAccounting || !otherUser?.username
                                        ? <div key="header-avatar-plain" style={{ flexShrink: 0 }}><Avatar name={activeTitle} size={isMobile ? 36 : 40} showOnline={false} /></div>
                                        : <Link key="header-avatar-link" href={`/hub/user/${encodeURIComponent(otherUser.username)}`} style={{ flexShrink: 0 }}><Avatar src={otherUser.avatar_url} name={activeTitle} size={isMobile ? 36 : 40} online={isActiveOtherOnline} /></Link>}

                                    {/* minWidth 0 lets a long name truncate instead of pushing the call buttons off a phone screen. */}
                                    <div style={{ flex: 1, minWidth: 0 }}>
                                        <div data-user-content title={accountLabel} style={{ color: C.text, fontWeight: 600, fontSize: 15, lineHeight: 1.25, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}><SupportBadge thread={currentThread} /><span>{account.alias ? account.name : <PokerAlias conversation={currentThread} account={account} />}</span></div>
                                        {account.alias && <div key="account-alias" data-user-content style={{ color: C.textSec, fontSize: isMobile ? 12 : 13, lineHeight: 1.2, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}><PokerAlias conversation={currentThread} account={account} /></div>}
                                        {!isOfficialAccount && activeConversation.relationshipTags?.length > 0 && <div key="header-relationship-tags" aria-label="Club Relationships" style={{ color: C.blue, fontSize: 12, lineHeight: 1.2, fontWeight: 600, maxHeight: isMobile ? 16 : 96, overflowY: isMobile ? 'hidden' : 'auto', overflowWrap: isMobile ? 'normal' : 'anywhere' }}>
                                            {activeConversation.relationshipTags.map(tag => <div key={tag.clubId} style={isMobile ? { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' } : undefined}>{tag.label}</div>)}
                                        </div>}
                                        {!(isOfficialAccount && account.alias) && <div style={{ fontSize: 12, lineHeight: 1.2, color: isActiveOtherOnline ? C.green : C.textSec, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                            <span key={activeConversation.isAccounting ? 'acct' : isOfficialAccount ? 'official' : isActiveOtherOnline ? 'online' : otherUserLastSeen ? 'seen' : 'offline'}>
                                                {activeConversation.isAccounting ? 'Invoices And Accounting Discussions' : isOfficialAccount ? 'Official Account' : isActiveOtherOnline ? 'Active Now' : otherUserLastSeen ? `Active ${(() => {
                                                    const diff = Date.now() - new Date(otherUserLastSeen).getTime();
                                                    const mins = Math.floor(diff / 60000);
                                                    if (mins < 1) return 'just now';
                                                    if (mins < 60) return `${mins}m ago`;
                                                    const hrs = Math.floor(mins / 60);
                                                    if (hrs < 24) return `${hrs}h ago`;
                                                    return `${Math.floor(hrs / 24)}d ago`;
                                                })()}` : 'Offline'}
                                            </span>
                                        </div>}
                                    </div>

                                    <div style={{ display: 'flex', gap: isMobile ? 2 : 8, flexShrink: 0, alignItems: 'center' }}>
                                        <button
                                            onClick={() => setShowMessageSearch(!showMessageSearch)}
                                            style={{
                                                width: 40, height: 40, borderRadius: '50%', flexShrink: 0, touchAction: 'manipulation',
                                                background: showMessageSearch ? C.bg : 'transparent',
                                                border: 'none', cursor: 'pointer',
                                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                            }}
                                            title="Search Messages"
                                            aria-label="Search Messages"
                                        ><SearchIcon size={20} /></button>
                                        {/* Hide call buttons for message request and official platform conversations */}
                                        {!activeConversation?.isRequest && !activeConversation.isAccounting && !activeConversation.is_group && !isOfficialAccount && (
                                            <>
                                        <button
                                            onClick={() => startCall('audio')}
                                            title="Voice Call"
                                            aria-label="Start Voice Call"
                                            style={{
                                                width: 40, height: 40, borderRadius: '50%', flexShrink: 0, touchAction: 'manipulation',
                                                background: 'transparent', border: 'none', cursor: 'pointer',
                                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                            }}><PhoneIcon size={22} /></button>
                                        <button
                                            onClick={() => startCall('video')}
                                            title="Video Call"
                                            aria-label="Start Video Call"
                                            style={{
                                                width: 40, height: 40, borderRadius: '50%', flexShrink: 0, touchAction: 'manipulation',
                                                background: 'transparent', border: 'none', cursor: 'pointer',
                                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                            }}><VideoIcon size={22} /></button>
                                            </>
                                        )}
                                        {!activeConversation.isJarvis && <button
                                            type="button"
                                            onClick={() => setShowUserInfo(prev => !prev)}
                                            title="Conversation Info And Shared Media"
                                            aria-label="User Info"
                                            aria-expanded={showUserInfo}
                                            style={{
                                                width: 40, height: 40, borderRadius: '50%', flexShrink: 0, touchAction: 'manipulation',
                                                background: showUserInfo ? C.bg : 'transparent', border: 'none', cursor: 'pointer',
                                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                            }}><InfoIcon size={20} /></button>}
                                    </div>
                                </div >

                                <MessengerChips db={supabase} viewer={user?.id} conversation={currentThread} clubId={workspaceSelection.clubId} onClub={setRecordClub} />

                                {/* Message Search Bar */}
                                {
                                    showMessageSearch && (
                                        <div style={{
                                            padding: '8px 16px',
                                            borderBottom: `1px solid ${C.border}`,
                                            background: C.bg,
                                            position: 'relative',
                                        }}>
                                            <div style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                background: C.card,
                                                borderRadius: 20,
                                                padding: '0 12px',
                                                border: `1px solid ${C.border}`,
                                            }}>
                                                <span style={{ color: C.textSec, marginRight: 8 }}></span>
                                                <input
                                                    type="text"
                                                    value={messageSearchQuery}
                                                    onChange={e => {
                                                        setMessageSearchQuery(e.target.value);
                                                    }}
                                                    autoComplete="off"
                                                    spellCheck={false}
                                                    onKeyDown={(e) => { if (e.key === 'Escape' && (messageSearchQuery)) { e.preventDefault(); e.stopPropagation(); setMessageSearchQuery(''); } }}
                                                    placeholder="Search In This Conversation..."
                                                    style={{
                                                        flex: 1,
                                                        border: 'none',
                                                        background: 'transparent',
                                                        color: C.text,
                                                        padding: '8px 0',
                                                        fontSize: 16,
                                                        outline: 'none',
                                                    }}
                                                />
                                                {messageSearchQuery && (
                                                    <button
                                                        onClick={() => { setMessageSearchQuery(''); }}
                                                        style={{
                                                            background: 'none', border: 'none', cursor: 'pointer',
                                                            color: C.textSec, fontSize: 14,
                                                        }}
                                                    >×</button>
                                                )}
                                            </div>

                                            {messageSearchQuery.trim().length >= 2 && (
                                                <div key="conv-search-status" role="status" style={{ padding: '6px 0', fontSize: 13, color: C.textSec }}>
                                                    <span key={conversationSearch.loading ? 'loading' : conversationSearch.error ? 'error' : messageSearchResults.length === 0 ? 'empty' : 'ok'}>
                                                        {conversationSearch.loading ? 'Searching...' : conversationSearch.error || (messageSearchResults.length === 0 ? 'No Messages Match That.' : '')}
                                                    </span>
                                                </div>
                                            )}
                                            {/* Search Results Dropdown */}
                                            {messageSearchResults.length > 0 && (
                                                <div style={{
                                                    position: 'absolute',
                                                    top: '100%',
                                                    left: 16,
                                                    right: 16,
                                                    background: C.card,
                                                    borderRadius: 8,
                                                    boxShadow: '0 4px 16px rgba(0,0,0,0.15)',
                                                    maxHeight: keyboardOffsetPx > 0 ? Math.max(120, Math.min(240, (typeof window !== 'undefined' && window.visualViewport ? window.visualViewport.height : 420) - 160)) : 240,
                                                    overflowY: 'auto',
                                                    zIndex: 100,
                                                }}>
                                                    <div style={{ padding: '8px 12px', fontSize: 12, color: C.textSec, borderBottom: `1px solid ${C.border}` }}>
                                                        <span>{`${messageSearchResults.length} ${messageSearchResults.length === 1 ? 'Result' : 'Results'}`}</span>
                                                    </div>
                                                    {messageSearchResults.map(result => {
                                                        const defaultSearchPreview = messengerPreviewText(result.content, 80);
                                                        const officialSearch = isOfficialBroadcaster
                                                            ? officialConversationPreview(result.content || '', defaultSearchPreview)
                                                            : null;
                                                        return (
                                                        <div
                                                          role="button"
                                                          tabIndex={0}
                                                          onKeyDown={spKeyActivate}
                                                            key={result.id}
                                                            onClick={() => {
                                                                setHighlightedMessageId(result.id);
                                                                void loadMessages(activeConversation.id, { anchorMessageId: result.id });
                                                                setShowMessageSearch(false);
                                                                setMessageSearchQuery('');
                                                            }}
                                                            style={{
                                                                padding: '10px 12px',
                                                                borderBottom: `1px solid ${C.border}`,
                                                                cursor: 'pointer',
                                                            }}
                                                            onMouseEnter={e => e.currentTarget.style.background = C.hoverBg}
                                                            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                                                        >
                                                            <div style={{ fontSize: 13, color: C.text, marginBottom: 2 }}>
                                                                {officialSearch?.badge ? `[${officialSearch.badge}] ${messengerPreviewText(officialSearch.text, 80)}` : defaultSearchPreview}
                                                            </div>
                                                            <div style={{ fontSize: 11, color: C.textSec }}>
                                                                {timeAgo(result.created_at)}
                                                            </div>
                                                        </div>
                                                        );
                                                    })}
                                                </div>
                                            )}
                                        </div>
                                    )
                                }

                                {/* Messages */}
                                {/* Phase 3: Connection status banner */}
                                {connectionStatus !== 'connected' && (
                                    <div key="connection-banner" style={{
                                        padding: '6px 16px',
                                        background: connectionStatus === 'reconnecting' ? '#0866ff' : C.red,
                                        color: 'white',
                                        fontSize: 12,
                                        fontWeight: 600,
                                        textAlign: 'center',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        gap: 8,
                                    }}>
                                        <span key={`icon-${connectionStatus}`} style={{ animation: connectionStatus === 'reconnecting' ? 'pulse 1.5s infinite' : 'none' }}>
                                            {connectionStatus === 'reconnecting' ? '⟳' : '!'}
                                        </span>
                                        <span key={`label-${connectionStatus}`}>
                                            {connectionStatus === 'reconnecting' ? 'Reconnecting...' : 'Connection Lost'}
                                        </span>
                                    </div>
                                )}

                                {!activeConversation.isJarvis && Boolean(firstUnreadMessageId || hasNewerMessages || historyError) && <div key="continuity-bar" style={{ display: 'flex', gap: 8, padding: '6px 12px', flexWrap: 'wrap', flexShrink: 0 }}>
                                    {firstUnreadMessageId && <button key="jump-first-unread" type="button" style={continuityButtonStyle} onClick={() => {
                                        const targetId = firstUnreadMessageId;
                                        setFirstUnreadMessageId(null);
                                        void loadMessages(activeConversation.id, { anchorMessageId: targetId });
                                    }}>Jump To First Unread</button>}
                                    {hasNewerMessages && <button key="jump-latest" type="button" style={continuityButtonStyle} onClick={() => loadMessages(activeConversation.id, { latest: true })}>Jump To Latest</button>}
                                    {historyError && <button key="retry-history" type="button" style={continuityButtonStyle} onClick={() => {
                                        const retry = historyError; setHistoryError(null);
                                        if (retry.direction === 'newer') void loadNewerMessages();
                                        else if (retry.direction === 'older') void loadMessages(activeConversation.id, { anchorMessageId: messages.find(message => isMessageId(message.id))?.id });
                                        else void loadMessages(activeConversation.id, retry.navigation);
                                    }}>Retry Loading Messages</button>}
                                </div>}
                                {isOfficialBroadcaster && messages.length > 0 && (() => {
                                    const visibleList = (messages || []).filter(m => m && !getHiddenMessageIds().has(m.id));
                                    const isResolvedMsg = (m) => officialStatusByMessageId[m.id] === 'resolved'
                                        || m.media_metadata?.resolved === true
                                        || m.media_metadata?.owner_triage_status === 'resolved';
                                    const resolvedIds = visibleList.filter(isResolvedMsg).map(m => m.id);
                                    const openList = visibleList.filter(m => !isResolvedMsg(m));
                                    const filterOptions = [
                                        { key: 'all', label: 'All' },
                                        { key: 'open', label: 'Open' },
                                        { key: 'incident', label: 'Incidents' },
                                        { key: 'bug_report', label: 'Bug Reports' },
                                        { key: 'help_ticket', label: 'Help Tickets' },
                                    ];
                                    return (
                                        <div key="official-triage-bar" data-testid="official-triage-bar" style={{
                                            display: 'flex', alignItems: 'center', gap: 6, padding: '6px 12px',
                                            borderBottom: `1px solid ${C.border}`, overflowX: 'auto', flexShrink: 0,
                                            WebkitOverflowScrolling: 'touch', scrollbarWidth: 'none',
                                        }}>
                                            {filterOptions.map(opt => {
                                                const active = officialFilter === opt.key;
                                                return (
                                                    <button
                                                        key={opt.key}
                                                        type="button"
                                                        data-testid={`official-filter-${opt.key}`}
                                                        aria-pressed={active}
                                                        onClick={() => setOfficialFilter(opt.key)}
                                                        style={{
                                                            minHeight: 32, padding: '4px 10px', borderRadius: 999,
                                                            border: `1px solid ${active ? C.blue : C.border}`,
                                                            background: active ? C.blue : C.card,
                                                            color: active ? '#fff' : C.text,
                                                            fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap',
                                                            cursor: 'pointer', flexShrink: 0, fontFamily: 'inherit',
                                                        }}
                                                    >{opt.label}</button>
                                                );
                                            })}
                                            {openList.length > 0 && (
                                                <button
                                                    key="copy-all-open-btn"
                                                    type="button"
                                                    data-testid="copy-all-open-official"
                                                    onClick={async () => {
                                                        const brief = formatBatchOfficialHandoff(openList);
                                                        if (brief && await safeCopyToClipboard(brief)) {
                                                            setToast({ type: 'success', message: `Copied ${openList.length} Open ${openList.length === 1 ? 'Item' : 'Items'} For AI Swarm` });
                                                        } else {
                                                            setToast({ type: 'error', message: 'Could Not Copy Open Items' });
                                                        }
                                                    }}
                                                    style={{
                                                        minHeight: 32, padding: '4px 10px', borderRadius: 999,
                                                        border: `1px solid ${C.blue}`, background: C.card, color: C.blue,
                                                        fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap',
                                                        cursor: 'pointer', flexShrink: 0, fontFamily: 'inherit',
                                                    }}
                                                >{`Copy All Open (${openList.length})`}</button>
                                            )}
                                            {canNativeShare && openList.length > 0 && (
                                                <button
                                                    key="share-all-open-btn"
                                                    type="button"
                                                    data-testid="share-all-open-official"
                                                    onClick={() => {
                                                        const brief = formatBatchOfficialHandoff(openList);
                                                        if (brief) void navigator.share({ title: 'Smarter.Poker Open Alerts Brief', text: brief }).catch(() => {});
                                                    }}
                                                    style={{
                                                        minHeight: 32, padding: '4px 10px', borderRadius: 999,
                                                        border: `1px solid ${C.border}`, background: C.card, color: C.text,
                                                        fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap',
                                                        cursor: 'pointer', flexShrink: 0, fontFamily: 'inherit',
                                                    }}
                                                >Share All Open</button>
                                            )}
                                            {officialFilter !== 'all' && hasMoreMessages && (
                                                <button
                                                    key="scan-older-filter-btn"
                                                    type="button"
                                                    data-testid="scan-older-official-history"
                                                    disabled={scanningOlderFilter || loadingOlderMessages}
                                                    onClick={() => void handleScanOlderFilteredHistory()}
                                                    style={{
                                                        minHeight: 32, padding: '4px 10px', borderRadius: 999,
                                                        border: `1px solid ${C.border}`, background: C.card, color: C.textSec,
                                                        fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap',
                                                        cursor: (scanningOlderFilter || loadingOlderMessages) ? 'default' : 'pointer',
                                                        flexShrink: 0, fontFamily: 'inherit',
                                                    }}
                                                >{(scanningOlderFilter || loadingOlderMessages) ? 'Scanning...' : 'Scan Older History'}</button>
                                            )}
                                            {resolvedIds.length > 0 && (
                                                <button
                                                    key="clear-resolved-btn"
                                                    type="button"
                                                    data-testid="clear-resolved-official"
                                                    disabled={clearingResolved}
                                                    onClick={() => void handleClearResolvedOfficial(resolvedIds)}
                                                    style={{
                                                        marginLeft: 'auto', minHeight: 32, padding: '4px 10px', borderRadius: 999,
                                                        border: `1px solid ${C.border}`, background: C.card, color: C.red,
                                                        fontSize: 12, fontWeight: 700, whiteSpace: 'nowrap',
                                                        cursor: clearingResolved ? 'default' : 'pointer', flexShrink: 0,
                                                        opacity: clearingResolved ? 0.6 : 1, fontFamily: 'inherit',
                                                    }}
                                                >{clearingResolved ? 'Clearing...' : `Clear Resolved (${resolvedIds.length})`}</button>
                                            )}
                                        </div>
                                    );
                                })()}
                                <div
                                    ref={messagesContainerRef}
                                    data-messenger-message-scroll
                                    data-conversation-id={activeConversation.id}
                                    onWheel={() => {
                                        if (touchScrollReleaseTimerRef.current) clearTimeout(touchScrollReleaseTimerRef.current);
                                        userTouchScrollingRef.current = true;
                                        touchScrollReleaseTimerRef.current = setTimeout(() => { userTouchScrollingRef.current = false; }, 400);
                                    }}
                                    onTouchStart={() => {
                                        if (touchScrollReleaseTimerRef.current) clearTimeout(touchScrollReleaseTimerRef.current);
                                        userTouchScrollingRef.current = true;
                                    }}
                                    onTouchEnd={() => {
                                        if (touchScrollReleaseTimerRef.current) clearTimeout(touchScrollReleaseTimerRef.current);
                                        touchScrollReleaseTimerRef.current = setTimeout(() => { userTouchScrollingRef.current = false; }, 400);
                                    }}
                                    onTouchCancel={() => {
                                        if (touchScrollReleaseTimerRef.current) clearTimeout(touchScrollReleaseTimerRef.current);
                                        touchScrollReleaseTimerRef.current = setTimeout(() => { userTouchScrollingRef.current = false; }, 400);
                                    }}
                                    onScroll={(e) => {
                                        // Infinite scroll — load older messages when near top
                                        if (e.target.scrollTop < 100 && hasMoreMessages && !loadingOlderMessages) {
                                            loadOlderMessages();
                                        }
                                        // Phase 3: Show scroll-to-bottom FAB when scrolled up
                                        // BUGFIX: Only call setState when value actually changes to avoid re-renders on every scroll frame
                                        const el = e.target;
                                        const distFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
                                        stickToBottomRef.current = distFromBottom < 32 && !historyWindowRef.current.hasNewer;
                                        if (distFromBottom < 64) setUnreadArrivalBelowId(null);
                                        rememberReadingPosition();
                                        visibleReadRef.current?.();
                                        const shouldShow = distFromBottom > 200 || historyWindowRef.current.hasNewer;
                                        setShowScrollDown(prev => prev === shouldShow ? prev : shouldShow);
                                    }}
                                    style={{
                                    flex: 1,
                                    minHeight: 0,
                                    overflowY: 'auto',
                                    WebkitOverflowScrolling: 'touch',
                                    overscrollBehaviorY: 'contain',
                                    touchAction: 'pan-y',
                                    padding: isMobile ? '10px 0' : '16px 0',
                                    position: 'relative',
                                }}>
                                    {/* Loading older messages indicator */}
                                    {loadingOlderMessages && (
                                        <div key="loading-older" style={{ textAlign: 'center', padding: '12px 0', color: C.textSec, fontSize: 13 }}>
                                            <span>Loading Older Messages...</span>
                                        </div>
                                    )}
                                    {/* Accounting conversations describe documents, not a synthetic user. */}
                                    {activeConversation.isAccounting ? (
                                        <AccountingConversationIntroduction key="intro-accounting" title={activeTitle} theme={C} />
                                    ) : <div key="intro-member" style={{ display: isMobile && isOfficialAccount ? 'none' : undefined, textAlign: 'center', marginBottom: isMobile ? 12 : 24, padding: '0 20px' }}>
                                        <Avatar src={otherUser?.avatar_url} name={activeTitle} size={isMobile ? 48 : 80} showOnline={false} />
                                        <div style={{ marginTop: isMobile ? 6 : 12, fontWeight: 600, fontSize: isMobile ? 15 : 17 }}><span>{activeTitle}</span></div>
                                        <div style={{ color: C.textSec, fontSize: 13 }}><span>{isOfficialAccount ? 'Smarter.Poker Official' : 'Smarter.Poker Member'}</span></div>
                                        {otherUser?.username && <Link href={`/hub/user/${encodeURIComponent(otherUser.username)}`} style={{
                                            display: 'inline-block',
                                            marginTop: isMobile ? 8 : 12,
                                            padding: isMobile ? '6px 12px' : '8px 16px',
                                            background: C.bg,
                                            borderRadius: 8,
                                            color: C.text,
                                            textDecoration: 'none',
                                            fontSize: isMobile ? 13 : 14,
                                            fontWeight: 500,
                                        }}>View Profile</Link>}
                                    </div>}

                                    {/* Keyed state containers + element-wrapped text prevent
                                        NotFoundError(removeChild) when browser auto-translate
                                        (e.g. Chrome Android Translate) wraps text nodes in <font>
                                        before React transitions loading -> empty -> messages. */}
                                    {loadingMessages ? (
                                        <div key="loading-messages" style={{ textAlign: 'center', padding: 40, color: C.textSec }}>
                                            <span>Loading Messages...</span>
                                        </div>
                                    ) : messages.length === 0 ? (
                                        <div key="empty-messages" style={{ textAlign: 'center', padding: 40, color: C.textSec }}>
                                            {activeConversation.isAccounting ? (
                                                <span key="empty-accounting">No Accounting Documents Or Discussions Yet</span>
                                            ) : (
                                                <div key="empty-dm">
                                                    <div style={{ fontSize: 32, marginBottom: 8 }}>👋</div>
                                                    <div><span>Say Hi To Start The Conversation!</span></div>
                                                </div>
                                            )}
                                        </div>
                                    ) : (
                                        <div key="message-list">
                                        {(() => {
                                        const _today = new Date();
                                        const _yesterday = new Date(_today);
                                        _yesterday.setDate(_today.getDate() - 1);
                                        // Defensive: drop any null/undefined entries so a single bad
                                        // realtime payload can't crash the entire conversation view.
                                        const _allValidMessages = (messages || []).filter(message => message && !getHiddenMessageIds().has(message.id));
                                        const _filteredMessages = !isOfficialBroadcaster || officialFilter === 'all'
                                            ? _allValidMessages
                                            : _allValidMessages.filter(m => {
                                                if (officialFilter === 'open') {
                                                    return officialStatusByMessageId[m.id] !== 'resolved'
                                                        && m.media_metadata?.resolved !== true
                                                        && m.media_metadata?.owner_triage_status !== 'resolved';
                                                }
                                                return classifyOfficialThreadMessage(m) === officialFilter;
                                            });
                                        const _stormGroups = isOfficialBroadcaster
                                            ? groupOfficialAlertStorms(_filteredMessages)
                                            : _filteredMessages.map(m => ({ latest: m, earlier: [], incidentId: null }));
                                        const _validMessages = _stormGroups.map(g => g.latest);
                                        const _useContentVisibility = _validMessages.length > 20;
                                        if (_validMessages.length === 0) {
                                            return (
                                                <div key="official-filter-empty" style={{ textAlign: 'center', padding: 32, color: C.textSec, fontSize: 14 }}>
                                                    <div><span>No Matching Alerts In Loaded Window</span></div>
                                                    {hasMoreMessages && (
                                                        <button
                                                            type="button"
                                                            disabled={scanningOlderFilter || loadingOlderMessages}
                                                            onClick={() => void handleScanOlderFilteredHistory()}
                                                            style={{ ...continuityButtonStyle, marginTop: 12 }}
                                                        >
                                                            {(scanningOlderFilter || loadingOlderMessages) ? 'Scanning Older History...' : 'Load Older History'}
                                                        </button>
                                                    )}
                                                </div>
                                            );
                                        }
                                        return (
                                        _stormGroups.map((stormGroup, i) => {
                                            const msg = stormGroup.latest;
                                            const isOwn = msg.sender_id === user.id;
                                            const card = arenaCard(msg, user.id, arenaRewards);
                                            const prevMsg = _validMessages[i - 1];
                                            const nextMsg = _validMessages[i + 1];
                                            const showAvatar = !prevMsg || prevMsg.sender_id !== msg.sender_id;
                                            const isLastInGroup = !nextMsg || nextMsg.sender_id !== msg.sender_id;

                                            // Date divider — show between messages on different days
                                            const msgDate = new Date(msg.created_at);
                                            const prevDate = prevMsg ? new Date(prevMsg.created_at) : null;
                                            const showDateDivider = !prevDate ||
                                                msgDate.toDateString() !== prevDate.toDateString();

                                            let dateLabel = '';
                                            if (showDateDivider) {
                                                if (msgDate.toDateString() === _today.toDateString()) dateLabel = 'Today';
                                                else if (msgDate.toDateString() === _yesterday.toDateString()) dateLabel = 'Yesterday';
                                                else dateLabel = msgDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: msgDate.getFullYear() !== _today.getFullYear() ? 'numeric' : undefined });
                                            }

                                            return (
                                                <Fragment key={msg.id}>
                                                    {showDateDivider && (
                                                        <div key="date-divider" style={{
                                                            display: 'flex', alignItems: 'center', gap: 12,
                                                            padding: '12px 16px', margin: '4px 0',
                                                        }}>
                                                            <div style={{ flex: 1, height: 1, background: C.border }} />
                                                            <span style={{
                                                                fontSize: 11, fontWeight: 600,
                                                                color: C.textSec, whiteSpace: 'nowrap',
                                                                letterSpacing: '0.3px',
                                                            }}>{dateLabel}</span>
                                                            <div style={{ flex: 1, height: 1, background: C.border }} />
                                                        </div>
                                                    )}
                                                    <div
                                                        key="message-row"
                                                        data-message-id={msg.id}
                                                        data-client-request-id={msg.request_id || undefined}
                                                        data-send-status={msg.status || undefined}
                                                        style={_useContentVisibility && msg.id !== highlightedMessageId && i < _validMessages.length - 4
                                                            ? { contentVisibility: 'auto', containIntrinsicSize: 'auto 180px' }
                                                            : undefined}
                                                    >
                                                    <DepositCard receipt={threadReceipt(depositInbox.index, activeConversation, msg)}
                                                        theme={C} onDraft={text => {
                                                            if (activeConversationRef.current?.id !== activeConversation.id) return;
                                                            const draft = continuity.state(activeConversation.id).draft;
                                                            if (editingMessage || draft.text || draft.replyToId) {
                                                                setToast({ type: 'info', message: 'Finish Your Current Draft First' });
                                                                return;
                                                            }
                                                            editContinuity(activeConversation.id, 'draft', { text, replyToId: msg.id });
                                                            setComposeFocus(true);
                                                        }} />
                                                    <MessageBubble
                                                        message={msg}
                                                        rewardCard={card && <ArenaRewardMessage key="arena-reward" card={card} messageId={msg.id} />}
                                                        isOwn={isOwn}
                                                        showAvatar={showAvatar}
                                                        sender={msg.profiles}
                                                        showTime={isLastInGroup}
                                                        isLastInGroup={isLastInGroup}
                                                        onRetry={handleRetryMessage}
                                                        onReact={handleReaction}
                                                        onDelete={handleDeleteMessage}
                                                        onEdit={handleEditMessage}
                                                        onForward={handleForwardMessage}
                                                        onCallBack={startCall}
                                                        onReply={isOfficialBroadcaster ? undefined : handleReplyMessage}
                                                        onUnsend={handleUnsendMessage}
                                                        onSave={activeConversation.isJarvis ? undefined : handleSaveMessage}
                                                        isSaved={continuity.savedState(msg.id).saved === true}
                                                        saving={continuity.isSaving(activeConversation.id, 'saved')}
                                                        currentUserId={user.id}
                                                        occurrenceCount={1 + stormGroup.earlier.length}
                                                        earlierOccurrences={stormGroup.earlier}
                                                        onOfficialStatusChange={handleOfficialStatusChange}
                                                        onResolveBugReport={isOfficialBroadcaster ? handleResolveBugReport : undefined}
                                                        onTriageIncident={isOfficialBroadcaster ? handleTriageIncident : undefined}
                                                        isHighlighted={highlightedMessageId === msg.id}
                                                        theme={C}
                                                    />
                                                    {isOwn && msg.status === 'failed' && msg.sendProblem && (
                                                        <div role="alert" style={{ textAlign: 'right', padding: '4px 12px', color: C.text, fontSize: 13 }}>
                                                            {msg.sendProblem} See Unconfirmed Messages In Your Inbox.
                                                        </div>
                                                    )}
                                                    {isOwn && msg.status === 'failed' && !msg.sendProblem && msg.request_id && (
                                                        <button type="button" aria-label="Retry Message" onClick={() => handleRetryMessage(msg)}
                                                            style={{ display: 'block', margin: '0 8px 8px auto', border: 0, background: 'none', color: C.blue, cursor: 'pointer' }}>
                                                            Retry Message
                                                        </button>
                                                    )}
                                                    </div>
                                                </Fragment>
                                            );
                                        })
                                        ); })()}
                                        </div>
                                    )}
                                    {/* Typing indicator */}
                                    {otherTyping && <TypingIndicator key="other-typing" name={otherUser?.display_name || otherUser?.username} theme={C} />}
                                    {hasNewerMessages && <button key="load-newer-btn" type="button" disabled={loadingNewerMessages} onClick={loadNewerMessages}
                                        style={{ ...continuityButtonStyle, display: 'block', margin: '12px auto' }}>
                                        <span key={loadingNewerMessages ? 'loading-newer' : 'load-newer'}>
                                            {loadingNewerMessages ? 'Loading Newer Messages...' : 'Load Newer Messages'}
                                        </span>
                                    </button>}
                                    <div key="messages-end-anchor" ref={messagesEndRef} />
                                </div>

                                {unreadArrivalBelowId && (
                                    <button
                                        key="new-alert-below-pill"
                                        type="button"
                                        data-testid="new-alert-below-pill"
                                        onClick={() => {
                                            const targetId = unreadArrivalBelowId;
                                            setUnreadArrivalBelowId(null);
                                            const container = messagesContainerRef.current;
                                            const row = container && targetId ? container.querySelector(`[data-message-id="${targetId}"]`) : null;
                                            if (container && row) {
                                                container.scrollTop += row.getBoundingClientRect().top - container.getBoundingClientRect().top - 8;
                                                setHighlightedMessageId(targetId);
                                            } else if (hasNewerMessages) {
                                                void loadMessages(activeConversation.id, { latest: true });
                                            } else {
                                                messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
                                            }
                                        }}
                                        style={{
                                            position: 'absolute',
                                            bottom: (isOfficialBroadcaster ? 64 : 84) + keyboardOffsetPx,
                                            left: '50%',
                                            transform: 'translateX(-50%)',
                                            minHeight: 38,
                                            padding: '8px 16px',
                                            borderRadius: 999,
                                            background: C.blue,
                                            color: '#fff',
                                            border: 'none',
                                            boxShadow: '0 4px 16px rgba(0,0,0,0.28)',
                                            fontSize: 13,
                                            fontWeight: 700,
                                            cursor: 'pointer',
                                            zIndex: 25,
                                            whiteSpace: 'nowrap',
                                            fontFamily: 'inherit',
                                        }}
                                    >
                                        <span>{isOfficialBroadcaster ? 'New Alert Below' : 'New Message Below'}</span>
                                    </button>
                                )}

                                {/* Phase 3: Scroll-to-bottom FAB */}
                                {showScrollDown && !unreadArrivalBelowId && (
                                    <button
                                        onClick={() => { stickToBottomRef.current = true; if (hasNewerMessages) void loadMessages(activeConversation.id, { latest: true }); else messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' }); }}
                                        style={{
                                            position: 'absolute',
                                            bottom: 80 + keyboardOffsetPx,
                                            right: 20,
                                            width: 40,
                                            height: 40,
                                            borderRadius: '50%',
                                            background: C.card,
                                            border: `1px solid ${C.border}`,
                                            boxShadow: '0 2px 12px rgba(0,0,0,0.15)',
                                            cursor: 'pointer',
                                            display: 'flex',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            zIndex: 20,
                                            transition: 'transform 0.2s, box-shadow 0.2s',
                                        }}
                                        onMouseEnter={e => { e.currentTarget.style.transform = 'scale(1.1)'; e.currentTarget.style.boxShadow = '0 4px 16px rgba(0,0,0,0.25)'; }}
                                        onMouseLeave={e => { e.currentTarget.style.transform = 'scale(1)'; e.currentTarget.style.boxShadow = '0 2px 12px rgba(0,0,0,0.15)'; }}
                                        aria-label="Scroll to bottom"
                                    >
                                        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke={C.blue} strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                                            <polyline points="6 9 12 15 18 9" />
                                        </svg>
                                    </button>
                                )}

                                {/* Identity Banner - shows when messaging as Club Page */}
                                {isClubMode && clubPage && hasClubPage && (
                                    <div style={{
                                        display: 'flex', alignItems: 'center', gap: 8,
                                        padding: '6px 16px',
                                        background: '#E7F3FF',
                                        borderTop: `1px solid ${C.border}`,
                                        fontSize: 13, color: '#1877F2'
                                    }}>
                                        <div style={{
                                            width: 20, height: 20, borderRadius: '50%', flexShrink: 0,
                                            background: clubPage.avatar_url ? `url(${clubPage.avatar_url}) center/cover` : '#1877F2',
                                            display: 'flex', alignItems: 'center', justifyContent: 'center',
                                            color: 'white', fontSize: 9, fontWeight: 700
                                        }}>
                                            {!clubPage.avatar_url && <span>{clubPage.name?.[0] || 'C'}</span>}
                                        </div>
                                        <span style={{ fontWeight: 600 }}>{`Messaging As ${clubPage.name}`}</span>
                                    </div>
                                )}
                                {isMobile && isSupportThread(currentThread) && !isClubMode && !blockedUserIds.includes(SUPPORT_ID) &&
                                    <div key={`support-actions:${user.id}`} style={{ maxHeight: '36dvh', overflowY: 'auto', flexShrink: 0 }}>
                                        <ArenaSupport actorId={user.id} messageId={messages.slice().reverse().find(m => arenaRewards?.message_ids?.includes(m.id))?.id} />
                                    </div>}
                                {/* Message Input */}
                                {/* Reply banner — shows when replying to a message */}
                                {replyToMessage && (
                                    <div style={{
                                        display: 'flex', alignItems: 'center', gap: 8,
                                        padding: '8px 16px', background: isDarkMode ? '#1a3a5c' : '#E7F3FF',
                                        borderTop: `1px solid ${C.border}`,
                                        borderLeft: `3px solid ${C.blue}`,
                                    }}>
                                        <div style={{ flex: 1, overflow: 'hidden' }}>
                                            <div style={{ fontSize: 11, color: C.blue, fontWeight: 600 }}><span>{`Replying To ${replyToMessage.profiles?.username || 'Message'}`}</span></div>
                                            <div style={{
                                                fontSize: 13, color: C.textSec,
                                                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
                                            }}>
                                                {formatReplyQuote(replyToMessage.content || replyToMessage.text || '', 80)}
                                            </div>
                                        </div>
                                        <button onClick={clearReply} style={{ background: 'none', border: 'none', cursor: 'pointer', color: C.textSec, fontSize: 18 }}>×</button>
                                    </div>
                                )}
                                {/* Edit bar — shows when editing a message */}
                                {editingMessage && (
                                    <div style={{
                                        display: 'flex', alignItems: 'center', gap: 8,
                                        padding: '8px 16px', background: isDarkMode ? '#1a3a5c' : '#E7F3FF',
                                        borderTop: `1px solid ${C.border}`,
                                    }}>
                                        <div style={{ flex: 1 }}>
                                            <div style={{ fontSize: 11, color: C.blue, fontWeight: 600 }}>Editing Message</div>
                                            <input
                                                type="text" value={editText}
                                                onChange={e => setEditText(e.target.value)}
                                                onKeyDown={e => { if (e.key === 'Enter') handleEditSave(); if (e.key === 'Escape') handleEditCancel(); }}
                                                style={{
                                                    width: '100%', border: 'none', background: 'transparent',
                                                    fontSize: 14, outline: 'none', color: C.inputText, caretColor: C.inputText,
                                                }}
                                                autoFocus
                                            />
                                        </div>
                                        <button onClick={handleEditCancel} style={{ background: 'none', border: 'none', cursor: 'pointer', color: C.textSec, fontSize: 18 }}>×</button>
                                        <button onClick={handleEditSave} style={{ background: C.blue, border: 'none', borderRadius: 20, color: 'white', padding: '6px 12px', cursor: 'pointer', fontSize: 13 }}>Save</button>
                                    </div>
                                )}

                                <ContinuityStatus controller={continuity} conversationId={activeConversation.isJarvis ? null : activeConversation.id} theme={C}
                                    onUsePosition={position => loadMessages(activeConversation.id, position.messageId ? { anchorMessageId: position.messageId, offset: position.offset } : { latest: true })} />
                                {isOfficialBroadcaster ? (
                                    <div key="official-readonly-footer" data-testid="official-readonly-footer" style={{
                                        display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
                                        padding: '8px 14px', borderTop: `1px solid ${C.border}`, background: C.card,
                                        fontSize: 12, color: C.textSec, flexShrink: 0,
                                    }}>
                                        <span>Automated System Notifications · Replies Disabled</span>
                                        {!blockedUserIds.includes(SMARTER_POKER_SUPPORT_ID) && (
                                            <button
                                                type="button"
                                                data-testid="official-message-support"
                                                onClick={() => {
                                                    if (supportThread) void handleSelectConversation(supportThread);
                                                    else void handleStartConversation({ id: SMARTER_POKER_SUPPORT_ID, username: 'support', display_name: 'Smarter.Poker Support', avatar_url: null });
                                                }}
                                                style={{
                                                    minHeight: 36, padding: '6px 12px', borderRadius: 8,
                                                    border: `1px solid ${C.blue}`, background: 'transparent',
                                                    color: C.blue, fontSize: 12, fontWeight: 700,
                                                    cursor: 'pointer', whiteSpace: 'nowrap', flexShrink: 0, fontFamily: 'inherit',
                                                }}
                                            >Message Support</button>
                                        )}
                                    </div>
                                ) : (
                                    <MessageInput key={`${user.id}:${activeConversation.id}`} onSend={handleSendMessage} onTyping={broadcastTyping} onMediaUpload={handleMediaUpload} onGifSend={handleGifSend} onVoiceSend={handleVoiceSend} stagedFile={stagedMediaFile} onStagedFileConsumed={() => setStagedMediaFile(null)} autoFocus={composeFocus} value={activeConversation.isJarvis ? undefined : continuity.state(activeConversation.id).draft.text}
                                        onDraftChange={activeConversation.isJarvis ? undefined : updateMessageDraft}
                                        suggestion={linkSuggestion && activeConversation.otherUser?.id === linkSuggestion.recipientId ? linkSuggestion.text : ''} theme={C} />
                                )}

                                {showUserInfo && !activeConversation.isJarvis && (() => {
                                    const sharedMedia = extractSharedThreadMedia(messages);
                                    return (
                                        <aside
                                            aria-label="Conversation Info"
                                            data-testid="conversation-info-drawer"
                                            style={{
                                                position: 'absolute',
                                                top: 0,
                                                right: 0,
                                                bottom: 0,
                                                width: isMobile ? '100%' : 320,
                                                maxWidth: '100%',
                                                background: C.card,
                                                borderLeft: isMobile ? 'none' : `1px solid ${C.border}`,
                                                boxShadow: '-4px 0 20px rgba(0,0,0,0.14)',
                                                zIndex: 90,
                                                display: 'flex',
                                                flexDirection: 'column',
                                            }}
                                        >
                                            <div style={{
                                                display: 'flex',
                                                alignItems: 'center',
                                                justifyContent: 'space-between',
                                                padding: '12px 16px',
                                                borderBottom: `1px solid ${C.border}`,
                                            }}>
                                                <strong style={{ fontSize: 15, color: C.text }}>Conversation Info</strong>
                                                <button
                                                    type="button"
                                                    aria-label="Close Conversation Info"
                                                    onClick={() => setShowUserInfo(false)}
                                                    style={{
                                                        width: 44, height: 44, minWidth: 44, minHeight: 44, borderRadius: '50%', border: 'none',
                                                        background: C.bg, color: C.text, cursor: 'pointer', fontSize: 20,
                                                        display: 'flex', alignItems: 'center', justifyContent: 'center',
                                                    }}
                                                >×</button>
                                            </div>
                                            <div style={{ flex: 1, overflowY: 'auto', padding: 16 }}>
                                                <div style={{ textAlign: 'center', marginBottom: 20 }}>
                                                    <Avatar src={otherUser?.avatar_url} name={activeTitle} size={64} online={!activeConversation.is_group && isActiveOtherOnline} theme={C} />
                                                    <div style={{ marginTop: 10, fontWeight: 700, fontSize: 16, color: C.text }} data-user-content><AccountLabel conversation={currentThread} account={account} /></div>
                                                    {!activeConversation.isAccounting && !activeConversation.is_group && otherUser?.username && (
                                                        <Link
                                                            href={`/hub/user/${encodeURIComponent(otherUser.username)}`}
                                                            style={{
                                                                display: 'inline-block',
                                                                marginTop: 10,
                                                                padding: '7px 14px',
                                                                borderRadius: 18,
                                                                background: C.bg,
                                                                color: C.blue,
                                                                textDecoration: 'none',
                                                                fontSize: 13,
                                                                fontWeight: 600,
                                                            }}
                                                        >View Profile</Link>
                                                    )}
                                                </div>
                                                <div style={{
                                                    fontSize: 12,
                                                    fontWeight: 700,
                                                    textTransform: 'uppercase',
                                                    letterSpacing: '0.04em',
                                                    color: C.textSec,
                                                    marginBottom: 10,
                                                }}>
                                                    <span>{`Shared Media (${sharedMedia.length})`}</span>
                                                </div>
                                                {sharedMedia.length === 0 ? (
                                                    <div key="shared-media-empty" style={{
                                                        padding: '24px 12px',
                                                        textAlign: 'center',
                                                        fontSize: 13,
                                                        color: C.textSec,
                                                        background: C.bg,
                                                        borderRadius: 10,
                                                    }}>
                                                        <span>No Shared Photos Or Videos Yet</span>
                                                    </div>
                                                ) : (
                                                    <div key="shared-media-grid" style={{
                                                        display: 'grid',
                                                        gridTemplateColumns: 'repeat(3, minmax(0, 1fr))',
                                                        gap: 6,
                                                    }}>
                                                        {sharedMedia.map((item) => (
                                                            item.kind === 'video' ? (
                                                                <button
                                                                    key={item.id}
                                                                    type="button"
                                                                    aria-label="Play Shared Video"
                                                                    onClick={() => setGalleryViewerItem({ url: item.url, kind: 'video', label: 'Shared Video' })}
                                                                    style={{
                                                                        position: 'relative',
                                                                        aspectRatio: '1 / 1',
                                                                        padding: 0,
                                                                        borderRadius: 8,
                                                                        overflow: 'hidden',
                                                                        border: `1px solid ${C.border}`,
                                                                        background: '#000',
                                                                        cursor: 'pointer',
                                                                        display: 'block',
                                                                    }}
                                                                >
                                                                    <SignedAttachmentVideo
                                                                        url={item.url}
                                                                        transform={src => videoPreviewUrl(src) || src}
                                                                        muted
                                                                        playsInline
                                                                        preload="metadata"
                                                                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', pointerEvents: 'none' }}
                                                                    />
                                                                    <span aria-hidden="true" style={{
                                                                        position: 'absolute',
                                                                        right: 6,
                                                                        bottom: 6,
                                                                        background: 'rgba(0,0,0,0.72)',
                                                                        color: '#fff',
                                                                        borderRadius: 999,
                                                                        padding: '2px 6px',
                                                                        fontSize: 10,
                                                                        fontWeight: 700,
                                                                    }}>▶</span>
                                                                </button>
                                                            ) : (
                                                                <button
                                                                    key={item.id}
                                                                    type="button"
                                                                    aria-label={item.kind === 'gif' ? 'View Shared GIF' : 'View Shared Photo'}
                                                                    onClick={() => setGalleryViewerItem({ url: item.url, kind: item.kind, label: item.kind === 'gif' ? 'Shared GIF' : 'Shared Photo' })}
                                                                    style={{
                                                                        aspectRatio: '1 / 1',
                                                                        padding: 0,
                                                                        borderRadius: 8,
                                                                        overflow: 'hidden',
                                                                        border: `1px solid ${C.border}`,
                                                                        background: C.bg,
                                                                        cursor: 'zoom-in',
                                                                        display: 'block',
                                                                    }}
                                                                >
                                                                    <SignedAttachmentImage
                                                                        url={item.url}
                                                                        transform={src => mediaThumbnailUrl(src, { kind: item.kind, width: 320, quality: 72 }) || src}
                                                                        alt={item.caption || (item.kind === 'gif' ? 'Shared GIF' : 'Shared Photo')}
                                                                        loading="lazy"
                                                                        decoding="async"
                                                                        style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                                                                    />
                                                                </button>
                                                            )
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        </aside>
                                    );
                                })()}
                                {galleryViewerItem && (
                                    <SignedMediaViewer
                                        url={galleryViewerItem.url}
                                        kind={galleryViewerItem.kind}
                                        label={galleryViewerItem.label}
                                        onClose={() => setGalleryViewerItem(null)}
                                    />
                                )}
                            </Fragment>
                        ) : (
                            /* No conversation selected */
                            <div key="no-conversation" style={{
                                flex: 1,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                flexDirection: 'column',
                                color: C.textSec,
                            }}>
                                <div style={{ fontSize: 80, marginBottom: 16 }}></div>
                                <h2 style={{ margin: 0, color: C.text, fontWeight: 600 }}><span>Select A Conversation</span></h2>
                                <p style={{ marginTop: 8, color: C.textSec }}><span>Choose From Your Existing Chats Or Search For Someone New</span></p>
                            </div>
                        )}
                </main >

                {/* Jarvis is now integrated as a conversation in the list */}
            </div >
        </Fragment>
    );
}

export default function MessengerPageWithBoundary() {
    return (
        <HubErrorBoundary name="Messenger">
            <MessengerPage />
        </HubErrorBoundary>
    );
}
