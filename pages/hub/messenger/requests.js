/**
 * Message Requests Page
 * ═══════════════════════════════════════════════════════════════════════════
 * Manage incoming message requests from non-friends (Facebook-style).
 * Uses social_conversations table with is_request=true flag.
 * ═══════════════════════════════════════════════════════════════════════════
 */

import { MESSENGER_PROFILE_COLUMNS, withMessengerDisplayName } from '../../../src/lib/messengerDisplayName.mjs';
import { messengerPreviewText } from '../../../src/lib/messengerPreview.mjs';
import { listUserConversationIds, selectInBatches } from '../../../src/lib/inBatches.mjs';
import { createRefreshGate, documentIsHidden } from '../../../src/lib/messenger/refreshGate.mjs';
import { resolveAvatarDisplay, handleAvatarImageError } from '../../../src/lib/resolveAvatarDisplay';
import SEOHead from '../../../src/components/seo/SEOHead';
import { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/router';
import { supabase } from '../../../src/lib/supabase';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import PageTransition from '../../../src/components/transitions/PageTransition';
import { getAuthUser, authedFetch } from '../../../src/lib/authUtils';

export default function MessageRequests() {
    const [user, setUser] = useState(null);
    const [requests, setRequests] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [actionError, setActionError] = useState('');
    const [processing, setProcessing] = useState(null);
    const router = useRouter();
    const loadRequestsRef = useRef(null);
    const gateRef = useRef(null);
    if (!gateRef.current) {
        gateRef.current = createRefreshGate(() => loadRequestsRef.current?.(), { isHidden: documentIsHidden });
    }

    useEffect(() => {
        loadRequests();
    }, []);

    // Realtime subscription — live updates (gated while hidden & filtered to request threads)
    useEffect(() => {
        if (!user?.id) return;
        const onRequestDelta = () => {
            if (document.visibilityState === 'hidden') {
                gateRef.current.request(true);
                return;
            }
            gateRef.current.request();
        };
        const onRequestConversationDelta = (payload) => {
            if (
                (payload?.eventType === 'UPDATE' && payload.new?.is_request !== true && payload.old?.is_request !== true) ||
                (payload?.eventType === 'INSERT' && payload.new?.is_request === false)
            ) {
                return;
            }
            onRequestDelta();
        };
        const _ch = supabase
            .channel(`msg-req:${user.id}`)
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'social_conversation_participants',
                    filter: `user_id=eq.${user.id}`,
                },
                onRequestDelta
            )
            .on(
                'postgres_changes',
                {
                    event: '*',
                    schema: 'public',
                    table: 'social_conversations',
                    filter: 'is_request=eq.true',
                },
                onRequestConversationDelta
            )
            .subscribe();
        let wasHidden = documentIsHidden();
        const onVisibility = () => {
            if (document.visibilityState === 'hidden') {
                wasHidden = true;
                return;
            }
            if (document.visibilityState === 'visible' && wasHidden) {
                wasHidden = false;
                gateRef.current.wake(false);
            }
        };
        document.addEventListener('visibilitychange', onVisibility);
        return () => {
            document.removeEventListener('visibilitychange', onVisibility);
            supabase.removeChannel(_ch);
        };
    }, [user?.id]);

    const loadRequests = async () => {
        setLoadError('');
        try {
            const authUser = getAuthUser();
            setUser(authUser);

            if (!authUser) {
                setLoading(false);
                return;
            }

            // Step 1: Get all conversations the user is a participant in.
            // Every one, in pages: a 200-row cap over unordered rows hid any
            // request outside an arbitrary 200 threads in a large inbox.
            const { data: convIds, error: participationError } = await listUserConversationIds(supabase, authUser.id);
            if (participationError) {
                console.warn('Error fetching conversations:', participationError);
                setLoadError('Could Not Load Message Requests. Please Try Again.');
                setRequests([]);
                setLoading(false);
                return;
            }

            if (!convIds || convIds.length === 0) {
                setRequests([]);
                setLoading(false);
                return;
            }

            // Step 2: Get conversations that are message requests (not sent by this user),
            // in batches that fit the URL limit, newest first across all batches.
            const { data: requestRows, error } = await selectInBatches(convIds, batch => supabase
                .from('social_conversations')
                .select('id, created_at, last_message_preview, last_message_at, is_request, request_sender_id')
                .in('id', batch)
                .eq('is_request', true)
                .neq('request_sender_id', authUser.id));
            const requestConvs = (requestRows || []).sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));

            if (error) {
                console.warn('Error fetching requests:', error);
                setLoadError('Could Not Load Message Requests. Please Try Again.');
                setRequests([]);
                setLoading(false);
                return;
            }

            if (!requestConvs || requestConvs.length === 0) {
                setRequests([]);
                setLoading(false);
                return;
            }

            // Step 3: Get the sender profiles for each request
            const senderIds = [...new Set(requestConvs.map(c => c.request_sender_id).filter(Boolean))];
            let profilesMap = {};
            if (senderIds.length > 0) {
                const { data: profiles } = await selectInBatches(senderIds, batch => supabase
                    .from('profiles')
                    .select(MESSENGER_PROFILE_COLUMNS)
                    .in('id', batch));
                (profiles || []).forEach(p => { const named = withMessengerDisplayName(p); if (named) profilesMap[p.id] = named; });
            }

            // Step 4: Enrich requests with sender profiles
            // A request from an account that no longer exists has no sender to
            // show, accept or block; it is never rendered as "Unknown".
            const enrichedRequests = requestConvs.map(conv => ({
                ...conv,
                sender: profilesMap[conv.request_sender_id] || null,
            })).filter(conv => conv.sender);

            setRequests(enrichedRequests);
            setLoading(false);
        } catch (error) {
            console.warn('Error loading requests:', error);
            setLoadError('Could Not Load Message Requests. Please Try Again.');
            setLoading(false);
        }
    };
    loadRequestsRef.current = loadRequests;

    const handleAccept = async (requestId) => {
        if (!user) return;
        setActionError('');
        setProcessing(requestId);

        // EAGER STATE SYNCHRONIZATION: Remove from list immediately (BFCache-safe)
        const prevRequests = requests;
        setRequests(prev => prev.filter(r => r.id !== requestId));

        // Route through API (service role) — no UPDATE RLS policy on social_conversations
        try {
            const resp = await authedFetch('/api/messenger/request-action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ requestId, action: 'accept' }),
            });
            const result = await resp.json().catch(() => ({}));
            if (!resp.ok || !result.success) {
                setRequests(prevRequests);
                setActionError('Failed To Accept Request. Please Try Again.');
            }
        } catch (e) {
            setRequests(prevRequests);
            setActionError('Failed To Accept Request. Please Try Again.');
            console.warn('Error accepting request:', e);
        } finally {
            setProcessing(null);
        }
    };

    const handleAcceptAndOpen = async (requestId) => {
        if (!user) return;
        setActionError('');
        setProcessing(requestId);

        try {
            const resp = await authedFetch('/api/messenger/request-action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ requestId, action: 'accept' }),
            });
            const result = await resp.json().catch(() => ({}));

            if (!resp.ok || !result.success) {
                setActionError('Failed To Accept Request. Please Try Again.');
                return;
            }

            // Navigate to messenger — the conversation will now appear in the inbox
            router.push('/hub/messenger');
        } catch (e) {
            setActionError('Failed To Accept Request. Please Try Again.');
            console.warn('Error accepting request:', e);
        } finally {
            setProcessing(null);
        }
    };

    const handleDecline = async (requestId) => {
        if (!user) return;
        setActionError('');
        setProcessing(requestId);

        // EAGER STATE SYNCHRONIZATION: Remove from list immediately (BFCache-safe)
        const prevRequests = requests;
        setRequests(prev => prev.filter(r => r.id !== requestId));

        try {
            const resp = await authedFetch('/api/messenger/request-action', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ requestId, action: 'decline' }),
            });
            const result = await resp.json().catch(() => ({}));

            if (!resp.ok || !result.success) {
                setRequests(prevRequests);
                setActionError('Failed To Decline Request. Please Try Again.');
            }
        } catch (e) {
            setRequests(prevRequests);
            setActionError('Failed To Decline Request. Please Try Again.');
            console.warn('Error declining request:', e);
        } finally {
            setProcessing(null);
        }
    };

    const timeAgo = (dateStr) => {
        if (!dateStr) return '';
        const seconds = Math.floor((Date.now() - new Date(dateStr).getTime()) / 1000);
        if (seconds < 60) return 'Just now';
        if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
        if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
        return `${Math.floor(seconds / 86400)}d ago`;
    };

    return (
        <PageTransition>
            <SEOHead
                title="Message Requests"
                description="View Pending Message Requests."
                canonical="/hub/messenger/requests"
                noindex={true}
            />

            <div style={styles.container}>
                <UniversalHeader pageDepth={2} />

                <div style={styles.content}>
                    {/* Back to Messenger */}
                    <Link href="/hub/messenger" style={{
                        display: 'inline-flex', alignItems: 'center', gap: 6,
                        color: '#0084FF', textDecoration: 'none', fontSize: 14,
                        fontWeight: 500, marginBottom: 16,
                    }}>
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                            <path d="M15 18l-6-6 6-6" />
                        </svg>
                        Back To Messenger
                    </Link>

                    <div style={styles.header}>
                        <h1 style={styles.title}>Message Requests</h1>
                        {requests.length > 0 && (
                            <span style={styles.badge}>{requests.length}</span>
                        )}
                    </div>

                    <p style={styles.description}>
                        Messages From People You're Not Friends With Appear Here.
                        Accept To Start Chatting Or Decline To Remove.
                    </p>

                    {actionError && (
                        <div role="alert" style={{
                            display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12,
                            padding: '12px 16px', marginBottom: 20, borderRadius: 10,
                            background: 'rgba(255, 71, 87, 0.14)', border: '1px solid rgba(255, 71, 87, 0.35)',
                            color: '#ff8a95', fontSize: 14,
                        }}>
                            <span>{actionError}</span>
                            <button
                                type="button"
                                onClick={() => setActionError('')}
                                style={{
                                    background: 'transparent', border: '1px solid rgba(255, 138, 149, 0.4)',
                                    borderRadius: 6, color: '#ff8a95', padding: '4px 10px', fontSize: 12,
                                    fontWeight: 600, cursor: 'pointer',
                                }}
                            >
                                Dismiss
                            </button>
                        </div>
                    )}

                    {loading ? (
                        <div key="requests-loading" style={styles.loadingContainer}>
                            <div style={styles.spinner}>
                                <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#0084FF" strokeWidth="2">
                                    <path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/>
                                </svg>
                            </div>
                            <p style={styles.loadingText}>Loading Requests...</p>
                        </div>
                    ) : !user ? (
                        // Sign-in prompt BEFORE the zero-state - see blocked.js.
                        <div key="requests-signed-out" style={styles.emptyState}>
                            <h2 style={styles.emptyTitle}>Sign In Required</h2>
                            <p style={styles.emptyText}>
                                Sign In To See Who Has Messaged You.
                            </p>
                            <Link href="/auth/login" style={styles.inboxLink}>
                                Sign In
                            </Link>
                        </div>
                    ) : loadError ? (
                        <div key="requests-error" role="alert" style={styles.emptyState}>
                            <h2 style={styles.emptyTitle}>Unable To Load Requests</h2>
                            <p style={styles.emptyText}>{loadError}</p>
                            <button
                                type="button"
                                onClick={() => { setLoading(true); loadRequests(); }}
                                style={{
                                    padding: '10px 24px', borderRadius: 24, border: 'none',
                                    background: '#0084FF', color: '#FFFFFF', fontWeight: 600,
                                    cursor: 'pointer', fontSize: 14,
                                }}
                            >
                                Try Again
                            </button>
                        </div>
                    ) : requests.length === 0 ? (
                        <div key="requests-empty" style={styles.emptyState}>
                            <div style={{
                                width: 80, height: 80, borderRadius: '50%',
                                background: 'rgba(0, 132, 255, 0.1)',
                                display: 'flex', alignItems: 'center', justifyContent: 'center',
                                margin: '0 auto 20px',
                            }}>
                                <svg width="36" height="36" viewBox="0 0 24 24" fill="none" stroke="#0084FF" strokeWidth="1.5">
                                    <path d="M20 4H4c-1.1 0-2 .9-2 2v12c0 1.1.9 2 2 2h16c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm0 4l-8 5-8-5V6l8 5 8-5v2z"/>
                                </svg>
                            </div>
                            <h2 style={styles.emptyTitle}>No Message Requests</h2>
                            <p style={styles.emptyText}>
                                When Someone Who Isn't Your Friend Sends You A Message,
                                It Will Appear Here For You To Review.
                            </p>
                            <Link href="/hub/messenger" style={styles.inboxLink}>
                                Go To Inbox
                            </Link>
                        </div>
                    ) : (
                        <div key="requests-list" style={styles.requestsList}>
                            {requests.map(request => (
                                <div key={request.id} style={styles.requestCard}>
                                    <div style={styles.requestHeader}>
                                        <img
                                            src={resolveAvatarDisplay(request.sender?.avatar_url, request.sender?.username || 'Player')}
                                            alt={request.sender?.username || 'Player'}
                                            style={styles.avatar}
                                            loading="lazy"
                                            onError={handleAvatarImageError}
                                        />
                                        <div style={styles.senderInfo}>
                                            {request.sender?.username ? (
                                                <Link
                                                    href={`/hub/user/${encodeURIComponent(request.sender.username)}`}
                                                    style={{ ...styles.senderName, textDecoration: 'none', color: 'inherit' }}
                                                >
                                                    {request.sender?.display_name || request.sender.username}
                                                </Link>
                                            ) : (
                                                <span style={styles.senderName}>
                                                    {request.sender?.display_name || 'Member'}
                                                </span>
                                            )}
                                            {request.sender?.username && (
                                                <div style={{ fontSize: 12, color: '#6b7280', marginTop: 1 }}>
                                                    @{request.sender.username}
                                                </div>
                                            )}
                                            <div style={styles.timestamp}>
                                                {timeAgo(request.created_at)}
                                            </div>
                                        </div>
                                    </div>

                                    {request.last_message_preview && (
                                        <div style={styles.messagePreview}>
                                            "{messengerPreviewText(request.last_message_preview, 100)}"
                                        </div>
                                    )}

                                    <div style={styles.actions}>
                                        <button
                                            onClick={() => handleDecline(request.id)}
                                            disabled={processing === request.id}
                                            style={{
                                                ...styles.declineButton,
                                                opacity: processing === request.id ? 0.5 : 1
                                            }}
                                        >
                                            Decline
                                        </button>
                                        <button
                                            onClick={() => handleAcceptAndOpen(request.id)}
                                            disabled={processing === request.id}
                                            style={{
                                                ...styles.acceptButton,
                                                opacity: processing === request.id ? 0.5 : 1
                                            }}
                                        >
                                            {processing === request.id ? 'Processing...' : 'Accept'}
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </PageTransition>
    );
}

const styles = {
    container: { minHeight: '100vh', width: '100%', maxWidth: '100vw', overflowX: 'hidden', boxSizing: 'border-box', background: '#0a0a0a', color: '#FFFFFF' },
    content: { maxWidth: '700px', margin: '0 auto', padding: '80px 24px 40px' },
    header: { display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px' },
    title: { fontSize: '28px', fontWeight: 700, margin: 0 },
    badge: {
        background: '#0084FF',
        color: '#fff',
        padding: '4px 10px',
        borderRadius: '20px',
        fontSize: '14px',
        fontWeight: 700
    },
    description: { color: '#9ca3af', marginBottom: '32px', lineHeight: 1.6, fontSize: 14 },
    emptyState: { textAlign: 'center', padding: '60px 24px' },
    emptyTitle: { fontSize: '22px', fontWeight: 600, marginBottom: '8px' },
    emptyText: { color: '#9ca3af', marginBottom: '24px', maxWidth: '400px', margin: '0 auto 24px', lineHeight: 1.5 },
    inboxLink: {
        display: 'inline-flex', alignItems: 'center', gap: 6,
        color: '#0084FF', textDecoration: 'none', fontWeight: 600,
        padding: '10px 24px', borderRadius: 24,
        border: '1px solid rgba(0, 132, 255, 0.3)',
        transition: 'all 0.2s',
    },
    loadingContainer: { textAlign: 'center', padding: '80px 24px' },
    spinner: { animation: 'pulse 1.5s ease-in-out infinite' },
    loadingText: { marginTop: '16px', color: '#9ca3af' },
    requestsList: { display: 'grid', gap: '16px' },
    requestCard: {
        background: 'rgba(255, 255, 255, 0.03)',
        border: '1px solid rgba(255, 255, 255, 0.1)',
        borderRadius: '16px',
        padding: '20px',
        transition: 'border-color 0.2s',
    },
    requestHeader: { display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px' },
    avatar: { width: '48px', height: '48px', borderRadius: '50%', objectFit: 'cover' },
    senderInfo: { flex: 1 },
    senderName: { fontSize: '16px', fontWeight: 600, marginBottom: '2px' },
    timestamp: { fontSize: '13px', color: '#9ca3af' },
    messagePreview: {
        padding: '12px 16px',
        background: 'rgba(255, 255, 255, 0.05)',
        borderRadius: '8px',
        fontSize: '14px',
        color: '#d1d5db',
        fontStyle: 'italic',
        marginBottom: '16px',
        lineHeight: 1.5
    },
    actions: { display: 'flex', gap: '12px' },
    declineButton: {
        flex: 1,
        padding: '12px',
        background: 'rgba(255, 255, 255, 0.05)',
        border: '1px solid rgba(255, 255, 255, 0.15)',
        borderRadius: '8px',
        color: '#fff',
        fontSize: '14px',
        fontWeight: 600,
        cursor: 'pointer',
        transition: 'all 0.2s'
    },
    acceptButton: {
        flex: 1,
        padding: '12px',
        background: 'linear-gradient(135deg, #0084FF, #0066CC)',
        border: 'none',
        borderRadius: '8px',
        color: '#fff',
        fontSize: '14px',
        fontWeight: 600,
        cursor: 'pointer',
        transition: 'all 0.2s'
    }
};
