import { ARENA_INVITE_BANNER } from '../../lib/growth/arenaReferral.mjs';

export default function ArenaInviteBanner({ show, offset = 0 }) {
    if (!show) return null;
    return (
        <div
            data-arena-invite-banner="true"
            role="status"
            style={{
                position: 'fixed',
                top: offset,
                left: 0,
                right: 0,
                zIndex: 79,
                background: '#07111c',
                borderBottom: '1px solid var(--sd-ice, #86daff)',
                color: 'var(--sd-white-ink, #f4f8ff)',
                textAlign: 'center',
                padding: '12px 16px',
                fontSize: 14,
                fontWeight: 700,
                lineHeight: 1.35,
            }}
        >
            {ARENA_INVITE_BANNER}
        </div>
    );
}
