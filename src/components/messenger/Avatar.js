import React from 'react';
import { defaultTheme } from './MessengerTheme';
import { resolveAvatarDisplay, handleAvatarImageError } from '../../lib/resolveAvatarDisplay';

export function Avatar({ src, name, size = 40, online, showOnline = true, theme: C = defaultTheme }) {
    const resolvedSrc = resolveAvatarDisplay(src, name);

    return (
        <div style={{ position: 'relative', flexShrink: 0 }}>
            <img
                src={resolvedSrc}
                alt={name || 'Player'}
                onError={handleAvatarImageError}
                style={{
                    width: size,
                    height: size,
                    borderRadius: '50%',
                    objectFit: 'cover',
                    background: '#1a1a2e',
                }}
                loading="lazy"
            />
            {showOnline && (
                <div
                    style={{
                        position: 'absolute',
                        bottom: 0,
                        right: 0,
                        width: size * 0.3,
                        height: size * 0.3,
                        borderRadius: '50%',
                        background: online ? C.green : '#E41E3F',
                        border: '2px solid white',
                        boxShadow: online ? '0 0 4px rgba(29,155,240,0.6)' : '0 0 4px rgba(228,30,63,0.4)',
                    }}
                />
            )}
        </div>
    );
}

Avatar.displayName = 'Avatar';
