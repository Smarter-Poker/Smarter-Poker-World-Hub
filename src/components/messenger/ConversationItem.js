import React, { useState, useEffect, useRef } from 'react';
import { defaultTheme } from './MessengerTheme';
import { AccountLabel } from './dock/PokerAlias';
import { dockAccount, dockAccountLabel, isOfficialBroadcastAccount, officialConversationPreview } from './dock/dockState.mjs';
import { Avatar } from './Avatar';
import { messengerPreviewText } from '../../lib/messengerPreview.mjs';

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

export function ConversationItem({ 
    conversation, 
    isActive, 
    onClick, 
    currentUserId, 
    onlineUsers, 
    isPinned,
    depositRequest,
    onPin,
    onDelete,
    onBlock,
    isBlocked,
    draftText = '',
    theme: C = defaultTheme
}) {
    const otherUser = conversation.is_group ? null : conversation.otherUser || conversation.participants?.find(p => p.id !== currentUserId);

    // A group thread has no "other user" - the union's weekly statement thread
    // is exactly this shape. Without a title fallback every group rendered as
    // "Unknown" with a blank avatar, which is how the statements looked when
    // they first landed in the inbox: present, but nameless and unopenable-
    // looking. fn_get_user_conversations returns group_name as `title`.
    // The API path exposes the name as `title`; the direct-Supabase fallback
    // path spreads the row and exposes it as `group_name`. Accept both.
    const groupTitle = conversation.title || conversation.group_name || null;
    const isGroupThread = conversation.is_group || (!otherUser && !!groupTitle);
    const displayName =
        otherUser?.display_name
        || otherUser?.username
        || otherUser?.name
        || groupTitle
        || (otherUser?.player_number ? `Player #${otherUser.player_number}` : 'Group');
    const lastMsg = conversation.last_message_preview || conversation.lastMessage;
    const defaultPreview = messengerPreviewText(lastMsg || '');
    const officialPreview = isOfficialBroadcastAccount(conversation)
        ? officialConversationPreview(lastMsg || '', defaultPreview)
        : null;
    const activeDraft = String(draftText || conversation.draftPreview || '').trim();
    const showDraft = Boolean(activeDraft && (!isActive || !lastMsg));
    const isUnread = conversation.unreadCount > 0;
    
    // Real-time online status from Supabase Presence channel
    const accountLabel = dockAccountLabel(conversation, currentUserId, displayName);
    const isOtherOnline = onlineUsers?.has?.(otherUser?.id) || false;
    
    // Conversation context menu (long-press on mobile)
    const [showConvoMenu, setShowConvoMenu] = useState(false);
    const convoLongPress = useRef(null);
    const convoTouchMoved = useRef(false);

    useEffect(() => {
        if (!showConvoMenu) return;
        const handleClickAway = () => setShowConvoMenu(false);
        const t = setTimeout(() => document.addEventListener('click', handleClickAway), 50);
        return () => { clearTimeout(t); document.removeEventListener('click', handleClickAway); };
    }, [showConvoMenu]);

    return (
        <div
            onClick={onClick}
            style={{
                display: 'flex',
                alignItems: 'center',
                gap: 12,
                padding: '10px 12px',
                cursor: 'pointer',
                background: isActive ? C.hoverBg : 'transparent',
                borderRadius: 8,
                margin: '2px 8px',
                transition: 'background 0.15s',
                position: 'relative',
            }}
            onMouseEnter={e => !isActive && (e.currentTarget.style.background = C.hoverBg)}
            onMouseLeave={e => { !isActive && (e.currentTarget.style.background = 'transparent'); }}
            onContextMenu={(e) => { e.preventDefault(); e.stopPropagation(); setShowConvoMenu(true); }}
            onTouchStart={() => {
                convoTouchMoved.current = false;
                convoLongPress.current = setTimeout(() => {
                    if (!convoTouchMoved.current) {
                        setShowConvoMenu(true);
                        if (navigator.vibrate) navigator.vibrate(25);
                    }
                }, 500);
            }}
            onTouchMove={() => { convoTouchMoved.current = true; clearTimeout(convoLongPress.current); }}
            onTouchEnd={() => clearTimeout(convoLongPress.current)}
        >
            {/* Conversation context menu */}
            {showConvoMenu && (
                <div
                    onClick={e => e.stopPropagation()}
                    style={{
                        position: 'absolute',
                        top: 0,
                        right: 8,
                        background: C.card,
                        borderRadius: 10,
                        boxShadow: '0 4px 20px rgba(0,0,0,0.2)',
                        zIndex: 50,
                        minWidth: 160,
                        overflow: 'hidden',
                    }}
                >
                    <button
                        onClick={() => { onPin?.(conversation.id); setShowConvoMenu(false); }}
                        style={{ display: 'block', width: '100%', padding: '10px 16px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', color: C.text, fontSize: 14 }}
                        onMouseEnter={e => e.currentTarget.style.background = C.hoverBg}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                    >{isPinned ? 'Unpin' : 'Pin To Top'}</button>
                    {/* Blocking had no control anywhere in this messenger, so
                        messenger_blocked was empty and the server-side
                        enforcement in send-message / start-conversation had
                        nothing to enforce. Group threads have no single other
                        party, so the action is offered only on direct ones. */}
                    {otherUser?.id && !isGroupThread && (
                        <button
                            onClick={() => { onBlock?.(otherUser.id, !isBlocked); setShowConvoMenu(false); }}
                            style={{ display: 'block', width: '100%', padding: '10px 16px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', color: isBlocked ? C.text : C.red, fontSize: 14 }}
                            onMouseEnter={e => e.currentTarget.style.background = C.hoverBg}
                            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                        >{isBlocked ? 'Unblock' : 'Block'}</button>
                    )}
                    <button
                        onClick={() => { onDelete?.(conversation.id); setShowConvoMenu(false); }}
                        style={{ display: 'block', width: '100%', padding: '10px 16px', border: 'none', background: 'transparent', cursor: 'pointer', textAlign: 'left', color: C.red, fontSize: 14 }}
                        onMouseEnter={e => e.currentTarget.style.background = C.hoverBg}
                        onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                    >Delete Conversation</button>
                </div>
            )}

            <Avatar
                src={otherUser?.avatar_url}
                name={displayName}
                size={56}
                showOnline={!isGroupThread}
                online={isOtherOnline}
                theme={C}
            />

            <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{
                    fontWeight: isUnread ? 600 : 500,
                    fontSize: 15,
                    color: C.text,
                    marginBottom: 2,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 4,
                }}>
                    {depositRequest && <span style={{ background: depositRequest.unread ? '#0759af' : C.bg,
                        color: depositRequest.unread ? '#fff' : C.text, fontSize: 12, borderRadius: 6, padding: '2px 5px' }}>
                        {depositRequest.unread ? 'New Request' : 'Deposit'}
                    </span>}
                    {isPinned && (
                        <svg width="12" height="12" viewBox="0 0 24 24" fill={C.blue} style={{ flexShrink: 0, opacity: 0.7 }}>
                            <path d="M16 12V4h1V2H7v2h1v8l-2 2v2h5.2v6h1.6v-6H18v-2l-2-2z" />
                        </svg>
                    )}
                    <span data-user-content title={accountLabel} style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}><AccountLabel conversation={conversation} account={dockAccount(conversation, currentUserId, displayName)} /></span>
                </div>
                <div style={{
                    fontSize: 13,
                    color: isUnread ? C.text : C.textSec,
                    fontWeight: isUnread ? 500 : 400,
                    whiteSpace: 'nowrap',
                    display: 'flex',
                    minWidth: 0,
                }}>
                    {/* The preview truncates; the time never does. */}
                    <span data-user-content style={{ overflow: 'hidden', textOverflow: 'ellipsis', minWidth: 0 }}>
                        {showDraft ? (
                            <span key="draft-preview">
                                <span style={{ color: C.red, fontWeight: 600 }}>Draft: </span>
                                <span>{activeDraft}</span>
                            </span>
                        ) : (
                            <span key="last-message-preview">
                                {officialPreview?.badge && (
                                    <span data-testid="official-preview-badge" style={{
                                        display: 'inline-block',
                                        marginRight: 6,
                                        padding: '1px 6px',
                                        borderRadius: 999,
                                        fontSize: 10,
                                        fontWeight: 800,
                                        letterSpacing: 0.3,
                                        verticalAlign: 'middle',
                                        background: officialPreview.tone === 'critical'
                                            ? 'rgba(239,68,68,0.16)'
                                            : officialPreview.tone === 'warning'
                                                ? 'rgba(0, 132, 255, 0.16)'
                                                : 'rgba(59,130,246,0.16)',
                                        color: officialPreview.tone === 'critical'
                                            ? '#ef4444'
                                            : officialPreview.tone === 'warning'
                                                ? '#0084FF'
                                                : C.blue,
                                    }}>{officialPreview.badge}</span>
                                )}
                                <span>{officialPreview ? messengerPreviewText(officialPreview.text || '') : defaultPreview}</span>
                            </span>
                        )}
                    </span>
                    {conversation.last_message_at && (
                        <span style={{ color: C.textSec, flexShrink: 0, whiteSpace: 'pre' }}>{` · ${timeAgo(conversation.last_message_at)}`}</span>
                    )}
                </div>
            </div>

            {isUnread && (
                <div style={{
                    minWidth: 20,
                    height: 20,
                    borderRadius: 10,
                    background: C.blue,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: 'white',
                    fontSize: 11,
                    fontWeight: 700,
                    padding: '0 5px',
                    flexShrink: 0,
                }}>{conversation.unreadCount > 99 ? '99+' : conversation.unreadCount}</div>
            )}
        </div>
    );
}

ConversationItem.displayName = 'ConversationItem';
