/**
 * Blocked Users Page
 * ═══════════════════════════════════════════════════════════════════════════
 * Manage blocked users across Messenger and Friends
 * ═══════════════════════════════════════════════════════════════════════════
 */

import SEOHead from '../../../src/components/seo/SEOHead';
import { useState, useEffect } from 'react';
import UniversalHeader from '../../../src/components/ui/UniversalHeader';
import PageTransition from '../../../src/components/transitions/PageTransition';
import Link from 'next/link';
import { getAuthUser, authedFetch } from '../../../src/lib/authUtils';

export default function BlockedUsers() {
    const [user, setUser] = useState(null);
    const [blockedUsers, setBlockedUsers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [loadError, setLoadError] = useState('');
    const [actionError, setActionError] = useState('');
    const [unblocking, setUnblocking] = useState(null);

    useEffect(() => {
        loadBlockedUsers();
    }, []);

    const loadBlockedUsers = async () => {
        setLoading(true);
        setLoadError('');
        try {
            const authUser = getAuthUser();
            setUser(authUser);

            if (!authUser) {
                setLoading(false);
                return;
            }

            const resp = await authedFetch('/api/messenger/block-user', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'list' }),
            });
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok || !data.success) {
                setLoadError('Could Not Load Blocked Users. Please Try Again.');
                setLoading(false);
                return;
            }

            const list = Array.isArray(data.blockedUsers)
                ? data.blockedUsers
                : (Array.isArray(data.blocked) ? data.blocked.map((id) => ({ blocked_id: id, created_at: null, blocked: null })) : []);
            setBlockedUsers(list);
            setLoading(false);
        } catch (error) {
            console.warn('Error loading blocked users:', error);
            setLoadError('Could Not Load Blocked Users. Please Try Again.');
            setLoading(false);
        }
    };

    const handleUnblock = async (blockedId) => {
        if (!user || !blockedId) return;

        setActionError('');
        setUnblocking(blockedId);

        // EAGER STATE SYNCHRONIZATION: Remove from list immediately (BFCache-safe)
        const prevBlockedUsers = blockedUsers;
        setBlockedUsers(prev => prev.filter(b => b.blocked_id !== blockedId));

        try {
            const resp = await authedFetch('/api/messenger/block-user', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ action: 'unblock', targetUserId: blockedId }),
            });
            const data = await resp.json().catch(() => ({}));
            if (!resp.ok || !data.success) {
                setBlockedUsers(prevBlockedUsers);
                setActionError('Could Not Unblock User. Please Try Again.');
            }
        } catch (error) {
            console.warn('[BlockedUsers] Unblock error:', error?.message || error);
            setBlockedUsers(prevBlockedUsers);
            setActionError('Could Not Unblock User. Please Try Again.');
        } finally {
            setUnblocking(null);
        }
    };

    return (
        <PageTransition>
            <SEOHead
                title="Blocked Users"
                description="Manage Blocked Users In Messenger."
                canonical="/hub/messenger/blocked"
                noindex={true}
            />

            <div style={styles.container}>
                <UniversalHeader pageDepth={2} />

                <div style={styles.content}>
                    <h1 style={styles.title}>Blocked Users</h1>

                    {actionError && (
                        <div role="alert" style={styles.errorBanner}>
                            <span>{actionError}</span>
                            <button type="button" onClick={() => setActionError('')} style={styles.dismissButton}>
                                Dismiss
                            </button>
                        </div>
                    )}

                    {loading ? (
                        <div key="blocked-loading" style={styles.loadingContainer}>
                            <p style={styles.loadingText}>Loading Blocked Users...</p>
                        </div>
                    ) : !user ? (
                        // Sign-in prompt BEFORE the zero-state: signed out, this
                        // page asserted "No Blocked Users", which is a claim about
                        // an account it never looked at.
                        <div key="blocked-signed-out" style={styles.emptyState}>
                            <h2 style={styles.emptyTitle}>Sign In Required</h2>
                            <p style={styles.emptyText}>Sign In To See Who You Have Blocked.</p>
                            <Link href="/auth/login" style={{ color: '#0084FF', fontWeight: 600 }}>
                                Sign In
                            </Link>
                        </div>
                    ) : loadError ? (
                        <div key="blocked-error" role="alert" style={styles.emptyState}>
                            <h2 style={styles.emptyTitle}>Unable To Load Blocked Users</h2>
                            <p style={styles.emptyText}>{loadError}</p>
                            <button type="button" onClick={loadBlockedUsers} style={styles.retryButton}>
                                Try Again
                            </button>
                        </div>
                    ) : blockedUsers.length === 0 ? (
                        <div key="blocked-empty" style={styles.emptyState}>
                            <h2 style={styles.emptyTitle}>No Blocked Users</h2>
                            <p style={styles.emptyText}>Users You Block Will Appear Here. Blocked Users Cannot:</p>
                            <ul style={styles.infoList}>
                                <li>Send You Messages Or Friend Requests</li>
                                <li>See Your Online Status</li>
                                <li>View Your Profile Or Posts</li>
                            </ul>
                        </div>
                    ) : (
                        <div key="blocked-list" style={styles.blockedList}>
                            {blockedUsers.map(item => (
                                <div key={item.blocked_id} style={styles.userCard}>
                                    <img
                                        src={item.blocked?.avatar_url || '/default-avatar.png'}
                                        alt={item.blocked?.display_name || item.blocked?.username || 'Blocked User'}
                                        style={styles.avatar}
                                        loading="lazy" />
                                    <div style={styles.userInfo}>
                                        <div style={styles.username}>
                                            {item.blocked?.display_name || item.blocked?.username || 'Blocked User'}
                                        </div>
                                        {item.created_at && (
                                            <div style={styles.blockedDate}>
                                                Blocked {new Date(item.created_at).toLocaleDateString()}
                                            </div>
                                        )}
                                    </div>
                                    <button
                                        type="button"
                                        onClick={() => handleUnblock(item.blocked_id)}
                                        disabled={unblocking === item.blocked_id}
                                        style={{
                                            ...styles.unblockButton,
                                            opacity: unblocking === item.blocked_id ? 0.5 : 1
                                        }}
                                    >
                                        {unblocking === item.blocked_id ? 'Unblocking...' : 'Unblock'}
                                    </button>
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
    content: { maxWidth: '800px', margin: '0 auto', padding: '80px 24px 40px' },
    title: { fontSize: '32px', fontWeight: 700, marginBottom: '32px' },
    emptyState: { textAlign: 'center', padding: '80px 24px' },
    emptyIcon: { fontSize: '64px', marginBottom: '16px', opacity: 0.5 },
    emptyTitle: { fontSize: '24px', fontWeight: 600, marginBottom: '8px' },
    emptyText: { color: '#9ca3af', marginBottom: '16px' },
    infoList: { textAlign: 'left', display: 'inline-block', color: '#9ca3af', lineHeight: 1.8 },
    loadingContainer: { textAlign: 'center', padding: '80px 24px' },
    spinner: { fontSize: '48px', animation: 'pulse 1.5s ease-in-out infinite' },
    loadingText: { marginTop: '16px', color: '#9ca3af' },
    blockedList: { display: 'grid', gap: '16px' },
    userCard: {
        display: 'flex',
        alignItems: 'center',
        gap: '16px',
        padding: '16px',
        background: 'rgba(255, 255, 255, 0.05)',
        borderRadius: '12px',
        border: '1px solid rgba(255, 255, 255, 0.1)'
    },
    avatar: {
        width: '48px',
        height: '48px',
        borderRadius: '50%',
        objectFit: 'cover'
    },
    userInfo: { flex: 1 },
    username: { fontSize: '16px', fontWeight: 600, marginBottom: '4px' },
    blockedDate: { fontSize: '13px', color: '#9ca3af' },
    unblockButton: {
        padding: '8px 16px',
        background: 'rgba(255, 71, 87, 0.15)',
        border: '1px solid rgba(255, 71, 87, 0.3)',
        borderRadius: '8px',
        color: '#ff4757',
        fontSize: '14px',
        fontWeight: 600,
        cursor: 'pointer',
        transition: 'all 0.2s'
    },
    errorBanner: {
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: '12px',
        padding: '12px 16px',
        marginBottom: '20px',
        borderRadius: '10px',
        background: 'rgba(255, 71, 87, 0.14)',
        border: '1px solid rgba(255, 71, 87, 0.35)',
        color: '#ff8a95',
        fontSize: '14px',
    },
    dismissButton: {
        background: 'transparent',
        border: '1px solid rgba(255, 138, 149, 0.4)',
        borderRadius: '6px',
        color: '#ff8a95',
        padding: '4px 10px',
        fontSize: '12px',
        fontWeight: 600,
        cursor: 'pointer',
    },
    retryButton: {
        padding: '10px 20px',
        background: '#0084FF',
        border: 'none',
        borderRadius: '8px',
        color: '#FFFFFF',
        fontSize: '14px',
        fontWeight: 600,
        cursor: 'pointer',
    },
};

