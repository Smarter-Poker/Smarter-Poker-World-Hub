import React from 'react';
import { matchedParts } from '../../lib/messenger/peopleSearch.mjs';
import { defaultTheme } from './MessengerTheme';
import { Avatar } from './Avatar';

export function SearchBar({ 
    value, 
    onChange, 
    onSearchUser,
    error,
    onFocus,
    searchResults, 
    onSelectUser, 
    inputRef, 
    composing,
    filteringDeposits,
    theme: C = defaultTheme 
}) {
    const highlight = text => matchedParts(text, value).map((part, index) =>
        index % 2 ? <mark key={index} style={{ background: C.searchMatch, color: C.searchName }}>{part}</mark> : part);
    return (
        <div style={{ padding: '12px 16px', position: 'relative' }}>
            <div style={{
                display: 'flex',
                alignItems: 'center',
                background: C.bg,
                borderRadius: 24,
                padding: '0 12px',
                border: composing ? `2px solid ${C.blue}` : 'none',
            }}>
                <span style={{ color: C.textSec, marginRight: 8 }}></span>
                <input
                    ref={inputRef}
                    aria-label={filteringDeposits ? "Search Deposit Requests" : "Search By Name, Username Or Player Number"}
                    onFocus={onFocus}
                    type="text"
                    value={value}
                    onChange={e => { onChange(e.target.value); onSearchUser?.(e.target.value); }}
                    autoComplete="off"
                    spellCheck={false}
                    onKeyDown={(e) => { if (e.key === 'Escape' && (value)) { e.preventDefault(); e.stopPropagation(); onChange(''); onSearchUser?.(''); } }}
                    placeholder={filteringDeposits ? "Search Deposits" : composing ? "Type A Name To Start Chatting..." : "Search Messenger"}
                    style={{
                        flex: 1, minWidth: 0,
                        border: 'none',
                        background: 'transparent',
                        padding: '10px 0',
                        fontSize: 16,
                        outline: 'none',
                        color: C.inputText,
                        caretColor: C.inputText,
                    }}
                />
            </div>

            {error && <div role="alert" style={{ color: C.text }}>People Search Unavailable. Try Again.</div>}
            {/* Search results dropdown */}
            {searchResults?.length > 0 && (
                <div style={{
                    position: 'absolute',
                    top: '100%',
                    left: 16,
                    right: 16,
                    background: C.card,
                    borderRadius: 12,
                    boxShadow: '0 4px 16px rgba(0,0,0,0.15)',
                    zIndex: 100,
                    maxHeight: 240,
                    overflowY: 'auto',
                }}>
                    {searchResults.map(user => (
                        <button
                            type="button"
                            key={user.id}
                            onClick={() => onSelectUser?.(user)}
                            style={{
                                display: 'flex',
                                alignItems: 'center',
                                gap: 12, border: 0, background: 'transparent', width: '100%',
                                textAlign: 'left', color: C.searchName, fontSize: 16,
                                padding: '10px 16px',
                                cursor: 'pointer',
                            }}
                            onMouseEnter={e => e.currentTarget.style.background = C.hoverBg}
                            onMouseLeave={e => e.currentTarget.style.background = 'transparent'}
                        >
                            <Avatar src={user.avatar_url} name={user.display_name || user.username} size={40} theme={C} />
                            <span data-user-content style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                                <span style={{ display: 'block', fontWeight: 600, color: C.searchName }}>{highlight(user.display_name || user.username)}</span>
                                {user.username && user.display_name && user.display_name !== user.username && (
                                    <span style={{ display: 'block', fontSize: 13, color: C.searchName }}>@{highlight(user.username)}</span>
                                )}
                                {user.player_number != null && user.display_name !== 'Player #' + user.player_number && (
                                    <span style={{ display: 'block', fontSize: 13, color: C.searchName }}>Player #{highlight(user.player_number)}</span>
                                )}
                            </span>
                        </button>
                    ))}
                </div>
            )}
        </div>
    );
}

SearchBar.displayName = 'SearchBar';
